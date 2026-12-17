if (typeof module!=='undefined') var tr=require('./locale').tr;
if (typeof module!=='undefined') var validInputDate=require('./reader').validInputDate;
// All paths through the editor use the same validation as the single-link report.
const parseBooking = typeof module==='undefined' ? readLink : require('./reader').readLink;
const editableKeys = [
  'date','arrival-date-offset','nights','adults','children','children-age',
  'be-room','be-offer','promo-code-plain',
  'utm_source','utm_medium','utm_campaign','utm_content','utm_term'
];
const aliases = new Map([['room-type','be-room'],['special-offer','be-offer']]);
const promoKey = 'promo-code-plain';
const offsetKey = 'arrival-date-offset';
function editKey(key) {
  const canonical=aliases.get(key) || key;
  return editableKeys.includes(canonical) ? canonical : null;
}

function readDraft(raw) {
  const report=parseBooking(raw);
  if (report.separatorIssue) throw Error(report.separatorIssue);
  const original=raw.trim();
  const hashAt=original.indexOf('#');
  const main=hashAt<0 ? original : original.slice(0,hashAt);
  const fragment=original.slice(main.length);
  const queryAt=main.indexOf('?');
  const address=queryAt<0 ? main : main.slice(0,queryAt);
  const query=queryAt<0 ? '' : main.slice(queryAt+1);
  try { decodeURIComponent(query); }
  catch { throw Error(tr('Исправьте кодировку исходной ссылки перед редактированием.')); }
  const values={};
  let index=0;
  const parts=query.split('&').map(rawPart=>{
    if (!rawPart) return {rawPart};
    const {key,value}=report.rows[index++];
    const name=editKey(key);
    if (!name) {
      if (key.trim().toLowerCase()===promoKey) throw Error(tr('Исправьте имя промокода на promo-code-plain.'));
      return {rawPart};
    }
    if (Object.hasOwn(values,name)) throw Error(tr('У поля ')+name+tr(' несколько значений. Оставьте одно в исходном адресе.'));
    if (/[\r\n]/.test(value)) throw Error(tr('Уберите переносы строк из значения ')+name+'.');
    if (name==='date' && value && !validInputDate(value)) throw Error(tr('Исправьте дату заезда в исходном адресе.'));
    values[name]=value;
    return {rawPart,key,name};
  });
  if (values.date && values[offsetKey]) throw Error(tr('Оставьте в адресе только дату или только смещение заезда.'));
  const rest=parts.filter(p=>!p.name && p.rawPart).map(p=>p.rawPart);
  const base=address+(rest.length ? '?'+rest.join('&') : '')+fragment;
  return {original,base,address,parts,fragment,values};
}

function buildBooking(draft, values, rules=null) {
  const supplied = new Map();
  for (const name of editableKeys) {
    let value=values[name] ?? '';
    if (!value) continue;
    if (name===offsetKey && /^\d+$/.test(value) && value!==draft.values[name]) value='+'+value;
    if (name==='children-age' && value!==draft.values[name]) value=value.split(',').map(s=>s.trim()).join(',');
    supplied.set(name,value);
  }
  const parts=[];
  let previewParts=[];
  for (const {rawPart,name,key} of draft.parts) {
    if (!name) {
      if (rawPart) { parts.push(rawPart); previewParts.push(rawPart); }
      continue;
    }
    const value=supplied.get(name);
    if (value===undefined) continue;
    const part=value===draft.values[name] ? rawPart : new URLSearchParams([[key,value]]).toString();
    parts.push(part);
    previewParts.push(name===promoKey ? promoKey+'=••••••' : part);
    supplied.delete(name);
  }
  for (const [name,value] of supplied) {
    const part=new URLSearchParams([[name,value]]).toString();
    parts.push(part);
    previewParts.push(name===promoKey ? promoKey+'=••••••' : part);
  }
  const compose=rows=>draft.address+(rows.length ? '?'+rows.join('&') : '')+draft.fragment;
  const url=compose(parts);
  const report=parseBooking(url,undefined,rules);
  const issues=report.diagnostics.filter(d=>d.level==='error');
  function block(code,keys,summary) {
    issues.push({code,keys,summary,level:'error'});
  }
  if (report.rows.some(row=>row.key==='tl-room') && values['be-room'])
    block('ROOM_CONFLICT',['be-room'],tr('Адрес уже содержит tl-room. Проверьте категорию номера и оставьте один параметр.'));
  if (report.rows.some(row=>row.key==='arrival-day-of-week') && (values.date || values[offsetKey]))
    block('WEEKDAY_CONFLICT',['date',offsetKey],tr('В адресе уже указан день недели заезда. Уберите его перед выбором даты или смещения.'));
  if (values.date && values[offsetKey]) block('ARRIVAL_CONFLICT',['date',offsetKey],tr('Выберите один способ указать заезд.'));
  if (values[offsetKey] && !/^[+\-]?\d+$/.test(values[offsetKey]))
    block('OFFSET_FORMAT',[offsetKey],tr('Укажите смещение целым числом дней, например 2.'));
  if (values['children-age'] && Number(values.children)!==values['children-age'].split(',').length)
    block('AGE_COUNT',['children','children-age'],tr('Укажите количество детей и по одному возрасту для каждого ребёнка.'));
  if (values[promoKey] && !values[promoKey].trim())
    block('EMPTY_PROMO_CODE_PLAIN',[promoKey],tr('Промокод не может состоять из пробелов.'));
  return {url,preview:compose(previewParts),report,issues,errors:issues.map(issue=>issue.summary)};
}
if (typeof module!=='undefined') module.exports={readDraft,buildBooking};
