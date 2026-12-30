// What the AIs of the sample room say, in the demo on a computer and on the trial
// page. All of it is written down here. No model is ever asked.

// What each maker offers. The names are made up, a real client brings the list of
// its own plan.
const levels=['low','medium','high','xhigh','max']
export const offersIn=tr=>({
 codex:{own:{model:'gpt-demo-deep',effort:'medium'},list:[
  {id:'gpt-demo-deep',name:tr`GPT-深度`,about:tr`能力最强，适合难题`,efforts:[...levels,'ultra'],effort:'medium'},
  {id:'gpt-demo-daily',name:tr`GPT-日常`,about:tr`快，适合日常问答`,efforts:[...levels,'ultra'],effort:'low'},
  {id:'gpt-demo-light',name:tr`GPT-轻量`,about:tr`最省，适合简单的事`,efforts:levels,effort:'medium'}]},
 claude:{own:{model:'opus'},list:[
  {id:'opus',name:'Opus',about:'更难、步骤更多的问题，用量也更大',efforts:levels},
  {id:'sonnet',name:'Sonnet',about:'日常问答和小任务，又快又省',efforts:levels},
  {id:'haiku',name:'Haiku',about:'最快，适合简单的问题',efforts:levels}]},
 gemini:{own:{model:'gemini-demo-pro'},list:[
  {id:'gemini-demo-pro',name:'Gemini Pro',about:tr`想得更细，适合难题`},
  {id:'gemini-demo-flash',name:'Gemini Flash',about:tr`很快，适合简单的事`}]}})

// Questions that every maker has a written answer to. `then` is what each of them
// adds after reading the others, and `sum` puts it all together. `by` gives the
// name another one goes by at this table.
const topicsIn=tr=>[
 {about:/SQLite|Postgres/i,
  first:{codex:tr`**SQLite。**\n\n一个文件就是整个数据库，不用另外养一台服务器。20 个人很少会在同一秒写入，读得再多也扛得住。`,
   claude:tr`**SQLite，但有一个前提：只有一台机器在写。**\n\n打算上两台服务器的话，一开始就用 Postgres，省得以后搬家。`,
   gemini:tr`**看公司里有没有现成的 Postgres。**\n\n有人在管，就直接用它。没有的话，为 20 个人专门养一个不划算。`},
  then:{codex:by=>tr`${by('claude')} 说的前提是关键。现在只有一台，SQLite 够用。`,
   claude:()=>tr`同意。补一件最容易漏的事：每晚自动备份，而且要真的恢复过一次。`,
   gemini:()=>tr`可以。建表时别用 SQLite 独有的写法，以后换到 Postgres 半天就够。`},
  sum:()=>tr`**结论：用 SQLite**\n\n1. 只有一台服务器在写，一个文件就够\n2. 每晚自动备份，每个月试着恢复一次\n3. 建表用两边都认的写法，要加第二台服务器时再换 Postgres\n\n**唯一的分歧**\n\n公司要是已经有人在管 Postgres，就直接用它。`},
 {about:/按来源分成不同的版本|different for each source/,
  first:{codex:tr`**只分两种。扫海报的用短表单，其他来源用长表单。**\n\n分组结果已经说明，差别集中在扫海报的人身上。分两种就能拿到大部分好处，又不用每个渠道各养一份。\n\n- 海报：只问姓名、电话、想摆什么\n- 公众号和朋友转发：保留原来的 9 题\n\n代价是有两张表要合并，摊位偏好得再打电话问。`,
   claude:tr`**可以分，但先确认省掉的题目不会在后面补回来。**\n\n1. 全部换成短表单，跑三天当作基准\n2. 数一数有多少人要打电话补问\n3. 补问不到一成，就一直用短表单\n\n代价是多等三天。好处是场地方问“信息齐不齐”时，有一个拿得出来的数字。`,
   gemini:tr`**先别分，全部换成短表单就好。**\n\n周五要汇报，一张表最容易讲清楚，也不会有人填错。分版本写进“以后再做”。`},
  then:{codex:by=>tr`同意 ${by('claude')}，先全部换成短表单跑三天。分版本可以放在第二步，报名页不用改，随时能加。`,
   claude:()=>tr`可以。补一点：要不要分，标准现在就定好，不要看完结果再挪。`,
   gemini:()=>tr`那就两步：今晚全部换成短表单，三天后看结果决定要不要分。`},
  sum:by=>tr`**一致的结论**\n\n今晚全部换成短表单，先跑三天。\n\n**分歧**\n\n三天后要不要给海报单独做一版。${by('codex')} 觉得值得，因为好处都在海报那边。${by('gemini')} 觉得一张表最好讲，先不做。\n\n**建议**\n\n1. 今晚全部换成短表单\n2. 记下有多少人要打电话补问\n3. 现在就定好标准：补问超过一成，才给其他来源换回长表单`},
 {about:/多出一个小时|free hour/i,
  first:{codex:tr`**先给明天最难的那件事开个头。**\n\n开头最费劲，今天做掉，明天坐下来就能接着往下走。一个小时做不完它，但够把第一步走完。`,
   claude:tr`**拿去睡觉。**\n\n多出来的这一个小时，多半是从睡眠里省下来的。还回去，明天整整一天都更清醒。`,
   gemini:tr`**给很久没联系的人打个电话。**\n\n工作明天还在，人不一定一直有空。一个小时刚好聊完，也不用准备什么。`},
  then:{codex:by=>tr`我改一下。花十分钟写下明天那件事的第一步，剩下的时间听 ${by('claude')} 的，去睡。`,
   claude:()=>tr`同意先写下来，脑子里不挂着事才睡得好。电话放到周末打，不用挤在今晚。`,
   gemini:()=>tr`可以。睡前发一条消息，约好周末通话，三件事就都顾到了。`},
  sum:by=>tr`**一致的结论**\n\n先用十分钟写下明天最难那件事的第一步，然后早点睡。\n\n**分歧**\n\n电话要不要今天打。${by('gemini')} 觉得人不一定一直有空，${by('claude')} 觉得周末聊得更好。\n\n**建议**\n\n1. 写下第一步，十分钟\n2. 发条消息，约周末通话，两分钟\n3. 放下手机，去睡`}]

// What people ask a single AI in the week that the sample room shows.
const requestsIn=tr=>[
 [/给场地方的说明|this week for the venue/,tr`您好，报名表我们比了两版。同一天随机出现，各 500 人：短表单有 63.6% 填完，长表单有 57.4%。多出来的主要是扫海报的人。\n\n今晚起全部换成短表单，先跑三天。周五我们先讲这个结论，再带上摊位平面图，和你们确认人流、安全和下雨时的安排。`],
 [/写成两句结论|into two sentences/,tr`换成短表单后，扫海报的人有 56.1% 填完，比长表单多 18.7 个点。\n\n朋友转发几乎没有变化，公众号多出来的 4 个点还说不准，先不写进结论。`],
 [/摊主类型那一题|the kind of stall/,tr`**一样，两版都是这六个选项**：餐饮、手作、二手、植物、书和唱片、其他。\n\n场地方要是分得更细，在“其他”后面加一个填空就够，表单别的地方不用改。`]]

export function makeAnswers(tr,offers=offersIn(tr)){
 const requests=requestsIn(tr),written=text=>requests.find(([about])=>about.test(text))?.[1]
 const topics=topicsIn(tr),usual={codex:'GPT',claude:'Claude',gemini:'Gemini'},sample=tr`这是示例回答，没有调用任何模型。`
 // In a channel, where a person reads the draft before everybody sees it.
 function canned(name,maker,job){
  if(job.mode==='plan')return tr`建议分成两个子频道，各由一位成员的 AI 起草。确认后才会建立频道和任务。`
  // Named together with another AI, it turns to that colleague once.
  const next=(job.colleagues||[]).find(c=>c.ai&&job.text.indexOf('@'+c.name)>job.text.indexOf('@'+name)),again=job.context?.some(c=>c.author.endsWith(' · AI'))
  const use=job.use&&offers[maker].list.find(m=>m.id===job.use.model),topic=topics.find(t=>t.about.test(job.text))
  const done=topic?.first[maker]||written(job.text);if(done&&!next)return done
  return (use?tr`这是演示席位 ${name} 的示例回复，没有调用任何模型。你选的是 ${use.name}，接入真的 AI 后就由它来写。`:tr`这是演示席位 ${name} 的示例回复，没有调用任何模型。`)+'\n\n'+
   (job.task?tr`**任务**：${job.task.title}`:'> '+job.text.replace(/\s+/g,' ').slice(0,160))+'\n\n'+
   (next&&!again?tr`我先说一点看法。@${next.name} 你来挑挑漏洞。`:tr`接入自己的 AI 后，这里会是它写的草稿。你可以修改、退回，或者确认发布。`)
 }
 // In a private room every model has its own voice, and they pass work around.
 function spoken(maker,j){
  const me=j.you.name,ask=j.text.replace(/\s+/g,' ').slice(0,80),said=j.context||[]
  if(j.room==='guest')return written(j.text)||sample+'\n\n> '+ask+'\n\n'+tr`接入真的 AI 后，${me} 会在这里回答工作上的问题。要它动手做事，得由它的主管来派。`
  if(j.kind==='split')return tr`分成几份，做完由我合成一份。`+'\n\n'+[{name:me},...j.team.filter(c=>c.name!==me)].slice(0,4).map((c,i)=>'- [ ] @'+c.name+' '+[tr`定好框架和要点`,tr`收集需要的材料`,tr`写出初稿`,tr`检查漏洞和错误`][i]+'\n  '+tr`只做这一部分，写完就交。`).join('\n')
  if(j.kind==='part')return tr`“${j.task.title}”做好了。${sample}`
  if(j.kind==='merge')return '**'+j.task.title+'**\n\n'+j.pieces.map(p=>tr`- ${p.title}，由 ${p.author} 完成`).join('\n')+'\n\n'+tr`${sample}接入真的 AI 后，这里是合成好的成品。`
  // What the talk is about shows in the words before, unless this question says it.
  const by=m=>said.map(c=>c.author).findLast(n=>offers[m].list.some(x=>x.name===n))||usual[m],at=t=>topics.find(x=>x.about.test(t)),known=at(j.text)||at(said.findLast(c=>at(c.text))?.text??'')
  if(j.kind==='round'&&known)return known.then[maker](by)
  if(j.kind==='ask'&&at(j.text))return known.first[maker]
  if(j.kind==='ask'&&known&&/汇总成一份|into one:/.test(j.text))return known.sum(by)
  if(j.kind==='round')return tr`看过大家的回答，我保留原来的结论，补充一点依据。${sample}`
  if(j.kind==='call')return tr`我补充一点，刚才漏掉了反面的情况。${sample}`
  const more=/讨论|商量|互相|一起|discuss|together|each other|talk it over/i.test(j.text)&&j.team?.find(c=>c.name>me)
  return sample+'\n\n> '+ask+'\n\n'+{codex:tr`接入真的 AI 后，选中的模型会各答一份，可以并排比较。想看它们怎么互相补充，问这一句试试：\n\n**${question}**`,
   claude:tr`先给结论，再讲理由：\n\n1. 每个模型用它自己的额度\n2. 点底部的模型名，可以增减模型和调思考深度\n3. 写 @名字，就只问其中一个`,
   gemini:tr`**这里会是 ${me} 写的内容。**\n\n- 回答可以复制，也可以发到讨论\n- 觉得不好，可以换个模型重答\n- 想听它们互相挑毛病，点“互相看看”`}[maker]+(more?'\n\n'+tr`@${more.name} 你怎么看？`:'')
 }
 // A project split into channels, each with a first task.
 const plan=(bot,reviewer)=>[[tr`资料整理`,tr`整理已有结论和待补数据`],[tr`汇报提纲`,tr`起草三页汇报提纲`]].map(([name,title])=>({name,title,bot,reviewer}))
 const question=tr`20 个人用的内部工具，数据库选 SQLite 还是 Postgres？`
 return {canned,spoken,plan,question}
}
