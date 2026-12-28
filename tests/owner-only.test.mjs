import './zh.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {makeRoom} from '../server.mjs'

// Two synthetic members, no persistent room or provider calls. Exercise the
// HTTP API directly so a client-side filter cannot make these tests pass.
async function setup(t,{legacy=false}={}){
  const prepare=legacy?t.mock.method(DatabaseSync.prototype,'prepare'):null
  let room,db
  try{
    room=makeRoom({starter:false})
    t.after(()=>room.close())
    if(legacy)db=prepare.mock.calls[0].this
  }finally{prepare?.mock.restore()}
  const origin=await room.start()
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
  const client=token=>{
    const headers={origin,'x-room':'1','content-type':'application/json'}
    if(token)headers.authorization='Bearer '+token
    return async(path,body,status=200)=>{
      const res=await fetch(origin+'/api/'+path,{
        headers,method:body===undefined?'GET':'POST',body:JSON.stringify(body),
        redirect:'error',signal:AbortSignal.timeout(5000)
      })
      if(res.headers.has('set-cookie'))headers.cookie=res.headers.get('set-cookie').split(';')[0]
      const data=await res.json()
      assert.ok([status].flat().includes(res.status),path+' expected '+status+', got '+res.status+' '+(data.error||''))
      return data
    }
  }
  const a=client(),b=client()
  await a('bootstrap',{code:room.boot()})
  await b('join',{code:(await a('invite',{})).code,name:'Member B',password:'synthetic-room-only'})
  const id=(await b('state')).me
  const seat=async(who,name,provider)=>{
    const bot=await who('bot',{name,provider})
    const call=client(bot.token)
    return {
      id:bot.id,call,inbox:async(path='worker')=>(await call(path)).jobs,
      act:({id,version},action,extra={},status=200)=>call('worker',{id,version,action,...extra},status)
    }
  }
  const left=await seat(a,'Agent A','codex'),right=await seat(b,'Agent B','claude')
  return {a,b,id,left,right,db}
}
const chat={channel:'general',text:'Compare the samples'}
const task={channel:'general',title:'Check the samples'}
const create={action:'create',parent:'general',kind:'discussion',title:'Review'}
const dispatch=(who,task,status=200)=>who('reviews',{action:'dispatch',task},status)
const waiting=async(who,seat)=>(await who('state')).asks.filter(x=>x.status==='waiting'&&(!seat||x.bot===seat.id))
async function empty(...seats){
  for(const seat of seats)for(const path of ['worker','worker?mine=1'])assert.deepEqual(await seat.inbox(path),[])
}

test('naming someone else’s AI only leaves a request with its owner, in both directions',async t=>{
  const {a,b,id,left,right}=await setup(t)
  await a('messages',{...chat,mentions:[id]})
  for(const [who,owner,other] of [[a,b,right],[b,a,left]]){
    await who('messages',{...chat,mentions:[other.id],mode:'plan'},403)
    await who('messages',{...chat,mentions:[other.id]})
    const [ask]=await waiting(who,other)
    assert.equal(ask.status,'waiting')
    await who('asks',{action:'accept',id:ask.id},403)
    await owner('asks',{action:'decline',id:ask.id})
    await owner('asks',{action:'accept',id:ask.id},409)
  }
  assert.equal((await a('messages')).messages.length,3)
  assert.deepEqual((await b('state')).jobs,[])
  await empty(left,right)
  // One's own AI in the same message starts at once, the other one still waits.
  await a('messages',{...chat,mentions:[left.id,right.id,left.id]})
  assert.equal((await left.inbox()).length,1)
  assert.equal((await waiting(b,right)).length,1)
  await empty(right)
})

test('editing cannot turn an authorized request into someone else’s job or cancel the original',async t=>{
  const {a,b,left,right}=await setup(t)
  const {message}=await a('messages',{...chat,mentions:[left.id]})
  const before=await left.inbox()
  assert.equal(before.length,1)
  await a('message',{action:'edit',id:message.id,text:'Replace',mentions:[right.id],mode:'plan'},403)
  assert.deepEqual((await a('messages')).messages,[message])
  assert.deepEqual(await left.inbox(),before)
  await a('message',{action:'edit',id:message.id,text:'Replace',mentions:[right.id]})
  assert.equal((await waiting(b,right)).length,1)
  await empty(left,right)
})

test('a published reply is shared context, not permission to spend its author’s quota',async t=>{
  const {a,b,left,right}=await setup(t)
  await b('messages',{...chat,mentions:[right.id]})
  const [job]=await right.inbox()
  await right.act(job,'start')
  await right.act(job,'draft',{text:'First draft'})
  const {id:reply}=await b('reviews',{id:job.id,version:job.version,action:'approve'})
  const follow={...chat,reply,scope:'thread'}
  await a('messages',{...follow,mentions:[right.id]})
  assert.equal((await waiting(b,right)).length,1)
  await a('messages',{...follow,mentions:[left.id]})
  await empty(right)
  const jobs=await left.inbox('worker?mine=1')
  assert.equal(jobs.length,1)
  assert.deepEqual(jobs[0].context.map(x=>x.text),[chat.text,'First draft'])
  await right.act(jobs[0],'start',{},403)
  await left.act(jobs[0],'start')
})

test('a delegated reviewer can publish a draft but cannot order a retry',async t=>{
  const {a,b,id,left,right}=await setup(t)
  await a('messages',{...chat,mentions:[left.id],reviewer:id})
  const [job]=await left.inbox()
  await left.act(job,'start')
  await left.act(job,'fail')
  const retry={id:job.id,version:job.version,action:'retry'}
  await b('reviews',retry,403)
  await empty(left,right)
  await a('reviews',retry)
  const [next]=await left.inbox()
  assert.equal(next.id,job.id)
  assert.ok(next.version>job.version)
  await left.act(next,'start')
  await left.act(next,'draft',{text:'Second draft'})
  await b('reviews',{id:next.id,version:next.version,action:'approve'})
})

test('ordinary tasks require the actor, reviewer and seat owner to agree, including assignee aliases',async t=>{
  const {a,b,id,left,right}=await setup(t)
  for(const extra of [{bot:right.id},{assignee:right.id},{bot:right.id,assignee:'owner'},{bot:right.id,reviewer:id},{bot:left.id,reviewer:id}])
    await a('tasks',{...task,...extra},403)
  await b('tasks',{...task,bot:left.id},403)
  assert.deepEqual((await a('state')).tasks,[])
  assert.deepEqual((await a('messages')).messages,[])
  // Not even as a question to the owner: work comes from the owner alone.
  assert.deepEqual([await waiting(a),await waiting(b)],[[],[]])
  await empty(left,right)
})

test('task reassignment cannot swap another seat in or move the reviewer and retain the seat',async t=>{
  const {a,b,id,left,right}=await setup(t)
  const {id:key}=await b('tasks',{...task,bot:right.id})
  const before=(await a('state')).tasks
  for(const [who,change] of [[b,{bot:left.id}],[a,{reviewer:'owner'}],[a,{bot:right.id,reviewer:id}]]){
    await who('tasks',{id:key,status:'todo',...change},[403,409])
  }
  assert.deepEqual((await a('state')).tasks,before)
  await dispatch(a,key,403)
  await empty(left,right)
  await dispatch(b,key)
  const jobs=await right.inbox()
  assert.equal(jobs.length,1)
  assert.deepEqual(await right.inbox('worker?mine=1'),jobs)
  await right.act(jobs[0],'start')
  await right.act(jobs[0],'watch')
  assert.equal((await b('state')).tasks[0].status,'doing')
  await empty(left)
})

test('meeting host cannot call another seat and joint confirmation still requires a separate owner dispatch',async t=>{
  const {a,b,id,left,right}=await setup(t)
  const {channel,version}=await a('meetings',create)
  await a('messages',{channel,text:'Discuss',scope:'room',mentions:[right.id]})
  const [asked]=await waiting(b,right)
  await empty(left,right)
  const closed=await a('meetings',{action:'close',channel,version})
  // Closing the room also closes what nobody answered.
  await b('asks',{action:'accept',id:asked.id},409)
  const edit={action:'edit',channel,version:closed.version,notes:'Proposed task'}
  const item={title:task.title,assignee:id,bot:right.id}
  await a('meetings',{...edit,items:[{...item,bot:left.id}]},400)
  const proposal=await a('meetings',{...edit,items:[item]})
  const confirm={action:'confirm',channel,version:proposal.version}
  await a('meetings',confirm)
  assert.deepEqual((await a('state')).tasks,[])
  await empty(left,right)
  await b('meetings',confirm)
  const [entry]=(await a('state')).tasks
  assert.deepEqual([entry.reviewer,entry.bot],[id,right.id])
  await dispatch(a,entry.id,403)
  await empty(left,right)
  await dispatch(b,entry.id)
  assert.equal((await right.inbox()).length,1)
  await empty(left)
})

test('plan rows must pair a seat with its owner and approval alone never launches the suggested work',async t=>{
  const {a,b,id,left,right}=await setup(t)
  await a('messages',{...chat,mode:'plan',mentions:[left.id]})
  const [job]=await left.inbox()
  await left.act(job,'start')
  const row={name:'Work',title:task.title,reviewer:id,bot:right.id}
  await left.act(job,'draft',{text:'Plan',plan:[{...row,reviewer:'owner'}]},[400,403])
  await left.act(job,'draft',{text:'Plan',plan:[row]})
  const {rows}=await a('reviews',{action:'approve',id:job.id,version:job.version})
  await dispatch(a,rows[0].id,403)
  await empty(left,right)
  await dispatch(b,rows[0].id)
  assert.equal((await right.inbox()).length,1)
  await empty(left)
})

test('pre-existing cross-owner records cannot enter either inbox, run, resume, retry or dispatch',async t=>{
  const {a,b,id,left,right,db}=await setup(t,{legacy:true})
  // Simulate rows created by an earlier version. The normal write API should
  // never be able to seed them once ownership checks are in place.
  const {message}=await a('messages',chat)
  const stale=(status,source=message.id)=>({
    id:db.prepare(`INSERT INTO ai_jobs(bot,channel,author,reviewer,source,mode,status)
      VALUES(?,'general','owner',?,?,'chat',?)`).run(right.id,id,source,status).lastInsertRowid,
    version:1
  })
  const queued=stale('queued')
  const working=stale('working',(await a('messages',chat)).message.id)
  const failed=stale('failed',(await a('messages',chat)).message.id)
  const {id:key}=await a('tasks',task)
  db.prepare('UPDATE tasks SET bot=? WHERE id=?').run(right.id,key)
  const denied=[403,409]
  await empty(left,right)
  await right.act(queued,'start',{},denied)
  await right.call('messages',{...chat,reply:message.id},denied)
  await right.act(working,'watch',{},denied)
  await right.act(working,'draft',{text:'Stale draft'},denied)
  await b('reviews',{...failed,action:'retry'},denied)
  await a('reviews',{...failed,action:'retry'},denied)
  await dispatch(a,key,denied)
  await empty(left,right)
})
