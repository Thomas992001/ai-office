// The public stream contains approved replies only. The room never holds provider keys.
import {makeAsks,calledIn,limits} from './asks.mjs'
import {makeModels,reasons} from './models.mjs'
import {told} from './words.mjs'

export function makeReviews({db,run,one,many,byId,tx,str,integer,fail,now,send,msg,team,files,publicData,say,guard=()=>{},titles=()=>new Map(),aside}) {
 db.exec(`CREATE TABLE IF NOT EXISTS ai_jobs(
   id INTEGER PRIMARY KEY AUTOINCREMENT,bot TEXT NOT NULL,channel TEXT NOT NULL,
   author TEXT NOT NULL,reviewer TEXT NOT NULL,source INTEGER,context INTEGER,task INTEGER,
   mode TEXT NOT NULL,status TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1,
   created INTEGER,updated INTEGER,draft TEXT,model TEXT,plan TEXT,result INTEGER,filename TEXT);
   CREATE INDEX IF NOT EXISTS bot_inbox ON ai_jobs(bot,status);
   CREATE INDEX IF NOT EXISTS job_source ON ai_jobs(source);
   CREATE INDEX IF NOT EXISTS job_result ON ai_jobs(result);
   CREATE TABLE IF NOT EXISTS job_history(job INTEGER NOT NULL, mid INTEGER NOT NULL, scope TEXT NOT NULL, PRIMARY KEY(job,mid));
   CREATE INDEX IF NOT EXISTS history_message ON job_history(mid);
   CREATE TABLE IF NOT EXISTS ai_presence(bot TEXT PRIMARY KEY,model TEXT,modelAt INTEGER,workerAt INTEGER)`)
 const column=(table,name,type='INTEGER NOT NULL DEFAULT 0')=>{if(!many('PRAGMA table_info('+table+')').some(c=>c.name===name))db.exec('ALTER TABLE '+table+' ADD COLUMN '+name+' '+type)}
 column('ai_jobs','auto');column('ai_presence','solo');column('ai_jobs','pick','TEXT');column('ai_jobs','note',"TEXT NOT NULL DEFAULT ''")
 const models=makeModels({db,one,many,run,fail,byId})
 const live="('queued','working','review','failed')"
 const get=id=>{const j=one('SELECT * FROM ai_jobs WHERE id=?',integer(id));fail(j,'该请求不存在',404);return j}
 const ensure=(j,b)=>fail(j.version===b.version,'请求已变化，请重新查看',409)
 const roomy=bot=>one("SELECT COUNT(*) n FROM ai_jobs WHERE bot=? AND status IN "+live,bot).n<80
 const cap=bot=>fail(roomy(bot),'该 AI 待处理事项已满，请先处理或取消',409)
 function cancel(where,...args){
  const affected=many("UPDATE ai_jobs SET status='cancelled',version=version+1,updated=?,draft=NULL,plan=NULL WHERE status IN "+live+" AND ("+where+") RETURNING task",now(),...args)
  for(const r of affected)if(r.task)run(`UPDATE tasks SET progress='请求已取消',updated=? WHERE id=? AND progress IN
   ('AI 正在处理','生成失败，等待处理','待负责人复核','已请求，等待 AI 接单')`,now(),r.task)
  return {changes:affected.length}
 }
 // A legacy or disconnected client must never bill someone else's seat.
 // Preserve public history and submitted drafts. Only invalidate unowned attempts.
 cancel(`status IN ('queued','working','failed') AND NOT EXISTS (
   SELECT 1 FROM users u WHERE u.id=ai_jobs.bot AND u.kind='bot' AND u.owner=ai_jobs.author)`)
 const ownError='只有 AI 的主管同意过的请求才会执行。'
 const asks=makeAsks({db,one,many,run,now,integer,fail,byId,msg,say,aside,writable:guard,roomy,enqueue,excerpts,cancelJob:id=>cancel('id=?',id),entrust:team.entrust,release:team.release})
 function detach(id){
  run('DELETE FROM ai_presence WHERE bot=? OR bot IN (SELECT id FROM users WHERE owner=?)',id,id)
  models.detach(id)
  cancel('bot=? OR author=? OR reviewer=? OR bot IN (SELECT id FROM users WHERE owner=?)',id,id,id,id)
 }
 function invalidate(id){
  const open=asks.invalidate(id)
  cancel('source=? OR context=? OR id IN (SELECT job FROM job_history WHERE mid=?)',id,id,id)
  return open
 }
 const summary=me=>many(`SELECT id,channel,source,author,bot,reviewer,mode,status,updated,version,result,task,model,auto,pick,note
   FROM ai_jobs WHERE status IN ${live} OR id IN (SELECT id FROM ai_jobs ORDER BY id DESC LIMIT 100) ORDER BY id DESC`)
  .map(({pick,note,...j})=>byId(j.bot)?.owner===me.id?{...j,...(pick?{pick:JSON.parse(pick)}:{}),...(note&&j.status==='failed'?{note}:{})}:j)
 const users=()=>many(`SELECT u.id,u.name,u.kind,u.owner,u.provider,u.active,u.seen,keyhash IS NOT NULL AS paired,
  coalesce(p.workerAt,0) workerAt,coalesce(p.modelAt,0) modelAt,CASE WHEN p.modelAt>? THEN p.model ELSE '' END model
  FROM users u LEFT JOIN ai_presence p ON p.bot=u.id ORDER BY u.rowid`,now()-90000)
 const label=uid=>{const u=byId(uid);return !u?say`已移除成员`:u.kind==='bot'?u.name+' · AI':say`${u.name} · 成员`}
 // Which earlier remarks travel along, newest eight at most.
 function excerpts(m,scope){
  fail(['single','thread','room'].includes(scope),'无效的对话范围')
  const history=[]
  if(scope==='room'){
   fail(one("SELECT 1 FROM meetings WHERE channel=? AND status='active'",m.channel),'需要进行中的会议')
   const rows=many("SELECT id FROM messages WHERE channel=? AND id<? AND author!='system' AND text NOT IN ('[已撤回]','[资料已移除]') ORDER BY id DESC LIMIT 8",m.channel,m.id)
   if(m.reply) history.push(m.reply)
   for(const row of rows) if(!history.includes(row.id)&&history.length<8)history.push(row.id)
  }else if(scope==='thread'){
   fail(m.reply,'请先选择要接续的发言')
   for(let n=m.reply;n && history.length<8;){
    const q=msg(n)
    fail(q.channel===m.channel && n<m.id,'引用不在本频道')
    if(['[已撤回]','[资料已移除]'].includes(q.text))break
    history.push(n)
    n=q.reply
   }
  }
  return history
 }
 function insert(b,m,{author,reviewer,task=null,mode='chat',scope='single',history=[]}){
  cap(b.id)
  const job=run("INSERT INTO ai_jobs(bot,channel,author,reviewer,source,context,task,mode,status,created,updated,pick) VALUES(?,?,?,?,?,?,?,?,'queued',?,?,?)",
   b.id,m.channel,author,reviewer,m.id,m.reply,task,mode,now(),now(),models.pick(b.id)).lastInsertRowid
  for(const mid of history)run('INSERT INTO job_history(job,mid,scope) VALUES(?,?,?)',job,mid,scope)
  return job
 }
 // An allowed request runs as the owner's own job, reviewed by the owner.
 function enqueue({bot,source,scope,task}){
  const b=byId(bot),m=msg(source)
  return insert(b,m,{author:b.owner,reviewer:b.owner,task,scope,history:excerpts(m,scope)})
 }
 // `work` names what the message gives the sender's own AIs to do.
 function queue(source,mode='chat',reviewer=null,task=null,scope='single',work=null){
  const m=msg(source),bots=JSON.parse(m.mentions).map(byId).filter(u=>u?.kind==='bot')
  const own=bots.filter(b=>b.owner===m.author),others=bots.filter(b=>b.owner!==m.author)
  fail(['single','thread','room'].includes(scope),'无效的对话范围')
  fail(['chat','plan'].includes(mode),'请求类型无效')
  if(mode==='plan'){
   fail(!others.length,'拆分项目只能请自己的 AI',403)
   fail(own.length===1&&!one('SELECT parent FROM channels WHERE id=?',m.channel).parent,'请在主频道只选一个 AI 拆分工')
   fail(own[0].provider!=='dot',told`${own[0].name} 是 ChatGPT 的 Dot，还不会拆分项目，请换一个 AI`)
  }
  if(reviewer)fail(byId(reviewer)?.kind==='human'&&(task||!others.length),'只有 AI 所属成员可另选复核人',403)
  if(work){
   fail(own.length,'只能给自己的 AI 派活',403)
   fail(mode==='chat'&&!task&&(!reviewer||reviewer===m.author),'派活由自己复核')
  }
  const title=work?str(work.title,160):'',carry=work?.task==null?null:one("SELECT * FROM tasks WHERE id=? AND removed=0",integer(work.task))
  if(work?.task!=null)fail(carry&&carry.channel===m.channel&&carry.reviewer===m.author&&own.some(b=>b.id===carry.bot),'这个任务已经变了，请重新派一次',409)
  const given=team.label(m,title,work?own:[],carry)
  if(!bots.length)return
  if(scope!=='single')fail(!task && mode==='chat','仅普通对话支持多轮')
  const history=excerpts(m,scope)
  for(const b of own)insert(b,m,{author:m.author,reviewer:reviewer||b.owner,task:given.get(b.id)??task,mode,scope,history})
  for(const b of others)asks.open(m.id,b.id,{scope})
 }
 // Names and roles only, so an AI knows whom it could turn to. Seats that no
 // client is paired with could never answer.
 function colleagues(bot){
  const about=titles()
  return many("SELECT id,name,kind,owner FROM users WHERE active=1 AND kind!='system' AND id!=? AND (kind='human' OR keyhash IS NOT NULL) ORDER BY kind DESC,rowid LIMIT 40",bot).map(u=>
   ({name:u.name,ai:u.kind==='bot',...(u.kind==='bot'?{of:byId(u.owner)?.name||''}:about.get(u.id)?.title?{title:about.get(u.id).title}:{})}))
 }
 function incoming(me,solo=0){
  fail(me.kind==='bot','仅限已配对的 AI',403)
  // This comes from clients that run on a personal plan. With 1 they only take
  // what the owner asked or allowed one by one, never a standing permission.
  // With 2 they take what the owner asked and nothing else.
  const changed=(one('SELECT solo FROM ai_presence WHERE bot=?',me.id)?.solo??0)!==solo
  if(changed)run('INSERT INTO ai_presence(bot,solo) VALUES(?,?) ON CONFLICT(bot) DO UPDATE SET solo=excluded.solo',me.id,solo)
  const recalled=solo?asks.recall(me.id,solo>1):0
  const jobs=solo ? many("SELECT * FROM ai_jobs WHERE bot=? AND author=? AND reviewer=? AND mode='chat' AND status='queued' ORDER BY id LIMIT 8",me.id,me.owner,me.owner) :
    many("SELECT * FROM ai_jobs WHERE bot=? AND author=? AND status='queued' ORDER BY id LIMIT 8",me.id,me.owner)
  return {news:changed||recalled>0,jobs:papers(me,jobs)}
 }
 // What a client gets to read about each request.
 function papers(me,jobs){
  const people=jobs.length?many("SELECT id,name,kind,owner FROM users WHERE active=1 AND kind!='system'"):[]
  const crew=jobs.length?colleagues(me.id):[]
  return jobs.map(j=>{
   const m=msg(j.source),c=j.context?msg(j.context):null
   const prior=many('SELECT m.id,m.author,m.text,h.scope FROM job_history h JOIN messages m ON h.mid=m.id WHERE job=? AND m.channel=? ORDER BY m.id',j.id,j.channel)
   const context=prior.length ? prior.map(x=>({id:x.id,author:label(x.author),text:x.text.slice(0,1200)})) : c?[{author:label(c.author),text:c.text}]:[]
   const meeting=one("SELECT title,topic,kind FROM meetings WHERE channel=? AND status='active'",j.channel)
   const task=j.task&&one('SELECT title,detail,due FROM tasks WHERE id=?',j.task)
   return {id:j.id,version:j.version,channel:j.channel,author:label(m.author),mode:j.mode,you:{name:me.name,of:byId(me.owner)?.name||''},
    ...(meeting?{meeting}:{}),...(task?{task:{title:task.title,detail:task.detail,due:task.due||''}}:{}),...(j.mode==='chat'&&crew.length?{colleagues:crew}:{}),
    ...(prior.length?{contextMode:prior[0].scope}:{}),...(j.pick?{use:JSON.parse(j.pick)}:{}),...(asks.favour(j.id)?{guest:true}:{}),text:m.text,context,people:j.mode==='plan'?people:[],root:!one('SELECT parent FROM channels WHERE id=?',j.channel).parent}
  })
 }
 // Everything this AI still owes an answer, also what it has begun.
 const open=me=>papers(me,many("SELECT * FROM ai_jobs WHERE bot=? AND author=? AND reviewer=? AND mode='chat' AND status IN ('queued','working') ORDER BY id LIMIT 12",me.id,me.owner,me.owner))
 // An answer came after we stopped waiting for it.
 function resume(me,id){
  const [j]=many("UPDATE ai_jobs SET status='working',note='',updated=? WHERE id=? AND bot=? AND status='failed' RETURNING task",now(),integer(id),me.id)
  fail(j,'请求已变化，请重新查看',409)
  if(j.task)run("UPDATE tasks SET progress='AI 正在处理',updated=? WHERE id=? AND status!='done'",now(),j.task)
 }
 function pulse(bot,raw){
  const model=raw?str(raw,140):''
  fail(!/[\r\n]/.test(model))
  const at=now()
  run(`INSERT INTO ai_presence(bot,model,modelAt,workerAt) VALUES(?,?,?,?) ON CONFLICT(bot) DO UPDATE SET
   model=excluded.model,modelAt=excluded.modelAt,workerAt=excluded.workerAt`,bot,model,model?at:0,at)
  return model
 }
 function worker(me,b){
  fail(me.kind==='bot','仅限 AI 接入端',403)
  if(b.action==='heartbeat'){
   // A client says this once, when it starts. What an earlier one had begun is
   // not going to be finished, and nothing is ever sent to a model twice.
   if(b.model==='')for(const {task} of many("UPDATE ai_jobs SET status='failed',note='away',version=version+1,updated=? WHERE bot=? AND status='working' RETURNING task",now(),me.id))
    if(task)run("UPDATE tasks SET progress='生成失败，等待处理',updated=? WHERE id=?",now(),task)
   if(Object.hasOwn(b,'model'))pulse(me.id,b.model)
   else run('INSERT INTO ai_presence(bot,workerAt) VALUES(?,?) ON CONFLICT(bot) DO UPDATE SET workerAt=excluded.workerAt',me.id,now())
   return {ok:true}
  }
  if(b.action==='leave'){run('UPDATE ai_presence SET workerAt=0 WHERE bot=?',me.id);return {ok:true}}
  if(b.action==='models'){models.offer(me.id,b);return {ok:true}}
  const j=get(b.id)
  fail(j.bot===me.id,'仅限受邀席位',403);ensure(j,b)
  fail(j.author===me.owner,ownError,403)
  const at=now()
  if(b.action==='start'){
   fail(j.status==='queued','已有人领取或已撤销',409)
   run("UPDATE ai_jobs SET status='working',note='',updated=? WHERE id=?",at,j.id)
   if(j.task)run("UPDATE tasks SET status='doing',progress='AI 正在处理',updated=? WHERE id=? AND status!='done'",at,j.task)
   return {ok:true}
  }
  fail(j.status==='working','请刷新请求',409)
  if(b.action==='watch')return {ok:true}
  if(b.action==='fail'){
   run("UPDATE ai_jobs SET status='failed',note=?,updated=? WHERE id=?",reasons.has(b.why)?b.why:'',at,j.id)
   if(j.task)run("UPDATE tasks SET progress='生成失败，等待处理',updated=? WHERE id=?",at,j.task)
   return {ok:true}
  }
  fail(b.action==='draft')
  const text=str(b.text,24000);fail(Buffer.byteLength(text)<=65536,'回复过长')
  const plan=j.mode==='plan'?JSON.stringify(team.validatePlan(j.channel,b.plan)):null
  fail(j.mode==='plan'||!b.plan||b.plan.length===0)
  const model=pulse(me.id,b.model)
  return tx(()=>{
   run("UPDATE ai_jobs SET status='review',updated=?,draft=?,plan=?,model=? WHERE id=?",at,text,plan,model,j.id)
   if(j.task)run("UPDATE tasks SET progress='待负责人复核',updated=? WHERE id=?",at,j.task)
   if(!speaksFreely(j))return {ok:true}
   publish(get(j.id),text,{auto:true});return {ok:true,published:true}
  })
 }
 // Somebody else wrote or changed the task, said it in a meeting, or opened this
 // one. Those words say what to do, so a Dot must not take them for its owner's.
 const foreign=j=>!!one(`SELECT 1 FROM tasks t WHERE t.id=? AND (t.author NOT IN (?,?) OR EXISTS(SELECT 1 FROM task_events WHERE task=t.id AND uid NOT IN (?,?))
   OR EXISTS(SELECT 1 FROM meetings m,json_each(m.items) i WHERE json_extract(i.value,'$.task')=t.id))
  UNION ALL SELECT 1 FROM meetings WHERE channel=? AND host!=?`,j.task,j.author,j.bot,j.author,j.bot,j.channel,j.author)
 // A Dot knows its owner's memory and apps. Only what its owner asks with nothing
 // else attached is answered unread. A task, a quote or a meeting can carry the
 // words of others, even under the name of the owner or of the Dot itself.
 const plain=j=>j.task==null&&j.context==null&&!asks.favour(j.id)&&!!one('SELECT 1 FROM messages WHERE id=? AND author=?',j.source,j.author)&&
  !one('SELECT 1 FROM job_history WHERE job=? UNION ALL SELECT 1 FROM meetings WHERE channel=?',j.id,j.channel)
 const delicate=j=>byId(j.bot)?.provider==='dot'&&!plain(j)
 // The owner may let an AI answer without reading each reply first. Files, plans
 // and messages nobody asked for always wait, and so does a sudden flood.
 function speaksFreely(j){
  if(j.mode!=='chat'||!asks.direct(j.bot)||delicate(j))return false
  if(one('SELECT COUNT(*) n FROM ai_jobs WHERE bot=? AND auto=1 AND updated>?',j.bot,now()-3600_000).n>=30)return false
  try{guard(j.channel);return true}catch{return false}
 }
 // Words become a message, and the people and AIs named in them hear about it.
 function publish(j,text,{by=null,auto=false,hand=true}={}){
  const rows=j.plan?team.applyPlan(by,byId(j.bot),j.channel,JSON.parse(j.plan)):[]
  const f=j.filename?files.add({channel:j.channel,author:j.bot,name:j.filename,buffer:Buffer.from(text)}):null
  const {called,tasks}=f?{called:[],tasks:[]}:named(j.bot,text)
  const ais=hand&&!j.plan?called.filter(u=>u.kind==='bot').slice(0,limits.call):[]
  const result=send(j.channel,j.bot,f?say`共享文件 · ${j.filename}`:text,{reply:j.source,file:f?.id??null,
   mentions:[...called.filter(u=>u.kind==='human'),...ais].map(u=>u.id)})
  run("UPDATE ai_jobs SET status='published',draft=NULL,plan=NULL,updated=?,result=?,auto=?,version=version+1 WHERE id=?",now(),result,Number(auto),j.id)
  // Somebody who is still at it means the work goes on.
  const open=j.task&&one('SELECT 1 FROM ai_jobs WHERE task=? AND status IN '+live,j.task)
  if(j.task&&!open&&!(by&&team.finish(j.task,by)))run("UPDATE tasks SET progress='回复已发布，等待负责人验收',updated=? WHERE id=?",now(),j.task)
  handOver(msg(result),ais,hand&&!j.plan?tasks:[])
  return {id:result,rows}
 }
 // What publishing these words would set in motion, shown before it happens.
 function passing(j){
  if(j.plan||j.filename||!j.draft)return {ask:[],tasks:[]}
  const {called,tasks}=named(j.bot,j.draft)
  return {ask:called.filter(u=>u.kind==='bot').slice(0,limits.call).map(u=>u.id),
   tasks:one('SELECT 1 FROM meetings WHERE channel=?',j.channel)?[]:tasks.map(t=>({who:t.user.id,title:t.title}))}
 }
 const named=(bot,text)=>calledIn(text,many("SELECT * FROM users WHERE active=1 AND kind!='system' AND id!=?",bot))
 function handOver(m,ais,tasks=[]){
  const inMeeting=one('SELECT status FROM meetings WHERE channel=?',m.channel)
  const scope=inMeeting?.status==='active'?'room':m.reply?'thread':'single',from=asks.trace(m)
  for(const b of ais)asks.open(m.id,b.id,{scope})
  // Meetings settle their tasks in the minutes.
  if(inMeeting)return
  for(const {user,title,detail} of tasks){
   const t=team.handTask(byId(m.author),m,title,user,detail)
   if(t&&user.kind==='bot')asks.open(t.post,user.id,{task:t.id,scope:'thread',from})
  }
 }
 // The owner corrected a published reply. Whoever had not answered yet is asked again.
 function renamed(mid,open){
  const m=msg(mid),{called}=named(m.author,m.text),ais=called.filter(u=>u.kind==='bot'&&open.includes(u.id))
  run('UPDATE messages SET mentions=? WHERE id=?',JSON.stringify([...called.filter(u=>u.kind==='human'),...ais].map(u=>u.id)),mid)
  handOver(msg(mid),ais)
 }
 // Compatibility clients submit drafts too. Do not let bearer keys bypass review.
 function manual(me,ch,text,reply,filename=null){
  cap(me.id)
  const source=reply?msg(reply):null
  fail(!source||source.text!=='[已撤回]','原文已撤回',409)
  const pending=source&&one("SELECT * FROM ai_jobs WHERE source=? AND bot=? AND status='queued' AND mode='chat'",reply,me.id)
  if(source){
   const existing=one("SELECT COUNT(*) n FROM ai_jobs WHERE source=? AND bot=?",reply,me.id).n
   fail(!source.edited&&(!existing||(existing===1&&pending?.version===1&&!pending.task&&!filename)),
    '请求已变更或另有处理，请在网页确认最新内容',409)
  }
  if(pending)fail(pending.author===me.owner,ownError,403)
  if(!filename&&pending){
   run("UPDATE ai_jobs SET status='review',draft=?,updated=? WHERE id=?",text,now(),pending.id)
   return {review:true,id:pending.id}
  }
  const n=run("INSERT INTO ai_jobs(bot,channel,author,reviewer,source,mode,status,created,updated,draft,filename) VALUES(?,?,?,?,?,?,'review',?,?,?,?)",
   me.id,ch,me.id,me.owner,reply,filename?'file':'manual',now(),now(),text,filename).lastInsertRowid
  if(source?.reply)run('UPDATE ai_jobs SET context=? WHERE id=?',source.reply,n)
  if(source&&!filename)asks.answered(reply,me.id,n)
  return {review:true,id:n}
 }
 // An answer from the owner's private room. The owner sends it, so it is
 // reviewed, and it calls no AI and starts no task by itself.
 function put(me,bot,ch,text,model=''){
  const n=run("INSERT INTO ai_jobs(bot,channel,author,reviewer,mode,status,created,updated,draft,model) VALUES(?,?,?,?,'manual','review',?,?,?,?)",
   bot.id,ch,me.id,me.id,now(),now(),text,model).lastInsertRowid
  return publish(get(n),text,{by:me,hand:false}).id
 }
 function dispatch(me,key){
  const t=one('SELECT * FROM tasks WHERE id=?',integer(key))
  fail(t&&t.reviewer===me.id&&t.bot&&byId(t.bot)?.owner===me.id&&t.status!=='done','仅由负责人发起未完成任务',403)
  fail(!one("SELECT 1 FROM ai_jobs WHERE task=? AND status IN "+live,t.id),'已有请求，请先处理或取消',409)
  // Work given in a message starts again from that message, with all it says.
  const said=team.saidIn(t.id),m=said&&msg(said),scope=m?.reply?'thread':'single'
  const n=said||send(t.channel,me.id,say`任务 #${t.id} · ${t.title}`,{mentions:[t.bot]})
  if(said)insert(byId(t.bot),m,{author:me.id,reviewer:me.id,task:t.id,scope,history:excerpts(m,scope)})
  else queue(n,'chat',me.id,t.id)
  run("UPDATE tasks SET progress='已请求，等待 AI 接单',updated=? WHERE id=?",now(),t.id)
  return n
 }
 function manage(me,b){
  fail(me.kind==='human','仅限真人负责人',403)
  if(b.action==='dispatch')return tx(()=>({message:dispatch(me,b.task)}))
  return tx(()=>{
   const j=get(b.id)
   ensure(j,b)
   if(b.action==='cancel'){
    fail([j.reviewer,j.author,'owner'].includes(me.id),'无权取消',403)
    fail(cancel('id=?',j.id).changes,'请求已结束',409)
    if(j.task)run("UPDATE tasks SET progress='请求已取消',updated=? WHERE id=?",now(),j.task)
    return {ok:true}
   }
   if(b.action==='retry')fail(j.author===me.id&&byId(j.bot)?.owner===me.id,ownError,403)
   else fail(me.id===j.reviewer,'仅负责人可复核',403)
   fail(byId(j.bot)&&byId(j.author),'关联成员已移除',409)
   if(j.task)fail(one("SELECT 1 FROM tasks WHERE id=? AND reviewer=? AND bot=? AND status!='done'",j.task,j.reviewer,j.bot),'任务已变化',409)
   if(b.action==='retry'){
    fail(['working','failed'].includes(j.status),'无法重试',409)
    run("UPDATE ai_jobs SET status='queued',version=version+1,pick=?,updated=? WHERE id=?",models.pick(j.bot),now(),j.id)
    return {ok:true}
   }
   fail(j.status==='review','不再待复核',409)
   const source=j.source?msg(j.source):null
   if(b.action==='view')return {history:many('SELECT mid FROM job_history WHERE job=? ORDER BY mid',j.id).map(x=>x.mid),text:j.draft,filename:j.filename,plan:JSON.parse(j.plan||'null'),source:source?.text||'',version:j.version,next:passing(j)}
   fail(b.action==='approve')
   const text=str(b.text??j.draft,24000);fail(Buffer.byteLength(text)<=65536)
   return publish(j,text,{by:me,hand:b.hand!==false})
  })
 }
 function credit(id){
  const c=one('SELECT reviewer,model,auto FROM ai_jobs WHERE result=?',id)
  return c&&{reviewer:c.reviewer,model:c.model,...(c.auto?{auto:true}:{})}
 }
 const ask=(me,b)=>tx(()=>asks.manage(me,b))
 // Somebody else changed what a task says before the AI read it. Its owner
 // agreed to the old words, so nothing runs until they say yes again. A Dot can
 // read a question once more while it is at work, so for a Dot the work stops.
 function reworded(id,me){
  asks.putBack('a.task=? AND j.author!=?',id,me.id)
  if(cancel("task=? AND author!=? AND (status IN ('queued','failed') OR (status='working' AND bot IN (SELECT id FROM users WHERE provider='dot')))",id,me.id).changes)
   run("UPDATE tasks SET progress='内容改过了，请重新让 AI 开始' WHERE id=? AND progress='请求已取消'",id)
 }
 function taskChange(id){
  asks.close("task=? AND NOT EXISTS(SELECT 1 FROM tasks t WHERE t.id=ai_asks.task AND t.bot IS NULL AND t.status!='done' AND t.removed=0)",id)
  cancel("task=? AND NOT EXISTS(SELECT 1 FROM tasks t WHERE t.id=ai_jobs.task AND t.bot=ai_jobs.bot AND t.reviewer=ai_jobs.reviewer AND t.status!='done')",id)
 }
 return {models,pulse,put,summary,users,queue,worker,incoming,open,resume,foreign,detach,invalidate,renamed,manual,manage,credit,taskChange,reworded,ask,asks}
}
