// Actual UI on an isolated, loopback-only connector. Screenshots never contain a working invitation.
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {control} from '../host/state.js';
import {chromium} from 'playwright';
import {renderCovers} from './covers.mjs';
const {origin}=await control({action:'status'});
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
assert.equal(process.env.POCKET_GALLERY,'1');
const output='docs/screenshots/';
fs.mkdirSync(output,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
const tag='Gallery-'+randomBytes(5).toString('hex');
const agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Mobile/15E148 Safari/604.1';
const prompt='Check scrollback across browsers';
const snapshots=[];
async function capture(page,name) {
  await page.evaluate(()=>document.fonts.ready);
  await page.mouse.move(0,0);
  const body=await page.innerText('body');
  assert.ok(!body.includes(tag)&&!body.includes(process.env.HOME)&&!body.includes(origin));
  assert.equal(await page.inputValue('#code'),'');
  const path=output+name+'.png';
  await page.screenshot({path,animations:'disabled',caret:'hide'});
  snapshots.push(name);
}
async function client(mobile,theme,locale='en-US') {
  const page=await browser.newPage({
    viewport:mobile?{width:390,height:844}:{width:1360,height:800},
    isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1.5,
    ...(mobile?{userAgent:agent}:{}),locale,colorScheme:theme,reducedMotion:'reduce'
  });
  page.setDefaultTimeout(12000);
  await page.goto(origin+'/');
  await page.waitForSelector('#entry');
  assert.equal(await page.title(),'Codex Web Remote');
  assert.equal(await page.innerText('#copyCmd code'),'codex-web-remote pair');
  if(locale.startsWith('ko')) {
    assert.equal(await page.innerText('#scanCode'),'QR 스캔');
    assert.equal(await page.innerText('#entry h1'),'내 PC에 연결');
  } else if(mobile&&theme==='light') await capture(page,'pair');
  const t=await control({action:'pair'});
  await page.fill('#device',tag+'-'+snapshots.length);
  await page.fill('#code',t.code);
  await page.click('#pairBtn');
  await page.waitForSelector('.row');
  assert.equal(await page.innerText('#host'),'studio');
  if(mobile&&theme==='light'&&!locale.startsWith('ko')) await capture(page,'projects');
  if(mobile&&theme==='light') {
    await page.click('#scopeLocal');
    const old=page.locator('.row',{hasText:'Previous login project'});
    await old.waitFor();
    await page.evaluate(()=>document.activeElement.blur());
    await capture(page,locale.startsWith('ko')?'local-chats-ko':'local-chats');
    if(locale.startsWith('ko')) {
      await old.click();
      await page.waitForSelector('#messages .msg.answer');
      await page.fill('#prompt','이전 테스트 결과를 표로 정리해 줘.');
      await page.click('#send');
      await page.waitForSelector('#dialog');
      await page.evaluate(()=>document.activeElement.blur());
      await capture(page,'login-check-ko');
      await page.click('#x');
      await page.click('#back');
    }
    await page.click('#scopeCurrent');
    await old.waitFor({state:'detached'});
    await page.waitForSelector('.row');
  }
  const target=(!mobile&&theme==='dark')?'Keep scroll position stable':prompt;
  await page.locator('.row',{hasText:target}).first().click();
  await page.waitForSelector(!mobile&&theme==='dark'?'.msg.answer':'.codeblock');
  await page.waitForFunction(()=>document.getElementById('effort').textContent==='Persistent');
  await page.evaluate(()=>document.activeElement.blur());
  if(!mobile&&theme==='dark'){
    await page.fill('#prompt','Prepare a release note for this fix.');
    await page.click('#send');
    await page.waitForSelector('.question input');
    await page.waitForSelector('#toast',{state:'hidden'});
    await page.evaluate(()=>{
      document.activeElement.blur();
      const area=document.getElementById('timeline');area.scrollTop=area.scrollHeight;
    });
    await capture(page,'browser-review');
    await page.click('#interrupt');
    await page.locator('#dactions button').last().click();
  } else if(locale.startsWith('ko')){
    assert.equal(await page.innerText('#chats'),'프로젝트');
    assert.equal(await page.innerText('#mode option:checked'),'읽기 전용');
    await page.click('#modelBtn');
    await page.waitForSelector('#chooseModel');
    assert.equal(await page.innerText('#pickerTitle'),'모델 및 추론 강도');
    await page.evaluate(()=>document.activeElement.blur());
    await capture(page,'models-ko');
  } else if(!mobile) {
    await page.fill('#prompt','Run the same check after reconnecting this browser.');
    await page.evaluate(()=>document.activeElement.blur());
    await capture(page,'desktop');
  } else if(theme==='dark') {
    await page.click('#modelBtn');
    await page.waitForSelector('#chooseModel');
    await page.evaluate(()=>document.activeElement.blur());
    await capture(page,'models');
  } else {
    await capture(page,'phone');
    await page.fill('#prompt','Prepare a release note for this fix.');
    await page.click('#send');
    await page.waitForSelector('.question input');
    await page.waitForSelector('#toast',{state:'hidden'});
    await page.evaluate(()=>{
      document.activeElement.blur();
      const area=document.getElementById('timeline');area.scrollTop=area.scrollHeight;
    });
    await capture(page,'question');
    await page.click('#interrupt');
    await page.locator('#dactions button').last().click();
  }
  await page.close();
}
try {
  await client(false,'light');
  await client(true,'dark');
  await client(true,'light','ko-KR');
  await client(true,'light');
  await client(false,'dark');
  await renderCovers(browser,output);
  console.log('Captured',snapshots.join(', '),'and both covers.');
} finally {
  await browser.close();
  for(const d of (await control({action:'status'})).devices) if(d.label.startsWith(tag)) await control({action:'revoke',id:d.id});
}
