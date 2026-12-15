const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readDraft,buildBooking}=require('./builder');
const {readLink,examples}=require('./reader');
const root='https://hotel.example/booking/';
const build=values=>buildBooking(readDraft(root),values);
const params=result=>new URL(result.url).searchParams;

test('calendar support agrees between reader and editor at year boundaries',()=>{
  for (const date of ['0001-01-01','0099-12-31','2000-02-29','9999-12-31']) {
    const url=root+'?date='+date;
    assert.deepEqual(readLink(url).errors,[]);
    assert.equal(readDraft(url).values.date,date);
  }
  for (const date of ['0000-01-01','1900-02-29','2100-02-29']) {
    const url=root+'?date='+date;
    assert.ok(readLink(url).errors.length);
    assert.throws(()=>readDraft(url),/дату/);
  }
});

test('refuse damaged separators before importing values into visible fields',()=>{
  for (const query of ['be-offer=42promo-code-plain=PRIVATE','nights=1&amp;promo-code-plain=PRIVATE'])
    assert.throws(()=>readDraft(root+'?'+query),error=>/разделител/.test(error.message) && !error.message.includes('PRIVATE'));
});

test('create an absolute stay across a leap day',()=>{
  const result=build({date:'2028-02-28',nights:'2',adults:'2',children:'2','children-age':'4, 9','be-room':'20','be-offer':'15'});
  assert.deepEqual(result.errors,[]);
  assert.equal(result.report.departure,'2028-03-01');
  assert.equal(params(result).get('children-age'),'4,9');
  assert.equal(params(result).size,7);
});
test('positive offset preserves plus without inventing a fixed checkout',()=>{
  const result=build({'arrival-date-offset':'2',nights:'3'});
  assert.match(result.url,/arrival-date-offset=%2B2/);
  assert.equal(result.report.departure,undefined);
  assert.deepEqual(result.errors,[]);
});
test('no manual percent encoding required',()=>{
  const promo='ЛЕТО +5 & #50%';
  const result=build({'promo-code-plain':promo,utm_source:'email',utm_medium:'письмо',utm_campaign:'Лето #1',utm_content:'a+b',utm_term:'50%'});
  assert.equal(params(result).get('promo-code-plain'),promo);
  assert.equal(params(result).get('utm_content'),'a+b');
  assert.equal(params(result).get('utm_term'),'50%');
  assert.doesNotMatch(result.preview,/%D0%9B%D0%95/);
  assert.match(result.preview,/••••••/);
  assert.doesNotMatch(result.report.brief,/ЛЕТО/);
});
test('preserve unedited aliases and extra query bytes before the fragment',()=>{
  const source=root+'?special-offer=007&x=a%20b&room-type=10&x=a+b&promo-code-plain=A%2bB#tab';
  const draft=readDraft(source);
  assert.equal(draft.base,root+'?x=a%20b&x=a+b#tab');
  assert.equal(buildBooking(draft,draft.values).url,source);
  const result=buildBooking(draft,{...draft.values,'be-room':'25',nights:'2'});
  assert.equal(result.url,source.replace('type=10','type=25').replace('#','&nights=2#'));
  assert.equal(params(result).get('promo-code-plain'),'A+B');
  assert.doesNotMatch(result.preview,/A%2bB/);
});
test('clearing a field removes the entire parameter',()=>{
  const draft=readDraft(root+'?nights=3&adults=2#stay');
  assert.equal(buildBooking(draft,{...draft.values,nights:''}).url,root+'?adults=2#stay');
});
test('round trip all 117 public hotel links',()=>{
  const urls=require('./hotel-links.json').flatMap(site=>site.links);
  assert.equal(urls.length,117);
  for (const url of urls) {
    const draft=readDraft(url);
    const result=buildBooking(draft,draft.values);
    assert.equal(result.url,url);
    assert.deepEqual(result.errors,[]);
  }
});
test('parser examples round trip and conflicting offer rejects',()=>{
  for (const example of examples.slice(0,2)) {
    const draft=readDraft(example.url);
    assert.equal(buildBooking(draft,draft.values).url,example.url);
  }
  const plus=readDraft(examples[2].url);
  assert.ok(buildBooking(plus,plus.values).errors.length);
  assert.throws(()=>readDraft(examples[3].url),/несколько/);
});
test('reject ambiguous dates, malformed input or credentials before import',()=>{
  for (const query of ['date=2027-02-29','date=2028-02-01&arrival-date-offset=4','date=0000-01-01',
    'children=2&children=1','utm_source=%FF','PROMO-code-PLAIN=C','utm_campaign=x%0Ay']) {
    assert.throws(()=>readDraft(root+'?'+query),query);
  }
  assert.throws(()=>readDraft('https://name:password@hotel.example/'));
});
test('block mixed booking conditions and incomplete child ages',()=>{
  for (const fields of [{nights:'0'},{adults:'-2'},{children:'3','children-age':'7,8'},
    {'children-age':'9'},{date:'2028-02-01','arrival-date-offset':'2'},{'promo-code-plain':'  '}])
    assert.ok(build(fields).errors.length);
  assert.ok(buildBooking(readDraft(root+'?tl-room=10'),{'be-room':'11'}).errors.length);
  assert.ok(buildBooking(readDraft(root+'?arrival-day-of-week=2'),{date:'2028-02-01'}).errors.length);
});
test('respect size limits after encoding and adding fields',()=>{
  assert.throws(()=>build({'promo-code-plain':'я'.repeat(16000)}),/65 536/);
  assert.throws(()=>buildBooking(readDraft(root+'?'+'q=1&'.repeat(250)),{adults:'2'}),/250/);
  assert.equal(readLink(build({children:'0'}).url).rows[0].value,'0');
});
