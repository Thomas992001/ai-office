import './zh.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {makeAnswers} from '../answers.mjs'
import {speaker} from '../public/lang.js'
import {openRoom} from '../try/room.js'

const root=new URL('../',import.meta.url),read=f=>fs.readFileSync(new URL(f,root),'utf8'),load=async f=>(await import(new URL(f,root))).default
const weeks={zh:await load('try/week.zh.js'),en:await load('try/week.en.js')},books={zh:null,en:Object.assign({},...await Promise.all(['server.en.mjs','demo.en.mjs','try/en.js'].map(load)))}
const han=/\p{Script=Han}/u

// The room of the trial page, a hundred times faster than a visitor sees it.
function trial(l='zh'){
 const speak=speaker(books[l]),answers=makeAnswers((t,...v)=>speak(t,v).join('')),room=openRoom({week:weeks[l],tr:(t,...v)=>speak(t,v).join(''),answers,pace:.01})
 const ask=async(path,body,status=200)=>{const r=await room.ask(path,body);assert.equal(r.status,status,path+' '+JSON.stringify(r.data).slice(0,200));return JSON.parse(JSON.stringify(r.data))}
 const until=async(what,look)=>{for(const end=Date.now()+4000;Date.now()<end;await new Promise(r=>setTimeout(r,5))){const v=await look();if(v)return v}assert.fail('never saw: '+what)}
 const said=async ch=>(await ask('messages?channel='+ch+'&limit=100')).messages,state=()=>ask('state')
 const review=async(j,action,more={})=>{const {version}=(await state()).jobs.find(x=>x.id===j.id);return ask('reviews',{action,id:j.id,version,...more})}
 return {room,answers,ask,until,said,state,review}
}

test('both pages have every module they begin with on its way at once',()=>{
 const parts=f=>[...read(f).matchAll(/^\s*(?:import|export)\b[^'\n]*?'(\.\.?\/[^']+)'/gm)].map(m=>path.posix.join(path.posix.dirname(f),m[1]))
 const all=(f,seen=new Set)=>{if(!seen.has(f)){seen.add(f);for(const p of parts(f))all(p,seen)}return seen}
 for(const [page,...starts] of [['public/index.html','public/app.js'],['try/index.html','try/start.js','public/app.js']]){
  const s=read(page),at=h=>h.startsWith('/')?'public'+h:path.posix.join(path.posix.dirname(page),h)
  const listed=[...s.matchAll(/rel="modulepreload" href="([^"]+)"/g)].map(m=>at(m[1])),begun=[...s.matchAll(/<script type="module" src="([^"]+)"/g)].map(m=>at(m[1])),need=new Set(starts.flatMap(f=>[...all(f)]))
  assert.equal(new Set(listed).size,listed.length);assert.deepEqual([...listed,...begun].sort(),[...need].sort(),page)
 }
})

test('the line that starts a room names this version everywhere',()=>{
 // npx keeps what it has once fetched from an address. A new version needs a new one, or nobody gets it.
 const {version}=JSON.parse(read('package.json')),line='npx https://github.com/Thomas992001/ai-office/tarball/v'+version
 for(const f of ['README.md','README.en.md'])assert.deepEqual(read(f).match(/npx https:\S+/g),[line],f)
 assert.ok(read('try/start.js').includes("'npx '+home+'/tarball/v"+version+"'"))
})

test('nothing can leave the trial page',()=>{
 const page=read('try/index.html'),rules=/http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(page)[1]
 for(const r of ["default-src 'none'","script-src 'self'","style-src 'self'","connect-src 'none'","form-action 'none'"])assert.ok(rules.split('; ').includes(r),r)
 assert.doesNotMatch(page.replace(/<script [^>]*src="[^"]+"><\/script>/g,''),/<script|<style|\son\w+=|style="/)
 const home='https://github.com/Thomas992001/ai-office'
 for(const f of fs.readdirSync(new URL('try/',root)).filter(f=>/js$/.test(f)))for(const [u] of read('try/'+f).matchAll(/\b(?:https?|wss?):\/\/[^\s'"`\\)]+/g))
  assert.ok(u===home||f==='room.js'&&/drive|docs/.test(u),f+' knows '+u)
})

test('the week is the same story in both languages',()=>{
 // How far an AI has got and what a model is good for the page translates itself.
 const text=w=>JSON.stringify(w,(k,x)=>['progress','about'].includes(k)?undefined:x);assert.doesNotMatch(text(weeks.en),han);assert.match(text(weeks.zh),han)
 const bones=v=>Array.isArray(v)?v.map(bones):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,bones(x)])):typeof v==='string'?'text':v
 // Texts are longer in one language than in the other.
 const same=w=>{const b=bones(w);for(const x of [...b.files,...b.asks])x.size=0;return b}
 assert.deepEqual(same(weeks.en),same(weeks.zh))
 for(const w of Object.values(weeks))assert.doesNotMatch(JSON.stringify(w),/127\.0\.0\.1|localhost|"[\da-f]{20}"|[A-Z]:\\/)
})

test('the small room answers with everything the real one does',async t=>{
 const port=await new Promise(done=>{const s=net.createServer().listen(0,'127.0.0.1',()=>{const {port}=s.address();s.close(()=>done(port))})})
 const clean=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(?:ROOM|DEMO|AI_OFFICE)_/.test(k)))
 const demo=spawn(process.execPath,['--no-warnings','demo.mjs','zh'],{cwd:fileURLToPath(root),env:{...clean,DEMO_PORT:String(port)},stdio:['ignore','pipe','inherit'],windowsHide:true}),gone=new Promise(r=>demo.on('exit',r))
 t.after(()=>{demo.kill();return gone})
 await new Promise((ok,no)=>{let s='';demo.stdout.on('data',d=>{s+=d;if(/demo-only-password/.test(s))ok()});gone.then(()=>no(Error('the demo has stopped: '+s)))})
 const origin='http://127.0.0.1:'+port,headers={origin,'x-room':'1','content-type':'application/json'}
 const real=async(path,body)=>{const r=await fetch(origin+'/api/'+path,{method:body?'POST':'GET',headers,body:body&&JSON.stringify(body)});if(r.headers.has('set-cookie'))headers.cookie=r.headers.get('set-cookie').split(';')[0];assert.equal(r.status,200,path);return r.json()}
 await real('login',{name:'林舟',password:'demo-only-password'})
 const {ask}=trial(),kind=v=>v===null?'null':Array.isArray(v)?'list':typeof v
 // Every place in an answer with the kinds of values it holds. Names of people, channels and AIs are one place.
 const shape=(v,at='',out=new Map)=>{
  out.set(at,(out.get(at)||new Set).add(kind(v)))
  if(Array.isArray(v))for(const x of v)shape(x,at+'[]',out);else if(kind(v)==='object')for(const [k,x] of Object.entries(v))shape(x,at+'.'+(/^(?:\d+|[\da-f]{20}|codex|claude|gemini|local|owner|general|ideas|progress|library|rehearsal|tess|kai|noor|indigo)$/.test(k)?'*':k),out)
  return out
 }
 const wrong=[],check=(name,theirs,ours)=>{const mine=shape(ours);for(const [at,kinds] of shape(theirs))for(const k of kinds)if(k!=='null'&&!mine.get(at)?.has(k))wrong.push(`${name} ${at} is no ${k}`)}
 const s=await real('state');check('state',s,await ask('state'));assert.ok(shape(s).size>120)
 for(const c of s.channels)check('messages',await real('messages?limit=100&channel='+c.id),await ask('messages?limit=100&channel='+(/^[\da-f]{20}$/.test(c.id)?'rehearsal':c.id)))
 const own=await real('own');check('own',own,await ask('own'))
 for(const x of [...own.talks,...own.visits])check('talk',await real('own?talk='+x.id),await ask('own?talk='+x.id))
 for(const x of s.tasks)check('task',await real('tasks?id='+x.id),await ask('tasks?id='+x.id))
 for(const f of s.files.filter(f=>/\.(?:md|csv)$/.test(f.name)))check('preview',await real(`files/${f.id}/preview`),await ask(`files/${f.id}/preview`))
 const {events,...account}=await real('account');check('account',account,await ask('account'));assert.ok(events)
 assert.deepEqual([...new Set(wrong)],[],'after a change in the room run node try/record.mjs, or teach try/room.js')
})

for(const l of ['zh','en'])test('what the trial suggests works in '+l,async()=>{
 const {ask,until,said,state,review,answers}=trial(l),crew=[{bot:'codex'},{bot:'claude'},{bot:'gemini'}]
 const talk=id=>ask('own?talk='+id),quiet=async(id,n)=>until(n+' answers',async()=>{const d=await talk(id);return d.jobs.length===n&&d.jobs.every(j=>j.status==='done')&&d})

 // Three makers answer one question, read each other, and one of them puts it together.
 const q=await ask('own',{action:'say',text:answers.question,to:crew});let d=await quiet(q.talk,3)
 const first=d.posts.filter(p=>p.author!=='owner').map(p=>p.text);assert.equal(new Set(first).size,3);assert.ok(first.every(t=>/SQLite|Postgres/.test(t)))
 await ask('own',{action:'round',talk:q.talk,to:crew});d=await quiet(q.talk,6);assert.equal(new Set(d.posts.map(p=>p.text)).size,8)
 const merge={zh:'把上面几个回答汇总成一份',en:'Merge the answers above into one: '}[l];await ask('own',{action:'say',talk:q.talk,text:merge,to:crew.slice(0,1)});d=await quiet(q.talk,7);assert.match(d.posts.at(-1).text,/\*\*.*SQLite/)

 // Work given in a channel comes back as a draft, and the owner posts it.
 const wish=Object.keys(books.en).find(t=>t.startsWith('@Claude 把这周的结论')),text=l==='zh'?wish:books.en[wish],work=text.replace('@Claude ','');assert.ok(read('try/start.js').includes(wish))
 const {message}=await ask('messages',{channel:'general',text,mentions:['claude'],mode:'chat',scope:'single',work}),mine=await until('a draft',async()=>(await state()).jobs.find(j=>j.source===message.id&&j.status==='review'))
 const draft=await review(mine,'view');assert.match(draft.text,/63\.6%/);assert.ok(l==='zh'?draft.text.replace(/\s/g,'').length<=150:draft.text.split(/\s+/).length<=100)
 await review(mine,'publish',{text:draft.text});assert.equal((await said('general')).at(-1).text,draft.text)
 const task=(await state()).tasks.find(t=>t.title===work);assert.equal(task.bot,'claude');assert.equal(task.status,'done')

 // Two colleagues ask for the AIs of the visitor. Nothing happens before a yes, and the answer waits for another one.
 const {asks,jobs,own}=await state(),a=asks.find(a=>a.status==='waiting'&&a.bot==='claude');assert.equal(jobs.some(j=>j.source===a.source),false)
 await ask('asks',{action:'accept',id:a.id});const theirs=await until('an answer for a colleague',async()=>(await state()).jobs.find(j=>j.source===a.source&&j.status==='review'))
 assert.match((await review(theirs,'view')).text,/56\.1%/);assert.equal((await said(theirs.channel)).some(m=>m.review&&m.reply===a.source),false)
 await review(theirs,'publish');assert.ok((await said(theirs.channel)).some(m=>m.reply===a.source&&/56\.1%/.test(m.text)))
 await ask('own',{action:'allow',job:own.asked[0].id});d=await until('a private answer',async()=>{const x=await talk(own.asked[0].talk);return x.jobs.every(j=>j.status==='done')&&x});assert.doesNotMatch(d.posts.at(-1).text,/没有调用|no model was used/)

 // Everything it has said is in the language of the page.
 if(l==='en')assert.doesNotMatch(JSON.stringify([d,await talk(q.talk),await said('general'),(await state()).tasks.map(({progress,...t})=>t)]).replaceAll('AI 办公室',''),han)
})

test('the rest of the room works, too',async()=>{
 const {ask,until,said,state,review}=trial(),last=async ch=>(await said(ch)).at(-1)
 // A colleague's AI answers once its owner has said yes, and what was changed or withdrawn goes away.
 const one=(await ask('messages',{channel:'general',text:'@小蓝 周五带什么？',mentions:['indigo']})).message
 await until('the AI of a colleague',async()=>(await said('general')).some(m=>m.author==='indigo'&&m.reply===one.id))
 const two=(await ask('messages',{channel:'general',text:'我带平面图'})).message;await until('a thumb',async()=>(await said('general')).find(m=>m.id===two.id).reactions.length)
 await ask('message',{id:two.id,action:'edit',text:'我带两张平面图'});assert.ok((await said('general')).find(m=>m.id===two.id).edited)
 const three=(await ask('messages',{channel:'general',text:'@Codex 数一数',mentions:['codex'],work:'数一数'})).message;await ask('message',{id:three.id,action:'delete'})
 const s=await state();assert.equal((await last('general')).text,'[已撤回]');assert.equal(s.jobs.find(j=>j.source===three.id).status,'cancelled');assert.equal(s.tasks.some(t=>t.title==='数一数'),false)
 // Tasks
 const {id}=await ask('tasks',{channel:'general',title:'买胶带'}),task=async()=>(await state()).tasks.find(t=>t.id===id)
 await ask('tasks',{id,status:'doing'});assert.equal((await task()).assignee,'owner');await ask('tasks',{id,due:'2030-01-02',priority:3});await ask('tasks',{id,status:'done'});assert.deepEqual([(await task()).status,(await task()).due],['done','2030-01-02'])
 assert.equal((await ask('tasks?id='+id)).events.length,4);await ask('tasks',{id,bot:'indigo'},403);await ask('tasks',{id,action:'remove'});assert.equal(await task(),undefined)
 // A project is split up
 const plan=(await ask('messages',{channel:'general',text:'@Codex 分一分工',mentions:['codex'],mode:'plan'})).message,j=await until('a plan',async()=>(await state()).jobs.find(j=>j.source===plan.id&&j.status==='review'))
 const seen=await review(j,'view');assert.equal(seen.plan.length,2);const {rows}=await review(j,'publish',{text:seen.text});assert.equal(rows.length,2);assert.ok(rows.every(r=>r.id&&r.channel))
 // A meeting ends with minutes. Everybody named in them signs, then its tasks are there.
 const m=()=>state().then(s=>s.meetings.find(m=>m.channel==='rehearsal')),before=(await state()).tasks.length
 await ask('meetings',{action:'close',channel:'rehearsal',version:(await m()).version});const minutes=await m();assert.equal(minutes.status,'review');assert.equal(minutes.items.length,1);await ask('messages',{channel:'rehearsal',text:'再说一句'},409)
 await ask('meetings',{action:'confirm',channel:'rehearsal',version:minutes.version-1},409);await ask('meetings',{action:'confirm',channel:'rehearsal',version:minutes.version})
 await until('the others sign',async()=>(await m()).status==='done');assert.equal((await state()).tasks.length,before+1);assert.ok((await m()).items[0].task)
 // Votes, marks and what a visitor sets
 const poll=(await state()).votes[0];await ask('polls',{id:poll.id,choices:[1]});assert.equal((await state()).votes.some(p=>p.id===poll.id),false)
 await ask('read',{all:true});assert.ok(Object.values((await state()).reads).every(r=>r.unread===0))
 await ask('me',{status:'在路上',emoji:'🚲'});await ask('models',{bot:'claude',model:'haiku'});await ask('asks',{action:'manners',bot:'claude',total:3,publish:'direct'})
 const now=await state();assert.equal(now.users.find(u=>u.id==='owner').status,'在路上');assert.equal(now.models.claude.model,'haiku');assert.deepEqual([now.manners.claude.total,now.manners.claude.publish],[3,'direct'])
 // What it cannot do it says, and a wrong request does not break it.
 for(const [path,body] of [['pair',{}],['users',{}],['constructor'],['__proto__',{}]])assert.match((await ask(path,body,409)).error,/开一个自己的/)
 await ask('messages?channel=nowhere',undefined,404);await ask('messages',{channel:'general',text:' '},400);await ask('own',{action:'constructor'},400)
})

test('the week always looks like this week',async()=>{
 const day=24*3600_000,noon=new Date(2031,2,5,12).getTime(),speak=speaker(null),tr=(t,...v)=>speak(t,v).join('')
 for(const now of [noon,noon-11.9*3600_000,noon+11.9*3600_000]){
  const {data:s}=await openRoom({week:weeks.zh,tr,answers:makeAnswers(tr),now:()=>now}).ask('state'),stamps=[...s.tasks.flatMap(t=>[t.created,t.updated]),...s.jobs.map(j=>j.updated),...Object.values(s.previews).map(p=>p.created)]
  assert.ok(stamps.every(t=>t<=now&&t>now-9*day),'at '+new Date(now));assert.ok(stamps.some(t=>t>now-3600_000))
  const due=s.tasks.map(t=>t.due).filter(Boolean).map(d=>Date.parse(d+'T12:00'));assert.ok(due.length>2&&due.every(d=>Math.abs(d-now)<9*day))
 }
})
