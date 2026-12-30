// The first start in the window. It pairs an AI with the one token copied on the
// page and gets the program of that AI ready. Nothing is installed without a yes.
import {execFile,spawn} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {join} from 'node:path'
import {agyProgram} from './antigravity.mjs'
import {claudeProgram,claudeThere} from './claude-code.mjs'
import {desktopExe} from './codex-desktop.mjs'
import {tr} from './client-lang.mjs'

const powershell=()=>join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe')
const quiet=(exe,args,env)=>new Promise(resolve=>{
  execFile(exe,args,{env:{...process.env,...env},windowsHide:true,timeout:60000,encoding:'utf8',maxBuffer:4194304},(err,out)=>resolve({ok:!err,out:out||''})).stdin?.end()
})
const script=text=>quiet(powershell(),['-NoProfile','-NonInteractive','-Command',text])
// Runs in this window, so its owner sees what it does and answers what it asks.
const visible=(exe,args,env)=>new Promise(resolve=>{
  spawn(exe,args,{env:{...process.env,...env},stdio:'inherit'}).on('error',()=>resolve(false)).on('exit',code=>resolve(code===0))
})
export const tools={quiet,visible,agy:agyProgram,claude:claudeProgram,claudeThere,
  codex:()=>desktopExe().then(()=>true,()=>false),
  // The makers' own installers, the same lines their pages show.
  install:url=>visible(powershell(),['-NoProfile','-Command',
    '[Net.ServicePointManager]::SecurityProtocol=[Net.ServicePointManager]::SecurityProtocol -bor 3072;irm '+url+' | iex']),
  open:url=>{spawn('explorer.exe',[url],{stdio:'ignore',detached:true}).on('error',()=>{}).unref()},
  // Only what looks like a token or an address is ever taken from the clipboard,
  // and the token does not stay in it.
  clip:async()=>(await script('Get-Clipboard -Raw')).out,
  wipe:()=>script("if((Get-Clipboard -Raw) -cmatch 'seat_[A-Za-z0-9_-]{43}'){Set-Clipboard -Value $null}")}

export function readCode(text){
  const s=typeof text==='string'?text.slice(0,20000):'',url=/https?:\/\/[^\s/\\@?#"'<>]+/i.exec(s)?.[0]
  return {token:/(?<![\w-])seat_[A-Za-z0-9_-]{43}(?![\w-])/.exec(s)?.[0]||'',origin:url&&URL.canParse(url)?new URL(url).origin:'',
    command:/client\.mjs\s+setup\b/.test(s)}
}
const programs={codex:'Codex',claude:'Claude Code',gemini:'Antigravity',local:''}
export const starts=provider=>Object.hasOwn(programs,provider)

// Goes through the pairing and says under which name it was kept. `ready` means
// that something here can go online already. Then only a token that was just
// copied is looked at, and trouble with it holds nothing up.
export async function welcome({room='',ready=false,known=()=>false,show,ask,confirm,look,keep,use=tools}){
  let code=readCode(await use.clip()),guided=false
  if(known(code.token))code.token=''
  if(ready&&!code.token)return null
  const read=async(question,hidden)=>readCode((await ask(question,hidden)).trim()||await use.clip())
  // Asked only when neither the package nor another AI here knows it.
  const address=async()=>{
    while(!room){
      const {origin}=await read(tr`先在浏览器里打开工作群，复制地址栏里的网址，再回到这里按回车 > `)
      // It may be any link that was copied before, and the token goes there.
      if(!origin)show(tr`没有读到网址。它以 https:// 开头。`)
      else if(await confirm(tr`工作群的网址是 ${origin}，对吗？`))room=origin
    }
  }
  const guide=async()=>{
    guided=true
    show(tr`第一次用，跟着做一次就好。以后双击就直接上线。`)
    await address()
    show(tr`
  1  浏览器会打开工作群。没登录的话，先登录。
  2  点“成员”，再点右上角的“接入我的 AI”。
     用 Codex 选 Codex，用 Claude Code 选 Claude，用 Antigravity 选 Gemini，用 Ollama 或 LM Studio 选“本地模型”。
  3  取个名字，点“生成配对令牌”，再点“令牌”那一行的“复制”。
  4  回到这个窗口，按回车。
`)
    await ask(tr`看完按回车，就打开工作群 > `)
    use.open(room)
  }
  for(;;){
    while(!code.token){
      if(!guided)await guide()
      code=await read(tr`点过“令牌”那一行的“复制”以后，回到这里按回车 > `,true)
      if(!code.token)show(code.command?tr`这是配对命令，用不着它。请点“令牌”那一行的“复制”，再回来按回车。`:tr`没有读到令牌。请在网页上点“令牌”那一行的“复制”，再回来按回车。`)
    }
    const {token,origin}=code
    code={token:''}
    const trouble=await(async()=>{
      // The address decides who can ask this AI, so another one is shown first.
      if(origin&&origin!==room&&!await confirm(tr`要接入的工作群是 ${origin}，对吗？`))return tr`没有接入。`
      if(!origin)await address()
      let bot
      try{bot=await look(origin||room,token)}
      catch(e){return [401,403].includes(e?.status)?tr`这个令牌已经失效。请在网页上重新生成一个，再点它旁边的“复制”。`:e?.message||tr`没有连上工作群。`}
      if(!starts(bot.provider))return tr`“${bot.name}”在网页上选的是“其他 MCP 客户端”，双击启动带不动它。请在网页上再接入一个，选你在用的程序。`
      // Somebody else's seat would answer them with the plan of this computer.
      if(!await confirm(bot.provider==='local'?tr`“${bot.name}”是 ${bot.owner} 的 AI，会用这台电脑上的模型来回答。它是你自己的吗？`:tr`“${bot.name}”是 ${bot.owner} 的 AI，会用这台电脑上 ${programs[bot.provider]} 的额度来回答。它是你自己的吗？`))return tr`没有接入。只接你自己的 AI，别人发来的令牌不要用。`
      code.alias=await keep(bot)
      show(tr`接好了“${bot.name}”。以后双击就直接上线。`)
    })()
    if(!trouble){await use.wipe();return code.alias}
    show(trouble)
    if(ready)return null
  }
}

// The name a seat is kept under. A new token for an AI that is here already takes
// the old one's place. The seats every room starts with have the same id
// everywhere, so in a second room they must not push out those of the first.
export function seatName(bot,all,taken){
  const old=all.find(s=>s.seat.origin===bot.origin&&s.seat.me===bot.me)?.alias
  return old??(/^[a-z0-9][a-z0-9_-]{0,39}$/u.test(bot.me)&&!taken(bot.me)?bot.me:'ai-'+randomBytes(4).toString('hex'))
}

// From "not there" to "signed in". `full` looks at the sign-in as well, which
// takes a moment and is left out while everything works.
export async function readyAgy({name,full,show,confirm,use=tools}){
  let exe=use.agy()
  if(!exe){
    if(!await confirm(tr`${name} 要用 Antigravity 的命令行程序，只装桌面版不够。现在从 Google 的官方网站装上吗？`))return
    await use.install('https://antigravity.google/cli/install.ps1')
    if(!(exe=use.agy()))return show(tr`没有装成。可以照这个网页手动安装，再打开一次这个窗口：${'https://antigravity.google/docs/getting-started?tab=cli'}`)
    full=true
  }
  if(!full||(await use.quiet(exe,['login','--status'])).ok)return
  show(tr`接下来用你的 Google 账号登录 Antigravity，浏览器会打开。`)
  await use.visible(exe,['login'])
}
export async function readyClaude({name,full,show,confirm,use=tools}){
  if(!full&&use.claudeThere())return
  let found=await use.claude()
  if(!found){
    if(!await confirm(tr`${name} 要用 Claude Code，这台电脑上还没有。现在从 Anthropic 的官方网站装上吗？`))return
    await use.install('https://claude.ai/install.ps1')
    if(!(found=await use.claude()))return show(tr`没有装成。可以照这个网页手动安装，再打开一次这个窗口：${'https://code.claude.com/docs/en/setup'}`)
  }
  // The same sign-in that will answer later, wherever it is kept.
  const env={CLAUDE_CONFIG_DIR:found.profile}
  if((await use.quiet(found.bin,['auth','status'],env)).ok)return
  show(tr`接下来登录 Claude 账号，要有 Pro 或 Max 套餐，浏览器会打开。`)
  await use.visible(found.bin,['auth','login'],env)
}
// Codex comes with the ChatGPT app, and signing in happens there.
export async function readyCodex({name,full,show,ask,use=tools}){
  if(!full||await use.codex())return
  show(tr`${name} 要用 OpenAI 的 ChatGPT 桌面程序，Codex 就在里面。应用商店会打开它的页面，装好以后打开它，用你的 ChatGPT 账号登录。`)
  use.open('ms-windows-store://pdp/?ProductId=9PLM9XGG6VKS')
  await ask(tr`装好也登录好以后，按回车 > `)
}
