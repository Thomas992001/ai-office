// Notices that come while the page is closed. The maker of the browser delivers
// them, and the server seals what they say for this one browser. The switch
// belongs to this browser and to the person who turned it on.
import {tr,keep,wait,workerURL} from './util.js'
import {lang} from './lang.js'
import {S,api,myReviews,asksForMe,dueSaved} from './store.js'

export const ios=/iP(?:hone|ad|od)/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1
export const fromHome=()=>navigator.standalone===true||matchMedia('(display-mode: standalone)').matches
export const canPush=()=>!!S.pushSupported&&isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&typeof Notification!=='undefined'
// An iPhone only offers this to a page that was opened from the home screen.
export const needsHome=()=>!!S.pushSupported&&ios&&!canPush()
export const pushing=()=>canPush()&&Notification.permission==='granted'&&keep.get('push')===S.me

const plain=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
const wish=()=>({every:keep.get('notifyAll',false),quiet:keep.get('notifyQuiet',false),lang})
const mine=async()=>'serviceWorker' in navigator?navigator.serviceWorker.getRegistration('/'):null
async function address(key,anew){
 await navigator.serviceWorker.register(workerURL())
 const {pushManager:post}=await navigator.serviceWorker.ready,room=plain(key),old=await post.getSubscription(),was=old?.options?.applicationServerKey
 if(old&&!anew&&(!was||String(new Uint8Array(was))===String(room)))return old
 await old?.unsubscribe()
 return post.subscribe({userVisibleOnly:true,applicationServerKey:room})
}
async function tell(more={},anew=false){
 const {key}=await api('push'),{endpoint,keys}=(await address(key,anew)).toJSON()
 try{return await api('push',{action:'on',endpoint,p256dh:keys.p256dh,auth:keys.auth,...wish(),...more})}
 // The service gave this address up, so the browser gets another one.
 catch(e){if(e.status===410&&!anew)return tell(more,true);throw e}
}
let told=0
// The permission has to be there already. Says whether the first notice went out.
// An answer that comes too late still counts, so the switch never lies.
export const pushOn=()=>Promise.race([
 tell({hello:true}).then(r=>{told=Date.now();keep.set('push',S.me);keep.set('notify',false);return r.sent}),
 // A browser that never had an address may need half a minute for the first one.
 wait(40000).then(()=>{throw Error(tr`推送服务没有回应，请换个网络再试`)})])
// At every start and now and then: the server should know the address of today.
// At the start, what somebody else left in this browser goes away.
export async function pushSync(start=false){
 if(!pushing())return start?pushRest():null
 if(Date.now()-told<6*3600_000)return
 told=Date.now();try{await tell()}catch{told=0}
}
export const pushSet=()=>api('push',{action:'set',...wish()})
export const pushTest=()=>api('push',{action:'test'})
// Signing out leaves the wish, so the same person has it back after signing in.
async function leave(){
 const reg=await mine();for(const n of await reg?.getNotifications?.()||[])n.close()
 await (await reg?.pushManager?.getSubscription())?.unsubscribe();await reg?.unregister()
}
// A browser that hangs must not keep anybody from signing out.
export async function pushRest(){told=0;await Promise.race([leave().catch(()=>{}),wait(3000)])}
export async function pushOff(){keep.set('push',null);keep.set('notify',false);await pushRest();if(S.pushSupported)await api('push',{action:'off'})}

// What was seen in here needs no notice on the lock screen any more.
const over=tag=>{
 const kind=tag.slice(0,2),id=tag.slice(2)
 return kind==='c-'?!S.reads[id]?.direct:kind==='w-'?!S.reads[id]?.unread:kind==='o-'?!S.own.fresh:tag==='drafts'?!myReviews().length:tag==='asks'?!asksForMe().length&&!S.own.asked.length:tag==='later'?!dueSaved().length:tag==='bye'
}
let soon
export function tidy(){
 if(!pushing()||document.hidden)return
 clearTimeout(soon);soon=setTimeout(async()=>{try{for(const n of await (await mine())?.getNotifications?.()||[])if(over(n.tag))n.close()}catch{}},600)
}
// A notice was tapped while this page was open.
export const onTap=fn=>navigator.serviceWorker?.addEventListener('message',e=>{if(typeof e.data?.open==='string')fn(e.data.open)})
// Earlier versions left a worker that kept old pages. Only the one above stays.
export async function clearWorkers(){for(const r of await navigator.serviceWorker?.getRegistrations?.()||[])if(![r.active,r.waiting,r.installing].some(w=>w?.scriptURL.endsWith('/push-worker.js')))await r.unregister()}
