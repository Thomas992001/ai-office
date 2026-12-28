import './zh.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {makeRoom} from '../server.mjs'
import {makeMeetings} from '../meetings.mjs'

const create={action:'create',kind:'discussion',title:'共创会议',parent:'general',topic:'确定活动范围'}
const meeting=(action,m,data={})=>({action,channel:m.channel,version:m.version,...data})
const item=(assignee,bot=null,source=null)=>({title:'复核名单',assignee,bot,source})
async function setup(t){
  const room=makeRoom({starter:false})
  t.after(()=>room.close())
  const base=await room.start()
  assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/)
  const user=(key=null)=>{
    const auth=key?{authorization:'Bearer '+key.token}:{}
    return async(path,b,expected=200)=>{
      const binary=Buffer.isBuffer(b)
      const res=await fetch(base+'/api/'+path,{
        method:b===undefined?'GET':'POST',
        headers:{...auth,origin:base,'x-room':'1','content-type':binary?'application/octet-stream':'application/json'},
        body:binary?b:JSON.stringify(b),redirect:'error',signal:AbortSignal.timeout(5000)
      })
      if(res.headers.has('set-cookie'))auth.cookie=res.headers.get('set-cookie').split(';')[0]
      const data=await res.json()
      assert.ok([expected].flat().includes(res.status),path+' got '+res.status+' '+data.error)
      return data
    }
  }
  const owner=user()
  await owner('bootstrap',{code:room.boot()})
  const join=async(name='Sam')=>{
    const u=user()
    await u('join',{name,code:(await owner('invite',{})).code,password:'local-test-only'})
    u.id=(await u('state')).me
    return u
  }
  const sam=await join()
  const bot=user(await owner('bot',{id:'codex'}))
  const get=async m=>(await owner('state')).meetings.find(x=>x.channel===m.channel)
  const say=async(who,m,text)=>(await who('messages',{channel:m.channel,text})).message.id
  return {owner,sam,bot,join,say,get}
}

test('human host controls only their meeting, no cross-project reuse, no empty invented tasks',async t=>{
  const {owner,sam,bot,get}=await setup(t)
  await bot('meetings',create,403)
  await owner('meetings',{...create,parent:'ideas'},400)
  await owner('meetings',{...create,kind:'other'},400)
  const a=await sam('meetings',create)
  await owner('meetings',create,409)
  const p=await owner('channel',{name:'竞赛'})
  const b=await owner('meetings',{...create,kind:'rehearsal',parent:p.id})
  assert.notEqual(a.channel,b.channel)
  assert.equal((await get(a)).host,sam.id)
  assert.equal((await get(b)).kind,'rehearsal')
  await owner('meetings',meeting('close',a),403)
  const closed=await sam('meetings',meeting('close',a))
  assert.equal(closed.status,'review')
  assert.deepEqual((await get(a)).items,[])
  await owner('meetings',meeting('confirm',closed),403)
  const done=await sam('meetings',meeting('confirm',closed))
  assert.equal(done.status,'done')
  assert.equal((await owner('state')).tasks.length,0)
  await sam('meetings',meeting('reopen',done),409)
})

test('extracts self-commitments with actual source IDs, keeps AI opinions separate, ignores quotes, hypotheticals and retractions',async t=>{
  const {owner,sam,bot,get,say}=await setup(t)
  const a=await owner('meetings',{...create,kind:'rehearsal'})
  const decision=await say(owner,a,'结论：沿用旧版。待定：接口预算是否足够？')
  const first=await say(sam,a,'我负责：复核名单。\n我来整理数据。')
  await say(owner,a,'> 我负责伪引用\n如果我负责撰写会怎样？\n我负责文档吗？\n建议：由我负责预演。')
  await say(owner,a,'~~~\n我负责代码引用\n~~~\n我负责旧提案。')
  await say(owner,a,'我不再负责旧提案。')
  const gone=await say(sam,a,'我负责过期材料')
  await sam('message',{id:gone,action:'delete'})
  const draft=await bot('messages',{channel:a.channel,text:'决议：我负责 AI 的计划。'})
  await owner('meetings',meeting('close',a),409)
  const published=await owner('reviews',{action:'approve',version:1,id:draft.id})
  await owner('meetings',meeting('close',a))
  const m=await get(a)
  assert.deepEqual(m.items,[item(sam.id,null,first),{...item(sam.id,null,first),title:'整理数据'}])
  assert.ok(m.notes.includes('#'+decision+' Owner · 结论：沿用旧版'))
  assert.match(m.notes,/待定与疑问[\s\S]*接口预算/)
  assert.ok(m.notes.includes('#'+published.id+' Codex · 决议：我负责 AI 的计划'))
  assert.ok(m.notes.indexOf('AI 的计划')>m.notes.indexOf('建议与 AI 发言'))
  assert.doesNotMatch(m.notes,/过期材料|伪引用|代码引用/)
  assert.equal((await owner('state')).tasks.length,0)
})

test('closed room blocks late writes, including bearer drafts, file removal, and ordinary tasks; reopen clears signatures',async t=>{
  const {owner,sam,bot,get,say}=await setup(t)
  const a=await owner('meetings',create)
  const id=await say(sam,a,'我负责最终校对')
  const files='files?'+new URLSearchParams({channel:a.channel,name:'test.md'})
  const f=await owner(files,Buffer.from('local'))
  const closed=await owner('meetings',meeting('close',a))
  await sam('meetings',meeting('confirm',closed))
  for(const who of [owner,sam,bot])await who('messages',{channel:a.channel,text:'new'},409)
  await sam('message',{action:'edit',id,text:'changed'},409)
  await sam('message',{action:'delete',id},409)
  await sam('message',{action:'pin',id},409)
  await owner('react',{id,emoji:'👍'},409)
  await owner(files,Buffer.from('blocked'),409)
  await owner('remove',{id:f.file.id,type:'file'},409)
  await owner('tasks',{channel:a.channel,title:'越过签字'},[400,403,409])
  await owner('links',{channel:a.channel,name:'doc',url:'https://drive.google.com/file/d/OnlyLocal001/view'},409)
  assert.deepEqual((await get(a)).confirmed,[sam.id])
  const active=await owner('meetings',meeting('reopen',closed))
  assert.equal(active.status,'active')
  assert.deepEqual((await get(a)).confirmed,[])
  await sam('message',{action:'edit',id,text:'问题：费用如何计算？'})
  await owner('meetings',meeting('close',active))
  assert.equal((await get(a)).items.length,0)
  await owner('messages',{channel:'general',text:'other room works'})
})

test('editing requires host, rejects bad assignees or foreign evidence, invalidates all signatures, final signatures atomically publish only in parent',async t=>{
  const {owner,sam,join,bot,get,say}=await setup(t)
  const lee=await join('Lee')
  const a=await owner('meetings',create)
  const source=await say(sam,a,'我负责：测试')
  const gone=await say(sam,a,'临时')
  await sam('message',{action:'delete',id:gone})
  const outside=await say(owner,{channel:'general'},'other')
  const old=await owner('meetings',meeting('close',a))
  const key=await sam('bot',{provider:'other',name:'Sam AI'})
  const edit=items=>meeting('edit',old,{notes:'已核准范围',items})
  await sam('meetings',edit([]),403)
  await lee('meetings',meeting('confirm',old),403)
  await bot('meetings',meeting('confirm',old),403)
  for(const bad of [item('codex'),item('system'),item(sam.id,'codex'),item(sam.id,null,outside),item(sam.id,null,gone),
      item(sam.id,null,false),{...item(sam.id),task:200},{...item(sam.id),title:'x'.repeat(161)}]){
    await owner('meetings',edit([bad]),400)
  }
  await owner('meetings',edit([item(sam.id),item(sam.id)]),409)
  await owner('meetings',edit(Array.from({length:31},()=>item(sam.id))),400)
  await sam('meetings',meeting('confirm',old))
  await sam('meetings',meeting('confirm',old),409)
  const next=await owner('meetings',edit([item(sam.id,key.id,source),item(lee.id)]))
  assert.deepEqual((await get(a)).confirmed,[])
  await owner('meetings',meeting('confirm',old),409)
  await owner('meetings',meeting('confirm',next))
  await lee('meetings',meeting('confirm',next))
  assert.equal((await owner('state')).tasks.length,0)
  const race=await Promise.all([1,2].map(()=>sam('meetings',meeting('confirm',next),[200,409])))
  assert.equal(race.filter(r=>r.status==='done').length,1)
  const m=await get(a),state=await owner('state')
  assert.equal(state.tasks.length,2)
  assert.equal(state.jobs.length,0)
  assert.deepEqual(new Set(m.confirmed),new Set(['owner',sam.id,lee.id]))
  for(const i of m.items){
    const task=state.tasks.find(t=>t.id===i.task)
    assert.deepEqual([task.channel,task.status,task.title,task.assignee,task.reviewer,task.bot],
      ['general','todo',i.title,i.assignee,i.assignee,i.bot])
  }
  await owner('meetings',meeting('confirm',m),409)
  await sam('messages',{channel:a.channel,text:'too late'},409)
})

test('unresolved worker jobs block close, projected child plans may not place a task in a meeting',async t=>{
  const {owner,sam,bot,get}=await setup(t)
  const a=await owner('meetings',create)
  const post=async(channel,mode)=>owner('messages',{channel,text:'example',mentions:['codex'],mode})
  const doJob=(j,action,data={},code=200)=>bot('worker',{id:j.id,version:j.version,action,...data},code)
  await post(a.channel,'chat')
  const j=(await bot('worker')).jobs[0]
  await owner('meetings',meeting('close',a),409)
  await doJob(j,'start')
  await owner('meetings',meeting('close',a),409)
  await doJob(j,'fail')
  await owner('meetings',meeting('close',a),409)
  await owner('reviews',{id:j.id,version:j.version,action:'cancel'})
  await post('general','plan')
  const p=(await bot('worker')).jobs[0]
  const plan=[{name:create.title,title:'bad',bot:'codex',reviewer:'owner'}]
  await doJob(p,'start')
  await doJob(p,'draft',{plan,text:'bad'},[400,403,409])
  await owner('meetings',meeting('close',a))
  assert.equal((await get(a)).status,'review')
  assert.equal((await sam('state')).tasks.length,0)
})

test('revoked assignment or host cannot force stale approvals and host handoff is recoverable',async t=>{
  const {owner,sam,join,get}=await setup(t)
  const lee=await join('Lee')
  const a=await sam('meetings',create)
  const c=await sam('meetings',meeting('close',a))
  const key=await lee('bot',{name:'Lee AI',provider:'other'})
  const e=await sam('meetings',meeting('edit',c,{notes:'v1',items:[item(lee.id,key.id)]}))
  await lee('meetings',meeting('confirm',e))
  await owner('revoke',{id:key.id,remove:true})
  const changed=await get(a)
  assert.deepEqual(changed.confirmed,[])
  assert.ok(changed.version>e.version)
  await sam('meetings',meeting('confirm',e),409)
  await sam('meetings',meeting('confirm',changed),400)
  await owner('revoke',{id:sam.id,remove:true})
  const moved=await get(a)
  assert.equal(moved.host,'owner')
  const fixed=await owner('meetings',meeting('edit',moved,{notes:'v2',items:[item(lee.id)]}))
  await owner('meetings',meeting('confirm',fixed))
  await lee('meetings',meeting('confirm',fixed))
  assert.equal((await get(a)).status,'done')
})

test('transaction fault on second task rolls back first task, announcements and last signature',t=>{
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  db.exec('CREATE TABLE ai_jobs(channel,status); CREATE TABLE messages(channel,id,text); CREATE TABLE log(entry)')
  const one=(sql,...args)=>db.prepare(sql).get(...args)
  const many=(sql,...args)=>db.prepare(sql).all(...args)
  const run=(sql,...args)=>db.prepare(sql).run(...args)
  const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}}
  const team={insertTask(author,ch,title){
    if(title==='fail')throw Error('simulated write failure')
    run('INSERT INTO log VALUES(?)','new task')
    run('INSERT INTO log VALUES(?)','announcement')
    return 1
  }}
  const meetings=makeMeetings({db,one,many,run,tx,team,channel:v=>v,str:v=>v,byId:id=>({id,kind:'human'}),fail:ok=>assert.ok(ok)})
  const items=[item('sam'),{...item('sam'),title:'fail'}]
  run("INSERT INTO meetings VALUES('room','general','topic','','discussion','owner','review',3,'ok',?,'[\"owner\"]')",JSON.stringify(items))
  assert.throws(()=>meetings.manage({id:'sam',kind:'human'},{action:'confirm',channel:'room',version:3}),/simulated write failure/)
  assert.equal(one('SELECT count(*) n FROM log').n,0)
  assert.deepEqual(meetings.list()[0].confirmed,['owner'])
  assert.equal(meetings.list()[0].status,'review')
})

test('punctuation, historical facts and speculative statements do not become promises, specific withdrawals preserve unrelated work',async t=>{
  const {owner,sam,get,say}=await setup(t)
  const m=await owner('meetings',create)
  const s1=await say(sam,m,'我负责检查报价。')
  await say(sam,m,'我负责归档资料。\n我不再负责归档资料。\n我可能负责排版。')
  await say(owner,m,'我负责：\n我负责……\n我负责安排好了吗\n我负责布置，已经完成了。\n我来整理数据可以吗？\n我负责数据，或者换个人吧。\n我负责的部分已经交了。')
  const question=await say(sam,m,'问题：明细数据在哪里？')
  const answer=(await owner('messages',{channel:m.channel,text:'答：在本组资料页。',reply:question})).message
  await owner('meetings',meeting('close',m))
  const closed=await get(m)
  assert.deepEqual(closed.items,[{...item(sam.id,null,s1),title:'检查报价'}])
  assert.ok(closed.notes.includes('#'+answer.id+' Owner · 回复 #'+question+' · 答：在本组资料页。'))
})

test('two racing edits cannot both replace the document or keep a stale signature',async t=>{
  const {owner,sam,say,get}=await setup(t)
  const m=await owner('meetings',create)
  await say(sam,m,'我会负责校准结果。')
  const c=await owner('meetings',meeting('close',m))
  await owner('meetings',meeting('confirm',c))
  const race=await Promise.all(['vA','vB'].map(notes=>owner('meetings',meeting('edit',c,{notes,items:[item(sam.id)]}),[200,409])))
  const current=await get(c)
  assert.equal(race.filter(r=>r.status==='review').length,1)
  assert.equal(current.version,c.version+1)
  assert.deepEqual(current.confirmed,[])
  await sam('meetings',meeting('confirm',c),409)
  await sam('meetings',meeting('confirm',current))
  assert.equal((await owner('state')).tasks.length,0)
})

test('late prepared AI plan targeting newly opened meeting cannot publish, even after approval',async t=>{
  const {owner,bot,sam}=await setup(t)
  await owner('messages',{channel:'general',text:'划分',mentions:['codex'],mode:'plan'})
  const j=(await bot('worker')).jobs[0]
  const worker={id:j.id,version:j.version}
  await bot('worker',{action:'start',...worker})
  await bot('worker',{action:'draft',...worker,text:'可行',plan:[{name:create.title,title:'整理',bot:'codex',reviewer:'owner'}]})
  const room=await sam('meetings',create)
  await owner('reviews',{action:'approve',...worker},409)
  const state=await sam('state')
  assert.equal(state.tasks.length,0)
  assert.equal(state.jobs[0].status,'review')
  assert.equal((await sam('messages?channel='+room.channel)).messages.length,0)
})
