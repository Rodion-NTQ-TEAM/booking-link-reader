if (typeof module!=='undefined') var tr=require('./locale').tr;
// Project only approved fields into the report. Never serialize the source rows.
const statusNames={error:tr('Ошибка'),warning:tr('Проверить'),ok:tr('Без замечаний')};
function makeReport(rows,includeNames=false) {
  const sites=new Map(), campaigns=new Map(), problems=new Map();
  const totals=[rows.length,0,0,0,0];
  const details=[];
  // Keep the original campaign names and the export schema, even on a label collision.
  const names=includeNames ? new Set(rows.map(r=>r.campaign)) : new Set();
  function systemLabel(label) {
    if (!names.has(label)) return label;
    const base=tr('Служебная группа')+' · '+label;
    let name=base;
    for (let i=2;names.has(name);i++) name=base+' '+i;
    return name;
  }
  const missing=systemLabel(tr('Без метки')),multiple=systemLabel(tr('Несколько значений'));
  function group(map,key,fallback,prefix,item) {
    if (!map.has(key)) {
      const name=key==null ? fallback : includeNames ? key : prefix+' '+(map.size+1);
      map.set(key,[name,0,0,0,0,0]);
    }
    const record=map.get(key);
    record[1]++;
    record[{error:2,warning:3,ok:4}[item.status]]++;
    if (item.duplicate) record[5]++;
    return record[0];
  }
  for (const item of rows) {
    const site=group(sites,item.site==='—'?null:item.site,tr('Сайт не определён'),tr('Сайт'),item);
    const campaign=group(campaigns,item.campaign,item.campaign===null?multiple:missing,tr('Кампания'),item);
    totals[{error:1,warning:2,ok:3}[item.status]]++;
    if (item.duplicate) totals[4]++;
    const notes=item.notes?.length ? item.notes : [item.message];
    if (item.status!=='ok') {
      for (const note of notes) problems.set(note,(problems.get(note)||0)+1);
    }
    details.push([item.line,site,campaign,statusNames[item.status],item.duplicate||'',notes.join(' ')]);
  }
  const bySize=map=>[...map.values()].sort((a,b)=>b[1]-a[1]);
  const counts=[tr('Строк'),tr('Ошибки'),tr('Проверить'),tr('Без замечаний'),tr('Повторы')];
  return [
    {name:tr('Сводка'),head:counts,rows:[totals],widths:[15,15,16,22,16]},
    {name:tr('Строки'),head:[tr('№ строки'),tr('Сайт'),tr('Кампания'),tr('Результат'),tr('Повтор строки'),tr('Диагностика')],rows:details,widths:[14,30,30,20,18,80]},
    {name:tr('Сайты'),head:[tr('Сайт'),...counts],rows:bySize(sites),widths:[40,13,13,16,21,14]},
    {name:tr('Кампании'),head:['utm_campaign',...counts],rows:bySize(campaigns),widths:[40,13,13,16,21,14]},
    {name:tr('Замечания'),head:[tr('Что проверить'),tr('Строк')],rows:[...problems].sort((a,b)=>b[1]-a[1]),widths:[90,15]}
  ];
}
function supportText(report,selectedCode='') {
  const [summary,,,,issues]=report;
  const [n,errors,warnings,ok,duplicates]=summary.rows[0];
  const chosen=selectedCode && issues.rows.find(([message])=>message.startsWith('['+selectedCode+'] '));
  const top=chosen ? [chosen,...issues.rows.filter(row=>row!==chosen)] : issues.rows;
  return [tr('Проверка ссылок бронирования · строк в выборке — ')+n,
    tr('Ошибки — ')+errors+tr(' · Проверить — ')+warnings+tr(' · Без замечаний — ')+ok,
    tr('Повторы в выборке — ')+duplicates,
    ...(top.length ? [tr('Основные замечания по числу строк'),...top.slice(0,5).map(([text,count])=>'• '+count+' — '+text)] : []),
    tr('Проверен формат ссылок. Цены, скидки и доступность требуют проверки в модуле отеля.')].join('\n');
}
function csvText(report) {
  function quote(value) {
    let text=String(value).replace(/[\r\n\t\0]/g,' ');
    if (/^\s*[=+@-]/.test(text)) text="'"+text;
    return '"'+text.replaceAll('"','""')+'"';
  }
  const {head,rows}=report[1];
  return '\uFEFF'+[head,...rows].map(row=>row.map(quote).join(';')).join('\r\n')+'\r\n';
}
if (typeof module!=='undefined') module.exports={makeReport,supportText,csvText};
