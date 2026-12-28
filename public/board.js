// Tasks: board, list, quick add and one drawer for every detail.
import {$,$$,html,none,put,draw,keep,when,full,copy,dayKey,touch,calm} from './util.js'
import {icon} from './icons.js'
import {markdown,tick} from './markdown.js'
import {S,api,user,channel,pathOf,people,helpers,myBots,admin,openChannels,refresh,task,taskAsk,canPlan,canEdit,mineTask,working,isDot,on} from './store.js'
import {act,run,toast,good,dialog,ask,menu,field,area,choose,options,empty,flag,fault} from './ui.js'
import {avatar,states,levels,dueChip,dueText,fullName,order,boxes,queued,writing,notYet} from './parts.js'
import {askActs,askNote,whose} from './asks.js'
import {composer} from './composer.js'
import {go,route} from './router.js'

// What giving work to one's own AI means.
const terms=b=>'用你自己的额度，写好后'+(S.manners[b.id]?.publish==='direct'&&!isDot(b)?'直接发布。':'先给你看。')

let el,view,q='',drawer=null,shown=15
const pref=()=>view??={mode:'board',scope:'',mine:false,...keep.get('tasks',{})}
const setPref=o=>{Object.assign(pref(),o);keep.set('tasks',view);paintTasks()}
const liveJob=t=>S.jobs.find(j=>j.task===t.id&&['queued','working','review','failed'].includes(j.status))
const jobText=j=>({queued:queued(user(j.bot)),working:writing(user(j.bot)),review:j.reviewer===S.me?'写好了，等你看':'写好了，等 '+user(j.reviewer).name+' 看',failed:'这次没写成'})[j.status]
// Notes the room itself leaves on a task. The chips already say the same.
const machine=new Set(['等 AI 的主管同意','已请求，等待 AI 接单','AI 正在处理','生成失败，等待处理','待负责人复核'])
const noteOf=t=>t.progress&&!machine.has(t.progress)&&!(t.status==='done'&&/^(?:回复已发布，等待负责人验收|请求已取消)$/.test(t.progress))?t.progress:''
const fromMeeting=t=>S.meetings.find(m=>m.items.some(i=>i.task===t.id))

function rows(){
 const p=pref(),words=q.trim().toLowerCase()
 return S.tasks.filter(t=>(!p.scope||t.channel===p.scope||channel(t.channel)?.parent===p.scope)&&(!p.mine||mineTask(t)||t.author===S.me)&&(!words||(t.title+' #'+t.id+' '+(t.detail||'')).toLowerCase().includes(words)))
}
const mayFinish=t=>canEdit(t)&&!(t.bot&&t.reviewer!==S.me)
const check=(t,cls='')=>html`<button type="button" class="check ${t.status==='done'?'on':t.status==='doing'?'half':''} ${cls}" data-act="taskmove" data-id="${t.id}" data-to="${t.status==='done'?'todo':'done'}" aria-label="${t.status==='done'?'重新打开':'标记完成'}" title="${t.status==='done'?'重新打开':'标记完成'}" ${flag('disabled',!mayFinish(t))}>${icon('check',13)}</button>`
// Waiting for an owner, or what the AI on this task is up to.
function chip(t){
 const a=taskAsk(t),j=liveJob(t)
 if(a){const b=user(a.bot),mine=b.owner===S.me;return html`<button type="button" class="jobchip ${mine?'you':'asked'}" data-act="task" data-id="${t.id}">${avatar(b,24)}<span>${mine?'等你同意让 '+b.name+' 接手':'等 '+whose(b)+' 同意让 '+b.name+' 接手'}</span></button>`}
 if(!j)return none
 const mine=j.status==='review'&&j.reviewer===S.me
 return html`<button type="button" class="jobchip ${mine?'you':j.status}" data-act="${mine?'openreview':'task'}" data-id="${mine?j.id:t.id}">${avatar(user(j.bot),24)}<span>${user(j.bot).name} ${jobText(j)}</span></button>`
}
const parts=t=>{const n=boxes(t);return n?html`<span class="cl" title="清单完成 ${n[0]}/${n[1]}"><progress max="${n[1]}" value="${n[0]}"></progress>${n[0]}/${n[1]}</span>`:none}
const level=t=>t.priority?html`<span class="level l${t.priority}">${icon('flag',13)}${levels[t.priority]}</span>`:none
const due=t=>{const d=dueText(t);return d?html`<span class="${d.kind}" title="${t.due} · ${d.note}">${d.kind==='late'&&d.days<-1?d.note:d.text+(d.kind==='late'?'到期':'')}</span>`:none}
// The chip shows the AI already, so the row of faces leaves it out.
const faces=(t,c=none)=>{const list=[t.assignee,c===none&&t.bot].filter(Boolean).map(user);return list.length?html`<span class="faces" title="${list.map(fullName).join('、')}">${list.map(u=>avatar(u,24))}</span>`:none}
const takes=t=>t.status!=='todo'||t.bot||taskAsk(t)?none:!t.assignee?html`<button type="button" class="btn tinybtn" data-act="taskmove" data-id="${t.id}" data-to="doing">认领</button>`:t.assignee===S.me?html`<button type="button" class="btn tinybtn" data-act="taskmove" data-id="${t.id}" data-to="doing">开始</button>`:none
function card(t){
 const m=fromMeeting(t),note=noteOf(t),c=chip(t)
 return html`<article class="card ${t.status} ${aloft===t.id?'aloft':''}" draggable="${String(canEdit(t)&&!touch())}" data-id="${t.id}">${check(t)}<div class="grow"><button type="button" class="cardopen" data-act="task" data-id="${t.id}">${t.title}</button>${note?html`<p class="note">${note}</p>`:none}${c}
  <footer><span class="where" title="${pathOf(t.channel)}">${channel(t.channel)?.name||'已归档的频道'}</span>${level(t)}${due(t)}${parts(t)}${m?html`<span title="${m.title}">${icon('meeting',14)}</span>`:none}<span class="grow"></span>${takes(t)}${faces(t,c)}</footer></div></article>`
}
function board(list){
 return html`<div class="lanes">${Object.entries(states).map(([k,name])=>{
  const all=list.filter(t=>t.status===k).sort(k==='done'?(a,b)=>(b.updated||0)-(a.updated||0):order),some=k==='done'?all.slice(0,shown):all
  return html`<section class="lane ${k}" data-lane="${k}"><header><b>${all.length}</b><h2>${name}</h2>${k==='todo'?html`<button type="button" class="iconbtn tiny" data-act="newtask" data-channel="${pref().scope}" aria-label="新建任务" title="新建任务">${icon('plus',17)}</button>`:none}</header>
   <div class="cards">${some.map(card)}${!all.length?html`<p class="lanehint">${k==='todo'?'没有待开始的任务':k==='doing'?'把任务拖到这里，就是开始做了':'做完的任务会留在这里'}</p>`:none}${all.length>some.length?html`<button type="button" class="btn small block ghost" data-act="moredone">再看 ${Math.min(30,all.length-some.length)} 项</button>`:none}</div></section>`})}</div>`
}
function table(list){
 const today=dayKey(),soon=dayKey(Date.now()+7*86400_000),open=list.filter(t=>t.status!=='done').sort(order)
 const groups=[['已逾期',t=>t.due&&t.due<today],['今天',t=>t.due===today],['未来 7 天',t=>t.due>today&&t.due<=soon],['以后',t=>t.due>soon],['没有日期',t=>!t.due]].map(([n,f])=>[n,open.filter(f)])
 const done=list.filter(t=>t.status==='done').sort((a,b)=>(b.updated||0)-(a.updated||0));groups.push(['已完成',done.slice(0,shown),done.length])
 return html`<div class="tlist">${groups.filter(g=>g[1].length).map(([name,ts,n])=>html`<section><h2>${name} <small>${n??ts.length}</small></h2>${ts.map(t=>html`<div class="trow ${t.status}">${check(t)}<button type="button" class="tmain" data-act="task" data-id="${t.id}"><b>${t.title}</b><small>${pathOf(t.channel)}${noteOf(t)?' · '+noteOf(t):''}</small></button>${chip(t)}${level(t)}${due(t)}${faces(t,chip(t))}</div>`)}${n>ts.length?html`<button type="button" class="btn small ghost" data-act="moredone">再看 ${Math.min(30,n-ts.length)} 项</button>`:none}</section>`)}</div>`
}

export function mountTasks(main){
 put(main,html`<section class="page tasks"><header class="topbar"><button type="button" class="iconbtn backbtn" data-act="home" aria-label="返回">${icon('left',22)}</button><h1>任务</h1><span id="tcount" class="sub"></span><span class="grow"></span><span id="tfilters"></span><div id="tmode"></div><button type="button" class="btn primary" data-act="newtask">${icon('plus',17)}<span class="wideonly">新任务</span></button></header><div class="tipslot" data-id="tasks"></div>
  <div class="filters"><form class="quickadd" id="quickadd">${icon('plus',17)}<input maxlength="160" placeholder="想到什么先记下来，按 Enter 保存" aria-label="快速添加任务"><small id="qwhere"></small></form><label class="searchbox">${icon('search',16)}<input id="tq" placeholder="搜索任务" aria-label="搜索任务" value="${q}"></label></div><div class="pagebody" id="tbody"></div></section>`)
 el=$('#tbody')
 $('#tq').oninput=e=>{q=e.target.value;paintTasks()}
 const quick=$('#quickadd'),box=$('input',quick)
 quick.onsubmit=async e=>{e.preventDefault();const title=box.value.trim();if(!title||quick.busy)return;quick.busy=true;try{await api('tasks',{channel:where(),title,assignee:pref().mine?S.me:null});box.value='';await refresh();good('任务已添加')}catch(x){fault(x)}finally{quick.busy=false;box.focus()}}
 let moving=null,grab=null
 el.addEventListener('dragstart',e=>{const c=e.target.closest('.card');if(!c)return;moving=c.dataset.id;const r=c.getBoundingClientRect();grab={x:e.clientX-r.left,y:e.clientY-r.top};c.classList.add('moving');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain','任务 #'+moving)})
 el.addEventListener('dragend',()=>{moving=null;$$('.moving,.over',el).forEach(n=>n.classList.remove('moving','over'))})
 el.addEventListener('dragover',e=>{const l=moving&&e.target.closest('.lane');$$('.lane.over',el).forEach(n=>n!==l&&n.classList.remove('over'));if(l){e.preventDefault();l.classList.add('over')}})
 el.addEventListener('drop',e=>{const l=moving&&e.target.closest('.lane');if(!l)return;e.preventDefault();const id=moving;moving=null;l.classList.remove('over');run('taskmove',{id,to:l.dataset.lane,from:{left:e.clientX-grab.x,top:e.clientY-grab.y}})})
}
const where=()=>{const s=pref().scope;return s&&openChannels().some(c=>c.id===s)&&!S.meetings.some(m=>m.channel===s)?s:'general'}
// A card travels to its new place while its neighbours make room. A dropped one
// starts where the hand let go.
let aloft=0
function glide(id,work,from){
 const at=new Map($$('.card',el).map(c=>[c.dataset.id,c.getBoundingClientRect()])),old=from||at.get(String(id))
 if(calm()||!old||!el.isConnected)return work()
 aloft=id;work()
 const land=()=>{aloft=0;$('.card.aloft',el)?.classList.remove('aloft')}
 let ghost=null
 for(const c of $$('.card',el)){
  const a=at.get(c.dataset.id),b=c.getBoundingClientRect(),x=(a?.left??b.left)-b.left,y=(a?.top??b.top)-b.top
  if(c.dataset.id===String(id)){
   ghost=c.cloneNode(true);ghost.classList.remove('aloft');ghost.classList.add('fly')
   Object.assign(ghost.style,{left:old.left+'px',top:old.top+'px',width:b.width+'px'});document.body.append(ghost)
   const dx=b.left-old.left,dy=b.top-old.top,fly=ghost.animate([{transform:'none'},{transform:`translate(${dx*.55}px,${dy*.55-12}px) rotate(${dx<0?1.5:-1.5}deg) scale(1.02)`,offset:.5},{transform:`translate(${dx}px,${dy}px)`}],{duration:from?220:420,easing:'cubic-bezier(.3,.6,.3,1)'})
   fly.onfinish=fly.oncancel=()=>{ghost.remove();land()}
  }else if(x||y)c.animate([{transform:`translate(${x}px,${y}px)`},{transform:'none'}],{duration:280,easing:'cubic-bezier(.2,.7,.3,1)'})
 }
 if(!ghost)land()
}
export function paintTasks(){
 if(!el?.isConnected||route.view!=='tasks')return
 const p=pref(),list=rows(),late=list.filter(t=>dueText(t)?.kind==='late').length
 if(p.scope&&!channel(p.scope))p.scope=''
 $('#tcount').textContent=list.filter(t=>t.status!=='done').length+' 项没做完'+(late?'，'+late+' 项过期':'')
 draw($('#tmode'),html`<div class="seg" role="group" aria-label="显示方式"><button type="button" data-act="taskmode" data-id="board" class="${p.mode==='board'?'on':''}" aria-pressed="${String(p.mode==='board')}" >看板</button><button type="button" data-act="taskmode" data-id="list" class="${p.mode==='list'?'on':''}" aria-pressed="${String(p.mode==='list')}" >列表</button></div>`)
 draw($('#tfilters'),html`<button type="button" class="chipbtn ${p.scope?'on':''}" data-act="taskpick">${icon('folder',14)}${p.scope?pathOf(p.scope):'全部频道'}${icon('down',13)}</button><button type="button" class="chipbtn ${p.mine?'on':''}" data-act="taskmine" aria-pressed="${String(p.mine)}">${icon('person',14)}与我有关</button>`)
 $('#qwhere').textContent='添加到 '+pathOf(where())
 draw(el,S.tasks.length?p.mode==='board'?board(list):list.length?table(list):empty('look','没有符合条件的任务','换个频道或关键词试试。'):empty('sit','还没有任务','把聊出来的结论变成任务，交给同事，或者交给哪位 AI。',html`<button type="button" class="btn primary" data-act="newtask">${icon('plus',16)}写下第一个任务</button>`))
}

// ---- Create
const persons=()=>people().map(u=>[u.id,u.name+(u.id===S.me?'（我）':'')])
// People give work to their own AIs only.
const aiList=(now='')=>[['','不用 AI'],...myBots().filter(b=>b.paired||b.id===now).map(b=>[b.id,b.name+(working(b)?'':'（'+notYet(b)+'）')])]
export function newTask({channel:c='',title=''}={}){
 const list=openChannels().filter(x=>!S.meetings.some(m=>m.channel===x.id)).map(x=>[x.id,pathOf(x.id)]),at=list.some(x=>x[0]===c)?c:route.view==='chat'&&list.some(x=>x[0]===route.id)?route.id:where()
 const h=dialog({title:'新建任务',submit:'创建任务',body:html`${field({label:'要完成什么',name:'title',value:title.split('\n')[0].slice(0,160),max:160,focus:true,placeholder:'一句话说清结果'})}
  <div class="pair">${choose({label:'负责人',name:'assignee',value:'',list:[['','待认领'],...persons()]})}<label class="field"><span>截止日期</span><input type="date" name="due" min="2000-01-01" max="2099-12-31"></label></div>
  <div class="pair">${choose({label:'频道',name:'channel',value:at,list})}${choose({label:'优先级',name:'priority',value:0,list:levels.map((l,i)=>[i,l])})}</div>
  ${area({label:'说明',name:'detail',rows:3,max:4000,value:title.includes('\n')?title:'',placeholder:'验收标准、参考资料。支持 - [ ] 清单'})}
  <div class="pair">${choose({label:'让我的 AI 来做',name:'bot',value:'',list:aiList()})}${choose({label:'谁来把关',name:'reviewer',value:S.me,list:persons()})}</div><p class="hintline" id="bothint"></p>`,
  async onsubmit(d){
   const b=d.bot&&user(d.bot);if(b)d.reviewer=S.me
   const r=await api('tasks',{...d,...(b?{start:true}:{}),priority:+d.priority,due:d.due||null,assignee:d.assignee||null,bot:d.bot||null});await refresh()
   toast('任务已创建'+(!b?'':task(r.id)&&taskAsk(task(r.id))?'，等你确认':working(b)?'，'+b.name+' 开始处理了':'，'+b.name+(isDot(b)?' 开始听以后':' 上线后')+'会接着做'),{kind:'good',label:'查看',action:()=>openTask(r.id)})
  }})
 // Whoever owns the AI looks at its work. Somebody else's gets it from its owner.
 const f=h.form.elements,hint=$('#bothint',h.el),others=helpers().filter(b=>b.owner!==S.me),follow=()=>{
  const b=f.bot.value&&user(f.bot.value)
  f.reviewer.disabled=!!b;if(b)f.reviewer.value=S.me
  hint.textContent=b?(working(b)?'创建后 '+b.name+' 马上开始。':b.name+' '+notYet(b)+'，会先排队。')+terms(b):others.length?'想让 '+others[0].name+' 来做？它只听 '+user(others[0].owner).name+' 派活，把任务交给 '+user(others[0].owner).name+' 就行。':''
 }
 f.bot.onchange=follow;follow()
}

// ---- Detail
export function openTask(id,{sync=false}={}){
 const t=task(id)
 if(!t)return toast('没有找到任务 #'+id)
 if(drawer?.id===t.id&&drawer.h.el.open)return
 drawer?.h.close()
 const h=dialog({title:'任务 #'+t.id,wide:'drawer',body:html`<div id="tdrawer"></div>`,onclose(){if(drawer?.h===h)drawer=null;if(route.view==='tasks'&&route.id)go('tasks',{replace:true})}})
 drawer={id:t.id,h,events:null}
 h.body.addEventListener('change',e=>{const i=e.target;if(!i.name)return;saveField(i.name,i.value,i)})
 h.body.addEventListener('keydown',e=>{if(e.target.name==='title'&&e.key==='Enter'){e.preventDefault();e.target.blur()}})
 paintTask();loadEvents()
}
async function loadEvents(){
 if(!drawer)return
 const d=drawer,stamp=task(d.id)?.updated
 if(d.seen===stamp)return
 d.seen=stamp
 try{const {events}=await api('tasks?id='+d.id);if(drawer===d){d.events=events;paintTask()}}catch{}
}
async function saveField(name,value,input){
 const t=drawer&&task(drawer.id);if(!t)return
 const body={id:t.id}
 if(name==='priority')body.priority=+value;else if(name==='due')body.due=value||null;else if(name==='assignee')body.assignee=value||null;else if(name==='bot'){body.bot=value||null;if(value&&user(value).owner===S.me)body.reviewer=S.me}else body[name]=name==='title'?value.trim():value
 if(name==='title'&&!body.title){input.value=t.title;return}
 try{await api('tasks',body);await refresh()}catch(e){if(input.isConnected)input.value=t[name]??'';fault(e)}
}
const line=(k,label,body)=>html`<div class="prop"><span>${icon(k,16)}${label}</span><div>${body}</div></div>`
const pickList=(name,list,value,off)=>html`<span class="select"><select name="${name}" aria-label="${name}" ${flag('disabled',off)}>${options(list,value)}</select>${icon('down',14)}</span>`
export function paintTask(){
 if(!drawer)return
 const t=task(drawer.id),root=$('#tdrawer',drawer.h.el)
 if(!t){drawer.h.close();return toast('这个任务已被移除')}
 const active=document.activeElement
 if(root.contains(active)&&/^(?:INPUT|TEXTAREA|SELECT)$/.test(active.tagName))return void active.addEventListener('blur',()=>setTimeout(paintTask,60),{once:true})
 const edit=canEdit(t),plan=canPlan(t),done=t.status==='done',b=t.bot&&user(t.bot),j=liveJob(t),a=taskAsk(t),wish=a&&user(a.bot),m=fromMeeting(t),claim=!t.assignee&&!t.bot&&t.status==='todo'
 const mineBot=!b||b.owner===S.me,revs=persons();if(!revs.some(r=>r[0]===t.reviewer))revs.unshift([t.reviewer||'',t.reviewer?user(t.reviewer).name:'未指定'])
 const heirs=[...(b?[]:[['','待认领']]),...persons()];if(t.assignee&&!heirs.some(r=>r[0]===t.assignee))heirs.unshift([t.assignee,user(t.assignee).name])
 const d=drawer
 draw(root,html`<div class="thead">${edit?html`<textarea name="title" rows="1" maxlength="160" aria-label="任务标题">${t.title}</textarea>`:html`<h3>${t.title}</h3>`}
   <div class="seg wide" role="group" aria-label="状态">${Object.entries(states).map(([k,n])=>html`<button type="button" class="${t.status===k?'on '+k:''}" data-act="taskmove" data-id="${t.id}" data-to="${k}" aria-pressed="${String(t.status===k)}" ${flag('disabled',t.status!==k&&!(edit||(claim&&k==='doing')))}>${n}</button>`)}</div>
   ${claim&&!edit?html`<button type="button" class="btn primary block" data-act="taskmove" data-id="${t.id}" data-to="doing">认领这项任务</button>`:none}</div>
  <div class="props">${line('person','负责人',plan&&!done?pickList('assignee',heirs,t.assignee||''):t.assignee?html`<span class="who">${avatar(user(t.assignee),24)}${user(t.assignee).name}</span>${t.assignee===S.me&&!done&&!t.bot?html`<button type="button" class="linkbtn" data-act="taskrelease" data-id="${t.id}">放回待认领</button>`:none}`:html`<span class="muted">待认领</span>`)}
   ${line('shield','把关人',plan&&!done&&mineBot?pickList('reviewer',revs,t.reviewer,!!b):html`<span class="who">${t.reviewer?avatar(user(t.reviewer),24):none}${t.reviewer?user(t.reviewer).name:'未指定'}</span>`)}
   ${line('clock','截止日期',edit?html`<input type="date" name="due" value="${t.due||''}" aria-label="截止日期" max="2099-12-31">${dueText(t)?html`<small class="${dueText(t).kind}">${dueText(t).note}</small>`:none}`:dueText(t)?dueChip(t):html`<span class="muted">没有设置</span>`)}
   ${line('flag','优先级',edit?pickList('priority',levels.map((l,i)=>[i,l]),t.priority):levels[t.priority])}
   ${line('folder','频道',html`<button type="button" class="linkbtn" data-act="open" data-id="${t.channel}">${pathOf(t.channel)}</button>`)}
   ${m?line('meeting','来自会议',html`<button type="button" class="linkbtn" data-act="meeting" data-id="${m.channel}">${m.title}</button>`):none}
   ${line('bot','AI 同事',html`${a?html`<span class="who">${avatar(wish,24)}${wish.owner===S.me?wish.name:fullName(wish)}</span>`:plan&&!done&&mineBot?pickList('bot',aiList(t.bot),t.bot||''):b?html`<span class="who">${avatar(b,24)}${fullName(b)}</span>`:html`<span class="muted">没有安排</span>`}
    ${a&&wish.owner!==S.me?html`<div class="jobline"><span>等 ${whose(wish)} 同意</span>${a.sponsor===S.me||admin()?html`<button type="button" class="linkbtn quiet" data-act="askundo" data-id="${a.id}">撤回</button>`:none}</div>`:none}
    ${b&&!done?j?html`<div class="jobline ${j.status}"><span>${jobText(j)}</span>${j.status==='review'&&j.reviewer===S.me?html`<button type="button" class="btn small primary" data-act="openreview" data-id="${j.id}">看草稿</button>`:none}</div>`:t.reviewer===S.me&&b.owner===S.me&&b.active?html`<button type="button" class="btn small" data-act="dispatch" data-id="${t.id}">${icon('send',14)}交给它</button>`:none:none}`)}</div>
  ${a&&wish.owner===S.me?html`<section class="askcard"><header>${avatar(user(a.asker),24)}<b>${a.asker===S.me?'内容改过了，还让 '+wish.name+' 继续吗？':user(a.asker).name+' 想让你的 '+wish.name+' 做这件事'}</b></header><footer>${askActs(a)}<small>${askNote(a)}</small></footer></section>`:none}
  <section class="tsec"><header><h4>说明</h4>${edit?html`<button type="button" class="linkbtn" data-act="taskdetail" data-id="${t.id}">${t.detail?'编辑':'添加'}</button>`:none}</header>${t.detail?html`<div class="md">${markdown(t.detail,{names:S.names,refs:true,tick:edit})}</div>`:html`<p class="hintline">写下验收标准或背景，接手的人会更清楚。</p>`}</section>
  <section class="tsec"><header><h4>最新进展</h4></header>${edit&&!done?html`<textarea name="progress" maxlength="500" rows="2" placeholder="做到哪一步了，还缺什么？离开输入框自动保存" aria-label="最新进展">${noteOf(t)}</textarea>`:html`<p class="${noteOf(t)?'':'hintline'}">${noteOf(t)||'还没有进展记录。'}</p>`}</section>
  <section class="tsec"><header><h4>动态</h4></header><ol class="events">${(d.events||[]).slice(0,30).map(e=>html`<li><time title="${full(e.at)}">${when(e.at)}</time><span><b>${user(e.uid).name}</b> ${e.note}</span></li>`)}${(d.events||[]).some(e=>e.note==='创建了任务')?none:html`<li><time title="${full(t.created)}">${when(t.created)}</time><span><b>${user(t.author).name}</b> 创建了任务</span></li>`}</ol></section>
  <div class="row"><button type="button" class="btn small" data-act="taskdiscuss" data-id="${t.id}">${icon('chat',15)}去聊聊</button><button type="button" class="btn small" data-act="tasklink" data-id="${t.id}">${icon('link',15)}复制链接</button><span class="grow"></span>${t.author===S.me||S.me==='owner'?html`<button type="button" class="btn small danger" data-act="taskremove" data-id="${t.id}">${icon('trash',15)}移除</button>`:none}</div>`)
 const title=$('textarea[name=title]',root);if(title){title.style.height='auto';title.style.height=title.scrollHeight+2+'px'}
}
act({
 task:({id})=>openTask(id),newtask:o=>newTask(o),
 taskmode:({id})=>setPref({mode:id}),taskmine:()=>setPref({mine:!pref().mine}),taskfocus:()=>setPref({mine:true,scope:''}),
 taskscope({id}){setPref({scope:id});go('tasks')},moredone(){shown+=30;paintTasks()},
 taskpick(_,b){const p=pref();menu(b,[['folder','全部频道',()=>setPref({scope:''}),{on:!p.scope}],'-',...S.channels.filter(c=>!c.archived&&!S.meetings.some(m=>m.channel===c.id)).map(c=>[c.parent?'hash':'folder',pathOf(c.id),()=>setPref({scope:c.id}),{on:p.scope===c.id}])],{title:'按频道筛选'})},
 async taskmove({id,to,from}){
  const t=task(id);if(!t||t.status===to)return
  if(to==='done'&&t.bot&&t.reviewer!==S.me)throw Error('AI 做的任务，由 '+user(t.reviewer).name+' 看过才算完成')
  const j=t.bot&&liveJob(t)
  if(to==='done'&&j&&!await ask({title:'确认完成',text:user(t.bot).name+(j.status==='review'?' 的草稿还没发布':' 还没交来结果')+'，标为完成会一起取消。',yes:'确认完成'}))return
  const old=t.status,set=v=>{t.status=v;t.updated=Date.now();if(el?.isConnected&&route.view==='tasks')glide(t.id,paintTasks,from);paintTask()};set(to)
  try{await api('tasks',{id:t.id,status:to});await refresh();if(to==='done')toast('已完成',{kind:'good',label:'撤销',action:()=>run('taskmove',{id,to:old})})}catch(e){from=null;set(old);throw e}
 },
 async tick(_,b){
  const t=drawer&&task(drawer.id);if(!t)return
  const all=$$('[data-act=tick]',b.closest('.md')),old=t.detail,next=tick(old,all.indexOf(b),all.length)
  if(next===null)return run('taskdetail',{id:t.id})
  t.detail=next;paintTask()
  try{await api('tasks',{id:t.id,detail:next});await refresh()}catch(e){t.detail=old;paintTask();throw e}
 },
 taskdetail({id}){
  const t=task(id);dialog({title:'编辑说明',submit:'保存',body:area({label:'说明',name:'detail',value:t.detail||'',rows:9,max:4000,focus:true,hint:'支持 Markdown 和 - [ ] 清单'}),async onsubmit({detail}){
   if((task(id)?.detail||'')!==(t.detail||''))throw Error('其他成员刚刚改过说明，请先复制自己的文字再重新打开')
   await api('tasks',{id:t.id,detail:detail.trim()});await refresh()
  }})
 },
 async taskrelease({id}){await api('tasks',{id:+id,assignee:null});await refresh();good('已放回待认领')},
 async taskremove({id}){
  if(!await ask({title:'移除任务 #'+id,text:'任务会从看板消失，相关聊天记录保留。',yes:'移除',danger:true}))return
  await api('tasks',{id:+id,action:'remove'});drawer?.h.close();await refresh();good('任务已移除')
 },
 async tasklink({id}){if(await copy(location.origin+'/#/tasks/'+id))good('链接已复制')},
 async taskdiscuss({id}){const t=task(id);drawer?.h.close();go('chat/'+t.channel);setTimeout(()=>composer.prefill('任务 #'+t.id+' ').catch(fault),260)},
 // It starts again from the message that gave it the work.
 async workagain({id}){await api('reviews',{action:'dispatch',task:+id});await refresh();good(user(task(id).bot).name+' 会接着做')},
 async dispatch({id}){
  const t=task(id),b=user(t.bot)
  if(!await ask({title:'交给 '+b.name,text:'会在 '+pathOf(t.channel)+' 发出任务标题并叫上 '+b.name+'。'+(working(b)?'':'它'+notYet(b)+'，会先排队。')+terms(b),yes:'交给它'}))return
  await api('reviews',{action:'dispatch',task:t.id});await refresh();good('已交给 '+b.name)
 }
})
on('change',()=>{paintTasks();if(drawer){paintTask();loadEvents()}})
