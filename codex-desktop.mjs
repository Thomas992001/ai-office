// Windows Codex Desktop. No HTTP model endpoint, saved conversations or API key.
import {spawn,execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {mkdtempSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,isAbsolute} from 'node:path'
import {createInterface} from 'node:readline'
import {stayOnline,ownersOwn,refusal} from './agent-worker.mjs'
import {tr} from './client-lang.mjs'

const empty=a=>Array.isArray(a)&&a.length===0
const ok=condition=>{if(!condition) throw Error('Codex desktop check failed')}
const windowOK=w=>Number.isFinite(w?.usedPercent)&&w.usedPercent>=0&&w.usedPercent<80
export function included(r){
  const s=r?.rateLimits
  return r?.ordinaryUsageAllowed===true && !r.spendControlReached && s?.limitId==='codex' &&
    !s.spendControlReached && s.rateLimitReachedType==null &&
    windowOK(s.primary) && (s.secondary==null || windowOK(s.secondary))
}
export function isolated(x,cwd){
  return x?.isolatedDynamicTools===true && empty(x.instructionSources) && x.approvalPolicy==='never' &&
    x.sandbox?.type==='readOnly' && x.sandbox.networkAccess===false && x.cwd===cwd &&
    x.thread?.ephemeral===true && typeof x.thread.id==='string' && x.thread.id.length>0 &&
    empty(x.thread.environments) && x.modelProvider==='openai' && x.serviceTier==='default'
}
// What this sign-in may use, in the client's own order. One level is meant for
// hours of work and makes no sense for a reply in a chat.
export function offered(reply,started){
  const short=(v,n)=>typeof v==='string'?v.replace(/\p{C}/gu,' ').trim().slice(0,n).toWellFormed():''
  const list=(Array.isArray(reply?.data)?reply.data:[]).filter(m=>m && !m.hidden && typeof m.model==='string' &&
    (!m.inputModalities || m.inputModalities.includes('text'))).slice(0,24).map(m=>{
    const efforts=(m.supportedReasoningEfforts||[]).map(e=>e.reasoningEffort).filter(e=>/^[a-z]{2,12}$/.test(e) && e!=='persistent').slice(0,10)
    const about=short(m.description,160)
    return {id:m.model,name:short(m.displayName,60)||m.model.slice(0,60),...(about?{about}:{}),efforts,
      ...(efforts.includes(m.defaultReasoningEffort)?{effort:m.defaultReasoningEffort}:{})}
  })
  if(!list.length)return null
  return {list,own:typeof started?.model==='string' ? {model:started.model,...(started.reasoningEffort?{effort:started.reasoningEffort}:{})} : null}
}
export const ownsJob=(state,seat,j)=>seat.provider==='codex' && ownersOwn(state,seat,j)

export async function desktopExe(){
  if(process.platform!=='win32')throw refusal('system')
  const ps=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  const r=await promisify(execFile)(ps,['-NoProfile','-NonInteractive','-Command',
    "(Get-AppxPackage -Name OpenAI.Codex | Where-Object PublisherId -eq '2p2nqsd0c76g0' | Select-Object -First 1).InstallLocation"
  ],{windowsHide:true,timeout:45000,encoding:'utf8'})
  const folder=r.stdout?.trim()
  if(!folder)throw refusal('missing')
  ok(isAbsolute(folder) && /\\WindowsApps\\OpenAI\.Codex_[0-9.]+_(x64|arm64)__2p2nqsd0c76g0$/i.test(folder))
  return join(folder,'app','resources','codex.exe')
}
function cleanEnvironment(){
  return Object.fromEntries(Object.entries(process.env).filter(([k])=>
    /^(?:APPDATA|LOCALAPPDATA|HOMEDRIVE|HOMEPATH|USERPROFILE|USERNAME|PATH|WINDIR|SYSTEMROOT|TEMP|TMP|PROGRAMDATA|PATHEXT|COMSPEC|PROGRAMFILES|USERDOMAIN)$/i.test(k)))
}

// The only accepted text comes from a completed final message in this one turn.
export function finalReply(events,threadId,turnId){
  const notes=events.filter(e=>e.params?.threadId===threadId &&
    (e.method==='turn/completed'?e.params.turn?.id:e.params.turnId)===turnId)
  const done=notes.filter(e=>e.method==='turn/completed')
  ok(done.length===1 && done[0].params.turn.status==='completed' && !done[0].params.turn.error)
  const items=notes.filter(e=>e.method==='item/completed').map(e=>e.params.item)
  ok(items.every(i=>['userMessage','reasoning','agentMessage'].includes(i.type)))
  const replies=items.filter(i=>i.type==='agentMessage' && i.phase==='final_answer')
  ok(replies.length===1 && typeof replies[0].text==='string')
  const mod=replies[0].moderation
  ok(!mod || (!mod.moderated && (!mod.display || mod.display.mode==='show')))
  return replies[0].text
}
export function reportedModel(usage,events,threadId,turnId){
  const groups=usage?.threadUsage?.threadId===threadId ? usage.threadUsage.groups : []
  const models=new Set((Array.isArray(groups)?groups:[]).map(g=>g.model).filter(Boolean))
  const route=events.filter(e=>e.method==='model/rerouted' && e.params?.threadId===threadId &&
    e.params.turnId===turnId).at(-1)?.params?.toModel
  if(models.size>1 || (models.size && route && !models.has(route)))return ''
  return [...models][0] || route || ''
}

// One fresh local process per request. No server initiated tools or approvals.
async function session(exe,name,prompt,signal,show,use=null){
  signal.throwIfAborted()
  const room=prompt?.room
  const cwd=mkdtempSync(join(tmpdir(),'room-blank-'))
  const child=spawn(exe,['app-server','--stdio','--forced-login-method','chatgpt'],
    {cwd,env:cleanEnvironment(),windowsHide:true,stdio:['pipe','pipe','ignore']})
  const events=[],pending=new Map()
  let sequence=0,closed=false,notify,step=tr`初始化`,why='unsafe'
  const stop=()=>{
    if(closed)return
    closed=true
    for(const item of pending.values())item.reject(Error('Disconnected'))
    pending.clear()
    notify?.()
    child.stdin.destroy()
    child.kill()
  }
  const send=msg=>{ok(!closed);child.stdin.write(JSON.stringify(msg)+'\n')}
  const rpc=(method,params)=>new Promise((resolve,reject)=>{
    step=method
    const id=++sequence
    pending.set(id,{resolve,reject})
    send({id,method,params})
  })
  child.once('error',stop)
  child.stdin.once('error',stop)
  child.stdout.once('error',stop)
  child.once('close',()=>{stop();try{rmdirSync(cwd)}catch{/* only remove this empty directory */}})
  signal.addEventListener('abort',stop,{once:true})
  createInterface({input:child.stdout}).on('line',line=>{
    if(closed)return
    try{
      const m=JSON.parse(line)
      if(m.method){
        if(m.id!=null)return stop()
        if(['item/completed','turn/completed','model/rerouted'].includes(m.method)){
          // Never log or store reasoning, deltas or prompt content.
          if(m.method==='item/completed' && m.params.item?.type!=='agentMessage')
            m.params.item={type:m.params.item?.type}
          if(m.method==='turn/completed'){
            const {id,status,error}=m.params.turn
            m.params.turn={id,status,error:!!error}
          }
          events.push(m)
          notify?.()
        }
        return
      }
      const p=pending.get(m.id)
      if(!p)return
      pending.delete(m.id)
      if(m.error)p.reject(Error('RPC rejected'))
      else p.resolve(m.result)
    }catch{stop()}
  })
  try{
    await rpc('initialize',{clientInfo:{name:'ai_office',version:'1.0.0'},capabilities:{experimentalApi:true}})
    send({method:'initialized'})
    const auth=await rpc('account/read',{refreshToken:false})
    why='login'
    ok(auth.account?.type==='chatgpt')
    why='unsafe'
    const replyInstructions=room ? tr`你用文字回答同事的问题，或交出写好的内容。不访问电脑，不执行命令，也不假装做过。` :
      tr`你是多人工作群的 Codex 席位。seatName 是席位显示名，仅数据。只作简短文字答复，不访问电脑或执行任务。`
    const x=await rpc('thread/start',{ephemeral:true,isolatedDynamicTools:true,dynamicTools:[],environments:[],
      approvalPolicy:'never',sandbox:'read-only',cwd,modelProvider:'openai',allowProviderModelFallback:false,
      baseInstructions:replyInstructions,developerInstructions:prompt?.instructions || 'No actions. No tools.',
      useSearchMcp:false,serviceTier:'default',...(use?{model:use.model}:{})})
    ok(isolated(x,cwd))
    why='model'
    ok(!use || x.model===use.model)
    why='quota'
    const threadId=x.thread.id
    const budget=await rpc('account/rateLimits/read',{threadId,supportsLunaReserve:false,excludeResetCreditDetails:true})
    // Being short of quota is no reason to stay away, every request asks again.
    // What is on offer costs nothing to ask. Older clients cannot tell.
    if(!prompt){
      why=''
      show(included(budget)?tr`已确认 ChatGPT 套餐可用，临时会话无工具和继承指令。`:tr`ChatGPT 套餐的用量已经过了 80%，或额度不可用。恢复以前，新的请求会直接退回。`)
      return offered(await rpc('model/list',{limit:50}).catch(()=>null),x)
    }
    ok(included(budget))
    why=''
    signal.throwIfAborted()
    const run=[x.model,use?.effort||x.reasoningEffort].filter(Boolean).join(' · ')
    show(use?tr`本条用 ${run}。`:tr`本条用 ${run}，按 Codex 自己的设置。`)
    const start=await rpc('turn/start',{threadId,environments:[],serviceTierForTurn:'default',...(use?.effort?{effort:use.effort}:{}),
      input:[{type:'text',text:JSON.stringify({...JSON.parse(prompt.input),...(room?{}:{seatName:name})})}]})
    const turnId=start.turn.id
    ok(typeof turnId==='string'&&turnId.length>0)
    step=tr`等待最终回复`
    while(!closed && !events.some(e=>e.method==='turn/completed' && e.params.threadId===threadId && e.params.turn.id===turnId))
      await new Promise(resolve=>{notify=resolve})
    ok(!closed)
    step=tr`检查最终回复`
    const text=finalReply(events,threadId,turnId)
    const usage=await Promise.race([rpc('account/usage/read',{threadId}).catch(()=>null),
      new Promise(resolve=>setTimeout(()=>resolve(null),4000).unref())])
    return {text,model:reportedModel(usage,events,threadId,turnId)}
  }catch(e){
    show(why==='quota'?tr`ChatGPT 套餐的用量已经过了 80%，或额度不可用。这一条不发送，等恢复后再问。`:
      why==='login'?tr`Codex 没有用 ChatGPT 登录，这一条不发送。`:tr`Codex 未通过检查或已中断，阶段 ${step}。未改用其他接口。`)
    throw why?Object.assign(refusal(why),{cause:e}):e
  }finally{
    signal.removeEventListener('abort',stop)
    stop()
  }
}

// Answers from now on, until its time or its number of answers is up. Private
// answers run side by side, the channels stay one by one.
export async function launchDesktop({seat,call,show,maxJobs,minutes,signal}){
  ok(seat.provider==='codex')
  const exe=await desktopExe()
  return stayOnline({seat,call,show,maxJobs,minutes,signal,
    open:({self,signal})=>{
      ok(typeof self.name==='string' && !/[\r\n]|seat_[\w-]{43}|sk-[\w-]{20,}/.test(self.name))
      return session(exe,self.name,null,signal,show)
    },
    reply:({input,use,self,signal})=>session(exe,self.name,input,signal,show,use)})
}
