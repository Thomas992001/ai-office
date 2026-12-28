// Start, sign in, the frame around every view, and what happens in between.
import {$,$$,html,tr,none,put,draw,keep,when,narrow,touch,count} from './util.js'
import {lang,languages} from './lang.js'
import {icon} from './icons.js'
import {mascot,faces} from './art.js'
import {oneLine} from './markdown.js'
import {S,on,api,enter,refresh,nudge,connect,disconnect,awake,user,channel,myBots,bots,admin,meetingOf,inboxCount,unreadTotal,asksForMe,mood} from './store.js'
import {act,run,toast,good,ask,menu,secretField,field,apart,fault,closePop} from './ui.js'
import {avatar,badge,moodOf,doingOf,seatState} from './parts.js'
import {askTitle} from './asks.js'
import {mountToday,paintToday} from './today.js'
import {mountChat,openChat,paintChat,seenNow} from './chat.js'
import {composer,attach,draftText} from './composer.js'
import {mountOwn,openOwn,paintOwn,ownSide,ownSeen,focusOwn,takeFiles} from './own.js'
import {mountPanel,openPanel,paintPanel} from './panel.js'
import {mountTasks,paintTasks,openTask} from './board.js'
import {mountFiles,paintFiles,mountPeople,paintPeople,openPerson,openFile,shareFiles} from './pages.js'
import {mountMeetings,paintMeetings,openMeeting} from './meetings.js'
import {mountSettings,paintSettings} from './settings.js'
import {syncVoice} from './voice.js'
import {openPalette} from './palette.js'
import {pushSync,tidy,onTap,clearWorkers} from './push.js'
import {tip,paintTips,welcome} from './guide.js'
import {go,route,read,follow} from './router.js'

const root=$('#app')
const others=Object.entries(languages).filter(([k])=>k!==lang)
let shown='',newer=false,arrived=false

// ---- Frame: a light grey-blue desk with one white sheet on it
const nav=[['inbox','sun',tr`今天`],['chat','chat',tr`讨论`],['own','bot',tr`私聊`],['tasks','task',tr`任务`],['meetings','meeting',tr`会议`],['files','folder',tr`文件`],['people','people',tr`成员`]]
const current=on_=>on_?html`aria-current="page"`:none
function frame(){
 put(root,html`<div class="shell"><aside class="side" id="side" aria-label="${tr`导航`}"></aside><div class="sheet"><main id="main" tabindex="-1"></main><aside class="panel" id="panel" aria-label="${tr`详情`}" hidden></aside></div><nav class="tabbar" id="tabbar" aria-label="${tr`主导航`}"></nav></div><div id="bars"></div><div class="dropveil" id="dropveil" hidden><div>${icon('upload',34)}<strong></strong><p></p></div></div>${faces()}`)
 mountPanel($('#panel'))
}
// Phones carry the five places one needs most at the bottom.
function paintTabs(){
 const n=inboxCount(),u=unreadTotal()
 draw($('#tabbar'),html`${[...nav.slice(0,4),['settings','person',tr`我的`]].map(([v,i,t])=>{const here=route.view===v||(v==='settings'&&['files','meetings','people'].includes(route.view));return html`<button type="button" class="${here?'on':''}" data-act="view" data-id="${v}" ${current(here)}><span class="ri">${icon(i,23)}${v==='inbox'?badge(n,'hot'):v==='chat'?badge(u):v==='own'?badge(S.own.fresh):none}</span><span>${t}</span></button>`})}`)
}
const folded=new Set(keep.get('folded',[]))
const live=html`<span class="onair" title="${tr`会议进行中`}"><i></i><i></i><i></i></span>`
function channelRow(c,{path=false}={}){
 const r=S.reads[c.id]||{},m=meetingOf(c.id),p=S.previews[c.id],draft=c.id!==route.id&&draftText(c.id).trim(),here=route.view==='chat'&&route.id===c.id,n=r.muted?0:r.unread,phone=narrow()
 const line=draft?html`<em>${tr`草稿`}</em> ${oneLine(draft,40)}`:p?html`${p.author===S.me?tr`我：${oneLine(p.text,46)}`:tr`${user(p.author).name}：${oneLine(p.text,46)}`}`:c.topic
 return html`<button type="button" class="chan ${here?'on':''} ${n?'fresh':''} ${r.muted?'muted':''} ${c.parent&&!path?'child':''} ${c.archived?'old':''}" data-act="open" data-id="${c.id}" ${current(here)}><span class="cicon">${icon(c.archived?'archive':m?'meeting':'hash',phone?20:16)}</span><span class="grow"><span class="cname">${path&&c.parent?html`<small>${channel(c.parent)?.name} /</small> `:none}${c.name}</span>${phone?html`<span class="cline">${line}</span>`:none}</span>${phone?html`<time>${p?when(p.created):''}</time>`:none}${m?.status==='active'?live:none}${draft?html`<i class="pen" title="${tr`有草稿`}">${icon('edit',14)}</i>`:none}${r.muted?html`<i class="pen" title="${tr`已静音`}">${icon('mute',14)}</i>`:none}${r.direct?html`<b class="n you" title="${tr`${r.direct} 条提到你`}">${count(r.direct)}</b>`:n?phone?badge(n):html`<i class="dot" title="${tr`${n} 条未读`}"></i>`:none}</button>`
}
function paintSide(){
 const side=$('#side'),box=$('.scroll',side),top=box?.scrollTop||0,phone=narrow(),star=S.channels.filter(c=>S.reads[c.id]?.starred&&!c.archived),open=S.channels.filter(c=>!c.archived),old=S.channels.filter(c=>c.archived),q=keep.get('unreadOnly',false)
 const visible=c=>!q||S.reads[c.id]?.unread||route.id===c.id||meetingOf(c.id)?.status==='active'
 const tree=open.filter(c=>!c.parent).map(c=>{
  const all=open.filter(x=>x.parent===c.id),kids=all.filter(x=>{const m=meetingOf(x.id);return visible(x)&&(!m||m.status!=='done'||route.id===x.id)}).sort((a,b)=>(meetingOf(b.id)?.status==='active'?1:0)-(meetingOf(a.id)?.status==='active'?1:0)),shut=folded.has(c.id),done=all.filter(x=>meetingOf(x.id)?.status==='done').length
  if(!visible(c)&&!kids.length)return none
  return html`<div class="tree"><div class="rootrow">${channelRow(c)}${all.length?html`<button type="button" class="iconbtn tiny fold ${shut?'shut':''}" data-act="fold" data-id="${c.id}" aria-label="${shut?tr`展开子频道`:tr`收起子频道`}" aria-expanded="${String(!shut)}">${icon('down',14)}</button>`:none}<button type="button" class="iconbtn tiny add" data-act="newchannel" data-parent="${c.id}" aria-label="${tr`在 ${c.name} 下新建子频道`}" title="${tr`新建子频道`}">${icon('plus',15)}</button></div>${(shut?kids.filter(x=>S.reads[x.id]?.unread||route.id===x.id):kids).map(x=>channelRow(x))}${!shut&&done&&!q?html`<button type="button" class="pastmeet" data-act="view" data-id="meetings">${tr`${done} 场已结束的会议`}</button>`:none}</div>`
 })
 const seats=[...myBots(),...bots().filter(b=>b.owner!==S.me)],me=user(S.me),n=inboxCount(),own=route.view==='own',u=unreadTotal()
 // Two rooms, two lists: channels for everybody, or the talks with AIs.
 const list=own?ownSide(phone):html`${star.length?html`<h2>${tr`收藏{#starred}`}</h2>${star.map(c=>channelRow(c,{path:true}))}`:none}<h2><span class="grow">${tr`频道`}${q?html` <small>${tr`只看未读`}</small>`:none}</span>${phone?none:html`<button type="button" class="iconbtn tiny ${q?'on':''}" data-act="unreadonly" aria-pressed="${String(q)}" title="${q?tr`显示全部频道`:tr`只看未读`}" aria-label="${tr`只看未读`}">${icon('filter',16)}</button><button type="button" class="iconbtn tiny" data-act="newchannel" title="${tr`新建频道`}" aria-label="${tr`新建频道`}">${icon('plus',16)}</button>`}</h2>${tree}${old.length&&!q?html`<details class="archived"><summary>${tr`已归档 ${old.length}`}</summary>${old.map(c=>channelRow(c,{path:true}))}</details>`:none}
  <h2><span class="grow">${tr`AI 同事`}</span><button type="button" class="iconbtn tiny" data-act="addbot" aria-label="${tr`接入我的 AI`}" title="${tr`接入我的 AI`}">${icon('plus',16)}</button></h2>${seats.map(b=>{const [text,cls]=moodOf(b),t=mood(b)==='busy'&&doingOf(b),now=t?tr`在做「${t.title}」`:seatState(b);return html`<button type="button" class="airow" data-act="who" data-id="${b.id}" title="${b.owner===S.me?tr`我的 AI，${now}`:tr`${user(b.owner).name} 的 AI，${now}`}">${avatar(b,24)}<span class="grow"><b>${b.name}</b>${t?html`<small>${t.title}</small>`:b.owner===S.me?none:html`<small>${user(b.owner).name}</small>`}</span><span class="st ${cls}">${text}</span></button>`})}${!seats.length?html`<button type="button" class="pastmeet" data-act="addbot">${tr`把你的 AI 也带进来`}</button>`:none}`
 const head=phone?html`<header><h1>${own?tr`私聊`:tr`讨论`}</h1><span class="grow"></span><button type="button" class="iconbtn" data-act="search" aria-label="${tr`搜索`}">${icon('search',21)}</button><button type="button" class="iconbtn" data-act="${own?'ownnew':'sideplus'}" aria-label="${own?tr`新话题`:tr`新建`}">${icon('plus',22)}</button></header>`:
  html`<header><a class="logo" href="#/inbox">${mascot('head',30)}<b>${tr`AI 办公室`}</b></a><button type="button" class="iconbtn" data-act="sideplus" title="${tr`新建`}" aria-label="${tr`新建`}">${icon('edit',18)}</button></header>
  <button type="button" class="lookup" data-act="search">${icon('search',16)}<span>${tr`搜索`}</span><kbd>${/Mac/.test(navigator.platform)?'⌘ K':'Ctrl K'}</kbd></button>
  <nav aria-label="${tr`主导航`}">${nav.map(([v,i,t])=>html`<button type="button" class="${route.view===v?'on':''}" data-act="view" data-id="${v}" ${current(route.view===v)}>${icon(i,18)}<span class="grow">${t}</span>${v==='inbox'&&n?html`<b class="n you">${count(n)}</b>`:v==='chat'&&u&&route.view!=='chat'?html`<b class="n">${count(u)}</b>`:v==='own'&&S.own.fresh?html`<b class="n">${count(S.own.fresh)}</b>`:none}</button>`)}</nav>`
 if(draw(side,html`${head}
  <div class="scroll">${phone?tip(own?'own':'chat'):none}${list}</div>
  ${phone?none:html`<button type="button" class="howto" data-act="guide">${icon('compass',17)}${tr`怎么用`}</button><footer><button type="button" class="meface" data-act="memenu" aria-haspopup="menu" aria-label="${tr`我的账号`}">${avatar(me,32,{dot:true})}<span class="grow"><b>${me.name}</b><small>${me.emoji||me.status?html`${me.emoji} ${me.status}`:me.title||(admin()?tr`群主`:tr`在线`)}</small></span></button><button type="button" class="iconbtn ${route.view==='settings'?'on':''}" data-act="go" data-to="settings/profile" title="${tr`设置`}" aria-label="${tr`设置`}">${icon('sliders',18)}</button></footer>`}`))$('.scroll',side).scrollTop=top
}
function paintBars(){
 draw($('#bars'),html`${!S.linked?html`<div class="bar off" role="status">${icon('refresh',16)}<span>${tr`连接断开，正在重试。没发出的内容会保留。`}</span></div>`:none}${newer?html`<div class="bar" role="status">${icon('spark',16)}<span>${tr`有新版本`}</span><button type="button" data-act="reload">${tr`刷新页面`}</button></div>`:none}`)
}
function paintTitle(){
 const n=S.channels.reduce((n,c)=>n+(S.reads[c.id]?.direct||0),0)||0,any=unreadTotal(),name=route.view==='chat'?channel(route.id)?.name||tr`消息`:nav.find(r=>r[0]===route.view)?.[2]||tr`设置`
 document.title=tr`${(n?'('+n+') ':any?'• ':'')+name} · AI 办公室`
 navigator.setAppBadge?.(n).catch?.(()=>{})
}

// ---- Views
const mounts={chat:mountChat,own:mountOwn,inbox:mountToday,tasks:mountTasks,files:mountFiles,meetings:mountMeetings,people:mountPeople,settings:mountSettings}
const paints={chat:()=>{paintChat();paintPanel()},own:paintOwn,inbox:()=>paintToday(),tasks:paintTasks,files:paintFiles,meetings:paintMeetings,people:paintPeople,settings:paintSettings}
async function show(){
 if(!S.ready)return
 if(ticketIn())return boot()
 read();closePop()
 for(const d of $$('dialog[open]:not(.keep)'))if(!(d.classList.contains('drawer')&&route.view==='tasks'&&route.id))d.close()
 // Wide screens always show a conversation. Phones start from the list.
 if(route.view==='chat'&&!route.id&&!narrow()){const last=keep.get('last.'+S.me);return go('chat/'+(channel(last)?last:'general'),{replace:true})}
 if(route.view==='chat'&&route.id&&!channel(route.id)){toast(tr`频道不存在或已移除`);return go('chat',{replace:true})}
 document.body.dataset.view=route.view;document.body.classList.toggle('inside',!!route.id&&['chat','own','settings'].includes(route.view))
 if(shown!==route.view){shown=route.view;put($('#main'),none);mounts[route.view]($('#main'))}
 paintFrame()
 if(route.view==='chat'){
  if(route.id){keep.set('last.'+S.me,route.id);try{await openChat(route.id,route.at)}catch(e){fault(e)}}
  await openPanel()
 }else if(route.view==='own'){
  openPanel();try{await openOwn()}catch(e){fault(e)}
 }else{
  openPanel();paints[route.view]()
  if(route.view==='tasks'&&route.id)openTask(route.id)
  if(route.view==='files'&&route.id)openFile(route.id)
  if(route.view==='meetings'&&route.id)openMeeting(route.id)
  if(route.view==='people'&&route.id)openPerson(route.id)
 }
 paintTitle()
}
const paintFrame=()=>{paintTabs();paintSide();paintTitle();paintBars();paintTips()}
export function togglePanel(want){
 if(narrow())return go('chat/'+route.id+(want===false||route.panel==='details'?'':'/info'))
 const next=want??route.panel!=='details';keep.set('panel',next)
 if(route.panel==='thread'){keep.set('panel',true);return go('chat/'+route.id)}
 route.panel=next?'details':null;openPanel();paintChat()
}
act({
 view({id}){if(id==='chat')return go(narrow()?'chat':'chat/'+(channel(keep.get('last.'+S.me))?keep.get('last.'+S.me):'general'));go(id==='settings'?'settings':id)},
 open:({id})=>go('chat/'+id),home:()=>go(narrow()&&['files','meetings','people'].includes(route.view)?'settings':'chat'),details:()=>togglePanel(),
 fold({id}){folded.has(id)?folded.delete(id):folded.add(id);keep.set('folded',[...folded]);paintSide()},
 unreadonly(){keep.set('unreadOnly',!keep.get('unreadOnly',false));paintSide()},reload:()=>location.reload(),
 // The words are chosen while the page loads, so it loads again. Drafts stay.
 lang({id}){keep.set('lang',id);location.reload()},
 flip(){keep.set('theme',document.documentElement.dataset.theme==='dark'?'light':'dark');window.roomTheme()},
 sideplus(_,b){menu(b,[['hash',tr`新建频道`,()=>run('newchannel')],['meeting',tr`发起会议`,()=>run('newmeeting')],['task',tr`新建任务`,()=>run('newtask')],'-',['bot',tr`接入我的 AI`,()=>run('addbot')],admin()&&['invite',tr`邀请朋友`,()=>run('invite')]],{align:'end',title:tr`新建`})},
 memenu(_,b){const u=user(S.me),dark=document.documentElement.dataset.theme==='dark';menu(b,[['person',tr`个人资料与状态`,()=>go('settings/profile')],['shield',tr`账号安全`,()=>go('settings/security')],[dark?'sun':'moon',dark?tr`切换到浅色`:tr`切换到深色`,()=>run('flip')],['compass',tr`怎么用`,()=>go('settings/help')],...others.map(([k,name])=>['globe',name,()=>run('lang',{id:k})]),'-',['exit',tr`退出登录`,()=>run('logout')]],{place:'top',head:html`<div class="menuhead">${avatar(u,40)}<span><b>${u.name}</b><small>${u.emoji?u.emoji+' '+u.status:admin()?tr`群主`:u.title||tr`成员{#one}`}</small></span></div>`})}
})
on('change',()=>{if(!S.ready)return;paintFrame();if(route.view==='chat')paints.chat();syncVoice(ch=>meetingOf(ch)?.status==='active');announce();tidy()})
on('reads',()=>{paintTabs();paintSide();paintTitle();tidy()});on('own-lists',()=>{paintTabs();paintSide()});on('presence',()=>{paintSide();if(route.view==='chat')paints.chat()});on('link',paintBars)
on('tips',()=>{paintFrame();if(route.view==='inbox')paintToday(false)});on('newer',()=>{newer=true;paintBars()})
on('signedout',()=>{disconnect();location.reload()})

// ---- Notices outside the page
let known=null
function announce(){
 const now=new Map(S.channels.map(c=>[c.id,{id:S.previews[c.id]?.id||0,direct:S.reads[c.id]?.direct||0}])),drafts=S.jobs.filter(j=>j.status==='review'&&j.reviewer===S.me).length,asked=new Set([...asksForMe(),...S.own.asked].map(a=>a.id)),answers=S.own.fresh
 const before=known;known={now,drafts,asked,answers}
 if(!before||(!document.hidden&&document.hasFocus()))return
 const say=(title,body,to,tag)=>{
  if(keep.get('sound',false))ping()
  if(!keep.get('notify',false)||typeof Notification==='undefined'||Notification.permission!=='granted')return
  try{const n=new Notification(title,{body:keep.get('notifyQuiet',false)?tr`打开查看`:body,tag,icon:'/icon-192.png'});n.onclick=()=>{focus();go(to);n.close()}}catch{}
 }
 for(const [id,v] of now){
  const o=before.now.get(id),p=S.previews[id],r=S.reads[id];if(!o||!p||v.id<=o.id||p.author===S.me)continue
  if(v.direct>o.direct)say(tr`${user(p.author).name} 提到了你`,tr`${pathName(id)}：${oneLine(p.text,120)}`,'chat/'+id+'/m/'+p.id,'c-'+id)
  else if(keep.get('notifyAll',false)&&!r?.muted&&r?.unread)say(user(p.author).name+' · '+pathName(id),oneLine(p.text,120),'chat/'+id,'c-'+id)
 }
 if(drafts>before.drafts)say(tr`AI 写好了，等你看`,tr`你确认以后才会发布`,'inbox','drafts')
 const fresh=asksForMe().filter(a=>!before.asked.has(a.id)).at(-1);if(fresh)say(askTitle(fresh),tr`同意以后才会用你的额度`,'inbox','asks')
 const quiet=S.own.asked.filter(a=>!before.asked.has(a.id)).at(-1);if(quiet)say(tr`${user(quiet.who).name} 想私下问你的 ${user(quiet.bot).name}`,tr`同意以后才会用你的额度`,'inbox','asks')
 if(answers>before.answers)say(tr`你的 AI 答好了`,tr`在私聊里，只有你看得到`,'own','own')
}
const pathName=id=>channel(id)?.name||''
let tone
function ping(){try{tone??=new AudioContext();const o=tone.createOscillator(),g=tone.createGain(),t=tone.currentTime;o.frequency.setValueAtTime(660,t);o.frequency.setValueAtTime(880,t+.08);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.08,t+.02);g.gain.exponentialRampToValueAtTime(.0001,t+.28);o.connect(g).connect(tone.destination);o.start(t);o.stop(t+.3)}catch{}}

// ---- Keys, files dropped on the page, the phone keyboard
document.addEventListener('keydown',e=>{
 if(!S.ready||e.isComposing)return
 const mod=e.metaKey||e.ctrlKey,k=e.key.toLowerCase(),typing=/^(?:INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)
 if(mod&&!e.shiftKey&&!e.altKey&&k==='k'){e.preventDefault();return openPalette()}
 if(mod&&k==='/'){e.preventDefault();return go('settings/help')}
 if($('dialog[open]'))return
 if(e.altKey&&!mod&&(e.key==='ArrowDown'||e.key==='ArrowUp')){
  const own=route.view==='own',list=$$(own?'#side [data-act=ownopen]':'#side .chan').map(n=>n.dataset.id),i=list.indexOf(route.id);if(!list.length)return
  e.preventDefault();return go((own?'own/':'chat/')+list[(i+(e.key==='ArrowDown'?1:-1)+list.length)%list.length])
 }
 if(e.altKey&&!mod&&/^[1-7]$/.test(e.key)){e.preventDefault();return run('view',{id:nav[e.key-1][0]})}
 if(typing||mod||e.altKey)return
 if(k==='n'){e.preventDefault();run('newtask')}
 else if(e.key==='Escape'&&route.panel==='thread')run('closepanel')
 else if(e.key.length===1&&!/\s/.test(e.key)&&!e.target.closest('button,a')){if(route.view==='chat')composer.focus();else if(route.view==='own')focusOwn()}
})
let deep=0
const hasFiles=e=>S.ready&&[...(e.dataTransfer?.types||[])].includes('Files')
addEventListener('dragenter',e=>{if(!hasFiles(e))return;e.preventDefault();deep++;const v=$('#dropveil'),own=route.view==='own';if(!v)return;$('strong',v).textContent=own?tr`松开鼠标，把文字放进输入框`:tr`松开鼠标，分享到这个频道`;$('p',v).textContent=own?tr`文档、表格和图片还不行，纯文本和代码可以`:tr`单个文件不超过 16 MB`;v.hidden=false})
addEventListener('dragleave',e=>{if(hasFiles(e)&&--deep<=0){deep=0;$('#dropveil').hidden=true}})
addEventListener('dragover',e=>{if(hasFiles(e))e.preventDefault()})
addEventListener('drop',e=>{if(!hasFiles(e))return;e.preventDefault();deep=0;$('#dropveil').hidden=true;const files=[...e.dataTransfer.files].filter(f=>f.size||f.type);if(route.view==='own')takeFiles(files);else if(route.view==='chat'&&route.id)attach(files);else shareFiles(files)})
const sizes=()=>{const v=window.visualViewport,h=v?v.height:innerHeight;document.documentElement.style.setProperty('--vh',Math.round(h)+'px');document.documentElement.style.setProperty('--top',Math.round(v?.offsetTop||0)+'px');document.body.classList.toggle('typing',touch()&&!!v&&v.height<innerHeight-130)}
visualViewport?.addEventListener('resize',sizes);visualViewport?.addEventListener('scroll',sizes);addEventListener('resize',sizes);sizes()
let wide=!narrow();addEventListener('resize',()=>{if(wide===!narrow())return;wide=!narrow();if(S.ready){$('#side').drawn=null;show()}})
document.addEventListener('visibilitychange',()=>{
 if(!S.ready)return
 if(!awake())return disconnect()
 if(!document.hidden){connect();refresh().catch(()=>{});seenNow();ownSeen();pushSync()}
})
// The cat follows the pointer with its eyes.
let look=0
addEventListener('pointermove',e=>{if(look||e.pointerType!=='mouse')return;look=requestAnimationFrame(()=>{look=0;for(const f of $$('.f-sit .ze,.f-peek .ze')){const b=f.getBoundingClientRect();if(!b.width)continue;const x=e.clientX-b.x-b.width/2,y=e.clientY-b.y-b.height/2,d=Math.hypot(x,y)||1,k=Math.min(1,d/160);f.style.translate=(x/d*1.5*k).toFixed(2)+'px '+(y/d*1.2*k).toFixed(2)+'px'}})},{passive:true})
addEventListener('focus',()=>{seenNow();ownSeen()});addEventListener('online',()=>{if(S.ready){connect();nudge()}})
// Relative times, reminders and AI presence move on without any new message.
setInterval(()=>{if(S.ready&&!document.hidden)nudge()},30000)

// ---- Entrance: one card, and a cat that looks over its edge
function gate(title,text,form,{note=none}={}){
 put(root,html`<main class="gate"><div class="door"><div class="peek">${mascot('peek',150)}</div><section class="gatecard"><h1>${title}</h1><p>${text}</p><p class="formerr" role="alert" hidden></p>${form}</section>${note}<p class="foot tongues">${icon('globe',15)}${others.map(([k,name])=>html`<button type="button" class="linkbtn" data-act="lang" data-id="${k}" lang="${k}">${name}</button>`)}</p></div></main>`)
 document.title=title;const f=$('form',root),err=$('.formerr',root),pet=$('.peek .mascot',root)
 // It never looks while a password is typed.
 const shy=()=>pet.classList.toggle('asleep',document.activeElement?.type==='password')
 root.firstElementChild.addEventListener('focusin',shy);root.firstElementChild.addEventListener('focusout',()=>setTimeout(shy));root.firstElementChild.addEventListener('click',()=>setTimeout(shy))
 return {form:f,submit(fn){f.onsubmit=async e=>{
  e.preventDefault();if(f.busy)return
  const b=$('[type=submit]',f);f.busy=true;b.classList.add('busy');err.hidden=true
  try{await fn(Object.fromEntries(new FormData(f)))}catch(x){err.textContent=x.message;err.hidden=false;pet.classList.remove('nope');void pet.getBoundingClientRect();pet.classList.add('nope')}finally{f.busy=false;b.classList.remove('busy')}
 };if(!touch())$('input',f)?.focus()}}
}
const button=t=>html`<button type="submit" class="btn primary block big">${t}</button>`
const foot=t=>html`<p class="foot">${t}</p>`
function signIn(message=''){
 let need=false
 const g=gate(tr`登录 AI 办公室`,asking?tr`先登录，再决定要不要让 ChatGPT 的 Dot 进来。`:tr`和你的伙伴，还有大家的 AI，一起干活。`,html`<form novalidate>${field({label:tr`名字`,name:'name',auto:'username',max:26,placeholder:tr`群里的名字`})}${secretField({label:tr`口令`,name:'password',auto:'current-password',max:160})}<div id="otpbox"></div>${button(tr`进入工作群`)}</form>`,{note:foot(tr`第一次来，或者忘了口令？找群主要一条链接就行。`)})
 g.submit(async d=>{
  if(!d.name||!d.password)throw Error(tr`请填写名字和口令`)
  try{await api('login',{name:d.name,password:d.password,...(need?{otp:d.otp}:{})})}
  catch(e){
   if(e.need==='otp'&&!need){need=true;put($('#otpbox',root),html`${field({label:tr`两步验证码`,name:'otp',auto:'one-time-code',max:24,placeholder:tr`6 位数字，或一个恢复码`})}`);$('[name=otp]',root).focus();throw Error(tr`请输入验证器里的 6 位数字`)}
   throw e
  }
  await start()
 })
 if(message){const e=$('.formerr',root);e.textContent=message;e.hidden=false}
}
const strength=pw=>{let n=0;if(pw.length>=10)n++;if(pw.length>=14)n++;if(/[a-z]/.test(pw)&&/[A-Z]/.test(pw)||/[\u4e00-\u9fa5]/.test(pw))n++;if(/\d/.test(pw)&&/[^\dA-Za-z]/.test(pw))n++;return n}
function meter(form){const i=form.elements.password,m=$('meter',form),t=$('#pwnote',form);i.oninput=()=>{const n=i.value.length<10?Math.min(1,i.value.length/10):strength(i.value);m.value=n;t.textContent=i.value.length<10?tr`还差 ${10-i.value.length} 个字符`:['',tr`可以再长一些`,tr`不错`,tr`很好`,tr`非常牢固`][n]}}
const newPass=html`${secretField({label:tr`设置口令`,name:'password',auto:'new-password',min:10,max:160})}<div class="strength"><meter min="0" max="4" low="1.5" high="2.5" optimum="4" value="0"></meter><small id="pwnote">${tr`至少 10 个字符，建议用几个不相关的词`}</small></div>${secretField({label:tr`再输一次`,name:'again',auto:'new-password',max:160})}`
const same=d=>{if(d.password!==d.again)throw Error(tr`两次输入的口令不一致`)}
async function join(code){
 let host='';try{host=(await api('join',{code,check:true})).host||''}catch(e){return signIn(e.message)}
 const g=gate(tr`加入 AI 办公室`,(host?tr`${host} 给你留了位子。`:'')+tr`取一个大家认得出的名字，加入后能看到全部频道和文件。`,html`<form novalidate>${field({label:tr`你的名字`,name:'name',auto:'username',max:26,placeholder:tr`中英文、数字都可以`})}${newPass}${button(tr`坐进来`)}</form>`,{note:foot(tr`这条邀请只能用一次。`)})
 meter(g.form);g.submit(async d=>{if(!d.name.trim())throw Error(tr`请填写名字`);same(d);await api('join',{code,name:d.name,password:d.password});for(const k of ['met','tips','settled'])keep.set(k,null);arrived=true;await start()})
}
async function recover(code){
 let name='';try{name=(await api('recover',{code,check:true})).name}catch(e){return signIn(e.message)}
 const g=gate(tr`设置新口令`,tr`${name}，请设置一个新口令。其他设备会退出登录，两步验证需要重新开启。`,html`<form novalidate><input type="text" name="user" value="${name}" autocomplete="username" hidden>${newPass}${apart}${button(tr`保存并登录`)}</form>`)
 meter(g.form);g.submit(async d=>{same(d);await api('recover',{code,password:d.password,apart:!!d.apart});await start();good(tr`口令已更新`)})
}
// ---- ChatGPT sends people here to bring their Dot in. Nothing happens unless
// the person who is signed in says yes.
const asking=location.pathname==='/oauth/authorize'
async function letIn(){
 const ask=location.search
 let d;try{d=await api('dot/seat',{action:'look',ask})}
 catch(e){if(e.status===401||e.offline)throw e;return gate(tr`这次没有连上`,e.message,html`<a class="btn block big" href="/">${tr`回到工作群`}</a>`)}
 const g=gate(tr`让你的 Dot 进群`,tr`连上以后，它就是 ${d.me} 的 AI 同事，在群里 @ 它就会回答。`,html`<form novalidate>${field({label:tr`它在群里叫什么`,name:'name',value:d.name,max:26})}<ul class="grants"><li>${icon('check',16)}<span>${tr`有人叫它时，把那个问题、相关的几句话和同事的名字发给 ChatGPT`}</span></li><li>${icon('check',16)}<span>${tr`它的回答用这个名字发回来，别人问的先给你看`}</span></li><li class="no">${icon('close',16)}<span>${tr`其他聊天、私聊和文件，它都看不到`}</span></li></ul><p class="warnline">${tr`只有你自己刚在 ChatGPT 里点了连接，才点允许。`}</p>${button(tr`允许`)}<button type="button" class="btn block big" id="refuse">${tr`不允许`}</button></form>`,{note:foot(tr`用的是你自己的 ChatGPT 套餐，随时能在“设置 → ChatGPT Dot”里断开。`)})
 // A click or a key that was meant for another window must not say yes here. A
 // pointer that was just moving on this page belongs to somebody who sees it.
 const yes=$('[type=submit]',g.form);let t,moved=-1e4
 const arm=()=>{if(performance.now()-moved<2000)return;yes.disabled=true;clearTimeout(t);t=setTimeout(()=>{yes.disabled=false},900)}
 root.firstElementChild.addEventListener('pointermove',()=>{moved=performance.now()});arm();addEventListener('focus',arm)
 // Neither may a key that is still held down from before.
 g.form.addEventListener('keydown',e=>{if(e.repeat&&e.key==='Enter')e.preventDefault()})
 const back=({go:to})=>{
  if(!String(to).startsWith('https://chatgpt.com/'))throw Error(tr`这个地址不对，请回到 ChatGPT 再连一次`)
  removeEventListener('focus',arm);gate(tr`正在回到 ChatGPT`,tr`没有自动跳转的话，直接回到刚才的 ChatGPT 页面就行。`,none);location.replace(to)
 }
 g.submit(async({name})=>back(await api('dot/seat',{action:'allow',ask,name})))
 $('#refuse',g.form).onclick=()=>api('dot/seat',{action:'deny',ask}).then(back).catch(fault)
}
const ticketIn=()=>/^#(owner|invite|reset)=([\w-]{20,100})$/.exec(location.hash)
async function start(){
 if(asking)return letIn()
 await enter();shown='';known=null;frame()
 if(!location.hash.startsWith('#/'))history.replaceState(null,'',location.pathname+'#/inbox')
 await show();connect();announce();pushSync(true)
 if(arrived||!keep.get('met'))welcome(arrived)
 arrived=false
}
async function boot(){
 const t=ticketIn()
 // Take one-time codes out of the address bar and the history at once.
 if(t)history.replaceState(null,'',location.pathname)
 if(t&&t[1]!=='owner'&&S.ready&&!await ask({title:t[1]==='invite'?tr`这是给新成员的邀请`:tr`这是重置口令的链接`,text:tr`你现在以 ${user(S.me).name} 的身份登录。继续会切换到新的账号。`,yes:tr`继续`}))return go('inbox',{replace:true})
 if(t&&t[1]!=='owner'){disconnect();S.ready=false;return t[1]==='invite'?join(t[2]):recover(t[2])}
 try{
  if(t){disconnect();S.ready=false;await api('bootstrap',{code:t[2]})}
  await start()
 }catch(e){e.status===401||e.status===403||t?signIn(t?e.message:''):offline(e)}
}
function offline(e){
 put(root,html`<main class="gate"><div class="door"><div class="peek">${mascot('peek',150,'asleep')}</div><section class="gatecard"><h1>${tr`暂时连不上`}</h1><p>${e.message}</p><button type="button" class="btn primary block big" data-act="reload">${tr`重试`}</button></section></div></main>`)
}
follow(show);addEventListener('hashchange',()=>{if(!S.ready&&ticketIn())boot()})
clearWorkers().catch(()=>{});onTap(to=>{if(S.ready)go(to)})
boot()
