// The trial page. It shows the real pages of ../public with the small room of room.js
// behind them. What they would ask a server is answered in here, so nothing leaves
// the browser and nothing is kept.
import {lang,languages,speaker} from '../public/lang.js'
import {makeAnswers} from '../answers.mjs'
import {openRoom} from './room.js'

const home='https://github.com/Thomas992001/ai-office',me='owner'
const [week,...books]=(await Promise.all(lang==='zh'?[import('./week.zh.js')]:[import('./week.en.js'),import('../server.en.mjs'),import('../demo.en.mjs'),import('./en.js')])).map(m=>m.default)
const speak=speaker(Object.assign({},...books)),tr=(t,...v)=>speak(t,v).join('')
const answers=makeAnswers(tr),room=openRoom({week,tr,answers})

// ---- What a page uses to reach its server
const stand=(on,name,value)=>Object.defineProperty(on,name,{value,configurable:true,writable:true})
const asked=path=>new URLSearchParams(path.split('?')[1])
stand(window,'fetch',async(url,{body}={})=>{
 const path=String(url).replace('/api/','')
 if(body instanceof Blob){room.setFace(asked(path).get('id')||me,URL.createObjectURL(body));return {ok:true,status:200,json:async()=>({ok:true})}}
 const {status,data}=await room.ask(path,body&&JSON.parse(body)),text=JSON.stringify(data)
 return {ok:status===200,status,json:async()=>JSON.parse(text)}
})
stand(window,'EventSource',class{
 readyState=1;ears={}
 constructor(){this.off=room.listen((name,data)=>name==='message'?this.onmessage?.():this.ears[name]?.({data:JSON.stringify(data)}));setTimeout(()=>this.onopen?.())}
 addEventListener(name,fn){this.ears[name]=fn}
 close(){this.readyState=2;this.off()}
})
stand(window,'XMLHttpRequest',class{
 upload={}
 open(_,path){this.q=asked(path)}
 setRequestHeader(){}
 async send(file){
  const words=file.size<300_000?await file.text():'\0',hash=await crypto.subtle?.digest('SHA-256',await file.arrayBuffer())
  this.upload.onprogress?.({lengthComputable:true,loaded:1,total:1})
  try{this.status=200;this.responseText=JSON.stringify({file:room.upload({channel:this.q.get('channel'),name:this.q.get('name'),quiet:this.q.has('quiet'),size:file.size,view:URL.createObjectURL(file),text:words.includes('\0')?null:words,sha:hash?[...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join(''):''})})}
  catch(e){this.status=409;this.responseText=JSON.stringify({error:e.message})}
  this.onload()
 }
})
// Pictures and downloads carry the address of a server, so markup gets another one
// on its way into the page.
const view=f=>f.view||=f.text==null?new URL('../docs/demo-poster'+(lang==='zh'?'':'.en')+'.webp',import.meta.url).href:URL.createObjectURL(new Blob([f.text],{type:'text/plain;charset=utf-8'}))
const local=s=>s.replace(/"\/api\/(files|avatar)\/([\w-]+)[^"]*"/g,(_,kind,id)=>'"'+(kind==='files'?view(room.file(id)):room.face(id))+'"')
stand(window,'trustedTypes',{createPolicy:(_,{createHTML})=>({createHTML:s=>createHTML(local(s))})})
// Other pages of this address may have workers of their own. They stay untouched,
// and nobody is asked for notices from a room that does not exist.
stand(navigator,'serviceWorker',{getRegistrations:async()=>[],getRegistration:async()=>undefined,addEventListener(){}})
stand(window,'Notification',undefined)
const clip=navigator.clipboard,write=clip?.writeText.bind(clip),here=location.href.split('#')[0]
if(write)stand(clip,'writeText',text=>write(text.replaceAll(location.origin+'/#/',here+'#/')))

const [{html,none,put,narrow},{icon},{act,run,menu,dialog},{composer},{copyRow},{go}]=await Promise.all(['util','icons','ui','composer','pages','router'].map(f=>import('../public/'+f+'.js')))
await import('../public/app.js')

// ---- The strip on top
const bar=document.createElement('header'),[other]=Object.keys(languages).filter(k=>k!==lang)
bar.className='trybar'
put(bar,html`<b class="tag ai">${tr`试玩`}</b><p>${narrow()?tr`内容都是编的`:tr`人、内容和 AI 的回答都是编的，只在这个页面里。刷新就还原。`}</p><button type="button" class="btn small ghost" data-act="ideas" aria-haspopup="menu">${narrow()?tr`试试`:tr`试什么`}${icon('down',14)}</button><button type="button" class="linkbtn quiet" data-act="lang" data-id="${other}" lang="${other}">${narrow()&&other==='en'?'EN':languages[other]}</button><button type="button" class="btn small primary" data-act="ours">${tr`开一个自己的`}</button>`)
document.body.prepend(bar)

// What this page cannot do is what a room of one's own is for.
const ours=why=>dialog({title:tr`开一个自己的`,wide:'ours',body:html`${why?html`<p class="warnline">${icon('info',16)}<span>${tr`试玩里做不了这个，在自己的群里就可以。`}</span></p>`:none}
 <p class="lead">${tr`群开在你自己的电脑上，说过的话和文件也都留在那里。它会找到你电脑上的 Claude Code、Codex、Antigravity，还有 Ollama 和 LM Studio 里的模型，用你已经有的账号，不另外收费。`}</p>
 ${narrow()?html`<p class="hintline">${tr`手机上开不了。先收藏项目主页，到电脑上再打开。`}</p>`:none}
 <section><h3>${tr`Windows，不用打字`}</h3><p>${tr`下载，全部解压，双击 Open.cmd。看到问题就输入 y。`}</p><a class="btn small" href="${home}/archive/refs/heads/main.zip">${icon('download',15)}${tr`下载 ZIP`}</a></section>
 <section><h3>${tr`会用终端，一行就够`}</h3><p>${tr`要先装好 Node.js 24。套餐里的 AI 目前只能在 Windows 上接，本地模型在 Mac 和 Linux 上也可以。`}</p>${copyRow(tr`命令`,'npx '+home+'/tarball/v1.1.0')}</section>`,
 foot:html`<a class="btn" href="${home}" target="_blank" rel="noopener">${icon('out',15)}${tr`项目主页`}</a><small>${tr`觉得有用，就在那里点个星。`}</small>`})
const out=['addbot','pair','howai','revoke','removeuser','invite','expire','resetlink','voice','exportchat','exportall','logout','rename','passchange','passlocal','otpon','sessionsout']
act({
 ...Object.fromEntries(out.map(name=>[name,()=>ours(true)])),ours:()=>ours(),
 ideas:(_,b)=>menu(b,[
  ['bot',tr`让三家的模型答同一个问题`,()=>run('owntry',{text:answers.question}),{hint:tr`并排比较，再让它们互相看看`}],
  ['task',tr`在讨论里给 AI 派个活`,()=>composer.prefill(tr`@Claude 把这周的结论写成一段给场地方的说明，150 字以内`,{to:'general',nudge:true}),{hint:tr`它写好先给你看，你点头才发布`}],
  ['sun',tr`同事想借你的 AI`,()=>go('inbox'),{hint:tr`你同意了，才会动用你的额度`}],
  ['people',tr`看看大家的工位`,()=>go('people'),{hint:tr`人和 AI 都在，谁在忙什么一眼看到`}]],{align:'end',title:tr`试什么`})
})
