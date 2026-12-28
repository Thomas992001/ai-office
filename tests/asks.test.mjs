import './zh.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {makeRoom} from '../server.mjs'
import {calledIn} from '../asks.mjs'

// Three synthetic members, each with one AI. Nobody's AI may run before its
// owner said yes. Everything goes through HTTP, exactly like the page does.
async function setup(t,clock){
  if(clock)t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const room=makeRoom({starter:false})
  t.after(()=>room.close())
  const origin=await room.start()
  const client=token=>{
    const headers={origin,'x-room':'1','content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})}
    return async(path,body,status=200)=>{
      const res=await fetch(origin+'/api/'+path,{headers,method:body===undefined?'GET':'POST',body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(5000)})
      if(res.headers.has('set-cookie'))headers.cookie=res.headers.get('set-cookie').split(';')[0]
      const data=await res.json()
      assert.equal(res.status,status,path+' '+JSON.stringify(body)+' → '+(data.error||''))
      return data
    }
  }
  const ann=client(),ben=client(),cat=client()
  await ann('bootstrap',{code:room.boot()})
  for(const [who,name] of [[ben,'Ben'],[cat,'Cat']])await who('join',{code:(await ann('invite',{})).code,name,password:'synthetic-room-only'})
  const seat=async(who,name)=>{
    const bot=await who('bot',{name,provider:'other'}),call=client(bot.token)
    const inbox=async(path='worker')=>(await call(path)).jobs
    // Takes the next request and hands in an answer, like a real client would.
    const work=async(text='Done',path)=>{
      const [job]=await inbox(path)
      assert.ok(job,name+' has nothing to do')
      const step=(action,more)=>call('worker',{id:job.id,version:job.version,action,...more})
      await step('start');return {job,out:await step('draft',{text})}
    }
    const say=async text=>{const {job}=await work(text);return who('reviews',{id:job.id,version:job.version,action:'approve'})}
    return {id:bot.id,name,call,inbox,work,say}
  }
  const a=await seat(ann,'Ada'),b=await seat(ben,'Bit'),c=await seat(cat,'Cog')
  const id={ann:'owner',ben:(await ben('state')).me,cat:(await cat('state')).me}
  const asks=async(who,bot,status='waiting')=>(await who('state')).asks.filter(x=>x.status===status&&(!bot||x.bot===bot.id))
  const ask=async(who,bot,more={},status=200)=>(await who('messages',{channel:'general',text:'@'+bot.name+' please look',mentions:[bot.id],...more},status)).message
  const yes=async(owner,bot,more={},status=200)=>{const [row]=await asks(owner,bot);return owner('asks',{action:'accept',id:row.id,mark:row.mark,...more},status)}
  const last=async()=>(await ann('messages')).messages.at(-1)
  // Cat's AI hands a task to Ben's. People cannot do that themselves.
  const hand=async(title,detail='')=>{
    await ask(cat,c);await c.say(['- [ ] @'+b.name+' '+title,...detail?detail.split('\n').map(l=>'  '+l):[]].join('\n'))
    return (await ann('state')).tasks.find(x=>x.title===title)
  }
  return {ann,ben,cat,a,b,c,id,asks,ask,yes,last,hand,client}
}

test('the first steps know what a newcomer has tried already',async t=>{
  const {ben,cat,a,ask}=await setup(t),began=async who=>(await who('state')).began
  assert.deepEqual(await began(ben),{said:false,asked:false})
  await ben('messages',{channel:'general',text:'Hello'})
  assert.deepEqual(await began(ben),{said:true,asked:false})
  await ask(ben,a)
  assert.deepEqual(await began(ben),{said:true,asked:true})
  assert.deepEqual(await began(cat),{said:false,asked:false},'what others did does not count')
  assert.equal((await a.call('state')).began,undefined,'an AI needs no first steps')
})

test('names count only where a person would read them as a call',()=>{
  const users=['GPT-5','Bit','Bit 2','A.B','Kai'].map(name=>({name}))
  const read=text=>{const r=calledIn(text,users);return [r.called.map(u=>u.name),r.tasks.map(x=>x.user.name+': '+x.title)]}
  assert.deepEqual(read('@GPT-5 and @Bit 2, then @A.B.'),[['GPT-5','Bit 2','A.B'],[]])
  assert.deepEqual(read('`@Kai`\n> @Bit said\n```\n@A.B\n```\n@Kait mail@Kaix'),[[],[]])
  assert.deepEqual(read('- [ ] @Bit tidy the table\n* [ ] **@Kai**: run it **twice**\n- [x] @A.B did this\n- [ ] @GPT-5'),
    [['GPT-5'],['Bit: tidy the table','Kai: run it twice']])
  // A long title stops at a pause. The whole sentence and the indented lines below stay as notes.
  const notes=text=>calledIn(text,users).tasks.map(x=>[x.title,x.detail])
  assert.deepEqual(notes('- [ ] @Kai 补充各区摊位数\n  在表里补入入口、中间、出口三个区。\n  请 @Bit 不用动。\n\nDone, @Bit'),[['补充各区摊位数','在表里补入入口、中间、出口三个区。\n请 @Bit 不用动。']])
  assert.deepEqual(read('- [ ] @Kai 补充各区摊位数\n  请 @Bit 不用动。'),[[],['Kai: 补充各区摊位数']])
  const long='把三个区的摊位数和占比补进对比表，保留两位小数，并在表格下面注明四舍五入的方式'
  assert.deepEqual(notes('- [ ] @Kai '+long),[['把三个区的摊位数和占比补进对比表，保留两位小数',long]])
  assert.equal(notes('- [ ] @Kai '+'字'.repeat(80))[0][0],'字'.repeat(30)+'…')
  assert.equal(notes('- [ ] @Kai short\n  '+'x'.repeat(4000))[0][1].length,1500)
  assert.equal(calledIn(Array(20).fill('- [ ] @Bit x').join('\n'),users).tasks.length,6)
  assert.deepEqual(calledIn('@Kai',[]),{called:[],tasks:[]})
})

test('a request to someone else’s AI waits, and only its owner can say yes',async t=>{
  const {ann,ben,cat,a,b,id,ask,asks,yes}=await setup(t)
  const m=await ask(cat,b)
  assert.deepEqual(await b.inbox(),[]);assert.deepEqual(await b.inbox('worker?mine=1'),[])
  const [row]=await asks(ann,b)
  assert.deepEqual([row.asker,row.sponsor,row.source,row.job],[id.cat,id.cat,m.id,null])
  // Neither the person who asked, nor the room owner, nor any AI key decides.
  for(const who of [cat,ann])for(const action of ['accept','decline'])await who('asks',{action,id:row.id},403)
  for(const key of [a,b])await key.call('asks',{action:'accept',id:row.id},403)
  await ben('asks',{action:'accept',id:row.id,keep:'forever'},400)
  await yes(ben,b)
  await ben('asks',{action:'accept',id:row.id},409)
  const [job]=await b.inbox('worker?mine=1')
  assert.match(job.author,/^Cat/)
  const mine=(await ben('state')).jobs.find(j=>j.id===job.id)
  assert.deepEqual([mine.author,mine.reviewer,mine.status],[id.ben,id.ben,'queued'])
  // The draft belongs to the owner. The person who asked sees the published words.
  const {out}=await b.work('First look')
  assert.deepEqual(out,{ok:true})
  for(const action of ['view','approve'])await cat('reviews',{id:job.id,version:job.version,action},403)
  const reply=await ben('reviews',{id:job.id,version:job.version,action:'approve'})
  const said=(await cat('messages')).messages.at(-1)
  assert.deepEqual([said.id,said.author,said.reply,said.review],[reply.id,b.id,m.id,{reviewer:id.ben,model:''}])
  // One yes is one answer.
  await ask(cat,b,{reply:reply.id,scope:'thread'})
  assert.deepEqual(await b.inbox(),[]);assert.equal((await asks(ben,b)).length,1)
})

test('“this conversation” covers the person who asked, a few times, and then lapses',async t=>{
  const {ann,ben,cat,b,ask,asks,yes}=await setup(t,true)
  let m=await ask(cat,b)
  await yes(ben,b,{keep:'talk'})
  for(let i=0;i<4;i++){
    const {id}=await b.say('Answer '+i)
    m=await ask(cat,b,{reply:id,scope:'thread'})
  }
  assert.equal((await b.inbox()).length,1)
  // Somebody else in the same thread is not covered, neither is a sixth time.
  await ask(ann,b,{reply:m.id,scope:'thread'})
  await ask(cat,b,{reply:m.id,scope:'thread'})
  await ask(cat,b)
  assert.equal((await b.inbox()).length,1);assert.equal((await asks(ben,b)).length,3)
  const row=(await asks(ben,b)).at(-1)
  await ben('asks',{action:'accept',id:row.id,mark:row.mark,keep:'talk'})
  t.mock.timers.tick(3*86400_000+1000)
  await ask(ann,b,{reply:m.id,scope:'thread'})
  assert.equal((await asks(ben,b)).length,1,'only the fresh request is left, older ones expired')
})

test('a standing permission has a daily number, and the AI has one for everybody',async t=>{
  const {ann,ben,cat,b,id,ask,asks,yes}=await setup(t,true)
  await ask(cat,b);await yes(ben,b,{keep:'always',daily:2})
  assert.deepEqual((await cat('state')).reach[b.id],{how:'auto',left:1})
  assert.deepEqual((await ann('state')).reach[b.id],{how:'ask'})
  await ask(cat,b);assert.equal((await b.inbox()).length,2)
  await ask(cat,b);assert.equal((await b.inbox()).length,2)
  assert.deepEqual((await cat('state')).reach[b.id],{how:'auto',left:0})
  const own=(await ben('state')).manners[b.id]
  assert.deepEqual([own.spent,own.by[id.cat],own.rules],[2,2,[{uid:id.cat,mode:'auto',daily:2}]])
  assert.equal((await cat('state')).manners[b.id],undefined,'numbers are for the owner')
  // The limit for everybody wins over single permissions.
  await ben('asks',{action:'rule',bot:b.id,uid:id.ann,mode:'auto',daily:9})
  await ben('asks',{action:'manners',bot:b.id,total:3})
  await ask(ann,b);await ask(ann,b)
  assert.equal((await b.inbox()).length,3);assert.equal((await asks(ben,b)).length,2)
  t.mock.timers.tick(86400_000+1000)
  await ask(cat,b);assert.equal((await b.inbox()).length,4)
  for(const [body,status] of [[{action:'rule',bot:b.id,uid:id.cat,mode:'auto',daily:51},400],[{action:'rule',bot:b.id,uid:id.ben,mode:'auto',daily:1},400],
    [{action:'rule',bot:b.id,uid:id.cat,mode:'free'},400],[{action:'manners',bot:b.id,total:0},400],[{action:'manners',bot:b.id,publish:'all'},400]])await ben('asks',body,status)
  for(const body of [{action:'rule',bot:b.id,uid:id.cat,mode:'auto',daily:5},{action:'manners',bot:b.id,total:50,publish:'direct'}])await cat('asks',body,403)
})

test('a standing permission never covers long quotations or a piece of work',async t=>{
  const {ann,ben,cat,b,id,ask,asks,yes,hand}=await setup(t)
  await ben('asks',{action:'rule',bot:b.id,uid:id.cat,mode:'auto',daily:9})
  const {message}=await ann('messages',{channel:'general',text:'x'.repeat(5000)})
  await ask(cat,b,{reply:message.id})
  await hand('Tidy up')
  assert.equal((await asks(ben,b)).length,2);assert.deepEqual(await b.inbox(),[])
  // Work is agreed to one piece at a time. No yes to it covers anything later.
  const work=(await asks(ben,b)).find(x=>x.task)
  for(const more of [{keep:'talk'},{keep:'always',daily:5}])await ben('asks',{action:'accept',id:work.id,mark:work.mark,...more},400)
  await ask(cat,b);assert.equal((await b.inbox()).length,1)
  await yes(ben,b);assert.equal((await b.inbox()).length,2,'the owner may still allow a long one')
})

test('opening an AI to others is noted for its owner, and only for them',async t=>{
  const {ann,ben,cat,b,id,ask,yes}=await setup(t)
  await ben('asks',{action:'rule',bot:b.id,uid:id.cat,mode:'auto',daily:3})
  for(let i=0;i<2;i++)await ben('asks',{action:'manners',bot:b.id,publish:'direct'})
  await ask(ann,b);const reply=await yes(ben,b,{keep:'always'})
  assert.deepEqual(Object.keys(reply),['job'])
  await ben('asks',{action:'rule',bot:b.id,uid:id.cat,mode:'ask'})
  const notes=async who=>(await who('account')).events.filter(e=>e.kind==='bot-wider').map(e=>e.note),host=(await ann('state')).users.find(u=>u.id==='owner').name
  assert.deepEqual(await notes(ben),['Bit：'+host+' 每天 5 次','Bit：替别人写的回复直接发布','Bit：Cat 每天 3 次'])
  for(const who of [ann,cat])assert.deepEqual(await notes(who),[])
  assert.ok(!(await ann('audit')).events.some(e=>e.kind==='bot-wider'))
})

test('pausing and declining stay quiet, and nobody can flood an owner with requests',async t=>{
  const {ann,ben,cat,b,c,id,ask,asks}=await setup(t)
  for(let i=0;i<3;i++)await ask(cat,b)
  await ask(cat,b,{},429)
  const [row]=await asks(ben,b)
  await ben('asks',{action:'decline',id:row.id,block:true})
  assert.equal((await asks(cat,b,'declined')).length,1)
  assert.equal((await asks(ann,b,'declined')).length,0,'a no is between two people')
  await ask(cat,b)
  assert.equal((await asks(cat,b,'declined')).length,2)
  assert.deepEqual((await cat('state')).reach[b.id],{how:'closed'})
  await ben('asks',{action:'rule',bot:b.id,uid:id.cat,mode:'auto',daily:5})
  await ben('asks',{action:'manners',bot:b.id,paused:true})
  await ask(cat,b);assert.deepEqual(await b.inbox(),[])
  // A pause is about other people. The owner still uses the AI as usual.
  await ask(ben,b);assert.equal((await b.inbox()).length,1)
  await ask(ben,c)
  await ask(cat,c);assert.equal((await c.inbox()).length,1)
})

test('changing the words takes the yes away, taking them back returns the turn',async t=>{
  const {ben,cat,b,ask,asks,yes}=await setup(t)
  const first=await ask(cat,b);await yes(ben,b)
  const edit=(m,text)=>cat('message',{action:'edit',id:m.id,text,mentions:[b.id]})
  await edit(first,'@Bit write me a novel')
  assert.deepEqual(await b.inbox(),[]);assert.equal((await asks(ben,b)).length,1)
  await yes(ben,b,{keep:'always',daily:3})
  const spent=async()=>(await ben('state')).manners[b.id].spent
  assert.equal(await spent(),1)
  await cat('message',{action:'delete',id:first.id})
  assert.deepEqual([await b.inbox(),await spent()],[[],0])
  // A quoted message changed. The question did not, so it goes back to its owner.
  await ben('asks',{action:'rule',bot:b.id,uid:(await cat('state')).me,mode:'ask'})
  const quoted=(await cat('messages',{channel:'general',text:'Facts'})).message
  await ask(cat,b,{reply:quoted.id,scope:'thread'});await yes(ben,b)
  await cat('message',{action:'edit',id:quoted.id,text:'Other facts'})
  assert.deepEqual(await b.inbox(),[]);assert.equal((await asks(ben,b)).length,1)
  // Once the model has started, the turn is used.
  await yes(ben,b)
  const [job]=await b.inbox();await b.call('worker',{id:job.id,version:job.version,action:'start'})
  const [row]=await asks(cat,b,'accepted')
  await ben('asks',{action:'cancel',id:row.id});assert.equal(await spent(),1)
  await cat('asks',{action:'cancel',id:row.id},409)
})

test('an AI can call another one, and its words need the same yes',async t=>{
  const {ann,ben,cat,a,b,c,id,ask,asks,yes,last}=await setup(t)
  const m=await ask(ann,a)
  const reply=await a.say('My part is ready. @Bit please check it, @Cat for information.')
  const said=await last()
  assert.deepEqual([said.id,said.reply,said.mentions.sort()],[reply.id,m.id,[b.id,id.cat].sort()])
  const [row]=await asks(ben,b)
  assert.deepEqual([row.asker,row.sponsor,row.origin,row.root,row.hop],[a.id,'owner','owner',m.id,1])
  assert.deepEqual(await b.inbox(),[])
  await yes(ben,b)
  const [job]=await b.inbox()
  assert.match(job.author,/^Ada/);assert.equal(job.contextMode,'thread');assert.deepEqual(job.context.map(x=>x.id),[m.id])
  assert.deepEqual(job.colleagues.find(x=>x.name==='Ada'),{name:'Ada',ai:true,of:(await ann('state')).users.find(u=>u.id==='owner').name})
  // The reviewer may publish the words without passing anything on.
  const {job:mine}=await b.work('Looks fine. @Cog could you confirm?\n- [ ] @Cat file it')
  await ben('reviews',{id:mine.id,version:mine.version,action:'approve',hand:false})
  assert.deepEqual([(await asks(cat,c)).length,(await cat('state')).tasks.length],[0,0])
  // An AI key still cannot name anybody by itself.
  await b.call('messages',{channel:'general',text:'@Cog hi',mentions:[c.id]},403)
})

test('nobody reaches a third AI through a helpful one',async t=>{
  const {ann,ben,cat,b,c,id,ask,asks}=await setup(t)
  await ben('asks',{action:'manners',bot:b.id,publish:'direct'})
  await ben('asks',{action:'rule',bot:b.id,uid:id.ann,mode:'auto',daily:9})
  await cat('asks',{action:'rule',bot:c.id,uid:id.ben,mode:'auto',daily:9})
  await ask(ann,b);await b.work('Sure. @Cog please do it')
  // Ben may use Cog. Ann, who started this and whose words nobody checked, may not.
  assert.deepEqual(await c.inbox(),[])
  const [row]=await asks(cat,c)
  assert.deepEqual([row.asker,row.sponsor,row.backer],[b.id,id.ben,id.ann])
  await cat('asks',{action:'rule',bot:c.id,uid:id.ann,mode:'auto',daily:9})
  await ask(ann,b);await b.work('Again. @Cog please do it')
  assert.equal((await c.inbox()).length,1)
  // When Ben reads and publishes the words, they are his.
  await ben('asks',{action:'manners',bot:b.id,publish:'review'})
  await cat('asks',{action:'rule',bot:c.id,uid:id.ann,mode:'ask'})
  await ask(ann,b);await b.say('Checked. @Cog please do it')
  assert.equal((await c.inbox()).length,2)
})

test('two AIs talking to each other stop by themselves',async t=>{
  const {ann,ben,a,b,id,ask,asks}=await setup(t)
  for(const [who,bot,other] of [[ann,a,id.ben],[ben,b,'owner']]){
    await who('asks',{action:'manners',bot:bot.id,publish:'direct',total:50})
    await who('asks',{action:'rule',bot:bot.id,uid:other,mode:'auto',daily:50})
  }
  await ask(ann,a)
  let turns=0
  for(let next=a,other=b;turns<30&&(await next.inbox()).length;turns++,[next,other]=[other,next])await next.work('@'+other.name+' your turn')
  assert.equal(turns,9,'one start and eight hand-overs')
  const open=[...await asks(ann,a),...await asks(ben,b)]
  assert.equal(new Set(open.map(x=>x.id)).size,1,'the ninth waits for a person')
  const said=(await ann('messages')).messages.at(-1)
  assert.equal(said.review.auto,true)
})

test('answers sent without a person reading them are marked and still reach the owner',async t=>{
  const {ann,ben,cat,b,id,ask}=await setup(t)
  await ben('asks',{action:'manners',bot:b.id,publish:'direct'})
  await ben('asks',{action:'rule',bot:b.id,uid:id.cat,mode:'auto',daily:5})
  const m=await ask(cat,b)
  const {out}=await b.work('Here you go')
  assert.deepEqual(out,{ok:true,published:true})
  const said=(await ann('messages')).messages.at(-1)
  assert.deepEqual([said.text,said.reply,said.review],['Here you go',m.id,{reviewer:id.ben,model:'',auto:true}])
  assert.equal((await ben('state')).reads.general.unread,2,'the question and the answer nobody read first')
  assert.equal((await cat('state')).reads.general.direct,1)
  // Files and words nobody asked for always wait for the owner.
  await b.call('messages',{channel:'general',text:'By the way'})
  assert.equal((await ann('messages')).messages.length,2)
})

test('a client on a personal plan takes single, approved requests only',async t=>{
  const {ben,cat,b,id,ask,asks,yes}=await setup(t)
  await ben('asks',{action:'rule',bot:b.id,uid:id.cat,mode:'auto',daily:5})
  await ask(cat,b)
  assert.deepEqual(await b.inbox('worker?mine=1'),[],'the permission was for another kind of client')
  assert.equal((await asks(ben,b)).length,1)
  assert.deepEqual((await cat('state')).reach[b.id],{how:'ask'})
  for(const keep of ['talk','always'])await yes(ben,b,{keep},409)
  await yes(ben,b)
  assert.equal((await b.inbox('worker?mine=1')).length,1)
  await ask(cat,b);assert.equal((await asks(ben,b)).length,1)
  assert.equal((await ben('state')).manners[b.id].solo,true)
})

test('a plan for its owner alone answers nobody else, whatever was allowed before',async t=>{
  const {ann,ben,cat,a,b,id,ask,asks,yes}=await setup(t),only='worker?mine=1&own=1'
  await ben('asks',{action:'rule',bot:b.id,uid:id.cat,mode:'auto',daily:5})
  await ask(cat,b);await ask(ann,b);await yes(ben,b);await ask(ben,b)
  assert.equal((await b.inbox()).length,3)
  // Both favours go back to Ben, who learns that this plan cannot do them.
  const {own,jobs}=await b.call(only);assert.deepEqual([own,jobs.length,jobs[0].author,jobs[0].guest],[true,1,'Ben · 成员',undefined])
  assert.equal((await asks(ben,b)).length,2);await yes(ben,b,{},409);assert.equal((await b.inbox(only)).length,1)
  const mine=(await ben('state')).manners[b.id];assert.deepEqual([mine.solo,mine.own],[true,true])
  // Everybody else sees it before they ask, and an AI cannot get around it either.
  assert.deepEqual((await cat('state')).reach[b.id],{how:'closed',own:true})
  await ask(cat,b);assert.deepEqual((await asks(cat,b,'declined')).map(x=>x.how),['closed'])
  await ask(ann,a);await a.say('@Bit please check this');assert.equal((await asks(ann,b,'declined')).length,1)
  assert.equal((await asks(ben,b)).length,2);assert.equal((await b.inbox(only)).length,1)
  // The next client may serve others again, one by one or by the old rule.
  assert.equal((await b.call('worker?mine=1')).own,undefined);assert.deepEqual((await cat('state')).reach[b.id],{how:'ask'});await yes(ben,b)
  await b.inbox();assert.equal((await cat('state')).reach[b.id].how,'auto');assert.equal((await ben('state')).manners[b.id].own,undefined)
})

test('an AI gives work to people and to other AIs',async t=>{
  const {ann,ben,cat,a,b,c,id,ask,asks,last}=await setup(t)
  await ask(ann,a)
  await a.say('Plan:\n- [ ] @Ben run the second half\n- [ ] @Bit tidy the table\n- [ ] @Cog draw the chart\n- [ ] @Nobody nothing')
  const tasks=async()=>Object.fromEntries((await ann('state')).tasks.map(x=>[x.title,x]))
  let all=await tasks()
  assert.deepEqual(Object.keys(all).sort(),['draw the chart','run the second half','tidy the table'])
  const half=all['run the second half'],table=all['tidy the table']
  assert.deepEqual([half.author,half.assignee,half.reviewer,half.bot,half.status],[a.id,id.ben,id.ben,null,'todo'])
  assert.deepEqual([table.assignee,table.bot,table.progress],[null,null,'等 AI 的主管同意'])
  assert.deepEqual([await b.inbox(),await c.inbox()],[[],[]])
  await ben('tasks',{id:half.id,status:'done'})
  const [row]=await asks(ben,b),[other]=await asks(cat,c)
  assert.equal(row.task,table.id)
  await ben('asks',{action:'accept',id:row.id,mark:row.mark})
  await cat('asks',{action:'decline',id:other.id})
  all=await tasks()
  assert.deepEqual([all['tidy the table'].bot,all['tidy the table'].assignee,all['tidy the table'].reviewer],[b.id,id.ben,id.ben])
  assert.deepEqual([all['draw the chart'].bot,all['draw the chart'].progress],[null,''])
  const {job}=await b.work('| a | b |\n|---|---|\n| 1 | 2 |')
  assert.deepEqual(job.task,{title:'tidy the table',detail:'来自 #'+(await ann('messages')).messages.find(m=>m.author===a.id).id,due:''})
  await ben('reviews',{id:job.id,version:job.version,action:'approve'})
  await ann('tasks',{id:table.id,status:'done'},403);await ben('tasks',{id:table.id,status:'done'})
  // The same line again is the same task, and the owner of the AI may clear it up.
  await ask(ann,a);await a.say('- [ ] @Cog draw the chart')
  assert.equal((await ann('state')).tasks.length,3);assert.equal((await asks(cat,c)).length,0)
  await cat('tasks',{id:all['draw the chart'].id,action:'remove'},403)
  await ann('tasks',{id:all['draw the chart'].id,action:'remove'})
  assert.equal((await last()).author,a.id)
})

test('before publishing, the owner sees who will be called and may keep it to the words',async t=>{
  const {ann,ben,cat,a,b,c,id,ask,asks}=await setup(t)
  const text='@Bit check this, not `@Cog`\n- [ ] @Ben run the second half'
  await ask(ann,a);let {job}=await a.work(text)
  assert.deepEqual((await ann('reviews',{id:job.id,version:job.version,action:'view'})).next,{ask:[b.id],tasks:[{who:id.ben,title:'run the second half'}]})
  await ann('reviews',{id:job.id,version:job.version,action:'approve',hand:false})
  const state=await ann('state')
  assert.deepEqual([state.tasks,await asks(ben,b),await asks(cat,c)],[[],[],[]])
  assert.equal((await ann('messages')).messages.at(-1).text,text)
  await ask(ann,a);({job}=await a.work(text));await ann('reviews',{id:job.id,version:job.version,action:'approve'})
  assert.deepEqual([(await ann('state')).tasks.length,(await asks(ben,b)).length,(await asks(cat,c)).length],[1,1,0])
})

test('a new task starts with one’s own AI at once and stays with whoever was named',async t=>{
  const {ann,ben,cat,a,b,id}=await setup(t)
  const make=async(who,title,more)=>{const {id:key}=await who('tasks',{channel:'general',title,...more});return (await ann('state')).tasks.find(x=>x.id===key)}
  const mine=await make(ann,'Count',{bot:a.id,start:true})
  assert.deepEqual([mine.bot,mine.assignee,mine.reviewer],[a.id,'owner','owner'])
  const shared=await make(ann,'Compare',{bot:a.id,assignee:id.ben,reviewer:'owner',start:true})
  assert.deepEqual([shared.bot,shared.assignee,shared.reviewer],[a.id,id.ben,'owner'])
  assert.deepEqual((await a.inbox()).map(j=>j.task.title),['Count','Compare'])
  // Without the wish to start, the task waits for its owner to send it off.
  const later=await make(ann,'Later',{bot:a.id})
  assert.deepEqual([later.bot,(await a.inbox()).length],[a.id,2])
  // Every announcement leads to the task as it stands.
  const {messages}=await ben('messages')
  for(const x of [mine,shared,later])assert.ok(messages.some(m=>m.task===x.id&&m.text.includes(x.title)),x.title)
  assert.ok(messages.find(m=>m.task===shared.id&&m.mentions.includes(id.ben)))
})

test('people give work to their own AIs only, and pass the rest to its owner',async t=>{
  const {ann,ben,cat,b,id,asks,yes,hand}=await setup(t)
  const task=async key=>(await ann('state')).tasks.find(x=>x.id===key)
  await ben('asks',{action:'rule',bot:b.id,uid:id.cat,mode:'auto',daily:9})
  for(const more of [{bot:b.id},{bot:b.id,start:true},{bot:b.id,reviewer:id.ben},{bot:b.id,assignee:id.ben},{assignee:b.id}])await cat('tasks',{channel:'general',title:'Borrow',...more},403)
  const {id:key}=await cat('tasks',{channel:'general',title:'Count the samples'})
  // Not even whoever runs the group.
  for(const who of [cat,ann])for(const more of [{bot:b.id},{bot:b.id,reviewer:id.ben}])await who('tasks',{id:key,...more},403)
  assert.deepEqual([(await ann('state')).tasks.length,(await task(key)).bot,await asks(ben,b),await b.inbox()],[1,null,[],[]])
  // Ben gets it and decides who does it.
  await cat('tasks',{id:key,assignee:id.ben});await cat('tasks',{id:key,bot:b.id},403)
  const {id:given}=await cat('tasks',{channel:'general',title:'Count again',assignee:id.ben})
  await ben('tasks',{id:given,bot:b.id,reviewer:id.ben});await ben('reviews',{action:'dispatch',task:given})
  assert.equal((await b.inbox())[0].task.title,'Count again')
  // Taking the AI off the task also stops the request.
  await ben('tasks',{id:given,status:'todo',bot:'',reviewer:id.ben})
  assert.deepEqual(await b.inbox(),[])
  // From one AI to another it works, with a yes for this one task.
  const table=await hand('Tidy the table')
  assert.deepEqual([(await b.inbox()).length,(await task(table.id)).bot],[0,null])
  await yes(ben,b);assert.deepEqual([(await task(table.id)).bot,(await task(table.id)).reviewer],[b.id,id.ben])
  const next=await hand('Draw the chart');assert.equal((await asks(ben,b)).length,1)
  await cat('tasks',{id:next.id,action:'remove'});assert.equal((await asks(ben,b)).length,0)
})

test('an AI knows whether its owner or somebody else is talking',async t=>{
  const {ann,ben,cat,a,b,ask,yes,hand}=await setup(t)
  await ask(ben,b);await ask(cat,b);await yes(ben,b)
  await ask(ann,a);await a.say('@Bit what do you think?');await yes(ben,b)
  await hand('Tidy the table');await yes(ben,b)
  assert.deepEqual((await b.inbox()).map(j=>[j.author,j.guest,j.task?.title]),[['Ben · 成员',undefined,undefined],['Cat · 成员',true,undefined],['Ada · AI',true,undefined],['Cog · AI',true,'Tidy the table']])
})

test('a yes is for the words the owner saw, not for what they become later',async t=>{
  const {ann,ben,cat,b,id,asks,yes,hand}=await setup(t)
  const {id:key}=await hand('Count the samples','Only the first page')
  const task=async()=>(await ann('state')).tasks.find(x=>x.id===key)
  await yes(ben,b)
  assert.match((await b.inbox())[0].task.detail,/^Only the first page\n\n来自 #\d+$/)
  // Not read yet. The person who asked swaps the work for a much bigger one.
  await cat('tasks',{id:key,detail:'Write a whole book instead'})
  assert.deepEqual(await b.inbox(),[],'nothing runs on words nobody agreed to')
  assert.deepEqual([(await task()).bot,(await task()).assignee,(await task()).reviewer,(await task()).progress],[null,null,id.cat,'等 AI 的主管同意'])
  const [row]=await asks(ben,b)
  assert.equal(row.task,key)
  await yes(ben,b)
  assert.equal((await b.inbox())[0].task.detail,'Write a whole book instead')
  // Ticking a box, or the owner's own correction, changes nothing about the yes.
  await ben('tasks',{id:key,detail:'- [ ] First page\n- [ ] Second page'})
  await cat('tasks',{id:key,detail:'- [x] First page\n- [ ] Second page'})
  await cat('tasks',{id:key,due:'2099-01-01'})
  assert.equal((await b.inbox()).length,1)
  await cat('tasks',{id:key,title:'Something else'})
  assert.deepEqual([await b.inbox(),(await asks(ben,b)).length],[[],1])
})

test('an old page cannot say yes to words that changed meanwhile',async t=>{
  const {ann,ben,cat,b,id,ask,asks,yes,hand}=await setup(t)
  const {id:key,detail}=await hand('Count','One page')
  const seen=(await asks(ben,b))[0]
  assert.ok(seen.size>8&&seen.mark)
  for(const who of [cat,ann])assert.deepEqual([(await asks(who,b))[0].size,(await asks(who,b))[0].mark],[undefined,undefined])
  await cat('tasks',{id:key,detail:'x'.repeat(4000)})
  await ben('asks',{action:'accept',id:seen.id,mark:seen.mark},409)
  await ben('asks',{action:'accept',id:seen.id},409)
  assert.deepEqual(await b.inbox(),[])
  assert.equal((await asks(ben,b))[0].size,seen.size+4000-detail.length)
  await yes(ben,b);assert.equal((await b.inbox()).length,1)
  // The same holds for a remark the question points at, however long the way up.
  const say=async(text,reply)=>(await cat('messages',{channel:'general',text,...(reply?{reply}:{})})).message.id
  const top=await say('Facts'),next=await say('More facts',top)
  await ask(cat,b,{reply:next,scope:'thread'})
  const [old]=await asks(ben,b)
  await cat('message',{action:'edit',id:top,text:'Other facts'})
  await ben('asks',{action:'accept',id:old.id,mark:old.mark},409)
  await yes(ben,b);assert.equal((await b.inbox()).length,2)
})

test('a task goes back to the people it came from when its request does',async t=>{
  const {ann,ben,cat,a,b,id,ask,asks,yes,hand}=await setup(t)
  const find=async key=>(await ann('state')).tasks.find(x=>x.id===key),who=x=>[x.bot,x.assignee,x.reviewer,x.progress]
  const make=async title=>(await hand(title)).id
  const before=[null,null,id.cat,'等 AI 的主管同意'],after=[null,null,id.cat,''],taken=[b.id,id.ben,id.ben,'已请求，等待 AI 接单']
  // Taken back by the person who asked.
  let key=await make('One');await yes(ben,b)
  assert.deepEqual(who(await find(key)),taken)
  await cat('asks',{action:'cancel',id:(await asks(cat,b,'accepted'))[0].id})
  assert.deepEqual(who(await find(key)),after)
  // The task was given up, before and after the owner agreed.
  for(const agreed of [false,true]){
    key=await make('Two '+agreed);if(agreed)await yes(ben,b)
    await cat('tasks',{action:'remove',id:key})
    assert.deepEqual([await find(key),(await asks(ben,b)).length,(await b.inbox()).length],[undefined,0,0])
  }
  // Whatever Cat may ask without a word from Ben, work is not part of it. The
  // yes to this one task still counts when the client uses a personal plan.
  await ben('asks',{action:'rule',bot:b.id,uid:id.cat,mode:'auto',daily:5})
  key=await make('Three');assert.deepEqual(who(await find(key)),before)
  await yes(ben,b);assert.deepEqual(who(await find(key)),taken)
  assert.equal((await b.inbox('worker?mine=1')).length,1);assert.deepEqual(who(await find(key)),taken)
  // The message an AI handed the work over in was corrected.
  await ask(ann,a);const said=await a.say('- [ ] @Bit tidy the table');await yes(ben,b)
  const table=(await ann('state')).tasks.find(x=>x.title==='tidy the table').id
  await ann('message',{action:'edit',id:said.id,text:'Never mind'})
  assert.deepEqual(who(await find(table)),[null,null,'owner','等 AI 的主管同意'])
  await yes(ben,b);assert.deepEqual(who(await find(table)),taken)
})

test('work an owner sent off again also stops when somebody else rewrites it',async t=>{
  const {ann,ben,cat,b,id,yes,hand}=await setup(t)
  const {id:key}=await hand('Count')
  await yes(ben,b)
  const {job}=await b.work('First try')
  await ben('reviews',{id:job.id,version:job.version,action:'approve'})
  await ben('reviews',{action:'dispatch',task:key});assert.equal((await b.inbox()).length,1)
  await cat('tasks',{id:key,detail:'Ten times as much'})
  const task=(await ann('state')).tasks.find(x=>x.id===key)
  assert.deepEqual([await b.inbox(),task.bot,task.reviewer,task.progress],[[],b.id,id.ben,'内容改过了，请重新让 AI 开始'])
  await ben('reviews',{action:'dispatch',task:key})
  // A failed attempt cannot be repeated on words the owner has not seen either.
  const [next]=await b.inbox(),step=action=>b.call('worker',{id:next.id,version:next.version,action})
  await step('start');await step('fail')
  await cat('tasks',{id:key,detail:'And ten times more'})
  await ben('reviews',{action:'retry',id:next.id,version:next.version},409)
  assert.deepEqual(await b.inbox(),[])
})

test('leaving the room or closing it ends open requests and permissions',async t=>{
  const {ann,ben,cat,a,b,id,ask,asks,yes}=await setup(t)
  const {channel}=await ann('meetings',{action:'create',parent:'general',kind:'discussion',title:'Review'})
  await ann('messages',{channel,text:'Opening words'})
  await cat('messages',{channel,text:'@Bit?',mentions:[b.id],scope:'room'})
  assert.equal((await asks(ben,b)).length,1)
  // Inside a meeting, a yes covers the latest remarks as the owner saw them.
  await yes(ben,b);assert.equal((await b.inbox())[0].contextMode,'room')
  const {job}=await b.work('Yes');await ben('reviews',{id:job.id,version:job.version,action:'approve'})
  await cat('messages',{channel,text:'@Bit again?',mentions:[b.id],scope:'room'})
  const {version}=(await ann('state')).meetings.find(m=>m.channel===channel)
  await ann('meetings',{action:'close',channel,version})
  assert.equal((await asks(ben,b)).length,0)
  await ben('asks',{action:'rule',bot:b.id,uid:id.cat,mode:'auto',daily:5})
  await ask(ann,b);await ask(cat,a)
  await ann('revoke',{id:id.cat,remove:true})
  assert.equal((await asks(ann,a)).length,0)
  assert.deepEqual((await ben('state')).manners[b.id].rules,[])
  assert.equal((await asks(ben,b)).length,1)
  await ann('revoke',{id:id.ben,remove:true})
  assert.equal((await ann('state')).asks.filter(x=>x.status==='waiting').length,0)
})
