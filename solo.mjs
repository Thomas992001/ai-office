// One window for one person: it opens the room and puts the AIs of this computer
// to work in it. They are looked for, asked about once and paired by the room
// itself, so there is no token to copy. After that one double-click starts it all.
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {agyDesktop,agyProgram} from './antigravity.mjs'
import {claudeThere} from './claude-code.mjs'
import {desk} from './client.mjs'
import {localModels} from './local.mjs'
import {bringUp,labelOf} from './up.mjs'

// Whether a program is there, without starting it. What it really is gets checked
// when it goes online. Windows keeps a folder for each app from its store. Whoever
// has only the desktop app of Antigravity gets help with the part that is missing.
const codexThere=(env=process.env)=>process.platform==='win32'&&!!env.LOCALAPPDATA&&existsSync(join(env.LOCALAPPDATA,'Packages','OpenAI.Codex_2p2nqsd0c76g0'))
export const tools={desk,bring:bringUp,codex:codexThere,claude:()=>claudeThere(),gemini:()=>agyProgram()?true:agyDesktop()&&'app',local:()=>localModels()}
const names={codex:'Codex',claude:'Claude',gemini:'Gemini'},kinds=[...Object.keys(names),'local']
// Its owner made a token for it on the page, and nobody has come with that yet.
const called=u=>!!u.paired&&!u.seen

// In like the browser of the owner, with a ticket that works once and only here.
async function asOwner({url,lang,ticket},work){
 const headers={origin:url,'x-room':'1','content-type':'application/json','accept-language':lang}
 const api=async(path,body)=>{
  const r=await fetch(url+'/api/'+path,{method:body?'POST':'GET',headers,body:body&&JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15000)}),data=await r.json(),set=r.headers.getSetCookie()
  if(!r.ok)throw Error(data.error)
  if(set.length)headers.cookie=set.map(c=>c.split(';')[0]).join('; ')
  return data
 }
 await api('bootstrap',{code:ticket()})
 try{return await work(api)}finally{await api('logout',{}).catch(()=>{})}
}
// A seat that was called for, or one nobody sits on. A client on another computer
// keeps its seat even while it is away, and the new one gets a seat of its own.
function seatFor(provider,name,{me,users}){
 const mine=users.filter(u=>u.kind==='bot'&&u.active&&u.owner===me&&u.provider===provider),seat=mine.find(called)||mine.find(u=>!u.paired)
 if(seat)return {id:seat.id}
 const taken=new Set(users.map(u=>u.name.toLowerCase()));let own=name
 for(let n=2;taken.has(own.toLowerCase());n++)own=name+' '+n
 return {name:own,provider}
}

// `open` shows the page. It comes after the questions, so that none hides behind it.
// Returns true once the AIs were online and are not any more.
export async function together({url,lang,say,ticket,open,use=tools}){
 const [{show,ask,confirm,remember,keep,seats},...there]=await Promise.all([use.desk(url),...kinds.map(k=>use[k]())])
 const here=seats.filter(s=>labelOf(s.seat.provider)),found=kinds.filter((k,i)=>there[i]&&!here.some(s=>s.seat.provider===k))
 // A no is kept until its owner presses “Connect a client” on the page. With
 // nobody at work it is offered again, but no longer keeps the page waiting.
 const key=url+' later',later=remember.get(key)||[],{users}=here.length?await here[0].call('state'):{users:[]},owner=users.find(u=>u.id===here[0]?.seat.me)?.owner
 const free=found.filter(k=>!later.includes(k)||!here.length||users.some(u=>u.owner===owner&&u.provider===k&&called(u)))
 let shown=false
 const page=async()=>{if(!shown){shown=true;await open()}}
 if(free.length&&free.every(k=>later.includes(k))&&!here.length)await page()

 async function pick(){
  show(say`这台电脑上有可以上班的 AI：`)
  const models=there[kinds.indexOf('local')]?.models||[],some=models.slice(0,3).join(say`、`)
  const more=k=>k==='local'?models.length>3?say`（${some} 等 ${models.length} 个）`:say`（${some}）`:there[kinds.indexOf(k)]==='app'?say`（还要装它的命令行程序，会带你装）`:''
  free.forEach((k,i)=>show('  '+(free.length>1?i+1+'  ':'')+labelOf(k)+more(k)))
  if(free.length===1)return await confirm(say`让它进群上班吗？它只听你派活，别人来问，要你先点头。`)?free:[]
  show(say`让它们进群上班吗？它们只听你派活，别人来问，要你先点头。`)
  for(;;){
   const said=(await ask(say`  都来，就输入 y 再按回车。只要其中几个，就输入编号，例如 2。先不用，就直接按回车 > `)).trim(),picked=[...new Set(said.split(/[\s,，、]+/))].map(n=>free[n-1])
   if(/^(?:|n|no|不|否|不用)$/iu.test(said))return []
   if(/^(?:y|yes|ｙ|是|是的|好|对|都来)$/iu.test(said))return free
   if(picked.every(Boolean))return picked
  }
 }
 if(free.length){
  const picked=await pick(),left=free.filter(k=>!picked.includes(k))
  remember.set(key,[...later.filter(k=>!free.includes(k)),...left])
  if(picked.length)try{
   here.push(...(await keep(await asOwner({url,lang,ticket},async api=>{
    const state=await api('state'),tokens=[]
    for(const k of picked)tokens.push((await api('bot',seatFor(k,names[k]||say`本地模型`,state))).token)
    return tokens
   }))).map(s=>({...s,fresh:true})))
   show(say`接好了。以后打开这个窗口，它们就直接上班。`)
  }catch(e){show(say`没有接上。${e.message}`)}
  if(left.length)show(say`没叫来的以后也能来。在网页的“成员”里点开它的名片，按“连接客户端”，再打开一次这个窗口。`)
 }
 if(!here.length){
  if(!found.length)show(process.platform==='win32'?say`这台电脑上还没有找到 AI。装上其中一个，再打开一次这个窗口，就能叫它来上班：
  Claude Code，用 Claude 套餐　https://claude.com/product/claude-code
  Codex，在 ChatGPT 桌面程序里，用 ChatGPT 套餐　https://apps.microsoft.com/detail/9PLM9XGG6VKS
  Antigravity，用 Google 套餐　https://antigravity.google/download
  Ollama，模型在自己的电脑上跑，不花钱　https://ollama.com/download`:say`这台电脑上还没有找到本机模型。装上 Ollama，下载一个模型，再打开一次这个窗口，就能叫它来上班：https://ollama.com/download
Claude、ChatGPT 和 Google 的个人套餐目前只能在 Windows 上接。想在这台电脑上用它们，可以改用 API 密钥，见 WORKER.md。`)
  await page();return false
 }
 await use.bring({seats:here,show,confirm,help:process.platform==='win32'?{show,ask,confirm}:null,remember,begin:page})
 return true
}
