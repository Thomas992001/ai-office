import './zh.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {makeRoom} from '../server.mjs'
import {runClientDrafts} from '../agent-worker.mjs'

// Private rooms. Ann runs the group, Ben and Cat are members, everybody brings
// one AI. All of it goes through HTTP, exactly like the page and the clients do.
const model=(id,name=id)=>({id,name,efforts:['low','high'],effort:'low'})
async function setup(t,{offers=[model('big','Big'),model('small','Small'),model('tiny','Tiny')],clock=false}={}){
  if(clock)t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const room=makeRoom({starter:false})
  t.after(()=>room.close())
  const origin=await room.start()
  const client=token=>{
    const headers={origin,'x-room':'1','content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})}
    const call=async(path,body,status=200)=>{
      const res=await fetch(origin+'/api/'+path,{headers,method:body===undefined?'GET':'POST',body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(5000)})
      if(res.headers.has('set-cookie'))headers.cookie=res.headers.get('set-cookie').split(';')[0]
      const raw=await res.text(),data=res.headers.get('content-type').includes('json')?JSON.parse(raw):raw
      assert.equal(res.status,status,path+' '+JSON.stringify(body)+' → '+(data.error||''))
      return data
    }
    call.cookie=()=>headers.cookie
    return call
  }
  const ann=client(),ben=client(),cat=client()
  await ann('bootstrap',{code:room.boot()})
  for(const [who,name] of [[ben,'Ben'],[cat,'Cat']])await who('join',{code:(await ann('invite',{})).code,name,password:'synthetic-room-only'})
  const seat=async(who,name,list=offers)=>{
    const {id,token}=await who('bot',{name,provider:'other'}),call=client(token)
    if(list)await call('worker',{action:'models',list,own:{model:list[0].id}})
    const inbox=async(path='worker')=>(await call(path)).jobs
    const step=(job,action,more={},status=200)=>call('worker',{id:job.id,version:job.version,action,...more},status)
    // Takes the request with this name, or the first one, and hands in an answer.
    const work=async(text,name)=>{
      const job=(await inbox()).find(j=>!name||j.you.name===name)
      assert.ok(job,'nothing to do for '+(name||id))
      await step(job,'start');return {job,out:await step(job,'draft',{text,model:'really-'+(job.use?.model||'x')})}
    }
    return {id,name,token,call,inbox,step,work,pick:(model='',effort)=>({bot:id,model,...(effort?{effort}:{})})}
  }
  const a=await seat(ann,'Ada'),b=await seat(ben,'Bit'),c=await seat(cat,'Cog')
  const say=async(who,text,to,more={},status=200)=>who('own',{action:'say',text,to,...more},status)
  const open=async(who,talk)=>who('own'+(talk==null?'':'?talk='+talk))
  return {room,origin,ann,ben,cat,a,b,c,seat,say,open,client}
}
const kinds=v=>v.jobs.map(j=>[j.name,j.kind,j.status])

test('a first question in a private room counts as having asked',async t=>{
  const {ben,b,say}=await setup(t),began=async()=>(await ben('state')).began
  assert.deepEqual(await began(),{said:false,asked:false})
  await say(ben,'A first question',[b.pick('big')])
  assert.deepEqual(await began(),{said:false,asked:true},'and says nothing about the open room')
})

test('what is said in a private room exists for nobody else',async t=>{
  const {origin,ann,ben,cat,a,b,c,say,open}=await setup(t)
  const heard=[]
  for(const [name,who] of [['ann',ann],['ben',ben],['cat',cat]]){
    const req=http.get(origin+'/api/events',{headers:{cookie:who.cookie()}},res=>{res.setEncoding('utf8');res.on('data',d=>{for(const m of d.matchAll(/event: (\w+)/g))heard.push(name+' '+m[1])})})
    t.after(()=>req.destroy());await new Promise(resolve=>req.on('response',resolve))
  }
  await new Promise(resolve=>setTimeout(resolve,60));heard.length=0
  const {talk,post}=await say(ben,'My unspoken picnic idea',[b.pick('big')])
  const {job}=await b.work('A private answer')
  await new Promise(resolve=>setTimeout(resolve,60))
  assert.ok(heard.length>=3);assert.deepEqual([...new Set(heard)],['ben own'],'nobody else hears that anything happened')
  // Neither other members nor the group owner can open it, not even learn that it is there.
  for(const who of [ann,cat]){
    const missing=await who('own?talk=999',undefined,404)
    assert.deepEqual(await who('own?talk='+talk,undefined,404),missing)
    assert.deepEqual((await who('own')).talks,[]);assert.deepEqual((await who('own')).visits,[])
    for(const body of [{action:'say',talk,text:'hi',to:[a.pick()]},{action:'stop',talk},{action:'stop',job:job.id},{action:'stop',root:post},{action:'again',job:job.id},
      {action:'remove',post},{action:'drop',talk},{action:'rename',talk,title:'x'},{action:'seen',talk,post},{action:'share',post:post+1,channel:'general'},{action:'allow',job:job.id},{action:'round',talk,to:[a.pick(),a.pick('small')]}])
      await who('own',body,404)
  }
  // AI keys have no private room, not even the one that answered.
  for(const key of [a,b,c]){await key.call('own',undefined,404);await key.call('own',{action:'say',text:'x',to:[b.pick()]},403)}
  for(const key of [a,c])for(const action of ['start','watch','draft','fail'])await key.step(job,action,{text:'x'},404)
  // Lists, search, exports and the public log stay silent.
  const places=['state','messages','messages?channel=general','messages?q=picnic','messages?q=private','messages?inbox=1','own','export?channel=general']
  for(const [who,paths] of [[ann,[...places,'export','audit','account']],[cat,places],[a.call,['state','messages','worker']],[c.call,['state','messages','worker']]])for(const path of paths){
    const said=JSON.stringify(await who(path))
    assert.ok(!/picnic|private answer/i.test(said),path);assert.ok(!said.includes('"talk":'+talk),path)
  }
  const mine=JSON.stringify(await ben('state'));assert.ok(!/picnic|private answer/i.test(mine),'the page loads the words only when the room is open')
  assert.deepEqual((await open(ben)).posts.map(p=>p.text),['My unspoken picnic idea','A private answer'])
  assert.deepEqual((await ben('own')).own.busy,[])
})

test('the room asks several models at once, each under its own name',async t=>{
  const {ben,a,b,seat,say,open}=await setup(t),d=await seat(ben,'Dot',[model('big','Big')])
  // Only own AIs, and only what their client can run.
  await say(ben,'x',[a.pick()],{},403);await say(ben,'x',[{bot:'owner'}],{},403);await say(ben,'x',[b.pick('huge')],{},409)
  for(const to of [undefined,[],'big',[null],Array(9).fill(b.pick('big'))])await say(ben,'x',to,{},to?.[0]===null?403:400)
  await say(ben,'   ',[b.pick()],{},400);await say(ben,'x'.repeat(24001),[b.pick()],{},400)
  const {talk}=await say(ben,'Which of you is best?\nTell me why.',[b.pick('big','high'),b.pick('small'),d.pick('big'),b.pick('big','low')])
  const jobs=await b.inbox()
  assert.deepEqual(jobs.map(j=>[j.you,j.use,j.room,j.kind,j.channel,j.author]),[
    [{name:'Big（Bit）',of:'Ben'},{model:'big',effort:'high'},'own','ask','own','Ben'],[{name:'Small',of:'Ben'},{model:'small',effort:'low'},'own','ask','own','Ben']])
  assert.deepEqual((await d.inbox()).map(j=>j.you.name),['Big（Dot）'],'the same model twice on one seat is one, on two seats it carries their names')
  assert.ok(jobs.every(j=>j.id>1e9));assert.deepEqual(jobs[0].team.map(x=>x.name).sort(),['Big（Dot）','Small'])
  // The key of the AI sees the row it checks before it works, nobody else's.
  assert.deepEqual((await b.call('state')).jobs.map(j=>[j.id,j.bot,j.status,j.author===j.reviewer]).sort(),jobs.map(j=>[j.id,b.id,'queued',true]).sort())
  assert.deepEqual((await a.call('state')).jobs,[]);assert.deepEqual((await ben('state')).jobs,[])
  // First answers do not see each other. A later question sees everything before it.
  await b.work('I am.','Small');assert.deepEqual((await b.inbox())[0].context,[])
  await b.work('I am, obviously.','Big（Bit）');await d.work('Neither.')
  await say(ben,'And now?',[b.pick('tiny')],{talk})
  const [next]=await b.inbox()
  assert.deepEqual(next.context.map(p=>p.author),['Ben','Small','Big（Bit）','Big（Dot）']);assert.equal(next.context[1].text,'I am.')
  const v=await open(ben,talk)
  assert.equal(v.talk.title,'Which of you is best?');assert.deepEqual(kinds(v),[['Big（Bit）','ask','done'],['Small','ask','done'],['Big（Dot）','ask','done'],['Tiny','ask','queued']])
  assert.deepEqual(v.posts[0].crew.map(c=>[c.name,c.use]),[['Big（Bit）',{model:'big',effort:'high'}],['Small',{model:'small',effort:'low'}],['Big（Dot）',{model:'big',effort:'low'}]])
  assert.deepEqual(v.crew.map(c=>c.name),['Tiny'],'the last line-up is offered again');assert.deepEqual(v.used,{[b.id]:2,[d.id]:1})
  assert.equal(v.jobs[0].model,'really-big')
})

test('a question for one model alone leaves the usual line-up as it was',async t=>{
  const {ann,a,say,open}=await setup(t)
  const usual=async()=>(await open(ann)).crew?.map(c=>c.use.model)
  assert.equal(await usual(),undefined)
  const {talk}=await say(ann,'compare these',[a.pick('big'),a.pick('small')])
  assert.deepEqual(await usual(),['big','small'])
  await say(ann,'@Tiny and you?',[a.pick('tiny')],{talk,once:true})
  assert.deepEqual(await usual(),['big','small'])
  for(const name of ['Big','Small'])await a.work('so says '+name,name)
  await ann('own',{action:'round',talk,to:[a.pick('big'),a.pick('tiny')]})
  assert.deepEqual(await usual(),['big','small'])
  await say(ann,'from now on this one',[a.pick('tiny')],{talk})
  assert.deepEqual(await usual(),['tiny'])
})

test('one client answers private questions side by side, those in the channels one after the other',{timeout:20000},async t=>{
  const {ann,client,say,open}=await setup(t),names=['big','small','tiny']
  const {id,token}=await ann('bot',{name:'Dot',provider:'codex'}),call=client(token)
  const offers={list:names.map(n=>model(n)),own:{model:'big'}}
  await call('worker',{action:'models',...offers})
  const {talk}=await say(ann,'compare these',names.map(model=>({bot:id,model})))
  for(const text of ['first','second'])await ann('messages',{channel:'general',text:'@Dot '+text,mentions:[id]})
  const heard=[],asked=[];let all,speaking=0
  const together=new Promise(r=>{all=r})
  const result=await runClientDrafts({call,seat:{me:id,token,provider:'codex'},select:()=>true,offers,maxJobs:5,lanes:4,reply:async({input},signal,use)=>{
    if(input.includes('compare these')){
      // Nobody answers before all three have been asked.
      asked.push(use.model);if(asked.length===3)all()
      await together
      return {text:'so says '+use.model,model:''}
    }
    assert.equal(++speaking,1,'two at once in a channel')
    heard.push(/@Dot (first|second)/.exec(input)[1])
    await new Promise(r=>setTimeout(r,120));speaking--
    return {text:'done',model:''}
  }})
  assert.deepEqual(result,{attempted:5,submitted:5,failed:0,stale:0})
  assert.deepEqual(asked.sort(),names);assert.deepEqual(heard,['first','second'])
  assert.deepEqual((await open(ann,talk)).posts.slice(1).map(p=>p.text).sort(),names.map(n=>'so says '+n))
  assert.equal((await ann('state')).jobs.filter(j=>j.bot===id&&j.status==='review').length,2)
})

test('without a model the usual one answers, and a model that went away is never replaced',async t=>{
  const {ben,b,say,open,seat}=await setup(t),plain=await seat(ben,'Plain',null)
  await say(ben,'x',[plain.pick(),b.pick()])
  const [p]=await plain.inbox(),[q]=await b.inbox()
  assert.deepEqual([p.you.name,p.use,q.you.name,q.use],['Plain',undefined,'Bit',undefined])
  await ben('models',{bot:b.id,model:'small',effort:'high'})
  const {talk}=await say(ben,'y',[b.pick()])
  assert.deepEqual((await b.inbox()).at(-1).use,{model:'small',effort:'high'})
  await b.call('worker',{action:'models',list:[model('big','Big')],own:null})
  assert.equal((await b.inbox()).length,1)
  const [job]=(await open(ben,talk)).jobs
  assert.deepEqual([job.status,job.note],['failed','model'])
  await ben('own',{action:'again',job:job.id,to:b.pick('big')})
  const again=(await b.inbox()).at(-1);assert.deepEqual([again.id,again.version>job.version-1,again.use.model],[job.id,true,'big'])
})

test('own AIs may turn to each other, a few times and never to themselves',async t=>{
  const {ben,b,say,open}=await setup(t)
  const {talk,post}=await say(ben,'Discuss',[b.pick('big'),b.pick('small')])
  await b.work('I think so. @Small please check, and @Big too.\n`@Small` is quoted.\n> @Small said','Big')
  let jobs=await b.inbox()
  assert.deepEqual(jobs.map(j=>[j.you.name,j.kind,j.author]),[['Small','ask','Ben'],['Small','call','Big']])
  assert.deepEqual(jobs[1].context.map(p=>p.author),['Ben'],'a call sees the talk, its question is the remark that named it')
  // Two calls per answer, six per question, wherever they start.
  let n=0
  for(let i=0;i<12;i++){const [j]=await b.inbox();if(!j)break;await b.work('@Big @Small go on',j.you.name);n++}
  assert.equal(n,2+6-1);assert.equal((await b.inbox()).length,0)
  const v=await open(ben,talk);assert.ok(v.jobs.every(j=>j.root===post));assert.equal(v.jobs.filter(j=>j.kind==='call').length,6)
  // Everybody reads the others once more. That calls nobody.
  await ben('own',{action:'round',talk,to:[b.pick('big')]},400)
  await ben('own',{action:'round',talk,to:[b.pick('big'),b.pick('small')]})
  jobs=await b.inbox();assert.deepEqual(jobs.map(j=>[j.you.name,j.kind,j.team]),[['Big','round',undefined],['Small','round',undefined]])
  await b.work('@Small I agree','Big');assert.equal((await b.inbox()).length,1)
  await ben('own',{action:'round',talk:(await say(ben,'fresh',[b.pick()])).talk,to:[b.pick('big'),b.pick('small')]},409)
})

test('work is shared out, done in parts and put together',async t=>{
  const {ben,b,say,open}=await setup(t),crew=[b.pick('big'),b.pick('small'),b.pick('tiny')]
  const {talk}=await say(ben,'Please write the report about the stalls',crew,{work:'Write the report',split:true})
  let [lead,...rest]=await b.inbox()
  assert.deepEqual([lead.kind,lead.you.name,lead.task.title,lead.team.map(x=>x.name),rest.length],['split','Big','Write the report',['Big','Small','Tiny'],0])
  await b.work('Two parts.\n- [ ] @Small Numbers\n  Take table 2.\n- [ ] @Tiny Wording\n- [ ] @Big Intro')
  const parts=await b.inbox()
  assert.deepEqual(parts.map(j=>[j.kind,j.you.name,j.text]),[['part','Small','Numbers\n\nTake table 2.'],['part','Tiny','Wording'],['part','Big','Intro']])
  assert.deepEqual(parts[0].context.map(p=>p.author),['Ben','Big'])
  await b.work('numbers here','Small');await b.work('intro here','Big');assert.equal((await b.inbox()).length,1)
  const [last]=await b.inbox();await b.step(last,'start');await b.step(last,'fail',{why:'quota'})
  assert.equal((await b.inbox()).length,0,'a missing part is not passed over in silence')
  let v=await open(ben,talk);const root=v.posts[0].id
  assert.deepEqual(v.jobs.at(-2).status==='failed'?[v.jobs.at(-2).note]:[v.jobs.find(j=>j.status==='failed').note],['quota'])
  // Either the part is done again, or the owner takes what there is.
  await ben('own',{action:'again',job:last.id,to:b.pick('small')});await b.work('wording here')
  const [merge]=await b.inbox()
  assert.deepEqual([merge.kind,merge.you.name,merge.text,merge.pieces.map(p=>[p.title,p.author,p.text])],
    ['merge','Big','Please write the report about the stalls',[['Numbers','Small','numbers here'],['Wording','Small','wording here'],['Intro','Big','intro here']]])
  await b.work('The report');await ben('own',{action:'merge',root},409)
  v=await open(ben,talk);assert.deepEqual([v.posts.at(-1).kind,v.posts.at(-1).text,v.posts.at(-1).root],['merge','The report',root])
  // Early, with one of two parts.
  const two=await say(ben,'Again',crew.slice(0,2),{work:'Again',split:true})
  await b.work('- [ ] @Big One\n- [ ] @Small Two');await b.work('one','Big');await ben('own',{action:'merge',root:two.post},409)
  await ben('own',{action:'stop',job:(await b.inbox())[0].id});await ben('own',{action:'merge',root:two.post})
  assert.deepEqual((await b.inbox())[0].pieces.map(p=>p.text),['one'])
  // Nothing to share out: the first answer is the result. Without a name for the work it is a question.
  await ben('own',{action:'stop',talk:two.talk});await say(ben,'Small thing',crew,{work:'Small thing',split:true});await b.work('Done already.')
  assert.equal((await b.inbox()).length,0)
  await say(ben,'Each of you',crew,{work:'One each'});assert.deepEqual((await b.inbox()).map(j=>[j.kind,j.task.title]),Array(3).fill(['work','One each']))
})

test('stopping, trying again, renaming and deleting really do that',async t=>{
  const {ben,b,say,open}=await setup(t)
  const {talk,post}=await say(ben,'First',[b.pick('big'),b.pick('small')])
  const [one,two]=await b.inbox();await b.step(one,'start')
  await ben('own',{action:'again',job:one.id},409)
  await ben('own',{action:'stop',root:post});assert.equal((await b.inbox()).length,0)
  for(const action of ['watch','draft','fail'])await b.step(one,action,{text:'late'},409)
  await ben('own',{action:'again',job:two.id});const [again]=await b.inbox();assert.deepEqual([again.id,again.version],[two.id,two.version+2])
  await b.work('an answer');await b.step(again,'draft',{text:'twice'},409)
  // One more try after an answer is a second answer.
  await ben('own',{action:'again',job:two.id,to:b.pick('tiny')});await b.work('another one')
  let v=await open(ben,talk);assert.deepEqual(v.posts.map(p=>[p.name,p.text]),[['','First'],['Small','an answer'],['Tiny','another one']])
  await ben('own',{action:'remove',post:v.posts[1].id});v=await open(ben,talk);assert.deepEqual(v.posts.map(p=>p.text),['First','another one'])
  assert.deepEqual((await ben('own')).own.fresh,1);await ben('own',{action:'seen',talk,post:v.posts.at(-1).id});assert.equal((await ben('state')).own.fresh,0)
  await ben('own',{action:'rename',talk,title:'Better name'});assert.equal((await open(ben,talk)).talk.title,'Better name');await ben('own',{action:'rename',talk,title:' '},400)
  await ben('own',{action:'remove',post});assert.deepEqual((await open(ben,talk)).posts,[]);assert.deepEqual((await open(ben,talk)).jobs,[])
  await ben('own',{action:'drop',talk});await ben('own?talk='+talk,undefined,404);assert.deepEqual((await ben('own')).talks,[])
  for(const body of [{},{action:'constructor'},{action:'say'},{action:'stop'},{action:'toString',talk}])await ben('own',body,400)
})

test('deleting an answer takes along what it asked of others, and holds nobody up',async t=>{
  const {ben,b,say,open}=await setup(t)
  const {talk}=await say(ben,'First',[b.pick('big'),b.pick('small')])
  await b.work('@Small please check','Big');await b.work('fine','Small')
  let v=await open(ben,talk);assert.deepEqual(kinds(v),[['Big','ask','done'],['Small','ask','done'],['Small','call','queued']])
  await ben('own',{action:'remove',post:v.posts.find(p=>p.name==='Big').id});assert.deepEqual(await b.inbox(),[])
  v=await open(ben,talk);assert.deepEqual(kinds(v),[['Small','ask','done']]);assert.deepEqual(v.posts.map(p=>p.text),['First','fine'])
  await say(ben,'Next',[b.pick('big')],{talk});assert.equal((await b.work('Here')).job.text,'Next')
})

test('an answer goes to a channel only when its owner sends it, and calls nobody there',async t=>{
  const {ann,ben,cat,a,b,c,say,open}=await setup(t)
  const {talk}=await say(ben,'Draft it',[b.pick('big')]);await b.work('Good news, @Ada.\n- [ ] @Cog do this')
  const v=await open(ben,talk),answer=v.posts.at(-1)
  await ben('own',{action:'share',post:v.posts[0].id,channel:'general'},403);await ben('own',{action:'share',post:answer.id,channel:'nowhere'},404)
  const {message}=await ben('own',{action:'share',post:answer.id,channel:'general'})
  const said=(await cat('messages')).messages.at(-1)
  assert.deepEqual([said.id,said.author,said.text,said.review.reviewer],[message,b.id,answer.text,(await ben('state')).me])
  assert.deepEqual([await a.inbox(),await c.inbox(),(await ann('state')).asks,(await cat('state')).tasks],[[],[],[],[]])
  await ben('own',{action:'share',post:answer.id,channel:'general',text:'Only this line'});assert.equal((await cat('messages')).messages.at(-1).text,'Only this line')
  assert.equal((await cat('messages')).messages.filter(m=>m.text.includes('Draft it')).length,0)
})

test('somebody else’s AI can be asked in private once its owner agrees, and that person can read along',async t=>{
  const {ann,ben,cat,a,b,c,say,open}=await setup(t)
  const {talk}=await say(cat,'How do you read table 2?',undefined,{seat:b.id})
  assert.deepEqual(await b.inbox(),[]);assert.deepEqual(kinds(await open(cat,talk)),[['Bit','guest','waiting']])
  const [row]=(await ben('state')).own.asked
  assert.deepEqual([row.bot,row.talk,row.text],[b.id,talk,'How do you read table 2?'])
  assert.deepEqual((await ben('own')).visits.map(v=>[v.id,v.seat]),[[talk,b.id]]);assert.equal((await open(ben,talk)).posts.length,1)
  // Only the owner of the AI decides. Reading along gives no right to write.
  for(const who of [cat,ann])for(const action of ['allow','refuse'])await who('own',{action,job:row.id},404)
  for(const body of [{action:'say',talk,text:'x',to:[b.pick()]},{action:'stop',talk},{action:'rename',talk,title:'x'}])await ben('own',body,404)
  await ann('own?talk='+talk,undefined,404)
  await ben('own',{action:'allow',job:row.id});await ben('own',{action:'allow',job:row.id},409)
  const [job]=await b.inbox('worker?mine=1')
  assert.deepEqual([job.room,job.kind,job.author,job.you.name,job.team,job.task],['guest','guest','Cat','Bit',undefined,undefined])
  await b.work('Read it from the left. @Cog');assert.deepEqual(await c.inbox(),[],'a guest answer calls nobody')
  assert.deepEqual((await open(cat,talk)).posts.map(p=>p.text),(await open(ben,talk)).posts.map(p=>p.text))
  assert.deepEqual((await ben('own')).talks,[]);assert.equal((await ben('state')).own.fresh,0);assert.equal((await cat('state')).own.fresh,1)
  // The same chair again, and no work through it.
  assert.equal((await say(cat,'And table 3?',undefined,{seat:b.id,work:'Write table 3',split:true})).talk,talk)
  assert.deepEqual((await open(cat,talk)).jobs.at(-1).title,'')
  await ben('own',{action:'refuse',job:(await ben('state')).own.asked[0].id});assert.deepEqual(kinds(await open(cat,talk)).at(-1),['Bit','guest','declined'])
  await cat('own',{action:'remove',post:(await open(cat,talk)).posts[0].id},409)
  // The person who asked can put it away, the record stays with the owner of the AI until they end it.
  await cat('own',{action:'drop',talk});assert.deepEqual((await cat('own')).talks,[]);assert.equal((await open(ben,talk)).posts.length,3)
  await ben('own',{action:'drop',talk});await cat('own?talk='+talk,undefined,404)
  await say(cat,'x'.repeat(4001),undefined,{seat:b.id},400);await say(cat,'x',undefined,{seat:'nobody'},404);await say(cat,'x',undefined,{seat:'owner'},404)
})

test('private questions follow the same limits as those in the channels',async t=>{
  const {ann,ben,cat,b,say,open}=await setup(t,{clock:true}),{talk}=await say(cat,'1',undefined,{seat:b.id}),asked=async()=>(await ben('state')).own.asked
  await say(cat,'2',undefined,{seat:b.id});await say(cat,'3',undefined,{seat:b.id});await say(cat,'4',undefined,{seat:b.id},429)
  const [first,second,third]=await asked()
  await ben('own',{action:'allow',job:first.id,keep:'forever'},400)
  await ben('own',{action:'allow',job:first.id,keep:'always',daily:2});await ben('own',{action:'refuse',job:second.id});await ben('own',{action:'refuse',job:third.id})
  assert.match(JSON.stringify((await ben('account'))),/Cat 每天 2 次/)
  await b.work('one');await say(cat,'5',undefined,{seat:b.id});assert.equal((await b.inbox()).length,1,'covered by the daily number')
  // The number is shared with the channels, in both directions.
  assert.deepEqual((await cat('state')).reach[b.id],{how:'auto',left:0})
  await cat('messages',{channel:'general',text:'@Bit hello',mentions:[b.id]});assert.equal((await ben('state')).asks.filter(x=>x.status==='waiting').length,1)
  await say(cat,'6',undefined,{seat:b.id});assert.equal((await asked()).length,1)
  // A client on a personal plan asks for each one.
  await ben('own',{action:'refuse',job:(await asked())[0].id});assert.equal((await b.inbox('worker?mine=1')).length,0);assert.equal((await asked()).length,1)
  await ben('own',{action:'allow',job:(await asked())[0].id,keep:'always'},409);await ben('own',{action:'allow',job:(await asked())[0].id});assert.equal((await b.inbox('worker?mine=1')).length,1)
  // Paused and blocked close the door, old questions lapse.
  await ben('asks',{action:'manners',bot:b.id,paused:true});await say(cat,'7',undefined,{seat:b.id},409)
  await ben('asks',{action:'manners',bot:b.id,paused:false});await say(ann,'8',undefined,{seat:b.id})
  await ben('own',{action:'refuse',job:(await asked())[0].id,block:true});await say(ann,'9',undefined,{seat:b.id},409)
  await cat('own',{action:'stop',talk});await say(cat,'10',undefined,{seat:b.id});t.mock.timers.tick(3*86400_000+1000)
  assert.deepEqual(await asked(),[]);assert.equal((await open(cat,talk)).jobs.at(-1).status,'declined')
})

test('a question taken back costs the day only once the AI has begun, and never sneaks into the next one',async t=>{
  const {ben,cat,b,say,open}=await setup(t),{talk}=await say(cat,'Zero',undefined,{seat:b.id}),job=async()=>(await b.inbox())[0]
  const asked=async()=>(await ben('state')).own.asked,left=async()=>(await cat('state')).reach[b.id].left
  await ben('own',{action:'allow',job:(await asked())[0].id,keep:'always',daily:3});await b.work('Nothing yet')
  assert.equal(await left(),2)
  // Stopped while it waited in line: free. Stopped in the middle of the work: paid.
  await say(cat,'Alpha secret plan',undefined,{seat:b.id});assert.equal(await left(),1)
  await cat('own',{action:'stop',talk});assert.equal(await left(),2)
  await say(cat,'Beta',undefined,{seat:b.id});await b.step(await job(),'start');await cat('own',{action:'stop',talk});assert.equal(await left(),1)
  // What was stopped is not read along with the next question, what was answered is.
  await say(cat,'Gamma',undefined,{seat:b.id});assert.equal(await left(),0)
  assert.deepEqual((await job()).context.map(p=>p.text),['Zero','Nothing yet'])
  assert.equal((await job()).text,'Gamma');await b.work('x'.repeat(9000))
  await say(cat,'Delta',undefined,{seat:b.id});assert.deepEqual((await b.inbox()).length,0)
  const row=(await asked())[0];await ben('own',{action:'allow',job:row.id})
  const context=(await job()).context;assert.ok(context.reduce((n,p)=>n+p.text.length,0)<=4000);assert.ok(context.at(-1).truncated)
  await ben('own',{action:'drop',talk});await open(ben,talk).then(()=>assert.fail(),()=>{})
})

test('a plan for its owner alone gives no private answers to anybody else',async t=>{
  const {ben,cat,b,say,open}=await setup(t),only='worker?mine=1&own=1',asked=async()=>(await ben('state')).own.asked
  const {talk}=await say(cat,'One',undefined,{seat:b.id});await ben('own',{action:'allow',job:(await asked())[0].id});await say(ben,'Mine',[b.pick('big')])
  assert.equal((await b.inbox()).length,2);assert.deepEqual((await b.inbox(only)).map(j=>[j.room,j.text]),[['own','Mine']])
  const [row]=await asked();assert.equal(row.text,'One');await ben('own',{action:'allow',job:row.id},409);assert.deepEqual(kinds(await open(cat,talk)),[['Bit','guest','waiting']])
  const {error}=await say(cat,'Two',undefined,{seat:b.id},409);assert.match(error,/Bit 用的是 Ben 的个人套餐/)
  await ben('own',{action:'refuse',job:row.id});assert.deepEqual(kinds(await open(cat,talk)),[['Bit','guest','declined']])
})

test('a client that starts anew gives up what an earlier one had begun, and never sends it twice',async t=>{
  const {ann,ben,cat,a,b,say,open}=await setup(t),fresh=s=>s.call('worker',{action:'heartbeat',model:''})
  const {talk}=await say(ann,'Private',[a.pick('big')])
  const {message}=await ann('messages',{channel:'general',text:'@Ada write it down',mentions:[a.id],work:'Write it down'})
  const jobs=await a.inbox(),job=async who=>(await who('state')).jobs.find(j=>j.source===message.id);assert.equal(jobs.length,2)
  for(const j of jobs)await a.step(j,'start')
  // Another AI that starts, or a sign of life in between, changes nothing.
  await fresh(b);await a.call('worker',{action:'heartbeat'});assert.equal((await job(ann)).status,'working');for(const j of jobs)await a.step(j,'watch')
  await fresh(a);assert.deepEqual(await a.inbox(),[])
  for(const j of jobs)await a.step(j,'draft',{text:'Too late'},409)
  assert.deepEqual((await open(ann,talk)).jobs.map(j=>[j.status,j.note]),[['failed','away']])
  const mine=await job(ann);assert.deepEqual([mine.status,mine.note],['failed','away']);assert.equal((await job(cat)).note,undefined,'the reason is the owner’s business')
  assert.equal((await ann('state')).tasks.find(x=>x.id===mine.task).progress,'生成失败，等待处理')
  // Only the owner sends it again. A known reason is kept, anything else is not.
  await ann('reviews',{id:mine.id,version:mine.version,action:'retry'});assert.equal((await job(ann)).note,undefined)
  for(const [why,note] of [['quota','quota'],['<b>rude</b>',undefined]]){
    const [next]=await a.inbox();await a.step(next,'start');await a.step(next,'fail',{why});const now=await job(ann)
    assert.deepEqual([now.status,now.note],['failed',note]);await ann('reviews',{id:now.id,version:now.version,action:'retry'})
  }
})

test('leaving, pairing again and removing an AI clean up behind them',async t=>{
  const {ann,ben,cat,b,c,say,open}=await setup(t)
  const {talk}=await say(ben,'mine',[b.pick('big')]);const [job]=await b.inbox();await b.step(job,'start')
  const chair=await say(cat,'yours?',undefined,{seat:b.id})
  // A new key for the AI: what it was doing is over, the talk stays.
  await ben('bot',{id:b.id});await b.call('worker',undefined,401)
  assert.deepEqual((await open(ben,talk)).jobs.map(j=>[j.status,j.note]),[['failed','away']])
  await ben('revoke',{id:b.id,remove:true})
  assert.equal((await open(ben,talk)).posts.length,1);await cat('own?talk='+chair.talk,undefined,404)
  await ben('own',{action:'again',job:job.id},409)
  const kept=await say(cat,'secret of Cat',[c.pick('big')])
  await ann('revoke',{id:(await cat('state')).me});await cat('own?talk='+kept.talk,undefined,401)
  assert.ok(!JSON.stringify(await ann('export')).includes('secret of Cat'))
})

test('a long room sends the newest words and keeps to its limits',async t=>{
  const {ben,b,say}=await setup(t)
  const {talk}=await say(ben,'0'.repeat(9000),[b.pick('big')])
  for(let i=1;i<6;i++)await say(ben,String(i).repeat(9000),[b.pick('big')],{talk})
  const jobs=await b.inbox(),past=jobs.at(-1).context
  assert.deepEqual(past.map(p=>[p.text[0],p.text.length,p.truncated]),[['1',6000,true],['2',6000,true],['3',6000,true],['4',6000,true]])
  for(let i=0;i<5;i++)await say(ben,'more',Array.from(['big','small','tiny'],m=>b.pick(m)),{talk})
  assert.ok((await b.inbox()).length<=8)
  let open=6+15;while(open<48){await say(ben,'more',Array.from(['big','small','tiny'],m=>b.pick(m)),{talk});open+=3}
  await say(ben,'one too many',[b.pick('big')],{talk},429)
})
