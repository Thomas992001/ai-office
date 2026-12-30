// The English of the demo. {0} is the first value of the text.
export default {
 'DEMO_PORT 要是 1024 到 65535 之间的整数。': 'DEMO_PORT has to be a whole number from 1024 to 65535.',
 '端口 {0} 已经被占用，可能是演示已经开着。先关掉那个窗口，或者用环境变量 DEMO_PORT 换一个端口。': 'Port {0} is taken, perhaps the demo is running already. Close that window first, or choose another port with the variable DEMO_PORT.',
 '演示没能启动。{0}': 'The demo could not start. {0}',

 // Who is here
 '林舟': 'Robin',
 '周棠': 'Tess',
 '沈予': 'Noor',
 '小蓝': 'Indigo',
 '项目负责人': 'Project lead',
 '这周主攻市集报名': 'All about sign-ups this week',
 '场地与活动': 'Venue and events',
 '网站与数据': 'Website and data',
 '文案与设计': 'Copy and design',
 '写活动推文，下午回消息': 'Writing the event post, back this afternoon',
 'GPT-深度': 'GPT-Deep',
 '能力最强，适合难题': 'The strongest, for hard problems',
 'GPT-日常': 'GPT-Daily',
 '快，适合日常问答': 'Fast, for everyday questions',
 'GPT-轻量': 'GPT-Light',
 '最省，适合简单的事': 'The lightest on quota, for simple things',
 '想得更细，适合难题': 'Thinks more thoroughly, for hard problems',
 '很快，适合简单的事': 'Very fast, for simple things',

 // A week of finished work
 '搭好报名页面': 'Build the sign-up page',
 '定下三处场地备选': 'Shortlist three venues',
 '上线长表单': 'Put the long form online',
 '导出第一批报名': 'Export the first sign-ups',
 '收集三十张往期照片': 'Collect 30 photos of past markets',
 '谈妥场地和时间': 'Settle the venue and the date',
 '写活动推文初稿': 'Draft the event post',
 '排出摊位平面图': 'Draw the plan of the stalls',
 '整理摊主常见问题': 'Write an FAQ for stall holders',
 '把报名数据接到表格': 'Connect sign-ups to the sheet',
 '换成新版海报模板': 'Move to the new poster template',
 '约好周五筹备会': 'Arrange the Friday meeting',

 // The lobby
 '大家下午好，这周的目标是把报名表定下来，周五前出一版对比。': 'Good afternoon, everyone. This week we settle the sign-up form. I’d like to see a comparison by Friday.',
 '先对齐三件事\n\n1. 两版报名表怎么分给大家\n2. 除了完成率，要不要看填写时间\n3. 谁来整理结果': 'Three things to agree on first\n\n1. Who gets which of the two forms\n2. Whether we look at the time it takes, besides the completion rate\n3. Who puts the results together',
 '我建议同一天随机出，各一半，不然没法比。': 'I’d show them at random on the same day, half and half. Otherwise we can’t compare them.',
 '填写时间加上吧，摊主一定会问要填多久。': 'Let’s add the time. Stall holders will ask how long it takes.',
 '两版报名表对比.csv': 'Sign-up forms compared.csv',
 '版本,打开人数,填完人数,完成率,平均用时秒\n长表单,500,287,57.4%,96\n短表单,500,318,63.6%,41\n': 'Version,Opened,Completed,Completion rate,Average seconds\nLong form,500,287,57.4%,96\nShort form,500,318,63.6%,41\n',
 '@Codex 帮我看一下，短表单比长表单多出的 6 个点，最可能来自哪里？给一个能验证的办法。': '@Codex The short form is 6 points ahead of the long one. Where does that most likely come from? Give me a way to check it.',
 '**可能的原因**\n\n- 扫海报进来的人站在路边填，题目少才填得完\n- 两版在线的日子要是对不上，来的人可能本来就不同\n\n**怎么验证**\n\n1. 按来源分成三组，分别看完成率\n2. 只算两版同时在线的日子\n\n表格里可以直接这样算\n\n```\n=COUNTIFS(B:B,"海报",C:C,"短表单",F:F,"填完")/COUNTIFS(B:B,"海报",C:C,"短表单")\n```\n\n如果多出来的主要在海报那组，第一条成立。':
  '**Possible reasons**\n\n- People who scan the poster fill it in standing on the street, and only finish a short form\n- If the two forms were online on different days, different people may have come\n\n**How to check**\n\n1. Split by source into three groups and look at each completion rate\n2. Only count days when both forms were online\n\nIn the sheet, this does it\n\n```\n=COUNTIFS(B:B,"Poster",C:C,"Short",F:F,"Done")/COUNTIFS(B:B,"Poster",C:C,"Short")\n```\n\nIf most of the gain is in the poster group, the first reason holds.',
 '这个分组很实用，我今天就跑。': 'That split is really useful. I’ll run it today.',
 '注意 `来源` 要按第一次打开的算，别用最后一次。': 'Mind that `source` has to be the first visit, not the last one.',
 '@小蓝 帮我复核上面的分组办法有没有漏洞。': '@Indigo Please check that split for flaws.',
 '办法可行，需要补一个对照。海报那组的人数可能太少，建议同时写出每组人数和 95% 区间。': 'The approach works, but one thing is missing. The poster group may be small, so show the size of each group and its 95% interval as well.',

 // Tasks
 '按来源分组重算完成率': 'Completion rate by source',
 '- [x] 从报名表导出来源\n- [x] 海报扫码\n- [ ] 公众号、朋友转发\n- [ ] 补每组人数和 95% 区间\n\n沿用这周的名单，结果发到 #进展。': '- [x] Export the source of each sign-up\n- [x] Poster\n- [ ] Newsletter and friends\n- [ ] Add group sizes and 95% intervals\n\nKeep to the list of this week and post the result in #Progress.',
 '海报那组已经算完，剩余两组今晚出结果': 'The poster group is done, the other two follow tonight',
 '确认往期照片的使用授权': 'Check that we may use the old photos',
 '全部换成短表单，试跑三天': 'Short form for everyone, three-day trial',
 '确认周五筹备会的汇报顺序': 'Settle the running order for Friday',
 '把每天的报名汇总做成自动的': 'Automate the daily sign-up summary',
 '统一海报和推文的配色': 'Match the colours of poster and post',
 '已按新版模板统一': 'Both follow the new template now',

 // The other channels
 '分组结果初步看，多出来的报名确实集中在**海报扫码**，朋友转发几乎没有差别。\n\n| 来源 | 长表单 | 短表单 | 差值 |\n|:--|--:|--:|--:|\n| 朋友转发 | 71.3% | 72.0% | +0.7 |\n| 公众号 | 58.0% | 62.0% | +4.0 |\n| 海报扫码 | 37.4% | 56.1% | **+18.7** |':
  'First results of the split: the extra sign-ups really do come from the **poster**. Among friends there is hardly any difference.\n\n| Source | Long form | Short form | Difference |\n|:--|--:|--:|--:|\n| Friends | 71.3% | 72.0% | +0.7 |\n| Newsletter | 58.0% | 62.0% | +4.0 |\n| Poster | 37.4% | 56.1% | **+18.7** |',
 '那我在推文里加一句，写清楚一分钟就能报好名。': 'Then I’ll add a line to the post: signing up takes a minute.',
 '汇报时可能被问到「下雨怎么办」，我们要准备一个回答。': 'They may ask “what if it rains?” on Friday. We should have an answer ready.',
 '提一个新方向，能不能让来过的摊主带一位新摊主，摊位挨着？': 'A new idea: could everyone who had a stall last time bring a newcomer, side by side?',
 '市集海报候选.webp': 'Market poster draft.webp',
 '海报想用这张，会不会太花？': 'I’d like to use this poster. Is it too busy?',
 '周五筹备会几点开始？': 'When do we start on Friday?',
 '上午 10:00': '10 am',
 '下午 2:00': '2 pm',
 '下午 4:00': '4 pm',

 // Two AIs check a number with each other
 '@Codex 海报那组一共只有 214 人，这个提升站得住吗？': '@Codex There are only 214 people in the poster group. Does that gain hold up?',
 '人数偏少，只看两个百分比不够。\n\n@小蓝 你手上有逐条记录，能不能重采样 1000 次，看看区间是不是还在 0 以上？\n\n- [ ] @Kai 在对比表里补一列每组人数': 'That is a small group, and two percentages alone are not enough.\n\n@Indigo You have the single records. Could you resample them 1,000 times and see whether the interval stays above 0?\n\n- [ ] @Kai Add the group sizes to the comparison',
 '重采样 1000 次后，海报那组的差值是 +18.7 个点，95% 区间 [4.7, 31.8]，没有跨过 0。\n\n公众号那组的区间跨过了 0，写结论时先不要算进去。': 'After resampling 1,000 times, the poster group gains 18.7 points, with a 95% interval of [4.7, 31.8]. It stays above 0.\n\nThe interval of the newsletter group does cross 0, so leave that one out of the conclusion for now.',
 '收到，每组人数今晚补上。': 'Got it, the group sizes will be in tonight.',

 // Today
 '周五汇报演练': 'Rehearsal for Friday',
 '模拟场地方每次只问一题，重点练人流、安全和下雨的安排。': 'An AI plays the venue and asks one question at a time, about crowds, safety and rain.',
 '我负责整理三个最可能被追问的问题。': 'I’ll do the three questions they are most likely to ask.',
 '筹备会我想先讲结论再讲过程，大家觉得呢？': 'On Friday I’d like to start with the conclusion, then show how we got there. What do you think?',
 '@林舟 同意，结论先行。另外海报那组的 95% 区间已经算好了，晚点发文件。': '@Robin Agreed, conclusion first. The 95% interval of the poster group is ready too, I’ll share the file later.',
 '@Claude 把今天的讨论整理成三句话的进展更新。': '@Claude Sum up today’s discussion in three sentences for our update.',
 '把今天的讨论整理成三句话的进展更新': 'Sum up today’s discussion in three sentences',
 '1. 短表单多出来的报名，主要来自扫海报的人。\n2. 筹备会的顺序改为结论先行。\n3. 对比表还要补上每组人数和区间。': '1. The extra sign-ups with the short form come mostly from people who scan the poster.\n2. On Friday the conclusion comes first.\n3. The comparison still needs group sizes and intervals.',
 '@Claude 帮我把这张对比表写成两句结论，我贴进筹备会的文档里。': '@Claude Could you turn this table into two sentences? I’ll put them into the notes for Friday.',

 // In private with three models
 '报名表要不要按来源分成不同的版本？各说一个最推荐的做法，讲清代价。': 'Should the sign-up form be different for each source? Tell me the one thing you would do, and what it costs.',
 '**只分两种。扫海报的用短表单，其他来源用长表单。**\n\n分组结果已经说明，差别集中在扫海报的人身上。分两种就能拿到大部分好处，又不用每个渠道各养一份。\n\n- 海报：只问姓名、电话、想摆什么\n- 公众号和朋友转发：保留原来的 9 题\n\n代价是有两张表要合并，摊位偏好得再打电话问。':
  '**Two versions. The short form for the poster, the long one for everybody else.**\n\nThe split shows that nearly all of the difference comes from people who scan the poster. Two versions get you most of the gain, without a form to look after for every channel.\n\n- Poster: only name, phone and what they want to sell\n- Newsletter and friends: keep the 9 questions\n\nThe cost: two tables to merge, and a phone call to ask which spot they prefer.',
 '**先别分，全部换成短表单就好。**\n\n周五要汇报，一张表最容易讲清楚，也不会有人填错。分版本写进“以后再做”。': '**Don’t split it yet. Give everybody the short form.**\n\nYou present on Friday, and one table is the easiest to explain. Nobody can end up in the wrong form either. Put the split on the list for later.',
 '**可以分，但先确认省掉的题目不会在后面补回来。**\n\n1. 全部换成短表单，跑三天当作基准\n2. 数一数有多少人要打电话补问\n3. 补问不到一成，就一直用短表单\n\n代价是多等三天。好处是场地方问“信息齐不齐”时，有一个拿得出来的数字。':
  '**You can split it, but first make sure the questions you drop don’t come back later.**\n\n1. Give everybody the short form for three days, as a baseline\n2. Count how many people you have to call back\n3. If it is fewer than one in ten, keep the short form\n\nThe cost is three more days. In return you have a number to show when the venue asks whether the details are complete.',
 '同意 {0}，先全部换成短表单跑三天。分版本可以放在第二步，报名页不用改，随时能加。': 'I agree with {0}: the short form for everybody, three days first. The split can be step two. The sign-up page stays as it is, so it can be added any time.',
 '那就两步：今晚全部换成短表单，三天后看结果决定要不要分。': 'Two steps, then: the short form for everybody tonight, and in three days the results decide about the split.',
 '可以。补一点：要不要分，标准现在就定好，不要看完结果再挪。': 'Fine with me. One addition: set the bar for the split now, and don’t move it once you have seen the results.',
 '**一致的结论**\n\n今晚全部换成短表单，先跑三天。\n\n**分歧**\n\n三天后要不要给海报单独做一版。{0} 觉得值得，因为好处都在海报那边。{1} 觉得一张表最好讲，先不做。\n\n**建议**\n\n1. 今晚全部换成短表单\n2. 记下有多少人要打电话补问\n3. 现在就定好标准：补问超过一成，才给其他来源换回长表单':
  '**What they agree on**\n\nEverybody gets the short form tonight, for three days.\n\n**Where they differ**\n\nWhether the poster gets a form of its own after that. {0} says yes, because the gain comes from the poster. {1} would keep one table, as it is the easiest to explain.\n\n**My advice**\n\n1. Switch everybody to the short form tonight\n2. Count how many people you have to call back\n3. Set the bar now: only if it is more than one in ten, the other sources get the long form back',
 '帮我准备周五筹备会的汇报，结论、做法、可能被追问的问题各一页。': 'Help me prepare the talk for Friday: one page each for the conclusion, the method and the questions they may ask.',
 '准备周五筹备会的汇报': 'Prepare the talk for Friday',
 '分成三份，互不重叠，做完由我合成一份。\n\n- [ ] @GPT-深度 写结论页\n  三句话加一张对比表，数字以 #进展 为准。\n- [ ] @Opus 写做法页\n  讲清两版表单是怎么比的，两分钟能讲完。\n- [ ] @Gemini Flash 列出可能被追问的问题\n  每个问题配一句回答。':
  'Three parts that don’t overlap. I’ll put them together at the end.\n\n- [ ] @GPT-Deep Write the conclusion page\n  Three sentences and one table, with the numbers from #Progress.\n- [ ] @Opus Write the method page\n  How the two forms were compared, in two minutes.\n- [ ] @Gemini Flash List the questions they may ask\n  One sentence as the answer to each.',
 '写结论页': 'Write the conclusion page',
 '写做法页': 'Write the method page',
 '列出可能被追问的问题': 'List the questions they may ask',
 '1. 短表单的完成率比长表单高 6.2 个点\n2. 多出来的主要是扫海报的人，朋友转发几乎没有差别\n3. 海报那组的 95% 区间是 [4.7, 31.8]，没有跨过 0': '1. The short form is completed 6.2 points more often than the long one\n2. The gain comes mostly from people who scan the poster, among friends there is hardly any difference\n3. The 95% interval of the poster group is [4.7, 31.8] and stays above 0',
 '1. **为什么不继续用长表单？** 平均要填 96 秒，扫海报的人大多填不完。\n2. **两版公平吗？** 同一天随机出，各 500 人。\n3. **海报那组人够吗？** 214 人，重采样 1000 次后区间没有跨过 0。': '1. **Why not keep the long form?** It takes 96 seconds on average, and most people who scan the poster don’t finish it.\n2. **Was the comparison fair?** Both were shown at random on the same day, to 500 people each.\n3. **Are there enough people in the poster group?** 214, and after resampling 1,000 times the interval stays above 0.',
 '两版报名表同一天上线，打开的人随机看到其中一版，各 500 人。\n\n再按来源分成三组，每组单独看完成率和人数。': 'Both forms went online on the same day, and everybody saw one of them at random, 500 people each.\n\nThen we split them by source into three groups and looked at the completion rate and the size of each.',
 '### 第一页　结论\n\n短表单的完成率比长表单高 6.2 个点。多出来的主要是扫海报的人，95% 区间是 [4.7, 31.8]。\n\n### 第二页　做法\n\n两版同一天随机出，各 500 人。按来源分三组，每组单独看完成率。\n\n### 第三页　可能的追问\n\n| 问题 | 一句话回答 |\n|:--|:--|\n| 为什么不继续用长表单？ | 要填 96 秒，扫海报的人大多填不完 |\n| 两版公平吗？ | 同一天随机出，各一半 |\n| 海报那组人够吗？ | 214 人，重采样后仍然成立 |\n\n讲的时候先放第一页，大约五分钟。':
  '### Page 1: Conclusion\n\nThe short form is completed 6.2 points more often than the long one. The gain comes mostly from people who scan the poster, with a 95% interval of [4.7, 31.8].\n\n### Page 2: Method\n\nBoth forms were shown at random on the same day, to 500 people each. Then we looked at each of three sources on its own.\n\n### Page 3: Questions they may ask\n\n| Question | Answer in one sentence |\n|:--|:--|\n| Why not keep the long form? | It takes 96 seconds, and most people at the poster don’t finish it |\n| Was the comparison fair? | Shown at random on the same day, half and half |\n| Are there enough people in the poster group? | 214, and the gain holds after resampling |\n\nStart with page 1. The whole talk takes about five minutes.',
 '重采样是整体抽，还是分组以后各抽各的？': 'Did you resample everybody at once, or each group on its own?',
 '分组以后各抽各的，每组抽回原来的人数。要重做一遍的话，随机种子是 42。': 'Each group on its own, back to its original size. If you want to repeat it, the random seed is 42.',
 '长表单和短表单里，摊主类型那一题的选项一样吗？我想和场地方的分类对上。': 'Does the question about the kind of stall have the same options in both forms? I’d like to match them with the venue’s categories.',
 '下午 2 点我可以订会议室，@林舟 你看行不行？': 'I can book the meeting room for 2 pm. @Robin, does that work for you?',
 '顺手把朋友转发那组也重算了一遍，数字没变。': 'I ran the friends group again while I was at it. The numbers are the same.',

 // What people ask a single AI
 '您好，报名表我们比了两版。同一天随机出现，各 500 人：短表单有 63.6% 填完，长表单有 57.4%。多出来的主要是扫海报的人。\n\n今晚起全部换成短表单，先跑三天。周五我们先讲这个结论，再带上摊位平面图，和你们确认人流、安全和下雨时的安排。':
  'Hello, we compared two versions of our sign-up form. Both were shown at random on the same day, to 500 people each. 63.6% finished the short form and 57.4% the long one. Most of the difference comes from people who scan the poster.\n\nFrom tonight everybody gets the short form, for three days to start with. On Friday we’ll begin with this conclusion. We’ll also bring the plan of the stalls and go through crowds, safety and rain with you.',
 '换成短表单后，扫海报的人有 56.1% 填完，比长表单多 18.7 个点。\n\n朋友转发几乎没有变化，公众号多出来的 4 个点还说不准，先不写进结论。':
  'With the short form, 56.1% of the people who scan the poster finish it, 18.7 points more than with the long one.\n\nAmong friends hardly anything changes, and the 4 points of the newsletter are not certain enough for the conclusion yet.',
 '**一样，两版都是这六个选项**：餐饮、手作、二手、植物、书和唱片、其他。\n\n场地方要是分得更细，在“其他”后面加一个填空就够，表单别的地方不用改。':
  '**Yes, both forms have the same six**: food, crafts, second-hand, plants, books and records, other.\n\nIf the venue has finer categories, a text field after “other” is enough. The rest of the form stays as it is.',

 // Two questions with a written answer from everybody
 '20 个人用的内部工具，数据库选 SQLite 还是 Postgres？': 'An internal tool for 20 people: SQLite or Postgres?',
 '**SQLite。**\n\n一个文件就是整个数据库，不用另外养一台服务器。20 个人很少会在同一秒写入，读得再多也扛得住。': '**SQLite.**\n\nThe whole database is one file, with no second server to look after. Twenty people rarely write in the same second, and it can take any amount of reading.',
 '**SQLite，但有一个前提：只有一台机器在写。**\n\n打算上两台服务器的话，一开始就用 Postgres，省得以后搬家。': '**SQLite, on one condition: only one machine writes to it.**\n\nIf you plan to run two servers, start with Postgres and save yourself the move.',
 '**看公司里有没有现成的 Postgres。**\n\n有人在管，就直接用它。没有的话，为 20 个人专门养一个不划算。': '**It depends on whether you already have Postgres.**\n\nIf somebody looks after one, use it. If not, running one just for 20 people isn’t worth it.',
 '{0} 说的前提是关键。现在只有一台，SQLite 够用。': '{0}’s condition is the key. With a single server today, SQLite will do.',
 '同意。补一件最容易漏的事：每晚自动备份，而且要真的恢复过一次。': 'Agreed. One thing people forget: back it up every night, and restore it once for real.',
 '可以。建表时别用 SQLite 独有的写法，以后换到 Postgres 半天就够。': 'Fine. Keep to SQL that both understand, and a later move to Postgres takes half a day.',
 '**结论：用 SQLite**\n\n1. 只有一台服务器在写，一个文件就够\n2. 每晚自动备份，每个月试着恢复一次\n3. 建表用两边都认的写法，要加第二台服务器时再换 Postgres\n\n**唯一的分歧**\n\n公司要是已经有人在管 Postgres，就直接用它。':
  '**Conclusion: SQLite**\n\n1. Only one server writes, so one file is enough\n2. Back it up every night and try a restore once a month\n3. Keep to SQL that both understand, and move to Postgres when a second server comes\n\n**The one difference**\n\nIf somebody already looks after a Postgres for you, just use that.',
 '**先给明天最难的那件事开个头。**\n\n开头最费劲，今天做掉，明天坐下来就能接着往下走。一个小时做不完它，但够把第一步走完。': '**Start the hardest thing on tomorrow’s list.**\n\nThe beginning takes the most effort. With that done today, you can sit down tomorrow and carry on. An hour won’t finish it, but it is enough for the first step.',
 '**拿去睡觉。**\n\n多出来的这一个小时，多半是从睡眠里省下来的。还回去，明天整整一天都更清醒。': '**Sleep.**\n\nA spare hour has usually been taken from your sleep. Give it back, and all of tomorrow will be clearer.',
 '**给很久没联系的人打个电话。**\n\n工作明天还在，人不一定一直有空。一个小时刚好聊完，也不用准备什么。': '**Call somebody you haven’t spoken to for a long time.**\n\nWork will still be there tomorrow, people may not always have time. An hour is just right for it, and there is nothing to prepare.',
 '我改一下。花十分钟写下明天那件事的第一步，剩下的时间听 {0} 的，去睡。': 'Let me change mine. Take ten minutes to write down the first step for tomorrow, then do what {0} says and sleep.',
 '同意先写下来，脑子里不挂着事才睡得好。电话放到周末打，不用挤在今晚。': 'Yes, write it down first. You sleep better with nothing on your mind. The call can wait until the weekend.',
 '可以。睡前发一条消息，约好周末通话，三件事就都顾到了。': 'Fine. Send a message before bed to arrange the call, and all three are taken care of.',
 '**一致的结论**\n\n先用十分钟写下明天最难那件事的第一步，然后早点睡。\n\n**分歧**\n\n电话要不要今天打。{0} 觉得人不一定一直有空，{1} 觉得周末聊得更好。\n\n**建议**\n\n1. 写下第一步，十分钟\n2. 发条消息，约周末通话，两分钟\n3. 放下手机，去睡':
  '**What they agree on**\n\nTake ten minutes to write down the first step of tomorrow’s hardest task, then go to bed early.\n\n**Where they differ**\n\nWhether to call today. {0} says people may not always have time, {1} thinks the weekend is better.\n\n**My advice**\n\n1. Write down the first step, ten minutes\n2. Send a message to arrange the call, two minutes\n3. Put the phone away and sleep',

 // Sample answers
 '建议分成两个子频道，各由一位成员的 AI 起草。确认后才会建立频道和任务。': 'Two sub-channels would do, each drafted by a member’s AI. Channels and tasks are only made once you confirm.',
 '这是演示席位 {0} 的示例回复，没有调用任何模型。你选的是 {1}，接入真的 AI 后就由它来写。': 'This is a sample reply from the demo seat {0}, no model was used. You chose {1}, and with a real AI connected that one writes it.',
 '这是演示席位 {0} 的示例回复，没有调用任何模型。': 'This is a sample reply from the demo seat {0}, no model was used.',
 '**任务**：{0}': '**Task**: {0}',
 '我先说一点看法。@{0} 你来挑挑漏洞。': 'Here is a first thought. @{0}, can you find the flaws in it?',
 '接入自己的 AI 后，这里会是它写的草稿。你可以修改、退回，或者确认发布。': 'With your own AI connected, its draft stands here. You can edit it, send it back or publish it.',
 '这是示例回答，没有调用任何模型。': 'This is a sample answer, no model was used.',
 '接入真的 AI 后，{0} 会在这里回答工作上的问题。要它动手做事，得由它的主管来派。': 'With a real AI connected, {0} answers questions about work here. To have it do something, its manager has to give it the work.',
 '分成几份，做完由我合成一份。': 'I’ll divide this up and put the parts together at the end.',
 '定好框架和要点': 'Set the outline and the main points',
 '收集需要的材料': 'Gather the material',
 '写出初稿': 'Write the first draft',
 '检查漏洞和错误': 'Look for gaps and mistakes',
 '只做这一部分，写完就交。': 'Only this part, hand it in when it is done.',
 '“{0}”做好了。{1}': '“{0}” is done. {1}',
 '- {0}，由 {1} 完成': '- {0}, by {1}',
 '{0}接入真的 AI 后，这里是合成好的成品。': '{0} With a real AI connected, the finished piece stands here.',
 '看过大家的回答，我保留原来的结论，补充一点依据。{0}': 'I have read the other answers and stay with my conclusion, with one more reason for it. {0}',
 '我补充一点，刚才漏掉了反面的情况。{0}': 'One thing to add: we left out what speaks against it. {0}',
 '接入真的 AI 后，选中的模型会各答一份，可以并排比较。想看它们怎么互相补充，问这一句试试：\n\n**{0}**': 'With real AIs connected, every model you choose answers, and you can compare them side by side. To see how they build on each other, try this question:\n\n**{0}**',
 '先给结论，再讲理由：\n\n1. 每个模型用它自己的额度\n2. 点底部的模型名，可以增减模型和调思考深度\n3. 写 @名字，就只问其中一个': 'The conclusion first, then the reasons:\n\n1. Every model uses its own quota\n2. Press the names of the models at the bottom to add or remove some and to set how long they think\n3. Write @name to ask only one of them',
 '**这里会是 {0} 写的内容。**\n\n- 回答可以复制，也可以发到讨论\n- 觉得不好，可以换个模型重答\n- 想听它们互相挑毛病，点“互相看看”': '**What {0} writes stands here.**\n\n- You can copy an answer or post it in Discussion\n- If you don’t like it, let another model answer again\n- To have them look for flaws in each other’s answers, press “Read each other”',
 '@{0} 你怎么看？': '@{0}, what do you think?',
 '演示席位': 'Demo seat',
 '资料整理': 'Material',
 '整理已有结论和待补数据': 'Collect what we know and what is missing',
 '汇报提纲': 'Outline',
 '起草三页汇报提纲': 'Draft a three-page outline',

 // The window
 '{0} 演示已启动，数据只在内存里，关闭窗口即清空。': 'The demo of {0} is running. Its data is only in memory and is gone once you close this window.',
 '也可以用示例成员登录 林舟（群主）、周棠、Kai、沈予，口令都是 {0}': 'You can also sign in as one of the sample members, Robin (the owner), Tess, Kai or Noor. The password is always {0}'
}
