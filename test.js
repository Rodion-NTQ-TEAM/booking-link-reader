const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readLink,examples} = require('./reader');
test('four illustrative campaigns',()=>{
  const [family,promo,plus,conflict] = examples.map(e=>readLink(e.url));
  assert.equal(family.rows.find(r=>r.key==='children-age').value,'4,9');
  assert.deepEqual(promo.warnings,[]);
  assert.equal(promo.rows.find(r=>r.key==='arrival-date-offset').value,'+2');
  assert.equal(plus.rows[1].value,' 2');
  assert.match(plus.warnings[0],/%2B/);
  assert.match(conflict.warnings[0],/42, 81/);
});
test('keeps duplicates, fragment separate, Unicode and empty fields',()=>{
  const r=readLink('https://hotel.example/?be-room=8&room-type=8&q=Ё&adults=#nights=3');
  assert.equal(r.rows.length,4); assert.equal(r.rows[2].value,'Ё'); assert.equal(r.warnings.length,2);
  assert.deepEqual(readLink('https://hotel.example/').rows,[]);
});
test('rejects invalid URLs',()=>{ for(const s of ['oops','file:///abc','https://user:pass@example.org']) assert.throws(()=>readLink(s)); });
