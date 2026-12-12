import assert from 'node:assert/strict';
import WebSocket, {createWebSocketStream} from 'ws';
import {control} from '../host/state.js';
import {answer,credential,random,pairSecret} from '../public/wire.js';
import {randomUUID} from 'node:crypto';

const {origin,profiles}=await control({action:'status'});
if(!origin.startsWith('http://127.0.0.1:')&&!process.argv.includes('--live-view')) throw Error('Use --live-view for an existing host.');
const url=origin.replace(/^http/,'ws')+'/v1/device';
const watch=setTimeout(()=>{console.error('relay test timeout');process.exit(2);},120000);
function dial(gate,source=origin) {
  const ws=new WebSocket(url,['cp1','gate.'+gate],{origin:source,handshakeTimeout:10000,perMessageDeflate:false});
  const stream=createWebSocketStream(ws,{objectMode:true});
  const it=stream[Symbol.asyncIterator]();
  async function receive() {
    const data=await it.next();
    if(data.done) throw Error('disconnected');
    return data.value.toString();
  }
  return {ws,receive};
}
async function connect(auth) {
  const link=dial(auth.gate);
  const {hello,channel}=await answer(auth,JSON.parse(await link.receive()));
  link.ws.send(JSON.stringify(hello));
  const exchange=async msg=>{
    if(msg) link.ws.send(await channel.seal(msg));
    return channel.open(await link.receive());
  };
  const greeting=await exchange();
  assert.equal(greeting.event,'hello');
  return {...link,exchange,greeting};
}
const invite=await control({action:'pair',view:true});
const ticket=await credential(pairSecret(invite.code));
let key;
try {
  const wrongOrigin=dial(ticket.gate,'https://example.invalid');
  await assert.rejects(wrongOrigin.receive(),/403/);
  const wrongGate=dial((await credential(random())).gate);
  await assert.rejects(wrongGate.receive(),/403/);
  console.log('unrelated origins & unknown devices rejected');
  const temp=await connect(ticket);
  assert.equal(temp.greeting.ticket,true);
  const secret=random();
  key=await credential(secret);
  const r=await temp.exchange({action:'pair',secret,name:'Temporary web check '+random(4)});
  assert.equal(r.event,'paired');
  const id=r.device.id;
  try {
    const expired=dial(ticket.gate);
    await assert.rejects(expired.receive(),/403/);
    const device=await connect(key);
    assert.equal(device.greeting.access,'view');
    let i=0;
    async function rpc(req) {
      const res=await device.exchange({...req,id:++i});
      assert.equal(res.id,i);
      if(res.error) throw Error(res.error);
      return res.result;
    }
    const info=await rpc({action:'info'});
    assert.deepEqual(info.profiles.map(p=>p.id),profiles);
    console.log('one-time registration & private credentials OK');
    await assert.rejects(rpc({action:'create',profile:profiles[0],operation:randomUUID()}),/View-only/);
    await assert.rejects(rpc({action:'account/read',profile:profiles[0]}),/Unsupported/);
    const want=process.env.TEST_ALL ? profiles : profiles.slice(0,1);
    for(const profile of want) {
      const list=await rpc({action:'list',profile});
      const first=list.threads[0];
      if(first) {
        const view=await rpc({action:'read',profile,threadId:first.id});
        assert.equal(view.thread.id,first.id);
        assert.ok(!view.items.some(i=>['reasoning','commandExecution'].includes(i.type)));
        console.log(profile,list.kind,list.threads.length,'recent,',view.items.length,'safe display items,',view.thread.status);
      }
    }
    device.ws.close();
  } finally {
    await control({action:'revoke',id});
  }
  const gone=dial(key.gate);
  await assert.rejects(gone.receive(),/403/);
  console.log('revoked device blocked');
} finally {clearTimeout(watch);}
