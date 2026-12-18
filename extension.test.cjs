const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const path=require('node:path');
const http=require('node:http');
async function testExtension() {
  const folder=path.resolve('dist/extension');
  const context=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,
    args:['--enable-unsafe-extension-debugging','--disable-extensions-except='+folder,'--load-extension='+folder]});
  const requests=[];
  const server=http.createServer((req,res)=>{
    requests.push(req.url);
    res.setHeader('Content-Type','text/html');
    res.end('<a href="/booking?be-room=1">One</a><a href="/booking?special-offer=2">Two</a><a href="/about">About</a>');
  });
  try {
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const tab=context.pages()[0];
    const worker=context.serviceWorkers()[0] || await context.waitForEvent('serviceworker',{timeout:15000});
    const id=new URL(worker.url()).hostname;
    // The worker target exists before Chromium finishes installing the extension.
    await worker.evaluate(async()=>{
      const deadline=Date.now()+10000;
      while (self.registration.active?.state!=='activated' || !chrome.action.onClicked.hasListeners()) {
        if (Date.now()>deadline) throw Error('Action listener did not become ready');
        await new Promise(resolve=>setTimeout(resolve,25));
      }
    });
    await tab.goto('http://127.0.0.1:'+server.address().port+'/?adults=2&promo-code-plain=PRIVATE');
    const root=await context.browser().newBrowserCDPSession();
    const {targetInfos}=await root.send('Target.getTargets',{filter:[{type:'tab'}]});
    const targetInfo=targetInfos.find(t=>t.url===tab.url()) || targetInfos[0];
    const [report]=await Promise.all([
      context.waitForEvent('page',{timeout:10000}),
      root.send('Extensions.triggerAction',{id,targetId:targetInfo.targetId})
    ]);
    report.setDefaultTimeout(10000);
    await report.locator('#extension button').first().waitFor();
    assert.ok(report.url().startsWith('chrome-extension://'+id+'/'));
    assert.doesNotMatch(report.url()+await report.inputValue('#url')+await report.innerText('body'),/PRIVATE/);
    assert.match(await report.innerText('#stay'),/Взрослых/);
    await report.locator('#extension button').first().click();
    assert.equal(await report.inputValue('#before'),tab.url());
    await report.locator('#extension button').last().click();
    await report.locator('#batchReport').waitFor();
    assert.equal(await report.locator('.batchRow').count(),2);
    assert.ok(await report.locator('#bulk').isHidden());
    const scan=async()=>{
      await report.locator('#extension button').last().click();
      await report.waitForSelector('#extension button:last-child:enabled');
    };
    const setLinks=count=>tab.evaluate(count=>{
      document.body.replaceChildren(...Array.from({length:count},(_,i)=>
        Object.assign(document.createElement('a'),{href:'/booking?nights='+(i+1)})));
    },count);
    await setLinks(5);
    await scan();
    assert.equal(await report.locator('.batchRow').count(),5);
    await setLinks(0);
    await scan();
    assert.match(await report.innerText('#extension'),/не найдено/);
    assert.ok(await report.isHidden('#batchReport'));
    for (const id of ['saveExcel','saveCsv','copySupport']) assert.ok(await report.isDisabled('#'+id));
    assert.equal(await report.inputValue('#bulk'),'');
    await setLinks(2);
    await scan();
    assert.equal(await report.locator('.batchRow').count(),2);
    await report.click('#hideBatch');
    const manual='https://draft.example/?nights=3';
    await report.fill('#bulk',manual);
    await report.click('#runBatch');
    await setLinks(0);
    await scan();
    assert.equal(await report.inputValue('#bulk'),manual);
    assert.ok(await report.isVisible('#batchReport'));
    await setLinks(2);
    report.once('dialog',dialog=>dialog.dismiss());
    await scan();
    assert.equal(await report.inputValue('#bulk'),manual);
    await report.click('#clearBatch');
    await tab.evaluate(()=>{
      const links=document.createDocumentFragment();
      for (let i=0;i<1001;i++) {
        const anchor=document.createElement('a');
        anchor.href='/booking?be-offer='+i;
        links.append(anchor);
      }
      document.body.replaceChildren(links);
    });
    await report.locator('#extension button').last().click();
    await report.getByText(/Показана часть ссылок · 1000/).waitFor();
    await report.locator('#totals strong').first().waitFor();
    assert.equal(await report.locator('#totals strong').first().innerText(),'1000');
    await report.evaluate(()=>{window.workbook=()=>{throw Error('Unexpected fallback');};});
    const [download]=await Promise.all([report.waitForEvent('download'),report.click('#saveExcel')]);
    assert.equal(await download.failure(),null);
    assert.equal(download.suggestedFilename(),'booking-report.xlsx');
    assert.ok(!requests.some(r=>r.startsWith('/booking')));
    await tab.evaluate(()=>history.replaceState(null,'','/changed'));
    await report.locator('#extension button').last().click();
    await report.getByText(/Вкладка изменилась/).waitFor();
    assert.ok(await report.isHidden('#batchReport'));
    assert.ok(await report.isDisabled('#saveCsv'));
    await report.locator('#extension [role=status]').evaluate(node=>node.textContent='');
    await tab.close();
    await report.locator('#extension button').last().click();
    await report.getByText(/Вкладка изменилась/).waitFor();
    await report.click('#registryMode');
    await report.click('#sampleRegistry');
    await report.waitForSelector('#registryReport');
    await report.selectOption('#registryReason','promo');
    assert.equal(await report.locator('.registryRow').count(),1);
    assert.doesNotMatch(await report.innerText('#registryReport'),/WEEKEND|PRIVATE/);
    console.log('Extension action, masked URL, comparison, rescan, manual draft, scan limit, changed and closed tabs passed.');
  } finally {server.close();await context.close();}
}
testExtension().catch(error=>{console.error(error);process.exitCode=1;});
