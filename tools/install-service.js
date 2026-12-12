// Explicit, user-level installation. Refuse to replace an unrelated service or launcher.
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {read,configFile,root,state} from '../host/state.js';
const project=fileURLToPath(new URL('..',import.meta.url));
const quote=s=>{
  if(/[\r\n\x00]/.test(s)) throw Error('Unexpected line break in a path.');
  return '"'+s.replaceAll('\\','\\\\').replaceAll('"','\\"').replaceAll('%','%%')+'"';
};
const cfg=read(configFile);
if(!process.argv.includes('--print')&&(!cfg.worker||!cfg.origin?.startsWith('https://'+cfg.worker+'.'))) throw Error('Deploy your own Worker before enabling the service.');
const directory=path.join(process.env.XDG_CONFIG_HOME||path.join(os.homedir(),'.config'),'systemd','user');
const bin=path.join(os.homedir(),'.local','bin');
const unit=path.join(directory,'codex-pocket.service');
const launcher=path.join(bin,'codex-pocket');
const src=path.join(project,'host','cli.js');
const contents=[
  '[Unit]','Description=Codex Pocket browser connector','After=network.target','',
  '[Service]','Type=simple','WorkingDirectory='+project.replaceAll('%','%%'),
  'ExecStart='+quote(process.execPath)+' '+quote(path.join(project,'host','daemon.js')),
  'Environment='+quote('POCKET_HOME='+root),'Environment='+quote('POCKET_STATE='+state),
  'UMask=0077','LimitCORE=0','NoNewPrivileges=yes','Restart=on-failure',
  'RestartSec=5s','TimeoutStopSec=10s','RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6',
  'RestrictSUIDSGID=yes','LockPersonality=yes','RestrictRealtime=yes','',
  '[Install]','WantedBy=default.target',''
].join('\n');
if(process.argv.includes('--print')) { process.stdout.write(contents); process.exit(0); }
if(process.env.POCKET_HOME||process.env.POCKET_STATE) throw Error('Use the foreground connector for custom state directories.');
fs.mkdirSync(directory,{recursive:true,mode:0o700});
fs.mkdirSync(bin,{recursive:true,mode:0o700});
if(fs.existsSync(launcher)&&fs.realpathSync(launcher)!==src) throw Error('Another codex-pocket launcher already exists.');
if(fs.existsSync(unit)&&fs.readFileSync(unit,'utf8')!==contents) throw Error('A different codex-pocket service exists. Check it before replacing it.');
if(!fs.existsSync(unit)) fs.writeFileSync(unit,contents,{mode:0o600,flag:'wx'});
if(!fs.existsSync(launcher)) fs.symlinkSync(src,launcher);
for(const args of [['daemon-reload'],['enable','--now','codex-pocket.service']])
  execFileSync('systemctl',['--user',...args],{stdio:'inherit'});
console.log('Launcher',launcher);
