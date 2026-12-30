// The private room: a person and their own AIs, several models side by side.
// The same view holds a chair at a colleague's AI, for questions about work.
// Nothing said in here reaches a channel unless its owner sends it there.
import {$,$$,html,tr,rich,none,put,draw,patch,make,keep,debounce,narrow,touch,calm,clock,full,mid,when,copy} from './util.js'
import {icon} from './icons.js'
import {mascot} from './art.js'
import {markdown,nameBook,oneLine} from './markdown.js'
import {workIn,nameFor} from './work.js'
import {known as told} from './lang.js'
import {S,on,emit,api,user,myBots,bots,working,isDot,reachOf,openChannels,pathOf,refresh,nudge} from './store.js'
import {act,run,toast,good,dialog,ask,menu,pop,area,choose,field,options,fault} from './ui.js'
import {avatar,badge,whyLong,absent,notYet,queued,writing} from './parts.js'
import {depth,canPick,modelNow} from './models.js'
import {ownPlan,spends,reachText} from './asks.js'
import {go,route} from './router.js'

const most=8,running=new Set(['waiting','queued','working'])
let view=null,talks=null,visits=[],used={},past=null,old={posts:[],jobs:[]},stamp=0,chair='',feed,scroller,el,box,list=null,composing=false,sending=null,ready=false

// ---- Who sits at the table
const offers=bot=>S.models[bot]?.list||[]
const modelIn=c=>offers(c.bot).find(m=>m.id===c.model)
const level=(m,effort)=>m?m.efforts.includes(effort)?effort:m.effort||'':''
let crew
const keepCrew=list=>{crew=list;keep.set('crew.'+S.me,list)}
// Nobody was picked yet: the own AIs that are online, each as its owner set it.
// A client's own depth can be the dearest there is, so the model's usual one counts.
function usual(b){
 const m=S.models[b.id],id=m?.model||m?.own?.model||'',p=offers(b.id).find(x=>x.id===id)
 return p?{bot:b.id,model:id,effort:m.model?level(p,m.effort):p.effort||''}:{bot:b.id,model:'',effort:''}
}
function first(){
 // A Dot takes minutes and runs elsewhere, so it is not the first to be asked.
 const mine=myBots().filter(b=>b.paired).sort((a,b)=>isDot(a)-isDot(b)),here=mine.filter(working),list=(here.length?here:mine).slice(0,3).map(usual),[one]=list
 // With nothing but models on the own computer, two of them can be compared at once. That costs nothing.
 if(list.length===1&&user(one.bot).provider==='local'){const other=offers(one.bot).find(m=>m.id!==one.model);if(other)list.push({bot:one.bot,model:other.id,effort:''})}
 return list
}
function lineup(){
 crew??=keep.get('crew.'+S.me)
 const fit=(crew||past||[]).filter(c=>{const b=user(c.bot);return b.kind==='bot'&&b.active&&b.owner===S.me&&(!c.model||modelIn(c))})
 return fit.length?fit:first()
}
function labels(list){
 const plain=list.map(c=>modelIn(c)?.name||user(c.bot).name)
 return plain.map((n,i)=>plain.indexOf(n)!==plain.lastIndexOf(n)?tr`${n}（${user(list[i].bot).name}）`:n)
}
const same=(a,b)=>a.bot===b.bot&&a.model===b.model
// Every model that can be asked by name: the line-up, earlier guests, and then
// all the others. Two AIs may offer the same one.
function known(){
 const now=lineup(),names=labels(now),out=new Map(names.map((n,i)=>[n,now[i]]))
 const add=(n,c)=>{if([...out.values()].some(x=>same(x,c)))return;if(out.has(n))n=tr`${n}（${user(c.bot).name}）`;if(!out.has(n))out.set(n,c)}
 for(const p of posts().toReversed())for(const c of p.crew||[])if(user(c.bot).owner===S.me)add(c.name,{bot:c.bot,model:c.use?.model||'',effort:c.use?.effort||''})
 for(const b of myBots())if(b.paired){const all=offers(b.id);for(const m of all)add(m.name,{bot:b.id,model:m.id,effort:m.effort||''});if(!all.length)add(b.name,{bot:b.id,model:'',effort:''})}
 return out
}
// The name of an AI works as well: as it sits in the line-up, or as it is
// usually set.
function names(){
 const out=known()
 for(const b of myBots())if(b.paired&&!out.has(b.name))out.set(b.name,lineup().find(c=>c.bot===b.id)||usual(b))
 return out
}
const book=()=>other()?null:nameBook([...names().keys()].map(name=>({name,kind:'bot'})))
// A name in the text asks only that one.
function called(text=draft().text){
 const all=names(),b=book(),named=b?[...new Set([...text.matchAll(b.pattern)].map(m=>m[1]))]:[]
 return named.map(n=>all.get(n)).filter((c,i,l)=>l.findIndex(x=>same(x,c))===i).slice(0,most)
}
const aimed=text=>{const c=called(text);return c.length?c:lineup()}

// ---- What is open
const posts=()=>[...old.posts,...(view?.posts||[])]
const jobs=()=>[...old.jobs,...(view?.jobs||[])]
const host=()=>!!view?.talk&&view.talk.owner!==S.me
const other=()=>view?.talk?.seat||chair
const where=()=>String(view?.talk?.id||(chair?'with-'+chair:'new'))
const busyHere=()=>jobs().filter(j=>running.has(j.status))
// A signal that comes while something is being fetched waits for its turn, so it
// never takes the place of a talk that is just being opened.
let loading=0,late=false
async function load(id=0){
 const n=++stamp;loading++
 let d;try{d=await api('own?talk='+(id||0))}finally{if(!--loading&&late){late=false;again()}}
 if(n!==stamp)return false
 if(view?.talk?.id!==(d.talk?.id))old={posts:[],jobs:[]}
 const start=d.posts[0]?.id??0
 // Older pages stay, whatever is on the newest one is taken from it.
 old={posts:old.posts.filter(p=>p.id<start),jobs:old.jobs.filter(j=>!d.jobs.some(x=>x.id===j.id))}
 talks=d.talks;visits=d.visits;used=d.used;S.own=d.own;past=d.crew?.map(c=>({bot:c.bot,model:c.use?.model||'',effort:c.use?.effort||''}));view={talk:d.talk,posts:d.posts,jobs:d.jobs,more:old.posts.length?view.more:d.more}
 return true
}
// Titles of the own talks for the search box, fetched the first time.
export const ownTopics=()=>(talks||[]).filter(t=>!t.seat)
export const ownWarm=()=>talks?null:load(0).catch(()=>{})
export async function openOwn(){
 const id=route.id
 if(!id){
  await load(0);view=null
  const last=talks.find(t=>!t.seat)
  if(!narrow())return go('own/'+(last?.id||'new'),{replace:true})
  return emit('own-lists')
 }
 if(id.startsWith('with-')){
  const b=user(id.slice(5));if(b.kind!=='bot'||isDot(b)&&b.owner!==S.me)return go('own',{replace:true})
  if(b.owner===S.me)return go('own/new',{replace:true})
  if(!talks)await load(0)
  const t=talks.find(t=>t.seat===b.id);if(t)return go('own/'+t.id,{replace:true})
  if(chair!==b.id||view?.talk){chair=b.id;await load(0)}
 }else{
  chair=''
  try{if(!await load(id==='new'?0:Number(id)||0))return}
  catch(e){if(e.status!==404&&e.status!==400)throw e;toast(tr`这段对话已经不在了`);return go('own',{replace:true})}
 }
 if(route.view!=='own'||route.id!==id)return
 ready=true;paintOwn();emit('own-lists')
 landing();if(!touch())focusOwn()
}
const again=debounce(async()=>{
 if(route.view!=='own'||!S.ready)return nudge()
 if(loading){late=true;return}
 try{if(await load(view?.talk?.id||0)){paintOwn();emit('own-lists')}}
 catch(e){if(e.status===404){view=null;go('own',{replace:true})}}
},60)
on('own',again)

// ---- The list beside it
const running_=t=>t.busy?html`<i class="ellipsis"><i></i><i></i><i></i></i>`:none
export function ownSide(phone){
 if(!talks)return html`<div class="skeleton"><i></i><i></i><i></i></div>`
 const here=id=>route.view==='own'&&String(id)===String(route.id),mine=talks.filter(t=>!t.seat),others=bots().filter(b=>b.owner!==S.me&&(b.paired&&!isDot(b)||talks.some(t=>t.seat===b.id)))
 const row=t=>html`<button type="button" class="chan topic1 ${here(t.id)?'on':''} ${t.fresh?'fresh':''}" data-act="ownopen" data-id="${t.id}" ${here(t.id)?html`aria-current="page"`:none}><span class="cicon">${icon('chat',phone?20:16)}</span><span class="grow"><span class="cname">${t.title||tr`新话题`}</span>${phone?html`<span class="cline">${t.busy?tr`正在回答`:tr`更新于 ${mid(when(t.updated))}`}</span>`:none}</span>${running_(t)}${t.fresh&&!here(t.id)?badge(t.fresh):none}</button>`
 return html`<h2><span class="grow">${tr`我和我的 AI`}</span></h2>
  ${myBots().some(b=>b.paired)||mine.length?html`<button type="button" class="chan newtalk ${here('new')?'on':''}" data-act="ownnew"><span class="cicon">${icon('plus',phone?20:16)}</span><span class="grow"><span class="cname">${tr`新话题`}</span>${phone?html`<span class="cline">${tr`几个模型一起答，也可以派活`}</span>`:none}</span></button>`:html`<button type="button" class="chan newtalk" data-act="addbot"><span class="cicon">${icon('bot',phone?20:16)}</span><span class="grow"><span class="cname">${tr`接入我的 AI`}</span>${phone?html`<span class="cline">${tr`接上就能在这里问它、给它派活`}</span>`:none}</span></button>`}
  ${mine.map(row)}
  ${others.length?html`<h2><span class="grow">${tr`问别人的 AI`}</span></h2>${others.map(b=>{const t=talks.find(t=>t.seat===b.id),r=reachOf(b),on=here(t?.id||'with-'+b.id);return html`<button type="button" class="airow ${on?'on':''}" data-act="ownchair" data-id="${b.id}" title="${tr`${user(b.owner).name} 的 AI`}">${avatar(b,phone?36:24)}<span class="grow"><b>${b.name}</b><small>${phone?reachText(b,r):user(b.owner).name}</small></span>${t?running_(t):none}${t?.fresh&&!on?badge(t.fresh):r.how==='closed'?html`<span class="st">${r.own?tr`本人专用`:tr`不接{#chip}`}</span>`:none}</button>`})}`:none}
  ${visits.length?html`<h2><span class="grow">${tr`来问我的 AI`}</span></h2>${visits.map(v=>{const n=S.own.asked.filter(a=>a.talk===v.id).length;return html`<button type="button" class="airow ${here(v.id)?'on':''}" data-act="ownopen" data-id="${v.id}">${avatar(user(v.owner),phone?36:24)}<span class="grow"><b>${user(v.owner).name}</b><small>${tr`问 ${user(v.seat).name}{#row}`}</small></span>${n?html`<span class="st you">${tr`等你点头`}</span>`:running_(v)}</button>`})}`:none}`
}

// ---- One answer
const pickOf=j=>{const m=j.pick&&offers(j.bot).find(x=>x.id===j.pick.model);return j.pick?depth(level(m,j.pick.effort)||j.pick.effort):''}
const how=b=>isDot(b)?tr`怎么让它听`:tr`怎么打开`
const tickers=j=>html`<time data-since="${j.updated}"></time>`
function status(j){
 const b=user(j.bot),own=b.owner===S.me
 if(j.status==='waiting')return host()?none:html`<p class="wait">${icon('clock',15)}<span>${tr`等 ${user(b.owner).name} 同意，同意以后就会回答。`}</span></p>`
 if(j.status==='declined')return html`<p class="wait">${icon('info',15)}<span>${j.how==='late'?tr`等得太久，这个问题过期了。`:tr`${user(b.owner).name} 这次没有同意。`}</span></p>`
 if(j.status==='queued')return working(b)||!own&&b.paired?html`<p class="wait">${icon('clock',15)}<span>${isDot(b)?queued(b):tr`排队中`}</span></p>`:html`<p class="wait off">${icon('clock',15)}<span>${isDot(b)?tr`${b.name} 还没开始听群里的消息。开始以后，它会接着回答。`:tr`${b.name} 没开机。打开以后，它会接着回答。`}${own?html`<button type="button" class="linkbtn" data-act="howai" data-id="${b.id}">${how(b)}</button>`:none}</span></p>`
 // A Dot may have stopped to ask its owner, over there.
 if(j.status==='working'&&isDot(b))return html`<p class="wait on"><i class="ellipsis"><i></i><i></i><i></i></i><span>${writing(b)}</span>${tickers(j)}${own?html`<small data-late="${j.updated}" hidden>${tr`还没回来？去 ChatGPT 看看，它可能在等你点头。`}</small>`:none}</p>`
 if(j.status==='working')return own&&!working(b)?html`<p class="wait off">${icon('warn',15)}<span>${tr`${b.name} 断线了，不知道有没有写完。`}${host()?none:html`<button type="button" class="linkbtn" data-act="ownagain" data-id="${j.id}">${tr`重新回答`}</button>`}</span></p>`:html`<p class="wait on"><i class="ellipsis"><i></i><i></i><i></i></i><span>${tr`正在写`}</span>${tickers(j)}</p>`
 const note=j.status==='failed'?whyLong(j.note,b):tr`已经停下。`
 return html`<p class="wait ${j.status==='failed'?'bad':''}">${icon(j.status==='failed'?'warn':'info',15)}<span>${note}${host()||other()?none:html`<button type="button" class="linkbtn" data-act="ownredo" data-id="${j.id}" aria-haspopup="menu">${tr`再试一次`}${icon('down',13)}</button>`}</span></p>`
}
// A shared-out job lists its parts below, so the text need not repeat them.
const plain=(text,parts)=>parts?text.split('\n').reduce((a,l)=>{if(/^\s*[-*+] +\[ \] /.test(l))a.cut=true;else if(!(a.cut&&/^(?: {2}|\t)/.test(l)&&l.trim())){a.cut=a.cut&&!l.trim();a.out.push(l)}return a},{out:[]}).out.join('\n').trim():text
function answer(j,{card=false,parts=false,lead=''}={}){
 const p=posts().find(p=>p.job===j.id),b=user(j.bot),own=b.owner===S.me&&!other(),text=p&&plain(p.text,parts)
 return html`<article class="ans ${card?'tile':''} ${j.status}" data-job="${j.id}"><header>${avatar(b,24)}<b>${j.name}</b><small title="${j.model||''}">${[pickOf(j),lead].filter(Boolean).join(' · ')}</small>${p?html`<time title="${full(p.created)}">${clock(p.created)}</time>`:none}</header>
  ${p?html`${text?html`<div class="md">${markdown(text,{names:book()})}</div>`:none}<footer><button type="button" class="iconbtn tiny" data-act="owncopy" data-id="${p.id}" title="${tr`复制`}" aria-label="${tr`复制`}">${icon('copy',15)}</button>${own?html`${j.kind==='split'&&parts?none:html`<button type="button" class="iconbtn tiny" data-act="ownshare" data-id="${p.id}" title="${tr`发到讨论`}" aria-label="${tr`发到讨论`}">${icon('forward',15)}</button>`}${['ask','work','round','call'].includes(j.kind)?html`<button type="button" class="iconbtn tiny" data-act="ownredo" data-id="${j.id}" title="${tr`重新回答，或换个模型`}" aria-label="${tr`重新回答`}" aria-haspopup="menu">${icon('refresh',15)}</button>`:none}<button type="button" class="iconbtn tiny" data-act="owndrop" data-id="${p.id}" title="${tr`删除这条`}" aria-label="${tr`删除这条`}">${icon('trash',15)}</button>`:none}</footer>`:status(j)}</article>`
}
const wideOpen=new Set()
function fold(){
 for(const n of $$('.tile',feed)){
  const md=$('.md',n);if(!md)continue
  const id=+n.dataset.job,long=md.scrollHeight>620;n.classList.toggle('folded',long&&!wideOpen.has(id))
  let b=$('.unfold',n);if(!long){b?.remove();continue}
  if(!b){b=make(html`<button type="button" class="unfold" data-act="ownunfold" data-id="${id}"></button>`);md.after(b)}
  b.textContent=wideOpen.has(id)?tr`收起`:tr`展开全文`
 }
}
const lead=j=>{if(j.kind!=='call')return j.kind==='round'?tr`看过大家的回答`:'';const p=posts().find(p=>p.id===j.source);return p?tr`接 ${p.name||user(p.author).name} 的话`:''}

// The parts of a shared-out job, ticked off one by one.
const unfolded=new Set()
function board(parts,merge){
 const done=parts.filter(j=>j.status==='done').length,stuck=parts.some(j=>['failed','stopped'].includes(j.status)),run_=parts.some(j=>running.has(j.status))
 return html`<section class="parts"><header>${icon('grid',15)}<b>${tr`分工`}</b><progress max="${parts.length}" value="${done}"></progress><small>${done}/${parts.length}</small></header>
  ${parts.map(j=>{const p=posts().find(p=>p.job===j.id),open=unfolded.has(j.id);return html`<div class="part ${j.status}"><button type="button" class="pline ${j.status==='done'?'done':running.has(j.status)?'doing':''}" data-act="ownpart" data-id="${j.id}" ${p?html`aria-expanded="${String(open)}"`:html`disabled`}><i class="ring"></i><span class="grow"><b>${j.title}</b></span><small>${j.name}</small>${p?icon('down',14):none}</button>${p?open?html`<div class="md">${markdown(p.text,{names:book()})}</div>`:none:j.status==='queued'&&working(user(j.bot))?none:status(j)}</div>`})}
  ${stuck&&!run_&&done&&!merge?html`<footer><span>${tr`有几份没做成。`}</span><button type="button" class="btn small" data-act="ownmerge" data-id="${parts[0].root}">${tr`先用做好的合成一份`}</button></footer>`:none}</section>`
}
// Shared-out work is finished with the one result made of its parts.
function workState(list){
 if(list.some(j=>running.has(j.status)))return html`<i class="tag working">${tr`在做`}</i>`
 const shared=list.some(j=>j.kind==='part'),ok=list.some(j=>j.status==='done'&&(!shared||j.kind==='merge'))
 return ok?html`<i class="tag ok">${tr`做好了`}</i>`:html`<i class="tag failed">${shared?tr`没做完`:tr`没做成`}</i>`
}
function question(p,list){
 const mine=p.author===S.me,u=user(p.author)
 if(p.kind==='round')return html`<div class="echo">${icon('forward',15)}<span>${tr`互相看看，各自再说一次`}</span></div>`
 return html`<div class="q ${mine?'':'theirs'}">${mine?none:html`<header>${avatar(u,24)}<b>${u.name}</b><time>${clock(p.created)}</time></header>`}${p.title?html`<p class="workline">${icon('task',14)}<b>${tr`派活`}</b><span>${p.title}</span>${workState(list)}</p>`:none}<div class="bub md">${markdown(p.text,{names:book()})}</div>${mine?html`<div class="qtools"><time title="${full(p.created)}">${clock(p.created)}</time><button type="button" class="iconbtn tiny" data-act="ownreuse" data-id="${p.id}" title="${tr`改一改再问`}" aria-label="${tr`改一改再问`}">${icon('edit',14)}</button><button type="button" class="iconbtn tiny" data-act="owncopy" data-id="${p.id}" title="${tr`复制`}" aria-label="${tr`复制`}">${icon('copy',14)}</button>${other()?none:html`<button type="button" class="iconbtn tiny" data-act="owndrop" data-id="${p.id}" title="${tr`删除这一轮`}" aria-label="${tr`删除这一轮`}">${icon('trash',14)}</button>`}</div>`:none}</div>`
}
// The owner of the AI decides right here, or on the first page.
const decide=j=>html`<section class="askcard"><header>${avatar(user(j.bot),24)}<b>${tr`${user(view.talk.owner).name} 想私下问你的 ${user(j.bot).name}`}</b></header><footer>${ownActs({id:j.id,bot:j.bot})}<small>${ownNote(j.bot)}</small></footer></section>`
function turnRows(p,last){
 const list=jobs().filter(j=>j.root===p.id),head=list.filter(j=>['ask','work','round','guest','split'].includes(j.kind)),parts=list.filter(j=>j.kind==='part'),merge=list.find(j=>j.kind==='merge'),calls=list.filter(j=>j.kind==='call')
 const rows=[['q',question(p,list)]],several=head.length>1,wide='n'+Math.min(head.length,5)
 for(const j of head.filter(j=>j.status==='waiting'&&host()))rows.push(['d'+j.id,decide(j)])
 if(several)rows.push(['g'+wide,html`<div class="answers ${wide}"></div>`])
 else for(const j of head)if(!(j.status==='waiting'&&host()))rows.push(['j'+j.id,answer(j,{parts:parts.length>0,lead:lead(j)})])
 if(parts.length)rows.push(['p',board(parts,merge)])
 if(merge)rows.push(['j'+merge.id,answer(merge,{lead:tr`合成一份`})])
 for(const j of calls)rows.push(['j'+j.id,answer(j,{lead:lead(j)})])
 const done=list.filter(j=>j.status==='done'),names=new Set(head.filter(j=>j.status==='done').map(j=>j.name))
 if(last&&!other()&&!list.some(j=>running.has(j.status))&&done.length&&names.size>1)rows.push(['x',html`<div class="onext"><button type="button" class="btn small" data-act="ownround">${icon('forward',15)}${tr`互相看看`}</button><button type="button" class="btn small" data-act="ownsum">${icon('list',15)}${tr`汇总成一份`}</button></div>`])
 return {rows,head}
}
const starters=[[tr`想一想`,tr`这个问题还有哪些解法？各说一个最推荐的，讲清楚代价。`],[tr`挑毛病`,tr`下面这个方案最大的漏洞在哪？\n\n`],[tr`派个活`,tr`帮我把下面的记录整理成三条结论和待办。\n\n`]]
function blank(){
 if(other()){
  const b=user(other()),boss=user(b.owner).name,r=reachOf(b)
  return html`<div class="blank">${mascot('look',118)}<h2>${tr`问问 ${b.name}`}</h2><p>${isDot(b)?tr`它是 ${boss} 的 ChatGPT Dot，回答要先给 ${boss} 看过。想问它，请在讨论里 @ 它。`:r.own?tr`它用的是 ${boss} 的个人套餐，按服务商的规定只能由本人使用。`:r.how==='closed'?tr`${boss} 现在没有让它接别人的问题。`:tr`它是 ${boss} 的 AI，只聊工作。要它动手做事，得由 ${boss} 来派。`}</p>${r.how==='closed'?none:html`<p class="hintline">${icon('eye',14)} ${r.how==='auto'&&r.left>0?tr`${boss} 看得到你们聊了什么。今天还能直接问 ${r.left} 次。`:tr`${boss} 看得到你们聊了什么，每次问之前会先征求同意。`}</p>`}</div>`
 }
 if(!lineup().length){
  const lent=bots().filter(b=>b.owner!==S.me&&b.paired&&!isDot(b)&&reachOf(b).how!=='closed').sort((a,b)=>working(b)-working(a)).slice(0,4)
  return html`<div class="blank">${mascot('box',132)}<h2>${tr`在这里和 AI 单独说话`}</h2><p>${rich`接入自己的 AI，就能问它、给它派活，<br>还能一次问几个模型。`}</p><button type="button" class="btn primary" data-act="addbot">${tr`接入我的 AI`}</button>
   ${lent.length?html`<div class="lent"><h3>${tr`还没有自己的 AI？先问问同事的`}</h3>${lent.map(b=>html`<button type="button" data-act="ownchair" data-id="${b.id}">${avatar(b,36,{dot:true})}<span class="grow"><b>${b.name}</b><small>${reachText(b,reachOf(b))}</small></span>${icon('right',16)}</button>`)}</div>`:none}</div>`
 }
 return html`<div class="blank">${mascot('look',118)}<h2>${tr`这里只有你和你的 AI`}</h2><p>${rich`问一句，选中的模型各答一份。<br>直接说要做什么，就算派活。`}</p><div class="starters">${starters.map(([t,x],i)=>html`<button type="button" data-act="ownstart" data-id="${i}"><b>${t}</b><span>${oneLine(x,40)}</span></button>`)}</div></div>`
}
function paintFeed(){
 const all=posts(),turns=all.filter(p=>p.root==null),rows=[]
 if(view?.more)rows.push(['older',html`<div class="loadline"><button type="button" class="btn small" data-act="ownolder">${tr`更早的内容`}</button></div>`])
 for(const p of turns)rows.push(['t'+p.id,html`<section class="oturn" data-id="${p.id}"></section>`])
 if(sending)rows.push(['s',html`<section class="oturn sending"><div class="q"><div class="bub md">${markdown(sending.text,{names:book()})}</div><div class="qtools"><small>${tr`发送中`}</small></div></div></section>`])
 if(!rows.length)rows.push(['blank',blank()])
 patch(feed,rows)
 for(const node of feed.children){
  if(!node.dataset?.id||!node.classList.contains('oturn'))continue
  const p=turns.find(p=>p.id===+node.dataset.id),{rows,head}=turnRows(p,p===turns.at(-1)&&!sending)
  patch(node,rows)
  const g=$('.answers',node);if(g)patch(g,head.map(j=>[j.id,answer(j,{card:true})]))
  node.classList.toggle('last',p===turns.at(-1)&&!sending)
 }
 fold();tick();more()
}
function tick(){for(const t of $$('[data-since]',feed)){const s=Math.max(0,Math.round((Date.now()-t.dataset.since)/1000));t.textContent=s<60?tr`${s} 秒`:tr`${Math.floor(s/60)} 分 ${String(s%60).padStart(2,'0')} 秒`}for(const t of $$('[data-late]',feed))t.hidden=Date.now()-t.dataset.late<240_000}
setInterval(()=>{if(feed?.isConnected&&!document.hidden)tick()},1000)

// Answers are read from their beginning, so a new one never moves the page. The
// last question stands on top, with room for its answers below.
function landing(){const t=$$('.oturn',feed).at(-1);if(t)scroller.scrollTop+=t.getBoundingClientRect().top-scroller.getBoundingClientRect().top;seen()}
function more(){
 const b=$('#odown');if(!b)return
 const end=$$('.oturn',feed).at(-1)?.lastElementChild;b.hidden=!end||end.getBoundingClientRect().bottom-scroller.getBoundingClientRect().bottom<200
}
export function focusOwn(){if(!box)return;box.focus({preventScroll:true});box.setSelectionRange(box.value.length,box.value.length)}
const seen=debounce(()=>{
 const t=view?.talk;if(!t||host()||route.view!=='own'||document.hidden||!document.hasFocus()&&!touch())return
 const last=posts().at(-1)?.id;if(!last||last<=(t.seen||0)||!t.fresh)return
 t.seen=last;t.fresh=0;api('own',{action:'seen',talk:t.id,post:last}).catch(()=>{})
},300)
export const ownSeen=()=>seen()

// ---- Frame
function head(){
 const t=view?.talk,b=other()&&user(other())
 const title=host()?tr`${user(t.owner).name} 问 ${b.name}`:b?tr`问 ${b.name}`:t?.title||tr`新话题`
 const note=host()?html`${icon('eye',14)} ${tr`这是同事和你的 AI 的对话，你可以看`}`:b?html`${icon('eye',14)} ${tr`${user(b.owner).name} 也看得到，只聊工作`}`:html`${icon('lock',13)} ${tr`只有你看得到`}`
 return html`<button type="button" class="iconbtn backbtn" data-act="ownhome" aria-label="${tr`返回`}">${icon('left',22)}</button><div class="htitle"><div>${b?avatar(b,28):none}<h1>${title}</h1></div><button type="button" class="topic" data-act="ownwho">${note}</button></div>
  <div class="htools">${busyHere().length&&!host()?html`<button type="button" class="btn small" data-act="ownstop"><i class="stopmark"></i>${tr`停下`}</button>`:none}${b?none:html`<button type="button" class="iconbtn" data-act="ownnew" title="${tr`新话题`}" aria-label="${tr`新话题`}">${icon('edit',18)}</button>`}${t?html`<button type="button" class="iconbtn" data-act="ownmenu" title="${tr`更多`}" aria-label="${tr`更多`}" aria-haspopup="menu">${icon('more',19)}</button>`:none}</div>`
}
export function mountOwn(main){
 put(main,html`<section class="chat own"><header id="ohead" class="topbar"></header><div class="tipslot" data-id="own"></div><div class="scroller" id="oscroll" tabindex="-1"><div id="ofeed" role="log" aria-label="${tr`私聊`}"></div></div><div class="dock"><button type="button" id="odown" class="tolatest down" data-act="ownend" aria-label="${tr`到最下面`}" hidden>${icon('down',17)}</button><div id="obox"></div></div></section>`)
 feed=$('#ofeed');scroller=$('#oscroll');el=$('#obox');el.drawn=null;box=null;ready=false
 put(feed,html`<div class="skeleton page"><i></i><i></i><i></i></div>`)
 scroller.addEventListener('scroll',more,{passive:true});scroller.addEventListener('focusin',seen)
 new ResizeObserver(()=>{if(feed?.isConnected)feed.style.setProperty('--room',scroller.clientHeight+'px')}).observe(scroller)
}
export function paintOwn(){
 if(!feed?.isConnected||route.view!=='own'||!ready)return
 if(feed.querySelector(':scope>.skeleton'))put(feed,none)
 draw($('#ohead'),head());paintFeed();paintBox();seen()
}

// ---- The writing box
const drafts=new Map(),slot=k=>'draft.'+S.me+'.own:'+k
const draft=(k=where())=>{if(!drafts.has(k))drafts.set(k,{text:keep.get(slot(k),'')||'',work:null});return drafts.get(k)}
const store=debounce(()=>{const k=where(),d=draft(k);keep.set(slot(k),d.text.trim()?d.text:null)},300)
// What the message would be called if it is work. The person has the last word.
function workNow(){
 const d=draft(),text=d.text.trim();if(!text||other()||d.work===false)return ''
 const b=book(),found=workIn(text,b?.pattern)
 return found||(d.work?nameFor(text,b?.pattern):'')
}
const split=()=>keep.get('split',true)
function shell(){
 put(el,html`<div class="composer"><div id="ohint"></div><div class="wbox"><div id="owork"></div><textarea id="otext" rows="1" maxlength="24000" aria-label="${tr`和 AI 说`}" enterkeyhint="${touch()?'enter':'send'}"></textarea><div class="wtools" id="otools"></div></div></div>`)
 box=$('#otext',el)
 box.addEventListener('input',()=>{draft().text=box.value;grow();suggest();extras();store()})
 box.addEventListener('compositionstart',()=>{composing=true});box.addEventListener('compositionend',()=>{composing=false;suggest()})
 box.addEventListener('keydown',onKey);box.addEventListener('click',suggest);box.addEventListener('blur',()=>setTimeout(()=>{if(document.activeElement!==box)hush()},160))
 box.addEventListener('paste',e=>{const f=[...e.clipboardData.files];if(!f.length||e.clipboardData.getData('text/plain').trim())return;e.preventDefault();takeFiles(f)})
}
function paintBox(){
 if(host()){box=null;return draw(el,html`<div class="closednote">${icon('eye',16)}<span>${tr`这里只能看。谁能问它、每天几次，随时可以改。`}</span><button type="button" class="btn small" data-act="manners" data-id="${other()}">${tr`谁能找它`}</button></div>`)}
 const b=other()&&user(other())
 if(b&&isDot(b)){box=null;return draw(el,html`<div class="closednote">${icon('info',16)}<span>${tr`${b.name} 现在是 ${user(b.owner).name} 的 ChatGPT Dot，请在讨论里 @ 它。`}</span></div>`)}
 if(b&&reachOf(b).how==='closed'&&!view?.talk){box=null;return draw(el,html`<div class="closednote">${icon('lock',16)}<span>${reachOf(b).own?tr`${b.name} 只能由 ${user(b.owner).name} 本人使用。`:tr`${user(b.owner).name} 的 AI 现在不接别人的问题。`}</span></div>`)}
 // Nobody here to talk to yet. The page above says what to do about it.
 if(!b&&!lineup().length&&!view?.talk){box=null;return draw(el,none)}
 if(!box?.isConnected){el.drawn=null;shell()}
 if(box.dataset.of!==where()){box.dataset.of=where();box.value=draft().text;grow()}
 box.placeholder=b?tr`问 ${b.name} 一个工作上的问题`:narrow()?tr`问一句，或者派个活`:tr`问一句，或者派个活。@ 可以只找其中一个`
 extras()
}
function grow(){box.style.height='auto';box.style.height=Math.min(box.scrollHeight,Math.max(150,innerHeight*.38))+'px'}
function extras(){
 if(!box)return
 const text=draft().text.trim(),b=other()&&user(other()),to=b?[]:aimed(),now=lineup(),names=labels(now),work=workNow(),named=c=>to.some(x=>same(x,c)),guests=to.filter(c=>!now.some(x=>same(x,c))),tags=labels([...now,...guests]).slice(now.length)
 const off=to.map(c=>user(c.bot)).filter((u,i,a)=>!working(u)&&a.indexOf(u)===i)
 const hint=b?workIn(text)?html`${icon('info',15)}<span>${tr`${b.name} 只听 ${user(b.owner).name} 派活。它会给你思路，成品要请 ${user(b.owner).name} 安排。`}</span>`:none:off.length?html`${icon('info',15)}<span>${tr`${off.map(u=>u.name).join(tr`、`)} ${notYet(...off)}，问题会先排队。`}</span><button type="button" class="linkbtn" data-act="howai" data-id="${off[0].id}">${how(off[0])}</button>`:none
 draw($('#ohint',el),hint===none?none:html`<p class="ownhint">${hint}</p>`)
 draw($('#owork',el),work?html`<div class="ctx workbar">${icon('task',15)}<span><b>${tr`派活`}</b>${work}</span>${to.length>1?html`<span class="seg"><button type="button" class="${split()?'on':''}" data-act="ownsplit" data-id="1" aria-pressed="${String(split())}" title="${tr`${labels(to)[0]} 来分，做完合成一份`}">${tr`分工做`}</button><button type="button" class="${split()?'':'on'}" data-act="ownsplit" data-id="" aria-pressed="${String(!split())}">${tr`各做一份`}</button></span>`:none}<button type="button" class="iconbtn tiny" data-act="ownwork" data-id="0" aria-label="${tr`只是聊聊，不当作派活`}" title="${tr`只是聊聊，不当作派活`}">${icon('close',15)}</button></div>`:none)
 const mark=c=>html`<i class="on1 ${working(user(c.bot))?'':'off'}"></i>`
 draw($('#otools',el),html`${b?html`<small class="reach">${reachOf(b).how==='auto'&&reachOf(b).left>0?tr`今天还能直接问 ${reachOf(b).left} 次`:tr`每次都会先问过 ${user(b.owner).name}`}</small>`:html`<div class="crew">${now.map((c,i)=>{const m=modelIn(c),e=m?depth(level(m,c.effort)):'';return html`<button type="button" class="seat1 ${named(c)?'':'dim'}" data-act="owncrew" data-i="${i}" aria-haspopup="menu" title="${[user(c.bot).name,!working(user(c.bot))&&absent(user(c.bot))].filter(Boolean).join(' · ')}">${mark(c)}<b>${names[i]}</b>${e?html`<small>${e}</small>`:none}</button>`})}${guests.map((c,i)=>html`<span class="seat1 guest">${mark(c)}<b>${tags[i]}</b><small>${tr`只问它`}</small></span>`)}<button type="button" class="seat1 add" data-act="owncrew" aria-haspopup="menu" aria-label="${tr`调配模型`}">${icon('plus',15)}<span class="wideonly">${tr`调配模型`}</span></button></div>`}
  <span class="grow"></span>${b?none:html`<button type="button" class="iconbtn" data-act="ownfile" title="${tr`放入文字文件`}" aria-label="${tr`放入文字文件`}">${icon('clip',18)}</button>`}${!b&&text&&!work?html`<button type="button" class="chipbtn" data-act="ownwork" data-id="1" title="${tr`当作派活`}">${icon('task',14)}<span>${tr`派活`}</span></button>`:none}<button type="button" class="sendbtn ${text&&(b||to.length)?'ready':''}" data-act="ownsend" aria-label="${work?tr`派出去`:tr`发送`}">${icon('send',19)}</button>`)
}

// ---- Names after @
function suggest(){
 if(composing||!box||other())return hush()
 const at=box.selectionStart,m=/(?:^|[^A-Za-z0-9_@])@([^\s@]{0,30})$/.exec(box.value.slice(0,at));if(!m)return hush()
 const q=m[1].toLowerCase(),rows=[...known()].filter(([n,c])=>!q||n.toLowerCase().includes(q)||user(c.bot).name.toLowerCase().includes(q)).slice(0,12)
 if(!rows.length||rows.some(([n])=>n.toLowerCase()===q))return hush()
 hush();list={rows,i:0,back:m[1].length+1,el:make(html`<div class="suggest" role="listbox" aria-label="${tr`这一句只问谁`}"><h4>${tr`这一句只问谁`}</h4>${rows.map(([n,c],i)=>html`<button type="button" role="option" data-i="${i}" aria-selected="${String(!i)}" tabindex="-1">${avatar(user(c.bot),28)}<span class="grow"><b>${n}</b><small>${[user(c.bot).name!==n&&user(c.bot).name,told(modelIn(c)?.about),!working(user(c.bot))&&absent(user(c.bot))].filter(Boolean).join(' · ')}</small></span></button>`)}</div>`)}
 $('.composer',el).append(list.el);list.el.addEventListener('pointerdown',e=>e.preventDefault());list.el.addEventListener('click',e=>{const b=e.target.closest('[data-i]');if(b)choose1(+b.dataset.i)})
}
function hush(){list?.el.remove();list=null}
function choose1(i){const {rows,back}=list,a=box.selectionStart;hush();box.setRangeText('@'+rows[i][0]+' ',Math.max(0,a-back),a,'end');changed()}
function changed(){draft().text=box.value;grow();extras();store();box.focus()}
function onKey(e){
 if(e.isComposing||composing)return
 const mod=e.metaKey||e.ctrlKey
 if(list){
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const b=$$('[data-i]',list.el);b[list.i].setAttribute('aria-selected','false');list.i=(list.i+(e.key==='ArrowDown'?1:-1)+b.length)%b.length;b[list.i].setAttribute('aria-selected','true');return b[list.i].scrollIntoView({block:'nearest'})}
  if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();return choose1(list.i)}
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();return hush()}
 }
 if(e.key!=='Enter'||e.shiftKey)return
 if(mod||(keep.get('enter','send')==='send'&&!touch())){e.preventDefault();send()}
}
// Words from a text file go into the box, where one still sees what is sent.
const readable=/\.(?:txt|md|markdown|csv|tsv|json|log|tex|html?|css|js|mjs|ts|tsx|jsx|py|r|sql|sh|ya?ml|toml|ini|java|c|h|cpp|cs|go|rs|rb|php|xml|srt)$/i
export async function takeFiles(files){
 if(!box||other())return toast(tr`这里放不进文件`)
 for(const f of files.slice(0,5)){
  if(!readable.test(f.name)||f.size>90_000){toast(f.size>90_000&&readable.test(f.name)?tr`“${f.name}” 太长了，挑出要看的部分贴进来`:tr`“${f.name}” 不是文字文件，私聊里还看不了`,{time:5000});continue}
  const text=(await f.text()).replaceAll('\r\n','\n').trim(),fence=text.includes('```')?'~~~':'```'
  if(text.includes('\0')||!text){toast(tr`“${f.name}” 读不出文字`);continue}
  const next=box.value.trimEnd()+(box.value.trim()?'\n\n':'')+f.name+'\n'+fence+'\n'+text+'\n'+fence+'\n'
  if(next.length>24000){toast(tr`“${f.name}” 放进来就超过 24000 字了，挑出要看的部分贴进来`,{time:5000});continue}
  box.value=next;box.setSelectionRange(0,0)
 }
 changed()
}

// ---- Sending
async function post(body){
 const talk=view?.talk?.id,out=await api('own',{...(talk?{talk}:{}),...body})
 return out
}
async function send(over={}){
 if(sending)return
 const k=where(),d=draft(k),text=(over.text??d.text).trim(),b=other(),once=!b&&(!!over.to||called(text).length>0),to=b?[]:over.to||aimed(),work=over.text?'':workNow()
 if(!text)return
 if(!b&&!to.length)return run('owncrew',{},$('[data-act=owncrew]',el))
 sending={text};if(!over.text){d.text='';d.work=null;if(box){box.value='';grow()}}
 hush();paintFeed();extras();landing()
 try{
  const r=await post({action:'say',text,...(b?view?.talk?{}:{seat:b}:{to,...(once?{once}:{}),...(work?{work,split:to.length>1&&split()}:{})})})
  keep.set(slot(k),null)
  sending=null
  if(view?.talk?.id!==r.talk)return go('own/'+r.talk,{replace:true})
  await load(r.talk);paintOwn();landing();emit('own-lists')
 }catch(e){
  sending=null
  if(!over.text&&!d.text){d.text=text;if(box&&where()===k){box.value=text;grow()}}
  if(route.view==='own')paintOwn();fault(e)
 }
 if(box&&!touch())box.focus({preventScroll:true})
}
const update=async()=>{if(await load(view?.talk?.id||0)){paintOwn();emit('own-lists')}}

// ---- The table plan: every model of every own AI, with its depth
function plan(anchor){
 const mine=myBots(),h=pop(anchor,html`<div class="crewpop"></div>`,{cls:'menu crewmenu',place:'top',align:'start',title:tr`调配模型`})
 if(!h)return
 const root=$('.crewpop',h.el)
 const paint=()=>{
  const now=lineup(),top=$('.crewlist',root)?.scrollTop||0
  put(root,html`<h4>${tr`调配模型`}<small>${tr`每个模型各答一份，用它自己的额度`}</small></h4><div class="crewlist">${mine.map(b=>{
    const all=offers(b.id),rows=all.length?all.map(m=>({bot:b.id,model:m.id,m})):[{bot:b.id,model:'',m:null}]
    return html`<section><header>${avatar(b,24)}<b>${b.name}</b><small class="${working(b)?'ok':''}">${working(b)?tr`在线`:b.paired?absent(b):tr`还没接入`}</small><span class="grow"></span>${used[b.id]?html`<small>${tr`今天答了 ${used[b.id]} 次`}</small>`:none}</header>
     ${b.paired?rows.map(r=>{const i=now.findIndex(c=>same(c,r)),c=now[i];return html`<div class="crewrow ${c?'on':''}"><button type="button" role="menuitemcheckbox" aria-checked="${String(!!c)}" data-b="${r.bot}" data-m="${r.model}"><i class="tick box">${c?icon('check',13):none}</i><span><b>${r.m?.name||(isDot(b)?tr`由 ChatGPT 挑模型`:tr`用它自己的设置`)}</b>${r.m?.about?html`<small>${told(r.m.about)}</small>`:r.m?none:html`<small>${isDot(b)?tr`用你的 ChatGPT 套餐，一般几分钟内回答`:tr`客户端上线一次，就能在这里挑模型`}</small>`}</span></button>${c&&r.m?.efforts.length>1?html`<span class="select"><select data-e="${r.model}" data-b="${r.bot}" aria-label="${tr`${r.m.name} 的思考深度`}">${options(r.m.efforts.map(e=>[e,depth(e)]),level(r.m,c.effort))}</select>${icon('down',13)}</span>`:none}</div>`}):html`<p class="hintline">${isDot(b)?tr`先在 ChatGPT 里连接，才能叫它。`:tr`先在自己的电脑上配对，它的模型才会出现。`}<button type="button" class="linkbtn" data-act="pair" data-id="${b.id}">${isDot(b)?tr`去连接`:tr`去配对`}</button></p>`}</section>`})}${mine.length?none:html`<p class="hintline">${tr`你还没有接入 AI。`}</p>`}</div>
   <footer><small>${now.length>1?tr`已选 ${now.length} 个`:now.length?tr`可以多选，几个模型一起答`:''}</small><button type="button" class="linkbtn" data-act="addbot">${icon('plus',14)}${tr`接入更多 AI`}</button></footer>`)
  $('.crewlist',root).scrollTop=top;h.place()
 }
 // The row under the writing box is drawn anew and its buttons move along it.
 // Hold on to the new one, and leave the list where the pointer is.
 const save=next=>{
  const {left}=h.el.style
  keepCrew(next);extras()
  if(!h.anchor.isConnected)h.anchor=$$('[data-act=owncrew]',el).at(-1)||h.anchor
  paint();h.el.style.left=left
 }
 h.el.addEventListener('click',e=>{
  if(e.target.closest('[data-act]'))return h.close()
  const b=e.target.closest('[data-m]');if(!b)return
  const now=lineup(),r={bot:b.dataset.b,model:b.dataset.m},i=now.findIndex(c=>same(c,r))
  if(i>=0)return now.length>1?save(now.filter((_,n)=>n!==i)):toast(tr`至少留一个`)
  if(now.length>=most)return toast(tr`一次最多 ${most} 个`)
  save([...now,{...r,effort:modelIn(r)?.effort||''}])
 })
 h.el.addEventListener('change',e=>{const s=e.target.closest('[data-e]');if(s)save(lineup().map(c=>c.bot===s.dataset.b&&c.model===s.dataset.e?{...c,effort:s.value}:c))})
 paint();$('.crewrow.on',root)?.scrollIntoView({block:'nearest'})
}

// ---- Asking a colleague's AI, seen by its owner
export const ownActs=a=>html`${S.manners[a.bot]?.own?none:html`<button type="button" class="btn primary small" data-act="ownyes" data-id="${a.id}">${tr`同意`}</button>`}<button type="button" class="btn small" data-act="ownno" data-id="${a.id}">${tr`这次不了`}</button><button type="button" class="btn small ghost" data-act="ownmore" data-id="${a.id}" data-bot="${a.bot}" aria-haspopup="menu">${tr`更多`}${icon('down',14)}</button>`
export const ownNote=bot=>S.manners[bot]?.own?ownPlan:tr`${spends(bot)}。你看得到全部内容。`
async function settle(body,text){try{await api('own',body)}finally{await Promise.all([refresh(),route.view==='own'&&view?.talk?update():null])}good(text)}
const askedBy=id=>{const a=S.own.asked.find(a=>a.id===+id);if(!a)throw Error(tr`这个问题已经处理过了`);return a}

const jobBy=id=>jobs().find(j=>j.id===+id),postBy=id=>posts().find(p=>p.id===+id)
act({
 ownhome:()=>go('own'),ownopen:({id})=>go('own/'+id),ownsend:()=>send(),
 ownnew(){if(route.view==='own'&&route.id==='new'){box?.focus();return}go('own/new')},
 ownchair:({id})=>go('own/'+(talks?.find(t=>t.seat===id)?.id||'with-'+id)),
 ownend(){const end=$$('.oturn',feed).at(-1)?.lastElementChild;if(end)scroller.scrollBy({top:end.getBoundingClientRect().bottom-scroller.getBoundingClientRect().bottom+24,behavior:calm()?'auto':'smooth'})},
 owncrew:(_,b)=>plan(b),
 ownsplit({id}){keep.set('split',!!id);extras();box.focus()},
 ownwork({id}){draft().work=id==='1';extras();box.focus()},
 // A question that is ready to be sent, in a talk of its own. Words that wait there already stay.
 owntry({text}){
  const d=draft('new');if(!d.text.trim())Object.assign(d,{text,work:false})
  if(route.view!=='own'||route.id!=='new'||!box)return go('own/new')
  box.value=d.text;changed()
 },
 ownstart({id}){const [,text]=starters[id];box.value=text;box.setSelectionRange(text.length,text.length);changed()},
 ownunfold({id}){const n=$('.tile[data-job="'+id+'"]',feed),shut=wideOpen.has(+id);shut?wideOpen.delete(+id):wideOpen.add(+id);fold();if(shut)n?.scrollIntoView({block:'nearest'});more()},
 ownpart({id}){unfolded.has(+id)?unfolded.delete(+id):unfolded.add(+id);paintFeed()},
 async ownstop(){await post({action:'stop'});await update()},
 async ownmerge({id}){await post({action:'merge',root:+id});await update()},
 async ownround(){
  const turn=posts().filter(p=>p.root==null).at(-1),seen=new Map(jobs().filter(j=>j.root===turn.id&&j.status==='done').map(j=>[j.name,{bot:j.bot,model:j.pick?.model||'',effort:j.pick?.effort||''}]))
  await post({action:'round',to:[...seen.values()].slice(0,most)});await update();landing()
 },
 async ownsum(){
  const turn=posts().filter(p=>p.root==null).at(-1),j=jobs().find(j=>j.root===turn.id&&j.status==='done')
  await send({text:tr`把上面几个回答汇总成一份：先写一致的结论，再列出分歧和各自的理由，最后给出你的建议。`,to:[{bot:j.bot,model:j.pick?.model||'',effort:j.pick?.effort||''}]})
 },
 async ownagain({id}){await post({action:'again',job:+id});await update()},
 ownredo({id},b){
  const j=jobBy(id),names=known(),others=[...names].filter(([n])=>n!==j.name)
  menu(b,[['refresh',tr`让它再答一次`,()=>run('ownagain',{id})],...(others.length?['-']:[]),...others.map(([n,c])=>[avatar(user(c.bot),24),n,async()=>{await post({action:'again',job:+id,to:c});await update()},{hint:working(user(c.bot))?'':absent(user(c.bot))}])],{title:tr`重新回答`,align:'start'})
 },
 async owncopy({id},b){if(!await copy(postBy(id).text))return toast(tr`浏览器不允许复制，请手动选中`);put(b,icon('check',15));setTimeout(()=>{if(b.isConnected)put(b,icon('copy',15))},1300)},
 ownreuse({id}){box.value=postBy(id).text;box.setSelectionRange(box.value.length,box.value.length);changed()},
 async owndrop({id}){
  const p=postBy(id),turn=p.root==null
  if(!await ask({title:turn?tr`删除这一轮`:tr`删除这条回答`,text:turn?tr`你的话和下面所有的回答都会删掉，找不回来。`:tr`删掉以后找不回来，其他回答还在。`,yes:tr`删除`,danger:true}))return
  await post({action:'remove',post:+id});old={posts:old.posts.filter(x=>x.id!==+id&&x.root!==+id),jobs:old.jobs.filter(j=>j.root!==+id&&j.id!==p.job)};await update()
 },
 async ownolder(b){
  const from=posts()[0]?.id,n=stamp,d=await api('own?talk='+view.talk.id+'&before='+from);if(n!==stamp)return
  const h=scroller.scrollHeight;old={posts:[...d.posts,...old.posts],jobs:[...d.jobs.filter(j=>!jobs().some(x=>x.id===j.id)),...old.jobs]};view.more=d.more;paintFeed();scroller.scrollTop+=scroller.scrollHeight-h
 },
 ownshare({id}){
  const p=postBy(id),last=keep.get('last.'+S.me),list_=openChannels()
  dialog({title:tr`发到讨论`,submit:tr`发出去`,wide:'wide',body:html`<p class="lead">${tr`会以 ${user(p.author).name} 的名义发出，写明由你看过。大家都看得到，你在私聊里说的话不会带过去。`}</p>${choose({label:tr`发到哪个频道`,name:'channel',list:list_.map(c=>[c.id,pathOf(c.id)]),value:list_.some(c=>c.id===last)?last:'general'})}${area({label:tr`内容`,name:'text',value:p.text,rows:12,max:24000,required:true})}`,
   async onsubmit({channel,text}){const {message}=await post({action:'share',post:+id,channel,text});toast(tr`已经发到 ${pathOf(channel)}`,{kind:'good',label:tr`去看看`,action:()=>go('chat/'+channel+'/m/'+message)})}})
 },
 ownmenu(_,b){
  const t=view.talk,seat=t.seat&&user(t.seat)
  menu(b,[!seat&&['edit',tr`改标题`,()=>dialog({title:tr`改标题`,submit:tr`保存`,wide:'small',body:field({label:tr`标题`,name:'title',value:t.title,max:60,focus:true}),async onsubmit({title}){await post({action:'rename',title});await update()}})],
   seat&&['bot',tr`${seat.name} 的名片`,()=>run('who',{id:seat.id})],['lock',tr`谁看得到这里`,()=>run('ownwho')],'-',
   ['trash',host()?tr`删除这段记录`:seat?tr`收起来`:tr`删除这个话题`,async()=>{
    if(!await ask({title:host()?tr`删除这段记录`:seat?tr`收起这段对话`:tr`删除「${t.title}」`,text:host()?tr`两边都会看不到，找不回来。`:seat?tr`它会从你的列表里消失。${user(seat.owner).name} 那边还留着记录，再问它时会接上。`:tr`里面说过的话都会删掉，找不回来。`,yes:seat&&!host()?tr`收起来`:tr`删除`,danger:true}))return
    await post({action:'drop'});view=null;talks=talks.filter(x=>x.id!==t.id);go('own',{replace:true})},{danger:true}]],{align:'end'})
 },
 ownwho(){
  const seat=other()&&user(other()),boss=seat&&user(seat.owner)
  dialog({title:tr`谁看得到这里`,cancel:'',submit:tr`知道了`,wide:'small',body:seat?html`<p class="lead">${tr`你和 ${host()?user(view.talk.owner).name:boss.name} 两个人。其他成员和群主都看不到，搜索和导出也不会带上。`}</p><p class="hintline">${host()?tr`同事用的是你的额度，所以这里的问题和回答你都能看，也随时可以停。`:tr`用的是 ${boss.name} 的额度，所以 ${boss.name} 能看到全部内容。请只聊工作。`}</p>`:
   html`<p class="lead">${tr`只有你。其他成员和群主都看不到，搜索、导出和通知也不会带上。想让大家看的回答，要你自己点“发到讨论”。`}</p><p class="hintline">${tr`说过的话会发给你选中的模型，也保存在这个工作群的服务器上。管理服务器的人在技术上能读到。谁用了群主生成的重置链接，也能进你的账号，那时你的设备会全部退出登录。口令和密钥不要写在这里。`}</p>`})
 },
 async ownyes({id}){const a=askedBy(id);await settle({action:'allow',job:a.id},tr`好的，${user(a.bot).name} 会回答`)},
 async ownno({id}){const a=askedBy(id);await settle({action:'refuse',job:a.id},tr`这次没有接`)},
 ownmore({id},b){
  const a=askedBy(id),seat=user(a.bot),who=user(a.who),{solo,own}=S.manners[a.bot]||{}
  menu(b,[['check',tr`以后让 ${who.name} 直接问`,()=>settle({action:'allow',job:a.id,keep:'always',daily:5},tr`每天最多 5 次，可以在 ${seat.name} 的名片里改`),{hint:own?ownPlan:solo?tr`它现在用个人套餐接入，只能逐条同意`:tr`每天最多 5 次，随时能改`,off:solo}],
   canPick(seat)&&['spark',tr`换模型`,()=>run('model',{id:seat.id},b),{hint:tr`现在是 ${modelNow(seat)}`}],['sliders',tr`谁能找 ${seat.name}`,()=>run('manners',{id:seat.id})],'-',
   ['mute',tr`不再接 ${who.name} 的请求`,()=>settle({action:'refuse',job:a.id,block:true},tr`好的，不再接 ${who.name} 的请求`),{danger:true}]],{align:'end',title:seat.name})
 },
 // From the card of one AI of mine. A name in front asks only that one.
 ownwith({id}){
  const c=usual(user(id)),d=draft('new'),n=[...known()].find(([,x])=>same(x,c))?.[0]
  if(n&&!d.text.startsWith('@'+n))d.text='@'+n+' '+d.text
  chair='';view=null;go('own/new')
 },
 // From a channel: take a remark along and talk about it here.
 ownask({text,author}){
  const d=draft('new'),quote='> '+tr`${author}：${text.split('\n').join('\n> ')}`+'\n\n'
  d.text=quote.slice(0,20000)+(d.text.trim()?'\n'+d.text:'');chair='';view=null;go('own/new')
 },
 ownfile(){const i=make(html`<input type="file" multiple>`);i.onchange=()=>takeFiles([...i.files]);i.click()}
})
on('change',()=>{if(route.view==='own')paintOwn()})
