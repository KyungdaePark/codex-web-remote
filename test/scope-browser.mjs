import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {control,configFile} from '../host/state.js';
import fs from 'node:fs';
import path from 'node:path';
const {chromium,webkit}=await import(process.env.PW_MODULE||'playwright');
const {origin,ready}=await control({action:'status'});
assert.ok(ready&&process.env.TEST_LOGIN_SCOPE==='1'&&/^http:\/\/127\.0\.0\.1:\d+$/.test(origin));
const label='Scoped-'+randomBytes(6).toString('hex');
const fixtureTitle='Previous login project';
async function run(engine,w,viewOnly,locale) {
  const browser=await engine.launch({headless:true,...(engine===chromium&&process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
  const mobile=w<760;
  const p=await browser.newPage({viewport:{width:w,height:mobile?844:850},isMobile:mobile,hasTouch:mobile,locale});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  const code=await control({action:'pair',view:viewOnly});
  p.setDefaultTimeout(13000);
  const old=p.locator('.row',{hasText:fixtureTitle});
  const full=process.env.TEST_SAMPLE_EMAIL||'alex@example.test';
  const role=(viewOnly?'view-only':'control');
  const assertScope=async id=>assert.equal(await p.getAttribute('#'+id,'aria-pressed'),'true');
  try {
    await p.goto(origin);await p.fill('#code',code.code);
    await p.fill('#device',label);await p.click('#pairBtn');
    await p.waitForSelector('.row');
    assert.equal(await p.innerText('#host'),process.env.TEST_SAMPLE_HOST||'studio');
    assert.equal(await old.count(),0);
    assert.equal((await p.innerText('#account')).includes(full),!viewOnly);
    assert.equal(await p.isVisible('#scopeSwitch'),!viewOnly);
    if(viewOnly) {
      await p.click('#settings');
      assert.ok(!(await p.innerText('#dbody')).includes(full));
      console.log(engine.name(),role,'masked email, account-only history OK');
      return;
    }
    await assertScope('scopeCurrent');
    if(locale==='ko-KR') assert.equal(await p.innerText('#scopeLocal'),'모든 로컬 대화');
    await p.click('#scopeLocal');await old.waitFor();await assertScope('scopeLocal');
    assert.equal(await old.locator('.scopeBadge').count(),1);
    assert.ok(await p.isVisible('#scopeHint'));
    for(const width of mobile?[320,375,390,430]:[768,1280,1440]) {
      await p.setViewportSize({width,height:844});
      const fits=await p.evaluate(()=>['scopeSwitch','scopeCurrent','scopeLocal','account','sidebar'].every(k=>{
        const n=document.getElementById(k);return n.scrollWidth<=n.clientWidth+1;
      }));
      assert.ok(fits,'unexpected overflow '+width);
    }
    await p.setViewportSize({width:w,height:mobile?844:850});
    await p.click('#find');await p.fill('#search','Previous login');
    await p.waitForFunction(()=>document.querySelectorAll('.row').length===1);
    await old.waitFor();
    await p.click('#scopeCurrent');await p.waitForSelector('.emptyRows');
    assert.equal(await old.count(),0);
    await p.click('#scopeLocal');await old.waitFor();
    await p.click('#find');await p.waitForFunction(()=>document.querySelectorAll('.row').length>1);
    await p.reload();await old.waitFor();await assertScope('scopeLocal');
    if(process.env.SCOPE_SHOTS==='1') await p.screenshot({path:'tmp/shots/scope-'+w+'.png'});
    await old.click();await p.waitForSelector('.msg.answer');
    assert.equal(await p.innerText('#accountEmail'),full);
    assert.ok(await p.isVisible('#accountNotice'));
    await p.click('#statusBtn');
    await p.waitForFunction(()=>document.querySelector('#dbody').textContent.includes('GPT-6.3'));
    assert.ok((await p.innerText('#dbody')).includes(full));
    await p.click('#x');
    await p.click('#modelBtn');await p.waitForSelector('#chooseModel');await p.click('#pickerX');
    const text='Recheck '+engine.name();
    await p.fill('#prompt',text);await p.click('#send');
    await p.waitForSelector('#dialog');
    assert.ok((await p.innerText('#dbody')).includes(full));
    if(process.env.SCOPE_SHOTS==='1') await p.screenshot({path:'tmp/shots/confirm-'+w+'.png'});
    await p.locator('#dactions button').first().click();
    assert.equal(await p.inputValue('#prompt'),text);
    assert.equal(await p.locator('.msg.user',{hasText:text}).count(),0);
    await p.click('#send');await p.locator('#dactions button').last().click();
    await p.locator('.msg.user',{hasText:text}).first().waitFor();
    if(mobile) await p.click('#back');
    await p.click('#scopeCurrent');await p.waitForSelector('.row');
    await assertScope('scopeCurrent');
    assert.equal(await old.count(),0);
    assert.equal(await p.locator('#messages > *').count(),0);
    assert.equal(await p.innerText('#accountEmail'),'');
    assert.equal(await p.inputValue('#prompt'),'');
    const preserved=await p.evaluate(()=>JSON.stringify([sessionStorage,localStorage]));
    assert.ok(!preserved.includes(full));
    // Switch the fake login between composing and submitting a previous account's message.
    const settings=path.dirname(configFile);
    assert.equal(path.basename(settings),'config-local');
    assert.ok(path.basename(path.dirname(settings)).startsWith('pocket-lab.'));
    const marker=path.join(settings,'switch-test-login');
    await p.click('#scopeLocal');await old.waitFor();await old.click();
    await p.waitForSelector('#messages .msg.answer');
    await p.fill('#prompt','Must not be sent to the new login');
    await p.click('#send');await p.waitForSelector('#dialog');
    fs.writeFileSync(marker,'switch',{flag:'wx',mode:0o600});
    try {
      await p.locator('#dactions button').last().click();
      await p.waitForFunction(()=>document.getElementById('account').textContent.includes('next@example.test'));
      assert.equal(await p.isVisible('#detail'),false);
      assert.equal(await p.locator('#messages > *').count(),0);
      assert.equal(await p.inputValue('#prompt'),'');
      await old.waitFor();await old.click();await p.waitForSelector('#messages .msg.answer');
      assert.equal(await p.locator('.msg.user',{hasText:'Must not be sent'}).count(),0);
      assert.ok((await p.innerText('#accountEmail')).includes('next@example.test'));
      console.log(engine.name(),'stale confirmation rejected and account UI refreshed');
    } finally {fs.unlinkSync(marker);}
    assert.deepEqual(errors,[]);
    console.log(engine.name(),role,locale,'scope, email, search, tab reload, label, cancel/confirm and return OK');
  } finally {
    await browser.close();
    for(const d of (await control({action:'status'})).devices) if(d.label===label) await control({action:'revoke',id:d.id});
  }
}
for(const [engine,w,locale] of [[chromium,1440,process.env.TEST_SAMPLE_LOCALE||'en-US'],[webkit,390,'ko-KR']]) {
  await run(engine,w,true,locale);
  await run(engine,w,false,locale);
}
