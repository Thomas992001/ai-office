// One window that keeps every AI paired on this computer online. Each has its
// own client, limits and troubles, and none of them stops the others.
import {setTimeout as delay} from 'node:timers/promises'
import {onStop} from './agent-worker.mjs'
import {tr} from './client-lang.mjs'

const minute=60_000
// What an end means for the owner, and after how long it is worth another try.
// Without a time it stays offline until the window is opened again.
const ends={
  time:[tr`这次的时间到了，先下线。重新打开这个窗口就能继续。`],
  count:[tr`这次的条数用完了，先下线。重新打开这个窗口就能继续。`],
  credits:[tr`刚才那条用到了套餐以外的额外用量，已经停下。请到 Claude 的“设置 → 用量”里关掉额外用量，再重新打开这个窗口。`],
  unsafe:[tr`客户端没有通过安全检查，已经停下。更新客户端以后，再重新打开这个窗口。`],
  broken:[tr`连续几次都没有答成，已经停下。确认客户端能正常使用以后，再重新打开这个窗口。`],
  gone:[tr`这个席位已经断开，请在网页里重新配对。`],
  system:[tr`用个人套餐接入目前只支持 Windows。这台电脑可以改用 API 密钥，见 WORKER.md 里的 worker 命令。`],
  busy:[tr`已经在别的窗口里在线了。那边停下以后，这里会接上。`,minute],
  offline:[tr`连不上工作群，会一直重试。`,5000,5*minute],
  login:[tr`客户端还没有登录套餐。登录好以后会自动上线。`,2*minute],
  missing:[tr`没有找到它的客户端程序。装好以后会自动上线。`,5*minute],
  rules:[tr`Antigravity 里有你自己写的规则或插件，会混进回答，所以先不上线。把它移走或改个名字，就会自动上线。`,2*minute],
  quota:[tr`额度暂时用不了，过一会儿再试。`,10*minute],
  model:[tr`默认的模型现在用不了，过一会儿再试。`,10*minute],
  old:[tr`工作群还是旧版，暂时不能让只限本人使用的套餐一直在线。更新以后会自动上线。`,10*minute],
  trouble:[tr`连续几次没有答成，歇 10 分钟再试。`,10*minute],
  failed:[tr`没有启动成功，过一会儿再试。`,minute,10*minute]
}
export const endOf=end=>(ends[end]||ends.failed)[0]

// `ready` helps somebody at this window to the program and its sign-in. What it
// cannot do at once is offered again the next time the window opens.
const codex={label:tr`Codex，用你的 ChatGPT 套餐`,hints:{
  missing:tr`没有找到 Codex，它在 OpenAI 的 ChatGPT 桌面程序里。关掉这个窗口，再打开一次，它会带你装。`,
  login:tr`Codex 还没有登录。打开 ChatGPT 桌面程序，用你的 ChatGPT 账号登录，登录好以后会自动上线。`},
  ready:async o=>(await import('./pair.mjs')).readyCodex(o),run:async o=>(await import('./codex-desktop.mjs')).launchDesktop(o)}
const code={label:tr`Claude Code，用你的 Claude 套餐`,hints:{
  missing:tr`没有找到 Claude Code。关掉这个窗口，再打开一次，它会带你装。`,
  login:tr`Claude Code 还没有登录 Pro 或 Max 套餐。关掉这个窗口，再打开一次，它会带你登录。`},
  ready:async o=>(await import('./pair.mjs')).readyClaude(o),ask:tr`它只回答你自己，不回答同事，这是 Claude 个人套餐的规定。请先看一眼 Claude 的“设置 → 用量”：额外用量（Usage credits）关着，套餐用完就停，不会另外收费。已经关着了吗？`,
  no:tr`这次先不上线。关掉额外用量以后，再重新打开这个窗口。`,run:async o=>(await import('./claude-code.mjs')).onlineClaude(o)}
// Most people have the desktop app. The program that answers is a separate one.
const agy={label:tr`Antigravity，用你的 Google 套餐`,hints:{
  missing:tr`没有找到 Antigravity 的命令行程序，只装桌面版不够。关掉这个窗口，再打开一次，它会带你装。`,
  login:tr`Antigravity 还没有登录。关掉这个窗口，再打开一次，它会带你登录。`},
  ready:async o=>(await import('./pair.mjs')).readyAgy(o),run:async o=>(await import('./antigravity.mjs')).onlineAntigravity(o)}
const local={label:tr`本机模型，不花钱，也不出这台电脑`,hints:{
  missing:tr`没有找到本机模型。打开 Ollama 或 LM Studio，里面要有一个装好的模型，它会自动上线。用的是别的程序，就把它的端口填进环境变量 AI_OFFICE_LOCAL。`},
  run:async o=>(await import('./local.mjs')).onlineLocal(o)}
// Which program answers for a seat.
const usual=seat=>({codex,claude:code,gemini:agy,local})[seat.provider]||null
export const labelOf=provider=>usual({provider})?.label

// `begin` is called once everything has been asked and they are about to start.
export async function bringUp({seats,show,remember,confirm=null,help=null,begin,clientOf=usual,signal:outer,maxJobs=200,minutes=720,
  nap=(ms,signal)=>delay(ms,undefined,{signal}).catch(()=>{})}){
  const stop=new AbortController(),off=onStop(()=>stop.abort())
  const signal=AbortSignal.any([stop.signal,...(outer?[outer]:[])])
  const say=(ai,text)=>show(new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false})+'  '+ai.name+' · '+text)
  // Names come from the room, so nothing in them may move the cursor.
  const look=async ai=>{
    const {users}=await ai.call('state'),name=users.find(u=>u.id===ai.seat.me)?.name
    if(typeof name==='string'&&name.trim())ai.name=name.replace(/\p{C}/gu,'').slice(0,40)
  }
  const stuck=ai=>ai.seat.origin+' '+ai.seat.me+' stuck'
  async function tend(ai){
    let told='',tries=0,weak=0,left=Date.now()
    while(!signal.aborted){
      const began=Date.now()
      let end,at='',done=0
      try{
        await look(ai)
        ;({end,submitted:done=0}=await ai.client.run({seat:ai.seat,call:ai.call,show:text=>say(ai,text),maxJobs,minutes,signal}))
      }catch(e){end=e?.why||(e?.away?'offline':[401,403].includes(e?.status)?'gone':'failed');if(typeof e?.at==='string')at=e.at}
      if(signal.aborted||end==='stopped')return
      if(done||Date.now()-began>5*minute){told='';tries=0}
      if(done)weak=0
      // A window that was cut off, or a gap in this one, is still shown for a moment.
      if(end==='busy'&&Date.now()-left<90_000){
        if(!told)say(ai,tr`上一个窗口还没有断开，稍等一下。`)
        told||='wait';await nap(15_000,signal);continue
      }
      if(end!=='busy'&&end!=='offline'||Date.now()-began>20_000)left=Date.now()
      if(end==='trouble'&&++weak>=3)end='broken'
      const [text,wait,most]=ends[end]||ends.failed
      if(end!==told&&['missing','login'].includes(end))remember?.set(stuck(ai),end)
      if(end!==told)say(ai,at?tr`${ai.client.hints?.[end]||text} 找到的是：${at.replace(/\p{C}/gu,'')}`:ai.client.hints?.[end]||text)
      if(!wait)return
      told=end
      await nap(most?Math.min(wait*2**tries++,most):wait,signal)
    }
  }
  try{
    const ais=[]
    for(const s of seats)if(!ais.some(a=>a.seat.origin===s.seat.origin&&a.seat.me===s.seat.me))ais.push({...s,name:s.alias,client:await clientOf(s.seat)})
    await Promise.all(ais.map(ai=>look(ai).catch(()=>{})))
    const many=new Set(ais.map(ai=>ai.seat.origin)).size>1
    show(tr`让这台电脑上的 AI 上线。窗口开着，它们就在线，按 Ctrl+C 或关掉窗口就下线。`)
    for(const ai of ais)show('  '+ai.name+' · '+(ai.client?ai.client.label:tr`在网页上选的是“其他 MCP 客户端”，双击启动带不动它。用法见 CLIENT.md`)+(many?' · '+ai.seat.origin:''))
    const ready=[]
    for(const ai of ais.filter(ai=>ai.client)){
      // Asked once for each seat, remembered on this computer only.
      const {ask,no}=ai.client,key=ai.seat.origin+' '+ai.seat.me
      if(ask&&!remember.get(key)){
        if(!confirm){say(ai,tr`第一次要在窗口里确认一次。请双击“一键启动”，或在终端里运行 node client.mjs up。`);continue}
        if(!await confirm(ai.name+' · '+ask)){say(ai,no);continue}
        remember.set(key,{agreed:new Date().toISOString()})
      }
      ready.push(ai)
    }
    // One program can serve several of them, so it is looked after once.
    if(help)for(const client of new Set(ready.map(ai=>ai.client))){
      const own=ready.filter(ai=>ai.client===client),full=own.some(ai=>ai.fresh||remember.get(stuck(ai)))
      await client.ready?.({...help,seat:own[0].seat,name:own.map(ai=>'“'+ai.name+'”').join(tr`、`),full}).catch(()=>{})
      for(const ai of own)if(remember.get(stuck(ai)))remember.set(stuck(ai),undefined)
    }
    await begin?.(ready.length)
    await Promise.all(ready.map(tend))
    show(ready.length?tr`都下线了。`:tr`没有可以上线的 AI。`)
  }finally{off()}
}
