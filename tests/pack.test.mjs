import './zh.mjs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {copyFileSync,mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {crc32,inflateRawSync} from 'node:zlib'
import {clientPack,front,inside} from '../pack.mjs'
import {languages} from '../public/lang.js'
import {makeRoom} from '../server.mjs'

// Reads it the way an unpacker does: from the list at the end.
function unpack(b){
  const end=b.lastIndexOf(Buffer.from('PK\x05\x06','latin1')),files={};let at=b.readUInt32LE(end+16)
  assert.equal(end+22,b.length)
  for(let n=b.readUInt16LE(end+10);n--;){
    assert.equal(b.toString('latin1',at,at+4),'PK\x01\x02');const long=b.readUInt16LE(at+28),from=b.readUInt32LE(at+42),name=b.toString('utf8',at+46,at+46+long)
    assert.equal(b.toString('latin1',from,from+4),'PK\x03\x04');assert.equal(b.toString('utf8',from+30,from+30+long),name);assert.equal(b.readUInt16LE(at+8)&0x800,0x800,'names are UTF-8')
    const start=from+30+b.readUInt16LE(from+26)+b.readUInt16LE(from+28),data=inflateRawSync(b.subarray(start,start+b.readUInt32LE(at+20)))
    assert.deepEqual([data.length,crc32(data)],[b.readUInt32LE(at+24),b.readUInt32LE(at+16)]);files[name]=data.toString('utf8');at+=46+long
  }
  assert.equal(at,end);return files
}
const own=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8').replaceAll('\r\n','\n')
test('the package holds the client, two files to open and the address and language of the room',()=>{
  const files=unpack(clientPack('https://team.example.org')),names=Object.keys(files).map(n=>n.replace('AI-Office-Client/',''))
  assert.deepEqual(names,['一键启动.cmd','先看这里.txt',...inside.map(n=>'app/'+n),'app/room.txt'])
  assert.equal(files['AI-Office-Client/app/room.txt'],'https://team.example.org\nzh\n');assert.equal(unpack(clientPack())['AI-Office-Client/app/room.txt'],'\nzh\n')
  for(const n of inside)assert.equal(files['AI-Office-Client/app/'+n],own(n))
  for(const [n,from] of Object.entries(front.zh)){const text=files['AI-Office-Client/'+n];assert(!/[^\r]\n/.test(text),n+' has Windows line ends');assert.equal(text.replace('\uFEFF','').replaceAll('\r\n','\n'),own(from))}
  assert(files['AI-Office-Client/先看这里.txt'].startsWith('\uFEFF'))
  assert(!/(?:seat|rda|rdr)_[\w-]{43}|sk-[\w-]{20,}/.test(Object.values(files).join('\n')))
})
test('in every language it has names people can read',()=>{
  const en=unpack(clientPack('https://team.example.org','en')),names=Object.keys(en).map(n=>n.replace('AI-Office-Client/',''))
  assert.deepEqual(names,['Start here.cmd','Read me first.txt',...inside.map(n=>'app/'+n),'app/room.txt']);assert.equal(en['AI-Office-Client/app/room.txt'],'https://team.example.org\nen\n')
  assert.match(en['AI-Office-Client/Read me first.txt'],/^\uFEFFAI Office client\r\n/);assert.deepEqual(Object.keys(front),Object.keys(languages))
  for(const l of Object.keys(languages))for(const n of Object.keys(front[l]))if(n.endsWith('.cmd'))assert(own(front[l][Object.keys(front[l]).find(n=>n.endsWith('.txt'))]).includes(n.slice(0,-4)),l+' tells people to open '+n)
})
test('the room gives it to signed-in people, with its own address inside',async t=>{
  const room=makeRoom({starter:false});t.after(()=>room.close())
  const origin=await room.start(0),headers={origin,'x-room':'1','content-type':'application/json'},send=(path,body)=>fetch(origin+'/api/'+path,{method:'POST',headers,body:JSON.stringify(body)})
  const get=more=>fetch(origin+'/api/client',{headers:more,signal:AbortSignal.timeout(5000)}),stranger=await get({});assert.equal(stranger.status,401);await stranger.text()
  const cookie=(await send('bootstrap',{code:room.boot()})).headers.get('set-cookie').split(';')[0];headers.cookie=cookie
  const {token}=await (await send('bot',{name:'Ada',provider:'gemini'})).json(),bot=await get({authorization:'Bearer '+token});assert.equal(bot.status,404);await bot.text()
  const r=await get({cookie});assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),'application/zip');assert.match(r.headers.get('content-disposition'),/^attachment; .*AI-Office-Client\.zip$/)
  const files=unpack(Buffer.from(await r.arrayBuffer()));assert.equal(files['AI-Office-Client/app/room.txt'],origin+'\nzh\n');assert.equal(Object.keys(files).length,inside.length+3)
  // In the language of the page, or else of the browser.
  const langOf=async(q,more)=>unpack(Buffer.from(await (await fetch(origin+'/api/client'+q,{headers:{cookie,...more}})).arrayBuffer()))['AI-Office-Client/app/room.txt'].split('\n')[1]
  assert.deepEqual([await langOf('?lang=en'),await langOf('?lang=xx',{'accept-language':'en-GB,zh;q=0.5'}),await langOf('?lang=zh',{'accept-language':'en'})],['en','en','zh'])
  // Nothing about this room or its people but the address.
  assert(!Object.values(files).join('\n').includes(token))
  let last;for(let i=0;i<8;i++){last=await get({cookie});await last.arrayBuffer()}assert.equal(last.status,429)
})
test('nothing the client loads is missing from the package',()=>{
  for(const n of inside.filter(n=>n.endsWith('.mjs')))for(const [,to] of own(n).matchAll(/(?:from|import)\s*\(?\s*'\.\/([\w/-]+\.m?js)'/g))assert(inside.includes(to),n+' needs '+to)
  for(const l of Object.keys(languages).filter(l=>l!=='zh'))assert(inside.includes('client.'+l+'.mjs'),l)
})
test('the file to double-click is readable for every Windows and explains itself inside the zip',{skip:process.platform!=='win32'},t=>{
  const text=readFileSync(new URL('../Connect-All.cmd',import.meta.url),'latin1');assert(/^[\x09\x0a\x0d\x20-\x7e]+$/.test(text))
  const dir=mkdtempSync(join(tmpdir(),'synthetic-start-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
  // Its own name tells it the language. As it stands in the repository it speaks both.
  for(const [name,zh,en] of [['一键启动.cmd',true,false],['Start here.cmd',false,true],['Connect-All.cmd',true,true]]){
    copyFileSync(new URL('../Connect-All.cmd',import.meta.url),join(dir,name))
    const r=spawnSync('cmd.exe',['/d','/c',join(dir,name)],{encoding:'utf8',input:'\r\n',windowsHide:true,timeout:20000});assert.equal(r.status,1)
    assert.equal(/全部解压缩.*一键启动/s.test(r.stdout),zh,name);assert.equal(/“Extract All”.*“Start here”/s.test(r.stdout),en,name)
  }
})
