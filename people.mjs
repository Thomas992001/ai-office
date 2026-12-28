// Optional profile details. A small avatar is stored in the room itself, so
// no browser ever asks an outside image service who is in the group.
const max=96*1024
export function imageType(b){
 const head=b.subarray(0,12).toString('latin1')
 if(head.startsWith('\x89PNG\r\n\x1a\n'))return 'image/png'
 if(head.startsWith('\xff\xd8\xff'))return 'image/jpeg'
 if(/^RIFF[\s\S]{4}WEBP$/.test(head))return 'image/webp'
 return null
}
export function makePeople({db,one,many,run,now,integer,fail,str,byId}){
 db.exec(`CREATE TABLE IF NOT EXISTS profiles(
   uid TEXT PRIMARY KEY,title TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT '',emoji TEXT NOT NULL DEFAULT '',
   until INTEGER,avatar BLOB,type TEXT,stamp INTEGER NOT NULL DEFAULT 0)`)
 if(!many('PRAGMA table_info(profiles)').some(c=>c.name==='look'))db.exec("ALTER TABLE profiles ADD COLUMN look TEXT NOT NULL DEFAULT ''")
 const line=(v,n)=>{
  if(v==null||v==='')return ''
  const s=str(v,n);fail(!/[\r\n]/.test(s),'请写成一行');return s
 }
 const all=()=>new Map(many(`SELECT uid,title,CASE WHEN until IS NULL OR until>? THEN status ELSE '' END AS status,
   CASE WHEN until IS NULL OR until>? THEN emoji ELSE '' END AS emoji,until,CASE WHEN avatar IS NULL THEN 0 ELSE stamp END AS avatar,look FROM profiles`,now(),now())
   .map(({uid,...p})=>[uid,p]))
 function mine(me,id){
  if(id==null||id===me.id)return me.id
  const bot=byId(id)
  fail(bot?.kind==='bot'&&bot.owner===me.id,'只能修改自己和自己的 AI',403)
  return bot.id
 }
 function edit(me,b){
  const uid=mine(me,b.id),has=k=>Object.hasOwn(b,k)
  run('INSERT OR IGNORE INTO profiles(uid) VALUES(?)',uid)
  if(has('title'))run('UPDATE profiles SET title=? WHERE uid=?',line(b.title,40),uid)
  if(has('status')||has('emoji')){
   const emoji=line(b.emoji,16)
   fail(!emoji||/^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[\u200d\ufe0f\u20e3]|\p{Emoji_Modifier})+$/u.test(emoji),'请选择一个表情')
   const until=b.until==null?null:integer(b.until)
   if(until!==null)fail(until>now()&&until<now()+366*86400_000,'时间无效')
   run('UPDATE profiles SET status=?,emoji=?,until=? WHERE uid=?',line(b.status,60),emoji,until,uid)
  }
  // A drawn animal, a colour and the thing on the desk, one sign each.
  if(has('look')){
   fail(uid===me.id&&(b.look===''||/^[0-9ab][0-7][0-5]$/.test(b.look)),'请重新选择形象')
   run('UPDATE profiles SET look=? WHERE uid=?',b.look,uid)
  }
  if(b.avatar===null)run('UPDATE profiles SET avatar=NULL,type=NULL WHERE uid=?',uid)
 }
 function setAvatar(me,id,buffer){
  const uid=mine(me,id),type=imageType(buffer)
  fail(type,'头像请使用 PNG、JPG 或 WebP 图片',415)
  run('INSERT OR IGNORE INTO profiles(uid) VALUES(?)',uid)
  run('UPDATE profiles SET avatar=?,type=?,stamp=? WHERE uid=?',buffer,type,now(),uid)
 }
 function avatar(uid){
  const p=one('SELECT avatar,type FROM profiles WHERE uid=? AND avatar IS NOT NULL',uid)
  fail(p,'没有头像',404)
  return {type:p.type,buffer:Buffer.from(p.avatar.buffer,p.avatar.byteOffset,p.avatar.byteLength)}
 }
 const forget=uid=>run('DELETE FROM profiles WHERE uid=? OR uid IN (SELECT id FROM users WHERE owner=?)',uid,uid)
 return {all,edit,setAvatar,avatar,forget,max}
}
