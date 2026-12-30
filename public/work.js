// A message can give somebody work. The page notices that by itself and shows
// what the work would be called, so nobody has to fill in a form first. It is
// a guess, and one click changes it. The server names tasks with the same rule.

// Takes blanks and these signs off the end. Read backwards, so that a message of
// nothing but commas costs one look at each. A pattern would start over at every one.
const ending=(s,signs)=>{let n=s.length;while(n&&(signs.includes(s[n-1])||!s[n-1].trim()))n--;return s.slice(0,n)}

// How much of a text fits. A Chinese character takes the room of two Latin letters.
const wide=/[\u2e80-\uffef]/,letter=/[\p{L}\p{N}'’_-]/u
const fits=(text,room)=>{let end=0;for(const c of text){room-=wide.test(c)?2:1;if(room<0)break;end+=c.length}return end}
// Shortens a text. No Latin word is cut in two, unless it is as long as a link.
export function clip(text,room){
 const end=fits(text,room),inside=i=>letter.test(text[i]??'')&&!wide.test(text[i])
 if(end===text.length)return text
 let start=end;if(inside(end))while(start&&end-start<25&&inside(start-1))start--
 return ending(text.slice(0,start&&end-start<25?start:end),'，、,;:(（“‘-–')+'…'
}
// A task needs a short name, about thirty Chinese characters. It ends where the
// sentence pauses, and whatever is left over becomes its notes.
export function brief(said,room=60){
 const text=ending(said,'.。；;，,'),end=fits(text,room)
 if(end===text.length)return text
 const pause=[...text.slice(0,end+1).matchAll(/[，、；。：（]|[,;:](?=\s)| (?=\()|(?<=[?!])(?=\s)|(?<=\p{L}{3})\.(?=\s+\p{Lu})/gu)].map(m=>m.index).filter(i=>i>5).at(-1)
 return pause?text.slice(0,pause):clip(text,room)
}

// Words people put before what they want done.
const lead=/^(?:(?:请|麻烦|劳烦|辛苦|拜托)(?:你们|你|您|大家|各位)?|(?:你们|你|您)(?=来|去|先|再|帮|给|把|将|负责|能|可|写|做|整|查|算)|(?:能不能|可不可以|能否|可否|可以|能)(?:请|麻烦)?(?:你们|你|您)?(?=帮|把|给|替|写|做|整|查|算|再|先)|(?:帮|替|给|为)(?:我们|我|大家|忙|一下忙)|帮忙|先|再|然后|接着|现在|今天|一起|也|都|各自|各|分别|顺手|顺便|尽快|赶紧|重新|继续|负责|来|去|(?:please|pls|kindly|can you|could you|would you|help me(?: to)?|let's|now|then|also|just)\b)[\s，,]*/iu
const asked=/请|麻烦|劳烦|拜托|帮|替|能|可以|可否|please|can you|could you|would you|help/iu
// Verbs that leave something behind. Explaining, telling and looking do not.
const does=new RegExp('^(?:'+[
 '写(?!法)','起草','草拟','拟(?!合)','撰写','编写','整理','梳理','汇总','归纳','总结','提炼','概括','翻译','译成','改(?!天|日)','修改','润色','校对','校一','检查','核对','核实','复核','查(?!看)',
 '搜','收集','搜集','找(?!你|我|他|她|您)','列(?!车|表里)','做(?!法|梦|人)','制作','制定','生成','画(?!面|风)','绘制','设计','规划','计划(?!是|在|周|下)','安排','拆','分解','算(?!是|不|法|上)','计算','统计','分析','比较','对比','评估','评审',
 '审','跑(?!题|步)','运行','复现','实现','开发','修','优化','重构','补','完善','更新','准备','输出','给出','出(?=一|个|份|版|几|张|题|两|三)','起(?=一个|个)','转换','转成','转为','提取','抽取','标注','排版','排一','调研','研究一下','测试','测一','验证','模拟','合并',
 '压缩','缩写','扩写','续写','精简','删','填','建(?=一|个|立|好)','搭','部署','把(?!握|关|柄|戏)','将(?!来|就|近|要)'
].join('|')+')(?!过|了|得|完了|完啦|好了|好啦|是|表(?:在|里|是|有|已|见))','u')
const doesToo=/^(?:write|draft|make|create|build|fix|update|review|check|summari[sz]e|translate|compare|analy[sz]e|collect|list|design|implement|refactor|test|run|prepare|organi[sz]e|clean|convert|plan|compute|calculate|edit|proofread|rewrite|polish|generate|format|sort|merge|plot|draw|research|find|count|split|extract|turn)\b/i
// Talking something over is not work, whatever the next sentence asks for.
const talks=/^(?:讨论|聊|说说|说一下|谈谈|谈一下|看看|看一下|想想|想一想|想一下|回答|解释|介绍|告诉|评价|辩论|商量)|^(?:discuss|talk|explain|tell|answer|look)\b/iu
const question=/(?:[?？]|吗|呢|么|嘛)$/u
// Good manners at the end of a request. They are not part of its name.
const manners=/(?:好吗|好不好|可以吗|行吗|行不行|吗|呢|吧|谢谢|thanks|thank you)$/iu

// Somebody says it is work although nothing here sounds like it.
export const nameFor=(text,names=null)=>brief((names?text.replace(names,''):text).split('\n').map(l=>l.trim()).find(Boolean)||text.trim())

// Quotations and code are material, not the request itself.
const spoken=text=>{
 let fence=''
 return String(text).split('\n').map(l=>{
  const mark=/^\s*(`{3,}|~{3,})/.exec(l)?.[1][0]
  if(mark){fence=fence?fence===mark?'':fence:mark;return ''}
  return fence||/^\s*[>＞]/.test(l)?'':l
 }).join('\n')
}
// The name of the work this message gives, or nothing when it only asks or
// tells something. The first sentence that does either decides.
export function workIn(text,names=null){
 let words=spoken(text);if(names)words=words.replace(names,' ')
 for(const line of words.split(/[\n。！!；;]+|(?<=[?？])/).map(s=>s.trim()).filter(Boolean).slice(0,4)){
  const ask=question.test(line),parts=line.split(/(?<=[，,：:])/)
  for(let i=0;i<Math.min(parts.length,3);i++){
   let rest=parts.slice(i).join('').trim(),said=''
   for(let m,n=0;n<6&&(m=lead.exec(rest));n++){said+=m[0];rest=rest.slice(m[0].length)}
   if(talks.test(rest))return ''
   if(!does.test(rest)&&!doesToo.test(rest))continue
   // “能不能帮我……？” is a request with good manners.
   if(ask&&!asked.test(said))break
   rest=ending(ending(rest,'?？~～').replace(manners,''),'，,').trim()
   if(!/[\p{L}\p{N}]/u.test(rest))return ''
   const stop=[...rest.matchAll(/[，,；]/g)].map(m=>m.index).find(n=>n>=8)
   return brief(stop?rest.slice(0,stop):rest)
  }
  if(ask)return ''
 }
 return ''
}

// ---- Whom a text calls, and what it gives them to do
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
const mostTasks=6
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
   if(tasks.length<mostTasks)tasks.push(open)
   return
  }
  // Indented lines below a task belong to it. Names in there call nobody.
  if(open&&/^(?: {2}|\t)/.test(raw[i])&&raw[i].trim()){open.notes.push(raw[i].replace(/^(?: {2}|\t)/,''));return}
  if(raw[i].trim())open=null
  for(const m of line.matchAll(word))called.add(names.get(m[1]))
 })
 return {called:[...called],tasks:tasks.map(({user,title,notes})=>({user,title,detail:notes.join('\n').slice(0,1500).toWellFormed()}))}
}
