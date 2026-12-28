// The only calls this server ever makes on its own: short signed notes that tell
// ChatGPT somebody is calling a Dot, and sealed notices for a closed page. They go
// to a public HTTPS address, never along a redirect, and nothing comes back but a
// status and a few bytes.
import https from 'node:https'
import {lookup} from 'node:dns'
import {BlockList,isIP} from 'node:net'
import {createHmac} from 'node:crypto'

const barred=new BlockList(),world=new BlockList()
for(const [net,bits] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],
 ['192.0.0.0',24],['192.0.2.0',24],['192.88.99.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',3]])barred.addSubnet(net,bits,'ipv4')
// Of the newer addresses only the routed part is public, less a few old corners
// that can wrap one of the above.
world.addSubnet('2000::',3,'ipv6')
for(const [net,bits] of [['2001::',23],['2001:db8::',32],['2002::',16],['3fff::',20]])barred.addSubnet(net,bits,'ipv6')
export const isPublic=ip=>{
 const kind=isIP(ip)
 return kind===4?!barred.check(ip,'ipv4'):kind===6&&world.check(ip,'ipv6')&&!barred.check(ip,'ipv6')
}

// A plain https name on the usual port, or null.
export function publicURL(v){
 if(typeof v!=='string'||v.length>2048)return null
 let u;try{u=new URL(v)}catch{return null}
 const ok=u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])$/.test(u.hostname)&&!/\.(?:internal|local|localhost)$/.test(u.hostname)
 return ok?u.href:null
}

// The name is looked up once, and the connection goes to exactly the addresses
// that were checked. The certificate still has to belong to the name.
const checked=(host,opts,back)=>lookup(host,{...opts,all:true},(e,list)=>{
 if(e)return back(e)
 if(!list.length||!list.every(a=>isPublic(a.address)))return back(Object.assign(Error('Address refused'),{code:'EREFUSED'}))
 opts.all?back(null,list):back(null,list[0].address,list[0].family)
})
export function post(url,headers,body,{wait=10_000,most=8192}={}){
 return new Promise((done,no)=>{
  const data=Buffer.from(body);let heard=false
  const req=https.request(url,{method:'POST',agent:false,lookup:checked,signal:AbortSignal.timeout(wait),
   headers:{'user-agent':'mcp-events',accept:'application/json','content-type':'application/json',...headers,'content-length':data.length}},res=>{
   heard=true;const parts=[];let size=0
   const end=()=>done({status:res.statusCode,text:Buffer.concat(parts).toString('utf8')})
   res.on('data',d=>{size+=d.length;if(size>most){end();res.destroy()}else parts.push(d)})
   res.on('end',end);res.on('error',no)
  })
  // Some answers, like a switch to another protocol, end without being one.
  req.on('close',()=>{if(!heard)no(Object.assign(Error('No answer'),{code:'ENOANSWER'}))})
  req.on('error',no);req.end(data)
 })
}

// Standard Webhooks: the receiver checks who sent a note and when.
export const secretOK=v=>typeof v==='string'&&/^whsec_[A-Za-z0-9+/]{32,88}={0,2}$/.test(v)&&(n=>n>=24&&n<=64)(Buffer.from(v.slice(6),'base64').length)
export const sign=(secrets,id,stamp,body)=>secrets.map(s=>'v1,'+createHmac('sha256',Buffer.from(s.slice(6),'base64')).update(id+'.'+stamp+'.'+body).digest('base64')).join(' ')
