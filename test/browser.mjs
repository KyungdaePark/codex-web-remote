import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {control} from '../host/state.js';
const {chromium,webkit}=await import(process.env.PW_MODULE||'playwright');
const status=await control({action:'status'});
const {origin,profiles}=status;
assert.ok(status.ready);
if(!process.env.SYNTHETIC && !process.argv.includes('--live-view')) throw Error('Run npm run test:browser or explicitly use --live-view.');
if(!process.env.SYNTHETIC) process.env.VIEW_ONLY='1';
if(process.env.SYNTHETIC) assert.match(origin,/^http:\/\/127\.0\.0\.1:/);
const cases=[[chromium,1366,856],[webkit,390,844]];
async function run([engine,w,h]) {
  let errors=[];
  const mobile=w<600;
  const browser=await engine.launch({headless:true,...(engine===chromium?{executablePath:process.env.CHROME_PATH||undefined}:{})});
  const ctx=await browser.newContext({viewport:{width:w,height:h},isMobile:mobile,hasTouch:mobile,
    ...(mobile?{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Mobile/15E148 Safari/604.1'}:{})});
  const label='BrowserCheck-'+randomBytes(6).toString('hex');
  let pairId;
  try {
    const r=await control({action:'pair',view:!!process.env.VIEW_ONLY});
    const p=await ctx.newPage();
    p.setDefaultTimeout(22000);
    p.on('pageerror',e=>{errors.push(e.message.slice(0,120));});
    p.on('console',m=>{if(m.type()==='error') console.log('browser log',m.text().slice(0,120));});
    const res=await p.goto(origin+(mobile?'/#pair='+r.code:'/'));
    assert.equal(res.status(),200);
    assert.equal(await p.title(),'Codex Web Remote');
    assert.equal(await p.innerText('#copyCmd code'),'codex-web-remote pair');
    const manifest=await p.evaluate(()=>fetch('/app.webmanifest').then(r=>r.json()));
    assert.equal(manifest.name,'Codex Web Remote');
    assert.equal(manifest.id,'/');
    assert.equal(manifest.display,'standalone');
    await p.waitForSelector('#pairForm');
    assert.equal(p.url(),origin+'/');
    if(!mobile) await p.fill('#code',r.code.match(/.{4}/g).join('-'));
    await p.fill('#device',label);
    await p.click('#pairBtn');
    await p.waitForFunction(()=>!document.querySelector('#pairError').hidden || !document.querySelector('#desk').hidden);
    if(await p.locator('#pairError').isVisible()) throw Error(await p.innerText('#pairError'));
    await p.waitForSelector('.row');
    assert.equal(await p.innerText('.wordmark'),'Codex Web Remote');
    const fits=await p.evaluate(()=>{
      const name=document.querySelector('.wordmark').getBoundingClientRect();
      return name.right<=document.getElementById('groupMode').getBoundingClientRect().left;
    });
    assert.ok(fits);
    pairId=(await control({action:'status'})).devices.find(d=>d.label===label)?.id;
    assert.ok(pairId);
    console.log(engine.name(),w,'registration OK',await p.locator('.row').count(),'rows');
    const verifyWidth=async()=>{
      const s=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);
      assert.ok(s[0]<=s[1]+1,'layout overflow '+s.join('/'));
    };
    await verifyWidth();
    if(process.env.SYNTHETIC&&process.env.BROWSER_SHOTS) await p.screenshot({path:'tmp/shots/list-'+w+'.png'});
    await p.locator('.row').first().click();
    await p.waitForSelector('#messages > *');
    console.log(engine.name(),'items OK',await p.locator('.msg').count());
    if(process.env.SYNTHETIC&&process.env.BROWSER_SHOTS) await p.screenshot({path:'tmp/shots/chat-'+w+'.png'});
    await verifyWidth();
    if(!process.env.VIEW_ONLY) {
      await p.fill('#prompt','저장하지 않는 테스트 초안');
      assert.equal(await p.locator('#prompt').inputValue(),'저장하지 않는 테스트 초안');
    }
    await p.click('#more');
    assert.equal(await p.locator('#dialog').isVisible(),true);
    await p.click('#x');
    if(mobile) await p.click('#back');
    if(!process.env.VIEW_ONLY) {
      await p.click('#new');
      await p.waitForSelector('#cwd');
      assert.equal(await p.locator('#mode').inputValue(),'read');
      if(mobile) await p.click('#back');
    }
    const chosen=process.env.SYNTHETIC?['main']:profiles;
    for(const profile of chosen.slice(1)) {
      await p.selectOption('#profile',profile);
      await p.waitForSelector('.row');
      assert.equal(await p.inputValue('#profile'),profile);
      await verifyWidth();
    }
    console.log(engine.name(),'profiles OK',chosen.length);
    await p.reload();
    await p.waitForSelector('.row');
    console.log(engine.name(),'saved device reconnect OK');
    await control({action:'revoke',id:pairId});
    await p.waitForSelector('#entry');
    assert.equal(await p.isVisible('#desk'),false);
    assert.equal(await p.locator('#rows .row').count(),0);
    assert.equal(await p.locator('#messages > *').count(),0);
    assert.equal((await control({action:'status'})).devices.filter(x=>x.id===pairId).length,0);
    console.log(engine.name(),'revoke OK');
    assert.deepEqual(errors,[]);
  } catch(e) {
    console.error(engine.name(),'errors',errors);
    throw e;
  } finally {
    await browser.close();
    const rows=(await control({action:'status'})).devices;
    for(const d of rows) if(d.label===label) await control({action:'revoke',id:d.id});
  }
}
for(const c of cases) await run(c);
