// The small room behind the trial page. It lives in this page, answers the way the
// real server does and is gone with the next reload. Its AIs read their lines from
// answers.mjs, and nothing in here ever leaves the browser.
import {brief,calledIn} from '../public/work.js'
import {extract} from '../meetings.mjs'

const minute=60_000,hour=60*minute,day=24*hour,me='owner'
const gone=['[已撤回]','[资料已移除]'],wish='等 AI 的主管同意',asked='已请求，等待 AI 接单',atWork='AI 正在处理',toRead='待负责人复核'
const live=['queued','working','review','failed'],running=['waiting','queued','working']
const some=(o,...keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(o,k)).map(k=>[k,o[k]]))
const dayKey=t=>{const d=new Date(t);return [d.getFullYear(),d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,'0')).join('-')}
const no=(text,status=409)=>{throw Object.assign(Error(text),{status})}

// The week was written down at half past three. The last hours stay that long ago,
// and everything older keeps its time of day.
function moved(v,at,now){
 const from=at-15.5*hour,today=new Date(now).setHours(0,0,0,0)
 const walk=v=>{
  if(typeof v==='number'&&Math.abs(v-at)<60*day)return v>at-4*hour?now-at+v:Math.min(today+v-from,now-4*hour)
  if(typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v))return dayKey(now+Date.parse(v)-from)
  return Array.isArray(v)?v.map(walk):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,walk(x)])):v
 }
 return walk(v)
}
// What the week leaves out because it is empty.
const blank={
 user:{owner:null,provider:null,seen:0,paired:0,workerAt:0,modelAt:0,model:'',title:'',status:'',emoji:'',until:null,avatar:0,look:'',online:false},
 channel:{topic:'',parent:null,creator:null,archived:0},
 message:{reply:null,file:null,link:null,pinned:0,edited:null,mentions:[],dispatch:false,review:null,reactions:[]},
 job:{source:null,result:null,task:null,model:'',auto:0},
 task:{assignee:null,bot:null,progress:'',reviewer:null,due:null,priority:0,detail:'',removed:0},
 ask:{task:null,how:null,decided:null,job:null},
 meeting:{topic:'',notes:'',items:[],confirmed:[]},
 talk:{seat:'',title:'',seen:0,posts:[],jobs:[]},post:{name:'',title:'',root:null,job:null},line:{pick:null,title:'',how:'',result:null,model:'',note:''},
 manners:{paused:0,total:10,publish:'review',solo:false,spent:0,by:{},rules:[]}}
const full=(kind,rows=[])=>rows.map(r=>({...structuredClone(blank[kind]),...r}))

// `tr` gives the words in the language of the page, `pace` makes time run faster.
export function openRoom({week,tr,answers,pace=1,now=Date.now}){
 const w=moved(week,week.at,now()),start=now()
 const users=full('user',w.users),channels=full('channel',w.channels),messages=full('message',w.messages),jobs=full('job',w.jobs),asks=full('ask',w.asks),tasks=full('task',w.tasks),meetings=full('meeting',w.meetings)
 const files=w.files,links=[],citations=[],events=w.events,saved=w.saved,readers=w.readers,reach=w.reach,models=Object.fromEntries(Object.entries(w.models).map(([b,m])=>[b,{model:'',effort:'',...m}])),reads={}
 const manners=Object.fromEntries(Object.keys(models).concat('local').map(b=>[b,{...structuredClone(blank.manners),...w.manners[b]}]))
 const talks=full('talk',w.talks).map(t=>({...t,posts:full('post',t.posts),jobs:full('line',t.jobs)})),polls=new Map()
 for(const c of channels)reads[c.id]={seen:0,muted:false,starred:false,...some(w.reads[c.id]||{},'seen','muted','starred')}
 for(const [id,p] of Object.entries(w.polls))polls.set(+id,{question:p.question,options:p.options.map(o=>o.text),multi:+!!p.multi,hidden:+!!p.hidden,closes:p.closes||null,closed:!!p.closed,votes:p.options.flatMap((o,i)=>(o.voters||[]).map(uid=>({uid,choice:i})))})
 for(const j of jobs)if(w.drafts[j.id])j.draft=w.drafts[j.id]

 // ---- Small tools
 const user=id=>users.find(u=>u.id===id&&u.active),channel=id=>channels.find(c=>c.id===id)||no(tr`频道不存在`,404)
 const msg=id=>messages.find(m=>m.id===+id)||no(tr`消息不存在`,404),file=id=>files.find(f=>f.id===+id),task=id=>tasks.find(t=>t.id===+id&&!t.removed)
 const last={},fresh=(kind,rows)=>last[kind]=Math.max(last[kind]||0,...rows.map(r=>r.id))+1
 const heard=new Set(),tell=(name,data)=>{for(const f of heard)f(name,data)},changed=()=>tell('message'),quietly=()=>tell('own',{})
 const after=(ms,fn)=>setTimeout(fn,ms*pace)
 // The same request takes the same time, so nothing here depends on luck.
 const between=(a,b,n)=>a+(b-a)*(n*617%1000)/1000
 const need=(v,max)=>{const s=String(v??'').trim();if(!s)no(tr`无效请求`,400);return s.slice(0,max)}
 const mine=b=>b?.kind==='bot'&&b.owner===me
 const open=ch=>{const m=meetings.find(m=>m.channel===ch);if(channel(ch).archived)no(tr`频道已归档，内容只读`);if(m&&m.status!=='active')no(tr`会议已收尾，讨论记录只读`)}
 function send(ch,author,text,more={}){
  const m={id:fresh('message',messages),channel:ch,author,text,created:now(),...structuredClone(blank.message),...more}
  messages.push(m);return m
 }

 // ---- What the page gets to see
 const counted=m=>!['system',me].includes(m.author)&&(user(m.author)?.owner!==me||m.review?.auto)&&!gone.includes(m.text)
 const calls=m=>m.mentions.includes(me)||m.reply!=null&&messages.find(q=>q.id===m.reply)?.author===me
 const marks=()=>Object.fromEntries(channels.map(c=>{const r=reads[c.id],list=messages.filter(m=>m.channel===c.id&&m.id>r.seen&&counted(m));return [c.id,{...r,unread:list.length,direct:list.filter(calls).length}]}))
 const over=p=>p.closed||p.closes!=null&&p.closes<=now()
 const pollOf=p=>({question:p.question,multi:!!p.multi,hidden:!!p.hidden,closes:p.closes,closed:!!over(p),total:new Set(p.votes.map(v=>v.uid)).size,mine:p.votes.filter(v=>v.uid===me).map(v=>v.choice),
  options:p.options.map((text,i)=>{const who=p.votes.filter(v=>v.choice===i).map(v=>v.uid);return {text,count:who.length,...(p.hidden?{}:{voters:who})}})})
 const undecided=()=>messages.filter(m=>{const p=polls.get(m.id);return p&&!over(p)&&m.author!==me&&!gone.includes(m.text)&&!p.votes.some(v=>v.uid===me)}).reverse().map(m=>{const {votes,closed,...p}=polls.get(m.id);return {id:m.id,channel:m.channel,author:m.author,created:m.created,...p}})
 const seenJob=({draft,plan,scope,...j})=>j
 function state(){
  const t=now(),newest=ch=>messages.findLast(m=>m.channel===ch)
  return {me,external:'',hosted:false,dotSupported:false,pushSupported:false,maxTotalBytes:512*1024*1024,
   channels:channels.map(c=>({...c,last:newest(c.id)?.id??null})),
   users:users.map(u=>u.paired?{...u,seen:t,workerAt:t,modelAt:t}:{...u,model:'',seen:u.kind==='human'?u.online||u.id===me?t:start-26*minute:0}),
   jobs:jobs.map(seenJob).reverse(),tasks:tasks.filter(t=>!t.removed).reverse(),meetings:meetings.toReversed(),citations,files:files.map(({text,...f})=>f).reverse(),links:links.toReversed(),
   asks:asks.filter(a=>a.status!=='cancelled').map(a=>a.status==='waiting'&&mine(user(a.bot))?{...a,size:msg(a.source).text.length,mark:'try'}:a).reverse(),reach,manners,models,own:summary(),votes:undecided(),reads:marks(),
   previews:Object.fromEntries(channels.map(c=>newest(c.id)).filter(Boolean).map(m=>[m.channel,{id:m.id,author:m.author,text:m.text.slice(0,90),created:m.created}])),
   saved:saved.toReversed().map(s=>{const m=msg(s.mid);return {mid:s.mid,created:s.created,remind:s.remind??null,channel:m.channel,author:m.author,text:s.remind?m.text.slice(0,120):''}}),
   began:{said:true,asked:true},reactions:w.reactions,build:'try',hasPassword:true}
 }
 function read(q){
  let list=messages,root
  const has=k=>q.get(k)==='1',limit=Math.min(100,+q.get('limit')||60)
  if(q.has('thread')){
   let up=msg(q.get('thread'));for(let m;up.reply!=null&&(m=messages.find(x=>x.id===up.reply));)up=m
   root=up.id;const tree=new Set([root]);for(const m of messages)if(tree.has(m.reply))tree.add(m.id)
   list=messages.filter(m=>tree.has(m.id))
  }else{
   if(q.has('channel')){channel(q.get('channel'));list=list.filter(m=>m.channel===q.get('channel'))}
   if(q.has('q')){const s=q.get('q').toLowerCase();list=list.filter(m=>m.text.toLowerCase().includes(s))}
   if(q.has('from'))list=list.filter(m=>m.author===q.get('from'))
   if(q.get('has')==='file')list=list.filter(m=>m.file!=null||m.link!=null)
   if(has('pinned'))list=list.filter(m=>m.pinned)
   if(has('mentions'))list=list.filter(m=>m.mentions.includes(me))
   if(has('inbox'))list=list.filter(m=>counted(m)&&calls(m))
   if(has('saved'))list=list.filter(m=>saved.some(s=>s.mid===m.id))
   if(q.has('before'))list=list.filter(m=>m.id<+q.get('before'))
   const at=+q.get('around'),half=Math.ceil(limit/2)
   list=q.has('around')?[...list.filter(m=>m.id<=at).slice(-half),...list.filter(m=>m.id>at).slice(0,half)]:q.has('after')?list.filter(m=>m.id>+q.get('after')).slice(0,limit):list.slice(-limit)
  }
  const below=id=>messages.filter(m=>m.reply===id)
  return {messages:list,threads:Object.fromEntries(list.filter(m=>below(m.id).length).map(m=>[m.id,{n:below(m.id).length,last:below(m.id).at(-1).id}])),
   polls:Object.fromEntries(list.filter(m=>polls.has(m.id)).map(m=>[m.id,pollOf(polls.get(m.id))])),...(root?{root}:{}),...(q.has('channel')?{readers:{...readers[q.get('channel')],[me]:reads[q.get('channel')].seen}}:{})}
 }

 // ---- AIs in the channels
 const maker=b=>({claude:'claude',gemini:'gemini'})[b.provider]||'codex'
 const others=bot=>users.filter(u=>u.active&&u.kind!=='system'&&u.id!==bot&&(u.kind==='human'||u.paired))
 const step=(j,progress,status)=>{const t=j.task&&task(j.task);if(t&&t.status!=='done')Object.assign(t,{progress,updated:now()},status?{status}:{})}
 function hire(b,m,{task=null,mode='chat',scope='single'}={}){
  const p=models[b.id],j={...blank.job,id:fresh('job',jobs),channel:m.channel,source:m.id,author:b.owner,bot:b.id,reviewer:b.owner,mode,status:'queued',created:now(),updated:now(),version:1,task,scope,...(p?.model?{pick:some(p,'model',...(p.effort?['effort']:[]))}:{})}
  jobs.push(j);answer(j);return j
 }
 // The words before, as far as the answer has to know them.
 function trail(m,scope){
  const out=[],name=u=>u?.kind==='bot'?u.name+' · AI':u?.name||''
  if(scope==='room')for(const x of messages.filter(x=>x.channel===m.channel&&x.id<m.id&&x.author!=='system').slice(-8))out.push({author:name(user(x.author)),text:x.text})
  else for(let q=m.reply;q!=null&&out.length<8;q=msg(q).reply){out.unshift({author:name(user(msg(q).author)),text:msg(q).text});if(scope==='single')break}
  return out
 }
 function answer(j){
  const b=user(j.bot),v=j.version,still=s=>j.version===v&&j.status===s
  if(!b?.paired)return
  after(between(500,1100,j.id),()=>{
   if(!still('queued'))return
   Object.assign(j,{status:'working',updated:now()});step(j,atWork,'doing');changed()
   after(between(1900,3000,j.id),()=>{
    if(!still('working'))return
    const m=msg(j.source),t=j.task&&task(j.task)
    j.draft=answers.canned(b.name,maker(b),{mode:j.mode,text:m.text,context:trail(m,j.scope),colleagues:others(b.id).map(u=>({name:u.name,ai:u.kind==='bot'})),use:j.pick,...(t?{task:{title:t.title}}:{})})
    if(j.mode==='plan')j.plan=answers.plan(b,me)
    Object.assign(j,{status:'review',model:b.model,updated:now()});step(j,toRead)
    // The owner may let it answer without reading along. 周棠 does.
    if(j.mode==='chat'&&(mine(b)?manners[b.id].publish==='direct':true))publish(j,j.draft,{auto:true})
    changed()
   })
  })
 }
 const named=(bot,text)=>calledIn(text,others(bot))
 function publish(j,text,{by=null,auto=false,hand=true}={}){
  const {called,tasks:given}=hand&&!j.plan?named(j.bot,text):{called:[],tasks:[]},ais=called.filter(u=>u.kind==='bot').slice(0,3)
  const m=send(j.channel,j.bot,text,{reply:j.source,mentions:[...called.filter(u=>u.kind==='human'),...ais].map(u=>u.id),review:{reviewer:j.reviewer,model:j.model,...(auto?{auto:true}:{})}}),rows=[]
  for(const r of j.plan||[]){
   const c=channels.find(c=>c.parent===j.channel&&c.name===r.name)||addChannel(r.name,tr`项目分工与进度`,j.channel),t=addTask(me,c.id,r.title,{assignee:me,bot:r.bot})
   log(t,j.bot,tr`拟了这份分工`);rows.push({channel:c.id,id:t.id})
  }
  Object.assign(j,{status:'published',result:m.id,auto:+auto,version:j.version+1,updated:now(),draft:null,plan:null})
  const t=j.task&&task(j.task),said=t&&messages.some(x=>x.works?.some(w=>w.id===t.id))
  if(t&&by&&said&&t.status!=='done'){Object.assign(t,{status:'done',progress:'',updated:now()});log(t,by,tr`看过结果并发布，完成了`)}
  else step(j,'回复已发布，等待负责人验收')
  const inside=meetings.some(x=>x.channel===m.channel)
  for(const b of ais)turnTo(m,b,{scope:inside?'room':m.reply!=null?'thread':'single'})
  // Meetings settle their tasks in the minutes.
  if(!inside)for(const g of given){
   if(tasks.some(x=>x.channel===m.channel&&x.title===g.title&&x.status!=='done'&&!x.removed))continue
   const person=g.user.kind==='human'?g.user.id:null,t=addTask(m.author,m.channel,g.title,{assignee:person,reviewer:person||user(m.author).owner,detail:(g.detail&&g.detail+'\n\n')+tr`来自 #${m.id}`}),p=announce(t,m.author,g.user.id,tr`新任务 #${t.id} · ${t.title}`,m.id)
   if(!person)turnTo(p,g.user,{task:t.id,scope:'thread'})
  }
  return {id:m.id,rows}
 }
 // Somebody turns to an AI. Its owner decides, now or by a rule made before.
 function turnTo(m,b,{scope='single',task=null}={}){
  const from=user(m.author),sponsor=from.owner||from.id,r=reach[b.id]
  const a={id:fresh('ask',asks),bot:b.id,asker:m.author,sponsor,backer:sponsor,origin:sponsor,channel:m.channel,source:m.id,scope,root:m.id,hop:1,status:'waiting',created:now(),...blank.ask,task}
  asks.push(a)
  if(sponsor===b.owner)begin(a,'own')
  else if(r?.how==='auto'&&r.left>0&&!task){r.left--;begin(a,'rule')}
  // In the trial the colleagues are kind and say yes after a moment.
  else{if(task)step({task},wish);if(b.owner!==me)after(5000,()=>{if(a.status==='waiting'){begin(a,'once');changed()}})}
 }
 function begin(a,how){
  const b=user(a.bot),t=a.task&&task(a.task)
  if(t){Object.assign(t,{bot:b.id,reviewer:b.owner,assignee:t.author===b.owner&&t.assignee||b.owner,progress:asked,updated:now()});log(t,b.owner,tr`让 ${b.name} 接手`)}
  Object.assign(a,{status:'accepted',how,decided:now()});a.job=hire(b,msg(a.source),{task:a.task,scope:a.scope}).id
 }
 const cancel=j=>{if(live.includes(j.status)){Object.assign(j,{status:'cancelled',version:j.version+1,draft:null,plan:null,updated:now()});step(j,'请求已取消')}}
 // A changed or withdrawn message takes everything along that nobody has answered yet.
 function invalidate(m){for(const j of jobs)if(j.source===m.id)cancel(j);for(const a of asks)if(a.source===m.id&&a.status==='waiting')a.status='cancelled'}
 // Whoever a message calls hears about it. `work` is what it gives the own AIs to do.
 function call(m,{mode='chat',scope='single',work='',task:old=null}){
  const bots=m.mentions.map(user).filter(u=>u?.kind==='bot'),before=m.works||[];m.works=[]
  for(const b of bots.filter(mine)){
   let t=null
   if(work){
    const had=before.map(x=>task(x.id)).find(t=>t?.bot===b.id),carry=old!=null&&task(old)?.bot===b.id&&task(old)
    t=had||carry
    if(!t){t=addTask(me,m.channel,work,{assignee:me,bot:b.id,detail:tr`来自 #${m.id}`,note:tr`在 #${m.id} 里派给 ${b.name}`})}
    Object.assign(t,{status:'todo',progress:asked,updated:now()},had?{title:work}:{});m.works.push({id:t.id,...(carry&&!had?{more:true}:{})})
   }
   hire(b,m,{mode,scope,task:t?.id??null})
  }
  for(const x of before)if(!m.works.some(y=>y.id===x.id)){const t=task(x.id);if(t&&t.status!=='done'){Object.assign(t,{removed:now(),status:'done'});log(t,me,tr`撤回了派活`)}}
  if(!m.works.length)delete m.works
  for(const b of bots.filter(b=>!mine(b)))turnTo(m,b,{scope})
 }

 // ---- Tasks and channels
 const log=(t,uid,note)=>(events[t.id]??=[]).unshift({id:fresh('event',Object.values(events).flat()),at:now(),uid,note})
 function addTask(author,ch,title,{note=tr`创建了任务`,...more}={}){
  const t={id:fresh('task',tasks),channel:ch,author,title,status:'todo',created:now(),updated:now(),...blank.task,reviewer:author,...more}
  tasks.push(t);log(t,author,note);return t
 }
 function announce(t,from,to,text,reply=null){
  const who=to&&to!==from&&user(to)
  return Object.assign(send(t.channel,from,text+(who?tr` · 交给 @${who.name}`:''),{mentions:who?[to]:[],reply}),{task:t.id})
 }
 function addChannel(name,topic,parent){
  if(channels.some(c=>c.parent===parent&&c.name.toLowerCase()===name.toLowerCase()))no(tr`本项目中已有同名频道`)
  const c={id:'c'+(channels.length+1),name,...blank.channel,topic,parent,creator:me};channels.push(c);reads[c.id]={seen:0,muted:false,starred:false};readers[c.id]={};return c
 }
 const states=()=>({todo:tr`待开始`,doing:tr`进行中`,done:tr`已完成`}),levels=()=>[tr`普通`,tr`低`,tr`中`,tr`高`]
 function change(t,b){
  const was={...t},claim=!t.assignee&&!t.bot&&b.status==='doing',notes=[],name=id=>user(id)?.name||''
  if(b.bot&&!mine(user(b.bot)))no(tr`只能给自己的 AI 派活`,403)
  Object.assign(t,some(b,'title','status','due','priority','detail','progress','bot','reviewer'),{updated:now()})
  t.detail??='';t.due||=null;t.bot||=null;t.progress??=''
  if(Object.hasOwn(b,'assignee')){t.assignee=b.assignee||(t.bot?t.reviewer:null);if(!t.assignee&&!b.status)t.status='todo'}
  if(claim)t.assignee=me
  if(t.status!==was.status)notes.push(tr`把状态改为${states()[t.status]}`)
  if(t.assignee!==was.assignee)notes.push(claim?tr`认领了任务`:t.assignee?tr`把负责人改为 ${name(t.assignee)}`:tr`放回了待认领`)
  if(t.bot!==was.bot)notes.push(t.bot?tr`交给 ${name(t.bot)} 协助`:tr`取消了 AI 协助`)
  if(t.title!==was.title)notes.push(tr`把标题改为“${t.title}”`)
  if(t.due!==was.due)notes.push(t.due?tr`把截止日期改为 ${t.due}`:tr`取消了截止日期`)
  if(t.priority!==was.priority)notes.push(tr`把优先级改为${levels()[t.priority]}`)
  if(t.detail!==was.detail)notes.push(tr`更新了说明`)
  if(notes.length)log(t,me,notes.join(tr`，`))
  if(t.assignee&&t.assignee!==was.assignee&&t.assignee!==me)announce(t,me,t.assignee,tr`任务 #${t.id} · ${t.title}`)
  for(const j of jobs)if(j.task===t.id&&(t.status==='done'||t.bot!==j.bot))cancel(j)
 }

 // ---- Private talks
 const talk=id=>talks.find(t=>t.id===+id)||no(tr`没有这段对话`,404),jobIn=id=>{for(const t of talks){const j=t.jobs.find(j=>j.id===+id);if(j)return {t,j}}return no(tr`没有这段对话`,404)}
 const postIn=id=>{for(const t of talks){const p=t.posts.find(p=>p.id===+id);if(p)return {t,p}}return no(tr`没有这段对话`,404)}
 const touch=t=>{t.updated=now();quietly()}
 const face=t=>({id:t.id,seat:t.seat,owner:t.owner,title:t.title,updated:t.updated,fresh:t.posts.filter(p=>p.id>t.seen&&p.author!==t.owner).length,busy:t.jobs.filter(j=>running.includes(j.status)).length})
 const ours=()=>talks.filter(t=>t.owner===me&&!t.hidden).sort((a,b)=>b.updated-a.updated),visits=()=>talks.filter(t=>t.owner!==me).sort((a,b)=>b.updated-a.updated)
 function summary(){
  return {fresh:ours().reduce((n,t)=>n+face(t).fresh,0),busy:ours().flatMap(t=>t.jobs.filter(j=>['queued','working'].includes(j.status)).map(j=>({...some(j,'bot','name','kind','title','status'),talk:t.id}))),
   asked:visits().flatMap(t=>t.jobs.filter(j=>j.status==='waiting').map(j=>({id:j.id,bot:j.bot,talk:t.id,created:j.created,who:t.owner,text:t.posts.find(p=>p.id===j.source).text})))}
 }
 function view(q){
  const pick=q.get('talk'),t=pick==='0'?null:pick?talk(pick):ours().find(t=>!t.seat)||null,before=+q.get('before')||Infinity
  const posts=t?t.posts.filter(p=>p.id<before).slice(-80):[],first=posts.length?Math.min(...posts.map(p=>p.root??p.id)):0,used={}
  for(const j of talks.flatMap(t=>t.jobs))if(j.status==='done'&&j.updated>now()-day&&mine(user(j.bot)))used[j.bot]=(used[j.bot]||0)+1
  return {talks:ours().map(face),visits:visits().map(face),talk:t&&{...face(t),seen:t.seen},more:posts.length===80,posts:posts.map(({once,...p})=>p),jobs:t?t.jobs.filter(j=>j.root>=first).map(({detail,...j})=>j):[],
   crew:talks.filter(t=>t.owner===me).flatMap(t=>t.posts).filter(p=>p.crew&&!p.once&&p.kind!=='round').sort((a,b)=>a.id-b.id).at(-1)?.crew||null,used,own:summary()}
 }
 function write(t,p){
  const row={id:fresh('post',talks.flatMap(t=>t.posts)),author:me,text:'',created:now(),kind:'say',...blank.post,...p};t.posts.push(row);return row
 }
 function give(t,p){
  const j={id:fresh('line',talks.flatMap(t=>t.jobs)),version:1,created:now(),updated:now(),status:'queued',...blank.line,...p};t.jobs.push(j);if(j.status==='queued')think(t,j);return j
 }
 // One model of one own AI at the table, under its own name.
 function seat({bot,model='',effort=''}){
  const b=user(bot);if(!mine(b))no(tr`这里只能找自己的 AI`,403)
  const {list=[],...own}=models[bot]||{},m=list.find(m=>m.id===(model||own.model))
  return {bot,name:m?.name||b.name,...(m?{use:{model:m.id,...(m.efforts?.includes(effort||own.effort)?{effort:effort||own.effort}:m.effort?{effort:m.effort}:{})}}:{})}
 }
 const table=c=>({bot:c.bot,name:c.name,pick:c.use||null})
 function allies(t,root){
  const out=new Map()
  for(const p of [...t.posts.filter(p=>p.id===root),...t.posts.toReversed()])for(const c of p.crew||[])if(!out.has(c.name))out.set(c.name,c)
  return [...out.values()]
 }
 function paper(t,j){
  const src=t.posts.find(p=>p.id===j.source),name=p=>p.name||user(p.author)?.name||'',root=t.posts.find(p=>p.id===j.root)
  return {room:t.seat?'guest':'own',kind:j.kind,you:{name:j.name},text:['part','merge'].includes(j.kind)?root.text:src.text,context:t.posts.filter(p=>p.id<src.id&&p.kind!=='round').map(p=>({author:name(p),text:p.text})),
   team:t.seat?[]:allies(t,j.root).filter(c=>j.kind==='split'||c.name!==j.name).map(c=>({name:c.name})),...(j.title?{task:{title:j.title}}:{}),
   ...(j.kind==='merge'?{pieces:t.jobs.filter(x=>x.root===j.root&&x.kind==='part'&&x.status==='done').map(x=>({title:x.title,author:x.name}))}:{})}
 }
 function think(t,j){
  const b=user(j.bot),v=j.version,still=s=>j.version===v&&j.status===s&&t.jobs.includes(j)
  if(!b?.paired)return
  after(between(250,800,j.id),()=>{
   if(!still('queued'))return
   Object.assign(j,{status:'working',updated:now()});touch(t)
   after(between(1500,3600,j.id),()=>{
    if(!still('working'))return
    const p=write(t,{author:b.id,name:j.name,text:answers.spoken(maker(b),paper(t,j)),kind:j.kind,title:j.title,root:j.root,job:j.id})
    Object.assign(j,{status:'done',result:p.id,model:b.model,version:j.version+1,updated:now()});goOn(t,j,p);touch(t)
   })
  })
 }
 // Own AIs may turn to each other without asking, a few times per question.
 function goOn(t,j,p){
  if(j.kind==='part')return settle(t,j.root)
  if(!['ask','call','work','split'].includes(j.kind))return
  const split=j.kind==='split',{called,tasks:given}=calledIn(p.text,allies(t,j.root).filter(c=>split||c.name!==j.name))
  let left=6-(split?0:t.jobs.filter(x=>x.root===j.root&&['call','part'].includes(x.kind)).length)
  for(const g of given)if(left-->0)give(t,{...table(g.user),root:j.root,source:p.id,kind:'part',title:g.title})
  if(!split)for(const c of called.slice(0,2))if(left-->0)give(t,{...table(c),root:j.root,source:p.id,kind:'call'})
 }
 // Every part is in, so whoever shared out the work puts it together.
 function settle(t,root,early=false){
  const of=k=>t.jobs.filter(j=>j.root===root&&j.kind===k),lead=of('split').find(j=>j.status==='done'),parts=of('part'),rest=parts.filter(j=>j.status!=='done')
  if(!lead||of('merge').some(j=>['queued','working','done'].includes(j.status))||rest.length===parts.length||rest.some(j=>running.includes(j.status))||rest.length&&!early)return false
  give(t,{...some(lead,'bot','name','pick','title'),root,source:lead.result,kind:'merge'});return true
 }
 const halt=(t,ok)=>{for(const j of t.jobs)if(running.includes(j.status)&&ok(j))Object.assign(j,{status:'stopped',version:j.version+1,updated:now()});touch(t)}
 const deeds={
  say(b){
   const text=need(b.text,24000)
   let t=b.talk!=null?talk(b.talk):b.seat&&talks.find(t=>t.owner===me&&t.seat===b.seat)
   if(!t){t={id:fresh('talk',talks),owner:me,updated:now(),...structuredClone(blank.talk),seat:b.seat||''};talks.push(t)}
   t.hidden=false
   const work=t.seat?'':b.work||'',crew=t.seat?null:b.to.map(seat),split=b.split===true&&!!work&&crew.length>1
   const p=write(t,{text,kind:work?'work':'say',title:work,...(crew?{crew}:{}),...(b.once?{once:true}:{})})
   t.title||=brief((work||text).split('\n').map(l=>l.replace(/^[\s#>*`-]+/,'').trim()).find(Boolean)||text,59)
   if(t.seat){
    const c=user(t.seat),r=reach[c.id],free=r?.how==='auto'&&r.left>0,j=give(t,{bot:c.id,name:c.name,root:p.id,source:p.id,kind:'guest',...(free?{how:'rule'}:{status:'waiting'})})
    if(free)r.left--;else after(5000,()=>{if(j.status==='waiting'){Object.assign(j,{status:'queued',how:'once'});think(t,j);touch(t)}})
   }else for(const c of split?crew.slice(0,1):crew)give(t,{...table(c),root:p.id,source:p.id,kind:split?'split':work?'work':'ask',title:work})
   touch(t);return {talk:t.id,post:p.id}
  },
  round(b){
   const t=talk(b.talk),crew=b.to.map(seat),p=write(t,{text:tr`互相看看`,kind:'round',crew,once:true})
   for(const c of crew)give(t,{...table(c),root:p.id,source:p.id,kind:'round'})
   touch(t);return {talk:t.id,post:p.id}
  },
  stop(b){if(b.job!=null){const {t,j}=jobIn(b.job);halt(t,x=>x===j)}else if(b.root!=null)halt(postIn(b.root).t,j=>j.root===+b.root);else halt(talk(b.talk),()=>true)},
  again(b){
   const {t,j}=jobIn(b.job),c=b.to?table(seat(b.to)):some(j,'bot','name','pick')
   if(j.status==='done')give(t,{...some(j,'root','source','kind','title'),...c})
   else{Object.assign(j,c,{status:'queued',version:j.version+1,note:'',updated:now()});think(t,j)}
   touch(t)
  },
  remove(b){
   const {t,p}=postIn(b.post),all=p.root==null
   t.posts=t.posts.filter(x=>x!==p&&!(all&&x.root===p.id));t.jobs=t.jobs.filter(j=>all?j.root!==p.id:j.id!==p.job&&!(j.source===p.id&&j.status!=='done'));touch(t)
  },
  drop(b){const t=talk(b.talk);halt(t,()=>true);if(t.seat&&t.owner===me)t.hidden=true;else talks.splice(talks.indexOf(t),1);quietly()},
  share(b){
   const {p}=postIn(b.post),c=user(p.author);open(b.channel)
   const m=send(b.channel,c.id,need(b.text??p.text,24000),{review:{reviewer:me,model:c.model}})
   jobs.push({id:fresh('job',jobs),channel:b.channel,author:me,bot:c.id,reviewer:me,mode:'manual',status:'published',updated:now(),version:2,...blank.job,result:m.id,model:c.model});changed();return {message:m.id}
  },
  allow(b){
   const {t,j}=jobIn(b.job);if(j.status!=='waiting')no(tr`这个问题已经处理过或过期了`)
   if(b.keep==='always')rule(j.bot,t.owner,'auto',b.daily??5)
   Object.assign(j,{status:'queued',how:b.keep==='always'?'rule':'once',updated:now()});helped(j.bot,t.owner);think(t,j);touch(t)
  },
  refuse(b){const {t,j}=jobIn(b.job);if(b.block===true)rule(j.bot,t.owner,'block');Object.assign(j,{status:'declined',how:'no',version:j.version+1,updated:now()});touch(t)},
  merge(b){const {t}=postIn(b.root);if(!settle(t,+b.root,true))no(tr`还没有可以合成的部分`);touch(t)},
  rename(b){talk(b.talk).title=need(b.title,60);quietly()},
  seen(b){const t=talk(b.talk);t.seen=Math.max(t.seen,+b.post||0);quietly()}}
 function rule(bot,uid,mode,daily){const w=manners[bot];w.rules=w.rules.filter(r=>r.uid!==uid);if(mode!=='ask')w.rules.push({uid,mode,daily:mode==='auto'?daily:0})}
 const helped=(bot,uid)=>{const w=manners[bot];w.spent++;w.by[uid]=(w.by[uid]||0)+1}

 // ---- Meetings
 function meet(b){
  if(b.action==='create'){
   const c=addChannel(need(b.title,40),b.topic||(b.kind==='rehearsal'?tr`汇报演练`:tr`团队会议`),b.parent)
   meetings.push({channel:c.id,parent:b.parent,title:c.name,topic:b.topic||'',kind:b.kind,host:me,status:'active',version:1,notes:'',items:[],confirmed:[]});return {channel:c.id,status:'active',version:1}
  }
  const m=meetings.find(m=>m.channel===b.channel)||no(tr`找不到这场会议`,404)
  if(b.version!==m.version)no(tr`纪要版本已变化，请重新核对`)
  if(b.action==='close'){
   if(jobs.some(j=>j.channel===m.channel&&live.includes(j.status)))no(tr`会场还有 AI 请求，请先复核发布或取消`)
   const said=messages.filter(x=>x.channel===m.channel&&user(x.author)?.kind!=='system').map(x=>({...some(x,'id','author','text','file','link','reply'),authorName:user(x.author)?.name||'',kind:user(x.author)?.kind,active:1}))
   Object.assign(m,extract(m,said,tr),{status:'review',confirmed:[],version:m.version+1})
  }else if(b.action==='edit')Object.assign(m,{notes:b.notes,items:b.items,confirmed:[],version:m.version+1})
  else if(b.action==='reopen')Object.assign(m,{status:'active',notes:'',items:[],confirmed:[],version:m.version+1})
  else if(b.action==='confirm'){
   sign(m,me)
   // The others read it, too, and agree.
   for(const [i,uid] of required(m).filter(u=>u!==me).entries())after(1800*(i+1),()=>{if(m.version===b.version&&m.status==='review'){sign(m,uid);changed()}})
  }
  return some(m,'channel','status','version')
 }
 const required=m=>[...new Set([m.host,...m.items.map(i=>i.assignee)])]
 function sign(m,uid){
  if(!m.confirmed.includes(uid))m.confirmed.push(uid)
  if(!required(m).every(u=>m.confirmed.includes(u)))return
  for(const i of m.items)i.task=addTask(m.host,m.parent,i.title,{assignee:i.assignee,reviewer:i.assignee,bot:i.bot||null}).id
  Object.assign(m,{status:'done',version:m.version+1})
 }

 // ---- Requests, named like the addresses of the real room
 const onlyFile=(m,f)=>m.text===tr`共享文件 · ${f.name}`
 const gets={
  state,messages:read,own:view,tasks:q=>({events:events[q.get('id')]||[]}),
  audit:()=>({invites:0,events:[]}),
  account:()=>({hasPassword:true,strong:true,twoFactor:false,recoveryLeft:0,sessions:[{id:'here',label:tr`浏览器`,created:start,seen:now(),expires:start+14*day,current:true}],events:[]})}
 const posts={
  read(b){
   if(b.all===true)for(const c of channels)reads[c.id].seen=messages.at(-1).id
   else{const r=reads[channel(b.channel).id];if(b.id!=null)r.seen=b.unread===true?b.id:Math.max(r.seen,b.id);Object.assign(r,some(b,'muted','starred'))}
   return {reads:marks()}
  },
  typing:()=>({}),
  saves(b){
   const i=saved.findIndex(s=>s.mid===b.id);if(i>=0)saved.splice(i,1)
   if(b.saved)saved.push({mid:msg(b.id).id,created:now(),remind:b.remind??null})
   return {saved:state().saved}
  },
  messages(b){
   open(b.channel);const f=b.file!=null&&file(b.file),m=send(b.channel,me,b.text||f?need(b.text||tr`共享文件 · ${f.name}`,24000):need(''),{reply:b.reply??null,file:b.file??null,mentions:[...new Set(b.mentions||[])]})
   if(b.citation!=null){m.citation=+b.citation;citations.unshift({file:m.citation,mid:m.id,channel:m.channel})}
   call(m,b)
   // The two who are here see it, and one of them says so.
   after(1300,()=>{for(const uid of ['tess','kai']){readers[m.channel][uid]=m.id;tell('read',{uid,channel:m.channel,mid:m.id})}})
   if(!m.mentions.length&&!m.reply)after(2600,()=>{if(!gone.includes(m.text)&&!m.reactions.length){m.reactions.push({uid:'kai',emoji:'👍'});changed()}})
   changed();return {message:m}
  },
  message(b){
   const m=msg(b.id);open(m.channel)
   if(b.action==='pin')m.pinned=1-m.pinned
   else{
    invalidate(m)
    if(b.action==='delete'){polls.delete(m.id);delete m.citation;Object.assign(m,{text:gone[0],edited:now(),pinned:0,mentions:[]});call(m,{})}
    else{Object.assign(m,{text:need(b.text,24000),edited:now(),mentions:[...new Set(b.mentions||[])]});if(m.author===me)call(m,b)}
   }
   changed()
  },
  react(b){const m=msg(b.id),i=m.reactions.findIndex(r=>r.uid===me&&r.emoji===b.emoji);if(i>=0)m.reactions.splice(i,1);else m.reactions.push({uid:me,emoji:b.emoji});changed()},
  polls(b){
   if(b.id==null){
    open(b.channel);const m=send(b.channel,me,tr`投票 · ${b.question}`+'\n'+b.options.map((o,i)=>(i+1)+'. '+o).join('\n')),p={question:b.question,options:b.options,multi:+!!b.multi,hidden:+!!b.hidden,closes:b.closes??null,closed:false,votes:[]}
    polls.set(m.id,p);for(const [i,uid] of ['kai','tess'].entries())after(2200*(i+1),()=>{if(!over(p)){p.votes.push({uid,choice:(m.id+i)%p.options.length});changed()}})
    changed();return {message:m}
   }
   const p=polls.get(+b.id)||no(tr`投票不存在`,404)
   if(b.action==='close')p.closed=true
   else{if(over(p))no(tr`投票已结束`);p.votes=p.votes.filter(v=>v.uid!==me).concat(b.choices.map(choice=>({uid:me,choice})))}
   changed()
  },
  reviews(b){
   if(b.action==='dispatch'){
    const t=task(b.task);open(t.channel);const m=Object.assign(send(t.channel,me,tr`任务 #${t.id} · ${t.title}`,{mentions:[t.bot]}),{task:t.id,dispatch:true})
    Object.assign(t,{progress:asked,updated:now()});hire(user(t.bot),m,{task:t.id});changed();return {message:m.id}
   }
   const j=jobs.find(j=>j.id===+b.id)||no(tr`该请求不存在`,404);if(j.version!==b.version)no(tr`请求已变化，请重新查看`)
   if(b.action==='view'){
    const {called,tasks:given}=j.plan?{called:[],tasks:[]}:named(j.bot,j.draft)
    return {history:[],text:j.draft,filename:null,plan:j.plan||null,source:j.source!=null?msg(j.source).text:'',version:j.version,next:{ask:called.filter(u=>u.kind==='bot').map(u=>u.id),tasks:given.map(t=>({who:t.user.id,title:t.title}))}}
   }
   if(b.action==='cancel')cancel(j)
   else if(b.action==='retry'){Object.assign(j,{status:'queued',version:j.version+1,updated:now()});answer(j)}
   else{open(j.channel);const out=publish(j,need(b.text??j.draft,24000),{by:me,hand:b.hand!==false});changed();return out}
   changed()
  },
  asks(b){
   if(b.action==='manners')Object.assign(manners[b.bot],some(b,'total','publish'),Object.hasOwn(b,'paused')?{paused:+b.paused}:{})
   else if(b.action==='rule')rule(b.bot,b.uid,b.mode,b.daily)
   else{
    const a=asks.find(a=>a.id===+b.id)||no(tr`该请求不存在`,404)
    if(b.action==='cancel'){const j=jobs.find(j=>j.id===a.job);if(j)cancel(j);else a.status='cancelled'}
    else if(a.status!=='waiting')no(tr`这个请求已经处理过或过期了`)
    else if(b.action==='decline'){if(b.block===true)rule(a.bot,a.sponsor,'block');Object.assign(a,{status:'declined',decided:now()});if(a.task)step(a,'')}
    else{if(b.keep==='always')rule(a.bot,a.sponsor,'auto',b.daily??5);helped(a.bot,a.sponsor);begin(a,{talk:'talk',always:'rule'}[b.keep]||'once')}
   }
   changed()
  },
  tasks(b){
   if(b.id!=null){
    const t=task(b.id)||no(tr`任务不存在`,404)
    if(b.action==='remove'){Object.assign(t,{removed:now(),status:'done'});log(t,me,tr`移除了任务`);for(const j of jobs)if(j.task===t.id)cancel(j)}else change(t,b)
    changed();return {}
   }
   open(b.channel)
   const who=b.assignee&&user(b.assignee),bot=b.bot||(who?.kind==='bot'?who.id:null),person=who?.kind==='human'?who.id:null,begun=!!bot&&b.start===true,far=person&&person!==me
   if(bot&&!mine(user(bot)))no(tr`只能给自己的 AI 派活`,403)
   const reviewer=b.reviewer||person||me,t=addTask(me,b.channel,need(b.title,160),{assignee:person??(bot?reviewer:null),reviewer,bot:begun?null:bot,due:b.due||null,priority:b.priority||0,detail:b.detail||''})
   const m=announce(t,me,far?person:begun?bot:person,tr`新任务 #${t.id} · ${t.title}`)
   if(begun)turnTo(far?announce(t,me,bot,tr`任务 #${t.id} · ${t.title}`):m,user(bot),{task:t.id})
   changed();return {id:t.id}
  },
  meetings(b){const out=meet(b);changed();return out},
  own(b){const out=(Object.hasOwn(deeds,b.action)?deeds[b.action]:no(tr`无效请求`,400))(b);return out||{ok:true}},
  models(b){Object.assign(models[b.bot]??={list:[],own:null},{model:b.model||'',effort:b.effort||''});changed()},
  me(b){const u=user(b.id||me);Object.assign(u,some(b,'title','emoji','status','until','look'));if(b.avatar===null)u.avatar=0;changed()},
  channel(b){
   if(b.id==null){const c=addChannel(need(b.name,40),b.topic||tr`团队共享频道`,b.parent||null);changed();return {id:c.id}}
   const c=channel(b.id),kids=channels.filter(x=>x.parent===c.id)
   if(b.action==='edit')Object.assign(c,{name:need(b.name,40),topic:b.topic||''})
   else{const t=b.action==='archive'?now():0;for(const x of [c,...kids])x.archived=t}
   changed()
  },
  botname(b){user(b.id).name=need(b.name,26);changed()},
  links(b){
   open(b.channel);if(!/^https:\/\/(?:drive|docs)\.google\.com\//.test(b.url))no(tr`只接受云端硬盘的文件、文件夹或 Google 文档分享链接`,400)
   const l={id:fresh('link',links),channel:b.channel,author:me,name:need(b.name,120),url:b.url,created:now()};links.push(l);send(b.channel,me,'Google Drive · '+l.name,{link:l.id});changed();return {id:l.id}
  },
  remove(b){
   const isLink=b.type==='link',from=isLink?links:files,i=from.findIndex(f=>f.id===+b.id),f=from[i];if(!f)no(tr`文件不存在或已删除。`,404)
   from.splice(i,1)
   for(const m of messages.filter(m=>(isLink?m.link:m.file)===f.id)){
    if(isLink||onlyFile(m,f))Object.assign(m,{text:gone[1],pinned:0});else m.text+='\n\n'+tr`（附件已移除）`
    m.file=m.link=null
   }
   changed()
  }}
 // Files stay in this page. `view` is an address that only this page can open.
 function upload({channel:ch,name,quiet,size,view,text,sha=''}){
  open(ch);const f={id:fresh('file',files),channel:ch,author:me,name,size,version:files.filter(f=>f.channel===ch&&f.name===name).length+1,sha,created:now(),view,...(text==null?{}:{text})}
  files.push(f);if(!quiet)send(ch,me,tr`共享文件 · ${f.name}`,{file:f.id});changed();return some(f,'id','channel','author','name','size','version','sha','created')
 }
 async function ask(path,body){
  const [name,query]=path.split('?'),look=/^files\/(\d+)\/preview$/.exec(name)
  try{
   if(look){const f=file(look[1]);return {status:200,data:f?.text==null?no(tr`这种文件请下载后查看。`,415):{name:f.name,text:f.text,truncated:false}}}
   const fn=body===undefined?Object.hasOwn(gets,name)&&gets[name]:Object.hasOwn(posts,name)&&posts[name]
   if(!fn)no(tr`试玩里做不了这个，开一个自己的就可以。`)
   return {status:200,data:fn(body??new URLSearchParams(query))||{ok:true}}
  }catch(e){if(!e.status)console.error(e);return {status:e.status||500,data:{error:e.status?e.message:tr`出了点问题，刷新一下就好`}}}
 }
 function setFace(id,view){Object.assign(user(id),{avatar:now(),face:view});changed()}
 return {ask,upload,setFace,file,face:id=>user(id)?.face,listen(f){heard.add(f);return()=>heard.delete(f)}}
}
