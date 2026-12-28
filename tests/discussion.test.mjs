import './zh.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {makeRoom} from '../server.mjs'
import {makeClient} from '../client.mjs'
import {runClientDrafts} from '../agent-worker.mjs'
import {ownsJob} from '../codex-desktop.mjs'

// Two independent human cookies, two owner-scoped clients, no real keys or providers.
async function open(t){
 const room=makeRoom({starter:false})
 t.after(()=>room.close())
 const origin=await room.start()
 const user=()=>{
  let cookie
  return async(path,body,status=200)=>{
   const bin=Buffer.isBuffer(body)
   const r=await fetch(origin+'/api/'+path,{method:body===undefined?'GET':'POST',
     headers:{origin,'x-room':'1','Content-Type':bin?'text/plain':'application/json',...(cookie?{cookie}:{})},
     body:bin?body:JSON.stringify(body)})
   if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0]
   const data=await r.json()
   assert.equal(r.status,status,path+' '+(data.error||''))
   return data
  }
 }
 const a=user(),b=user()
 await a('bootstrap',{code:room.boot()})
 await b('join',{name:'Lin',code:(await a('invite',{})).code,password:'only-temporary-1234'})
 const id=(await b('state')).me
 async function seat(human,data){
   const bot=await human('bot',data)
   const binding={origin,me:bot.id,token:bot.token,provider:'codex'}
   const raw=makeClient(binding).workerCall
   const call=(p,data)=>raw(p==='worker'&&!data?'worker?mine=1':p,data)
   return {id:bot.id,call,run:async(reply,options={})=>runClientDrafts({seat:binding,call,select:ownsJob,
     once:true,maxJobs:1,reply,...options})}
 }
 const left=await seat(a,{id:'codex'}),right=await seat(b,{provider:'codex',name:'Blue'})
 const {channel}=await a('meetings',{action:'create',parent:'general',kind:'rehearsal',topic:'检查数据来源',title:'演练'})
 const say=async(who,text,extra={})=>(await who('messages',{text,channel,...extra})).message
 const approve=async(who,source)=>{
   const j=(await who('state')).jobs.find(x=>x.source===source)
   assert.equal(j.status,'review')
   return (await who('reviews',{id:j.id,version:j.version,action:'approve'})).id
 }
 return {a,b,id,channel,left,right,say,approve}
}

test('meeting participants use their own clients, see scoped context, review, then sign and dispatch',async t=>{
 const {a,b,id,channel,left,right,say,approve}=await open(t)
 await a('messages',{channel:'general',text:'OUTSIDE'})
 const first=await say(a,'第一批有 17 份',{scope:'room',mentions:[left.id]})
 assert.equal((await left.run(async x=>{
   const q=JSON.parse(x.input)
   assert.equal(q.meeting.kind,'rehearsal')
   assert.match(x.instructions,/汇报演练/)
   return {text:'名单来自哪里？'}
 })).submitted,1)
 assert.equal(JSON.stringify(await b('state')).includes('名单来自哪里'),false)
 const reply=await approve(a,first.id)
 const second=await say(b,'我负责核对数据来源。',{scope:'room',reply,mentions:[right.id]})
 await say(a,'LATER')
 assert.equal((await right.run(async x=>{
   const q=JSON.parse(x.input)
   assert.deepEqual(q.context.map(r=>r.text),['第一批有 17 份','名单来自哪里？'])
   assert.doesNotMatch(x.input,/OUTSIDE|LATER/)
   return {text:'建议按原始记录核对。',model:'dev'}
 })).submitted,1)
 const answer=await approve(b,second.id)
 const last=await say(a,'请再复核一次',{scope:'thread',reply:answer,mentions:[left.id]})
 assert.equal((await left.run(async x=>{
   const q=JSON.parse(x.input)
   assert.deepEqual(q.context.map(z=>z.id),[first.id,reply,second.id,answer])
   return {text:'一共 17 份。'}
 })).submitted,1)
 await approve(a,last.id)
 let m=await a('meetings',{action:'close',channel,version:1})
 assert.equal((await a('state')).tasks.length,0)
 const preview=(await a('state')).meetings[0]
 assert.equal(preview.items[0].assignee,id)
 m=await a('meetings',{action:'edit',channel,version:m.version,notes:preview.notes,
   items:[{...preview.items[0],bot:right.id}]})
 await a('meetings',{action:'confirm',channel,version:m.version})
 assert.equal((await a('state')).tasks.length,0)
 await b('meetings',{action:'confirm',channel,version:m.version})
 const task=(await b('state')).tasks[0]
 assert.equal(task.channel,'general')
 assert.equal((await right.call('worker')).jobs.length,0)
 await a('reviews',{action:'dispatch',task:task.id},403)
 await b('reviews',{action:'dispatch',task:task.id})
 assert.equal((await right.run(async()=>({text:'请提供公开数据。'}))).submitted,1)
 assert.equal((await b('state')).tasks[0].status,'doing')
})

test('a superseded non-adjacent remark invalidates already claimed context and pending approval',async t=>{
 const {a,b,say,left}=await open(t)
 const remark=await say(b,'初读')
 await say(b,'复读')
 await say(a,'判断？',{scope:'room',mentions:[left.id]})
 const j=(await left.call('worker')).jobs[0]
 await left.call('worker',{action:'start',id:j.id,version:j.version})
 await b('message',{id:remark.id,action:'edit',text:'更正'})
 await assert.rejects(left.call('worker',{action:'draft',id:j.id,version:j.version,text:'旧稿'}))
 assert.equal((await a('state')).jobs[0].status,'cancelled')
})

test('same-volume queue isolates owner, bounded recent history and manual narrowing, no paid action',async t=>{
 const {a,b,say,left,channel}=await open(t)
 // Asking costs nothing and is limited. None of it reaches the other person's AI.
 for(let i=0;i<9;i++)await b('messages',{channel:channel,text:'other'+i,mentions:[left.id]},i<3?200:429)
 assert.deepEqual((await left.call('worker')).jobs,[])
 for(let i=0;i<10;i++)await say(a,'record'+i)
 const latest=await say(a,'Read',{mentions:[left.id],scope:'room'})
 const {jobs}=await left.call('worker')
 assert.equal(jobs.length,1)
 assert.equal(jobs[0].context.length,8)
 assert.equal(jobs[0].context[0].text,'record2')
 await say(a,'explicit only',{scope:'single',mentions:[left.id],reply:latest.id})
 const mini=(await left.call('worker')).jobs[1]
 assert.deepEqual(mini.context.map(x=>x.text),['Read'])
 await a('messages',{channel:'general',text:'out',mentions:[left.id],scope:'room'},400)
})

test('file references pin the exact version across replacement and deletion without leaking contents to AI',async t=>{
 const {a,b,say,left}=await open(t)
 const file=async v=>(await a('files?channel=general&name=sample.md',Buffer.from(v))).file
 const old=await file('private-to-test1')
 const n=await say(a,'对照这版',{citation:old.id,mentions:[left.id]})
 const next=await file('private-to-test2')
 assert.notEqual(old.id,next.id)
 assert.equal(n.citation,old.id)
 assert.equal((await b('state')).citations[0].file,old.id)
 assert.doesNotMatch(JSON.stringify(await left.call('worker')),/private-to-test/)
 await b('remove',{type:'upload',id:old.id},403)
 await a('remove',{type:'upload',id:old.id})
 await a('messages',{channel:'general',text:'dangling',citation:old.id},409)
 assert.deepEqual((await b('state')).files.map(x=>x.id),[next.id])
 await a('message',{id:n.id,action:'delete'})
 assert.equal((await b('state')).citations.length,0)
})
