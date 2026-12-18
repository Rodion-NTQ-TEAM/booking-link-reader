// Keep the two inputs independent, including late file reads on either side.
const registryNotice=el('registryNotice'),registryExport=el('registryExport');
let registryVersion=0,registryItems=[],registrySelection=[],registryPage=0;
let repairVersion=0,repairs=new Map(),repairPage=0;

function registrySource(prefix,title) {
  const box=add(el('registryInputs'),'fieldset','');
  add(box,'legend',title);
  function control(parent,label,tag,suffix) {
    const field=add(add(parent,'label',label),tag,'');
    field.id=prefix+suffix;
    return field;
  }
  const bar=add(box,'div','','bar');
  const file=add(bar,'input','');
  file.type='file';
  file.accept='.csv,.tsv,.txt';
  file.id=prefix+'File';
  file.hidden=true;
  const pick=add(bar,'button',tr('Загрузить CSV'));
  pick.type='button';
  pick.onclick=()=>file.click();
  const info=add(bar,'span','','hint');
  info.setAttribute('role','status');
  const text=add(box,'textarea','');
  text.id=prefix+'Text';
  text.rows=3;
  text.spellcheck=false;
  text.setAttribute('aria-label',title);
  text.placeholder='ID;URL\n001;https://hotel.example/?nights=3';
  const options=add(box,'div','','bar');
  const delimiter=control(options,tr('Разделитель'),'select','Delimiter');
  for (const [value,name] of [['auto',tr('Авто')],[';',tr('Точка с запятой')],[',',tr('Запятая')],['\t',tr('Табуляция')]])
    add(delimiter,'option',name).value=value;
  const header=control(options,tr('Первая строка — заголовок'),'input','Header');
  header.type='checkbox';
  const columns=add(box,'div','','registryColumns');
  const id=control(columns,'ID','select','Id');
  const url=control(columns,tr('Ссылки'),'select','Url');
  const hint=add(box,'p','','hint');
  let data=null,version=0;
  function mapping() {
    const first=data.rows[0].cells;
    const ids=[];
    for (const select of [id,url]) {
      select.replaceChildren();
      add(select,'option',tr('Выберите столбец')).value='';
    }
    for (let i=0;i<data.width;i++) {
      const label=header.checked ? first[i]?.trim() : '';
      if (/^(id|ид|код|идентификатор)$/i.test(label)) ids.push(i);
      const name=label && !/https?:\/\//i.test(label) ? ' · '+label.slice(0,40) : '';
      for (const select of [id,url]) add(select,'option',(i+1)+name).value=i;
    }
    id.value=ids.length===1 ? ids[0] : '';
    url.value=data.column ?? '';
    columns.hidden=false;
    hint.textContent=tr('Строк с данными — ')+(data.rows.length-Number(header.checked));
  }
  function parse() {
    el('registryDemo').hidden=true;
    resetRegistry();
    version++;
    data=null;
    columns.hidden=true;
    id.replaceChildren();
    url.replaceChildren();
    hint.textContent='';
    header.disabled=true;
    header.checked=false;
    if (!text.value) return;
    try {
      if (text.value.length>fileLimit || new Blob([text.value]).size>fileLimit)
        throw Error(tr('Файл больше 5 МБ. Разделите его на части.'));
      if (text.value.includes('\0')) throw Error(tr('Сохраните файл в кодировке UTF-8.'));
      const parsed=importRows(text.value,delimiter.value,true);
      if (parsed.width<2) throw Error(tr('Нужны два столбца. Проверьте разделитель.'));
      data=parsed;
      header.disabled=false;
      header.checked=data.header;
      mapping();
    } catch (error) { hint.textContent=error.message; }
  }
  function set(value) {
    info.textContent='';
    text.value=value;
    delimiter.value='auto';
    parse();
  }
  text.oninput=()=>{info.textContent='';parse();};
  delimiter.onchange=parse;
  header.onchange=()=>{resetRegistry();mapping();};
  id.onchange=url.onchange=resetRegistry;
  file.onchange=async()=>{
    const [selected]=file.files;
    if (!selected) return;
    file.value='';
    set('');
    const current=version;
    info.textContent=tr('Чтение файла…');
    try {
      const raw=await readUtf8(selected);
      if (version!==current) return;
      text.value=raw;
      info.textContent=selected.name;
      if (/\.tsv$/i.test(selected.name)) delimiter.value='\t';
      parse();
    } catch (error) { if (version===current) info.textContent=error.message; }
  };
  function records() {
    if (!data) {
      text.focus();
      throw Error(title+' — '+(hint.textContent || tr('Добавьте таблицу.')));
    }
    if (!id.value || !url.value || id.value===url.value) {
      (!id.value ? id : url).focus();
      throw Error(title+' — '+tr('Выберите разные столбцы для ID и ссылки.'));
    }
    try { return registryEntries(data,+id.value,+url.value,header.checked); }
    catch (error) { throw Error(title+' — '+error.message); }
  }
  set('');
  return {set,records,focus:()=>text.focus(),copy:()=>registryCopy(data,+url.value,header.checked,repairs)};
}

function toggleRegistry(hidden) {
  el('registryInputs').hidden=hidden;
  el('toggleRegistry').setAttribute('aria-expanded',String(!hidden));
  el('toggleRegistry').textContent=hidden ? tr('Показать ввод') : tr('Скрыть ввод');
}
function resetRepair() {
  repairVersion++;
  cancelExport(registryExport);
  registryExport.textContent='';
  repairs=new Map();
  el('repairLines').replaceChildren();
  el('repairPreview').hidden=true;
  el('acceptCopy').checked=false;
  el('saveCopy').disabled=true;
  el('repairNotice').textContent='';
  el('previewRepair').disabled=!el('repairChoices').querySelector(':checked');
}
function resetRegistry() {
  registryVersion++;
  registryItems=[];
  registrySelection=[];
  registryNotice.textContent='';
  el('registryReport').hidden=true;
  el('registrySearch').value='';
  el('showIds').checked=false;
  el('runRegistry').disabled=false;
  el('toggleRegistry').hidden=true;
  for (const id of ['registryRows','registryTotals','registryReason','repairChoices']) el(id).replaceChildren();
  resetRepair();
  toggleRegistry(false);
}
const oldRegistry=registrySource('old',tr('Исходная таблица'));
const newRegistry=registrySource('new',tr('Новая таблица'));

async function processRegistry(rows,visit,current,notice) {
  let start=performance.now();
  for (const [i,row] of rows.entries()) {
    visit(row);
    if (performance.now()-start>14) {
      notice.textContent=tr('Проверено ')+(i+1)+tr(' из ')+rows.length;
      await new Promise(resolve=>setTimeout(resolve,0));
      if (!current()) return false;
      start=performance.now();
    }
  }
  return true;
}
async function runRegistry() {
  resetRegistry();
  const current=registryVersion;
  try {
    const left=oldRegistry.records(),right=newRegistry.records();
    const pairs=matchRegistries(left,right),items=[];
    el('runRegistry').disabled=true;
    toggleRegistry(true);
    el('toggleRegistry').hidden=false;
    if (!await processRegistry(pairs,row=>items.push(inspectMatch(row,activeRules)),
      ()=>current===registryVersion,registryNotice)) return;
    if (current!==registryVersion) return;
    const count=pairs.filter(p=>p.status==='matched').length;
    registryNotice.textContent=tr('Пар по ID — ')+count+tr(' · строк до и после — ')+left.length+' / '+right.length+
      (count ? '' : tr('. Нет общих уникальных ID. Проверьте столбцы и заголовки.'));
    registryItems=items;
    drawRegistry();
  } catch (error) { registryNotice.textContent=error.message; }
  finally { if (current===registryVersion) el('runRegistry').disabled=false; }
}
function drawRegistry() {
  const totals=el('registryTotals');
  for (const [key,label] of Object.entries({all:tr('Всего'),...registryLabels})) {
    const count=key==='all' ? registryItems.length : registryItems.filter(r=>r.status===key).length;
    const button=add(totals,'button','');
    button.value=key;
    button.setAttribute('aria-pressed',String(key==='all'));
    add(button,'strong',String(count));
    add(button,'span',label);
    button.onclick=()=>{
      for (const b of totals.children) b.setAttribute('aria-pressed',String(b===button));
      filterRegistry();
    };
  }
  const reason=el('registryReason');
  for (const [key,label] of [['',tr('Все причины')],['lost',tr('Потеряны поля')],['promo',tr('Пропал промокод')],
    ['rate',tr('Тариф')],['issues',tr('Замечания после')],...(activeRules ? [['rules',tr('Нарушения')]] : []),
    ...[tr('Адрес'),tr('Бронирование'),tr('Метки кампании'),tr('Формат ссылки'),tr('Другие параметры')].map(g=>[g,g])])
    add(reason,'option',label).value=key;
  el('registryReport').hidden=false;
  filterRegistry();
}

function filterRegistry() {
  const status=el('registryTotals').querySelector('[aria-pressed=true]').value;
  const search=el('registrySearch').value,reason=el('registryReason').value;
  registrySelection=registryItems.filter(item=>{
    if ((status!=='all' && item.status!==status) || !item.id.includes(search)) return false;
    switch (reason) {
      case '': return true;
      case 'lost': return item.lost.length;
      case 'promo': return item.lost.includes(tr('Промокод'));
      case 'rate': return item.fields.includes(tr('Тариф'));
      case 'issues': return item.newNotes.length;
      case 'rules': return item.newNotes.some(n=>n.startsWith('[RULE_'));
      default: return item.groups.includes(reason);
    }
  });
  const choices=el('repairChoices');
  choices.replaceChildren();
  const counts=new Map();
  for (const item of registrySelection) for (const {key,label} of item.available) {
    if (!counts.has(key)) counts.set(key,{label,count:0});
    counts.get(key).count++;
  }
  for (const [key,{label,count}] of counts) {
    const box=add(add(choices,'label',label+' · '+count),'input','');
    box.type='checkbox';
    box.value=key;
    box.onchange=resetRepair;
    add(box.parentNode,'code',key);
  }
  el('repairPanel').hidden=!counts.size;
  el('repairPanel').open=false;
  resetRepair();
  registryControls(false);
  el('registryCount').textContent=tr('Строк в отчёте — ')+registrySelection.length;
  registryPage=0;
  drawRegistryPage();
}
function rangeText(start,n) {
  return n ? tr('Показано ')+(start+1)+'–'+Math.min(start+pageSize,n)+tr(' из ')+n : tr('Нет строк с таким результатом.');
}
function drawRegistryPage() {
  const rows=el('registryRows'),start=registryPage*pageSize,n=registrySelection.length;
  rows.replaceChildren();
  el('registryRange').textContent=rangeText(start,n);
  const tones={missing:'error',added:'info',same:'ok',invalid:'error',conflict:'warning',changed:'warning'};
  for (const item of registrySelection.slice(start,start+pageSize)) {
    const row=add(rows,'div','','registryRow');
    const line=add(row,'div','','registryLine');
    const ref=(item.before?.line ?? '—')+' → '+(item.after?.line ?? '—');
    add(line,'span','№ '+ref,'hint');
    if (el('showIds').checked) add(line,'bdi',item.id || '—');
    const body=add(row,'div','');
    add(body,'strong',item.title);
    if (item.lost.length) add(body,'div',tr('Потеряны')+' · '+item.lost.join(', '),'loss');
    else if (item.fields.length) add(body,'div',item.fields.join(', '),'hint');
    if (item.oldNotes.length || item.newNotes.length) add(body,'small',tr('Замечания')+' · '+(item.oldNotes.length+item.newNotes.length),'hint');
    add(row,'span',registryLabels[item.status],'badge '+(item.status==='same' && item.newNotes.length ? 'info' : tones[item.status]));
    if (item.fields.length || item.oldNotes.length || item.newNotes.length) {
      const show=add(row,'button',tr('Подробнее'));
      show.setAttribute('aria-expanded','false');
      show.setAttribute('aria-label',tr('Подробнее')+' · '+ref);
      const panel=add(row,'div','','registryDetails');
      panel.hidden=true;
      show.onclick=()=>{
        panel.hidden=!panel.hidden;
        show.setAttribute('aria-expanded',String(!panel.hidden));
        panel.replaceChildren();
        if (panel.hidden) return;
        if (item.fields.length) {
          const diff=compareLinks(reviewLink(item.before.url),reviewLink(item.after.url));
          if (item.lost.length && !item.available.length)
            add(panel,'p',tr('Проверьте изменения условий и замечания перед ручным восстановлением.'),'hint');
          for (const change of diff.changes) drawChange(panel,change);
        }
        for (const [title,notes] of [[tr('Было'),item.oldNotes],[tr('Стало'),item.newNotes]])
          for (const note of notes) add(panel,'p',title+' · '+note,'hint');
      };
    }
  }
  el('registryPager').hidden=n<=pageSize;
  el('prevRegistry').disabled=!registryPage;
  el('nextRegistry').disabled=start+pageSize>=n;
}
function registryControls(busy) {
  el('registryCsv').disabled=el('registryExcel').disabled=busy || !registrySelection.length;
  el('saveCopy').disabled=busy || !repairs.size || !el('acceptCopy').checked;
  el('cancelRegistryExport').hidden=!busy;
}
function downloadRegistry(excel,copy=false) {
  if (copy && (!repairs.size || !el('acceptCopy').checked)) return;
  startExport({excel,count:copy ? registryItems.filter(r=>r.after).length : registrySelection.length,
    name:copy?'booking-private-copy':'booking-diff',status:registryExport,controls:registryControls,
    privateCopy:copy,project:copy ? newRegistry.copy : ()=>registryReport(registrySelection)});
}

function drawRepairPage() {
  const start=repairPage*pageSize;
  const lines=el('repairLines');
  lines.replaceChildren();
  for (const {line,fields} of [...repairs.values()].slice(start,start+pageSize))
    add(lines,'div','№ '+line+' · '+fields.join(', '));
  el('repairPager').hidden=repairs.size<=pageSize;
  el('repairRange').textContent=rangeText(start,repairs.size);
  el('prevRepair').disabled=!repairPage;
  el('nextRepair').disabled=start+pageSize>=repairs.size;
}
el('previewRepair').onclick=async()=>{
  resetRepair();
  const current=repairVersion;
  const notice=el('repairNotice');
  const keys=Array.from(el('repairChoices').querySelectorAll(':checked'),node=>node.value);
  const checked=new Map();
  let failed=0;
  el('previewRepair').disabled=true;
  if (!await processRegistry(registrySelection,item=>{
    const repair=previewRepair(item,keys,activeRules);
    if (repair) checked.set(repair.line,repair);
    else if (item.available.some(field=>keys.includes(field.key))) failed++;
  },()=>current===repairVersion,notice)) return;
  if (current!==repairVersion) return;
  el('previewRepair').disabled=false;
  repairs=checked;
  notice.textContent=tr('Изменится строк — ')+checked.size+tr(' из ')+registrySelection.length+
    tr('. Остальные строки сохранятся как есть.')+(failed ? ' '+tr('Не прошли повторную проверку — ')+failed+'.' : '');
  el('repairPreview').hidden=!checked.size;
  repairPage=0;
  drawRepairPage();
};
el('acceptCopy').onchange=()=>{
  if (!el('acceptCopy').checked) cancelExport(registryExport);
  registryControls(exportJob!==null);
};
el('saveCopy').onclick=()=>downloadRegistry(true,true);
el('registryExcel').onclick=()=>downloadRegistry(true);
el('registryCsv').onclick=()=>downloadRegistry(false);
el('cancelRegistryExport').onclick=()=>cancelExport(registryExport);
el('registryReason').onchange=filterRegistry;
el('registrySearch').oninput=filterRegistry;
el('showIds').onchange=drawRegistryPage;
for (const [id,delta] of [['prev',-1],['next',1]]) {
  el(id+'Registry').onclick=()=>{registryPage+=delta;drawRegistryPage();el('registryRange').scrollIntoView();};
  el(id+'Repair').onclick=()=>{repairPage+=delta;drawRepairPage();el('repairLines').scrollIntoView();};
}
function leaveRegistry() {
  resetRepair();
  el('showIds').checked=false;
  if (registryItems.length) {
    toggleRegistry(true);
    if (el('registrySearch').value) {
      el('registrySearch').value='';
      filterRegistry();
    } else drawRegistryPage();
  }
}
function refreshRegistry() {
  if (registryItems.length || el('runRegistry').disabled) runRegistry();
}
el('registryMode').onclick=()=>mode('registry');
el('toggleRegistry').onclick=()=>toggleRegistry(!el('registryInputs').hidden);
el('registryForm').onsubmit=event=>{event.preventDefault();runRegistry();};
el('clearRegistry').onclick=()=>{oldRegistry.set('');newRegistry.set('');oldRegistry.focus();};
el('sampleRegistry').onclick=()=>{
  const header='ID;URL';
  oldRegistry.set([header,'001;'+base+'&promo-code-plain=WEEKEND','002;'+base+'&be-offer=42',
    '003;'+base,'004;'+base+'&utm_source=email','005;'+base,'006;'+base].join('\n'));
  newRegistry.set([header,'002;'+base+'&be-offer=81','004;'+base+'&utm_source=social',
    '001;'+base,'005;'+base,'005;'+base,'006;'+base,'007;'+base].join('\n'));
  el('registryDemo').hidden=false;
  runRegistry();
};
if (location.hash==='#registry') { mode('registry');el('sampleRegistry').click(); }
