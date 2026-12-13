import {L} from './language.js';
import {answer,credential,pairSecret,random} from './wire.js';

// Only non-exportable device material and an opaque routing ID remain after pairing.
let db;
async function vault() {
  if(db) return db;
  db=await new Promise((ok,no)=>{
    const req=indexedDB.open('pocket-devices',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('key');
    req.onerror=()=>no(req.error);
    req.onsuccess=()=>ok(req.result);
  });
  return db;
}
export async function device(data) {
  const store=await vault();
  return new Promise((ok,no)=>{
    const tx=store.transaction('key',data===undefined?'readonly':'readwrite');
    const keys=tx.objectStore('key');
    const req=data===undefined?keys.get('main'):data===null?keys.delete('main'):keys.put(data,'main');
    tx.oncomplete=()=>ok(req.result);
    tx.onabort=()=>no(tx.error);
    tx.onerror=()=>no(tx.error);
  });
}

function channel(cred,ticket) {
  let socket;
  let closed=false,online=false,notify=null,beat=null,received=Date.now();
  let sendChain=Promise.resolve(),readChain=Promise.resolve(),box=null;
  let seq=0;
  const inflight=new Map();
  function close(code) {
    if(closed) return;
    closed=true;
    clearInterval(beat);
    if(socket.readyState<2) socket.close();
    for(const {reject,timer} of inflight.values()) {
      clearTimeout(timer);
      reject(Error(L("Connection lost. Check the chat before sending again.")));
    }
    inflight.clear();
    if(online) notify?.(code);
  }
  function send(message) {
    sendChain=sendChain.then(async()=>{
      const data=await box.seal(message);
      if(closed || socket.readyState!==1) throw Error('offline');
      socket.send(data);
    }).catch(close);
  }
  function call(action,payload={}) {
    if(closed || !online) return Promise.reject(Error(L("Waiting for connection.")));
    return new Promise((resolve,reject)=>{
      const id=++seq;
      const timer=setTimeout(()=>{
        inflight.delete(id);
        reject(Error(L("Response delayed. Check the chat before retrying.")));
      },52000);
      inflight.set(id,{resolve,reject,timer});
      send({...payload,action,id});
    });
  }
  return new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>failed(),20000);
    function failed() {
      clearTimeout(timeout);
      if(!online) reject(Error(L("Could not connect. Check your pairing code and your computer.")));
      close();
    }
    socket=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/v1/device',['cp1','gate.'+cred.gate]);
    socket.onmessage=e=>{
      received=Date.now();
      if(e.data==='pong') return;
      readChain=readChain.then(async()=>{
        if(closed) return;
        if(!box) {
          const {hello,channel}=await answer(cred,JSON.parse(e.data));
          box=channel;
          socket.send(JSON.stringify(hello));
          return;
        }
        const msg=await box.open(e.data);
        if(!online) {
          if(msg.event==='hello' && msg.ticket && ticket) {
            send({action:'pair',name:ticket.name,secret:ticket.secret});
            return;
          }
          if(msg.event==='paired' && ticket) {
            clearTimeout(timeout);
            resolve({device:msg.device});
            close();
            return;
          }
          if(msg.event!=='hello'||msg.ticket||ticket) throw Error('handshake');
          online=true;clearTimeout(timeout);
          beat=setInterval(()=>{
            if(Date.now()-received>68000 || socket.readyState!==1) return close();
            socket.send('ping');
          },24000);
          resolve({call,close,meta:msg,onDisconnect:fn=>{notify=fn;if(closed) notify();},
            stale:()=>closed || Date.now()-received>62000});
          return;
        }
        const req=inflight.get(msg.id);
        if(!req) return;
        inflight.delete(msg.id);
        clearTimeout(req.timer);
        if(msg.error) req.reject(Object.assign(Error(L(String(msg.error))),{accountChanged:msg.accountChanged===true}));
        else req.resolve(msg.result);
      }).catch(failed);
    };
    socket.onclose=event=>readChain.finally(()=>online?close(event.code):failed());
    socket.onerror=failed;
  });
}
export async function pair(code,name) {
  let ticket;
  try {ticket=await credential(pairSecret(code));}
  catch {throw Error(L("Check the 32-character code in your terminal."));}
  const secret=random();
  const cred=await credential(secret);
  const shared=await channel(ticket,{name,secret});
  const entry={...cred,name,...shared.device};
  try {await device(entry);}
  catch {throw Error(L("Could not save this device. Allow site storage in a regular browser window and pair again."));}
  return entry;
}
export const connect=cred=>channel(cred,null);
