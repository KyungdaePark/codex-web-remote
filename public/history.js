import {L} from './language.js';
import {$,messageNode} from './format.js';

const id=m=>m.turn+'/'+m.id;
const distinct=rows=>[...new Map(rows.map(r=>[id(r),r])).values()];

// The server returns chronological slices, with an opaque continuation *before* each slice.
// Keep the continuation of the oldest slice even when a poll moves the recent page forward.
export function mergeHead(old,page) {
  const current=distinct(page.items);
  if(!old.length) return {rows:current,replaceCursor:true};
  if(!current.length) return {rows:old,replaceCursor:false};
  const newIds=new Set(current.map(id));
  const first=old.findIndex(m=>newIds.has(id(m)));
  if(first===-1) return {rows:current,replaceCursor:true,disjoint:!!page.cursor};
  return {rows:distinct(old.slice(0,first).concat(current)),replaceCursor:first===0};
}
function groups(rows) {
  const out=[];
  for(const r of rows) {
    const last=out.at(-1);
    if((r.type==='action'||r.type==='files')&&last&&last[0].type===r.type&&last[0].turn===r.turn) last.push(r);
    else out.push([r]);
  }
  return out;
}

// Retain real DOM nodes for the visible messages, including open details, code wrap,
// selected text, and clipboard buttons. Only a changed group or a new page is rendered.
function reconcile(root,rows) {
  const nodes=new Map(Array.from(root.children,n=>[n.dataset.key,n]));
  let next=root.firstElementChild;
  for(const group of groups(rows)) {
    const key=id(group.at(-1));
    let node=nodes.get(key);
    const same=node?.dataRows?.length===group.length&&node.dataRows.every((r,i)=>r===group[i]);
    if(!same) {
      const sig=JSON.stringify(group);
      if(!node||node._signature!==sig) {
        const fresh=messageNode(group);
        fresh._signature=sig;
        fresh.dataset.key=key;
        if(node?.open) fresh.open=true;
        if(node?.querySelector('.filelist.expand')) fresh.querySelector('.morefiles')?.click();
        if(node) {
          if(next===node) next=fresh;
          node.replaceWith(fresh);
        }
        node=fresh;
      }
      node.dataRows=group;
    }
    if(node!==next) root.insertBefore(node,next);
    next=node.nextElementSibling;
    nodes.delete(key);
  }
  for(const n of nodes.values()) n.remove();
}

export class History {
  constructor({fetchPage,allow}) {
    this.area=$('timeline');
    this.root=$('messages');
    this.fetchPage=fetchPage;
    this.allow=allow;
    this.reset();
    this.area.addEventListener('scroll',()=>this.onScroll(),{passive:true});
    this.area.addEventListener('wheel',e=>{if(e.deltaY<0) this.schedule();},{passive:true});
    $('historyRetry').onclick=()=>{this.failed=false;this.noProgress=0;this.older();};
    $('bottom').onclick=()=>this.toBottom();
    if('ResizeObserver' in window) {
      this.resize=new ResizeObserver(()=>this.schedule());
      this.resize.observe(this.area);
    }
    if('IntersectionObserver' in window) {
      this.observer=new IntersectionObserver(entries=>{
        if(entries.some(e=>e.isIntersecting)) this.schedule();
      },{root:this.area,rootMargin:'360px 0px 0px 0px'});
      this.observer.observe($('historyHead'));
    }
  }
  reset() {
    this.epoch=(this.epoch||0)+1;
    cancelAnimationFrame(this.frame);
    this.frame=0;this.ready=false;this.loading=false;this.failed=false;
    this.rows=[];this.cursor=null;this.visited=new Set();this.noProgress=0;
    this.lastSignature=null;this.pending=null;
    this.root.replaceChildren();
    this.hint('');
    $('bottom').hidden=true;
  }
  hint(text,busy=false) {
    $('historyStatus').textContent=text;
    $('historyHead').classList.toggle('loading',busy);
    $('historyRetry').hidden=!this.failed;
  }
  nearEnd() {return this.area.scrollHeight-this.area.scrollTop-this.area.clientHeight<75;}
  nearStart() {return this.area.scrollTop<=Math.min(360,Math.max(125,this.area.clientHeight*.44));}
  toBottom() {
    if(this.pending) this.commitHead(this.pending,true);
    this.area.scrollTop=this.area.scrollHeight;
    $('bottom').hidden=true;
    this.schedule();
  }
  onScroll() {
    if(!this.ready) return;
    if(this.pending&&this.nearEnd()) this.toBottom();
    $('bottom').hidden=this.nearEnd();
    this.schedule();
  }
  schedule() {
    if(this.frame||!this.ready) return;
    this.frame=requestAnimationFrame(()=>{
      this.frame=0;
      if(this.ready&&!this.area.hidden&&this.area.clientHeight>0&&this.nearStart()) this.older();
    });
  }
  capture() {
    const top=this.area.getBoundingClientRect().top;
    const anchors=[];
    for(const n of this.root.children) {
      const r=n.getBoundingClientRect();
      if(r.bottom>top+1) anchors.push([n,n.dataset.key,r.top-top]);
      if(anchors.length>=3) break;
    }
    return {anchors,pos:Math.max(0,this.area.scrollTop),height:this.area.scrollHeight};
  }
  restore({anchors,pos,height},prepend=false) {
    const top=this.area.getBoundingClientRect().top;
    for(const [old,key,at] of anchors) {
      const node=old.isConnected?old:Array.from(this.root.children).find(x=>x.dataset.key===key);
      if(node) {
        const delta=node.getBoundingClientRect().top-top-at;
        if(Math.abs(delta)>.25) this.area.scrollTop+=delta;
        return;
      }
    }
    this.area.scrollTop=pos+(prepend?this.area.scrollHeight-height:0);
  }
  commitHead(page,force=false) {
    const data=mergeHead(this.rows,page);
    if(data.disjoint&&!force) {
      // A long disconnect may have left an unseen gap. Do not splice two non-overlapping
      // pages together or yank the reader to the live end. The down arrow picks up the new cursor.
      this.pending=page;
      return;
    }
    this.pending=null;
    if(data.replaceCursor) {
      this.cursor=page.cursor;
      this.visited.clear();this.noProgress=0;this.failed=false;
    }
    this.rows=data.rows;
    reconcile(this.root,this.rows);
    if(!this.loading&&!this.failed) this.hint(this.cursor?'':this.rows.length?L("Start of conversation"):'');
  }
  latest(page,renderChrome) {
    const follow=!this.ready||this.nearEnd();
    const marker=follow?null:this.capture();
    const sig=JSON.stringify([page.items,page.cursor]);
    if(sig!==this.lastSignature) {
      this.lastSignature=sig;
      this.commitHead(page,follow);
    }
    this.ready=true;
    renderChrome();
    if(follow) this.toBottom();
    else this.restore(marker);
    this.onScroll();
  }
  async older() {
    if(!this.cursor||this.loading||this.failed||!this.allow()) return;
    const epoch=this.epoch,cursor=this.cursor;
    this.loading=true;
    this.hint(L("Loading earlier messages…"),true);
    try {
      const page=await this.fetchPage(cursor);
      if(epoch!==this.epoch) return;
      if(page.cursor===cursor || this.visited.has(page.cursor)) throw Error(L("Previous position not found."));
      // Capture at commit time: the user may keep scrolling while a network request is in flight.
      const marker=this.capture();
      const follow=this.area.scrollHeight<=this.area.clientHeight+1||this.nearEnd()&&!this.nearStart();
      const oldSize=this.rows.length;
      this.rows=distinct(page.items.concat(this.rows));
      this.visited.add(cursor);this.cursor=page.cursor;
      this.noProgress=this.rows.length===oldSize?this.noProgress+1:0;
      reconcile(this.root,this.rows);
      this.hint(this.cursor?'':L("Start of conversation"));
      if(follow) this.toBottom();else this.restore(marker,true);
      if(this.cursor && this.noProgress>=8) throw Error(L("No visible messages in this section."));
    } catch(e) {
      if(epoch!==this.epoch) return;
      this.failed=true;
      this.hint(e.message||L("Could not load earlier messages."));
    } finally {
      if(epoch===this.epoch) {
        this.loading=false;
        if(!this.cursor) this.failed=false;
        this.onScroll();
      }
    }
  }
}
