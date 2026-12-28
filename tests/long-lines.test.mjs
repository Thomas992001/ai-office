import './zh.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {accepts} from '../assets.mjs'
import {calledIn} from '../asks.mjs'
import {makeFiles} from '../files.mjs'
import {makeRoom} from '../server.mjs'
import {brief,nameFor,workIn} from '../public/work.js'
import {markdown,nameBook,oneLine,tick} from '../public/markdown.js'

// One thread answers everybody. So a message, a header or a file may only take as
// long to read as its length explains, whatever somebody writes on purpose. A
// pattern that starts over at every sign of a long row needs a quarter of a second
// for 8,000 of them, one that does not needs a thousandth.
const signs=[' ','\t','\n','\r','\u2028','\u3000','`','~','*','_','#','-','|','>','[',']','(',')','.',',','，','。','；','!','！','?','？',':','"','/','\\','@','a','1','中','😀']
const pieces=['- ','- - ','1. ','> ','** a','*a ','~~a ','`a ','[a](','[a](https://a.test/','https://','/* ','"\\','| ','|-','--|','#1 ','- [x] ','\n- ','\n> ','```\n','@Mia ','请 ','能不能 ','吗 ','，吗']
const tails=['','x','`','\u2028x','\n','!']
function quick(what,fn,texts,most=90){
 for(const text of texts){
  let best=Infinity
  // The computer may be busy with something else. The best of a few tries counts.
  for(let n=0;n<4&&best>most;n++){const from=performance.now();try{fn(text)}catch(e){if(!e.status)throw e}best=Math.min(best,performance.now()-from)}
  assert.ok(best<=most,what+' took '+Math.round(best)+' ms for '+JSON.stringify(text.slice(0,24))+' … '+JSON.stringify(text.slice(-6)))
 }
}
const rows=(length,heads,of=[...signs,...pieces],ends=tails)=>heads.flatMap(h=>of.flatMap(s=>ends.map(e=>h+s.repeat(Math.ceil(length/s.length))+e)))

test('a header from a stranger is read at once',()=>{
 quick('the header',v=>accepts({headers:{'accept-encoding':v}},'br'),rows(15000,['','a','br;q=','a;'],[' ','\t',';',',','; ',' ;','q=',';q=',', '],['','a']),30)
 for(const [v,ok] of [['gzip, deflate, br',true],['br;q=0.8',true],['gzip;q=1.0, BR ; Q=0.5',true],['br;q=0',false],['br; q=0.000',false],['gzip',false],['brotli',false],['',false],['*',false]])
  assert.equal(accepts({headers:{'accept-encoding':v}},'br'),ok,v)
 assert.equal(accepts({headers:{}},'gzip'),false)
})

test('no message can hold up the room or the page of the people who read it',()=>{
 const users=[{name:'Mia'},{name:'安 宁'}],names=nameBook([{name:'Mia',kind:'human'},{name:'安 宁',kind:'bot'}],[{id:'a',name:'大厅'}])
 quick('the name of the work',t=>workIn(t,/@(Mia|安 宁)/g),rows(8000,['','帮我写摘要','能不能帮我写','请：']))
 quick('a short name',t=>{brief(t);nameFor(t)},rows(8000,['','整理','a.']))
 quick('who is called',t=>calledIn(t,users),rows(8000,['','- [ ] @Mia ','- [ ] @Mia 写\n  ']))
 quick('one line',t=>oneLine(t),rows(8000,['']))
 quick('the page',t=>markdown(t,{names,refs:true}),rows(8000,['','# a','- ','a|b\n'],[...signs,...pieces],['','x','\u2028x','`']))
 quick('code on the page',t=>markdown(t),rows(8000,['```js\n'],[...signs,'/* ','"\\','\'\\','`\\','1.','a ','# ','-- '],['','x','\n```']))
 quick('a box on the page',t=>tick(t,0,1),rows(8000,['- [x] ','> - [ ] '],signs))
})

test('no file can hold up the room',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close())
 const files=makeFiles(db),add=(name,text)=>files.remove(files.add({channel:'general',author:'one',name,buffer:Buffer.from(text)}).id)
 const words=['eyJ','eyJ-','eyJaaaaaaaaa.','Bearer ','sk-','token ','token:','password','-----BEGIN ','https://a:','redis://','#!','seat_','AIza','"token" ']
 quick('a text',v=>add('a.txt',v),rows(60000,['','#!'],[...signs,...words],['','x']))
 quick('a table',v=>add('a.csv',v),rows(60000,['','-a','+1',',"'],[...signs,'-a ',',-',',-a',',"',';+','|','-1+a','+image '],['','!']))
})

// Minutes are made on the server, from everything that was said.
test('minutes of a meeting with hostile remarks are there in no time',async t=>{
 const room=makeRoom({starter:false});t.after(()=>room.close())
 const origin=await room.start(),headers={origin,'x-room':'1','content-type':'application/json'}
 const post=async(path,body)=>{
  const r=await fetch(origin+'/api/'+path,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(20000)})
  if(r.headers.has('set-cookie'))headers.cookie=r.headers.get('set-cookie').split(';')[0]
  const data=await r.json();assert.equal(r.status,200,path+' '+data.error);return data
 }
 await post('bootstrap',{code:room.boot()})
 const {channel,version}=await post('meetings',{action:'create',kind:'discussion',title:'长句子',parent:'general',topic:'看看会不会卡住'})
 for(const said of ['我负责','我不负责','由我来承担','待办','- 我来整理'])for(const s of [' ','\u3000','\r','，','：'])await post('messages',{channel,text:said+s.repeat(3000)+'x\u2028y'})
 const from=performance.now();await post('meetings',{action:'close',channel,version})
 assert.ok(performance.now()-from<1500)
})
