import './zh.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {makeRoom} from '../server.mjs'
import {workIn,brief} from '../public/work.js'

test('a message that gives work gets a short name, a question does not',()=>{
  for(const [said,name] of [
    ['帮我把上周的访谈记录整理成三条结论，附上每组的人数。','把上周的访谈记录整理成三条结论'],
    ['麻烦你先整理一下周五例会的材料','整理一下周五例会的材料'],
    ['能不能帮我查一下这三个链接？','查一下这三个链接'],
    ['写一段摘要，200 字以内','写一段摘要，200 字以内'],
    ['汇总表在下面。\n请汇总成一页','汇总成一页'],
    ['Please draft the opening section.','draft the opening section'],
    ['> 帮我写摘要\n这句你怎么看',''],
    ['```\n写一段摘要\n```\n上面是原文',''],
    ['这个问题还有哪些解法？',''],
    ['写摘要要注意什么？',''],
    ['一起讨论：老客户要不要单独通知\n\n先各自给出看法和依据',''],
    ['看一下这张表，然后整理成结论',''],
    ['整理好了，谢谢',''],
    ['收到',''],
    ['能不能帮我写一段摘要，好吗？？','写一段摘要'],
    ['帮我整理汇总表 ，谢谢 ~ ','整理汇总表'],
    ['大家好， 辛苦了， 请整理汇总表','整理汇总表'],
    ['写摘要。。。；；','写摘要']
  ])assert.equal(workIn(said),name,said)
  assert.equal(workIn('@Ada @Bit 帮我整理汇总表',/@(Ada|Bit)/g),'整理汇总表')
  assert.equal(brief('一'.repeat(40)),'一'.repeat(30)+'…')
  assert.equal(brief('先做这一件事，'+'一'.repeat(40)),'先做这一件事')
  // In English a name ends with its sentence, or else between two words.
  assert.equal(brief('Should the form be different for each source? Tell me the one thing you would do.'),'Should the form be different for each source?')
  assert.equal(brief('Turn the table into two sentences that I can paste into the notes for Friday'),'Turn the table into two sentences that I can paste into the…')
})

async function setup(t){
  const room=makeRoom({starter:false})
  t.after(()=>room.close())
  const origin=await room.start()
  const client=token=>{
    const headers={origin,'x-room':'1','content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})}
    return async(path,body,status=200)=>{
      const res=await fetch(origin+'/api/'+path,{headers,method:body===undefined?'GET':'POST',body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(5000)})
      if(res.headers.has('set-cookie'))headers.cookie=res.headers.get('set-cookie').split(';')[0]
      const data=await res.json();assert.equal(res.status,status,path+' '+JSON.stringify(body)+' → '+(data.error||''))
      return data
    }
  }
  const ann=client(),ben=client()
  await ann('bootstrap',{code:room.boot()})
  await ben('join',{code:(await ann('invite',{})).code,name:'Ben',password:'synthetic-room-only'})
  const seat=async(who,name)=>{
    const {id,token}=await who('bot',{name,provider:'other'}),call=client(token),inbox=async()=>(await call('worker')).jobs
    const step=(job,action,more={},status=200)=>call('worker',{id:job.id,version:job.version,action,...more},status)
    const write=async(text='Result')=>{const [job]=await inbox();assert.ok(job,'nothing to do for '+name);await step(job,'start');return {job,...await step(job,'draft',{text,model:'synthetic'})}}
    return {id,name,call,inbox,step,write}
  }
  const ada=await seat(ann,'Ada'),abe=await seat(ann,'Abe'),bit=await seat(ben,'Bit')
  const send=async(who,text,bots,more={},status=200)=>(await who('messages',{channel:'general',text,mentions:bots.map(b=>b.id),...more},status)).message
  const tasks=async()=>(await ann('state')).tasks,find=async id=>(await tasks()).find(x=>x.id===id)
  const all=async()=>(await ann('messages')).messages,read=async id=>(await all()).find(m=>m.id===id)
  const publish=async job=>ann('reviews',{action:'approve',id:job.id,version:job.version})
  return {room,ann,ben,ada,abe,bit,send,tasks,find,all,read,publish}
}

const ids=m=>m.works.map(w=>w.id)
test('work given in the discussion says by itself who is doing what',async t=>{
  const {ann,ben,ada,abe,bit,send,tasks,find,all,read,publish}=await setup(t)
  const m=await send(ann,'@Ada @Abe @Bit 整理汇总表，附上总数',[ada,abe,bit],{work:'整理汇总表'})
  assert.equal(m.works.length,2);assert.equal(m.task,undefined);assert.equal(m.dispatch,false);assert.equal((await all()).length,1,'the message is all there is to read')
  const mine=await Promise.all(ids(m).map(find))
  assert.deepEqual(mine.map(x=>[x.title,x.bot,x.assignee,x.reviewer,x.status]).sort(),[['整理汇总表',ada.id,'owner','owner','todo'],['整理汇总表',abe.id,'owner','owner','todo']].sort())
  assert.match(mine[0].detail,new RegExp('来自 #'+m.id+'$'))
  // Somebody else's AI is asked, as always. It gets no work and no task.
  assert.equal((await tasks()).length,2);assert.equal((await bit.inbox()).length,0);assert.equal((await ben('state')).asks[0].task,null)
  const task=mine.find(x=>x.bot===ada.id),[job]=await ada.inbox()
  assert.equal(job.text,'@Ada @Abe @Bit 整理汇总表，附上总数');assert.equal(job.task.title,'整理汇总表')
  await ada.step(job,'start');assert.equal((await find(task.id)).status,'doing')
  await ada.step(job,'draft',{text:'三行，数量 41、68、93。',model:'synthetic'});assert.equal((await find(task.id)).progress,'待负责人复核')
  const {id:reply}=await publish(job),done=await find(task.id)
  assert.deepEqual([done.status,done.progress],['done',''],'reading and publishing the result is accepting it')
  assert.deepEqual((await read(m.id)).works,m.works);assert.equal((await read(reply)).reply,m.id)
  assert.equal((await find(mine.find(x=>x.bot===abe.id).id)).status,'todo','the other one is still at it')
  assert.equal((await ann('tasks?id='+task.id)).events.length>=2,true)
})

test('a result nobody read waits for its owner',async t=>{
  const {ann,ada,send,find}=await setup(t)
  await ann('asks',{action:'manners',bot:ada.id,publish:'direct'})
  const m=await send(ann,'@Ada 写摘要',[ada],{work:'写摘要'}),[id]=ids(m)
  assert.equal((await ada.write()).published,true)
  assert.deepEqual([(await find(id)).status,(await find(id)).progress],['doing','回复已发布，等待负责人验收'])
  await ann('tasks',{id,status:'done'});assert.equal((await find(id)).status,'done')
})

test('a reply to a result goes on with the same work',async t=>{
  const {ann,ben,ada,abe,bit,send,tasks,find,publish}=await setup(t)
  const [id]=ids(await send(ann,'@Ada 写摘要',[ada],{work:'写摘要'})),{id:first}=await publish((await ada.write()).job)
  const more=await send(ann,'@Ada 再补上总数',[ada],{work:'写摘要',task:id,reply:first,scope:'thread'})
  assert.deepEqual(more.works,[{id,more:true}]);assert.equal((await tasks()).length,1);assert.equal((await find(id)).status,'todo')
  const [job]=await ada.inbox();assert.equal(job.task.title,'写摘要');assert.equal(job.context.length,2)
  // Taken back before it was read, so the work is as finished as it was.
  await ann('message',{id:more.id,action:'delete'});assert.equal((await find(id)).status,'done');assert.equal((await ada.inbox()).length,0)
  await send(ann,'@Abe 再补一句',[abe],{work:'写摘要',task:id},409)
  await send(ben,'@Bit 再补一句',[bit],{work:'写摘要',task:id},409)
  await ann('tasks',{action:'remove',id});await send(ann,'@Ada 再补一句',[ada],{work:'写摘要',task:id},409)
})

test('editing or withdrawing the message changes the work it gave',async t=>{
  const {ann,ada,abe,send,tasks,find,read,publish}=await setup(t)
  const m=await send(ann,'@Ada 写摘要',[ada],{work:'写摘要'}),[id]=ids(m)
  const edit=(text,bots,more={})=>ann('message',{id:m.id,action:'edit',text,mentions:bots.map(b=>b.id),...more})
  await edit('@Ada @Abe 写结论',[ada,abe],{work:'写结论'})
  let now=ids(await read(m.id));assert.equal(now.length,2);assert.ok(now.includes(id));assert.equal((await find(id)).title,'写结论')
  assert.equal((await ada.inbox()).length,1,'the old request is not answered as well')
  await edit('@Abe 写结论',[abe],{work:'写结论'})
  assert.equal(await find(id),undefined);assert.equal((await ada.inbox()).length,0);assert.equal((await read(m.id)).works.length,1)
  // Only talking after all.
  await edit('@Abe 你怎么看结论',[abe]);assert.equal((await tasks()).length,0);assert.equal((await read(m.id)).works,undefined);assert.equal((await abe.inbox()).length,1);assert.equal((await abe.inbox())[0].task,undefined)
  await edit('@Abe 写结论',[abe],{work:'写结论'});assert.equal((await tasks()).length,1)
  await ann('message',{id:m.id,action:'delete'});assert.equal((await tasks()).length,0);assert.equal((await abe.inbox()).length,0)
  // What was finished stays on record.
  const kept=await send(ann,'@Ada 写标题',[ada],{work:'写标题'});await publish((await ada.write()).job)
  await ann('message',{id:kept.id,action:'delete'});assert.equal((await find(ids(kept)[0])).status,'done')
})

test('work that was stopped starts again from the same message',async t=>{
  const {ann,ada,abe,send,find,all,read}=await setup(t)
  const m=await send(ann,'@Ada 写摘要，材料是 412、688、903',[ada],{work:'写摘要'}),[id]=ids(m),[job]=await ada.inbox()
  await ann('reviews',{action:'cancel',id:job.id,version:job.version});assert.equal((await find(id)).progress,'请求已取消');assert.equal((await ada.inbox()).length,0)
  assert.equal((await ann('reviews',{action:'dispatch',task:id})).message,m.id);assert.equal((await all()).length,1,'nothing is posted twice')
  const [again]=await ada.inbox();assert.equal(again.text,m.text);assert.equal(again.task.title,'写摘要')
  // Handed to another AI of the same person, it is still about that message.
  await ann('tasks',{id,bot:abe.id,reviewer:'owner'});assert.equal((await ada.inbox()).length,0)
  await ann('reviews',{action:'dispatch',task:id});assert.equal((await abe.inbox())[0].text,m.text);assert.deepEqual((await read(m.id)).works,[{id}])
})

test('only the own AI is given work, outside meetings and one at a time',async t=>{
  const {ann,ben,ada,bit,send,tasks,all}=await setup(t)
  await send(ann,'@Bit 写摘要',[bit],{work:'写摘要'},403)
  await send(ann,'@Ben 写摘要',[{id:(await ann('state')).users.find(u=>u.name==='Ben').id}],{work:'写摘要'},403)
  await send(ann,'写摘要',[],{work:'写摘要'},403)
  await send(ann,'@Ada 写摘要',[ada],{work:'写摘要',mode:'plan'},400)
  await send(ann,'@Ada 写摘要',[ada],{work:'x'.repeat(161)},400)
  assert.equal((await tasks()).length,0);assert.equal((await all()).length,0,'nothing half done is left behind')
  const {channel}=await ann('meetings',{action:'create',title:'Weekly',kind:'discussion',parent:'general',topic:'Numbers'})
  await ann('messages',{channel,text:'@Ada 写摘要',mentions:[ada.id],work:'写摘要'},409)
  assert.equal((await ann('messages',{channel,text:'@Ada 写摘要',mentions:[ada.id]})).message.works,undefined)
  // The AI cannot label its own message.
  await ada.call('messages',{channel:'general',text:'写摘要',work:'写摘要'});assert.equal((await tasks()).length,0)
  assert.ok(ben)
})
