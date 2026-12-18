const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const fs=require('node:fs');

module.exports=async function registryExport(browser,out) {
  const page=await browser.newPage({offline:true});
  const errors=[];
  page.setDefaultTimeout(30000);
  page.on('pageerror',error=>errors.push(error.message));
  try {
    await page.goto(pathToFileURL('dist/offline/index.html').href);
    page.on('request',req=>{if (/^https?:/.test(req.url())) errors.push(req.url());});
    await page.click('#registryMode');
    const n=10000;
    const url='https://private.example/?adults=2&nights=3';
    const id=i=>String(i).padStart(6,'0');
    const before=['ID;URL',...Array.from({length:n},(_,i)=>id(i)+';'+url+'&promo-code-plain=PRIVATE'+i)].join('\r\n');
    const after=['URL\tID\tComment',...Array.from({length:n},(_,i)=>url+'\t'+id(n-1-i)+'\t'+(i ? '=1+2' : '" line 1\nline 2 "'))].join('\n');
    const upload=(selector,name,content)=>page.setInputFiles(selector,{name,mimeType:'text/plain',buffer:Buffer.from(content)});
    const save=async(selector,name)=>{
      const [download]=await Promise.all([page.waitForEvent('download'),page.click(selector)]);
      assert.equal(await download.failure(),null);
      await download.saveAs(out+name);
    };
    await page.evaluate(()=>{
      window.sent=[];
      window.Worker=class extends window.Worker {
        postMessage(message) {
          window.sent.push(/PRIVATE|private\.example|=1\+2/.test(JSON.stringify(message)));
          super.postMessage(message);
        }
      };
      window.workbook=()=>{throw Error('Unexpected fallback');};
    });
    let started=Date.now();
    await upload('#oldFile','input.csv',before);
    await upload('#newFile','output.tsv',after);
    await page.waitForFunction(()=>el('oldId').value==='0' && el('newId').value==='1');
    await page.click('#runRegistry');
    await page.waitForSelector('#registryReport');
    console.log('10,000 reordered pairs with both imports and render, ms',Date.now()-started);
    assert.deepEqual(await page.locator('#registryTotals strong').allTextContents(),['10000','10000','0','0','0','0','0']);
    assert.equal(await page.locator('.registryRow').count(),25);
    await page.click('#nextRegistry');
    assert.match(await page.innerText('#registryRange'),/26–50/);
    await page.click('#registryTotals [value=changed]');
    await page.selectOption('#registryReason','promo');
    await save('#registryExcel','diff.xlsx');
    await save('#registryCsv','diff.csv');
    await page.click('#repairPanel summary');
    await page.check('#repairChoices input');
    started=Date.now();
    await page.click('#previewRepair');
    await page.waitForSelector('#repairPreview');
    console.log('10,000 candidate repairs and repeat checks, ms',Date.now()-started);
    assert.match(await page.innerText('#repairNotice'),/10000 из 10000/);
    await page.click('#nextRepair');
    assert.match(await page.innerText('#repairRange'),/26–50/);
    await page.check('#acceptCopy');
    await save('#saveCopy','copy.xlsx');
    assert.deepEqual(await page.evaluate(()=>sent),[false,true]);
    assert.equal(await page.inputValue('#newText'),after);
    assert.doesNotMatch(await page.innerText('#registry'),/PRIVATE|private\.example|=1\+2/);
    assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(localStorage)),/PRIVATE|private\.example/);
    await page.fill('#registrySearch','000001');
    await page.click('#repairPanel summary');
    await page.check('#repairChoices input');
    await page.click('#previewRepair');
    await page.check('#acceptCopy');
    await save('#saveCopy','filtered-copy.xlsx');
    await page.evaluate(()=>{
      window.Worker=class {
        postMessage() {window.pending=this;}
        terminate() {this.stopped=true;}
      };
      window.clicks=0;
      window.clickAnchor=HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click=()=>{window.clicks++;};
    });
    await page.click('#saveCopy');
    await page.waitForFunction(()=>!!window.pending);
    await page.fill('#registrySearch','000002');
    assert.ok(await page.evaluate(()=>{
      pending.onmessage({data:{bytes:new Uint8Array([0])}});
      HTMLAnchorElement.prototype.click=window.clickAnchor;
      return pending.stopped && clicks===0;
    }));
    // A clear invalidates in-flight comparisons, previews and input reads.
    await page.evaluate(()=>{runRegistry();el('clearRegistry').click();});
    await page.waitForFunction(()=>!el('runRegistry').disabled);
    await page.evaluate(()=>{
      File.prototype.arrayBuffer=function(){
        return new Promise(resolve=>{window.finishRead=()=>resolve(new TextEncoder().encode('ID;URL\n1;https://private.example').buffer);});
      };
    });
    await upload('#oldFile','slow.csv','ID;URL\n1;https://private.example');
    await page.waitForFunction(()=>!!window.finishRead);
    await page.click('#clearRegistry');
    await page.evaluate(()=>finishRead());
    assert.equal(await page.inputValue('#oldText'),'');
    assert.ok(await page.isHidden('#registryReport'));
    await page.click('#rulesToggle');
    await page.click('#hotelOptions summary');
    await page.fill('#ruleHotel','https://hotel.example/booking/');
    await page.fill('#rulePairs','001/02, 120/42');
    await page.fill('#ruleName','PRIVATE');
    await save('#saveProfile','rules.json');
    const data=JSON.parse(fs.readFileSync(out+'rules.json'));
    assert.equal(data.version,1);
    assert.deepEqual(data.rules.pairs,['001/02','120/42']);
    assert.doesNotMatch(JSON.stringify(data),/PRIVATE|private\.example/);
    assert.deepEqual(errors,[]);
  } finally {await page.close();}
};
