import './zh.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {scryptSync} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {makeRoom} from '../server.mjs'
import {ownerReset} from '../host.mjs'
import {base32,unbase32,oneTimeCode,weakPass,deviceLabel,makeLimiter,hashPass,checkPass} from '../accounts.mjs'

const password='violet-harbor-synthetic-1'
// Browser stand-in with a cookie jar. Loopback only.
function browser(origin,agent='Mozilla/5.0 (Windows NT 10.0) Chrome/140 Safari/537.36'){
 const jar=new Map()
 const call=async(path,body,status=200)=>{
  const r=await fetch(origin+'/api/'+path,{method:body===undefined?'GET':'POST',redirect:'error',signal:AbortSignal.timeout(8000),
   headers:{origin,'x-room':'1','content-type':'application/json','user-agent':agent,cookie:[...jar].map(([k,v])=>k+'='+v).join('; ')},
   body:body===undefined?undefined:JSON.stringify(body)})
  for(const c of r.headers.getSetCookie()){const [k,...v]=c.split(';')[0].split('=');jar.set(k,v.join('='))}
  const data=await r.json()
  assert.equal(r.status,status,path+' '+JSON.stringify(data))
  return data
 }
 call.jar=jar
 return call
}
async function setup(t,options={}){
 const room=makeRoom({starter:false,...options});t.after(()=>room.close())
 const origin=await room.start(0),owner=browser(origin)
 await owner('bootstrap',{code:room.boot()})
 const join=async name=>{
  const p=browser(origin)
  await p('join',{name,password,code:(await owner('invite',{})).code})
  p.id=(await p('state')).me
  return p
 }
 return {room,origin,owner,join}
}
// A stopped clock keeps 30-second codes from rolling over mid-test.
const clock=t=>{const real=Date.now;let at=real();Date.now=()=>at;t.after(()=>{Date.now=real});return ms=>{at+=ms}}

test('one-time codes match the RFC 6238 vectors and base32 round-trips',()=>{
 const secret=Buffer.from('12345678901234567890')
 for(const [time,code] of [[59,'287082'],[1111111109,'081804'],[1234567890,'005924'],[20000000000,'353130']])
  assert.equal(oneTimeCode(secret,Math.floor(time/30)),code)
 assert.equal(base32(secret),'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
 for(let n=0;n<40;n++){const b=Buffer.from(Array.from({length:n},(_,i)=>i*37&255));assert.deepEqual(unbase32(base32(b)),b)}
})

test('password records verify in both formats and never accept a broken one',async()=>{
 const old='0123456789abcdef0123:'+scryptSync(password,'0123456789abcdef0123',32).toString('hex')
 assert.deepEqual(await checkPass(old,password),{ok:true,old:true})
 const strong=await hashPass(password)
 assert.match(strong,/^s2:[a-f0-9]{20}:[a-f0-9]{64}$/)
 assert.deepEqual(await checkPass(strong,password),{ok:true,old:false})
 for(const bad of [strong.replace('s2:',''),undefined,null,'','s2::'])assert.equal((await checkPass(bad,password)).ok,false)
 assert.equal((await checkPass(strong,password+'x')).ok,false)
 assert.ok(weakPass('password20260101')&&weakPass('aaaaaaaaaaaa')&&weakPass('1234567890')&&weakPass('周棠周棠2026','周棠')===false)
 assert.equal(weakPass(password,'Kit'),false)
})

test('limiter refills over time and device labels never keep the raw agent',()=>{
 let at=0;const l=makeLimiter(()=>at)
 assert.deepEqual([1,2,3].map(()=>l.take('a',2,1)),[true,true,false])
 at=1000;assert.equal(l.take('a',2,1),true);assert.equal(l.take('a',2,1),false)
 at=60000;l.sweep();assert.equal(l.size,0)
 assert.equal(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) MicroMessenger/8.0'),'微信 · iPhone')
 assert.equal(deviceLabel('<script>alert(1)</script>'),'浏览器')
})

test('strangers cannot lock a known browser out of its own account',async t=>{
 const {origin,join}=await setup(t),kit=await join('Kit'),stranger=browser(origin)
 await kit('logout',{})
 // Every kind of attempt uses up the same shared allowance.
 for(let i=0,s=403;i<19;i++){if(s===403){const r=await fetch(origin+'/api/join',{method:'POST',headers:{origin,'x-room':'1','content-type':'application/json'},body:JSON.stringify({name:'Kit',password,code:'guess-'+i})});s=r.status;await r.text()}}
 await stranger('login',{name:'Kit',password},429)
 await kit('login',{name:'Kit',password})
 assert.equal((await kit('state')).me,kit.id)
 // A device cookie only helps the account it belongs to.
 await kit('logout',{})
 await kit('login',{name:'Owner',password},429)
})

test('password change needs the current one, evicts other devices and keeps this one',async t=>{
 const {origin,join}=await setup(t),kit=await join('Kit'),phone=browser(origin,'Mozilla/5.0 (iPhone) Safari/600')
 await phone('login',{name:'Kit',password})
 const view=await kit('account')
 assert.equal(view.sessions.length,2);assert.equal(view.sessions.filter(s=>s.current).length,1)
 assert.ok(view.sessions.some(s=>s.label==='Safari · iPhone'))
 assert.ok(!JSON.stringify(view).includes('Mozilla'))
 const next='amber-lantern-synthetic-2'
 await kit('account',{action:'password',current:'not-the-password',next},403)
 await kit('account',{action:'password',current:password,next:'short'},400)
 await kit('account',{action:'password',current:password,next:'password1234'},400)
 await kit('account',{action:'password',current:password,next})
 assert.equal((await kit('state')).me,kit.id)
 await phone('state',undefined,401)
 await phone('login',{name:'Kit',password},403)
 await phone('login',{name:'Kit',password:next})
 const other=(await kit('account')).sessions.find(s=>!s.current)
 await kit('account',{action:'session',id:other.id})
 await phone('state',undefined,401)
 await kit('account',{action:'session',id:other.id},404)
 await kit('account',{action:'rename',current:next,name:'Kit Two'})
 assert.equal((await kit('state')).users.find(u=>u.id===kit.id).name,'Kit Two')
})

test('second factor is asked after the password, works once per code and has recovery codes',async t=>{
 const tick=clock(t),{origin,join}=await setup(t),kit=await join('Kit')
 await kit('account',{action:'otp-start',current:'wrong-password-here'},403)
 const {secret,uri}=await kit('account',{action:'otp-start',current:password})
 assert.match(uri,/^otpauth:\/\/totp\/AI%20%E5%8A%9E%E5%85%AC%E5%AE%A4%3AKit\?secret=[A-Z2-7]{32}&issuer=AI%20%E5%8A%9E%E5%85%AC%E5%AE%A4$/)
 const code=()=>oneTimeCode(unbase32(secret),Math.floor(Date.now()/30000))
 await kit('account',{action:'otp-confirm',code:'000000'===code()?'000001':'000000'},403)
 const {codes}=await kit('account',{action:'otp-confirm',code:code()})
 assert.equal(codes.length,8);assert.equal((await kit('account')).recoveryLeft,8)
 const phone=browser(origin)
 assert.deepEqual(await phone('login',{name:'Kit',password:'wrong-password-here'},403),{error:'名称或口令不正确'})
 assert.equal((await phone('login',{name:'Kit',password},403)).need,'otp')
 // The code that confirmed setup is already spent.
 assert.equal((await phone('login',{name:'Kit',password,otp:code()},403)).need,'otp')
 tick(31000)
 const fresh=code();await phone('login',{name:'Kit',password,otp:fresh})
 const tablet=browser(origin);await tablet('login',{name:'Kit',password,otp:fresh},403)
 tick(61000)
 await tablet('login',{name:'Kit',password,otp:codes[0].toUpperCase()})
 assert.equal((await tablet('account')).recoveryLeft,7)
 await browser(origin)('login',{name:'Kit',password,otp:codes[0]},403)
 await kit('account',{action:'otp-off',current:password})
 await browser(origin)('login',{name:'Kit',password})
})

test('owner reset link is single-use, clears the second factor and closes every session',async t=>{
 const {origin,owner,join}=await setup(t),kit=await join('Kit'),lee=await join('Lee')
 const {secret}=await kit('account',{action:'otp-start',current:password})
 await kit('account',{action:'otp-confirm',code:oneTimeCode(unbase32(secret),Math.floor(Date.now()/30000))})
 await lee('reset',{id:kit.id},403)
 await owner('reset',{id:'owner'},400)
 const {code,name}=await owner('reset',{id:kit.id})
 assert.equal(name,'Kit')
 await owner('messages',{channel:'general',text:'#reset='+code},422)
 const phone=browser(origin)
 assert.equal((await phone('recover',{code,check:true})).name,'Kit')
 await phone('recover',{code,password:'short'},400)
 await phone('recover',{code,password:'copper-meadow-synthetic-3'})
 await kit('state',undefined,401)
 await phone('recover',{code,password:'copper-meadow-synthetic-4'},403)
 assert.equal((await phone('account')).twoFactor,false)
 await browser(origin)('login',{name:'Kit',password:'copper-meadow-synthetic-3'})
 const trail=(await owner('audit')).events.map(e=>e.kind)
 for(const kind of ['joined','reset-issued','reset-used','otp-on','login'])assert.ok(trail.includes(kind),kind)
 await lee('audit',undefined,403)
 assert.ok(!JSON.stringify(await owner('audit')).includes(code))
})

test('a reset link needs the password of whoever makes it, once there is one',async t=>{
 const {owner,join}=await setup(t),kit=await join('Kit')
 await owner('password',{password})
 for(const current of [undefined,null,7,'not-the-password'])await owner('reset',{id:kit.id,current},403)
 assert.ok((await owner('reset',{id:kit.id,current:password})).code)
 assert.equal((await owner('audit')).events.filter(e=>e.kind==='reset-issued').length,1)
})

test('a new password leaves the connected AIs alone unless asked to cut them off',async t=>{
 const {origin,owner,join}=await setup(t),kit=await join('Kit'),lee=await join('Lee')
 const works=async(token,status)=>{const r=await fetch(origin+'/api/state',{headers:{authorization:'Bearer '+token}});await r.text();assert.equal(r.status,status)}
 const mine=await kit('bot',{name:'Quill',provider:'other'}),other=await lee('bot',{name:'Brook',provider:'other'})
 await kit('account',{action:'password',current:password,next:password+'-b'})
 await works(mine.token,200)
 await kit('account',{action:'password',current:password+'-b',next:password+'-c',apart:true})
 await works(mine.token,401);await works(other.token,200)
 assert.ok((await kit('account')).events.some(e=>e.kind==='bot-unpaired'&&e.note==='Quill'))
 // The seat stays, only its connection is gone. It can be paired again.
 const quill=(await kit('state')).users.find(u=>u.name==='Quill')
 const again=await kit('bot',{id:quill.id});await works(again.token,200)
 // The same choice on the page behind a reset link.
 for(const [apart,status] of [[undefined,200],[true,401]]){
  const {code}=await owner('reset',{id:kit.id})
  await browser(origin)('recover',{code,password:password+'-'+status,apart})
  await works(again.token,status)
 }
 await works(other.token,200)
})

test('wrong passwords in a row share one line, so they cannot push other traces out',async t=>{
 const tick=clock(t),{origin,join}=await setup(t),kit=await join('Kit'),seen=async()=>(await kit('account')).events
 const wrong=n=>Promise.all(Array.from({length:n},()=>browser(origin)('login',{name:'Kit',password:'not-the-password'},403)))
 await kit('account',{action:'rename',current:password,name:'Kit Two'});await kit('account',{action:'rename',current:password,name:'Kit'})
 for(let i=0;i<30;i++){await browser(origin)('login',{name:'Kit',password:'not-the-password'},403);tick(61000)}
 let events=await seen()
 assert.deepEqual([events[0].kind,events[0].note],['login-failed','连续 30 次'])
 assert.equal(events.filter(e=>e.kind==='login-failed').length,1)
 assert.equal(events.filter(e=>e.kind==='rename').length,2)
 // A sign-in in between, or a day, starts a new line. The newest comes first.
 await browser(origin)('login',{name:'Kit',password});tick(1000);await wrong(1);tick(86400_001);await wrong(1)
 events=await seen()
 assert.deepEqual(events.slice(0,4).map(e=>[e.kind,e.note]),[['login-failed',''],['login-failed',''],['login',''],['login-failed','连续 30 次']])
 const {secret}=await kit('account',{action:'otp-start',current:password})
 await kit('account',{action:'otp-confirm',code:oneTimeCode(unbase32(secret),Math.floor(Date.now()/30000))});tick(61000)
 for(let i=0;i<3;i++){await browser(origin)('login',{name:'Kit',password,otp:'not-a-code'},403);tick(61000)}
 events=await seen()
 // Somebody who got past the password is a line of its own.
 assert.deepEqual([events[0].kind,events[0].note],['login-failed','验证码不正确，连续 3 次'])
})

test('records from the previous release keep working and are strengthened after a week',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'room-old-')),tick=clock(t),salt='0123456789abcdef0123'
 let room=makeRoom({dir,starter:false});room.close()
 // Shape the file the way the previous release left it.
 const db=new DatabaseSync(join(dir,'room.sqlite'))
 db.prepare("INSERT INTO users(id,name,kind,pass) VALUES('old','Old','human',?)").run(salt+':'+scryptSync(password,salt,32).toString('hex'))
 db.exec('DROP TABLE room_meta; DROP TABLE session_info; DROP TABLE trusted_devices');db.close()
 room=makeRoom({dir,starter:false});t.after(()=>{room.close();rmSync(dir,{recursive:true,force:true})})
 const origin=await room.start(0),pass=()=>{const d=new DatabaseSync(join(dir,'room.sqlite'));try{return d.prepare("SELECT pass FROM users WHERE id='old'").get().pass}finally{d.close()}}
 await browser(origin)('login',{name:'Old',password})
 assert.match(pass(),/^[a-f0-9]{20}:/)
 tick(8*86400_000)
 await browser(origin)('login',{name:'Old',password})
 assert.match(pass(),/^s2:/)
 await browser(origin)('login',{name:'Old',password})
})

test('host shell can issue one owner reset link without printing stored credentials',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'room-reset-')),room=makeRoom({dir,starter:false})
 t.after(()=>{room.close();rmSync(dir,{recursive:true,force:true})})
 const origin=await room.start(0),link=ownerReset({dir,external:origin})
 assert.match(link,/#reset=[\w-]{43}$/)
 const owner=browser(origin),code=link.split('#reset=')[1]
 await owner('recover',{code,password:'tooshort12'},400)
 await owner('recover',{code,password:'granite-orchard-synthetic-5'})
 assert.equal((await owner('state')).me,'owner')
 await browser(origin)('recover',{code,password:'granite-orchard-synthetic-6'},403)
})
