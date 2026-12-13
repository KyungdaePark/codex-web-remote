import {L,locale,translateShell} from './language.js';
import {device,pair,connect} from './session.js';
import {$,el,btn,icon,iconButton,paintIcons,shortPath,when,stamp} from './format.js';
import {setupScanner,pairingCode} from './scanner.js';
import {History} from './history.js';
import {modelPicker,pairTitle} from './models.js';

const token=new URLSearchParams(location.hash.slice(1)).get('pair');
if(location.hash) history.replaceState(null,'',location.pathname);
translateShell();
paintIcons();
setupScanner();
const platform=/iPhone/.test(navigator.userAgent)?'iPhone':/iPad/.test(navigator.userAgent)||(/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1)?'iPad':/Android/.test(navigator.userAgent)?'Android':/Mac/.test(navigator.userAgent)?'Mac':/Windows/.test(navigator.userAgent)?'Windows':'PC';
$('device').value=platform;
if(token) $('code').value=token;
const show=(id,on=true)=>{$(id).hidden=!on;};
const set=(id,t)=>{$(id).textContent=t;};
let link=null,saved=null,tries=0,connectID=0,stop=false,delayTimer,info,profile='main',canWrite=false;
let kind='',query='',threads=[],more=null,account='',selected=null,view=null,version=0,listID=0;
let sending=false,busyRead=false,doingList=false,questionSig='',bodySig='';
let toastTimer,lastRead=0,lastList=0,filtersTimer,grouped=true;
let scope='current',accountRef;
const collapsed=new Set(),expanded=new Set();
const drafts=new Map();
const newId=()=>crypto.randomUUID();
const active=()=>view?.thread.status==='active';
const mobile=()=>window.matchMedia('(max-width:760px)').matches;
const transcript=new History({
  allow:()=>!!link&&!busyRead&&!!view&&!document.hidden,
  fetchPage:cursor=>scoped('read',{threadId:selected,cursor})
});
const model=modelPicker({
  context:()=>({fresh:selected==='new',active:active(),writing:sending,
    editable:canWrite&&(selected==='new'||!!view?.thread.canWrite),
    thread:view?.thread||threads.find(t=>t.id===selected)}),
  request:()=>{
    if(!link) return Promise.reject(Error(L("Waiting for your computer.")));
    return scoped('models',selected==='new'?{cwd:$('cwd').value.trim()}:{threadId:selected});
  },notice:toast
});
function preferenceKey() {return 'codex.history.'+saved?.id+'.'+profile;}
function rememberedScope() {
  if(!canWrite||!info?.localHistory) return 'current';
  try {return sessionStorage.getItem(preferenceKey())==='local'?'local':'current';}
  catch {return 'current';}
}
function renderScope() {
  show('scopeSwitch',canWrite&&!!info?.localHistory);
  $('scopeCurrent').setAttribute('aria-pressed',String(scope==='current'));
  $('scopeLocal').setAttribute('aria-pressed',String(scope==='local'));
  show('scopeHint',scope==='local');
  $('profile').disabled=$('scopeCurrent').disabled=$('scopeLocal').disabled=sending;
}
function changeScope(next) {
  if(sending||!canWrite||!info?.localHistory||scope===next) return;
  remember();
  scope=next;
  try {sessionStorage.setItem(preferenceKey(),next);} catch {}
  // Do not carry another scope's messages, pagination cursors or collapsed groups into this view.
  resetView(false);threads=[];more=null;listID++;clearTimeout(filtersTimer);
  query=$('search').value.trim();
  renderScope();loadList();
}
$('scopeCurrent').onclick=()=>changeScope('current');
$('scopeLocal').onclick=()=>changeScope('local');
function loginChanged() {
  if($('dialog').open) $('dialog').close();
  $('dbody').replaceChildren();$('dactions').replaceChildren();
  resetView(false);drafts.clear();collapsed.clear();expanded.clear();
  accountRef=undefined;account='';threads=[];more=null;listID++;lastList=Date.now();
  $('recent').replaceChildren();$('cwd').value='';
  set('account','');set('avatar','');set('newAccount','');set('title','');set('context','');
  $('rows').replaceChildren();
  toast(L("The CLI login changed. The list has been refreshed."));
  resetFilter('');
}
async function scoped(action,params) {
  const ref=accountRef,device=link,session=connectID,selectedProfile=profile,selectedScope=scope;
  if(!device) throw Error(L("Waiting for your computer."));
  try {
    return await device.call(action,{...params,profile,scope,accountRef:ref});
  } catch(error) {
    if(error.accountChanged && session===connectID && link===device && selectedProfile===profile &&
       selectedScope===scope && ref===accountRef && ref!==undefined) loginChanged();
    throw error;
  }
}
function activeAccountNote() {
  return [L("This chat was saved under another login."),L("Active CLI login")+' · '+account,
    L("The CLI login will stay the same. Continuing may send earlier messages to the model using this login.")];
}
function toast(s,ms=4200) {
  set('toast',s);
  show('toast');clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>show('toast',false),ms);
}
function modal(title,parts,actions) {
  set('dtitle',title);
  $('dbody').replaceChildren(...parts.map(p=>el('p','dtext',p)));
  $('dactions').replaceChildren(...actions.map(([text,fn,cls])=>btn(text,()=>{
    $('dialog').close();
    if(fn) Promise.resolve(fn()).catch(e=>toast(e.message));
  },cls)));
  if(!$('dialog').open) $('dialog').showModal();
}
$('x').onclick=()=>$('dialog').close();
for(const d of document.querySelectorAll('dialog')) d.addEventListener('click',e=>{
  if(e.target!==d) return;
  const r=d.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) d.close();
});
$('copyCmd').onclick=async()=>{
  try {await navigator.clipboard.writeText('codex-web-remote pair');toast(L("Command copied."));}
  catch {toast(L("Run codex-web-remote pair in a terminal."));}
};
function entry(error='') {
  show('welcome');show('desk',false);show('entry');show('checking',false);
  set('pairError',error);show('pairError',!!error);
  $('pairBtn').disabled=false;
}
function wait(s) {
  show('entry',false);show('checking');show('reconnect',false);
  set('checkText',s);
}
$('pairForm').onsubmit=async e=>{
  e.preventDefault();
  const name=$('device').value.trim();
  if(!name) return entry(L("Enter a device name."));
  if(saved&&!window.confirm(L("Replace this pairing? Revoke the previous device on your computer as well."))) return;
  $('pairBtn').disabled=true;
  show('pairError',false);
  try {
    const raw=$('code').value.trim();
    const code=pairingCode(raw,location.origin);
    if(!code) return entry(L("Check the 32-character code for this site."));
    saved=await pair(code,name);
    $('code').value='';
    wait(L("Paired · Connecting to your computer…"));
    openLink();
  } catch(e) {entry(e.message);}
};
function linked(online) {
  $('desk').classList.toggle('disconnected',!online);
  show('offline',!online);
  document.querySelector('.linkstatus').textContent=online?L("Encrypted"):L("Reconnecting…");
  updateSend();
}
async function lost(code) {
  if(stop) return;
  link=null;
  linked(false);
  if(code===4004) {
    stop=true;
    connectID++;
    clearTimeout(delayTimer);
    if($('dialog').open) $('dialog').close();
    listID++;accountRef=undefined;scope='current';canWrite=false;
    resetView(false);
    drafts.clear();collapsed.clear();expanded.clear();threads=[];account='';saved=null;info=null;
    $('rows').replaceChildren();
    $('dbody').replaceChildren();
    $('dactions').replaceChildren();
    $('recent').replaceChildren();
    $('cwd').value='';
    set('account','');set('host','');set('title','');set('context','');set('newAccount','');
    await device(null).catch(()=>{});
    stop=false;
    entry(L("This pairing expired or was revoked. Use a new code to pair again."));
    return;
  }
  if($('desk').hidden) {
    set('checkText',L("Cannot reach your computer. Check that it is awake, online and still paired."));
    show('reconnect');
  }
  clearTimeout(delayTimer);
  delayTimer=setTimeout(()=>{if(!document.hidden) openLink();},Math.min(25000,1100*2**Math.min(tries++,5)));
}
async function openLink() {
  if(!saved||stop) return;
  const id=++connectID;
  clearTimeout(delayTimer);
  const prev=link;link=null;prev?.close();
  try {
    const conn=await connect(saved);
    if(id!==connectID||stop) return conn.close();
    link=conn;
    conn.onDisconnect(code=>{if(id===connectID) lost(code);});
    info=await conn.call('info');
    if(id!==connectID || link!==conn) return;
    canWrite=info.access==='control';
    tries=0;
    if(!info.profiles.some(p=>p.id===profile)) profile=info.profiles[0]?.id;
    $('profile').replaceChildren(...info.profiles.map(p=>new Option(p.title,p.id)));
    $('profile').value=profile;
    scope=rememberedScope();
    renderScope();
    set('host',info.host);
    set('role',canWrite?L("Control"):L("View only"));
    show('welcome',false);show('desk');show('new',canWrite);show('newAlt',canWrite);
    linked(true);
    await loadList({quiet:threads.length>0});
    if(selected && selected!=='new') refresh();
    else if(selected==='new'&&!model.selected()) model.defaults();
  } catch {
    if(id===connectID&&!stop) {
      if(link) link.close();else lost();
    }
  }
}
$('retry').onclick=()=>{wait(L("Reconnecting…"));openLink();};
$('repair').onclick=()=>{connectID++;clearTimeout(delayTimer);entry();};
async function boot() {
  if(!window.isSecureContext||!crypto.subtle||!crypto.randomUUID) return entry(L("Use a current browser with a secure connection."));
  try {saved=await device();}
  catch {return entry(L("Allow site data in a regular browser window."));}
  if(token||!saved) return entry();
  if(saved.until<Date.now()) return entry(L("Pairing expired. Generate a new code on your computer."));
  wait(L("Connecting…"));
  await openLink();
}

function label() {return info?.profiles.find(p=>p.id===profile)?.title||profile;}
function cwdLabel() {return selected==='new'?$('cwd').value:view?.thread.cwd;}
function settings(full=false) {
  const parts=[info.host+'  ·  '+label()+'  ·  '+account,
    saved.name+'  ·  '+(canWrite?L("Control"):L("View only"))+L("\nExpires  ")+stamp(saved.until)+L("\nDevice ID  ")+saved.id];
  const actions=[];
  if(full && view) {
    if(view.thread.outsideAccount) parts.unshift(L("This chat is outside the current account’s list."));
    parts.unshift(view.thread.title+'\n'+view.thread.cwd+'\n'+pairTitle(view.thread));
    if(canWrite&&active()&&!view.attached) actions.push([L("Join approvals"),()=>write('join'),'primary']);
  }
  parts.push(L("This browser controls Codex CLI on your computer. Run codex-web-remote pair to connect another browser."));
  actions.push([L("Unpair"),unpair,'quiet danger'],[L("Close"),null,'secondary']);
  modal(full?L("Chat details"):L("Connection settings"),parts,actions);
}
async function unpair() {
  if(!confirm(L("Unpair this browser? You will need a new code to reconnect."))) return;
  if(!link) return toast(L("Connect to your computer first."));
  stop=true;
  try {
    await link.call('unpair');
    await device(null);
    location.replace('/');
  } catch {stop=false;toast(L("Run codex-web-remote devices on your computer to check the pairing."));openLink();}
}
$('settings').onclick=()=>settings();
$('more').onclick=()=>settings(true);
$('titleMenu').onclick=()=>settings(true);
function fold(on) {
  $('desk').classList.toggle('folded',on);
  $('fold').setAttribute('aria-expanded',String(!on));
  $('fold').title=on?L("Show sidebar"):L("Hide sidebar");
  $('fold').setAttribute('aria-label',$('fold').title);
}
$('fold').onclick=()=>fold(!$('desk').classList.contains('folded'));
function find(on) {
  show('searchBox',on);
  $('find').setAttribute('aria-expanded',String(on));
  if(on) {fold(false);$('search').focus();$('search').select();}
  else if(query||$('search').value) resetFilter(kind);
}
$('find').onclick=()=>find($('searchBox').hidden);
$('search').onkeydown=e=>{if(e.key==='Escape') find(false);};
document.addEventListener('keydown',e=>{
  if(!(e.metaKey||e.ctrlKey)||e.key.toLowerCase()!=='k'||$('desk').hidden||document.querySelector('dialog[open]')) return;
  e.preventDefault();if(mobile()&&selected) {resetView();renderRows();}
  find(true);
});
$('groupMode').onclick=()=>{
  grouped=!grouped;
  $('groupMode').setAttribute('aria-pressed',String(grouped));
  $('groupMode').title=grouped?L("Sort by recent"):L("Group by project");
  $('groupMode').setAttribute('aria-label',$('groupMode').title);
  renderTabs();renderRows(true);
};
function quota(window) {
  const m=window.minutes;
  const range=m===10080?L("Weekly"):m===1440?L("Daily"):m&&m%60===0?m/60+L("h"):m?m+L("min"):L("Usage");
  return range+'  ·  '+Math.max(0,100-window.used)+L("% left")+(window.reset?'  ·  '+L(" reset").trim()+' '+stamp(window.reset*1000):'');
}
async function showStatus() {
  if(!link||!info) return toast(L("Waiting for your computer."));
  const v=version;
  const id=selected==='new'?undefined:selected;
  modal(L("Status"),[info.host+'  ·  '+label()+'  ·  '+account,L("Checking settings…")],[[L("Close"),null,'secondary']]);
  try {
    const data=await scoped('status',{threadId:id});
    if(v!==version||!$('dialog').open||$('dtitle').textContent!==L("Status")) return;
    const t=data.thread;
    const state=!t?L("New chat defaults"):t.status==='active'?(t.flags?.length?L("Waiting for input"):L("Running")):t.status==='notLoaded'?L("Last saved settings"):L("Chat settings");
    const lines=[info.host+'  ·  '+label()+'  ·  '+data.account,state+'\n'+pairTitle(t||model.effective()),
      t?.cwd||$('cwd').value,canWrite?L("Access · Control"):L("Access · View only")];
    if(t?.outsideAccount) lines.unshift(L("This chat is outside the current account’s list."));
    if(t && model.selected()) lines.push(L("Next message · ")+pairTitle(model.selected()));
    if(data.usage?.length) lines.push(data.usage.map(quota).join('\n'));
    modal(L("Status"),lines,[[L("Close"),null,'secondary']]);
  } catch(e) {
    if(v===version&&$('dialog').open) modal(L("Status"),[e.message],[[L("Close"),null,'secondary']]);
  }
}
$('statusBtn').onclick=showStatus;
$('tools').onclick=()=>modal(L("Chat tools"),[cwdLabel()||info.host],[
  [L("Status"),showStatus,'secondary'],[L("Copy project path"),async()=>{await navigator.clipboard.writeText(cwdLabel()||'');toast(L("Project path copied."));},'secondary'],
  [L("New chat in this folder"),()=>openThread('new',cwdLabel()),'primary']
]);

function rowFor(t,flat=false) {
  const live=t.status==='active';
  const row=btn('',()=>openThread(t.id),'row'+(selected===t.id?' active':'')+(flat?' flat':''));
  row.dataset.id=t.id;
  if(selected===t.id) row.setAttribute('aria-current','true');
  row.title=[t.title,t.cwd,pairTitle(t)].join('\n');
  const title=el('span','name',t.title);
  row.append(title);
  if(t.outsideAccount) {
    row.classList.add('crossAccount');
    const badge=el('span','scopeBadge',L("Other account"));
    badge.title=L("This chat is outside the current account’s list.");
    row.append(badge);
  }
  if(live) {
    const flag=el('span',t.flags.length?'waiting':'running',t.flags.length?L("Review"):'');
    flag.setAttribute('aria-label',t.flags.length?L("Waiting for approval or input"):L("Running"));
    row.append(flag);
  } else row.append(el('time','',when(t.time)));
  if(flat) row.append(el('span','rowinfo',shortPath(t.cwd)+' · '+pairTitle(t)));
  return row;
}
function project(cwd,rows) {
  const id=profile+'/'+scope+'/'+kind+'/'+cwd;
  const open=!collapsed.has(id);
  const group=el('section','project');
  const heading=el('div','projectHead');
  const toggle=btn('',()=>{
    if(open) collapsed.add(id);else collapsed.delete(id);
    renderRows();
  },'folder');
  toggle.title=cwd;
  toggle.setAttribute('aria-expanded',String(open));
  const ico=el('span','folderIcon');
  ico.append(icon('folder'),icon('globe'),icon('chevron'));
  toggle.append(ico,el('span','projectName',shortPath(cwd)));
  if(rows.some(t=>t.status==='active')) toggle.append(el('span','smallHost',info.host),el('span','dot'));
  heading.append(toggle);
  if(canWrite) heading.append(iconButton('compose',L("New chat in this folder"),()=>openThread('new',cwd)));
  group.append(heading);
  if(open) {
    const all=expanded.has(id);
    const displayed=all?rows:rows.filter((t,i)=>i<5||t.status==='active'||t.id===selected);
    for(const t of displayed) group.append(rowFor(t));
    if(displayed.length<rows.length || all&&rows.length>5) {
      const more=btn(all?L("Show less"):L("Show more"),()=>{
        if(all) expanded.delete(id);else expanded.add(id);
        renderRows();
      },'showGroup');
      more.setAttribute('aria-expanded',String(all));
      group.append(more);
    }
  }
  return group;
}
function renderRows(reset=false) {
  const parent=$('rows');
  const prev=reset?0:parent.scrollTop;
  const frag=document.createDocumentFragment();
  if(!threads.length && scope==='local'&&!query) {
    frag.append(el('p','muted emptyRows',kind==='exec'?L("No local runs in this profile."):L("No local chats in this profile.")));
  } else if(!threads.length) frag.append(el('p','muted emptyRows',query?L("No matching chats."):kind==='exec'?L("No runs for this account."):L("No chats for this account.")));
  if(grouped&&!query) {
    const groups=new Map();
    for(const t of threads) {
      if(!groups.has(t.cwd)) groups.set(t.cwd,[]);
      groups.get(t.cwd).push(t);
    }
    for(const [cwd,rows] of groups) frag.append(project(cwd,rows));
  } else for(const t of threads) frag.append(rowFor(t,true));
  if(more) {
    const b=btn(L("Load more chats"),()=>loadList({append:true}),'quiet full moreRows');
    b.disabled=doingList;frag.append(b);
  }
  parent.replaceChildren(frag);
  parent.scrollTop=prev;
}
function renderTabs() {
  set('chats',grouped?L("Projects"):L("Recent chats"));
  $('chats').setAttribute('aria-pressed',kind!=='exec');
  $('execs').setAttribute('aria-pressed',kind==='exec');
}
async function loadList({append=false,quiet=false}={}) {
  if(!link) return;
  const n=++listID;doingList=true;
  if(!quiet&&!append) {
    $('rows').replaceChildren(el('p','muted',L("Loading chats…")));
    set('account',L("Connecting…"));
  }
  $('reloadList').disabled=true;
  try {
    const r=await scoped('list',{q:query,kind,cursor:append?more:null});
    if(n!==listID) return;
    if(r.scope!==undefined&&r.scope!==scope) return;
    accountRef=r.accountRef;
    account=r.account;kind=r.kind;
    set('avatar',(account.slice(0,2)||'CP').toUpperCase());
    set('account',account+'  ·  '+info.profiles.find(p=>p.id===profile).folder);
    const loaded=r.threads;
    if(append) {
      const exist=new Set(threads.map(t=>t.id));
      threads.push(...loaded.filter(t=>!exist.has(t.id)));
      more=r.cursor;
    } else if(quiet&&threads.length>35) {
      const known=new Set(loaded.map(t=>t.id));
      threads=loaded.concat(threads.filter(t=>!known.has(t.id)));
    } else {threads=loaded;more=r.cursor;}
    doingList=false;
    renderTabs();renderRows(!quiet&&!append);updateHeader();
    lastList=Date.now();updateSend();
    set('lastRefresh',new Date().toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit'}));
  } catch(e) {
    if(n!==listID) return;
    if(!quiet) {
      set('account',L("Check your sign-in and connection"));
      $('rows').replaceChildren(el('p','error',e.message),btn(L("Retry"),()=>loadList()));
    }
  } finally {if(n===listID) {doingList=false;$('reloadList').disabled=false;}}
}
function resetFilter(next) {
  clearTimeout(filtersTimer);
  kind=next;threads=[];more=null;query='';$('search').value='';
  renderTabs();loadList();
}
$('profile').onchange=()=>{
  remember();
  profile=$('profile').value;
  account='';accountRef=undefined;scope=rememberedScope();
  resetView(false);renderScope();resetFilter('');
};
$('chats').onclick=()=>resetFilter('chat');
$('execs').onclick=()=>resetFilter('exec');
$('reloadList').onclick=()=>loadList();
$('search').oninput=()=>{
  clearTimeout(filtersTimer);
  filtersTimer=setTimeout(()=>{
    query=$('search').value.trim();
    loadList();
  },280);
};
function key() {return profile+'/'+scope+'/'+selected;}
function remember() {
  if(!selected) return;
  if($('prompt').value) drafts.set(key(),$('prompt').value);
  else drafts.delete(key());
}
function resetView(keep=true) {
  if(keep) remember();
  version++;selected=null;view=null;busyRead=false;transcript.reset();model.reset();
  questionSig='';bodySig='';
  $('desk').classList.remove('opened');
  show('accountNotice',false);set('accountEmail','');
  show('blank');show('detail',false);show('bottom',false);
  for(const id of ['messages','questions','queue','turnStatus','note']) $(id).replaceChildren();
  $('mode').value='read';$('how').value='steer';$('prompt').value='';
  $('reload').disabled=false;
  document.title='Codex Web Remote';
}
function openThread(id,folder) {
  if(id===selected && id!=='new') {refresh();return;}
  const push=mobile()&&!selected;
  resetView();
  if(push) history.pushState({view:true},'',location.pathname);
  selected=id;
  $('desk').classList.add('opened');
  $('prompt').value=drafts.get(key())||'';
  show('blank',false);show('detail');show('timeline',id!=='new');show('startView',id==='new');show('reload',id!=='new');
  renderRows();
  if(id==='new') {
    set('newAccount',label()+' · '+account+L(" will be used for this chat."));
    const paths=[...new Set(threads.map(t=>t.cwd).filter(p=>!!p&&!p.includes('/.')))];
    $('cwd').value=folder||paths.find(p=>info.roots?.some(r=>p===r||p.startsWith(r+'/')))||info.roots?.[0]||info.home;
    $('recent').replaceChildren(...paths.slice(0,7).map(p=>btn(p,()=>{$('cwd').value=p;model.defaults();updateSend();},'recentbtn')));
    model.defaults();
  } else {
    set('turnStatus',L("Loading conversation…"));
    refresh();
  }
  fitInput();updateHeader();updateSend();
}
$('cwd').oninput=()=>model.defaults(true);
$('new').onclick=$('newAlt').onclick=()=>openThread('new');
$('back').onclick=()=>{
  if(history.state?.view) history.back();
  else {resetView();renderRows();}
};
window.addEventListener('popstate',()=>{if(selected) {resetView();renderRows();}});
function updateHeader() {
  if(!selected) return;
  const t=view?.thread||threads.find(x=>x.id===selected);
  set('title',selected==='new'?L("New chat"):t?.title||L("Chat"));
  set('context',[t?.cwd?shortPath(t.cwd):info.host,label(),active()?L("In progress"):null].filter(Boolean).join(' · '));
  $('dot').classList.toggle('inactive',!active());
  show('accountNotice',!!t?.outsideAccount);
  set('accountEmail',t?.outsideAccount?account:'');
  document.title=(active()?'● ':'')+label()+' · Codex Web Remote';
}

function updateSend() {
  renderScope();
  const edit=canWrite && (selected==='new'||!!view?.thread.canWrite);
  const run=active();
  const locked=!link||!edit||sending||(!accountRef&&info?.localHistory)||(run&&!view.turn);
  show('composebox',!!selected);
  show('workActions',edit);show('send',edit);
  $('composebox').classList.toggle('displayOnly',!edit);
  $('prompt').closest('.inputrow').hidden=!edit;
  show('mode',!run);show('how',run);show('interrupt',run);
  $('interrupt').disabled=locked;
  $('how').disabled=$('mode').disabled=sending;
  $('send').disabled=locked||!$('prompt').value.trim();
  $('prompt').readOnly=sending;
  $('prompt').placeholder=selected==='new'?L("What would you like to build?"):run?L("Send a message to the running task"):L("Ask for a follow-up");
  $('mode').title=$('mode').value==='workspace'?L("Allow edits in this project"):L("Read only · Review extra permissions yourself");
  $('how').title=L("Uses the permissions of the running task.");
  model.paint();
  set('note',!canWrite?L("View-only device"):view&&!view.thread.canWrite?L("This chat does not accept direct input."):
    run?L("Uses current CLI permissions"):$('mode').value==='workspace'?L("Project edits allowed"):'');
}
function fitInput() {
  const p=$('prompt');
  if(!p.clientWidth) return;
  const body=$('timeline'),follow=body.scrollHeight-body.clientHeight-body.scrollTop<40;
  p.style.height='auto';p.style.height=p.scrollHeight+'px';
  if(follow) body.scrollTop=body.scrollHeight;
}
$('prompt').oninput=()=>{remember();fitInput();updateSend();};
window.addEventListener('resize',fitInput);
$('mode').onchange=updateSend;
$('prompt').onkeydown=e=>{
  if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)&&!e.isComposing&&!$('send').disabled) {e.preventDefault();sendMessage();}
};
function questions(rows) {
  const sig=JSON.stringify(rows);
  if(sig===questionSig) return;
  questionSig=sig;
  const pane=$('questions');pane.replaceChildren();
  if(!canWrite) return;
  for(const row of rows) {
    const card=el('div','question');
    if(row.kind==='join') {
      card.append(el('h3','',L("Review requested")),el('p','muted',L("Join the running task to receive questions and approval requests here.")),
         btn(L("Join approvals"),()=>write('join')));
    } else if(row.kind==='local') {
      card.append(el('p','',L("Answer sensitive questions on your computer.")));
    } else if(row.kind==='ask') {
      const fields=[];
      card.append(el('h3','',L("Codex needs your input")));
      for(const q of row.questions) {
        const field=el('input');
        field.placeholder=L("Type your answer");field.maxLength=2400;
        fields.push(field);
        card.append(el('label','',q.question));
        for(const o of q.options) {
          const choice=btn(o.label+(o.description?' · '+o.description:''),()=>{field.value=o.label;});
          card.append(choice);
        }
        card.append(field);
      }
      card.append(btn(L("Send answer"),()=>write('respond',{ref:row.ref,answers:fields.map(f=>f.value)}),'primary'));
    } else {
      card.append(el('h3','',row.kind==='file'?L("File changes"):L("Command approval")));
      if(row.reason) card.append(el('p','',row.reason));
      if(row.cwd) card.append(el('p','muted',row.cwd));
      if(row.detail) card.append(el('pre','',row.detail));
      if(row.canAccept) card.append(btn(L("Approve once"),()=>modal(row.kind==='file'?L("Apply these file changes?"):L("Approve this command?"),[row.cwd,row.detail].filter(Boolean),[
        [L("Cancel"),null,'quiet'],[L("Allow once"),()=>write('respond',{ref:row.ref,decision:'accept'}),'primary']
      ]),'primary'));
      else card.append(el('p','muted',L("The full changes or permission scope are unavailable. Review them on your computer.")));
      card.append(btn(L("Decline"),()=>write('respond',{ref:row.ref,decision:'decline'}),'secondary danger'));
    }
    pane.append(card);
  }
}
function draw() {
  const v=view;if(!v) return;
  const status=v.thread.status;
  const q=[...v.questions];
  if(!q.length && v.thread.flags.length && !v.attached && status==='active') q.push({kind:'join'});
  questions(q);
  const signature=JSON.stringify([v.queue,v.turnStatus,v.thread.status,v.thread.flags,v.failure,transcript.rows.length]);
  if(signature!==bodySig) {
    bodySig=signature;
    $('queue').replaceChildren(...v.queue.map(q=>{
      const block=el('div','queued');
      block.append(el('p','',L("Queued · ")+q.text));
      const seq=version;
      const change=action=>{
        if(seq===version) return write(action,{queuedId:q.id,confirmed:true});
      };
      if(canWrite) {
        if(!active()) block.append(btn(L("Start now"),()=>modal(L("Start this queued message?"),
          [L("Uses the permissions of the original task."),q.text],[[L("Cancel"),null,'quiet'],[L("Run"),()=>change('queueStart'),'primary']])));
        block.append(btn(L("Remove from queue"),()=>modal(L("Remove this queued message?"),[q.text],
          [[L("Keep"),null,'quiet'],[L("Remove from queue"),()=>change('queueRemove'),'secondary danger']]),'quiet danger'));
      }
      return block;
    }));
    let note='';
    if(status==='active') note=v.thread.flags.length?L("Waiting for approval or a reply"):L("Working…");
    else if(v.turnStatus==='failed') note=L("Task failed · ")+(v.failure||L("Check on your computer."));
    else if(v.turnStatus==='interrupted') note=L("Task interrupted.");
    else if(v.turnStatus==='inProgress') note=L("No active task on this server. Check the original CLI session.");
    else if(!transcript.rows.length&&!transcript.cursor) note=L("No messages yet.");
    set('turnStatus',note);
    $('turnStatus').classList.toggle('busy',status==='active');
  }
  updateHeader();updateSend();
}
async function refresh() {
  if(!link||!selected||selected==='new'||busyRead||transcript.loading) return;
  const v=version;
  busyRead=true;$('reload').disabled=true;
  try {
    const r=await scoped('read',{threadId:selected});
    if(v!==version) return;
    if(view?.turn!==r.turn) $('how').value='steer';
    const prev=threads.find(t=>t.id===selected);
    if(prev&&(prev.outsideAccount!==r.thread.outsideAccount||prev.status!==r.thread.status||prev.model!==r.thread.model||prev.effort!==r.thread.effort)){Object.assign(prev,r.thread);renderRows();}
    view=r;
    transcript.latest(r,draw);
  } catch(e) {
    if(v!==version) return;
    if(!view) set('turnStatus',e.message);
    else if(link) set('turnStatus',L("Refresh delayed · ")+e.message);
    bodySig='';
  } finally {
    if(v===version){lastRead=Date.now();busyRead=false;$('reload').disabled=false;transcript.schedule();}
  }
}
$('reload').onclick=()=>refresh();
async function write(action,data={}) {
  if(!link||!canWrite||sending) return;
  if(view?.thread.outsideAccount && !data.localConfirmed) {
    const seq=version,expected=accountRef;
    const parts=activeAccountNote();
    if(data.text) parts.push(data.text.slice(0,650));
    modal(L("Confirm the CLI login"),parts,[
      [L("Cancel"),null,'quiet'],[data.text?L("Send with this account"):L("Continue"),()=>{
        if(version!==seq||accountRef!==expected) return toast(L("Action canceled because the conversation changed."));
        return write(action,{...data,localConfirmed:true});
      },'primary']
    ]);
    return;
  }
  const v=version,originalKey=key();
  sending=true;updateSend();
  const op=newId();
  const sendProfile=profile;
  try {
    const response=await scoped(action,{...data,threadId:selected==='new'?undefined:selected,operation:op});
    if(data.text&&drafts.get(originalKey)===data.text) drafts.delete(originalKey);
    if(v===version) {
      if(data.text) {$('prompt').value='';fitInput();}
      if(action==='start'||action==='create') model.clear();
      if(action==='create') {
        kind='chat';query='';$('search').value='';threads=[];more=null;
        renderTabs();openThread(response.id);
      }
      toast(({queue:L("Message queued."),queueRemove:L("Removed from queue."),queueStart:L("Start requested."),interrupt:L("Stop requested."),join:L("Approval requests will appear here."),respond:L("Reply sent.")})[action]||L("Message sent."),2100);
      const follow=version;
      setTimeout(()=>{if(version===follow) refresh();},350);
    }
    if(sendProfile===profile) setTimeout(()=>loadList({quiet:true}),700);
  } catch(e) {toast(e.message,6500);}
  finally {sending=false;updateSend();}
}
function sendMessage() {
  if($('send').disabled||!link) return;
  const text=$('prompt').value;
  if(!text.trim()) return;
  if(text.trim()==='/status') {
    $('prompt').value='';remember();fitInput();updateSend();showStatus();return;
  }
  const handoff=selected,session=version;
  if(active()) {
    const action=$('how').value;
    const turn=view.turn;
    const title=action==='queue'?L("Queue this message?"):L("Send to the running task?");
    const outside=view.thread.outsideAccount;
    modal(title,[...(outside?activeAccountNote():[]),L("The existing CLI permissions apply. The task may edit files or run commands without asking again."),text.slice(0,650)],
      [[L("Cancel"),null,'quiet'],[action==='queue'?L("Queue"):L("Steer"),()=>{
        if(selected!==handoff||session!==version||view?.turn!==turn) return toast(L("The task changed. Your message was not sent."));
        return write(action,{text,turn,confirmed:true,localConfirmed:outside});
      },'primary']]);
  } else {
    const mode=$('mode').value;
    const cwd=cwdLabel()?.trim();
    if(!cwd) return toast(L("Enter the project path on your computer."));
    write(selected==='new'?'create':'start',{text,mode,cwd,choice:model.selected()});
  }
}
$('send').onclick=sendMessage;
$('interrupt').onclick=()=>{
  const turn=view?.turn,v=version;
  if(!turn) return;
  modal(L("Stop this task?"),[L("This stops the task on your computer. Changes already made may remain.")],
    [[L("Keep running"),null,'quiet'],[L("Stop"),()=>{if(v===version) return write('interrupt',{turn,confirmed:true});},'secondary danger']]);
};
function tick() {
  if(document.hidden||!link||stop) return;
  if(link.stale()) {link.close();return;}
  const now=Date.now();
  if(!doingList&&now-lastList>27000) {lastList=now;loadList({quiet:true});}
  if(selected&&selected!=='new'&&!sending&&!busyRead&&now-lastRead>(active()?2800:15500)) refresh();
}
function resume() {
  if(document.hidden||stop||!saved||!$('entry').hidden) return;
  if(!link ||link.stale()) openLink();
  else {lastRead=0;lastList=0;tick();}
}
document.addEventListener('visibilitychange',resume);
window.addEventListener('online',resume);
window.addEventListener('pageshow',e=>{if(e.persisted) resume();});
setInterval(tick,1000);
boot();
