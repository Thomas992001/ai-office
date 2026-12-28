// Live meeting speech. Mono, 12 kHz, logarithmic companding, 40 ms per packet.
import {html,tr,make,put,draw,narrow,$} from './util.js'
import {icon} from './icons.js'

const rate=12000,size=480
let active
const table=Float32Array.from({length:256},(_,b)=>((256**((b&127)/127)-1)/255)*(b&128?-1:1))
const encode=x=>(x<0?128:0)|Math.round(Math.log1p(255*Math.min(1,Math.abs(x)))*127/Math.log(256))
const micLabel=(on,text)=>html`${icon(on?'mic':'micoff',17)}<span>${text}</span>`
function panel(){
 const bar=make(html`<section class="voice" aria-label="${tr`会议语音`}"><header><span class="onair" aria-hidden="true"><i></i><i></i><i></i></span><button type="button" class="vinfo" aria-expanded="true"><strong>${tr`会议语音`}</strong><small role="status">${tr`正在连接…`}</small></button><button type="button" class="btn small vmic" disabled>${micLabel(false,tr`开麦`)}</button><button type="button" class="btn small danger vend">${icon('exit',16)}<span>${tr`退出`}</span></button></header>
  <div class="vmore"><div class="vmembers"></div><p>${tr`只有真人成员能加入，由服务器转发，不录音。最多 8 人，同时 3 人说话，每次最长 60 分钟。`}</p></div></section>`)
 document.body.append(bar)
 const more=$('.vmore',bar),info=$('.vinfo',bar)
 const show=on=>{more.hidden=!on;info.setAttribute('aria-expanded',String(on))}
 info.onclick=()=>show(more.hidden);show(!narrow())
 return {bar,info,more,status:$('small',bar),title:$('strong',bar),toggle:$('.vmic',bar),end:$('.vend',bar),members:$('.vmembers',bar)}
}
const release=stream=>stream?.getTracks().forEach(t=>t.stop())
function mute(c){
 ++c.request
 if(c.processor){c.processor.onaudioprocess=null;c.processor.disconnect();c.processor=null}
 c.input?.disconnect();c.input=null
 release(c.stream);c.stream=null
 if(c.socket?.readyState===1)c.socket.send(Uint8Array.of(0))
 c.toggle.classList.remove('on');put(c.toggle,micLabel(false,tr`开麦`));c.status.textContent=tr`已静音`
}
function leave(c,reason){
 if(!c||active!==c)return
 active=null;clearTimeout(c.wait);clearInterval(c.pulse)
 mute(c);c.socket?.close();c.audio?.close().catch(()=>{})
 if(!reason){c.bar.remove();return}
 c.status.textContent=reason;c.title.textContent=tr`语音已断开`
 c.toggle.remove();c.more.remove();c.info.disabled=true;c.bar.classList.add('ended')
 c.end.textContent=tr`关闭`;c.end.onclick=()=>c.bar.remove()
 setTimeout(()=>c.bar.remove(),7000)
}
function capture(c){
 const processor=c.processor=c.audio.createScriptProcessor(1024,1,1),input=c.input=c.audio.createMediaStreamSource(c.stream),filter=c.audio.createBiquadFilter()
 filter.type='lowpass';filter.frequency.value=5000
 input.connect(filter).connect(processor).connect(c.audio.destination)
 const packet=new Uint8Array(size);let pos=0,phase=0,peak=0,tail=0
 processor.onaudioprocess=e=>{
  // The output stays silent. People never hear their own microphone.
  if(c!==active||!c.stream||c.socket.readyState!==1)return
  for(const x of e.inputBuffer.getChannelData(0)){
   phase+=rate
   if(phase<c.audio.sampleRate)continue
   phase-=c.audio.sampleRate;peak=Math.max(peak,Math.abs(x));packet[pos++]=encode(x)
   if(pos!==size)continue
   if(peak>.008)tail=7
   if(tail>0&&c.socket.bufferedAmount<size*5){c.socket.send(packet);c.talk[c.self]=performance.now()}
   tail=Math.max(0,tail-1);peak=pos=0
  }
 }
}
async function toggle(c){
 if(c.stream||c.asking){c.asking=false;mute(c);return}
 const id=++c.request
 c.asking=true;c.status.textContent=tr`请允许使用麦克风`;put(c.toggle,html`<span>${tr`取消`}</span>`)
 try{
  c.audio.resume().catch(()=>{})
  const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1},video:false})
  if(active!==c||id!==c.request||c.socket.readyState!==1){release(stream);return}
  c.stream=stream;c.asking=false
  stream.getAudioTracks()[0].onended=()=>{if(c.stream===stream)mute(c)}
  capture(c);c.socket.send(Uint8Array.of(1))
  c.status.textContent=tr`麦克风已开`;put(c.toggle,micLabel(true,tr`静音`));c.toggle.classList.add('on')
 }catch{
  if(active!==c||id!==c.request)return
  c.asking=false;mute(c);c.status.textContent=tr`无法开麦，仍可以听`
 }
}
function listen(c,data){
 const bytes=new Uint8Array(data),who=bytes[0]
 if(bytes.length!==size+1||!c.list.some(m=>m.slot===who)||who===c.self)return
 c.talk[who]=performance.now()
 const ctx=c.audio,now=ctx.currentTime
 if(ctx.state!=='running'||c.next[who]>now+.24)return
 const buffer=ctx.createBuffer(1,size,rate),out=buffer.getChannelData(0)
 for(let i=0;i<size;i++)out[i]=table[bytes[i+1]]
 const source=ctx.createBufferSource();source.buffer=buffer;source.connect(c.bus)
 const at=c.next[who]>now?c.next[who]:now+.08
 source.start(at);c.next[who]=at+buffer.duration
}
function roster(c,data){
 const {self,members}=JSON.parse(data)
 if(!Array.isArray(members)||!members.some(m=>m.slot===self))throw Error()
 c.self=self;c.list=members;c.title.textContent=tr`语音中，${members.length} 人`
 draw(c.members,html`${members.map(m=>html`<span class="${m.open?'on':''}" title="${m.open?tr`麦克风已开`:tr`已静音`}">${icon(m.open?'mic':'micoff',13)}${m.slot===self?tr`${m.name}（我）`:m.name}</span>`)}`)
 if(c.ready)return
 c.ready=true;clearTimeout(c.wait);c.toggle.disabled=false;c.status.textContent=tr`已静音`
 c.pulse=setInterval(()=>{if(active===c)for(const [i,m] of c.list.entries())c.members.children[i]?.classList.toggle('speaking',m.open&&performance.now()-c.talk[m.slot]<280)},140)
}
export function openVoice(channel){
 if(!/^[\w-]{1,48}$/.test(channel))return
 if(active?.channel===channel){active.more.hidden=false;active.info.setAttribute('aria-expanded','true');active.audio.resume().catch(()=>{});return}
 leave(active);document.querySelector('.voice')?.remove()
 const c=active={channel,...panel(),next:[],talk:[],list:[],request:0}
 c.end.onclick=()=>leave(c);c.toggle.onclick=()=>toggle(c)
 if(!isSecureContext)return leave(c,tr`语音需要 HTTPS 网址`)
 try{
  // Safari only allows audio that starts inside the member's own click.
  const ctx=c.audio=new (window.AudioContext||window.webkitAudioContext)()
  c.bus=ctx.createDynamicsCompressor();c.bus.connect(ctx.destination)
  ctx.resume().catch(()=>leave(c,tr`请重新点一次语音`))
  const url=new URL('/api/voice',location.href);url.protocol=location.protocol==='https:'?'wss:':'ws:';url.searchParams.set('channel',channel)
  const ws=c.socket=new WebSocket(url);ws.binaryType='arraybuffer'
  c.wait=setTimeout(()=>leave(c,tr`连接超时，请重新加入`),12000)
  ws.onmessage=e=>{if(active!==c)return;try{typeof e.data==='string'?roster(c,e.data):listen(c,e.data)}catch{leave(c,tr`语音中断，请重新加入`)}}
  ws.onclose=()=>leave(c,c.ready?tr`已断开，请重新加入`:tr`没能加入，请检查会议状态或网络`)
  ws.onerror=()=>leave(c,tr`没能加入，请检查会议状态或网络`)
 }catch{leave(c,tr`这个浏览器暂不支持语音`)}
}
// The call ends when its meeting does.
export const syncVoice=live=>{if(active&&!live(active.channel))leave(active,tr`会议已收尾，语音已结束`)}
addEventListener('pagehide',()=>leave(active))
addEventListener('offline',()=>leave(active,tr`网络中断，已退出语音`))
document.addEventListener('visibilitychange',()=>{if(document.hidden&&active&&(active.stream||active.asking)){active.asking=false;mute(active)}})
