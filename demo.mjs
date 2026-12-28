// One-command trial, node demo.mjs en for the English one. Everything lives in
// memory and disappears on exit. No real accounts, keys, providers or files are
// read. Loopback only.
import fs from 'node:fs'
// A mistake is said in one line, not as a trace through the program.
const quit=message=>{console.error(message);process.exit(1)}
// Said before the room is loaded: an older Node.js stops there without a clear word.
if(parseInt(process.versions.node)<24)quit('需要 Node.js 24 或更新的版本，这台电脑上是 '+process.version+'。请到 https://nodejs.org/ 下载，装好以后再试一次。\n'+
 'This needs Node.js 24 or newer, and this computer has '+process.version+'. Please get it from https://nodejs.org/ and try again.')
const {cause,tell}=await import('./words.mjs'),{languages,speaker}=await import('./public/lang.js'),config=await import('./room.config.mjs')
const lang=process.argv[2]||config.language||'zh'
if(!Object.hasOwn(languages,lang))quit('node demo.mjs ['+Object.keys(languages).join('|')+']')
const look=speaker(lang==='zh'?null:(await import('./demo.'+lang+'.mjs')).default),tr=(parts,...values)=>look(parts,values).join('')
const {makeRoom}=await import('./server.mjs').catch(e=>quit(tell(lang,cause(e))))

const port=Number(process.env.DEMO_PORT||47810)
if(!Number.isInteger(port)||port<1024||port>65535)quit(tr`DEMO_PORT 要是 1024 到 65535 之间的整数。`)
const password='demo-only-password'
const minute=60_000,hour=60*minute,day=24*hour

const real=Date.now.bind(Date),start=real()
let clock=null
Date.now=()=>clock??real()
const at=(days,h,m=0)=>{const d=new Date(start-days*day);d.setHours(h,m,0,0);clock=Math.min(d.getTime(),start-2*minute)}
const later=(n=1)=>{clock=Math.min(clock+n*minute,start-minute)}
const date=n=>{const d=new Date(start+n*day);return [d.getFullYear(),d.getMonth()+1,d.getDate()].map(v=>String(v).padStart(2,'0')).join('-')}

// The room opened a week ago. Cookies ignore ports, so the trial keeps its own name beside a real room.
at(6,9)
const room=makeRoom({owner:tr`林舟`,starter:true,cookie:'room-demo',lang})
const origin=await room.start(port).catch(e=>quit(e.code==='EADDRINUSE'?tr`端口 ${port} 已经被占用，可能是演示已经开着。先关掉那个窗口，或者用环境变量 DEMO_PORT 换一个端口。`:tr`演示没能启动。${tell(lang,cause(e))}`))

function person(){
 let cookie
 const p=async(path,body)=>{
  const bytes=Buffer.isBuffer(body)
  const r=await fetch(origin+'/api/'+path,{method:body===undefined?'GET':'POST',
   headers:{origin,'x-room':'1','content-type':bytes?'application/octet-stream':'application/json',...(cookie?{cookie}:{})},
   body:bytes?body:JSON.stringify(body)})
  if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0]
  const data=await r.json()
  if(!r.ok)throw Error(path+' '+r.status+' '+data.error)
  return data
 }
 // Sits at the desk, as an open page would.
 p.stay=async()=>{for await(const _ of (await fetch(origin+'/api/events',{headers:{cookie}})).body);}
 return p
}
const seat=token=>async(path,body)=>{
 const r=await fetch(origin+'/api/'+path,{method:body===undefined?'GET':'POST',
  headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)})
 const data=await r.json()
 if(!r.ok)throw Error(path+' '+r.status+' '+data.error)
 return data
}

at(6,9,5)
const lin=person()
lin.id='owner'
await lin('bootstrap',{code:room.boot()})
const join=async name=>{
 const p=person()
 await p('join',{name,password,code:(await lin('invite',{})).code})
 p.id=(await p('state')).me
 return p
}
const zhou=await join(tr`周棠`),kai=await join('Kai'),shen=await join(tr`沈予`)
await lin('me',{title:tr`项目负责人`,emoji:'🎯',status:tr`这周主攻市集报名`})
await zhou('me',{title:tr`场地与活动`});await kai('me',{title:tr`网站与数据`})
await shen('me',{title:tr`文案与设计`,emoji:'📝',status:tr`写活动推文，下午回消息`})
const codex=seat((await lin('bot',{id:'codex'})).token),claude=seat((await lin('bot',{id:'claude'})).token)
const blue=await zhou('bot',{name:tr`小蓝`,provider:'gemini'}),blueSeat=seat(blue.token)

// Switching models can be tried as well. These names are made up, a real client
// brings the list of its own plan.
const levels=['low','medium','high','xhigh','max'],offers={
 Codex:{own:{model:'gpt-demo-deep',effort:'medium'},list:[
  {id:'gpt-demo-deep',name:tr`GPT-深度`,about:tr`能力最强，适合难题`,efforts:[...levels,'ultra'],effort:'medium'},
  {id:'gpt-demo-daily',name:tr`GPT-日常`,about:tr`快，适合日常问答`,efforts:[...levels,'ultra'],effort:'low'},
  {id:'gpt-demo-light',name:tr`GPT-轻量`,about:tr`最省，适合简单的事`,efforts:levels,effort:'medium'}]},
 Claude:{own:{model:'sonnet'},list:[
  {id:'sonnet',name:'Sonnet',about:'日常问答和小任务，又快又省',efforts:levels},
  {id:'opus',name:'Opus',about:'更难、步骤更多的问题，用量也更大',efforts:levels},
  {id:'haiku',name:'Haiku',about:'最快，适合简单的问题',efforts:levels}]},
 [tr`小蓝`]:{own:{model:'gemini-demo'},list:[{id:'gemini-demo',name:'gemini-demo'},{id:'gemini-demo-lite',name:'gemini-demo-lite'}]}}
await Promise.all([[codex,'Codex'],[claude,'Claude'],[blueSeat,tr`小蓝`]].map(([bot,name])=>bot('worker',{action:'models',...offers[name]})))

const say=async(who,text,more={})=>{later(2);return (await who('messages',{channel:'general',text,...more})).message}
const jobOf=async(who,source)=>(await who('state')).jobs.find(j=>j.source===source)
const answer=async(bot,owner,source,text,model,approve=true)=>{
 const j=await jobOf(owner,source)
 later(1);await bot('worker',{action:'start',id:j.id,version:j.version})
 later(1);await bot('worker',{action:'draft',id:j.id,version:j.version,text,model})
 if(!approve)return null
 later(1);return owner('reviews',{action:'approve',id:j.id,version:j.version,text})
}

// A week of finished work, one book each in the piles on the first page.
let slot=0
const did=async(days,who,channel,...titles)=>{for(const title of titles){at(days,10+slot%5,slot++*13%60);const t=await who('tasks',{channel,title,assignee:who.id});later(20);await who('tasks',{id:t.id,status:'done'})}}
await did(6,kai,'progress',tr`搭好报名页面`);await did(6,zhou,'progress',tr`定下三处场地备选`)
await did(5,kai,'progress',tr`上线长表单`,tr`导出第一批报名`);await did(5,shen,'library',tr`收集三十张往期照片`)
await did(4,zhou,'progress',tr`谈妥场地和时间`);await did(4,shen,'library',tr`写活动推文初稿`)
await did(3,zhou,'progress',tr`排出摊位平面图`,tr`整理摊主常见问题`);await did(3,kai,'progress',tr`把报名数据接到表格`);await did(3,shen,'library',tr`换成新版海报模板`)
await did(2,lin,'general',tr`约好周五筹备会`)

// Then a normal conversation with replies, reactions and a file. The numbers
// belong together: 500 people saw each form, the three sources add up to them.
at(2,17,5)
await say(zhou,tr`大家下午好，这周的目标是把报名表定下来，周五前出一版对比。`)
const plan=await say(lin,tr`先对齐三件事\n\n1. 两版报名表怎么分给大家\n2. 除了完成率，要不要看填写时间\n3. 谁来整理结果`)
await kai('react',{id:plan.id,emoji:'👍'});await zhou('react',{id:plan.id,emoji:'👍'});await shen('react',{id:plan.id,emoji:'👀'})
await say(kai,tr`我建议同一天随机出，各一半，不然没法比。`,{reply:plan.id})
await say(shen,tr`填写时间加上吧，摊主一定会问要填多久。`,{reply:plan.id})
await lin('files?channel=general&name='+encodeURIComponent(tr`两版报名表对比.csv`),
 Buffer.from(tr`版本,打开人数,填完人数,完成率,平均用时秒\n长表单,500,287,57.4%,96\n短表单,500,318,63.6%,41\n`))

at(1,10,12)
const ask=await say(lin,tr`@Codex 帮我看一下，短表单比长表单多出的 6 个点，最可能来自哪里？给一个能验证的办法。`,{mentions:['codex']})
await answer(codex,lin,ask.id,tr`**可能的原因**\n\n- 扫海报进来的人站在路边填，题目少才填得完\n- 两版在线的日子要是对不上，来的人可能本来就不同\n\n**怎么验证**\n\n1. 按来源分成三组，分别看完成率\n2. 只算两版同时在线的日子\n\n表格里可以直接这样算\n\n\`\`\`\n=COUNTIFS(B:B,"海报",C:C,"短表单",F:F,"填完")/COUNTIFS(B:B,"海报",C:C,"短表单")\n\`\`\`\n\n如果多出来的主要在海报那组，第一条成立。`,'gpt-demo')
await say(kai,tr`这个分组很实用，我今天就跑。`)
await say(zhou,tr`注意 \`来源\` 要按第一次打开的算，别用最后一次。`)
const cross=await say(zhou,tr`@小蓝 帮我复核上面的分组办法有没有漏洞。`,{mentions:[blue.id]})
await answer(blueSeat,zhou,cross.id,tr`办法可行，需要补一个对照。海报那组的人数可能太少，建议同时写出每组人数和 95% 区间。`,'gemini-demo')

const t1=await lin('tasks',{channel:'progress',title:tr`按来源分组重算完成率`,assignee:kai.id,due:date(1),priority:3,
 detail:tr`- [x] 从报名表导出来源\n- [x] 海报扫码\n- [ ] 公众号、朋友转发\n- [ ] 补每组人数和 95% 区间\n\n沿用这周的名单，结果发到 #进展。`})
later(3);await kai('tasks',{id:t1.id,status:'doing',progress:tr`海报那组已经算完，剩余两组今晚出结果`})
const t2=await lin('tasks',{channel:'library',title:tr`确认往期照片的使用授权`,assignee:shen.id,due:date(-1),priority:2})
later(3);await zhou('tasks',{channel:'progress',title:tr`全部换成短表单，试跑三天`,assignee:zhou.id,due:date(4)})
await lin('tasks',{channel:'general',title:tr`确认周五筹备会的汇报顺序`,due:date(0),assignee:'owner'})
await kai('tasks',{channel:'progress',title:tr`把每天的报名汇总做成自动的`,priority:1})
later(4);const t5=await shen('tasks',{channel:'library',title:tr`统一海报和推文的配色`,assignee:shen.id})
await shen('tasks',{id:t5.id,status:'done',progress:tr`已按新版模板统一`})

const finding=await say(kai,tr`分组结果初步看，多出来的报名确实集中在**海报扫码**，朋友转发几乎没有差别。\n\n| 来源 | 长表单 | 短表单 | 差值 |\n|:--|--:|--:|--:|\n| 朋友转发 | 71.3% | 72.0% | +0.7 |\n| 公众号 | 58.0% | 62.0% | +4.0 |\n| 海报扫码 | 37.4% | 56.1% | **+18.7** |`,{channel:'progress'})
await zhou('react',{id:finding.id,emoji:'🎉'});await lin('react',{id:finding.id,emoji:'🎉'});await lin('saves',{id:finding.id,saved:true})
await lin('message',{id:finding.id,action:'pin'})
await say(shen,tr`那我在推文里加一句，写清楚一分钟就能报好名。`,{channel:'progress'})
await say(shen,tr`汇报时可能被问到「下雨怎么办」，我们要准备一个回答。`,{channel:'library'})
await say(zhou,tr`提一个新方向，能不能让来过的摊主带一位新摊主，摊位挨着？`,{channel:'ideas'})

// A picture with a caption and a poll.
const art=await shen('files?channel=library&quiet=1&name='+encodeURIComponent(tr`市集海报候选.webp`),fs.readFileSync(new URL('./docs/demo-poster'+(lang==='zh'?'':'.en')+'.webp',import.meta.url)))
await say(shen,tr`海报想用这张，会不会太花？`,{channel:'library',file:art.file?.id??art.id})
clock=start-3*hour
const poll=(await zhou('polls',{channel:'general',question:tr`周五筹备会几点开始？`,options:[tr`上午 10:00`,tr`下午 2:00`,tr`下午 4:00`],closes:real()+20*hour})).message
later(3);await zhou('polls',{id:poll.id,choices:[1]});await kai('polls',{id:poll.id,choices:[1]});await shen('polls',{id:poll.id,choices:[0]})

// Two AIs of different people check a number with each other. 周棠 lets 林舟
// reach 小蓝 directly, so its answer needs no further click.
clock=start-95*minute
await zhou('asks',{action:'rule',bot:blue.id,uid:'owner',mode:'auto',daily:5})
await zhou('asks',{action:'manners',bot:blue.id,publish:'direct'})
const doubt=await say(lin,tr`@Codex 海报那组一共只有 214 人，这个提升站得住吗？`,{mentions:['codex']})
await answer(codex,lin,doubt.id,tr`人数偏少，只看两个百分比不够。\n\n@小蓝 你手上有逐条记录，能不能重采样 1000 次，看看区间是不是还在 0 以上？\n\n- [ ] @Kai 在对比表里补一列每组人数`,'gpt-demo')
const passed=(await jobOf(lin,doubt.id)).result
await answer(blueSeat,zhou,passed,tr`重采样 1000 次后，海报那组的差值是 +18.7 个点，95% 区间 [4.7, 31.8]，没有跨过 0。\n\n公众号那组的区间跨过了 0，写结论时先不要算进去。`,'gemini-demo',false)
await say(kai,tr`收到，每组人数今晚补上。`,{reply:passed})

// Today, one live meeting and one draft that waits for a human.
clock=start-52*minute
const meet=await lin('meetings',{action:'create',parent:'general',kind:'rehearsal',title:tr`周五汇报演练`,topic:tr`模拟场地方每次只问一题，重点练人流、安全和下雨的安排。`})
await say(shen,tr`我负责整理三个最可能被追问的问题。`,{channel:meet.channel})
clock=start-31*minute
await say(shen,tr`筹备会我想先讲结论再讲过程，大家觉得呢？`)
const last=await say(kai,tr`@林舟 同意，结论先行。另外海报那组的 95% 区间已经算好了，晚点发文件。`,{mentions:['owner']})
await lin('react',{id:last.id,emoji:'✅'})
const pending=await say(lin,tr`@Claude 把今天的讨论整理成三句话的进展更新。`,{mentions:['claude'],work:tr`把今天的讨论整理成三句话的进展更新`})
await answer(claude,lin,pending.id,tr`1. 短表单多出来的报名，主要来自扫海报的人。\n2. 筹备会的顺序改为结论先行。\n3. 对比表还要补上每组人数和区间。`,'claude-demo',false)
await lin('read',{all:true})
clock=start-16*minute
await say(kai,tr`@Claude 帮我把这张对比表写成两句结论，我贴进筹备会的文档里。`,{channel:'progress',mentions:['claude']})
// 林舟 talks with the own AIs in private: three models side by side, then a
// piece of work they share. 周棠 would like to ask Codex something.
const alone=async(who,body)=>{later(2);return who('own',{action:'say',...body})}
const quietly=async(bot,texts)=>{
 for(const j of (await bot('worker')).jobs.filter(j=>j.channel==='own')){
  later(1);await bot('worker',{action:'start',id:j.id,version:j.version})
  later(1);await bot('worker',{action:'draft',id:j.id,version:j.version,text:texts[j.kind==='part'?j.task.title:j.you.name],model:''})
 }
}
const strong={bot:'codex',model:'gpt-demo-deep',effort:'medium'},quick={bot:'codex',model:'gpt-demo-daily',effort:'low'},cheap={bot:'codex',model:'gpt-demo-light',effort:'low'},deep={bot:'claude',model:'opus',effort:'high'}
at(1,16,20)
const weigh=await alone(lin,{text:tr`报名表要不要按来源分成不同的版本？各说一个最推荐的做法，讲清代价。`,to:[strong,quick,deep]})
await quietly(codex,{[tr`GPT-深度`]:tr`**只分两种。扫海报的用短表单，其他来源用长表单。**\n\n分组结果已经说明，差别集中在扫海报的人身上。分两种就能拿到大部分好处，又不用每个渠道各养一份。\n\n- 海报：只问姓名、电话、想摆什么\n- 公众号和朋友转发：保留原来的 9 题\n\n代价是有两张表要合并，摊位偏好得再打电话问。`,
 [tr`GPT-日常`]:tr`先别分，全部换成短表单就好。\n\n周五要汇报，一张表最容易讲清楚，也不会有人填错。分版本写进“以后再做”。`})
await quietly(claude,{Opus:tr`**可以分，但先确认省掉的题目不会在后面补回来。**\n\n1. 全部换成短表单，跑三天当作基准\n2. 数一数有多少人要打电话补问\n3. 补问不到一成，就一直用短表单\n\n代价是多等三天。好处是场地方问“信息齐不齐”时，有一个拿得出来的数字。`})
later(3);await lin('own',{action:'round',talk:weigh.talk,to:[strong,quick,deep]})
await quietly(codex,{[tr`GPT-深度`]:tr`同意 Opus，先全部换成短表单跑三天。分版本可以放在第二步，报名页不用改，随时能加。`,[tr`GPT-日常`]:tr`那就两步：今晚全部换成短表单，三天后看结果决定要不要分。`})
await quietly(claude,{Opus:tr`可以。补一点：要不要分，标准现在就定好，不要看完结果再挪。`})
clock=start-2*hour
const talk=await alone(lin,{text:tr`帮我准备周五筹备会的汇报，结论、做法、可能被追问的问题各一页。`,to:[strong,deep,cheap],work:tr`准备周五筹备会的汇报`,split:true})
await quietly(codex,{[tr`GPT-深度`]:tr`分成三份，互不重叠，做完由我合成一份。\n\n- [ ] @GPT-深度 写结论页\n  三句话加一张对比表，数字以 #进展 为准。\n- [ ] @Opus 写做法页\n  讲清两版表单是怎么比的，两分钟能讲完。\n- [ ] @GPT-轻量 列出可能被追问的问题\n  每个问题配一句回答。`})
await quietly(codex,{[tr`写结论页`]:tr`1. 短表单的完成率比长表单高 6.2 个点\n2. 多出来的主要是扫海报的人，朋友转发几乎没有差别\n3. 海报那组的 95% 区间是 [4.7, 31.8]，没有跨过 0`,
 [tr`列出可能被追问的问题`]:tr`1. **为什么不继续用长表单？** 平均要填 96 秒，扫海报的人大多填不完。\n2. **两版公平吗？** 同一天随机出，各 500 人。\n3. **海报那组人够吗？** 214 人，重采样 1000 次后区间没有跨过 0。`})
await quietly(claude,{[tr`写做法页`]:tr`两版报名表同一天上线，打开的人随机看到其中一版，各 500 人。\n\n再按来源分成三组，每组单独看完成率和人数。`})
await quietly(codex,{[tr`GPT-深度`]:tr`### 第一页　结论\n\n短表单的完成率比长表单高 6.2 个点。多出来的主要是扫海报的人，95% 区间是 [4.7, 31.8]。\n\n### 第二页　做法\n\n两版同一天随机出，各 500 人。按来源分三组，每组单独看完成率。\n\n### 第三页　可能的追问\n\n| 问题 | 一句话回答 |\n|:--|:--|\n| 为什么不继续用长表单？ | 要填 96 秒，扫海报的人大多填不完 |\n| 两版公平吗？ | 同一天随机出，各一半 |\n| 海报那组人够吗？ | 214 人，重采样后仍然成立 |\n\n讲的时候先放第一页，大约五分钟。`})
const said=async id=>(await lin('own?talk='+id)).posts.map(p=>p.id)
await lin('own',{action:'seen',talk:weigh.talk,post:(await said(weigh.talk)).at(-1)});await lin('own',{action:'seen',talk:talk.talk,post:(await said(talk.talk)).at(-2)})
const chat=await alone(lin,{seat:blue.id,text:tr`重采样是整体抽，还是分组以后各抽各的？`})
await quietly(blueSeat,{[tr`小蓝`]:tr`分组以后各抽各的，每组抽回原来的人数。要重做一遍的话，随机种子是 42。`})
await lin('own',{action:'seen',talk:chat.talk,post:(await said(chat.talk)).at(-1)})
clock=start-12*minute
await alone(zhou,{seat:'codex',text:tr`长表单和短表单里，摊主类型那一题的选项一样吗？我想和场地方的分类对上。`})
clock=start-9*minute
await say(zhou,tr`下午 2 点我可以订会议室，@林舟 你看行不行？`,{mentions:['owner']})
clock=start-4*minute
await say(kai,tr`顺手把朋友转发那组也重算了一遍，数字没变。`,{channel:'progress'})
clock=null
await lin('password',{password})
await lin('logout',{})
for(const p of [zhou,kai])p.stay().catch(()=>{})

// Sample seats answer with fixed text, so the whole review step can be tried
// without a key, a subscription or a network call.
const canned=(name,job)=>{
 if(job.mode==='plan')return tr`建议分成两个子频道，各由一位成员的 AI 起草。确认后才会建立频道和任务。`
 // Named together with another AI, it turns to that colleague once.
 const next=(job.colleagues||[]).find(c=>c.ai&&job.text.indexOf('@'+c.name)>job.text.indexOf('@'+name)),again=job.context?.some(c=>c.author.endsWith(' · AI'))
 const use=job.use&&offers[name].list.find(m=>m.id===job.use.model)
 return (use?tr`这是演示席位 ${name} 的示例回复，没有调用任何模型。你选的是 ${use.name}，接入真的 AI 后就由它来写。`:tr`这是演示席位 ${name} 的示例回复，没有调用任何模型。`)+'\n\n'+
  (job.task?tr`**任务**：${job.task.title}`:'> '+job.text.replace(/\s+/g,' ').slice(0,160))+'\n\n'+
  (next&&!again?tr`我先说一点看法。@${next.name} 你来挑挑漏洞。`:tr`接入自己的 AI 后，这里会是它写的草稿。你可以修改、退回，或者确认发布。`)
}
// In a private room every model has its own voice, and they pass work around.
const spoken=j=>{
 const me=j.you.name,ask=j.text.replace(/\s+/g,' ').slice(0,80),sample=tr`这是示例回答，没有调用任何模型。`
 if(j.room==='guest')return sample+'\n\n> '+ask+'\n\n'+tr`接入真的 AI 后，${me} 会在这里回答工作上的问题。要它动手做事，得由它的主管来派。`
 if(j.kind==='split')return tr`分成几份，做完由我合成一份。`+'\n\n'+[{name:me},...j.team.filter(c=>c.name!==me)].slice(0,4).map((c,i)=>'- [ ] @'+c.name+' '+[tr`定好框架和要点`,tr`收集需要的材料`,tr`写出初稿`,tr`检查漏洞和错误`][i]+'\n  '+tr`只做这一部分，写完就交。`).join('\n')
 if(j.kind==='part')return tr`“${j.task.title}”做好了。${sample}`
 if(j.kind==='merge')return '**'+j.task.title+'**\n\n'+j.pieces.map(p=>tr`- ${p.title}，由 ${p.author} 完成`).join('\n')+'\n\n'+tr`${sample}接入真的 AI 后，这里是合成好的成品。`
 if(j.kind==='round')return tr`看过大家的回答，我保留原来的结论，补充一点依据。${sample}`
 if(j.kind==='call')return tr`我补充一点，刚才漏掉了反面的情况。${sample}`
 const more=/讨论|商量|互相|一起|discuss|together|each other|talk it over/i.test(j.text)&&j.team?.find(c=>c.name>me),long=[...me].reduce((n,c)=>n+c.charCodeAt(0),0)%3
 return sample+'\n\n> '+ask+'\n\n'+[tr`接入真的 AI 后，选中的模型会各答一份，可以并排比较。`,tr`先给结论，再讲理由：\n\n1. 每个模型用它自己的额度\n2. 点底部的模型名，可以增减模型和调思考深度\n3. 写 @名字，就只问其中一个`,tr`**这里会是 ${me} 写的内容。**\n\n- 回答可以复制，也可以发到讨论\n- 觉得不好，可以换个模型重答\n- 想听它们互相挑毛病，点“互相看看”`][long]+(more?'\n\n'+tr`@${more.name} 你怎么看？`:'')
}
const seats=[['Codex',codex,'codex'],['Claude',claude,'claude'],[tr`小蓝`,blueSeat,blue.id]]
const busy=new Set()
async function serve([name,bot,id]){
 await bot('worker',{action:'heartbeat',model:tr`演示席位`})
 for(const j of (await bot('worker')).jobs){
  if(busy.has(j.id))continue
  busy.add(j.id)
  await bot('worker',{action:'start',id:j.id,version:j.version})
  setTimeout(()=>bot('worker',{action:'draft',id:j.id,version:j.version,text:j.channel==='own'?spoken(j):canned(name,j),model:'',
   ...(j.mode==='plan'?{plan:[[tr`资料整理`,tr`整理已有结论和待补数据`],[tr`汇报提纲`,tr`起草三页汇报提纲`]].map(([n,title])=>({name:n,title,bot:id,reviewer:j.people.find(p=>p.id===id).owner}))}:{})}).catch(()=>{}).finally(()=>busy.delete(j.id)),j.channel==='own'?1500+(j.you.name.length*577+j.id*311)%3800:2600)
 }
}
const round=()=>Promise.all(seats.map(s=>serve(s).catch(()=>{})))
await round();const loop=setInterval(round,2500)

const link=origin+'/#owner='+room.boot()
console.log(tr`${tell(lang,config.name)} 演示已启动，数据只在内存里，关闭窗口即清空。`)
console.log(link)
console.log(tr`也可以用示例成员登录 林舟（群主）、周棠、Kai、沈予，口令都是 ${password}`)
if(lang==='zh')console.log('In English: node demo.mjs en')
// A fresh one-time owner link every minute, so a reload never needs a restart.
if(process.env.DEMO_LINKS==='1')setInterval(()=>console.log(origin+'/#owner='+room.boot()),60_000)
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>{clearInterval(loop);room.close();process.exit(0)})
