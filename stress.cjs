// Offline workload. Never fetch the addresses passed to the reader.
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');
const {readLink,compareLinks,restoreLink} = require('./reader');
const root = 'https://hotel.example/?';
const parse = query => readLink(root+query,'2026-12-12');
const times = [];
for (let batch=0; batch<100; batch++) {
  const start = performance.now();
  for (let i=0; i<500; i++) {
    const n = batch*500+i;
    const tracking = 'utm_source='+['email','%D0','%20','%ZZ','中文','лето',''][n%7];
    const query = 'date=2028-02-28&nights='+(n%20+1)+'&adults=2&promo-code-plain=PRIVATE'+n;
    const left = parse(query+'&'+tracking);
    const right = parse(tracking+'&'+query+(n%2 ? '&children=1' : ''));
    const result = compareLinks(left,right);
    assert.equal(result.changes.length,n%2);
    assert.equal(left.departure,right.departure);
    assert.doesNotMatch(result.brief,/PRIVATE/);
  }
  times.push(performance.now()-start);
}
times.sort((a,b)=>a-b);
console.log('100000 parses, 50000 comparisons:',Math.round(times.reduce((a,b)=>a+b)),'ms, p95 per 500 pairs:',Math.round(times[94]),'ms');
for (let i=0;i<10000;i++) {
  const promo = ['ЛЕТО','A+B','x&y','A#1','50%'][i%5]+i;
  const result = restoreLink(parse('promo-code-plain='+encodeURIComponent(promo)+'&adults=2'),
    root+'nights=3&utm_campaign='+i+'#tab',['promo-code-plain']);
  assert.equal(result.report.rows.at(-1).value,promo);
  assert.equal(result.report.rows.length,3);
  assert.equal(result.report.fragment,'#tab');
  assert.ok(result.remaining.some(c=>c.key==='adults'));
}
console.log('10000 selective restorations passed');

async function browserLoad() {
  const browser = await chromium.launch({channel:process.env.CI ? undefined : 'chrome'});
  try {
    const context = await browser.newContext({viewport:{width:360,height:800}});
    const errors = [];
    context.on('page',page=>page.on('pageerror',error=>errors.push(error.message)));
    context.on('request',req=>{ if (!req.url().startsWith('file:')) errors.push(req.url()); });
    const page = await context.newPage();
    const local = pathToFileURL('index.html').href;
    await page.goto(local);
    await page.evaluate(()=>localStorage.setItem('reader-history',JSON.stringify([null, {}, ...Array(10000).fill('invalid')])));
    await page.reload();
    assert.equal(await page.locator('#history button').count(),0);
    await page.click('summary');
    await page.check('#remember');
    for (let n=1;n<=12;n++) {
      await page.fill('#url',root+'nights='+n);
      await page.click('#single .primary');
    }
    assert.equal(await page.locator('#history button').count(),10);
    const other = await context.newPage();
    await other.goto(local);
    assert.equal(await other.locator('#history button').count(),10);
    await page.uncheck('#remember');
    await other.waitForFunction(()=>!document.getElementById('remember').checked,null,{timeout:5000});
    assert.equal(await other.locator('#history button').count(),0);
    await other.close();
    await page.fill('#url',root+'x='+'я'.repeat(65536));
    assert.match(await page.innerText('#notice'),/65 536/);
    await page.fill('#url',root+'adults=2'+' '.repeat(65536));
    assert.match(await page.innerText('#notice'),/65 536/);
    await page.click('#reset');
    assert.equal(await page.locator('#params').textContent(),'');
    await page.evaluate(()=>{
      Object.defineProperty(navigator,'clipboard',{value:{
        readText:()=>new Promise(resolve=>{window.finishPaste=resolve;})
      }});
    });
    await page.click('#paste');
    await page.fill('#url',root+'adults=4');
    await page.evaluate(root=>window.finishPaste(root+'adults=1'),root);
    assert.equal(await page.inputValue('#url'),root+'adults=4');
    await page.click('#paste');
    await page.click('#reset');
    await page.evaluate(root=>window.finishPaste(root+'adults=1'),root);
    assert.equal(await page.inputValue('#url'),'');
    await page.click('#compareMode');
    const result = await page.evaluate(root=>{
      function fill(id,prefix) {
        const field = document.getElementById(id);
        field.value = root+Array.from({length:250},(_,i)=>prefix+i+'=1').join('&');
        field.dispatchEvent(new Event('input'));
      }
      fill('before','x');
      const start = performance.now();
      fill('after','y');
      const width = document.documentElement.scrollWidth;
      return {changes:document.querySelectorAll('.change').length, width, ms:Math.round(performance.now()-start)};
    },root);
    assert.equal(result.changes,500);
    assert.equal(result.width,360);
    console.log('Mobile render including layout:',result);
    await page.click('#pairReset');
    assert.equal(await page.locator('.change').count(),0);
    await page.evaluate(root=>localStorage.setItem('reader-history',JSON.stringify([root+'promo-code-plain=PRIVATE'])),root);
    await page.reload();
    await page.locator('details').evaluate(node=>node.open=true);
    await page.click('#history button');
    assert.doesNotMatch(await page.innerText('body'),/PRIVATE/);
    assert.doesNotMatch(await page.inputValue('#url'),/PRIVATE/);
    await page.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw Error('Storage disabled');}}));
    await page.reload();
    await page.locator('details').evaluate(node=>node.open=true);
    await page.check('#remember');
    assert.match(await page.innerText('#historyStatus'),/недоступно/);
    await page.fill('#url',root+'adults=2');
    assert.match(await page.innerText('#stay'),/Взрослых/);
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
}
browserLoad().catch(error=>{console.error(error);process.exitCode=1;});
