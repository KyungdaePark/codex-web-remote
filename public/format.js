import {L,locale} from './language.js';
export const $=id=>document.getElementById(id);
export function el(tag,cls='',text) {
  const n=document.createElement(tag);
  if(cls) n.className=cls;
  if(text!=null) n.textContent=text;
  return n;
}
export function btn(text,fn,cls='secondary') {
  const b=el('button',cls,text);b.type='button';b.addEventListener('click',fn);
  return b;
}
const icons={
  panel:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM9 4v16',
  compose:'M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6M17 3a2 2 0 0 1 3 3l-9 9-4 1 1-4Z',
  chevron:'m6 9 6 6 6-6',filter:'M3 6h18M6 12h12m-9 6h6',
  monitor:'M4 4h16q2 0 2 2v10H2V6q0-2 2-2Zm8 12v4m-4 0h8',
  globe:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM3 12h18M12 3c-5 3-5 15 0 18 5-3 5-15 0-18Z',
  pulse:'M2 12h5l3-8 4 16 3-8h5',
  checked:'m4 12 5 5L20 6',
  wrap:'M3 5h17M3 11h14a3 3 0 0 1 0 6h-6m3-3-3 3 3 3M3 17h3',
  code:'m7 7-5 5 5 5m10-10 5 5-5 5m-4-13-2 16',
  change:'M9 3h9q2 0 2 2v14q0 2-2 2H6q-2 0-2-2V8l5-5Zm0 0v5H4m5 5h6m-3-3v6m-3 2h6',
  file:'M14 3H6q-2 0-2 2v14q0 2 2 2h12q2 0 2-2V9Zm0 0v6h6',
  x:'M6 6l12 12M18 6 6 18',
  copy:'M9 8h11v13H9z M5 16H3V3h12v2',
  arrow:'M4 12h16m-6-6 6 6-6 6',
  shield:'M12 3 4 6v6q0 5 8 9 8-4 8-9V6L12 3Zm-4 9 3 3 5-6',
  settings:'M4 6h9m4 0h3M4 12h3m4 0h9M4 18h11m4 0h1M13 4v4M7 10v4m8 2v4',
  plus:'M12 5v14M5 12h14',
  refresh:'M20 11a8 8 0 1 0-2.4 6.6M20 5v6h-6',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  message:'M5 4h14q2 0 2 2v10q0 2-2 2h-9l-5 3v-3q-2 0-2-2V6q0-2 2-2ZM8 9h8M8 13h4',
  back:'M15 5 8 12l7 7',more:'M5 12h.2m6.7 0h.2m6.7 0h.2',
  folder:'M3 6q0-2 2-2h5l2 3h7q2 0 2 2v9q0 2-2 2H5q-2 0-2-2ZM3 10h18',
  stop:'M6 6h12v12H6Z',up:'M12 20V4m-7 7 7-7 7 7',down:'M12 4v16m-7-7 7 7 7-7'
};
export function icon(kind) {
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    const p=document.createElementNS(svg.namespaceURI,'path');
    for(const [k,v] of Object.entries({viewBox:'0 0 24 24',height:'19',width:'19',fill:kind==='stop'?'currentColor':'none',stroke:'currentColor','stroke-linecap':'round','stroke-linejoin':'round','stroke-width':kind==='more'?'3.4':'1.65','aria-hidden':'true'})) svg.setAttribute(k,v);
    p.setAttribute('d',icons[kind]);svg.append(p);return svg;
}
export function paintIcons() {
  for(const n of document.querySelectorAll('[data-icon]')) n.append(icon(n.dataset.icon));
}
export function iconButton(kind,label,fn) {
  const b=btn('',fn,'iconbtn');
  b.title=label;b.setAttribute('aria-label',label);b.append(icon(kind));
  return b;
}
export const shortPath=s=>s?.split('/').filter(Boolean).pop()||s||'PC';
export const when=unix=>{
  if(!unix) return '';
  const d=new Date(unix*1000),now=new Date();
  const min=Math.floor((now-d)/60000);
  if(min<1) return L("now");
  if(min<60) return min+L("m ago");
  if(min<1440) return Math.floor(min/60)+L("h ago");
  return (d.getFullYear()!==now.getFullYear()?d.getFullYear()+'.':'')+(d.getMonth()+1)+'.'+d.getDate();
};
export const stamp=t=>new Date(t).toLocaleString(locale,{dateStyle:'medium',timeStyle:'short'});
const tick=String.fromCharCode(96);
const fence=tick.repeat(3);
const inlines=new RegExp('('+tick+'[^'+tick+'\\n]{1,300}'+tick+'|\\*\\*[^\\n*]{1,500}\\*\\*|\\[[^\\]\\n]{1,180}\\]\\((?:https?://|/)[^\\n)]{1,1200}\\)|https?://[^\\s<>\\[\\]()]{1,1200})','g');
function inline(parent,line) {
  for(const [i,part] of line.split(inlines).entries()) {
    if(!(i%2)) {parent.append(part);continue;}
    if(part.startsWith(tick)) parent.append(el('code','',part.slice(1,-1)));
    else if(part.startsWith('**')) {
      const strong=el('strong');
      inline(strong,part.slice(2,-2));parent.append(strong);
    }
    else {
      const cut=part.indexOf('](');
      const href=cut>=0?part.slice(cut+2,-1):part;
      const label=cut>=0?part.slice(1,cut):part;
      if(href.startsWith('/')) {
        const f=el('span','fileref');f.title=href;f.append(icon('file'),label);parent.append(f);
        continue;
      }
      const link=el('a','',label);
      try {
        const u=new URL(href);
        if(!['https:','http:'].includes(u.protocol) || u.username || u.password) throw Error();
        link.href=u.href;link.rel='noreferrer noopener';link.target='_blank';
        parent.append(link);
      } catch {parent.append(part);}
    }
  }
}
// Render a small display-only Markdown subset using text nodes. No HTML or remote image loads.
function markdown(n,text) {
  const lines=text.split('\n');
  if(lines.length>850) {n.append(el('p','',text));return;}
  let para=[],list=null;
  function flush() {
    if(para.length) {
      const p=el('p');inline(p,para.join('\n'));n.append(p);para=[];
    }
    list=null;
  }
  for(let i=0;i<lines.length;i++) {
    const l=lines[i];
    if(l.startsWith(fence)) {
      flush();const rows=[];
      while(++i<lines.length&&!lines[i].startsWith(fence)) rows.push(lines[i]);
      n.append(codeBlock(l.slice(3),rows.join('\n')));continue;
    }
    if(!l.trim()) {flush();continue;}
    if(/^\s*(?:-{3,}|\*{3,})\s*$/.test(l)) {flush();n.append(el('hr'));continue;}
    if(/^#{1,6} /.test(l)) {
      flush();const h=el('h3');inline(h,l.replace(/^#+ /,''));n.append(h);continue;
    }
    if(l.startsWith('|') && /^\|[ :|\-]+$/.test(lines[i+1]||'')) {
      flush();
      const div=el('div','table'),table=el('table');
      let first=true;
      do {
        const tr=el('tr');
        for(const cell of lines[i].replace(/^\||\|$/g,'').split('|').slice(0,22)) {
          const td=el(first?'th':'td');inline(td,cell.trim());tr.append(td);
        }
        table.append(tr);
        if(first) {i++;first=false;}
      } while(lines[++i]?.startsWith('|'));
      i--;div.append(table);n.append(div);continue;
    }
    const li=/^(\s*)([-*]|\d+\.)\s+(.+)$/.exec(l);
    if(li) {
      const type=li[2].endsWith('.')?'ol':'ul';
      if(!list||list.localName!==type) {flush();list=el(type);n.append(list);}
      const item=el('li');inline(item,li[3]);list.append(item);continue;
    }
    if(list) flush();
    para.push(l);
  }
  flush();
}
function copyButton(value,label) {
  let timer;
  const b=iconButton('copy',label,async()=>{
    try {
      await navigator.clipboard.writeText(value);
      b.replaceChildren(icon('checked'));b.classList.add('copied');b.title=L("Copied");
      clearTimeout(timer);
      timer=setTimeout(()=>{b.replaceChildren(icon('copy'));b.classList.remove('copied');b.title=label;},1800);
    } catch {
      const range=document.createRange();
      const target=b.closest('figure')?.querySelector('pre')||b.closest('article')?.querySelector('.prose');
      if(target) {
        range.selectNodeContents(target);
        window.getSelection()?.removeAllRanges();window.getSelection()?.addRange(range);
        b.title=L("Text selected. Use your copy shortcut.");
      }
    }
  });
  return b;
}
function codeBlock(language,value) {
  const box=el('figure','codeblock');
  const lang=language.trim().split(/\s/)[0].slice(0,38).toLowerCase();
  const title=({bash:'Bash',sh:'Shell',js:'JavaScript',py:'Python',tsx:'TSX',ts:'TypeScript',html:'HTML',json:'JSON',css:'CSS',sql:'SQL',txt:'Text'})[lang]||lang.charAt(0).toUpperCase()+lang.slice(1)||L("Code");
  const bar=el('figcaption');
  const wrap=iconButton('wrap',L("Wrap lines"),()=>{
    wrap.setAttribute('aria-pressed',String(box.classList.toggle('wrap')));
  });
  wrap.setAttribute('aria-pressed','false');
  bar.append(icon('code'),el('b','',title),el('span','spacer'),wrap,copyButton(value,L("Copy code")));
  box.append(bar,el('pre','',value));
  return box;
}
function activity(rows) {
  const d=el('details','activity'),last=rows.at(-1);
  const summary=el('summary','',rows.length===1?last.text:L("Actions · ")+rows.length+(locale==='ko'?"건":''));
  summary.append(icon('chevron'));d.append(summary);
  for(const row of rows) {
    const s=row.exit!=null?(row.exit?L("Exit code ")+row.exit:L("Done")):({completed:L("Done"),failed:L("Failed"),inProgress:L("Running"),declined:L("Declined")}[row.status]||'');
    d.append(el('p','',row.text+(s?' · '+s:'')));
  }
  return d;
}
function counts(info) {
  const wrap=el('span','counts');
  if(Number.isFinite(info.plus)&&Number.isFinite(info.minus)) {
    wrap.append(el('span','added','+'+info.plus),el('span','removed','−'+info.minus));
  }
  return wrap;
}
function changes(rows) {
  const files=rows.flatMap(row=>row.files);
  const total=rows.reduce((n,row)=>n+row.total,0);
  const card=el('section','filecard');
  const head=el('div','filehead'),copy=el('div');
  copy.append(el('strong','',rows.length===1?L("Files edited · ")+total+(locale==='ko'?"개를 편집했습니다":''):L("File changes · ")+total+(locale==='ko'?"건":'')));
  if(total===files.length && files.every(f=>f.plus!=null&&f.minus!=null)) {
    copy.append(counts({plus:files.reduce((n,f)=>n+f.plus,0),minus:files.reduce((n,f)=>n+f.minus,0)}));
  }
  const emblem=el('div','emblem');emblem.append(icon('change'));
  head.append(emblem,copy);
  card.append(head);
  const list=el('div','filelist');
  for(const f of files) {
    const row=el('div','filepath');
    const name=el('span','filelabel',f.path);name.title=f.path;
    row.append(name,counts(f));list.append(row);
  }
  card.append(list);
  if(files.length>3) {
    const more=btn('',()=>{
      const open=list.classList.toggle('expand');
      more.setAttribute('aria-expanded',String(open));
      more.replaceChildren(open?L("Show less"):(files.length-3)+L(" more"),icon('chevron'));
    },'morefiles');
    more.setAttribute('aria-expanded','false');
    more.append((files.length-3)+L(" more"),icon('chevron'));card.append(more);
  }
  if(total>files.length) card.append(el('small','muted',L("Showing a subset of files.")));
  return card;
}
export function messageNode(rows) {
  const m=rows[0];
  if(m.type==='action') return activity(rows);
  if(m.type==='files') return changes(rows);
  const n=el('article','msg '+m.type);
  if(m.time) n.title=stamp(m.time);
  const body=el('div','prose');
  n.append(body);
  if(m.type==='user') body.textContent=m.text;
  else markdown(body,m.text);
  if(m.type==='answer') {
    const buttons=el('div','messageActions');
    buttons.append(copyButton(m.text,L("Copy reply")));n.append(buttons);
  }
  return n;
}
