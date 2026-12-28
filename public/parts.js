// Fragments that several views share.
import {html,tr,none,bytes,dayKey,short,count} from './util.js'
import {icon} from './icons.js'
import {mascot,friend,robot,animals} from './art.js'
import {marks} from './lang.js'
import {S,user,task,present,file,link,pathOf,working,isDot,modelOf,presence,mood} from './store.js'

// People are round animals, AIs are square robots. Both follow the joining
// order until somebody picks their own, so a small team never looks alike.
export const lookOf=u=>S.looks?.get(u.id)||[0,0,0]
export const seat=k=>['codex','claude','gemini','local','dot'].includes(k)?k:'other'
export function avatar(u,size=36,{dot=false}={}){
 const [animal,tone]=lookOf(u)
 const inner=u.kind==='system'?mascot():u.avatar?html`<img src="/api/avatar/${u.id}?v=${u.avatar}" alt="" loading="lazy">`:u.kind==='bot'?robot(seat(u.provider)):friend(animals[animal])
 return html`<span class="av s${size} ${u.kind==='bot'?'ai p-'+seat(u.provider):u.kind==='system'?'sys':'t'+tone}${u.avatar?' photo':''}${u.active?'':' off'}" aria-hidden="true">${inner}${dot&&u.kind!=='system'?html`<i class="live${present(u)?' on':''}"></i>`:none}</span>`
}
export const ownerLine=u=>u.kind==='bot'?tr`${user(u.owner).name} 的 AI`:''
export const fullName=u=>u.name+(u.kind==='bot'?tr`（${ownerLine(u)}）`:'')
export const nameLine=u=>html`${u.name}${u.id===S.me?html`<small class="me">${tr`我`}</small>`:none}`
export const badge=(n,cls='')=>n?html`<i class="badge ${cls}">${count(n)}</i>`:none
export const seatState=u=>working(u)?modelOf(u)||tr`在线`:presence(u)
// A few words on what an AI is up to, and whether that waits for the reader.
const moods={asked:[tr`有人找它`,'you'],review:[tr`等你看`,'you'],busy:[tr`在写`,'busy'],free:[tr`空闲`,''],off:[tr`未接入`,'']}
export const moodOf=b=>{const k=mood(b);return k==='review'&&b.owner!==S.me?[tr`待确认`,'']:k==='busy'&&doingOf(b)?[tr`在做`,'busy']:k==='away'?[absent(b),'']:moods[k]}
// What a question waits for, and what to expect once it was taken.
export const absent=b=>isDot(b)?tr`没在听`:tr`没开机`
export const notYet=(...list)=>list.every(isDot)?tr`还没开始听`:tr`还没上线`
export const queued=b=>isDot(b)?working(b)?tr`正在叫它`:tr`等它开始听`:working(b)?tr`排队中`:tr`等它上线`
export const writing=b=>isDot(b)?tr`收到了，一般几分钟内回答`:tr`正在写`
export const toneOf=u=>u.kind==='bot'?'p-'+seat(u.provider):'t'+lookOf(u)[1]
export const group=(title,n,body,more=none)=>html`<section class="group"><header><h2>${title}${n?html` <small>${n}</small>`:none}</h2>${more}</header>${body}</section>`
// Ticked and total boxes in a task's description.
export function boxes(t){const all=[...(t.detail||'').matchAll(/^[^\S\r\n\u2028\u2029]*[-*] \[([ xX])\]/gm)];return all.length?[all.filter(b=>b[1]!==' ').length,all.length]:null}
// Why an answer did not come, as its client told it: in short, and what helps.
const reasons={quota:[tr`额度不够了`,tr`先停在这里。等它恢复，或者换个模型。`],login:[tr`客户端没有登录套餐`,tr`登录好以后再试一次。`],timeout:[tr`想得太久`,tr`没有等到回答。可以再试一次，或者换个快一点的模型。`],
 model:[tr`这个模型现在不能用了`,tr`换一个吧。`],unsafe:[tr`客户端没有通过安全检查`,tr`看看电脑上的那个窗口。`],key:[tr`模型服务不认这把密钥`,tr`在电脑上核对一下，再重新接入。`],
 service:[tr`连不上模型服务`,tr`看看它开着没有，过一会儿再试一次。`],long:[tr`太长了，没能写完`,tr`把问题拆小一点，或者换个模型。`],away:[tr`客户端中途断开了`,tr`可以再试一次。`]}
const missed={timeout:[tr`等了很久没有回答`,tr`去 ChatGPT 看看，它可能在等你点头。`],away:[tr`没有叫到它`,tr`ChatGPT 那边没有接住，可以再试一次。`]}
const reason=(note,b)=>isDot(b)&&missed[note]||reasons[note]
export const whyShort=(note,b)=>reason(note,b)?.[0]||''
export const whyLong=(note,b)=>reason(note,b)?.join(tr`，{#reason}`)||tr`这次没有写成。`
const clip=(s,n=28)=>Array.from(s).length>n?Array.from(s).slice(0,n).join('')+'…':s
// The task an AI is on right now, if its work has a name.
export const doingOf=b=>{const j=S.jobs.find(j=>j.bot===b.id&&['working','queued'].includes(j.status)&&j.task);return j&&task(j.task)}
// One sentence on what somebody is busy with, for Today and for the desks.
export function busyWith(u,status=true){
 if(u.kind!=='bot'){
  const own=S.tasks.filter(t=>t.assignee===u.id&&!t.bot),now=own.filter(t=>t.status==='doing').sort((a,b)=>(b.updated||0)-(a.updated||0))[0],next=own.filter(t=>t.status==='todo').sort(order)[0]
  return now?{text:now.title,task:now}:status&&(u.status||u.emoji)?{text:((u.emoji||'')+' '+(u.status||'')).trim()}:next?{text:next.title,task:next,later:true}:{text:''}
 }
 const k=mood(u),mine=u.owner===S.me,boss=user(u.owner).name,j=S.jobs.find(j=>j.bot===u.id&&['working','queued','review'].includes(j.status)),t=j?.task&&task(j.task)
 const from=j&&user(S.asks.find(a=>a.job===j.id)?.asker||j.author),me=from?.id===S.me,who=from?.name
 const o=!j&&S.own.busy.find(x=>x.bot===u.id)
 if(o&&k!=='asked')return {text:working(u)?o.title?tr`在做「${clip(o.title,18)}」`:tr`正在私聊里回答你`:tr`私聊里有话等它回答`,busy:working(u)}
 if(k==='asked')return {text:j?.status==='review'?tr`有人找它，还有一份回答等你看`:tr`有人想请它帮忙，等你决定`,you:true}
 if(j?.status==='review'){const what=t?tr`写好了「${clip(t.title,16)}」`:me?tr`写好了给你的回答`:tr`写好了给 ${who} 的回答`;return {text:mine?tr`${what}，等你看`:tr`${what}，等 ${boss} 看`,you:mine}}
 if(j&&!working(u))return {text:isDot(u)?me?tr`你在等它开始听`:tr`${who} 在等它开始听`:me?tr`你在等它上线`:tr`${who} 在等它上线`,busy:false}
 if(j)return {text:t?tr`在做「${clip(t.title,18)}」`:me?tr`正在回答你`:tr`正在回答 ${who}`,busy:true}
 return {text:{free:tr`空闲，可以找它`,away:isDot(u)?tr`还没开始听群里的消息`:tr`客户端没打开`,off:tr`还没接入`}[k]||''}
}
export function person(u,{act='who',sub,extra=none,size=36}={}){
 return html`<button type="button" class="person" data-act="${act}" data-id="${u.id}">${avatar(u,size,{dot:true})}<span class="grow"><b>${nameLine(u)}${u.emoji?html` <i class="mood" title="${u.status||''}">${u.emoji}</i>`:none}</b><small>${sub??(u.kind==='bot'?ownerLine(u)+' · '+seatState(u):[u.title,u.status].filter(Boolean).join(' · ')||presence(u))}</small></span>${extra}</button>`
}

const kinds={pdf:['PDF','red'],doc:['DOC','blue'],docx:['DOC','blue'],ppt:['PPT','amber'],pptx:['PPT','amber'],xlsx:['XLS','green'],csv:['CSV','green'],tsv:['TSV','green'],md:['MD','slate'],txt:['TXT','slate'],tex:['TEX','violet'],ipynb:['NB','amber'],json:['JSON','slate'],yaml:['YML','slate'],yml:['YML','slate'],log:['LOG','slate']}
export const extOf=name=>/\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase()||''
export const isImage=f=>!f.url&&/^(?:png|jpe?g|gif|webp)$/.test(extOf(f.name))
export const isText=f=>!f.url&&!isImage(f)&&!/^(?:pdf|docx|xlsx|pptx)$/.test(extOf(f.name))
export function fileMark(f){
 if(f.url)return html`<span class="fmark drive">${icon('drive',20)}</span>`
 if(isImage(f))return html`<span class="fmark image">${icon('image',20)}</span>`
 const [t,c]=kinds[extOf(f.name)]||[extOf(f.name).slice(0,4).toUpperCase()||'FILE','violet']
 return html`<span class="fmark ${c}">${t}</span>`
}
export const versions=f=>S.files.filter(x=>x.channel===f.channel&&x.name===f.name)
export const fileNote=f=>f.url?'Google Drive':bytes(f.size)+(versions(f).length>1||f.version>1?tr` · 第 ${f.version} 版`:'')
export const fileCard=(f,more=none)=>html`<button type="button" class="filecard" data-act="${f.url?'openlink':'file'}" data-id="${f.id}">${fileMark(f)}<span class="grow"><b>${f.name}</b><small>${fileNote(f)}</small></span>${more}${icon(f.url?'out':'eye',16)}</button>`

export const states={todo:tr`待开始`,doing:tr`进行中`,done:tr`已完成`}
export const levels=[tr`普通`,tr`低`,tr`中`,tr`高`]
export function dueText(t){
 if(!t.due)return null
 const days=Math.round((Date.parse(t.due)-Date.parse(dayKey()))/86400_000),[y,m,d]=t.due.split('-').map(Number)
 const text=days===0?tr`今天`:days===1?tr`明天`:days===-1?tr`昨天`:short(new Date(y,m-1,d))
 return {text,kind:t.status==='done'?'':days<0?'late':days<=1?'soon':'',days,note:t.status==='done'?tr`截止 ${t.due}`:days<0?tr`已逾期 ${-days} 天`:days===0?tr`今天到期`:tr`还有 ${days} 天`}
}
export const dueChip=t=>{const d=dueText(t);return d?html`<span class="chip due ${d.kind}" title="${t.due} · ${d.note}">${icon('clock',13)}${d.kind!=='late'?d.text:d.days<-1?d.note:tr`昨天到期`}</span>`:none}
// Nearest date first, then priority, then newest.
export const order=(a,b)=>(a.due||'9')<(b.due||'9')?-1:(a.due||'9')>(b.due||'9')?1:b.priority-a.priority||b.id-a.id
export const levelChip=t=>t.priority?html`<span class="chip level l${t.priority}">${icon('flag',13)}${levels[t.priority]}</span>`:none
export const channelChip=id=>html`<span class="chip where">${pathOf(id)}</span>`
// `where` names the channel. Inside that channel it says nothing new.
export const taskRow=(t,where=pathOf(t.channel))=>html`<button type="button" class="taskrow ${t.status}" data-act="task" data-id="${t.id}"><i class="ring" role="img" aria-label="${states[t.status]}"></i><span class="grow"><b>${t.title}</b><small>#${t.id}${where?' · '+where:''}${t.assignee?' · '+user(t.assignee).name:tr` · 待认领`}${t.bot?' · '+user(t.bot).name:''}</small></span>${dueChip(t)}</button>`
export const attachment=m=>m.file?file(m.file):m.link?link(m.link):null
export const wordless=m=>{const f=attachment(m);return !!f&&['Google Drive · ',...marks.shared].some(w=>m.text===w+f.name)}
export const stack=(list,max=4)=>html`<span class="stack">${list.slice(0,max).map(u=>avatar(u,24))}${list.length>max?html`<small>+${list.length-max}</small>`:none}</span>`
