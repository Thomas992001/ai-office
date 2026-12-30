// A Claude seat, answered by the official Claude Code with its owner's own plan.
import {execFile} from 'node:child_process'
import {existsSync, mkdtempSync, readdirSync, rmdirSync, statSync} from 'node:fs'
import {homedir,tmpdir} from 'node:os'
import {join,isAbsolute} from 'node:path'
import {stayOnline,refusal} from './agent-worker.mjs'
import {tr} from './client-lang.mjs'

function ensure(ok){if(!ok)throw Error('Claude Code unavailable')}
export function claudeEnv(dir,env=process.env){
  const names='PATH PATHEXT APPDATA USERPROFILE SYSTEMROOT WINDIR TEMP TMP PROGRAMDATA PROGRAMFILES LOCALAPPDATA USERNAME HOMEPATH HOMEDRIVE COMSPEC USERDOMAIN'.split(' ')
  const out=Object.fromEntries(Object.entries(env).filter(([k])=>names.includes(k.toUpperCase())))
  return {...out,CLAUDE_CONFIG_DIR:dir,CLAUDE_CODE_DISABLE_FAST_MODE:'1',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1',DISABLE_AUTOUPDATER:'1'}
}
// Fable is left out on purpose. On some plans it is paid for separately, and a
// single run like this one would be charged without asking first. What is said
// about the models is translated by the page that shows it.
const depths=['low','medium','high','xhigh','max']
export const claudeOffers={own:{model:'sonnet'},list:[
  {id:'sonnet',name:'Sonnet',about:'日常问答和小任务，又快又省',efforts:depths},
  {id:'opus',name:'Opus',about:'更难、步骤更多的问题，用量也更大',efforts:depths},
  {id:'haiku',name:'Haiku',about:'最快，适合简单的问题',efforts:depths}]}
export function claudeResult(r,family='sonnet'){
  ensure(r?.type==='result'&&r.subtype==='success'&&!r.is_error&&r.num_turns===1&&
    r.stop_reason==='end_turn'&&typeof r.result==='string'&&r.result.trim())
  const models=Object.keys(r.modelUsage||{}).filter(m=>m.startsWith('claude-'+family+'-')&&/^[a-z0-9.-]+$/.test(m))
  ensure(models.length===1)
  return {text:r.result,model:models[0]}
}
export function claudePlan(r){
  return r?.loggedIn===true&&r.authMethod==='claude.ai'&&r.apiProvider==='firstParty'&&['pro','max','ultra'].includes(r.subscriptionType)
}
// One answer out of the event stream. A full plan is told apart from other
// trouble, and paid extra usage is noticed, so that nothing more is asked then.
export function claudeAnswer(events,family){
  const r=events.findLast(e=>e?.type==='result'),limit=events.findLast(e=>e?.type==='rate_limit_event')?.rate_limit_info
  ensure(events.filter(e=>e?.type==='system'&&e.subtype==='init').every(e=>Array.isArray(e.tools)&&!e.tools.length))
  if(r?.is_error){
    const said=typeof r.result==='string'?r.result:''
    if(r.api_error_status===429||/\b(?:limit|credits)\b/i.test(said))throw refusal('quota')
    if(r.api_error_status===401||/\b(?:log ?in|logged in)\b/i.test(said))throw refusal('login')
    if(r.api_error_status===404)throw refusal('model')
  }
  return {...claudeResult(r,family),...(limit?.isUsingOverage===true?{last:'credits'}:{})}
}
// Only words go in and only words come out. No tools, files, history or skills.
const flags=['--safe-mode','--restricted','--setting-sources','project']
const asked=(use,rules,...format)=>[...flags,'--model',use.model,...(use.effort?['--effort',use.effort]:[]),'--tools','',
  '--no-session-persistence','--strict-mcp-config','--disable-slash-commands','--no-chrome',
  '--max-turns','1','--output-format',...format,'--system-prompt',rules,'-p']
const nameOf=use=>claudeOffers.list.find(m=>m.id===use.model).name+(use.effort?' · '+use.effort:'')
// Stays online for the owner's own questions. The provider lets people script
// their own plan, it does not let them answer for others with it.
export async function keepClaude({seat,call,show,maxJobs,minutes,signal,invoke}){
  ensure(seat.provider==='claude')
  return stayOnline({seat,call,show,maxJobs,minutes,signal,alone:true,lanes:3,
    open:async({signal})=>{
      if(!claudePlan(await invoke([...flags,'auth','status'],'',signal)))throw refusal('login')
      return claudeOffers
    },
    reply:async({input,use,signal})=>{
      const run=use||claudeOffers.own
      show(tr`本条用 ${nameOf(run)}。`)
      return claudeAnswer(await invoke(asked(run,input.instructions,'stream-json','--verbose'),input.input,signal,600000),run.model)
    }})
}
// Runs one program in an empty folder, with nothing of this shell passed on.
function runner({bin,profile}){
  const cwd=mkdtempSync(join(tmpdir(),'ai-office-claude-'))
  const invoke=(args,input='',signal,limit=input?88000:16000)=>new Promise((resolve,reject)=>{
    const bad=()=>reject(Error('Claude unavailable'))
    const child=execFile(bin,args,{cwd,env:claudeEnv(profile),windowsHide:true,signal,
      timeout:limit,maxBuffer:4194304},(err,out)=>{
        // It also explains itself when it ends with an error.
        try{resolve(args.includes('stream-json')?out.split(/\r?\n/).filter(l=>l.trim()).map(l=>JSON.parse(l)):JSON.parse(out))}catch{bad()}
      })
    child.stdin.on('error',bad)
    child.stdin.end(input)
  })
  return {invoke,close:()=>{try{rmdirSync(cwd)}catch{/* never remove what is not empty */}}}
}
// ---- Finding the official program
const newest=(folder,depth=2)=>{
  // Versions sit side by side, the highest number is the current one.
  const byVersion=(a,b)=>b.localeCompare(a,'en',{numeric:true})
  try{
    for(const name of readdirSync(folder).sort(byVersion)){
      const direct=join(folder,name,'claude.exe')
      if(existsSync(direct))return direct
      const inner=depth>1&&statSync(join(folder,name)).isDirectory()&&newest(join(folder,name),depth-1)
      if(inner)return inner
    }
  }catch{/* not there */}
}
// The desktop app brings its own copy. Where that is depends on how the app came
// here and how old it is, and the place it uses now comes first.
const inApp=({APPDATA:roaming,LOCALAPPDATA:local})=>[
  local&&join(local,'Claude-Data','claude_pzs8sxrjxfjjc'),
  local&&join(local,'Packages','Claude_pzs8sxrjxfjjc','LocalCache','Roaming','Claude'),
  roaming&&join(roaming,'Claude')].map(d=>d&&newest(join(d,'claude-code')))
// Where its owner said it is, where Windows finds it, where the installer puts it,
// and where the desktop app keeps its own.
export function claudePlaces(env=process.env,home=homedir()){
  const path=(env.PATH||env.Path||'').split(';').map(d=>d.trim().replace(/^"|"$/g,'')).filter(d=>isAbsolute(d))
  return [...new Set([env.AI_OFFICE_CLAUDE,...path.map(d=>join(d,'claude.exe')),join(home,'.local','bin','claude.exe'),
    ...inApp(env)].filter(p=>p&&isAbsolute(p)&&existsSync(p)))]
}
const publisher=bin=>new Promise(resolve=>{
  const ps=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  execFile(ps,['-NoProfile','-NonInteractive','-Command',
    "$s=Get-AuthenticodeSignature -LiteralPath $env:AI_OFFICE_FILE;if($s.Status -eq 'Valid'){$s.SignerCertificate.Subject}"],
  {windowsHide:true,timeout:60000,encoding:'utf8',env:{...process.env,AI_OFFICE_FILE:bin}},(err,out)=>resolve(err?'':out.trim()))
})
export const byAnthropic=subject=>/^CN="Anthropic, PBC", O="Anthropic, PBC",/.test(subject)
// The signature is checked every time, so an update needs no new setup and a
// swapped file is not started.
export async function claudeProgram(){
  for(const bin of claudePlaces())if(byAnthropic(await publisher(bin)))return {bin,profile:process.env.CLAUDE_CONFIG_DIR||join(homedir(),'.claude')}
}
export const claudeThere=(env=process.env,home)=>claudePlaces(env,home).length>0
export async function onlineClaude(opts){
  if(process.platform!=='win32')throw refusal('system')
  const found=await claudeProgram()
  if(!found)throw refusal('missing')
  const {invoke,close}=runner(found)
  try{return await keepClaude({...opts,invoke})}
  finally{close()}
}
