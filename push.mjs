// Notices for a phone or computer whose page is closed. The browser gets an
// address from its maker: Apple, Google, Mozilla or Microsoft. What goes there
// is sealed for that one browser, so its maker learns that something came, never
// what it says or from whom. An address belongs to one sign-in and ends with it.
import {createCipheriv,createECDH,createHmac,createPrivateKey,generateKeyPairSync,hkdfSync,randomBytes,sign} from 'node:crypto'
import {publicURL} from './callback.mjs'
import {oneLine} from './public/markdown.js'
import {isLanguage,speak} from './words.mjs'

const second=1000,minute=60*second,hour=60*minute,day=24*hour
// `settle` leaves time to read something elsewhere first, `open` does the same for
// a device that shows the page right now. `gap` and `calm` keep a lively channel
// from ringing at every line, `calm` for those who asked to hear everything. Each
// matter has its own gap, so `burst` in `span` holds for all of them together. One
// person gets half of it, or somebody could use it up and nobody else would ring.
export const bounds={devices:10,most:5,beat:250,age:3*day,settle:7*second,open:20*second,answers:90*second,gap:20*second,calm:minute,burst:20,span:10*minute,
 again:[5*second,30*second,2*minute,10*minute],strikes:10,mute:7*day}

// Only the push services of the big browsers, by the name that is really called.
const known=new Set(['fcm.googleapis.com','jmt17.google.com']),below=['.push.apple.com','.push.services.mozilla.com','.notify.windows.com']
export const served=v=>{const u=publicURL(v),name=u&&new URL(u).hostname;return u&&(known.has(name)||below.some(end=>name.endsWith(end)))?u:null}

// RFC 8291: nobody but the browser that made these keys can open the result. Every
// letter is filled up to `full` bytes, so not even its length says anything.
export function seal(text,{p256dh,auth},{salt=randomBytes(16),ours,full=0}={}){
 const pair=createECDH('prime256v1'),theirs=Buffer.from(p256dh,'base64url')
 if(ours)pair.setPrivateKey(ours);else pair.generateKeys()
 const mine=pair.getPublicKey(),derive=(key,salt,info,size)=>Buffer.from(hkdfSync('sha256',key,salt,info,size))
 const key=derive(pair.computeSecret(theirs),Buffer.from(auth,'base64url'),Buffer.concat([Buffer.from('WebPush: info\0'),theirs,mine]),32)
 const box=createCipheriv('aes-128-gcm',derive(key,salt,'Content-Encoding: aes128gcm\0',16),derive(key,salt,'Content-Encoding: nonce\0',12))
 const head=Buffer.alloc(21);salt.copy(head);head.writeUInt32BE(4096,16);head[20]=mine.length
 const words=Buffer.from(text),fill=Buffer.alloc(1+Math.max(0,full-words.length));fill[0]=2
 return Buffer.concat([head,mine,box.update(words),box.update(fill),box.final(),box.getAuthTag()])
}
const size=(v,n)=>typeof v==='string'&&/^[\w-]{16,120}={0,2}$/.test(v)&&Buffer.from(v,'base64url').length===n
const usable=b=>{if(!size(b.p256dh,65)||!size(b.auth,16))return false;try{seal('',b);return true}catch{return false}}

export function pushSchema(db){
 db.exec(`CREATE TABLE IF NOT EXISTS push_devices(
  id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,session TEXT NOT NULL UNIQUE,endpoint TEXT NOT NULL UNIQUE,p256dh TEXT NOT NULL,auth TEXT NOT NULL,
  every INTEGER NOT NULL,quiet INTEGER NOT NULL,created INTEGER NOT NULL,until INTEGER NOT NULL,
  told TEXT NOT NULL DEFAULT '{}',failed INTEGER NOT NULL DEFAULT 0,mute INTEGER NOT NULL DEFAULT 0,gone INTEGER NOT NULL DEFAULT 0)`)
 // The language its page is in. Empty is the one of the room.
 if(!db.prepare('PRAGMA table_info(push_devices)').all().some(c=>c.name==='lang'))db.exec("ALTER TABLE push_devices ADD COLUMN lang TEXT NOT NULL DEFAULT ''")
}

export function makePush({lang,one,many,run,now,fail,byId,take,external,post,activity,open}){
 // The room signs its notes, so an address only ever takes them from this room.
 // The key is made once. Another one would silence every device.
 function signer(){
  const read=()=>one("SELECT value FROM room_meta WHERE key='push_key'")?.value
  if(!read())run("INSERT OR IGNORE INTO room_meta(key,value) VALUES('push_key',?)",JSON.stringify(generateKeyPairSync('ec',{namedCurve:'P-256'}).privateKey.export({format:'jwk'})))
  const key=JSON.parse(read())
  return {secret:createPrivateKey({key,format:'jwk'}),open:Buffer.concat([Buffer.from([4]),Buffer.from(key.x,'base64url'),Buffer.from(key.y,'base64url')]).toString('base64url')}
 }
 const key=signer(),passes=new Map()
 // RFC 8292. Apple does not like a new one for every note.
 function pass(service){
  const old=passes.get(service);if(old?.until>now())return old.text
  const part=v=>Buffer.from(JSON.stringify(v)).toString('base64url'),words=part({typ:'JWT',alg:'ES256'})+'.'+part({aud:service,exp:Math.floor((now()+12*hour)/1000),sub:external})
  const text='vapid t='+words+'.'+sign('sha256',Buffer.from(words),{key:key.secret,dsaEncoding:'ieee-p1363'}).toString('base64url')+', k='+key.open
  if(passes.size>60)passes.clear()
  passes.set(service,{text,until:now()+11*hour});return text
 }

 // ---- What a closed page would have to say, in the language of that page
 const spoken=d=>isLanguage(d.lang)?d.lang:lang
 function waiting(uid,every,say){
  const since=now()-bounds.age,{calls,rest}=activity.unseen(uid,since,every),out=[]
  const said=m=>({upto:m.id,at:m.created,by:m.author,body:say`${m.room}：${oneLine(m.text,120)}`,to:'chat/'+m.channel+'/m/'+m.id})
  for(const m of calls)out.push({key:'c-'+m.channel,title:JSON.parse(m.mentions).includes(uid)?say`${m.who} 提到了你`:say`${m.who} 回复了你`,...said(m)})
  // From the few AIs to what waits with each, never through all that is long done.
  const asked=many(`SELECT a.created AS at,a.asker,w.name AS who,b.name AS bot,CASE WHEN a.task IS NULL THEN 'help' ELSE 'work' END AS what
    FROM users b CROSS JOIN ai_asks a ON a.bot=b.id AND a.status='waiting' JOIN users w ON w.id=a.asker WHERE b.owner=? AND a.created>?
   UNION ALL SELECT j.created,t.owner,w.name,b.name,'' FROM users b CROSS JOIN own_jobs j ON j.bot=b.id AND j.status='waiting' JOIN own_talks t ON t.id=j.talk JOIN users w ON w.id=t.owner
    WHERE b.owner=? AND j.created>? ORDER BY 1 DESC`,uid,since,uid,since)
  if(asked.length){
   const a=asked[0]
   out.push({key:'asks',upto:a.at,at:a.at,title:asked.length>1?say`${asked.length} 个请求等你决定`:a.asker===uid?say`内容改过了，还让 ${a.bot} 继续吗？`:
     a.what==='help'?say`${a.who} 想请你的 ${a.bot} 帮忙`:a.what?say`${a.who} 想请你的 ${a.bot} 做一件事`:say`${a.who} 想私下问你的 ${a.bot}`,
    body:say`同意以后才会用你的额度`,to:'inbox'})
  }
  const drafts=many("SELECT j.updated AS at,b.name FROM users b CROSS JOIN ai_jobs j ON j.bot=b.id AND j.status='review' WHERE j.reviewer=? AND j.updated>? ORDER BY j.updated DESC",uid,since)
  if(drafts.length)out.push({key:'drafts',upto:drafts[0].at,at:drafts[0].at,title:drafts.length>1?say`${drafts.length} 份回答等你看`:say`${drafts[0].name} 写好了，等你看`,body:say`你确认以后才会发布`,to:'inbox'})
  // Several AIs often answer the same question. One notice when they are done.
  for(const p of many(`SELECT MAX(p.id) AS id,p.talk,p.name,p.created,t.seat,COUNT(*) AS n,
     (SELECT COUNT(*) FROM own_jobs j WHERE j.talk=t.id AND j.status IN ('queued','working')) AS busy
    FROM own_posts p JOIN own_talks t ON t.id=p.talk WHERE t.owner=? AND t.hidden=0 AND p.id>t.seen AND p.author!=t.owner AND p.created>? GROUP BY p.talk ORDER BY 1 DESC`,uid,since))
   out.push({key:'o-'+p.talk,upto:p.id,at:p.created,title:p.n===1&&p.name?say`${p.name} 答好了`:say`你的 AI 答好了`,body:p.seat?say`打开私聊看看`:say`在私聊里，只有你看得到`,to:'own/'+p.talk,...(p.busy?{wait:bounds.answers}:{})})
  const due=many(`SELECT s.remind,m.id,m.channel,substr(m.text,1,600) AS text,s.uid AS author,COALESCE(c.label,c.name) AS room FROM saved_messages s JOIN messages m ON m.id=s.mid JOIN channels c ON c.id=m.channel
   WHERE s.uid=? AND s.remind<=? AND s.remind>? ORDER BY s.remind DESC`,uid,now(),since)
  if(due.length)out.push({key:'later',...said(due[0]),upto:due[0].remind,at:due[0].remind,title:due.length>1?say`${due.length} 条提醒到时间了`:say`到时间了，你要我提醒的`,wait:0,...(due.length>1?{to:'inbox'}:{})})
  for(const m of rest)out.push({key:'w-'+m.channel,title:m.who+' · '+m.room,...said(m),body:oneLine(m.text,120),every:true})
  return out
 }
 const hello=say=>({key:'hello',title:say`提醒已开启`,body:say`有人叫你，或者 AI 等你看的时候，会像这样提醒你。`,to:'settings/notify'})
 const bye=say=>({key:'bye',title:say`登录已过期`,body:say`点这里重新登录，才能继续收到提醒。`,to:'inbox'})

 // ---- To whom and when
 const alive=(more='')=>`SELECT d.* FROM push_devices d JOIN sessions s ON s.hash=d.session AND s.uid=d.uid JOIN users u ON u.id=d.uid
  WHERE d.gone=0 AND s.expires>? AND u.active=1 AND u.kind='human'`+more
 const timers=new Set(),first=new Map(),rang=new Map();let timer=null,when=Infinity,closed=false
 function wake(ms){
  const at=Date.now()+ms;if(closed||timer&&when<=at)return
  clearTimeout(timer);when=at
  timer=setTimeout(()=>{timer=null;when=Infinity;try{round()}catch(e){console.error('ai-office push '+(e.code||e.name))}},ms);timer.unref()
 }
 function round(){
  if(!one('SELECT 1 FROM push_devices LIMIT 1')){first.clear();rang.clear();return}
  // Signing out, or being signed out by somebody, is silent. A sign-in that just
  // ran out says so once, because nothing more would come.
  for(const d of many(`SELECT * FROM push_devices d WHERE NOT EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.uid WHERE s.hash=d.session AND s.uid=d.uid AND s.expires>? AND u.active=1)`,now())){
   run('DELETE FROM push_devices WHERE id=?',d.id)
   if(!d.gone&&now()>=d.until&&byId(d.uid))hurry(d,bye(speak(spoken(d))),Infinity)
  }
  const at=now(),lists=new Map(),still=new Set(),devices=many(alive(),at),all=new Set(devices.filter(d=>d.every).map(d=>d.uid));let next=Infinity
  for(const d of devices){
   const l=spoken(d),whose=l+' '+d.uid
   if(!lists.has(whose))lists.set(whose,waiting(d.uid,all.has(d.uid),speak(l)))
   const told=JSON.parse(d.told),out=[],lately=(rang.get(d.id)||[]).filter(r=>r.at>at-bounds.span)
   const free=(list,most)=>list.length<most?0:list[list.length-most].at+bounds.span
   for(const item of lists.get(whose)){
    const [upto,last]=told[item.key]||[0,0],spot=d.id+' '+item.key,by=item.by||item.key,half=bounds.burst/2
    if(item.every&&!d.every||item.at<d.created||item.upto<=upto)continue
    still.add(spot);if(!first.has(spot))first.set(spot,at)
    const due=Math.max(first.get(spot)+(item.wait??(open(d.session)?bounds.open:bounds.settle)),last+(item.every?bounds.calm:bounds.gap),
     free(lately,item.every?half:bounds.burst),free(lately.filter(r=>r.by===by),half))
    if(due>at||out.length>=bounds.most){next=Math.min(next,Math.max(due,at+second));continue}
    told[item.key]=[item.upto,at];still.delete(spot);out.push(item);lately.push({at,by})
   }
   rang.set(d.id,lately)
   // Written down first. When that fails, a phone stays quiet instead of ringing
   // for the same thing again and again.
   if(out.length)run('UPDATE push_devices SET told=? WHERE id=?',JSON.stringify(Object.fromEntries(Object.entries(told).filter(([,v])=>v[1]>at-bounds.age-day))),d.id)
   for(const item of out)hurry(d,item)
  }
  for(const spot of first.keys())if(!still.has(spot))first.delete(spot)
  for(const id of rang.keys())if(!devices.some(d=>d.id===id))rang.delete(id)
  if(next<Infinity)wake(next-at)
 }

 // ---- Sending
 // Safari shows this form by itself. Others hand it to push-worker.js.
 const letter=(d,item)=>JSON.stringify({web_push:8030,notification:{title:item.title,body:d.quiet&&!['hello','bye'].includes(item.key)?speak(spoken(d))`打开查看`:item.body,lang:spoken(d)==='zh'?'zh-CN':spoken(d),
  navigate:external+'/#/'+item.to,tag:item.key,app_badge:String(Object.values(activity.summary(d.uid)).reduce((n,r)=>n+r.direct,0))}}).toWellFormed()
 async function hand(d,item,tries=0){
  const {origin:service,hostname}=new URL(d.endpoint);let status=0
  try{
   ({status}=await post(d.endpoint,{authorization:pass(service),'user-agent':'web-push','content-type':'application/octet-stream','content-encoding':'aes128gcm',ttl:'86400',urgency:'high',
    // A phone that was off gets the last word on each matter, not the whole row.
    topic:createHmac('sha256',d.auth).update(item.key).digest('base64url').slice(0,32)},seal(letter(d,item),d,{full:1024})))
  }catch{}
  if(closed)return false
  if(status>=200&&status<300){run('UPDATE push_devices SET failed=0,mute=0 WHERE id=? AND (failed>0 OR mute>0)',d.id);return true}
  console.error('ai-office push '+hostname+' '+status)
  if(status===404||status===410)run('UPDATE push_devices SET gone=1 WHERE id=?',d.id)
  else if(!status||status===406||status===429||status>=500){
   run('UPDATE push_devices SET mute=? WHERE id=? AND mute=0',now(),d.id)
   if(tries<bounds.again.length){const t=setTimeout(()=>{timers.delete(t);try{retry(d.id,item,tries+1)}catch(e){console.error('ai-office push '+(e.code||e.name))}},bounds.again[tries]);t.unref();timers.add(t)}
   // Nothing has got through for a week. The next time its page is opened, it gets a new address.
   else run('UPDATE push_devices SET gone=1 WHERE id=? AND mute<?',d.id,now()-bounds.mute)
  }else{passes.delete(service);run('UPDATE push_devices SET failed=failed+1,gone=(failed+1>=?) WHERE id=?',bounds.strikes,d.id)}
  return false
 }
 // Nobody waits for these, so whatever goes wrong must end here.
 const hurry=(...a)=>{hand(...a).catch(e=>console.error('ai-office push '+(e.code||e.name)))}
 // Not if it was read by now, or if something newer goes out in its place. What was
 // corrected in the meantime is told as it reads now.
 function retry(id,item,tries){
  const d=one(alive(' AND d.id=?'),now(),id),here=d&&waiting(d.uid,!!d.every,speak(spoken(d))).find(i=>i.key===item.key)
  if(here?.upto===item.upto)hurry(d,here,tries)
 }

 // ---- The switch on each device
 const mine=session=>one(alive(' AND d.session=?'),now(),session)
 const view=session=>{const d=mine(session);return {key:key.open,on:!!d,every:!!d?.every,quiet:!!d?.quiet}}
 async function manage(me,session,b){
  if(b.action==='off'){run('DELETE FROM push_devices WHERE session=?',session);return view(session)}
  if(b.action==='on'||b.action==='set')fail(typeof b.every==='boolean'&&typeof b.quiet==='boolean')
  const speaks=isLanguage(b.lang)?b.lang:''
  if(b.action==='on'){
   const endpoint=served(b.endpoint),until=one('SELECT expires FROM sessions WHERE hash=? AND uid=?',session,me.id)?.expires
   fail(until,'登录已失效',401);fail(endpoint&&usable(b),'这个浏览器的推送服务还不支持',422)
   const old=one('SELECT * FROM push_devices WHERE endpoint=?',endpoint)
   fail(!old?.gone,'这个推送地址已失效，请重新开启',410)
   if(old?.session===session&&old.uid===me.id)run('UPDATE push_devices SET p256dh=?,auth=?,every=?,quiet=?,lang=? WHERE id=?',b.p256dh,b.auth,+b.every,+b.quiet,speaks,old.id)
   else{
    run('DELETE FROM push_devices WHERE session=? OR endpoint=?',session,endpoint)
    run('INSERT INTO push_devices(uid,session,endpoint,p256dh,auth,every,quiet,lang,created,until) VALUES(?,?,?,?,?,?,?,?,?,?)',me.id,session,endpoint,b.p256dh,b.auth,+b.every,+b.quiet,speaks,now(),until)
    run('DELETE FROM push_devices WHERE uid=? AND id NOT IN (SELECT id FROM push_devices WHERE uid=? ORDER BY id DESC LIMIT ?)',me.id,me.id,bounds.devices)
   }
   if(b.hello!==true)return view(session)
  }else if(b.action==='set'){
   run('UPDATE push_devices SET every=?,quiet=?,lang=? WHERE session=?',+b.every,+b.quiet,speaks,session);return view(session)
  }else fail(b.action==='test','没有此操作',404)
  const d=mine(session);fail(d,'这台设备还没有开启提醒',409);take('push-test:'+me.id,8,1/20)
  const sent=await hand(d,hello(speak(spoken(d))),Infinity);return {...(closed?{}:view(session)),sent}
 }
 return {view,manage,changed:()=>wake(bounds.beat),forget:uid=>run('DELETE FROM push_devices WHERE uid=?',uid),
  close(){closed=true;clearTimeout(timer);for(const t of timers)clearTimeout(t);timers.clear()}}
}
