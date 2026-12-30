// The room as this browser knows it. Views read from here and never fetch
// state on their own, so one server signal leads to one redraw.
import {tr,debounce,keep,clamp,dayKey} from './util.js'
import {nameBook} from './markdown.js'
import {lang,marks} from './lang.js'
import {lookAt,readLook} from './art.js'

export const S={ready:false,linked:true,typing:new Map(),drafts:new Map(),users:[],channels:[],jobs:[],tasks:[],meetings:[],files:[],links:[],citations:[],saved:[],asks:[],votes:[],reach:{},manners:{},models:{},reads:{},previews:{},own:{fresh:0,busy:[],asked:[]}}
const listeners=new Map()
export const on=(name,fn)=>{listeners.set(name,[...(listeners.get(name)||[]),fn]);return fn}
export const emit=(name,...a)=>{for(const fn of listeners.get(name)||[])fn(...a)}

export async function api(path,body){
 let r
 const blob=body instanceof Blob
 try{r=await fetch('/api/'+path,{method:body===undefined?'GET':'POST',headers:{'X-Room':'1','Accept-Language':lang,...(body===undefined?{}:{'Content-Type':blob?'application/octet-stream':'application/json'})},body:blob?body:body===undefined?undefined:JSON.stringify(body)})}
 catch{throw Object.assign(Error(tr`网络没有连上，请检查后重试`),{offline:true})}
 const data=await r.json().catch(()=>({}))
 if(!r.ok){
  if(r.status===401&&S.ready){S.ready=false;emit('signedout')}
  throw Object.assign(Error(data.error||tr`服务暂不可用，请稍后重试`),{status:r.status,need:data.need})
 }
 return data
}
// XHR is the only way to report upload progress.
export function upload({channel,file,name,quiet,progress}){
 return new Promise((done,no)=>{
  const x=new XMLHttpRequest(),q=new URLSearchParams({channel,name})
  if(quiet)q.set('quiet','1')
  x.open('POST','/api/files?'+q);x.setRequestHeader('X-Room','1');x.setRequestHeader('Accept-Language',lang);x.setRequestHeader('Content-Type','application/octet-stream')
  x.upload.onprogress=e=>e.lengthComputable&&progress?.(e.loaded/e.total)
  x.onload=()=>{
   let d={};try{d=JSON.parse(x.responseText)}catch{}
   x.status===200?done(d.file):no(Object.assign(Error(d.error||tr`上传失败`),{status:x.status}))
  }
  x.onerror=()=>no(Object.assign(Error(tr`上传中断，请检查网络`),{offline:true}));x.send(file)
 })
}

const gone={name:tr`已移除成员`,kind:'human',active:0,seen:0}
export const user=id=>S.byUser?.get(id)||{id,...gone}
export const channel=id=>S.byChannel?.get(id)
export const rootOf=id=>{const c=channel(id);return c?.parent?channel(c.parent)||c:c}
export const pathOf=id=>{const c=channel(id);return c?(c.parent?(channel(c.parent)?.name||'')+' / ':'')+c.name:tr`已失效的频道`}
export const admin=()=>S.me==='owner'
// The owner of a room on this very computer, whose window looks for AIs by itself.
export const beside=()=>admin()&&!S.hosted
export const people=()=>S.users.filter(u=>u.active&&u.kind==='human')
export const bots=()=>S.users.filter(u=>u.active&&u.kind==='bot')
export const myBots=()=>bots().filter(u=>u.owner===S.me)
export const roots=()=>S.channels.filter(c=>!c.parent)
export const meetingOf=ch=>S.meetings.find(m=>m.channel===ch)
export const readonly=ch=>{const c=channel(ch),m=meetingOf(ch);return !c||!!c.archived||(!!m&&m.status!=='active')}
// Channels one can still write in, in tree order.
export const openChannels=()=>roots().flatMap(r=>[r,...S.channels.filter(c=>c.parent===r.id)]).filter(c=>!readonly(c.id))
const recent=(t,ms)=>Number.isFinite(t)&&Date.now()-t<ms
// A program has to stay open on a computer. A ChatGPT Dot is called, once it was
// told to listen.
export const isDot=u=>u?.provider==='dot'
export const working=u=>!!(u.active&&u.paired&&(isDot(u)?u.wakes:recent(u.workerAt,90000)))
export const modelOf=u=>working(u)&&recent(u.modelAt,90000)&&u.model?u.model:''
export const present=u=>u.kind==='bot'?working(u):u.id===S.me||!!u.online||recent(u.seen,60000)
export const presence=u=>!u.active?tr`已停用`:u.kind==='bot'?(!u.paired?tr`未连接`:working(u)?isDot(u)?tr`可以叫它`:tr`在线接单`:isDot(u)?tr`已连接，还没开始听`:tr`已配对，客户端未运行`):present(u)?tr`在线`:u.seen?tr`最近活跃 ${lastSeen(u.seen)}`:tr`未登录过`
function lastSeen(t){const m=Math.floor((Date.now()-t)/60000);return m<60?tr`${Math.max(1,m)} 分钟前`:m<1440?tr`${Math.floor(m/60)} 小时前`:tr`${Math.floor(m/1440)} 天前`}
export const file=id=>S.byFile?.get(Number(id))
export const link=id=>S.links.find(l=>l.id===Number(id))
export const library=()=>[...S.files,...S.links].sort((a,b)=>b.created-a.created)
export const task=id=>S.tasks.find(t=>t.id===Number(id))
export const savedMark=mid=>S.saved.find(x=>x.mid===mid)
export const canPlan=t=>admin()||t.author===S.me||t.reviewer===S.me
export const canEdit=t=>canPlan(t)||t.assignee===S.me
export const mineTask=t=>[t.assignee,t.reviewer].includes(S.me)||(t.bot&&user(t.bot).owner===S.me)
const live=new Set(['queued','working','review','failed'])
export const openJobs=()=>S.jobs.filter(j=>live.has(j.status))
export const myReviews=()=>S.jobs.filter(j=>j.status==='review'&&j.reviewer===S.me)
export const signers=m=>[...new Set([m.host,...m.items.map(i=>i.assignee)].filter(Boolean))]
export const mustSign=m=>m.status==='review'&&signers(m).includes(S.me)&&!m.confirmed.includes(S.me)
export const dueSaved=()=>S.saved.filter(x=>x.remind&&x.remind<=Date.now())
export const directCount=()=>Object.values(S.reads).reduce((n,r)=>n+(r.direct||0),0)
// Things of mine that are due today or should have been done before.
export const dueToday=()=>S.tasks.filter(t=>t.status!=='done'&&t.due&&t.due<=dayKey()&&t.assignee===S.me&&!t.bot)
export const inboxCount=()=>directCount()+myReviews().length+asksForMe().length+S.own.asked.length+S.votes.length+S.meetings.filter(mustSign).length+dueSaved().length+dueToday().length
// Requests between people and AIs. An owner decides about their own AI only.
export const asksForMe=()=>S.asks.filter(a=>a.status==='waiting'&&user(a.bot).owner===S.me)
export const taskAsk=t=>S.asks.find(a=>a.task===t.id&&a.status==='waiting')
export const reachOf=b=>b.owner===S.me?{how:'own'}:S.reach[b.id]||{how:'ask'}
// AIs one can turn to, the own ones first.
export const helpers=except=>[...myBots(),...bots().filter(b=>b.owner!==S.me)].filter(b=>b.id!==except&&reachOf(b).how!=='closed')
// What an AI is doing right now, for the lists and the desks.
export function mood(b){
 const jobs=S.jobs.filter(j=>j.bot===b.id),has=(...s)=>jobs.some(j=>s.includes(j.status))
 if(b.owner===S.me&&(S.asks.some(a=>a.bot===b.id&&a.status==='waiting')||S.own.asked.some(a=>a.bot===b.id)))return 'asked'
 if(has('review'))return 'review'
 // What it does in a private room shows for its owner only. Nobody else is told.
 if(working(b))return has('queued','working')||S.own.busy.some(j=>j.bot===b.id)?'busy':'free'
 return b.paired?'away':'off'
}
// Finished work since a moment: tasks by whoever did them, answers by their AI.
export function finished(since){
 const done=S.tasks.filter(t=>t.status==='done'&&t.updated>=since).map(t=>({at:t.updated,by:t.bot||t.assignee||t.reviewer||t.author,text:t.title,task:t.id}))
 const said=S.jobs.filter(j=>j.status==='published'&&j.result&&!j.task&&j.updated>=since).map(j=>({at:j.updated,by:j.bot,text:j.mode==='plan'?tr`拆好了一个项目`:tr`回答了 ${user(S.asks.find(a=>a.job===j.id)?.asker||j.author).name}`,mid:j.result}))
 return [...done,...said].sort((a,b)=>a.at-b.at)
}
// Midnight, some days back.
export const daysAgo=n=>{const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-n);return d.getTime()}
export const unreadTotal=()=>S.channels.reduce((n,c)=>{const r=S.reads[c.id];return n+(!r||c.archived?0:r.muted?r.direct:r.unread)},0)

function take(d){
 Object.assign(S,d)
 S.byUser=new Map(S.users.map(u=>[u.id,u]));S.byChannel=new Map(S.channels.map(c=>[c.id,c]));S.byFile=new Map(S.files.map(f=>[f.id,f]))
 const kinds=S.users.filter(u=>u.active&&u.kind!=='system').map(u=>({name:u.name,kind:u.id===S.me?'me':u.kind}))
 S.looks=new Map(S.users.filter(u=>u.kind==='human').map((u,i)=>[u.id,readLook(u.look)||lookAt(i)]))
 S.names=nameBook([...kinds,...marks.all.map(name=>({name,kind:'me'}))],[...S.channels].sort((a,b)=>!!a.archived-!!b.archived))
}

// The open conversation, one gap-free window of messages.
export const F={channel:null,items:[],older:false,newer:false,threads:{},polls:{},readers:{},divider:0,at:0}
export const T={root:0,items:[],polls:{},threads:{}}
const size=60
function absorb(data,into){Object.assign(into.threads,data.threads);Object.assign(into.polls,data.polls);if(data.readers)into.readers=data.readers}
const settle=()=>{const t=F.items.at(-1)?.id||0;F.pending=(F.pending||[]).filter(p=>p.channel===F.channel&&!(p.sent&&p.sent<=t))}
export async function openFeed(ch,around=0){
 const stamp=++F.at
 F.loading=true
 const data=await api('messages?channel='+ch+'&limit='+size+(around?'&around='+around:''))
 if(stamp!==F.at)return false
 const items=data.messages,below=around?items.filter(m=>m.id<=around).length:0
 Object.assign(F,{channel:ch,items,threads:{},polls:{},readers:{},loading:false,
  older:around?below>=size/2:items.length===size,newer:around?items.length-below>=size/2:false})
 const seen=S.reads[ch]?.seen||0
 F.divider=S.reads[ch]?.unread?seen:0
 absorb(data,F);settle();return true
}
async function reload(){
 if(!F.channel||F.loading)return null
 const ch=F.channel,stamp=F.at,first=F.items[0]?.id,limit=clamp(F.items.length+20,size,100)
 const data=await api('messages?channel='+ch+(F.newer&&first?'&after='+(first-1)+'&limit=100':'&limit='+limit))
 return()=>{
  if(stamp!==F.at||ch!==F.channel)return
  const batch=data.messages,edge=batch[0]?.id
  if(F.newer&&first){const end=batch.at(-1)?.id||0;F.items=batch.concat(F.items.filter(m=>m.id>end));F.newer=batch.length===100||F.newer&&F.items.length>batch.length}
  else{
   // Keep what was scrolled in earlier, unless new messages left a hole.
   const old=edge?F.items.filter(m=>m.id<edge):[],joined=!old.length||F.items.some(m=>m.id>=edge)
   F.items=joined?old.concat(batch):batch
   if(!old.length||!joined)F.older=batch.length===limit
  }
  absorb(data,F);settle()
 }
}
export async function loadOlder(){
 if(!F.older||F.busy||!F.items.length)return false
 F.busy=true
 try{
  const stamp=F.at,ch=F.channel,data=await api('messages?channel='+ch+'&before='+F.items[0].id+'&limit='+size)
  if(stamp!==F.at)return false
  F.items=data.messages.concat(F.items);F.older=data.messages.length===size;const r=F.readers;absorb(data,F);F.readers=r;return true
 }finally{F.busy=false}
}
export async function loadNewer(){
 if(!F.newer||F.busy)return false
 F.busy=true
 try{
  const stamp=F.at,ch=F.channel,data=await api('messages?channel='+ch+'&after='+(F.items.at(-1)?.id||0)+'&limit='+size)
  if(stamp!==F.at)return false
  F.items=F.items.concat(data.messages);F.newer=data.messages.length===size;absorb(data,F);settle();return true
 }finally{F.busy=false}
}
export async function openThread(id){
 if(!id){T.root=0;T.items=[];return}
 const data=await api('messages?thread='+id)
 T.items=data.messages;T.threads={};T.polls={};absorb(data,T);T.root=data.root
}
async function reloadThread(){
 if(!T.root)return null
 const root=T.root,data=await api('messages?thread='+root).catch(()=>null)
 return()=>{if(data&&T.root===root){T.items=data.messages;absorb(data,T)}}
}
// Drafts from my own AI seats that wait for me. Each version is fetched once.
async function loadDrafts(){
 const want=myReviews().slice(0,20),keys=new Set(want.map(j=>j.id+':'+j.version))
 for(const k of S.drafts.keys())if(!keys.has(k))S.drafts.delete(k)
 const missing=want.filter(j=>!S.drafts.has(j.id+':'+j.version))
 if(!missing.length)return
 await Promise.all(missing.map(async j=>{try{S.drafts.set(j.id+':'+j.version,await api('reviews',{action:'view',id:j.id,version:j.version}))}catch{}}))
 emit('change')
}
export const draftOf=j=>S.drafts.get(j.id+':'+j.version)

let running=null,again=false
export function refresh(){
 if(running){again=true;return running}
 running=(async()=>{
  try{
   do{
    again=false
    const [state,...apply]=await Promise.all([api('state'),reload().catch(e=>{if(e.status===404)return null;throw e}),reloadThread()])
    if(S.build&&state.build&&state.build!==S.build)emit('newer')
    const build=S.build||state.build
    take(state);S.build=build
    for(const f of apply)f?.()
    linked(true);emit('change')
   }while(again)
   loadDrafts()
  }finally{running=null}
 })()
 return running
}
export async function enter(){take(await api('state'));S.ready=true;loadDrafts()}
const soon=debounce(()=>refresh().catch(e=>{if(e.offline)linked(false)}),90)
export const nudge=()=>soon()
function linked(v){if(S.linked!==v){S.linked=v;emit('link')}}

let source,retry
// A hidden tab lets a small host fall asleep, unless this person asked for
// notifications in the background.
export const awake=()=>!document.hidden||(keep.get('notify',false)&&typeof Notification!=='undefined'&&Notification.permission==='granted')
export function connect(){
 source?.close();clearTimeout(retry);source=null
 if(!S.ready||!awake())return
 source=new EventSource('/api/events')
 source.onopen=()=>{linked(true);nudge()}
 source.onmessage=nudge
 source.onerror=()=>{
  linked(false)
  if(source?.readyState===2){clearTimeout(retry);retry=setTimeout(()=>{refresh().then(connect,connect)},4000+Math.random()*4000)}
 }
 const data=(name,fn)=>source.addEventListener(name,e=>{try{fn(JSON.parse(e.data))}catch{}})
 data('typing',({uid,channel:ch})=>{
  const m=S.typing.get(ch)||new Map();m.set(uid,Date.now()+4500);S.typing.set(ch,m);emit('typing')
  setTimeout(()=>emit('typing'),4700)
 })
 data('read',({uid,channel:ch,mid})=>{
  if(uid===S.me){if(!ch||mid!==S.reads[ch]?.seen)nudge()}
  else if(ch===F.channel&&mid>(F.readers[uid]||0)){F.readers[uid]=mid;emit('readers')}
 })
 data('own',()=>emit('own'))
 data('presence',({online})=>{const set=new Set(online);for(const u of S.users)u.online=set.has(u.id);emit('presence')})
}
export function disconnect(){source?.close();source=null;clearTimeout(retry)}
export const typers=ch=>[...(S.typing.get(ch)||[])].filter(([uid,t])=>t>Date.now()&&uid!==S.me).map(([uid])=>user(uid)).filter(u=>u.active)

let marking=0
export async function markRead(ch,id,unread=false){
 const r=S.reads[ch]
 if(!r||(!unread&&(id<=r.seen||marking===id)))return
 marking=id
 if(!unread){Object.assign(r,{seen:id,unread:0,direct:0});emit('reads')}
 try{const d=await api('read',{channel:ch,id,...(unread?{unread:true}:{})});S.reads=d.reads;emit('reads')}catch{}finally{marking=0}
}
export async function setRead(body){const d=await api('read',body);S.reads=d.reads;emit('change')}
export async function save(mid,on,remind){const d=await api('saves',{id:mid,saved:on,...(remind?{remind}:{})});S.saved=d.saved;emit('change')}
