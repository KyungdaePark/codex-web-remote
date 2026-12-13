// For manual development with a separate loopback Wrangler dev instance only.
import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {read,configFile,socket} from '../host/state.js';
import {Codex} from '../host/codex.js';
import {fixture} from './fixture.mjs';
import {setTimeout as delay} from 'node:timers/promises';
const settings=read(configFile);
if(!process.env.CODEX_WEB_REMOTE_HOME||!process.env.CODEX_WEB_REMOTE_STATE||!/^http:\/\/127\.0\.0\.1:\d+$/.test(settings.origin)||fs.existsSync(socket))
  throw Error('A private, idle, loopback-only test configuration is required.');
const demo=await fixture();
process.once('uncaughtException',async err=>{console.error(err);await demo.close();process.exit(1);});
process.once('SIGINT',async()=>{await demo.close();process.exit(0);});
process.once('SIGTERM',async()=>{await demo.close();process.exit(0);});
const original=Codex.prototype.request;
const api=demo.api;
const run=req=>original.call(api,req);
async function seed(text,cwd,id) {
  const r=await run({profile:'main',action:id?'start':'create',id,text,cwd,operation:randomUUID(),
    choice:id?undefined:{model:'gpt-6.3-astra',effort:'persistent'}});
  for(let n=0;n<120;n++) {
    await delay(40);
    const v=await run({profile:'main',action:'read',id:r.id});
    if(v.thread.status!=='active' && v.turnStatus==='completed'&&v.items.some(x=>x.type==='user'&&x.text===text)) return r.id;
  }
  throw Error('Synthetic message did not complete');
}
if(process.env.POCKET_LONG_TEST==='1') {
  for(const [folder,titles] of [
    ['atlas-web',['Improve mobile navigation','Compare rendering times','Refine the chart legend']],
    ['field-notes',['Verify the results table','Document the experiment','Summarize related work']],
    ['studio-kit',['Check narrow layouts','Fix the portrait preview','Run browser checks']],
    ['codex-web-remote',['Review device pairing','Add a model picker']]
  ]) {
    const cwd=demo.dir+'/'+folder;
    fs.mkdirSync(cwd);
    for(const text of titles) await seed(text,cwd);
  }
  const cwd=demo.dir+'/codex-web-remote';
  if(process.env.POCKET_GALLERY==='1') {
    await seed('Keep scroll position stable',cwd);
    await seed('Check scrollback across browsers',cwd);
  } else {
    const id=await seed('Keep scroll position stable',cwd);
    for(let n=1;n<=80;n++) await seed('Entry '+String(n).padStart(3,'0')+' · Scrollback check',cwd,id);
    await seed('Check scrollback across browsers',cwd,id);
  }
} else {
  for(const text of ['Summarize the results','Check remaining warnings','Run the examples again','Review the latest changes'])
    await seed(text,demo.cwd);
}
// Only the isolated harness simulates a historical login. Real profile files are never read.
if(process.env.TEST_LOGIN_SCOPE==='1') {
  const past=await seed('Previous login project',demo.cwd);
  const rpc=api.clients.get('main');
  const originalRpc=rpc.call.bind(rpc);
  const changeMarker=path.join(path.dirname(configFile),'switch-test-login');
  rpc.call=async(method,params)=>{
    if(method==='account/read' && fs.existsSync(changeMarker))
      return {account:{type:'chatgpt',email:'next@example.test'},userId:'new-fixture-login'};
    const reply=await originalRpc(method,params);
    if(method==='thread/list'&&params.currentAccountOnly) return {...reply,data:reply.data.filter(t=>t.id!==past)};
    return reply;
  };
}
// Run only the fixture object; no production profile receives requests.
Codex.prototype.request=async function(req,access){
  if(req.action==='read'&&req.cursor&&process.env.POCKET_LONG_TEST==='1') await delay(240);
  return original.call(api,req,access);
};
await import('../host/daemon.js');
console.log('Fixture ready');
