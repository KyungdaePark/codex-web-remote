import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {control} from '../host/state.js';
const {chromium,webkit}=await import(process.env.PW_MODULE||'playwright');
const {origin}=await control({action:'status'});
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
const label='History-'+randomBytes(6).toString('hex');
async function run(engine,w,h) {
  const b=await engine.launch({headless:true,...(engine===chromium?{executablePath:process.env.CHROME_PATH||undefined}:{})});
  const p=await b.newPage({viewport:{width:w,height:h},isMobile:w<700,hasTouch:w<700});
  const errors=[];
  p.setDefaultTimeout(12000);
  p.on('pageerror',e=>errors.push(e.message));
  async function shot(name) {await p.screenshot({path:'tmp/shots/'+name+'-'+w+'.png'});}
  const r=await control({action:'pair'});
  try {
    await p.goto(origin);
    await p.fill('#code',r.code);
    await p.fill('#device',label);
    await p.click('#pairBtn');
    await p.waitForSelector('.row');
    assert.equal(await p.innerText('#host'),'studio');
    const long=p.locator('.row',{hasText:'Keep scroll position stable'}).first();
    assert.ok(await p.locator('.project').count()>=4);
    if(w<700) await shot('rail');
    await long.click();
    await p.waitForSelector('#messages .msg.answer');
    await p.waitForSelector('.codeblock');
    const bar=async()=>p.evaluate(()=>['modelName','effort'].map(id=>document.getElementById(id).textContent));
    console.log(w,'model at rest',await bar());
    await p.fill('#prompt','Keep the current model visible while I read earlier messages.');
    await shot('demo');
    await p.fill('#prompt','');
    const area=p.locator('#timeline');
    const items=p.locator('#messages [data-key]');
    const location=async()=>p.evaluate(()=>{
      const area=document.querySelector('#timeline');
      const t=area.getBoundingClientRect().top;
      const m=[...document.querySelectorAll('#messages [data-key]')].find(x=>x.getBoundingClientRect().bottom>t+1);
      return [m?.dataset.key,m?.getBoundingClientRect().top-t,area.scrollTop,area.scrollHeight];
    });
    const below=await location();
    assert.ok(below[2]>500);
    const before=await items.count();
    await area.evaluate(a=>{a.scrollTop=105;});
    await p.waitForSelector('#historyHead.loading',{state:'attached'});
    await area.evaluate(a=>{a.scrollTop=150;});
    const marker=await location();
    const initialNode=await p.evaluateHandle(()=>document.querySelector('#messages').firstElementChild);
    await p.waitForFunction(n=>document.querySelectorAll('#messages [data-key]').length>n,before);
    const after=await location();
    assert.equal(marker[0],after[0]);
    assert.ok(Math.abs(after[1]-marker[1])<1.25,'visible anchor shifted '+(after[1]-marker[1]));
    assert.ok(await initialNode.evaluate(n=>n.isConnected));
    console.log(w,'automatic prepend',before,'->',await items.count(),'anchor displacement',after[1]-marker[1]);
    await p.click('#reload');
    await p.waitForFunction(()=>!document.querySelector('#reload').disabled);
    assert.equal((await location())[0],after[0]);
    assert.ok(await initialNode.evaluate(n=>n.isConnected));
    let passes=1;
    while(await p.locator('#historyStatus').textContent()!=='Start of conversation'&&passes<12) {
      const n=await items.count();
      await area.evaluate(a=>a.scrollTop=0);
      await p.waitForFunction(n=>document.querySelectorAll('#messages [data-key]').length>n||document.getElementById('historyStatus').textContent==='Start of conversation',n);
      passes++;
    }
    const user=await p.locator('#messages .msg.user').allTextContents();
    assert.equal(user.length,82);
    assert.equal(new Set(user).size,82);
    for(let i=1;i<=80;i++) assert.equal(user[i],'Entry '+String(i).padStart(3,'0')+' · Scrollback check');
    await area.evaluate(a=>{a.scrollTop=0;});
    await p.waitForTimeout(310);
    assert.equal((await location())[2],0);
    await p.click('#bottom');
    await p.waitForFunction(()=>{const a=document.getElementById('timeline');return a.scrollHeight-a.clientHeight-a.scrollTop<2;});
    console.log(w,'all 82 messages ordered and unique, pages added',passes);
    const wrap=p.getByRole('button',{name:'Wrap lines'});
    await wrap.click();
    await p.click('#reload');
    await p.waitForFunction(()=>!document.querySelector('#reload').disabled);
    assert.equal(await wrap.getAttribute('aria-pressed'),'true');
    await p.fill('#prompt','/status');await p.click('#send');
    await p.waitForFunction(()=>document.getElementById('dbody').textContent.includes('GPT-6.3'));
    assert.equal(await p.innerText('#dtitle'),'Status');
    assert.equal(await p.locator('#messages .msg.user').count(),82);
    await p.click('#x');
    await p.click('#modelBtn');
    await p.waitForSelector('#chooseModel');
    await shot('picker');
    assert.equal(await p.locator('[data-effort="persistent"]').count(),1);
    await p.selectOption('#chooseModel','gpt-6.2-astra');
    assert.equal(await p.locator('[data-effort="persistent"]').count(),0);
    await p.locator('[data-effort="ultra"]').click();
    await p.click('#choiceApply');
    assert.deepEqual(await bar(),['GPT-6.2 Astra','Ultra']);
    assert.equal(await p.isVisible('#modelSource'),true);
    if(w>760) {await p.click('#fold');assert.equal(await p.isVisible('#sidebar'),false);await p.click('#fold');}
    const widths=w>760?[2560,1536,1080,920,768]:[430,414,390,375,360,340,320];
    for(const width of widths) {
      await p.setViewportSize({width,height:h});
      const bad=await p.evaluate(()=>{
        const get=id=>document.getElementById(id);
        const rect=id=>get(id).getBoundingClientRect();
        const overflow=['toolbar','modelName','effort','composebox','desk'].filter(k=>get(k).scrollWidth-get(k).clientWidth>2);
        if(rect('send').right>innerWidth || rect('modelBtn').left<rect('workActions').right-1) overflow.push('positions');
        return overflow;
      });
      assert.deepEqual(bad,[],'overflow @'+width+' '+bad.join());
    }
    await p.setViewportSize({width:w,height:h});
    if(w<700) await p.click('#back');
    await p.click('#new');
    await p.waitForFunction(()=>document.getElementById('modelName').textContent.includes('GPT-6.3'));
    assert.equal(await p.isVisible('#modelSource'),false);
    await p.click('#modelBtn');await p.waitForSelector('#chooseModel');
    await p.locator('[data-effort="persistent"]').click();
    await p.click('#choiceApply');
    await p.fill('#prompt','Verify model selection WAIT');await p.click('#send');
    await p.waitForSelector('#interrupt');
    assert.deepEqual(await bar(),['GPT-6.3 Astra','Persistent']);
    assert.equal(await p.isVisible('#modelSource'),false);
    await p.click('#modelBtn');await p.waitForSelector('#picker');
    assert.equal(await p.isVisible('#chooseModel'),false);
    await p.click('#pickerX');
    await p.click('#interrupt');
    await p.locator('#dactions button').last().click();
    await p.waitForFunction(()=>document.getElementById('turnStatus').textContent.includes('interrupted'));
    console.log(w,'status, model capabilities, selection reset, active Persistent, read-only picker & widths OK');
    assert.deepEqual(errors,[]);
  } catch(e) {
    await shot('failure');
    console.error(w,'UI errors',errors,await p.locator('#turnStatus').textContent(),await p.locator('#toast').textContent());
    throw e;
  } finally {
    await b.close();
    const devices=(await control({action:'status'})).devices;
    for(const d of devices) if(d.label===label) await control({action:'revoke',id:d.id});
  }
}
if(process.env.MOBILE!=='1') await run(chromium,1536,960);
if(process.env.DESKTOP!=='1') await run(webkit,390,844);
