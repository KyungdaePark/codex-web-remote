import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {read,configFile,secretFile,setup} from '../host/state.js';
const project=fileURLToPath(new URL('..',import.meta.url));
function deploy() {
  if(!fs.existsSync(configFile)) throw Error('Run npm run configure first.');
  const config=read(configFile);
  const name=config.worker;
  if(!/^codex-(?:web-remote|pocket)-[0-9a-f]{12}$/.test(name)) throw Error('Unexpected Worker name. Check the configuration.');
  if(config.origin&&!config.origin.startsWith('https://'+name+'.')) throw Error('Unexpected host. Use a separate configuration for local tests.');
  if(!/^[0-9a-f]{64}$/.test(read(secretFile).HOST_SHA256)) throw Error('Run npm run configure to restore the host verifier.');
  const dry=process.argv.includes('--dry-run');
  const wrangler=path.join(project,'node_modules','.bin','wrangler');
  const args=['deploy','--name',name,'--strict','--secrets-file',secretFile];
  if(dry) args.push('--dry-run');
  const result=spawnSync(wrangler,args,{cwd:project,encoding:'utf8',env:{...process.env,WRANGLER_SEND_METRICS:'false',NO_COLOR:'1'},stdio:['inherit','pipe','pipe']});
  if(result.error) throw result.error;
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  if(result.status!==0) throw Error('Deployment failed. Check your Cloudflare account and run npx wrangler login --device if needed.');
  if(dry) return;
  const origin=result.stdout.match(new RegExp('https://'+name+'\\.[a-zA-Z0-9-]+\\.workers\\.dev\\b'))?.[0];
  if(!origin) throw Error('No workers.dev URL returned. Confirm that the workers.dev subdomain is enabled.');
  return setup({origin}).then(()=>console.log('Open',origin,'after starting the connector.'));
}
try {await deploy();} catch(e) {console.error(e.message);process.exitCode=1;}
