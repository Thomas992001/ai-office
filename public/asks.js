// Asking somebody else's AI, and what its owner decides about that.
import {$,$$,html,tr,none,ago} from './util.js'
import {marks} from './lang.js'
import {icon} from './icons.js'
import {oneLine} from './markdown.js'
import {S,api,user,task,pathOf,people,isDot,refresh} from './store.js'
import {act,run,dialog,menu,good,toast,options,toggle} from './ui.js'
import {avatar,taskRow} from './parts.js'
import {canPick,modelNow} from './models.js'

const daily=5,chain=8
export const whose=b=>b.owner===S.me?tr`你`:user(b.owner).name
// Who asks, in words. An AI is introduced with the person behind it. A name stands
// apart from the words after it.
const asking=a=>{const u=user(a.asker);return u.kind!=='bot'?u.name+' ':u.owner===S.me?tr`${u.name}（你的 AI）`:tr`${u.name}（${user(u.owner).name} 的 AI）`}
// Some plans may serve nobody but the person who pays for them.
export const ownPlan=tr`它现在用的个人套餐只能由你自己使用，不能替别人回答。`
const barred=a=>S.manners[a.bot]?.own&&a.sponsor!==S.me
const long=a=>S.asks.filter(x=>x.root===a.root&&x.status==='accepted').length>=chain
export const askTitle=a=>{
 const b=user(a.bot),t=a.task&&task(a.task)
 if(a.asker===S.me)return t?tr`「${oneLine(t.title,24)}」改过了，还让 ${b.name} 继续吗？`:tr`引用的内容改过了，还让 ${b.name} 继续吗？`
 return t?tr`${asking(a)}想把一件事交给你的 ${b.name}`:long(a)?tr`AI 之间已经来回 ${chain} 次了，让 ${b.name} 继续吗？`:tr`${asking(a)}想请你的 ${b.name} 帮忙`
}
export const askActs=a=>html`${barred(a)?none:html`<button type="button" class="btn primary small" data-act="askyes" data-id="${a.id}" data-mark="${a.mark}">${a.asker===S.me?tr`继续`:a.task?tr`让它接手`:tr`同意`}</button>`}<button type="button" class="btn small" data-act="askno" data-id="${a.id}">${tr`这次不了`}</button><button type="button" class="btn small ghost" data-act="askmore" data-id="${a.id}" data-mark="${a.mark}" aria-haspopup="menu">${tr`更多`}${icon('down',14)}</button>`
// Which model answers, and at whose cost.
export const spends=bot=>{const now=modelNow(user(bot)),solo=S.manners[bot]?.solo;return now?solo?tr`由 ${now} 回答，用你个人套餐的额度`:tr`由 ${now} 回答，用你的额度`:solo?tr`会用你个人套餐的额度`:tr`会用你的额度`}
// A long read costs more, so its size comes first.
export function askNote(a){
 const m=S.manners[a.bot]
 if(barred(a))return ownPlan
 const use=spends(a.bot)
 return (a.size>4000?tr`内容约 ${Math.round(a.size/100)*100} 字，比较长。`:'')+(!m?.solo&&m?.publish==='direct'?tr`${use}，回复会直接发布。`:tr`${use}，回复先给你看。`)
}
// The task with its notes, because the AI reads those as well.
const gist=text=>text.split('\n').map(l=>oneLine(l,300)).filter(Boolean).reduce((a,l)=>a+(!a||/\p{P}$/u.test(a.slice(-2))?'':tr`；`)+l,'')
const origin=new RegExp('(?:^|\\n)(?:'+marks.from.join('|')+')\\d+$')
const notes=t=>{const text=(t.detail||'').replace(origin,'').trimEnd();return text?html`<p class="notes">${gist(text)}</p>`:none}
export const askTask=t=>html`<div class="asktask">${taskRow(t)}${notes(t)}</div>`
// What else happens once a draft goes out.
export function passOn(d,id){
 const ask=d?.next?.ask||[],todo=d?.next?.tasks||[]
 if(!ask.length&&!todo.length)return none
 const names=ask.map(x=>user(x).name).join(tr`、`),work=todo.map(x=>tr`${user(x.who).name}：${oneLine(x.title,24)}`).join(tr`；`)
 return html`<p class="passon">${icon('forward',15)}<span>${!todo.length?tr`发布后会请 ${names} 接着回答。`:ask.length?tr`发布后会请 ${names} 接着回答，并建立 ${todo.length} 个任务（${work}）。`:tr`发布后会建立 ${todo.length} 个任务（${work}）。`}<button type="button" class="linkbtn" data-act="publishonly" data-id="${id}">${tr`只发布，不往下传`}</button></span></p>`
}
// The owner's card, right where the question was asked. A message that shows
// the task already is `plain`.
export const askCard=(a,plain=false)=>html`<section class="askcard" data-ask="${a.id}"><header>${avatar(user(a.bot),24)}<b>${askTitle(a)}</b></header>${a.task&&task(a.task)?(plain?notes:askTask)(task(a.task)):none}<footer>${askActs(a)}<small>${askNote(a)}</small></footer></section>`
// One quiet line under a message for everybody else.
export function askLine(a){
 const b=user(a.bot),own=a.sponsor===S.me
 if(a.status==='waiting')return html`<div class="job waiting">${avatar(b,24)}<span><b>${b.name}</b> ${tr`等 ${whose(b)} 同意{#line}`}</span>${own?html`<button type="button" class="linkbtn quiet" data-act="askundo" data-id="${a.id}">${tr`撤回`}</button>`:none}</div>`
 if(a.status==='declined'&&own)return html`<div class="job declined">${avatar(b,24)}<span><b>${b.name}</b> ${a.how==='closed'?tr`暂时不接别人的请求`:tr`这次帮不上忙`}</span></div>`
 return none
}
export const askParts=m=>S.asks.filter(a=>a.source===m.id).map(a=>a.status==='waiting'&&user(a.bot).owner===S.me?askCard(a,!!m.task):askLine(a))
// What to expect before asking.
export const reachText=(b,r)=>r.how==='own'?tr`我的 AI`:r.own?tr`${whose(b)} 的 AI，只能由本人使用`:r.how==='closed'?tr`${whose(b)} 的 AI，暂时不接请求`:r.how==='auto'&&r.left>0?tr`${whose(b)} 的 AI，今天还能直接找 ${r.left} 次`:tr`${whose(b)} 的 AI，要先问过 ${whose(b)}`

const byId=id=>{const a=S.asks.find(a=>a.id===+id);if(!a||a.status!=='waiting')throw Error(tr`这个请求已经处理过了`);return a}
async function settle(a,body,text){
 try{await api('asks',{id:a.id,...body})}finally{await refresh()}
 good(text)
}
act({
 async askyes({id,mark}){const a=byId(id);await settle(a,{action:'accept',mark},tr`好的，${user(a.bot).name} 会处理`)},
 async askno({id}){await settle(byId(id),{action:'decline'},tr`这次没有接`)},
 async askundo({id}){const a=byId(id);await settle(a,{action:'cancel'},tr`已撤回`)},
 askmore({id,mark},el){
  const a=byId(id),b=user(a.bot),who=user(a.sponsor),solo=S.manners[b.id]?.solo,self=who.id===S.me,hint=barred(a)?ownPlan:solo?tr`它现在用个人套餐接入，只能逐条同意`:''
  menu(el,[
   !a.task&&['thread',tr`这段对话里都可以`,()=>settle(a,{action:'accept',mark,keep:'talk'},tr`这段对话里最多回答 5 次`),{hint:hint||(self?tr`最多 5 次，仅限这段对话`:tr`最多 5 次，仅限 ${who.name}`),off:solo}],
   !self&&!a.task&&['check',tr`以后让 ${who.name} 直接问`,()=>settle(a,{action:'accept',mark,keep:'always',daily},tr`每天最多 ${daily} 次，可以在 ${b.name} 的名片里改`),{hint:hint||tr`每天最多 ${daily} 次，随时能改`,off:solo}],
   canPick(b)&&['spark',tr`换模型`,()=>run('model',{id:b.id},el),{hint:tr`现在是 ${modelNow(b)}`}],
   ['sliders',tr`谁能找 ${b.name}`,()=>run('manners',{id:b.id})],
   !self&&'-',!self&&['mute',tr`不再接 ${who.name} 的请求`,()=>settle(a,{action:'decline',block:true},tr`好的，不再接 ${who.name} 的请求`),{danger:true}]
  ],{align:'end',title:b.name})
 },
 // The owner's rules for one AI. Each change is saved at once.
 manners({id}){
  const b=user(id)
  if(b.owner!==S.me)return toast(tr`只有主管可以调整`)
  const h=dialog({title:tr`谁能找 ${b.name}`,cancel:'',submit:tr`好了`,body:none})
  const save=async body=>{try{await api('asks',{bot:b.id,...body});await refresh()}catch(e){toast(e.message,{kind:'bad'})}finally{if(h.el.isConnected)paint()}}
  const paint=()=>{
   const m=S.manners[b.id];if(!m)return h.close()
   const rule=u=>m.rules.find(r=>r.uid===u.id),others=people().filter(u=>u.id!==S.me)
   h.set(html`${m.own?html`<div class="closednote">${icon('lock',16)}<span>${tr`它现在用的是你的个人套餐，按服务商的规定只能由你自己使用，同事暂时找不了它。换成 API 密钥接入以后，下面的设置才会生效。`}</span></div>`:html`<p class="lead">${tr`同事和他们的 AI 可以来问 ${b.name}，要你同意才会动用你的额度。派活只听你的。`}</p>`}
    ${toggle({act:'mpause',on:!m.paused,label:tr`接受别人的请求`,hint:m.paused?tr`现在只有你自己能用`:tr`过去 24 小时替别人回答了 ${m.spent} 次`,data:b.id})}
    <div class="rules ${m.paused?'off':''}"><h4>${tr`每个人`}</h4>${others.length?others.map(u=>{const r=rule(u),v=r?r.mode==='auto'?String(r.daily):'block':'ask',used=m.by[u.id]||0,steps=[3,5,10,20];if(r?.mode==='auto'&&!steps.includes(r.daily))steps.push(r.daily)
     return html`<label class="rulerow">${avatar(u,28)}<span class="grow"><b>${u.name}</b>${used?html`<small>${tr`用了 ${used} 次`}</small>`:none}</span><span class="select"><select data-rule="${u.id}" aria-label="${tr`${u.name} 怎么找 ${b.name}`}">${options([['ask',tr`每次问我`],...steps.sort((x,y)=>x-y).map(n=>[n,m.solo?tr`每天 ${n} 次（个人套餐暂不可用）`:tr`每天直接 ${n} 次`]),['block',tr`不接`]],v)}</select>${icon('down',15)}</span></label>`}):html`<p class="hintline">${tr`群里还没有其他成员。`}</p>`}
    <label class="rulerow"><span class="grow"><b>${tr`所有人加起来`}</b><small>${tr`一天最多这么多。超过 4000 字的内容总会先问你`}</small></span><span class="select"><select data-total aria-label="${tr`每天总次数`}">${options([...new Set([5,10,20,50,m.total])].sort((x,y)=>x-y).map(n=>[n,tr`每天 ${n} 次`]),m.total)}</select>${icon('down',15)}</span></label></div>
    <h4>${tr`它的回复`}</h4><div class="seg wide" role="group" aria-label="${tr`回复怎么发布`}"><button type="button" data-pub="review" class="${m.publish==='review'?'on':''}" aria-pressed="${String(m.publish==='review')}">${tr`先给我看`}</button><button type="button" data-pub="direct" class="${m.publish==='direct'?'on':''}" aria-pressed="${String(m.publish==='direct')}">${tr`直接发布`}</button></div>
    <p class="hintline">${m.publish==='direct'?isDot(b)?tr`只有你单独问的一句话，回答才会直接发到频道，并标明“自动发布”。任务、会议、引用和别人的问题，都先给你看。`:tr`普通回复会直接发到频道，并标明“自动发布”。文件和拆分方案仍然先给你看。`:tr`你确认以后，其他人才看得到。`}${m.solo&&!m.own?tr` 它现在用个人套餐接入，别人的请求只能由你逐条同意。`:''}</p>`)
   for(const s of $$('[data-rule]',h.el))s.onchange=()=>save({action:'rule',uid:s.dataset.rule,...(s.value==='ask'||s.value==='block'?{mode:s.value}:{mode:'auto',daily:+s.value})})
   $('[data-total]',h.el).onchange=e=>save({action:'manners',total:+e.target.value})
   for(const x of $$('[data-pub]',h.el))x.onclick=()=>save({action:'manners',publish:x.dataset.pub})
   $('[data-act=mpause]',h.el).onclick=e=>{e.stopPropagation();save({action:'manners',paused:!m.paused})}
  }
  paint()
 }
})
// A few recent exchanges between AIs and people, for the record.
export const askRow=a=>{
 const b=user(a.bot),mine=b.owner===S.me,m={waiting:mine?tr`等你同意`:tr`等 ${whose(b)} 同意`,accepted:a.how==='own'?tr`自动接上`:a.how==='rule'?tr`按规则同意`:a.how==='talk'?tr`这段对话内同意`:mine?tr`你同意了`:tr`${whose(b)} 同意了`,declined:tr`没有接`}[a.status]
 return html`<article class="inrow">${avatar(user(a.asker),36)}<button type="button" class="grow" data-act="jump" data-id="${a.source}"><span class="top"><b>${tr`${user(a.asker).name} 找 ${b.name}`}</b><small>${pathOf(a.channel)}</small><time>${ago(a.created)}</time></span><span class="text">${a.task&&task(a.task)?tr`任务：${oneLine(task(a.task).title,120)}`:m}</span></button>${a.task?html`<span class="tools"><small class="muted">${m}</small></span>`:none}</article>`
}
