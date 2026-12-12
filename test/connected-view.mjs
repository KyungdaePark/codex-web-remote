// Read-only production check. No prompts, captures of private messages or changes to existing devices.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {control,read,configFile} from '../host/state.js';
import {Codex} from '../host/codex.js';
import {modelTitle,effortTitle} from '../public/models.js';
const {chromium,webkit}=await import(process.env.PW_MODULE||'playwright');
if(!process.argv.includes('--live-view')) throw Error('Pass --live-view only for your own paired installation.');
const {origin}=await control({action:'status'});
const server=new Codex({...read(configFile),noStart:true});
const id=process.env.CODEX_THREAD_ID;
assert.ok(id);
const data=await server.request({profile:'main',action:'read',id},'view').finally(()=>server.close());
const expected=[modelTitle(data.thread.model),effortTitle(data.thread.effort)];
const job='CurrentView-'+randomBytes(6).toString('hex');
console.log('app-server thread settings',expected.join(' / '));
for(const [engine,width] of [[chromium,1440],[webkit,390]]) {
  const b=await engine.launch({headless:true,...(engine===chromium?{executablePath:process.env.CHROME_PATH||undefined}:{})});
  const p=await b.newPage({viewport:{width,height:870},isMobile:width<700,hasTouch:width<700});
  p.setDefaultTimeout(14000);
  const r=await control({action:'pair',view:true});
  try {
    await p.goto(origin);
    await p.fill('#code',r.code);
    await p.fill('#device',job);
    await p.click('#pairBtn');
    await p.waitForSelector('.row');
    await p.locator('.row[data-id="'+id+'"]').click();
    await p.waitForSelector('#messages [data-key]');
    assert.equal(await p.isVisible('#prompt'),false);
    const actual=await p.evaluate(()=>['modelName','effort'].map(k=>document.getElementById(k).textContent));
    assert.deepEqual(actual,expected);
    await p.click('#modelBtn');
    await p.waitForSelector('#pickerInfo');
    assert.ok((await p.innerText('#pickerInfo')).includes(expected[1]));
    assert.equal(await p.isVisible('#chooseModel'),false);
    await p.click('#pickerX');
    await p.click('#statusBtn');
    await p.waitForFunction(()=>document.querySelector('#dbody').textContent.includes('Access'));
    const status=await p.innerText('#dbody');
    assert.ok(expected.every(k=>status.includes(k)));
    console.log(engine.name(),'active model & effort match, status has usage',status.includes('% left'));
    await p.click('#x');
    await p.waitForFunction(()=>!document.getElementById('historyHead').classList.contains('loading'));
    const previous=await p.evaluate(()=>{
      const area=document.getElementById('timeline');
      area.scrollTop=63;
      const top=area.getBoundingClientRect().top;
      const nodes=Array.from(document.getElementById('messages').children);
      const anchor=nodes.find(el=>el.getBoundingClientRect().bottom>top+1);
      return {key:anchor.dataset.key,top:anchor.getBoundingClientRect().top-top,first:nodes[0].dataset.key,count:nodes.length};
    });
    await p.waitForFunction(first=>document.getElementById('messages').children[0].dataset.key!==first,previous.first);
    const now=await p.evaluate(key=>{
      const area=document.getElementById('timeline');
      const nodes=Array.from(document.getElementById('messages').children);
      const node=nodes.find(el=>el.dataset.key===key);
      return {top:node?.getBoundingClientRect().top-area.getBoundingClientRect().top,
        count:nodes.length,unique:new Set(nodes.map(n=>n.dataset.key)).size};
    },previous.key);
    console.log(engine.name(),'display blocks',previous.count,now.count,'anchor displacement',Math.abs(previous.top-now.top));
    assert.equal(now.count,now.unique);
    assert.ok(now.count>previous.count);
    assert.ok(Math.abs(previous.top-now.top)<1.5);
    await p.click('#bottom');
    await p.waitForFunction(()=>{const a=document.getElementById('timeline');return a.scrollHeight-a.scrollTop-a.clientHeight<2;});
  } finally {
    await b.close();
    for(const d of (await control({action:'status'})).devices) if(d.label===job) await control({action:'revoke',id:d.id});
  }
}
