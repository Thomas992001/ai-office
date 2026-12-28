// The language of this page. The Chinese words in the code are the source, and each
// other language is one file of pairs like en.js. What is missing there stays Chinese.
//
//   tr`已复制`            is looked up as '已复制'
//   tr`${n} 条未读`       is looked up as '{0} 条未读', the value goes where the pair has {0}
//   {0:file|files}        in a pair is the first word for 1 and the second for the rest
//   tr`任务{#one}`        tells two meanings of a word apart, the mark is never shown
//
// To add a language, write its file and name it here.
export const languages={zh:'中文',en:'English'}

const cut=text=>text.replace(/\{#\w+\}$/,'').split(/(\{\d+(?::[^{}|]*\|[^{}]*)?\})/).map((s,i)=>{
 if(!(i%2))return s
 const [,n,one,more]=/^\{(\d+)(?::(.*)\|(.*))?\}$/.exec(s)
 return one===undefined?(v=>v[n]):(v,word)=>word(Number(v[n])===1?one:more)
})
// Gives the pieces of a text in the other language, words and values in their order.
export function speaker(pairs){
 const cache=new WeakMap()
 return (parts,values,word=s=>s)=>{
  let text=cache.get(parts)
  if(!text){
   const key=parts.reduce((s,p,i)=>s+'{'+(i-1)+'}'+p)
   cache.set(parts,text=cut(pairs&&Object.hasOwn(pairs,key)?pairs[key]:key))
  }
  return text.map(p=>typeof p==='string'?word(p):p(values,word))
 }
}

// What the room writes down in its own language, and the page has to know again.
export const marks={shared:['共享文件 · ','Shared file · '],fresh:['新任务 #','New task #'],made:['创建了任务','created the task'],from:['来自 #','From #'],all:['所有人','everyone'],
 minutes:['讨论重点','待定与疑问','分工发言','建议与 AI 发言（不代表决议）','Main points','Open questions','Who takes what','Suggestions and what AIs said (not decisions)']}

const wanted=globalThis.document?.documentElement.lang.slice(0,2)
export const lang=Object.hasOwn(languages,wanted??'')?wanted:'zh'
const pairs=lang==='zh'?null:(await import('./'+lang+'.js')).default
export const look=speaker(pairs)
// For the few set words that come from the room as they are, like how far an AI has got.
export const known=text=>pairs&&Object.hasOwn(pairs,text)?pairs[text]:text
