import './zh.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {makeRoom} from '../server.mjs'

const password='violet-harbor-synthetic-1'
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64')
function client(origin){
 let cookie
 const raw=(path,body,headers={})=>fetch(origin+path,{method:body===undefined?'GET':'POST',redirect:'manual',signal:AbortSignal.timeout(8000),
  headers:{origin,'x-room':'1','content-type':Buffer.isBuffer(body)?'application/octet-stream':'application/json',...(cookie?{cookie}:{}),...headers},
  body:body===undefined||Buffer.isBuffer(body)?body:JSON.stringify(body)})
 const call=async(path,body,status=200)=>{
  const r=await raw('/api/'+path,body)
  if(r.headers.getSetCookie().length)cookie=r.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ')
  const data=await r.json()
  assert.equal(r.status,status,path+' '+JSON.stringify(data))
  return data
 }
 call.raw=raw;call.cookie=()=>cookie
 return call
}
async function setup(t,...names){
 const room=makeRoom({starter:false});t.after(()=>room.close())
 const origin=await room.start(0),owner=client(origin)
 await owner('bootstrap',{code:room.boot()})
 const people=[]
 for(const name of names){
  const p=client(origin)
  await p('join',{name,password,code:(await owner('invite',{})).code})
  p.id=(await p('state')).me;people.push(p)
 }
 return {origin,owner,people}
}
const say=async(who,text,more={})=>(await who('messages',{channel:'general',text,...more})).message
const marks=async(who,ch='general')=>(await who('state')).reads[ch]
// Collects server events until the wanted one arrives.
async function listen(t,origin,who){
 const got=[],waiting=[]
 const req=http.get(origin+'/api/events',{headers:{cookie:who.cookie()}},res=>{
  let buf='';res.setEncoding('utf8')
  res.on('data',d=>{buf+=d;for(let i;(i=buf.indexOf('\n\n'))>=0;buf=buf.slice(i+2)){got.push(buf.slice(0,i));waiting.forEach(f=>f())}})
 })
 req.on('error',()=>{});t.after(()=>req.destroy())
 const until=async test=>{for(let i=0;i<100;i++){const hit=got.find(test);if(hit)return hit;await new Promise(r=>{waiting.push(r);setTimeout(r,50)})}throw Error('no event '+JSON.stringify(got))}
 await until(x=>x.includes('ready'));return {got,until}
}

test('unread counts, direct mentions, mute and read marks belong to each person',async t=>{
 const {origin,owner,people:[kit]}=await setup(t,'Kit')
 await say(owner,'before Lee joins')
 const lee=client(origin);await lee('join',{name:'Lee',password,code:(await owner('invite',{})).code})
 assert.equal((await marks(lee)).unread,0)
 const first=await say(kit,'first'),reply=await say(owner,'answer',{reply:first.id}),ping=await say(owner,'look',{mentions:[kit.id]})
 assert.deepEqual((({unread,direct})=>({unread,direct}))(await marks(kit)),{unread:3,direct:2})
 assert.equal((await marks(owner)).unread,1)
 assert.equal((await marks(lee)).unread,3)
 await kit('read',{channel:'general',id:reply.id});assert.equal((await marks(kit)).unread,1)
 // A late, older mark never brings read messages back. An explicit one does.
 await kit('read',{channel:'general',id:first.id});assert.equal((await marks(kit)).unread,1)
 await kit('read',{channel:'general',id:first.id,unread:true});assert.equal((await marks(kit)).unread,2)
 await kit('read',{channel:'general',muted:true,starred:true})
 assert.deepEqual((({muted,starred,unread})=>({muted,starred,unread}))(await marks(kit)),{muted:true,starred:true,unread:2})
 assert.equal((await kit('messages?channel=general')).readers.owner>=0,true)
 await kit('read',{all:true});assert.equal((await marks(kit)).unread,0)
 assert.equal((await owner('messages?channel=general')).readers[kit.id],ping.id)
 await kit('read',{channel:'general',id:99999});assert.equal((await owner('messages?channel=general')).readers[kit.id],ping.id)
 await kit('read',{channel:'general'},400);await kit('read',{channel:'nowhere',id:1},404)
 assert.deepEqual((await kit('messages?inbox=1')).messages.map(m=>m.id),[reply.id,ping.id])
})

test('typing, read and presence are light signals and typing never returns to its sender',async t=>{
 const {origin,owner,people:[kit]}=await setup(t,'Kit')
 const a=await listen(t,origin,owner),b=await listen(t,origin,kit)
 await a.until(x=>x.startsWith('event: presence')&&x.includes(kit.id))
 const before=a.got.filter(x=>x==='data: changed').length
 await kit('typing',{channel:'general'})
 assert.match(await a.until(x=>x.startsWith('event: typing')),new RegExp(kit.id))
 await kit('read',{channel:'general',id:0})
 await a.until(x=>x.startsWith('event: read'))
 assert.ok(!b.got.some(x=>x.startsWith('event: typing')))
 assert.equal(a.got.filter(x=>x==='data: changed').length,before)
 assert.equal((await owner('state')).users.find(u=>u.id===kit.id).online,true)
 await kit('typing',{channel:'nowhere'},404)
})

test('polls keep a readable text, one ballot each, hidden voters and a clear end',async t=>{
 const {owner,people:[kit,lee]}=await setup(t,'Kit','Lee')
 const {message}=await kit('polls',{channel:'general',question:'When',options:['Mon','Tue','Wed'],multi:false})
 assert.equal(message.text,'投票 · When\n1. Mon\n2. Tue\n3. Wed')
 const view=async who=>(await who('messages?channel=general')).polls[message.id]
 await lee('polls',{id:message.id,choices:[0]});await lee('polls',{id:message.id,choices:[2]});await owner('polls',{id:message.id,choices:[2]})
 const p=await view(lee);assert.deepEqual(p.options.map(o=>o.count),[0,0,2]);assert.deepEqual(p.mine,[2]);assert.equal(p.total,2)
 assert.deepEqual(p.options[2].voters.sort(),['owner',lee.id].sort())
 const waiting=async who=>(await who('state')).votes.map(v=>v.id)
 assert.deepEqual([await waiting(kit),await waiting(lee)],[[],[]],'one’s own poll and a cast vote do not wait')
 for(const choices of [[0,1],[3],[-1],['0'],'0'])await lee('polls',{id:message.id,choices},400)
 await lee('polls',{id:message.id,choices:[]});assert.equal((await view(lee)).total,1)
 assert.deepEqual(await waiting(lee),[message.id])
 await kit('message',{id:message.id,action:'edit',text:'changed'},409)
 await lee('polls',{id:message.id,action:'close'},403);await kit('polls',{id:message.id,action:'close'})
 await lee('polls',{id:message.id,choices:[1]},409);assert.equal((await view(kit)).closed,true)
 assert.deepEqual(await waiting(lee),[])
 const secret=(await owner('polls',{channel:'general',question:'Quiet',options:['A','B'],multi:true,hidden:true})).message
 await kit('polls',{id:secret.id,choices:[0,1]})
 assert.ok(!JSON.stringify((await lee('messages?channel=general')).polls[secret.id]).includes(kit.id))
 await owner('polls',{channel:'general',question:'Q',options:['same','Same']},409);await owner('polls',{channel:'general',question:'Q',options:['one']},400)
 await kit('message',{id:message.id,action:'delete'});assert.equal(await view(kit),undefined)
})

test('threads, jumps, filters and saved messages return the right rows',async t=>{
 const {owner,people:[kit]}=await setup(t,'Kit'),ids=[]
 for(let i=0;i<12;i++)ids.push((await say(i%2?kit:owner,'note '+i)).id)
 const a=await say(kit,'reply a',{reply:ids[3]}),b=await say(owner,'reply b',{reply:a.id});await say(kit,'reply c',{reply:ids[3]})
 const page=await kit('messages?channel=general');assert.deepEqual(page.threads[ids[3]],{n:2,last:b.id+1})
 const thread=await kit('messages?thread='+b.id);assert.equal(thread.root,ids[3]);assert.deepEqual(thread.messages.map(m=>m.id),[ids[3],a.id,b.id,b.id+1])
 assert.deepEqual((await kit('messages?channel=general&limit=4&around='+ids[5])).messages.map(m=>m.id),ids.slice(4,8))
 assert.equal((await kit('messages?q=note&from=owner')).messages.length,6)
 await kit('saves',{id:ids[1],saved:true});assert.equal((await kit('state')).saved[0].text,'')
 await kit('saves',{id:ids[1],saved:true,remind:Date.now()+3600_000});const kept=(await kit('state')).saved
 assert.equal(kept.length,1);assert.deepEqual([kept[0].mid,kept[0].channel,kept[0].author,kept[0].text],[ids[1],'general',kit.id,'note 1']);assert.deepEqual((await kit('messages?saved=1')).messages.map(m=>m.id),[ids[1]])
 assert.equal((await owner('state')).saved.length,0)
 await kit('saves',{id:ids[1],saved:true,remind:1},400);await kit('saves',{id:ids[1],saved:false});assert.equal((await kit('state')).saved.length,0)
})

test('attachments can carry words, stay with their uploader and leave the words behind',async t=>{
 const {owner,people:[kit]}=await setup(t,'Kit')
 const up=async(who,name,data,more='')=>who('files?channel=general&name='+encodeURIComponent(name)+more,data)
 const {file}=await up(kit,'chart.png',png,'&quiet=1');assert.equal((await owner('messages?channel=general')).messages.length,0)
 await owner('messages',{channel:'general',text:'mine',file:file.id},409)
 const m=await say(kit,'Look at the third column',{file:file.id});assert.equal(m.file,file.id)
 await kit('messages',{channel:'general',text:'again',file:file.id},409)
 await kit('message',{id:m.id,action:'edit',text:'Look at the fourth column'})
 const plain=(await up(kit,'notes.md',Buffer.from('# hi'))).file,auto=(await kit('messages?channel=general')).messages.find(x=>x.file===plain.id)
 await kit('message',{id:auto.id,action:'edit',text:'x'},400)
 const view=await kit.raw('/api/files/'+file.id+'/view');assert.equal(view.status,200);assert.equal(view.headers.get('content-type'),'image/png')
 assert.match(view.headers.get('content-security-policy'),/sandbox/);assert.equal(view.headers.get('x-content-type-options'),'nosniff');await view.arrayBuffer()
 const refused=await kit.raw('/api/files/'+plain.id+'/view');assert.equal(refused.status,415);await refused.text()
 assert.deepEqual(await kit('files/'+plain.id+'/preview'),{name:'notes.md',text:'# hi',truncated:false})
 assert.equal((await client((await kit.raw('/')).url.replace(/\/$/,'')).raw('/api/files/'+file.id+'/view')).status,401)
 await kit('remove',{id:file.id})
 assert.equal((await owner('messages?channel=general')).messages[0].text,'Look at the fourth column\n\n（附件已移除）')
})

test('channel settings stay with creator and owner, and an archive is read-only until restored',async t=>{
 const {owner,people:[kit,lee]}=await setup(t,'Kit','Lee')
 const {id}=await kit('channel',{parent:'general',name:'Drafts'})
 await lee('channel',{id,action:'edit',name:'Mine'},403);await kit('channel',{id,action:'edit',name:'Writing',topic:'v2'})
 await kit('channel',{id,action:'edit',name:'灵感'},409);await owner('channel',{id:'general',action:'archive'},400)
 const find=async()=>(await lee('state')).channels.find(c=>c.id===id)
 assert.equal((await find()).name,'Writing')
 const m=(await kit('messages',{channel:id,text:'kept'})).message
 await kit('channel',{id,action:'archive'});assert.ok((await find()).archived>0)
 for(const [path,body] of [['messages',{channel:id,text:'no'}],['tasks',{channel:id,title:'no'}],['react',{id:m.id,emoji:'👍'}],['typing',{channel:id}],
   ['polls',{channel:id,question:'q',options:['a','b']}],['message',{id:m.id,action:'delete'}],['channel',{id,action:'edit',name:'No'}]])await kit(path,body,409)
 assert.equal((await lee('messages?channel='+id)).messages.length,1)
 await kit('channel',{id,action:'restore'});assert.equal((await find()).archived,0)
 const main=(await owner('channel',{name:'Project'})).id,child=(await owner('channel',{name:'Part',parent:main})).id
 const live=(await owner('meetings',{action:'create',parent:main,kind:'discussion',title:'Sync'})).channel
 await owner('channel',{id:main,action:'archive'},409);await owner('meetings',{action:'close',channel:live,version:1})
 await owner('meetings',{action:'confirm',channel:live,version:2});await owner('channel',{id:main,action:'archive'})
 await owner('channel',{id:child,action:'restore'},409);await owner('channel',{parent:main,name:'More'},409)
 await owner('channel',{id:main,action:'restore'});assert.ok((await owner('state')).channels.filter(c=>c.parent===main||c.id===main).every(c=>!c.archived))
})

test('task plans hold dates, priority, notes and history, and only people change them',async t=>{
 const {origin,owner,people:[kit,lee]}=await setup(t,'Kit','Lee')
 const {id}=await kit('tasks',{channel:'general',title:'Write',due:'2027-02-03',priority:2,detail:'Two pages'})
 const get=async()=>(await kit('state')).tasks.find(x=>x.id===id)
 assert.deepEqual((({due,priority,detail})=>({due,priority,detail}))(await get()),{due:'2027-02-03',priority:2,detail:'Two pages'})
 for(const bad of [{due:'2027-02-30'},{due:'soon'},{priority:4},{priority:'1'},{title:''},{color:'red'}])await kit('tasks',{id,...bad},400)
 await lee('tasks',{id,title:'Mine'},403);await kit('tasks',{id,title:'Write it',due:null});await kit('tasks',{id,status:'doing',progress:'half'})
 const {events}=await lee('tasks?id='+id);assert.deepEqual(events.map(e=>e.note),['把状态改为进行中，认领了任务，进度 half','把标题改为“Write it”，取消了截止日期','创建了任务'])
 const {token}=await kit('bot',{name:'Helper',provider:'other'}),bot=(await kit('state')).users.find(u=>u.name==='Helper').id
 await kit('tasks',{id,status:'doing',bot})
 const r=await fetch(origin+'/api/tasks',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({id,status:'doing',progress:'x',title:'bot title'})})
 assert.equal(r.status,403);await r.text()
 await lee('tasks',{id,action:'remove'},403);await kit('tasks',{id,action:'remove'});assert.equal(await get(),undefined);await kit('tasks',{id,status:'todo'},404)
 await owner('state')
})

test('a task can change hands, tells the new person, and is free again once released',async t=>{
 const {people:[kit,lee,max]}=await setup(t,'Kit','Lee','Max')
 const {id}=await kit('tasks',{channel:'general',title:'Plot',detail:'- [ ] axes\n- [ ] legend'})
 const get=async()=>(await kit('state')).tasks.find(x=>x.id===id),inbox=async who=>(await who('messages?inbox=1')).messages.map(m=>m.text)
 await lee('tasks',{id,assignee:max.id},403);await kit('tasks',{id,assignee:'nobody'},400)
 await kit('tasks',{id,assignee:lee.id,status:'doing'});assert.equal((await get()).assignee,lee.id)
 assert.deepEqual(await inbox(lee),['任务 #'+id+' · Plot · 交给 @Lee']);assert.deepEqual(await inbox(max),[])
 await lee('tasks',{id,assignee:max.id},403);await max('tasks',{id,assignee:null},403)
 await lee('tasks',{id,detail:'- [x] axes\n- [ ] legend'});await lee('tasks',{id,detail:'- [x] axes\n- [ ] key'})
 await lee('tasks',{id,assignee:null});assert.deepEqual((({assignee,status})=>({assignee,status}))(await get()),{assignee:null,status:'todo'})
 const {events}=await kit('tasks?id='+id)
 assert.deepEqual(events.map(e=>e.note),['把状态改为待开始，放回了待认领','更新了说明','完成清单项“axes”','把状态改为进行中，把负责人改为 Lee','创建了任务'])
 await max('tasks',{id,status:'doing'});await max('tasks',{id,status:'done'});await kit('tasks',{id,assignee:lee.id},403)
 await kit('tasks',{channel:'general',title:'Proof',assignee:max.id});assert.match((await inbox(max))[0],/^新任务 #\d+ · Proof · 交给 @Max$/)
})

test('profiles accept small checked images and plain text only',async t=>{
 const {people:[kit,lee]}=await setup(t,'Kit','Lee')
 await kit('me',{title:'设计师',status:'改海报',emoji:'🎨',until:Date.now()+3600_000})
 const row=async()=>(await lee('state')).users.find(u=>u.id===kit.id)
 assert.deepEqual((({title,status,emoji})=>({title,status,emoji}))(await row()),{title:'设计师',status:'改海报',emoji:'🎨'})
 await kit('me',{emoji:'<b>'},400);await kit('me',{title:'a\nb'},400);await kit('me',{id:lee.id,title:'x'},403)
 await kit('avatar',Buffer.from('<svg onload=alert(1)>'),415);await kit('avatar',Buffer.alloc(97*1024),413);await kit('avatar',png)
 assert.ok((await row()).avatar>0)
 const r=await lee.raw('/api/avatar/'+kit.id);assert.equal(r.headers.get('content-type'),'image/png');assert.match(r.headers.get('content-security-policy'),/sandbox/);await r.arrayBuffer()
 await kit('me',{avatar:null});assert.equal((await row()).avatar,0)
 for(const look of ['a35','000',''])assert.equal((await kit('me',{look}),await row()).look,look)
 for(const look of ['c00','080','006','0000','<b>',7,null])await kit('me',{look},400)
 await lee('me',{id:kit.id,look:'a35'},403)
})

test('exports hold shared records without credentials and the full one is for the owner',async t=>{
 const {owner,people:[kit]}=await setup(t,'Kit');await say(kit,'hello *world*')
 const md=await kit.raw('/api/export?channel=general');assert.match(md.headers.get('content-disposition'),/^attachment/);const utc=await md.text();assert.match(utc,/\*\*Kit\*\* · .+ · #\d+\n\nhello \*world\*/)
 const east=await (await kit.raw('/api/export?channel=general&east=330')).text(),at=s=>Date.parse(/\*\*Kit\*\* · (\S+ \S+) · /.exec(s)[1].replace(' ','T')+'Z')
 assert.match(utc,/时间均为 UTC\n/);assert.match(east,/时间均为 UTC\+5:30\n/);assert.equal(at(east)-at(utc),330*60_000)
 for(const bad of ['-841','1.5']){const r=await kit.raw('/api/export?channel=general&east='+bad);assert.equal(r.status,400);await r.text()}
 const denied=await kit.raw('/api/export');assert.equal(denied.status,403);await denied.text()
 const all=await (await owner.raw('/api/export')).text(),data=JSON.parse(all);assert.equal(data.messages.at(-1).text,'hello *world*')
 for(const word of ['pass"','keyhash','s2:','expires','session'])assert.ok(!all.includes(word),word)
 assert.ok((await owner('audit')).events.some(e=>e.kind==='export'))
})

test('an exported hidden poll does not hint at who voted, and removed tasks stay out',async t=>{
 const {owner,people:[kit,lee]}=await setup(t,'Kit','Lee');owner.id='owner'
 const {id}=(await owner('polls',{channel:'general',question:'Quiet',options:['A','B'],hidden:true})).message
 // Votes are stored by member id. The first member picks B, so that order would show.
 const [first,...rest]=[owner,kit,lee].sort((a,b)=>a.id<b.id?-1:1)
 await first('polls',{id,choices:[1]});for(const p of rest)await p('polls',{id,choices:[0]})
 const gone=(await owner('tasks',{channel:'general',title:'Dropped plan'})).id;await owner('tasks',{id:gone,action:'remove'})
 const data=await (await owner.raw('/api/export')).json()
 assert.deepEqual(data.polls[0].votes,[{choice:0},{choice:0},{choice:1}])
 assert.ok(!data.tasks.some(x=>x.id===gone))
})

test('pages are validated, compressed, strict and answer on one exact host',async t=>{
 const {origin,owner}=await setup(t),plain=(path,headers={})=>new Promise((ok,no)=>http.get(origin+path,{headers},r=>{const c=[];r.on('data',d=>c.push(d)).on('end',()=>ok({status:r.statusCode,headers:r.headers,body:Buffer.concat(c)}))}).on('error',no))
 const page=await plain('/',{'accept-encoding':'gzip, br'});assert.equal(page.status,200);assert.match(page.headers['content-type'],/^text\/html/)
 const csp=page.headers['content-security-policy'];assert.ok(!csp.includes('unsafe'));assert.match(csp,/require-trusted-types-for 'script'/)
 assert.equal(page.headers['x-frame-options'],'DENY');assert.match(page.headers['permissions-policy'],/camera=\(\)/)
 const js=await plain('/app.js',{'accept-encoding':'br'});assert.equal(js.headers['content-encoding'],'br')
 assert.equal((await plain('/app.js',{'if-none-match':js.headers.etag})).status,304)
 for(const p of ['/index.html','/dot','/dot.js','/../server.mjs','/%2e%2e/server.mjs','/nothing.js','/public/app.js'])assert.notEqual((await plain(p)).status,200,p)
 const port=new URL(origin).port,moved=await plain('/',{host:'localhost:'+port});assert.equal(moved.status,302);assert.equal(moved.headers.location,origin+'/')
 assert.equal((await plain('/api/state',{host:'localhost:'+port})).status,403);assert.equal((await plain('/',{host:'evil.invalid'})).status,403)
 assert.match((await owner('state')).build,/^[a-f0-9]{12}$/)
})
