if (typeof module!=='undefined') var tr=require('./locale').tr;
// The same parser powers the browser and the offline tests.
const readBatchLink = typeof module === 'undefined' ? readLink : require('./reader').readLink;
const batchKeys = typeof module === 'undefined' ? bookingKeys : require('./reader').bookingKeys;
const chooseColumn = tr('Несколько столбцов подходят одинаково. Выберите столбец со ссылками.');
const batchLimit = 10000;
const fileLimit = 5 * 1024 * 1024;
const heading = /^(url|link|href|ссылка|адрес|ссылка на бронирование|booking[ _-]?(url|link))$/i;

function chooseSeparator(text) {
  const first=text.trimStart().split('\n',1)[0].trim();
  if (/^https?:\/\//i.test(first) && !first.includes('\t') && !first.includes(';') &&
      !first.replace(/([?&]children-age=)\d+(,\d+)+(?=&|#|$)/gi,'').includes(',')) return '';
  if (heading.test(first)) return '';
  const counts = new Map([['\t',0],[';',0],[',',0]]);
  let quoted = false;
  for (const char of text.trimStart()) {
    if (char==='"') quoted = !quoted;
    if (quoted) continue;
    if (char==='\n' || char==='\r') break;
    if (counts.has(char)) counts.set(char,counts.get(char)+1);
  }
  const [char,count]=[...counts].sort((a,b)=>b[1]-a[1])[0];
  return count ? char : '';
}

function importRows(raw, separator='auto', preserveCells=false) {
  if (raw.length>fileLimit) throw Error(tr('Превышен лимит размера списка.'));
  const text=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
  if (separator==='auto') separator=chooseSeparator(text);
  const rows=[];
  let line=1, start=1, cells=[], value='', quoted=false, closed=false, total=0;
  function finishCell() {
    if (cells.length>=100 || ++total>300000) throw Error(tr('Слишком много столбцов или ячеек. Оставьте столбец со ссылками.'));
    cells.push(preserveCells ? value : value.trim());
    value='';
    closed=false;
  }
  for (let i=0;i<=text.length;i++) {
    const char=text[i] ?? '\n';
    if (quoted) {
      if (char==='"') {
        if (text[i+1]==='"') { value+='"'; i++; }
        else { quoted=false; closed=true; }
      } else {
        if (char==='\n') line++;
        value+=char;
      }
    } else if (char==='\n') {
      if (cells.length || value.trim() || closed) {
        finishCell();
        rows.push({line:start,cells});
        if (rows.length>batchLimit+1) throw Error(tr('За один раз можно проверить до 10 000 строк.'));
      }
      cells=[]; value=''; start=++line;
    } else if (char===separator) finishCell();
    else if (char==='"' && !value && !closed) quoted=true;
    else if (!closed) value+=char;
    else if (!/\s/.test(char)) throw Error(tr('Проверьте разделитель или кавычки в строке ')+start+'.');
  }
  if (quoted) throw Error(tr('Незакрытые кавычки в строке ')+start+'.');
  if (!rows.length) throw Error(tr('Добавьте список ссылок или выберите файл.'));
  const width=rows.reduce((n,r)=>Math.max(n,r.cells.length),0);
  const scores=Array(width).fill(0);
  if (width>1) for (const {cells} of rows) cells.forEach((v,i)=>{
    if (!/^https?:\/\//i.test(v.trim())) return;
    try {
      const url=new URL(v);
      scores[i]+=1;
      for (const key of url.searchParams.keys()) {
        if (batchKeys.has(key)) { scores[i]+=2; break; }
      }
    } catch {}
  });
  const named=rows[0].cells.findIndex(v=>heading.test(v.trim()));
  const header=named>=0 && !rows[0].cells.some(v=>/^https?:\/\//i.test(v.trim()));
  if (header) rows[0].cells.forEach((v,i)=>{
    if (heading.test(v.trim()) && (scores[i] || !scores.some(Boolean))) scores[i]+=0.5;
  });
  const best=Math.max(...scores);
  const column=scores.indexOf(best)===scores.lastIndexOf(best) ? scores.indexOf(best) : null;
  return {rows,width,header,column,separator};
}

function batchEntries(table,column=table.column,header=table.header) {
  if (!Number.isInteger(column) || column<0 || column>=table.width) throw Error(chooseColumn);
  const rows=table.rows.slice(header ? 1 : 0);
  if (!rows.length) throw Error(tr('После заголовка нет данных. Проверьте первую строку.'));
  if (rows.length>batchLimit) throw Error(tr('За один раз можно проверить до 10 000 строк.'));
  const extra=header && rows.find(row=>row.cells.length>table.rows[0].cells.length);
  if (extra) throw Error(tr('В строке ')+extra.line+tr(' больше столбцов, чем в заголовке. Проверьте разделитель и заключите ссылки с разделителем в кавычки.'));
  return rows.map(({line,cells})=>({line,url:cells[column] || ''}));
}

function checkEntry({line,url},seen,rules=null) {
  const duplicate=url ? seen.get(url) : undefined;
  if (url && !duplicate) seen.set(url,line);
  const result={line,url,duplicate,site:'—',status:'error'};
  function invalid(code,summary) {
    return {...result,code,message:summary,notes:['['+code+'] '+summary],diagnostics:[{code,level:'error',summary,keys:[]}]};
  }
  if (!url) return invalid('EMPTY_CELL',tr('Пустая ячейка. Проверьте столбец со ссылками.'));
  try {
    const report=readBatchLink(url,undefined,rules);
    result.ruleCount=report.violations.length;
    result.site=new URL(url).hostname;
    const campaigns=new Set(report.rows.filter(row=>row.key==='utm_campaign').map(row=>row.value.trim()).filter(Boolean));
    result.campaign=campaigns.size>1 ? null : [...campaigns][0];
    result.notes=report.notes;
    result.diagnostics=report.diagnostics;
    result.status=report.errors.length ? 'error' :
      report.warnings.length || report.unknown || !report.hasBooking ? 'warning' : 'ok';
    const priority=report.diagnostics.find(d=>d.level==='error') ||
      report.diagnostics.find(d=>d.code.startsWith('RULE_')) || report.diagnostics[0];
    result.code=priority?.code;
    result.message=priority?.summary || report.verdict;
  } catch (error) {
    if (typeof error.code==='string' && error.code.startsWith('URL_')) return invalid(error.code,error.message);
    return invalid('CHECK_FAILED',tr('Не удалось проверить строку. Сверьте исходную ссылку.'));
  }
  return result;
}
function countIssues(rows) {
  const counts=new Map();
  for (const row of rows) for (const {code,summary} of row.diagnostics) {
    if (!counts.has(code)) counts.set(code,{code,summary,count:0});
    counts.get(code).count++;
  }
  return [...counts.values()].sort((a,b)=>b.count-a.count);
}
if (typeof module!=='undefined') module.exports={importRows,batchEntries,checkEntry,countIssues};
