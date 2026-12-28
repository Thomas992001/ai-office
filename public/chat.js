// Conversation: header, meeting strip, message list and what a message can do.
import {$,$$,html,tr,none,put,patch,draw,make,clock,full,mid,dayName,dayKey,when,copy,wait,calm,narrow,touch,count,debounce} from './util.js'
import {marks} from './lang.js'
import {icon} from './icons.js'
import {markdown,oneLine,onlyEmoji} from './markdown.js'
import {S,F,T,on,api,user,task,channel,pathOf,people,helpers,myBots,admin,readonly,meetingOf,refresh,openFeed,loadOlder,loadNewer,markRead,save,savedMark,typers,working,isDot,draftOf,file,openChannels,mustSign,signers} from './store.js'
import {act,run,toast,good,dialog,ask,menu,pop,area,choose} from './ui.js'
import {avatar,ownerLine,fileCard,isImage,attachment,wordless,stack,taskRow,whyShort,queued} from './parts.js'
import {askParts,askCard,passOn} from './asks.js'
import {madeBy} from './models.js'
import {mascot} from './art.js'
import {composer} from './composer.js'
import {go,route} from './router.js'

const withdrawn=['[已撤回]','[资料已移除]']
let feed,scroller,bottom=true,painted='',jumping=0,lastTop=0
const live=m=>!withdrawn.includes(m.text)
const quick=['👍','❤️','👀']

// ---- One message
function quoteOf(m,items){
 if(!m.reply)return none
 const q=items.find(x=>x.id===m.reply)
 return html`<button type="button" class="quote" data-act="jump" data-id="${m.reply}">${q?html`<b>${user(q.author).name}</b><span>${wordless(q)?tr`附件 ${attachment(q).name}`:oneLine(q.text,100)}</span>`:html`<span>${tr`查看 #${m.reply}`}</span>`}</button>`
}
function filePart(m){
 const f=attachment(m)
 if(!f)return none
 if(isImage(f))return html`<button type="button" class="shot" data-act="file" data-id="${f.id}" aria-label="${tr`查看图片 ${f.name}`}"><img src="/api/files/${f.id}/view" alt="${f.name}" loading="lazy" decoding="async"></button>`
 return fileCard(f)
}
// An announced task is shown as it stands now, not as it was written then.
function taskPart(m,t){
 const to=m.mentions.map(user),fresh=marks.fresh.some(w=>m.text.startsWith(w))
 return html`<p class="told">${fresh?to.length?tr`新任务，交给 `:tr`建了一个任务`:tr`把任务交给 `}${to.map(p=>html`<span class="mention ${p.id===S.me?'me':p.kind==='bot'?'ai':''}">@${p.name}</span>`)}</p><div class="asktask">${taskRow(t,'')}</div>`
}
export function pollPart(id,p){
 if(!p)return none
 const mine=new Set(p.mine),top=Math.max(...p.options.map(o=>o.count),0)
 return html`<div class="poll" data-poll="${id}"><h4>${icon('poll',17)}<span>${p.question}</span></h4>
  ${p.options.map((o,i)=>{
   const share=p.total?Math.round(o.count/p.total*100):0
   return html`<button type="button" class="option ${mine.has(i)?'mine':''} ${p.closed&&o.count===top&&top?'won':''}" data-act="vote" data-id="${id}" data-pick="${i}" aria-pressed="${String(mine.has(i))}" ${p.closed?html`aria-disabled="true"`:none}><progress max="100" value="${share}"></progress><i class="tick ${p.multi?'box':''}">${mine.has(i)?icon('check',13):none}</i><span class="grow">${o.text}</span>${o.voters?.length?stack(o.voters.map(user),3):none}<b>${o.count}</b></button>`
  })}
  <footer><span>${[tr`${p.total} 人已投`,p.multi?tr`可多选`:tr`单选`,p.hidden&&tr`匿名`,p.closed?tr`投票已结束`:p.closes&&tr`${mid(full(p.closes))} 截止`].filter(Boolean).join(' · ')}</span></footer></div>`
}
const phases=['queued','working','failed','review']
// How far an answer got, right after the name of the AI.
const stage=j=>{
 const b=user(j.bot),dot=isDot(b)
 if(j.status==='queued')return working(b)?dot?tr`正在叫它{#line}`:tr`排队中{#line}`:dot?tr`排队中，等它开始听`:tr`排队中，等它上线`
 return j.status==='working'?dot?tr`收到了，一般几分钟内回答{#line}`:tr`正在写{#line}`:j.status==='failed'?tr`这次没写成{#line}`:tr`写好了，等 ${user(j.reviewer).name} 看过再发`
}
const dots=html`<i class="ellipsis"><i></i><i></i><i></i></i>`
const stuck=j=>j.status==='failed'||(j.status==='working'&&Date.now()-j.updated>(working(user(j.bot))?360_000:120_000))
const wname=t=>html`<button type="button" class="wname" data-act="task" data-id="${t.id}" title="${tr`打开任务 #${t.id}`}"><span>${t.title}</span></button>`
// Work this message gave: who is on it and how far it got, as it stands now.
function workPart(m){
 return (m.works||[]).map(({id})=>{
  const t=task(id);if(!t)return none
  // Work that went on in a later message is steered from there.
  const later=F.items.some(x=>x.id>m.id&&x.works?.some(w=>w.id===t.id)),b=t.bot&&user(t.bot),mine=t.reviewer===S.me,act=mine&&!later,j=S.jobs.find(j=>j.task===t.id&&j.bot===t.bot&&phases.includes(j.status)),handed=t.status!=='done'&&t.progress==='回复已发布，等待负责人验收'
  const row=(state,verb,note=none,more=none)=>html`<div class="job work ${state}"><span class="wmain">${b?avatar(b,24):icon('task',17)}${b?html`<b>${b.name}</b>`:none}${verb?html`<span>${verb}</span>`:none}${wname(t)}</span>${note?html`<small>${note}</small>`:none}${more}</div>`
  if(!b)return row('','',t.status==='done'?tr`完成了`:t.assignee?tr`${user(t.assignee).name} 负责`:tr`还没有人做`)
  if(t.status==='done')return row('done',tr`做好了{#verb}`,none,icon('check',15))
  if(j?.status==='review')return act?none:row('',tr`做好了{#verb}`,mine?tr`等你确认`:tr`等 ${user(j.reviewer).name} 看过再发`)
  if(j)return row(j.status,j.status==='working'?tr`在做{#verb}`:j.status==='failed'?tr`没做成{#verb}`:tr`要做{#verb}`,j.status==='working'?dots:j.status==='queued'?queued(b):whyShort(j.note,b)||none,html`${act&&stuck(j)?html`<button type="button" class="linkbtn" data-act="jobretry" data-id="${j.id}">${tr`重试`}</button>`:none}${act?html`<button type="button" class="linkbtn quiet" data-act="jobcancel" data-id="${j.id}">${j.status==='failed'?tr`算了`:tr`停下`}</button>`:none}`)
  if(handed)return row('',tr`交了{#verb}`,mine?tr`等你验收`:tr`等 ${user(t.reviewer).name} 验收`,act?html`<button type="button" class="linkbtn" data-act="taskmove" data-id="${t.id}" data-to="done">${tr`验收`}</button>`:none)
  return row('off',tr`停下了{#verb}`,none,act&&b.owner===S.me&&b.active?html`<button type="button" class="linkbtn" data-act="workagain" data-id="${t.id}">${tr`接着做`}</button>`:none)
 })
}
function jobPart(m){
 const told=j=>m.works?.some(w=>w.id===j.task)&&!(j.status==='review'&&j.reviewer===S.me)
 return S.jobs.filter(j=>j.source===m.id&&phases.includes(j.status)&&!told(j)).map(j=>{
  const b=user(j.bot),mine=b.owner===S.me
  if(j.status==='review'&&j.reviewer===S.me)return draftCard(j)
  return html`<div class="job ${j.status}">${avatar(b,24)}<span><b>${b.name}</b> ${stage(j)}${j.status==='working'?dots:j.note?tr`，${whyShort(j.note,b)}`:none}</span>
   ${mine&&j.author===S.me&&stuck(j)?html`<button type="button" class="linkbtn" data-act="jobretry" data-id="${j.id}">${tr`重试`}</button>`:none}
   ${mine||j.author===S.me||j.reviewer===S.me?html`<button type="button" class="linkbtn quiet" data-act="jobcancel" data-id="${j.id}">${j.status==='failed'?tr`算了`:tr`停下`}</button>`:none}</div>`
 })
}
export function planPart(plan){
 return html`<div class="plan"><b>${tr`批准后会同时建立以下分工`}</b><ol>${plan.map(x=>html`<li><strong># ${x.name}</strong><span>${x.title}</span><small>${tr`${user(x.bot).name} 协助 · ${user(x.reviewer).name} 复核`}</small></li>`)}</ol></div>`
}
export function draftCard(j){
 const d=draftOf(j),b=user(j.bot),idle=d?none:html`disabled`,t=j.task&&task(j.task)
 return html`<section class="draft" data-job="${j.id}"><header>${avatar(b,24)}<b>${b.name}</b>${t?html`<span class="did"><span>${tr`做好了{#verb}`}</span>${wname(t)}</span>`:none}<small class="you">${j.mode==='plan'?tr`分工提案，等你确认`:j.mode==='file'?tr`文件草稿，等你确认`:t?tr`等你确认`:tr`草稿，等你确认`}</small></header>
  <div class="dbox">${d?html`<div class="md clip">${d.filename?html`<p>${icon('file',15)} ${d.filename}</p>`:none}${markdown(d.text,{names:S.names,refs:true})}</div>${d.plan?planPart(d.plan):none}${passOn(d,j.id)}`:html`<div class="skeleton"><i></i><i></i><i></i></div>`}
  <footer><button type="button" class="btn primary small" data-act="publish" data-id="${j.id}" ${idle}>${d?.plan?tr`确认分工并发布`:tr`发布`}</button><button type="button" class="btn small" data-act="reviewedit" data-id="${j.id}" ${idle}>${tr`修改`}</button><button type="button" class="btn small ghost" data-act="jobcancel" data-id="${j.id}">${tr`不采用`}</button><small>${tr`只有你能看到`}${madeBy(j)?' · '+madeBy(j):''}</small></footer></div></section>`
}
function reactPart(m){
 const seen=[...new Set(m.reactions.map(r=>r.emoji))]
 if(!seen.length)return none
 return html`<div class="reacts">${seen.map(e=>{const who=m.reactions.filter(r=>r.emoji===e);return html`<button type="button" class="${who.some(r=>r.uid===S.me)?'mine':''}" data-act="react" data-id="${m.id}" data-emoji="${e}" title="${who.map(r=>user(r.uid).name).join(tr`、`)}">${e}<span>${who.length}</span></button>`})}<button type="button" class="more" data-act="reactpick" data-id="${m.id}" aria-label="${tr`添加表情回应`}">${icon('smile',15)}</button></div>`
}
const near=(a,b)=>a&&b&&a.author===b.author&&b.created-a.created<300000&&dayKey(a.created)===dayKey(b.created)&&(!b.reply||b.reply===a.id||b.reply===a.reply)&&!a.sys
export function message(m,{prev,items,threads={},polls={},thread=false,last=false,readers}={}){
 const u=user(m.author),mine=u.id===S.me,bot=u.kind==='bot',gone=!live(m)
 if(u.kind==='system')return html`<article class="msg notice" id="m${m.id}" data-id="${m.id}">${avatar(u,24)}<div><div class="md">${markdown(m.text,{names:S.names,refs:true})}</div>${filePart(m)}<time title="${full(m.created)}">${clock(m.created)}</time></div></article>`
 const joined=near(prev,m),poll=polls[m.id],t=threads[m.id],direct=m.mentions.includes(S.me),hide=wordless(m)
 const about=m.task&&!m.edited&&!gone&&task(m.task)
 // Mentions chosen before names were written into the text itself.
 const named=S.names?new Set([...m.text.matchAll(S.names.pattern)].map(x=>x[1])):new Set()
 const extra=marks.all.some(w=>named.has(w))?[]:m.mentions.map(user).filter(p=>!named.has(p.name))
 const cited=m.citation&&file(m.citation),saved=savedMark(m.id),seen=mine&&last&&readers?people().filter(p=>p.id!==S.me&&(readers[p.id]||0)>=m.id):null
 return html`<article class="msg ${mine?'mine':''} ${joined?'joined':''} ${direct&&!mine?'direct':''} ${bot?'ai':''} ${gone?'gone':''} ${m.pinned?'pinned':''}" ${thread?none:html`id="m${m.id}"`} data-id="${m.id}">
  <div class="gut">${joined?html`<time>${clock(m.created)}</time>`:html`<button type="button" data-act="who" data-id="${u.id}" aria-label="${tr`${u.name} 的名片`}" tabindex="-1">${avatar(u,36)}</button>`}</div>
  <div class="mbody">
   ${joined?none:html`<header><b>${u.name}</b>${u.emoji?html`<i class="mood" title="${u.status||''}">${u.emoji}</i>`:none}<a href="#/chat/${m.channel}/m/${m.id}" title="${full(m.created)} · #${m.id}">${thread?when(m.created):clock(m.created)}</a>${bot?html`<small class="proof" title="${m.review?.model||''}">${ownerLine(u)}${gone||!m.review?none:m.review.auto?tr`，自动发布`:m.review.reviewer===u.owner?tr`，审阅后发布`:tr`，${user(m.review.reviewer).name} 审阅后发布`}</small>`:none}${m.pinned?html`<i class="mark" title="${tr`已置顶`}">${icon('pin',13)}</i>`:none}${saved?html`<i class="mark" title="${tr`已收藏`}">${icon('save',13)}</i>`:none}<button type="button" class="iconbtn tiny msgmore" data-act="msgmenu" data-id="${m.id}" aria-label="${tr`消息操作`}">${icon('more',16)}</button></header>`}
   ${m.reply===prev?.id||joined||thread&&(m.reply===items[0].id||m.reply===items[items.indexOf(m)-1]?.id)?none:quoteOf(m,items)}
   ${extra.length&&!gone&&!about?html`<div class="tos">${extra.map(p=>html`<span class="mention ${p.id===S.me?'me':p.kind==='bot'?'ai':''}">@${p.name}</span>`)}</div>`:none}
   <div class="bubble">${gone?html`<p class="removed">${m.text==='[已撤回]'?tr`这条消息已撤回`:tr`这份资料已移除`}</p>`:poll?pollPart(m.id,poll):about?taskPart(m,about):hide?none:html`<div class="md ${onlyEmoji(m.text)?'jumbo':''}">${markdown(m.text,{names:S.names,refs:true})}${m.edited?html`<small class="edited" title="${full(m.edited)}">${tr`已编辑`}</small>`:none}</div>`}${gone?none:filePart(m)}</div>
   ${cited?html`<div class="cited"><small>${tr`引用资料`}</small>${fileCard(cited)}</div>`:m.citation?html`<small class="muted">${tr`引用的资料已移除`}</small>`:none}
   ${seen?html`<button type="button" class="seen" data-act="seenby" data-id="${m.id}">${seen.length?tr`已读 ${seen.length}`:tr`未读`}</button>`:none}
   ${gone?none:workPart(m)}${jobPart(m)}${askParts(m)}
   ${reactPart(m)}
   ${t&&!thread?html`<button type="button" class="threadlink" data-act="thread" data-id="${m.id}">${icon('thread',15)}<b>${tr`${t.n} 条回复`}</b><span>${tr`查看讨论串`}</span></button>`:none}
  </div></article>`
}
const pendingRow=p=>html`<article class="msg mine pending"><div class="gut">${avatar(user(S.me),36)}</div><div class="mbody"><header><b>${user(S.me).name}</b><small>${tr`发送中…`}</small></header><div class="bubble"><div class="md">${markdown(p.text,{names:S.names})}</div></div></div></article>`

// ---- The list
function intro(c){
 const m=meetingOf(c.id),parent=c.parent&&channel(c.parent)
 return html`<div class="intro ${m?'meet':''}">${mascot('head',58)}<h2>${c.name}</h2><p>${m?.topic||c.topic||tr`这里是讨论的开头。`}</p>
  <div class="row">${m?m.status==='active'?html`<button type="button" class="btn small" data-act="inviteai">${icon('spark',15)}${m.kind==='rehearsal'?tr`请 AI 来提问`:tr`请 AI 参与`}</button><button type="button" class="btn small" data-act="pledge">${icon('task',15)}${tr`认领一项工作`}</button>`:none:readonly(c.id)?none:html`${admin()?html`<button type="button" class="btn small" data-act="invite">${icon('invite',15)}${tr`邀请朋友`}</button>`:none}<button type="button" class="btn small" data-act="pickfile">${icon('upload',15)}${tr`共享资料`}</button><button type="button" class="btn small" data-act="newtask" data-channel="${c.id}">${icon('task',15)}${tr`建个任务`}</button>`}</div>${parent?html`<small>${tr`属于 ${parent.name}`}</small>`:none}</div>`
}
function rows(){
 const out=[],c=channel(F.channel);let day='',prev=null,line=false
 if(!F.older&&c)out.push(['intro',intro(c)])
 else if(F.older)out.push(['older',html`<div class="loadline"><button type="button" class="btn small" data-act="older">${tr`查看更早的消息`}</button></div>`])
 const lastMine=F.items.findLast(m=>m.author===S.me&&live(m))?.id
 for(const m of F.items){
  const k=dayKey(m.created)
  if(k!==day){out.push(['d'+k,html`<div class="day" role="separator"><span>${dayName(m.created)}</span></div>`]);day=k;prev=null}
  if(!line&&F.divider&&m.id>F.divider&&m.author!==S.me&&user(m.author).kind!=='system'){out.push(['new',html`<div class="newline" role="separator"><span>${tr`新消息`}</span></div>`]);line=true;prev=null}
  out.push([String(m.id),message(m,{prev,items:F.items,threads:F.threads,polls:F.polls,last:m.id===lastMine,readers:F.readers})])
  prev=user(m.author).kind==='system'?null:m
 }
 if(!F.newer){
  for(const p of F.pending||[])out.push(['p'+p.key,pendingRow(p)])
  const shown=new Set(F.items.map(m=>m.id))
  for(const j of S.jobs.filter(j=>j.channel===F.channel&&j.status==='review'&&j.reviewer===S.me&&!shown.has(j.source)).slice(0,5))out.push(['j'+j.id,draftCard(j)])
  for(const a of S.asks.filter(a=>a.channel===F.channel&&a.status==='waiting'&&user(a.bot).owner===S.me&&!shown.has(a.source)).slice(0,5))out.push(['a'+a.id,askCard(a)])
 }else out.push(['newer',html`<div class="loadline"><button type="button" class="btn small" data-act="newer">${tr`继续往下看`}</button></div>`])
 return out
}
export function paintFeed({snap=false}={}){
 if(!feed||route.view!=='chat'||F.channel!==route.id)return
 const pinned=snap||(bottom&&!F.newer),anchor=pinned?null:firstVisible()
 patch(feed,rows());feed.setAttribute('aria-busy','false')
 if(pinned)toBottom();else if(anchor){const n=$('#m'+anchor.id,feed);if(n)scroller.scrollTop+=n.getBoundingClientRect().top-anchor.top}
 more();maybeRead()
}
function firstVisible(){
 const top=scroller.getBoundingClientRect().top
 for(const n of $$('.msg[id]',feed)){const r=n.getBoundingClientRect();if(r.bottom>top+4)return{id:n.dataset.id,top:r.top}}
 return null
}
const toBottom=()=>{scroller.scrollTop=scroller.scrollHeight;lastTop=scroller.scrollTop;bottom=true}
function more(){
 const n=S.reads[F.channel]?.unread||0,b=$('#tolatest')
 if(b){b.hidden=bottom&&!F.newer;draw(b,html`${icon('down',17)}${n&&!bottom?html`<span>${tr`${count(n)} 条新消息`}</span>`:html`<span>${tr`回到最新`}</span>`}`)}
}
// Read means really seen. The newest message is in view and the tab is in front.
const maybeRead=debounce(()=>{
 if(document.hidden||!document.hasFocus()&&!touch()||route.view!=='chat'||F.channel!==route.id||F.newer||!bottom||!F.items.length)return
 markRead(F.channel,F.items.at(-1).id)
},260)
export const seenNow=()=>maybeRead()

function onScroll(){
 const top=scroller.scrollTop,left=scroller.scrollHeight-top-scroller.clientHeight
 // Only scrolling up lets go of the end. A list that grew meanwhile does not.
 const was=bottom,grew=was&&left>=48&&top>=lastTop;bottom=left<48||grew;lastTop=top
 if(grew&&!F.newer)toBottom()
 if(was!==bottom)more()
 if(bottom)maybeRead()
 if(scroller.scrollTop<360&&F.older&&!F.busy&&performance.now()>jumping)older()
 if(left<360&&F.newer&&!F.busy&&performance.now()>jumping)run('newer')
}
async function older(){
 const h=scroller.scrollHeight,top=scroller.scrollTop
 if(!await loadOlder())return
 bottom=false;patch(feed,rows());scroller.scrollTop=top+scroller.scrollHeight-h
}

// ---- Header
function head(c){
 const m=meetingOf(c.id),r=S.reads[c.id]||{},here=people().filter(p=>p.online||p.id===S.me)
 return html`<button type="button" class="iconbtn backbtn" data-act="home" aria-label="${tr`返回频道列表`}">${icon('left',22)}</button>
  <div class="htitle"><div>${c.parent?html`<button type="button" class="crumb" data-act="open" data-id="${c.parent}">${channel(c.parent)?.name}</button><i>/</i>`:none}<h1>${c.name}</h1>${r.muted?html`<i class="mark" title="${tr`已免打扰`}">${icon('mute',14)}</i>`:none}</div>
  <button type="button" class="topic" data-act="details" title="${m?.topic||c.topic||''}">${m?.topic||c.topic||tr`查看频道详情`}</button></div>
  <div class="htools"><button type="button" class="here" data-act="details" title="${here.map(p=>p.name).join(tr`、`)}">${stack(here,4)}<span>${tr`${here.length} 人在线`}</span></button>
  <button type="button" class="iconbtn" data-act="search" data-channel="${c.id}" aria-label="${tr`搜索频道`}" title="${tr`搜索频道`}">${icon('search',19)}</button>
  ${!m&&!c.archived?html`<button type="button" class="iconbtn wideonly" data-act="newmeeting" data-parent="${c.parent||c.id}" aria-label="${tr`发起会议`}" title="${tr`发起会议`}">${icon('meeting',19)}</button>`:none}
  <button type="button" class="iconbtn ${route.panel==='details'?'on':''}" data-act="details" aria-label="${tr`频道详情`}" title="${tr`频道详情`}" aria-pressed="${String(route.panel==='details')}">${icon('panel',19)}</button></div>`
}
function strip(c){
 const m=meetingOf(c.id)
 if(c.archived)return html`<div class="strip archived">${icon('archive',16)}<span class="grow">${tr`这个频道已归档，内容只读。`}</span>${admin()||c.creator===S.me?html`<button type="button" class="btn small" data-act="restore" data-id="${c.id}">${tr`恢复频道`}</button>`:none}</div>`
 if(!m)return none
 const live=m.status==='active',host=m.host===S.me,todo=signers(m).filter(x=>!m.confirmed.includes(x)).length
 return html`<div class="strip meet ${m.status}">${live?html`<span class="onair"><i></i><i></i><i></i></span>`:icon('meeting',17)}<span class="grow"><b>${live?tr`会议进行中`:m.status==='review'?tr`纪要待确认`:tr`会议已结束`}</b><small>${live?tr`主持人 ${user(m.host).name}`:m.status==='review'?tr`还差 ${todo} 人确认`:tr`${m.items.length} 项任务已建立`}</small></span>
  ${live?html`<button type="button" class="btn small" data-act="voice" data-id="${c.id}">${icon('mic',15)}${tr`语音`}</button>`:none}
  ${live&&host?html`<button type="button" class="btn small primary" data-act="closemeeting" data-id="${c.id}">${tr`收尾`}</button>`:html`<button type="button" class="btn small ${mustSign(m)?'primary':''}" data-act="meeting" data-id="${c.id}">${mustSign(m)?tr`核对并确认`:live?tr`查看议题`:tr`查看纪要`}</button>`}</div>`
}
export function paintTyping(){
 const el=$('#typing');if(!el||route.view!=='chat')return
 const who=typers(route.id),[a,b]=who.map(u=>u.name)
 draw(el,who.length?html`<i class="ellipsis"><i></i><i></i><i></i></i>${who.length<2?tr`${a} 正在输入`:who.length<3?tr`${a}、${b} 正在输入`:tr`${a}、${b} 等 ${who.length} 人正在输入`}`:none)
}
export function paintChat(opt){
 const c=channel(route.id)
 if(!c)return
 draw($('#chathead'),head(c));draw($('#strip'),strip(c));paintFeed(opt);paintTyping();composer.paint()
}

// ---- Opening
export function mountChat(main){
 put(main,html`<section class="chat"><header id="chathead" class="topbar"></header><div class="tipslot" data-id="chat"></div><div id="strip"></div>
  <div class="scroller" id="scroller" tabindex="-1"><div id="feed" role="log" aria-label="${tr`消息`}" aria-busy="true"></div></div>
  <div class="dock"><button type="button" id="tolatest" class="tolatest" data-act="latest" hidden></button><div id="composer"></div></div></section>`)
 feed=$('#feed');scroller=$('#scroller')
 scroller.addEventListener('scroll',onScroll,{passive:true})
 // Late images and a growing input box must not push the newest message away.
 const keepEnd=new ResizeObserver(()=>{if(bottom&&!F.newer)scroller.scrollTop=scroller.scrollHeight});keepEnd.observe(feed);keepEnd.observe(scroller)
 feed.addEventListener('pointerover',e=>{if(e.pointerType==='mouse')tools(e.target.closest('.msg'))})
 feed.addEventListener('pointerleave',()=>bar?.remove())
 feed.addEventListener('focusin',e=>{if(!e.target.closest('.msgtools'))tools(e.target.closest('.msg'))})
 feed.addEventListener('dblclick',e=>{const n=e.target.closest('.msg');if(n&&!getSelection().toString()&&!e.target.closest('button,a,pre'))run('reply',{id:n.dataset.id})})
 hold(feed)
 composer.mount($('#composer'))
}
export async function openChat(id,at=0){
 if(!channel(id))throw Error(tr`频道不存在或已移除`)
 const same=F.channel===id&&F.items.length&&!F.newer
 bottom=!at
 composer.open(id)
 if(at&&same&&F.items.some(m=>m.id===at)){paintChat();return spot(at)}
 if(!same||at){
  if(F.channel!==id){patch(feed,[]);F.channel=null;put(feed,html`<div class="skeleton page"><i></i><i></i><i></i><i></i></div>`)}
  draw($('#chathead'),head(channel(id)));draw($('#strip'),strip(channel(id)))
  if(!await openFeed(id,at))return
  if(route.id!==id)return
  put(feed,none)
 }
 if(at){bottom=false;paintChat();return spot(at)}
 paintChat({snap:true})
 // Long absences start at the first unread message instead of the end.
 const line=[...feed.children].find(n=>n.key==='new')
 if(line&&line.getBoundingClientRect().top<scroller.getBoundingClientRect().top){jumping=performance.now()+400;line.scrollIntoView({block:'start'});scroller.scrollTop-=60;onScroll()}
}
async function spot(id){
 jumping=performance.now()+700
 const n=$('#m'+id,feed)
 if(!n){toast(tr`这条消息已不在这里了`);return}
 n.scrollIntoView({block:'center'});await wait(30);n.scrollIntoView({block:'center',behavior:calm()?'auto':'smooth'})
 n.classList.remove('flash');void n.offsetWidth;n.classList.add('flash');onScroll()
}

// ---- Hover tools and long press
let bar,over
function tools(n){
 if(!n||n.classList.contains('notice')||n.classList.contains('gone')||n.classList.contains('pending')||touch()){bar?.remove();over=null;return}
 if(over===n&&bar?.isConnected)return
 over=n
 const m=find(n.dataset.id);if(!m)return
 const ro=readonly(m.channel)
 bar?.remove()
 bar=make(html`<div class="msgtools" role="toolbar" aria-label="${tr`消息操作`}">${ro?none:quick.map(e=>html`<button type="button" data-act="react" data-id="${m.id}" data-emoji="${e}" title="${tr`回应 ${e}`}">${e}</button>`)}${ro?none:html`<button type="button" data-act="reactpick" data-id="${m.id}" title="${tr`更多回应`}" aria-label="${tr`更多回应`}">${icon('smile',17)}</button><button type="button" data-act="reply" data-id="${m.id}" title="${tr`回复`}" aria-label="${tr`回复`}">${icon('reply',17)}</button>`}<button type="button" data-act="thread" data-id="${m.id}" title="${tr`讨论串`}" aria-label="${tr`打开讨论串`}">${icon('thread',17)}</button><button type="button" data-act="savemsg" data-id="${m.id}" title="${savedMark(m.id)?tr`取消收藏`:tr`收藏`}" aria-label="${tr`收藏`}">${icon('save',17)}</button><button type="button" data-act="msgmenu" data-id="${m.id}" title="${tr`更多`}" aria-label="${tr`更多操作`}">${icon('more',17)}</button></div>`)
 n.append(bar)
 // Stay inside the list when the first line is under the header.
 const gap=n.getBoundingClientRect().top-n.closest('.scroller,.pbody').getBoundingClientRect().top
 bar.style.top=Math.min(Math.max(-16,4-gap),Math.max(0,n.offsetHeight-38))+'px'
}
export function hold(el){
 let t,x,y
 el.addEventListener('pointerdown',e=>{
  if(e.pointerType==='mouse')return
  const n=e.target.closest('.msg');if(!n||e.target.closest('a,input,textarea,pre'))return
  x=e.clientX;y=e.clientY;clearTimeout(t)
  t=setTimeout(()=>{navigator.vibrate?.(12);run('msgmenu',{id:n.dataset.id},n);el.addEventListener('click',stop,{capture:true,once:true});setTimeout(()=>el.removeEventListener('click',stop,true),700)},430)
 })
 const stop=e=>{e.preventDefault();e.stopPropagation()},off=()=>clearTimeout(t)
 el.addEventListener('pointermove',e=>{if(Math.hypot(e.clientX-x,e.clientY-y)>9)off()});for(const k of ['pointerup','pointercancel','scroll'])el.addEventListener(k,off,{passive:true})
 el.addEventListener('contextmenu',e=>{if(touch()&&e.target.closest('.msg')&&!e.target.closest('a'))e.preventDefault()})
}
export const find=id=>F.items.find(m=>m.id===+id)||T.items.find(m=>m.id===+id)||extraRows.get(+id)
// Rows opened from the inbox or search, so their menus work there too.
export const extraRows=new Map()
const need=id=>{const m=find(id);if(!m)throw Error(tr`消息已不在当前列表里，请打开原频道`);return m}
export const mayEdit=m=>(m.author===S.me||m.review?.reviewer===S.me)&&live(m)&&!m.link&&!m.dispatch&&!(m.file&&wordless(m))&&!F.polls[m.id]
export const mayDrop=m=>(m.author===S.me||m.review?.reviewer===S.me||admin())&&live(m)

export function emojiPop(anchor,choose,{full:all=false}={}){
 const list=all?['😀','😄','😂','🥹','😊','😍','😎','🤔','😅','😭','😮','😴','🙂','🙃','😉','🥳','👍','👎','👏','🙌','🙏','💪','🤝','👀','❤️','🔥','✨','🎉','🎯','💡','✅','❌','⭐','🚀','📌','📎','📊','📚','🧪','🧠','☕','🌙','🦊','🐛','⏰','💯','➕','🫡']:S.reactions
 const h=pop(anchor,html`<div class="emojis">${list.map(e=>html`<button type="button" data-e="${e}">${e}</button>`)}</div>`,{align:(anchor.getBoundingClientRect?.().left||0)<innerWidth/2?'start':'end',cls:'emojipop',title:tr`选择表情`})
 h?.el.addEventListener('click',e=>{const b=e.target.closest('[data-e]');if(b){h.close();choose(b.dataset.e)}})
}

async function react(id,emoji){
 const m=need(id),mine=m.reactions.findIndex(r=>r.uid===S.me&&r.emoji===emoji)
 mine>=0?m.reactions.splice(mine,1):m.reactions.push({uid:S.me,emoji})
 paintFeed();await api('react',{id:m.id,emoji})
}
act({
 older:()=>older(),newer:async()=>{if(await loadNewer()){bottom=false;paintFeed()}},
 async latest(){if(F.newer){await openFeed(F.channel);F.divider=0}bottom=true;paintFeed({snap:true})},
 react:({id,emoji})=>react(id,emoji),
 reactpick({id},el){emojiPop(el,e=>react(id,e).catch(x=>toast(x.message)))},
 reply:({id})=>composer.reply(need(id)),
 async jump({id}){
  const n=+id;if(F.channel===route.id&&route.view==='chat'&&F.items.some(m=>m.id===n))return spot(n)
  const {messages}=await api('messages?limit=1&before='+(n+1)+'&after='+(n-1)),m=messages[0]
  if(m?.id!==n)return toast(tr`没有找到 #${n}`)
  if(m.channel===route.id&&route.view==='chat')return openChat(m.channel,n)
  go('chat/'+m.channel+'/m/'+n)
 },
 thread({id}){go('chat/'+need(id).channel+'/t/'+id)},
 async savemsg({id}){const on=!savedMark(+id);await save(+id,on);good(on?tr`已收藏，在“今天”里能找到`:tr`已取消收藏`)},
 copymsg:async({id})=>{if(await copy(need(id).text))good(tr`已复制原文`)},
 async copycode(_,el){if(await copy($('code',el.closest('figure')).textContent)){el.textContent=tr`已复制`;setTimeout(()=>{el.textContent=tr`复制`},1500)}},
 seenby({id},el){
  const read=people().filter(p=>p.id!==S.me&&(F.readers[p.id]||0)>=+id),un=people().filter(p=>p.id!==S.me&&!read.includes(p)),row=u=>html`<div class="seenrow">${avatar(u,24)}<span>${u.name}</span></div>`
  pop(el,html`<div class="seenlist"><h4>${tr`已读 ${read.length}`}</h4>${read.map(row)}<h4>${tr`未读 ${un.length}`}</h4>${un.map(row)}</div>`,{align:'end',place:'top',title:tr`阅读情况`})
 },
 async vote({id,pick}){
  const p=F.polls[id]||T.polls[id];if(!p||p.closed)return
  const i=+pick,had=p.mine.includes(i),choices=p.multi?had?p.mine.filter(x=>x!==i):[...p.mine,i]:had?[]:[i]
  await api('polls',{id:+id,choices});await refresh()
 },
 msgmenu({id},el){
  const m=need(id),ro=readonly(m.channel),saved=savedMark(m.id),poll=F.polls[m.id]||T.polls[m.id],f=attachment(m)
  if(!live(m))return
  const strip=ro?none:html`<div class="quickrow">${S.reactions.slice(0,6).map(e=>html`<button type="button" data-act="react" data-id="${m.id}" data-emoji="${e}">${e}</button>`)}</div>`
  const h=menu(el,[
   !ro&&['reply',tr`回复`,()=>composer.reply(m)],['thread',tr`打开讨论串`,()=>run('thread',{id})],!ro&&helpers(m.author).length&&['spark',user(m.author).kind==='bot'?tr`请另一位 AI 复核`:tr`请 AI 看看`,()=>run('cross',{id})],!wordless(m)&&myBots().some(b=>b.paired)&&['lock',tr`私下问我的 AI`,()=>run('ownask',{text:m.text,author:user(m.author).name})],
   ['copy',tr`复制文字`,()=>run('copymsg',{id})],['link',tr`复制消息链接`,async()=>{if(await copy(location.origin+'/#/chat/'+m.channel+'/m/'+m.id))good(tr`链接已复制，仅群成员可打开`)}],'-',
   ['save',saved?tr`取消收藏`:tr`收藏`,()=>run('savemsg',{id})],['clock',tr`稍后提醒我`,()=>remind(m)],
   !m.works&&['task',tr`转为任务`,()=>run('newtask',{title:m.text.slice(0,160),channel:m.channel})],['forward',tr`转发到其他频道`,()=>forward(m)],
   ['unread',tr`从这里标为未读`,async()=>{bottom=false;F.divider=m.id-1;await markRead(m.channel,m.id-1,true);go(narrow()?'chat':'inbox')}],
   !ro&&['pin',m.pinned?tr`取消置顶`:tr`置顶`,async()=>{await api('message',{id:m.id,action:'pin'});await refresh()}],
   (mayEdit(m)&&!ro||poll&&!poll.closed&&(m.author===S.me||admin())||mayDrop(m)&&!ro)&&'-',
   poll&&!poll.closed&&(m.author===S.me||admin())&&['check',tr`结束投票`,async()=>{await api('polls',{id:m.id,action:'close'});await refresh()}],
   mayEdit(m)&&!ro&&['edit',tr`编辑`,()=>composer.edit(m)],
   mayDrop(m)&&!ro&&['trash',f?tr`移除附件`:tr`撤回`,()=>drop(m),{danger:true}]
  ],{align:'end',head:strip,title:user(m.author).name})
  h?.el.querySelector('.quickrow')?.addEventListener('click',()=>h.close())
 },
 async voice({id}){const {openVoice}=await import('./voice.js');openVoice(id)}
})
async function drop(m){
 const f=attachment(m)
 if(!await ask({title:f?tr`移除附件`:tr`撤回这条消息`,text:f?f.url?tr`所有成员都会失去这份资料在群里的入口。云盘里的原件不受影响。`:tr`所有成员都会失去这份资料在群里的入口。文件会从群内永久删除。`:tr`正文会对所有人移除，引用它的 AI 请求也会取消。`,yes:f?tr`移除`:tr`撤回`,danger:true}))return
 if(f)await api('remove',{type:f.url?'link':'upload',id:f.id});else await api('message',{id:m.id,action:'delete'})
 await refresh();good(f?tr`附件已移除`:tr`已撤回`)
}
function forward(m){
 const list=openChannels().filter(c=>c.id!==m.channel).map(c=>[c.id,pathOf(c.id)])
 if(!list.length)return toast(tr`没有其他可以发言的频道`)
 dialog({title:tr`转发消息`,submit:tr`转发`,body:html`<blockquote class="preview"><b>${user(m.author).name}</b><p>${oneLine(m.text,200)}</p></blockquote>${choose({label:tr`发到`,name:'to',list})}${area({label:tr`附言`,name:'note',rows:2,max:2000,placeholder:tr`可以不填`})}`,
  async onsubmit({to,note}){
   const quoted=m.text.slice(0,6000).split('\n').map(l=>'> '+l).join('\n')
   await api('messages',{channel:to,text:(note.trim()?note.trim()+'\n\n':'')+'> '+tr`**${user(m.author).name}** 在 ${pathOf(m.channel)} 说，原消息 #${m.id}`+'\n'+quoted})
   toast(tr`已转发`,{kind:'good',label:tr`去看看`,action:()=>go('chat/'+to)})
  }})
}
export function remind(m){
 const d=new Date(),at=(days,h)=>{const x=new Date();x.setDate(x.getDate()+days);x.setHours(h,0,0,0);return x.getTime()}
 const list=[[tr`1 小时后`,Date.now()+3600_000],[tr`3 小时后`,Date.now()+3*3600_000],...(d.getHours()<17?[[tr`今天 18:00`,at(0,18)]]:[]),[tr`明天 09:00`,at(1,9)],...(d.getDay()?[[tr`下周一 09:00`,at(8-d.getDay(),9)]]:[])]
 const h=dialog({title:tr`稍后提醒我`,wide:'small',body:html`<p class="lead">${tr`到时间后会出现在“今天”里，只有自己看得到。`}</p><div class="stackbtns">${list.map(([t,v])=>html`<button type="button" class="btn block" data-at="${v}">${t}<small>${full(v)}</small></button>`)}</div>`})
 h.body.addEventListener('click',async e=>{const b=e.target.closest('[data-at]');if(!b)return;try{await save(m.id,true,+b.dataset.at);h.close();good(tr`好的，${mid(full(+b.dataset.at))} 提醒你`)}catch(x){toast(x.message,{kind:'bad'})}})
}
on('readers',()=>paintFeed());on('typing',paintTyping);on('reads',more)
