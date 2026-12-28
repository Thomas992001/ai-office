// A small, safe Markdown subset. Every character is escaped first and only the
// tags below are ever produced, so message text can never become markup.
import {html,tr,raw} from './util.js'
import {clip} from './work.js'

const cap=600
const token=new RegExp([
 '(?<!`)(`{1,3})(?!`)([^\\n]{1,'+cap+'}?)(?<!`)\\1(?!`)',                                      // 1 2 code
 '\\*\\*(?=\\S)([^\\n]{1,'+cap+'}?)(?<=\\S)\\*\\*',                                            // 3 bold
 '~~(?=\\S)([^\\n]{1,'+cap+'}?)(?<=\\S)~~',                                                    // 4 strike
 '(?<![A-Za-z0-9*])\\*(?=[^\\s*])([^*\\n]{1,'+cap+'}?)(?<=[^\\s*])\\*(?![A-Za-z0-9*])',       // 5 italic
 '(?<![\\p{L}\\p{N}_])_(?=[^\\s_])([^_\\n]{1,'+cap+'}?)(?<=[^\\s_])_(?![\\p{L}\\p{N}_])',     // 6 italic
 '!?\\[([^\\]\\n]{1,200})\\]\\((https?:\\/\\/[^\\s()<>]{1,1000}(?:\\([^\\s()<>]{0,200}\\)[^\\s()<>]{0,400})?)\\)', // 7 8 link
 '(https?:\\/\\/[^\\s<>"\'`，。；：！？、（）【】《》「」“”‘’]{1,1000})',                       // 9 address
 '(?:任务|(?<![\\p{L}\\p{N}_])[Tt]ask) ?#(\\d{1,9})(?!\\d)',                                          // 10 task
 '(?<![\\p{L}\\p{N}&/#])#(\\d{1,9})(?![\\p{L}\\p{N}])'                                         // 11 message
].join('|'),'gu')

function address(url,text){
 let end=url.length;while(end&&'.,;:!?)]}\'"'.includes(url[end-1]))end--
 const tail=url.slice(end),open=(url.match(/\(/g)||[]).length,close=(url.match(/\)/g)||[]).length
 const cut=text||!tail||(tail===')'&&open>=close)?'':tail,href=cut?url.slice(0,-cut.length):url
 try{const u=new URL(href);if(!/^https?:$/.test(u.protocol))return html`${url}`}catch{return html`${url}`}
 return html`<a href="${href}" target="_blank" rel="noopener noreferrer nofollow" title="${href}">${text||href.replace(/^https?:\/\/(?:www\.)?/,'').slice(0,80)+(href.length>92?'…':'')}</a>${cut}`
}
function rooms(text,opt){
 const book=opt.refs&&opt.names?.rooms
 if(!book||!text.includes('#'))return html`${text}`
 const out=[];let from=0
 for(const m of text.matchAll(book.pattern)){
  out.push(html`${text.slice(from,m.index)}<button type="button" class="ref" data-act="open" data-id="${book.ids.get(m[1])}">#${m[1]}</button>`)
  from=m.index+m[0].length
 }
 out.push(html`${text.slice(from)}`)
 return html`${out}`
}
function names(text,opt){
 if(!opt.names)return html`${text}`
 const out=[];let from=0
 for(const m of text.matchAll(opt.names.pattern)){
  const kind=opt.names.kinds.get(m[1])
  out.push(html`${rooms(text.slice(from,m.index),opt)}<span class="mention${kind==='me'?' me':kind==='bot'?' ai':''}">@${m[1]}</span>`)
  from=m.index+m[0].length
 }
 out.push(rooms(text.slice(from),opt))
 return html`${out}`
}
export function inline(text,opt={},depth=0){
 if(depth>4)return html`${text}`
 const out=[];let from=0
 for(const m of text.matchAll(token)){
  const at=m.index
  out.push(names(text.slice(from,at),opt))
  if(m[2]!=null)out.push(html`<code>${m[2].trim()||m[2]}</code>`)
  else if(m[3]!=null)out.push(html`<strong>${inline(m[3],opt,depth+1)}</strong>`)
  else if(m[4]!=null)out.push(html`<del>${inline(m[4],opt,depth+1)}</del>`)
  else if(m[5]??m[6])out.push(html`<em>${inline(m[5]??m[6],opt,depth+1)}</em>`)
  else if(m[8])out.push(address(m[8],m[7]))
  else if(m[9])out.push(address(m[9]))
  else if(!opt.refs)out.push(html`${m[0]}`)
  else out.push(m[10]?html`<button type="button" class="ref" data-act="task" data-id="${m[10]}">${m[0].replace(/ ?#/,' #')}</button>`:html`<button type="button" class="ref" data-act="jump" data-id="${m[11]}">#${m[11]}</button>`)
  from=at+m[0].length
 }
 out.push(names(text.slice(from),opt))
 return html`${out}`
}

const words=new Set(('and as assert async await break case catch class const continue def default del delete do done echo elif else end enum export extends false False fi final finally fn for foreach from func function global go if implements import in instanceof int interface is lambda let match mod mut namespace new nil None nonlocal not null or package pass private protected public raise return self static struct super switch then this throw true True try type typeof undefined union unless use using var void while with yield '+
 'select SELECT FROM WHERE JOIN LEFT INNER ON GROUP BY ORDER LIMIT INSERT INTO VALUES UPDATE SET CREATE TABLE AND OR NOT NULL AS').split(' '))
const code=/(\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*|(?<![\w&$])#(?![0-9a-fA-F]{3,8}\b)[^\n]*|--\s[^\n]*)|((?<!\\)"(?:\\.|[^"\\\n])*"|(?<!\\)'(?:\\.|[^'\\\n])*'|(?<!\\)`(?:\\.|[^`\\])*`)|(\b\d[\w.]*\b)|([A-Za-z_]\w*)(\s*\()?/g
export function paint(text,lang=''){
 if(/^(?:text|txt|plain|csv|log|output|md|markdown)$/i.test(lang)||text.length>30000)return html`${text}`
 let from=0;const out=[]
 for(const m of text.matchAll(code)){
  const kind=m[1]!=null?'c':m[2]!=null?'s':m[3]!=null?'n':words.has(m[4])?'k':m[5]?'f':''
  if(!kind)continue
  const word=kind==='f'||kind==='k'?m[4]:m[0]
  out.push(html`${text.slice(from,m.index)}<span class="t-${kind}">${word}</span>`);from=m.index+word.length
 }
 out.push(html`${text.slice(from)}`)
 return html`${out}`
}

// The page reads every line with these. None may start over inside a long row of
// the same sign, or one message could hold up everybody who looks at it.
const fence=/^ {0,3}(`{3,}(?!`)|~{3,}(?!~))(?=[^`]*$) *([\w+#.-]{0,20})/,head=/^(#{1,4}) +(\S.*)$/s,rule=/^ {0,3}([-*_])(?: *\1){2,} *$/
const item=/^( *)(?:([-*+•])|(\d{1,3})[.)、]) +(.*)$/s,quote=/^ {0,3}[>＞] ?(.*)$/s,divider=/^ *(?:\| *)?:?-{2,}:? *(?:\| *:?-{2,}:? *)*(?:\| *)?$/
// “## Title ##” may be closed with the same signs.
const closed=s=>{const n=s.trimEnd().length;let k=n;while(k&&s[k-1]==='#')k--;return s.slice(0,k<n&&s[k-1]===' '?k:n).trimEnd()}
const special=s=>fence.test(s)||head.test(s)||rule.test(s)||item.test(s)||quote.test(s)
const cells=s=>s.trim().replace(/^\||\|$/g,'').split(/(?<!\\)\|/).slice(0,20).map(c=>c.trim().replace(/\\\|/g,'|'))

function list(lines,opt,depth){
 const first=item.exec(lines[0]),base=first[1].length,ordered=!!first[3],rows=[]
 for(const line of lines){
  const m=item.exec(line)
  if(m&&m[1].length<=base+1)rows.push({text:m[4],inner:[]})
  else rows.at(-1).inner.push(line)
 }
 const body=rows.map(({text,inner})=>{
  const box=/^\[([ xX])\] +(.*)$/s.exec(text),min=Math.min(...inner.filter(l=>l.trim()).map(l=>/^ */.exec(l)[0].length),99)
  const more=inner.some(l=>l.trim())?blocks(inner.map(l=>l.slice(Math.min(min,99))),opt,depth+1):''
  return box?html`<li class="todo">${opt.tick?html`<button type="button" class="box${box[1]===' '?'':' on'}" role="checkbox" aria-checked="${String(box[1]!==' ')}" aria-label="${box[2]}" data-act="tick"></button>`:html`<i class="box${box[1]===' '?'':' on'}"></i>`}<span>${inline(box[2],opt)}</span>${more}</li>`:html`<li>${inline(text,opt)}${more}</li>`
 })
 return ordered?html`<ol start="${Number(first[3])}">${body}</ol>`:html`<ul>${body}</ul>`
}
function blocks(lines,opt,depth=0){
 const out=[]
 if(depth>5)return html`${lines.join('\n')}`
 for(let i=0;i<lines.length;){
  const line=lines[i]
  if(!line.trim()){i++;continue}
  let m
  if(m=fence.exec(line)){
   const body=[];i++
   while(i<lines.length&&!(lines[i].trim().startsWith(m[1])&&/^ *[`~]+ *$/.test(lines[i])))body.push(lines[i++])
   i++
   out.push(html`<figure class="code"><figcaption><span>${m[2]||tr`代码`}</span><button type="button" data-act="copycode">${tr`复制`}</button></figcaption><pre><code>${paint(body.join('\n'),m[2])}</code></pre></figure>`);continue
  }
  if(m=head.exec(line)){const n=m[1].length;out.push(raw('<h'+(n+2)+'>'),inline(closed(m[2]),opt),raw('</h'+(n+2)+'>'));i++;continue}
  if(rule.test(line)){out.push(raw('<hr>'));i++;continue}
  if(quote.test(line)){
   const body=[];while(i<lines.length&&quote.test(lines[i]))body.push(quote.exec(lines[i++])[1])
   out.push(html`<blockquote>${blocks(body,opt,depth+1)}</blockquote>`);continue
  }
  if(line.includes('|')&&i+1<lines.length&&divider.test(lines[i+1])&&lines[i+1].includes('-')){
   const top=cells(line),align=cells(lines[i+1]).map(c=>/^:-+:$/.test(c)?'mid':/-:$/.test(c)?'end':''),rows=[];i+=2
   while(i<lines.length&&lines[i].includes('|')&&lines[i].trim())rows.push(cells(lines[i++]))
   const row=(r,tag)=>html`<tr>${top.map((_,n)=>html`${raw('<'+tag+(align[n]?' class="'+align[n]+'"':'')+'>')}${inline(r[n]||'',opt)}${raw('</'+tag+'>')}`)}</tr>`
   out.push(html`<div class="tablewrap"><table><thead>${row(top,'th')}</thead><tbody>${rows.slice(0,200).map(r=>row(r,'td'))}</tbody></table></div>`);continue
  }
  if(m=item.exec(line)){
   const body=[],ordered=!!m[3],base=m[1].length
   while(i<lines.length){
    const next=item.exec(lines[i])
    if(next){if(next[1].length<=base+1&&!!next[3]!==ordered)break;body.push(lines[i++]);continue}
    if(/^ {2,}\S/.test(lines[i])){body.push(lines[i++]);continue}
    // One blank line may sit between two items of the same list.
    if(!lines[i].trim()&&i+1<lines.length&&(/^ {2,}\S/.test(lines[i+1])||(item.test(lines[i+1])&&!!item.exec(lines[i+1])[3]===ordered))){body.push('');i++;continue}
    break
   }
   out.push(list(body,opt,depth));continue
  }
  const body=[];do body.push(lines[i++]);while(i<lines.length&&lines[i].trim()&&!special(lines[i]))
  out.push(html`<p>${body.map((l,n)=>html`${n?raw('<br>'):''}${inline(l,opt)}`)}</p>`)
 }
 return html`${out}`
}
export const markdown=(text,opt={})=>blocks(String(text??'').replace(/\r\n?/g,'\n').replace(/\t/g,'    ').split('\n'),opt)
// The names people can be called by, longest first, so “Kai 2” wins over “Kai”.
// Channels work the same way after #.
const either=names=>[...names].sort((a,b)=>b.length-a.length).map(n=>n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')
// Flips the n-th checkbox, counted from the top as displayed. Null when the text
// and the page do not agree on how many there are, so no other line is changed.
export function tick(text,n,total){
 let inside='',seen=0
 const out=String(text).split('\n').map(line=>{
  const bare=line.replace(/^(?: {0,3}[>＞] ?)+/,''),f=fence.exec(bare.trimStart())
  if(inside){if(f&&f[1].startsWith(inside)&&!f[2])inside='';return line}
  if(f){inside=f[1];return line}
  const m=/^( *(?:[-*+•]|\d{1,3}[.)、]) +\[)([ xX])(\] +.*)$/s.exec(bare)
  return m&&seen++===n?line.slice(0,line.length-bare.length)+m[1]+(m[2]===' '?'x':' ')+m[3]:line
 }).join('\n')
 return n>=0&&n<seen&&seen===total?out:null
}
export function nameBook(list,channels=[]){
 const kinds=new Map(list.map(({name,kind})=>[name,kind])),ids=new Map([...channels].reverse().map(({name,id})=>[name,id]))
 if(!kinds.size)return null
 return {kinds,pattern:new RegExp('@('+either(kinds.keys())+')(?![A-Za-z0-9_])','gu'),
  rooms:ids.size?{ids,pattern:new RegExp('(?<![A-Za-z0-9&/#])#('+either(ids.keys())+')(?![A-Za-z0-9_])','gu')}:null}
}
// One plain line for previews and notifications. Tables keep only their words.
const flatRow=l=>l.includes('--')&&/^[\s|:-]+$/.test(l)?'':l.trim().startsWith('|')?l.split('|').map(c=>c.trim()).filter(Boolean).join(' '):l
// The number counts Chinese characters, Latin letters take half the room.
export const oneLine=(text,n=90)=>clip(String(text??'').slice(0,4000).replace(/```[^\n]*\n?/g,' ').split('\n').map(flatRow).join('\n').replace(/\*\*|~~|`/g,'')
 .replace(/^[^\S\r\n\u2028\u2029]*(?:#{1,4} +|[>＞] ?|[-*+•] +(?:\[[ xX]\] +)?|\d{1,3}[.)、] +)/gm,'').replace(/\s+/g,' ').trim(),2*n)
// A short message of nothing but emoji is shown larger.
export const onlyEmoji=text=>text.length<=24&&/^(?:\s|\p{Extended_Pictographic}|\p{Regional_Indicator}|[\u200d\ufe0f\u20e3]|\p{Emoji_Modifier})+$/u.test(text)&&/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(text)
