import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import qr from 'qrcode-generator';
import {control} from '../host/state.js';
const {chromium,webkit}=await import(process.env.PW_MODULE||'playwright');
const {origin,ready}=await control({action:'status'});
assert.ok(ready);
if(!origin.startsWith('http://127.0.0.1:')&&!process.argv.includes('--live-view'))
  throw Error('Use the local test relay, or pass --live-view to register temporary view-only devices.');
const screenshots=(process.env.SCAN_SHOTS==='1'||process.argv.includes('--screenshots'))&&origin.startsWith('http://127.0.0.1:');
const tag='Scanner-'+randomBytes(6).toString('hex');
function pixels(target) {
  const q=qr(0,'M');q.addData(target);q.make();
  return Array.from({length:q.getModuleCount()},(_,i)=>Array.from({length:q.getModuleCount()},(_,j)=>Number(q.isDark(i,j))));
}
async function test(engine,photo) {
  const browser=await engine.launch({headless:true,...(engine===chromium&&process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const fatal=[];
  const requests=[];
  page.on('request',req=>requests.push({method:req.method(),url:req.url(),post:!!req.postData()}));
  page.on('pageerror',e=>fatal.push(e.name));
  page.setDefaultTimeout(15000);
  const label=tag+'-'+engine.name()+'-'+(photo?'photo':'video');
  try {
    await page.addInitScript(()=>{
      window.cam={count:0,tracks:[],mode:'live',source:document.createElement('canvas')};
      const state=window.cam;
      const canvas=state.source;
      canvas.width=960;canvas.height=960;
      const ctx=canvas.getContext('2d');
      state.draw=rows=>{
        ctx.fillStyle='#d7dadf';ctx.fillRect(0,0,960,960);
        ctx.fillStyle='white';ctx.fillRect(135,135,690,690);
        const z=Math.floor(550/rows.length),a=Math.floor((960-z*rows.length)/2);
        ctx.fillStyle='#0b0e0e';
        rows.forEach((r,y)=>r.forEach((v,x)=>{if(v)ctx.fillRect(a+x*z,a+y*z,z,z);}));
      };
      state.draw([[0]]);
      // Pin the mock on navigator. A transient native MediaDevices wrapper can be garbage-collected by WebKit.
      Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async c=>{
        state.count++;state.last=c;
        if(state.mode==='denied') throw new DOMException('Denied','NotAllowedError');
        if(state.mode==='waiting') await new Promise(r=>setTimeout(r,320));
        // A real camera continues to produce frames even when its subject is still.
        const sensor=document.createElement('canvas');
        sensor.width=canvas.width;sensor.height=canvas.height;
        const paint=sensor.getContext('2d');
        const next=()=>paint.drawImage(canvas,0,0);
        next();
        state.sensor=sensor;
        const stream=sensor.captureStream(12);
        const pump=setInterval(()=>{if(stream.active) next();else clearInterval(pump);},70);
        state.tracks.push(stream.getVideoTracks()[0]);
        return stream;
      }}});
    });
    const doc=await page.goto(origin+'/');
    assert.ok(doc.headers()['permissions-policy']?.includes('camera=(self)'));
    assert.ok(doc.headers()['permissions-policy']?.includes('microphone=()'));
    await page.waitForSelector('#scanCode');
    assert.equal(await page.evaluate(()=>cam.count),0);
    if(screenshots&&engine===webkit&&photo) await page.screenshot({path:'tmp/shots/pair-mobile.png'});
    await page.fill('#device',label);
    const old=page.url();
    async function frame(url) {await page.evaluate(r=>cam.draw(r),pixels(url));}
    if(photo) {
      await page.evaluate(()=>cam.mode='denied');
      await page.click('#scanCode');await page.waitForSelector('#scanResult.scanError');
      assert.equal(await page.isVisible('#cameraSheet'),false);
      await page.evaluate(()=>cam.mode='waiting');
      await page.click('#scanCode');await page.click('#cameraClose');
      await page.waitForTimeout(500);
      assert.ok(await page.evaluate(()=>cam.tracks.length===1&&cam.tracks[0].readyState==='ended'));
    } else {
      await page.click('#scanCode');
      await page.waitForSelector('#cameraSheet[open]');
      await frame('https://example.invalid/#pair='+'A'.repeat(32));
      await page.waitForFunction(()=>document.getElementById('scanHint').textContent.includes('아닙니다')||document.getElementById('scanHint').textContent.includes('different'),null,{timeout:6000});
      assert.equal(await page.inputValue('#code'),'');
      assert.equal(page.url(),old);
      assert.equal(await page.evaluate(()=>cam.last.audio),false);
      assert.equal(await page.evaluate(()=>cam.last.video.facingMode.ideal),'environment');
      await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
      assert.equal(await page.evaluate(()=>cam.tracks[0].readyState),'ended');
      await page.waitForTimeout(350);
      await page.evaluate(()=>cam.draw([[0]]));
      await page.click('#scanCode');
      if(screenshots&&engine===webkit) {
        await page.waitForFunction(()=>cam.count===2&&document.querySelector('#qrVideo').readyState>=2);
        await page.screenshot({path:'tmp/shots/camera-empty.png'});
      }
    }
    const ticket=await control({action:'pair',view:true});
    await frame(origin+'/#pair='+ticket.code);
    if(photo) {
      const data=await page.evaluate(()=>cam.source.toDataURL('image/png').split(',')[1]);
      await page.setInputFiles('#qrPhoto',{name:'registration.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')});
    }
    await page.waitForFunction(()=>document.getElementById('code').value.length===32,null,{timeout:6000}).catch(async e=>{
      const state=await page.evaluate(async()=>{
        const v=document.getElementById('qrVideo'), decode=(await import('/vendor/jsqr.js')).default;
        const check=source=>{
          try {
            const c=document.createElement('canvas');c.width=c.height=768;const g=c.getContext('2d');
            g.drawImage(source,0,0,768,768);
            const d=g.getImageData(0,0,768,768).data;
            return [!!decode(d,768,768),d[0],d[3],d[159000]];
          }catch(x){return x.name;}
        };
        return {count:cam.count,tracks:cam.tracks.map(t=>[t.readyState,t.muted]),camera:[v.videoWidth,v.videoHeight,v.readyState,v.paused,v.currentTime],
          open:document.getElementById('cameraSheet').open,hint:document.getElementById('scanHint').textContent,
          result:document.getElementById('scanResult').textContent,source:check(cam.source),video:check(v)};
      });
      console.error('scanner check',state,fatal);throw e;
    });
    assert.ok((await page.inputValue('#code'))===ticket.code);
    assert.equal(page.url(),old);
    assert.equal(await page.isVisible('#cameraSheet'),false);
    assert.ok(await page.evaluate(()=>cam.tracks.every(t=>t.readyState==='ended')&&!document.querySelector('#qrVideo').srcObject));
    assert.ok(requests.every(r=>r.method==='GET'&&!r.post&&!r.url.includes(ticket.code)&&new URL(r.url).origin===origin));
    assert.equal((await control({action:'status'})).devices.some(d=>d.label===label),false);
    await page.click('#pairBtn');
    await page.waitForSelector('#desk');
    assert.equal(await page.isVisible('#new'),false);
    await page.reload();
    await page.waitForSelector('#desk');
    const stored=(await control({action:'status'})).devices.find(d=>d.label===label);
    assert.equal(stored?.access,'view');
    assert.deepEqual(fatal,[]);
    console.log(engine.name(),photo?'photo, denied permission and late cancellation':'camera, wrong site and pagehide','same window, local decoding, view-only pairing & reload OK');
  } finally {
    await browser.close();
    for(const d of (await control({action:'status'})).devices) if(d.label===label) await control({action:'revoke',id:d.id});
  }
}
for(const engine of [webkit,chromium]) for(const photo of [true,false]) await test(engine,photo);
