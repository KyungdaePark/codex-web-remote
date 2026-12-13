// Isolated protocol integration fixture. No live credentials and no model calls to any provider.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {Codex} from '../host/codex.js';
import {findCodex} from '../host/state.js';

export async function fixture() {
  const base=path.join(process.cwd(),'tmp');
  fs.mkdirSync(base,{recursive:true,mode:0o700});
  const dir=fs.mkdtempSync(path.join(base,'pocket-test-'));
  const cwd=path.join(dir,'demo-project');
  const home=path.join(dir,'client');
  const commands=[];
  const timers=new Set();
  const server=http.createServer(async(req,res)=>{
    if(req.url!=='/v1/responses') {res.writeHead(404);res.end();return;}
    const buf=[];
    for await(const chunk of req) buf.push(chunk);
    let data;
    try {data=JSON.parse(Buffer.concat(buf).toString());} catch {res.writeHead(400);res.end();return;}
    const last=data.input.filter(x=>x.role==='user').at(-1);
    const prompt=last?.content?.map(x=>x.text).join(' ')||'';
    const lastOutput=['function_call_output','custom_tool_call_output'].includes(data.input.at(-1)?.type);
    commands.push({prompt,model:data.model,reasoning:data.reasoning?.effort,detail:lastOutput?data.input.at(-1).output:null,output:lastOutput,tools:(data.tools||[]).map(x=>x.name).filter(Boolean), ask:(data.tools||[]).find(x=>x.name==='message_user')});
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'});
    const rid='resp_'+randomUUID();
    const ev=(type,body)=>res.write('event: '+type+'\ndata: '+JSON.stringify({type,...body})+'\n\n');
    ev('response.created',{response:{id:rid,status:'in_progress'}});
    if(prompt.includes('WAIT')&&!lastOutput) {
      const timer=setTimeout(()=>res.end(),90000);
      timers.add(timer);
      res.on('close',()=>{clearTimeout(timer);timers.delete(timer);});
      return;
    }
    let row;
    if(prompt.includes('PATCHCHECK')&&!lastOutput) {
      row={type:'custom_tool_call',call_id:'call_'+randomUUID(),name:'apply_patch',
        input:'*** Begin Patch\n*** Add File: sample.txt\n+Codex Web Remote integration check\n*** End Patch\n'};
    } else if((prompt.includes('QUESTION')||prompt==='Prepare a release note for this fix.')&&!lastOutput) {
      row={type:'function_call',call_id:'call_'+randomUUID(),name:'request_user_input',namespace:'message_user',arguments:JSON.stringify({
        questions:[{id:'review',header:'Review',question:'How should I present the results?',options:[
          {label:'Table',description:'Compare runs side by side.'},
          {label:'List',description:'Use a short list.'}]}]
      })};
    } else if(prompt.includes('APPROVAL')&&!lastOutput) {
      row={type:'function_call',call_id:'call_'+randomUUID(),name:'exec_command',arguments:JSON.stringify({
        cmd:'/usr/bin/printf POCKET_LOCAL_APPROVAL',sandbox_permissions:'require_escalated',justification:'Allow this local test command?'
      })};
    } else {
      const text=prompt==='Check scrollback across browsers'?
        "**All 82 messages stayed in order.** I loaded four earlier pages and kept the first visible message in place as new content arrived.\n\n## Scrollback checks\n\n| Browser | Missing | Duplicates |\n| --- | --- | --- |\n| Chrome | 0 | 0 |\n| Mobile WebKit | 0 | 0 |\n\nThe reading position moved by less than one pixel in both browsers.\n\n```bash\nnpm run test:history\n```\n\nI also verified that the **jump to latest** button returns to the newest reply.":
        'Test run complete.\n\n**Checks**\n\n- Six local files\n- No new warnings\n\n| Step | Result |\n| --- | --- |\n| Read files | Passed |\n| Build summary | Passed |\n\nReady for review.';
      row={id:'msg_'+randomUUID(),role:'assistant',type:'message',phase:'final_answer',content:[{type:'output_text',text,annotations:[]}]};
      ev('response.output_item.added',{output_index:0,item:{...row,content:[]}});
      ev('response.content_part.added',{item_id:row.id,content_index:0,output_index:0,part:{type:'output_text',text:''}});
      ev('response.output_text.delta',{item_id:row.id,content_index:0,output_index:0,delta:text});
      await delay(process.env.POCKET_LONG_TEST==='1'?12:160);
    }
    ev('response.output_item.done',{output_index:0,item:row});
    ev('response.completed',{response:{id:rid,status:'completed',output:[row],usage:{input_tokens:42,output_tokens:38,total_tokens:80}}});
    res.end();
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  fs.mkdirSync(home,{mode:0o700});fs.mkdirSync(cwd,{mode:0o700});
  fs.writeFileSync(path.join(home,'config.toml'),[
    'model = "gpt-6.3-astra"',
    'model_provider = "local_fixture"',
    'web_search = "disabled"',
    'check_for_update_on_startup = false',
    'approval_policy = "on-request"',
    'sandbox_mode = "read-only"',
    '[model_providers.local_fixture]',
    'name = "Local deterministic fixture"',
    'wire_api = "responses"',
    'base_url = "http://127.0.0.1:'+server.address().port+'/v1"',
    'request_max_retries = 0','stream_max_retries = 0',
    '[analytics]','enabled = false','[feedback]','enabled = false',
    '[features]','remote_plugin = false','daemon_updates = false','default_mode_request_user_input = true',
    '[projects.'+JSON.stringify(cwd)+']','trust_level = "trusted"'
  ].join('\n'),{mode:0o600});
  const codex=findCodex();
  const proc=spawn(codex,['app-server','--listen','unix://'],{cwd,env:{
    PATH:process.env.PATH,HOME:dir,CODEX_HOME:home,USER:process.env.USER,LANG:'C.UTF-8',
    SHELL:'/bin/bash',RUST_LOG:'error',GIT_ALLOW_PROTOCOL:'file',GIT_TERMINAL_PROMPT:'0'
  },stdio:['ignore','ignore','pipe']});
  const out=[];
  proc.stderr.on('data',b=>{if(out.length<12)out.push(String(b).slice(0,400));});
  const config={noStart:true,host:'studio',profiles:[{id:'main',title:'Main',home}],codex,roots:[dir]};
  const make=()=>{
    const api=new Codex(config);
    const rpc=api.clients.get('main');
    rpc.testLogin={account:{type:'chatgpt',email:'alex@example.test'},userId:'fixture-login'};
    const call=rpc.call.bind(rpc);
    rpc.call=(method,params)=>method==='account/read'?Promise.resolve(rpc.testLogin):call(method,params).catch(e=>{
      if(process.env.TEST_DEBUG) console.log('RPC error',method,e.message);
      throw e;
    });
    const message=rpc.message.bind(rpc);
    rpc.message=d=>{
      if(process.env.TEST_DEBUG&&(d.error||d.method==='error'||d.method==='turn/completed'||(d.method&&d.id!=null)))
        console.log('TEST',d.error?.message||d.method,d.params?.error?.message||d.params?.turn?.error?.message||'');
      message(d);
    };
    return api;
  };
  const api=make();
  const close=async()=>{
    api.close();
    for(const t of timers) clearTimeout(t);
    proc.kill('SIGTERM');
    await Promise.race([once(proc,'exit'),delay(800)]);
    if(proc.exitCode==null&&!proc.signalCode) proc.kill('SIGKILL');
    server.closeAllConnections();server.close();
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:8,retryDelay:200});
  };
  try {
    for(let n=0;n<100;n++) {
      if(proc.exitCode!=null) throw Error(out.join('\n').slice(0,500)||'fixture server stopped');
      if(fs.existsSync(path.join(home,'app-server-control','app-server-control.sock'))) break;
      await delay(70);
    }
    await api.clients.get('main').ensure();
    return {api,make,config,dir,home,cwd,close,out,commands};
  } catch(e){await close();throw e;}
}
