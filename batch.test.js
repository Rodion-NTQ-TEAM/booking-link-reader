const {test}=require('node:test');
const assert=require('node:assert/strict');
const {importRows,batchEntries,checkEntry,countIssues}=require('./batch');
const link='https://hotel.example/?children=2&children-age=4,9';
const parse=(text,delimiter)=>batchEntries(importRows(text,delimiter));
const check=(url)=>checkEntry({url,line:1},new Map());
test('count each cause once per row even for repeated invalid values',()=>{
  const url='https://hotel.example/?adults=0&adults=0';
  const rows=[check(url),check(url),check(''),check('PRIVATE')];
  const counts=countIssues(rows);
  assert.deepEqual(counts.map(i=>[i.code,i.count]),[['INVALID_ADULTS',2],['REPEATED_KEY',2],['EMPTY_CELL',1],['URL_INVALID',1]]);
  assert.doesNotMatch(JSON.stringify(counts),/PRIVATE|hotel\.example/);
});
test('source numbers follow physical lines including blank and multiline CSV cells',()=>{
  const rows=parse('label;URL\n"first\nline";https://a.example/\n\nnext;\nlast;https://b.example/');
  assert.deepEqual(rows.map(r=>r.line),[2,5,6]);
});
test('batch rules are included in reports without leaking values',()=>{
  const item=checkEntry({line:1,url:link},new Map(),{rate:'9876543',min:5});
  assert.equal(item.status,'warning');
  assert.equal(item.ruleCount,2);
  assert.ok(item.notes.every(note=>!note.includes('9876543')));
});
test('downloadable example matches the demo counts',()=>{
  const rows=parse(require('node:fs').readFileSync(require.resolve('./example.csv'),'utf8'));
  const seen=new Map();
  const results=rows.map(row=>checkEntry(row,seen));
  assert.deepEqual(results.map(r=>r.status),['ok','warning','error','ok','warning']);
  assert.equal(results[3].duplicate,2);
});

for (const sep of [',',';','\t']) {
  test('CSV physical lines, BOM, quotes and empty cells '+JSON.stringify(sep),()=>{
    const text='\uFEFFИмя'+sep+'Ссылка\r\n"Отель ""А""\r\nцентр"'+sep+'"'+link+'"\r\nB'+sep+'\r\n';
    assert.deepEqual(parse(text),[{line:2,url:link},{line:4,url:''}]);
  });
}
test('keep unquoted comma in single-column lists',()=>{
  assert.equal(parse(link)[0].url,link);
  assert.equal(parse('url\n'+link)[0].url,link);
});
test('headerless CSV with URL in the first column',()=>{
  const table=importRows('https://hotel.example/?adults=2,March\nhttps://hotel.example/?adults=4,April');
  assert.equal(table.width,2);
  assert.equal(batchEntries(table)[0].url,'https://hotel.example/?adults=2');
});
test('prefer booking links to a homepage column',()=>{
  const table=importRows('Адрес;Ссылка\nhttps://hotel.example;'+link);
  assert.equal(table.column,1);
});
test('rank real query keys, including encoded names, in either column',()=>{
  const home='https://main.example/#?nights=3';
  for (const key of ['arrival-date-offset','arrival-day-of-week','children-age','%6Eights','tl-room']) {
    const url='https://hotel.example/?'+key+'=2';
    assert.equal(importRows(home+'\t'+url).column,1);
    assert.equal(importRows(url+'\t'+home).column,0);
  }
});
test('tied columns require an explicit choice, including column zero',()=>{
  const table=importRows('URL\tLink\n'+link+'\thttps://second.example/?date=2030-01-01');
  assert.equal(table.column,null);
  assert.throws(()=>batchEntries(table),/Выберите столбец/);
  assert.equal(batchEntries(table,0)[0].url,link);
  assert.match(batchEntries(table,1)[0].url,/second/);
});
test('do not silently cut a CSV link at a comma',()=>{
  assert.throws(()=>parse('name,url\nA,'+link),/строке 2/);
});
test('manually choose another column and retain invalid first row',()=>{
  const table=importRows('A;wrong\nB;'+link);
  assert.equal(table.column,1);
  assert.equal(batchEntries(table)[0].url,'wrong');
  assert.equal(batchEntries(table,0,true)[0].url,'B');
});
test('ignore blank lines and keep source positions',()=>{
  assert.deepEqual(parse('\n  \n'+link+'\n',''),[{url:link,line:3}]);
});
test('duplicates share exact trimmed address but have independent status',()=>{
  const seen=new Map();
  const items=parse('bad\n\n bad  \n'+link+'\n'+link,'').map(r=>checkEntry(r,seen));
  assert.deepEqual(items.map(i=>i.duplicate),[undefined,1,undefined,4]);
  assert.deepEqual(items.map(i=>i.status),['error','error','ok','ok']);
});
test('classify unknown, empty and tracking-only rows',()=>{
  assert.equal(check('').status,'error');
  for (const q of ['utm_source=x','new=1','adults=','nights=1&nights=2'])
    assert.equal(check('https://hotel.example/?'+q).status,'warning');
});
test('hide personal values in summaries',()=>{
  const row=check('https://hotel.example/PRIVATE?promo-code-plain=PRIVATE&adults=PRIVATE');
  assert.doesNotMatch(row.message+row.site,/PRIVATE/);
});
test('report malformed files and excessive size',()=>{
  assert.throws(()=>parse('id,url\n1,"bad'),/кавычки/);
  assert.throws(()=>parse('id,url\n1,"a"x'),/разделитель/);
  assert.throws(()=>parse('url\n'),/заголовка/);
  assert.throws(()=>parse('  '),/список/);
  assert.throws(()=>parse('a,'.repeat(101)),/столбцов/);
  assert.throws(()=>parse('a'.repeat(5242881)),/размера/);
});
test('batch limit with or without header',()=>{
  assert.equal(parse('url\n'+'bad\n'.repeat(10000)).length,10000);
  assert.throws(()=>parse('bad\n'.repeat(10001)),/10 000/);
  assert.throws(()=>parse('url\n'+'bad\n'.repeat(10001)),/10 000/);
});
test('public corpus via CSV',()=>{
  const links=require('./hotel-links.json').flatMap(s=>s.links);
  const rows=parse('Имя;URL\n'+links.map(url=>'hotel;'+url).join('\n'));
  const seen=new Map();
  const results=rows.map(r=>checkEntry(r,seen));
  assert.equal(results.length,117);
  assert.equal(results.filter(r=>r.status==='warning').length,10);
  assert.equal(results.filter(r=>r.status==='ok').length,107);
  assert.ok(results.every(r=>!r.duplicate));
});
