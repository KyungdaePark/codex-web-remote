import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {control} from '../host/state.js';
const {chromium,webkit}=await import(process.env.PW_MODULE||'playwright');
const {origin}=await control({action:'status'});
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw Error('This test is for the isolated local fixture only.');
const label='Actions-'+randomBytes(5).toString('hex');
for(const [engine,w,h] of [[chromium,1240,840],[webkit,375,778]]) {
  const b=await engine.launch({headless:true,...(engine===chromium?{executablePath:process.env.CHROME_PATH||undefined}:{})});
  const p=await b.newPage({viewport:{width:w,height:h},isMobile:w<600,hasTouch:w<600});
  p.setDefaultTimeout(15000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message.slice(0,120)));
  const r=await control({action:'pair'});
  try {
    await p.goto(origin);
    await p.fill('#code',r.code);
    await p.fill('#device',label);
    await p.click('#pairBtn');
    await p.waitForSelector('.row');
    // Fail closed if a developer accidentally connected the local relay to a real profile.
    assert.equal(await p.innerText('#host'),'studio');
    assert.equal(await p.innerText('#account'),'alex@example.test · client');
    await p.click('#new');
    assert.match(await p.inputValue('#cwd'),/pocket-test-\w+\/demo-project$/);
    const submit=async text=>{
      await p.fill('#prompt',text);
      await p.click('#send');
    };
    const clickModal=async()=>p.locator('#dactions button').last().click();
    await submit('테스트 실행 결과를 정리해 줘');
    await p.waitForSelector('.msg.answer');
    console.log(engine.name(),'created, answered');
    await submit('계속 실행 WAIT');
    await p.waitForSelector('#interrupt');
    await submit('중간에 보낸 질문 WAIT');
    await clickModal();
    await p.locator('.msg.user',{hasText:'중간에 보낸 질문'}).first().waitFor();
    console.log(engine.name(),'resumed and steered');
    await p.selectOption('#how','queue');
    await submit('다음에 할 일');
    await clickModal();
    await p.waitForSelector('.queued');
    await p.click('#interrupt');
    await clickModal();
    await p.getByRole('button',{name:'Start now'}).click();
    await clickModal();
    await p.locator('.msg.user',{hasText:'다음에 할 일'}).first().waitFor();
    await p.locator('.msg.answer').nth(1).waitFor();
    console.log(engine.name(),'queued, interrupted, restarted');
    await submit('QUESTION');
    await p.waitForSelector('.question input');
    await p.locator('.question button').first().click();
    await p.locator('.question .primary').click();
    await p.locator('.msg.answer').nth(2).waitFor();
    console.log(engine.name(),'question answered');
    await submit('APPROVAL');
    await p.waitForSelector('.question .danger');
    await p.locator('.question .danger').click();
    await p.locator('.msg.answer').nth(3).waitFor();
    console.log(engine.name(),'command declined');
    await submit('PATCHCHECK');
    await p.locator('.question pre',{hasText:'Codex Web Remote integration check'}).waitFor();
    await p.locator('.question .primary').click();
    await clickModal();
    await p.locator('.msg.answer').nth(4).waitFor();
    console.log(engine.name(),'single file edit acknowledged');
    assert.deepEqual(errors,[]);
    await p.click('#more');
    p.once('dialog',d=>d.accept());
    await p.getByRole('button',{name:'Unpair'}).click();
    await p.waitForSelector('#entry');
    console.log(engine.name(),'unpaired in browser');
  } catch(err) {
    console.log('error state',await p.evaluate(()=>['toast','turnStatus','pairError'].map(i=>document.getElementById(i)?.textContent?.slice(0,120))),errors);
    throw err;
  } finally {
    await b.close();
    const revoked=(await control({action:'status'})).devices.filter(d=>d.label===label);
    for(const d of revoked) await control({action:'revoke',id:d.id});
  }
}
