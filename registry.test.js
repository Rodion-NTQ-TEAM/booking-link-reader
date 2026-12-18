const test=require('node:test');
const assert=require('node:assert/strict');
const {importRows}=require('./batch');
const {readLink}=require('./reader');
const {validateProfile}=require('./profile');
const {registryEntries,matchRegistries,inspectMatch,previewRepair,registryCopy,registryReport}=require('./registry');
const {csvText}=require('./reports');
const {workbook}=require('./workbook');
const {unzipSync}=require('./vendor/fflate-0.8.4');
const hotel='https://hotel.example/booking/';
const base=hotel+'?adults=2&nights=3';
const promo='promo-code-plain';
const original=base+'&'+promo+'=PRIVATE';
const rows=(ids,url=base)=>ids.map((id,i)=>({line:i+2,id,url}));
const pair=(a,b,rules)=>inspectMatch(matchRegistries(rows(['secret-ID'],a),rows(['secret-ID'],b))[0],rules);

test('ID columns preserve leading zeros, spaces and multiline start lines',()=>{
  const text='\uFEFFID;Note;URL\r\n001;"One\r\nTwo";'+base+'\r\n\r\n 1;note;'+base+'\r\n;note;\r\n"a\nb";note;';
  const table=importRows(text,'auto',true);
  assert.equal(table.column,2);
  assert.deepEqual(registryEntries(table,0,2,true).map(r=>[r.line,r.id,r.issue]),
    [[2,'001',''],[5,' 1','INVALID_ID'],[6,'','EMPTY_ID'],[7,'a\nb','INVALID_ID']]);
  assert.throws(()=>registryEntries(table,2,2,true));
  assert.throws(()=>registryEntries(table,-1,2,true));
  assert.throws(()=>registryEntries(table,0,3,true));
  assert.throws(()=>registryEntries(importRows('ID;URL'),0,1,true));
  assert.throws(()=>registryEntries(importRows('ID;URL\n1;url;extra'),0,1,true));
  const other=importRows('X\t'+base+'\t'+base,'\t',true);
  assert.equal(other.column,null);
  assert.equal(registryEntries(other,0,2,false)[0].line,1);
});

test('one-to-one matches are case sensitive and immune to row order and prototype keys',()=>{
  const a=rows(['001','A','a','__proto__','constructor','10','2','X']);
  const b=rows(['constructor','1','A','2','__proto__','A','10','x']);
  const pairs=matchRegistries(a,b);
  assert.equal(pairs.length,12);
  assert.deepEqual(pairs.filter(p=>p.status==='matched').map(p=>p.id),['__proto__','constructor','10','2']);
  assert.deepEqual(pairs.filter(p=>p.status==='missing').map(p=>p.id),['001','a','X']);
  assert.deepEqual(pairs.filter(p=>p.status==='added').map(p=>p.id),['1','x']);
  for (const [left,right] of [[a,b],[b,a]]) {
    const matches=matchRegistries(left,right);
    assert.equal(matches.filter(m=>m.issue==='DUPLICATE_ID').length,3);
    assert.equal(matches.filter(m=>m.before).length,left.length);
    assert.equal(matches.filter(m=>m.after).length,right.length);
  }
});

test('all duplicate, blank and control-character IDs stay unpaired, even in both tables',()=>{
  const source=registryEntries(importRows('ID;URL\n;URL\nA;URL\nA;URL\nx\u200By;URL',';',true),0,1,true);
  const items=matchRegistries(source,source).map(p=>inspectMatch(p));
  assert.equal(items.length,8);
  assert.ok(items.every(r=>r.status==='conflict' && !r.available.length && !(r.before && r.after)));
  assert.equal(items.filter(r=>r.issue==='EMPTY_ID').length,2);
  assert.equal(items.filter(r=>r.issue==='INVALID_ID').length,2);
});

test('reuses the same semantic comparison for alias changes, UTM, fragments and bad input',()=>{
  assert.equal(pair(base,hotel+'?nights=3&adults=2').status,'same');
  assert.deepEqual(pair(base+'&be-offer=2',base+'&special-offer=2').groups,['Формат ссылки']);
  assert.deepEqual(pair(base+'&be-offer=2',base+'&special-offer=3').fields,['Тариф']);
  assert.deepEqual(pair(base,base+'&utm_campaign=A').groups,['Метки кампании']);
  assert.deepEqual(pair(base,base+'#hidden').groups,['Адрес']);
  assert.deepEqual(pair(original,base+'&promo-code-plain=').lost,['Промокод']);
  assert.equal(pair(base,'not a link').status,'invalid');
  assert.match(pair('',base).oldNotes[0],/EMPTY_CELL/);
  assert.match(pair(base,hotel+'?nights=0').newNotes[0],/INVALID_NIGHTS/);
});

test('anonymous diff projections exclude IDs, hotel, query keys, values and fragment in every format',()=>{
  const items=[pair(original,base+'&secret-key=marker#hidden-part'),pair(base,'bad-secret'),
    pair(original,base,{hotel:'https://other.example/'}),pair(base,base+'&utm_secret=marker')];
  const projection=registryReport(items);
  const xml=Object.values(unzipSync(workbook(projection))).map(v=>Buffer.from(v).toString()).join('');
  assert.doesNotMatch(JSON.stringify(projection)+csvText(projection)+xml,/PRIVATE|secret|marker|hidden-part|\.example|https:\/\/hotel/i);
  assert.deepEqual(projection[0].rows[0],[3,0,0,0,1,0]);
  assert.match(csvText(projection),/RULE_HOTEL/);
});

test('copy is a separate table, preserves unrelated cells and rechecks selected repairs',()=>{
  const target=base+'&utm_source=a%20b&promo-code-plain=';
  const table=importRows('id;url;text\n001;'+target+';"  =1+2  "\n002;'+base+';x',';',true);
  const snapshot=structuredClone(table);
  const item=pair(original,target,{promo:true});
  assert.equal(previewRepair(item,[],null),null);
  const repair=previewRepair(item,[promo],{promo:true});
  assert.equal(repair.url,base+'&utm_source=a%20b&promo-code-plain=PRIVATE');
  const [copy]=registryCopy(table,1,true,new Map([[2,repair]]));
  assert.deepEqual(copy.rows,[['001',repair.url,'  =1+2  '],['002',base,'x']]);
  assert.deepEqual(table,snapshot);
  assert.equal(previewRepair(item,[promo],{rate:'12'}),null);
  const wide=registryCopy(importRows(Array(100).fill('=1').join(';')),1,false,new Map());
  const xml=Buffer.from(unzipSync(workbook(wide))['xl/worksheets/sheet1.xml']).toString();
  assert.match(xml,/r="CV1"/);
  assert.doesNotMatch(xml,/<f>|autoFilter|pane/);
});

test('neither damaged nor conflicting links are patched, partial family restoration is rechecked',()=>{
  for (const target of [base+'#hidden',base.replace('hotel','other'),base+'&nights=3',
    base+'&nights=4',base+'&be-offer=42',base.replace('nights=3','nights=2'),
    base+'&amp;be-offer=3',base+'&promo-code-plain=other',base+'&children=NaN','bad']) {
    assert.equal(previewRepair(pair(original,target),[promo]),null);
  }
  const family=pair(base+'&children=2&children-age=3,4',base);
  assert.equal(previewRepair(family,['children']),null);
  assert.ok(previewRepair(family,['children','children-age']));
});

test('profile validation limits scope, rejects unexpected fields and keeps text IDs',()=>{
  const rules=validateProfile({version:1,rules:{hotel:'https://HOTEL.example/booking/',pairs:['001/02','001/02'],promo:true}});
  assert.equal(rules.hotel,hotel);
  assert.deepEqual(rules.pairs,['001/02']);
  const violations=url=>readLink(url,undefined,rules).violations.map(v=>v.code);
  assert.deepEqual(violations(original+'&room-type=001&special-offer=02'),[]);
  assert.deepEqual(violations(original+'&be-room=1&be-offer=02'),['RULE_PAIR']);
  assert.deepEqual(violations(original+'&be-room=001&be-offer=02&special-offer=02'),['RULE_PAIR']);
  assert.deepEqual(violations(base),['RULE_PAIR','RULE_PROMO']);
  assert.deepEqual(violations('https://hotel.example/other'),['RULE_HOTEL']);
  assert.deepEqual(violations('https://hotel.example.evil/booking/'),['RULE_HOTEL']);
  for (const data of [{},null,{version:2,rules},{version:1,rules,history:[]},
    ...[{},[],{promo:1},{min:-1},{rate:22},{pairs:['1/2']},{hotel,pairs:['1-2']},{hotel,pairs:Array(201).fill('1/2')},
      {hotel,unknown:true},{hotel:original},{hotel:'https://user@hotel.example/'},{hotel:'javascript:alert(0)'}]
    .map(rules=>({version:1,rules}))]) assert.throws(()=>validateProfile(data));
});

test('10,000 reordered pairs plus a worst-case duplicate group stay linear in result size',()=>{
  const ids=Array.from({length:10000},(_,i)=>String(i).padStart(6,'0'));
  const a=rows(ids,original),b=rows(ids.slice().reverse());
  const pairs=matchRegistries(a,b);
  assert.equal(pairs.length,10000);
  for (const p of pairs) {
    assert.equal(p.before.line+p.after.line,10003);
    assert.equal(inspectMatch(p).status,'changed');
  }
  const duplicates=rows(Array(10000).fill('same'));
  const conflicts=matchRegistries(duplicates,duplicates);
  assert.equal(conflicts.length,20000);
  assert.ok(conflicts.every(p=>p.status==='conflict'));
});
