// Match only unambiguous text IDs. Each input record is accounted for once.
if (typeof module!=='undefined') {
  var {tr}=require('./locale');
  var {readLink,compareLinks,recoverable,restoreLink}=require('./reader');
  var {batchEntries}=require('./batch');
}
const registryLabels={
  changed:tr('Изменены'),missing:tr('Пропали'),added:tr('Новые'),
  conflict:tr('Конфликт ID'),invalid:tr('Не сравнить'),same:tr('Совпадают')
};

function registryEntries(table,idColumn,urlColumn,header) {
  if (!Number.isInteger(idColumn) || idColumn<0 || idColumn>=table.width || idColumn===urlColumn)
    throw Error(tr('Выберите разные столбцы для ID и ссылки.'));
  const entries=batchEntries(table,urlColumn,header);
  return entries.map(({line,url},i)=>{
    const cells=table.rows[i+Number(header)].cells;
    const id=cells[idColumn] ?? '';
    const issue=!id.trim() ? 'EMPTY_ID' : id.trim()!==id || /[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/.test(id) ? 'INVALID_ID' : '';
    return {line,id,url,issue};
  });
}

function matchRegistries(before,after) {
  function index(rows) {
    const byId=new Map();
    for (const row of rows) {
      if (row.issue) continue;
      byId.set(row.id,byId.has(row.id) ? null : row);
    }
    return byId;
  }
  const left=index(before),right=index(after),pairs=[];
  function append(row,isBefore) {
    const a=left.get(row.id),b=right.get(row.id);
    const issue=row.issue || (a===null || b===null ? 'DUPLICATE_ID' : '');
    if (issue) {
      pairs.push({id:row.id,before:isBefore ? row : null,after:isBefore ? null : row,issue,status:'conflict'});
    } else if (isBefore || !a) {
      pairs.push({id:row.id,before:a,after:b,status:!a?'added':!b?'missing':'matched'});
    }
  }
  for (const row of before) append(row,true);
  for (const row of after) append(row,false);
  return pairs;
}

function readRecord(record,rules) {
  if (!record) return {notes:[]};
  if (!record.url.trim()) return {notes:['[EMPTY_CELL] '+tr('Пустая ячейка. Проверьте столбец со ссылками.')]};
  try { return readLink(record.url,undefined,rules); }
  catch (error) {
    if (!error.code?.startsWith('URL_')) throw error;
    return {notes:['['+error.code+'] '+error.message]};
  }
}

function inspectMatch(pair,rules) {
  const before=readRecord(pair.before,rules), after=readRecord(pair.after,rules);
  const item={...pair,oldNotes:before.notes,newNotes:after.notes,available:[],groups:[],lost:[],fields:[]};
  if (pair.status!=='matched') {
    item.title=pair.issue ? {
      EMPTY_ID:tr('Нет ID'),INVALID_ID:tr('Лишние пробелы или служебные символы в ID'),
      DUPLICATE_ID:tr('ID повторяется. Все строки с этим ID исключены из пар.')
    }[pair.issue] : pair.before ? tr('Нет в новой таблице') : tr('Нет в исходной таблице');
    return item;
  }
  if (!before.rows || !after.rows) {
    item.status='invalid';
    item.title=tr('Проверьте обе ссылки этой пары.');
    return item;
  }
  const diff=compareLinks(before,after);
  item.title=diff.title;
  item.status=diff.changes.length ? 'changed' : 'same';
  item.groups=[...new Set(diff.changes.map(c=>c.group))];
  item.fields=[...new Set(diff.changes.map(c=>c.label))];
  item.lost=diff.lost;
  // A bulk transfer must not silently combine offers from different stays or rates.
  const changedStay=diff.changes.some(c=>c.group===tr('Бронирование') && !item.lost.includes(c.label));
  if (item.lost.length && !changedStay && !before.violations.length && !after.fragment && !before.fragment &&
      ![before,after].some(report=>report.diagnostics.some(d=>/^(CONFLICT_|REPEATED_KEY|RULE_HOTEL|KEY_TYPO|ROOM_ALIAS)/.test(d.code)))) {
    item.available=recoverable(before,after).map(({key,label})=>({key,label}));
  }
  return item;
}

// A copy is opt-in. Reject the entire row when the selected fields are incompatible.
function previewRepair(item,keys,rules) {
  const selected=item.available.filter(row=>keys.includes(row.key));
  if (!selected.length) return null;
  try {
    const before=readLink(item.before.url,undefined,rules);
    const {url}=restoreLink(before,item.after.url,selected.map(row=>row.key));
    const checked=readLink(url,undefined,rules);
    if (checked.diagnostics.length || !selected.every(row=>checked.rows.some(r=>
      r.key===row.key && r.value===before.rows.find(b=>b.key===row.key).value))) return null;
    return {line:item.after.line,url,fields:selected.map(row=>row.label)};
  } catch { return null; }
}

function registryCopy(table,column,header,repairs) {
  const rows=table.rows.map(({line,cells})=>{
    if (cells.some(cell=>/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/.test(cell))) throw Error();
    if (!repairs.has(line)) return cells;
    const copy=cells.slice();
    copy[column]=repairs.get(line).url;
    return copy;
  });
  return [{name:tr('Копия'),head:header ? rows.shift() : null,rows,
    widths:Array.from({length:table.width},(_,i)=>i===column?90:22)}];
}

// Never pass an ID, URL, input header, raw parameter name or value to a report.
function registryReport(items) {
  const keys=Object.keys(registryLabels);
  const totals=keys.map(key=>items.filter(item=>item.status===key).length);
  return [
    {name:tr('Сводка'),head:keys.map(k=>registryLabels[k]),rows:[totals],widths:keys.map(()=>22)},
    {name:tr('Строки'),widths:[18,18,22,50,45,36,65,65],
      head:[tr('Строка до'),tr('Строка после'),tr('Результат'),tr('Причина'),tr('Поля с изменениями'),tr('Потеряны'),tr('Замечания до'),tr('Замечания после')],
      rows:items.map(item=>[item.before?.line ?? '',item.after?.line ?? '',registryLabels[item.status],
        (item.issue?'['+item.issue+'] ':'')+item.title,item.fields.join(', '),item.lost.join(', '),
        item.oldNotes.join(' '),item.newNotes.join(' ')])}
  ];
}
if (typeof module!=='undefined') module.exports={registryEntries,matchRegistries,inspectMatch,previewRepair,registryCopy,registryReport};
