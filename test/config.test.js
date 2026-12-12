import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';

test('configuring a second CLI home preserves the host identity and keeps secrets separate',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pocket-config-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const env={...process.env,CODEX_WEB_REMOTE_HOME:path.join(dir,'settings'),CODEX_WEB_REMOTE_STATE:path.join(dir,'state'),
    CODEX_HOME:path.join(dir,'first'),CODEX_WEB_REMOTE_BIN:process.execPath};
  for(const folder of ['work','first','second']) fs.mkdirSync(path.join(dir,folder));
  const run=(...args)=>spawnSync(process.execPath,['tools/configure.js',...args],{env,encoding:'utf8'});
  assert.equal(run('--root',path.join(dir,'work')).status,0);
  const settings=path.join(env.CODEX_WEB_REMOTE_HOME,'connector.json');
  const verifier=path.join(env.CODEX_WEB_REMOTE_HOME,'hash.secrets.json');
  const get=()=>JSON.parse(fs.readFileSync(settings,'utf8'));
  const initial=get();
  assert.equal(initial.profiles.length,1);
  assert.equal(fs.statSync(settings).mode&0o777,0o600);
  assert.equal(fs.statSync(verifier).mode&0o777,0o600);
  const body=JSON.parse(fs.readFileSync(verifier,'utf8'));
  assert.deepEqual(body,{HOST_SHA256:createHash('sha256').update(initial.hostKey).digest('hex')});
  assert.equal(run('--profile','main='+env.CODEX_HOME,'--profile','lab='+path.join(dir,'second')).status,0);
  assert.equal(get().hostKey,initial.hostKey);
  assert.equal(get().worker,initial.worker);
  assert.deepEqual(get().profiles.map(p=>p.id),['main','lab']);
  assert.notEqual(run('--profile','../bad='+env.CODEX_HOME).status,0);
  assert.notEqual(run('--profile','one='+env.CODEX_HOME,'--profile','two='+env.CODEX_HOME).status,0);
  assert.deepEqual(get().profiles.map(p=>p.id),['main','lab']);
});

test('a fresh installation and an in-place upgrade choose the correct relay and device state',t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'web-remote-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const env={HOME:home,PATH:process.env.PATH,CODEX_WEB_REMOTE_BIN:process.execPath};
  for(const d of ['projects','.codex']) fs.mkdirSync(path.join(home,d));
  function inspect(overrides={}) {
    const code="import {legacy,root,state,service} from './host/state.js'; console.log(JSON.stringify({legacy,root,state,service}));";
    const r=spawnSync(process.execPath,['--input-type=module','-e',code],{encoding:'utf8',env:{...env,...overrides}});
    assert.equal(r.status,0);return JSON.parse(r.stdout);
  }
  const current=path.join(home,'.config','codex-web-remote');
  const former=path.join(home,'.config','codex-pocket');
  const oldState=path.join(home,'.local','state','codex-pocket');
  const fresh=inspect();
  assert.deepEqual(fresh,{legacy:false,root:current,state:path.join(home,'.local','state','codex-web-remote'),service:'codex-web-remote.service'});
  const configure=()=>spawnSync(process.execPath,['tools/configure.js','--root',path.join(home,'projects')],{encoding:'utf8',env});
  assert.equal(configure().status,0);
  const file=path.join(current,'connector.json');
  const config=JSON.parse(fs.readFileSync(file,'utf8'));
  assert.match(config.worker,/^codex-web-remote-[0-9a-f]{12}$/);
  fs.renameSync(current,former);
  const previous=path.join(former,'connector.json');
  config.worker='codex-pocket-0123456789ab';
  config.origin='https://'+config.worker+'.example.workers.dev';
  fs.writeFileSync(previous,JSON.stringify(config));
  assert.deepEqual(inspect(),{legacy:true,root:former,state:oldState,service:'codex-pocket.service'});
  assert.equal(configure().status,0);
  const updated=JSON.parse(fs.readFileSync(previous,'utf8'));
  for(const key of ['worker','hostKey','origin']) assert.equal(updated[key],config[key]);
  assert.ok(!fs.existsSync(current));
  assert.equal(inspect({POCKET_HOME:former,POCKET_STATE:oldState}).root,former);
  assert.equal(inspect({CODEX_WEB_REMOTE_HOME:current,POCKET_HOME:former}).root,current);
  fs.mkdirSync(current);
  fs.writeFileSync(file,'{}');
  assert.deepEqual(inspect(),fresh);
});
