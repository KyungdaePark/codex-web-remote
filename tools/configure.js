import {parseArgs} from 'node:util';
import {setup,configFile} from '../host/state.js';
const {values}=parseArgs({options:{
  root:{type:'string',multiple:true},
  profile:{type:'string',multiple:true},
  label:{type:'string'},codex:{type:'string'},help:{type:'boolean'}
}});
if(values.help) {
  console.log('npm run configure -- --root "$HOME/code" [--label Studio] [--profile main="$HOME/.codex"] [--profile lab="/path/to/second/home"]');
  process.exit(0);
}
try {
  const profiles=values.profile?.map(s=>{
    const eq=s.indexOf('=');
    if(eq<1) throw Error('Use --profile name=/absolute/codex/home');
    return {id:s.slice(0,eq),home:s.slice(eq+1)};
  });
  const cfg=await setup({profiles,roots:values.root,label:values.label,codex:values.codex});
  console.log('Host',cfg.host,'·',cfg.profiles.map(p=>p.id).join(', '));
  console.log('Worker',cfg.worker,'·',cfg.origin||'ready to deploy');
  console.log('Private configuration',configFile);
} catch(e){console.error(e.message);process.exitCode=1;}
