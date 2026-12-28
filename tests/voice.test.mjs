import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {once} from 'node:events'
import {randomBytes,createHash} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {attachVoice} from '../voice.mjs'

const hash=s=>createHash('sha256').update(s).digest('hex')
const audio=Buffer.from(Array.from({length:480},(_,i)=>i%256))
const start=Buffer.from([1]),mute=Buffer.from([0])
function masked(body,type=130){
  const n=body.length,mask=randomBytes(4)
  return Buffer.concat([Buffer.from(n<126?[type,n|128]:[type,254,n>>8,n&255]),mask,body.map((b,i)=>b^mask[i%4])])
}
async function fixture(t){
  const db=new DatabaseSync(':memory:')
  db.exec('CREATE TABLE users(id TEXT, name TEXT, kind TEXT, active INTEGER); CREATE TABLE sessions(uid TEXT, hash TEXT, expires INTEGER)')
  let clock=1000000
  const tokens=Array.from({length:14},(_,i)=>{
    const token=randomBytes(32).toString('base64url')
    db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(String(i),'member'+i,i===10?'bot':'human',i===11?0:1)
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(String(i),hash(token),i===12?clock:clock+86400000)
    return token
  })
  const server=http.createServer((req,res)=>res.end())
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const local='http://127.0.0.1:'+server.address().port
  const meetings=new Map([['a',1],['b',2]])
  const voice=attachVoice({server,origin:()=>local,cookieName:'room=',hash,now:()=>clock,
    active:ch=>meetings.get(ch),one:(sql,...params)=>db.prepare(sql).get(...params)})
  const connections=[]
  t.after(()=>{for(const socket of connections)socket.destroy();voice.close();server.close();db.close()})
  function dial(index,channel='a',extra={}){
    return new Promise((resolve,reject)=>{
      const request=http.get(local+'/api/voice?channel='+channel,{agent:false,headers:{
        Connection:'Upgrade',Upgrade:'websocket','Sec-WebSocket-Version':'13',
        'Sec-WebSocket-Key':randomBytes(16).toString('base64'),Origin:local,Cookie:'room='+tokens[index],...extra}})
      request.setTimeout(1500,()=>request.destroy(Error('timeout')))
      request.on('error',e=>e.code==='ECONNRESET'?resolve(null):reject(e))
      request.on('response',res=>{res.resume();reject(Error('unexpected HTTP '+res.statusCode))})
      request.on('upgrade',(res,socket,head)=>{
        connections.push(socket)
        let buf=Buffer.alloc(0),closed=false
        const messages=[],pending=[]
        function push(value){
          if(pending.length)pending.shift()(value)
          else messages.push(value)
        }
        function read(chunk){
          buf=Buffer.concat([buf,chunk])
          while(buf.length>1){
            const h=buf[1]===126?4:2
            if(buf.length<h)return
            const n=h===4?buf.readUInt16BE(2):buf[1]
            if(buf.length<h+n)return
            const bytes=buf.subarray(h,h+n)
            if(buf[0]===129)push(JSON.parse(bytes.toString()))
            else if(buf[0]===130)push(bytes)
            buf=buf.subarray(h+n)
          }
        }
        read(head)
        socket.on('data',read)
        socket.on('error',()=>{})
        socket.on('close',()=>{closed=true;push(null)})
        function next(){
          if(messages.length)return Promise.resolve(messages.shift())
          if(closed)return Promise.resolve(null)
          return new Promise((resolve,reject)=>{
            const timer=setTimeout(()=>reject(Error('no frame')),1500)
            pending.push(x=>{clearTimeout(timer);resolve(x)})
          })
        }
        resolve({socket,next,messages,send:body=>socket.write(masked(body))})
      })
    })
  }
  return {dial,meetings,voice,db,advance:n=>{clock+=n}}
}

test('voice verifies session, human, exact host and origin, meeting and per-account limits',async t=>{
  const {dial}=await fixture(t)
  for(const index of [10,11,12,999])assert.equal(await dial(index),null)
  for(const extra of [{Origin:'https://invalid.example'},{Origin:''},{Host:'not-local'},{Authorization:'Bearer fake'},{'Sec-Fetch-Site':'cross-site'}])
    assert.equal(await dial(0,'a',extra),null)
  assert.equal(await dial(0,'idle'),null)
  const first=await dial(0)
  assert.deepEqual((await first.next()).members,[{slot:1,name:'member0',open:false}])
  assert.equal(await dial(0,'b'),null)
  for(let i=1;i<8;i++)assert.equal((await (await dial(i)).next()).members.length,i+1)
  assert.equal(await dial(8),null)
})

test('synthetic speech reaches only same-meeting listeners, with no echo or late replay',async t=>{
  const {dial,meetings,voice}=await fixture(t)
  const a=await dial(0),b=await dial(1),other=await dial(2,'b')
  await a.next();await a.next();await b.next();await other.next()
  const packet=Buffer.concat([masked(start),masked(audio)])
  a.socket.write(packet.subarray(0,2))
  a.socket.write(packet.subarray(2,13))
  a.socket.write(packet.subarray(13))
  assert.equal((await b.next()).members[0].open,true)
  assert.deepEqual(await b.next(),Buffer.concat([Buffer.from([1]),audio]))
  await a.next()
  assert.equal(a.messages.length,0)
  assert.equal(other.messages.length,0)
  const late=await dial(3)
  await late.next()
  a.send(mute)
  assert.equal((await late.next()).members[0].open,false)
  meetings.delete('a')
  voice.refresh()
  assert.equal(await late.next(),null)
  other.send(start)
  assert.equal((await other.next()).members[0].open,true)
})

test('session revoked, meeting replaced and expired calls lose access',async t=>{
  const {dial,db,voice,meetings,advance}=await fixture(t)
  const a=await dial(0),b=await dial(1,'b')
  await a.next();await b.next()
  db.exec("DELETE FROM sessions WHERE uid='0'")
  voice.refresh()
  assert.equal(await a.next(),null)
  meetings.set('b',3)
  voice.refresh()
  assert.equal(await b.next(),null)
  const c=await dial(2)
  await c.next()
  advance(3600001)
  voice.refresh()
  assert.equal(await c.next(),null)
})

test('malformed, muted, oversized and high rate client data closes only that socket',async t=>{
  const {dial}=await fixture(t)
  const frames=[masked(audio),masked(Buffer.alloc(2)),masked(Buffer.alloc(481)),masked(start,129),
    Buffer.from([130,1,1]),Buffer.concat(Array.from({length:45},()=>masked(Buffer.alloc(0),138)))]
  for(const [i,frame] of frames.entries()){
    const peer=await dial(i)
    await peer.next()
    peer.socket.write(frame)
    assert.equal(await peer.next(),null)
  }
})
