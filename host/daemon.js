import fs from 'node:fs';
import net from 'node:net';
import WebSocket from 'ws';
import {Registry} from './registry.js';
import {Codex,VisibleError} from './codex.js';
import {configFile,read,checkDir,root,state,socket,control,validateOrigin,validateProfile} from './state.js';
import {offer} from '../public/wire.js';

process.umask(0o077);
checkDir(root);
checkDir(state);
const config=read(configFile);
if(!config.origin) throw Error('Deploy your Worker before starting the connector.');
validateOrigin(config.origin);
config.profiles.forEach(validateProfile);
if(!/^[A-Za-z0-9_-]{43}$/.test(config.hostKey)) throw Error('Invalid local host key.');
const registry=new Registry();
await registry.load();
const codex=new Codex(config);
const sessions=new Map();
let link,stopped=false,ready=false,seen=0,attempt=0,rev=0,retry=null,ack=0;
const connected=()=>link?.readyState===WebSocket.OPEN;
const post=data=>{
  if(!connected()) return false;
  if(link.bufferedAmount>4*1024*1024) {link.terminate();return false;}
  link.send(JSON.stringify(data));
  return true;
};
function drop(sid,notify=true,revoked=false) {
  const s=sessions.get(sid);
  if(s) {
    s.dead=true;
    clearTimeout(s.timer);
    sessions.delete(sid);
  }
  if(notify) post({op:'close',sid,revoked});
}
function changes() {
  for(const [sid,s] of sessions) if(!registry.get(s.gate)) drop(sid,true,true);
  post({op:'allow',rev:++rev,routes:registry.routes});
}
async function newLink(s) {
  s.offer=await offer(s.record.cred);
  if(!s.dead) post({op:'frame',sid:s.sid,body:JSON.stringify(s.offer.hello)});
}
function write(s,value) {
  s.out=s.out.then(async()=>{
    if(s.dead) return;
    let data=value;
    if(Buffer.byteLength(JSON.stringify(data))>820000)
      data={id:value.id,error:"Response too large. Check the chat on your computer."};
    const body=await s.channel.seal(data);
    if(!s.dead) post({op:'frame',sid:s.sid,body});
  });
  return s.out;
}
async function handle(s,req) {
  if(!req || !Number.isSafeInteger(req.id) || req.id<=0 || typeof req.action!=='string') return drop(s.sid);
  const id=req.id;
  if(s.inFlight>=6) return write(s,{id,error:"Too many pending requests."});
  if(req.action==='unpair') {
    await write(s,{id,result:{ok:true}});
    registry.revoke(s.record.id);changes();
    return;
  }
  s.inFlight++;
  try {
    const result=await codex.request({...req,id:req.threadId},s.record.access);
    if(registry.get(s.gate)===s.record) await write(s,{id,result});
  } catch(err) {
    const error=err instanceof VisibleError ? err.message : "Check Codex on the host.";
    await write(s,{id,error,accountChanged:err instanceof VisibleError&&err.accountChanged===true});
  } finally {s.inFlight--;}
}
async function onFrame(s,body) {
  if(s.dead || registry.get(s.gate)!==s.record) return drop(s.sid);
  if(!s.channel) {
    if(body.length>600) throw Error('invalid frame');
    s.channel=await s.offer.finish(JSON.parse(body));
    s.offer=null;
    if(!s.record.ticket) clearTimeout(s.timer);
    await write(s,{event:'hello',ticket:!!s.record.ticket,access:s.record.access,device:s.record.id,until:s.record.until});
    return;
  }
  const req=await s.channel.open(body);
  if(s.record.ticket) {
    if(req?.action!=='pair'||typeof req.secret!=='string'||req.secret.length!==43||typeof req.name!=='string') throw Error('bad pairing');
    const device=await registry.redeem(s.gate,req.secret,req.name);
    await write(s,{event:'paired',device});
    changes();
    return;
  }
  if(Date.now()-s.rateSince>10000) {s.rateSince=Date.now();s.rate=0;}
  if(++s.rate>75) return drop(s.sid);
  void handle(s,req).catch(()=>drop(s.sid));
}
function onPacket(packet) {
  if(packet==='pong') return;
  const m=JSON.parse(packet);
  if(m.op==='ready') {ready=true;attempt=0;ack=Math.max(ack,m.rev);return;}
  const sid=m.sid;
  if(!/^[0-9a-f-]{36}$/.test(sid)) return;
  if(m.op==='close') return drop(sid,false);
  if(m.op==='open') {
    const record=registry.get(m.gate);
    if(sessions.has(sid)||!record||sessions.size>=24) return drop(sid);
    const s={sid,gate:m.gate,record,inFlight:0,rateSince:Date.now(),rate:0,out:Promise.resolve(),waiting:0};
    sessions.set(sid,s);
    s.timer=setTimeout(()=>drop(sid),20000);
    s.in=newLink(s).catch(()=>drop(sid));
    return;
  }
  const s=sessions.get(sid);
  if(!s||m.op!=='frame'||typeof m.body!=='string'||m.body.length>66000||++s.waiting>15) return drop(sid);
  s.in=s.in.then(()=>onFrame(s,m.body)).catch(()=>drop(sid)).finally(()=>s.waiting--);
}
function connect() {
  if(stopped) return;
  const ws=new WebSocket(config.origin.replace(/^http/,'ws')+'/v1/host',{
    headers:{Authorization:'Bearer '+config.hostKey},
    handshakeTimeout:16000,followRedirects:false,perMessageDeflate:false,maxPayload:140000
  });
  link=ws;
  ws.on('open',()=>{seen=Date.now();changes();});
  ws.on('message',data=>{
    seen=Date.now();
    try {onPacket(data.toString());} catch { ws.terminate(); }
  });
  ws.on('error',err=>{if(attempt%6===0) console.warn("Retrying connection",err.code||'WS');});
  ws.on('close',()=>{
    for(const sid of sessions.keys()) drop(sid,false);
    ready=false;
    if(!stopped) retry=setTimeout(connect,Math.min(30000,1000*2**Math.min(attempt++,5))+Math.random()*600);
  });
}
const beat=setInterval(()=>{
  if(registry.prune()) changes();
  if(connected()) {
    if(Date.now()-seen>70000) link.terminate(); else link.send('ping');
  }
},24000);
async function local(req) {
  if(req.action==='status') return {
    ready:ready&&connected(),origin:config.origin,host:config.host,profiles:config.profiles.map(p=>p.id),
    active:[...sessions.values()].filter(s=>!!s.channel&&!s.record.ticket).length,
    devices:registry.devices(),tickets:registry.routes.length-registry.devices().length
  };
  if(req.action==='pair') {
    if(!ready||!connected()) throw Error("Not connected to the relay yet. Try again shortly.");
    const invite=await registry.invite(req.view===true);
    changes();
    const version=rev;
    for(let n=0;ack<version&&n<40;n++) await new Promise(ok=>setTimeout(ok,100));
    if(ack<version) throw Error("Relay confirmation timed out. Try again.");
    return {origin:config.origin,...invite};
  }
  if(req.action==='revoke' && typeof req.id==='string') {
    const count=registry.revoke(req.id);
    changes();
    return {count};
  }
  throw Error("Invalid request.");
}
if(fs.existsSync(socket)) {
  let live=false;
  try {await control({action:'status'});live=true;} catch(e) {
    if(!['ECONNREFUSED','ENOENT'].includes(e.code)) throw e;
  }
  if(live || !fs.lstatSync(socket).isSocket()) throw Error("Already running.");
  fs.unlinkSync(socket);
}
const cli=net.createServer(sock=>{
  let data='',handled=false;
  sock.setTimeout(10000,()=>sock.destroy());
  sock.on('error',()=>{});
  sock.on('data',buf=>{
    if(handled) return;
    data+=buf.toString();
    if(data.length>2048) return sock.destroy();
    if(!data.includes('\n')) return;
    handled=true;
    try {
      local(JSON.parse(data)).then(r=>sock.end(JSON.stringify(r))).catch(e=>sock.end(JSON.stringify({error:e.message})));
    } catch {sock.destroy();}
  });
});
cli.listen(socket,()=>{fs.chmodSync(socket,0o600);connect();});
function stop() {
  if(stopped) return;
  stopped=true;
  clearTimeout(retry);clearInterval(beat);
  for(const sid of sessions.keys()) drop(sid,false);
  cli.close();
  link?.terminate();
  codex.close();
  setTimeout(()=>process.exit(0),500).unref();
}
process.on('SIGTERM',stop);
process.on('SIGINT',stop);
