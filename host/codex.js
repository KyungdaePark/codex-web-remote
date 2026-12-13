import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHmac,randomBytes,randomUUID} from 'node:crypto';
import WebSocket from 'ws';
import {archivePage} from './archive.js';

const run=promisify(execFile);
const delay=n=>new Promise(resolve=>setTimeout(resolve,n));
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const idOK=x=>typeof x==='string' && uuid.test(x);
const clip=(s,n=120)=>typeof s==='string' ? (s.length>n?s.slice(0,n)+'…':s) : '';
const status=s=>s?.type || 'notLoaded';
const isOpen=ws=>ws?.readyState===WebSocket.OPEN;
export class VisibleError extends Error {}
const fail=s=>{throw new VisibleError(s);};
function page(v) {
  if (v==null || v==='') return undefined;
  if(typeof v!=='string'||v.length>3000) fail("Invalid pagination cursor.");
  return v;
}
function input(text) {
  if (typeof text!=='string'||!text.trim()||text.length>10000) fail("Enter a message of 1 to 10,000 characters.");
  return [{type:'text',text:text.trim(),text_elements:[]}];
}
// A connector-local tag catches login changes, including workspace changes with the same email.
// The browser never receives the underlying account or workspace identifiers.
const refKey=randomBytes(32);
function emailHint(s) {
  return typeof s==='string' && s.includes('@') ? s.slice(0,Math.min(4,s.indexOf('@')))+'…@'+s.split('@').at(-1) : 'ChatGPT';
}
function inputText(items) {
  return (items||[]).map(i=>i.type==='text' ? i.text : i.type==='mention'?'@'+i.name:i.type==='skill'?'$'+i.name:"[Attachment]").join('\n');
}
const opaqueText=/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/;
const patchKey=p=>[p.threadId,p.turnId,p.itemId||p.item?.id].join('/');
function fullPatch(changes) {
  if(!Array.isArray(changes)||!changes.length||changes.length>12) return '';
  const parts=[];
  for(const change of changes) {
    const kind=change.kind?.type;
    const to=change.kind?.move_path;
    if(!['add','delete','update'].includes(kind)||!change.path||typeof change.diff!=='string'||
       change.diff.length>18000||opaqueText.test(change.path+change.diff+(to||''))) return '';
    const verb={add:"Add",delete:"Delete",update:"Update"}[kind];
    parts.push(verb+'  '+JSON.stringify(change.path)+(to?' → '+JSON.stringify(to):'')+'\n'+change.diff);
  }
  const result=parts.join('\n\n');
  return result.length<=18000?result:'';
}
function thread(t) {
  return {
    id:t.id,title:clip(t.name||t.preview||"New chat",126).replace(/\s+/g,' '),cwd:clip(t.cwd,1024),
    model:clip(t.model,140),effort:clip(t.reasoningEffort,60),
    time:t.updatedAt,status:status(t.status),flags:t.status?.activeFlags||[],
    outsideAccount:t.outsideAccount===true,source:t.source==='exec'?'exec':'chat',canWrite:t.canAcceptDirectInput!==false
  };
}
function changedFile(change,cwd) {
  const name=change.path||'';
  const relative=cwd&&name.startsWith(cwd+'/')?name.slice(cwd.length+1):path.basename(name);
  const info={path:clip(relative,155),kind:change.kind?.type};
  if(typeof change.diff!=='string'||change.diff.length>500000) return info;
  const diff=change.diff;
  const lines=diff?(diff.match(/\n/g)||[]).length+Number(!diff.endsWith('\n')):0;
  if(info.kind==='add') return {...info,plus:lines,minus:0};
  if(info.kind==='delete') return {...info,plus:0,minus:lines};
  if(!/^@@ /m.test(diff)) return info;
  let plus=0,minus=0,body=false;
  for(const line of diff.split('\n')) {
    if(line.startsWith('@@ ')) body=true;
    if(!body) continue;
    if(line.startsWith('+')) plus++;
    if(line.startsWith('-')) minus++;
  }
  return {...info,plus,minus};
}
function itemData(entry,cwd) {
  const i=entry.item;
  const row={id:i.id,time:entry.startedAtMs||entry.completedAtMs||0,turn:entry.turnId};
  // Never forward reasoning, tool arguments, command output, media data or arbitrary protocol objects.
  switch(i.type) {
    case 'userMessage': return {...row,type:'user',text:clip(inputText(i.content),22000)};
    case 'agentMessage':
    case 'plan': return {...row,type:i.phase==='commentary'?'progress':'answer',text:clip(i.text,40000)};
    case 'commandExecution':
      return {...row,type:'action',text:"Run command",status:i.status,exit:i.exitCode};
    case 'fileChange':
      if(i.status==='completed' && i.changes?.length) return {...row,type:'files',text:"File changes",total:i.changes.length,
        files:i.changes.slice(0,24).map(x=>changedFile(x,cwd))};
      return {...row,type:'action',text:"File changes · "+(i.changes||[]).slice(0,5).map(x=>clip(path.basename(x.path||''),72)).join(', '),status:i.status};
    case 'mcpToolCall': return {...row,type:'action',text:clip(i.server+' · '+i.tool,120),status:i.status};
    case 'webSearch': return {...row,type:'action',text:"Web search"};
    case 'imageGeneration': return {...row,type:'action',text:"Image generation",status:i.status};
    default:return null;
  }
}
function safeItems(data,cwd) {
  const out=[];
  let left=140000;
  for(const e of data) {
    const m=itemData(e,cwd);
    if(!m || !m.text) continue;
    const original=m.text;
    const max=Math.max(1200,Math.min(left,40000));
    m.text=clip(original,max);
    left-=m.text.length;
    out.push(m);
  }
  return out.reverse();
}
function interpret(err) {
  const m=String(err.message||'');
  if(/writer|already in use|owned by|thread.*locked|another process/i.test(m)) return "Another Codex process owns this chat. Finish that session, then try again.";
  if(/auth|sign.in|logged (out|in)|unauthorized/i.test(m)) return "Check this profile's sign-in on the host.";
  if(/not found|no rollout|missing thread|thread not loaded/i.test(m)) return "Chat not found. Refresh the list.";
  if(/not supported|unsupported|unrecognized/i.test(m)) return "Unavailable for this CLI version or chat.";
  if(/no active turn|not active|turn.*mismatch|expected turn/i.test(m)) return "The task state changed. Refresh the chat.";
  return "Could not complete the Codex request. "+(err.code?'('+Number(err.code)+')':'');
}
async function startServer(profile,config) {
  // A transient unit keeps the official app-server independent of the browser connector.
  // It uses the normal per-home Unix control socket. No TCP listener, new auth or copying.
  const args=['--user','--quiet','--collect','--unit=codex-web-remote-'+profile.id+'-server',
    '--property=UMask=0077','--property=WorkingDirectory='+os.homedir(),
    '--setenv=CODEX_HOME='+profile.home,config.codex,'app-server','--listen','unix://'];
  try {await run('/usr/bin/systemd-run',args,{timeout:8000});} catch {}
}
class LocalRpc {
  constructor(profile,config) {
    this.profile=profile;
    this.config=config;
    this.seq=0;
    this.calls=new Map();
    this.pending=new Map();
    this.patches=new Map();
    this.attached=new Set();
    this.deltas=new Map();
    this.socket=path.join(profile.home,'app-server-control','app-server-control.sock');
  }
  async ensure() {
    if(this.connecting) return this.connecting;
    if(isOpen(this.ws)) return;
    this.connecting=this.open().finally(()=>this.connecting=null);
    return this.connecting;
  }
  async dial() {
    // Codex places a symlink in CODEX_HOME. A long alias can exceed sockaddr_un
    // even when the actual control socket has a short name.
    const target=await fs.promises.realpath(this.socket);
    const st=await fs.promises.stat(target);
    if(Buffer.byteLength(target)>107) fail('The Unix socket path is too long. Choose a shorter Codex home.');
    if(!st.isSocket() || st.uid!==process.getuid() || (st.mode&0o077)!==0) fail("The local Codex socket is not private or belongs to a different user.");
    return new Promise((resolve,reject)=>{
      const ws=new WebSocket('ws+unix://'+target+':/',{perMessageDeflate:false,handshakeTimeout:4000,maxPayload:48*1024*1024});
      ws.once('error',reject);
      ws.once('open',()=>resolve(ws));
    });
  }
  async open() {
    let ws;
    try {ws=await this.dial();}
    catch(e) {
      if(!['ENOENT','ECONNREFUSED'].includes(e.code) || this.config.noStart) throw e;
      if(!fs.existsSync(path.join(this.profile.home,'auth.json'))) fail("Sign in to this profile on your computer.");
      await startServer(this.profile,this.config);
      for(let i=0;i<40&&!ws;i++) {
        await delay(200);
        try {ws=await this.dial();} catch(e) {if(e instanceof VisibleError) throw e;}
      }
      if(!ws) fail("Could not start the app server. Check the host CLI.");
    }
    this.ws=ws;
    ws.on('error',()=>{});
    ws.on('close',()=>{
      if(this.ws!==ws) return;
      this.ws=null;
      for(const c of this.calls.values()) {
        clearTimeout(c.timer);
        c.reject(new VisibleError("Codex disconnected. Check the chat before retrying."));
      }
      this.calls.clear();this.pending.clear();this.patches.clear();this.attached.clear();this.deltas.clear();
    });
    ws.on('message',data=>{
      try {this.message(JSON.parse(data.toString()));} catch {}
    });
    try {
      const hello=await this.call('initialize',{clientInfo:{name:'codex_web_remote',title:'Codex Web Remote',version:'1.0.0'},capabilities:{experimentalApi:true}});
      if(path.resolve(hello.codexHome)!==path.resolve(this.profile.home)) fail("The server belongs to a different Codex home.");
      this.send({method:'initialized'});
    } catch(e) {ws.terminate();throw e;}
  }
  send(m) {
    if(!isOpen(this.ws)) fail("Codex disconnected.");
    this.ws.send(JSON.stringify(m));
  }
  call(method,params) {
    if(this.calls.size>=50) fail("Too many pending requests. Try again shortly.");
    const id=++this.seq;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{
        this.calls.delete(id);
        reject(new VisibleError("Codex is taking longer than expected. Check the chat before resending."));
      },35000);
      this.calls.set(id,{resolve,reject,timer});
      try {this.send({id,method,params});} catch(e) {clearTimeout(timer);this.calls.delete(id);reject(e);}
    });
  }
  message(d) {
    if(!d.method) {
      const c=this.calls.get(d.id);
      if(!c) return;
      this.calls.delete(d.id);
      clearTimeout(c.timer);
      if(d.error) c.reject(new VisibleError(interpret(d.error)));
      else c.resolve(d.result);
      return;
    }
    const p=d.params||{};
    if(d.method==='serverRequest/resolved') {
      this.pending.delete(p.requestId);
      return;
    }
    if((d.method==='item/started'&&p.item?.type==='fileChange')||d.method==='item/fileChange/patchUpdated') {
      const key=patchKey(p);
      const detail=fullPatch(p.item?.changes||p.changes);
      if(this.patches.size>=60) this.patches.delete(this.patches.keys().next().value);
      this.patches.set(key,detail);
      // A revised patch invalidates any open confirmation dialog for the previous version.
      for(const q of this.pending.values()) if(patchKey(q.p)===key) q.ref=randomUUID();
    }
    if(d.method==='item/completed' && p.item?.type==='fileChange') this.patches.delete(patchKey(p));
    if(d.method==='item/agentMessage/delta' && p.threadId && p.itemId) {
      const prev=this.deltas.get(p.threadId);
      const next=prev?.id===p.itemId ? prev.text : '';
      if(this.deltas.size>40) this.deltas.delete(this.deltas.keys().next().value);
      this.deltas.set(p.threadId,{id:p.itemId,turn:p.turnId,text:clip(next+p.delta,40000),type:'progress'});
    }
    if(d.method==='item/completed' && this.deltas.get(p.threadId)?.id===p.item?.id) this.deltas.delete(p.threadId);
    if(d.method==='turn/completed' || d.method==='thread/closed') {
      this.deltas.delete(p.threadId);
      for(const key of this.patches.keys()) if(key.startsWith(p.threadId+'/')) this.patches.delete(key);
      for(const [id,q] of this.pending) if(q.p.threadId===p.threadId && (!p.turn||q.p.turnId===p.turn.id)) this.pending.delete(id);
      if(d.method==='thread/closed') this.attached.delete(p.threadId);
    }
    if(d.id==null || !idOK(p.threadId)) return;
    if(!['item/commandExecution/requestApproval','item/fileChange/requestApproval','item/tool/requestUserInput'].includes(d.method)) return;
    if(this.pending.size>=100) return;
    this.pending.set(d.id,{p,method:d.method,ref:randomUUID()});
  }
  questions(id) {
    const out=[];
    for(const {p,method,ref} of this.pending.values()) {
      if(p.threadId!==id) continue;
      if(method==='item/tool/requestUserInput') {
        const q=p.questions||[];
        if(q.some(i=>i.isSecret)) {out.push({ref,kind:'local'});continue;}
        out.push({ref,kind:'ask',questions:q.slice(0,8).map(x=>({
          header:clip(x.header,100),question:clip(x.question,1300),
          options:(x.options||[]).slice(0,15).map(o=>({label:clip(o.label,300),description:clip(o.description,500)}))
        }))});
      } else {
        const command=method==='item/commandExecution/requestApproval';
        const detail=command?p.command:(this.patches.get(patchKey(p))||p.grantRoot);
        const allowed=p.availableDecisions;
        const canAccept=command
          ? !!(detail && detail.length<=4500 && !opaqueText.test(detail) && !p.additionalPermissions && !p.networkApprovalContext
              && (!allowed||allowed.includes('accept')))
          : !!(detail && !p.grantRoot && this.patches.has(patchKey(p)));
        out.push({ref,kind:command?'command':'file',reason:clip(p.reason,1024),detail:clip(detail,command?4500:18000),cwd:clip(p.cwd,1000),canAccept});
      }
    }
    return out.slice(0,4);
  }
  respond(id,body) {
    const entry=[...this.pending].find(([,q])=>q.p.threadId===id && q.ref===body.ref);
    if(!entry) fail("This request was resolved or expired.");
    const [rpcId,{p,method,ref}]=entry;
    let result;
    if(method==='item/tool/requestUserInput') {
      if(!Array.isArray(body.answers)||body.answers.length!==p.questions.length||p.questions.some(q=>q.isSecret)) fail("Answer this question on your computer.");
      result={answers:Object.create(null)};
      p.questions.forEach((q,i)=>{
        const value=body.answers[i];
        if(typeof value!=='string'||!value.trim()||value.length>2400) fail("Answer every question.");
        result.answers[q.id]={answers:[value.trim()]};
      });
    } else {
      const a=this.questions(id).find(q=>q.ref===ref);
      if(body.decision!=='decline' && !(a?.canAccept&&body.decision==='accept')) fail("Review these permissions on your computer.");
      result={decision:body.decision};
    }
    this.send({id:rpcId,result});
    this.pending.delete(rpcId);
    return {ok:true};
  }
  async account(access='view',expected) {
    const {account,userId,workspaceRouting}=await this.call('account/read',{refreshToken:false});
    const email=typeof account?.email==='string'?account.email.trim():'';
    const accountRef=createHmac('sha256',this.config.hostKey||refKey).update('codex-web-remote/account/1/')
      .update(JSON.stringify([this.profile.id,account?.type,userId,workspaceRouting?.chatgptAccountId,account?.workspaceName,email]))
      .digest('base64url');
    if(expected!==undefined && expected!==accountRef) {
      const error=new VisibleError("The CLI login has changed. Reload the list and confirm the account before continuing.");
      error.accountChanged=true;
      throw error;
    }
    if(account?.type!=='chatgpt') fail("Sign in to ChatGPT in the selected CLI profile.");
    const label=access==='control'&&email.includes('@')?email:emailHint(email);
    return {account:label,accountRef};
  }
  list(args,scope='current') {
    // Only an explicitly authorized local scope can drop the current-login filter.
    return this.call('thread/list',{...args,currentAccountOnly:scope!=='local',useStateDbOnly:true,archived:false,sortKey:'updated_at'});
  }
  async rows(data,scope) {
    if(scope!=='local'||!data.length) return data.map(thread);
    // Batch the membership check, preserving the ordering and cursor of the original page.
    const visible=await this.list({includedThreadIds:data.map(t=>t.id),limit:data.length,
      sourceKinds:['cli','vscode','appServer','exec']});
    const current=new Set(visible.data.map(t=>t.id));
    return data.map(t=>thread({...t,outsideAccount:!current.has(t.id)}));
  }
  async visible(id,scope='current') {
    if(!idOK(id)) fail("Invalid chat ID.");
    const args={includedThreadIds:[id],sourceKinds:['cli','vscode','appServer','exec'],limit:1};
    // turn/start may return before the index commit. Retry the requested scope only.
    for(const wait of this.attached.has(id)?[0,40,100,240,500,850]:[0]) {
      if(wait) await delay(wait);
      const current=await this.list(args);
      const own=current.data.find(x=>x.id===id);
      if(own) return {...own,outsideAccount:false};
      if(scope==='local') {
        const local=await this.list(args,scope);
        const t=local.data.find(x=>x.id===id);
        if(t) return {...t,outsideAccount:true};
      }
    }
    if(scope==='local') fail("This conversation is not available in the selected profile.");
    fail("This chat is not visible to the current account in this profile.");
  }
  async attach(t) {
    if(this.attached.has(t.id) && status(t.status)!=='notLoaded') return;
    const r=await this.call('thread/resume',{threadId:t.id,excludeTurns:true});
    if(r.thread?.id!==t.id) fail("The chat changed.");
    this.attached.add(t.id);
  }
  async modelChoices(provider) {
    const rows=[];
    let cursor;
    for(let i=0;i<5;i++) {
      const page=await this.call('model/list',{limit:100,includeHidden:false,modelProvider:provider||undefined,cursor});
      for(const m of page.data) {
        if(m.hidden || !m.model || rows.some(r=>r.model===m.model)) continue;
        const efforts=[...new Set((m.supportedReasoningEfforts||[]).map(e=>e.reasoningEffort)
          .filter(x=>typeof x==='string'&&x.length<=60&&x.length))];
        rows.push({model:m.model,name:clip(m.displayName||m.model,140),efforts,
          defaultEffort:efforts.includes(m.defaultReasoningEffort)?m.defaultReasoningEffort:null,primary:!!m.isDefault});
      }
      cursor=page.nextCursor;
      if(!cursor) break;
    }
    return rows;
  }
  async options(t,cwd) {
    const config=t?null:(await this.call('config/read',{includeLayers:false,cwd})).config;
    const models=await this.modelChoices(t?.modelProvider||config?.model_provider);
    const model=t?t.model:(config.model||models.find(r=>r.primary)?.model);
    const entry=models.find(m=>m.model===model);
    const effort=t?t.reasoningEffort:(config.model_reasoning_effort||entry?.defaultEffort);
    return {models,model:clip(model,140),effort:clip(effort,60),
      source:t?(status(t.status)==='notLoaded'?'saved':'thread'):'default'};
  }
  async override(choice,t,cwd) {
    if(choice==null) return {};
    if(typeof choice.model!=='string' || typeof choice.effort!=='string') fail("Check the model and reasoning effort.");
    // Resolve capabilities again at the point of use, including after an account switch.
    const {models}=await this.options(t,cwd);
    if(!models.some(m=>m.model===choice.model && m.efforts.includes(choice.effort)))
      fail("Choose a supported reasoning effort for this profile and model.");
    return {model:choice.model,effort:choice.effort};
  }
  async usage() {
    const {rateLimits}=await this.call('account/rateLimits/read',null);
    return [rateLimits?.primary,rateLimits?.secondary].filter(w=>Number.isFinite(w?.usedPercent))
      .map(w=>({used:w.usedPercent,minutes:w.windowDurationMins,reset:w.resetsAt}));
  }
  async newest(t) {
    if(t.historyMode==='legacy') return (await archivePage(this.profile.home,t)).latest;
    const r=await this.call('thread/turns/list',{threadId:t.id,limit:1,itemsView:'notLoaded',sortDirection:'desc'});
    return r.data[0];
  }
  async items(id,cursor,cwd) {
    let next=page(cursor),items=[];
    for(let n=0;n<4;n++) {
      const r=await this.call('thread/items/list',{threadId:id,limit:36,sortDirection:'desc',cursor:next,
        deferOutput:{commandExecution:true,mcpToolCall:true}});
      items=safeItems(r.data,cwd).concat(items);
      next=r.nextCursor;
      if(!next || items.some(x=>x.type==='user'||x.type==='answer') || items.length>=40) break;
    }
    return {items,cursor:next||null};
  }
  async history(t,cursor) {
    const id=t.id;
    const archive=t.historyMode==='legacy';
    const pageResult=archive?archivePage(this.profile.home,t,page(cursor)):this.items(id,cursor,t.cwd);
    if(cursor) {
      const {items,cursor:next}=await pageResult;
      return {items,cursor:next};
    }
    const [slice,latest,queue]=await Promise.all([
      pageResult,archive?pageResult.then(r=>r.latest):this.newest(t),
      this.call('thread/queue/list',{threadId:id}).catch(()=>({data:[]}))
    ]);
    const delta=this.deltas.get(id);
    if(delta && !slice.items.some(i=>i.id===delta.id)) slice.items.push({...delta,type:'progress'});
    const live=latest?.status==='inProgress' && status(t.status)==='active';
    const turn=live ? latest.id : null;
    return {items:slice.items,cursor:slice.cursor,thread:thread(t),turn,turnStatus:latest?.status,
      failure:latest?.status==='failed'?clip(latest.error?.message,500):'',
      queue:queue.data.slice(0,5).map(q=>({id:q.id,text:clip(inputText(q.input),400)})),
      questions:this.questions(id),attached:this.attached.has(id)};
  }
}

export class Codex {
  constructor(config) {
    this.config=config;
    this.clients=new Map(config.profiles.map(p=>[p.id,new LocalRpc(p,config)]));
    this.writes=new Map();
  }
  async workspace(cwd,write) {
    if(typeof cwd!=='string'||!path.isAbsolute(cwd)||cwd.length>1024||/[\x00-\x1f]/.test(cwd)) fail("Enter an absolute project path.");
    const res=await fs.promises.realpath(cwd).catch(()=>null);
    if(!res || !(await fs.promises.stat(res)).isDirectory()) fail("Folder not found on your computer.");
    const match=this.config.roots.find(x=>res===x||res.startsWith(x+'/'));
    if(!match || res.split('/').some(x=>x.startsWith('.')) || res===path.resolve(fileURLToPath(new URL('..',import.meta.url)))) fail("Choose an allowed project folder.");
    if(write && (this.config.roots.includes(res)||res===os.homedir())) fail("Choose a project subfolder to edit files.");
    return res;
  }
  async request(req,access='control') {
    const {action,profile,id}=req;
    const profiles=this.config.profiles.map(p=>({id:p.id,title:p.title,folder:path.basename(p.home)}));
    if(action==='info') return {localHistory:access==='control',host:this.config.host,profiles,access,home:os.homedir(),roots:access==='control'?this.config.roots:[]};
    const c=this.clients.get(profile);
    if(!c) fail("Unknown profile.");
    if(!['list','read','models','status','create','start','steer','queue','queueStart','queueRemove','interrupt','respond','join'].includes(action)) fail("Unsupported request.");
    const scope=req.scope===undefined?'current':req.scope;
    if(scope!=='current'&&scope!=='local') fail("Choose Current account or All local chats.");
    if(scope==='local' && access!=='control') fail("Only control devices can view all local chats.");
    const write=!['list','read','models','status'].includes(action);
    if(write && access!=='control') fail("View-only device.");
    if(req.choice!=null&&!['create','start'].includes(action)) fail("Cannot change the model of an active task.");
    await c.ensure();
    const identity=await c.account(access,req.accountRef);
    const verify=()=>c.account(access,identity.accountRef);
    if(action==='models') {
      const t=id!=null?await c.visible(id,scope):null;
      if(!t && access!=='control') fail("View-only device.");
      return c.options(t,t?undefined:await this.workspace(req.cwd,false));
    }
    if(action==='status') {
      const t=id!=null?await c.visible(id,scope):null;
      const usage=await c.usage().catch(()=>[]);
      await verify();
      return {...identity,scope,usage,thread:t?thread(t):null};
    }
    if(action==='list') {
      const args={limit:35,cursor:page(req.cursor),searchTerm:clip(req.q,120).trim()||undefined};
      let kind=req.kind==='exec'?'exec':'chat';
      // The indexed default interactive query is much faster than an explicit list of equivalent sources.
      let r=await c.list({...args,sourceKinds:kind==='exec'?['exec']:undefined},scope);
      if(!req.kind && !args.cursor && !args.searchTerm && !r.data.length) {
        const execs=await c.list({...args,sourceKinds:['exec']},scope);
        if(execs.data.length) {r=execs;kind='exec';}
      }
      const threads=await c.rows(r.data,scope);
      await verify();
      return {...identity,scope,kind,threads,cursor:r.nextCursor||null};
    }
    if(action==='read') {
      const result=await c.history(await c.visible(id,scope),req.cursor);
      await verify();
      return {...result,scope,accountRef:identity.accountRef};
    }
    if(!idOK(req.operation)) fail("Missing operation ID.");
    // Serialize writes to a thread and retain a small idempotency cache across client reconnects.
    const key=profile+':'+identity.accountRef+':'+req.operation;
    for(const [k,v] of this.writes) if(v.expiry<Date.now()) this.writes.delete(k);
    if(this.writes.has(key)) return this.writes.get(key).result;
    if(this.writes.size>=256) fail("Too many requests. Try again shortly.");
    const conflict=[...this.writes.values()].find(r=>r.busy && r.profile===profile && r.id===id);
    if(conflict) fail("This chat is still processing the previous request.");
    const op={id,profile,busy:true,expiry:Date.now()+300000};
    this.writes.set(key,op);
    op.result=this.write(c,req,scope,verify).finally(()=>{op.busy=false;});
    return op.result;
  }
  async write(c,req,scope,verify) {
    const {action,id,operation}=req;
    const editable=req.mode==='workspace';
    const review={approvalPolicy:'on-request',approvalsReviewer:'user'};
    if(action==='create') {
      const content=input(req.text);
      const cwd=await this.workspace(req.cwd,editable);
      const override=await c.override(req.choice,null,cwd);
      await verify();
      const r=await c.call('thread/start',{cwd,...review,model:override.model,sandbox:editable?'workspace-write':'read-only'});
      c.attached.add(r.thread.id);
      await verify();
      const started=await c.call('turn/start',{threadId:r.thread.id,input:content,clientUserMessageId:operation,...override});
      return {id:r.thread.id,turn:started.turn.id};
    }
    const t=await c.visible(id,scope);
    if(t.outsideAccount && (req.localConfirmed!==true||!req.accountRef))
      fail("Confirm the active CLI login before acting on another account’s chat.");
    await verify();
    if(t.canAcceptDirectInput===false) fail("This chat does not accept input.");
    if(action==='respond') return c.respond(id,req);
    if(action==='join') {
      if(status(t.status)!=='active') fail("No active turn in this chat.");
      await c.attach(t);
      return {ok:true};
    }
    if(action==='queueStart'||action==='queueRemove') {
      if(!idOK(req.queuedId)||req.confirmed!==true) fail("Confirm the queued message.");
      const queue=await c.call('thread/queue/list',{threadId:id});
      if(!queue.data.some(q=>q.id===req.queuedId)) fail("The queued message was processed or removed.");
      const target={threadId:id,queuedSubmissionId:req.queuedId};
      await verify();
      if(action==='queueRemove') {
        if(!(await c.call('thread/queue/delete',target)).deleted) fail("This message has already been processed.");
        return {id,ok:true};
      }
      if(status(t.status)==='active') fail("Wait for the active turn to finish.");
      await c.attach(t);
      await verify();
      const started=await c.call('thread/queue/start',target);
      return {id,turn:started.turn.id};
    }
    if(action==='start') {
      const content=input(req.text);
      if(status(t.status)==='active') fail("A task is already running. Steer it or queue your message.");
      await this.workspace(t.cwd,editable);
      const override=await c.override(req.choice,t);
      await c.attach(t);
      const fresh=await c.visible(id,scope);
      await verify();
      if(status(fresh.status)==='active' || fresh.cwd!==t.cwd || fresh.outsideAccount!==t.outsideAccount) fail("Chat state changed. Refresh first.");
      const sandboxPolicy=editable ? {type:'workspaceWrite',writableRoots:[],networkAccess:false} : {type:'readOnly',networkAccess:false};
      const r=await c.call('turn/start',{threadId:id,input:content,...review,sandboxPolicy,clientUserMessageId:operation,...override});
      return {id,turn:r.turn.id};
    }
    if(!idOK(req.turn) || status(t.status)!=='active' || !req.confirmed) fail("Confirm the running task and its permissions.");
    await c.attach(t);
    const newest=await c.newest(t);
    if(newest?.status!=='inProgress'||newest.id!==req.turn) fail("This turn has ended. Refresh the chat.");
    await verify();
    if(action==='interrupt') await c.call('turn/interrupt',{threadId:id,turnId:req.turn});
    if(action==='steer') await c.call('turn/steer',{threadId:id,expectedTurnId:req.turn,input:input(req.text),clientUserMessageId:operation});
    if(action==='queue') await c.call('thread/queue/add',{threadId:id,input:input(req.text),clientUserMessageId:operation});
    return {id,ok:true};
  }
  close() { for(const c of this.clients.values()) c.ws?.close(); }
}
