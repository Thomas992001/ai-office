import './zh.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {stayOnline,steady,refusal,onStop} from '../agent-worker.mjs'
import {byAnthropic,claudeAnswer,claudeOffers,claudePlaces,claudeThere,keepClaude} from '../claude-code.mjs'
import {agyOffers,keepAntigravity} from '../antigravity.mjs'
import {bringUp,endOf} from '../up.mjs'

// Clients that stay online. The room, the programs and their answers are made
// up, nothing here starts a real client or reads a real seat.
const token='seat_'+'x'.repeat(43)
function room({provider='codex',jobs=[],owned=true,...self}={}){
  const seat={me:'bot1',provider,origin:'https://room.example',token},posts=[],reads=new Set()
  const state={me:'bot1',tasks:[{id:5,bot:'bot1',reviewer:'u1',status:'todo'}],users:[{id:'u1',name:'Ann',kind:'human',active:1},{id:'u2',name:'Ben',kind:'human',active:1},
    {id:'bot1',name:'Codex',kind:'bot',active:1,provider,owner:'u1',workerAt:0,...self}],
    jobs:jobs.map(({by='u1',task,...j})=>({id:j.id,version:1,bot:'bot1',author:by,reviewer:'u1',mode:'chat',status:'queued',...(task?{task:5}:{})}))}
  const inbox=jobs.map(({by,task,...j})=>({version:1,mode:'chat',channel:'general',author:'Ann',text:'question '+j.id,...(task?{task:{title:'Draft it'}}:{}),...j}))
  const call=async(path,b)=>{
    if(path==='state')return structuredClone(state)
    if(!b)reads.add(path)
    if(!b)return {jobs:structuredClone(inbox.filter(j=>state.jobs.find(x=>x.id===j.id).status==='queued')),...(owned&&path.includes('own=1')?{own:true}:{})}
    posts.push(b);const j=state.jobs.find(j=>j.id===b.id)
    if(j)j.status=b.action==='start'?'working':b.action==='watch'?j.status:'done'
    return {ok:true}
  }
  const did=action=>posts.filter(b=>b.action===action).map(b=>b.id)
  return {seat,state,posts,reads,call,did}
}
const stay=(r,more)=>stayOnline({seat:r.seat,call:r.call,show:()=>{},maxJobs:9,minutes:5,open:async()=>null,reply:async()=>({text:'ok'}),...more})
const why=async p=>{try{return (await p).end}catch(e){return e.why||e.message}}

test('an AI answers what its owner asked or allowed until its number is used up',async()=>{
  const r=room({jobs:[{id:1,by:'u2'},{id:2},{id:3,task:true},{id:4,guest:true},{id:5}]}),shown=[]
  const out=await stay(r,{maxJobs:3,show:s=>shown.push(s),open:async()=>({list:[{id:'a',name:'Alpha'}]})})
  assert.deepEqual([out.end,out.submitted,r.did('draft')],['count',3,[2,3,4]])
  assert.deepEqual([...r.reads],['worker?mine=1'])
  assert.match(shown[0],/Alpha.*同事来问，要你先同意.*最多 3 条或 5 分钟/)
})

test('a plan for its owner alone never sees what others asked, not even in an older room',async()=>{
  const jobs=[{id:1,guest:true},{id:2,room:'guest',kind:'guest',channel:'own',you:{name:'Codex',of:'Ann'}},{id:3}]
  const r=room({jobs}),heard=[]
  const out=await stay(r,{alone:true,maxJobs:1,reply:async({input})=>{heard.push(input.input);return {text:'ok'}}})
  assert.deepEqual([out.end,r.did('start'),r.did('draft')],['count',[3],[3]])
  assert.equal(heard.length,1);assert.match(heard[0],/question 3/)
  assert.deepEqual([...r.reads],['worker?mine=1&own=1'])
  const old=room({jobs,owned:false});assert.equal(await why(stay(old,{alone:true})),'old');assert.deepEqual(old.did('start'),[])
})

test('it says why it went offline, and trouble never turns into a second try with the same words',async()=>{
  const second=room({workerAt:Date.now()-5000});assert.equal(await why(stay(second)),'busy');assert.deepEqual(second.posts,[],'the first window stays online')
  for(const [self,more] of [[{active:0}],[{owner:'nobody'}],[{},{seat:{...room().seat,provider:'claude'}}]])assert.equal(await why(stay(room(self),more)),'gone')
  const closed=room({jobs:[{id:1}]});assert.equal(await why(stay(closed,{open:async()=>{throw refusal('login')}})),'login');assert.deepEqual(closed.posts,[{action:'leave'}])
  const jobs=[1,2,3,4,5,6].map(id=>({id}))
  let r=room({jobs});assert.equal(await why(stay(r,{reply:async()=>{throw refusal('unsafe')}})),'unsafe');assert.deepEqual([r.did('start'),r.did('draft')],[[1],[]])
  r=room({jobs});assert.equal(await why(stay(r,{reply:async()=>{throw Error('?')}})),'trouble');assert.deepEqual([r.did('start'),r.did('fail')],[[1,2,3],[1,2,3]])
  // One good answer in between, or a reason everybody understands, is no pattern.
  r=room({jobs});let n=0;assert.equal(await why(stay(r,{maxJobs:6,reply:async()=>{if(++n%3)throw Error('?');return {text:'ok'}}})),'count')
  r=room({jobs});assert.equal(await why(stay(r,{maxJobs:6,reply:async()=>{throw refusal('quota')}})),'count');assert.deepEqual([...new Set(r.posts.filter(b=>b.action==='fail').map(b=>b.why))],['quota'])
  // The answer that cost extra is handed in, nothing follows it.
  r=room({jobs});assert.equal(await why(stay(r,{reply:async()=>({text:'ok',last:'credits'})})),'credits');assert.deepEqual([r.did('start'),r.did('draft')],[[1],[1]])
  assert.equal(r.posts.find(b=>b.action==='draft').last,undefined)
})

test('closing the window stops what is running and tells the room',async()=>{
  const r=room({jobs:[{id:1},{id:2}]}),stop=new AbortController()
  const out=await stay(r,{signal:stop.signal,reply:({signal})=>new Promise((resolve,reject)=>{signal.addEventListener('abort',()=>reject(Error('aborted')));stop.abort()})})
  assert.deepEqual([out.end,r.did('start')],['stopped',[1]]);assert.deepEqual(r.posts.slice(-2),[{action:'fail',id:1,version:1,why:'away'},{action:'leave'}])
  const before=['SIGINT','SIGHUP'].map(s=>process.listenerCount(s));let n=0
  const off=onStop(()=>n++);process.emit('SIGHUP');assert.equal(n,1);assert.equal(process.listenerCount('SIGINT'),before[0]+1)
  off();assert.deepEqual(['SIGINT','SIGHUP'].map(s=>process.listenerCount(s)),before)
})

test('a gap in the connection is bridged, a refusal ends the request',async t=>{
  const gap=Object.assign(Error('gap'),{away:true});let n=0
  assert.equal(await steady(async()=>{if(++n<4)throw gap;return 'back'},undefined,1),'back');assert.equal(n,4)
  n=0;await assert.rejects(steady(async()=>{n++;throw gap},undefined,1,5),/gap/);assert.equal(n,4)
  n=0;await assert.rejects(steady(async()=>{n++;throw Error('no')},undefined,1),/no/);assert.equal(n,1)
  // While a model writes, the room is asked every three seconds whether the question still stands.
  t.mock.timers.enable({apis:['setInterval']})
  const soon=()=>new Promise(resolve=>setTimeout(resolve,20))
  for(const [trouble,end] of [[gap,'draft'],[Object.assign(Error('changed'),{status:409}),undefined],[Object.assign(Error('revoked'),{status:401}),'fail']]){
    const r=room({jobs:[{id:1}]});let finish
    const call=async(path,b)=>{if(b?.action==='watch')throw trouble;return r.call(path,b)}
    const run=stay(r,{call,maxJobs:1,reply:({signal})=>new Promise((resolve,reject)=>{finish=()=>resolve({text:'ok'});signal.addEventListener('abort',()=>reject(Error('aborted')))})})
    while(!finish)await soon()
    t.mock.timers.tick(3000);await soon();finish();await run
    assert.equal(r.posts.find(b=>['draft','fail'].includes(b.action))?.action,end)
  }
})

// ---- One window for all of them
const script=(...steps)=>{let n=0;return async o=>{const s=steps[Math.min(n++,steps.length-1)];if(s instanceof Error)throw s;return typeof s==='string'?{end:s}:s}}
const lost=Object.assign(Error('no room'),{away:true})
async function all(list,{confirm=null,help=null,memory={},cancel,pass}={}){
  const shown=[],naps=[],runs={},stop=new AbortController()
  const seats=list.map(({alias,provider='codex',name=alias,origin='https://a.example',me=alias,look,fresh})=>({alias,fresh,seat:{provider,origin,me},
    call:async()=>{const e=look?.();if(e)throw e;return {users:[{id:me,name}]}}}))
  await bringUp({seats,signal:stop.signal,confirm,help,show:s=>shown.push(s.replace(/^\d\d:\d\d {2}/,'')),
    remember:{get:k=>memory[k],set:(k,v)=>{memory[k]=v}},
    clientOf:async seat=>{const x=list.find(x=>(x.me||x.alias)===seat.me);return x.whole||x.run&&{label:'label',...x.client,run:async o=>{runs[x.alias]=(runs[x.alias]||0)+1;return x.run(o)}}},
    nap:async ms=>{naps.push(ms);pass?.(ms);if(cancel&&naps.length>=cancel)stop.abort()}})
  return {shown,naps,runs,memory,lines:name=>shown.filter(s=>s.startsWith(name+' · ')).map(s=>s.slice(name.length+3))}
}
test('every AI goes online by itself, and trouble with one does not stop the others',async()=>{
  let n=0
  const r=await all([{alias:'one',name:'Codex\u001b[2J',run:script('count')},{alias:'two',look:()=>++n>1&&n<6?lost:null,run:script('time')},
    {alias:'again',me:'one',run:script('count')},{alias:'other',provider:'other'},{alias:'gone',run:script(Object.assign(Error('x'),{status:401}))}])
  assert.deepEqual(r.runs,{one:1,two:1,gone:1});assert.deepEqual(r.naps,[5000,10000,20000,40000])
  assert.deepEqual(r.lines('two'),[endOf('offline'),endOf('time')],'the same trouble is told once')
  assert.deepEqual(r.lines('Codex[2J'),[endOf('count')]);assert.deepEqual(r.lines('gone'),[endOf('gone')])
  assert.match(r.shown.find(s=>s.startsWith('  other')),/CLIENT/);assert.equal(r.shown.at(-1),'都下线了。')
})
test('it waits longer each time, tries again when that can help, and gives up when it cannot',async t=>{
  let r=await all([{alias:'a',look:()=>lost,run:script('count')}],{cancel:9})
  assert.deepEqual(r.naps,[5,10,20,40,80,160,300,300,300].map(s=>s*1000));assert.deepEqual(r.runs,{});assert.equal(r.lines('a').length,1)
  r=await all([{alias:'a',run:script(refusal('login'),refusal('login'),{end:'count',submitted:2})}])
  assert.deepEqual([r.naps,r.lines('a')],[[120000,120000],[endOf('login'),endOf('count')]])
  // A window that was cut off looks online for a moment, only a second one lasts.
  t.mock.timers.enable({apis:['Date']});const pass=ms=>t.mock.timers.tick(ms),wait='上一个窗口还没有断开，稍等一下。'
  r=await all([{alias:'a',run:script('busy','busy','count')}],{pass});assert.deepEqual([r.naps,r.lines('a')],[[15000,15000],[wait,endOf('count')]])
  r=await all([{alias:'a',run:script(...Array(8).fill('busy'),'count')}],{pass});assert.deepEqual([r.naps,r.lines('a')],[[...Array(6).fill(15000),60000,60000],[wait,endOf('busy'),endOf('count')]])
  r=await all([{alias:'a',run:script('trouble','busy','count')}]);assert.deepEqual([r.naps,r.lines('a')],[[600000,15000],[endOf('trouble'),endOf('count')]])
  r=await all([{alias:'a',run:script('trouble')}]);assert.deepEqual([r.runs.a,r.lines('a')],[3,[endOf('trouble'),endOf('broken')]])
  r=await all([{alias:'a',run:script('trouble','trouble',{end:'trouble',submitted:1},'trouble','unsafe')}]);assert.deepEqual([r.runs.a,r.lines('a').at(-1)],[5,endOf('unsafe')])
  r=await all([{alias:'a',run:script('credits')}]);assert.deepEqual([r.runs.a,r.naps],[1,[]])
  r=await all([{alias:'a',run:script(Error('?'),'stopped')}]);assert.deepEqual([r.runs.a,r.lines('a')],[2,[endOf('failed')]])
  // A program that knows better says how to get it, and which file is in its way.
  r=await all([{alias:'a',client:{hints:{missing:'Get it here'}},run:script(refusal('missing'),Object.assign(refusal('rules'),{at:'C:\\x\\GEMINI.md\u001b[2J'}),'count')}])
  assert.deepEqual(r.lines('a'),['Get it here',endOf('rules')+' 找到的是：C:\\x\\GEMINI.md[2J',endOf('count')])
})
test('a plan that could cost extra is confirmed once, on this computer',async()=>{
  const seat={alias:'c',client:{ask:'Is extra usage off?',no:'Not now'},run:script('count')},asked=[]
  const yes=async q=>{asked.push(q);return true}
  let r=await all([seat],{confirm:yes});assert.equal(r.runs.c,1);assert.deepEqual(asked,['c · Is extra usage off?'])
  const memory=r.memory;assert.deepEqual(Object.keys(memory),['https://a.example c']);assert(!JSON.stringify(memory).includes('seat_'))
  r=await all([seat],{confirm:yes,memory});assert.equal(r.runs.c,1);assert.equal(asked.length,1)
  r=await all([seat],{confirm:async()=>false});assert.deepEqual([r.runs,r.lines('c'),r.memory,r.shown.at(-1)],[{},['Not now'],{},'没有可以上线的 AI。'])
  r=await all([seat]);assert.deepEqual(r.runs,{});assert.match(r.lines('c')[0],/一键启动/)
})

test('somebody at the window is helped to a missing program, once for all AIs that use it',async()=>{
  const helped=[],shared={label:'label',ready:async o=>{helped.push([o.name,o.full,o.show]);throw Error('trouble while helping')},run:script('missing','count')}
  const a={alias:'a',whole:shared},b={alias:'b',whole:shared},memory={}
  let r=await all([a,b],{help:{show:'here'},memory});assert.deepEqual(helped,[['“a”、“b”',false,'here']],'an ordinary start stays quick')
  assert.deepEqual(Object.values(memory),['missing'],'what was missing is looked at closely the next time')
  shared.run=script('count');helped.length=0;r=await all([a,b],{help:{},memory});assert.deepEqual([helped[0][1],Object.values(memory).filter(Boolean)],[true,[]])
  helped.length=0;await all([{...a,fresh:true}],{help:{}});assert.equal(helped[0][1],true)
  helped.length=0;await all([a]);assert.deepEqual(helped,[],'without a person there is nobody to ask')
})

// ---- Claude Code on its owner's plan
const session={loggedIn:true,authMethod:'claude.ai',apiProvider:'firstParty',subscriptionType:'pro'}
const events=(more={},limit)=>[{type:'system',subtype:'init',tools:[]},...(limit?[{type:'rate_limit_event',rate_limit_info:limit}]:[]),
  {type:'result',subtype:'success',is_error:false,num_turns:1,stop_reason:'end_turn',modelUsage:{'claude-opus-5-6':{}},result:'Done.',...more}]
test('a Claude answer is taken only when it is complete, and a full plan is told apart',()=>{
  assert.deepEqual(claudeAnswer(events(),'opus'),{text:'Done.',model:'claude-opus-5-6'})
  assert.deepEqual(claudeAnswer(events({},{status:'allowed',isUsingOverage:false}),'opus'),{text:'Done.',model:'claude-opus-5-6'})
  assert.equal(claudeAnswer(events({},{status:'allowed',isUsingOverage:true}),'opus').last,'credits')
  const fails=(list,why)=>assert.throws(()=>claudeAnswer(list,'opus'),e=>(assert.equal(e.why,why),true))
  fails(events({is_error:true,result:"You've hit your session limit · resets 3pm"}),'quota')
  fails(events({is_error:true,api_error_status:429,result:'x'}),'quota')
  fails(events({is_error:true,stop_reason:'stop_sequence',result:'Not logged in · Please run /login'}),'login')
  fails(events({is_error:true,api_error_status:404,result:'x'}),'model')
  for(const list of [events({is_error:true,result:'x'}),events({num_turns:2}),events({modelUsage:{'claude-haiku-5-5':{}}}),events({result:''}),[],
    [{type:'system',subtype:'init',tools:['Bash']},...events().slice(1)]])fails(list,undefined)
})
test('Claude stays online for its owner alone, with words only and never with an API key',async()=>{
  const jobs=[{id:1,guest:true},{id:2,use:{model:'opus',effort:'high'}},{id:3}],calls=[]
  const invoke=async(args,input)=>{if(!input)return session;calls.push({args,input});return events({modelUsage:{['claude-'+args[args.indexOf('--model')+1]+'-5']:{}}})}
  const r=room({provider:'claude',jobs}),out=await keepClaude({seat:r.seat,call:r.call,show:()=>{},maxJobs:2,minutes:5,invoke})
  assert.deepEqual([out.end,out.submitted,r.did('draft')],['count',2,[2,3]])
  const after=(args,flag)=>args.includes(flag)?args[args.indexOf(flag)+1]:null
  assert.deepEqual(calls.map(c=>[after(c.args,'--model'),after(c.args,'--effort'),after(c.args,'--tools'),after(c.args,'--output-format')]),[['opus','high','','stream-json'],['sonnet',null,'','stream-json']])
  assert(calls.every(c=>c.args.includes('--safe-mode')&&c.args.includes('--no-session-persistence')&&!JSON.stringify(c).includes(token)))
  assert.deepEqual(r.posts.find(b=>b.action==='models').list,claudeOffers.list)
  for(const wrong of [{loggedIn:false},{authMethod:'api_key'},{apiProvider:'bedrock'},{subscriptionType:'team'},{subscriptionType:null}]){
    const r=room({provider:'claude',jobs});assert.equal(await why(keepClaude({seat:r.seat,call:r.call,show:()=>{},maxJobs:2,minutes:5,invoke:async()=>({...session,...wrong})})),'login')
    assert.deepEqual(r.posts,[{action:'leave'}])
  }
})
test('Claude Code is found wherever it was put, the newest first, and only its publisher counts',t=>{
  const home=mkdtempSync(join(tmpdir(),'synthetic-up-'));t.after(()=>rmSync(home,{recursive:true}))
  const put=(...path)=>{const file=join(home,...path);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,'');return file}
  const app=['roaming','Claude','claude-code'],empty=join(home,'empty');put(...app,'2.1.12','claude.exe');put(...app,'2.1.99','aa','claude.exe')
  const desktop=put(...app,'2.1.100','bb','claude.exe'),native=put('.local','bin','claude.exe'),path=put('tools','claude.exe'),own=put('elsewhere','claude.exe')
  const env={PATH:dirname(path)+';relative;'+dirname(path),APPDATA:join(home,'roaming')}
  assert.deepEqual(claudePlaces(env,home),[path,native,desktop])
  // The app from the store keeps it elsewhere, and a newer one elsewhere again.
  const local=(...p)=>put('local',...p,'claude-code','3.0.1','cc','claude.exe'),packed=local('Packages','Claude_pzs8sxrjxfjjc','LocalCache','Roaming','Claude'),now=local('Claude-Data','claude_pzs8sxrjxfjjc')
  assert.deepEqual(claudePlaces({...env,LOCALAPPDATA:join(home,'local')},home),[path,native,now,packed,desktop]);assert(claudeThere({LOCALAPPDATA:join(home,'local')},empty))
  // The one its owner named comes before all others.
  assert.deepEqual(claudePlaces({...env,AI_OFFICE_CLAUDE:own},home),[own,path,native,desktop])
  assert.deepEqual(claudePlaces({AI_OFFICE_CLAUDE:'claude.exe'},empty),[])
  assert(claudeThere({AI_OFFICE_CLAUDE:own},empty));assert(!claudeThere({},empty))
  const subject='CN="Anthropic, PBC", O="Anthropic, PBC", L=San Francisco, S=California, C=US'
  assert(byAnthropic(subject))
  for(const bad of ['','CN=Someone, O="Anthropic, PBC"','CN="Anthropic, PBC"','X '+subject,subject.replace('PBC"','LLC"')])assert(!byAnthropic(bad),bad)
})

// ---- Antigravity
test('model names and depths are told apart, and only the ones on the list can run',async()=>{
  const lines=['gemini-4-neon-low','gemini-4-neon-medium','gemini-4-neon-high','gemini-3-5-flash-high','gemini-3-5-flash-low','gemini-tiny','claude-opus-5-5-medium','gpt-6-high','']
  const o=agyOffers('gemini',lines)
  assert.deepEqual(o.list.map(m=>[m.id,m.name,m.efforts,m.effort]),[['gemini-4-neon','Gemini 4 Neon',['low','medium','high'],'medium'],['gemini-3-5-flash','Gemini 3.5 Flash',['high','low'],'high'],['gemini-tiny','Gemini Tiny',[],undefined]])
  assert.deepEqual(o.own,{model:'gemini-3-5-flash',effort:'high'});assert.equal(agyOffers('gemini',['gpt-6']),null)
  assert.deepEqual(agyOffers('claude',lines).own,{model:'claude-opus-5-5',effort:'medium'})
  const use=(model,effort)=>({use:{model,effort}}),calls=[];let left=.9
  const r=room({provider:'gemini',jobs:[{id:1,...use('gemini-4-neon','low')},{id:2},{id:3,...use('gemini-tiny')},{id:4,guest:true},{id:5}]})
  const run=async(args,input)=>{
    if(args[0]==='models')return lines.map(l=>l+'  Some name').join('\r\n')
    if(args[0]==='usage')return JSON.stringify({status:'SUCCESS',command:{data:{groups:[{name:'Gemini Models',buckets:['weekly','5h'].map(window=>({window,remaining_fraction:left}))}]}}})
    calls.push([args[args.indexOf('--model')+1],JSON.parse(input).message.content]);if(calls.length===3)left=.1
    return JSON.stringify({event:'result',result:{status:'SUCCESS',response:'x'.repeat(5000)}})
  }
  const out=await keepAntigravity({seat:r.seat,call:r.call,show:()=>{},maxJobs:4,minutes:5,run})
  assert.deepEqual([out.end,r.did('draft'),r.posts.filter(b=>b.action==='fail').map(b=>[b.id,b.why])],['count',[1,2,3],[[5,'quota']]])
  assert.deepEqual(calls.map(c=>c[0]),['gemini-4-neon-low','gemini-3-5-flash-high','gemini-tiny']);assert(calls.every(c=>!c[1].includes(token)))
})

test('without any paired AI the command says how to begin, and keeps its hands off everything else',async t=>{
  const home=mkdtempSync(join(tmpdir(),'synthetic-up-'));t.after(()=>rmSync(home,{recursive:true}))
  const root=dirname(dirname(fileURLToPath(import.meta.url)))
  const {code,err}=await new Promise(resolve=>execFile(process.execPath,[join(root,'client.mjs'),'up'],{cwd:home,windowsHide:true,timeout:20000,env:{...process.env,HOME:home,USERPROFILE:home,LOCALAPPDATA:home}},
    (e,out,err)=>resolve({code:e?.code??0,err})))
  assert.equal(code,1);assert.match(err,/还没有配对过 AI/)
})
