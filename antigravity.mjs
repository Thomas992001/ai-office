// Antigravity, the owner's own sign-in, words only, online for what its owner
// asks. No tools, files, credits or work for anybody else.
import {existsSync,mkdtempSync,rmdirSync,readdirSync} from 'node:fs'
import {homedir,tmpdir} from 'node:os'
import {execFile} from 'node:child_process'
import {dirname,join,isAbsolute} from 'node:path'
import {stayOnline,refusal} from './agent-worker.mjs'
import {tr} from './client-lang.mjs'
const ensure=(ok,stage)=>{if(!ok)throw Error('antigravity: '+stage)}
const families={gemini:'Gemini Models',claude:'Claude and GPT models'}
const cfg={useG1Credits:false,toolPermission:'strict',allowNonWorkspaceAccess:false,modelProvider:''}
// A free account has a weekly limit only. Every limit that is there has to leave
// a fifth, and a week has to be among them.
export function checkQuota(data,provider) {
  const buckets=data?.command?.data?.groups?.find(g=>g.name===families[provider])?.buckets
  const of=w=>Array.isArray(buckets)?buckets.filter(b=>b?.window===w):[]
  return ['gemini','claude'].includes(provider)&&data.status==='SUCCESS'&&of('weekly').length===1&&of('5h').length<=1&&
    [...of('weekly'),...of('5h')].every(b=>Number.isFinite(b.remaining_fraction)&&b.remaining_fraction>=0.2&&b.remaining_fraction<=1)
}
export function matchModel(provider,model) {
  return ['gemini','claude'].includes(provider)&&typeof model==='string'&&
    model.startsWith(provider+'-')&&/^[a-z0-9][a-z0-9.-]{4,78}$/.test(model)
}
// Never reconstruct a response out of token or thought events. Report only confirmed model metadata.
export function finished(raw,provider,most=2600){
  const events=raw.split(/\r?\n/).filter(s=>s.trim()).map(s=>JSON.parse(s))
  const result=events.filter(e=>e.event==='result')
  const steps=events.map(e=>e.step_update?.step_type).filter(Boolean)
  const r=result[0]?.result
  ensure(result.length===1&&r?.status==='SUCCESS'&&!r.error&&typeof r.response==='string'&&
    r.response.trim()&&r.response.length<=most&&(!r.num_turns||r.num_turns===1)&&
    !steps.some(t=>/tool|mcp|command|search|browser|file|artifact|task|terminal|permission/i.test(t)),'result')
  const reported=[r.model,r.model_id,r.model_slug,r.usage?.model].filter(v=>typeof v==='string'&&v)
  ensure(!reported.some(x=>/^(gemini|claude)/i.test(x)&&!x.toLowerCase().startsWith(provider)),'provider')
  return {text:r.response.trim(),model:new Set(reported).size===1&&matchModel(provider,reported[0])?reported[0]:''}
}
// The owner's own rules and plugins would speak along in every answer. `at` says
// which file is in the way.
export function checkWorkspace(dir,home=homedir()){
  const global=join(home,'.gemini')
  const none=(xs,at=xs.find(p=>existsSync(p)))=>{if(at)throw Object.assign(Error('antigravity: personalized context'),{at})}
  for(const d of [global,join(global,'config')]){
    none(['GEMINI.md','AGENTS.md','rules','hooks.json','hooks'].map(x=>join(d,x)))
  }
  const plugins=join(global,'config','plugins')
  if(existsSync(plugins))none(readdirSync(plugins,{recursive:true}).filter(p=>/(^|[\\/])(rules|hooks|GEMINI.md|AGENTS.md|hooks.json)([\\/]|$)/i.test(p)).map(p=>join(plugins,p)))
  for(let p=dir;;p=dirname(p)){
    none(['GEMINI.md','AGENTS.md','.agents','.agent'].map(x=>join(p,x)))
    if(p===dirname(p))break
  }
}
export function turnArgs(model,limit='62s') {
  return ['--mode','plan','--disable-slash-commands','--model',model,'--settings',JSON.stringify(cfg),
    '--input-format','stream-json','--output-format','stream-json','--print-timeout',limit]
}

// Where its owner said it is, where Windows finds it, or where Google's installer
// puts it without always telling Windows.
export function agyProgram(env=process.env){
  if(process.platform!=='win32')return
  const found=(env.PATH||env.Path||'').split(';').map(d=>d.trim().replace(/^"|"$/g,'')).filter(Boolean).map(d=>join(d,'agy.exe'))
  return [env.AI_OFFICE_AGY,...found,env.LOCALAPPDATA&&join(env.LOCALAPPDATA,'agy','bin','agy.exe')]
    .find(exe=>exe&&isAbsolute(exe)&&/\\agy\.exe$/i.test(exe)&&existsSync(exe))
}
// Most people have the desktop app or the IDE. Neither of them can answer from here,
// but both show that somebody uses Antigravity on this computer.
export const agyDesktop=(env=process.env)=>process.platform==='win32'&&!!env.LOCALAPPDATA&&
  ['Antigravity','Antigravity IDE'].some(name=>existsSync(join(env.LOCALAPPDATA,'Programs',name,name+'.exe')))
// Runs it in an empty folder, with nothing but the basics of this shell.
function runner(exe){
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>
    /^(APPDATA|LOCALAPPDATA|USERPROFILE|USERNAME|TEMP|TMP|HOMEPATH|HOMEDRIVE|SYSTEMROOT|SYSTEMDRIVE|COMSPEC|PATH|PROGRAMFILES|PROGRAMDATA|PATHEXT|WINDIR)$/i.test(k)))
  const cwd=mkdtempSync(join(tmpdir(),'ai-office-agy-'))
  const run=(args,input='',signal,limit=67000)=>new Promise((resolve,reject)=>{
    const p=execFile(exe,args,{cwd,env,windowsHide:true,timeout:limit,signal,encoding:'utf8',maxBuffer:2*1024*1024},
      (error,out,err)=>{
        if(error){const reason=/quota|limit exceeded|credit/i.test(err)?'quota':
          /unknown flag|settings|unrecognized/i.test(err)?'options':/login|authenticat/i.test(err)?'login':'client'
          reject(Object.assign(Error(reason),{why:{quota:'quota',login:'login',options:'unsafe'}[reason]}));return}
        resolve(out)
      })
    p.stdin.on('error',()=>{});p.stdin.end(input)
  })
  return {run,clean:()=>checkWorkspace(cwd),close:()=>{try{rmdirSync(cwd)}catch{/* never recursively remove files */}}}
}
// ---- Online for its owner. "gemini-4-neon-medium" is one model at one depth,
// the page shows the two apart.
const title=id=>id.replace(/(\d)-(?=\d)/g,'$1.').split('-').map(w=>w[0].toUpperCase()+w.slice(1)).join(' ')
export function agyOffers(provider,slugs){
  const list=[]
  for(const slug of new Set(slugs)){
    if(!matchModel(provider,slug))continue
    const [,id,effort]=/^(.+?)(?:-(minimal|low|medium|high|xhigh|max))?$/.exec(slug)
    let m=list.find(m=>m.id===id)
    if(!m&&list.length<24)list.push(m={id,name:title(id),efforts:[]})
    if(m&&effort)m.efforts.push(effort)
  }
  if(!list.length)return null
  for(const m of list)if(m.efforts.length)m.effort=m.efforts.includes('medium')?'medium':m.efforts[0]
  const own=list.find(m=>(provider==='gemini'?/flash/:/sonnet/).test(m.id))||list[0]
  return {list,own:{model:own.id,...(own.effort?{effort:own.effort}:{})}}
}
export async function keepAntigravity({seat,call,show,maxJobs,minutes,signal,run,clean=()=>{}}){
  let slugs=[],own
  const enough=async signal=>checkQuota(JSON.parse(await run(['usage','--json'],'',signal)),seat.provider)
  return stayOnline({seat,call,show,maxJobs,minutes,signal,alone:true,lanes:2,
    open:async({signal})=>{
      try{clean()}catch(e){throw Object.assign(refusal('rules'),{at:e.at})}
      slugs=(await run(['models'],'',signal)).split(/\r?\n/).map(l=>l.trim().split(/\s/)[0])
      const offers=agyOffers(seat.provider,slugs)
      if(!offers)throw refusal('login')
      own=offers.own
      if(!await enough(signal))show(tr`套餐剩余用量不到 20%，或查不到用量。恢复以前，新的请求会直接退回。`)
      return offers
    },
    reply:async({input,use,signal})=>{
      clean()
      if(!await enough(signal))throw refusal('quota')
      const {model,effort}=use||own,slug=model+(effort?'-'+effort:'')
      if(!slugs.includes(slug))throw refusal('model')
      show(tr`本条用 ${slug}。`)
      const words=input.instructions+'\n'+tr`只回文字。不要读取任何项目、历史、文件或调用工具。以下是资料和问题。`+'\n'+input.input
      return finished(await run(turnArgs(slug,'300s'),JSON.stringify({event:'user',message:{content:words}})+'\n',signal,310000),seat.provider,24000)
    }})
}
export async function onlineAntigravity(opts){
  if(process.platform!=='win32')throw refusal('system')
  const exe=agyProgram()
  if(!exe)throw refusal('missing')
  const {run,clean,close}=runner(exe)
  try{return await keepAntigravity({...opts,run,clean})}
  finally{close()}
}
