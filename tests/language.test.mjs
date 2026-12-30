import './en.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import {execFile,spawn} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {fileURLToPath} from 'node:url'
import {languages,marks,speaker} from '../public/lang.js'
import {ago,dayName,mid,rich,short,tr,when} from '../public/util.js'
import {calledIn} from '../asks.mjs'
import {makeAssets} from '../assets.mjs'
import {front,inside} from '../pack.mjs'
import * as config from '../room.config.mjs'
import {makeRoom} from '../server.mjs'

const han=/\p{Script=Han}/u,codes=Object.keys(languages),others=codes.filter(l=>l!=='zh')
const root=new URL('../',import.meta.url),read=f=>fs.readFileSync(new URL(f,root),'utf8')

// Finds the texts in a program without running it: those with a tag as the key of
// their pair, all others as they are. It knows strings, templates and patterns.
const tags=new Set(['tr','rich','say','told','show','quit',')'])
const cooked=s=>s.replace(/\\(?:u\{([\da-f]+)\}|u([\da-f]{4})|x([\da-f]{2})|([^]))/gi,(_,a,b,c,d)=>d?({n:'\n',t:'\t',r:'\r',0:'\0','\n':''}[d]??d):String.fromCodePoint(parseInt(a||b||c,16)))
function texts(s){
 const tagged=[],plain=[];let at=0
 const take=re=>{re.lastIndex=at;const m=re.exec(s);if(m)at=re.lastIndex;return m?.[0]}
 function template(tag){
  const parts=[''];at++
  while(!take(/`/y)){
   if(take(/\$\{/y)){parts.push('');const n=parts.length;code(true);assert.equal(parts.length,n)}
   else parts[parts.length-1]+=take(/\\[^]|[^`\\$]+|\$/y)
  }
  const said=parts.map(cooked)
  if(tags.has(tag))tagged.push(said.reduce((out,p,i)=>out+'{'+(i-1)+'}'+p));else plain.push(...said)
 }
 function code(slot){
  for(let last='',deep=0;at<s.length;){
   if(take(/\s+|\/\/.*|\/\*[^]*?\*\//y))continue
   const word=take(/[\p{L}\p{N}_$]+/uy);if(word){last=word;continue}
   if(s[at]==='`'){template(last);last='`';continue}
   const string=take(/'(?:\\[^]|[^'\\])*'|"(?:\\[^]|[^"\\])*"/y);if(string){plain.push(cooked(string.slice(1,-1)));last='"';continue}
   // Behind a value a slash divides, anywhere else it opens a pattern.
   const value=/^[\p{L}\p{N}_$)\]"`]/u.test(last)&&!/^(?:return|typeof|case|in|of|do|else|void|throw|await|yield)$/.test(last)
   if(s[at]==='/'&&!value){take(/\/(?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\[])+\/\w*/y);last='"';continue}
   last=s[at++]
   if(last==='{')deep++;else if(last==='}'&&!deep--)return assert.ok(slot)
  }
 }
 code(false);return {tagged,plain}
}
const standing=f=>(read(f).match(/(?<=[>"'])[^<>"']*\p{Script=Han}[^<>"']*(?=[<"'])/gu)||[]).map(t=>t.trim())
const quoted=t=>[...t.matchAll(/'([^']*)'/g)].map(m=>m[1])
const book=async(kind,l)=>(await import(kind==='page'?'../public/'+l+'.js':kind==='try'?'../try/'+l+'.js':'../'+kind+'.'+l+'.mjs')).default
const slots=s=>[...new Set([...s.matchAll(/\{(\d+)/g)].map(m=>m[1]))].sort().join()

test('every text has a pair in every language, with the same places for values',async()=>{
 const programs=fs.readdirSync(root).filter(f=>f.endsWith('.mjs')&&!/\.\w+\.mjs$/.test(f)),client=programs.filter(f=>inside.includes(f))
 // Pages and the worker for notices also hold texts that no script makes. The room puts them into its language.
 const fixed=['index.html','dot.html','app.webmanifest','push-worker.js'].map(f=>'public/'+f)
 const scripts=fs.readdirSync(new URL('public/',root)).filter(f=>f.endsWith('.js')&&!codes.includes(f.slice(0,-3))).map(f=>'public/'+f).filter(f=>!fixed.includes(f))
 const scan=files=>files.map(f=>({f,...texts(read(f))})),sample=['demo.mjs','answers.mjs'],server=programs.filter(f=>!client.includes(f)&&!sample.includes(f))
 const found={page:scan(scripts),server:scan(server),client:scan(client),demo:scan(sample),try:scan(['try/first.js','try/room.js','try/start.js'])},node=['需要 Node.js 24 或更新的版本，这台电脑上是 ','。请到 https://nodejs.org/ 下载，装好以后再试一次。\n']
 assert.ok(found.page.flatMap(x=>x.tagged).length>1500);assert.ok(server.length>20&&client.length>7)
 // Words the room keeps as they are in its database. The pages translate them when they show them.
 const kept=new Set(found.server.flatMap(x=>x.plain).filter(t=>/^(?:SELECT|UPDATE)\s/.test(t)).flatMap(quoted).filter(t=>han.test(t)))
 assert.ok(kept.has('[已撤回]')&&kept.has('AI 正在处理'))
 // What is right as it stands: names of languages and files, dates, words to compare with.
 const right={'public/art.js':['⺀'],'public/board.js':['等 AI 的主管同意'],'public/lang.js':[...Object.values(languages),...Object.values(marks).flat()],'public/settings.js':['语言 · Language','Language · 语言'],
  'public/util.js':['日一二三四五六','周',' 月 ',' 日　星期',' 年 ',' 日 '],'pack.mjs':Object.values(front).flatMap(Object.keys),'start.mjs':node,'demo.mjs':node,
  'try/first.js':['试玩要从网上打开。在下载好的文件夹里，双击 Open.cmd 就能开一个真的。'],'try/room.js':['等 AI 的主管同意']}
 const fine=(f,t)=>kept.has(t)||right[f]?.includes(t)||f==='public/work.js'||t.includes('(?')||/^(?:SELECT|UPDATE)\s/.test(t)
 for(const l of others){
  const wrong=[],shown=await book('page',l)
  for(const [kind,list] of Object.entries(found)){
   // The trial is only there in the languages somebody wrote a week for.
   if(kind==='try'&&l!=='en'&&!fs.existsSync(new URL('try/'+l+'.js',root)))continue
   // The small room of the trial says what the real one and the demo say. Only the rest has pairs of its own.
   const own=await book(kind,l),lent=kind==='try'?{...await book('server',l),...await book('demo',l)}:{},pairs={...lent,...own},used=new Set(kind==='page'?[...kept,...fixed.flatMap(standing)]:[])
   for(const {f,tagged,plain} of list){
    for(const t of tagged){used.add(t);if(!Object.hasOwn(pairs,t))wrong.push(f+' has no '+l+' for: '+t)}
    // A room may write its own words into its settings, and they stay as they are.
    for(const t of plain)if(han.test(t)&&f!=='room.config.mjs'){
     used.add(t)
     if(!fine(f,t)&&(kind==='page'||!Object.hasOwn(pairs,t)&&!Object.hasOwn(shown,t)))wrong.push(f+(kind==='page'?' shows this in Chinese to everybody: ':' has no '+l+' for: ')+t)
    }
   }
   // The first pairs of the server are the standard words of the settings. AIs offer models with words the page knows.
   const others=new Set(kind==='server'?[...read('server.'+l+'.mjs').split('\n\n')[0].matchAll(/^ '(.*?)': /gm)].map(m=>m[1]):kind==='page'?found.client.flatMap(x=>x.plain):[])
   for(const t of kind==='page'?used:[])if(!Object.hasOwn(pairs,t)&&!fine('',t)&&fixed.flatMap(standing).includes(t))wrong.push('a page has no '+l+' for: '+t)
   for(const [t,said] of Object.entries(own)){
    if(Object.hasOwn(lent,t))wrong.push(kind+' '+l+' says once more: '+t)
    if(slots(t)!==slots(said))wrong.push(kind+' '+l+' has other places than: '+t)
    if(!said.trim()||said.includes('{#'))wrong.push(kind+' '+l+' says nothing for: '+t)
    // The instruction for a Dot names its button in both languages, as nobody knows which one it will see.
    if(l==='en'&&han.test(said)&&!said.includes('“Make a device number”'))wrong.push(kind+' '+l+' is still Chinese for: '+t)
    if(!used.has(t)&&!others.has(t))wrong.push(kind+' '+l+' has a pair nobody needs: '+t)
   }
  }
  assert.deepEqual(wrong,[])
 }
})

test('a value goes where its language wants it, and what has no pair stays Chinese',()=>{
 const say=speaker({'{0} 个文件，在 {1}':'{1} has {0} {0:file|files}','任务{#one}':'Task','空':''}),t=(parts,...v)=>say(parts,v).join('')
 assert.equal(t`${1} 个文件，在 ${'大厅'}`,'大厅 has 1 file');assert.equal(t`${0} 个文件，在 ${'{0} {1:a|b}'}`,'{0} {1:a|b} has 0 files')
 assert.equal(t`任务{#one}`,'Task');assert.equal(t`任务{#many}`,'任务');assert.equal(t`${2} 份${'x'}`,'2 份x')
 // On a page a value with markup makes the whole text markup, and what was typed is still escaped.
 assert.equal(String(rich`<b>${'<i>'}</b>`),'<b>&lt;i&gt;</b>');assert.equal(tr`已复制`,'Copied');assert.equal(tr`${'<i>'} 条未读`,tr`${0} 条未读`.replace('0','<i>'))
})

test('the room writes the words the pages look for',async()=>{
 for(const [i,l] of codes.entries()){
  const pairs=l==='zh'?null:await book('server',l),said=t=>pairs?pairs[t]:t,shown=l==='zh'?null:await book('page',l),head=t=>said(t).split('{0}')[0]
  assert.deepEqual([marks.shared[i],marks.fresh[i],marks.made[i],marks.from[i]],[head('共享文件 · {0}'),head('新任务 #{0} · {1}'),said('创建了任务'),head('来自 #{0}')],l)
  assert.equal(marks.all[i],shown?shown['所有人']:'所有人');assert.deepEqual(marks.minutes.slice(4*i,4*i+4),['讨论重点','待定与疑问','分工发言','建议与 AI 发言（不代表决议）'].map(said),l)
 }
})

test('days and stamps read well in English',t=>{
 t.mock.timers.enable({apis:['Date'],now:new Date(2026,11,28,15,30)})
 const at=(...a)=>new Date(...a).getTime()
 assert.deepEqual([at(2026,11,28,9,5),at(2026,11,27,9,5),at(2026,11,24,9,5),at(2026,11,3),at(2025,11,3)].map(when),['09:05','Yesterday','Thu','Dec 3','Dec 3, 2025'])
 assert.deepEqual([dayName(at(2026,11,28)),dayName(at(2026,11,24)),short(new Date(2026,0,2))],['Today','Thu, Dec 24','Jan 2'])
 assert.deepEqual([ago(Date.now()-5000),ago(Date.now()-60_000),ago(Date.now()-7200_000)],['just now','1 min ago','2 h ago'])
 assert.deepEqual(['Today','Yesterday','Thu, Dec 24','Dec 3','May 3'].map(mid),['today','yesterday','Thu, Dec 24','Dec 3','May 3'])
})

// The Chinese in what somebody gets to read. How far an AI has got, what a model is good
// for and two marks come from the room as they are, the pages translate them.
const chinese=v=>[...new Set((typeof v==='string'?v:JSON.stringify(v,(k,x)=>['progress','about'].includes(k)||x==='[已撤回]'||x==='[资料已移除]'?undefined:x)).replaceAll(config.name,'').match(/[^",\\]*\p{Script=Han}[^",\\]*/gu)||[])]
const visitor=(origin,token)=>{
 const headers={origin,'x-room':'1','content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})}
 return async(path,body,status=200,more={})=>{
  const raw=body instanceof Buffer,r=await fetch(origin+'/api/'+path,{method:body===undefined?'GET':'POST',headers:{...headers,...(raw?{'content-type':'application/octet-stream'}:{}),...more},body:raw?body:JSON.stringify(body),signal:AbortSignal.timeout(8000)})
  if(r.headers.has('set-cookie'))headers.cookie=r.headers.get('set-cookie').split(';')[0]
  const text=await r.text(),data=/json/.test(r.headers.get('content-type'))?JSON.parse(text):text;assert.equal(r.status,status,path+' '+text.slice(0,300));return data
 }
}

test('a room in English writes English, and everybody is answered in the language of their page',async t=>{
 const first={channels:[{id:'general',name:'大厅',topic:'自由交流、发起讨论和同步进展'},{id:'own',name:'Kitchen',topic:''}],seats:[{id:'local',name:'本地模型',provider:'local'}],welcome:'Hello.'}
 const room=makeRoom({lang:'en',first,owner:'Robin'});t.after(()=>room.close())
 const origin=await room.start(0),robin=visitor(origin),tess=visitor(origin)
 await robin('bootstrap',{code:room.boot()});await tess('join',{code:(await robin('invite',{})).code,name:'Tess',password:'synthetic-room-only'})
 const start=await robin('state');assert.equal(start.channels[0].name,'Lobby');assert.equal(start.users.find(u=>u.id==='local').name,'Local model');assert.equal(start.files[0].name,'Team guide.md')
 assert.equal(chinese((await robin('files/'+start.files[0].id+'/text')).text).length,0)
 // What members do, and what the room notes down about it.
 await robin('files?channel=general&name=stalls.csv',Buffer.from('a,b\n1,2\n'))
 const {id}=await robin('tasks',{channel:'general',title:'Draw the map',detail:'- [ ] Gate',assignee:'owner'})
 for(const more of [{detail:'- [x] Gate'},{status:'doing',due:'2030-01-02',priority:3},{title:'Draw a map',assignee:(await tess('state')).me},{status:'done'}])await robin('tasks',{id,...more})
 const {id:poll}=await robin('polls',{channel:'general',question:'Which day?',options:['Fri','Sat']}).then(r=>({id:r.id??r.message?.id}));assert.ok(poll)
 const {id:gone}=(await tess('messages',{channel:'general',text:'Never mind'})).message;await tess('message',{id:gone,action:'delete'})
 const m=await robin('meetings',{action:'create',kind:'rehearsal',title:'Friday run-through',parent:'general',topic:''})
 for(const [who,text] of [[robin,'We agreed: posters first.'],[tess,"I'll write the list of stalls"],[tess,'Who has the keys?'],[robin,'Maybe we could meet at 2 pm.']])await who('messages',{channel:m.channel,text})
 await robin('meetings',{action:'close',channel:m.channel,version:m.version});const closed=(await robin('state')).meetings.find(x=>x.channel===m.channel);assert.equal(closed.items[0].title,'Write the list of stalls')
 const at=marks.minutes.slice(4*codes.indexOf('en'),4*codes.indexOf('en')+4).map(s=>closed.notes.indexOf('\n'+s+'\n'));assert.ok(at.every((n,i)=>n>(at[i-1]??0)),closed.notes)
 const seen=[await robin('state'),await tess('state'),await robin('messages?channel=general'),await robin('messages?channel='+m.channel),await robin('tasks?id='+id),await robin('audit'),await robin('account'),closed,await robin('export?channel=general')]
 assert.deepEqual(seen.flatMap(chinese),[])
 assert.ok(seen[2].messages.some(x=>x.text==='Shared file · stalls.csv')&&seen[2].messages.some(x=>x.text.startsWith('New task #')));assert.ok(seen[4].events.length>=5)
 // A mistake is explained in the language of the page, or else in the one of the room.
 const no=async l=>(await robin('tasks',{channel:'nowhere',title:'x'},404,l?{'accept-language':l}:{})).error
 assert.deepEqual([await no('en-GB,en;q=0.9'),await no('fr-FR'),await no()].map(chinese).flat(),[]);assert.equal(await no('zh-CN'),'频道不存在');assert.notEqual(await no('en'),'频道不存在')
})

test('the files of an English room are English before any script has run',()=>{
 const assets=makeAssets(fileURLToPath(new URL('public/',root)),{hosted:true,lang:'en'}),body=name=>{let out;assets.serve({headers:{}},{setHeader(){},writeHead(){},end(b){out=b}},name);return out.toString()}
 for(const f of ['index.html','dot.html','app.webmanifest','push-worker.js'])assert.deepEqual(chinese(body(f).replace(/<!--[^]*?-->|^\s*\/\/.*$/gm,'')),[],f)
 for(const f of ['index.html','dot.html'])assert.match(body(f),/<html[^>]* lang="en"/);assert.match(body('app.webmanifest'),/"lang": ?"en"/)
})

test('the same model on two seats has names people can call, also in English',async t=>{
 const room=makeRoom({lang:'en',starter:false});t.after(()=>room.close())
 const origin=await room.start(0),robin=visitor(origin);await robin('bootstrap',{code:room.boot()})
 const seat=async name=>{const {id,token}=await robin('bot',{name,provider:'other'}),call=visitor(origin,token);await call('worker',{action:'models',list:[{id:'big',name:'Big',efforts:['low'],effort:'low'}],own:{model:'big'}});return {id,call}}
 const ada=await seat('Ada'),bit=await seat('Bit');await robin('own',{action:'say',text:'Which one?',to:[{bot:ada.id,model:'big'},{bot:bit.id,model:'big'}]})
 const [j]=(await ada.call('worker')).jobs;assert.equal(j.you.name,'Big (Ada)');assert.equal(j.team[0].name,'Big (Bit)')
 await ada.call('worker',{action:'start',id:j.id,version:j.version});await ada.call('worker',{action:'draft',id:j.id,version:j.version,text:'Not sure. @Big (Bit) please check.',model:''})
 assert.deepEqual((await robin('own')).jobs.map(x=>[x.name,x.kind]),[['Big (Ada)','ask'],['Big (Bit)','ask'],['Big (Bit)','call']])
})

test('a name with an apostrophe is the same name from a phone and from a keyboard',async t=>{
 const room=makeRoom({lang:'en',starter:false});t.after(()=>room.close())
 const origin=await room.start(0),robin=visitor(origin),sam=visitor(origin),password='four quiet words here';await robin('bootstrap',{code:room.boot()})
 const code=async()=>(await robin('invite',{})).code
 await sam('join',{name:'Sam O’Brien',password,code:await code()})
 const {me,users}=await sam('state');assert.equal(users.find(u=>u.id===me).name,"Sam O'Brien")
 assert.match((await visitor(origin)('join',{name:"sam o'brien",password,code:await code()},409)).error,/taken/)
 for(const name of ["Sam O'Brien",'sam o’brien'])await visitor(origin)('login',{name,password})
 assert.deepEqual(calledIn("Over to you, @Sam O'Brien.",users).called.map(u=>u.id),[me])
 assert.match((await robin('bot',{name:"''",provider:'other'},400)).error,/apostrophes/)
})

// Programs of their own, with a folder and a port of their own.
const free=()=>new Promise(done=>{const s=net.createServer().listen(0,'127.0.0.1',()=>{const {port}=s.address();s.close(()=>done(port))})})
// Cleans up backwards: a program has to stop before its folder can go.
const after=new WeakMap(),later=(t,fn)=>{if(!after.has(t)){after.set(t,[]);t.after(async()=>{for(const f of after.get(t).reverse())await f()})}after.get(t).push(fn)}
const folder=t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synthetic-language-'));later(t,()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:8}));return dir}
const {AI_OFFICE_LANG,ROOM_LANG,ROOM_OWNER,...clean}=process.env
// Starts a program and waits until its window says something.
function run(t,args,env,until,input=''){
 const child=spawn(process.execPath,['--no-warnings',...args],{cwd:fileURLToPath(root),env:{...clean,...env},stdio:['pipe','pipe','pipe'],windowsHide:true}),gone=new Promise(done=>child.on('exit',done));let said=''
 later(t,()=>{child.kill();return gone})
 child.stdin.write(input)
 return new Promise((ok,no)=>{
  const hear=d=>{said+=d;if(until.test(said))ok(said)};child.stdout.setEncoding('utf8').on('data',hear);child.stderr.setEncoding('utf8').on('data',hear)
  gone.then(()=>no(Error('it stopped: '+said)));setTimeout(()=>no(Error('nothing after 20 seconds: '+said)),20_000).unref()
 })
}

test('the client speaks like the page its package came from',async t=>{
 const pack=l=>{const dir=folder(t);fs.mkdirSync(path.join(dir,'public'));for(const f of inside.filter(f=>/js$/.test(f)))fs.copyFileSync(new URL(f,root),path.join(dir,f));fs.writeFileSync(path.join(dir,'room.txt'),'https://team.example.org\n'+l+'\n');return dir}
 const help=(dir,env={})=>new Promise(done=>execFile(process.execPath,['--no-warnings',path.join(dir,'client.mjs'),'--help'],{env:{...clean,...env},windowsHide:true,timeout:20_000},(e,out,err)=>done(e?'stopped '+err:out)))
 const english=pack('en'),[en,zh,own]=await Promise.all([help(english),help(pack('zh')),help(english,{AI_OFFICE_LANG:'zh_CN.UTF-8'})])
 assert.match(en,/client\.mjs/);assert.deepEqual(chinese(en),[]);assert.match(zh,/client\.mjs.*\p{Script=Han}/su);assert.equal(own,zh,'whoever wants another language says so')
})

test('a new room asks once for its language and keeps it',{skip:!!config.language&&'the settings name one already'},async t=>{
 const dir=folder(t),port=await free(),env={ROOM_PORT:String(port),USERPROFILE:dir,HOME:dir},file=path.join(dir,'.ai-office-host',String(port),'room.sqlite')
 // A window with somebody at it. The first answer is none of the choices.
 const window=`for(const tty of [process.stdin,process.stdout])Object.defineProperty(tty,'isTTY',{value:true});process.argv[2]='serve';await import(${JSON.stringify(new URL('start.mjs',root).href)})`
 const said=await run(t,['--input-type=module','-e',window],env,/http:\/\/127\.0\.0\.1:/,'9\n'+(codes.indexOf('en')+1)+'\n')
 for(const l of codes)assert.ok(said.includes(languages[l]));assert.equal(said.split(' > ').length,3,'asked twice');assert.deepEqual(chinese(said.split(' > ').at(-1)),[])
 const db=new DatabaseSync(file,{readOnly:true});try{assert.equal(db.prepare("SELECT value FROM room_meta WHERE key='language'").get().value,'en');assert.equal(db.prepare("SELECT name FROM users WHERE id='owner'").get().name,'Owner')}finally{db.close()}
})

test('the trial tells its story in English',async t=>{
 const port=await free(),said=await run(t,['demo.mjs','en'],{DEMO_PORT:String(port)},/demo-only-password/);assert.deepEqual(chinese(said),[])
 const robin=visitor('http://127.0.0.1:'+port);await robin('login',{name:'Robin',password:'demo-only-password'})
 const state=await robin('state'),own=await robin('own'),read=[state,own,await robin('audit')]
 for(const c of state.channels)read.push(await robin('messages?channel='+c.id));for(const x of own.talks)read.push(await robin('own?talk='+x.id));for(const x of state.tasks)read.push(await robin('tasks?id='+x.id))
 assert.ok(read.length>12&&state.tasks.length>5&&own.talks.length>1);assert.deepEqual(read.flatMap(chinese),[])
})
