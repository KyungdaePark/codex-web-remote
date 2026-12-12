import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {archivePage} from '../host/archive.js';
import {mergeHead} from '../public/history.js';
import {modelTitle,effortTitle} from '../public/models.js';

test('polling does not discard a previously prepended page, misapply cursors or duplicate an updated item',()=>{
  const m=(id,turn='a')=>({id:String(id),turn});
  const old=[m(1),m(2),m(3),m(4)];
  const change={...m(4),text:'changed'};
  const updated=mergeHead(old,{items:[m(3),change,m(5),m(5),m(1,'b')],cursor:'older'});
  assert.deepEqual(updated.rows,[m(1),m(2),m(3),change,m(5),m(1,'b')]);
  assert.equal(updated.replaceCursor,false);
  assert.equal(mergeHead(old,{items:[m(7)],cursor:'gap'}).disjoint,true);
  assert.equal(mergeHead(old,{items:[]}).rows,old);
  assert.equal(mergeHead(old,{items:[m(0),...old]}).replaceCursor,true);
});
test('model and effort labels do not substitute the default when current metadata is missing',()=>{
  assert.equal(modelTitle('gpt-6.3-astra'),'GPT-6.3 Astra');
  assert.equal(effortTitle('persistent'),'Persistent');
  assert.equal(effortTitle('ultra'),'Ultra');
  assert.equal(effortTitle('max'),'Max');
  assert.equal(effortTitle(null),'Unspecified');
});
test('legacy reverse pagination handles block boundaries, a 9 MB hidden record, Unicode and rollback',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'pocket-archive-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  fs.mkdirSync(path.join(home,'sessions'));
  const id=randomUUID();
  const file=path.join(home,'sessions','rollout-2026-12-13-'+id+'.jsonl');
  const meta={id,historyMode:'legacy',path:file};
  const rows=[],expected=[];
  const event=(type,fields={})=>rows.push(JSON.stringify({timestamp:'2026-12-12T16:00:00Z',type:'event_msg',payload:{type,...fields}}));
  for(let n=0;n<93;n++) {
    event('task_started',{turn_id:String(n)});
    const user='내역 '+n;
    const answer='답변 '+n+' 안녕'.repeat(n%4===0?4200:1);
    event('user_message',{message:user});
    event('agent_reasoning',{text:'NEVER_SHOW_PRIVATE_REASONING'});
    rows.push(JSON.stringify({type:'response_item',payload:{type:'message',message:'NEVER_SHOW_RAW_DATA'}}));
    if(n===43) event('token_count',{value:'x'.repeat(9*1024*1024)});
    event('agent_message',{message:answer,phase:'final_answer'});
    event('task_complete',{turn_id:String(n)});
    if(n!==91) expected.push(user,answer);
    if(n===91) event('thread_rolled_back',{num_turns:1});
  }
  fs.writeFileSync(file,rows.join('\n')+'\n',{mode:0o600});
  const seen=new Set();
  let cursor,out=[];
  do {
    const page=await archivePage(home,meta,cursor);
    if(!cursor) assert.equal(page.latest.id,'92');
    cursor=page.cursor;
    assert.ok(!seen.has(cursor));
    seen.add(cursor);
    out=page.items.concat(out);
    if(seen.size>20) throw Error('unbounded pagination');
  }while(cursor);
  assert.equal(new Set(out.map(m=>m.id)).size,out.length);
  assert.equal(out.length,expected.length);
  for(let i=0;i<out.length;i++) assert.ok(out[i].text===expected[i],'item index '+i);
  await assert.rejects(archivePage(home,meta,'archive1:999999999999:0'));
  await assert.rejects(archivePage(home,{...meta,id:randomUUID()}));
  await assert.rejects(archivePage(home,{...meta,historyMode:'paginated'}));
  const link=path.join(home,'sessions','redirect-'+id+'.jsonl');
  fs.symlinkSync(file,link);
  await assert.rejects(archivePage(home,{...meta,path:link}));
});
