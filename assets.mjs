// Browser files. Flat names from one folder, kept in memory with a validator
// and a compressed copy. A changed file is picked up without a restart.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {brotliCompressSync,gzipSync,constants} from 'node:zlib'
import {name} from './room.config.mjs'
import {languages} from './public/lang.js'

// The pages and guides are written with the standard name. A room with its own
// name gets it here, so the name may hold nothing that means something in code.
const standard=/AI 办公室|AI Office/g
export const fits=v=>/^[\p{L}\p{N}](?:[\p{L}\p{N} ·._-]{0,18}[\p{L}\p{N}])?$/u.test(v)
if(!fits(name)){const told='群名请用 1 至 20 个字，可以有中英文、数字、空格、点和短横线，头尾不能是符号。见 room.config.mjs';throw Object.assign(Error(told),{told})}
export const named=text=>name==='AI 办公室'?text:text.replace(standard,()=>name)

// What stands in the HTML itself, in the manifest and in the worker for notices is
// put into the language of the room here. The rest of a page does it in the browser,
// where everybody has their own.
const books={}
for(const l of Object.keys(languages))if(l!=='zh')books[l]=(await import('./public/'+l+'.js')).default
const fixed=/(?<=[>"'])[^<>"']*[\u4e00-\u9fff][^<>"']*(?=[<"'])/gu
const spoken=(text,l)=>text.replace(/zh-(?:Hans|CN)/,l).replace(fixed,s=>{const word=s.trim();return Object.hasOwn(books[l],word)?s.replace(word,()=>books[l][word]):s})

const types={html:'text/html;charset=utf-8',js:'text/javascript;charset=utf-8',css:'text/css;charset=utf-8',
 svg:'image/svg+xml;charset=utf-8',webmanifest:'application/manifest+json;charset=utf-8',png:'image/png',webp:'image/webp'}
const packed=new Set(['html','js','css','svg','webmanifest']),own=f=>/\.(?:html|webmanifest)$/.test(f)||f==='push-worker.js'

export const accepts=(req,kind)=>(req.headers['accept-encoding']||'').split(',').some(v=>{
 const [name,...more]=v.toLowerCase().split(';').map(s=>s.trim()),q=more.find(s=>s.startsWith('q='))?.slice(2)
 return name===kind&&Number(q??1)>0
})

export function makeAssets(dir,{hosted=false,lang='zh'}={}){
 const cache=new Map()
 const names=new Set(fs.readdirSync(dir).filter(f=>/^[a-z][a-z0-9-]{0,40}\.[a-z]{2,11}$/.test(f)&&types[f.split('.')[1]]))
 function load(name){
  const file=path.join(dir,name),{mtimeMs,size}=fs.statSync(file),old=cache.get(name)
  if(old&&old.mtimeMs===mtimeMs&&old.size===size)return old
  const ext=name.split('.')[1],plain=fs.readFileSync(file),body=packed.has(ext)?Buffer.from(named(lang!=='zh'&&own(name)?spoken(plain.toString('utf8'),lang):plain.toString('utf8'))):plain
  const item={mtimeMs,size,body,type:types[ext],etag:'W/"'+createHash('sha256').update(body).digest('base64url').slice(0,22)+'"'}
  if(packed.has(ext)&&body.length>600){
   item.br=brotliCompressSync(body,{params:{[constants.BROTLI_PARAM_QUALITY]:body.length>150000?5:9}})
   item.gzip=gzipSync(body,{level:9})
  }
  cache.set(name,item)
  return item
 }
 // Browsers compare this with the copy they started from to offer a reload.
 const build=()=>createHash('sha256').update([...names].filter(n=>/\.(?:js|css|html)$/.test(n)&&!n.startsWith('dot.')).sort().map(n=>load(n).etag).join()).digest('hex').slice(0,12)
 function find(route){
  if(route==='/')return 'index.html'
  if(route==='/dot')return hosted?'dot.html':null
  const name=route.slice(1)
  if(!names.has(name)||name.endsWith('.html')||(name.startsWith('dot.')&&!hosted))return null
  return name
 }
 function serve(req,res,name){
  const item=load(name),image=/\.(?:svg|png|webp)$/.test(name)
  res.setHeader('Cache-Control',image?'public, max-age=86400':'no-cache')
  res.setHeader('ETag',item.etag);res.setHeader('Vary','Accept-Encoding')
  if((req.headers['if-none-match']||'').split(',').some(v=>v.trim()===item.etag)){res.writeHead(304);return res.end()}
  const kind=item.br&&accepts(req,'br')?'br':item.gzip&&accepts(req,'gzip')?'gzip':null,body=kind?item[kind]:item.body
  if(kind)res.setHeader('Content-Encoding',kind)
  res.writeHead(200,{'Content-Type':item.type,'Content-Length':body.length})
  res.end(body)
 }
 return {find,serve,build}
}
