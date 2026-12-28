// Same-origin, live only. No audio storage, transcoder, external signaling or bots.
import {createHash} from 'node:crypto'

const FRAME=480, CAP=8, MAX_CLIENTS=24, AGE=60*60*1000
const deny=socket=>socket.destroy()
function send(socket,opcode,body=Buffer.alloc(0)){
  if(socket.destroyed||!socket.writable)return
  if(socket.writableLength>16384){if(opcode!==2)deny(socket);return}
  const n=body.length
  const header=Buffer.from(n<126?[128|opcode,n]:[128|opcode,126,n>>8,n&255])
  socket.write(Buffer.concat([header,body]))
}
// Restricted RFC 6455 subset. Only masked, final binary and control frames.
// A partial packet occupies at most one 488-byte buffer across data events.
function decoder(socket,handle){
  let pending=Buffer.alloc(0)
  return bytes=>{
    if(socket.destroyed)return
    const data=pending.length?Buffer.concat([pending,bytes]):bytes
    let i=0
    while(i+2<=data.length&&!socket.destroyed){
      const type=data[i], size=data[i+1]&127
      if(!(data[i+1]&128)||![130,136,137,138].includes(type)||size===127)return deny(socket)
      const head=size===126?4:2
      if(type!==130&&head!==2)return deny(socket)
      if(data.length-i<head)break
      const n=head===2?size:data.readUInt16BE(i+2)
      if(type===130&&!(head===4&&n===FRAME || head===2&&n===1))return deny(socket)
      const start=i+head+4
      if(start+n>data.length)break
      if(type===136){send(socket,8);socket.end();return}
      const payload=Buffer.allocUnsafe(n)
      for(let j=0;j<n;j++)payload[j]=data[start+j]^data[start-4+(j%4)]
      handle(type,payload)
      i=start+n
    }
    pending=Buffer.from(data.subarray(i))
  }
}
export function attachVoice({server,origin,external='',cookieName,hash,one,now,active}){
  const clients=new Set()
  const lookup=key=>one("SELECT u.id,u.name,s.expires FROM users u JOIN sessions s ON s.uid=u.id WHERE s.hash=? AND s.expires>? AND u.active=1 AND u.kind='human'",key,now())
  const group=peer=>[...clients].filter(c=>c.channel===peer.channel&&c.meeting===peer.meeting)
  function roster(peer){
    const room=group(peer)
    const members=room.map(({slot,name,open})=>({slot,name,open}))
    for(const c of room)send(c.socket,1,Buffer.from(JSON.stringify({self:c.slot,members})))
  }
  function drop(c,changed){
    if(!clients.delete(c))return
    c.socket.destroy()
    if(changed)changed.set(c.channel,c)
    else roster(c)
  }
  function refresh(){
    const changed=new Map()
    for(const c of clients){
      try{
        const user=lookup(c.key)
        if(!user||user.id!==c.uid||active(c.channel,c.uid)!==c.meeting ||
           now()-c.since>=AGE||now()-c.alive>35000){drop(c,changed);continue}
        if(user.name!==c.name){c.name=user.name;changed.set(c.channel,c)}
        if(now()-c.ping>12000){send(c.socket,9);c.ping=now()}
      }catch{drop(c,changed)}
    }
    for(const peer of changed.values())roster(peer)
  }
  function upgrade(req,socket,head){
    socket.on('error',()=>socket.destroy())
    const h=req.headers, key=h['sec-websocket-key'], host=h.host, from=h.origin
    try{
      const same=from&&host&&(from===origin()||from===external)&&
        (from==='https://'+host||from==='http://'+host&&host.startsWith('127.0.0.1:'))
      const url=/^\/api\/voice\?channel=([A-Za-z0-9_-]{1,48})$/.exec(req.url)
      if(!same||!url||req.method!=='GET'||h.authorization!==undefined||
         h.upgrade?.toLowerCase()!=='websocket'||h['sec-websocket-version']!=='13'||
         !/^[A-Za-z0-9+/]{22}==$/.test(key)||h['content-length']||h['transfer-encoding']||
         h['sec-fetch-site']&&h['sec-fetch-site']!=='same-origin')return deny(socket)
      const cookies=(h.cookie||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(cookieName))
      const raw=cookies[0]?.slice(cookieName.length)
      if(cookies.length!==1||!/^[\w-]{43}$/.test(raw))return deny(socket)
      const digest=hash(raw),user=lookup(digest),channel=url[1]
      if(!user)return deny(socket)
      const meeting=active(channel,user.id)
      if(!meeting)return deny(socket)
      refresh()
      const room=group({channel,meeting})
      if(clients.size>=MAX_CLIENTS||room.length>=CAP||[...clients].some(c=>c.uid===user.id))return deny(socket)
      let slot=1
      while(room.some(c=>c.slot===slot))slot++
      const accept=createHash('sha1').update(key+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')
      socket.setNoDelay(true)
      socket.setTimeout(40000,()=>socket.destroy())
      socket.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: '+accept+'\r\n\r\n')
      const t=now()
      const c={socket,slot,key:digest,channel,meeting,uid:user.id,name:user.name,open:false,
        since:t,alive:t,ping:t,expires:user.expires,lastAudio:-Infinity}
      clients.add(c)
      socket.once('close',()=>drop(c))
      socket.once('end',()=>drop(c))
      roster(c)
      let allowance=40,last=t,toggles=5,changed=t
      const read=decoder(socket,(type,payload)=>{
        const at=now()
        if(!clients.has(c)||at>=c.expires||at-c.since>=AGE)return drop(c)
        allowance=Math.min(40,allowance+(at-last)*.032)-1
        last=at
        if(allowance<0)return drop(c)
        c.alive=at
        if(type===137)return send(socket,10,payload)
        if(type===138)return
        if(payload.length===1){
          toggles=Math.min(5,toggles+(at-changed)*.002)-1
          changed=at
          if(toggles<0||payload[0]>1)return drop(c)
          c.open=!!payload[0]
          if(!c.open)c.lastAudio=-Infinity
          roster(c)
          return
        }
        if(!c.open)return drop(c)
        const room=group(c)
        if(room.filter(p=>p!==c&&at-p.lastAudio<180).length>=3)return
        c.lastAudio=at
        const packet=Buffer.concat([Buffer.from([slot]),payload])
        for(const p of room)if(p!==c&&p.expires>at)send(p.socket,2,packet)
      })
      socket.on('data',read)
      if(head.length)read(head)
    }catch{deny(socket)}
  }
  server.on('upgrade',upgrade)
  const timer=setInterval(refresh,2500)
  timer.unref()
  return {refresh,close(){
    clearInterval(timer)
    server.off('upgrade',upgrade)
    for(const c of clients)drop(c)
  }}
}
