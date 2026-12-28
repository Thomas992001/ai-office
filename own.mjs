// Private rooms. One is for a person and their own AIs, to talk, compare models
// and hand out work. The other is a chair at somebody else's AI, for questions
// about work that its owner allows and can read. Both have tables, numbers and
// signals of their own, so nothing said in here can turn up in a channel, an
// export, a search or an older release.
import {calledIn,limits as manners} from './asks.mjs'
import {reasons} from './models.mjs'
import {brief} from './public/work.js'
import {told} from './words.mjs'

// Request numbers in here never meet those of the channels.
const base=1_000_000_000
export const bounds={text:24000,crew:8,parts:6,calls:2,follow:6,open:48,posts:4000,past:24000,each:6000,pieces:36000}

export function makeOwn({db,one,many,run,now,integer,fail,str,byId,say,models,asks,share}){
 db.exec(`CREATE TABLE IF NOT EXISTS own_talks(
   id INTEGER PRIMARY KEY AUTOINCREMENT,owner TEXT NOT NULL,seat TEXT NOT NULL DEFAULT '',title TEXT NOT NULL DEFAULT '',
   created INTEGER NOT NULL,updated INTEGER NOT NULL,seen INTEGER NOT NULL DEFAULT 0,hidden INTEGER NOT NULL DEFAULT 0);
   CREATE INDEX IF NOT EXISTS own_home ON own_talks(owner,updated);
   CREATE INDEX IF NOT EXISTS own_chair ON own_talks(seat,updated);
   CREATE TABLE IF NOT EXISTS own_posts(
   id INTEGER PRIMARY KEY AUTOINCREMENT,talk INTEGER NOT NULL,author TEXT NOT NULL,name TEXT NOT NULL DEFAULT '',text TEXT NOT NULL,
   created INTEGER NOT NULL,kind TEXT NOT NULL,title TEXT NOT NULL DEFAULT '',root INTEGER,job INTEGER,crew TEXT,once INTEGER NOT NULL DEFAULT 0);
   CREATE INDEX IF NOT EXISTS own_feed ON own_posts(talk,id);
   CREATE TABLE IF NOT EXISTS own_jobs(
   id INTEGER PRIMARY KEY AUTOINCREMENT,talk INTEGER NOT NULL,root INTEGER NOT NULL,source INTEGER NOT NULL,bot TEXT NOT NULL,
   name TEXT NOT NULL,pick TEXT,kind TEXT NOT NULL,title TEXT NOT NULL DEFAULT '',detail TEXT NOT NULL DEFAULT '',
   status TEXT NOT NULL,how TEXT NOT NULL DEFAULT '',version INTEGER NOT NULL DEFAULT 1,created INTEGER NOT NULL,updated INTEGER NOT NULL,
   decided INTEGER,result INTEGER,model TEXT NOT NULL DEFAULT '',note TEXT NOT NULL DEFAULT '');
   CREATE INDEX IF NOT EXISTS own_inbox ON own_jobs(bot,status);
   CREATE INDEX IF NOT EXISTS own_root ON own_jobs(root);
   CREATE INDEX IF NOT EXISTS own_work ON own_jobs(talk,id)`)
 if(!one("SELECT 1 FROM sqlite_sequence WHERE name='own_jobs'"))run("INSERT INTO sqlite_sequence(name,seq) VALUES('own_jobs',?)",base)

 // Who has something new to look at. The server tells exactly these people.
 const touched=new Set()
 const news=()=>{const list=[...touched];touched.clear();return list}
 const host=t=>t.seat?byId(t.seat)?.owner:t.owner
 function touch(t){
  run('UPDATE own_talks SET updated=? WHERE id=?',now(),t.id)
  touched.add(t.owner);if(t.seat&&host(t))touched.add(host(t))
 }
 // A room that is not yours does not exist for you.
 const gone='没有这段对话'
 function at(me,id,{read=false}={}){
  const t=one('SELECT * FROM own_talks WHERE id=?',integer(id))
  fail(t&&(t.owner===me.id||(read&&t.seat&&host(t)===me.id)),gone,404);return t
 }
 const jobOf=id=>{const j=one('SELECT * FROM own_jobs WHERE id=?',integer(id));fail(j,gone,404);return j}
 const postOf=id=>{const p=one('SELECT * FROM own_posts WHERE id=?',integer(id));fail(p,gone,404);return p}
 const post=(t,{author,name='',text,kind,title='',root=null,job=null,crew=null,once=false})=>
  run('INSERT INTO own_posts(talk,author,name,text,created,kind,title,root,job,crew,once) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
   t.id,author,name,text,now(),kind,title,root,job,crew&&JSON.stringify(crew),+once).lastInsertRowid
 const add=(t,{root,source,bot,name,use=null,kind,title='',detail='',status='queued',how=''})=>
  run('INSERT INTO own_jobs(talk,root,source,bot,name,pick,kind,title,detail,status,how,created,updated,decided) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
   t.id,root,source,bot,name,use&&JSON.stringify(use),kind,title,detail,status,how,now(),now(),how?now():null).lastInsertRowid
 // Only what an AI has begun to answer cost its owner something. Taken back before
 // that, a question gives its place for the day free again.
 const halt=(where,...a)=>many("UPDATE own_jobs SET status='stopped',decided=CASE WHEN status='working' THEN decided END,version=version+1,updated=? WHERE status IN ('waiting','queued','working') AND ("+where+') RETURNING talk',now(),...a)
 function roomy(me){
  fail(one("SELECT COUNT(*) n FROM own_jobs j JOIN own_talks t ON t.id=j.talk WHERE t.owner=? AND j.status IN ('waiting','queued','working')",me.id).n<bounds.open,'还有很多没答完，先等一等',429)
  fail(one('SELECT COUNT(*) n FROM own_posts p JOIN own_talks t ON t.id=p.talk WHERE t.owner=?',me.id).n<bounds.posts,'私聊记录满了，删掉一些旧话题再继续',409)
 }

 // Every model of every own AI can sit at this table, each under its own name.
 function crew(me,list){
  fail(Array.isArray(list)&&list.length>=1&&list.length<=bounds.crew,told`请选 1 至 ${bounds.crew} 个模型`)
  const out=[]
  for(const c of list){
   const b=c&&typeof c==='object'&&typeof c.bot==='string'&&byId(c.bot)
   fail(b&&b.kind==='bot'&&b.owner===me.id,'这里只能找自己的 AI',403)
   const {use,name}=models.seat(b,c.model,c.effort)
   if(out.some(x=>x.bot===b.id&&x.use?.model===use?.model))continue
   out.push({bot:b.id,name,...(use?{use}:{})})
  }
  // Two clients may offer the same model.
  const twice=out.map(c=>c.name).filter((n,i,a)=>a.indexOf(n)!==i)
  for(const c of out)if(twice.includes(c.name))c.name=say`${c.name}（${byId(c.bot).name}）`
  return out
 }
 // Whom an AI could turn to: everyone at the table now, then earlier guests.
 function allies(t,root){
  const seen=new Map()
  for(const {crew} of many('SELECT crew FROM own_posts WHERE talk=? AND crew IS NOT NULL ORDER BY id=? DESC,id DESC LIMIT 12',t.id,root))
   for(const c of JSON.parse(crew))if(!seen.has(c.name)&&byId(c.bot)?.owner===t.owner)seen.set(c.name,c)
  return [...seen.values()].slice(0,12)
 }

 function begin(me,seat=''){
  const b=seat&&typeof seat==='string'?byId(seat):null
  fail(!seat||b?.kind==='bot','没有这个 AI',404)
  const other=b&&b.owner!==me.id?b.id:''
  // One lasting talk with each colleague's AI, so its owner can follow it.
  const t=other&&one('SELECT * FROM own_talks WHERE owner=? AND seat=?',me.id,other)
  if(t){run('UPDATE own_talks SET hidden=0 WHERE id=?',t.id);return t}
  return one('SELECT * FROM own_talks WHERE id=?',run('INSERT INTO own_talks(owner,seat,created,updated) VALUES(?,?,?,?)',me.id,other,now(),now()).lastInsertRowid)
 }
 const titled=(t,text)=>t.title||run('UPDATE own_talks SET title=? WHERE id=?',brief(text.split('\n').map(l=>l.replace(/^[\s#>*`-]+/,'').trim()).find(Boolean)||text,59).toWellFormed(),t.id)
 function write(me,b){
  const text=str(b.text,bounds.text);fail(Buffer.byteLength(text)<=65536,'内容太长，请分几次发')
  roomy(me)
  const t=b.talk==null?begin(me,b.seat):at(me,b.talk)
  if(t.seat)return visit(me,t,text)
  const work=b.work==null||b.work===''?'':str(b.work,160),to=crew(me,b.to),split=b.split===true&&!!work&&to.length>1
  const id=post(t,{author:me.id,text,kind:work?'work':'say',title:work,crew:to,once:b.once===true})
  // Shared work starts with one of them, who says who does what.
  for(const c of split?to.slice(0,1):to)add(t,{...c,root:id,source:id,kind:split?'split':work?'work':'ask',title:work})
  titled(t,work||text);touch(t)
  return {talk:t.id,post:id}
 }
 // Somebody else's AI. The same rules as in the channels decide, and the same
 // daily numbers are used up.
 function visit(me,t,text){
  const b=byId(t.seat),boss=b&&byId(b.owner);fail(boss,'这个 AI 已经不在群里了',409)
  // Answers in here arrive unread, and a Dot knows a lot about its owner.
  fail(b.provider!=='dot',told`${b.name} 是 ${boss.name} 的 ChatGPT Dot，回答要主管先看过，请在讨论里 @ 它`,409)
  fail(text.length<=manners.text,told`问别人的 AI 时，请把内容控制在 ${manners.text} 字以内`)
  late()
  fail(one("SELECT COUNT(*) n FROM own_jobs WHERE talk=? AND status IN ('waiting','queued','working')",t.id).n<manners.waiting,'你还有几个问题没答完，先等一等',429)
  const verdict=asks.admit(b.id,me.id,text.length)
  fail(verdict!=='closed',asks.alone(b.id)?told`${b.name} 用的是 ${boss.name} 的个人套餐，只能由本人使用`:told`${boss.name} 的 AI 暂时不接别人的问题`,409)
  const id=post(t,{author:me.id,text,kind:'say'}),pick=models.pick(b.id)
  add(t,{root:id,source:id,bot:b.id,name:b.name,use:pick&&JSON.parse(pick),kind:'guest',...(verdict==='accepted'?{how:'rule'}:{status:'waiting'})})
  titled(t,text);touch(t)
  return {talk:t.id,post:id}
 }
 const late=()=>{for(const {talk} of many("UPDATE own_jobs SET status='declined',how='late',version=version+1 WHERE status='waiting' AND created<=? RETURNING talk",now()-manners.age))touch(one('SELECT * FROM own_talks WHERE id=?',talk))}
 function decide(me,b){
  const j=jobOf(b.job),t=one('SELECT * FROM own_talks WHERE id=?',j.talk)
  fail(j.kind==='guest'&&byId(j.bot)?.owner===me.id,gone,404)
  fail(j.status==='waiting'&&j.created>now()-manners.age,'这个问题已经处理过或过期了',409)
  if(b.action==='refuse'){
   if(b.block===true)asks.setRule(j.bot,t.owner,'block')
   run("UPDATE own_jobs SET status='declined',how='no',version=version+1,updated=?,decided=? WHERE id=?",now(),now(),j.id)
   touch(t);return {ok:true}
  }
  const always=b.keep==='always',daily=b.daily??5
  fail(b.keep==null||always)
  fail(!asks.alone(j.bot),'它现在用的个人套餐只能由你自己使用，不能替别人回答',409)
  if(always){
   fail(!asks.solo(j.bot),'这个 AI 现在用个人套餐接入，只能逐条同意',409)
   asks.setRule(j.bot,t.owner,'auto',daily)
  }
  run("UPDATE own_jobs SET status='queued',how=?,updated=?,decided=? WHERE id=?",always?'rule':'once',now(),now(),j.id)
  touch(t);return {ok:true,...(always?{wider:say`${byId(j.bot).name}：${byId(t.owner).name} 每天 ${daily} 次`}:{})}
 }

 // Everybody reads what the others said and answers once more.
 function round(me,b){
  roomy(me)
  const t=at(me,b.talk),to=crew(me,b.to);fail(!t.seat&&to.length>1,'至少要有两个模型才能互相看看')
  fail(one("SELECT COUNT(*) n FROM own_posts WHERE talk=? AND author!=?",t.id,me.id).n,'先问一个问题',409)
  const id=post(t,{author:me.id,text:say`互相看看`,kind:'round',crew:to,once:true})
  for(const c of to)add(t,{...c,root:id,source:id,kind:'round'})
  touch(t);return {talk:t.id,post:id}
 }
 function stop(me,b){
  const t=b.job!=null?at(me,jobOf(b.job).talk):b.root!=null?at(me,postOf(b.root).talk):at(me,b.talk)
  if(b.job!=null)halt('id=?',integer(b.job));else if(b.root!=null)halt('root=?',integer(b.root));else halt('talk=?',t.id)
  touch(t);return {ok:true}
 }
 // The same question once more, with the same model or another one.
 function again(me,b){
  roomy(me)
  const j=jobOf(b.job),t=at(me,j.talk),src=one('SELECT id FROM own_posts WHERE id=?',j.source);fail(src,'原来的问题已经删掉了',409)
  fail(!t.seat,'请重新问一次',409)
  const c=b.to?crew(me,[b.to])[0]:{bot:j.bot,name:j.name,use:j.pick&&JSON.parse(j.pick)}
  fail(byId(c.bot)?.owner===me.id,'这个 AI 已经不在了，请换一个',409)
  if(j.status==='done'){
   fail(['ask','work','round','call'].includes(j.kind),'分工里的结果不能单独重答',409)
   add(t,{...c,root:j.root,source:j.source,kind:j.kind,title:j.title,detail:j.detail})
  }else{
   fail(['failed','stopped'].includes(j.status)||now()-j.updated>60_000,'它还在写，先停下来再换',409)
   run("UPDATE own_jobs SET status='queued',version=version+1,bot=?,name=?,pick=?,note='',updated=? WHERE id=?",c.bot,c.name,c.use?JSON.stringify(c.use):null,now(),j.id)
  }
  touch(t);return {ok:true}
 }
 function remove(me,b){
  const p=postOf(b.post),t=at(me,p.talk);fail(!t.seat,'它的主管也要能看到这段对话，不能单独删',409)
  if(p.author===me.id){
   run('DELETE FROM own_jobs WHERE root=?',p.id);run('DELETE FROM own_posts WHERE id=? OR root=?',p.id,p.id)
  }else{
   // Whatever this answer asked of others and nobody has done yet goes with it.
   run('DELETE FROM own_posts WHERE id=?',p.id);run("DELETE FROM own_jobs WHERE id=? OR (source=? AND status!='done')",p.job,p.id)
  }
  touch(t);return {ok:true}
 }
 function wipe(where,...a){
  for(const {id} of many('SELECT id FROM own_talks WHERE '+where,...a)){
   run('DELETE FROM own_jobs WHERE talk=?',id);run('DELETE FROM own_posts WHERE talk=?',id);run('DELETE FROM own_talks WHERE id=?',id)
  }
 }
 function drop(me,b){
  const t=at(me,b.talk,{read:true});touch(t)
  // The person who asked puts it away. Only the owner of the AI ends the record.
  if(t.seat&&t.owner===me.id){halt('talk=?',t.id);run('UPDATE own_talks SET hidden=1 WHERE id=?',t.id)}
  else wipe('id=?',t.id)
  return {ok:true}
 }
 function out(me,b){
  const p=postOf(b.post),t=at(me,p.talk),bot=byId(p.author)
  fail(!t.seat&&bot?.kind==='bot'&&bot.owner===me.id,'只能把自己 AI 的回答发出去',403)
  const text=str(b.text??p.text,24000);fail(Buffer.byteLength(text)<=65536,'内容太长')
  return {message:share(me,bot,b.channel,text,one('SELECT model FROM own_jobs WHERE id=?',p.job??0)?.model||''),shown:true}
 }
 const deeds={say:write,round,stop,again,remove,drop,share:out,allow:decide,refuse:decide,
  merge(me,b){const t=at(me,postOf(b.root).talk);roomy(me);fail(settle(integer(b.root),true),'还没有可以合成的部分',409);touch(t);return {ok:true}},
  rename(me,b){const t=at(me,b.talk);run('UPDATE own_talks SET title=? WHERE id=?',str(b.title,60),t.id);touched.add(me.id);return {ok:true}},
  seen(me,b){const t=at(me,b.talk);run('UPDATE own_talks SET seen=max(seen,?) WHERE id=?',integer(b.post),t.id);touched.add(me.id);return {ok:true}}}
 function manage(me,b){
  fail(me.kind==='human','仅限真人成员',403)
  fail(typeof b.action==='string'&&Object.hasOwn(deeds,b.action))
  return deeds[b.action](me,b)
 }

 // ---- What a client reads and hands in
 const author=(t,p)=>p.name||byId(p.author)?.name||say`已离开的成员`
 // Newest remarks first until the page is full, then in the order they were said.
 function past(t,test,...a){
  // The owner of the AI pays for every word somebody else has it read.
  let room=t.seat?manners.text:bounds.past;const list=[]
  for(const p of many("SELECT * FROM own_posts WHERE talk=? AND kind!='round' AND "+test+' ORDER BY id DESC LIMIT 60',t.id,...a)){
   const text=p.text.slice(0,Math.min(bounds.each,room)).toWellFormed();if(!text)break
   room-=text.length;list.unshift({author:author(t,p),text,...(text.length<p.text.length?{truncated:true}:{})})
  }
  return list
 }
 function paper(j,bot){
  const t=one('SELECT * FROM own_talks WHERE id=?',j.talk),src=postOf(j.source),root=postOf(j.root),made=['part','merge'].includes(j.kind)
  const team=t.seat||!['ask','call','work','split'].includes(j.kind)?[]:allies(t,j.root).filter(c=>j.kind==='split'||c.name!==j.name)
  let room=bounds.pieces
  const pieces=j.kind!=='merge'?null:many("SELECT j.title,p.name,p.text FROM own_jobs j JOIN own_posts p ON p.id=j.result WHERE j.root=? AND j.kind='part' ORDER BY j.id",j.root)
   .map(p=>{const text=p.text.slice(0,room).toWellFormed();room-=text.length;return {title:p.title,author:p.name,text}}).filter(p=>p.text)
  return {id:j.id,version:j.version,channel:'own',room:t.seat?'guest':'own',kind:j.kind,mode:'chat',author:j.kind==='call'?author(t,src):byId(t.owner)?.name||'',
   you:{name:j.name,of:byId(bot.owner)?.name||''},...(team.length?{team:team.map(c=>({name:c.name}))}:{}),
   ...(j.title?{task:{title:j.title,detail:j.detail,due:''}}:{}),...(pieces?{pieces}:{}),
   // What the owner refused, or nobody answered, is not slipped in with the next question.
   context:t.seat?past(t,"id<? AND (author!=? OR id IN (SELECT source FROM own_jobs WHERE talk=own_posts.talk AND status='done'))",src.id,t.owner):
    j.kind==='call'?past(t,'id!=?',src.id):past(t,made?'id<=?':'id<?',src.id),contextMode:'own',...(j.pick?{use:JSON.parse(j.pick)}:{}),
   text:j.kind==='round'?say`请互相看看刚才各自的回答。`:j.kind==='part'?[j.title,j.detail].filter(Boolean).join('\n\n'):made?root.text:src.text,people:[],root:true}
 }
 // A question that is gone cannot be answered, and it must not hold up the rest.
 const there=' AND own_jobs.source IN (SELECT id FROM own_posts) AND own_jobs.root IN (SELECT id FROM own_posts)'
 const inbox=bot=>many("SELECT * FROM own_jobs WHERE bot=? AND status='queued'"+there+' ORDER BY id LIMIT 8',bot)
 function incoming(bot,solo=0){
  // A client on a personal plan never works on a standing permission, and some
  // of them for nobody but the owner.
  if(solo)for(const {talk} of many("UPDATE own_jobs SET status='waiting',how='',decided=NULL,version=version+1 WHERE bot=? AND kind='guest' AND status='queued'"+(solo>1?'':" AND how='rule'")+' RETURNING talk',bot.id))touch(one('SELECT * FROM own_talks WHERE id=?',talk))
  // What it cannot run any more would silently become something dearer.
  for(const j of inbox(bot.id))if(j.pick&&!models.offered(bot.id,JSON.parse(j.pick))){
   run("UPDATE own_jobs SET status='failed',note='model',version=version+1,updated=? WHERE id=?",now(),j.id);touch(one('SELECT * FROM own_talks WHERE id=?',j.talk))
  }
  return inbox(bot.id).map(j=>paper(j,bot))
 }
 // Everything this AI still owes an answer, also what it has begun.
 const open=bot=>many("SELECT * FROM own_jobs WHERE bot=? AND kind!='guest' AND status IN ('queued','working')"+there+' ORDER BY id LIMIT 12',bot.id).map(j=>paper(j,bot))
 // An answer came after we stopped waiting for it.
 function resume(bot,id){
  const [j]=many("UPDATE own_jobs SET status='working',note='',updated=? WHERE id=? AND bot=? AND kind!='guest' AND status='failed' RETURNING talk",now(),integer(id),bot.id)
  fail(j,'请求已变化，请重新查看',409)
 }
 // This AI takes no more questions from others in here.
 function shut(bot){
  for(const {talk} of many("UPDATE own_jobs SET status='declined',how='no',version=version+1,updated=? WHERE bot=? AND kind='guest' AND status IN ('waiting','queued') RETURNING talk",now(),bot))touch(one('SELECT * FROM own_talks WHERE id=?',talk))
 }
 // The same rows a client checks in the public list, for this AI's own key only.
 const rows=bot=>many("SELECT id,version,status,updated FROM own_jobs WHERE bot=? AND status IN ('queued','working') ORDER BY id DESC LIMIT 60",bot.id)
  .map(j=>({...j,channel:'own',source:0,author:bot.owner,bot:bot.id,reviewer:bot.owner,mode:'chat',result:null,task:null,model:'',auto:0}))
 const holds=id=>Number.isSafeInteger(id)&&id>base
 function worker(me,b){
  fail(me.kind==='bot','仅限 AI 接入端',403)
  const j=jobOf(b.id);fail(j.bot===me.id,gone,404);fail(j.version===b.version,'请求已变化，请重新查看',409)
  const t=one('SELECT * FROM own_talks WHERE id=?',j.talk),set=(status,note='')=>{run('UPDATE own_jobs SET status=?,note=?,updated=? WHERE id=?',status,note,now(),j.id);touch(t);return {ok:true}}
  if(b.action==='start'){fail(j.status==='queued','已有人领取或已撤销',409);return set('working')}
  fail(j.status==='working','请刷新请求',409)
  if(b.action==='watch')return {ok:true}
  if(b.action==='fail')return set('failed',reasons.has(b.why)?b.why:'')
  fail(b.action==='draft')
  const text=str(b.text,bounds.text);fail(Buffer.byteLength(text)<=65536&&!b.plan?.length,'回复过长')
  const model=b.model?str(b.model,140):'';fail(!/[\r\n]/.test(model))
  const id=post(t,{author:me.id,name:j.name,text,kind:j.kind,title:j.title,root:j.root,job:j.id})
  run("UPDATE own_jobs SET status='done',result=?,model=?,note='',version=version+1,updated=? WHERE id=?",id,model,now(),j.id)
  goOn(t,j,id,text);touch(t)
  return {ok:true,published:true}
 }
 // Own AIs may turn to each other without asking, a few times per question.
 function goOn(t,j,id,text){
  if(j.kind==='part')return settle(j.root)
  if(!['ask','call','work','split'].includes(j.kind))return
  const split=j.kind==='split',{called,tasks}=calledIn(text,allies(t,j.root).filter(c=>split||c.name!==j.name))
  let left=split?bounds.parts:bounds.follow-one("SELECT COUNT(*) n FROM own_jobs WHERE root=? AND kind IN ('call','part')",j.root).n
  for(const {user:c,title,detail} of tasks)if(left-->0)add(t,{...c,root:j.root,source:id,kind:'part',title,detail})
  if(split)return
  for(const c of called.slice(0,bounds.calls))if(left-->0)add(t,{...c,root:j.root,source:id,kind:'call'})
 }
 // Every part is in, so whoever shared out the work puts it together.
 function settle(root,early=false){
  const lead=one("SELECT * FROM own_jobs WHERE root=? AND kind='split' AND status='done'",root)
  if(!lead||one("SELECT 1 FROM own_jobs WHERE root=? AND kind='merge' AND status IN ('queued','working','done')",root))return false
  const parts=many("SELECT status FROM own_jobs WHERE root=? AND kind='part'",root).map(p=>p.status),rest=parts.filter(s=>s!=='done')
  if(rest.length===parts.length||rest.some(s=>s==='queued'||s==='working')||(rest.length&&!early))return false
  const t=one('SELECT * FROM own_talks WHERE id=?',lead.talk)
  add(t,{root,source:lead.result,bot:lead.bot,name:lead.name,use:lead.pick&&JSON.parse(lead.pick),kind:'merge',title:lead.title})
  return true
 }

 // ---- What its people see
 const face=t=>({id:t.id,seat:t.seat,owner:t.owner,title:t.title,updated:t.updated,
  fresh:one('SELECT COUNT(*) n FROM own_posts WHERE talk=? AND id>? AND author!=?',t.id,t.seen,t.owner).n,
  busy:one("SELECT COUNT(*) n FROM own_jobs WHERE talk=? AND status IN ('waiting','queued','working')",t.id).n})
 function view(me,q){
  late()
  const talks=many('SELECT * FROM own_talks WHERE owner=? AND hidden=0 ORDER BY updated DESC LIMIT 100',me.id),pick=q.get('talk')
  const visits=many('SELECT t.* FROM own_talks t JOIN users u ON u.id=t.seat WHERE u.owner=? AND t.owner!=? ORDER BY t.updated DESC LIMIT 100',me.id,me.id)
  const t=pick==='0'?null:pick?at(me,pick,{read:true}):talks.find(t=>!t.seat)||null
  const before=q.has('before')?integer(q.get('before')):Number.MAX_SAFE_INTEGER
  const posts=t?many('SELECT * FROM own_posts WHERE talk=? AND id<? ORDER BY id DESC LIMIT 80',t.id,before).reverse():[]
  const first=posts.length?Math.min(...posts.map(p=>p.root??p.id)):0
  // The usual line-up, so not one that was picked for a single question.
  const last=one("SELECT p.crew FROM own_posts p JOIN own_talks t ON t.id=p.talk WHERE t.owner=? AND t.seat='' AND p.crew IS NOT NULL AND p.once=0 ORDER BY p.id DESC LIMIT 1",me.id)
  return {talks:talks.map(face),visits:visits.map(face),talk:t&&{...face(t),seen:t.seen},more:posts.length===80,
   posts:posts.map(({crew,talk,once,...p})=>({...p,...(crew?{crew:JSON.parse(crew)}:{})})),
   jobs:t?many('SELECT id,root,source,bot,name,pick,kind,title,status,how,version,created,updated,result,model,note FROM own_jobs WHERE talk=? AND root>=? ORDER BY id LIMIT 600',t.id,first).map(j=>({...j,pick:j.pick&&JSON.parse(j.pick)})):[],
   crew:last?JSON.parse(last.crew):null,
   used:Object.fromEntries(many("SELECT j.bot,COUNT(*) n FROM own_jobs j JOIN users u ON u.id=j.bot WHERE u.owner=? AND j.status='done' AND j.updated>? GROUP BY j.bot",me.id,now()-86400_000).map(r=>[r.bot,r.n])),
   own:summary(me.id)}
 }
 // The little that the rest of the page needs to know.
 const summary=me=>({
  fresh:many('SELECT * FROM own_talks WHERE owner=? AND hidden=0',me).reduce((n,t)=>n+face(t).fresh,0),
  busy:many("SELECT j.bot,j.name,j.kind,j.title,j.status,j.talk FROM own_jobs j JOIN own_talks t ON t.id=j.talk WHERE t.owner=? AND j.status IN ('queued','working') ORDER BY j.id LIMIT 60",me),
  asked:many(`SELECT j.id,j.bot,j.talk,j.created,t.owner AS who,p.text FROM own_jobs j JOIN own_talks t ON t.id=j.talk JOIN own_posts p ON p.id=j.source JOIN users u ON u.id=j.bot
   WHERE u.owner=? AND j.status='waiting' AND j.created>? ORDER BY j.id`,me,now()-manners.age)})

 // What others asked this AI in private during the last day counts like a call.
 const helped=(bot,uid,since)=>one(`SELECT COUNT(*) n FROM own_jobs j JOIN own_talks t ON t.id=j.talk WHERE j.bot=? AND j.kind='guest' AND j.how IN ('once','rule') AND j.decided>?
  ${uid?'AND t.owner=?':''}`,bot,since,...(uid?[uid]:[])).n
 // The client was paired again or started anew, or its person left.
 function detach(uid){
  const seats='bot IN (SELECT id FROM users WHERE id=? OR owner=?)'
  for(const {talk} of many("UPDATE own_jobs SET status='failed',note='away',version=version+1,updated=? WHERE status='working' AND "+seats+' RETURNING talk',now(),uid,uid))touch(one('SELECT * FROM own_talks WHERE id=?',talk))
 }
 function forget(uid){
  halt('bot IN (SELECT id FROM users WHERE id=? OR owner=?)',uid,uid)
  wipe('owner=? OR seat IN (SELECT id FROM users WHERE id=? OR owner=?)',uid,uid,uid)
 }
 return {manage,view,summary,incoming,open,resume,shut,rows,holds,worker,helped,detach,forget,news}
}
