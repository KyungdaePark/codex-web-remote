// Build a throwaway connector identity and an empty profile. No personal auth files.
import fs from 'node:fs';
import path from 'node:path';
import {setup,secretFile,read,root,state} from '../host/state.js';

if(!process.env.CODEX_WEB_REMOTE_HOME||!process.env.CODEX_WEB_REMOTE_STATE||!path.basename(root).startsWith('config-')||
   !path.basename(state).startsWith('state-')) throw Error('Run through the local lab.');
const host=path.dirname(root);
const home=path.join(host,'demo');
fs.mkdirSync(home,{mode:0o700});
await setup({origin:'http://127.0.0.1:18427',profiles:[{id:'main',home}],roots:[host]});
fs.writeFileSync(path.join(host,'local.env'),'HOST_SHA256='+read(secretFile).HOST_SHA256+'\n',{mode:0o600});
