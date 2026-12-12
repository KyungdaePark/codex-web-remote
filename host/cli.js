#!/usr/bin/env node
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import qr from 'qrcode-generator';
import {control,configFile,read,service} from './state.js';

const [cmd='status',...opts]=process.argv.slice(2);
const stamp=ms=>new Date(ms).toLocaleString(undefined,{dateStyle:'short',timeStyle:'short'});
const help=()=>console.log([
  "Codex Web Remote  ·  Control your local Codex CLI from a browser",
  "  codex-web-remote pair             Issue a one-time pairing invitation (10 minutes)",
  "  codex-web-remote pair --window    Show a desktop QR code with copy buttons",
  "  codex-web-remote pair --view      Pair a view-only browser",
  "  codex-web-remote status           Show the URL and connection state",
  "  codex-web-remote devices          List paired devices",
  "  codex-web-remote revoke ID        Revoke one device",
  "  codex-web-remote cancel           Invalidate unused pairing invitations",
  "  codex-web-remote revoke-all       Revoke all devices and invitations",
  "  codex-web-remote stop             Stop the connector",
  "  codex-web-remote start            Start the connector",
  "  codex-web-remote disable          Stop and disable automatic start",
  "  codex-web-remote enable           Start and enable at login",
].join('\n'));
function grid(link) {
  const q=qr(0,'M');q.addData(link);q.make();
  const n=q.getModuleCount(),pad=4;
  return Array.from({length:n+pad*2},(_,y)=>Array.from({length:n+pad*2},(_,x)=>
    x>=pad&&x<n+pad&&y>=pad&&y<n+pad&&q.isDark(y-pad,x-pad)?'1':'0').join(''));
}
function terminal(rows) {
  if(!process.stdout.isTTY || (process.stdout.columns && process.stdout.columns<rows.length+2)) return;
  for(let y=0;y<rows.length;y+=2) {
    const row=rows[y].split('').map((x,i)=>' ▀▄█'[Number(x)+Number(rows[y+1]?.[i]||0)*2]).join('');
    console.log('\x1b[30;107m'+row+'\x1b[0m');
  }
}
function popup(data) {
  execFileSync('/usr/bin/python3',[fileURLToPath(new URL('./popup.py',import.meta.url))],{
    input:JSON.stringify(data),stdio:['pipe','ignore','inherit']
  });
}
async function main() {
  if(['help','--help','-h'].includes(cmd)) return help();
  if(['start','stop','enable','disable'].includes(cmd)) {
    execFileSync('/usr/bin/systemctl',['--user',cmd,...(['disable','enable'].includes(cmd)?['--now']:[]),service],{stdio:'inherit'});
    console.log('Codex Web Remote · '+cmd);
    return;
  }
  if(cmd==='pair') {
    if(opts.some(x=>!['--view','--window'].includes(x))) return help();
    if(!opts.includes('--window')&&!process.stdout.isTTY) throw Error("Use a private terminal or pass --window.");
    const r=await control({action:'pair',view:opts.includes('--view')});
    const code=r.code.match(/.{4}/g).join('-');
    const link=r.origin+'/#pair='+r.code;
    const rows=grid(link);
    if(opts.includes('--window')) return popup({url:r.origin,rows,code,until:r.until,view:r.view});
    console.log('\n'+r.origin+'\n');
    terminal(rows);
    console.log('\n'+(r.view?"View only":"Control")+' · Expires '+stamp(r.until)+" (one use only)");
    console.log("In the browser, choose Scan QR or enter the code below.\n");
    console.log('  '+code+'\n');
    console.log("Use only on trusted devices. Do not share the code or QR.");
    return;
  }
  if(['revoke','revoke-all','cancel'].includes(cmd)) {
    if(cmd==='revoke'&&(!/^[a-zA-Z0-9_-]{12}$/.test(opts[0]||'')||opts.length!==1)) return help();
    const {count}=await control({action:'revoke',id:cmd==='cancel'?'tickets':cmd==='revoke-all'?'all':opts[0]});
    console.log("Revoked "+count+" device(s) or invitation(s).");
    return;
  }
  if(!['status','devices'].includes(cmd)) return help();
  const s=await control({action:'status'});
  console.log(s.origin);
  console.log(s.host+' · '+(s.ready?"Connected":"Waiting")+' · '+s.profiles.join(' / '));
  console.log("Devices "+s.devices.length+" · Open connections "+s.active+" · Unused invitations "+s.tickets);
  if(cmd==='devices') for(const d of s.devices) console.log(d.id+'  '+d.label+'  '+(d.access==='view'?"View only":"Control")+"  Expires "+stamp(d.until));
}
main().catch(err=>{
  const message=['ENOENT','ECONNREFUSED'].includes(err.code)?"Connector offline. Run codex-web-remote start.":err.message;
  if(opts.includes('--window')&&err.code!=='ERR_CHILD_PROCESS_STDIO_MAXBUFFER') {
    try {popup({error:message});} catch {}
  } else {
    if(cmd==='status') {try {console.log(read(configFile).origin);} catch {}}
    console.error(message);
  }
  process.exitCode=1;
});
