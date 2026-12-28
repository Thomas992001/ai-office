// QR codes made in the page, so an invitation never visits an outside service.
// ISO/IEC 18004, byte mode, error correction level M, versions 1 to 20.
import {tr} from './util.js'

const perBlock=[0,10,16,26,18,24,16,18,22,22,26,30,22,22,24,24,28,28,26,26,26]
const blocksFor=[0,1,1,1,2,2,4,4,4,5,5,5,8,9,9,10,10,11,13,14,16]
function modules(v){
 let n=(16*v+128)*v+64
 if(v>1){const a=Math.floor(v/7)+2;n-=(25*a-10)*a-55;if(v>6)n-=36}
 return n
}
const capacity=v=>Math.floor(modules(v)/8)-perBlock[v]*blocksFor[v]
const exp=new Uint8Array(512),log=new Uint8Array(256)
for(let i=0,x=1;i<255;i++){exp[i]=exp[i+255]=x;log[x]=i;x<<=1;if(x&256)x^=285}
const times=(a,b)=>a&&b?exp[log[a]+log[b]]:0
export function correction(data,n){
 let gen=[1]
 for(let i=0;i<n;i++){const next=new Array(gen.length+1).fill(0);gen.forEach((g,j)=>{next[j]^=g;next[j+1]^=times(g,exp[i])});gen=next}
 const rest=[...data,...new Array(n).fill(0)]
 for(let i=0;i<data.length;i++){const f=rest[i];if(f)for(let j=0;j<gen.length;j++)rest[i+j]^=times(gen[j],f)}
 return rest.slice(data.length)
}
export const formatBits=mask=>{let r=mask;for(let i=0;i<10;i++)r=(r<<1)^((r>>>9)*0x537);return ((mask<<10)|r)^0x5412}
export const versionBits=v=>{let r=v;for(let i=0;i<12;i++)r=(r<<1)^((r>>>11)*0x1f25);return (v<<12)|r}
const masks=[(x,y)=>(x+y)%2,(x,y)=>y%2,x=>x%3,(x,y)=>(x+y)%3,(x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2,(x,y)=>x*y%2+x*y%3,(x,y)=>(x*y%2+x*y%3)%2,(x,y)=>((x+y)%2+x*y%3)%2]
function spots(v){
 if(v===1)return []
 const n=Math.floor(v/7)+2,step=Math.ceil((v*4+4)/(n*2-2))*2,out=[6]
 for(let p=v*4+10;out.length<n;p-=step)out.splice(1,0,p)
 return out
}
function codewords(bytes,v){
 const bits=[],add=(n,len)=>{for(let i=len-1;i>=0;i--)bits.push(n>>>i&1)},room=capacity(v)
 add(4,4);add(bytes.length,v<10?8:16);for(const b of bytes)add(b,8)
 add(0,Math.min(4,room*8-bits.length));while(bits.length%8)bits.push(0)
 const data=[];for(let i=0;i<bits.length;i+=8)data.push(parseInt(bits.slice(i,i+8).join(''),2))
 for(let pad=236;data.length<room;pad^=236^17)data.push(pad)
 const k=blocksFor[v],e=perBlock[v],total=Math.floor(modules(v)/8),short=k-total%k,size=Math.floor(total/k)-e,parts=[]
 for(let i=0,at=0;i<k;i++){const len=size+(i<short?0:1),d=data.slice(at,at+len);at+=len;parts.push({d,c:correction(d,e)})}
 const out=[]
 for(let i=0;i<=size;i++)for(const p of parts)if(i<p.d.length)out.push(p.d[i])
 for(let i=0;i<e;i++)for(const p of parts)out.push(p.c[i])
 return out
}
function penalty(m){
 const n=m.length;let score=0,dark=0
 const line=get=>{
  for(let i=0;i<n;i++){
   let run=1,s=''
   for(let j=0;j<n;j++){
    s+=get(i,j)
    if(j&&get(i,j)===get(i,j-1)){run++;if(run===5)score+=3;else if(run>5)score++}else run=1
   }
   for(const p of ['10111010000','00001011101'])for(let at=s.indexOf(p);at>=0;at=s.indexOf(p,at+1))score+=40
  }
 }
 line((i,j)=>m[i][j]);line((i,j)=>m[j][i])
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  dark+=m[y][x]
  if(x&&y&&m[y][x]===m[y-1][x]&&m[y][x]===m[y][x-1]&&m[y][x]===m[y-1][x-1])score+=3
 }
 return score+Math.floor(Math.abs(dark*20-n*n*10)/(n*n))*10
}
export function matrix(text){
 const bytes=new TextEncoder().encode(text);let v=1
 while(v<21&&capacity(v)*8<bytes.length*8+4+(v<10?8:16))v++
 if(v>20)throw Error(tr`内容太长，无法生成二维码`)
 const n=v*4+17,grid=Array.from({length:n},()=>new Array(n).fill(0)),fixed=grid.map(r=>r.map(()=>false))
 const set=(x,y,d)=>{if(x>=0&&y>=0&&x<n&&y<n){grid[y][x]=d?1:0;fixed[y][x]=true}}
 for(let i=0;i<n;i++){set(6,i,i%2===0);set(i,6,i%2===0)}
 for(const [cx,cy] of [[3,3],[n-4,3],[3,n-4]])for(let y=-4;y<5;y++)for(let x=-4;x<5;x++){const d=Math.max(Math.abs(x),Math.abs(y));set(cx+x,cy+y,d!==2&&d!==4)}
 const s=spots(v)
 s.forEach((cx,i)=>s.forEach((cy,j)=>{
  if((!i&&!j)||(!i&&j===s.length-1)||(i===s.length-1&&!j))return
  for(let y=-2;y<3;y++)for(let x=-2;x<3;x++)set(cx+x,cy+y,Math.max(Math.abs(x),Math.abs(y))!==1)
 }))
 const format=(mask,m=grid)=>{
  const b=formatBits(mask),bit=i=>b>>>i&1,mark=(x,y,d)=>{m[y][x]=d;fixed[y][x]=true}
  for(let i=0;i<6;i++)mark(8,i,bit(i))
  mark(8,7,bit(6));mark(8,8,bit(7));mark(7,8,bit(8))
  for(let i=9;i<15;i++)mark(14-i,8,bit(i))
  for(let i=0;i<8;i++)mark(n-1-i,8,bit(i))
  for(let i=8;i<15;i++)mark(8,n-15+i,bit(i))
  mark(8,n-8,1)
 }
 format(0)
 if(v>6)for(let i=0,b=versionBits(v);i<18;i++){const d=b>>>i&1,a=n-11+i%3,c=Math.floor(i/3);set(a,c,d);set(c,a,d)}
 const data=codewords(bytes,v);let i=0
 for(let right=n-1;right>0;right-=2){
  if(right===6)right=5
  for(let k=0;k<n;k++)for(let j=0;j<2;j++){
   const x=right-j,y=(right+1&2)===0?n-1-k:k
   if(!fixed[y][x]){grid[y][x]=i<data.length*8?data[i>>>3]>>>7-(i&7)&1:0;i++}
  }
 }
 let best=null
 masks.forEach((f,mask)=>{
  const m=grid.map((r,y)=>r.map((d,x)=>fixed[y][x]?d:d^(f(x,y)===0?1:0)));format(mask,m)
  const score=penalty(m);if(!best||score<best.score)best={m,score,mask}
 })
 return Object.assign(best.m,{mask:best.mask,version:v})
}
// Path data for one dark layer, with the quiet zone included in the view box.
export function qr(text){
 const m=matrix(text);let d=''
 m.forEach((r,y)=>r.forEach((v,x)=>{if(v&&!r[x-1]){let w=1;while(r[x+w])w++;d+='M'+(x+4)+' '+(y+4)+'h'+w+'v1h-'+w+'z'}}))
 return {d,size:m.length+8}
}
