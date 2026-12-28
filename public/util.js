// Small shared helpers. Markup is only ever made through `html`, which escapes
// every value, and only ever enters the page through `put` and `make`.
import {lang,look} from './lang.js'

export class Safe{constructor(s){this.s=s}toString(){return this.s}}
const map={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','`':'&#96;'}
export const esc=v=>String(v??'').replace(/[&<>"'`]/g,c=>map[c])
const part=v=>v instanceof Safe?v.s:Array.isArray(v)?v.map(part).join(''):v==null||v===false||v===true?'':esc(v)
export const html=(t,...v)=>new Safe(t.reduce((out,s,i)=>out+s+(i<v.length?part(v[i]):''),''))
// For constant markup written in this project. Never pass anything typed or received.
export const raw=s=>new Safe(s)
export const none=raw('')
// Words in the language of this page, see lang.js. A value may be markup, then the
// whole is. `rich` is for sentences with tags of their own in them.
export const tr=(t,...v)=>{
 const out=look(t,v)
 return v.some(x=>x instanceof Safe||Array.isArray(x))?new Safe(out.map(part).join('')):out.map(x=>x==null||typeof x==='boolean'?'':x).join('')
}
export const rich=(t,...v)=>new Safe(look(t,v,raw).map(part).join(''))

const worker='/push-worker.js',policy=globalThis.trustedTypes?.createPolicy?.('room',{createHTML:s=>s,createScriptURL:s=>{if(s!==worker)throw TypeError('unsafe script');return s}})
// The one script that runs beside the page. It shows notices and nothing else.
export const workerURL=()=>policy?.createScriptURL?policy.createScriptURL(worker):worker
const trusted=v=>{if(!(v instanceof Safe))throw TypeError('unsafe markup');return policy?policy.createHTML(v.s):v.s}
export const put=(el,v)=>{el.innerHTML=trusted(v);return el}
export function make(v){const t=document.createElement('template');t.innerHTML=trusted(v);return t.content.firstElementChild}
// Write only when something changed, so scroll, focus and selection survive.
export function draw(el,v){if(!el||el.drawn===v.s)return false;put(el,v);el.drawn=v.s;return true}
// Keyed list update. Rows whose markup is unchanged keep their element. `leave`
// may take over a row that is no longer listed, to let it go with a movement.
export function patch(el,rows,leave){
 const old=new Map(),keys=new Set(rows.map(r=>r[0])),stay=n=>{while(n?.leaving)n=n.nextElementSibling;return n}
 for(const n of [...el.children]){
  if(n.leaving)continue
  if(keys.has(n.key)&&!old.has(n.key))old.set(n.key,n)
  else if(leave){n.leaving=true;leave(n)}else n.remove()
 }
 let at=stay(el.firstElementChild)
 for(const [key,v] of rows){
  let node=old.get(key)
  if(!node||node.drawn!==v.s){
   const fresh=make(v);fresh.key=key;fresh.drawn=v.s
   if(node){if(at===node)at=fresh;node.replaceWith(fresh)}
   node=fresh
  }
  if(node===at)at=stay(at.nextElementSibling)
  else el.insertBefore(node,at)
 }
}

export const $=(s,el=document)=>el.querySelector(s)
export const $$=(s,el=document)=>[...el.querySelectorAll(s)]
export const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
export function debounce(fn,ms){let t;const f=(...a)=>{clearTimeout(t);t=setTimeout(()=>fn(...a),ms)};f.cancel=()=>clearTimeout(t);return f}
export const wait=ms=>new Promise(r=>setTimeout(r,ms))

// Per-person preferences and drafts in this browser. Storage may be blocked.
export const keep={
 get(k,other=null){try{const v=localStorage.getItem('room.'+k);return v==null?other:JSON.parse(v)}catch{return other}},
 set(k,v){try{v==null?localStorage.removeItem('room.'+k):localStorage.setItem('room.'+k,JSON.stringify(v))}catch{}},
 drop(prefix){try{for(const k of Object.keys(localStorage))if(k.startsWith('room.'+prefix))localStorage.removeItem(k)}catch{}}
}

const pad=n=>String(n).padStart(2,'0')
export const dayKey=(t=Date.now())=>{const d=new Date(t);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())}
export const clock=t=>{const d=new Date(t);return pad(d.getHours())+':'+pad(d.getMinutes())}
// Chinese dates are put together here, with blanks around the numbers. For the
// other languages the browser knows how they look.
const zh=lang==='zh',signs='日一二三四五六',old=d=>d.getFullYear()!==new Date().getFullYear()
const dates=zh?{}:Object.fromEntries(Object.entries({week:{weekday:'short'},day:{month:'short',day:'numeric'},year:{month:'short',day:'numeric',year:'numeric'},long:{weekday:'long',month:'long',day:'numeric'}}).map(([k,o])=>[k,new Intl.DateTimeFormat(lang,o)]))
const plain=d=>dates[old(d)?'year':'day'].format(d)
// 周三, or only 三 where there is no room for more.
export const weekday=(t,tiny=false)=>{const d=new Date(t);return zh?(tiny?'':'周')+signs[d.getDay()]:dates.week.format(d)}
// 12 月 28 日　星期一
export const longDay=d=>zh?(d.getMonth()+1)+' 月 '+d.getDate()+' 日　星期'+signs[d.getDay()]:dates.long.format(d)
// 12/3 or 2025/12/3. Elsewhere Dec 3, which nobody reads as March.
export const short=d=>zh?(old(d)?d.getFullYear()+'/':'')+(d.getMonth()+1)+'/'+d.getDate():plain(d)
export function dayName(t){
 const d=new Date(t),k=dayKey(t)
 if(k===dayKey())return tr`今天`
 if(k===dayKey(Date.now()-86400_000))return tr`昨天`
 return zh?(old(d)?d.getFullYear()+' 年 ':'')+(d.getMonth()+1)+' 月 '+d.getDate()+' 日 '+weekday(d):weekday(d)+', '+plain(d)
}
// One short stamp for lists: 09:40, 昨天, 周三, 12/3
export function when(t){
 if(!t)return ''
 const now=Date.now(),k=dayKey(t)
 if(k===dayKey())return clock(t)
 if(k===dayKey(now-86400_000))return tr`昨天`
 if(now-t>0&&now-t<6*86400_000)return weekday(t)
 return short(new Date(t))
}
export const full=t=>dayName(t)+' '+clock(t)
// English writes “closes today” inside a sentence. Names of days and months stay as they are.
export const mid=s=>lang==='en'?s.replace(/^(?!(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b)[A-Z](?=[a-z])/,c=>c.toLowerCase()):s
export function ago(t){
 const s=(Date.now()-t)/1000
 return s<60?tr`刚刚`:s<3600?tr`${Math.floor(s/60)} 分钟前`:s<86400?tr`${Math.floor(s/3600)} 小时前`:when(t)
}
export const bytes=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(n<10240?1:0)+' KB':(n/1048576).toFixed(n<104857600?1:0)+' MB'
export const count=n=>n>99?'99+':String(n)
export async function copy(text){
 try{await navigator.clipboard.writeText(text);return true}
 catch{
  const t=document.createElement('textarea');t.value=text;t.className='offscreen';(document.querySelector('dialog[open]')||document.body).append(t);t.select()
  let ok=false;try{ok=document.execCommand('copy')}catch{}
  t.remove();return ok
 }
}
export const touch=()=>matchMedia('(pointer:coarse)').matches
export const narrow=()=>matchMedia('(max-width:819px)').matches
export const mac=()=>/Mac|iPhone|iPad/.test(navigator.platform||navigator.userAgent)
export const calm=()=>matchMedia('(prefers-reduced-motion:reduce)').matches
