const {test}=require('node:test');
const assert=require('node:assert/strict');
const {checkEntry,importRows}=require('./batch');
const {makeReport,supportText,csvText}=require('./reports');
const {workbook}=require('./workbook');
const {unzipSync,strFromU8}=require('./vendor/fflate-0.8.4');
const campaign='https://private.example/path?promo-code-plain=CODE123&utm_campaign=Праздник&adults=2';
const seen=new Map();
test('a selected campaign rule stays visible when more than five causes tie',()=>{
  const row=checkEntry({line:99,url:'https://private.example/?adults=0&nights=0&date=bad&PRIVATE=1'},
    new Map(),{promo:true,source:true,campaign:true,rate:'9876543'});
  const report=makeReport([row],true);
  const text=supportText(report,'RULE_CAMPAIGN');
  assert.match(text.split('• ')[1],/\[RULE_CAMPAIGN\]/);
  assert.doesNotMatch(text,/PRIVATE|private\.example|9876543/);
  assert.match(csvText(report),/\[RULE_CAMPAIGN\]/);
});
test('named export keeps real names distinct from generated campaign labels',()=>{
  const labels=[undefined,null,'Без метки','Несколько значений','Служебная группа · Без метки'];
  const rows=labels.map((campaign,i)=>({line:i+1,status:'ok',site:'a.example',campaign}));
  const report=makeReport(rows,true);
  const names=report[3].rows.map(row=>row[0]);
  assert.equal(new Set(names).size,labels.length);
  assert.deepEqual(names.slice(2),labels.slice(2));
  assert.deepEqual(importRows(csvText(report),';').rows.slice(1).map(row=>row.cells[2]),names);
  assert.doesNotMatch(csvText(makeReport(rows)),/Служебная группа/);
});
const items=[campaign,campaign,'https://park.example/?children=2&utm_campaign=Праздник','bad',''].map((url,i)=>checkEntry({url,line:i+2},seen));
test('filter totals count repeats without counting their status twice',()=>{
  const [summary,details,sites,campaigns,issues]=makeReport(items,true);
  assert.deepEqual(summary.rows[0],[5,2,1,2,1]);
  assert.equal(details.rows[1][4],2);
  assert.deepEqual(sites.rows[0],['private.example',2,0,0,2,1]);
  assert.deepEqual(campaigns.rows[0],['Праздник',3,0,1,2,1]);
  assert.equal(issues.rows.length,3);
  assert.deepEqual(makeReport(items.slice(1,2))[0].rows[0],[1,0,0,1,1]);
});
test('no URL, domain, campaign or promo in anonymous reports and support text',()=>{
  const report=makeReport(items);
  for (const text of [JSON.stringify(report),supportText(makeReport(items,true)),csvText(report)])
    assert.doesNotMatch(text,/private|Праздник|park\.example|CODE123|https?:\/\/\w/);
  assert.doesNotMatch(csvText(makeReport(items,true)),/CODE123|https?:\/\/\w/);
});
test('duplicate conflicting campaigns count once',()=>{
  const row=checkEntry({line:1,url:campaign+'&utm_campaign=Other'},new Map());
  assert.equal(makeReport([row],true)[3].rows[0][0],'Несколько значений');
});
test('CSV round trip keeps Cyrillic, quotes, delimiters and formula-like text',()=>{
  const report=makeReport([{...items[0],campaign:'=1+2;"лето"'}],true);
  const text=csvText(report);
  assert.equal(text.charCodeAt(0),0xfeff);
  const data=importRows(text,';');
  assert.equal(data.rows[1].cells[2],"'=1+2;\"лето\"");
});
test('Excel stores values as literal strings and freezes all five headers',()=>{
  const report=makeReport([{...items[0],campaign:'=A1<&>'}],true);
  const files=unzipSync(workbook(report));
  const sheets=Object.keys(files).filter(name=>name.startsWith('xl/worksheets/'));
  assert.equal(sheets.length,5);
  assert.match(strFromU8(files[sheets[1]]),/=A1&lt;&amp;&gt;/);
  for (const name of sheets) {
    const xml=strFromU8(files[name]);
    assert.match(xml,/state="frozen"/);
    assert.doesNotMatch(xml,/<f>|CODE123/);
  }
});
test('anonymous Excel omits names even in grouping sheets',()=>{
  for (const file of Object.values(unzipSync(workbook(makeReport(items)))))
    assert.doesNotMatch(strFromU8(file),/CODE123|private\.example|Праздник/);
});
test('oversize names can still be exported anonymously',()=>{
  const rows=[{...items[0],campaign:'A'.repeat(32768)}];
  assert.throws(()=>workbook(makeReport(rows,true)),/Excel/);
  assert.ok(workbook(makeReport(rows)).length);
});
