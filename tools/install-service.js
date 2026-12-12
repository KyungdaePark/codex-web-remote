// Explicit, user-level installation. Refuse to replace an unrelated service or launcher.
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {read,configFile,root,state,legacy,configuredHome,configuredState,service} from '../host/state.js';
const project=fileURLToPath(new URL('..',import.meta.url));
const quote=s=>{
  if(/[\r\n\x00]/.test(s)) throw Error('Unexpected line break in a path.');
  return '"'+s.replaceAll('\\','\\\\').replaceAll('"','\\"').replaceAll('%','%%')+'"';
};
const cfg=read(configFile);
if(!process.argv.includes('--print')&&(!cfg.worker||!cfg.origin?.startsWith('https://'+cfg.worker+'.'))) throw Error('Deploy your own Worker before enabling the service.');
const directory=path.join(process.env.XDG_CONFIG_HOME||path.join(os.homedir(),'.config'),'systemd','user');
const bin=path.join(os.homedir(),'.local','bin');
const unit=path.join(directory,service);
const launcher=path.join(bin,'codex-web-remote');
const src=path.join(project,'host','cli.js');
const contents=[
  '[Unit]','Description=Codex Web Remote browser connector','After=network.target','',
  '[Service]','Type=simple','WorkingDirectory='+project.replaceAll('%','%%'),
  'ExecStart='+quote(process.execPath)+' '+quote(path.join(project,'host','daemon.js')),
  'Environment='+quote('CODEX_WEB_REMOTE_HOME='+root),'Environment='+quote('CODEX_WEB_REMOTE_STATE='+state),
  'UMask=0077','LimitCORE=0','NoNewPrivileges=yes','Restart=on-failure',
  'RestartSec=5s','TimeoutStopSec=10s','RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6',
  'RestrictSUIDSGID=yes','LockPersonality=yes','RestrictRealtime=yes','',
  '[Install]','WantedBy=default.target',''
].join('\n');
if(process.argv.includes('--print')) { process.stdout.write(contents); process.exit(0); }
if(configuredHome||configuredState) throw Error('Use the foreground connector for custom state directories.');
fs.mkdirSync(directory,{recursive:true,mode:0o700});
fs.mkdirSync(bin,{recursive:true,mode:0o700});
if(fs.existsSync(launcher)&&fs.realpathSync(launcher)!==src) throw Error('Another codex-web-remote launcher already exists.');
const installed=fs.existsSync(unit)?fs.readFileSync(unit,'utf8'):null;
if(installed!==null&&installed!==contents) {
  // A previous release installed this service. Keep the exact entry point and environment.
  const prior=contents.replace('Codex Web Remote browser connector','Codex Pocket browser connector')
    .replace('CODEX_WEB_REMOTE_HOME=','POCKET_HOME=').replace('CODEX_WEB_REMOTE_STATE=','POCKET_STATE=');
  if(!legacy||installed!==prior) throw Error('A different service exists. Check it before replacing it.');
}
if(!fs.existsSync(unit)) fs.writeFileSync(unit,contents,{mode:0o600,flag:'wx'});
if(!fs.existsSync(launcher)) fs.symlinkSync(src,launcher);
for(const args of [['daemon-reload'],['enable','--now',service]])
  execFileSync('systemctl',['--user',...args],{stdio:'inherit'});
console.log('Launcher',launcher);
