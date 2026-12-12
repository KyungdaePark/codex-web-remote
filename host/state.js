import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import {random, hash, hex} from '../public/wire.js';
// Reuse the original host identity, registry and URL if this is an in-place upgrade.
const userConfig=path.join(os.homedir(),'.config');
const currentDir=path.join(userConfig,'codex-web-remote');
const formerDir=path.join(userConfig,'codex-pocket');
export const configuredHome=process.env.CODEX_WEB_REMOTE_HOME||process.env.POCKET_HOME;
export const configuredState=process.env.CODEX_WEB_REMOTE_STATE||process.env.POCKET_STATE;
export const legacy=!configuredHome&&!fs.existsSync(path.join(currentDir,'connector.json'))&&
  fs.existsSync(path.join(formerDir,'connector.json'));
export const root=configuredHome||(legacy?formerDir:currentDir);
export const state=configuredState||path.join(os.homedir(),'.local','state',legacy?'codex-pocket':'codex-web-remote');
export const service=legacy?'codex-pocket.service':'codex-web-remote.service';
export const socket=path.join(state,'control.sock');
export const configFile=path.join(root,'connector.json');
export const deviceFile=path.join(state,'devices.json');
export const secretFile=path.join(root,'hash.secrets.json');

export function checkDir(p) {
  fs.mkdirSync(p,{mode:0o700,recursive:true});
  const st=fs.lstatSync(p);
  if (!st.isDirectory() || st.uid!==process.getuid() || (st.mode&0o077)!==0)
    throw Error("Expected a private directory (0700) at "+p);
}
export function save(file,data) {
  const temp=file+'.'+random(10);
  fs.writeFileSync(temp,JSON.stringify(data,null,2)+'\n',{mode:0o600,flag:'wx',flush:true});
  fs.renameSync(temp,file);
}
export function read(file) {
  const st=fs.lstatSync(file);
  if (!st.isFile() || st.uid!==process.getuid() || (st.mode&0o077)!==0) throw Error('unsafe settings');
  return JSON.parse(fs.readFileSync(file,'utf8'));
}
export function findCodex(command=process.env.CODEX_WEB_REMOTE_BIN||process.env.POCKET_CODEX_BIN||'codex') {
  const candidates=path.isAbsolute(command)?[command]:[
    ...(process.env.PATH||'').split(path.delimiter).filter(p=>path.isAbsolute(p)).map(p=>path.join(p,command)),
    path.join(os.homedir(),'.local','bin',command)
  ];
  for(const candidate of candidates) {
    try {
      fs.accessSync(candidate,fs.constants.X_OK);
      if(fs.statSync(candidate).isFile()) return candidate;
    } catch {}
  }
  throw Error('Install Codex CLI or set CODEX_WEB_REMOTE_BIN to its absolute path.');
}
function dir(p) {
  if(!path.isAbsolute(p)) throw Error('Use absolute directories.');
  const d=fs.realpathSync(p);
  if(!fs.statSync(d).isDirectory() || d===path.parse(d).root) throw Error('Choose a project parent directory.');
  return d;
}
export function validateOrigin(origin) {
  const u=new URL(origin);
  if(u.origin!==origin || (!/^https:\/\/[a-z0-9.-]+\.workers\.dev$/.test(origin) &&
    !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))) throw Error('Use the exact workers.dev HTTPS origin, without a trailing slash.');
}
export function validateProfile(p) {
  if(!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(p.id)||!path.isAbsolute(p.home)) throw Error('Invalid profile name or home.');
  return p;
}
export async function setup({origin,profiles,roots,codex,label}={}) {
  checkDir(root);
  checkDir(state);
  const existing=fs.existsSync(configFile)?read(configFile):null;
  if(existing && !existing.worker) throw Error('This directory belongs to a different installation. Use separate CODEX_WEB_REMOTE_HOME and CODEX_WEB_REMOTE_STATE paths.');
  const config=existing||{hostKey:random(),worker:'codex-web-remote-'+hex(await hash(random())).slice(0,12),host:os.hostname(),origin:null};
  if(profiles?.length||!existing) {
    if(!profiles?.length) profiles=[{id:'main',home:process.env.CODEX_HOME||path.join(os.homedir(),'.codex')}];
    config.profiles=profiles.map(p=>validateProfile({id:p.id,home:dir(p.home),title:p.id==='main'?'Main':p.id}));
    for(const prop of ['id','home']) {
      if(new Set(config.profiles.map(p=>p[prop])).size!==config.profiles.length)
        throw Error('Give each profile a unique name and home.');
    }
  }
  if(roots?.length) config.roots=[...new Set(roots.map(dir))];
  if(!config.roots?.length) throw Error('Supply at least one project parent directory with --root.');
  if(label) config.host=label.trim().slice(0,60);
  config.codex=findCodex(codex||config.codex);
  if(origin) {
    validateOrigin(origin);
    if(config.origin&&config.origin!==origin) throw Error('Refusing to switch an existing relay origin.');
    config.origin=origin;
  }
  if(Buffer.byteLength(socket)>106) throw Error('Set a shorter CODEX_WEB_REMOTE_STATE path for the Unix socket.');
  save(configFile,config);
  save(secretFile,{HOST_SHA256:hex(await hash(config.hostKey))});
  return config;
}
export function control(req) {
  return new Promise((resolve,reject)=>{
    const client=net.createConnection(socket);
    let data='';
    client.setTimeout(8000,()=>client.destroy(Error("Connection timed out")));
    client.on('error',reject);
    client.on('connect',()=>client.write(JSON.stringify(req)+'\n'));
    client.on('data',ch=>{data+=ch.toString();});
    client.on('end',()=>{
      try {
        const r=JSON.parse(data);
        if(r.error) reject(Error(r.error)); else resolve(r);
      } catch(e){reject(e);}
    });
  });
}
