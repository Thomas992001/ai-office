import './zh.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import https from 'node:https'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { setTimeout as delay } from 'node:timers/promises'
import { runWorker, launchWorker, limits } from '../agent-worker.mjs'

const job = {id:6,version:'v1',mode:'chat',root:true,channel:'general',author:'Ana',
  text:'帮我确认方案。',context:[{author:'Ben',text:'历史资料',irrelevant:'hidden'}],
  people:[{id:'worker1',name:'Local',kind:'bot',owner:'ana'},{id:'ana',kind:'human',name:'Ana'}],
  private:'not-for-llm'}
const loop = content => ({model:'actual:2',choices:[{finish_reason:'stop',message:{
  role:'assistant',content,reasoning_content:'never-transmit'}}]})
function session(jobs=[job],onPost=()=>{}) {
  const posts = []
  const call = async (path,b) => {
    assert.equal(path,'worker')
    if (!b) return {jobs}
    posts.push(b)
    await onPost(b)
    return {ok:true}
  }
  return {posts,call}
}
async function local(t,handler) {
  const received = []
  const server = http.createServer(async(req,res)=>{
    let body=''
    req.setEncoding('utf8')
    for await (const chunk of req) body+=chunk
    received.push({url:req.url,auth:req.headers.authorization,body:JSON.parse(body)})
    const result = await handler(received.length,res)
    if (res.writableEnded) return
    res.writeHead(200,{'content-type':'application/json'})
    res.end(JSON.stringify(result))
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  return {received, config:{provider:'local',model:'alias',localPort:server.address().port}}
}
test('Web worker keeps member identities and group context separate and submits only a reviewed draft',async t=>{
  const {received,config} = await local(t,()=>loop('草稿'))
  const {posts,call} = session()
  const result = await runWorker({...config,call})
  assert.deepEqual(result,{attempted:1,submitted:1,failed:0,stale:0})
  assert.equal(received[0].url,'/v1/chat/completions')
  assert.equal(received[0].auth,undefined)
  const {messages,tools}=received[0].body
  assert.equal(tools,undefined)
  assert.match(messages[0].content,/多人工作群/)
  assert.match(messages[0].content,/不在与主管私聊/)
  assert.deepEqual(JSON.parse(messages[1].content),{channel:'general',context:[{author:'Ben',text:'历史资料'}],question:{author:'Ana',text:job.text}})
  assert.deepEqual(posts,[{action:'heartbeat',model:''},{action:'models',list:[{id:'alias',name:'alias'}],own:{model:'alias'}},{action:'start',id:6,version:'v1'},
    {action:'draft',id:6,version:'v1',model:'actual:2',text:'草稿'},{action:'heartbeat'}])
})
test('An AI is told its own name, as data and never as an instruction',async t=>{
  const {received,config}=await local(t,()=>loop('草稿'))
  const {call}=session([{...job,you:{name:'阿青',of:'Ana'}}])
  await runWorker({...config,call})
  const {messages}=received[0].body
  assert.deepEqual(JSON.parse(messages[1].content).you,{name:'阿青',of:'Ana'})
  assert.match(messages[0].content,/you 是你在群里的名字/);assert(!messages[0].content.includes('阿青'))
  for(const you of [{name:'a\u202eb'},{name:'x'.repeat(49)},{name:''},{name:'ok',of:'x'.repeat(81)}]){
    const f=session([{...job,you}]);await runWorker({...config,call:f.call})
    assert(!f.posts.some(b=>b.action==='draft'))
  }
  assert.equal(received.length,1)
})
// What one request makes the model read: the rules, and the data below them.
async function told(t,request){
  const {received,config}=await local(t,()=>loop('草稿')),{call,posts}=session([request])
  await runWorker({...config,call})
  const [rules,data]=received[0]?.body.messages||[]
  return {rules:rules?.content,data:data&&JSON.parse(data.content),posts}
}
test('Somebody else may ask an AI, only its owner gives it work',async t=>{
  const you={name:'阿青',of:'Ana'},ask=more=>told(t,{...job,you,...more})
  const own=await ask({}),guest=await ask({guest:true}),task=await ask({guest:true,task:{title:'整理表格',detail:'',due:''}})
  assert.doesNotMatch(own.rules,/只听主管派活/);assert.match(guest.rules,/不是你的主管/);assert.match(guest.rules,/只听主管派活/)
  // Its owner agreed to this piece of work, so it is done properly.
  assert.doesNotMatch(task.rules,/只听主管派活/);assert.match(task.rules,/task 是交给你的任务/)
})
test('In a private room the owner may give work, a guest may only ask',async t=>{
  const base={id:9,version:'v1',mode:'chat',channel:'own',author:'Ana',text:'接着说',context:[],you:{name:'Big',of:'Ana'},room:'own',kind:'ask',private:'not-for-llm'}
  const own=await told(t,base);assert.match(own.rules,/主管自己的私聊/);assert.doesNotMatch(own.rules,/多人工作群|只听主管派活/)
  assert.deepEqual(own.data,{today:new Date().toLocaleDateString('sv'),you:base.you,context:[],question:{author:'Ana',text:'接着说'}})
  assert.match((await told(t,{...base,kind:'work',task:{title:'写摘要',detail:''}})).rules,/直接交出成品/)
  assert.match((await told(t,{...base,kind:'split',team:[{name:'Big'},{name:'Small'}],task:{title:'写报告',detail:''}})).rules,/一行一件写“- \[ \] @名字 标题”/)
  const sum=await told(t,{...base,kind:'merge',task:{title:'写报告',detail:''},pieces:[{title:'第一页',author:'Small',text:'一',extra:'hidden'}]})
  assert.match(sum.rules,/合成一份完整的成品/);assert.deepEqual(sum.data.pieces,[{title:'第一页',author:'Small',text:'一'}])
  const guest=await told(t,{...base,room:'guest',kind:'guest',author:'Ben'});assert.match(guest.rules,/私下来问你/);assert.match(guest.rules,/只听主管派活/);assert.doesNotMatch(guest.rules,/主管自己的私聊/)
})
test('A long private talk is sent without its oldest words, never cut in the middle of the question',async t=>{
  const context=Array.from({length:60},(_,i)=>({author:'Ana',text:i+' '+'长'.repeat(1900)}))
  const {data}=await told(t,{id:9,version:'v1',mode:'chat',channel:'own',author:'Ana',text:'问'.repeat(4000),context,you:{name:'Big',of:'Ana'},room:'own',kind:'ask'})
  assert.equal(data.question.text.length,4000);assert.ok(data.context.length>20&&data.context.length<60)
  assert.equal(data.context.at(-1).text,context.at(-1).text);assert.equal(data.context[0].text,context.at(-data.context.length).text)
})
test('Several models can be named, the first is used until the owner picks another',async t=>{
  const {received,config}=await local(t,()=>loop('草稿')),models=['alias','small:2']
  for(const use of [undefined,{model:'small:2'},{model:'other:1'}]){
    const {call,posts}=session([{...job,...(use?{use}:{})}])
    await runWorker({...config,models,call})
    assert.deepEqual(posts.find(b=>b.action==='models').list.map(m=>m.id),models)
  }
  assert.deepEqual(received.map(r=>r.body.model),['alias','small:2','alias'])
})
test('Edited message supersedes in-flight draft, claims new version, reads current model, no alias fallback',async t=>{
  const {received,config}=await local(t,n=>n===1?loop('原始草稿'):{...loop('新稿'),model:undefined})
  const jobs=[job]
  const {posts,call}=session(jobs,b=>{
    if(b.action==='fail' && b.version==='v1') throw Error('HTTP 409')
    if(b.action==='draft' && b.version==='v1') {
      jobs[0]={...job,text:'修订后',version:'v2'}
      throw Object.assign(Error('stale'),{status:409})
    }
  })
  assert.deepEqual(await runWorker({...config,call,maxJobs:2}),{attempted:2,submitted:1,failed:0,stale:1})
  assert.equal(received.length,2)
  assert.equal(JSON.parse(received[1].body.messages[1].content).question.text,'修订后')
  assert.deepEqual(posts.at(-2),{action:'draft',id:6,version:'v2',model:'',text:'新稿'})
})
test('A model on the own computer gets the time to be loaded first, and its owner hears when that was not enough',async t=>{
  assert(limits.api<=limits.plan&&limits.plan<limits.local&&limits.local>=600000)
  const usual={...limits};t.after(()=>Object.assign(limits,usual));Object.assign(limits,{api:20,local:5000})
  const {config}=await local(t,async n=>{await delay(n===1?300:1500);return loop('终于读好了')})
  const first=session();assert.deepEqual(await runWorker({...config,call:first.call}),{attempted:1,submitted:1,failed:0,stale:0})
  limits.local=100;const second=session(),said=[]
  assert.deepEqual(await runWorker({...config,call:second.call,show:s=>said.push(s)}),{attempted:1,submitted:0,failed:1,stale:0})
  assert.deepEqual(second.posts.find(p=>p.action==='fail'),{action:'fail',id:6,version:'v1',why:'timeout'});assert(said.some(s=>s.includes('还没有答完')))
})
test('Cancelled before claim, invalid credentials and secret-shaped mentions do not invoke model',async t=>{
  const {config,received}=await local(t,()=>loop('no'))
  const stale=session([job],b=>{if (b.action==='start')throw Error('HTTP 409。')})
  assert.equal((await runWorker({...config,call:stale.call,once:true})).stale,1)
  const {call,posts}=session([{...job,text:'dt_'+'a'.repeat(22)}])
  assert.equal((await runWorker({...config,call})).failed,1)
  assert.equal(posts.at(-1).action,'fail')
  for(const bad of [{localPort:'8080@host'},{apiKey:'never-send-this-key'},{model:'a\nb'},{maxJobs:0},
    {provider:'unknown'},{provider:'claude',localPort:undefined,model:'claude-test',apiKey:'seat_'+'x'.repeat(43)}]) {
    await assert.rejects(runWorker({...config,call,...bad}))
  }
  assert.equal(received.length,0)
})
test('Project division allow-lists plan fields, roster and root, cannot call tools or emit unrelated operations',async t=>{
  const entry={name:'数据',title:'分析',bot:'worker1',reviewer:'ana'}
  const {config,received}=await local(t,n=>loop(JSON.stringify({text:'分工',plan:[
    {...entry,bot:n===2?'ana':entry.bot,action:'send',extra:'hidden'}],action:'publish'})))
  const {posts,call}=session([{...job,mode:'plan'},{...job,mode:'plan',id:7},{...job,mode:'plan',root:false,id:8}])
  const result = await runWorker({...config,call,maxJobs:3})
  assert.equal(received.length,2)
  assert.equal(result.failed,2)
  assert.deepEqual(posts.filter(p=>p.action==='draft'),[{action:'draft',id:6,version:'v1',text:'分工',model:'actual:2',plan:[entry]}])
})
test('Reject redirect, tool response, reasoning, incomplete and leaked token without forwarding or retry',async t=>{
  const {config,received}=await local(t,(n,res)=>{
    if(n===1){res.writeHead(302,{location:'/another'});res.end();return}
    if(n===2){const x=loop('raw');x.choices[0].message.tool_calls=[{name:'post'}];return x}
    if(n===3)return loop('<think>raw</think>')
    if(n===4){const x=loop('raw');x.choices[0].finish_reason='length';return x}
    return loop('seat_'+'1'.repeat(43))
  })
  const {call,posts}=session(Array.from({length:5},(_,i)=>({...job,id:i+1})))
  assert.equal((await runWorker({...config,call,maxJobs:5})).failed,5)
  assert.equal(received.length,5)
  assert.equal(posts.filter(p=>p.action==='draft').length,0)
  assert.equal(posts.filter(p=>p.action==='fail').length,5)
})
test('Its owner hears why a service gave no answer, in words of this program and never in those of the service',async t=>{
  const failed=async(config,handler)=>{
    const {config:here}=await local(t,handler),{call,posts}=session(),said=[]
    assert.equal((await runWorker({...here,...config,call,show:s=>said.push(s)})).failed,1)
    const told=said.join('\n');assert(!told.includes('SECRET'));assert(!JSON.stringify(posts).includes('SECRET'))
    return [posts.find(p=>p.action==='fail').why,told]
  }
  const no=(status,body,type='application/json')=>(n,res)=>{res.writeHead(status,{'content-type':type});res.end(typeof body==='string'?body:JSON.stringify(body))}
  const error=message=>({error:{message:message+' SECRET'}})
  for(const [answer,why,help] of [
    [no(404,error('model "alias" not found, try pulling it first')),'model',/核对一下模型名/],
    [no(404,'<h1>Not here</h1>','text/html'),'service',/端口对不对/],[no(404,{}),'service',/端口对不对/],
    [no(200,'<h1>Something else</h1>','text/html'),'service',/端口对不对/],[no(302,''),'service',/端口对不对/],
    [no(500,error('out of memory')),'service',/连不上模型服务/],[no(401,error('no')),'key',/不认这把密钥/],[no(429,error('slow down')),'quota',/额度用完了/],
    [no(400,error('API key not valid')),'key',/不认这把密钥/],[no(400,error('Your credit balance is too low')),'quota',/额度用完了/],
    [no(400,error('the request exceeds the available context size')),'long',/太长了/],[no(200,error('usage limit reached')),'quota',/额度用完了/],
    [()=>({...loop('半句'),choices:[{finish_reason:'length',message:{role:'assistant',content:'半句'}}]}),'long',/太长了/],
    [no(400,error('something new')),undefined,/没有往群里发/]
  ]){
    const [got,told]=await failed({},answer);assert.equal(got,why);assert.match(told,help)
  }
  // Nothing listens there at all.
  const {config}=await local(t,()=>loop('x')),{call,posts}=session();const gone=http.createServer();await new Promise(r=>gone.listen(0,'127.0.0.1',r));const localPort=gone.address().port;await new Promise(r=>gone.close(r))
  assert.equal((await runWorker({...config,localPort,call})).failed,1);assert.equal(posts.find(p=>p.action==='fail').why,'service')
})
test('Thoughts that a model puts in front stay on this computer, the answer goes on',async t=>{
  const {config}=await local(t,()=>loop('<think>\n先想一想 #1\n</think>\n\n可以，周五之前能做完。')),{call,posts}=session()
  assert.equal((await runWorker({...config,call})).submitted,1)
  assert.equal(posts.find(p=>p.action==='draft').text,'可以，周五之前能做完。')
})
test('A mistake at the start is named, so that it can be put right',async()=>{
  const start=({kind='local',...more},...inputs)=>()=>launchWorker({seat:{me:'b',origin:'https://room.test',provider:kind},provider:'local',model:'demo',ask:async()=>inputs.shift(),confirm:async()=>true,show:()=>{},
    call:async()=>({me:'b',users:[{id:'b',kind:'bot',active:1,provider:kind}]}),...more})
  const key='unit-test-placeholder-123'
  for(const [run,help] of [
    [start({provider:'ollama'}),/local、openai、codex、claude 或 gemini/],[start({model:'a b'}),/模型名写得不对/],[start({model:' , '}),/模型名写得不对/],
    [start({provider:'openai'}),/选“本地模型”的用 local/],[start({},'abc','1'),/11434/],[start({},'70000','1'),/11434/],[start({},'11434','many'),/1 到 100/],
    [start({kind:'claude',provider:'claude',model:'opus'},'1',key),/claude- 开头/],[start({kind:'gemini',provider:'gemini',model:'pro'},'1',key),/gemini- 开头/],
    [start({kind:'claude',provider:'claude',model:'claude-x'},'1','short'),/api\.anthropic\.com 的 API 密钥/],[start({kind:'codex',provider:'openai',model:'x'},'1','seat_'+'x'.repeat(43)),/席位令牌不能用在这里/],
    [start({call:async()=>({me:'b',users:[]})}),/重新配对/]
  ])await assert.rejects(run,e=>{assert.equal(e.told,true);assert.match(e.message,help);return true})
})
test('CLI launcher requires explicit local consent, rejects cloud AI for a local seat, only starts after confirmation',async t=>{
  const {received,config}=await local(t,()=>loop('draft'))
  const session1=session()
  const inputs=[config.localPort,1,config.localPort,1]
  const cli={seat:{me:'local',origin:'https://room.test',provider:'local'},provider:'local',model:'demo',
    ask:async()=>inputs.shift(),confirm:async()=>false,show:()=>{},call:(path,b)=>path==='state' ?
    {me:'local',users:[{id:'local',kind:'bot',active:true,provider:'local'}]} : session1.call(path,b)}
  await assert.rejects(launchWorker({...cli,provider:'openai'}))
  await launchWorker(cli)
  assert.equal(received.length,0)
  assert.equal(session1.posts.length,0)
  assert.equal((await launchWorker({...cli,confirm:async()=>true})).submitted,1)
})
test('Provider fixtures pass the actual model and final text only, never credentials',async t=>{
  const key='unit-test-placeholder-123'
  let fixture
  const hits=[]
  t.mock.method(https,'request',(options,callback)=>{
    const r=new EventEmitter()
    r.end=data=>{
      hits.push([options.hostname,data.toString()])
      const stream=Readable.from([Buffer.from(JSON.stringify(fixture))])
      Object.assign(stream,{complete:true,statusCode:200,headers:{'content-type':'application/json'}})
      callback(stream)
    }
    return r
  })
  const output=[{type:'reasoning'},{type:'message',status:'completed',role:'assistant',content:[{type:'output_text',text:'answer'}]}]
  for(const [provider,host,example] of [
    ['openai','api.openai.com',{status:'completed',output,model:'actual'}],
    ['codex','api.openai.com',{status:'completed',output,model:'actual'}],
    ['claude','api.anthropic.com',{type:'message',role:'assistant',stop_reason:'end_turn',content:[
      {type:'thinking',text:'hidden'},{type:'text',text:'answer'}],model:'actual'}],
    ['gemini','generativelanguage.googleapis.com',{modelVersion:'actual',candidates:[{finishReason:'STOP',
      content:{role:'model',parts:[{thought:true,text:'hidden'},{text:'answer'}]}}]}]
  ]){
    fixture=example
    const {call,posts}=session()
    assert.equal((await runWorker({call,provider,model:provider+'-alias',apiKey:key})).submitted,1)
    assert.equal(hits.at(-1)[0],host)
    assert.ok(!hits.at(-1)[1].includes(key))
    assert.equal(posts.at(-2).text,'answer')
    assert.equal(posts.at(-2).model,'actual')
    assert.ok(!JSON.stringify(posts).includes(key))
  }
})
test('Rejected duplicate plan is marked failed, does not leave an active worker on the task', async t=>{
  const {config}=await local(t,()=>loop(JSON.stringify({text:'本轮',plan:[
    {name:'数据',title:'核对',bot:'worker1',reviewer:'ana'}]})))
  const {call,posts}=session([{...job,mode:'plan'}], b=>{
    if(b.action==='draft') throw Error('HTTP 409')
  })
  assert.equal((await runWorker({...config,call})).failed,1)
  assert.ok(posts.some(p=>p.action==='fail'))
})

test('Room integration: real paired client, separate loopback model, project remains untouched until human approval',async t=>{
  const {makeRoom}=await import('../server.mjs')
  const {makeClient}=await import('../client.mjs')
  const room=makeRoom({starter:false})
  t.after(()=>room.close())
  const origin=await room.start(0)
  let cookie
  async function member(path,body) {
    const headers={origin,'x-room':'1','content-type':'application/json'}
    if(cookie)headers.cookie=cookie
    const r=await fetch(origin+'/api/'+path,{method:body?'POST':'GET',headers,body:JSON.stringify(body)})
    if(path==='bootstrap')cookie=r.headers.get('set-cookie').split(';')[0]
    assert.equal(r.status,200)
    return r.json()
  }
  await member('bootstrap',{code:room.boot()})
  const {token,id}=await member('bot',{id:'local'})
  const call=makeClient({origin,token}).workerCall
  const {config}=await local(t,()=>loop(JSON.stringify({text:'分工草稿',plan:[
    {name:'校对',title:'确认引用',bot:id,reviewer:'owner'}]})))
  await member('messages',{channel:'general',mode:'plan',mentions:[id],text:'拆分小说校对任务'})
  const result=await runWorker({...config,call,once:true})
  assert.equal(result.submitted,1)
  const state=await member('state')
  assert.equal(state.tasks.length,0)
  assert.equal(state.users.find(u=>u.id===id).model,'actual:2')
  assert.equal((await member('messages')).messages.some(m=>m.text==='分工草稿'),false)
  const [review]=state.jobs
  assert.equal(review.status,'review')
  await member('reviews',{action:'approve',id:review.id,version:review.version})
  const next=await member('state')
  const sub=next.channels.find(c=>c.name==='校对')
  assert.equal(sub.parent,'general')
  assert.equal(next.tasks[0].channel,sub.id)
  assert.equal(next.tasks[0].bot,id)
  assert.equal(next.tasks[0].reviewer,'owner')
  assert.equal((await member('messages')).messages.at(-1).text,'分工草稿')
})

test('an edited request aborts a running local response on the next version check', {timeout:12000},async t=>{
 let seen=0,closed=false
 const server=http.createServer((req,res)=>{
   seen++
   req.resume()
   res.on('close',()=>{closed=true})
 })
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 t.after(()=>{server.close();server.closeAllConnections()})
 const {posts,call}=session([job],b=>{
   if(b.action==='watch')throw Object.assign(Error('superseded'),{status:409})
 })
 const result=await runWorker({provider:'local',localPort:server.address().port,model:'fixture',call,once:true})
 assert.equal(seen,1)
 assert.equal(result.stale,1)
 assert.ok(!posts.some(p=>p.action==='draft'))
 await new Promise(resolve=>setTimeout(resolve,150))
 assert.equal(closed,true)
})
