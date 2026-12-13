const bulk=el('bulk'), batchNotice=el('batchNotice');
const labels={all:'Всего',error:'Ошибки',warning:'Проверить',ok:'Без замечаний',duplicate:'Повторы'};
const pageSize=25;
let revision=0, uploaded=null, table=null, results=[], filtered=[], pageIndex=0;
el('batchMode').onclick=()=>mode(false,true);
function hideBatchInput(hidden) {
  bulk.hidden=hidden;
  bulk.labels[0].hidden=hidden;
  el('hideBatch').setAttribute('aria-expanded',String(!hidden));
  el('hideBatch').textContent=hidden ? 'Показать ввод' : 'Скрыть ввод';
}
el('hideBatch').onclick=()=>hideBatchInput(!bulk.hidden);

function invalidate() {
  revision++;
  results=[]; filtered=[]; pageIndex=0;
  batchNotice.textContent='';
  el('batchReport').hidden=true;
  el('entries').replaceChildren();
  el('totals').replaceChildren();
  el('runBatch').disabled=false;
}
function resetList() {
  invalidate();
  uploaded=null; table=null;
  el('mapping').hidden=true;
  el('column').replaceChildren();
  el('delimiter').value='auto';
  el('csv').value='';
  el('fileName').hidden=true;
  el('fileName').textContent='';
  hideBatchInput(false);
  el('hideBatch').hidden=true;
  bulk.value='';
}
el('clearBatch').onclick=()=>{resetList();bulk.focus();};
bulk.oninput=()=>{
  invalidate();
  el('hideBatch').hidden=!bulk.value;
  table=null;
  el('mapping').hidden=true;
  el('delimiter').value='auto';
};
function columns() {
  const select=el('column');
  select.replaceChildren();
  for (let i=0;i<table.width;i++) {
    const name=el('hasHeader').checked ? table.rows[0].cells[i] : '';
    add(select,'option',(i+1)+(name ? ' · '+name.slice(0,40) : '')).value=i;
  }
}
function prepare() {
  table=null;
  el('column').replaceChildren();
  const text=uploaded?.text ?? bulk.value;
  let delimiter=el('delimiter').value;
  if (delimiter==='tab') delimiter='\t';
  if (!uploaded) delimiter=text.includes('\t') ? '\t' : '';
  el('mapping').hidden=!uploaded && !delimiter;
  if (uploaded?.plain) delimiter='';
  table=importRows(text,delimiter);
  el('hasHeader').checked=table.header;
  columns();
  el('column').value=table.column;
  el('delimiter').parentElement.hidden=!uploaded || uploaded.plain;
  el('mapping').hidden=!uploaded && table.width===1 && !table.header;
}
el('delimiter').onchange=()=>{
  invalidate();
  try { prepare(); } catch(error) { batchNotice.textContent=error.message; }
};
el('column').onchange=invalidate;
el('hasHeader').onchange=()=>{
  invalidate();
  const selected=el('column').value;
  if (table) {columns();el('column').value=selected;}
};
el('pickFile').onclick=()=>el('csv').click();
el('csv').onchange=async()=>{
  const file=el('csv').files[0];
  if (!file) return;
  resetList();
  const id=revision;
  try {
    if (file.size>fileLimit) throw Error('Файл больше 5 МБ. Разделите его на части.');
    const buffer=await file.arrayBuffer();
    if (id!==revision) return;
    let text;
    try { text=new TextDecoder('utf-8',{fatal:true}).decode(buffer); }
    catch { throw Error('Сохраните файл в кодировке UTF-8.'); }
    if (text.includes('\0')) throw Error('Выберите текстовый CSV, TSV или TXT в UTF-8.');
    uploaded={text,plain:/\.txt$/i.test(file.name)};
    if (/\.tsv$/i.test(file.name)) el('delimiter').value='tab';
    hideBatchInput(true);
    el('fileName').hidden=false;
    el('fileName').textContent=file.name;
    el('delimiter').parentElement.hidden=uploaded.plain;
    prepare();
    batchNotice.textContent='Строк с данными — '+(table.rows.length-Number(table.header))+'. Проверьте столбец и нажмите «Проверить список».';
  } catch(error) { if (id===revision) batchNotice.textContent=error.message; }
};

function renderPage() {
  const from=pageIndex*pageSize;
  const entries=el('entries');
  entries.replaceChildren();
  el('range').textContent=filtered.length ? 'Показано '+(from+1)+'–'+Math.min(filtered.length,from+pageSize)+' из '+filtered.length : 'Нет строк с таким результатом.';
  for (const item of filtered.slice(from,from+pageSize)) {
    const row=add(entries,'div','','batchRow');
    add(row,'span','№ '+item.line,'hint');
    const body=add(row,'div','');
    if (item.site!=='—') add(body,'strong',item.site);
    add(body,'div',item.message);
    if (item.duplicate) add(body,'small','Повтор строки '+item.duplicate,'hint');
    add(row,'span',item.status==='error' ? 'Ошибка' : labels[item.status],item.status+' badge');
    if (item.url) {
      const open=add(row,'button','Разобрать');
      open.setAttribute('aria-label','Разобрать строку '+item.line);
      open.onclick=()=>{
        mode(false);
        masked=true;
        load(item.url);
        if (el('report').hidden) input.focus();
        else el('report').focus();
        el('single').scrollIntoView();
      };
    }
  }
  el('pager').hidden=filtered.length<=pageSize;
  el('prevBatch').disabled=pageIndex===0;
  el('nextBatch').disabled=from+pageSize>=filtered.length;
}
function changePage(delta) {
  pageIndex+=delta;
  renderPage();
  el('range').scrollIntoView({block:'start'});
}
el('prevBatch').onclick=()=>changePage(-1);
el('nextBatch').onclick=()=>changePage(1);
function showBatch() {
  const totals=el('totals');
  for (const [key,label] of Object.entries(labels)) {
    const rows=key==='all' ? results : results.filter(r=>key==='duplicate' ? r.duplicate : r.status===key);
    const button=add(totals,'button','');
    add(button,'strong',String(rows.length));
    add(button,'span',label);
    button.setAttribute('aria-pressed',String(key==='all'));
    button.onclick=()=>{
      for (const b of totals.children) b.setAttribute('aria-pressed',String(b===button));
      filtered=rows;
      pageIndex=0;
      renderPage();
    };
  }
  filtered=results;
  renderPage();
  el('batchReport').hidden=false;
}
async function runBatch() {
  invalidate();
  const id=revision;
  try {
    if (!table) prepare();
    const rows=batchEntries(table,Number(el('column').value),el('hasHeader').checked);
    const seen=new Map();
    el('runBatch').disabled=true;
    let start=performance.now();
    for (const row of rows) {
      results.push(checkEntry(row,seen));
      if (performance.now()-start>14) {
        batchNotice.textContent='Проверено '+results.length+' из '+rows.length;
        await new Promise(resolve=>setTimeout(resolve,0));
        if (revision!==id) return;
        start=performance.now();
      }
    }
    batchNotice.textContent='Проверено строк — '+results.length+'. Повторы учтены в общих результатах.';
    showBatch();
  } catch(error) { batchNotice.textContent=error.message; }
  finally { if (revision===id) el('runBatch').disabled=false; }
}
el('batchForm').onsubmit=event=>{event.preventDefault();runBatch();};
el('sampleBatch').onclick=()=>{
  resetList();
  el('hideBatch').hidden=false;
  bulk.value=[examples[0].url,base+'&children=2',base+'&date=2027-02-29',examples[0].url,examples[3].url].join('\n');
  runBatch();
};
if (location.hash==='#batch') { mode(false,true); el('sampleBatch').click(); }
