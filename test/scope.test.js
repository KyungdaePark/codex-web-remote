import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {Codex} from '../host/codex.js';
import {fixture} from './fixture.mjs';

const profile='main';
const own=randomUUID(),other=randomUUID(),oldRun=randomUUID();
function harness() {
  const api=new Codex({host:'fixture',profiles:[{id:profile,title:'Main',home:'/demo'}],roots:['/projects'],noStart:true});
  const rpc=api.clients.get(profile);
  const calls=[];
  const login={account:{type:'chatgpt',email:'developer@example.test'},userId:'user-ref',workspaceRouting:{chatgptAccountId:'work-ref'}};
  const rows=[
    {id:own,name:'Current project',cwd:'/projects/a',source:'cli'},
    {id:other,name:'Older work',cwd:'/projects/b',source:'vscode'},
    {id:oldRun,name:'Earlier command',cwd:'/projects/c',source:'exec'}
  ];
  rpc.ensure=async()=>{};
  rpc.call=async(method,args)=>{
    calls.push([method,args]);
    if(method==='account/read') return login;
    if(method==='thread/list') {
      assert.equal(args.archived,false);
      assert.equal(args.useStateDbOnly,true);
      const visible=rows.filter(t=>(!args.currentAccountOnly||t.id===own)&&
        (!args.includedThreadIds||args.includedThreadIds.includes(t.id))&&
        (args.sourceKinds?args.sourceKinds.includes(t.source):t.source!=='exec')&&
        (!args.searchTerm||t.name.includes(args.searchTerm)));
      return {data:visible,nextCursor:args.cursor?null:'next-page'};
    }
    if(method==='thread/items/list') return {data:[{item:{id:'m1',type:'agentMessage',text:'fixture answer'},turnId:'turn1'}],nextCursor:'older'};
    if(method==='thread/turns/list'||method==='thread/queue/list'||method==='model/list') return {data:[]};
    if(method==='account/rateLimits/read') return {};
    throw Error('Unexpected RPC '+method);
  };
  const run=(action,data={},access='control')=>api.request({action,profile,...data},access);
  return {api,calls,rpc,login,run};
}

test('default and local selectors isolate login, profile, visibility metadata and pagination',async()=>{
  const {run,calls}=harness();
  const current=await run('list',{currentAccountOnly:false});
  assert.equal(current.account,'developer@example.test');
  assert.equal(current.scope,'current');
  assert.deepEqual(current.threads.map(t=>t.id),[own]);
  assert.ok(!JSON.stringify(current).includes('user-ref')&&!JSON.stringify(current).includes('work-ref'));
  const local=await run('list',{scope:'local',accountRef:current.accountRef});
  assert.deepEqual(local.threads.map(t=>[t.id,t.outsideAccount]),[[own,false],[other,true]]);
  assert.equal(local.cursor,'next-page');
  assert.equal((await run('list',{scope:'local',cursor:local.cursor})).cursor,null);
  const result=await run('list',{scope:'local',q:'Older'});
  assert.deepEqual(result.threads.map(t=>t.id),[other]);
  assert.equal((await run('list',{scope:'local',kind:'exec'})).threads[0].id,oldRun);
  assert.equal((await run('list',{kind:'exec'})).threads.length,0);
  for(const scope of [false,'*','all',null,{}]) await assert.rejects(run('list',{scope}));
  await assert.rejects(run('list',{scope:'local',profile:'missing'}));
  assert.ok(calls.some(([,p])=>p.currentAccountOnly===false&&p.cursor==='next-page'));
  assert.deepEqual((await run('list')).threads.map(t=>t.id),[own]);
});

test('view-only clients cannot widen scope, reveal full emails, or control other logins',async()=>{
  const {run,calls}=harness();
  assert.equal((await run('info',{},'view')).localHistory,false);
  assert.equal((await run('info')).localHistory,true);
  for(const action of ['list','status']) {
    const result=await run(action,{},'view');
    assert.equal(result.account,'deve…@example.test');
    assert.ok(!JSON.stringify(result).includes('developer@example.test'));
  }
  for(const action of ['read','list','models','status','steer','start','respond','queue','join','interrupt']) {
    await assert.rejects(run(action,{id:other,scope:'local',access:'control',localConfirmed:true,operation:randomUUID()},'view'));
  }
  for(const action of ['read','models','status']) await assert.rejects(run(action,{id:other,currentAccountOnly:false},'view'));
  assert.ok(!calls.some(([m,p])=>m==='thread/list'&&p.currentAccountOnly===false));
  assert.ok(!calls.some(([m])=>m==='thread/items/list'));
});

test('local reads and controls check the same scope, require explicit confirmation, and reject a stale login',async()=>{
  const {run,login,calls}=harness();
  const {accountRef}=await run('list');
  const local={scope:'local',id:other,accountRef};
  for(const action of ['read','models','status']) {
    await assert.rejects(run(action,{id:other}));
    await assert.rejects(run(action,{...local,id:randomUUID()}));
  }
  const read=await run('read',local);
  assert.equal(read.thread.outsideAccount,true);
  assert.equal(read.items[0].text,'fixture answer');
  assert.equal((await run('read',{...local,cursor:read.cursor})).items.length,1);
  assert.equal((await run('status',local)).thread.outsideAccount,true);
  assert.ok((await run('models',local)).models);
  for(const action of ['start','steer','queue','interrupt','respond','join','queueStart','queueRemove']) {
    await assert.rejects(run(action,{...local,confirmed:true,operation:randomUUID()}));
    await assert.rejects(run(action,{...local,localConfirmed:true,accountRef:undefined,operation:randomUUID()}));
  }
  login.workspaceRouting.chatgptAccountId='other-workspace';
  for(const action of ['read','models','status','list','start','steer']) {
    await assert.rejects(run(action,{...local,localConfirmed:true,operation:randomUUID()}),err=>err.accountChanged===true);
  }
  const latest=await run('list');
  assert.notEqual(latest.accountRef,accountRef);
  assert.equal(latest.account,'developer@example.test');
  assert.ok(!calls.some(([m])=>['thread/resume','turn/start','turn/steer'].includes(m)));
});

test('an isolated Codex server accepts a confirmed follow-up without changing logins',async t=>{
  const f=await fixture();
  t.after(f.close);
  const api=f.api,rpc=api.clients.get(profile);
  const run=(action,args={})=>api.request({profile,action,operation:randomUUID(),...args});
  const {id}=await run('create',{cwd:f.cwd,text:'Original message'});
  async function waitTurn(opts,count) {
    for(let tries=0;tries<75;tries++) {
      const v=await run('read',opts);
      if(v.thread.status!=='active'&&v.turnStatus==='completed'&&v.items.filter(i=>i.type==='answer').length===count) return v;
      await delay(80);
    }
    assert.fail('Expected a completed test turn');
  }
  await waitTurn({id},1);
  // Model a second login in a disposable app server. No real login files are touched.
  const original=rpc.call.bind(rpc);
  rpc.testLogin={account:{type:'chatgpt',email:'second@example.test'},userId:'second-login'};
  rpc.call=async(method,params)=>{
    const response=await original(method,params);
    if(method==='thread/list'&&params.currentAccountOnly) return {...response,data:response.data.filter(t=>t.id!==id)};
    return response;
  };
  assert.equal((await run('list')).threads.length,0);
  const {accountRef,threads}=await run('list',{scope:'local'});
  assert.ok(threads.some(t=>t.id===id&&t.outsideAccount));
  const opts={id,scope:'local',accountRef};
  await assert.rejects(run('start',{...opts,text:'Do not send'}));
  assert.equal(f.commands.length,1);
  await run('start',{...opts,localConfirmed:true,text:'Follow-up in the test profile'});
  const completed=await waitTurn(opts,2);
  assert.equal(completed.thread.outsideAccount,true);
  assert.equal(f.commands.at(-1).prompt,'Follow-up in the test profile');
  assert.equal((await run('list')).account,'second@example.test');
});
