// A private, revocable browser view. Never reuse a bot key or a room session.
import {randomBytes} from 'node:crypto'
const minute=60000, hour=60*minute, day=24*hour
const cookie='__Host-dot='
const fields=(obj,...keys)=>Object.keys(obj).length===keys.length && keys.every(k=>Object.hasOwn(obj,k))

export function dotSchema(db){
 db.exec(`CREATE TABLE IF NOT EXISTS dot_pairs(
    uid TEXT PRIMARY KEY, digest TEXT UNIQUE NOT NULL, paired INTEGER NOT NULL,
    expires INTEGER NOT NULL, shared INTEGER NOT NULL DEFAULT 0, accessed INTEGER);
 CREATE TABLE IF NOT EXISTS dot_devices(
   device TEXT PRIMARY KEY, digest TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS dot_notices(
    uid TEXT NOT NULL, type TEXT NOT NULL, item INTEGER NOT NULL, posted INTEGER NOT NULL,
    PRIMARY KEY (uid,type,item));
 CREATE INDEX IF NOT EXISTS dot_time ON dot_notices(uid,posted);
 CREATE INDEX IF NOT EXISTS dot_task_owner ON tasks(assignee,created);
 CREATE INDEX IF NOT EXISTS dot_mention_time ON messages(created);`)
}

export function makeDots({say,one,many,run,tx,hash,token,now,fail,take,jsonBody,send,announce}){
 const forget=uid=>run('DELETE FROM dot_pairs WHERE uid=?',uid)
 const settings=uid=>{
  const d=one('SELECT paired,shared,expires,accessed FROM dot_pairs WHERE uid=? AND expires>?',uid,now())
  return {paired:!!d?.paired,pending:!!d&&!d.paired,group:!!d?.shared,expires:d?.expires||0,accessed:d?.accessed||0}
 }
 function manage(uid,b){
  if(b.action==='approve'&&fields(b,'action','device')){
   fail(typeof b.device==='string'&&/^[A-F0-9]{16}$/.test(b.device),'请核对设备编号')
   return tx(()=>{
    const prior=settings(uid)
    fail(!prior.pending&&!prior.paired,'请先撤销已有的配对或配对码',409)
    const d=one('SELECT digest FROM dot_devices WHERE device=? AND expires>?',b.device,now())
    fail(d,'设备编号已过期或不可用',409)
    run('DELETE FROM dot_devices WHERE device=?',b.device)
    forget(uid)
    run('INSERT INTO dot_pairs(uid,digest,paired,expires) VALUES(?,?,1,?)',uid,d.digest,now()+30*day)
    return settings(uid)
   })
  }
  if(b.action==='issue'&&fields(b,'action')){
   const code='dt_'+randomBytes(16).toString('base64url'),expires=now()+10*minute
   run('INSERT OR REPLACE INTO dot_pairs(uid,digest,paired,expires) VALUES(?,?,0,?)',uid,hash(code),expires)
   return {code,expires}
  }
  if(b.action==='revoke'&&fields(b,'action'))forget(uid)
  else if(b.action==='group'&&fields(b,'action','enabled')&&typeof b.enabled==='boolean'){
   fail(run('UPDATE dot_pairs SET shared=? WHERE uid=? AND paired=1 AND expires>?',Number(b.enabled),uid,now()).changes,'请先完成配对',409)
  }else fail(false)
  return settings(uid)
 }
 const events=uid=>many(`SELECT e.*, n.posted IS NOT NULL AS sent FROM (
  SELECT 'mention' AS type,id,created,'mention' AS status,channel FROM messages m
  WHERE created>? AND author NOT IN ('system',?) AND EXISTS(SELECT 1 FROM json_each(m.mentions) WHERE value=?)
   AND NOT EXISTS(SELECT 1 FROM task_posts p WHERE p.mid=m.id)
  UNION ALL
  SELECT 'task',id,created,status,channel FROM tasks WHERE assignee=? AND status IN ('todo','doing')
 ) e LEFT JOIN dot_notices n ON n.uid=? AND n.type=e.type AND n.item=e.id
 ORDER BY e.created DESC,e.type ASC,e.id DESC LIMIT 51`,now()-7*day,uid,uid,uid,uid)
 const until=uid=>{
  const recent=one('SELECT MAX(posted) AS t FROM dot_notices WHERE uid=?',uid).t
  return recent!=null && recent+hour>now()?recent+hour:0
 }
 async function handle({req,res,p,post,json,humanCookie}){
  const raw=(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(cookie))?.slice(cookie.length)
  const set=(value,age)=>res.setHeader('Set-Cookie',cookie+value+'; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age='+age)
  fail(!req.headers.authorization&&!humanCookie,'请使用未登录普通群账号的独立云浏览器',403)
  const b=post?await jsonBody(req):null
  // Counted for each address, as far as the host tells it. A stranger must not use up what others need.
  const from=String(req.headers['x-real-ip']||'').slice(0,64)
  if(p==='/api/dot/device'&&post){
   fail(fields(b))
   take('dot-device:'+from,from?10:30,from?1/6:1/2);take('dot-device',300,5)
   run('DELETE FROM dot_devices WHERE expires<=?',now())
   if(raw){
    fail(!one('SELECT 1 FROM dot_pairs WHERE digest=? AND paired=1 AND expires>?',hash(raw),now()),'此浏览器已配对',409)
    const old=one('SELECT device,expires FROM dot_devices WHERE digest=?',hash(raw))
    if(old)return json(old)
   }
   const device=randomBytes(8).toString('hex').toUpperCase(),key=token(),expires=now()+10*minute
   run('INSERT INTO dot_devices(device,digest,expires) VALUES(?,?,?)',device,hash(key),expires)
   set(key,30*86400)
   return json({device,expires})
  }
  if(p==='/api/dot/pair'&&post){
   fail(fields(b,'code')&&typeof b.code==='string'&&/^dt_[A-Za-z0-9_-]{22}$/.test(b.code),'配对码不正确')
   // Nobody guesses 22 random signs. Only wrong codes count, so the right one always works.
   if(!one('SELECT 1 FROM dot_pairs WHERE digest=? AND paired=0 AND expires>?',hash(b.code),now()))take('dot-pair:'+from,30,1/2)
   fail(!raw||!one('SELECT 1 FROM dot_pairs WHERE digest=? AND paired=1 AND expires>?',hash(raw),now()),'此浏览器已配对',409)
   const key=token()
   const updated=run(`UPDATE dot_pairs SET paired=1,digest=?,expires=?,shared=0
     WHERE digest=? AND paired=0 AND expires>? AND uid IN (SELECT id FROM users WHERE active=1 AND kind='human')`,
     hash(key),now()+30*day,hash(b.code),now())
   fail(updated.changes===1,'配对码无效、过期或已使用',403)
   if(raw)run('DELETE FROM dot_devices WHERE digest=?',hash(raw))
   set(key,30*86400)
   return json({ok:true})
  }
  const d=raw&&one(`SELECT d.uid,d.shared,d.expires FROM dot_pairs d JOIN users u ON d.uid=u.id
    WHERE u.active=1 AND u.kind='human' AND d.paired=1 AND d.digest=? AND d.expires>?`,hash(raw),now())
  fail(d,'请先用独立配对码连接',401)
  const uid=d.uid
  if(p==='/api/dot/logout'&&post){
   forget(uid);set('',0);return json({ok:true})
  }
  if(p==='/api/dot/inbox'&&!post){
   const list=events(uid)
   run('UPDATE dot_pairs SET accessed=? WHERE uid=?',now(),uid)
   // Do not expose names, free text, links, channel IDs, or attachments to the cloud browser.
   return json({events:list.slice(0,50).map(({type,id,created,status,sent})=>({type,id,created,status,sent:!!sent})),
    expires:d.expires,group:!!d.shared,cooldownUntil:until(uid),more:list.length>50})
  }
  if(p==='/api/dot/nudge'&&post){
   fail(d.shared,'本人尚未开启群内提醒',403)
   fail(fields(b,'type','id')&&['mention','task'].includes(b.type)&&Number.isSafeInteger(b.id)&&b.id>0)
   tx(()=>{
    const item=events(uid).slice(0,50).find(e=>e.type===b.type&&e.id===b.id)
    fail(item,'此项已不可提醒',404)
    fail(!item.sent,'此项已提醒过',409)
    fail(!until(uid),'每小时最多发送一条群内提醒',429)
    run('INSERT INTO dot_notices(uid,type,item,posted) VALUES(?,?,?,?)',uid,item.type,item.id,now())
    const message=item.type==='mention'?say`Dot 提醒 · 有人提到了你，方便时看看这条消息。`:say`Dot 提醒 · 任务 #${item.id} 还没完成，方便时看一下。`
    send(item.channel,'system',message,{mentions:[uid],reply:item.type==='mention'?item.id:null})
   })
   announce();return json({ok:true})
  }
  fail(false,'没有此资源',404)
 }
 return {settings,manage,handle,forget}
}
