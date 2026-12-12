import {L} from './language.js';
import {$,el,btn} from './format.js';

const titles={low:'Low',medium:'Medium',high:'High',xhigh:'Extra high',max:'Max',ultra:'Ultra',persistent:'Persistent',none:'None',minimal:'Minimal'};
export const effortTitle=v=>titles[v]||v||L("Unspecified");
export function modelTitle(value) {
  if(!value) return L("Model unknown");
  return value.replace(/^gpt-/i,'GPT-').replace(/^(GPT-[\d.]+)-(.+)$/i,(_,prefix,rest)=>
    prefix+' '+rest.split('-').map(part=>part[0]?.toUpperCase()+part.slice(1)).join(' '));
}
export const pairTitle=v=>modelTitle(v?.model)+' · '+effortTitle(v?.effort);
const hints={
  persistent:L("Keep working through multiple approaches and review the results on longer tasks."),
  xhigh:L("Allow more time for complex tasks."),
  low:L("Faster replies for simple tasks."),
  medium:L("Balance speed and reasoning depth.")
};
export function modelPicker({context,request,notice}) {
  let generation=0,options=null,override=null,waiting=null,timer=null,draft=null;
  const dialog=$('picker');
  function effective() {
    const {fresh,thread,active}=context();
    return (!active&&override)||(fresh?options:thread);
  }
  function paint() {
    const {fresh,active,thread,editable,writing}=context();
    if(active) override=null;
    const val=effective();
    const name=val?.model?modelTitle(val.model):(waiting?L("Checking…"):fresh?L("CLI default"):L("Model unknown"));
    $('modelName').textContent=name;
    $('effort').textContent=val?.model||val?.effort?effortTitle(val.effort):'';
    $('modelSource').hidden=!override;
    $('modelSource').textContent=override?L("Next"):'';
    $('modelBtn').classList.toggle('liveModel',active);
    $('modelBtn').disabled=writing||(!fresh&&!thread);
    const origin=override?L("Next message"):fresh?L("New chat defaults"):active?L("Running chat"):thread?.status==='notLoaded'?L("Last saved settings"):L("Current chat");
    const caption=origin+' · '+name+' · '+$('effort').textContent;
    $('modelBtn').title=caption+(!active&&editable?L(" · Change"):'');
    $('modelBtn').setAttribute('aria-label',caption);
    if(dialog.open&&(!editable||active||writing)) locked();
  }
  function reset() {
    generation++;override=null;options=null;waiting=null;draft=null;
    clearTimeout(timer);
    if(dialog.open) dialog.close();
    paint();
  }
  async function load() {
    const seq=generation;
    if(waiting) return waiting;
    const current=context();
    if(!current.fresh&&!current.thread) return;
    const pending=request();
    waiting=pending;paint();
    try {
      const result=await pending;
      if(seq===generation) options=result;
      return result;
    } finally {
      if(seq===generation) {waiting=null;paint();}
    }
  }
  function defaults(delayed=false) {
    reset();
    const run=()=>load().catch(()=>{ /* A new path may still be under edit. */ });
    if(delayed) timer=setTimeout(run,420);
    else run();
  }
  function locked() {
    const {active,thread}=context();
    $('choiceFields').hidden=true;
    $('choiceReset').hidden=true;
    $('choiceApply').disabled=false;
    $('choiceApply').textContent=L("OK");
    const info=$('pickerInfo');
    info.replaceChildren(el('b','',pairTitle(thread)),el('p','muted',active?
      L("This task is running. Steered and queued messages keep its settings. Choose a model for the next message once it finishes."):
      L("These are the recorded settings. A view-only device cannot change them.")));
  }
  function effortMenu(model,previous) {
    const row=options.models.find(m=>m.model===model);
    const efforts=row?.efforts||[];
    if(!efforts.length) {
      draft=null;$('choiceApply').disabled=true;
      $('effortChoices').replaceChildren();$('effortHint').textContent=L("No reasoning options are available for this model.");
      return;
    }
    const effort=efforts.includes(previous)?previous:(row.defaultEffort||efforts[0]);
    draft={model,effort};
    $('choiceApply').disabled=false;
    $('effortChoices').replaceChildren(...efforts.map(level=>{
      const b=btn(effortTitle(level),()=>{
        draft={model,effort:level};setLevel();
      },'effortChip');
      b.dataset.effort=level;return b;
    }));
    function setLevel() {
      for(const b of $('effortChoices').children) b.setAttribute('aria-pressed',String(b.dataset.effort===draft.effort));
      const hint=hints[draft.effort]||L("Applies when you send the next message in this chat.");
      $('effortHint').textContent=(draft.effort===row.defaultEffort?L("Model default · "):'')+hint;
    }
    setLevel();
  }
  function fields() {
    const c=context();
    if(!c.editable||c.active||c.writing) return locked();
    const list=options?.models.filter(m=>m.efforts.length)||[];
    if(!list.length) throw Error(L("No selectable models."));
    const cur=effective();
    const from=list.find(m=>m.model===cur?.model)||list.find(m=>m.primary)||list[0];
    const prior=c.fresh?options:c.thread;
    $('pickerInfo').replaceChildren(el('span','', (c.fresh?L("New chat defaults"):c.thread?.status==='notLoaded'?L("Last settings"):L("Current settings"))+' · '+pairTitle(prior)));
    $('choiceFields').hidden=false;$('choiceReset').hidden=false;
    $('choiceApply').disabled=false;$('choiceApply').textContent=L("Use for next message");
    $('chooseModel').replaceChildren(...list.map(m=>new Option(modelTitle(m.model),m.model)));
    $('chooseModel').value=from.model;
    effortMenu(from.model,cur?.model===from.model?cur.effort:null);
    $('chooseModel').onchange=()=>{
      const v=$('chooseModel').value;
      effortMenu(v,v===cur?.model?cur?.effort:null);
    };
  }
  $('modelBtn').onclick=async()=>{
    const c=context(),seq=generation;
    dialog.showModal();
    if(c.active||!c.editable||c.writing) return locked();
    $('pickerInfo').textContent=L("Checking models for this profile…");
    $('choiceFields').hidden=true;$('choiceReset').hidden=true;$('choiceApply').disabled=true;
    $('choiceApply').textContent=L("Use for next message");
    try {
      clearTimeout(timer);
      await load();
      if(generation===seq&&dialog.open) fields();
    } catch(e) {
      if(seq!==generation||!dialog.open) return;
      $('pickerInfo').textContent=e.message;
      $('choiceApply').disabled=false;$('choiceApply').textContent=L("Close");
    }
  };
  $('pickerX').onclick=()=>dialog.close();
  $('choiceReset').onclick=()=>{override=null;dialog.close();paint();};
  $('choiceApply').onclick=()=>{
    const c=context();
    if(!$('choiceFields').hidden && draft && c.editable && !c.active && !c.writing) {
      override={...draft};
      notice(L("Next message · ")+pairTitle(override),2000);
    }
    dialog.close();paint();
  };
  return {paint,reset,defaults,effective,selected:()=>override?{...override}:undefined,clear:()=>{override=null;paint();}};
}
