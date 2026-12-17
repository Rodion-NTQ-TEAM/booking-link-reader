// Offline workload. Never fetch the addresses passed to the reader.
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');
const {readLink,compareLinks,restoreLink,recoverable} = require('./reader');
const {readDraft,buildBooking}=require('./builder');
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
const draft=readDraft(root+'room-type=123&source=mail%20list#form');
const builderStart=performance.now();
for (let i=0;i<10000;i++) {
  const promo='Тест+&/%#'+i;
  const result=buildBooking(draft,{...draft.values,'arrival-date-offset':String(i+1),
    nights:'3',adults:'2','promo-code-plain':promo,utm_campaign:'sale'+i});
  assert.equal(result.errors.length,0);
  assert.ok(result.url.includes('source=mail%20list'));
  const roundTrip=readDraft(result.url);
  assert.equal(roundTrip.values['promo-code-plain'],promo);
  assert.equal(roundTrip.values['arrival-date-offset'],'+'+(i+1));
  assert.equal(buildBooking(roundTrip,roundTrip.values).url,result.url);
}
console.log('10000 builds, imports and rebuilds:',Math.round(performance.now()-builderStart),'ms');

const hotels = require('./hotel-links.json').flatMap(site=>site.links.map(url=>readLink(url)));
let comparisons=0, filled=0;
for (const left of hotels) {
  for (const right of hotels) {
    const result = compareLinks(left,right);
    assert.equal(result.changes.length===0,left===right);
    assert.equal(result.changes.some(c=>c.group==='Адрес'),left.address!==right.address);
    assert.equal(recoverable(left,right).length,0);
    assert.ok(!result.brief.includes(left.address));
    comparisons++;
  }
  const {key,value}=left.rows[0];
  if (key==='tl-room') continue;
  for (const slot of [key,key+'=',key+'=%20',key+'=+',key+'=%09']) {
    const target=left.address+'?utm_source=a%20b&&'+slot+'&adults=2#tab';
    const result=restoreLink(left,target,[key]);
    assert.equal(result.url,left.address+'?utm_source=a%20b&&'+key+'='+value+'&adults=2#tab');
    assert.equal(recoverable(left,result.report).length,0);
    filled++;
  }
}
console.log(comparisons,'ordered hotel pairs and',filled,'generated empty slots passed');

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
    await page.click('#single summary');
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
    // Issue writes in both tabs without waiting for the storage events between clicks.
    for (let i=0;i<100;i++) {
      await Promise.all([page,other].map((tab,j)=>tab.evaluate(name=>{
        const select=document.querySelector('#template');
        select.selectedIndex=1;
        select.dispatchEvent(new Event('change'));
        document.querySelector('#ruleName').value=name;
        document.querySelector('#saveRule').click();
      },'test-'+i+'-'+j)));
    }
    await page.reload();
    const saved=await page.locator('#template option').allTextContents();
    assert.equal(new Set(saved.filter(name=>name.startsWith('test-'))).size,200);
    console.log('200 distinct template writes across two tabs survived reload.');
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
    assert.equal(result.changes,20);
    assert.equal(result.width,360);
    assert.match(await page.innerText('#counts'),/500/);
    assert.match(await page.inputValue('#pairBrief'),/× 250/);
    console.log('Mobile initial render including layout:',result);
    const expand = page.locator('.moreChanges summary');
    await expand.click();
    await page.waitForFunction(()=>document.querySelectorAll('.change').length===500);
    assert.equal(await page.locator('.change:visible').count(),500);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),360);
    await expand.click();
    await expand.click();
    assert.equal(await page.locator('.change').count(),500);
    console.log('All 500 differences visible after expanding twice');
    await page.click('#pairReset');
    assert.equal(await page.locator('.change').count(),0);
    await page.click('#batchMode');
    const csv='id;url\n'+Array.from({length:10000},(_,i)=>i+';'+root+'be-offer='+i%5000).join('\n');
    const loaded=performance.now();
    await page.setInputFiles('#csv',{name:'large.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
    await page.locator('#column').waitFor();
    await page.click('#runBatch');
    await page.locator('#batchReport').waitFor();
    console.log('10000 CSV rows including file import and first page:',Math.round(performance.now()-loaded),'ms');
    assert.deepEqual(await page.locator('#totals strong').allTextContents(),['10000','0','0','10000','5000']);
    assert.equal(await page.locator('.batchRow').count(),25);
    await page.fill('#lineNumber','10001');
    await page.press('#lineNumber','Enter');
    assert.equal(await page.locator('#entries [aria-current]').getAttribute('data-line'),'10001');
    assert.match(await page.innerText('#range'),/9976–10000/);
    await page.fill('#lineNumber','2');
    await page.press('#lineNumber','Enter');
    assert.equal(await page.locator('#entries [aria-current]').getAttribute('data-line'),'2');
    const metrics=await page.evaluate(()=>{
      const start=performance.now();
      const report=makeReport(filtered);
      const csv=csvText(report);
      const xlsx=workbook(report);
      return {ms:Math.round(performance.now()-start),lines:csv.split('\r\n').length-2,bytes:xlsx.length};
    });
    assert.equal(metrics.lines,10000);
    assert.ok(metrics.bytes>10000);
    console.log('Combined CSV and Excel export:',metrics);
    await page.click('#nextBatch');
    assert.match(await page.innerText('#range'),/26–50/);
    await page.click('#prevBatch');
    await page.click('#totals button:last-child');
    assert.match(await page.innerText('#entries'),/Повтор строки 2\b/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.click('#rulesToggle');
    await page.fill('#ruleRate','77');
    await page.click('#rulesForm .primary');
    await page.waitForSelector('#totals button:nth-child(6)');
    assert.deepEqual(await page.locator('#totals strong').allTextContents(),['10000','0','9998','2','5000','9998']);
    await page.click('#totals button:last-child');
    assert.equal(await page.evaluate(()=>makeReport(filtered)[1].rows.length),9998);
    await page.click('#rulesActive button');
    await page.waitForSelector('#totals strong');
    assert.deepEqual(await page.locator('#totals strong').allTextContents(),['10000','0','0','10000','5000']);
    await page.evaluate(()=>{
      document.getElementById('runBatch').click();
      document.getElementById('clearBatch').click();
    });
    await page.click('#sampleBatch');
    assert.equal(await page.locator('.batchRow').count(),5);
    await page.evaluate(root=>localStorage.setItem('reader-history',JSON.stringify([root+'promo-code-plain=PRIVATE'])),root);
    await page.reload();
    await page.locator('#single details').evaluate(node=>node.open=true);
    await page.click('#history button');
    assert.doesNotMatch(await page.innerText('body'),/PRIVATE/);
    assert.doesNotMatch(await page.inputValue('#url'),/PRIVATE/);
    await page.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw Error('Storage disabled');}}));
    await page.reload();
    await page.locator('#single details').evaluate(node=>node.open=true);
    await page.check('#remember');
    assert.match(await page.innerText('#historyStatus'),/недоступно/);
    await page.click('#rulesToggle');
    await page.selectOption('#template','1');
    await page.fill('#ruleName','Offline');
    await page.click('#saveRule');
    assert.match(await page.innerText('#ruleNotice'),/недоступно/);
    await page.click('#rulesForm .primary');
    assert.match(await page.innerText('#report'),/Кампания · Нужен промокод/);
    await page.fill('#url',root+'adults=2');
    assert.match(await page.innerText('#stay'),/Взрослых/);
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
}
browserLoad().catch(error=>{console.error(error);process.exitCode=1;});
