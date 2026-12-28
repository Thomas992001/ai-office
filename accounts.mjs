// Passwords, sessions, second factor, recovery, request limits and the audit trail.
// Pure local state. Nothing here opens a socket or contacts another service.
import {createHash,createHmac,randomBytes,scrypt,scryptSync,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import {speak,told} from './words.mjs'

const derive=promisify(scrypt)
const minute=60_000,hour=60*minute,day=24*hour
const sha=s=>createHash('sha256').update(s).digest('hex')

// s2 is N=2^15, r=8, p=3, one of the OWASP scrypt profiles. Records without a
// prefix were made by earlier releases with the Node defaults and still verify.
const cost={N:32768,r:8,p:3,maxmem:64*1024*1024}
const oldPass=/^[a-f0-9]{20}:[a-f0-9]{64}$/,newPass=/^s2:[a-f0-9]{20}:[a-f0-9]{64}$/
export const knownPass=s=>typeof s==='string'&&(oldPass.test(s)||newPass.test(s))
const salted=()=>randomBytes(10).toString('hex')
export async function hashPass(pw,strong=true){
 const salt=salted()
 return strong?'s2:'+salt+':'+(await derive(pw,salt,32,cost)).toString('hex'):salt+':'+(await derive(pw,salt,32)).toString('hex')
}
export function hashPassSync(pw){
 const salt=salted()
 return 's2:'+salt+':'+scryptSync(pw,salt,32,cost).toString('hex')
}
export async function checkPass(stored,pw){
 const strong=newPass.test(stored||''),old=!strong&&oldPass.test(stored||'')
 const parts=(stored||'').split(':'),salt=strong?parts[1]:old?parts[0]:'missing'
 // Always pay for both profiles. Response time must not tell a real name, or
 // the age of its record, from a made-up one.
 const first=await derive(pw,salt,32),second=await derive(pw,salt,32,cost)
 const want=strong?parts[2]:old?parts[1]:'0'.repeat(64)
 const same=timingSafeEqual(old?first:second,Buffer.from(want,'hex'))
 return {ok:same&&(strong||old),old}
}

const common=['password','qwertyuiop','1234567890','0123456789','iloveyou','adminadmin','letmein','woaini','aioffice']
export function weakPass(pw,name=''){
 const s=pw.toLowerCase(),who=name.toLowerCase()
 if(new Set(s).size<5)return true
 // A well-known word plus a year or a few signs is still that word.
 const rest=w=>s.replaceAll(w,'').replace(/[^\p{L}]/gu,'').length
 if(common.some(w=>s.includes(w)&&rest(w)<4))return true
 return who.length>=4&&s.includes(who)&&s.replaceAll(who,'').length<6
}

// Token buckets. A missing bucket is a full one, so idle entries can be dropped.
export function makeLimiter(now=()=>Date.now()){
 const buckets=new Map()
 return {
  take(key,capacity,perSecond,cost=1){
   const t=now(),b=buckets.get(key)||{left:capacity,at:t}
   b.left=Math.min(capacity,b.left+Math.max(0,t-b.at)/1000*perSecond)
   b.at=t;b.full=t+(capacity-b.left)/perSecond*1000
   buckets.set(key,b)
   if(b.left<cost)return false
   b.left-=cost;b.full+=cost*1000/perSecond
   return true
  },
  sweep(){const t=now();for(const [k,b] of buckets)if(b.full<=t)buckets.delete(k)},
  get size(){return buckets.size}
 }
}

// RFC 4648 and RFC 6238 with the defaults every authenticator app expects.
const letters='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export function base32(bytes){
 let out='',bits=0,value=0
 for(const b of bytes){
  value=value<<8|b;bits+=8
  while(bits>=5){bits-=5;out+=letters[value>>>bits&31]}
  value&=(1<<bits)-1
 }
 return bits?out+letters[value<<5-bits&31]:out
}
export function unbase32(text){
 const out=[];let bits=0,value=0
 for(const c of text){
  value=value<<5|letters.indexOf(c);bits+=5
  if(bits>=8){bits-=8;out.push(value>>>bits&255)}
  value&=(1<<bits)-1
 }
 return Buffer.from(out)
}
export function oneTimeCode(secret,counter){
 const data=Buffer.alloc(8);data.writeBigUInt64BE(BigInt(counter))
 const mac=createHmac('sha1',secret).update(data).digest()
 return String((mac.readUInt32BE(mac[19]&15)&0x7fffffff)%1e6).padStart(6,'0')
}

// A coarse label only. The raw user agent and the address are never stored.
export function deviceLabel(agent='',say=speak('zh')){
 const pick=list=>list.find(([re])=>re.test(agent))?.[1]
 const app=pick([[/MicroMessenger/i,say`微信`],[/Edg/i,'Edge'],[/OPR|Opera/i,'Opera'],[/SamsungBrowser/i,say`三星浏览器`],
  [/Firefox|FxiOS/i,'Firefox'],[/Chrome|CriOS/i,'Chrome'],[/Safari/i,'Safari']])||say`浏览器`
 const os=pick([[/iPhone/i,'iPhone'],[/iPad/i,'iPad'],[/Android/i,'Android'],[/Windows/i,'Windows'],[/Mac OS/i,'Mac'],[/CrOS/i,'ChromeOS'],[/Linux/i,'Linux']])
 return os?app+' · '+os:app
}

export function makeAccounts({db,one,many,run,tx,token,now,fail,str,byId,nameOf,say,title,fresh=false}){
 const earlier=say`升级前的登录`,labelOf=agent=>deviceLabel(agent,say)
 // Side tables only. An earlier release can still open this database.
 db.exec(`CREATE TABLE IF NOT EXISTS session_info(
   hash TEXT PRIMARY KEY,id TEXT NOT NULL UNIQUE,uid TEXT NOT NULL,label TEXT NOT NULL,created INTEGER NOT NULL,seen INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS trusted_devices(hash TEXT PRIMARY KEY,uid TEXT NOT NULL,expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS second_factor(
   uid TEXT PRIMARY KEY,secret TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 0,counter INTEGER NOT NULL DEFAULT 0,
   recovery TEXT NOT NULL DEFAULT '[]',created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS resets(hash TEXT PRIMARY KEY,uid TEXT NOT NULL,expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS audit(
   id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,kind TEXT NOT NULL,actor TEXT,target TEXT,note TEXT NOT NULL DEFAULT '');`)
 run("INSERT OR IGNORE INTO room_meta(key,value) VALUES('accounts_since',?)",String(fresh?0:now()))
 run(`INSERT OR IGNORE INTO session_info(hash,id,uid,label,created,seen)
   SELECT hash,lower(hex(randomblob(8))),uid,?,?,0 FROM sessions WHERE uid IS NOT NULL`,earlier,now())
 // The previous release refuses a database whose owner record it cannot read.
 // Keep its format for one week after an upgrade, so going back stays possible.
 const settled=()=>now()-Number(one("SELECT value FROM room_meta WHERE key='accounts_since'").value)>7*day
 const seal=pw=>hashPass(pw,settled())
 const limiter=makeLimiter(now)
 const handle=()=>randomBytes(8).toString('hex')

 function log(kind,actor=null,target=null,note=''){
  const id=Number(run('INSERT INTO audit(at,kind,actor,target,note) VALUES(?,?,?,?,?)',now(),kind,actor,target,String(note).slice(0,120)).lastInsertRowid)
  if(id%50===0)run('DELETE FROM audit WHERE id<=? OR at<?',id-1000,now()-180*day)
 }
 // Tries that fail in a row share one line. Otherwise a stranger could push the
 // traces of a break-in out of the list with wrong passwords alone.
 const times=(what,n)=>n<2?what:what?say`${what}，连续 ${n} 次`:say`连续 ${n} 次`
 function missed(uid,what=''){
  const last=one('SELECT id,at,kind,note FROM audit WHERE target=? OR actor=? ORDER BY at DESC,id DESC LIMIT 1',uid,uid),n=Number(/\d+/.exec(last?.note||'')?.[0]||1)
  if(last?.kind!=='login-failed'||last.note!==times(what,n)||now()-last.at>day)return log('login-failed',null,uid,what)
  run('UPDATE audit SET at=?,note=? WHERE id=?',now(),times(what,n+1),last.id)
 }

 // Sign-in attempts. A stranger can use up the shared allowance, never the
 // separate one of a browser that has already signed in to this account.
 const lanes={local:[],remote:[]},sources=new Map()
 function attempt({device,name,address,lane='remote'}){
  const known=device&&one(`SELECT d.uid FROM trusted_devices d JOIN users u ON u.id=d.uid
    WHERE d.hash=? AND d.expires>? AND u.active=1 AND u.name=? COLLATE NOCASE`,sha(device),now(),name||'')
  if(known)return fail(limiter.take('device:'+sha(device),10,10/60),'尝试太频繁，请一分钟后再试',429)
  const from=now()-minute,recent=lanes[lane]=lanes[lane].filter(t=>t>from)
  // The proxy's address header may only tighten the limit, never relax it.
  const mine=address?(sources.get(address)||[]).filter(t=>t>from):[]
  fail(recent.length<18&&mine.length<10,'尝试太频繁，请一分钟后再试',429)
  recent.push(now())
  if(address){
   sources.set(address,[...mine,now()])
   if(sources.size>200)for(const [k,list] of sources)if(!list.some(t=>t>from))sources.delete(k)
  }
 }

 function open(uid,agent,device){
  const key=token(),t=now(),mark=device&&one('SELECT 1 FROM trusted_devices WHERE hash=? AND uid=? AND expires>?',sha(device),uid,t)?device:token()
  tx(()=>{
   run('DELETE FROM session_info WHERE hash NOT IN (SELECT hash FROM sessions WHERE expires>=?)',t)
   run('DELETE FROM sessions WHERE expires<?',t)
   run('DELETE FROM trusted_devices WHERE expires<?',t)
   run('INSERT INTO sessions(hash,uid,expires) VALUES(?,?,?)',sha(key),uid,t+14*day)
   run('INSERT INTO session_info(hash,id,uid,label,created,seen) VALUES(?,?,?,?,?,?)',sha(key),handle(),uid,labelOf(agent),t,t)
   run('INSERT INTO trusted_devices(hash,uid,expires) VALUES(?,?,?) ON CONFLICT(hash) DO UPDATE SET expires=excluded.expires',sha(mark),uid,t+180*day)
  })
  return {key,device:mark}
 }
 function touch(hash,uid,agent){
  const t=now()
  if(!run('UPDATE session_info SET seen=?,label=CASE WHEN label=? THEN ? ELSE label END WHERE hash=? AND seen<?',t,earlier,labelOf(agent),hash,t-minute).changes&&
    !one('SELECT 1 FROM session_info WHERE hash=?',hash))
   run('INSERT OR IGNORE INTO session_info(hash,id,uid,label,created,seen) VALUES(?,?,?,?,?,?)',hash,handle(),uid,labelOf(agent),t,t)
 }
 function close(where,...args){
  run('DELETE FROM session_info WHERE hash IN (SELECT hash FROM sessions WHERE '+where+')',...args)
  return run('DELETE FROM sessions WHERE '+where,...args).changes
 }

 async function signIn(name,pw,otp){
  const user=one("SELECT * FROM users WHERE name=? AND kind='human' AND active=1",name)
  const {ok,old}=await checkPass(user?.pass,pw)
  if(!ok||!byId(user.id)){
   if(user)missed(user.id)
   fail(false,'名称或口令不正确',403)
  }
  second(user.id,otp)
  if(old&&settled())run('UPDATE users SET pass=? WHERE id=? AND pass=?',await seal(pw),user.id,user.pass)
  return user.id
 }

 const factor=uid=>one('SELECT * FROM second_factor WHERE uid=? AND active=1',uid)
 function accept(row,code){
  const clean=String(code??'').replace(/[\s-]/g,'').toUpperCase()
  if(/^\d{6}$/.test(clean)){
   const secret=unbase32(row.secret),step=Math.floor(now()/30000)
   for(const n of [step-1,step,step+1]){
    if(n<=row.counter||!timingSafeEqual(Buffer.from(oneTimeCode(secret,n)),Buffer.from(clean)))continue
    // Each code works once, even inside its own window.
    return run('UPDATE second_factor SET counter=? WHERE uid=? AND counter<?',n,row.uid,n).changes===1
   }
   return false
  }
  if(!/^[A-Z2-7]{16}$/.test(clean))return false
  const left=JSON.parse(row.recovery),i=left.indexOf(sha(clean))
  if(i<0)return false
  left.splice(i,1)
  run('UPDATE second_factor SET recovery=? WHERE uid=?',JSON.stringify(left),row.uid)
  log('recovery-used',row.uid,row.uid,say`剩余 ${left.length} 个`)
  return true
 }
 function second(uid,code){
  const row=factor(uid)
  if(!row)return
  if(code==null||code==='')throw Object.assign(Error('请输入验证器里的 6 位验证码'),{status:403,need:'otp'})
  fail(limiter.take('otp:'+uid,6,1/30),'验证码尝试太频繁，请稍后再试',429)
  if(accept(row,code))return
  missed(uid,say`验证码不正确`)
  throw Object.assign(Error('验证码不正确或已使用'),{status:403,need:'otp'})
 }
 function recoveryCodes(uid){
  const codes=Array.from({length:8},()=>base32(randomBytes(10)))
  run('UPDATE second_factor SET recovery=? WHERE uid=?',JSON.stringify(codes.map(sha)),uid)
  return codes.map(c=>c.match(/.{4}/g).join('-').toLowerCase())
 }

 function newPassword(value,name,least=10){
  const pw=str(value,160)
  fail(pw===value,'口令首尾不能有空格')
  fail(pw.length>=least,told`登录口令至少 ${least} 个字符`)
  fail(!weakPass(pw,name),'这个口令太容易猜到，请换一个')
  return pw
 }
 async function confirm(me,value){
  // The local launcher owner may not have a password yet.
  if(!me.pass)return
  fail(limiter.take('confirm:'+me.id,8,8/300),'尝试太频繁，请稍后再试',429)
  fail(typeof value==='string'&&value.length<=160&&(await checkPass(me.pass,value)).ok,'当前口令不正确',403)
  fail(byId(me.id)?.pass===me.pass,'账号已变化，请刷新后重试',409)
 }

 function view(me,current){
  const f=one('SELECT active,recovery FROM second_factor WHERE uid=?',me.id)
  return {
   hasPassword:!!me.pass,strong:newPass.test(me.pass||''),
   twoFactor:!!f?.active,recoveryLeft:f?.active?JSON.parse(f.recovery).length:0,
   sessions:many(`SELECT i.id,i.label,i.created,i.seen,s.expires,s.hash=? AS current FROM sessions s JOIN session_info i ON i.hash=s.hash
     WHERE s.uid=? AND s.expires>? ORDER BY current DESC,i.seen DESC`,current,me.id,now()).map(r=>({...r,current:!!r.current})),
   events:many("SELECT id,at,kind,note FROM audit WHERE target=? OR actor=? ORDER BY at DESC,id DESC LIMIT 20",me.id,me.id)
  }
 }
 // Every change that could lock someone out asks for the current password again.
 // A stolen open tab is not enough. What such a tab can still do, connect an AI,
 // is in the list of recent events, and a new password can cut it off again.
 async function manage(me,b,current){
  const uid=me.id
  if(b.action==='password'){
   await confirm(me,b.current)
   fail(me.pass,'请先在群主电脑设置登录口令',409)
   const pw=newPassword(b.next,me.name,uid==='owner'?14:10)
   fail(pw!==b.current,'新口令不能和当前口令相同')
   const next=await seal(pw)
   tx(()=>{
    fail(run('UPDATE users SET pass=? WHERE id=? AND pass=? AND active=1',next,uid,me.pass).changes,'账号已变化，请刷新后重试',409)
    close('uid=? AND hash<>?',uid,current)
    run('DELETE FROM trusted_devices WHERE uid=?',uid)
    run('DELETE FROM resets WHERE uid=?',uid)
    log('password',uid,uid)
   })
   return {ok:true}
  }
  if(b.action==='rename'){
   await confirm(me,b.current)
   const name=nameOf(b.name)
   fail(!one('SELECT 1 FROM users WHERE id!=? AND name=?',uid,name),'名称已使用',409)
   run('UPDATE users SET name=? WHERE id=?',name,uid)
   log('rename',uid,uid,me.name+' → '+name)
   return {ok:true}
  }
  if(b.action==='session'){
   const row=one('SELECT hash FROM session_info WHERE id=? AND uid=?',str(b.id,40),uid)
   fail(row&&row.hash!==current,'这个登录已失效',404)
   close('hash=?',row.hash)
   log('session-closed',uid,uid)
   return {ok:true}
  }
  if(b.action==='sessions'){
   const closed=close('uid=? AND hash<>?',uid,current)
   run('DELETE FROM trusted_devices WHERE uid=?',uid)
   if(closed)log('session-closed',uid,uid,say`${closed} 个`)
   return {closed}
  }
  if(b.action==='otp-start'){
   await confirm(me,b.current)
   fail(!factor(uid),'两步验证已开启',409)
   const secret=base32(randomBytes(20))
   run('INSERT OR REPLACE INTO second_factor(uid,secret,active,counter,recovery,created) VALUES(?,?,0,0,?,?)',uid,secret,'[]',now())
   return {secret,uri:'otpauth://totp/'+encodeURIComponent(title+':'+me.name)+'?secret='+secret+'&issuer='+encodeURIComponent(title)}
  }
  if(b.action==='otp-confirm'){
   const row=one('SELECT * FROM second_factor WHERE uid=? AND active=0 AND created>?',uid,now()-15*minute)
   fail(row,'设置已过期，请重新开始',409)
   fail(limiter.take('otp:'+uid,6,1/30),'验证码尝试太频繁，请稍后再试',429)
   fail(/^\s*\d{3}\s?\d{3}\s*$/.test(b.code||'')&&accept(row,b.code),'验证码不正确，请检查手机时间',403)
   run('UPDATE second_factor SET active=1 WHERE uid=?',uid)
   log('otp-on',uid,uid)
   return {codes:recoveryCodes(uid)}
  }
  if(b.action==='otp-codes'){
   await confirm(me,b.current);fail(factor(uid),'还没有开启两步验证',409)
   log('otp-codes',uid,uid)
   return {codes:recoveryCodes(uid)}
  }
  if(b.action==='otp-off'){
   await confirm(me,b.current)
   fail(run('DELETE FROM second_factor WHERE uid=?',uid).changes,'还没有开启两步验证',409)
   log('otp-off',uid,uid)
   return {ok:true}
  }
  fail(false,'没有此操作',404)
 }

 // The room owner vouches for someone who lost a password. The link replaces
 // the password and second factor, and never reveals the old ones.
 function issueReset(owner,uid){
  const user=byId(uid)
  fail(user?.kind==='human'&&user.id!=='owner','只能为群成员重置口令')
  const key=token()
  tx(()=>{
   run('DELETE FROM resets WHERE uid=? OR expires<?',uid,now())
   run('INSERT INTO resets(hash,uid,expires) VALUES(?,?,?)',sha(key),uid,now()+hour)
   log('reset-issued',owner,uid)
  })
  return {code:key,expires:now()+hour,name:user.name}
 }
 const resetFor=code=>{
  const row=one('SELECT uid FROM resets WHERE hash=? AND expires>?',sha(code),now()),user=row&&byId(row.uid)
  fail(user,'重置链接已失效，请联系群主重新生成',403)
  return user
 }
 async function recover(code,password){
  const user=resetFor(code),next=await seal(newPassword(password,user.name,user.id==='owner'?14:10))
  tx(()=>{
   fail(run('DELETE FROM resets WHERE hash=? AND expires>?',sha(code),now()).changes&&byId(user.id),'重置链接已使用',403)
   run('UPDATE users SET pass=? WHERE id=?',next,user.id)
   close('uid=?',user.id)
   for(const table of ['trusted_devices','second_factor','resets'])run('DELETE FROM '+table+' WHERE uid=?',user.id)
   log('reset-used',user.id,user.id)
  })
  return user.id
 }
 function forget(uid){
  close('uid=?',uid)
  for(const table of ['trusted_devices','second_factor','resets'])run('DELETE FROM '+table+' WHERE uid=?',uid)
 }
 // Who may use whose AI is between those two, not for the room owner to read.
 const trail=()=>many("SELECT id,at,kind,actor,target,note FROM audit WHERE kind!='bot-wider' ORDER BY at DESC,id DESC LIMIT 200")
 return {attempt,open,touch,close,signIn,confirm,manage,view,issueReset,resetFor,recover,newPassword,seal,forget,log,trail,limiter}
}
