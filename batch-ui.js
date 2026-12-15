const bulk=el('bulk'), batchNotice=el('batchNotice');
const labels={all:tr('Всего'),error:tr('Ошибки'),warning:tr('Проверить'),ok:tr('Без замечаний'),duplicate:tr('Повторы')};
const pageSize=25;
let revision=0, uploaded=null, table=null, results=[], filtered=[], pageIndex=0;
let fromPage=false;
el('batchMode').onclick=()=>mode('batch');
function hideBatchInput(hidden) {
  bulk.hidden=hidden;
  bulk.labels[0].hidden=hidden;
  el('hideBatch').setAttribute('aria-expanded',String(!hidden));
  el('hideBatch').textContent=hidden ? tr('Показать ввод') : tr('Скрыть ввод');
}
el('hideBatch').onclick=()=>hideBatchInput(!bulk.hidden);

function invalidate() {
  revision++;
  results=[]; filtered=[]; pageIndex=0;
  batchNotice.textContent='';
  el('batchReport').hidden=true;
  for (const id of ['saveExcel','saveCsv','copySupport']) el(id).disabled=true;
  el('entries').replaceChildren();
  el('totals').replaceChildren();
  el('breakdown').replaceChildren();
  el('includeNames').checked=false;
  el('insights').open=false;
  el('supportText').value='';
  el('supportText').hidden=true;
  el('exportStatus').textContent='';
  el('runBatch').disabled=false;
}
function resetList() {
  invalidate();
  fromPage=false;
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
  fromPage=false;
  el('hideBatch').hidden=!bulk.value;
  table=null;
  el('mapping').hidden=true;
  el('delimiter').value='auto';
};
function columns() {
  const select=el('column');
  select.replaceChildren();
  if (table.column===null) add(select,'option',tr('Выберите столбец')).value='';
  for (let i=0;i<table.width;i++) {
    const name=el('hasHeader').checked ? table.rows[0].cells[i] : '';
    const parts=[i+1];
    if (name && !/^https?:\/\//i.test(name)) parts.push(name.slice(0,40));
    if (table.column===null) {
      const sample=table.rows.find(row=>/^https?:\/\//i.test(row.cells[i]));
      if (sample) {
        try {
          const url=new URL(sample.cells[i]);
          const keys=[...url.searchParams.keys()].filter(k=>bookingKeys.has(k));
          parts.push(url.hostname,...keys.slice(0,3));
        } catch {}
      }
    }
    add(select,'option',parts.join(' · ')).value=i;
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
  el('column').value=table.column ?? '';
  if (table.column===null) batchNotice.textContent=chooseColumn;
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
    if (file.size>fileLimit) throw Error(tr('Файл больше 5 МБ. Разделите его на части.'));
    const buffer=await file.arrayBuffer();
    if (id!==revision) return;
    let text;
    try { text=new TextDecoder('utf-8',{fatal:true}).decode(buffer); }
    catch { throw Error(tr('Сохраните файл в кодировке UTF-8.')); }
    if (text.includes('\0')) throw Error(tr('Выберите текстовый CSV, TSV или TXT в UTF-8.'));
    uploaded={text,plain:/\.txt$/i.test(file.name)};
    if (/\.tsv$/i.test(file.name)) el('delimiter').value='tab';
    hideBatchInput(true);
    el('fileName').hidden=false;
    el('fileName').textContent=file.name;
    el('delimiter').parentElement.hidden=uploaded.plain;
    prepare();
    if (table.column!==null) batchNotice.textContent=tr('Строк с данными — ')+(table.rows.length-Number(table.header))+tr('. Проверьте столбец и нажмите «Проверить список».');
  } catch(error) { if (id===revision) batchNotice.textContent=error.message; }
  finally { if (id===revision) revision++; }
};

function renderPage() {
  const from=pageIndex*pageSize;
  const entries=el('entries');
  entries.replaceChildren();
  el('range').textContent=filtered.length ? tr('Показано ')+(from+1)+'–'+Math.min(filtered.length,from+pageSize)+tr(' из ')+filtered.length : tr('Нет строк с таким результатом.');
  for (const item of filtered.slice(from,from+pageSize)) {
    const row=add(entries,'div','','batchRow');
    add(row,'span','№ '+item.line,'hint');
    const body=add(row,'div','');
    if (item.site!=='—') add(body,'strong',item.site);
    add(body,'div',item.message);
    if (item.duplicate) add(body,'small',tr('Повтор строки ')+item.duplicate,'hint');
    add(row,'span',item.status==='error' ? tr('Ошибка') : labels[item.status],item.status+' badge');
    if (item.url) {
      const open=add(row,'button',tr('Разобрать'));
      open.setAttribute('aria-label',tr('Разобрать строку ')+item.line);
      open.onclick=()=>{
        mode('single');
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
function refreshAnalytics() {
  const box=el('breakdown');
  box.replaceChildren();
  el('exportStatus').textContent='';
  el('supportText').hidden=true;
  el('supportText').value='';
  el('exportTitle').textContent=tr('Строк в отчёте — ')+filtered.length;
  for (const id of ['saveExcel','saveCsv','copySupport']) el(id).disabled=!filtered.length;
  el('insights').hidden=!filtered.length;
  if (!el('insights').open || !filtered.length) return;
  const sheets=makeReport(filtered,el('includeNames').checked);
  for (const sheet of sheets.slice(2)) {
    const block=add(box,'div','','groupStats');
    add(block,'h3',sheet.name+' · '+sheet.rows.length);
    if (!sheet.rows.length) add(block,'p',tr('Замечаний нет'));
    for (const [name,n,errors,warnings] of sheet.rows.slice(0,5)) {
      const line=add(block,'div','','statLine');
      add(line,'span',name);
      add(line,'strong',String(n));
      if (errors!==undefined) add(line,'small',tr('Ошибки — ')+errors+tr(' · Проверить — ')+warnings,'hint');
    }
    if (sheet.rows.length>5) add(block,'small',tr('Показаны первые 5. Полная таблица есть в Excel.'),'hint');
  }
}
el('insights').ontoggle=refreshAnalytics;
el('includeNames').onchange=refreshAnalytics;
function downloadReport(excel) {
  const notice=el('exportStatus');
  try {
    const report=makeReport(filtered,el('includeNames').checked);
    const type=excel ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv;charset=utf-8';
    const file=new Blob([excel ? workbook(report) : csvText(report)],{type});
    const link=document.createElement('a');
    link.href=URL.createObjectURL(file);
    link.download='booking-report'+(excel?'.xlsx':'.csv');
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    notice.textContent=tr('Подготовлен ')+(excel?'Excel':'CSV')+tr(' · строк — ')+filtered.length+'.';
  } catch(error) { notice.textContent=error.message; }
}
el('saveExcel').onclick=()=>downloadReport(true);
el('saveCsv').onclick=()=>downloadReport(false);
el('copySupport').onclick=async()=>{
  const field=el('supportText');
  const text=supportText(makeReport(filtered));
  field.value=text;
  field.hidden=false;
  try {
    await navigator.clipboard.writeText(text);
    if (field.value===text) el('exportStatus').textContent=tr('Сводка скопирована.');
  } catch {
    if (field.value!==text) return;
    field.focus();
    field.select();
    el('exportStatus').textContent=tr('Скопируйте выделенную сводку вручную.');
  }
};
function showBatch() {
  const totals=el('totals');
  const filters=activeRules ? {...labels,rules:tr('Нарушения')} : labels;
  for (const [key,label] of Object.entries(filters)) {
    const rows=key==='all' ? results : results.filter(r=>key==='duplicate' ? r.duplicate : key==='rules' ? r.ruleCount : r.status===key);
    const button=add(totals,'button','');
    add(button,'strong',String(rows.length));
    add(button,'span',label);
    button.setAttribute('aria-pressed',String(key==='all'));
    button.onclick=()=>{
      for (const b of totals.children) b.setAttribute('aria-pressed',String(b===button));
      filtered=rows;
      pageIndex=0;
      refreshAnalytics();
      renderPage();
    };
  }
  filtered=results;
  refreshAnalytics();
  renderPage();
  el('batchReport').hidden=false;
}
async function runBatch() {
  invalidate();
  const id=revision;
  try {
    if (!table) prepare();
    const selected=el('column').value;
    if (!selected) el('column').focus();
    const rows=batchEntries(table,selected==='' ? null : Number(selected),el('hasHeader').checked);
    const seen=new Map();
    el('runBatch').disabled=true;
    let start=performance.now();
    for (const row of rows) {
      results.push(checkEntry(row,seen,activeRules));
      if (performance.now()-start>14) {
        batchNotice.textContent=tr('Проверено ')+results.length+tr(' из ')+rows.length;
        await new Promise(resolve=>setTimeout(resolve,0));
        if (revision!==id) return;
        start=performance.now();
      }
    }
    batchNotice.textContent=tr('Проверено строк — ')+results.length+tr('. Повторы учтены в общих результатах.');
    showBatch();
  } catch(error) { batchNotice.textContent=error.message; }
  finally { if (revision===id) el('runBatch').disabled=false; }
}
el('batchForm').onsubmit=event=>{event.preventDefault();runBatch();};
el('sampleBatch').onclick=()=>{
  resetList();
  el('hideBatch').hidden=false;
  const family=examples[0].url+'&utm_campaign=family';
  const winter=base.replace('hotel.example','park.example')+'&utm_campaign=winter';
  bulk.value=[family,winter+'&children=2',winter+'&date=2027-02-29',family,examples[3].url].join('\n');
  runBatch();
};
if (location.hash==='#batch') { mode('batch'); el('sampleBatch').click(); }
