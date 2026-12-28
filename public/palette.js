// One box that finds everything: Ctrl + K, or the search button.
import {$,$$,html,tr,none,put,when,debounce} from './util.js'
import {icon} from './icons.js'
import {oneLine} from './markdown.js'
import {S,api,user,channel,pathOf,people,bots,library,meetingOf,admin,roots,presence} from './store.js'
import {act,run,dialog,empty} from './ui.js'
import {avatar,fileMark,fileNote,wordless,attachment,ownerLine,seatState,states} from './parts.js'
import {ownTopics,ownWarm} from './own.js'
import {go,route} from './router.js'

let open=null
const cut=(text,q)=>{const s=oneLine(text,4000),i=s.toLowerCase().indexOf(q.toLowerCase()),from=Math.max(0,i-40);return i<0?html`${s.slice(0,160)}`:html`${from?'…':''}${s.slice(from,i)}<mark>${s.slice(i,i+q.length)}</mark>${s.slice(i+q.length,i+130)}`}
const commands=()=>[['plus',tr`新建任务`,'newtask'],['meeting',tr`发起会议`,'newmeeting'],['poll',tr`发起投票`,'newpoll'],['spark',tr`让几位 AI 讨论`,'debate'],['lock',tr`和我的 AI 私聊`,'ownnew'],['upload',tr`上传文件`,'uploadfiles'],...(admin()||roots().length?[['hash',tr`新建频道`,'newchannel']]:[]),...(admin()?[['invite',tr`邀请朋友`,'invite']]:[]),['bot',tr`接入我的 AI`,'addbot'],['check',tr`全部标为已读`,'readall'],['sun',tr`切换深色或浅色`,'flip'],['compass',tr`怎么用`,'guide'],['keyboard',tr`查看快捷键`,'keys']]
export function openPalette({channel:scope}={}){
 if(open)return open.el.querySelector('input').focus()
 let only=scope&&channel(scope)?scope:null,seq=0,found=[],i=0,rows=[]
 const h=open=dialog({title:tr`搜索`,wide:'palette',body:html`<div class="psearch">${icon('search',19)}<span id="pscope"></span><input id="pinput" maxlength="120" placeholder="${tr`搜索消息、频道、成员、文件和任务`}" aria-label="${tr`搜索`}" autocomplete="off" spellcheck="false" autofocus><button type="button" class="linkbtn phoneonly" data-close>${tr`取消`}</button></div><div id="presults" role="listbox" aria-label="${tr`结果`}"></div><footer class="pfoot"><span><kbd>↑</kbd><kbd>↓</kbd> ${tr`选择`}</span><span><kbd>Enter</kbd> ${tr`打开`}</span><span><kbd>Esc</kbd> ${tr`关闭`}</span></footer>`,onclose(){open=null}})
 const box=$('#pinput',h.el),out=$('#presults',h.el)
 const show=()=>{
  const q=box.value.trim(),w=q.toLowerCase(),has=s=>String(s||'').toLowerCase().includes(w),sets=[]
  const chan=c=>({row:html`<span class="cmdicon">${icon(meetingOf(c.id)?'meeting':c.parent?'hash':'folder',17)}</span><span class="grow"><b>${pathOf(c.id)}</b><small>${c.archived?tr`已归档 · `:''}${c.topic||''}</small></span>`,go:()=>go('chat/'+c.id)})
  if(!only){
   if(!q){const recent=S.channels.filter(c=>!c.archived&&c.id!==route.id).sort((a,b)=>(S.previews[b.id]?.created||0)-(S.previews[a.id]?.created||0)).slice(0,5);sets.push([tr`最近的频道`,recent.map(chan)])}
   else{
    sets.push([tr`频道`,S.channels.filter(c=>has(pathOf(c.id))||has(c.topic)).slice(0,5).map(chan)])
    sets.push([tr`成员和 AI`,[...people(),...bots()].filter(u=>has(u.name)||has(u.title)).slice(0,5).map(u=>({row:html`${avatar(u,28,{dot:true})}<span class="grow"><b>${u.name}</b><small>${u.kind==='bot'?ownerLine(u)+' · '+seatState(u):u.title||presence(u)}</small></span>`,go:()=>run('who',{id:u.id})}))])
    sets.push([tr`私聊`,ownTopics().filter(t=>has(t.title)).slice(0,5).map(t=>({row:html`<span class="cmdicon">${icon('lock',17)}</span><span class="grow"><b>${t.title}</b><small>${tr`只有你看得到 · ${when(t.updated)}`}</small></span>`,go:()=>go('own/'+t.id)}))])
    sets.push([tr`任务`,S.tasks.filter(t=>has(t.title)||has('#'+t.id)||has(t.detail)).slice(0,5).map(t=>({row:html`<span class="cmdicon">${icon('task',17)}</span><span class="grow"><b>${t.title}</b><small>#${t.id} · ${states[t.status]} · ${pathOf(t.channel)}</small></span>`,go:()=>run('task',{id:t.id})}))])
   }
  }
  if(q)sets.push([tr`文件`,library().filter(f=>(!only||f.channel===only)&&has(f.name)).slice(0,5).map(f=>({row:html`${fileMark(f)}<span class="grow"><b>${f.name}</b><small>${fileNote(f)} · ${pathOf(f.channel)}</small></span>`,go:()=>run(f.url?'openlink':'file',{id:f.id})}))])
  if(q)sets.push([tr`消息`,found.map(m=>({row:html`${avatar(user(m.author),28)}<span class="grow"><b>${user(m.author).name} <small>${pathOf(m.channel)} · ${when(m.created)}</small></b><small class="hit">${wordless(m)?attachment(m).name:cut(m.text,q)}</small></span>`,go:()=>go('chat/'+m.channel+'/m/'+m.id)}))])
  if(!only)sets.push([q?tr`操作`:tr`快捷操作`,commands().filter(c=>!q||has(c[1])).map(([k,t,a])=>({row:html`<span class="cmdicon">${icon(k,17)}</span><span class="grow"><b>${t}</b></span>`,go:()=>run(a,{})}))])
  rows=sets.flatMap(s=>s[1]);i=Math.min(i,Math.max(0,rows.length-1));let n=0
  put($('#pscope',h.el),only?html`<button type="button" class="chipbtn on" id="unscope" title="${tr`改为搜索全部`}">${pathOf(only)}${icon('close',13)}</button>`:none)
  put(out,rows.length?html`${sets.filter(s=>s[1].length).map(([t,list])=>html`<section><h3>${t}</h3>${list.map(r=>html`<button type="button" role="option" class="prow" data-i="${n}" aria-selected="${String(n++===i)}" tabindex="-1">${r.row}</button>`)}</section>`)}`:q?empty('look',tr`没有找到“${q}”`,tr`换个关键词，或去掉频道限制。`):only?html`<p class="hintline center">${tr`输入关键词，只在这个频道里找。`}</p>`:none)
 }
 const lookup=debounce(async()=>{
  const q=box.value.trim(),at=++seq;if(!q){found=[];return show()}
  try{const {messages}=await api('messages?limit=20&q='+encodeURIComponent(q)+(only?'&channel='+only:''));if(at===seq&&open===h){found=messages.reverse();show()}}catch{}
 },180)
 const pick=n=>{const r=rows[n];if(!r)return;h.close();r.go()}
 box.oninput=()=>{i=0;show();lookup()}
 h.el.addEventListener('keydown',e=>{
  if(e.isComposing)return
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(!rows.length)return;$$('.prow',out)[i]?.setAttribute('aria-selected','false');i=(i+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length;const b=$$('.prow',out)[i];b.setAttribute('aria-selected','true');b.scrollIntoView({block:'nearest'})}
  if(e.key==='Enter'){e.preventDefault();pick(i)}
  if(e.key==='Backspace'&&!box.value&&only){only=null;show()}
 })
 h.body.addEventListener('click',e=>{const b=e.target.closest('[data-i]');if(b)return pick(+b.dataset.i);if(e.target.closest('#unscope')){only=null;show();lookup();box.focus()}})
 show();box.focus();ownWarm()?.then(()=>open===h&&box.value&&show())
}
act({search:({channel:c}={})=>openPalette({channel:c}),keys:()=>go('settings/help')})
