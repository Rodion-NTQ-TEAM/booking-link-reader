const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readLink} = require('./reader');
const parse = query => readLink('https://hotel.example/?'+query,'2026-12-12');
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
