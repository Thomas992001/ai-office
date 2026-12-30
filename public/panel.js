// The column beside a conversation: channel details, or one thread.
import {$,html,tr,none,put,draw,when,copy,touch} from './util.js'
import {marks} from './lang.js'
import {icon} from './icons.js'
import {oneLine} from './markdown.js'
import {S,F,T,api,user,channel,people,bots,helpers,reachOf,admin,meetingOf,readonly,refresh,openThread,setRead,library,signers} from './store.js'
import {act,run,toast,good,dialog,ask,menu,fault,field,choose} from './ui.js'
import {avatar,person,fileCard,taskRow,wordless,attachment,order,ownerLine,moodOf} from './parts.js'
import {reachText} from './asks.js'
import {canPick,modelChip} from './models.js'
import {message,hold} from './chat.js'
import './composer.js'
import {go,route} from './router.js'

let el,mode='',pins={channel:'',mark:'',list:[]},busy=false
const folder=c=>c.parent?[c.id]:[c.id,...S.channels.filter(x=>x.parent===c.id).map(x=>x.id)]
const canChange=c=>(admin()||c.creator===S.me)&&!meetingOf(c.id)

async function loadPins(id){
 const mark=id+':'+F.items.filter(m=>m.pinned).map(m=>m.id).join()
 if(pins.mark===mark||busy)return
 busy=true
 try{const {messages}=await api('messages?pinned=1&channel='+id+'&limit=50');pins={channel:id,mark,list:messages.reverse()};paintPanel()}catch{}finally{busy=false}
}
const section=(title,n,body,more=none)=>html`<section><header><h3>${title}${n!=null?html` <small>${n}</small>`:none}</h3>${more}</header>${body}</section>`
function details(c){
 const r=S.reads[c.id]||{},m=meetingOf(c.id),ids=folder(c),here=people().sort((a,b)=>(b.online||b.id===S.me?1:0)-(a.online||a.id===S.me?1:0))
 const todo=S.tasks.filter(t=>t.status!=='done'&&(m?m.items.some(i=>i.task===t.id):ids.includes(t.channel))).sort(order),files=library().filter(f=>f.channel===c.id)
 const list=pins.channel===c.id?pins.list:[]
 return html`<header class="phead"><h2>${m?tr`会议详情`:tr`频道详情`}</h2><button type="button" class="iconbtn" data-act="closepanel" aria-label="${tr`关闭`}">${icon('close',19)}</button></header>
 <div class="pbody"><div class="about"><h3>${c.name}</h3><p>${m?.topic||c.topic||tr`还没有简介`}</p>${c.creator&&!m?html`<small>${tr`由 ${user(c.creator).name} 创建`}</small>`:none}</div>
 <div class="quick"><button type="button" data-act="star" data-id="${c.id}" aria-pressed="${String(!!r.starred)}" class="${r.starred?'on':''}">${icon('star',18)}${r.starred?tr`已收藏{#star}`:tr`收藏{#star}`}</button><button type="button" data-act="mutech" data-id="${c.id}" aria-pressed="${String(!!r.muted)}" class="${r.muted?'on':''}">${icon(r.muted?'mute':'bell',18)}${r.muted?tr`已静音`:tr`静音`}</button><button type="button" data-act="search" data-channel="${c.id}">${icon('search',18)}${tr`搜索`}</button><button type="button" data-act="chmenu" data-id="${c.id}">${icon('more',18)}${tr`更多`}</button></div>
 ${m&&m.status!=='active'?section(tr`签核`,m.confirmed.length+' / '+signers(m).length,html`<div class="signs">${signers(m).map(id=>html`<span class="${m.confirmed.includes(id)?'ok':''}">${m.confirmed.includes(id)?icon('check',14):none}${user(id).name}</span>`)}</div>`,html`<button type="button" class="linkbtn" data-act="meeting" data-id="${c.id}">${tr`打开纪要`}</button>`):none}
 ${section(tr`置顶{#list}`,list.length||null,list.length?html`${list.slice(0,6).map(x=>html`<button type="button" class="pinrow" data-act="jump" data-id="${x.id}"><b>${user(x.author).name}<time>${when(x.created)}</time></b><span>${wordless(x)?attachment(x).name:oneLine(x.text,110)}</span></button>`)}`:html`<p class="hintline">${tr`把重要消息置顶，所有人都能在这里找到。`}</p>`)}
 ${section(tr`任务`,todo.length||null,html`${todo.slice(0,5).map(t=>taskRow(t,t.channel===c.id?'':channel(t.channel).name))}${todo.length>5?html`<button type="button" class="linkbtn" data-act="tasksin" data-id="${c.id}">${tr`查看全部 ${todo.length} 项`}</button>`:none}${!todo.length?html`<p class="hintline">${tr`没有进行中的任务。`}</p>`:none}`,m||c.archived?none:html`<button type="button" class="iconbtn tiny" data-act="newtask" data-channel="${c.id}" aria-label="${tr`新建任务`}">${icon('plus',17)}</button>`)}
 ${section(tr`资料`,files.length||null,html`${files.slice(0,5).map(f=>fileCard(f))}${files.length>5?html`<button type="button" class="linkbtn" data-act="filesin" data-id="${c.id}">${tr`查看全部 ${files.length} 份`}</button>`:none}${!files.length?html`<p class="hintline">${tr`共享的文件会按版本保存在这里。`}</p>`:none}`,readonly(c.id)?none:html`<button type="button" class="iconbtn tiny" data-act="pickfile" aria-label="${tr`上传文件`}">${icon('plus',17)}</button>`)}
 ${section(tr`成员`,here.length,html`${here.slice(0,8).map(u=>person(u,{size:32}))}${bots().slice(0,8).map(b=>{const [text,cls]=moodOf(b);return person(b,{size:32,sub:b.owner===S.me?tr`我的 AI`:ownerLine(b),extra:html`<span class="st ${cls}">${text}</span>`})})}${here.length>8||bots().length>8?html`<a class="linkbtn" href="#/people">${tr`查看全部`}</a>`:none}<p class="hintline">${tr`所有成员和已接入的 AI 都能看到这个频道。`}</p>`)}</div>`
}
function threadBox(){
 const items=T.items,root=items[0]
 if(!root)return html`<header class="phead"><h2>${tr`讨论串`}</h2><button type="button" class="iconbtn" data-act="closepanel" aria-label="${tr`关闭`}">${icon('close',19)}</button></header><div class="pbody"><div class="skeleton page"><i></i><i></i><i></i></div></div>`
 const opt=(m,i)=>({prev:i>1?items[i-1]:null,items,polls:T.polls,thread:true})
 return html`<header class="phead"><h2>${tr`讨论串`}<small>${tr`${items.length-1} 条回复`}</small></h2><button type="button" class="iconbtn" data-act="closepanel" aria-label="${tr`关闭`}">${icon('close',19)}</button></header>
 <div class="pbody thread" id="threadlist">${message(root,opt(root,0))}${items.length>1?html`<div class="count"><span>${tr`${items.length-1} 条回复`}</span></div>`:none}${items.slice(1).map((m,i)=>message(m,opt(m,i+1)))}</div>`
}
function threadFoot(){
 return html`<form class="threadbox"><textarea rows="1" maxlength="24000" placeholder="${tr`回复这串讨论`}" aria-label="${tr`回复这串讨论`}"></textarea><div class="tmodel"></div><div class="wtools">${helpers().length?html`<button type="button" class="chipbtn" data-call aria-haspopup="menu">${icon('at',15)}${tr`请 AI 看看`}</button>`:none}<span class="grow"></span><button type="submit" class="sendbtn" aria-label="${tr`发送回复`}">${icon('send',18)}</button></div></form>`
}
const words=new Map()
function mountThread(){
 put(el,html`<div class="pmain" id="pmain"></div><div id="pfoot"></div>`)
 if(readonly(route.id))return
 put($('#pfoot',el),threadFoot())
 const form=$('.threadbox',el),box=$('textarea',form),root=route.root,size=()=>{
  box.style.height='auto';box.style.height=Math.min(box.scrollHeight,180)+'px';$('.sendbtn',form).classList.toggle('ready',!!box.value.trim())
  const said=new Set(S.names?[...box.value.matchAll(S.names.pattern)].map(x=>x[1]):[]),mine=bots().filter(b=>said.has(b.name)&&canPick(b))
  draw($('.tmodel',form),mine.length?html`${mine.map(b=>modelChip(b,'chipbtn',b.name+' '))}`:none)
 }
 box.value=words.get(root)||'';size()
 box.oninput=()=>{words.set(root,box.value);size()}
 box.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!touch()){e.preventDefault();form.requestSubmit()}}
 const call=name=>{box.value=(box.value+(box.value&&!/\s$/.test(box.value)?' ':'')+'@'+name+' ');box.oninput();box.focus()}
 form.onclick=e=>{const b=e.target.closest('[data-call]');if(b)menu(b,helpers().map(x=>[avatar(x,24),x.name,()=>call(x.name),{hint:reachText(x,reachOf(x))}]),{place:'top',title:tr`请 AI 看看`})}
 form.onsubmit=async e=>{
  e.preventDefault();const text=box.value.trim(),last=T.items.findLast(m=>!['[已撤回]','[资料已移除]'].includes(m.text))
  if(!text||!last||form.busy)return
  form.busy=true
  try{
   const names=S.names?[...text.matchAll(S.names.pattern)].map(x=>x[1]):[],all=marks.all.some(w=>names.includes(w))
   const ids=S.users.filter(u=>u.active&&u.id!=='system'&&(names.includes(u.name)||all&&u.kind==='human'&&u.id!==S.me)&&(u.kind!=='bot'||reachOf(u).how!=='closed')).map(u=>u.id)
   await api('messages',{channel:T.items[0].channel,text,reply:last.id,mentions:ids,scope:ids.some(id=>user(id).kind==='bot')?'thread':'single',mode:'chat'})
   box.value='';words.delete(root);size();await refresh();const l=$('#threadlist');if(l)l.scrollTop=l.scrollHeight
  }catch(x){fault(x)}finally{form.busy=false;if(!touch())box.focus()}
 }
}
export function mountPanel(node){el=node;mode='';hold(el)}
export async function openPanel(){
 if(!el)return
 const next=route.view==='chat'&&route.panel?route.panel+(route.panel==='thread'?route.root:''):''
 el.hidden=!next;document.body.classList.toggle('haspanel',!!next)
 if(next!==mode){
  mode=next;el.drawn=null;put(el,none)
  if(route.panel==='thread'){
   mountThread();T.root=0;T.items=[];paintPanel()
   try{await openThread(route.root)}catch(e){toast(tr`这串讨论已经不在了`);return go('chat/'+route.id,{replace:true})}
   if(T.items[0]&&T.items[0].channel!==route.id)return go('chat/'+T.items[0].channel+'/t/'+T.root,{replace:true})
   paintPanel();const l=$('#threadlist');if(l)l.scrollTop=l.scrollHeight
  }else{if(route.root===0)openThread(0);put(el,html`<div class="pmain" id="pmain"></div>`)}
 }
 paintPanel()
}
export function paintPanel(){
 if(!el||el.hidden)return
 const c=channel(route.id),main=$('#pmain',el);if(!c||!main)return
 const list=$('.pbody',main),top=list?.scrollTop,end=list&&list.scrollHeight-list.scrollTop-list.clientHeight<40
 if(draw(main,route.panel==='thread'?threadBox():details(c))){const now=$('.pbody',main);if(now&&top!=null)now.scrollTop=route.panel==='thread'&&end?now.scrollHeight:top}
 if(route.panel==='details')loadPins(c.id)
}

// ---- Channels
export function editChannel(c){
 dialog({title:tr`编辑频道`,submit:tr`保存`,body:html`${field({label:tr`频道名称`,name:'name',value:c.name,max:26})}${field({label:tr`简介`,name:'topic',value:c.topic,max:140,required:false,placeholder:tr`这个频道讨论什么？`})}`,
  async onsubmit(d){await api('channel',{id:c.id,action:'edit',name:d.name,topic:d.topic});await refresh();good(tr`频道已更新`)}})
}
export function newChannel(parent=''){
 const list=S.channels.filter(c=>!c.parent&&!c.archived)
 if(!admin()&&!list.length)return toast(tr`请先由群主建立项目频道`)
 dialog({title:parent?tr`新建子频道`:tr`新建频道`,submit:tr`创建频道`,body:html`${field({label:tr`名称`,name:'name',max:26,placeholder:parent?tr`例如 第二轮测试`:tr`例如 春季活动`,focus:true})}
  ${choose({label:tr`放在哪个项目下`,name:'parent',value:parent||(admin()?'':list[0].id),list:[...(admin()?[['',tr`作为新的项目频道`]]:[]),...list.map(c=>[c.id,c.name])]})}
  ${field({label:tr`简介`,name:'topic',max:140,required:false,placeholder:tr`可以不填`})}<p class="hintline">${tr`全体成员都能看到并参与。`}</p>`,
  async onsubmit(d){const r=await api('channel',d);await refresh();go('chat/'+r.id)}})
}
act({
 closepanel(){const base='chat/'+route.id;if(route.panel==='details')import('./app.js').then(a=>a.togglePanel(false));else go(base)},
 star:async({id})=>setRead({channel:id,starred:!S.reads[id]?.starred}),
 mutech:async({id})=>{const on=!S.reads[id]?.muted;await setRead({channel:id,muted:on});good(on?tr`已静音，只有提到你时才提醒`:tr`已恢复提醒`)},
 newchannel:({parent})=>newChannel(parent||''),
 tasksin({id}){run('taskscope',{id})},filesin({id}){run('filescope',{id})},
 exportchat({id}){location.href='/api/export?channel='+id+'&east='+-new Date().getTimezoneOffset()},
 chmenu({id},b){
  const c=channel(id),mine=canChange(c),r=S.reads[id]||{}
  menu(b,[
   ['check',tr`全部标为已读`,async()=>{if(c.last)await setRead({channel:id,id:c.last})}],
   ['star',r.starred?tr`取消收藏{#star}`:tr`收藏频道`,()=>run('star',{id})],[r.muted?'bell':'mute',r.muted?tr`恢复提醒`:tr`静音`,()=>run('mutech',{id})],
   ['link',tr`复制频道链接`,async()=>{if(await copy(location.origin+'/#/chat/'+id))good(tr`链接已复制，仅群成员可打开`)}],
   ['download',tr`导出聊天记录`,()=>run('exportchat',{id}),{hint:tr`Markdown 文件`}],
   !c.parent&&!c.archived&&!meetingOf(id)&&['plus',tr`新建子频道`,()=>newChannel(id)],
   mine&&!c.archived&&'-',mine&&!c.archived&&['edit',tr`编辑频道`,()=>editChannel(c)],
   mine&&!c.archived&&id!=='general'&&['archive',tr`归档频道`,()=>run('archive',{id}),{danger:true}],
   mine&&c.archived&&['archive',tr`恢复频道`,()=>run('restore',{id})]
  ],{align:'end',title:c.name})
 },
 async archive({id}){
  const c=channel(id),n=S.channels.filter(x=>x.parent===id&&!x.archived).length
  if(!await ask({title:tr`归档 ${c.name}`,text:n?tr`归档后内容保留，所有人都只能查看。下面的 ${n} 个子频道也会一起归档。之后可以随时恢复。`:tr`归档后内容保留，所有人都只能查看。之后可以随时恢复。`,yes:tr`归档`}))return
  await api('channel',{id,action:'archive'});await refresh();good(tr`频道已归档`)
 },
 async restore({id}){await api('channel',{id,action:'restore'});await refresh();good(tr`频道已恢复`)}
})
