// Meetings are ordinary, visible team channels. Their signed minutes are
// versioned separately. Closing the room must also guard all message writers.
const statuses=['queued','working','failed','review']
const maxItems=30
const keyOf=({assignee,title})=>assignee+'\n'+title.normalize('NFKC').toLowerCase().replace(/\s+/g,' ')
const empty=v=>v==null||v===''
const readRow=row=>({...row,items:JSON.parse(row.items),confirmed:JSON.parse(row.confirmed)})
const withdrawn=['[已撤回]','[资料已移除]']

// Conservative extraction, not a model or a vote. Treat quotes, questions,
// proposals, and AI statements as evidence only. No assignment is final here.
function* sentences(text) {
  let fence=''
  for(const raw of text.split(/\r?\n/)){
    const line=raw.trim()
    const mark=/^(~{3}|`{3})/.exec(line)?.[1]
    if(mark){if(!fence||mark===fence)fence=fence?'':mark;continue}
    if(!line||fence||/^(?:>|＞)/u.test(line))continue
    for(const part of line.split(/(?<=[。！？!?；;])/u)){
      const s=part.trim().replace(/^(?:[-*+•]|\d{1,3}[.)、])\s+/u,'').replace(/\*\*/g,'').trim()
      if(s)yield s
    }
  }
}

const unsure=/(?:[?？]|待定|待确认|待讨论|待核实|尚未|未决定|未解决|不确定|再议|有疑问|是否|能否|怎么办|怎么做|什么原因|为什么|能不能|没定|再商量|^(?:问题|风险|疑问|提问|追问|质疑|待查|待解决|Q)\s*[:：])/iu
const proposal=/(?:建议|不如|要不|可以考虑|也许|或许|假如|如果|(?<![最不])可能|打算|还没确定|的话|先别|暂缓|考虑一下)/u
const refusal=/(?:不再负责|无法负责|不负责|不能负责|没法负责|撤回.{0,6}承诺|取消.{0,6}(?:任务|分工)|不接了|交给别人|改由.{1,28}负责)/u
const headline=/(?:结论|共识|决议|决定|确认|重点|关键|通过|就按|就用|改为|采用|结果|方案|提议|定了|答复|回答|^(?:答|A)\s*[:：])/iu

function selfTask(s){
  const line=s.replace(/^(?:【(?:行动项|任务|分工|待办|承诺)】|(?:任务|分工|承诺|行动项|待办|TODO)\s*[:：])\s*/iu,'')
  const m=/^(?:(?:这(?:件事|一?部分|一?项|块|个任务)[，, ]*)?(?:由我(?:来)?|我(?:会|来)?)(?:负责|承担|接手|认领|包揽)|我来(?=整理|准备|核对|复核|验证|检查|编写|写|补充|完成|汇总|跟进|做|实现|联系|修改|修复|测试|收集|处理))\s*[:：]?\s*(.+)$/su.exec(line)
  if(!m)return null
  const title=m[1].split(/[，,]\s*(?=@|由|你|他|她|其余|另外|我来|请|[^，,]{1,20}负责)/u)[0].replace(/[。！!；;]+$/u,'').trim()
  if(!/[\p{L}\p{N}]/u.test(title)||title.length>160||/(?:已经|已完成|做完了|提交了|弄好了|写好了|没做完|不想|不打算|不一定|先不)/u.test(title)||/^(?:不|不了|吗|了|的|过|[^，,]{0,10}不了)|(?:吗|呢|吧|如何|可以么|怎么样|不做了|不了)$/u.test(title))return null
  return title
}

function extract(room,messages){
  const groups={points:[],questions:[],assignments:[],ideas:[]}
  const picked=new Map()
  let omitted=0,tooMany=false
  const quote=(group,m,text,priority=false)=>{
    const label='#'+m.id+' '+m.authorName+' · '+(m.reply?'回复 #'+m.reply+' · ':'')
    const line=label+(text.length>155?Array.from(text).slice(0,150).join('')+'…':text)
    const bucket=groups[group]
    bucket.push({line:m.kind==='bot'?line+' （AI）':line,priority})
    if(bucket.length>14){
      // Keep recent explicit decisions ahead of casual remarks.
      const n=bucket.findIndex(row=>!row.priority)
      bucket.splice(n<0?0:n,1)
      omitted++
    }
  }
  for(const m of messages){
    // A shared file says nothing by itself, but words written with it do.
    if(withdrawn.includes(m.text)||((m.file||m.link)&&/^(?:共享文件|Google Drive) · /.test(m.text)))continue
    for(const s of sentences(m.text)){
      if(m.kind==='bot'){quote('ideas',m,s);continue}
      if(unsure.test(s)){quote('questions',m,s,true);continue}
      if(proposal.test(s)){quote('ideas',m,s);continue}
      if(refusal.test(s)){
        const target=/^(?:我|本人)(?:不再负责|无法负责|不负责|不能负责|没法负责)\s*[:：]?\s*(.+)$/su.exec(s)?.[1].replace(/[。！!；;]+$/u,'').trim()
        const previous=[...picked].filter(([,i])=>i.assignee===m.author)
        const matched=target&&previous.filter(([,i])=>target.includes(i.title)||i.title.includes(target))
        for(const [key] of matched?.length?matched:previous)picked.delete(key)
        quote('questions',m,s,true)
        continue
      }
      const title=m.active&&selfTask(s)
      if(title){
        const item={title,assignee:m.author,bot:null,source:m.id}
        const key=keyOf(item)
        if(picked.size<maxItems||picked.has(key))picked.set(key,item)
        else tooMany=true
        quote('assignments',m,s,true)
      }else if(/^(?:待办|TODO|分工|行动项|任务|负责人|指派)\s*[:：]|请.{1,30}负责/iu.test(s)){
        quote('assignments',m,s)
      }else quote('points',m,s,headline.test(s))
    }
  }
  const lines=[(room.kind==='rehearsal'?'演练议题 · ':'讨论议题 · ')+room.title+(room.topic?'\n'+room.topic:''),
    '下列内容摘自会场发言，# 为原消息编号。分工以共同确认的任务清单为准。']
  for(const [key,label] of [['points','讨论重点'],['questions','待定与疑问'],['assignments','分工发言'],['ideas','建议与 AI 发言（不代表决议）']]){
    const entries=groups[key].map(row=>row.line)
    lines.push(label+'\n'+(entries.length?entries.join('\n'):'未提取到相关发言'))
  }
  if(omitted||tooMany)lines.push('仅展示部分摘录，请对照原消息复核。'+(tooMany?'分工超过 30 项，请主持人合并整理。':''))
  return {notes:lines.join('\n\n').slice(0,12000),items:[...picked.values()]}
}

export function makeMeetings({db,one,many,run,tx,integer,fail,str,byId,channel,nameOf,team,reviews}){
  db.exec(`CREATE TABLE IF NOT EXISTS meetings(
    channel TEXT PRIMARY KEY,parent TEXT NOT NULL,title TEXT NOT NULL,topic TEXT NOT NULL,
    kind TEXT NOT NULL,host TEXT NOT NULL,status TEXT NOT NULL,version INTEGER NOT NULL,
    notes TEXT NOT NULL,items TEXT NOT NULL,confirmed TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS meeting_jobs ON ai_jobs(channel,status)`)
  const list=()=>many('SELECT * FROM meetings ORDER BY rowid DESC').map(readRow)
  function guard(ch){
    const m=one('SELECT status FROM meetings WHERE channel=?',ch)
    fail(!m||m.status==='active','会议已收尾，讨论记录只读',409)
    team.writable(ch)
  }
  function human(uid){
    fail(byId(uid)?.kind==='human','请选择仍在群中的真人负责人')
    return uid
  }
  function checkedItems(ch,items){
    fail(Array.isArray(items)&&items.length<=maxItems,'每次会议最多确认 30 项任务')
    const seen=new Set()
    return items.map(raw=>{
      fail(raw&&typeof raw==='object'&&!Array.isArray(raw)&&
        Object.keys(raw).every(k=>['title','assignee','bot','source'].includes(k)),'任务字段有误')
      const title=str(raw.title,160),assignee=human(raw.assignee)
      fail(!/[\r\n]/.test(title),'任务标题请写成一行')
      const bot=empty(raw.bot)?null:raw.bot
      if(bot!==null){
        const a=byId(bot)
        fail(a?.kind==='bot'&&a.owner===assignee,'AI 必须属于该任务的负责人')
      }
      let source=null
      if(!empty(raw.source)){
        fail(Number.isSafeInteger(raw.source)||(typeof raw.source==='string'&&/^[1-9]\d*$/.test(raw.source)),'来源请填有效消息编号')
        source=integer(raw.source)
        const message=one('SELECT text FROM messages WHERE channel=? AND id=?',ch,source)
        fail(message&&!withdrawn.includes(message.text),'请引用本次会议中仍可查看的消息')
      }
      const item={title,assignee,bot,source},key=keyOf(item)
      fail(!seen.has(key),'同一个人有重复任务，请合并',409)
      seen.add(key)
      return item
    })
  }
  function create(me,b){
    const parent=channel(b.parent),title=nameOf(b.title),topic=empty(b.topic)?'':str(b.topic,140)
    fail(one('SELECT parent FROM channels WHERE id=?',parent).parent===null,'请从主频道发起会议')
    fail(['discussion','rehearsal'].includes(b.kind),'请选择会议类型')
    fail(!team.lookup(parent,title),'该项目下已有同名频道或会议',409)
    fail(one('SELECT COUNT(*) n FROM meetings WHERE host=?',me.id).n<500,'你开过的会议太多了，请换一位主持',409)
    const ch=team.insertChannel(parent,title,topic||(b.kind==='rehearsal'?'汇报演练':'团队会议'))
    run("INSERT INTO meetings(channel,parent,title,topic,kind,host,status,version,notes,items,confirmed) VALUES(?,?,?,?,?,?,'active',1,'','[]','[]')",
      ch,parent,title,topic,b.kind,me.id)
    return {channel:ch,status:'active',version:1}
  }
  function manage(me,b){
    fail(me?.kind==='human'&&byId(me.id)?.kind==='human','仅限真人成员参与会议管理',403)
    return tx(()=>{
      if(b.action==='create')return create(me,b)
      const row=one('SELECT * FROM meetings WHERE channel=?',channel(b.channel))
      fail(row,'找不到这场会议',404)
      const m=readRow(row)
      fail(m.status!=='done','该会议已共同确认，不能重复生效',409)
      fail(m.version===b.version,'纪要版本已变化，请重新核对',409)
      if(b.action!=='confirm')fail(me.id===m.host,'仅主持人可以操作',403)
      if(b.action==='close'){
        fail(m.status==='active','会议已经收尾',409)
        reviews?.asks.close('channel=?',m.channel)
        fail(!one('SELECT 1 FROM ai_jobs WHERE channel=? AND status IN (?,?,?,?)',m.channel,...statuses),'会场还有 AI 请求，请先复核发布或取消',409)
        const messages=db.prepare(`SELECT m.id,m.author,m.text,m.file,m.link,m.reply,u.name AS authorName,u.kind,u.active
          FROM messages m JOIN users u ON m.author=u.id WHERE m.channel=? AND u.kind IN ('human','bot')
          ORDER BY m.id`).iterate(m.channel)
        const draft=extract(m,messages)
        m.notes=draft.notes
        m.items=checkedItems(m.channel,draft.items)
        m.status='review'
      }else{
        fail(m.status==='review','请先由主持人收尾生成纪要',409)
        if(b.action==='edit'){
          m.notes=str(b.notes,12000)
          m.items=checkedItems(m.channel,b.items)
        }else if(b.action==='reopen'){
          m.status='active'
          m.notes=''
          m.items=[]
        }else if(b.action==='confirm'){
          const required=new Set([m.host,...m.items.map(i=>i.assignee)])
          fail(required.has(me.id),'仅主持人和任务负责人需要确认',403)
          fail(!m.confirmed.includes(me.id),'你已经确认过这一版',409)
          human(m.host)
          m.items=checkedItems(m.channel,m.items)
          m.confirmed.push(me.id)
          if([...required].every(uid=>m.confirmed.includes(uid))){
            for(const item of m.items){
              item.task=team.insertTask(m.host,m.parent,item.title,item.assignee,item.assignee,item.bot)
            }
            m.status='done'
            m.version++
          }
        }else fail(false,'无效的会议操作')
      }
      if(b.action!=='confirm'){
        m.confirmed=[]
        m.version++
      }
      run('UPDATE meetings SET status=?,version=?,notes=?,items=?,confirmed=? WHERE channel=?',
        m.status,m.version,m.notes,JSON.stringify(m.items),JSON.stringify(m.confirmed),m.channel)
      return {channel:m.channel,status:m.status,version:m.version}
    })
  }
  // Run inside the member-removal transaction. Settled records stay historical.
  function beforeMemberRemoved(uid){
    for(const m of many("SELECT * FROM meetings WHERE status!='done'").map(readRow)){
      if(m.host!==uid&&!m.items.some(i=>i.assignee===uid||i.bot===uid))continue
      run("UPDATE meetings SET host=?,version=version+1,confirmed='[]' WHERE channel=?",m.host===uid?'owner':m.host,m.channel)
    }
  }
  return {list,guard,manage,beforeMemberRemoved}
}
