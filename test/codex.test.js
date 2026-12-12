import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {fixture} from './fixture.mjs';

test('installed app-server with a local deterministic provider, two independent clients', {timeout:50000},async t=>{
  const f=await fixture(), a=f.api, b=f.make();
  t.after(async()=>{b.close();await f.close();});
  const send=(api,action,body={},access='control')=>api.request({profile:'main',action,operation:randomUUID(),...body},access);
  async function awaitView(api,id,check) {
    for(let n=0;n<55;n++) {
      const v=await send(api,'read',{id});
      if(check(v)) return v;
      await delay(95);
    }
    throw Error('timed out waiting for test state');
  }
  const empty=await send(a,'list');
  assert.equal(empty.threads.length,0);
  await assert.rejects(send(a,'create',{cwd:f.cwd,text:'unsupported'},'view'),/View-only/);
  await assert.rejects(send(a,'account/read'),/Unsupported/);
  await assert.rejects(send(a,'command/exec'),/Unsupported/);
  await assert.rejects(send(a,'create',{cwd:'/etc',text:'outside'}),/allowed project/);
  await assert.rejects(send(a,'create',{cwd:f.dir,text:'root',mode:'workspace'}),/subfolder/);
  await assert.rejects(send(a,'read',{id:randomUUID()}),/not visible/);
  const prompt={operation:randomUUID(),cwd:f.cwd,text:'테스트 결과를 보여 주세요.'};
  const created=await send(a,'create',prompt);
  const {id}=created;
  assert.deepEqual(await send(a,'create',prompt),created);
  const first=await awaitView(a,id,d=>d.turnStatus==='completed');
  assert.deepEqual(first.items.map(x=>x.type),['user','answer']);
  assert.equal(first.items[0].text,prompt.text);
  assert.equal((await send(a,'list')).threads.length,1);
  assert.equal(f.commands.length,1);
  // A different client can resume and start another turn in the same thread.
  const running=await send(b,'start',{id,text:'WAIT'});
  await awaitView(a,id,v=>v.turn===running.turn);
  await assert.rejects(send(a,'steer',{id,turn:randomUUID(),confirmed:true,text:'ignored'}),/ended/);
  await assert.rejects(send(a,'interrupt',{...running}),/Confirm/);
  await send(a,'steer',{...running,confirmed:true,text:'추가 지시 WAIT'});
  await awaitView(a,id,d=>d.items.some(x=>x.text==='추가 지시 WAIT'));
  await send(a,'queue',{...running,confirmed:true,text:'다음 작업'});
  await send(a,'queue',{...running,confirmed:true,text:'지울 메시지'});
  const queued=await awaitView(a,id,d=>d.queue.length===2);
  await assert.rejects(send(a,'queueStart',{id,confirmed:true,queuedId:queued.queue[0].id}),/active turn/);
  await send(a,'queueRemove',{id,confirmed:true,queuedId:queued.queue[1].id});
  await send(a,'interrupt',{...running,confirmed:true});
  const interrupted=await awaitView(b,id,d=>d.turnStatus==='interrupted');
  assert.equal(interrupted.queue.length,1);
  await send(b,'queueStart',{id,confirmed:true,queuedId:interrupted.queue[0].id});
  await awaitView(a,id,d=>d.turnStatus==='completed'&&!d.queue.length);
  await assert.rejects(send(a,'queueRemove',{id,confirmed:true,queuedId:queued.queue[1].id}),/already|resolved|processed/);
  // Join a turn that another CLI client started, answer an outstanding question, and reject replay.
  const ask=await send(a,'create',{cwd:f.cwd,text:'QUESTION',mode:'workspace'});
  await awaitView(a,ask.id,d=>d.questions[0]?.kind==='ask');
  await send(b,'join',ask);
  const q=await awaitView(b,ask.id,d=>d.questions.length>0);
  assert.equal(q.questions[0].kind,'ask');
  const answer={id:ask.id,ref:q.questions[0].ref,answers:['Table']};
  await send(b,'respond',answer);
  await awaitView(a,ask.id,d=>!d.questions.length&&d.turnStatus==='completed');
  await assert.rejects(send(b,'respond',answer),/already|resolved|processed/);
  const test=await send(a,'create',{cwd:f.cwd,text:'APPROVAL'});
  const wait=await awaitView(a,test.id,d=>d.questions.length>0);
  assert.ok(wait.questions[0].canAccept);
  const approval={id:test.id,ref:wait.questions[0].ref};
  await assert.rejects(send(a,'respond',{...approval,decision:'acceptForSession'}),/permissions/);
  await send(a,'respond',{...approval,decision:'decline'});
  const done=await awaitView(a,test.id,d=>d.turnStatus==='completed');
  assert.ok(done.items.some(x=>x.type==='action'));
  assert.ok(!JSON.stringify(done.items).includes('POCKET_LOCAL_APPROVAL'));
  const patch=await send(a,'create',{cwd:f.cwd,text:'PATCHCHECK'});
  const preview=await awaitView(a,patch.id,d=>d.questions[0]?.kind==='file');
  assert.ok(preview.questions[0].canAccept);
  const file=path.join(f.cwd,'sample.txt');
  assert.ok(preview.questions[0].detail.includes(file));
  assert.ok(preview.questions[0].detail.includes('Codex Web Remote integration check'));
  assert.equal(fs.existsSync(file),false);
  await send(a,'respond',{id:patch.id,ref:preview.questions[0].ref,decision:'accept'});
  await awaitView(a,patch.id,d=>d.turnStatus==='completed');
  assert.equal(fs.readFileSync(file,'utf8'),'Codex Web Remote integration check\n');
});

test('per-profile model options, real next-turn choices, and unsupported pair rejection',async t=>{
  const f=await fixture(),a=f.api;
  t.after(f.close);
  const call=(action,args={},role='control')=>a.request({profile:'main',action,operation:randomUUID(),...args},role);
  const models=await call('models',{cwd:f.cwd});
  const astra=models.models.find(m=>m.model==='gpt-6.3-astra');
  const other=models.models.find(m=>m.model==='gpt-6.2-astra');
  assert.ok(astra.efforts.includes('persistent'));
  assert.ok(other.efforts.includes('ultra')&&!other.efforts.includes('persistent'));
  await assert.rejects(call('models',{cwd:f.cwd},'view'),/View-only/);
  await assert.rejects(call('models',{cwd:'/etc'}),/allowed project/);
  const initial={cwd:f.cwd,text:'초기 실행'};
  await assert.rejects(call('create',{...initial,choice:{model:other.model,effort:'persistent'}}),/reasoning effort/);
  await assert.rejects(call('create',{...initial,choice:{model:'unlisted',effort:'low'}}),/reasoning effort/);
  assert.equal((await call('list')).threads.length,0);
  const r=await call('create',{...initial,choice:{model:astra.model,effort:'max'}});
  const id=r.id;
  async function complete(turns) {
    for(let n=0;n<50;n++) {
      const data=await call('read',{id});
      if(data.thread.status!=='active'&&data.items.filter(x=>x.type==='answer').length===turns) return data.thread;
      await delay(100);
    }
    throw Error('model test timeout');
  }
  const first=await complete(1);
  assert.deepEqual([first.model,first.effort],[astra.model,'max']);
  const current=await call('models',{id},'view');
  assert.equal(current.model,astra.model);
  assert.equal(current.effort,'max');
  await assert.rejects(call('steer',{...r,text:'ignored',choice:{model:other.model,effort:'ultra'}}),/Cannot change/);
  await assert.rejects(call('start',{id,text:'ignored',choice:{model:other.model,effort:'ultra'}},'view'),/View-only/);
  await call('start',{id,text:'두 번째 실행',choice:{model:other.model,effort:'ultra'}});
  const second=await complete(2);
  assert.deepEqual([second.model,second.effort],[other.model,'ultra']);
  assert.equal(f.commands.at(-1).model,other.model);
  const untouched=await call('models',{cwd:f.cwd});
  assert.deepEqual([untouched.model,untouched.effort],[models.model,models.effort]);
  assert.equal((await call('list')).threads[0].effort,'ultra');
});
