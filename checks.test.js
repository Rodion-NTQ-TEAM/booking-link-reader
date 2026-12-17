const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readLink,compareLinks,recoverable,restoreLink} = require('./reader');
const parse = query => readLink('https://hotel.example/?'+query,'2026-12-12');
const diff = (a,b) => compareLinks(parse(a),parse(b));
test('diagnostic codes do not depend on aliases, raw keys or user-supplied values',()=>{
  const codes=q=>parse(q).diagnostics.map(d=>d.code);
  assert.deepEqual(codes('special-offer=2&be-offer=1'),['CONFLICT_BE_OFFER']);
  assert.deepEqual(codes('be-offer=1&special-offer=2'),['CONFLICT_BE_OFFER']);
  assert.deepEqual(codes('date=2030-02-31&nights=0'),['DATE_INVALID','INVALID_NIGHTS']);
  const report=parse('utm_PRIVATE=&PRIVATE=x&PRIVATE=y&nights=2&promo-code-plain=PRIVATE');
  assert.doesNotMatch(JSON.stringify(report.diagnostics)+report.brief,/PRIVATE/);
  assert.match(report.brief,/\[REPEATED_KEY\]/);
  assert.deepEqual(codes('children=2&children-age=3'),['AGE_COUNT']);
});
test('flag missing separators without manufacturing a promo parameter',()=>{
  const query='be-offer=42promo-code-plain=PRIVATE';
  const report=readLink('https://hotel.example/?'+query,undefined,{promo:true});
  assert.match(report.separatorIssue,/пропущен/);
  assert.equal(report.rows.length,1);
  assert.equal(report.rows[0].value,'42promo-code-plain=PRIVATE');
  assert.equal(report.rows[0].severity,'warning');
  assert.equal(report.violations.length,1);
  assert.doesNotMatch(report.brief+parse(query+'&special-offer=7').warnings.join(' '),/PRIVATE/);
  assert.ok(diff(query,'special-offer=7').changes[0].masked);
  assert.deepEqual(recoverable(parse('nights=2'),report),[]);
  for (const q of ['date=2030-01-02nights=2','adults=2children=1','be-room=1%70ROMO-code-plain=PRIVATE'])
    assert.ok(parse(q).separatorIssue,q);
});
test('distinguish HTML separators from normal or encoded literals',()=>{
  for (const prefix of ['amp;','amp;amp;','AMP;']) {
    const query='be-offer=42&'+prefix+'promo-code-plain=PRIVATE';
    const report=parse(query);
    assert.match(report.separatorIssue,/HTML/);
    assert.ok(report.rows[1].suspect);
    assert.equal(report.rows[1].key,prefix+'promo-code-plain');
    assert.ok(diff(query,'be-offer=42').changes[0].masked);
  }
  for (const q of ['be-offer=42&promo-code-plain=PRIVATE','utm_source=42nights=2',
    'utm_campaign=a%26amp%3Bpromo-code-plain%3Db','be-offer=42nights%3D2','promo-code-plain=42nights=2'])
    assert.equal(parse(q).separatorIssue,undefined,q);
});
test('campaign issues cover missing and conflicting values and stay anonymous',()=>{
  const rules={min:3,rate:'818181',promo:true,campaign:true,source:true};
  const url='https://hotel.example/?be-offer=818181&nights=3&promo-code-plain=PRIVATE&utm_source=m&utm_campaign=w';
  const check=u=>readLink(u,undefined,rules);
  assert.equal(check(url).violations.length,0);
  assert.equal(check(url.replace('be-offer','special-offer')).violations.length,0);
  const report=check('https://hotel.example/?nights=2&utm_source=&be-offer=818181&special-offer=2');
  assert.equal(report.violations.length,5);
  assert.doesNotMatch(report.brief,/818181|PRIVATE/);
  assert.equal(readLink(url).violations.length,0);
});
test('checkout cannot exceed four-digit calendar years',()=>{
  const report=parse('date=9999-12-31&nights=1');
  assert.equal(report.departure,undefined);
  assert.match(report.errors[0],/календаря/);
});
test('recover selected values without re-encoding target or touching fragment',()=>{
  const result=restoreLink(parse('promo-code-plain=A%2BB%26C&nights=2&adults=3'),
    'https://hotel.example/?utm_source=a%20b&nights=4#tab',['promo-code-plain']);
  assert.equal(result.url,'https://hotel.example/?utm_source=a%20b&nights=4&promo-code-plain=A%2BB%26C#tab');
  assert.equal(result.report.rows.at(-1).value,'A+B&C');
  assert.ok(result.remaining.some(c=>c.key==='adults'));
});
test('do not transfer ambiguous, unknown, existing or tracking fields',()=>{
  const before=parse('a=1&adults=2&adults=2&be-room=4&room-type=4&be-offer=2&nights=2&utm_source=x');
  assert.deepEqual(recoverable(before,parse('special-offer=3&nights=5')),[]);
});
test('fill empty slots in place and append missing fields only',()=>{
  const result=restoreLink(parse('be-offer=42&adults=2&nights=3'),
    'https://hotel.example/?utm_source=a%20b&&%62e-offer=%20&adults#tab',['be-offer','adults','nights']);
  assert.equal(result.url,'https://hotel.example/?utm_source=a%20b&&be-offer=42&adults=2&nights=3#tab');
});
test('do not fill duplicate, alternate or differently cased slots',()=>{
  for (const q of ['be-offer=&be-offer=','special-offer=','BE-OFFER=','special-offer=1&be-offer='])
    assert.deepEqual(recoverable(parse('be-offer=42'),parse(q)),[]);
});
test('same id under an alias or repeated has no booking change',()=>{
  for (const q of ['special-offer=42','be-offer=42&be-offer=42']) {
    const report=diff('be-offer=42',q);
    assert.ok(report.changes.every(c=>c.group==='Формат ссылки'));
    assert.match(report.title,/совпадают/);
    assert.doesNotMatch(report.brief,/Удалено|Добавлено/);
  }
});
test('different id, conflict or unofficial name needs review',()=>{
  for (const q of ['room-type=5','be-room=4&be-room=5','tl-room=4','room-type='])
    assert.ok(diff('be-room=4',q).changes.some(c=>c.group==='Бронирование'));
});
test('public hotel corpus and generated alias comparisons',()=>{
  const sites=require('./hotel-links.json');
  const seen=new Set();
  assert.ok(new Set(sites.map(s=>new URL(s.source).hostname)).size>=15);
  for (const {source,links} of sites) {
    for (const link of links) {
      assert.equal(new URL(source).origin,new URL(link).origin);
      assert.ok(!seen.has(link));
      seen.add(link);
      const [,key,value]=link.match(/\?(room-type|tl-room|special-offer)=(\d+)$/);
      const report=readLink(link);
      assert.equal(report.rows.length,1);
      assert.equal(report.rows[0].label,key==='special-offer'?'Тариф':'Категория номера');
      assert.equal(report.rows[0].value,value);
      assert.equal(report.errors.length,0);
      if (key==='tl-room') { assert.ok(report.warnings.length); continue; }
      const alias=key==='room-type'?'be-room':'be-offer';
      const renamed=readLink(link.replace('?'+key+'=','?'+alias+'='));
      assert.match(compareLinks(report,renamed).title,/совпадают/);
    }
  }
  assert.equal(seen.size,117);
});
test('do not transfer across origins or paths',()=>{
  for (const target of ['https://other.example/','https://hotel.example/other','http://hotel.example/'])
    assert.throws(()=>restoreLink(parse('adults=2'),target,['adults']));
});
test('require compatible ages and child count in the resulting link',()=>{
  const before=parse('children=2&children-age=3,7');
  assert.throws(()=>restoreLink(before,'https://hotel.example/',['children']));
  assert.equal(restoreLink(before,'https://hotel.example/',['children','children-age']).report.warnings.length,0);
});
test('respect field limit after restoration',()=>{
  assert.throws(()=>restoreLink(parse('nights=2'),'https://hotel.example/?'+'x=1&'.repeat(250),['nights']),/250/);
});
test('restore into empty query and preserve question marks in values',()=>{
  for (const suffix of ['', '?', '?a=?', '?a=1&', '#tab']) {
    const result=restoreLink(parse('adults=2'),'https://hotel.example/'+suffix,['adults']);
    assert.equal(result.report.rows.at(-1).key,'adults');
  }
});
test('bound URL size independently of field count',()=>{
  const prefix='https://hotel.example/?x=';
  const url=prefix.padEnd(65536,'a');
  assert.equal(readLink(url).rows.length,1);
  assert.throws(()=>readLink(url+'a'),/65 536/);
  assert.throws(()=>readLink(prefix+'а'.repeat(2000000)),/65 536/);
});
test('reject incomplete addresses and non-text history entries',()=>{
  assert.equal(parse('q=a\\b').rows[0].value,'a\\b');
  for (const value of [null,{},[],123,'https:///hotel.example','https://hotel.example\\booking'])
    assert.throws(()=>readLink(value));
});
test('flag lost and blank booking values only',()=>{
  const result=diff('be-offer=SECRET&promo-code-plain=CODE&utm_medium=M&x=1','be-offer=%20');
  assert.deepEqual(result.priority,['В новой ссылке нет значений для полей «Тариф», «Промокод».']);
  assert.doesNotMatch(result.brief,/SECRET|CODE/);
});
test('a different valid alias is not a lost condition',()=>{
  assert.deepEqual(diff('special-offer=4&be-room=1','be-offer=4&room-type=1').priority,[]);
});
test('the same departure does not trigger a date warning',()=>{
  assert.deepEqual(diff('date=2028-02-28&nights=2','date=2028-02-29&nights=1').priority,[]);
});
test('changed departure is explained without copying dates',()=>{
  const report=diff('date=2028-02-28&nights=2','date=2028-02-28&nights=3');
  assert.match(report.brief,/дата выезда/);
  assert.doesNotMatch(report.brief,/2028/);
});
test('new errors rank ahead of other warnings',()=>{
  assert.match(diff('nights=2&adults=2','nights=-1').priority[0],/ошибки/);
});
test('long tracking lists are counted without exposing keys',()=>{
  const report=diff('',Array.from({length:200},(_,i)=>'utm_SECRET'+i+'=value').join('&'));
  assert.match(report.brief,/Метка кампании × 200/);
  assert.doesNotMatch(report.brief,/SECRET|value/);
  assert.ok(report.brief.length<500);
});
test('250 distinct fields per side and no overlap',()=>{
  const query = prefix => Array.from({length:250},(_,i)=>prefix+i+'=1').join('&');
  const {changes}=diff(query('x'),query('y'));
  assert.equal(changes.length,500);
  assert.equal(changes.filter(c=>c.status==='Удалено').length,250);
});
test('fragment differences are visible without exposing the fragment',()=>{
  const result=diff('a=1#SECRET','a=1#OTHER');
  assert.match(result.title,/фрагмент/);
  assert.doesNotMatch(JSON.stringify(result),/SECRET|OTHER/);
});
test('matching errors do not look like a clean result',()=>{
  const result=diff('nights=-1','nights=-1');
  assert.match(result.title,/ошибки/);
  assert.match(result.brief,/целое число/);
});
test('parameter order and equivalent encoding do not matter',()=>{
  assert.deepEqual(diff('a=x+y&nights=2','nights=2&a=x%20y').changes,[]);
});
test('missing, empty and changed fields are distinct',()=>{
  const {changes}=diff('a=&nights=2','nights=3&b=');
  assert.deepEqual(changes.map(c=>c.status),['Удалено','Изменено','Добавлено']);
  assert.deepEqual(changes[0].left,['']);
});
test('repeated values keep order and multiplicity',()=>{
  assert.equal(diff('a=1&a=2','a=2&a=1').changes.length,1);
  assert.equal(diff('a=1&a=1','a=1').changes.length,1);
});
test('tracking-only changes get a separate verdict',()=>{
  assert.match(diff('utm_source=1','utm_source=2').title,/только UTM/);
});
test('one-to-one renames show both keys in one row in either direction',()=>{
  for (const [a,b] of [['be-room','room-type'],['special-offer','be-offer']]) {
    const result=diff(a+'=1',b+'=1');
    assert.equal(result.changes.length,1);
    assert.equal(result.changes[0].status,'Смена имени');
    assert.ok(result.brief.includes(a+' → '+b));
    const reverse=diff(b+'=1',a+'=2');
    assert.equal(reverse.changes.length,1);
    assert.equal(reverse.changes[0].key,b);
    assert.equal(reverse.changes[0].newKey,a);
    assert.equal(reverse.changes[0].group,'Бронирование');
    assert.deepEqual(reverse.changes[0].right,['2']);
  }
});
test('ambiguous alias groups retain all input values',()=>{
  const {changes}=diff('be-room=1&be-room=2','room-type=1');
  assert.equal(changes.length,2);
  assert.deepEqual(changes[0].left,['1','2']);
  assert.ok(changes.every(c=>!c.newKey));
});
test('matching aliases on both sides do not create a rename',()=>{
  const q='be-offer=1&special-offer=1';
  assert.deepEqual(diff(q,q).changes,[]);
});
test('summary excludes address, unknown names and values',()=>{
  const result=compareLinks(parse('promo-code-plain=SECRET'),readLink('https://secret.example/?SECRET=SECRET'));
  assert.match(result.title,/сайт/);
  assert.doesNotMatch(result.brief,/secret/i);
});
for (const query of ['children=2','children-age=4,9','arrival-day-of-week=abc',
  'utm_source=%20','nights=2&nights=2','utm_medium=a&utm_medium=b']) {
  test('review incomplete or repeated '+query,()=>assert.ok(parse(query).warnings.length));
}
test('no ages needed for zero children',()=>assert.deepEqual(parse('children=0').warnings,[]));
test('mask mixed case and encoded promo names without accepting misspellings',()=>{
  const {isPromo}=require('./reader');
  const [row]=parse('%20PROMO-code-PLAIN%20=secret').rows;
  assert.ok(row.unknown && isPromo(row.key));
});
test('bound work on oversized reports',()=>{
  assert.equal(parse('a=1&'.repeat(250)).rows.length,250);
  assert.throws(()=>parse('a=1&'.repeat(10000)),/250/);
});
test('checkout still calculated when guest data needs correction',()=>{
  const result = parse('date=2028-02-28&nights=2&adults=invalid');
  assert.equal(result.departure, '2028-03-01');
  assert.equal(result.errors.length, 1);
});
for (const query of ['date=2027-02-29&nights=1','date=2028-02-29&nights=0',
  'date=2028-02-29&nights=2&nights=3','date=2028-02-29&nights=1&arrival-date-offset=%2B3']) {
  test('no misleading departure '+query,()=>assert.equal(parse(query).departure,undefined));
}
test('an invalid guest count does not also trigger an age mismatch',()=>{
  assert.deepEqual(parse('children=abc&children-age=3').warnings,[]);
});
test('offset hint preserves the number of days',()=>{
  assert.match(parse('arrival-date-offset=+12').warnings[0],/%2B12/);
  assert.ok(parse('arrival-date-offset=never').warnings.length);
});
for (const query of ['date=2026-02-29','date=2027-04-31','date=2027-13-01','date=2027-00-05',
  'date=12.12.2026','nights=0','nights=-2','nights=1.5','adults=0','adults=-1','children=-1',
  'children=1.2','children-age=3,,5','children-age=-1','q=%xx','q=%C3','nights=9007199254740993']) {
  test('invalid '+query,()=>assert.ok(parse(query).errors.length));
}
for (const query of ['date=2026-11-30','nights=','adults=1&adults=2','children=0&children-age=3',
  'children=2&children-age=7','be-room=1&room-type=2','arrival-date-offset=+3','nigthts=1',
  'date=2027-01-01&arrival-date-offset=%2B3','adult=2','promo-code-plain=A&promo-code-plain=B']) {
  test('review '+query,()=>assert.ok(parse(query).warnings.length));
}
for (const [date,end] of [['2028-02-28','2028-02-29'],['2026-12-31','2027-01-01'],['2027-04-30','2027-05-01']]) {
  test('checkout '+date,()=>assert.equal(parse('date='+date+'&nights=1').departure,end));
}
test('real room links from Ranovsky Park',()=>{
  for (const id of [208940,208941,208943,208945,208947,213171,213332,217496,217498,217691]) {
    const report=readLink('https://ranovsky-park.ru/reservation?tl-room='+id);
    assert.equal(report.rows[0].label,'Категория номера');
    assert.equal(report.rows[0].value,String(id));
  }
});
test('long Cyrillic input',()=>assert.equal(parse('utm_campaign='+'я'.repeat(50000)).rows[0].value.length,50000));
test('10,000 generated campaigns',()=>{
  for (let i=1;i<=10000;i++) {
    const result=parse('be-offer='+i+'&nights='+i+'&adults=2&promo-code-plain=%2B'+i);
    assert.deepEqual(result.errors,[]);
    assert.equal(result.rows[3].value,'+'+i);
    assert.equal(result.rows[0].value,String(i));
  }
});

test('share only trusted labels and instructions',()=>{
  const result=readLink('https://private.example/SECRET?promo-code-plain=SECRET&be-room=SECRET&room-type=OTHER&utm_SECRET=&arrival-date-offset=+387&SECRET=1&SECRET=1');
  assert.doesNotMatch(result.brief,/SECRET|OTHER|private|387/);
  assert.match(result.brief,/Категория номера/);
  assert.equal(result.rows[1].severity,'warning');
  assert.equal(result.rows[2].severity,'warning');
});
test('errors take precedence over field warnings',()=>{
  const report=parse('children=-1&children=1&adults=2');
  assert.match(report.verdict,/Исправьте/);
  assert.deepEqual(report.rows.map(r=>r.severity),['error','error',undefined]);
});
test('no green verdict for tracking alone',()=>{
  assert.equal(parse('utm_source=email').hasBooking,false);
  assert.match(parse('utm_source=email').brief,/не распознаны/);
});
