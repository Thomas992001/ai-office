import {told} from './words.mjs'

// Initialize after seeding, in the room's existing schema transaction.
export function makeTeamwork({db,one,many,run,tx,now,id,integer,fail,str,byId,channel,nameOf,send,say,under=[],isMeeting=()=>false,isLive=()=>false,borrow=()=>{},reworded=()=>{}}) {
  const column=(table,name,type)=>{
    if(many('PRAGMA table_info('+table+')').some(c=>c.name===name))return false
    db.exec('ALTER TABLE '+table+' ADD COLUMN '+name+' '+type)
    return true
  }
  if(column('channels','parent','TEXT')) {
    for(const below of under)run("UPDATE channels SET parent='general' WHERE id=?",below)
  }
  // Legacy name is globally UNIQUE. Keep existing rows intact, and use a
  // private storage key for new rows so two projects can both have “资料”.
  column('channels','label','TEXT')
  column('tasks','bot','TEXT')
  column('tasks','updated','INTEGER')
  column('tasks','progress',"TEXT NOT NULL DEFAULT ''")
  if(column('tasks','reviewer','TEXT')) {
    db.exec(`UPDATE tasks SET updated=created,
      bot=CASE WHEN assignee IN (SELECT id FROM users WHERE kind='bot') THEN assignee END,
      reviewer=CASE WHEN assignee IN (SELECT id FROM users WHERE kind='human') THEN assignee ELSE author END`)
  }
  column('channels','creator','TEXT')
  column('channels','archived','INTEGER NOT NULL DEFAULT 0')
  column('tasks','due','TEXT')
  column('tasks','priority','INTEGER NOT NULL DEFAULT 0')
  column('tasks','detail',"TEXT NOT NULL DEFAULT ''")
  column('tasks','removed','INTEGER NOT NULL DEFAULT 0')
  db.exec(`CREATE INDEX IF NOT EXISTS project_topics ON channels(parent,COALESCE(label,name));
           CREATE INDEX IF NOT EXISTS task_names ON tasks(channel,title);
           CREATE TABLE IF NOT EXISTS task_events(
             id INTEGER PRIMARY KEY AUTOINCREMENT,task INTEGER NOT NULL,at INTEGER NOT NULL,uid TEXT NOT NULL,note TEXT NOT NULL);
           CREATE INDEX IF NOT EXISTS task_history ON task_events(task,id);
           CREATE TABLE IF NOT EXISTS task_posts(mid INTEGER PRIMARY KEY,task INTEGER NOT NULL);
           CREATE TABLE IF NOT EXISTS task_words(
             mid INTEGER NOT NULL,task INTEGER NOT NULL,was TEXT,gone INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(mid,task));
           CREATE INDEX IF NOT EXISTS words_task ON task_words(task)`)
  const channels=()=>many(`SELECT c.id,COALESCE(c.label,c.name) AS name,c.topic,c.parent,c.creator,c.archived,
    (SELECT MAX(id) FROM messages m WHERE m.channel=c.id) AS last FROM channels c ORDER BY c.rowid`)
  // Every page carries this list, so it ends somewhere: all that is open, and what
  // was finished last. One person cannot fill it alone.
  const listed=`removed=0 AND (status!='done' OR id IN (SELECT id FROM tasks WHERE removed=0 AND status='done' ORDER BY COALESCE(updated,created) DESC,id DESC LIMIT 800))`
  const tasks=()=>many('SELECT * FROM tasks WHERE '+listed+' ORDER BY id DESC')
  function crowded(author,detail,id=0) {
    const {open,size}=one("SELECT COALESCE(SUM(status!='done'),0) open,COALESCE(SUM(length(detail)),0) size FROM tasks WHERE author=? AND id!=? AND "+listed,author,id)
    return !id&&open>=300?'没做完的任务太多了，先收尾一些再加':detail&&size+detail.length>300_000?'任务说明加起来太长了，先精简一些':''
  }
  const room=(...a)=>{const no=crowded(...a);fail(!no,no,409)}
  const log=(task,uid,note)=>run('INSERT INTO task_events(task,at,uid,note) VALUES(?,?,?,?)',task,now(),uid,note)
  const history=id=>many('SELECT id,at,uid,note FROM task_events WHERE task=? ORDER BY id DESC LIMIT 60',integer(id))
  const writable=ch=>fail(!one('SELECT archived FROM channels WHERE id=?',ch)?.archived,'频道已归档，内容只读',409)
  const human=me=>fail(me?.kind==='human'&&byId(me.id)?.kind==='human','需要真人成员确认',403)
  const member=(uid,kind)=>{
    const user=byId(uid)
    fail(user&&(kind?user.kind===kind:['human','bot'].includes(user.kind)),'负责人或 AI 席位无效')
    return user
  }
  function project(key) {
    const root=one('SELECT parent FROM channels WHERE id=?',channel(key))
    fail(root.parent===null,'请在主频道下划分子频道')
    return key
  }
  const lookup=(parent,name)=>one('SELECT id FROM channels WHERE parent IS ? AND COALESCE(label,name)=? COLLATE NOCASE',parent,name)
  function insertChannel(parent,name,topic,creator=null) {
    if(parent)writable(parent)
    fail(!creator||one('SELECT COUNT(*) n FROM channels WHERE creator=?',creator).n<500,'你建的频道太多了，先用已有的吧',409)
    const key=id()
    run('INSERT INTO channels(id,name,label,topic,parent,creator) VALUES(?,?,?,?,?,?)',key,'/'+key,name,topic,parent,creator)
    return key
  }
  const optional=v=>v==null||v===''?null:v
  function addChannel(me,b) {
    human(me)
    const parent=optional(b.parent)
    if(parent!==null)project(parent)
    else fail(me.id==='owner','请由群主建立主频道',403)
    const name=nameOf(b.name),topic=b.topic?str(b.topic,140):say`团队共享频道`
    return tx(()=>{
      fail(!lookup(parent,name),'本项目中已有同名频道',409)
      return {id:insertChannel(parent,name,topic,me.id)}
    })
  }
  // Settings belong to the person who opened the channel and the room owner.
  function changeChannel(me,b) {
    human(me)
    const c=one('SELECT id,COALESCE(label,name) AS name,topic,parent,creator,archived FROM channels WHERE id=?',channel(b.id))
    fail(me.id==='owner'||c.creator===me.id,'仅频道创建人或群主可以调整',403)
    fail(!isMeeting(c.id),'会议室由会议流程管理',409)
    return tx(()=>{
      if(b.action==='edit') {
        writable(c.id)
        const name=nameOf(b.name),topic=b.topic?str(b.topic,140):''
        const same=lookup(c.parent,name)
        fail(!same||same.id===c.id,'本项目中已有同名频道',409)
        run('UPDATE channels SET label=?,topic=? WHERE id=?',name,topic,c.id)
        return {ok:true}
      }
      if(b.action==='archive') {
        fail(c.id!=='general','大厅不能归档')
        fail(!c.archived,'频道已经归档',409)
        const inside=many('SELECT id FROM channels WHERE id=? OR parent=?',c.id,c.id)
        fail(!inside.some(x=>isLive(x.id)),'其中还有进行中的会议，请先收尾',409)
        run('UPDATE channels SET archived=? WHERE (id=? OR parent=?) AND archived=0',now(),c.id,c.id)
        return {ok:true}
      }
      fail(b.action==='restore')
      fail(c.archived,'频道没有归档',409)
      if(c.parent)writable(c.parent)
      // Bring back what this archive put away, not what was archived before it.
      run('UPDATE channels SET archived=0 WHERE id=? OR (parent=? AND archived=?)',c.id,c.id,c.archived)
      return {ok:true}
    })
  }
  // Naming a colleague puts the task in their inbox. The message is marked, so
  // a reader that already lists tasks does not count the same thing twice, and
  // the page can show the task as it stands now.
  function announce(ch,from,task,text,who,reply=null) {
    const to=who&&who!==from&&byId(who)
    const mid=send(ch,from,text+(to?say` · 交给 @${to.name}`:''),{mentions:to?[who]:[],reply})
    run('INSERT INTO task_posts(mid,task) VALUES(?,?)',mid,task)
    return mid
  }
  // One ticked box reads better in the history than "changed the description".
  function described(before,after) {
    const box=/^(.*\[)([ xX])(\] +)(.*)$/s,a=before.split('\n'),b=after.split('\n'),n=a.findIndex((l,i)=>l!==b[i])
    const from=a.length===b.length&&n>=0&&box.exec(a[n]),to=from&&box.exec(b[n])
    if(!to||to[1]!==from[1]||to[4]!==from[4]||a.some((l,i)=>i!==n&&l!==b[i]))return say`更新了说明`
    const item=to[4].slice(0,80)
    return to[2]===' '?say`重新打开清单项“${item}”`:say`完成清单项“${item}”`
  }
  const insertTask=(...a)=>addTask(...a).id
  function quietTask(author,ch,title,assignee,reviewer,bot,{due=null,priority=0,detail='',note=say`创建了任务`}={}) {
    writable(ch);room(author,detail)
    const stamp=now()
    const n=run(`INSERT INTO tasks(channel,author,title,status,assignee,created,reviewer,bot,updated,due,priority,detail)
      VALUES(?,?,?,'todo',?,?,?,?,?,?,?,?)`,ch,author,title,assignee,stamp,reviewer,bot,stamp,due,priority,detail).lastInsertRowid
    log(n,author,note)
    return n
  }
  // `to` names someone in the announcement who is not in charge yet.
  function addTask(author,ch,title,assignee,reviewer,bot,{tell=false,to=null,reply=null,...more}={}) {
    const n=quietTask(author,ch,title,assignee,reviewer,bot,more)
    return {id:n,post:announce(ch,author,n,say`新任务 #${n} · ${title}`,to||(tell&&assignee),reply)}
  }
  // Work given in passing. The message stays as it was written, and each of the
  // sender's own AIs named in it gets a task that says what it is doing. A reply
  // to a result can go on with the same task. An edited message comes here as
  // well, so whatever it no longer asks for goes away. On a full board the AI
  // still answers, there is only no new card.
  const asked='已请求，等待 AI 接单'
  const works=mid=>many('SELECT w.was,t.* FROM task_words w JOIN tasks t ON t.id=w.task WHERE w.mid=? AND w.gone=0 AND t.removed=0 ORDER BY t.id',mid)
  const spokenOf=mid=>!!one('SELECT 1 FROM task_words WHERE mid=?',mid)
  function label(m,title,bots,carry=null) {
    const before=works(m.id),out=new Map()
    for(const b of bots){
      const old=before.find(t=>t.bot===b.id),t=old||(carry?.bot===b.id?carry:null)
      if(!t){
        const detail=say`来自 #${m.id}`
        if(crowded(m.author,detail))continue
        const n=quietTask(m.author,m.channel,title,m.author,m.author,b.id,{detail,note:say`在 #${m.id} 里派给 ${b.name}`})
        run('INSERT INTO task_words(mid,task) VALUES(?,?)',m.id,n);out.set(b.id,n);continue
      }
      if(!old)run('INSERT INTO task_words(mid,task,was) VALUES(?,?,?) ON CONFLICT(mid,task) DO UPDATE SET gone=0',m.id,t.id,t.status)
      const renamed=old&&t.was===null&&t.title!==title
      if(renamed)run('UPDATE tasks SET title=? WHERE id=?',title,t.id)
      if(renamed||t.status==='done')log(t.id,m.author,listing([renamed&&say`把标题改为“${title}”`,t.status==='done'&&say`在 #${m.id} 里让 ${b.name} 接着做`]))
      out.set(b.id,t.id)
    }
    for(const t of before)if(![...out.values()].includes(t.id))unsay(m,t)
    for(const id of out.values())run("UPDATE tasks SET status='todo',progress=?,updated=? WHERE id=?",asked,now(),id)
    return out
  }
  function unsay(m,t) {
    run('UPDATE task_words SET gone=1 WHERE mid=? AND task=?',m.id,t.id)
    if(t.status==='done')return
    if(t.was===null){
      run("UPDATE tasks SET removed=?,status='done',updated=? WHERE id=?",now(),now(),t.id)
      return log(t.id,m.author,say`撤回了派活`)
    }
    run("UPDATE tasks SET status=?,progress='',updated=? WHERE id=?",t.was,now(),t.id)
  }
  // The latest message that gave this work, as long as it still stands.
  const saidIn=task=>one("SELECT m.id FROM task_words w JOIN messages m ON m.id=w.mid WHERE w.task=? AND w.gone=0 AND m.text!='[已撤回]' ORDER BY m.id DESC LIMIT 1",task)?.id
  // Its owner read the result and let it out. For work given in passing that is
  // all there is to accept.
  function finish(id,me) {
    if(!one('SELECT 1 FROM task_words WHERE task=? AND gone=0',id))return false
    if(run("UPDATE tasks SET status='done',progress='',updated=? WHERE id=? AND status!='done'",now(),id).changes)log(id,me.id,say`看过结果并发布，完成了`)
    return true
  }
  // An AI hands work to a colleague in its own message. The same open title in
  // the same channel is the same task, so a repeated line adds nothing.
  function handTask(author,m,title,user,detail='') {
    if(one("SELECT 1 FROM tasks WHERE channel=? AND title=? COLLATE NOCASE AND status!='done' AND removed=0",m.channel,title))return null
    const person=user.kind==='human'?user.id:null,note=(detail&&detail+'\n\n')+say`来自 #${m.id}`
    if(crowded(author.id,note))return null
    return addTask(author.id,m.channel,title,person,person??author.owner,null,{to:user.id,reply:m.id,detail:note})
  }
  // The owner of the AI agreed. From here on it is an ordinary task of theirs.
  function entrust(id,bot) {
    const t=one('SELECT author,assignee,reviewer FROM tasks WHERE id=?',id)
    run("UPDATE tasks SET bot=?,reviewer=?,assignee=?,progress='已请求，等待 AI 接单',updated=? WHERE id=?",bot.id,bot.owner,t.author===bot.owner&&t.assignee||bot.owner,now(),id)
    log(id,bot.owner,say`让 ${bot.name} 接手`)
    return {owner:bot.owner,assignee:t.assignee,reviewer:t.reviewer}
  }
  // Undone before the AI read it. Whoever was named since then stays.
  function release(id,was,progress) {
    run(`UPDATE tasks SET bot=NULL,reviewer=CASE WHEN reviewer=? THEN ? ELSE reviewer END,assignee=CASE WHEN assignee=? THEN ? ELSE assignee END,
      progress=?,updated=? WHERE id=?`,was.owner,was.reviewer,was.owner,was.assignee,progress,now(),id)
  }
  // Ticking a box is progress, not a different task.
  const wording=t=>t.title+'\n'+t.detail.replace(/^([^\S\r\n\u2028\u2029]*[-*+] +\[)[xX]\]/gm,'$1 ]')
  const lead=t=>{const a=byId(t.author);return a?.kind==='bot'?a.owner:t.author}
  const states={todo:say`待开始`,doing:say`进行中`,done:say`已完成`},levels=[say`普通`,say`低`,say`中`,say`高`],former=say`已移除成员`
  const listing=notes=>notes.filter(Boolean).join(say`，`)
  function dueDate(v) {
    if(optional(v)===null)return null
    fail(typeof v==='string'&&/^20\d\d-\d\d-\d\d$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().startsWith(v),'截止日期无效')
    return v
  }
  // Plan details shared by a new task and a later edit.
  function details(b) {
    const out={}
    if(Object.hasOwn(b,'due'))out.due=dueDate(b.due)
    if(Object.hasOwn(b,'priority')){fail(Number.isInteger(b.priority)&&b.priority>=0&&b.priority<=3,'优先级无效');out.priority=b.priority}
    if(Object.hasOwn(b,'detail'))out.detail=optional(b.detail)===null?'':str(b.detail,4000)
    return out
  }
  // An AI works for its owner. Everybody else may ask it things, or give the
  // task to that person, who decides whether the AI does it.
  function staff(me,id) {
    const seat=member(id,'bot'),boss=byId(seat.owner)?.name
    fail(seat.owner===me.id,told`${seat.name} 只听 ${boss} 派活。可以直接问它问题，或者把任务交给 ${boss}`,403)
    return seat
  }
  function task(me,b) {
    if(b.id==null) {
      human(me)
      const ch=channel(b.channel),title=str(b.title,160)
      const person=optional(b.assignee)===null?null:member(b.assignee)
      let bot=optional(b.bot)
      if(person?.kind==='bot'){
        fail(bot===null||bot===person.id,'请指定同一个 AI 席位')
        bot=person.id
      }
      // It may start at once, on the announcement itself.
      const seat=bot===null?null:staff(me,bot),helper=b.start===true?seat:null
      const assigned=person?.kind==='human'?person.id:null
      const reviewer=member(optional(b.reviewer)??assigned??me.id,'human').id
      if(seat)fail(me.id===reviewer,'请由 AI 所属成员负责复核',403)
      if(helper)bot=null
      const extra={...details(b),tell:true},other=assigned&&assigned!==me.id
      return tx(()=>{
        const t=addTask(me.id,ch,title,assigned??(bot?reviewer:null),reviewer,bot,{...extra,to:other?null:helper?.id})
        if(helper)borrow(other?announce(ch,me.id,t.id,say`任务 #${t.id} · ${title}`,helper.id):t.post,helper.id,t.id)
        return {id:t.id}
      })
    }
    fail(typeof b.id==='string'||typeof b.id==='number')
    const t=one('SELECT * FROM tasks WHERE id=?',integer(b.id))
    fail(t&&!t.removed,'任务不存在',404)
    if(b.action==='remove') {
      human(me)
      fail([lead(t),'owner'].includes(me.id),'仅创建人或群主可以移除任务',403)
      return tx(()=>{
        // Finish the row as well, so an earlier release never revives it.
        run("UPDATE tasks SET removed=?,status='done',updated=? WHERE id=?",now(),now(),t.id)
        log(t.id,me.id,say`移除了任务`)
        return {ok:true}
      })
    }
    let status=Object.hasOwn(b,'status')||me.kind==='bot'?b.status:t.status
    fail(['todo','doing','done'].includes(status),'任务状态无效')
    const fields=Object.keys(b)
    if(me.kind==='bot') {
      fail(t.bot===me.id&&member(me.id,'bot')&&status==='doing'&&t.status!=='done'&&
        fields.every(k=>['id','status','progress'].includes(k)),'AI 只能更新自己正在执行的任务进度',403)
      fail(typeof b.progress==='string'&&b.progress.trim(),'请填写进度')
    } else {
      human(me)
      fail(fields.every(k=>['id','status','progress','reviewer','bot','title','detail','due','priority','assignee'].includes(k)),'不支持的任务字段')
    }
    const assigning=Object.hasOwn(b,'reviewer')||Object.hasOwn(b,'bot')
    const manager=[lead(t),t.reviewer,'owner'].includes(me.id)
    const claim=!t.assignee&&!t.bot&&t.status==='todo'&&status==='doing'&&me.kind==='human'
    fail(manager||t.assignee===me.id||t.bot===me.id||claim,'请由负责人更新任务',403)
    if(assigning)fail(manager&&me.kind==='human'&&status!=='done','请先由负责人修改分工',403)
    const handing=Object.hasOwn(b,'assignee'),heir=handing?optional(b.assignee):null
    if(handing)fail(me.kind==='human'&&t.status!=='done'&&status!=='done'&&(manager||(t.assignee===me.id&&heir===null)),'请由创建人或复核人改派任务',403)
    const planned=['title','detail','due','priority'].some(k=>Object.hasOwn(b,k))
    if(planned)fail(me.kind==='human'&&(manager||t.assignee===me.id),'请由负责人修改任务',403)
    const extra=details(b),title=Object.hasOwn(b,'title')?str(b.title,160):t.title
    if(t.bot&&status==='done'&&Object.hasOwn(b,'status'))fail(me.id===t.reviewer,'AI 任务须由当前负责人复核完成',403)
    const bot=Object.hasOwn(b,'bot')?optional(b.bot):t.bot
    const reviewer=Object.hasOwn(b,'reviewer')?member(b.reviewer,'human').id:t.reviewer
    if(assigning&&bot!==null){
      fail(staff(me,bot)&&reviewer===me.id,'只能为自己的 AI 分派任务并复核',403)
      member(reviewer,'human')
    }
    let assignee=claim?me.id:t.assignee
    if(assigning&&(!assignee||assignee===t.bot||assignee===t.reviewer))assignee=reviewer
    if(handing)assignee=heir===null?(bot?reviewer:null):member(heir,'human').id
    // Without an owner it goes back to the first lane, where anyone can take it.
    if(handing&&!assignee&&!Object.hasOwn(b,'status'))status='todo'
    const progress=Object.hasOwn(b,'progress')?(b.progress===''?'':str(b.progress,500)):t.progress
    const next={title,due:t.due,priority:t.priority,detail:t.detail,...extra}
    const notes=[]
    if(status!==t.status)notes.push(say`把状态改为${states[status]}`)
    if(assignee!==t.assignee)notes.push(claim&&assignee===me.id?say`认领了任务`:assignee?say`把负责人改为 ${byId(assignee)?.name||former}`:say`放回了待认领`)
    if(reviewer!==t.reviewer)notes.push(say`改由 ${byId(reviewer)?.name||former} 把关`)
    if(bot!==t.bot)notes.push(bot?say`交给 ${byId(bot).name} 协助`:say`取消了 AI 协助`)
    if(next.title!==t.title)notes.push(say`把标题改为“${next.title}”`)
    if(next.due!==t.due)notes.push(next.due?say`把截止日期改为 ${next.due}`:say`取消了截止日期`)
    if(next.priority!==t.priority)notes.push(say`把优先级改为${levels[next.priority]}`)
    if(next.detail!==t.detail)notes.push(described(t.detail,next.detail))
    if(progress!==t.progress&&progress)notes.push(say`进度 ${progress}`)
    if(next.detail.length>t.detail.length)room(t.author,next.detail,t.id)
    return tx(()=>{
      run('UPDATE tasks SET status=?,assignee=?,reviewer=?,bot=?,updated=?,progress=?,title=?,due=?,priority=?,detail=? WHERE id=?',
        status,assignee,reviewer,bot,now(),progress,next.title,next.due,next.priority,next.detail,t.id)
      if(notes.length)log(t.id,me.id,listing(notes).slice(0,600))
      if(wording(next)!==wording(t))reworded(t.id,me)
      if(handing&&assignee&&assignee!==t.assignee&&assignee!==me.id&&!one('SELECT archived FROM channels WHERE id=?',t.channel)?.archived)
        announce(t.channel,me.id,t.id,say`任务 #${t.id} · ${next.title}`,assignee)
      return {ok:true}
    })
  }
  function validatePlan(channelId,plan) {
    project(channelId)
    fail(Array.isArray(plan)&&plan.length>=1&&plan.length<=6,'每份分工请列出 1 至 6 个子频道')
    const used=new Set()
    return plan.map(row=>{
      fail(row&&typeof row==='object'&&!Array.isArray(row)&&
        Object.keys(row).every(k=>['name','title','bot','reviewer'].includes(k)),'分工字段无效')
      const name=nameOf(row.name),title=str(row.title,160)
      const bot=member(row.bot,'bot').id,reviewer=member(row.reviewer,'human').id
      fail(member(bot,'bot').owner===reviewer,'方案中的 AI 必须由所属成员自行派发及复核',403)
      const key=name.toLowerCase()
      fail(!used.has(key),'分工中子频道重复',409)
      used.add(key)
      const existing=lookup(channelId,name)
      if(existing)fail(!isMeeting(existing.id),'会议室不可用作分工频道',409)
      if(existing)writable(existing.id)
      if(existing)fail(!one('SELECT 1 FROM tasks WHERE channel=? AND title=? COLLATE NOCASE',existing.id,title),'该子频道已有同名任务',409)
      return {name,title,bot,reviewer}
    })
  }
  // Caller verifies this person is the proposal's reviewer and wraps approval,
  // messages and generated tasks in the same transaction.
  function applyPlan(me,bot,channelId,plan) {
    human(me)
    member(typeof bot==='string'?bot:bot?.id,'bot')
    return validatePlan(channelId,plan).map(row=>{
      const child=lookup(channelId,row.name)?.id??insertChannel(channelId,row.name,say`项目分工与进度`)
      const id=insertTask(me.id,child,row.title,row.reviewer,row.reviewer,row.bot)
      log(id,typeof bot==='string'?bot:bot.id,say`拟了这份分工`)
      return {channel:child,id}
    })
  }
  return {channels,tasks,history,writable,addChannel,changeChannel,task,applyPlan,validatePlan,insertTask,handTask,entrust,release,insertChannel,lookup,label,works,spokenOf,saidIn,finish}
}
