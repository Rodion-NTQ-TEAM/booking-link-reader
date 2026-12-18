const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const out='dist/checks/';
const campaigns=['00042','Зима; "A" & +','=1+2','-10','@name'];
const cases=['date=2030-02-31','children=2&children-age=3','nights=2','adults=2','nights=3'];
const csv=['URL',...Array.from({length:1000},(_,i)=>{
  const j=i%500;
  return 'https://private.example/?be-offer='+j+'&'+cases[j%5]+'&promo-code-plain=PRIVATE&utm_campaign='+encodeURIComponent(campaigns[j%5]);
})].join('\n');

async function exercise(browser,offline) {
  const context=await browser.newContext({offline});
  const page=await context.newPage();
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  if (!offline) {
    // Serve only the application's static files at a synthetic origin.
    await context.route('**/*',route=>{
      const {origin,pathname}=new URL(route.request().url());
      if (origin!=='https://reader.example' || !/^\/(index\.html|style\.css|[a-z-]+\.js|vendor\/fflate-0\.8\.4\.js)$/.test(pathname)) {
        errors.push(pathname);
        return route.abort();
      }
      return route.fulfill({path:path.resolve(pathname.slice(1))});
    });
  }
  try {
    await page.goto(offline ? pathToFileURL('dist/offline/index.html').href : 'https://reader.example/index.html?lang=en');
    await page.click('#batchMode');
    await page.setInputFiles('#csv',{name:'data.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
    await page.waitForSelector('#column option',{state:'attached'});
    await page.click('#runBatch');
    await page.waitForSelector('#batchReport');
    assert.deepEqual(await page.locator('#totals strong').allTextContents(),['1000','200','200','600','500']);
    await page.evaluate(()=>{
      window.sent=[];
      window.Worker=class extends window.Worker {
        postMessage(message) {
          window.sent.push(JSON.stringify(message));
          super.postMessage(message);
        }
      };
      window.localWorkbook=workbook;
      window.workbook=()=>{throw Error('Unexpected fallback');};
    });
    const save=async(name,excel)=>{
      const [download]=await Promise.all([page.waitForEvent('download'),page.click(excel?'#saveExcel':'#saveCsv')]);
      assert.equal(await download.failure(),null);
      await download.saveAs(out+name+(excel?'.xlsx':'.csv'));
    };
    const name=offline?'private':'english';
    await save(name,true);
    await save(name,false);
    assert.equal(await page.evaluate(()=>sent.length),1);
    assert.doesNotMatch(await page.evaluate(()=>sent[0]),/https?:|private\.example|PRIVATE|Зима|00042|@name/);
    await page.check('#includeNames');
    if (offline) {
      await save('named',true);
      await save('named',false);
      assert.doesNotMatch(await page.evaluate(()=>sent[1]),/https?:|PRIVATE/);
    }
    await page.uncheck('#includeNames');
    await page.evaluate(()=>{
      window.workbook=window.localWorkbook;
      window.Worker=class {constructor(){throw Error('Workers unavailable');}};
    });
    await save('fallback-'+name,true);
    assert.ok(fs.readFileSync(out+name+'.xlsx').equals(fs.readFileSync(out+'fallback-'+name+'.xlsx')));
    // Hold a result until the user changes the filter or stops the job.
    await page.evaluate(()=>{
      window.Worker=class {
        postMessage() {window.pending=this;}
        terminate() {this.stopped=true;}
      };
      window.clicks=0;
      HTMLAnchorElement.prototype.click=()=>{window.clicks++;};
    });
    for (const selector of ['#cancelExport','#totals button:last-child','#includeNames','#clearBatch']) {
      await page.evaluate(()=>{window.pending=null;});
      await page.click('#saveExcel');
      await page.waitForFunction(()=>window.pending!==null);
      assert.ok(await page.isDisabled('#saveCsv'));
      await page.click(selector);
      assert.ok(await page.evaluate(()=>{
        pending.onmessage({data:{bytes:new Uint8Array([0])}});
        return pending.stopped && clicks===0;
      }));
      assert.ok(await page.isHidden('#cancelExport'));
    }
    assert.deepEqual(errors,[]);
  } finally { await context.close(); }
}

(async()=>{
  fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch(process.env.CI ? {} : {channel:'chrome'});
  try {
    await exercise(browser,true);
    await exercise(browser,false);
    await require('./tests/registry-export.cjs')(browser,out);
    console.log('Offline and site worker exports, privacy, cancellation and late responses passed.');
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
