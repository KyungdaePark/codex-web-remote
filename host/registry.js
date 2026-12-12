import {existsSync} from 'node:fs';
import {pairCode,pairSecret,credential,random,decode} from '../public/wire.js';
import {read,save,deviceFile} from './state.js';

// Only paired devices persist. Pairing tickets expire after ten minutes, or at connector restart.
export class Registry {
  constructor(filename=deviceFile) {
    this.file=filename;
    this.records=new Map();
  }
  async load() {
    const saved=existsSync(this.file)?read(this.file):[];
    for(const d of saved) {
      if(d.until<=Date.now()) continue;
      const cred=await credential(d.secret);
      this.records.set(cred.gate,{...d,cred});
    }
    this.persist();
  }
  persist() {
    save(this.file,[...this.records.values()].filter(x=>!x.ticket).map(({cred,...d})=>d));
  }
  get routes() { return [...this.records.keys()]; }
  devices() {
    return [...this.records.values()].filter(x=>!x.ticket).map(({id,label,access,created,until})=>({id,label,access,created,until}));
  }
  get(gate) {
    const r=this.records.get(gate);
    if(!r||r.until<=Date.now()) return null;
    return r;
  }
  prune() {
    let removed=false;
    for(const [k,r] of this.records) if(r.until<=Date.now()) {
      this.records.delete(k);removed=true;
    }
    if(removed) this.persist();
    return removed;
  }
  async invite(view=false) {
    this.prune();
    const code=pairCode();
    const cred=await credential(pairSecret(code));
    const until=Date.now()+600000;
    if(this.records.size>=23) throw Error("Too many devices. Revoke an existing pairing first.");
    this.records.set(cred.gate,{cred,until,ticket:true,access:view?'view':'control'});
    return {code,until,view};
  }
  async redeem(gate,secret,name) {
    decode(secret,32);
    const cred=await credential(secret);
    const item=this.get(gate);
    if(!item?.ticket || this.records.has(cred.gate)) throw Error('invalid ticket');
    const label=String(name||"Browser").normalize('NFC').replace(/[^a-zA-Z0-9가-힣 _()+.-]/g,'').trim().slice(0,40)||"Browser";
    const created=Date.now();
    const rec={id:random(9),cred,label,created,until:created+90*86400000,access:item.access,secret};
    this.records.delete(gate);
    this.records.set(cred.gate,rec);
    try {this.persist();} catch(e) {this.records.delete(cred.gate); throw e;}
    return {id:rec.id,access:rec.access,until:rec.until};
  }
  revoke(id) {
    let n=0;
    for(const [gate,r] of this.records) if(id==='all'||(id==='tickets'&&r.ticket)||(id&&r.id===id)) {
      this.records.delete(gate);n++;
    }
    this.persist();
    return n;
  }
}
