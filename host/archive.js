// Old JSONL threads have no thread/items/list. Walking whole turns can parse several GB
// for one page. Read bounded blocks backwards, starting only from the app-server's
// account-filtered metadata. No paths, JSON records or tool payloads cross this boundary.
import {constants} from 'node:fs';
import {open,realpath} from 'node:fs/promises';
import path from 'node:path';

const BLOCK=256*1024;
const PAGE_LIMIT=4*1024*1024;
const MAX_ROW=2*1024*1024;
const safeText=s=>s.length>40000?s.slice(0,40000)+'…':s;
const stamp=s=>Date.parse(s)||0;

function parseEvent(line) {
  if(!line.length||line.length>MAX_ROW) return;
  const start=line.subarray(0,250).toString();
  if(!/"type"\s*:\s*"event_msg"/.test(start)) return;
  let obj;
  try {obj=JSON.parse(line.toString('utf8'));} catch {return;}
  if(obj.type!=='event_msg'||!obj.payload) return;
  const p=obj.payload;
  if(p.type==='task_started'||p.type==='task_complete'||p.type==='turn_aborted') {
    const status=p.type==='task_started'?'inProgress':p.type==='task_complete'?'completed':'interrupted';
    return {marker:{id:p.turn_id,status}};
  }
  if(p.type==='thread_rolled_back') return {skip:Math.max(0,Number(p.num_turns)||0)};
  if(!['user_message','agent_message'].includes(p.type)||typeof p.message!=='string'||!p.message) return;
  return {time:stamp(obj.timestamp),type:p.type==='user_message'?'user':p.phase==='commentary'?'progress':'answer',text:safeText(p.message)};
}

export async function archivePage(home,t,cursor) {
  if(t.historyMode!=='legacy'||!t.path||!t.path.endsWith('-'+t.id+'.jsonl')) throw Error('Unexpected history');
  const root=await realpath(path.join(home,'sessions'));
  const file=await realpath(t.path);
  if(root!==path.join(await realpath(home),'sessions') || file!==t.path || !file.startsWith(root+path.sep)) throw Error('Invalid path');
  const handle=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try {
    const stat=await handle.stat();
    if(!stat.isFile()||stat.uid!==process.getuid()) throw Error('Unexpected history file');
    const match=cursor && /^archive1:(\d{1,15}):(\d{1,9})$/.exec(cursor);
    if(cursor&&!match) throw Error('Invalid cursor');
    let pos=match?Number(match[1]):stat.size;
    if(pos>stat.size) throw Error('Stale cursor');
    let skip=match?Number(match[2]):0;
    const items=[];
    let latest=null,bodySize=0,cut=pos,bytes=0,carry=Buffer.alloc(0),oversize=false,done=false;
    function consume(line,offset) {
      cut=offset;
      const ev=parseEvent(line);
      if(!ev) return;
      if(ev.skip!=null) {skip+=ev.skip;return;}
      if(skip) {if(ev.marker?.status==='inProgress') skip--;return;}
      if(ev.marker) {latest??=ev.marker;return;}
      items.push({...ev,id:'archive-'+offset,turn:'archive'});
      bodySize+=Buffer.byteLength(ev.text);
      if(items.length>=30||bodySize>340000) done=true;
    }
    while(pos>0&&!done&&bytes<PAGE_LIMIT) {
      const size=Math.min(pos,BLOCK);
      pos-=size;bytes+=size;
      const block=Buffer.alloc(size);
      const read=await handle.read(block,0,size,pos);
      if(read.bytesRead!==size) throw Error('History changed');
      let end=size;
      while(end>0&&!done) {
        const nl=block.lastIndexOf(10,end-1);
        if(nl<0) break;
        const row=block.subarray(nl+1,end);
        if(!oversize) consume(carry.length?Buffer.concat([row,carry]):row,pos+nl+1);
        else cut=pos+nl+1;
        carry=Buffer.alloc(0);oversize=false;end=nl;
      }
      if(done) break;
      if(carry.length+end>MAX_ROW) {oversize=true;carry=Buffer.alloc(0);}
      if(!oversize) carry=Buffer.concat([block.subarray(0,end),carry]);
      if(!pos) {if(!oversize) consume(carry,0);else cut=0;}
    }
    // An over-sized non-message row can occupy the entire read budget. Its partial
    // prefix is not valid JSON and must not cause a cursor loop on the following page.
    const next=done?cut:pos===0?0:Math.min(cut,oversize?pos:cut);
    return {items:items.reverse(),cursor:next?'archive1:'+next+':'+skip:null,latest};
  } finally {await handle.close();}
}
