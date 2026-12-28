// The writing box. Names typed after @ decide who is called, so what people
// read and what the server receives never differ.
import {$,$$,html,none,put,draw,make,keep,debounce,bytes,narrow,touch,mac} from './util.js'
import {icon} from './icons.js'
import {oneLine} from './markdown.js'
import {workIn,nameFor} from './work.js'
import {S,F,api,upload,user,task,channel,people,myBots,bots,helpers,reachOf,working,isDot,readonly,meetingOf,refresh,file,presence} from './store.js'
import {act,run,toast,dialog,ask,menu,fault,choose,area,flag} from './ui.js'
import {avatar,seatState,wordless,attachment,fileMark,notYet} from './parts.js'
import {reachText} from './asks.js'
import {canPick,modelChip} from './models.js'
import {emojiPop,paintFeed} from './chat.js'
import {go,route} from './router.js'

const limit=16*1024*1024,states=new Map()
let el,box,ch,st,key=0,list=null,composing=false
const fresh=()=>({text:'',reply:null,editing:null,citation:null,plan:false,compact:false,files:[],work:null})
const slot=id=>'draft.'+S.me+'.'+id
const store=debounce(()=>keepDraft(),300)
function keepDraft(){if(st&&!st.editing)keep.set(slot(ch),st.text.trim()?st.text:null)}
export const draftText=id=>states.get(id)?.editing?'':(states.get(id)?.text??keep.get(slot(id),''))||''

// ---- Who is being called
function called(text=st.text){
 const out=[];let all=false
 if(S.names)for(const m of text.matchAll(S.names.pattern)){
  if(m[1]==='所有人'){all=true;continue}
  const u=S.users.find(x=>x.active&&x.name===m[1]);if(u&&!out.includes(u))out.push(u)
 }
 if(all)for(const u of people())if(u.id!==S.me&&!out.includes(u))out.push(u)
 return out
}
// An AI that takes no requests at the moment is only a name in the text.
const allowed=u=>u.kind!=='bot'||reachOf(u).how!=='closed'
function targets(){
 const list=called().filter(allowed).map(u=>u.id)
 // Calls made in the previous version of the page had no name in the text.
 if(st.editing){const before=new Set(called(st.editing.text).map(u=>u.id));for(const id of st.editing.mentions)if(!before.has(id)&&!list.includes(id)&&user(id).active&&allowed(user(id)))list.push(id)}
 return list
}
const seats=()=>targets().map(user).filter(u=>u.kind==='bot')
// ---- Work for the own AIs, noticed while it is being written
const hands=()=>seats().filter(b=>b.owner===S.me)
// A reply to a result goes on with the work that result came from.
function carried(){
 const on=t=>t&&t.reviewer===S.me&&t.channel===ch&&hands().some(b=>b.id===t.bot)
 if(st.editing)return (st.editing.works||[]).filter(w=>w.more).map(w=>task(w.id)).find(on)
 const j=st.reply&&S.jobs.find(j=>j.result===st.reply.id&&j.task),t=j&&task(j.task)
 return on(t)&&t.bot===j.bot?t:null
}
// What the work would be called. The person has the last word on whether it is any.
function workNow(){
 const text=st.text.trim()
 if(!text||st.work===false||st.plan&&canPlan()||meetingOf(ch)||!hands().length)return null
 const found=workIn(text,S.names?.pattern),more=(found||st.work)&&carried()
 return more?{title:more.title,task:more.id}:found||st.work?{title:found||nameFor(text,S.names?.pattern),task:null}:null
}
const canPlan=()=>seats().length===1&&seats()[0].owner===S.me&&!isDot(seats()[0])&&!channel(ch)?.parent
const scope=()=>st.plan&&canPlan()||st.compact?'single':meetingOf(ch)?'room':st.reply?'thread':'single'
const contexts={room:['会场最近 8 条发言','议题和近期讨论一起发给 AI'],thread:['这串引用的上文','最多 8 条，沿着引用往上找'],single:['只发这一条','加上直接引用的那条']}

// What naming these AIs will lead to, told before anything is sent.
function expect(list){
 const name=l=>l.map(b=>b.name).join('、'),own=list.filter(b=>b.owner===S.me),open=list.filter(b=>{const r=reachOf(b);return r.how==='auto'&&r.left>0}),wait=list.filter(b=>!own.includes(b)&&!open.includes(b)),off=[...own,...open].filter(b=>!working(b)),direct=own.every(b=>S.manners[b.id]?.publish==='direct')
 // From a Dot only the answer to a plain question goes out unread.
 const plain=!st.reply&&!st.editing?.reply&&!meetingOf(ch)&&!workNow(),how=!direct?'先给你看':plain||!own.some(isDot)?'会直接发布':own.every(isDot)?'先给你看':'会直接发布，Dot 的先给你看'
 return [own.length&&'用你自己的额度，回复'+how,open.length&&name(open)+' 可以直接回答，今天还剩 '+Math.min(...open.map(b=>reachOf(b).left))+' 次',wait.length&&'要 '+[...new Set(wait.map(b=>user(b.owner).name))].join('、')+' 同意，'+name(wait)+' 才会回答',off.length?name(off)+' '+notYet(...off)+'，会先排队':list.some(isDot)&&name(list.filter(isDot))+' 一般几分钟内回答'].filter(Boolean).join('。')+'。'
}

// ---- Drawing
function shell(){
 put(el,html`<div class="composer"><div id="calls"></div><div class="wbox" id="wbox"><div id="context"></div><div id="tray"></div>
  <textarea id="msg" rows="1" maxlength="24000" aria-label="输入消息" enterkeyhint="${touch()?'enter':'send'}"></textarea>
  <div class="wtools"><button type="button" class="iconbtn" data-act="plus" aria-label="添加内容" title="添加内容">${icon('plus',20)}</button><button type="button" class="iconbtn" data-act="emoji" aria-label="表情" title="表情">${icon('smile',20)}</button><button type="button" class="iconbtn" data-act="mention" aria-label="提及成员或 AI" title="提及成员或 AI">${icon('at',20)}</button><button type="button" class="chipbtn askai" data-act="askai" title="选一位 AI 来回答">${icon('bot',17)}问 AI</button><button type="button" class="iconbtn wideonly" data-act="format" aria-label="文字格式" title="文字格式"><b class="aa">Aa</b></button>
  <span class="grow"></span><small id="whint" class="whint"></small><button type="button" class="sendbtn" id="send" data-act="send" aria-label="发送">${icon('send',19)}</button></div></div>
  <div id="typing" class="typing" aria-live="polite"></div></div><input type="file" id="picker" multiple hidden>`)
 box=$('#msg',el)
 box.addEventListener('input',()=>{st.text=box.value;grow();suggest();extras();store();typing()})
 box.addEventListener('compositionstart',()=>{composing=true})
 box.addEventListener('compositionend',()=>{composing=false;suggest()})
 box.addEventListener('keydown',onKey);box.addEventListener('click',suggest);box.addEventListener('blur',()=>setTimeout(()=>{if(document.activeElement!==box)hush()},160))
 box.addEventListener('paste',e=>{
  const files=[...e.clipboardData.files]
  if(!files.length||(e.clipboardData.types.includes('text/plain')&&e.clipboardData.getData('text/plain').trim()))return
  e.preventDefault();attach(files.map(f=>/^image\.\w+$/.test(f.name)?new File([f],'截图 '+new Date().toLocaleString('zh-CN',{hour12:false}).replace(/[/:]/g,'-')+'.'+f.name.split('.').pop(),{type:f.type}):f))
 })
 $('#picker',el).onchange=e=>{attach([...e.target.files]);e.target.value=''}
}
function closedNote(){
 const m=meetingOf(ch),c=channel(ch)
 return html`<div class="closednote">${icon('lock',16)}<span>${c?.archived?'频道已归档，内容只读。':m?.status==='review'?'会议正在确认纪要，讨论已停止。':'会议已结束，讨论只读。'}</span>${m?html`<button type="button" class="btn small" data-act="meeting" data-id="${ch}">查看纪要</button>`:none}</div>`
}
function paint(){
 if(!el||!ch)return
 const off=readonly(ch)
 if(off){if(box||!el.drawn){box=null;draw(el,closedNote())}else draw(el,closedNote());return}
 if(!box){el.drawn=null;shell();show()}
 extras()
}
function show(){
 box.value=st.text;grow()
 const m=meetingOf(ch)
 box.placeholder=narrow()?(m?'在会场发言，':'说点什么，')+'@ 可以叫 AI':m?'在会场发言，@ 可以请同事或 AI':'发到 '+channel(ch).name+'，@ 可以叫人，也可以叫 AI'
 $('#whint',el).textContent=touch()?'':keep.get('enter','send')==='send'?'Enter 发送，Shift + Enter 换行':(mac()?'⌘':'Ctrl')+' + Enter 发送'
}
function grow(){box.style.height='auto';box.style.height=Math.min(box.scrollHeight,Math.max(120,innerHeight*.34))+'px'}
function extras(){
 if(!box)return
 const r=st.reply,e=st.editing,cite=st.citation&&file(st.citation)
 draw($('#context',el),html`${e?html`<div class="ctx edit">${icon('edit',15)}<span><b>编辑消息</b>${oneLine(e.text,70)}</span><button type="button" class="iconbtn tiny" data-act="ctxclear" data-id="edit" aria-label="取消编辑">${icon('close',15)}</button></div>`:none}${r?html`<div class="ctx">${icon('reply',15)}<span><b>回复 ${user(r.author).name}</b>${wordless(r)?attachment(r).name:oneLine(r.text,70)}</span><button type="button" class="iconbtn tiny" data-act="ctxclear" data-id="reply" aria-label="取消回复">${icon('close',15)}</button></div>`:none}${st.citation?html`<div class="ctx">${icon('file',15)}<span><b>引用资料</b>${cite?cite.name+' · 第 '+cite.version+' 版':'已移除'}</span><button type="button" class="iconbtn tiny" data-act="ctxclear" data-id="citation" aria-label="取消引用">${icon('close',15)}</button></div>`:none}`)
 draw($('#tray',el),st.files.length?html`<div class="traylist">${st.files.map(f=>html`<div class="tfile ${f.error?'bad':''}">${f.url?html`<img src="${f.url}" alt="">`:html`${fileMark({name:f.file.name})}`}<span class="grow"><b>${f.file.name}</b><small>${f.error||(f.busy?'上传中':bytes(f.file.size))}</small></span>${f.busy?html`<progress max="1" value="${f.pct||0}"></progress>`:html`<button type="button" class="iconbtn tiny" data-act="untray" data-id="${f.key}" aria-label="移除 ${f.file.name}">${icon('close',15)}</button>`}</div>`)}</div>`:none)
 const ais=seats(),mine=ais.filter(canPick),shut=called().filter(u=>!allowed(u)),s=scope()
 if(!canPlan())st.plan=false
 const w=workNow(),own=hands(),rest=ais.filter(b=>!own.includes(b)),names=l=>l.map(b=>b.name).join('、')
 // They are asked, whatever it says. Their owners give them work.
 const thinks=rest.length&&!meetingOf(ch)&&workIn(st.text,S.names?.pattern)&&names(rest)+' 只听 '+[...new Set(rest.map(b=>user(b.owner).name))].join('、')+' 派活，会给你思路，不替你做成品。'
 draw($('#calls',el),ais.length?html`<div class="aibar ${ais.length>1||thinks?'long':''}"><span class="aiwho">${ais.map(b=>avatar(b,24))}</span><span class="grow">${w?html`<b class="wtitle">${w.task?'让 '+names(own)+' 接着做':'派给 '+names(own)}<span>${w.title}</span></b>`:html`<b>请 ${names(ais)} ${ais.length>1?'一起看':'回答'}</b>`}<small>${w&&own.length>1&&!w.task?'各做一份。':none}${thinks||(w&&rest.length?'同时问问 '+names(rest)+'。':none)}${expect(ais)}</small></span>
  ${own.length&&!st.plan&&!meetingOf(ch)?html`<button type="button" class="chipbtn giver ${w?'on':''}" data-act="aswork" data-id="${w?0:1}" aria-pressed="${String(!!w)}" title="${w?'只是聊聊的话，点一下取消':'当作派活，会标出它在做什么'}">${icon('task',14)}派活</button>`:none}
  <span class="aiset">${mine.map(b=>modelChip(b,'chipbtn',mine.length>1?b.name+' ':''))}${st.plan?none:html`<button type="button" class="chipbtn" data-act="scope" aria-haspopup="menu">${icon('history',14)}${contexts[s][0]}${icon('down',13)}</button>`}${canPlan()?html`<button type="button" class="chipbtn ${st.plan?'on':''}" data-act="plan" aria-pressed="${String(st.plan)}" title="让 AI 提出子频道和分工，你确认后才会建立">${icon('grid',14)}拆分项目</button>`:none}</span></div>`:
  shut.length?html`<div class="aibar warn">${icon('info',16)}<span class="grow">${shut.map(u=>u.name).join('、')} 现在不接别人的请求，这里会当作普通文字发送。</span></div>`:none)
 const ready=st.text.trim()||st.files.length
 $('#send',el).classList.toggle('ready',!!ready);$('#wbox',el).classList.toggle('editing',!!e)
}

// ---- Suggestions
const commands=[['任务','task','建一个任务','newtask'],['投票','poll','发起投票','newpoll'],['文件','upload','选择要分享的文件','pickfile'],['云盘','drive','分享 Google Drive 链接','drive'],['会议','meeting','开一场会议','newmeeting'],['讨论','spark','让几位 AI 讨论一个问题','debate'],['搜索','search','搜索这个频道','search']]
function suggest(){
 if(composing||!box)return
 const at=box.selectionStart,before=box.value.slice(0,at),m=/(?:^|[^A-Za-z0-9_@])@([^\s@]{0,26})$/.exec(before),slash=/^[/、]([\u4e00-\u9fa5a-z]{0,6})$/.exec(box.value)
 if(slash&&!st.editing){
  const q=slash[1],rows=commands.filter(c=>c[0].startsWith(q)||c[3].includes(q))
  return offer(rows.map(c=>({row:html`<span class="cmdicon">${icon(c[1],17)}</span><span class="grow"><b>/${c[0]}</b><small>${c[2]}</small></span>`,pick(){st.text=box.value='';grow();extras();store();run(c[3],{channel:ch,parent:channel(ch)?.parent||ch})}})))
 }
 const hash=!m&&/(?:^|[^A-Za-z0-9_#&/])#([^\s#@]{0,20})$/.exec(before)
 if(hash){
  const q=hash[1].toLowerCase()
  return offer(S.channels.filter(c=>!c.archived&&(!q||c.name.toLowerCase().includes(q))).slice(0,8).map(c=>({row:html`<span class="cmdicon">${icon(meetingOf(c.id)?'meeting':c.parent?'hash':'folder',16)}</span><span class="grow"><b>${c.name}</b><small>${c.topic||'频道'}</small></span>`,pick:()=>put2('#'+c.name+' ',hash[1].length+1)})))
 }
 if(!m)return hush()
 const q=m[1].toLowerCase(),rank=u=>u.name.toLowerCase().startsWith(q)?0:1,hit=u=>!q||u.name.toLowerCase().includes(q)||(u.title||'').toLowerCase().includes(q)
 const pool=[...myBots(),...people().filter(u=>u.id!==S.me),...bots().filter(b=>b.owner!==S.me)].filter(hit).sort((a,b)=>rank(a)-rank(b))
 const rows=pool.slice(0,12).map(u=>person(u,m[1].length+1))
 if(people().length>2&&('所有人'.startsWith(q)||!q))rows.push({row:html`<span class="cmdicon">${icon('people',17)}</span><span class="grow"><b>所有人</b><small>提醒全部 ${people().length-1} 位成员</small></span>`,pick:()=>insertName('所有人',m[1].length+1)})
 offer(rows)
}
const person=(u,back=0)=>({row:html`${avatar(u,28,{dot:true})}<span class="grow"><b>${u.name}</b><small>${u.kind==='bot'?u.owner===S.me?'我的 AI · '+seatState(u):reachText(u,reachOf(u)):u.title||presence(u)}</small></span>`,pick:()=>insertName(u.name,back)})
function offer(rows,title=''){
 if(!rows.length)return hush()
 hush();list={rows,i:0,el:make(html`<div class="suggest" role="listbox" aria-label="${title||'建议'}">${title?html`<h4>${title}</h4>`:none}${rows.map((r,i)=>html`<button type="button" role="option" id="sg${i}" data-i="${i}" aria-selected="${String(i===0)}" tabindex="-1">${r.row}</button>`)}</div>`)}
 $('.composer',el).append(list.el)
 list.el.addEventListener('pointerdown',e=>e.preventDefault())
 list.el.addEventListener('click',e=>{const b=e.target.closest('[data-i]');if(b)pick(+b.dataset.i)})
 box.setAttribute('aria-expanded','true');box.setAttribute('aria-activedescendant','sg0')
}
export function hush(){list?.el.remove();list=null;box?.removeAttribute('aria-activedescendant');box?.setAttribute('aria-expanded','false')}
function move(d){const n=list.rows.length,b=$$('[data-i]',list.el);b[list.i].setAttribute('aria-selected','false');list.i=(list.i+d+n)%n;b[list.i].setAttribute('aria-selected','true');b[list.i].scrollIntoView({block:'nearest'});box.setAttribute('aria-activedescendant','sg'+list.i)}
function pick(i){const r=list.rows[i];hush();r.pick();box?.focus()}
const apart=()=>{const a=box.value[box.selectionStart-1];return a&&!/\s/.test(a)?' ':''}
function insertName(name,back){put2((back?'':apart())+'@'+name+' ',back)}
function put2(text,back=0){
 const a=Math.max(0,box.selectionStart-back),b=box.selectionEnd
 box.setRangeText(text,a,b,'end');st.text=box.value;grow();extras();store();box.focus()
}
function wrap(a,b=a,sample='文字'){
 const from=box.selectionStart,to=box.selectionEnd,text=box.value.slice(from,to)||sample
 box.setRangeText(a+text+b,from,to,'end');box.setSelectionRange(from+a.length,from+a.length+text.length);st.text=box.value;grow();extras();store();box.focus()
}
function lines(prefix){
 const from=box.value.lastIndexOf('\n',box.selectionStart-1)+1,to=box.selectionEnd,text=box.value.slice(from,to)||'内容'
 box.setRangeText(text.split('\n').map((l,i)=>(typeof prefix==='function'?prefix(i):prefix)+l).join('\n'),from,to,'end');st.text=box.value;grow();store();box.focus()
}

function onKey(e){
 if(e.isComposing||composing)return
 const mod=e.metaKey||e.ctrlKey
 if(list){
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();return move(e.key==='ArrowDown'?1:-1)}
  if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();return pick(list.i)}
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();return hush()}
 }
 if(mod&&!e.shiftKey&&!e.altKey&&['b','i','e'].includes(e.key.toLowerCase())){e.preventDefault();return wrap({b:'**',i:'*',e:'`'}[e.key.toLowerCase()])}
 if(e.key==='Escape'&&(st.editing||st.reply||st.citation)){e.preventDefault();return clear()}
 if(e.key==='ArrowUp'&&!box.value&&!st.files.length&&!st.reply){
  const m=F.items.findLast(m=>m.author===S.me&&!m.file&&!m.link&&!m.dispatch&&!F.polls[m.id]&&!['[已撤回]','[资料已移除]'].includes(m.text))
  if(m){e.preventDefault();composer.edit(m)}
  return
 }
 if(e.key!=='Enter'||e.shiftKey)return
 const direct=keep.get('enter','send')==='send'
 if(mod||(direct&&!touch())){e.preventDefault();return void send()}
 // Continue a list on the next line.
 const line=box.value.slice(box.value.lastIndexOf('\n',box.selectionStart-1)+1,box.selectionStart),m=/^(\s*)([-*]|\d+[.、])\s(.*)$/.exec(line)
 if(m&&m[3]){e.preventDefault();put2('\n'+m[1]+(/\d/.test(m[2])?(parseInt(m[2])+1)+m[2].slice(-1):m[2])+' ')}
}
let told=0
function typing(){if(!st.editing&&st.text.trim()&&Date.now()-told>3000){told=Date.now();api('typing',{channel:ch}).catch(()=>{})}}

// ---- Files
export function attach(files){
 if(!files.length||!st)return
 if(!box)return toast('这里是只读的，不能添加文件')
 if(st.editing)return toast('请先结束编辑')
 for(const f of files){
  if(st.files.length>=20){toast('一次最多 20 个文件');break}
  if(!f.size)toast('“'+f.name+'” 是空文件')
  else if(f.size>limit)toast('“'+f.name+'” 超过 16 MB，请改用云盘链接',{kind:'bad',time:5000})
  else st.files.push({key:String(++key),file:f,url:/^image\/(?:png|jpeg|gif|webp)$/.test(f.type)?URL.createObjectURL(f):null})
 }
 extras();if(!touch())box.focus()
}
const loose=f=>{if(f.url)URL.revokeObjectURL(f.url)}
async function sendFiles(home,state,body){
 let first=!!body
 for(const f of [...state.files]){
  f.busy=true;f.error='';f.pct=0;if(home===ch)extras()
  try{
   const with_=first&&body
   for(let n=0;f.id==null;n++)try{f.id=(await upload({channel:home,file:f.file,name:f.file.name,quiet:!!with_,progress:v=>{f.pct=v;const p=home===ch&&$$('#tray progress',el)[state.files.filter(x=>x.busy).indexOf(f)];if(p)p.value=v}})).id}
   // The host takes one upload at a time from each person.
   catch(e){if(e.status!==429||n>4)throw e;await new Promise(r=>setTimeout(r,1500+n*1500))}
   if(with_)await api('messages',{...body,file:f.id})
   first=false;state.files.splice(state.files.indexOf(f),1);loose(f)
   if(with_)done(home,state)
  }catch(e){f.busy=false;f.error=e.message;if(home===ch)extras();throw e}
 }
 if(home===ch)extras()
}
function done(home,state){state.text='';state.reply=state.editing=state.citation=state.work=null;state.plan=state.compact=false;keep.set(slot(home),null);if(home===ch&&box){box.value='';grow();extras();hush();$('#send',el).classList.remove('call')}}

// ---- Sending
let sending=false
async function send(){
 if(!box||sending)return
 const text=st.text.trim(),home=ch,state=st
 if(!text&&!st.files.length)return
 if(st.editing&&!text)return toast('内容不能为空，可以改用撤回')
 const mentions=targets(),w=workNow(),given=w?{work:w.title,...(w.task?{task:w.task}:{})}:{},body={channel:home,text,mentions,...given,scope:scope(),mode:st.plan&&canPlan()?'plan':'chat',...(st.citation?{citation:st.citation}:{}),...(st.reply?{reply:st.reply.id}:{})}
 sending=true;hush()
 try{
  if(state.editing){
   const m=state.editing
   await api('message',{action:'edit',id:m.id,text,...(m.review?{}:{scope:body.scope,mentions,mode:body.mode,...given})})
   done(home,state);state.text=keep.get(slot(home),'')||'';if(home===ch){box.value=state.text;grow();extras()}
   await refresh()
  }else if(state.files.length){await sendFiles(home,state,text?body:null);await refresh();bottomSoon()}
  else{
   const p={key:++key,channel:home,text},keepState={...state}
   F.pending=[...(F.pending||[]),p];done(home,state)
   if(!F.newer)paintFeed({snap:true})
   try{const r=await api('messages',body);p.sent=r.message?.id||1;await refresh();if(F.newer&&home===ch)run('latest')}
   catch(e){
    F.pending=F.pending.filter(x=>x!==p)
    // Give the words back unless something new was started meanwhile.
    if(!state.text)Object.assign(state,keepState),keep.set(slot(home),state.text)
    if(home===ch){box.value=state.text;grow();extras();paintFeed()}
    throw e
   }
  }
 }catch(e){fault(e)}
 finally{sending=false;if(home===ch&&box&&!touch())box.focus()}
}
const bottomSoon=()=>paintFeed({snap:true})
function clear(){const was=st.editing;st.reply=st.editing=st.citation=st.work=null;if(was){st.text=keep.get(slot(ch),'')||'';box.value=st.text;grow()}extras()}
// The channel being written in, or the last one read when none is open yet.
const target=()=>ch||(channel(keep.get('last.'+S.me))?keep.get('last.'+S.me):'general')
async function here(){
 if(route.view!=='chat'||!route.id){go('chat/'+target());for(let i=0;i<40&&!box;i++)await new Promise(r=>setTimeout(r,50))}
 if(!box)throw Error('这里是只读的，不能发言')
}

export const composer={
 mount(node){el=node;el.drawn=null;box=null},
 open(id){
  if(ch===id&&box){hush();return paint()}
  if(st)keepDraft();hush()
  ch=id;st=states.get(id);if(!st){st=fresh();st.text=keep.get(slot(id),'')||'';states.set(id,st)}
  if(box&&!readonly(id))show()
  paint();if(box&&!touch())box.focus({preventScroll:true})
 },
 paint,attach,
 focus(){box?.focus()},
 current:()=>ch,
 async reply(m){
  if(readonly(m.channel))return
  if(m.channel!==ch||route.view!=='chat'){go('chat/'+m.channel);await new Promise(r=>setTimeout(r,80))}
  if(st.editing)clear()
  st.reply=m
  const b=user(m.author)
  if(b.kind==='bot'&&b.active&&allowed(b)&&!called().includes(b)){st.text='@'+b.name+' '+st.text;box.value=st.text;grow()}
  extras();box.focus();box.setSelectionRange(box.value.length,box.value.length)
 },
 edit(m){
  if(!box||m.channel!==ch)return
  keepDraft();st.reply=st.citation=null;st.editing=m;st.text=m.text;box.value=m.text
  st.plan=S.jobs.some(j=>j.source===m.id&&j.mode==='plan'&&j.status!=='cancelled')
  // It keeps what it was, work or only talk, until the person says otherwise.
  st.work=!!m.works?.length||(workIn(m.text,S.names?.pattern)?false:null)
  grow();extras();box.focus();box.setSelectionRange(m.text.length,m.text.length)
 },
 async cite(id){
  await here();if(st.editing)throw Error('请先结束编辑')
  st.citation=+id;extras();box.focus()
 },
 async call(uid){
  await here();const u=user(uid)
  if(!allowed(u))throw Error(user(u.owner).name+' 的 AI 现在不接别人的请求')
  if(!called().includes(u)){st.text=(st.text&&!/\s$/.test(st.text)?st.text+' ':st.text)+'@'+u.name+' ';box.value=st.text;grow()}
  extras();box.focus();box.setSelectionRange(box.value.length,box.value.length)
 },
 // Fill in a question the person can still change before sending. `nudge` points
 // at the button that sends it.
 async prefill(text,{reply=null,work=null,to='',nudge=false}={}){
  if(to&&channel(to)&&!readonly(to)){
   const there=()=>route.view==='chat'&&ch===to&&box?.isConnected
   if(!there()){go('chat/'+to);for(let i=0;i<60&&!there();i++)await new Promise(r=>setTimeout(r,50))}
  }
  await here()
  if(st.text.trim()&&!await ask({title:'替换正在写的内容',text:'输入框里还有没发出的文字，要换成新的提问吗？',yes:'替换'}))return
  if(st.editing)clear()
  st.reply=reply;st.work=work;st.text=text;box.value=text;grow();extras();store();box.focus();box.setSelectionRange(text.length,text.length)
  if(nudge){const b=$('#send',el);b.classList.add('call');setTimeout(()=>b.classList.remove('call'),6000)}
 }
}
export function newPoll(home=target()){
 const h=dialog({title:'发起投票',submit:'发布投票',body:html`<label class="field"><span>问题</span><input name="question" maxlength="300" required autofocus autocomplete="off" placeholder="例如 下次例会定在哪天？"></label>
  <div class="field"><span>选项</span><div id="opts"></div><button type="button" class="linkbtn" id="addopt">${icon('plus',15)}添加选项</button></div>
  <div class="checks"><label><input type="checkbox" name="multi">可以多选</label><label><input type="checkbox" name="hidden">匿名投票</label></div>
  ${choose({label:'截止时间',name:'closes',value:'0',list:[['0','不设截止'],['1','1 小时后'],['24','1 天后'],['72','3 天后'],['168','1 周后']]})}`,
  async onsubmit(d){
   const options=$$('#opts input',h.el).map(i=>i.value.trim()).filter(Boolean)
   if(options.length<2)throw Error('至少填写两个选项')
   if(new Set(options).size<options.length)throw Error('选项不能重复')
   await api('polls',{channel:home,question:d.question.trim(),options,multi:!!d.multi,hidden:!!d.hidden,closes:+d.closes?Date.now()+d.closes*3600_000:null})
   if(route.view!=='chat'||ch!==home)go('chat/'+home);await refresh();paintFeed({snap:true})
  }})
 const box2=$('#opts',h.el),add=()=>{
  if(box2.childElementCount>=10)return toast('最多 10 个选项')
  const row=make(html`<div class="optrow"><input maxlength="100" placeholder="选项 ${box2.childElementCount+1}" aria-label="选项 ${box2.childElementCount+1}" autocomplete="off"><button type="button" class="iconbtn tiny" aria-label="删除选项">${icon('close',15)}</button></div>`)
  $('button',row).onclick=()=>{if(box2.childElementCount>2)row.remove()}
  $('input',row).onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();if(row===box2.lastElementChild)add();row.nextElementSibling&&$('input',row.nextElementSibling).focus()}}
  box2.append(row)
 }
 add();add();$('#addopt',h.el).onclick=()=>{add();$('input',box2.lastElementChild).focus()}
}

// Several AIs on one question. They answer on their own first, then each other.
function debate(){
 const list=helpers().filter(b=>b.paired)
 if(list.length<2)return toast('至少要有两位能找的 AI。先接入一个，或者等同事带 AI 进来',{time:5000})
 const h=dialog({title:'让几位 AI 讨论',submit:'放进输入框',body:html`<p class="lead">它们先各自回答，再点名追问对方。你随时可以插话。</p><div class="picklist checklist">${list.slice(0,12).map((b,i)=>html`<label class="person"><input type="checkbox" name="who" value="${b.id}" ${flag('checked',i<2)}>${avatar(b,36)}<span class="grow"><b>${b.name}</b><small>${reachText(b,reachOf(b))}</small></span><i class="tick box">${icon('check',13)}</i></label>`)}</div>${area({label:'讨论什么',name:'topic',rows:3,max:600,required:true,focus:true,placeholder:'例如 新品先在线上卖，还是先进门店？'})}`,
  async onsubmit({topic}){
   const who=$$('[name=who]:checked',h.el).map(i=>user(i.value))
   if(who.length<2||who.length>3)throw Error('请选两到三位')
   await composer.prefill(who.map(b=>'@'+b.name).join(' ')+' 一起讨论：'+topic.trim()+'\n\n先各自给出看法和依据，再点名指出对方最该补充的一点。有共识就直接写结论。',{work:false})
  }})
}
act({
 send:()=>send(),debate:()=>debate(),newpoll:({channel:c})=>newPoll(c||target()),
 pickfile(){if(!box)return toast('这里是只读的，不能添加文件');$('#picker',el).click()},
 untray({id}){
  const i=st.files.findIndex(f=>f.key===id);if(i<0)return
  const f=st.files.splice(i,1)[0];loose(f);extras()
  // It reached the room but its message did not.
  if(f.id!=null)api('remove',{type:'file',id:f.id}).then(refresh).catch(()=>{})
 },
 ctxclear({id}){if(id==='edit')clear();else{st[id]=null;extras();box.focus()}},
 emoji(_,b){emojiPop(b,e=>put2(e),{full:true})},
 mention(){box.focus();put2(apart()+'@');suggest()},
 askai(){
  const all=helpers().filter(b=>b.paired)
  if(!all.length)return run('addbot',{why:'群里还没有能问的 AI。先接入一位，就能在这里问它了。'})
  box.focus();offer(all.slice(0,12).map(u=>person(u)),'选一位，再写下想问的')
 },
 scope(_,b){
  const base=meetingOf(ch)?'room':st.reply?'thread':null,now=scope()
  menu(b,[...(base?[[base==='room'?'chat':'thread',contexts[base][0],()=>{st.compact=false;extras()},{hint:contexts[base][1],on:now===base}]]:[]),['file',contexts.single[0],()=>{st.compact=true;extras()},{hint:contexts.single[1],on:now==='single'}]],{place:'top',align:'end',title:'AI 能看到什么'})
 },
 plan(){st.plan=!st.plan;extras();box.focus()},
 aswork({id}){st.work=id==='1';extras();box.focus()},
 format(_,b){menu(b,[['edit','加粗',()=>wrap('**'),{hint:(mac()?'⌘':'Ctrl')+' + B'}],['edit','斜体',()=>wrap('*'),{hint:(mac()?'⌘':'Ctrl')+' + I'}],['code','行内代码',()=>wrap('`','`','code'),{hint:(mac()?'⌘':'Ctrl')+' + E'}],['code','代码块',()=>wrap('```\n','\n```','code')],'-',['list','无序列表',()=>lines('- ')],['list','有序列表',()=>lines(i=>i+1+'. ')],['check','清单',()=>lines('- [ ] ')],['reply','引用',()=>lines('> ')]],{place:'top',title:'文字格式'})},
 plus(_,b){
  const c=channel(ch),m=meetingOf(ch)
  menu(b,[['upload','上传文件或图片',()=>run('pickfile'),{hint:touch()?'单个不超过 16 MB':'单个不超过 16 MB，也可以拖进来或粘贴'}],['drive','Google Drive 链接',()=>run('drive',{channel:ch})],['file','引用一份资料',()=>run('citepick'),{hint:'让讨论对准某个版本'}],'-',['poll','发起投票',()=>newPoll()],!m&&['task','创建任务',()=>run('newtask',{channel:ch})],!m&&['meeting','发起会议',()=>run('newmeeting',{parent:c.parent||c.id})],['spark','让几位 AI 讨论',()=>run('debate'),{hint:'先各说各的，再互相挑问题'}]],{place:'top',title:'添加内容'})
 }
})
