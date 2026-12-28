// What one person, or a stranger, can use up of the room.
import './zh.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {makeRoom} from '../server.mjs'

// `once` would give up on the error that a cut connection reports first.
const gone=s=>new Promise(ok=>s.on('error',()=>{}).on('close',ok))
const domain='room.example.invalid',external='https://'+domain,first='opal-ferry-synthetic-1-and-some-more'
async function setup(t){
 const dir=mkdtempSync(join(tmpdir(),'synthetic-limits-')),room=makeRoom({hosted:true,dir,external,starter:false,initialPassword:first})
 const db=new DatabaseSync(join(dir,'room.sqlite'));db.exec('PRAGMA busy_timeout=3000')
 t.after(()=>{db.close();room.close();rmSync(dir,{recursive:true,force:true,maxRetries:5})})
 const local=await room.start(0),port=Number(new URL(local).port)
 const head=(cookie,more={})=>({host:domain,origin:external,'x-room':'1',cookie,...more})
 const person=cookie=>({cookie,
  async call(path,body,status=200){
   const raw=Buffer.isBuffer(body),r=await new Promise((ok,no)=>{
    const q=http.request(local,{path:'/api/'+path,method:body===undefined?'GET':'POST',headers:head(cookie,{'content-type':raw?'application/octet-stream':'application/json'})},ok)
    q.on('error',no);q.end(body===undefined?undefined:raw?body:JSON.stringify(body))
   })
   let text='';for await(const c of r.setEncoding('utf8'))text+=c
   const data=JSON.parse(text);assert.equal(r.statusCode,status,path+' '+text.slice(0,200))
   return {...data,cookie:r.headers['set-cookie']?.[0].split(';')[0]}
  }})
 const guest=person(''),owner=person((await guest.call('login',{name:'Owner',password:first})).cookie)
 const joinIn=async name=>person((await guest.call('join',{name,password:'violet-harbor-synthetic-1',code:(await owner.call('invite',{})).code})).cookie)
 return {db,local,port,head,owner,joinIn}
}

test('a body that never comes is dropped after ten seconds, a member on a slow line is not',async t=>{
 const {port,owner,head}=await setup(t)
 t.mock.timers.enable({apis:['setTimeout']})
 // The answer to `expect` shows that the room has the request in hand.
 async function half(cookie,path,length){
  const s=net.connect(port,'127.0.0.1');s.gone=gone(s);await once(s,'connect')
  s.write('POST /api/'+path+' HTTP/1.1\r\n'+Object.entries(head(cookie,{expect:'100-continue','content-length':length})).map(([k,v])=>k+': '+v+'\r\n').join('')+'\r\n')
  assert.match(String((await once(s,'data'))[0]),/^HTTP\/1\.1 100 /)
  return s
 }
 const stranger=await half('','login',500),member=await half(owner.cookie,'files?channel=general&name=slow.txt&quiet=1',10)
 stranger.write('{"name":');member.write('12345')
 t.mock.timers.tick(9999)
 assert.equal(await Promise.race([stranger.gone.then(()=>'closed'),new Promise(ok=>setImmediate(ok,'open'))]),'open')
 t.mock.timers.tick(1)
 await stranger.gone
 const answer=once(member,'data');member.write('67890')
 assert.match(String((await answer)[0]),/^HTTP\/1\.1 200 /)
 member.destroy()
})

test('when very many strangers wait at once, the one that waited longest goes first',async t=>{
 const {port,owner,head}=await setup(t),open=[]
 t.after(()=>open.forEach(s=>s.destroy()))
 for(let i=0;i<201;i++){
  const s=net.connect(port,'127.0.0.1');s.gone=gone(s);await once(s,'connect');open.push(s)
  s.write('POST /api/login HTTP/1.1\r\n'+Object.entries(head('',{expect:'100-continue','content-length':9})).map(([k,v])=>k+': '+v+'\r\n').join('')+'\r\n')
  await once(s,'data')
 }
 await open[0].gone
 assert.equal(open.filter(s=>s.destroyed).length,1)
 assert.equal((await owner.call('state')).me,'owner')
})

test('one upload at a time for each person, not for the whole room',async t=>{
 const {local,head,owner,joinIn}=await setup(t),kit=await joinIn('Kit'),path='files?channel=general&quiet=1&name='
 const slow=http.request(local,{path:'/api/'+path+'slow.txt',method:'POST',headers:head(kit.cookie,{expect:'100-continue','content-length':10,'content-type':'application/octet-stream'})})
 const done=once(slow,'response');slow.flushHeaders();await once(slow,'continue');slow.write('12345')
 await kit.call(path+'second.txt',Buffer.from('second'),429)
 await owner.call(path+'other.txt',Buffer.from('other'))
 slow.end('67890')
 const [r]=await done;r.resume();assert.equal(r.statusCode,200)
 await kit.call(path+'third.txt',Buffer.from('third'))
})

test('nobody can make the page everybody loads endless',async t=>{
 const {db,owner,joinIn}=await setup(t),kit=await joinIn('Kit'),id=(await kit.call('state')).me
 const task=db.prepare("INSERT INTO tasks(channel,author,title,status,assignee,created,updated,reviewer,detail) VALUES('general',?,?,?,?,?,?,?,?)")
 const add=(n,status,title,at=1,detail='')=>{db.exec('BEGIN');for(let i=0;i<n;i++)task.run(id,title+i,status,id,at+i,at+i,id,detail);db.exec('COMMIT')}
 add(299,'todo','open ');add(900,'done','old ',10)
 let {tasks}=await owner.call('state')
 assert.equal(tasks.filter(x=>x.status==='done').length,800)
 assert.ok(tasks.some(x=>x.title==='old 899')&&!tasks.some(x=>x.title==='old 99'))
 assert.equal(tasks.filter(x=>x.status==='todo').length,299)
 await kit.call('tasks',{channel:'general',title:'the last one'})
 assert.match((await kit.call('tasks',{channel:'general',title:'one too many'},409)).error,/先收尾/)
 // Others go on as before, and so does what is already there.
 await owner.call('tasks',{channel:'general',title:'from somebody else'})
 const mine=(await kit.call('state')).tasks.find(x=>x.title==='open 0')
 await kit.call('tasks',{id:mine.id,status:'doing',detail:'x'.repeat(4000)})
 // A full board has no new card for work given in passing. The AI is asked all the same.
 await kit.call('bot',{name:'Quill',provider:'other'})
 const quill=(await kit.call('state')).users.find(u=>u.name==='Quill').id
 await kit.call('messages',{channel:'general',text:'@Quill 写一段开场白',mentions:[quill],work:'写一段开场白'})
 assert.equal(db.prepare('SELECT COUNT(*) n FROM ai_jobs WHERE bot=? AND task IS NULL').get(quill).n,1)
 await kit.call('tasks',{id:mine.id,status:'done'})
 await kit.call('tasks',{channel:'general',title:'room again'})
 // Long notes count together.
 db.prepare("UPDATE tasks SET status='done',updated=5000 WHERE author=?").run(id);add(74,'todo','long ',9000,'y'.repeat(4000))
 await kit.call('tasks',{channel:'general',title:'long too',detail:'z'.repeat(4000)})
 assert.match((await kit.call('tasks',{channel:'general',title:'short',detail:'fine'},409)).error,/太长/)
 await kit.call('tasks',{channel:'general',title:'short'})
})

test('channels, links, files, meetings and seats end somewhere as well',async t=>{
 const {db,owner,joinIn}=await setup(t),kit=await joinIn('Kit'),id=(await kit.call('state')).me
 const fill=(n,sql,...a)=>{const s=db.prepare(sql);db.exec('BEGIN');for(let i=0;i<n;i++)s.run(...a.map(x=>typeof x==='function'?x(i):x));db.exec('COMMIT')}
 fill(500,'INSERT INTO links(channel,author,name,url,created) VALUES(?,?,?,?,1)','general',id,i=>'l'+i,i=>'https://drive.google.com/file/d/'+i)
 const link={channel:'general',name:'one more',url:'https://drive.google.com/file/d/synthetic/view'}
 assert.match((await kit.call('links',link,409)).error,/链接太多/);await owner.call('links',link)
 fill(200,"INSERT INTO users(id,name,kind,owner,provider,active) VALUES(?,?,'bot',?,'other',0)",i=>'gone-'+i,i=>'Gone '+i,id)
 assert.match((await kit.call('bot',{name:'Quill',provider:'other'},409)).error,/太多/);await owner.call('bot',{name:'Quill',provider:'other'})
 const meet={action:'create',parent:'general',title:'Monday',kind:'discussion'}
 fill(500,"INSERT INTO meetings(channel,parent,title,topic,kind,host,status,version,notes,items,confirmed) VALUES(?,'general',?,'','discussion',?,'done',1,'','[]','[]')",i=>'m-'+i,i=>'Past '+i,id)
 assert.match((await kit.call('meetings',meet,409)).error,/会议太多/);await owner.call('meetings',meet)
 // Rooms in a burst, then a pause. In all, a number nobody reaches by hand.
 let at=Date.now();t.mock.method(Date,'now',()=>at)
 for(let i=0;i<29;i++,at+=1000)await kit.call('channel',{parent:'general',name:'room '+i,topic:''})
 await kit.call('channel',{parent:'general',name:'room 29',topic:''},429)
 at+=300_000;await kit.call('channel',{parent:'general',name:'room 29',topic:''})
 const other=await joinIn('Lee'),lee=(await other.call('state')).me
 fill(500,'INSERT INTO channels(id,name,topic,creator) VALUES(?,?,?,?)',i=>'c-'+i,i=>'kept '+i,'',lee)
 assert.match((await other.call('channel',{parent:'general',name:'one more',topic:''},409)).error,/频道太多/)
})
