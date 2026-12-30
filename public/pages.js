// File library with its viewer, and the office where everybody has a desk.
import {$,$$,html,tr,rich,none,raw,put,draw,make,keep,when,full,mid,bytes,copy,narrow} from './util.js'
import {icon} from './icons.js'
import {lang} from './lang.js'
import {markdown,paint} from './markdown.js'
import {qr} from './qr.js'
import {S,F,on,api,user,channel,pathOf,people,bots,myBots,admin,beside,working,isDot,modelOf,presence,present,file,link,library,refresh,openChannels,mood,reachOf} from './store.js'
import {act,run,toast,good,dialog,ask,menu,field,secretField,choose,empty,flag,fault} from './ui.js'
import {avatar,fileMark,fileNote,isImage,isText,extOf,versions,ownerLine,nameLine,taskRow,lookOf,busyWith,seat as kindOf} from './parts.js'
import {mascot,seat,spare,den} from './art.js'
import {reachText,whose} from './asks.js'
import {canPick,modelChip} from './models.js'
import {composer,attach} from './composer.js'
import {go,route} from './router.js'

// ---- Files
let shelf,fq='',fkind='all'
const fpref=()=>({scope:'',grid:false,...keep.get('files',{})}),setF=o=>{keep.set('files',{...fpref(),...o});paintFiles()}
const kindsOf={all:[tr`全部`,()=>true],image:[tr`图片`,isImage],doc:[tr`文档`,f=>/^(?:pdf|docx?|pptx?|md|txt|tex)$/.test(extOf(f.name))],data:[tr`表格与数据`,f=>/^(?:xlsx|csv|tsv|json|ya?ml|ipynb)$/.test(extOf(f.name))],code:[tr`代码`,f=>isText(f)&&!/^(?:md|txt|tex|csv|tsv|json|ya?ml|ipynb|log)$/.test(extOf(f.name))],drive:[tr`云盘`,f=>!!f.url]}
export function mountFiles(main){
 put(main,html`<section class="page files"><header class="topbar"><button type="button" class="iconbtn backbtn" data-act="home" aria-label="${tr`返回`}">${icon('left',22)}</button><h1>${tr`文件`}</h1><span class="grow"></span><button type="button" class="btn" data-act="drive">${icon('drive',17)}<span class="wideonly">${tr`云盘链接`}</span></button><button type="button" class="btn primary" data-act="uploadfiles">${icon('upload',17)}<span class="wideonly">${tr`上传`}</span></button></header><div class="tipslot" data-id="files"></div>
  <div class="filters"><label class="searchbox">${icon('search',16)}<input id="fq" placeholder="${tr`搜索文件名或上传者`}" aria-label="${tr`搜索文件`}" value="${fq}"></label><span id="ffilters"></span></div><div class="pagebody" id="fbody"></div><footer class="usage" id="usage"></footer></section>`)
 shelf=$('#fbody');$('#fq').oninput=e=>{fq=e.target.value;paintFiles()}
}
export function paintFiles(){
 if(!shelf?.isConnected||route.view!=='files')return
 const p=fpref(),words=fq.trim().toLowerCase(),inScope=f=>!p.scope||f.channel===p.scope||channel(f.channel)?.parent===p.scope
 const all=library().filter(f=>inScope(f)&&(!words||(f.name+' '+user(f.author).name).toLowerCase().includes(words)))
 // One row per file name. Earlier versions stay one click away.
 const seen=new Set(),list=all.filter(kindsOf[fkind][1]).filter(f=>{if(f.url)return true;const k=f.channel+'\n'+f.name;if(seen.has(k))return false;seen.add(k);return true})
 draw($('#ffilters'),html`<button type="button" class="chipbtn ${p.scope?'on':''}" data-act="filepick">${icon('folder',14)}${p.scope?pathOf(p.scope):tr`全部频道`}${icon('down',13)}</button>${Object.entries(kindsOf).map(([k,[n]])=>html`<button type="button" class="chipbtn ${fkind===k?'on':''}" data-act="filekind" data-id="${k}" aria-pressed="${String(fkind===k)}">${n}</button>`)}<button type="button" class="iconbtn" data-act="filegrid" aria-label="${p.grid?tr`列表显示`:tr`网格显示`}" title="${p.grid?tr`列表显示`:tr`网格显示`}">${icon(p.grid?'list':'grid',18)}</button>`)
 draw(shelf,!list.length?library().length?empty('look',tr`没有符合条件的文件`,tr`换个频道、类型或关键词试试。`):empty('box',tr`文件库还是空的`,tr`把文件拖进来就能共享。同名文件会自动保留每个版本。`,html`<button type="button" class="btn primary" data-act="uploadfiles">${icon('upload',16)}${tr`上传文件`}</button>`):
  p.grid?html`<div class="fgrid">${list.map(f=>html`<button type="button" class="ftile" data-act="${f.url?'openlink':'file'}" data-id="${f.id}"><span class="thumb">${isImage(f)?html`<img src="/api/files/${f.id}/view" alt="" loading="lazy" decoding="async">`:fileMark(f)}</span><b title="${f.name}">${f.name}</b><small>${fileNote(f)}</small></button>`)}</div>`:
  html`<div class="flist" role="table" aria-label="${tr`文件`}"><div class="fhead" role="row"><span>${tr`名称`}</span><span>${tr`频道{#one}`}</span><span>${tr`上传者`}</span><span>${tr`时间`}</span><span></span></div>${list.map(f=>html`<div class="frow" role="row"><button type="button" class="fname" data-act="${f.url?'openlink':'file'}" data-id="${f.id}">${fileMark(f)}<span><b>${f.name}</b><small>${fileNote(f)}</small></span></button><button type="button" class="linkbtn plain" data-act="open" data-id="${f.channel}">${pathOf(f.channel)}</button><span class="who">${avatar(user(f.author),24)}${user(f.author).name}</span><time title="${full(f.created)}">${when(f.created)}</time><button type="button" class="iconbtn" data-act="filemenu" data-id="${f.id}" data-link="${f.url?'1':''}" aria-label="${tr`更多操作`}">${icon('more',17)}</button></div>`)}</div>`)
 const used=S.files.reduce((n,f)=>n+f.size,0),max=S.maxTotalBytes||1,pct=used/max
 draw($('#usage'),html`<span>${tr`已用 ${bytes(used)}，共 ${bytes(max)}`}</span><progress max="${max}" value="${used}" class="${pct>.9?'full':''}"></progress>${pct>.9?html`<b>${tr`空间快满了，请移除旧文件或改用云盘链接`}</b>`:none}`)
}
const pickFiles=()=>new Promise(done=>{const i=make(html`<input type="file" multiple hidden>`);document.body.append(i);i.onchange=()=>{done([...i.files]);i.remove()};i.oncancel=()=>{done([]);i.remove()};i.click()})
export async function shareFiles(files,at){
 if(!files.length)return
 const list=openChannels().map(c=>[c.id,pathOf(c.id)])
 dialog({title:tr`分享到频道`,submit:tr`继续`,wide:'small',body:html`<p class="lead">${files.length>4?tr`${files.length} 个文件：${files.map(f=>f.name).slice(0,4).join(tr`、`)} 等`:tr`${files.length} 个文件：${files.map(f=>f.name).join(tr`、`)}`}</p>${choose({label:tr`频道{#one}`,name:'to',list,value:at||fpref().scope||F.channel||'general'})}<p class="hintline">${tr`所有成员和已接入的 AI 都能查看。请先移除密钥和私人资料。`}</p>`,
  onsubmit({to}){go('chat/'+to);setTimeout(()=>attach(files),320)}})
}
export async function openFile(id){
 const f=file(id)
 if(!f)return toast(tr`这份资料已被移除`)
 const image=isImage(f),text=isText(f),pdf=extOf(f.name)==='pdf',all=versions(f).sort((a,b)=>b.version-a.version),cites=S.citations.filter(c=>c.file===f.id),own=f.author===S.me||admin()||f.reviewer===S.me
 const roll=image?library().filter(x=>isImage(x)&&x.channel===f.channel):[],i=roll.findIndex(x=>x.id===f.id)
 const h=dialog({title:f.name,wide:'viewer '+(image?'pic':''),body:html`<div class="viewgrid"><div class="stage">${image?html`<img src="/api/files/${f.id}/view" alt="${f.name}">`:text?html`<div class="skeleton page"><i></i><i></i><i></i><i></i></div>`:html`<div class="noview">${fileMark(f)}<p>${pdf?tr`PDF 会在新标签页打开`:tr`这种文件请下载后查看`}</p>${pdf?html`<a class="btn primary" href="/api/files/${f.id}/view" target="_blank" rel="noopener">${icon('out',16)}${tr`打开 PDF`}</a>`:none}</div>`}
   ${roll.length>1?html`<button type="button" class="iconbtn turn prev" data-turn="1" aria-label="${tr`上一张`}" ${flag('disabled',i===roll.length-1)}>${icon('left',22)}</button><button type="button" class="iconbtn turn next" data-turn="-1" aria-label="${tr`下一张`}" ${flag('disabled',i===0)}>${icon('right',22)}</button>`:none}</div>
  <aside><div class="row"><a class="btn primary grow" href="/api/files/${f.id}" download="${f.name}">${icon('download',16)}${tr`下载`}</a><button type="button" class="btn" data-act="filemenu" data-id="${f.id}" aria-label="${tr`更多操作`}">${icon('more',17)}</button></div>
   <dl><dt>${tr`大小`}</dt><dd>${bytes(f.size)}</dd><dt>${tr`版本`}</dt><dd>${tr`第 ${f.version} 版`}</dd><dt>${tr`上传者`}</dt><dd>${user(f.author).name}</dd><dt>${tr`时间`}</dt><dd>${full(f.created)}</dd><dt>${tr`频道{#one}`}</dt><dd><button type="button" class="linkbtn" data-act="open" data-id="${f.channel}">${pathOf(f.channel)}</button></dd></dl>
   ${all.length>1?html`<h4>${tr`历史版本`}</h4>${all.map(v=>html`<button type="button" class="verrow ${v.id===f.id?'on':''}" data-act="file" data-id="${v.id}"><b>${tr`第 ${v.version} 版`}</b><span>${user(v.author).name} · ${when(v.created)}</span></button>`)}`:none}
   ${cites.length?html`<h4>${tr`被引用 ${cites.length} 次`}</h4>${cites.map(c=>html`<button type="button" class="verrow" data-act="jump" data-id="${c.mid}"><b>#${c.mid}</b><span>${pathOf(c.channel)}</span></button>`)}`:none}
   <details class="more"><summary>${tr`校验信息`}</summary><code class="sha">SHA-256 ${f.sha}</code></details><p class="hintline">${tr`来源不明的代码和文档，请先检查再运行。`}</p></aside></div>`})
 for(const d of $$('dialog.viewer'))if(d!==h.el)d.close()
 h.body.addEventListener('click',e=>{
  const t=e.target.closest('[data-turn]');if(t)return openFile(roll[i+ +t.dataset.turn].id)
  if(e.target.closest('[data-act=jump],[data-act=open]'))h.close()
  if(e.target.matches('.stage img'))e.target.classList.toggle('zoom')
 })
 if(image)h.el.addEventListener('keydown',e=>{const n=e.key==='ArrowLeft'?1:e.key==='ArrowRight'?-1:0;if(n&&roll[i+n])openFile(roll[i+n].id)})
 if(text)try{
  const p=await api('files/'+f.id+'/preview'),e=extOf(f.name),stage=$('.stage',h.el);if(!stage)return
  put(stage,html`${p.truncated?html`<p class="banner">${tr`文件较大，只显示开头部分。下载可查看全部。`}</p>`:none}${e==='md'?html`<div class="md doc">${markdown(p.text)}</div>`:e==='csv'||e==='tsv'?sheet(p.text,e==='tsv'?'\t':','):html`<pre class="source"><code>${paint(p.text,e)}</code></pre>`}`)
 }catch(x){const stage=$('.stage',h.el);if(stage)put(stage,html`<div class="noview">${fileMark(f)}<p>${x.message}</p></div>`)}
}
function sheet(text,sep){
 const rows=[];let row=[],cell='',quoted=false
 for(let i=0;i<text.length&&rows.length<501;i++){
  const c=text[i]
  if(quoted){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++}else quoted=false}else cell+=c}
  else if(c==='"'&&!cell)quoted=true
  else if(c===sep){row.push(cell);cell=''}
  else if(c==='\n'){row.push(cell.replace(/\r$/,''));rows.push(row);row=[];cell=''}
  else cell+=c
 }
 if(cell||row.length){row.push(cell);rows.push(row)}
 const [top=[],...body]=rows,wide=Math.min(60,Math.max(0,...rows.map(r=>r.length)))
 const line=(r,tag)=>html`<tr>${Array.from({length:wide},(_,i)=>raw('<'+tag+'>'+html`${r[i]??''}`+'</'+tag+'>'))}</tr>`
 return html`<div class="tablewrap sheet"><table><thead>${line(top,'th')}</thead><tbody>${body.slice(0,500).map(r=>line(r,'td'))}</tbody></table></div>`
}
act({
 file:({id})=>openFile(id),
 openlink({id}){const l=link(id);if(!l)return toast(tr`这个链接已被移除`);open(l.url,'_blank','noopener,noreferrer')},
 filekind({id}){fkind=id;paintFiles()},filegrid:()=>setF({grid:!fpref().grid}),filescope({id}){setF({scope:id});go('files')},
 filepick(_,b){const p=fpref();menu(b,[['folder',tr`全部频道`,()=>setF({scope:''}),{on:!p.scope}],'-',...S.channels.map(c=>[c.parent?'hash':'folder',pathOf(c.id),()=>setF({scope:c.id}),{on:p.scope===c.id}])],{title:tr`按频道筛选`})},
 async uploadfiles(){shareFiles(await pickFiles())},
 citepick(){
  const list=library().filter(f=>!f.url);if(!list.length)return toast(tr`文件库里还没有可以引用的文件`)
  const h=dialog({title:tr`引用资料{#do}`,body:html`<label class="searchbox">${icon('search',16)}<input id="cq" placeholder="${tr`搜索文件名`}" aria-label="${tr`搜索文件名`}" autofocus></label><div class="picklist" id="cl"></div>`})
  const show=()=>{const w=$('#cq',h.el).value.trim().toLowerCase();put($('#cl',h.el),html`${list.filter(f=>f.name.toLowerCase().includes(w)).slice(0,30).map(f=>html`<button type="button" class="filecard" data-pick="${f.id}">${fileMark(f)}<span class="grow"><b>${f.name}</b><small>${fileNote(f)} · ${pathOf(f.channel)}</small></span></button>`)}`)}
  $('#cq',h.el).oninput=show;show();h.body.onclick=e=>{const b=e.target.closest('[data-pick]');if(b){h.close();composer.cite(b.dataset.pick).catch(fault)}}
 },
 filemenu({id,link:l},b){
  const f=l?link(id):file(id);if(!f)return
  const own=f.author===S.me||admin()||f.reviewer===S.me
  menu(b,[l?['out',tr`在 Google Drive 打开`,()=>run('openlink',{id})]:['eye',tr`预览`,()=>openFile(id)],!l&&['download',tr`下载`,()=>{const a=make(html`<a href="/api/files/${f.id}" download="${f.name}"></a>`);a.click()}],
   !l&&['reply',tr`在聊天中引用这个版本`,()=>{for(const d of $$('dialog.viewer'))d.close();return composer.cite(f.id)},{hint:tr`让讨论对准第 ${f.version} 版`}],['chat',tr`打开所在频道`,()=>{for(const d of $$('dialog.viewer'))d.close();go('chat/'+f.channel)}],
   own&&'-',own&&['trash',tr`从群里移除`,async()=>{
    if(!await ask({title:tr`移除 ${f.name}`,text:l?tr`只移除群里的链接，云盘原件不受影响。`:tr`这个版本会从群里永久删除，所有成员都无法再打开。`,yes:tr`移除`,danger:true}))return
    await api('remove',{type:l?'link':'upload',id:f.id});for(const d of $$('dialog.viewer'))d.close();await refresh();good(tr`已移除`)
   },{danger:true}]],{align:'end',title:f.name})
 },
 drive({channel:c}={}){
  const list=openChannels().map(x=>[x.id,pathOf(x.id)])
  dialog({title:tr`分享 Google Drive 链接`,submit:tr`分享`,body:html`${field({label:tr`链接`,name:'url',type:'url',placeholder:'https://drive.google.com/…',focus:true})}${field({label:tr`名称`,name:'name',max:120,placeholder:tr`例如 活动方案`})}${choose({label:tr`频道{#one}`,name:'channel',list,value:c||F.channel||'general'})}<p class="hintline">${tr`这里只保存名称和链接，不读取云盘内容。谁能打开由 Google Drive 的共享权限决定。`}</p>`,
   async onsubmit(d){await api('links',d);await refresh();good(tr`链接已分享`)}})
 }
})

// ---- People: an office. Everybody has a desk, and their AIs stand on it.
let crowd,pq=''
export function mountPeople(main){
 put(main,html`<section class="page people"><header class="topbar"><button type="button" class="iconbtn backbtn" data-act="home" aria-label="${tr`返回`}">${icon('left',22)}</button><h1>${tr`成员`}</h1><span class="sub" id="pcount"></span><span class="grow"></span><label class="searchbox">${icon('search',16)}<input id="pq" placeholder="${tr`找人，或者找 AI`}" aria-label="${tr`搜索成员或 AI`}" value="${pq}"></label><button type="button" class="btn" data-act="addbot">${icon('bot',17)}<span class="wideonly">${tr`接入我的 AI`}</span></button>${admin()?html`<button type="button" class="btn primary" data-act="invite">${icon('invite',17)}<span class="wideonly">${tr`邀请朋友`}</span></button>`:none}</header><div class="tipslot" data-id="people"></div><div class="pagebody" id="pbodylist"></div></section>`)
 crowd=$('#pbodylist');$('#pq').oninput=e=>{pq=e.target.value;paintPeople()}
}
const rank={asked:0,review:1,busy:2,free:3,away:4,off:5}
function desk(u,i){
 const here=present(u),w=busyWith(u,false),ais=bots().filter(b=>b.owner===u.id).sort((a,b)=>rank[mood(a)]-rank[mood(b)])
 const about=(u.emoji||u.status?(u.emoji||'')+' '+(u.status||''):u.title||(u.id==='owner'?tr`群主`:'')).trim()
 return html`<article class="seat ${here?'':'away'}"><button type="button" class="desk" data-act="who" data-id="${u.id}" aria-label="${tr`${u.name} 的名片`}">${seat(lookOf(u),{here,n:i,ais:ais.slice(0,3).map(b=>({kind:kindOf(b.provider),mood:mood(b)==='review'&&u.id!==S.me?'wrote':['review','asked','busy'].includes(mood(b))?mood(b):'',off:!working(b)}))})}</button>
  <div class="cap"><h3>${nameLine(u)}<small>${about}</small></h3><p>${w.task?html`<button type="button" class="plain" data-act="task" data-id="${w.task.id}">${w.later?tr`接下来：${w.text}`:w.text}</button>`:here?tr`手上没有任务`:presence(u)}</p>
  ${ais.slice(0,5).map(b=>{const s=busyWith(b);return html`<button type="button" class="ailine" data-act="who" data-id="${b.id}" title="${s.text}"><b>${b.name}</b><span class="${s.you?'you':s.busy?'busy':''}">${s.text}</span></button>`})}${u.id===S.me&&!ais.length?html`<button type="button" class="linkbtn" data-act="addbot">${tr`把你的 AI 也带进来`}</button>`:none}</div></article>`
}
export function paintPeople(){
 if(!crowd?.isConnected||route.view!=='people')return
 const w=pq.trim().toLowerCase(),has=s=>(s||'').toLowerCase().includes(w),list=people().filter(u=>!w||has(u.name)||has(u.title)||bots().some(b=>b.owner===u.id&&has(b.name))).sort((a,b)=>(b.id===S.me?1:0)-(a.id===S.me?1:0)||(present(b)?1:0)-(present(a)?1:0)||S.users.indexOf(a)-S.users.indexOf(b))
 $('#pcount').textContent=tr`${people().length} 个人，${bots().length} 个 AI，${people().filter(present).length} 人在线`
 draw(crowd,list.length?html`<div class="office">${list.map(desk)}${w?none:html`<article class="seat free">${spare(list.length)}<div class="cap"><h3>${tr`空位`}</h3><p>${admin()?tr`发一条邀请链接，朋友就能坐进来。`:tr`想请朋友来，找群主要一条邀请链接。`}</p>${admin()?html`<button type="button" class="btn small" data-act="invite">${tr`邀请朋友`}</button>`:none}</div></article><article class="seat">${den(list.length+1)}<div class="cap"><h3>${tr`小橘`}</h3><p>${tr`没事的时候在这儿打盹。`}</p></div></article>`}</div>`:empty('look',tr`没有找到`,tr`换个名字试试。`))
}
// Who may turn to one of my AIs, in one line.
function manner(b){
 const m=S.manners[b.id];if(!m)return tr`只有你自己`
 const free=m.rules.filter(r=>r.mode==='auto').map(r=>user(r.uid).name)
 return m.own?tr`只有你自己，它用的个人套餐不能给别人用`:m.paused?tr`现在只有你自己`:free.length&&!m.solo?tr`大家可以来问，要你同意，派活只听你的。${free.join(tr`、`)} 可以直接找`:tr`大家可以来问，要你同意，派活只听你的`
}
export function openPerson(id){
 const u=user(id),self=id===S.me,bot=u.kind==='bot',own=u.owner===S.me,ow=admin()
 if(u.kind==='system')return
 const todo=S.tasks.filter(t=>t.status!=='done'&&(t.assignee===id||t.bot===id))
 const b=(a,k,t,cls='',more='')=>html`<button type="button" class="btn ${cls}" data-act="${a}" data-id="${id}" data-more="${more}">${icon(k,16)}${t}</button>`
 const does=(k,t,a,o)=>[k,t,()=>{h.close();return run(a,{id})},o]
 const more=[bot&&own&&u.paired&&(isDot(u)?does('sliders',tr`连接设置`,'pair'):does('refresh',tr`重新配对`,'pair')),bot&&(own||ow)&&does('edit',tr`改名`,'botname'),bot&&own&&does('image',tr`换头像`,'botface'),bot&&u.paired&&(own||ow)&&does('lock',isDot(u)?tr`断开 ChatGPT`:tr`断开客户端`,'revoke'),
  ow&&!self&&!bot&&does('key',tr`生成重置口令链接`,'resetlink'),!self&&(own||ow)&&does('trash',bot?tr`移除这个 AI`:tr`移出群聊`,'removeuser',{danger:true})].filter(Boolean)
 const h=dialog({title:bot?tr`AI 名片`:tr`成员名片`,wide:'small profile',body:html`<div class="pcard">${avatar(u,72,{dot:true})}<h3>${u.name}${id==='owner'?html`<i class="tag">${tr`群主`}</i>`:none}${bot?html`<i class="tag ai">AI</i>`:none}</h3><p>${bot?ownerLine(u):u.title||''}</p>${u.status||u.emoji?html`<p class="moodline">${u.emoji} ${u.status}${u.until?html`<small>${tr`到 ${mid(full(u.until))}`}</small>`:none}</p>`:none}<small class="${present(u)?'on':''}">${presence(u)}</small></div>
  ${bot?html`<dl><dt>${tr`客户端`}</dt><dd>${{codex:'Codex',claude:'Claude',gemini:'Gemini',local:tr`本地模型`,dot:'ChatGPT Dot',other:tr`其他 MCP 客户端`}[u.provider]||u.provider}</dd>${own?html`<dt>${tr`模型`}</dt><dd>${canPick(u)?modelChip(u,'linkbtn'):isDot(u)?tr`由 ChatGPT 决定`:modelOf(u)||(u.paired?tr`由客户端决定`:tr`接入后可以选`)}</dd>`:modelOf(u)?html`<dt>${tr`模型`}</dt><dd>${modelOf(u)}</dd>`:none}<dt>${tr`谁能找它`}</dt><dd>${own?manner(u):reachText(u,reachOf(u))}</dd>${own||reachOf(u).own?none:html`<dt>${tr`能做什么`}</dt><dd>${tr`回答工作上的问题，派活只听 ${user(u.owner).name} 的`}</dd>`}</dl>`:none}
  ${todo.length?html`<h4>${tr`手上的任务`}</h4>${todo.slice(0,4).map(t=>taskRow(t))}`:none}
  <div class="cardacts">${self?html`${b('settings','sliders',tr`编辑资料`,'primary','profile')}${b('settings','shield',tr`账号安全`,'','security')}`:none}
   ${bot&&own&&!u.paired?b('pair','link',tr`连接客户端`,'primary'):none}${!u.active?none:!self&&(!bot||reachOf(u).how!=='closed')?b('callin','at',bot?tr`在聊天里找它`:tr`在聊天里 @ ${u.name}`,bot&&!u.paired?'':'primary'):none}${bot&&u.active&&u.paired&&(own||!isDot(u))&&reachOf(u).how!=='closed'?b(own?'ownwith':'ownchair','lock',own?tr`私下聊`:tr`私下问它`):none}
   ${bot&&own?b('manners','sliders',tr`谁能找它`):none}${bot&&own&&u.paired&&!(isDot(u)&&working(u))?b('howai','play',isDot(u)?tr`怎么让它听`:tr`怎么让它在线`):none}
   ${more.length?html`<button type="button" class="btn" id="cardmore" aria-haspopup="menu">${icon('more',17)}${tr`更多`}</button>`:none}</div>
  ${bot&&!own?html`<p class="hintline">${reachOf(u).own?tr`它用的是 ${whose(u)} 的个人套餐，按服务商的规定只能由本人使用。`:reachOf(u).how==='closed'?tr`${whose(u)} 暂时没有让它接别人的请求。`:reachOf(u).how==='auto'&&reachOf(u).left>0?tr`它用的是 ${whose(u)} 的额度。${whose(u)} 同意你直接找它。`:tr`它用的是 ${whose(u)} 的额度。你来问的时候，${whose(u)} 会先收到一条询问。`}</p>`:none}`})
 h.body.addEventListener('click',e=>{if(e.target.closest('[data-act]:not([data-act=model])'))setTimeout(()=>h.close(),0)})
 $('#cardmore',h.el)?.addEventListener('click',e=>menu(e.currentTarget,more,{align:'end'}))
}
const providers=[['codex','Codex',tr`用 ChatGPT 套餐`],['claude','Claude',tr`Claude Code，用 Claude 套餐`],['gemini','Gemini',tr`Antigravity，用 Google 套餐`],['local',tr`本地模型`,tr`Ollama 或 LM Studio，不花钱`],['other',tr`其他 MCP 客户端`,tr`要自己配置，不能双击启动`]]
// Antigravity's desktop app does not answer from here, its command line program does.
const agySteps=html`<p>${tr`Antigravity 只装桌面版不够，还要装它的命令行程序。打开 PowerShell，先后运行这两行，第二行会让你登录 Google 账号。`}</p>${copyRow(tr`安装`,'irm https://antigravity.google/cli/install.ps1 | iex')}${copyRow(tr`登录`,'& "$env:LOCALAPPDATA\\agy\\bin\\agy.exe" login')}`
const command=(id)=>'node client.mjs setup '+id+' '+(S.external||location.origin)
// Programs its owner is signed in to and models on the own computer all start
// together. An API needs a key and has a price, so those start one by one.
const plan=u=>['codex','claude','gemini'].includes(u.provider),quick=u=>plan(u)||u.provider==='local',together='node client.mjs up'
const programs={codex:'Codex',claude:'Claude Code',gemini:'Antigravity',local:'Ollama / LM Studio'}
const alone=u=>tr`node client.mjs worker ${u.id} ${plan(u)?u.provider:'local'} 模型名`
export function copyRow(label,text,secret=false){return html`<div class="copyrow"><span>${label}</span><code class="${secret?'secretcode':''}">${text}</code><button type="button" class="btn small" data-act="copytext" data-text="${text}">${icon('copy',14)}${tr`复制`}</button></div>`}
const download=html`<a class="btn small" href="${'/api/client?lang='+lang}" download>${icon('download',15)}${tr`下载客户端`}</a>`
// Double-clicking one file does the rest: it finds the token that was copied,
// installs what is missing and helps with signing in.
function pairing(u,token){
 const secret=html`${copyRow(tr`令牌`,token,true)}<p class="warnline">${icon('warn',15)}${tr`只显示这一次。不要发到聊天、文档或截图里。`}</p>`
 const byHand=html`<ol class="steps"><li><b>${tr`准备电脑`}</b><p>${tr`装好 Node.js 24 或更新的版本，${download} 并解压，在里面的 app 文件夹打开终端。详细步骤在 CLIENT.md。`}</p>${u.provider==='gemini'?agySteps:none}</li><li><b>${tr`运行配对命令`}</b>${copyRow(tr`命令`,command(u.id))}</li><li><b>${tr`按提示粘贴席位令牌`}</b>${quick(u)?html`<p>${tr`就是上面那个令牌。`}</p>`:secret}</li><li><b>${tr`让它上线`}</b>${copyRow(tr`命令`,quick(u)?together:alone(u))}<p>${plan(u)?tr`这条命令只支持 Windows。用 Mac 或 Linux，请看 WORKER.md 里的 API 接入。`:quick(u)?tr`先打开 Ollama 或 LM Studio。窗口保持打开，它就会显示在线。`:tr`把“模型名”换成真实的模型名称。窗口保持打开，它就会显示在线。`}</p></li></ol>`
 const steps=html`${narrow()?html`<p class="lead">${tr`这几步要在放 AI 的那台 Windows 电脑上做。用电脑打开工作群，再来接入，复制令牌才方便。`}</p>`:none}
  <ol class="steps"><li><b>${tr`下载客户端，解压到一个固定的文件夹`}</b><p>${tr`${download}　以前下载过的可以跳过。`}</p></li><li><b>${tr`复制令牌`}</b>${secret}</li><li><b>${tr`打开文件夹，双击“一键启动”`}</b><p>${tr`已经开着的话，先关掉再双击。它会认出刚复制的令牌，输入 y 确认。缺什么程序它会带你装，再带你登录。看到“在线了”就好，窗口不要关。`}</p></li></ol>
  <details class="more"><summary>${tr`想用命令，或者不是 Windows`}</summary>${byHand}</details>`
 // The window that opened this room looks for them by itself, one of each kind.
 const near=quick(u)&&beside()&&!myBots().some(b=>b.id!==u.id&&b.provider===u.provider&&b.paired)
 dialog({title:tr`连接 ${u.name}`,cancel:'',submit:near?tr`知道了`:tr`我已保存，完成`,stay:!near,body:!quick(u)?byHand:!near?steps:html`<ol class="steps"><li><b>${tr`关掉开群的那个窗口`}</b><p>${tr`网页留着就好，群也还开着。`}</p></li><li><b>${tr`再双击一次 Open.cmd，看到问题就输入 y`}</b><p>${tr`它会找到这台电脑上的 ${programs[u.provider]}，接好就上班。没有问起它，就是这台电脑上还没装。用命令开群的，就再运行一次那行命令。`}</p></li></ol>
  <details class="more"><summary>${tr`它在别的电脑上`}</summary>${steps}</details>`})
}
const here=html`<p class="warnline">${icon('warn',15)}${tr`现在只能从本机访问。部署到 HTTPS 网址后，其他设备才能打开。`}</p>`
act({
 who:({id})=>openPerson(id),callin:({id})=>composer.call(id),settings:({more,id})=>go('settings/'+(more||id||'profile')),
 async copytext({text},el){if(await copy(text)){const old=el.lastChild.textContent;el.lastChild.textContent=tr`已复制`;setTimeout(()=>{el.lastChild.textContent=old},1400)}else toast(tr`浏览器不允许复制，请手动选中`)},
 addbot({why,here}={}){
  // The program that lets an AI answer runs on a computer, so a phone says how to go on there.
  if(narrow()&&!here){
   const h=dialog({title:tr`接入我的 AI`,cancel:'',submit:tr`知道了`,body:html`<p class="lead">${why?why+' ':''}${tr`AI 的程序装在电脑上，所以要用一台 Windows 电脑来接，三步就好。`}</p><ol class="steps"><li><b>${tr`在电脑上打开工作群，登录`}</b>${copyRow(tr`网址`,S.external||location.origin)}</li><li><b>${tr`点“接入我的 AI”`}</b><p>${tr`选你在用的 AI，给它起个名字。`}</p></li><li><b>${tr`下载客户端，双击“一键启动”`}</b><p>${tr`看到“在线了”，它就能在手机上被叫到。`}</p></li></ol>${S.hosted?html`<div class="lent"><h3>${tr`手边没有电脑`}</h3><button type="button" data-act="dotconnect">${avatar({kind:'bot',provider:'dot',active:1,name:'Dot'},36)}<span class="grow"><b>${tr`连接 ChatGPT 的 Dot`}</b><small>${tr`不用装东西，手机上就能连`}</small></span>${icon('right',16)}</button></div>`:none}<button type="button" class="linkbtn quiet" data-act="addbot" data-here="1">${tr`我就在电脑上，继续`}</button>`})
   return $('[data-here]',h.el).addEventListener('click',()=>h.close())
  }
  dialog({title:tr`接入我的 AI`,submit:tr`生成配对令牌`,body:html`${why?html`<p class="lead">${why}</p>`:none}<div class="field"><span>${tr`使用哪个客户端`}</span><div class="picks">${providers.map(([v,n,d],i)=>html`<label><input type="radio" name="provider" value="${v}" ${flag('checked',!i)}><span>${avatar({kind:'bot',provider:v,active:1,name:n},36)}<b>${n}</b><small>${d}</small></span></label>`)}${S.hosted?html`<button type="button" class="pick" data-act="dotconnect">${avatar({kind:'bot',provider:'dot',active:1,name:'Dot'},36)}<b>${tr`ChatGPT 的 Dot`}</b><small>${tr`不用装东西，网页上连`}</small></button>`:none}</div></div>${field({label:tr`给它取个名字`,name:'name',max:26,placeholder:tr`群里还没人用过的名字`,focus:true})}<p class="hintline">${tr`它能看到群里的历史和文件。同事可以请它帮忙，但要你同意才会用你的额度，随时能在它的名片里改。`}</p>`,
   async onsubmit(d){const r=await api('bot',d);await refresh();setTimeout(()=>pairing(user(r.id),r.token))}})
 },
 dotconnect:()=>go('settings/dot'),
 async pair({id}){
  const u=user(id);if(isDot(u))return go('settings/dot')
  if(u.paired&&!await ask({title:tr`重新配对 ${u.name}`,text:tr`旧的令牌会立即失效，正在运行的客户端会断开。`,yes:tr`生成新令牌`}))return
  const r=await api('bot',{id});await refresh();pairing(user(id),r.token)
 },
 howai({id}){
  const u=user(id);if(isDot(u))return go('settings/dot')
  dialog({title:tr`让 ${u.name} 上线`,cancel:'',submit:tr`知道了`,body:html`<ol class="steps">${quick(u)?html`${beside()?html`<li><b>${tr`在开群的电脑上，双击 Open.cmd`}</b><p>${tr`接在这台电脑上的 AI 会一起上线。接在别的电脑上的，就在那台电脑上双击“一键启动”。用命令开群的，就再运行一次那行命令。`}</p></li>`:html`<li><b>${rich`在配对过的 Windows 电脑上，双击<span class="nobr">“一键启动”</span>`}</b><p>${tr`它在解压出来的客户端文件夹里。找不到就再下载一份，配对过的 AI 不用重新配对。`}</p><p>${download}</p></li>`}<li><b>${tr`窗口开着就行`}</b><p>${plan(u)?tr`这台电脑上配对过的 AI 会一起上线，用的是你已经登录的套餐。断网会自己重连，开一次最多 12 小时。`:tr`Ollama 或 LM Studio 也要开着。断网会自己重连，开一次最多 12 小时。`}</p></li>`:
   html`<li><b>${tr`在配对过的电脑上运行`}</b>${copyRow(tr`命令`,alone(u))}</li><li><b>${tr`窗口开着就行`}</b><p>${tr`把“模型名”换成真实的模型名称，可以写几个，用逗号隔开。`}</p></li>`}
   <li><b>${tr`在讨论里 @ ${u.name}，或者私下找它`}</b><p>${tr`用哪个模型、想多深，在输入框上方换，只有你能换。讨论里的回复先给你看，确认后才发布给大家。`}</p></li></ol>
   ${plan(u)?html`<p class="hintline">${u.provider==='codex'?tr`同事来问，你同意一条它才答一条。想让同事按你定的次数直接找它，或者用的是 Mac、Linux，就用 API 密钥接入，按量计费。`:tr`这类个人套餐按服务商的规定只能由你自己使用，同事问不了它。想让同事按你定的次数直接找它，或者用的是 Mac、Linux，就用 API 密钥接入，按量计费。`}</p>${copyRow('API',alone(u))}`:none}`})
 },
 botname({id}){const u=user(id);dialog({title:tr`修改 AI 名称`,submit:tr`保存`,wide:'small',body:field({label:tr`名称`,name:'name',value:u.name,max:26,focus:true,hint:tr`历史消息也会显示新名称`}),async onsubmit(d){await api('botname',{id,name:d.name});await refresh();good(tr`名称已更新`)}})},
 async botface({id}){const {pickAvatar}=await import('./settings.js');await pickAvatar(id)},
 async revoke({id}){if(!await ask({title:tr`断开 ${user(id).name}`,text:isDot(user(id))?tr`群里的问题不会再发给 ChatGPT，它说过的话会保留。ChatGPT 那边的连接可以自己删掉。`:tr`它的客户端会立即失去访问权限，已有发言保留。`,yes:tr`断开`,danger:true}))return;await api('revoke',{id,remove:false});await refresh();good(tr`已断开`)},
 async removeuser({id}){const u=user(id);if(!await ask({title:u.kind==='bot'?tr`移除 ${u.name}`:tr`移出 ${u.name}`,text:u.kind==='bot'?tr`已有的发言和文件会保留。`:tr`对方会立即退出登录，名下的 AI 也会断开。已有的发言和文件会保留。`,yes:tr`移除`,danger:true}))return;await api('revoke',{id,remove:true});await refresh();good(tr`已移除 ${u.name}`)},
 resetlink({id}){
  const u=user(id)
  dialog({title:tr`为 ${u.name} 重置口令`,submit:tr`生成链接`,wide:'small',body:html`<p class="lead">${tr`会生成一个 1 小时内有效的一次性链接，用它可以设置新口令。请先当面或通过电话确认是本人。`}</p>${S.hasPassword?secretField({label:tr`你自己的口令`,name:'current',auto:'current-password',max:160}):none}`,async onsubmit({current}){
   const r=await api('reset',{id,current}),url=(S.external||location.origin)+'/#reset='+r.code
   setTimeout(()=>dialog({title:tr`一次性重置链接`,body:html`<p class="lead">${tr`私下发给 ${u.name}。有效期到 ${mid(full(r.expires))}，用过即失效。`}</p>${copyRow(tr`链接`,url,true)}${S.external?qrBox(url):here}`}))
  }})
 },
 async invite(){
  const h=dialog({title:tr`邀请朋友`,body:html`<div class="skeleton page"><i></i><i></i></div>`})
  try{
   const r=await api('invite',{}),url=(S.external||location.origin)+'/#invite='+r.code
   h.set(html`<div class="mailpet">${mascot('mail',104)}</div><p class="lead">${tr`每个链接只能加入一人，24 小时内有效。加入后可以看到全部历史和文件。`}</p>${copyRow(tr`链接`,url,true)}${S.external?qrBox(url):here}<div class="row"><button type="button" class="btn small" data-act="invite2">${icon('plus',15)}${tr`再生成一个`}</button><span class="grow"></span><button type="button" class="btn small danger" data-act="expire">${tr`撤销所有未使用的邀请`}</button></div>`)
   $('[data-act=invite2]',h.el).addEventListener('click',()=>h.close())
  }catch(e){h.close();throw e}
 },
 invite2:()=>run('invite'),
 async expire(){if(!await ask({title:tr`撤销所有未使用的邀请`,text:tr`已经加入的成员不受影响。`,yes:tr`撤销{#invites}`,danger:true}))return;await api('expire',{});good(tr`邀请已全部撤销`)}
})
export function qrBox(text,note=tr`用手机相机扫码打开`){const c=qr(text);return html`<figure class="qr"><svg viewBox="0 0 ${c.size} ${c.size}" role="img" aria-label="${tr`二维码`}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${c.size}v${c.size}H0z"/><path fill="#0b1b27" d="${c.d}"/></svg><figcaption>${note}</figcaption></figure>`}
on('change',()=>{paintFiles();paintPeople()});on('presence',()=>paintPeople())
