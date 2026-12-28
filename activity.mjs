// Personal state around shared messages: read marks, saved items, polls,
// threads and exports. Messages stay the only shared record.
const withdrawn=['[已撤回]','[资料已移除]']

export function makeActivity({db,one,many,run,tx,now,integer,fail,str,byId,msg,say}){
 db.exec(`CREATE TABLE IF NOT EXISTS read_base(uid TEXT PRIMARY KEY,mid INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS read_marks(
   uid TEXT NOT NULL,channel TEXT NOT NULL,mid INTEGER NOT NULL,muted INTEGER NOT NULL DEFAULT 0,starred INTEGER NOT NULL DEFAULT 0,
   PRIMARY KEY(uid,channel)) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS saved_messages(
   uid TEXT NOT NULL,mid INTEGER NOT NULL,created INTEGER NOT NULL,remind INTEGER,PRIMARY KEY(uid,mid)) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS polls(
   mid INTEGER PRIMARY KEY,question TEXT NOT NULL,options TEXT NOT NULL,multi INTEGER NOT NULL,hidden INTEGER NOT NULL,
   closes INTEGER,closed INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS poll_votes(
   mid INTEGER NOT NULL,uid TEXT NOT NULL,choice INTEGER NOT NULL,PRIMARY KEY(mid,uid,choice)) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS reply_msg ON messages(reply) WHERE reply IS NOT NULL`)
 // Nobody should open an upgraded room, or join an old one, to a wall of unread.
 const latest=()=>one('SELECT COALESCE(MAX(id),0) AS n FROM messages').n
 const welcome=uid=>run('INSERT OR IGNORE INTO read_base(uid,mid) VALUES(?,?)',uid,latest())
 for(const u of many("SELECT id FROM users WHERE kind='human'"))welcome(u.id)
 const base=uid=>one('SELECT mid FROM read_base WHERE uid=?',uid)?.mid??latest()

 // A reply to me and a mention both count as direct. A reply from my own AI
 // raises no badge once I approved it. One it sent by itself does.
 const direct=`(EXISTS(SELECT 1 FROM json_each(m.mentions) WHERE value=:me) OR EXISTS(SELECT 1 FROM messages q WHERE q.id=m.reply AND q.author=:me))`
 const others=`m.author NOT IN ('system',:me) AND (m.author NOT IN (SELECT id FROM users WHERE owner=:me) OR EXISTS(SELECT 1 FROM ai_jobs j WHERE j.result=m.id AND j.auto=1)) AND m.text NOT IN ('${withdrawn.join("','")}')`
 const marks=db.prepare(`WITH k AS (SELECT c.id,COALESCE(r.mid,:base) AS seen,COALESCE(r.muted,0) AS muted,COALESCE(r.starred,0) AS starred
   FROM channels c LEFT JOIN read_marks r ON r.channel=c.id AND r.uid=:me)
  SELECT id,seen,muted,starred,
   (SELECT COUNT(*) FROM (SELECT 1 FROM messages m WHERE m.channel=k.id AND m.id>k.seen AND ${others} LIMIT 100)) AS unread,
   (SELECT COUNT(*) FROM (SELECT 1 FROM messages m WHERE m.channel=k.id AND m.id>k.seen AND ${others} AND ${direct} LIMIT 100)) AS direct
  FROM k`)
 const summary=uid=>Object.fromEntries(marks.all({me:uid,base:base(uid)}).map(({id,...r})=>[id,{...r,muted:!!r.muted,starred:!!r.starred}]))
 // The newest unread message in each channel, once among those that call this
 // person and once among the rest, for a page that is closed. This runs after
 // every change, so the joins are fixed to jump right to what is unread, and
 // somebody who never reads costs no more than the last 2000 messages. What an AI
 // says counts for its owner.
 const newest=which=>db.prepare(`SELECT MAX(m.id) AS id,m.channel,COALESCE(u.owner,m.author) AS author,m.created,m.mentions,substr(m.text,1,600) AS text,u.name AS who,COALESCE(c.label,c.name) AS room
  FROM channels c LEFT JOIN read_marks r ON r.channel=c.id AND r.uid=:me CROSS JOIN messages m ON m.channel=c.id CROSS JOIN users u ON u.id=m.author
  WHERE m.id>MAX(COALESCE(r.mid,:base),:floor) AND m.created>:since AND ${others} AND ${which} GROUP BY c.id ORDER BY 1 DESC`)
 const calls=newest(direct),rest=newest('COALESCE(r.muted,0)=0 AND NOT '+direct)
 const unseen=(uid,since,every)=>{const q={me:uid,base:base(uid),since,floor:latest()-2000};return {calls:calls.all(q),rest:every?rest.all(q):[]}}
 const previews=()=>Object.fromEntries(many(`SELECT m.channel,m.id,m.author,substr(m.text,1,90) AS text,m.created FROM messages m
   WHERE m.id IN (SELECT MAX(id) FROM messages GROUP BY channel)`).map(({channel,...m})=>[channel,m]))
 // How far each person has read, for “已读” on one's own messages.
 const readers=ch=>Object.fromEntries(many(`SELECT u.id,COALESCE(r.mid,b.mid,0) AS mid FROM users u
   LEFT JOIN read_marks r ON r.uid=u.id AND r.channel=? LEFT JOIN read_base b ON b.uid=u.id
   WHERE u.kind='human' AND u.active=1`,ch).map(r=>[r.id,r.mid]))

 function put(uid,ch,change){
  run('INSERT OR IGNORE INTO read_marks(uid,channel,mid) VALUES(?,?,?)',uid,ch,base(uid))
  change()
  return one('SELECT mid,muted,starred FROM read_marks WHERE uid=? AND channel=?',uid,ch)
 }
 function read(uid,ch,b){
  const flags=['muted','starred'].filter(k=>Object.hasOwn(b,k))
  fail(flags.every(k=>typeof b[k]==='boolean')&&(b.id!=null||flags.length))
  const mid=b.id==null?null:b.id===0?0:integer(b.id)
  return tx(()=>put(uid,ch,()=>{
   // “标为未读” is the only reason to move a mark backwards.
   if(mid!==null)run('UPDATE read_marks SET mid=CASE WHEN ? THEN ? ELSE MAX(mid,?) END WHERE uid=? AND channel=?',Number(b.unread===true),Math.min(mid,latest()),Math.min(mid,latest()),uid,ch)
   for(const k of flags)run('UPDATE read_marks SET '+k+'=? WHERE uid=? AND channel=?',Number(b[k]),uid,ch)
  }))
 }
 function readAll(uid){
  const n=latest()
  tx(()=>{
   run('UPDATE read_marks SET mid=MAX(mid,?) WHERE uid=?',n,uid)
   run('INSERT INTO read_base(uid,mid) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET mid=MAX(mid,excluded.mid)',uid,n)
  })
 }

 // Polls this person could still answer, newest first.
 const undecided=uid=>many(`SELECT p.mid AS id,m.channel,m.author,m.created,p.question,p.options,p.multi,p.hidden,p.closes
  FROM polls p JOIN messages m ON m.id=p.mid JOIN channels c ON c.id=m.channel
  WHERE p.closed=0 AND (p.closes IS NULL OR p.closes>?) AND m.author!=? AND m.created>? AND c.archived=0
   AND m.text NOT IN ('${withdrawn.join("','")}') AND NOT EXISTS(SELECT 1 FROM poll_votes v WHERE v.mid=p.mid AND v.uid=?)
   AND NOT EXISTS(SELECT 1 FROM meetings t WHERE t.channel=m.channel AND t.status!='active')
  ORDER BY p.mid DESC LIMIT 8`,now(),uid,now()-14*86400_000,uid).map(p=>({...p,options:JSON.parse(p.options)}))

 // A reminder carries a few words, so it still makes sense days later.
 const saved=uid=>many(`SELECT s.mid,s.created,s.remind,m.channel,m.author,CASE WHEN s.remind IS NULL THEN '' ELSE substr(m.text,1,120) END AS text
  FROM saved_messages s JOIN messages m ON m.id=s.mid WHERE s.uid=? ORDER BY s.created DESC,s.mid DESC LIMIT 500`,uid)
 function save(uid,b){
  const m=msg(b.id)
  if(b.saved===false){run('DELETE FROM saved_messages WHERE uid=? AND mid=?',uid,m.id);return}
  fail(b.saved===true)
  const remind=b.remind==null?null:integer(b.remind)
  if(remind!==null)fail(remind>now()-60000&&remind<now()+400*86400_000,'提醒时间无效')
  if(!one('SELECT 1 FROM saved_messages WHERE uid=? AND mid=?',uid,m.id))
   fail(one('SELECT COUNT(*) n FROM saved_messages WHERE uid=?',uid).n<500,'收藏已满 500 条，请先整理',409)
  run('INSERT INTO saved_messages(uid,mid,created,remind) VALUES(?,?,?,?) ON CONFLICT(uid,mid) DO UPDATE SET remind=excluded.remind',uid,m.id,now(),remind)
 }

 const isPoll=mid=>!!one('SELECT 1 FROM polls WHERE mid=?',mid)
 function createPoll(me,ch,b,send){
  const question=str(b.question,200),list=b.options
  fail(Array.isArray(list)&&list.length>=2&&list.length<=10,'投票需要 2 至 10 个选项')
  const options=list.map(v=>str(v,80))
  fail(options.every(v=>!/[\r\n]/.test(v))&&!/[\r\n]/.test(question),'问题和选项请写成一行')
  fail(new Set(options.map(v=>v.normalize('NFKC').toLowerCase())).size===options.length,'选项重复了',409)
  const closes=b.closes==null?null:integer(b.closes)
  if(closes!==null)fail(closes>now()+60000&&closes<now()+90*86400_000,'截止时间需在 90 天内')
  return tx(()=>{
   const mid=Number(send(ch,me.id,say`投票 · ${question}`+'\n'+options.map((v,i)=>(i+1)+'. '+v).join('\n')))
   run('INSERT INTO polls(mid,question,options,multi,hidden,closes) VALUES(?,?,?,?,?,?)',mid,question,JSON.stringify(options),Number(b.multi===true),Number(b.hidden===true),closes)
   return mid
  })
 }
 const over=p=>!!p.closed||(p.closes!==null&&p.closes<=now())
 function vote(me,b){
  const p=one('SELECT * FROM polls WHERE mid=?',integer(b.id))
  fail(p,'投票不存在',404)
  if(b.action==='close'){
   fail(me.id==='owner'||msg(p.mid).author===me.id,'仅发起人或群主可以结束投票',403)
   run('UPDATE polls SET closed=1 WHERE mid=?',p.mid);return
  }
  fail(!over(p),'投票已结束',409)
  const picks=b.choices,n=JSON.parse(p.options).length
  fail(Array.isArray(picks)&&picks.length<=(p.multi?n:1)&&new Set(picks).size===picks.length&&
    picks.every(i=>Number.isSafeInteger(i)&&i>=0&&i<n),'选项无效')
  tx(()=>{
   run('DELETE FROM poll_votes WHERE mid=? AND uid=?',p.mid,me.id)
   for(const i of picks)run('INSERT INTO poll_votes(mid,uid,choice) VALUES(?,?,?)',p.mid,me.id,i)
  })
 }
 function polls(uid,ids){
  const out={}
  for(const p of many('SELECT * FROM polls WHERE mid IN (SELECT value FROM json_each(?))',JSON.stringify(ids))){
   const votes=many('SELECT uid,choice FROM poll_votes WHERE mid=? ORDER BY uid',p.mid)
   out[p.mid]={question:p.question,multi:!!p.multi,hidden:!!p.hidden,closes:p.closes,closed:over(p),
    total:new Set(votes.map(v=>v.uid)).size,mine:votes.filter(v=>v.uid===uid).map(v=>v.choice),
    options:JSON.parse(p.options).map((text,i)=>{
     const who=votes.filter(v=>v.choice===i).map(v=>v.uid)
     return {text,count:who.length,...(p.hidden?{}:{voters:who})}
    })}
  }
  return out
 }
 const dropPoll=mid=>{run('DELETE FROM poll_votes WHERE mid=?',mid);run('DELETE FROM polls WHERE mid=?',mid)}

 // Reply counts for the messages on screen, and one whole reply tree.
 const threads=ids=>Object.fromEntries(many(`SELECT reply AS id,COUNT(*) AS n,MAX(id) AS last FROM messages
   WHERE reply IN (SELECT value FROM json_each(?)) GROUP BY reply`,JSON.stringify(ids)).map(({id,...r})=>[id,r]))
 function thread(mid){
  let root=msg(mid)
  for(let i=0;root.reply&&i<400;i++){
   const up=one('SELECT * FROM messages WHERE id=? AND channel=?',root.reply,root.channel)
   if(!up)break
   root=up
  }
  const rows=many(`WITH RECURSIVE tree(id) AS (SELECT ? UNION SELECT m.id FROM messages m JOIN tree t ON m.reply=t.id)
    SELECT m.* FROM messages m JOIN tree t ON t.id=m.id WHERE m.channel=? ORDER BY m.id LIMIT 300`,root.id,root.channel)
  return {root:root.id,rows}
 }

 // Exports hold what every member can already read. No credentials, sessions,
 // votes in hidden polls or unpublished drafts.
 const who=()=>new Map(many('SELECT id,name,kind FROM users').map(u=>[u.id,u.kind==='bot'?say`${u.name}（AI）`:u.name]))
 const shown={'[已撤回]':say`[已撤回]`,'[资料已移除]':say`[资料已移除]`}
 // Minutes east of UTC, chosen by the reader's browser and named in the header.
 function markdown(ch,east=0){
  const stamp=t=>new Date(t+east*60_000).toISOString().slice(0,16).replace('T',' '),h=Math.trunc(Math.abs(east)/60),m0=Math.abs(east)%60
  const zone='UTC'+(east?(east<0?'-':'+')+h+(m0?':'+String(m0).padStart(2,'0'):''):'')
  const c=one('SELECT COALESCE(label,name) AS name,topic FROM channels WHERE id=?',ch),names=who(),out=['# '+c.name,'',c.topic||'','',say`导出于 ${stamp(now())}，时间均为 ${zone}`,'']
  for(const m of db.prepare('SELECT m.*,a.name AS asset FROM messages m LEFT JOIN assets a ON a.id=m.file WHERE m.channel=? ORDER BY m.id').iterate(ch)){
   out.push('**'+(names.get(m.author)||say`已移除成员`)+'** · '+stamp(m.created)+' · #'+m.id+(m.reply?say` · 回复 #${m.reply}`:'')+(m.edited?say` · 已编辑`:''),'',(shown[m.text]??m.text)+(m.asset?'\n\n'+say`附件 ${m.asset}`:''),'')
  }
  return {name:c.name+'.md',text:out.join('\n')}
 }
 function everything(){
  return {format:'ai-office-export',version:1,exported:now(),
   users:many('SELECT id,name,kind,owner,provider,active FROM users'),
   channels:many('SELECT id,COALESCE(label,name) AS name,topic,parent,archived FROM channels ORDER BY rowid'),
   messages:many('SELECT id,channel,author,text,created,reply,file,link,pinned,edited,mentions FROM messages ORDER BY id').map(m=>({...m,mentions:JSON.parse(m.mentions)})),
   reactions:many('SELECT mid,uid,emoji FROM reacts'),
   tasks:many('SELECT * FROM tasks WHERE removed=0 ORDER BY id'),
   meetings:many('SELECT * FROM meetings').map(m=>({...m,items:JSON.parse(m.items),confirmed:JSON.parse(m.confirmed)})),
   links:many('SELECT * FROM links ORDER BY id'),
   files:many('SELECT id,channel,author,name,size,version,sha,created FROM assets ORDER BY id'),
   // By choice. The order of a hidden poll must not hint at who voted.
   polls:many('SELECT * FROM polls').map(p=>({...p,options:JSON.parse(p.options),votes:many('SELECT uid,choice FROM poll_votes WHERE mid=? ORDER BY choice,uid',p.mid).map(v=>p.hidden?{choice:v.choice}:v)}))}
 }
 return {welcome,summary,unseen,previews,readers,read,readAll,saved,save,createPoll,vote,polls,undecided,isPoll,dropPoll,threads,thread,markdown,everything}
}
