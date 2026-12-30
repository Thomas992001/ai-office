// Writes week.zh.js and week.en.js, the sample week the trial page begins with.
// It opens the demo at half past three on a day long ago and keeps what the page
// of its owner gets to see. Run it again after a change in demo.mjs:
//
//   node try/record.mjs
import fs from 'node:fs'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('..',import.meta.url)),at=Date.UTC(2026,0,14,15,30),port=Number(process.env.DEMO_PORT||47810)
// The clock stands still, so the same demo always gives the same file.
const still='data:text/javascript,'+encodeURIComponent(`Date.now=()=>${at}`)
// Readable names instead of the random ones, in the order in which they came.
const seats=['tess','kai','noor','indigo']

async function record(lang,port){
 const demo=spawn(process.execPath,['--no-warnings','--import',still,'demo.mjs',lang],{cwd:root,env:{...process.env,TZ:'UTC',DEMO_PORT:String(port)},stdio:['ignore','pipe','inherit']})
 try{
  const [,origin,code]=await new Promise((done,no)=>{let s='';demo.stdout.on('data',d=>{s+=d;const m=/(http:\S+)\/#owner=([\w-]+)/.exec(s);if(m)done(m)});demo.once('exit',()=>no(Error('the demo has stopped')))})
  let cookie=''
  const api=async(path,body)=>{
   const r=await fetch(origin+'/api/'+path,{method:body?'POST':'GET',headers:{origin,cookie,'x-room':'1','content-type':'application/json'},body:body&&JSON.stringify(body)}),d=await r.json()
   if(!r.ok)throw Error(path+' '+r.status+' '+d.error)
   cookie=r.headers.get('set-cookie')?.split(';')[0]||cookie;return d
  }
  await api('bootstrap',{code})
  const s=await api('state'),week={at,users:s.users.map(({seen,workerAt,modelAt,...u})=>u),channels:s.channels.map(({last,...c})=>c)}
  week.reads=s.reads;week.readers={};week.messages=[];week.polls={}
  for(const c of s.channels){const d=await api('messages?channel='+c.id+'&limit=100');week.messages.push(...d.messages);Object.assign(week.polls,d.polls);week.readers[c.id]=d.readers}
  week.messages.sort((a,b)=>a.id-b.id)
  Object.assign(week,{jobs:s.jobs.reverse(),asks:s.asks.reverse(),tasks:s.tasks.reverse(),events:{},drafts:{},meetings:s.meetings,files:s.files.reverse(),saved:s.saved,reach:s.reach,manners:s.manners,models:s.models,reactions:s.reactions,talks:[]})
  for(const t of week.tasks)week.events[t.id]=(await api('tasks?id='+t.id)).events
  for(const j of week.jobs.filter(j=>j.status==='review'&&j.reviewer===s.me))week.drafts[j.id]=(await api('reviews',{action:'view',id:j.id,version:j.version})).text
  // A picture comes from the folder with the documents, a text goes along.
  for(const f of week.files)if(/\.(?:md|csv)$/.test(f.name))f.text=(await api('files/'+f.id+'/preview')).text
  const own=await api('own?talk=0')
  for(const t of [...own.talks,...own.visits]){const d=await api('own?talk='+t.id);week.talks.push({...d.talk,posts:d.posts,jobs:d.jobs})}
  week.talks.sort((a,b)=>a.id-b.id)
  const names=[...s.users.filter(u=>/^[\da-f]{20}$/.test(u.id)).map((u,i)=>[u.id,seats[i]]),...s.channels.filter(c=>/^[\da-f]{20}$/.test(c.id)).map(c=>[c.id,'rehearsal'])]
  // Without what is empty anyway, one row to a line.
  const short=v=>JSON.stringify(v,(k,x)=>x===null||x===''||x===0&&k!=='version'||x===false||Array.isArray(x)&&!x.length&&!['list','efforts'].includes(k)?undefined:x)
  const rows=(v,deep)=>deep&&Array.isArray(v)?'[\n  '+v.map(short).join(',\n  ')+']':deep&&v&&typeof v==='object'?'{\n  '+Object.entries(v).map(([k,x])=>JSON.stringify(k)+':'+short(x)).join(',\n  ')+'}':short(v)
  const text='// Made by record.mjs from the demo. Change demo.mjs and run it again.\nexport default {\n'+Object.entries(week).map(([k,v])=>' '+k+':'+(rows(v,true)??'[]')).join(',\n')+'}\n'
  fs.writeFileSync(new URL('week.'+lang+'.js',import.meta.url),names.reduce((t,[id,name])=>t.replaceAll(id,name),text))
 }finally{demo.kill()}
}
await Promise.all([record('zh',port),record('en',port+1)])
