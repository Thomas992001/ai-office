import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {html,raw,esc} from '../public/util.js'
import {markdown,nameBook,oneLine,onlyEmoji,tick} from '../public/markdown.js'
import {matrix,correction,formatBits,versionBits} from '../public/qr.js'
import {front,inside} from '../pack.mjs'
import {languages} from '../public/lang.js'

const md=(s,o={refs:true})=>String(markdown(s,o))

test('templates escape every value and only constants stay raw',()=>{
 const bad='"><img src=x onerror=alert(1)>`\''
 assert.equal(String(html`<p title="${bad}">${[bad,null,false,true,0]}</p>`),'<p title="'+esc(bad)+'">'+esc(bad)+'0</p>')
 assert.equal(String(html`${raw('<b>')}${html`<i>${'<'}</i>`}`),'<b><i>&lt;</i>')
 assert.ok(!/[<>"'`]/.test(esc(bad)))
})

test('Markdown never lets message text become markup or a script address',()=>{
 const allowed=/^(?:\/?(?:p|br|strong|em|del|code|pre|figure|figcaption|ul|ol|li|blockquote|hr|table|thead|tbody|tr|th|td|h[3-6]|a|span|button|div|i))$/
 for(const s of ['<script>alert(1)</script>','**<img src=x onerror=alert(1)>**','`<b onclick=x>`','[x](javascript:alert(1))','[x](data:text/html,1)','[<b>](https://a.test/"onmouseover="x)',
  '![x](https://a.test/x.png)','```"><svg onload=x>\n<iframe>\n```','| <u> | b |\n|--|--|\n| <s> | "x" |','> <style>','- [x] <a href=x>','# <h1>','https://a.test/<script>','@<b>','#12<b>','1. <math>']){
  const out=md(s)
  for(const m of out.matchAll(/<([^\s>]*)([^>]*)>/g)){
   assert.match(m[1],allowed,s+' => '+out)
   assert.ok(!/\son\w+=/i.test(m[2].replace(/"[^"]*"/g,'""')),out)
   const link=/href="([^"]*)"/.exec(m[2]);if(link)assert.match(link[1],/^https?:/)
  }
  assert.ok(!/<(?:script|img|iframe|svg|style|b|u|s|h1|math)\b/i.test(out),out)
 }
})

test('Markdown keeps the shapes people and AI clients write',()=>{
 assert.equal(md('**重点**：`a_b` 和 order_no_10'),'<p><strong>重点</strong>：<code>a_b</code> 和 order_no_10</p>')
 assert.equal(md('一\n二'),'<p>一<br>二</p>')
 assert.equal(md('- a\n  - b\n\n3. c'),'<ul><li>a<ul><li>b</li></ul></li></ul><ol start="3"><li>c</li></ol>')
 assert.match(md('见 #12 与任务 #4，颜色 #ff0011'),/data-act="jump" data-id="12".*data-act="task" data-id="4".*#ff0011/)
 assert.match(md('看 https://a.test/x_(y)，好'),/href="https:\/\/a\.test\/x_\(y\)"/)
 assert.match(md('```py\nx=1\n```'),/<figcaption><span>py<\/span>/)
 assert.equal(md('## 标题 ##  \n# C#\n# # '),'<h4>标题</h4><h3>C#</h3><h3>#</h3>')
 assert.equal(md('``a ` b`` 和 `c`` d`'),'<p><code>a &#96; b</code> 和 <code>c&#96;&#96; d</code></p>')
 assert.match(md('```js\nf("a \\" b") /* 没写完\n```'),/<span class="t-f">f<\/span>\(<span class="t-s">&quot;a \\&quot; b&quot;<\/span>\) <span class="t-c">\/\* 没写完<\/span>/)
 assert.match(md('|a|b|\n|-|--|\n|1|2|'),/<p>/);assert.match(md('|a|b|\n|--|--:|\n|1|2|'),/<td class="end">2<\/td>/)
 const names=nameBook([{name:'Kai',kind:'human'},{name:'Kai 2',kind:'me'}])
 assert.equal(md('@Kai 2 和 @Kai，@Kaiser',{names}),'<p><span class="mention me">@Kai 2</span> 和 <span class="mention">@Kai</span>，@Kaiser</p>')
 assert.equal(oneLine('**粗** `a_b`\n- #12 一项'),'粗 a_b #12 一项')
 assert.deepEqual([oneLine('一二三四五',3),oneLine('一二三',3),oneLine('一二🦊',3),oneLine('一二三🦊',3)],['一二三…','一二三','一二🦊','一二三…'])
 // A Latin letter takes half the room, and no word is cut in two.
 assert.deepEqual([oneLine('Compare the two forms',11),oneLine('Compare the two forms',9),oneLine('把 Codex 的回答整理一下',3),oneLine('a'.repeat(60),20)],['Compare the two forms','Compare the two…','把…','a'.repeat(40)+'…'])
 assert.equal(oneLine('结果：\n\n| 来源 | 差值 |\n|:--|--:|\n| 海报 | +18.7 |\n- [x] 完成'),'结果： 来源 差值 海报 +18.7 完成')
 assert.equal(oneLine('\n\n  ## 标题\r\n\r\n\t> 引用\n   1. 第一'),'标题 引用 第一')
 // The server shortens every call as well, so no text may keep it busy.
 const began=performance.now();for(const s of ['\n','\r\n','\u2028','\u2029',' \n','\u3000','|','- ','> \n'])for(let i=0;i<5;i++)oneLine(s.repeat(4000)+'x',120)
 assert.ok(performance.now()-began<400)
 assert.ok(onlyEmoji('👍🏽 🎉')&&!onlyEmoji('12')&&!onlyEmoji('好👍'))
})

test('channel names become links, the longest first, and only where they are written on purpose',()=>{
 const names=nameBook([{name:'Kai',kind:'human'}],[{id:'a',name:'资料'},{id:'b',name:'资料与素材'},{id:'c',name:'<b>"x'},{id:'d',name:'R&D (2)'}])
 const at=s=>[...md(s,{names,refs:true}).matchAll(/data-act="open" data-id="(\w)"/g)].map(m=>m[1]).join('')
 assert.equal(at('发到 #资料与素材，另见 #资料'),'ba');assert.equal(at('#R&D (2) 见'),'d')
 for(const s of ['`#资料`','```\n#资料\n```','x#资料','#灵感'])assert.equal(at(s),'',s)
 assert.ok(!md('#<b>"x',{names,refs:true}).includes('<b>"'))
})

test('ticking a box changes that line only, and nothing when the count differs',()=>{
 const text='清单\n- [ ] a\n  - [x] b\n```\n- [ ] code\n```\n> 1. [ ] c\n- [ ]\n- [y] d',shown=(md(text,{tick:true}).match(/data-act="tick"/g)||[]).length
 assert.equal(shown,3)
 assert.equal(tick(text,0,3),text.replace('[ ] a','[x] a'));assert.equal(tick(text,1,3),text.replace('[x] b','[ ] b'));assert.equal(tick(text,2,3),text.replace('1. [ ] c','1. [x] c'))
 for(const [n,total] of [[3,3],[-1,3],[0,2],[0,4]])assert.equal(tick(text,n,total),null)
})

test('Markdown stays quick on hostile repetition',()=>{
 const from=performance.now()
 for(const s of ['**a ','`a ','[','*a','- ','>','|-','_a ','http://','#1 ','~~~','[a](https://a.test/('])md(s.repeat(Math.floor(24000/s.length)))
 assert.ok(performance.now()-from<6000)
})

test('QR tables and error correction match published values',()=>{
 // “HELLO WORLD” 1-M data and its ten correction codewords.
 assert.deepEqual(correction([32,91,11,120,209,114,220,77,67,64,236,17,236,17,236,17],10),[196,35,39,119,235,215,231,226,93,23])
 assert.deepEqual([0,1,2,3,4,5,6,7].map(m=>formatBits(m).toString(2).padStart(15,'0')),
  ['101010000010010','101000100100101','101111001111100','101101101001011','100010111111001','100000011001110','100111110010111','100101010100000'])
 assert.equal(versionBits(7).toString(2).padStart(18,'0'),'000111110010010100')
 assert.equal(versionBits(8).toString(2).padStart(18,'0'),'001000010110111100')
})

test('QR symbols read back to the same text at several sizes',()=>{
 const tests=[x=>0,(x,y)=>(x+y)%2,(x,y)=>y%2,x=>x%3,(x,y)=>(x+y)%3,(x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2,(x,y)=>x*y%2+x*y%3,(x,y)=>(x*y%2+x*y%3)%2,(x,y)=>((x+y)%2+x*y%3)%2].slice(1)
 const ec=[0,10,16,26,18,24,16,18,22,22,26,30,22],blocks=[0,1,1,1,2,2,4,4,4,5,5,5,8]
 for(const text of ['hi','https://example.test/#invite='+'a'.repeat(43),'林舟 '.repeat(20),'x'.repeat(260)]){
  const m=matrix(text),n=m.length,v=(n-17)/4
  // Mask number from the format bits themselves, then an independent walk.
  let f=0;for(let i=0;i<6;i++)f|=m[i][8]<<i;f|=m[7][8]<<6|m[8][8]<<7|m[8][7]<<8;for(let i=9;i<15;i++)f|=m[8][14-i]<<i
  const mask=(f^0x5412)>>>10&7;assert.equal(mask,m.mask)
  const align=v===1?[]:v<7?[6,n-7]:[6,[0,0,0,0,0,0,0,22,24,26,28,30,32][v],n-7]
  const reserved=(x,y)=>(x<9&&y<9)||(x>n-9&&y<9)||(x<9&&y>n-9)||x===6||y===6||(v>6&&((x>n-12&&y<6)||(y>n-12&&x<6)))||
   align.some(a=>align.some(b=>Math.abs(x-a)<3&&Math.abs(y-b)<3&&!((a===6&&b===6)||(a===6&&b===n-7)||(a===n-7&&b===6))))
  const bits=[];let up=true
  for(let x=n-1;x>0;x-=2,up=!up){if(x===6)x--;for(let k=0;k<n;k++)for(const c of [x,x-1]){const y=up?n-1-k:k;if(!reserved(c,y))bits.push(m[y][c]^(tests[mask](c,y)===0?1:0))}}
  const words=[];for(let i=0;i+8<=bits.length;i+=8)words.push(parseInt(bits.slice(i,i+8).join(''),2))
  const k=blocks[v],e=ec[v],size=Math.floor(words.length/k)-e,long=words.length%k,parts=Array.from({length:k},()=>[]);let at=0
  for(let i=0;i<=size;i++)for(let b=0;b<k;b++)if(i<size||b>=k-long)parts[b].push(words[at++])
  const sums=Array.from({length:k},()=>[]);for(let i=0;i<e;i++)for(let b=0;b<k;b++)sums[b].push(words[at++])
  parts.forEach((d,b)=>assert.deepEqual(correction(d,e),sums[b]))
  const s=parts.flat().map(b=>b.toString(2).padStart(8,'0')).join(''),wide=v<10?8:16,len=parseInt(s.slice(4,4+wide),2);assert.equal(s.slice(0,4),'0100')
  assert.equal(Buffer.from(Array.from({length:len},(_,i)=>parseInt(s.slice(4+wide+i*8,12+wide+i*8),2))).toString(),text)
 }
})

test('the container receives every file the hosted room loads',()=>{
 const root=new URL('../',import.meta.url),read=f=>fs.readFileSync(new URL(f,root),'utf8'),need=new Set(),walk=f=>{
  if(need.has(f))return
  need.add(f);for(const [,m] of read(f).matchAll(/(?:from\s*|import\s*\(?\s*)['"]\.\/([\w-]+\.mjs)['"]/g))walk(m)
 }
 walk('host.mjs')
 // What members download is read from the disk, and words by the name of their
 // language. No import names them.
 const words=Object.keys(languages).filter(l=>l!=='zh').flatMap(l=>['server.'+l+'.mjs','client.'+l+'.mjs','WELCOME.'+l+'.md'])
 for(const f of ['WELCOME.md',...words,...Object.values(front).flatMap(Object.values),...inside])if(!f.startsWith('public/'))need.add(f)
 const copied=read('Dockerfile'),allowed=read('.dockerignore').split(/\r?\n/)
 for(const f of need){assert.ok(copied.includes(f),f+' is missing in the Dockerfile');assert.ok(allowed.includes('!'+f)||allowed.includes('!/'+f),f+' is ignored by Docker')}
 assert.match(copied,/^COPY public\/ /m)
 for(const f of fs.readdirSync(new URL('public/',root)))assert.ok(allowed.some(a=>new RegExp('^!/?public/\\*'+f.slice(f.lastIndexOf('.')).replace('.','\\.')+'$').test(a)||a.replace(/^!\/?/,'')==='public/'+f),'public/'+f+' is ignored by Docker')
})

test('every button on the page has something to do',()=>{
 const dir=new URL('../public/',import.meta.url),all=fs.readdirSync(dir).filter(f=>/\.(?:js|html)$/.test(f)).map(f=>fs.readFileSync(new URL(f,dir),'utf8')).join('\n')
 const names=new Set([...all.matchAll(/(?:data-act="|\b(?:run|want)\(')([\w-]+)/g)].map(m=>m[1]))
 assert.ok(names.size>150)
 for(const n of names)assert.match(all,new RegExp('(?:^|[{,])\\s*(?:async )?'+n+'\\s*[(:]','m'),n+' has no handler')
})

test('page files follow the strict content policy',()=>{
 const dir=new URL('../public/',import.meta.url)
 for(const f of fs.readdirSync(dir).filter(f=>/\.(?:js|html)$/.test(f))){
  const s=fs.readFileSync(new URL(f,dir),'utf8')
  assert.ok(!/\sstyle="/.test(s),f+' has a style attribute');assert.ok(!/<[a-z][^>]*\son\w+=/i.test(s),f+' has an inline handler')
  if(f!=='util.js'&&!f.startsWith('dot'))assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML|document\.write/.test(s),f+' writes markup outside util.js')
 }
})
