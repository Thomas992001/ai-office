// Anyone may ask anyone's AI, and an AI may ask another one or hand it a task.
// People give work to their own AIs only. Asking is free.
// Answering costs its owner, so nothing reaches a model before that person said
// yes, once or through a rule they set. An allowed request then becomes the
// owner's own job. Older clients and every ownership check keep working as is.
import {createHash} from 'node:crypto'
import {brief} from './public/work.js'
import {told} from './words.mjs'

const day=86400_000
export const limits={text:4000,waiting:3,open:12,chain:8,talk:5,most:50,call:3,tasks:6,age:3*day}

// Code, quotations and ticked boxes mention names without meaning to call anyone.
const plainLines=text=>{
 let fence=''
 return text.split('\n').map(l=>{
  const mark=/^\s*(`{3,}|~{3,})/.exec(l)?.[1][0]
  if(mark){if(!fence)fence=mark;else if(fence===mark)fence='';return ''}
  return fence||/^\s*(?:[>＞]|[-*+] +\[[xX]\])/.test(l)?'':l.replace(/`[^`\n]*`/g,'')
 })
}
const escaped=s=>s.replace(/[\\^$.*+?()[\]{}|/]/g,'\\$&')
// The same rule the page uses to draw a name, so what lights up is what counts.
export function calledIn(text,users){
 const names=new Map(users.map(u=>[u.name,u]))
 if(!names.size)return {called:[],tasks:[]}
 const any=[...names.keys()].sort((a,b)=>b.length-a.length).map(escaped).join('|')
 const word=new RegExp('@('+any+')(?![A-Za-z0-9_])','gu'),first=new RegExp('^\\s*[-*+] +\\[ \\] +(?:\\*\\*)?@('+any+')(?![A-Za-z0-9_])[\\s:：，,*]*(.*)$','su')
 const called=new Set(),tasks=[],raw=text.split('\n')
 let open=null
 plainLines(text).forEach((line,i)=>{
  const t=first.exec(line),said=t&&(first.exec(raw[i].replaceAll('`',''))||t)[2].replace(/\*\*|~~/g,'').trim()
  if(said&&/[\p{L}\p{N}]/u.test(said)){
   const title=brief(said)
   open={user:names.get(t[1]),title,notes:said.length-title.length>1?[said]:[]}
   if(tasks.length<limits.tasks)tasks.push(open)
   return
  }
  // Indented lines below a task belong to it. Names in there call nobody.
  if(open&&/^(?: {2}|\t)/.test(raw[i])&&raw[i].trim()){open.notes.push(raw[i].replace(/^(?: {2}|\t)/,''));return}
  if(raw[i].trim())open=null
  for(const m of line.matchAll(word))called.add(names.get(m[1]))
 })
 return {called:[...called],tasks:tasks.map(({user,title,notes})=>({user,title,detail:notes.join('\n').slice(0,1500).toWellFormed()}))}
}

export function makeAsks({db,one,many,run,now,integer,fail,byId,msg,say,writable,roomy,enqueue,excerpts,cancelJob,entrust,release,aside=()=>0}){
 db.exec(`CREATE TABLE IF NOT EXISTS ai_asks(
   id INTEGER PRIMARY KEY AUTOINCREMENT,bot TEXT NOT NULL,asker TEXT NOT NULL,
   sponsor TEXT NOT NULL,backer TEXT NOT NULL,origin TEXT NOT NULL,
   channel TEXT NOT NULL,source INTEGER NOT NULL,task INTEGER,scope TEXT NOT NULL,root INTEGER NOT NULL,hop INTEGER NOT NULL,
   status TEXT NOT NULL,how TEXT,created INTEGER NOT NULL,decided INTEGER,job INTEGER,was TEXT);
   CREATE INDEX IF NOT EXISTS ask_source ON ai_asks(source);
   CREATE INDEX IF NOT EXISTS ask_job ON ai_asks(job);
   CREATE INDEX IF NOT EXISTS ask_root ON ai_asks(root);
   CREATE INDEX IF NOT EXISTS ask_bot ON ai_asks(bot,status,decided);
   CREATE TABLE IF NOT EXISTS ai_rules(bot TEXT NOT NULL,uid TEXT NOT NULL,mode TEXT NOT NULL,daily INTEGER NOT NULL,PRIMARY KEY(bot,uid));
   CREATE TABLE IF NOT EXISTS ai_talks(bot TEXT NOT NULL,root INTEGER NOT NULL,uid TEXT NOT NULL,runs INTEGER NOT NULL,until INTEGER NOT NULL,
    PRIMARY KEY(bot,root,uid));
   CREATE TABLE IF NOT EXISTS ai_manners(bot TEXT PRIMARY KEY,paused INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 10,publish TEXT NOT NULL DEFAULT 'review')`)
 const usual={paused:0,total:10,publish:'review'}
 const manners=bot=>one('SELECT paused,total,publish FROM ai_manners WHERE bot=?',bot)||usual
 const rule=(bot,uid)=>one('SELECT mode,daily FROM ai_rules WHERE bot=? AND uid=?',bot,uid)||{mode:'ask',daily:0}
 // A client signed in with a personal plan takes single, approved requests only.
 // Some plans go further and may not serve anybody but the person who has them.
 const solo=bot=>!!one('SELECT 1 FROM ai_presence WHERE bot=? AND solo>0',bot)
 const alone=bot=>!!one('SELECT 1 FROM ai_presence WHERE bot=? AND solo=2',bot)
 // Work done for others in the last 24 hours. An owner's own chain is not a favour.
 const spent=(bot,uid)=>one(`SELECT COUNT(*) n FROM ai_asks WHERE bot=? AND status='accepted' AND how!='own' AND decided>?
  ${uid?'AND (sponsor=? OR backer=?)':''}`,bot,now()-day,...(uid?[uid,uid]:[])).n+aside(bot,uid,now()-day)
 const turns=root=>one("SELECT COUNT(*) n FROM ai_asks WHERE root=? AND status='accepted'",root).n
 const wish='等 AI 的主管同意',own='它现在用的个人套餐只能由你自己使用，不能替别人回答'
 const owned=(me,bot)=>{const b=byId(bot);fail(b?.kind==='bot'&&b.owner===me.id,'只有这个 AI 的主管可以决定',403);return b}

 // Who began this exchange, how many hand-overs ago, and who let these words out.
 function trace(m){
  const a=byId(m.author),start=a?.kind==='bot'?a.owner:m.author
  const j=one('SELECT id,source,auto,reviewer FROM ai_jobs WHERE result=?',m.id)
  if(!j)return {root:m.id,hop:0,origin:start,by:start}
  const from=one('SELECT root,hop,origin FROM ai_asks WHERE job=?',j.id)
  const t={root:j.source??m.id,hop:0,origin:start,...from}
  return {...t,by:j.auto?t.origin:j.reviewer}
 }
 // The remark a conversation hangs from. Everyone replying below shares it.
 const top=m=>one(`WITH RECURSIVE up(id,reply,n) AS (SELECT id,reply,0 FROM messages WHERE id=?
  UNION ALL SELECT q.id,q.reply,n+1 FROM messages q JOIN up ON q.id=up.reply WHERE n<400) SELECT id FROM up ORDER BY n DESC LIMIT 1`,m.id).id
 // Everything a request makes the model read: the words, a full quotation, notes
 // on the task. A standing yes never covers a long one.
 const weight=(m,scope,task)=>m.text.length+(scope==='single'&&m.reply?msg(m.reply).text.length:0)+(task?one('SELECT length(detail) n FROM tasks WHERE id=?',task).n:0)
 // A yes is for the words the owner had in front of them. This names a version.
 function mark(a){
  try{
   const m=msg(a.source),t=a.task&&one('SELECT title,detail FROM tasks WHERE id=?',a.task),before=a.scope!=='single'?excerpts(m,a.scope):m.reply?[m.reply]:[]
   return createHash('sha256').update(JSON.stringify([m.text,t?.title,t?.detail,...before.map(id=>msg(id).text)])).digest('base64url').slice(0,12)
  }catch{return ''}
 }
 const granted=(bot,talk,u)=>one('SELECT runs FROM ai_talks WHERE bot=? AND root=? AND uid=? AND until>?',bot,talk,u,now())?.runs>0
 function decide(b,who,m,root,size,task){
  const w=manners(b.id)
  if(who.length&&(w.paused||alone(b.id)||who.some(u=>rule(b.id,u).mode==='block')))return ['declined','closed']
  if(turns(root)>=limits.chain||!roomy(b.id))return ['waiting',null]
  if(!who.length)return ['accepted','own']
  // Standing permissions are for questions. A piece of work gets its own yes.
  if(task)return ['waiting',null]
  if(size>limits.text||spent(b.id)>=w.total||solo(b.id))return ['waiting',null]
  const talk=top(m)
  if(who.every(u=>granted(b.id,talk,u)))return ['accepted','talk']
  if(who.every(u=>{const r=rule(b.id,u);return r.mode==='auto'&&spent(b.id,u)<r.daily}))return ['accepted','rule']
  return ['waiting',null]
 }
 // A question asked in private, by the same rules.
 function admit(bot,uid,size){
  const w=manners(bot),r=rule(bot,uid)
  if(w.paused||alone(bot)||r.mode==='block')return 'closed'
  return size<=limits.text&&!solo(bot)&&spent(bot)<w.total&&r.mode==='auto'&&spent(bot,uid)<r.daily?'accepted':'waiting'
 }
 function begin(a,how){
  const was=a.task?JSON.stringify(entrust(a.task,byId(a.bot))):null
  const job=enqueue({bot:a.bot,source:a.source,scope:a.scope,task:a.task})
  if(how==='talk')run('UPDATE ai_talks SET runs=runs-1 WHERE bot=? AND root=? AND uid IN (?,?)',a.bot,top(msg(a.source)),a.sponsor,a.backer)
  run("UPDATE ai_asks SET status='accepted',how=?,decided=?,job=?,was=? WHERE id=?",how,now(),job,was,a.id)
  return job
 }
 // Runs inside the caller's transaction, together with the message that asks.
 function open(source,bot,{task=null,scope='single',from=null}={}){
  const m=msg(source),b=byId(bot),asker=byId(m.author),human=asker.kind==='human'
  const t=from||trace(m),sponsor=human?asker.id:asker.owner
  // Everyone behind this request needs the owner's yes. That is whoever the AI
  // belongs to, and whoever published its words or started it when nobody read them.
  const who=[...new Set([sponsor,t.by])].filter(u=>u!==b.owner)
  expire()
  if(task)close('task=?',task)
  if(who.length){
   const open=many("SELECT bot FROM ai_asks WHERE sponsor=? AND status='waiting' AND created>?",sponsor,now()-limits.age)
   const calm=open.length<limits.open&&open.filter(a=>a.bot===b.id).length<limits.waiting
   // Words an AI already published stay. Only the extra request is left out.
   if(!human&&!calm)return null
   fail(calm,told`你还有几个请求在等 ${byId(b.owner).name} 回复，先等一等`,429)
   fail(!human||m.text.length<=limits.text,told`请别人的 AI 帮忙时，请把内容控制在 ${limits.text} 字以内`)
  }
  const [status,how]=decide(b,who,m,t.root,weight(m,scope,task),task)
  const row={bot:b.id,sponsor,backer:t.by,source,scope,task,root:t.root}
  row.id=run(`INSERT INTO ai_asks(bot,asker,sponsor,backer,origin,channel,source,task,scope,root,hop,status,how,created,decided)
   VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,b.id,asker.id,sponsor,t.by,t.origin,m.channel,source,task,scope,t.root,t.hop+1,
   status==='accepted'?'waiting':status,how,now(),status==='waiting'?null:now()).lastInsertRowid
  if(status==='accepted')begin(row,how)
  else if(task)run('UPDATE tasks SET progress=?,updated=? WHERE id=?',status==='waiting'?wish:'',now(),task)
  return {...row,status}
 }

 // Everyone sees who helps whom. A "no" stays between the two people involved.
 // Who decides also learns how much there is to read.
 const summary=me=>many(`SELECT id,bot,asker,sponsor,backer,origin,channel,source,task,scope,root,hop,status,how,created,decided,job FROM ai_asks a
  WHERE (status='waiting' AND created>?) OR (id IN (SELECT id FROM ai_asks ORDER BY id DESC LIMIT 200) AND (status='accepted' OR
   (status='declined' AND (sponsor=? OR EXISTS(SELECT 1 FROM users WHERE id=a.bot AND owner=?))))) ORDER BY id DESC`,now()-limits.age,me,me)
  .map(a=>a.status==='waiting'&&byId(a.bot)?.owner===me?{...a,size:weight(msg(a.source),a.scope,a.task),mark:mark(a)}:a)
 // What this person may expect from every AI that belongs to somebody else.
 function reach(me){
  const out={}
  for(const b of many("SELECT id FROM users WHERE kind='bot' AND active=1 AND owner!=?",me)){
   const w=manners(b.id),r=rule(b.id,me)
   out[b.id]=alone(b.id)?{how:'closed',own:true}:w.paused||r.mode==='block'?{how:'closed'}:r.mode==='auto'&&!solo(b.id)?{how:'auto',left:Math.max(0,Math.min(r.daily-spent(b.id,me),w.total-spent(b.id)))}:{how:'ask'}
  }
  return out
 }
 // Only the owner sees who may call and how much was used.
 function mine(me){
  const out={}
  for(const b of many("SELECT id FROM users WHERE kind='bot' AND active=1 AND owner=?",me)){
   const by={}
   for(const a of many("SELECT sponsor,COUNT(*) n FROM ai_asks WHERE bot=? AND status='accepted' AND how!='own' AND decided>? GROUP BY sponsor",b.id,now()-day))by[a.sponsor]=a.n
   out[b.id]={...manners(b.id),solo:solo(b.id),...(alone(b.id)?{own:true}:{}),spent:spent(b.id),by,rules:many('SELECT uid,mode,daily FROM ai_rules WHERE bot=?',b.id)}
  }
  return out
 }

 function setRule(bot,uid,mode,daily){
  fail(['ask','auto','block'].includes(mode),'规则无效')
  if(mode==='ask')return run('DELETE FROM ai_rules WHERE bot=? AND uid=?',bot,uid)
  if(mode==='auto')fail(Number.isInteger(daily)&&daily>=1&&daily<=limits.most,told`每天次数请填 1 至 ${limits.most}`)
  run('INSERT OR REPLACE INTO ai_rules(bot,uid,mode,daily) VALUES(?,?,?,?)',bot,uid,mode,mode==='auto'?daily:0)
 }
 const unwish=task=>task&&run("UPDATE tasks SET progress='',updated=? WHERE id=? AND progress=?",now(),task,wish)
 function settle(a,status){
  run('UPDATE ai_asks SET status=?,decided=? WHERE id=?',status,now(),a.id)
  unwish(a.task)
 }
 // Nobody read it yet, so the task goes back to whoever had it.
 const handBack=(a,progress)=>a.task&&a.was&&release(a.task,JSON.parse(a.was),progress)
 // Before a model has read the request, taking it back also gives the turn back.
 function cancel(a){
  if(a.status==='waiting')return settle(a,'cancelled')
  const j=a.job&&one('SELECT id,status FROM ai_jobs WHERE id=?',a.job)
  fail(a.status==='accepted'&&j&&['queued','working','review','failed'].includes(j.status),'这个请求已经结束',409)
  cancelJob(j.id)
  if(j.status==='queued'){run("UPDATE ai_asks SET status='cancelled' WHERE id=?",a.id);handBack(a,'')}
 }
 // Whatever lets others use an AI without asking comes back as `wider`, for the
 // owner's own account history.
 const opened=(bot,uid,daily)=>say`${byId(bot).name}：${byId(uid).name} 每天 ${daily} 次`
 function manage(me,b){
  fail(me.kind==='human','仅限真人成员操作',403)
  if(b.action==='manners'){
   const bot=owned(me,b.bot).id,w={...manners(bot)}
   if(Object.hasOwn(b,'paused')){fail(typeof b.paused==='boolean');w.paused=Number(b.paused)}
   if(Object.hasOwn(b,'total')){fail(Number.isInteger(b.total)&&b.total>=1&&b.total<=limits.most,told`每天次数请填 1 至 ${limits.most}`);w.total=b.total}
   if(Object.hasOwn(b,'publish')){fail(['review','direct'].includes(b.publish));w.publish=b.publish}
   const before=manners(bot).publish
   run('INSERT OR REPLACE INTO ai_manners(bot,paused,total,publish) VALUES(?,?,?,?)',bot,w.paused,w.total,w.publish)
   return {ok:true,...(w.publish==='direct'&&before!=='direct'?{wider:byId(bot).provider==='dot'?say`${byId(bot).name}：你单独问的问题，回答直接发布`:say`${byId(bot).name}：替别人写的回复直接发布`}:{})}
  }
  if(b.action==='rule'){
   const bot=owned(me,b.bot).id,who=byId(b.uid)
   fail(who?.kind==='human'&&who.id!==me.id,'请选择一位同事')
   setRule(bot,who.id,b.mode,b.daily);return {ok:true,...(b.mode==='auto'?{wider:opened(bot,who.id,b.daily)}:{})}
  }
  const a=one('SELECT * FROM ai_asks WHERE id=?',integer(b.id));fail(a,'这个请求不存在',404)
  if(b.action==='cancel'){
   fail([a.sponsor,byId(a.bot)?.owner,'owner'].includes(me.id),'只有提出的人可以撤回',403)
   cancel(a);return {ok:true}
  }
  const bot=owned(me,a.bot)
  fail(a.status==='waiting'&&a.created>now()-limits.age,'这个请求已经处理过或过期了',409)
  if(b.action==='decline'){
   if(b.block===true&&a.sponsor!==me.id)setRule(bot.id,a.sponsor,'block')
   settle(a,'declined');return {ok:true}
  }
  fail(b.action==='accept')
  const keep=b.keep??'once';fail(['once','talk','always'].includes(keep))
  fail(!alone(bot.id)||a.sponsor===me.id&&a.backer===me.id,own,409)
  fail(keep==='once'||!solo(bot.id),'这个 AI 现在用个人订阅接入，只能逐条同意',409)
  fail(keep==='once'||!a.task,'交接的任务只能逐件同意')
  fail(byId(a.asker)&&byId(a.sponsor),'提出请求的人已经离开',409)
  writable(a.channel)
  if(a.task)fail(one("SELECT 1 FROM tasks WHERE id=? AND bot IS NULL AND status!='done' AND removed=0",a.task),'这个任务已经有人接手了',409)
  fail(b.mark===mark(a),'内容刚刚改过，请再看一遍',409)
  const always=keep==='always'&&a.sponsor!==me.id,daily=b.daily??5
  if(always)setRule(bot.id,a.sponsor,'auto',daily)
  // This conversation, and only for the people who asked. Others still need a yes.
  if(keep==='talk'){
   const talk=top(msg(a.source))
   run('DELETE FROM ai_talks WHERE until<=?',now())
   for(const u of new Set([a.sponsor,a.backer]))run('INSERT OR REPLACE INTO ai_talks(bot,root,uid,runs,until) VALUES(?,?,?,?,?)',bot.id,talk,u,limits.talk,now()+limits.age)
  }
  return {job:begin(a,{once:'once',talk:'talk',always:'rule'}[keep]),...(always?{wider:opened(bot.id,a.sponsor,daily)}:{})}
 }

 // What a yes was given for is no longer what would run. The owner decides anew.
 function putBack(where,...args){
  for(const a of many("SELECT a.id,a.task,a.was FROM ai_asks a JOIN ai_jobs j ON j.id=a.job WHERE a.status='accepted' AND j.status='queued' AND ("+where+')',...args)){
   run("UPDATE ai_asks SET status='waiting',how=NULL,decided=NULL,job=NULL WHERE id=?",a.id);handBack(a,wish)
  }
 }
 // A client on a personal plan came online. Standing permissions stop here, and
 // so does every yes when the plan is for its owner alone.
 function recall(bot,all=false){
  const list=many("SELECT a.id,a.job FROM ai_asks a JOIN ai_jobs j ON j.id=a.job WHERE a.bot=? AND a.status='accepted' AND a.how "+(all?"!='own'":"IN ('rule','talk')")+" AND j.status='queued'",bot)
  for(const a of list){putBack('a.id=?',a.id);cancelJob(a.job)}
  return list.length
 }
 // A changed or withdrawn message takes its open requests along. Returns the AIs
 // that had not answered yet, so an edited text can ask them again.
 function invalidate(mid){
  const open=many(`SELECT a.id,a.bot,a.task,a.was,a.status,j.status AS job FROM ai_asks a LEFT JOIN ai_jobs j ON j.id=a.job
   WHERE a.source=? AND (a.status='waiting' OR (a.status='accepted' AND j.status IN ('queued','working','review','failed')))`,mid)
  for(const a of open)if(a.status==='waiting')settle(a,'cancelled');else if(a.job==='queued'){run("UPDATE ai_asks SET status='cancelled',decided=? WHERE id=?",now(),a.id);handBack(a,'')}
  // Only the quoted part changed.
  putBack('a.source!=? AND (j.context=? OR j.id IN (SELECT job FROM job_history WHERE mid=?))',mid,mid,mid)
  return open.map(a=>a.bot)
 }
 function close(where,...args){
  for(const {task} of many("UPDATE ai_asks SET status='cancelled',decided=? WHERE status='waiting' AND ("+where+') RETURNING task',now(),...args))
   if(task)run("UPDATE tasks SET progress='' WHERE id=? AND progress=?",task,wish)
 }
 const expire=()=>close('created<=?',now()-limits.age)
 expire()
 function forget(uid){
  const seats="(SELECT id FROM users WHERE id=? OR owner=?)"
  close('bot IN '+seats+' OR asker IN '+seats+' OR sponsor=? OR backer=? OR origin=?',uid,uid,uid,uid,uid,uid,uid)
  run('DELETE FROM ai_rules WHERE uid=? OR bot IN '+seats,uid,uid,uid)
  run('DELETE FROM ai_manners WHERE bot IN '+seats,uid,uid)
  run('DELETE FROM ai_talks WHERE uid=? OR bot IN '+seats,uid,uid,uid)
 }
 // The owner answered this message by hand from their own client.
 function answered(source,bot,job){
  for(const a of many("SELECT id,task FROM ai_asks WHERE source=? AND bot=? AND status='waiting'",source,bot)){
   run("UPDATE ai_asks SET status='accepted',how='once',decided=?,job=? WHERE id=?",now(),job,a.id);unwish(a.task)
  }
 }
 const direct=bot=>manners(bot).publish==='direct'
 // Done for somebody else, whoever that is and however the yes was given.
 const favour=job=>!!one("SELECT 1 FROM ai_asks WHERE job=? AND how!='own'",job)
 return {open,trace,summary,reach,mine,manage,invalidate,putBack,recall,close,forget,answered,direct,favour,admit,solo,alone,setRule}
}
