// The first page: what waits for me, what everybody is on, and a pile of books
// for the work finished in the last seven days. Drafts are reviewed here as well.
import {$,$$,html,none,raw,put,draw,patch,dayKey,when,full,ago,clock,calm,keep,narrow} from './util.js'
import {icon} from './icons.js'
import {mascot} from './art.js'
import {markdown,oneLine} from './markdown.js'
import {S,on,api,user,pathOf,people,bots,myBots,admin,task,refresh,myReviews,asksForMe,mustSign,signers,dueSaved,dueToday,mineTask,save,savedMark,openJobs,setRead,markRead,draftOf,readonly,inboxCount,directCount,unreadTotal,finished,daysAgo} from './store.js'
import {act,run,toast,good,dialog,ask,fault} from './ui.js'
import {avatar,ownerLine,taskRow,dueText,attachment,wordless,order,busyWith,boxes,toneOf,group,queued} from './parts.js'
import {askTitle,askActs,askNote,askTask,askRow,passOn} from './asks.js'
import {madeBy} from './models.js'
import {extraRows,planPart,remind} from './chat.js'
import {ownActs,ownNote} from './own.js'
import {go,route} from './router.js'
import {canPush,needsHome,pushing} from './push.js'
import {firstSteps,firstBox} from './guide.js'

let page,tab='todo',settledPiles=false,learning=false
const feeds={inbox:{list:[],at:0},saved:{list:[],at:0}},feedOf=()=>feeds[tab==='saved'?'saved':'inbox']
export function mountToday(main){
 put(main,html`<section class="page today"><div class="pagebody"><div class="wrap">
  <header class="hero"><div class="hello"><p class="date" id="tdate"></p><h1 id="thello"></h1><p id="tline"></p></div><div class="sum" id="tsum"></div><div class="week" id="week" role="img"></div></header>
  <div class="cols"><section class="todos"><div id="first"></div><div id="bell"></div><nav class="lists" id="itabs" aria-label="查看哪些事"></nav><div id="queue"></div><div id="ibody"></div></section><aside id="around"></aside></div></div></div></section>`)
 page=main.firstElementChild;settledPiles=false;for(const f of Object.values(feeds))f.ready=false
 // Resting on a person lights up their books.
 const dim=who=>{const mine=who&&new Set([who,...S.users.filter(u=>u.owner===who).map(u=>u.id)]);for(const b of $$('.book',page))b.classList.toggle('dim',!!mine&&!mine.has(b.dataset.by))}
 $('#around').addEventListener('pointerover',e=>{if(e.pointerType==='mouse')dim(e.target.closest('[data-p]')?.dataset.p)})
 $('#around').addEventListener('pointerleave',()=>dim())
}

// ---- Seven days as piles of books. The cat sits on today's.
function hop(){const f=$('.f-sit',page);if(!f||calm())return;f.classList.remove('hop');void f.getBoundingClientRect();f.classList.add('hop')}
function paintWeek(){
 const el=$('#week'),days=[6,5,4,3,2,1,0].map(daysAgo),list=finished(days[0])
 if(el.dataset.now!==String(days[6])){el.dataset.now=days[6];settledPiles=false;put(el,html`${days.map((t,i)=>html`<div class="wday ${i===6?'now':''}">${i===6?html`<span class="perch" data-act="pat">${mascot('sit',70)}</span>`:none}<div class="pile"></div><span>${i===6?'今天':'日一二三四五六'[new Date(t).getDay()]}</span></div>`)}`)}
 let added=false
 $$('.pile',el).forEach((pile,i)=>{
  const day=list.filter(x=>x.at>=days[i]&&!(x.at>=days[i+1])).slice(-36)
  pile.style.setProperty('--h',Math.max(4,Math.min(12,Math.floor((i===6?120:176)/Math.max(1,day.length))))+'px')
  patch(pile,day.map(x=>[x.task?'t'+x.task:'m'+x.mid,html`<i class="book ${toneOf(user(x.by))}" data-by="${x.by}" data-act="${x.task?'task':'jump'}" data-id="${x.task||x.mid}" data-tip="${user(x.by).name}　${oneLine(x.text,22)}"></i>`]))
  for(const b of pile.children)if(!b.known){b.known=true;if(settledPiles&&!calm()){b.classList.add('drop');added=true}}
 })
 if(added)hop()
 settledPiles=true
 el.setAttribute('aria-label','最近 7 天一起完成 '+list.length+' 件事')
 draw($('#tsum'),list.length?html`<b>${list.length}</b>最近 7 天一起完成`:html`第一本书，<br>等你来放`)
}

// ---- Things that wait for me, settled right where they stand
// Earlier words a request points at. Each version is fetched once.
const words=new Map()
function said(id,version=''){
 const key=id+' '+version
 if(!words.has(key)){words.set(key,null);api('messages?limit=1&before='+(id+1)+'&after='+(id-1)).then(({messages:[m]})=>{if(m?.id===id){words.set(key,m);paintToday(false)}}).catch(()=>words.delete(key))}
 return words.get(key)
}
const item=({face,title,from,body=none,acts=none,side=none})=>html`<div class="todo"><div><div class="in">${face}<div class="grow"><h3><span>${title}</span></h3><p class="from">${from}</p>${body}${acts===none?none:html`<div class="acts">${acts}</div>`}</div>${side===none?none:html`<div class="side-act">${side}</div>`}</div></div></div>`
const place=(channel,mid)=>html`<button type="button" class="plain" data-act="${mid?'jump':'open'}" data-id="${mid||channel}">${pathOf(channel)}</button>`
function askItem(a){
 const m=a.task?null:said(a.source,a.mark),q=m?.reply&&said(m.reply,a.mark),t=a.task&&task(a.task)
 return item({face:avatar(user(a.asker===S.me?a.bot:a.asker),36),title:askTitle(a),from:html`${place(a.channel,a.source)} · ${ago(a.created)}`,
  body:t?askTask(t):m?html`<p class="say quoted">${q?html`<small>回复 ${user(q.author).name}：${oneLine(q.text,200)}</small>`:none}${oneLine(m.text,220)}</p>`:none,acts:html`${askActs(a)}<small>${askNote(a)}</small>`})
}
// A colleague would like to ask my AI in private. I read along.
const chairItem=a=>item({face:avatar(user(a.who),36),title:user(a.who).name+' 想私下问你的 '+user(a.bot).name,from:html`<button type="button" class="plain" data-act="ownopen" data-id="${a.talk}">私聊</button> · ${ago(a.created)}`,body:html`<p class="say quoted">${oneLine(a.text,220)}</p>`,acts:html`${ownActs(a)}<small>${ownNote(a.bot)}</small>`})
function draftItem(j){
 const d=draftOf(j),b=user(j.bot),t=j.task&&task(j.task),from=user(S.asks.find(a=>a.job===j.id)?.asker||j.author)
 const what=j.mode==='plan'?'拆好了这个项目':d?.filename?'写好了文件 '+d.filename:t?'写好了「'+oneLine(t.title,30)+'」':from.id===S.me||from.id===b.id?'写好了回答':'写好了给 '+from.name+' 的回答'
 return item({face:avatar(b,36),title:b.name+' '+what,from:html`${place(j.channel,j.source)} · ${ago(j.updated)}${madeBy(j)?' · '+madeBy(j):''}`,
  body:d?html`<div class="say md clip">${markdown(d.text,{names:S.names,refs:true})}</div>${d.plan?planPart(d.plan):none}${passOn(d,j.id)}`:html`<div class="skeleton"><i></i><i></i></div>`,
  acts:html`<button type="button" class="btn primary small" data-act="publish" data-id="${j.id}" ${d?none:html`disabled`}>${d?.plan?'确认分工并发布':'发布'}</button><button type="button" class="btn small" data-act="reviewedit" data-id="${j.id}" ${d?none:html`disabled`}>修改</button><button type="button" class="btn small ghost" data-act="jobcancel" data-id="${j.id}">不采用</button><small>只有你能看到</small>`})
}
function mentionItem(m){
 extraRows.set(m.id,m)
 const u=user(m.author)
 return item({face:avatar(u,36),title:wordless(m)?u.name+' 共享了 '+attachment(m).name:oneLine(m.text,160),from:html`${u.name} · ${place(m.channel,m.id)} · ${ago(m.created)}`,
  side:html`${readonly(m.channel)?none:html`<button type="button" class="btn small" data-act="nod" data-id="${m.id}" title="回应 👍">👍 好</button><button type="button" class="btn small" data-act="reply" data-id="${m.id}">回复</button>`}<button type="button" class="btn small ghost" data-act="seenit" data-id="${m.id}">知道了</button>`})
}
function voteItem(p){
 const u=user(p.author),left=p.closes&&p.closes-Date.now(),quick=!p.multi&&p.options.length<=5&&p.options.every(o=>o.length<=18)
 return item({face:avatar(u,36),title:p.question,from:html`${u.name} 发起的投票 · ${place(p.channel,p.id)}${left?left<3600_000?' · 不到一小时截止':left<86400_000?' · 还剩 '+Math.round(left/3600_000)+' 小时':' · '+full(p.closes)+' 截止':''}`,
  acts:quick?html`${p.options.map((o,i)=>html`<button type="button" class="btn small" data-act="castvote" data-id="${p.id}" data-pick="${i}">${o}</button>`)}`:html`<button type="button" class="btn small" data-act="jump" data-id="${p.id}">去投票</button>`})
}
const signItem=m=>item({face:html`<span class="rowicon">${icon('meeting',19)}</span>`,title:'确认「'+m.title+'」的纪要',from:user(m.host).name+' 主持 · '+m.confirmed.length+'/'+signers(m).length+' 人已确认',side:html`<button type="button" class="btn small primary" data-act="meeting" data-id="${m.channel}">核对并确认</button>`})
const remindItem=s=>item({face:avatar(user(s.author),36),title:oneLine(s.text,160),from:html`你设的提醒 · ${place(s.channel,s.mid)} · ${full(s.remind)}`,side:html`<button type="button" class="btn small" data-act="snooze" data-id="${s.mid}">稍后</button><button type="button" class="btn small" data-act="reminddone" data-id="${s.mid}">知道了</button>`})
const dueItem=t=>{const d=dueText(t);return item({face:html`<span class="slot"><button type="button" class="check" data-act="taskmove" data-id="${t.id}" data-to="done" aria-label="标记完成" title="标记完成">${icon('check',14)}</button></span>`,title:html`<button type="button" class="plain" data-act="task" data-id="${t.id}">${t.title}</button>`,from:html`你的任务 · <em class="${d.kind}">${d.note}</em>`})}
const unread=()=>feeds.inbox.list.filter(m=>{const r=S.reads[m.channel];return r&&m.id>r.seen})
const queue=()=>[...asksForMe().map(a=>['a'+a.id,askItem(a)]),...S.own.asked.map(a=>['o'+a.id,chairItem(a)]),...myReviews().map(j=>['d'+j.id,draftItem(j)]),...S.meetings.filter(mustSign).map(m=>['s'+m.channel,signItem(m)]),...unread().map(m=>['m'+m.id,mentionItem(m)]),...S.votes.map(p=>['v'+p.id,voteItem(p)]),...dueSaved().map(s=>['r'+s.mid,remindItem(s)]),...dueToday().sort(order).map(t=>['t'+t.id,dueItem(t)])]
// A settled row is ticked, struck through and folded away.
const leave=n=>{const fast=calm();n.inert=true;n.classList.add('ok');$('.check',n)?.classList.add('on');setTimeout(()=>n.classList.add('gone'),fast?0:560);setTimeout(()=>{n.remove();if(page?.isConnected)paintToday(false)},fast?0:900)}

// A phone hears nothing once the page is closed, unless its owner turns that on.
const bell=()=>(narrow()?canPush():false)||needsHome()?!pushing()&&!keep.get('notify',false)&&!keep.get('bell')&&(needsHome()||Notification.permission!=='denied'):false
const bellTip=()=>html`<div class="belltip">${icon('bell',20)}<span class="grow"><b>锁着屏也能收到提醒</b><small>有人叫你，或者 AI 等你看的时候</small></span><button type="button" class="btn small primary" data-act="bellon">打开</button><button type="button" class="iconbtn" data-act="belloff" aria-label="不用了" title="不用了">${icon('close',17)}</button></div>`

// ---- Lists behind the other tabs
const msgRow=(m,{note=none}={})=>{
 extraRows.set(m.id,m)
 const r=S.reads[m.channel],fresh=r&&m.id>r.seen,s=savedMark(m.id)
 return html`<article class="inrow ${fresh?'fresh':''}">${avatar(user(m.author),36)}<button type="button" class="grow" data-act="jump" data-id="${m.id}"><span class="top"><b>${user(m.author).name}</b><small>${pathOf(m.channel)}</small><time title="${full(m.created)}">${when(m.created)}</time></span><span class="text">${wordless(m)?'共享了 '+attachment(m).name:oneLine(m.text,220)}</span>${note}</button>
  <span class="tools">${readonly(m.channel)?none:html`<button type="button" class="iconbtn" data-act="reply" data-id="${m.id}" title="回复" aria-label="回复">${icon('reply',17)}</button>`}<button type="button" class="iconbtn ${s?'on':''}" data-act="savemsg" data-id="${m.id}" title="${s?'取消收藏':'收藏'}" aria-label="收藏">${icon('save',17)}</button></span></article>`
}
const jobName={queued:'排队中',working:'正在写',review:'等人确认',failed:'没写成'}
const jobRow=j=>{const b=user(j.bot),own=b.owner===S.me,from=user(S.asks.find(a=>a.job===j.id)?.asker||j.author);return html`<article class="inrow">${avatar(b,36)}<button type="button" class="grow" ${j.source?html`data-act="jump" data-id="${j.source}"`:html`data-act="open" data-id="${j.channel}"`}><span class="top"><b>${b.name}</b><small>${ownerLine(b)}</small><i class="tag ${j.status}">${j.status==='queued'?queued(b):jobName[j.status]}</i></span><span class="text">${from.name} 提出 · ${pathOf(j.channel)}${j.model?' · '+j.model:''}</span></button><span class="tools">${own&&j.author===S.me&&['failed','working'].includes(j.status)?html`<button type="button" class="btn small" data-act="jobretry" data-id="${j.id}">重试</button>`:none}${j.status==='review'&&j.reviewer===S.me?html`<button type="button" class="btn small" data-act="openreview" data-id="${j.id}">看一下</button>`:none}${j.reviewer===S.me||j.author===S.me||admin()?html`<button type="button" class="btn small ghost" data-act="jobcancel" data-id="${j.id}">${{review:'不采用',failed:'算了'}[j.status]||'停下'}</button>`:none}</span></article>`}
const quiet=(kind,title,text,mood='')=>html`<div class="rest">${mascot(kind,kind==='nap'?168:118,mood)}<b>${title}</b><p>${text}</p></div>`
async function loadFeed(more=false){
 const kind=tab==='saved'?'saved':'inbox',f=feeds[kind],at=++f.at,last=more&&f.list.at(-1)?.id
 // A refresh keeps everything that was already loaded by hand.
 const limit=more?30:Math.min(100,Math.max(30,f.list.length)),{messages}=await api('messages?'+kind+'=1&limit='+limit+(last?'&before='+last:''))
 if(at!==f.at)return
 const list=messages.slice().reverse();f.list=more?f.list.concat(list):list;f.more=messages.length===limit;f.ready=true
 paintToday(false)
}
function lists(box){
 const wait=html`<div class="skeleton page"><i></i><i></i><i></i></div>`
 if(tab==='jobs'){
  const now=openJobs(),past=S.asks.filter(a=>a.status!=='declined').slice(0,30)
  return draw(box,now.length||past.length?html`${now.length?group('正在进行',now.length,html`<div class="rows">${now.map(jobRow)}</div>`):none}${past.length?group('谁请谁帮了忙',0,html`<div class="rows">${past.map(askRow)}</div>`):none}`:quiet('nap','AI 同事们都闲着','在聊天里 @ 它们，或者把任务交给它们。','asleep'))
 }
 const feed=feedOf()
 if(!feed.ready&&!feed.list.length)return draw(box,wait)
 const list=tab==='saved'?feed.list.filter(m=>savedMark(m.id)):feed.list
 draw(box,list.length?html`<div class="rows">${list.map(m=>{const s=savedMark(m.id);return msgRow(m,{note:tab==='saved'&&s?.remind?html`<span class="chip due ${s.remind<=Date.now()?'late':''}">${icon('clock',13)}${s.remind<=Date.now()?'到时间了':full(s.remind)+' 提醒'}</span>`:none})})}</div>${feed.more?html`<button type="button" class="btn block" data-act="inmore">加载更多</button>`:none}`:tab==='saved'?quiet('head','还没有收藏','把鼠标移到消息上，点书签就能收起来。'):quiet('head','还没有人提到你','别人 @ 你或回复你的话会出现在这里。'))
}

// ---- The side: people and AIs at work, then the coming days
function around(){
 const who=people().filter(u=>u.id!==S.me),seats=bots().filter(b=>S.jobs.some(j=>j.bot===b.id&&['queued','working','review'].includes(j.status))||S.own.busy.some(j=>j.bot===b.id))
 const row=u=>{const w=busyWith(u),n=w.task&&boxes(w.task),d=w.task&&dueText(w.task);return html`<button type="button" class="doing" data-act="who" data-id="${u.id}" data-p="${u.id}">${avatar(u,36,{dot:u.kind!=='bot'})}<span class="grow"><b>${u.name}${u.kind==='bot'?html`<small>${u.owner===S.me?'我的 AI':ownerLine(u)}</small>`:none}</b><span class="${w.you?'you':''}">${w.later?'接下来：':''}${w.text||'手上没有任务'}</span>${n?html`<progress max="${n[1]}" value="${n[0]}" aria-label="完成 ${n[0]}/${n[1]}"></progress>`:d?.kind==='late'?html`<small class="late">${d.note}</small>`:none}</span></button>`}
 const live=S.meetings.filter(m=>m.status==='active'),next=S.tasks.filter(t=>t.status!=='done'&&t.due>dayKey()&&t.due<=dayKey(Date.now()+14*86400_000)).sort(order),days=[...new Set(next.map(t=>t.due))].slice(0,4)
 return html`<h2>大家在做什么</h2>${[...who,...seats].slice(0,9).map(row)}${!who.length&&!seats.length?html`<p class="hintline">群里还只有你。${admin()?html`<button type="button" class="linkbtn" data-act="invite">邀请朋友</button>`:none}</p>`:none}
  ${live.length||days.length?html`<h2 class="gap">接下来</h2>${live.map(m=>html`<button type="button" class="soon" data-act="open" data-id="${m.channel}"><span class="dt"><span class="onair"><i></i><i></i><i></i></span></span><span class="grow"><b>${m.title}</b><small>会议进行中，点这里进去</small></span></button>`)}${days.map(d=>{const t=new Date(d+'T00:00');return html`<div class="soon"><span class="dt">${t.getDate()}<small>周${'日一二三四五六'[t.getDay()]}</small></span><span class="grow">${next.filter(x=>x.due===d).slice(0,3).map(x=>html`<button type="button" data-act="task" data-id="${x.id}"><b>${x.title}</b><small>${x.assignee?user(x.assignee).name:x.bot?user(x.bot).name:'待认领'}</small></button>`)}</span></div>`})}`:none}`
}
export function paintToday(load=true){
 if(!page?.isConnected||route.view!=='inbox')return
 const n=inboxCount(),done=finished(daysAgo(0)).reverse(),d=new Date(),h=d.getHours()
 $('#tdate').textContent=(d.getMonth()+1)+' 月 '+d.getDate()+' 日　星期'+'日一二三四五六'[d.getDay()]
 $('#thello').textContent=(h<5?'夜深了':h<11?'早上好':h<13?'中午好':h<18?'下午好':'晚上好')+'，'+user(S.me).name
 $('#tline').textContent=n?'还有 '+n+' 件事等你处理'+(done.length?'，今天大家完成了 '+done.length+' 件。':'。'):done.length?'今天大家完成了 '+done.length+' 件，可以收工了。':'现在没有等你处理的事。'
 const first=firstSteps(),settling=first.some(s=>!s[4])
 // One thing at a time: the bell waits until the first steps are done.
 paintWeek();draw($('#around'),around());draw($('#first'),settling?firstBox(first):none);draw($('#bell'),bell()&&!settling?bellTip():none)
 if(learning&&first.length&&!settling){keep.set('settled',1);good('三件都做过了，你已经会用了')}
 learning=settling
 draw($('#itabs'),html`${[['todo','等你处理',n],['mentions','提到我',tab==='todo'?0:directCount()],['saved','收藏',0],['jobs','AI 往来',0]].map(([k,t,c])=>html`<button type="button" data-act="itab" data-id="${k}" class="${tab===k?'on':''}" ${tab===k?html`aria-current="true"`:none}>${t}${c?html`<b>${c}</b>`:none}</button>`)}<span class="grow"></span>${unreadTotal()?html`<button type="button" class="linkbtn quiet" data-act="readall">全部已读</button>`:none}`)
 if(load&&tab!=='jobs')loadFeed().catch(fault)
 const list=$('#queue'),box=$('#ibody');list.hidden=tab!=='todo'
 if(tab!=='todo')return lists(box)
 patch(list,queue(),leave)
 if(settling&&!n&&!done.length)$('#tline').textContent='新工位已经给你留好了。'
 const due=new Set(dueToday().map(t=>t.id)),mine=S.tasks.filter(t=>t.status!=='done'&&mineTask(t)&&!due.has(t.id)).sort(order)
 draw(box,html`${list.childElementCount?none:feeds.inbox.ready?settling?none:quiet('nap','都处理完了','有新的事，小橘会叫你。','asleep'):html`<div class="skeleton page"><i></i><i></i><i></i></div>`}
  ${mine.length?group('手上的任务',mine.length,html`<div class="rows">${mine.slice(0,5).map(t=>taskRow(t))}</div>`,html`<button type="button" class="linkbtn quiet" data-act="mytasks">看全部</button>`):none}
  ${done.length?group('今天完成',done.length,html`${done.slice(0,8).map(x=>html`<button type="button" class="logrow" data-act="${x.task?'task':'jump'}" data-id="${x.task||x.mid}">${avatar(user(x.by),24)}<span class="grow">${user(x.by).name}　${oneLine(x.text,60)}</span><time>${clock(x.at)}</time></button>`)}`):none}`)
}
act({
 itab({id}){tab=id;$('#ibody').drawn=null;paintToday()},inmore:()=>loadFeed(true),
 async readall(){await setRead({all:true});good('已全部标为已读')},
 async reminddone({id}){await save(+id,true)},snooze:({id})=>remind({id:+id}),
 async bellon(){if(needsHome())return go('settings/notify');await run('notifyon');paintToday(false)},belloff(){keep.set('bell',1);paintToday(false);toast('以后可以在 设置 → 通知 里打开')},
 mytasks(){run('taskfocus');go('tasks')},mylook:()=>go('settings/profile'),stepsoff(){keep.set('settled',1);paintToday(false)},pat:()=>{const f=$('.f-sit',page);f.classList.add('happy');setTimeout(()=>f.classList.remove('happy'),1100);hop()},
 async nod({id}){const m=extraRows.get(+id);await api('react',{id:+id,emoji:'👍'});await markRead(m.channel,m.id)},
 async seenit({id}){const m=extraRows.get(+id);await markRead(m.channel,m.id)},
 async castvote({id,pick}){await api('polls',{id:+id,choices:[+pick]});await refresh()}
})

// ---- Reviewing drafts
const jobById=id=>{const j=S.jobs.find(j=>j.id===+id);if(!j)throw Error('这个请求已经结束了');return j}
// Settled from this page, so its own window needs no notice about it.
const settled=new Set()
async function settle(j,data){settled.add(j.id);try{await api('reviews',{id:j.id,version:j.version,...data})}catch(e){settled.delete(j.id);throw e}}
export async function openReview(id){
 const j=jobById(id),b=user(j.bot),stamp={id:j.id,version:j.version}
 const r=draftOf(j)||await api('reviews',{...stamp,action:'view'})
 const h=dialog({title:b.name+' 的'+(j.mode==='plan'?'分工提案':r.filename?'文件':'草稿'),wide:'wide',submit:j.mode==='plan'?'确认分工并发布':'发布到 '+pathOf(j.channel),body:html`<div class="reviewgrid"><div>${r.source?html`<blockquote class="preview"><b>原来的问题</b><p>${oneLine(r.source,400)}</p></blockquote>`:none}
   <label class="field"><span>${r.filename?'文件内容 · '+r.filename:'正文'}</span><textarea name="text" rows="14" maxlength="24000" required>${raw('\n')}${r.text}</textarea></label></div>
   <div class="previewpane"><span class="cap">大家会看到</span><div class="md" id="rpreview"></div></div></div>${r.plan?planPart(r.plan):none}${passOn(r,j.id)}
   <p class="hintline">${ownerLine(b)}${madeBy(j)?' · '+madeBy(j):''}${r.history?.length?' · 参考了 '+r.history.map(n=>'#'+n).join('、'):''}。发布后会写明由你审阅。</p>`,
  foot:html`<button type="button" class="btn danger" data-act="jobcancel" data-id="${j.id}">不采用</button>`,
  async onsubmit({text}){await settle(j,{action:'approve',text});await refresh();released(j)}})
 h.el.dataset.job=j.id+':'+j.version
 const show=()=>put($('#rpreview',h.el),r.filename&&!/\.md$/i.test(r.filename)?html`<pre>${h.form.elements.text.value}</pre>`:markdown(h.form.elements.text.value,{names:S.names,refs:true}));h.form.elements.text.oninput=show;show()
}
const shut=()=>{for(const d of $$('dialog[open][data-job]'))d.close()}
async function publish(id,hand){
 const j=jobById(id),d=draftOf(j);if(!d)return
 if(d.plan&&!await ask({title:'确认分工并发布',text:'会建立 '+d.plan.length+' 个子频道和对应任务，所有成员可见。',yes:'确认发布'}))return
 const open=$('dialog[open][data-job^="'+j.id+':"] textarea[name=text]')
 await settle(j,{action:'approve',text:open?.value||d.text,...(hand?{}:{hand:false})});shut();await refresh();released(j)
}
// The work is out. Whoever checks the task may close it with the same breath.
const released=j=>{const t=j.task&&task(j.task);toast('已发布',{kind:'good',...(t&&t.status!=='done'&&t.reviewer===S.me?{label:'任务也完成了',action:()=>run('taskmove',{id:t.id,to:'done'})}:{})})}
act({
 openreview:({id})=>openReview(id),reviewedit:({id})=>openReview(id),
 publish:({id})=>publish(id,true),publishonly:({id})=>publish(id,false),
 async jobcancel({id}){
  const j=jobById(id),draft=j.status==='review'
  if(draft&&!await ask({title:'不采用这份草稿',text:'草稿会作废，不会发到频道。',yes:'不采用',danger:true}))return
  await settle(j,{action:'cancel'});shut();await refresh()
  if(!draft)good({working:'停下了，已经用掉的额度收不回来',queued:'停下了，没有用到额度'}[j.status]||'好的，先放着')
 },
 async jobretry({id}){
  const j=jobById(id);if(!await ask({title:'重新请求',text:'旧回复会失效，再次调用可能消耗你的模型额度。',yes:'重新请求'}))return
  await api('reviews',{id:j.id,version:j.version,action:'retry'});await refresh();good('已重新排队')
 }
})
// A draft that changed or was settled elsewhere must not be approved from an old window.
on('change',()=>{
 for(const d of $$('dialog[open][data-job]')){const [id,v]=d.dataset.job.split(':');if(!settled.has(+id)&&!S.jobs.some(j=>j.id===+id&&j.version===+v&&j.status==='review')){d.close();toast('这份草稿已被处理或更新')}}
 paintToday()
})
on('reads',()=>paintToday(false));on('presence',()=>paintToday(false))
