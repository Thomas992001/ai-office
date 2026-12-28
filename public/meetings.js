// Meetings: agenda, minutes, action items and signatures. What a person signs
// is always the version on their screen, never one that arrived meanwhile.
import {$,$$,html,tr,none,raw,put,draw,make} from './util.js'
import {marks} from './lang.js'
import {icon} from './icons.js'
import {markdown} from './markdown.js'
import {S,F,T,on,api,user,channel,people,bots,helpers,reachOf,meetingOf,signers,mustSign,roots,refresh} from './store.js'
import {act,run,toast,good,dialog,ask,field,area,choose,options,flag,fault} from './ui.js'
import {avatar,seatState} from './parts.js'
import {reachText} from './asks.js'
import {mascot} from './art.js'
import {composer} from './composer.js'
import {go,route} from './router.js'

const aiNote=b=>b.owner===S.me?seatState(b):reachText(b,reachOf(b))
const agendas={discussion:tr`先说要解决的问题，再比较方案和反例。最后确认决定、负责人和下一步。`,rehearsal:tr`听汇报的人每次只问一题，等答完再追问。最后列出还缺的依据和要重练的问题。`}
const kinds={discussion:[tr`项目讨论`,'chat',tr`讨论方案、做决定、分配工作`],rehearsal:[tr`汇报演练`,'people',tr`让 AI 扮演听汇报的人，练习回答和追问`]}
const stage=m=>m.status==='active'?[tr`进行中`,'live']:m.status==='done'?[tr`已结束`,'done']:mustSign(m)?[tr`等你确认`,'you']:[tr`待确认`,'wait']
const tag=m=>html`<i class="tag ${stage(m)[1]}">${stage(m)[0]}</i>`
const jobs=m=>S.jobs.filter(j=>j.channel===m.channel&&['queued','working','review','failed'].includes(j.status))
let el,open=null

export function mountMeetings(main){
 put(main,html`<section class="page meetings"><header class="topbar"><button type="button" class="iconbtn backbtn" data-act="home" aria-label="${tr`返回`}">${icon('left',22)}</button><h1>${tr`会议`}</h1><span class="grow"></span><button type="button" class="btn primary" data-act="newmeeting">${icon('plus',17)}<span class="wideonly">${tr`发起会议`}</span></button></header><div class="tipslot" data-id="meetings"></div><div class="pagebody narrow" id="mbody"></div></section>`)
 el=$('#mbody')
}
export function paintMeetings(){
 if(!el?.isConnected||route.view!=='meetings')return
 const row=m=>html`<article class="mrow">${html`<span class="rowicon ${m.status}">${icon(kinds[m.kind]?.[1]||'meeting',20)}</span>`}<button type="button" class="grow" data-act="meeting" data-id="${m.channel}"><span class="top"><b>${m.title}</b>${tag(m)}</span><span class="text">${[channel(m.parent)?.name,kinds[m.kind]?.[0],tr`${user(m.host).name} 主持`,m.status==='review'?tr`${m.confirmed.length}/${signers(m).length} 人已确认`:m.status==='done'&&tr`${m.items.length} 项任务`].filter(Boolean).join(' · ')}</span>${m.topic?html`<span class="sub">${m.topic}</span>`:none}</button>${m.status==='active'?html`<button type="button" class="btn small primary" data-act="open" data-id="${m.channel}">${tr`进入`}</button>`:none}</article>`
 const live=S.meetings.filter(m=>m.status!=='done'),sets=[[tr`需要你确认`,live.filter(mustSign)],[tr`进行中`,live.filter(m=>m.status==='active')],[tr`等待其他人确认`,live.filter(m=>m.status==='review'&&!mustSign(m))],[tr`会后记录`,S.meetings.filter(m=>m.status==='done')]]
 draw(el,S.meetings.length?html`${sets.filter(s=>s[1].length).map(([n,list])=>html`<section class="group"><header><h2>${n} <small>${list.length}</small></h2></header><div class="rows">${list.map(row)}</div></section>`)}`:
  html`<div class="empty">${mascot('sit',104)}<strong>${tr`还没有会议`}</strong><p>${tr`每场会议有自己的讨论区。结束时自动整理纪要和承诺，大家确认后才会变成任务。`}</p><div class="picks two">${Object.entries(kinds).map(([k,[n,i,d]])=>html`<button type="button" class="pick" data-act="newmeeting" data-kind="${k}">${icon(i,22)}<b>${n}</b><small>${d}</small></button>`)}</div></div>`)
}

export function newMeeting({parent,kind='discussion'}={}){
 const at=roots().find(r=>r.id===parent)?.id||channel(F.channel)?.parent||(roots().some(r=>r.id===F.channel)?F.channel:'general'),list=roots().filter(c=>!c.archived).map(c=>[c.id,c.name])
 const h=dialog({title:tr`发起会议`,submit:tr`创建并进入`,body:html`<div class="picks two">${Object.entries(kinds).map(([k,[n,i,d]])=>html`<label><input type="radio" name="kind" value="${k}" ${flag('checked',k===kind)}><span>${icon(i,22)}<b>${n}</b><small>${d}</small></span></label>`)}</div>
  ${field({label:tr`会议名称`,name:'title',max:26,placeholder:tr`例如 方案评审`,focus:true})}${choose({label:tr`所属项目`,name:'parent',list,value:at})}${area({label:tr`议题`,name:'topic',value:agendas[kind],max:140,rows:3})}<p class="hintline">${tr`会议是一个独立的子频道，全体成员都能参加。`}</p>`,
  async onsubmit(d){const r=await api('meetings',{action:'create',kind:d.kind,parent:d.parent,title:d.title.trim(),topic:d.topic.trim()});await refresh();go('chat/'+r.channel)}})
 h.form.addEventListener('change',e=>{if(e.target.name!=='kind')return;const t=h.form.elements.topic;if(!t.value.trim()||Object.values(agendas).includes(t.value))t.value=agendas[e.target.value];h.form.elements.title.placeholder=e.target.value==='rehearsal'?tr`例如 季度汇报演练`:tr`例如 方案评审`})
}

const find=ch=>S.meetings.find(m=>m.channel===ch)
const headline=m=>html`<div class="mhead"><div class="top">${tag(m)}<small>${kinds[m.kind]?.[0]} · ${channel(m.parent)?.name||''}</small></div><h3>${m.title}</h3><p>${m.topic}</p><small>${tr`${user(m.host).name} 主持`}</small></div>`
function signs(m){
 const all=signers(m)
 return html`<section class="tsec"><header><h4>${tr`签核 ${m.confirmed.length}/${all.length}`}</h4></header><div class="signs">${all.map(id=>html`<span class="${m.confirmed.includes(id)?'ok':''}">${avatar(user(id),24)}${id===S.me?tr`${user(id).name}（我）`:user(id).name}${m.confirmed.includes(id)?icon('check',14):html`<small>${tr`待确认{#sign}`}</small>`}</span>`)}</div></section>`
}
const items=m=>html`<section class="tsec"><header><h4>${tr`行动项 ${m.items.length}`}</h4></header>${m.items.length?html`<ol class="mitems">${m.items.map(i=>html`<li><b>${i.title}</b><span class="who">${avatar(user(i.assignee),24)}${user(i.assignee).name}${i.bot?html` ${tr`· ${user(i.bot).name} 协助`}`:none}</span><span class="row">${i.source?html`<button type="button" class="linkbtn" data-act="jump" data-id="${i.source}">${tr`原话 #${i.source}`}</button>`:none}${i.task?html`<button type="button" class="linkbtn" data-act="task" data-id="${i.task}">${tr`任务 #${i.task}`}</button>`:none}</span></li>`)}</ol>`:html`<p class="hintline">${tr`这次没有安排任务。`}</p>`}${m.items.length&&m.status==='review'?html`<p class="hintline">${tr`主持人和每位负责人都确认后，这些行动项才会变成任务。`}</p>`:none}</section>`
function live(m){
 const wait=jobs(m)
 return html`${headline(m)}<section class="tsec"><header><h4>${tr`怎么开这场会`}</h4></header><ul class="tips"><li>${tr`输入 @ 请 AI 发言。自己的 AI 直接问，别人的 AI 要先经过主管同意。`}</li><li>${tr`AI 之间也能互相点名追问，来回 8 次后会先问过主管。`}</li><li>${m.kind==='rehearsal'?tr`请 AI 一次只问一题，回答时引用上一题再追问。`:tr`回复某条发言可以让 AI 沿着这串上文继续。`}</li><li>${tr`说“我负责……”，收尾时会自动列为候选任务。`}</li><li>${tr`语音不会录音，结论请打字留下。`}</li></ul></section>
  ${wait.length&&m.host===S.me?html`<p class="warnline">${icon('info',15)}${tr`还有 ${wait.length} 个 AI 请求没处理完，收尾前请先发布或取消。`}<button type="button" class="linkbtn" data-act="seejobs">${tr`去处理`}</button></p>`:none}`
}
const settled=m=>html`${headline(m)}<section class="tsec"><header><h4>${tr`会议纪要`}</h4><small>${tr`第 ${m.version} 版`}</small></header><div class="md minutes">${markdown(minutes(m.notes),{names:S.names,refs:true})}</div></section>${items(m)}${signs(m)}`
// The generated draft uses plain headings. Give them weight when displayed.
const parts=new RegExp('^('+marks.minutes.map(s=>s.replace(/[()]/g,'\\$&')).join('|')+')$','gm'),minutes=s=>(s||tr`暂无纪要`).replace(parts,'#### $1').replace(/^(#\d+ .+)$/gm,'- $1')

export function openMeeting(ch){
 const m=find(ch)
 if(!m)return toast(tr`这场会议已经不在了`)
 open?.h.close()
 const host=m.host===S.me,sign=mustSign(m)
 const foot=html`${m.status==='active'?html`<button type="button" class="btn" data-act="open" data-id="${ch}" data-close>${icon('chat',16)}${tr`进入讨论`}</button>${host?html`<button type="button" class="btn primary" data-act="closemeeting" data-id="${ch}">${tr`收尾并整理纪要`}</button>`:none}`:html`<button type="button" class="btn" data-act="open" data-id="${ch}" data-close>${icon('chat',16)}${tr`看讨论`}</button>${host&&m.status==='review'?html`<button type="button" class="btn" data-act="editmeeting" data-id="${ch}">${icon('edit',16)}${tr`修改`}</button><button type="button" class="btn" data-act="reopenmeeting" data-id="${ch}">${tr`重开`}</button>`:none}`}`
 const h=dialog({title:m.status==='active'?tr`会议议题`:tr`纪要与分工`,wide:'meetingdlg',cancel:'',submit:sign?tr`确认这一版`:'',foot,body:html`${m.status==='active'?live(m):settled(m)}`,
  async onsubmit(){await settle(m,'confirm');return false},onclose(){if(open?.h===h)open=null;if(route.view==='meetings'&&route.id)go('meetings',{replace:true})}})
 open={h,ch,version:m.version,status:m.status,confirmed:m.confirmed.length,mode:'read'}
}
async function settle(m,action,payload={}){
 if(!open||open.stale||open.pending)return
 open.pending=true
 try{
  const r=await api('meetings',{action,channel:m.channel,version:open.version,...payload});open.pending=false
  const h=open.h;open=null;await refresh();h.close()
  if(action==='reopen')return go('chat/'+r.channel)
  if(action==='confirm'&&find(m.channel)?.status==='done')good(tr`全部确认，任务已建立`);else if(action==='confirm')good(tr`已确认，等待其他人`)
  openMeeting(m.channel)
 }finally{if(open)open.pending=false}
}
const botsOf=(id,v)=>options([['',tr`不需要`],...bots().filter(b=>b.owner===id).map(b=>[b.id,b.name])],v)
function rowOf(i={}){
 const list=people().map(p=>[p.id,p.name]),who=i.assignee||S.me;if(!list.some(p=>p[0]===who))list.unshift(['',tr`请重新指定`])
 return html`<div class="actrow"><input name="item" value="${i.title||''}" maxlength="160" required placeholder="${tr`要完成什么`}" aria-label="${tr`行动项内容`}" autocomplete="off"><span class="select"><select name="assignee" aria-label="${tr`负责人`}" required>${options(list,who)}</select>${icon('down',14)}</span><span class="select"><select name="bot" aria-label="${tr`协作 AI`}">${botsOf(who,i.bot||'')}</select>${icon('down',14)}</span><input name="source" value="${i.source||''}" inputmode="numeric" pattern="[1-9][0-9]*" maxlength="16" placeholder="${tr`原话编号`}" aria-label="${tr`原话编号`}" autocomplete="off"><button type="button" class="iconbtn" data-remove aria-label="${tr`移除这一项`}">${icon('trash',17)}</button></div>`
}
function editMeeting(ch){
 const m=find(ch);if(!m)return
 open?.h.close()
 const h=dialog({title:tr`修改纪要与分工`,wide:'wide',submit:tr`保存新版本`,body:html`<p class="hintline">${tr`保存后，已有的确认会清空，需要大家重新核对。`}</p><label class="field"><span>${tr`会议纪要`}</span><textarea name="notes" rows="12" maxlength="12000" required>${raw('\n')}${m.notes}</textarea></label><div class="field"><span>${tr`行动项`}</span><div class="actrows">${m.items.map(rowOf)}</div><button type="button" class="linkbtn" id="addact">${icon('plus',15)}${tr`添加行动项`}</button></div>`,
  async onsubmit(){
   const list=$$('.actrow',h.el).map(r=>{const v=k=>r.querySelector('[name='+k+']').value.trim();return {title:v('item'),assignee:v('assignee'),bot:v('bot')||null,source:Number(v('source'))||null}})
   if(open?.stale)throw Error(tr`会议有更新，请先复制自己的修改，再查看最新版`)
   await settle(m,'edit',{notes:h.form.elements.notes.value.trim(),items:list});return false
  },onclose(){if(open?.h===h)open=null}})
 open={h,ch,version:m.version,status:m.status,mode:'edit'}
 $('#addact',h.el).onclick=()=>{const b=$('.actrows',h.el);if(b.childElementCount>=30)return toast(tr`每场会议最多 30 个行动项`);b.append(make(rowOf()));$('input',b.lastElementChild).focus()}
 h.body.addEventListener('click',e=>e.target.closest('[data-remove]')?.closest('.actrow').remove())
 h.body.addEventListener('change',e=>{if(e.target.name==='assignee')put($('[name=bot]',e.target.closest('.actrow')),html`${botsOf(e.target.value,'')}`)})
}
function follow(){
 if(!open||open.pending)return
 const m=find(open.ch),changed=!m||m.version!==open.version||m.status!==open.status
 if(!changed){if(open.mode==='read'&&m.confirmed.length!==open.confirmed)openMeeting(m.channel);return}
 if(open.stale)return
 // Nothing to sign here, so the newest version can simply take its place.
 if(open.mode==='read'&&m&&!mustSign(m))return openMeeting(m.channel)
 open.stale=true
 const b=$('[type=submit]',open.h.form);if(b)b.disabled=true
 open.h.body.prepend(make(html`<div class="stale" role="status">${icon('refresh',16)}<span class="grow">${open.mode==='edit'?tr`会议有更新。请先复制没保存的文字。`:tr`会议有更新。`}</span>${m?html`<button type="button" class="btn small" data-act="meeting" data-id="${open.ch}">${tr`查看最新版`}</button>`:none}</div>`));open.h.body.scrollTop=0
}
act({
 newmeeting:o=>newMeeting(o),meeting:({id})=>openMeeting(id),editmeeting:({id})=>editMeeting(id),
 seejobs(){open?.h.close();go('inbox')},
 async closemeeting({id}){
  const m=find(id),wait=jobs(m)
  if(wait.length){if(await ask({title:tr`还有 AI 请求没处理`,text:tr`会场里有 ${wait.length} 个请求在等。请先发布或取消，再收尾。`,yes:tr`去处理`}))run('seejobs');return}
  if(!await ask({title:tr`收尾并整理纪要`,text:tr`讨论会变为只读。系统会摘出重点、疑问和“我负责……”的承诺，由大家核对。确认前不会建立任务。`,yes:tr`生成纪要`}))return
  await api('meetings',{action:'close',channel:id,version:m.version});await refresh();openMeeting(id)
 },
 async reopenmeeting({id}){const m=find(id);if(open?.stale)return openMeeting(id);if(!await ask({title:tr`重开会议`,text:tr`会清空纪要、行动项和所有确认，讨论记录保留。需要的内容请先复制。`,yes:tr`重开会议`,danger:true}))return;await settle(m,'reopen')},
 inviteai(){
  const m=meetingOf(route.id),list=helpers();if(!m)return
  if(!list.length)return run('addbot',{why:m.kind==='rehearsal'?tr`群里还没有能请的 AI。先接入一个，再请它来提问。`:tr`群里还没有能请的 AI。先接入一个，再请它参与会议。`})
  const h=dialog({title:m.kind==='rehearsal'?tr`请哪个 AI 来提问`:tr`请哪个 AI 参与`,wide:'small',body:html`<div class="picklist">${list.map(b=>html`<button type="button" class="person" data-pick="${b.id}">${avatar(b,36,{dot:true})}<span class="grow"><b>${b.name}</b><small>${aiNote(b)}</small></span></button>`)}</div><p class="hintline">${tr`会先把提问放进输入框，你可以改好再发。`}</p>`})
  h.body.onclick=e=>{const b=e.target.closest('[data-pick]');if(!b)return;h.close();composer.prefill('@'+user(b.dataset.pick).name+' '+(m.kind==='rehearsal'?tr`请扮演听汇报的人，围绕本次议题问我一个需要具体依据的问题，先等我回答。`:tr`请针对本次议题提出一个可执行的方案，并指出最没有把握的地方。`)).catch(fault)}
 },
 pledge:()=>composer.prefill(tr`我负责：`),
 // Ask another AI to check a statement independently.
 cross({id}){
  const m=[...F.items,...T.items].find(x=>x.id===+id);if(!m)return
  const list=helpers(m.author),h=dialog({title:user(m.author).kind==='bot'?tr`请哪位 AI 复核`:tr`请哪位 AI 看看`,wide:'small',body:html`<p class="lead">${tr`它会看到这条消息和相关上文，再独立判断。`}</p><div class="picklist">${list.map(b=>html`<button type="button" class="person" data-pick="${b.id}">${avatar(b,36,{dot:true})}<span class="grow"><b>${b.name}</b><small>${aiNote(b)}</small></span></button>`)}</div>`})
  h.body.onclick=e=>{const b=e.target.closest('[data-pick]');if(!b)return;h.close();composer.prefill(tr`@${user(b.dataset.pick).name} 请独立复核 #${m.id} 的结论，指出依据、反例和还要核对的地方。`,{reply:m}).catch(fault)}
 }
})
on('change',()=>{paintMeetings();follow()})
