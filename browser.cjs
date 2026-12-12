const axe = require('axe-core');
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
async function accessibility(page) {
 await page.evaluate(axe.source);
 const problems=await page.evaluate(async ()=>(await axe.run(document,{preload:false})).violations.map(v=>[v.id,v.nodes[0].target,v.nodes[0].failureSummary]));
 assert.deepEqual(problems,[]);
}
(async()=>{
 const browser=await chromium.launch({channel:process.env.CI ? undefined : 'chrome'});
 try {
 for(const width of [360,1280]){
 const page=await browser.newPage({viewport:{width,height:900}});
 const requests=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.argv[2]||pathToFileURL('index.html').href);
 page.setDefaultTimeout(5000);
 await page.locator('#stay').waitFor();
 assert.match(await page.innerText('#stay'),/-02-16/);
 page.on('request',r=>requests.push(r.url()));
 if(process.env.SCREENSHOTS)await page.screenshot({path:'demo-'+width+'.png',fullPage:true});
 await accessibility(page);
 await page.click('#theme');
 await page.focus('#url');
 await page.keyboard.press('Tab');
 assert.ok(await page.locator('.primary').evaluate(b=>b===document.activeElement));
 await page.keyboard.press('Enter');
 assert.ok(await page.locator('#report').evaluate(b=>b===document.activeElement));
 const url='https://hotel.example/?promo-code-plain=PRIVATE123&PROMO-code-PLAIN=PRIVATE456&date=2027-02-31&nights=2&children=2&children-age=4';
 await page.fill('#url',url);
 await page.click('.primary');
 assert.match(await page.innerText('#issues'),/Возраст|возрастов/);
 assert.match(await page.innerText('#issues'),/Дата заезда/);
 await page.click('#mask');
 assert.ok(!(await page.innerText('body')).includes('PRIVATE'));
 assert.ok(!(await page.inputValue('#url')).includes('PRIVATE'));
 assert.equal(await page.locator('#params .error').count(),1);
 await accessibility(page);
 await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true}));
 await page.click('#share');
 assert.ok(await page.locator('#brief').isVisible());
 assert.doesNotMatch(await page.inputValue('#brief'),/PRIVATE|hotel.example|2027/);
 assert.match(await page.inputValue('#brief'),/возрастов/);
 await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copied=text}}));
 await page.click('#share');
 assert.equal(await page.evaluate(()=>window.copied),await page.inputValue('#brief'));
 await page.click('summary');
 assert.equal(await page.locator('#history button').count(),0);
 await page.check('#remember');
 await page.click('.primary');
 assert.equal(await page.locator('#history button').count(),1);
 await page.locator('#history button').click();
 assert.ok(!(await page.innerText('body')).includes('PRIVATE'));
 assert.ok(!(await page.inputValue('#url')).includes('PRIVATE'));
 await page.click('#clear');
 await page.uncheck('#remember');
 await page.click('#mask');
 await page.fill('#url','https://hotel.example/?utm_source=email');
 assert.equal(await page.locator('.ok').count(),0);
 await page.click('#reset');
 assert.equal(await page.inputValue('#url'),'');
 assert.ok(await page.locator('#report').isHidden());
 await page.fill('#url','https://hotel.example/?q='+'Я'.repeat(5000));
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.fill('#url','https://hotel.example/?'+'nights=2&'.repeat(10000));
 assert.match(await page.innerText('#notice'),/250/);
 await page.fill('#url','https://hotel.example/?'+'adults=2&'.repeat(250));
 assert.equal(await page.locator('#params div').count(),250);
 await page.fill('#url','invalid');
 assert.ok(await page.locator('#report').isHidden());
 assert.deepEqual(errors,[]);
 assert.deepEqual(requests,[]);
 console.log(width,'passed');
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e.stack.slice(0,1400)); process.exitCode=1;});
