import './zh.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {makeRoom} from '../server.mjs'
import {fits} from '../assets.mjs'
import * as config from '../room.config.mjs'

// Opens a new room in memory and returns what its owner sees.
async function open(t,first){
 const room=makeRoom({first,cookie:'room-config'});t.after(()=>room.close())
 const origin=await room.start(0),headers={origin,'x-room':'1','content-type':'application/json'}
 const r=await fetch(origin+'/api/bootstrap',{method:'POST',headers,body:JSON.stringify({code:room.boot()})});assert.equal(r.status,200)
 const cookie=r.headers.get('set-cookie').split(';')[0],get=async path=>(await fetch(origin+path,{headers:{cookie}})).json()
 return {state:await get('/api/state'),messages:(await get('/api/messages?channel=general')).messages}
}

test('a new room starts with the channels, seats and welcome of the settings file',async t=>{
 const {state,messages}=await open(t)
 assert.deepEqual(state.channels.map(c=>[c.id,c.name,c.topic,c.parent]),config.channels.map((c,i)=>[c.id,c.name,c.topic,i?'general':null]))
 const seats=state.users.filter(u=>u.kind==='bot')
 assert.deepEqual(seats.map(u=>[u.id,u.name,u.provider,u.owner]).sort(),config.seats.map(s=>[s.id,s.name,s.provider,'owner']).sort())
 assert.ok(seats.every(u=>!u.paired));assert.equal(messages[0].text,config.welcome);assert.ok(messages[0].pinned)
})

test('another group can bring its own, and mistakes are named before the room opens',async t=>{
 const own={channels:[{id:'general',name:'前台',topic:''},{id:'shop',name:'门店',topic:'每天的情况'}],seats:[{id:'helper',name:'小帮手',provider:'other'}],welcome:'早。'}
 const {state,messages}=await open(t,own)
 assert.deepEqual(state.channels.map(c=>[c.id,c.name]),[['general','前台'],['shop','门店']])
 assert.deepEqual(state.users.filter(u=>u.kind==='bot').map(u=>u.name),['小帮手']);assert.equal(messages[0].text,'早。')
 const seat={id:'x',name:'X',provider:'other'}
 for(const [wrong,said] of [[{channels:own.channels.slice(1)},/必须是 general/],[{channels:[]},/必须是 general/],[{channels:[...own.channels,{id:'more',name:'门店'}]},/频道“门店”.*重复/],[{channels:[...own.channels,{id:'a b',name:'乱写'}]},/频道“乱写”.*小写/],
  [{seats:[{...seat,provider:'chatgpt'}]},/席位“X”.*客户端/],[{seats:[{...seat,id:'A B'}]},/席位“X”.*小写/],[{seats:[seat,{...seat,name:'Y'}]},/席位“Y”.*重复/]])assert.throws(()=>makeRoom({first:{...own,...wrong}}),e=>/^room\.config\.mjs/.test(e.message)&&said.test(e.message),JSON.stringify(wrong))
})

const run=(name,code)=>new Promise(done=>execFile(process.execPath,['--no-warnings','--input-type=module','-e',code],{cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,ROOM_NAME:name},encoding:'utf8',maxBuffer:1<<24},(error,out,err)=>done({error,out,err})))

test('the name is on the pages and in the client, and may hold nothing that means something in code',async()=>{
 const look=`import {inflateRawSync} from 'node:zlib'
 const {makeRoom}=await import('./server.mjs'),{clientPack}=await import('./pack.mjs'),room=makeRoom(),origin=await room.start(0),seen=[]
 for(const p of ['/','/app.js','/app.webmanifest','/push-worker.js'])seen.push(await (await fetch(origin+p)).text())
 for(let z=clientPack(),at=0;z.readUInt32LE(at)===0x04034b50;){const size=z.readUInt32LE(at+18),from=at+30+z.readUInt16LE(at+26);seen.push(inflateRawSync(z.subarray(from,from+size)).toString());at=from+size}
 room.close();console.log(JSON.stringify([seen.length,seen.filter(s=>s.includes(process.env.ROOM_NAME)).length,seen.some(s=>s.includes('AI 办公室'))]));process.exit(0)`
 const [inside,refused]=await Promise.all([run('晨光小组',look),run('<b>',"await import('./assets.mjs')")]),[parts,named,old]=JSON.parse(inside.out)
 assert.ok(parts>12);assert.ok(named>=5);assert.equal(old,false);assert.match(refused.err,/room\.config\.mjs/)
 for(const bad of ['','<b>','a"b',"a'b",'$&','a`b','a\\b','群'.repeat(21),' x','x-'])assert.equal(fits(bad),false,bad)
 for(const good of ['A','AI 办公室','Team 7','晨光·二组','a-b_c.d'])assert.equal(fits(good),true,good)
})
