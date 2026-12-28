import './zh.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {createDecipheriv,createECDH,createPublicKey,hkdfSync,randomBytes,verify} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {makeRoom} from '../server.mjs'
import {bounds,seal,served} from '../push.mjs'

const domain='room.example.invalid',external='https://'+domain,minute=60_000,hour=60*minute,day=24*hour
const password=()=>randomBytes(32).toString('base64url'),raw64=v=>Buffer.from(v,'base64url')
const real={...bounds}
Object.assign(bounds,{beat:1,settle:25,open:25,answers:25,gap:25,calm:25,again:[15,15,15,15]})

// A browser: it knows the secret half of its keys and opens what it is sent.
function browser(host='fcm.googleapis.com'){
 const pair=createECDH('prime256v1');pair.generateKeys()
 const auth=randomBytes(16),address='https://'+host+'/fcm/send/'+randomBytes(12).toString('base64url')
 return {endpoint:address,p256dh:pair.getPublicKey('base64url'),auth:auth.toString('base64url'),
  open(body){
   const n=body[20],salt=body.subarray(0,16),theirs=body.subarray(21,21+n),box=body.subarray(21+n)
   assert.equal(body.readUInt32BE(16),4096);assert.equal(n,65);assert.ok(body.length<=4096)
   const derive=(key,salt,info,size)=>Buffer.from(hkdfSync('sha256',key,salt,info,size))
   const key=derive(pair.computeSecret(theirs),auth,Buffer.concat([Buffer.from('WebPush: info\0'),pair.getPublicKey(),theirs]),32)
   const d=createDecipheriv('aes-128-gcm',derive(key,salt,'Content-Encoding: aes128gcm\0',16),derive(key,salt,'Content-Encoding: nonce\0',12))
   d.setAuthTag(box.subarray(-16));const plain=Buffer.concat([d.update(box.subarray(0,-16)),d.final()])
   // After the text comes a 2 and then nothing but zeros.
   const end=plain.findLastIndex(x=>x);assert.equal(plain[end],2);return JSON.parse(plain.subarray(0,end))
  }}
}
async function setup(t){
 const now=Date.now.bind(Date);let ahead=0,room,local
 t.mock.method(Date,'now',()=>now()+ahead)
 const said=t.mock.method(console,'error',()=>{})
 // The push services. They check who writes the way the real ones do.
 const service={browsers:new Map(),got:[],topics:[],sizes:new Set(),status:201,signer:null,calls:0}
 async function outward(url,headers,body){
  service.calls++;service.sizes.add(body.length)
  const at=service.browsers.get(url),[,token,key]=/^vapid t=([\w-]+\.[\w-]+\.[\w-]+), k=([\w-]{87})$/.exec(headers.authorization),[head,claims,mark]=token.split('.'),k=raw64(key)
  assert.ok(verify('sha256',Buffer.from(head+'.'+claims),{key:createPublicKey({format:'jwk',key:{kty:'EC',crv:'P-256',x:k.subarray(1,33).toString('base64url'),y:k.subarray(33).toString('base64url')}}),dsaEncoding:'ieee-p1363'},raw64(mark)),'signature')
  const c=JSON.parse(raw64(claims));assert.equal(c.aud,new URL(url).origin);assert.equal(c.sub,external);assert.ok(c.exp>Date.now()/1000&&c.exp<=Date.now()/1000+86400)
  assert.equal(service.signer??=key,key);assert.equal(headers['content-encoding'],'aes128gcm');assert.equal(headers['content-type'],'application/octet-stream');assert.ok(Number(headers.ttl)>0)
  assert.match(headers.topic,/^[\w-]{1,32}$/)
  const status=typeof service.status==='function'?service.status(url):service.status
  if(status===0)throw Object.assign(Error('no way'),{code:'ECONNRESET'})
  if(status<300){const m=at.open(body);assert.equal(m.web_push,8030);assert.ok(m.notification.title&&m.notification.navigate.startsWith(external+'/#/'));service.got.push({to:at,...m.notification});service.topics.push(headers.topic)}
  return {status,text:''}
 }
 const dir=mkdtempSync(join(tmpdir(),'synthetic-push-'))
 t.after(()=>{room?.close();rmSync(dir,{recursive:true,force:true,maxRetries:5})})
 async function open(initialPassword){room?.close();room=makeRoom({hosted:true,dir,external,starter:false,initialPassword,outward});local=await room.start(0)}
 const raw=(path,{method='GET',headers={},body}={})=>new Promise((ok,no)=>{
  const req=http.request(local,{path,method,headers:{host:domain,...headers},signal:AbortSignal.timeout(5000)},res=>{
   let text='';res.setEncoding('utf8');res.on('data',s=>text+=s);res.on('end',()=>{let data=null;try{data=JSON.parse(text)}catch{}ok({status:res.statusCode,headers:res.headers,text,data})})
  });req.on('error',no);req.end(body)
 })
 function person(cookie){
  const ask=async(route,body,expected=200)=>{
   const post=body!==undefined,r=await raw('/api/'+route,{method:post?'POST':'GET',headers:{cookie,...(post?{origin:external,'x-room':'1','content-type':'application/json'}:{})},body:post?JSON.stringify(body):undefined})
   assert.equal(r.status,expected,route+' returned '+r.status+' '+(r.data?.error||''));return r.data
  }
  return {cookie,get:(route,status)=>ask(route,undefined,status),post:ask,
   // Turns notices on in a browser of this person, and hears the first one.
   async listen(more={},b=browser()){service.browsers.set(b.endpoint,b);const {endpoint,p256dh,auth}=b,n=service.got.length;const r=await ask('push',{action:'on',endpoint,p256dh,auth,every:false,quiet:false,hello:true,...more})
    if(r.sent){assert.equal(service.got.length,n+1);service.got.pop();service.topics.pop()}return Object.assign(b,{said:r})}}
 }
 const enter=async(route,body,cookie='')=>{
  const r=await raw('/api/'+route,{method:'POST',headers:{origin:external,'x-room':'1','content-type':'application/json',cookie},body:JSON.stringify(body)});assert.equal(r.status,200,r.text)
  const user=person(r.headers['set-cookie'][0].split(';')[0]);user.id=(await user.get('state')).me;return user
 }
 const words=new Map(),first=password();words.set('Owner',first);await open(first)
 const again=name=>enter('login',{name,password:words.get(name)}),owner=await again('Owner')
 const member=async(name='Member',cookie)=>{words.set(name,password());return enter('join',{code:(await owner.post('invite',{})).code,name,password:words.get(name)},cookie)}
 // An AI with an ordinary client.
 async function client(user,name='小克'){
  const {token:key,id}=await user.post('bot',{name,provider:'claude'}),call=async body=>{const r=await raw('/api/worker',{method:body?'POST':'GET',headers:{authorization:'Bearer '+key,...(body?{'content-type':'application/json'}:{})},body:body&&JSON.stringify(body)});assert.equal(r.status,200,r.text);return r.data}
  await call();return {id,key,call,take:async()=>{const j=await until(async()=>(await call()).jobs[0]);await call({action:'start',id:j.id,version:j.version});return j},
   give:(j,text)=>call({action:'draft',id:j.id,version:j.version,text,model:'test'})}
 }
 // The live connection of an open page.
 const watch=user=>new Promise((ok,no)=>{const req=http.get(local+'/api/events',{headers:{host:domain,cookie:user.cookie}},res=>{res.on('error',()=>0);res.once('data',()=>ok(()=>req.destroy()))});req.on('error',no)})
 const until=async(what,label='nothing happened')=>{for(let i=0;i<600;i++){const v=await what();if(v)return v;await new Promise(r=>setTimeout(r,5))}assert.fail(label)}
 const next=async n=>{await until(()=>service.got.length>=n,'notice '+n+' did not come, '+service.got.length+' did');return service.got[n-1]}
 const calm=async n=>{await new Promise(r=>setTimeout(r,140));assert.equal(service.got.length,n,JSON.stringify(service.got.slice(n).map(g=>g.title+' | '+g.body)))}
 // Something that happens while a notice still waits to go out.
 const before=async fn=>{const n=bounds.settle;bounds.settle=100_000;await fn();await new Promise(r=>setTimeout(r,40));bounds.settle=n;await say(owner,'别的话')}
 const say=async(user,text,mentions=[],more={})=>(await user.post('messages',{channel:'general',text,mentions,...more})).message
 const disk=fn=>{const db=new DatabaseSync(join(dir,'room.sqlite'));try{db.exec('PRAGMA busy_timeout=3000');return fn(db)}finally{db.close()}}
 return {owner,member,client,raw,again,watch,service,until,next,calm,say,before,disk,errors:()=>said.mock.calls.map(c=>String(c.arguments[0])),restart:()=>open(),advance:ms=>{ahead+=ms}}
}

test('A notice is sealed the published way and only goes to a known push service',()=>{
 // RFC 8291, appendix A.
 const keys={p256dh:'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',auth:'BTBZMqHH6r4Tts7J_aSIgg'}
 assert.equal(seal('When I grow up, I want to be a watermelon',keys,{salt:raw64('DGv6ra1nlYgDCS1FRnbzlw'),ours:raw64('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw')}).toString('base64url'),
  'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN')
 const b=browser();assert.deepEqual(b.open(seal('{"你好":"🦊"}',b)),{'你好':'🦊'});assert.notDeepEqual(seal('same',b),seal('same',b))
 for(const u of ['https://fcm.googleapis.com/fcm/send/a:b','https://web.push.apple.com/Qx-1','https://updates.push.services.mozilla.com/wpush/v2/x','https://wns2-by3p.notify.windows.com/w/?token=BQ%2b'])assert.equal(served(u),u)
 for(const u of ['https://evil.example/fcm.googleapis.com','https://fcm.googleapis.com.evil.example/','https://fcm.googleapis.com@evil.example/','https://evil.example/#.push.apple.com','https://xpush.apple.com/','https://push.apple.com/','http://fcm.googleapis.com/','https://fcm.googleapis.com:8443/','https://127.0.0.1/','https://localhost/',null,7])assert.equal(served(u),null,String(u))
 // Nobody should ring twice for one thing, nor wait long for the first.
 assert.ok(real.settle>=3000&&real.settle<=15000&&real.open<=30000&&real.gap>=10000&&real.calm<=2*minute)
})

test('Whoever is called or answered hears about it once, even with the page closed',async t=>{
 const {owner,member,service,next,calm,say,before}=await setup(t),kai=await member('Kai')
 assert.deepEqual({...await kai.get('push'),key:0},{key:0,on:false,every:false,quiet:false})
 await say(owner,'@Kai 这句在开启以前',[kai.id])
 const phone=await kai.listen();assert.equal(phone.said.on,true);assert.equal(phone.said.sent,true);assert.equal((await kai.get('push')).on,true);await calm(0)
 const m=await say(owner,'@Kai **今晚**能跑完吗？\n`price` 也看一下',[kai.id]),n=await next(1)
 assert.equal(n.to,phone);assert.equal(n.title,'Owner 提到了你');assert.equal(n.body,'大厅：@Kai 今晚能跑完吗？ price 也看一下')
 assert.equal(n.navigate,external+'/#/chat/general/m/'+m.id);assert.equal(n.app_badge,'2');await calm(1)
 // A reply counts too. What others tell each other does not, nor do own words.
 const q=await say(kai,'可以');await say(owner,'随便说说');await calm(1)
 const a=await say(owner,'好',[],{reply:q.id}),r=await next(2);assert.equal(r.title,'Owner 回复了你');assert.equal(r.navigate,external+'/#/chat/general/m/'+a.id)
 // One place in the row of a phone that is off, whatever it is about.
 assert.equal(service.topics[0],service.topics[1]);assert.equal(r.tag,n.tag);assert.ok(!service.topics[0].includes('general'))
 // Read elsewhere in the meantime, or taken back, so there is nothing left to say.
 await before(async()=>{const m=await say(owner,'@Kai 看到了吗',[kai.id]);await kai.post('read',{channel:'general',id:m.id})});await calm(2)
 await before(async()=>{const m=await say(owner,'@Kai 发错了',[kai.id]);await owner.post('message',{id:m.id,action:'delete'})});await calm(2)
 await kai.post('push',{action:'off'});assert.equal((await kai.get('push')).on,false)
 const k=service.got.length;await say(owner,'@Kai 还在吗',[kai.id]);await calm(k)
})

test('Each browser is told in the language of its page',async t=>{
 const {owner,member,next,say}=await setup(t),kai=await member('Kai'),lu=await member('Lu')
 const english=await kai.listen({lang:'en',quiet:true}),other=await lu.listen({lang:'xx'})
 await say(owner,'@Kai @Lu 好',[kai.id,lu.id]);const both=[await next(1),await next(2)],of=b=>both.find(x=>x.to===b)
 assert.deepEqual([of(english).title,of(english).body,of(english).lang],['Owner mentioned you','Open to read it','en'])
 assert.equal(of(other).title,'Owner 提到了你','an unknown one means the language of the room');assert.match(of(other).lang,/^zh/)
 // Somebody changes the page, and the next notice follows.
 await kai.post('push',{action:'set',every:false,quiet:true,lang:'zh'});await say(owner,'@Kai 在吗',[kai.id]);assert.equal((await next(3)).body,'打开查看')
})

test('Everything, nothing but the fact, and quiet channels',async t=>{
 const {owner,member,next,calm,say,service}=await setup(t),kai=await member('Kai'),lu=await member('Lu')
 const all=await kai.listen({every:true}),shy=await lu.listen({quiet:true})
 const m=await say(owner,'大家早'),n=await next(1);assert.equal(n.to,all);assert.equal(n.title,'Owner · 大厅');assert.equal(n.body,'大家早');assert.equal(n.navigate,external+'/#/chat/general/m/'+m.id);await calm(1)
 await say(owner,'@Lu 私事',[lu.id]);const both=[await next(2),await next(3)],hid=both.find(x=>x.to===shy),seen=both.find(x=>x.to===all)
 assert.equal(hid.title,'Owner 提到了你');assert.equal(hid.body,'打开查看');assert.ok(!JSON.stringify({...hid,to:0}).includes('私事'));assert.equal(seen.body,'@Lu 私事');await calm(3)
 // A call is told as a call, not twice.
 await say(owner,'@Kai 你呢',[kai.id]);assert.equal((await next(4)).title,'Owner 提到了你');await calm(4)
 await kai.post('read',{channel:'general',muted:true});await say(owner,'再说一句');await calm(4)
 await say(owner,'@Kai 静音了也要叫到',[kai.id]);assert.equal((await next(5)).to,all);await calm(5)
 // The switch on this device, without a new address.
 assert.deepEqual((({every,quiet})=>({every,quiet}))(await kai.post('push',{action:'set',every:false,quiet:true})),{every:false,quiet:true})
 await kai.post('read',{channel:'general',muted:false});await say(owner,'都听到');await calm(5)
 await kai.post('push',{action:'set',every:true},400);assert.equal(service.got.length,5)
})

test('An AI that waits for its person says so, and private words stay private',async t=>{
 const {owner,member,client,next,calm,say,service,advance}=await setup(t),kai=await member('Kai'),mine=await client(owner,'小克'),desk=await owner.listen()
 // An answer to look at.
 await say(owner,'@小克 总结一下',[mine.id]);await mine.give(await mine.take(),'机密草稿内容')
 const d=await next(1);assert.equal(d.title,'小克 写好了，等你看');assert.equal(d.navigate,external+'/#/inbox');assert.ok(!JSON.stringify({...d,to:0}).includes('机密'));await calm(1)
 const job=(await owner.get('state')).jobs.find(j=>j.status==='review');await owner.post('reviews',{action:'approve',id:job.id,version:job.version,text:'可以'});await calm(1)
 // Somebody would like its help, in a channel and in private.
 await say(kai,'@小克 帮我看看',[mine.id]);const a=await next(2);assert.equal(a.title,'Kai 想请你的 小克 帮忙');assert.equal(a.body,'同意以后才会用你的额度');await calm(2)
 const ask=(await owner.get('state')).asks.find(x=>x.status==='waiting');await owner.post('asks',{action:'decline',id:ask.id});await calm(2)
 await kai.post('own',{action:'say',seat:mine.id,text:'这句话只给它'});const p=await next(3);assert.equal(p.title,'Kai 想私下问你的 小克');assert.ok(!JSON.stringify({...p,to:0}).includes('只给它'))
 // A reminder the person set.
 const m=await say(owner,'周五交表');await owner.post('saves',{id:m.id,saved:true,remind:Date.now()+hour});await calm(3)
 advance(hour+1000);await owner.post('typing',{channel:'general'});await say(kai,'嗯')
 const r=await next(4);assert.equal(r.title,'到时间了，你要我提醒的');assert.equal(r.body,'大厅：周五交表');assert.equal(r.navigate,external+'/#/chat/general/m/'+m.id);await calm(4)
 assert.equal(desk.said.on,true);assert.equal(service.got.length,4)
})

test('Several private answers make one notice',async t=>{
 const {owner,client,next,calm}=await setup(t),a=await client(owner,'小克'),b=await client(owner,'小明')
 bounds.answers=100_000;t.after(()=>{bounds.answers=25})
 await owner.listen()
 const {talk}=await owner.post('own',{action:'say',text:'怎么排？',to:[{bot:a.id},{bot:b.id}]})
 const one=await a.take(),two=await b.take();await a.give(one,'先做甲');await calm(0)
 await b.give(two,'先做乙');const n=await next(1);assert.equal(n.title,'你的 AI 答好了');assert.equal(n.navigate,external+'/#/own/'+talk);assert.ok(!/先做|怎么排/.test(JSON.stringify({...n,to:0})));await calm(1)
})

test('Notices end with the sign-in, and one that ran out says so once',async t=>{
 const {owner,member,again,next,calm,say,advance,service,raw}=await setup(t),kai=await member('Kai'),old=await again('Kai'),lost=await old.listen(),phone=await kai.listen()
 await say(owner,'@Kai 一',[kai.id]);await next(2);assert.deepEqual(new Set(service.got.map(g=>g.to)),new Set([lost,phone]))
 // Signed out from another device.
 const other=(await kai.get('account')).sessions.find(s=>!s.current);await kai.post('account',{action:'session',id:other.id})
 await say(owner,'@Kai 二',[kai.id]);assert.equal((await next(3)).to,phone);await calm(3)
 // Signed out here.
 await kai.post('logout',{});await say(owner,'@Kai 三',[kai.id]);await calm(3)
 // The next person in the same browser gets their own notices only.
 const lu=await member('Lu');await lu.listen({},phone);const back=await again('Kai');await back.listen({},phone)
 await say(owner,'@Lu 给你的',[lu.id]);await calm(3);await say(owner,'@Kai 四',[kai.id]);assert.equal((await next(4)).body.includes('四'),true);await calm(4)
 // Two weeks later.
 advance(15*day);const head=await again('Owner');const bye=await next(5);assert.equal(bye.title,'登录已过期');assert.equal(bye.to,phone);await say(head,'@Kai 五',[kai.id]);await calm(5)
 // Removed from the room.
 const last=await again('Kai');await last.listen();await head.post('revoke',{id:kai.id,remove:true});await calm(5)
 assert.equal((await raw('/api/push')).status,401)
})

test('A browser that changes hands leaves the notices of the former person behind',async t=>{
 const {owner,member,again,next,calm,say,raw}=await setup(t),kai=await member('Kai'),desk=await kai.listen({every:true})
 // An invitation opened where Kai is still signed in.
 const lu=await member('Lu',kai.cookie)
 assert.equal((await raw('/api/state',{headers:{cookie:kai.cookie}})).status,401);assert.equal((await lu.get('push')).on,false)
 await say(owner,'@Kai 只给你',[kai.id]);await calm(0)
 await lu.listen({},desk);await say(owner,'@Kai 还是给你',[kai.id]);await calm(0);await say(owner,'@Lu 你好',[lu.id]);assert.equal((await next(1)).title,'Owner 提到了你');await calm(1)
 // Signing in elsewhere does not end anything here.
 await again('Lu');await say(owner,'@Lu 还在吧',[lu.id]);assert.equal((await next(2)).to,desk)
})

test('A push service that stumbles is asked again, one that has given up is not',async t=>{
 const {owner,member,next,calm,say,service,until,errors}=await setup(t),kai=await member('Kai'),phone=await kai.listen()
 let n=0;service.status=()=>[503,0,429][n++]??201
 await say(owner,'@Kai 一',[kai.id]);await next(1);assert.equal(n,4);await calm(1)
 // Corrected before the next attempt, so the first words never arrive.
 n=0;service.status=()=>n++?201:503;const slip=await say(owner,'@Kai 门锁密码是 4711',[kai.id]);await until(()=>n);await owner.post('message',{id:slip.id,action:'edit',text:'@Kai 密码当面说',mentions:[kai.id]})
 assert.match((await next(2)).body,/当面说$/);await calm(2)
 // Read before the next attempt.
 service.status=500;let c=service.calls;const m=await say(owner,'@Kai 二',[kai.id]);await until(()=>service.calls>c);await kai.post('read',{channel:'general',id:m.id});await new Promise(r=>setTimeout(r,60));c=service.calls;service.status=201;await calm(2);assert.equal(service.calls,c)
 // The browser threw the address away. The page has to get a new one.
 service.status=410;await say(owner,'@Kai 三',[kai.id]);await until(async()=>!(await kai.get('push')).on)
 service.status=201;c=service.calls;await say(owner,'@Kai 四',[kai.id]);await calm(2);assert.equal(service.calls,c)
 const {endpoint,p256dh,auth}=phone;await kai.post('push',{action:'on',endpoint,p256dh,auth,every:false,quiet:false},410)
 const fresh=await kai.listen();await say(owner,'@Kai 五',[kai.id]);assert.equal((await next(3)).to,fresh);await calm(3)
 // Refused for good, again and again.
 bounds.strikes=2;t.after(()=>{bounds.strikes=real.strikes});service.status=403
 assert.equal((await kai.post('push',{action:'test'})).sent,false);assert.equal((await kai.get('push')).on,true);assert.equal((await kai.post('push',{action:'test'})).sent,false);assert.equal((await kai.get('push')).on,false)
 // Its maker learns nothing from the length.
 assert.equal(service.sizes.size,1)
 // The log says where it failed, never the address itself.
 assert.ok(errors().some(e=>e==='ai-office push fcm.googleapis.com 503'));assert.ok(!errors().some(e=>e.includes('/fcm/')||e.includes(endpoint.slice(-10))))
})

test('An address that never answers is let go after a while, not after a bad day',async t=>{
 const {owner,member,next,calm,say,service,until,advance}=await setup(t),kai=await member('Kai'),tries=1+bounds.again.length;await kai.listen()
 bounds.mute=4*day;t.after(()=>{bounds.mute=real.mute})
 const nothing=async text=>{const c=service.calls;service.status=0;await say(owner,text,[kai.id]);await until(()=>service.calls===c+tries);await new Promise(r=>setTimeout(r,40));assert.equal(service.calls,c+tries);return (await kai.get('push')).on}
 assert.equal(await nothing('@Kai 一'),true)
 // One that gets through, and the time starts again.
 advance(5*day);service.status=201;await say(owner,'@Kai 二',[kai.id]);await next(1);assert.equal(await nothing('@Kai 三'),true)
 advance(5*day);assert.equal(await nothing('@Kai 四'),false)
 // Opening the page is enough to have them back.
 service.status=201;await kai.listen();await say(owner,'@Kai 五',[kai.id]);assert.match((await next(2)).body,/五$/);await calm(2)
})

test('A restart repeats nothing and forgets nothing',async t=>{
 const {owner,member,next,calm,say,restart,service}=await setup(t),kai=await member('Kai');await kai.listen()
 await say(owner,'@Kai 一',[kai.id]);await next(1);const key=service.signer
 bounds.settle=60_000;await say(owner,'@Kai 二',[kai.id]);await calm(1);bounds.settle=25
 await restart();await kai.get('state');await say(owner,'别的话')
 assert.match((await next(2)).body,/二/);await calm(2);assert.equal(service.signer,key);assert.equal((await kai.get('push')).key,key)
})

test('What cannot be written down is not told, so nothing rings on and on',async t=>{
 const {owner,member,next,calm,say,disk,errors}=await setup(t),kai=await member('Kai');await kai.listen()
 disk(db=>db.exec("CREATE TRIGGER full BEFORE UPDATE OF told ON push_devices BEGIN SELECT RAISE(ABORT,'no room on the disk'); END"))
 await say(owner,'@Kai 一',[kai.id]);for(let i=0;i<4;i++){await new Promise(r=>setTimeout(r,35));await say(owner,'别的话')}
 await calm(0);assert.ok(errors().some(e=>e.startsWith('ai-office push ')))
 disk(db=>db.exec('DROP TRIGGER full'));await say(owner,'又能写了');assert.match((await next(1)).body,/@Kai 一/);await calm(1)
})

test('Many places at once do not make a phone ring without end',async t=>{
 const {owner,member,client,next,calm,say,until,service,disk}=await setup(t),kai=await member('Kai'),mal=await member('Mal'),helper=await client(mal);await kai.listen()
 bounds.burst=6;bounds.span=100_000;t.after(()=>{bounds.burst=real.burst;bounds.span=real.span})
 const calls=[];for(let i=0;i<8;i++){const {id}=await mal.post('channel',{name:'房间 '+i,parent:'general'});calls.push((await mal.post('messages',{channel:id,text:'@Kai 来这里',mentions:[kai.id]})).message)}
 // Half of it for one person and their AIs, so somebody else still gets through.
 await next(3);await calm(3)
 disk(db=>db.prepare("INSERT INTO messages(channel,author,text,created,mentions) VALUES('general',?,'@Kai 我也来',?,?)").run(helper.id,Date.now(),JSON.stringify([kai.id])));await say(mal,'别的话');await calm(3);await say(owner,'@Kai 有急事',[kai.id]);assert.equal((await next(4)).title,'Owner 提到了你');await calm(4)
 // The rest waits for its turn. What was read meanwhile needs none.
 const left=calls.filter(m=>!service.got.some(n=>n.navigate.endsWith('/'+m.id)));assert.equal(left.length,5);await kai.post('read',{channel:left[0].channel,id:left[0].id})
 bounds.span=1;await say(owner,'别的话');await until(()=>service.got.length===8);await calm(8);assert.ok(!service.got.some(n=>n.navigate.endsWith('/'+left[0].id)))
})

test('Somebody who never reads costs little and still hears the newest',async t=>{
 const {owner,member,next,calm,say,disk}=await setup(t),kai=await member('Kai'),all=await kai.listen({every:true})
 disk(db=>{const add=db.prepare("INSERT INTO messages(channel,author,text,created,mentions) VALUES('general','owner',?,?,'[]')");db.exec('BEGIN');for(let i=0;i<2500;i++)add.run('旧的 '+i,Date.now());db.exec('COMMIT')})
 const m=await say(owner,'@Kai 新的',[kai.id]),got=[await next(1),await next(2)],call=got.find(n=>n.tag==='c-general'),rest=got.find(n=>n.tag==='w-general')
 assert.equal(call.navigate,external+'/#/chat/general/m/'+m.id);assert.equal(rest.body,'旧的 2499');assert.equal(rest.to,all);await calm(2)
})

test('A device that shows the page right now waits longer than the others',async t=>{
 const {owner,member,again,next,calm,say,watch,until,service}=await setup(t),kai=await member('Kai'),home=await again('Kai'),phone=await kai.listen(),desk=await home.listen()
 bounds.open=100_000;t.after(()=>{bounds.open=25})
 const leave=await watch(home);await say(owner,'@Kai 一',[kai.id]);assert.equal((await next(1)).to,phone);await calm(1)
 // The page was closed without anybody reading it.
 leave();await until(async()=>!(await owner.get('state')).users.find(u=>u.id===kai.id).online);await say(owner,'别的话');assert.equal((await next(2)).to,desk);await calm(2);assert.equal(service.calls,4)
})

test('Only people may turn it on, for a real browser, a few times each',async t=>{
 const {owner,member,client,raw,again,say,next,calm,service}=await setup(t),kai=await member('Kai'),bot=await client(owner),b=browser(),good={action:'on',endpoint:b.endpoint,p256dh:b.p256dh,auth:b.auth,every:false,quiet:false}
 for(const bad of [{endpoint:'https://evil.example/x'},{endpoint:'https://10.0.0.1/x'},{endpoint:undefined},{p256dh:b.p256dh.slice(2)},{p256dh:Buffer.concat([Buffer.from([4]),Buffer.alloc(64,1)]).toString('base64url')},{auth:'short'},{auth:undefined},{p256dh:['x']}])
  await kai.post('push',{...good,...bad},422)
 await kai.post('push',{...good,every:1},400);await kai.post('push',{action:'nothing'},404);await kai.post('push',{action:'test'},409);assert.equal(service.calls,0)
 const headers={authorization:'Bearer '+bot.key,'content-type':'application/json'}
 assert.equal((await raw('/api/push',{method:'POST',headers,body:JSON.stringify(good)})).status,403);assert.equal((await raw('/api/push',{headers})).status,404)
 // The addresses are nobody else's business, not even in an export.
 service.browsers.set(b.endpoint,b);await kai.post('push',good);const all=await raw('/api/export',{headers:{cookie:owner.cookie}});assert.equal(all.status,200)
 for(const text of [all.text,JSON.stringify(await owner.get('state')),JSON.stringify(await kai.get('state')),JSON.stringify(await kai.get('push'))])assert.ok(!text.includes(b.endpoint)&&!text.includes(b.auth)&&!text.includes('push_key'))
 // Opening the page again says the same once more. That changes nothing.
 await say(owner,'@Kai 一',[kai.id]);await kai.post('push',good);await next(1);await kai.post('push',good);await calm(1)
 bounds.devices=2;t.after(()=>{bounds.devices=real.devices});for(let i=0;i<3;i++)await (await again('Kai')).listen()
 await say(owner,'@Kai 二',[kai.id]);await next(3);await calm(3)
 const home=makeRoom({owner:'Owner'});t.after(()=>home.close());const at=await home.start(0),r=await fetch(at+'/api/push');assert.equal(r.status,401)
})
