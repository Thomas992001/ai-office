import './zh.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import {spawn} from 'node:child_process'
import {createHash,randomBytes} from 'node:crypto'
import {makeRoom} from '../server.mjs'
import {makeClient} from '../client.mjs'
import {localModels,onlineLocal} from '../local.mjs'
import {together,tools} from '../solo.mjs'
import {speak} from '../words.mjs'

// One person, one window. The programs, their models and the window are made up,
// only the room is a real one. No AI of whoever runs this is looked for or asked.
// Everything is closed before the folder it was using goes, and all of it in one go.
const after=new WeakMap(),later=(t,fn)=>{if(!after.has(t)){after.set(t,[]);t.after(async()=>{for(const f of after.get(t).reverse())await f()})}after.get(t).push(fn)}
const folder=t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synthetic-solo-'));later(t,()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:8}));return dir}
const until=async(what,ms=30_000)=>{for(const end=Date.now()+ms;Date.now()<end;){const x=await what();if(x)return x;await new Promise(r=>setTimeout(r,40))}throw Error('waited in vain for '+what)}
// Answers like Ollama and LM Studio do.
async function models(t,ids,answer='一句来自本机的回答'){
 const got=[],s=http.createServer(async(req,res)=>{
  let text='';for await(const c of req)text+=c;got.push([req.url,text&&JSON.parse(text)])
  res.setHeader('content-type','application/json')
  if(req.url==='/v1/models')return res.end(JSON.stringify({object:'list',data:ids.map(id=>({id,object:'model'}))}))
  res.end(JSON.stringify({choices:[{index:0,finish_reason:'stop',message:{role:'assistant',content:answer}}]}))
 })
 await new Promise(r=>s.listen(0,'127.0.0.1',r));later(t,()=>{s.close();s.closeAllConnections()})
 return {port:s.address().port,got}
}
async function office(t){
 const dir=folder(t),room=makeRoom({dir,starter:false}),url=await room.start();later(t,()=>room.close())
 const ticket=()=>{const code=randomBytes(32).toString('base64url');fs.writeFileSync(path.join(dir,'owner-'+createHash('sha256').update(code).digest('hex')),'');return code}
 const headers={origin:url,'x-room':'1','content-type':'application/json'}
 const api=async(p,body)=>{const r=await fetch(url+'/api/'+p,{method:body?'POST':'GET',headers,body:body&&JSON.stringify(body)}),d=await r.json();assert.equal(r.status,200,d.error);const set=r.headers.getSetCookie();if(set.length)headers.cookie=set.map(c=>c.split(';')[0]).join('; ');return d}
 await api('bootstrap',{code:ticket()})
 return {url,ticket,api,bots:async()=>(await api('state')).users.filter(u=>u.kind==='bot')}
}
// A window with somebody at it. `kept` and `memory` are what this computer remembers.
function person(o,{there={},answers=[],kept=[],memory={},bring}={}){
 const said=[],steps=[],asked=[],next=q=>{asked.push(q);if(!answers.length)throw Error('nobody answers: '+q);return answers.shift()},say=speak('zh')
 const use={codex:()=>!!there.codex,claude:()=>!!there.claude,gemini:()=>there.gemini||false,local:async()=>there.local||null,
  desk:async url=>({show:s=>said.push(s),ask:async q=>next(q),confirm:async q=>/^y$/.test(next(q)),remember:{get:k=>memory[k],set:(k,v)=>{memory[k]=v}},
   seats:kept.filter(s=>s.seat.origin===url),keep:async tokens=>Promise.all(tokens.map(async token=>{
    const {me,users}=await makeClient({origin:url,token}).workerCall('state'),bot=users.find(u=>u.id===me),s={alias:me,seat:{origin:url,token,me,provider:bot.provider},call:makeClient({origin:url,token}).workerCall};kept.push(s);return s}))}),
  bring:async b=>{steps.push(b.seats.map(s=>s.seat.provider+(s.fresh?' new':'')).join(', '));await b.begin(b.seats.length);await bring?.(b)}}
 const go=()=>together({url:o.url,lang:'zh',say,ticket:o.ticket,open:async()=>{steps.push('page')},use})
 return {go,said,steps,asked,answers,kept,memory,there,use}
}

test('models of this computer are found, and only those that can talk and run here',async t=>{
 const one=await models(t,['llama3.2:3b','nomic-embed-text','whisper-large','qwen3:32b-cloud','bge-m3','qwen/qwen3-4b','a b','llama3.2:3b']),none=await models(t,['mxbai-embed-large'])
 assert.deepEqual(await localModels({ports:[one.port]}),{port:one.port,models:['llama3.2:3b','qwen/qwen3-4b']})
 assert.deepEqual(await localModels({ports:[none.port,one.port]}),{port:one.port,models:['llama3.2:3b','qwen/qwen3-4b']})
 assert.equal(await localModels({ports:[none.port]}),null)
 const web=http.createServer((_,res)=>res.end('<html>')).listen(0,'127.0.0.1');later(t,()=>{web.close();web.closeAllConnections()});await new Promise(r=>web.once('listening',r))
 assert.equal(await localModels({ports:[web.address().port]}),null,'some other page is no model')
 const many=await models(t,Array.from({length:60},(_,i)=>'m'+i));assert.equal((await localModels({ports:[many.port]})).models.length,24)
 assert.deepEqual(one.got.map(g=>g[0]),['/v1/models','/v1/models'],'nothing is asked before somebody wants an answer')
})

test('a model of this computer works in the room until it is told to stop',async t=>{
 const o=await office(t),m=await models(t,['small','large']),{token,id}=await o.api('bot',{id:'local'}),call=makeClient({origin:o.url,token}).workerCall,stop=new AbortController(),shown=[]
 const seat={origin:o.url,me:id,provider:'local'},end=onlineLocal({seat,call,show:s=>shown.push(s),maxJobs:200,minutes:720,signal:stop.signal,find:()=>localModels({ports:[m.port]})})
 await until(async()=>(await o.api('state')).models[id]?.list?.length===2)
 await o.api('own',{action:'say',text:'你好，介绍一下你自己',to:[{bot:id,model:'large'}]})
 const talk=await until(async()=>{const d=await o.api('own');return (await o.api('own?talk='+d.talks[0].id)).posts?.find(p=>p.author===id)})
 assert.match(talk.text,/一句来自本机的回答/);assert.equal(m.got.at(-1)[1].model,'large')
 stop.abort();assert.equal((await end).end,'stopped');assert.match(shown[0],/在线了，网页里可以选 small、large/)
 assert.equal((await onlineLocal({seat,call,show(){},maxJobs:200,minutes:720,find:async()=>null}).catch(e=>e)).why,'missing')
})

test('the AIs of this computer are asked about once, paired by the room and brought in every time after that',async t=>{
 const o=await office(t),before=(await o.api('state')).users.length,devices=(await o.api('account')).sessions.length
 const p=person(o,{there:{codex:true,claude:true,local:{port:1,models:['a','b','c','d']}},answers:['7','y']})
 assert.equal(await p.go(),true)
 assert.deepEqual(p.steps,['codex new, claude new, local new','page'],'the page opens when nothing is left to ask')
 assert.deepEqual(p.said.slice(0,5),['这台电脑上有可以上班的 AI：','  1  Codex，用你的 ChatGPT 套餐','  2  Claude Code，用你的 Claude 套餐','  3  本机模型，不花钱，也不出这台电脑（a、b、c 等 4 个）','让它们进群上班吗？它们只听你派活，别人来问，要你先点头。'])
 assert.equal(p.asked.length,2,'an answer that means nothing is asked for again');assert(p.said.includes('接好了。以后打开这个窗口，它们就直接上班。'))
 const bots=await o.bots();assert.deepEqual(bots.filter(b=>b.paired).map(b=>b.id).sort(),['claude','codex','local']);assert.equal((await o.api('state')).users.length,before,'it took the seats that were waiting')
 assert.equal((await o.api('account')).sessions.length,devices,'its own way in is closed again');assert(!JSON.stringify([p.said,p.asked]).includes('seat_'))
 // From then on there is nothing to answer.
 const again=person(o,{there:p.there,kept:p.kept,memory:p.memory});await again.go()
 assert.deepEqual([again.steps,again.asked,again.said],[['codex, claude, local','page'],[],[]])
 // One that was installed later is offered on its own.
 const more=person(o,{there:{...p.there,gemini:'app'},kept:p.kept,memory:p.memory,answers:['y']});await more.go()
 assert.equal(more.said[1],'  Antigravity，用你的 Google 套餐（还要装它的命令行程序，会带你装）','what is still missing is said before the answer')
 assert.deepEqual(more.steps,['codex, claude, local, gemini new','page']);assert.match(more.asked[0],/让它进群上班吗/)
})

test('a no is kept, and there is a way back',async t=>{
 const o=await office(t),p=person(o,{there:{codex:true,claude:true},answers:['']})
 assert.equal(await p.go(),false);assert.deepEqual(p.steps,['page']);assert.match(p.said.at(-1),/以后也能来/);assert.equal((await o.bots()).filter(b=>b.paired).length,0)
 // The page does not wait for the same question twice.
 p.answers.push('2');await p.go();assert.deepEqual(p.steps,['page','page','claude new'])
 p.steps.length=0;await p.go();assert.deepEqual([p.steps,p.asked.length],[['claude','page'],2],'with somebody at work it is not asked again')
 // “Connect a client” on the page is that way back.
 await o.api('bot',{id:'codex'});p.answers.push('y');p.steps.length=0;await p.go();assert.deepEqual([p.steps,p.asked.length],[['claude, codex new','page'],3])
 assert.deepEqual((await o.bots()).filter(b=>b.paired).map(b=>b.id).sort(),['claude','codex'])
})

test('an AI on another computer keeps its seat, even while it is away, and the new one gets its own',async t=>{
 const o=await office(t),{token}=await o.api('bot',{id:'claude'}),call=makeClient({origin:o.url,token}).workerCall
 await call('worker',{action:'heartbeat'});await call('worker',{action:'leave'})
 const p=person(o,{there:{claude:true},answers:['y']});await p.go();assert.deepEqual(p.steps,['claude new','page'])
 assert.deepEqual((await o.bots()).filter(b=>b.provider==='claude').map(b=>b.name),['Claude','Claude 2']);assert.equal((await call('state')).me,'claude','the first one is still in')
 // Trouble while pairing is said, and the page opens all the same.
 const q=person(o,{there:{gemini:true},answers:['y']});q.go=()=>together({url:o.url,lang:'zh',say:speak('zh'),ticket:()=>'spent',open:async()=>{q.steps.push('page')},use:q.use});await q.go()
 assert.deepEqual(q.steps,['page']);assert.match(q.said.at(-1),/^没有接上。/)
})

test('without any AI it says which ones there are, and still opens the page',async t=>{
 const o=await office(t),p=person(o);assert.equal(await p.go(),false);assert.deepEqual([p.steps,p.asked,p.said.length],[['page'],[],1]);assert.match(p.said[0],/Ollama/)
 assert.deepEqual(Object.keys(tools).sort(),['bring','claude','codex','desk','gemini','local'])
})

// The real programs from the first start to an answer, in a home that is thrown away.
test('one start brings a new room, its owner and a model of this computer together',{timeout:120_000},async t=>{
 const dir=folder(t),m=await models(t,['tiny:1b']),port=await new Promise(done=>{const s=net.createServer().listen(0,'127.0.0.1',()=>{const {port}=s.address();s.close(()=>done(port))})}),win=process.platform==='win32'
 // Plays the window and the browser: the page it is told to open is reported instead.
 const script=`import cp from 'node:child_process';import {EventEmitter} from 'node:events';import {syncBuiltinESMExports} from 'node:module'
  const real=cp.spawn;cp.spawn=(cmd,args,o)=>/^(?:explorer\\.exe|open|xdg-open)$/.test(cmd)?(process.send({page:args[0]}),Object.assign(new EventEmitter(),{unref(){}})):real(cmd,args,o);syncBuiltinESMExports()
  for(const tty of [process.stdin,process.stdout,process.stderr])Object.defineProperty(tty,'isTTY',{value:true});process.argv[2]='open';process.on('message',()=>process.emit('SIGINT'))
  await import(${JSON.stringify(new URL('../start.mjs',import.meta.url).href)});process.disconnect()`
 const {ROOM_LANG,ROOM_OWNER,ROOM_AIS,ROOM_WINDOW,AI_OFFICE_LANG,AI_OFFICE_CLAUDE,AI_OFFICE_AGY,...clean}=process.env
 const env={...clean,USERPROFILE:dir,HOME:dir,APPDATA:path.join(dir,'Roaming'),LOCALAPPDATA:path.join(dir,'Local'),PATH:win?path.join(process.env.SystemRoot,'System32'):'/usr/bin:/bin',Path:undefined,ROOM_PORT:String(port),AI_OFFICE_LOCAL:String(m.port)}
 const child=spawn(process.execPath,['--no-warnings','--input-type=module','-e',script],{env,stdio:['pipe','pipe','pipe','ipc'],windowsHide:true}),over=new Promise(r=>child.on('exit',r))
 let said='',page='';for(const s of [child.stdout,child.stderr])s.setEncoding('utf8').on('data',d=>{said+=d});child.on('message',m=>{page=m.page})
 const sees=re=>until(()=>{if(child.exitCode!=null)throw Error('it ended:\n'+said);return re.test(said)},60_000)
 later(t,async()=>{
  child.kill();await over
  const file=path.join(dir,'.ai-office-host',String(port),'active'),pid=fs.existsSync(file)&&Number(fs.readFileSync(file,'utf8'))
  if(pid)await until(()=>{try{return !process.kill(pid)}catch{return true}})
 })
 await sees(/\(\d\) > /);child.stdin.write('1\n')
 await sees(/tiny:1b[^]*直接按回车 > /);assert.equal(page,'','the page would hide the question');child.stdin.write('y\n')
 await sees(/接好了/);assert.doesNotMatch(said,/> yy/,'only one question listens to the keyboard')
 await until(()=>page);const url='http://127.0.0.1:'+port,headers={origin:url,'x-room':'1','content-type':'application/json'},code=new URLSearchParams(new URL(page).hash.slice(1)).get('owner')
 const api=async(p,body)=>{const r=await fetch(url+'/api/'+p,{method:body?'POST':'GET',headers,body:body&&JSON.stringify(body)}),d=await r.json();assert.equal(r.status,200,d.error);const set=r.headers.getSetCookie();if(set.length)headers.cookie=set.map(c=>c.split(';')[0]).join('; ');return d}
 await api('bootstrap',{code});await sees(/在线了，网页里可以选 tiny:1b/);await until(async()=>(await api('state')).models.local?.list?.length)
 await api('own',{action:'say',text:'在吗',to:[{bot:'local',model:'tiny:1b'}]});const {talks}=await api('own')
 assert.match((await until(async()=>(await api('own?talk='+talks[0].id)).posts.find(p=>p.author==='local'))).text,/一句来自本机的回答/)
 child.send('stop');assert.equal(await over,0,said);assert.match(said,/都下线了[^]*工作群还开着/);assert((await fetch(url+'/ready')).ok);assert(!said.includes('seat_'))
 // The seat is kept, protected on Windows, and works for the one-click start of the client as well.
 const seat=fs.readFileSync(path.join(dir,'.ai-office','seat-local.json'),'utf8');assert.equal(!!JSON.parse(seat).dpapi,win);assert.equal(seat.includes('seat_'),!win)
})
