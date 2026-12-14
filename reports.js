// Project only approved fields into the report. Never serialize the source rows.
const statusNames={error:'Ошибка',warning:'Проверить',ok:'Без замечаний'};
function makeReport(rows,includeNames=false) {
  const sites=new Map(), campaigns=new Map(), problems=new Map();
  const totals=[rows.length,0,0,0,0];
  const details=[];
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
    const site=group(sites,item.site==='—'?null:item.site,'Сайт не определён','Сайт',item);
    const campaign=group(campaigns,item.campaign,item.campaign===null?'Несколько значений':'Без метки','Кампания',item);
    totals[{error:1,warning:2,ok:3}[item.status]]++;
    if (item.duplicate) totals[4]++;
    const notes=item.notes?.length ? item.notes : [item.message];
    if (item.status!=='ok') {
      for (const note of notes) problems.set(note,(problems.get(note)||0)+1);
    }
    details.push([item.line,site,campaign,statusNames[item.status],item.duplicate||'',notes.join(' ')]);
  }
  const bySize=map=>[...map.values()].sort((a,b)=>b[1]-a[1]);
  const counts=['Строк','Ошибки','Проверить','Без замечаний','Повторы'];
  return [
    {name:'Сводка',head:counts,rows:[totals],widths:[15,15,16,22,16]},
    {name:'Строки',head:['№ строки','Сайт','Кампания','Результат','Повтор строки','Диагностика'],rows:details,widths:[14,30,30,20,18,80]},
    {name:'Сайты',head:['Сайт',...counts],rows:bySize(sites),widths:[40,13,13,16,21,14]},
    {name:'Кампании',head:['utm_campaign',...counts],rows:bySize(campaigns),widths:[40,13,13,16,21,14]},
    {name:'Замечания',head:['Что проверить','Строк'],rows:[...problems].sort((a,b)=>b[1]-a[1]),widths:[90,15]}
  ];
}
function supportText(report) {
  const [summary,,,,issues]=report;
  const [n,errors,warnings,ok,duplicates]=summary.rows[0];
  return ['Проверка ссылок бронирования · строк в выборке — '+n,
    'Ошибки — '+errors+' · Проверить — '+warnings+' · Без замечаний — '+ok,
    'Повторы в выборке — '+duplicates,
    ...(issues.rows.length ? ['Основные замечания по числу строк',...issues.rows.slice(0,5).map(([text,count])=>'• '+count+' — '+text)] : []),
    'Проверен формат ссылок. Цены, скидки и доступность требуют проверки в модуле отеля.'].join('\n');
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
