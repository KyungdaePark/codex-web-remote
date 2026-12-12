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
  const env={...process.env,POCKET_HOME:path.join(dir,'settings'),POCKET_STATE:path.join(dir,'state'),
    CODEX_HOME:path.join(dir,'first'),POCKET_CODEX_BIN:process.execPath};
  for(const folder of ['work','first','second']) fs.mkdirSync(path.join(dir,folder));
  const run=(...args)=>spawnSync(process.execPath,['tools/configure.js',...args],{env,encoding:'utf8'});
  assert.equal(run('--root',path.join(dir,'work')).status,0);
  const settings=path.join(env.POCKET_HOME,'connector.json');
  const verifier=path.join(env.POCKET_HOME,'hash.secrets.json');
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
