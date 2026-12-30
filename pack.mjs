// The client for members' own computers as one zip, made from the files next to
// this one. The room puts its address in, so nobody has to type it.
import {readFileSync,writeFileSync} from 'node:fs'
import {crc32,deflateRawSync} from 'node:zlib'
import {named} from './assets.mjs'
import {language} from './room.config.mjs'
import {both,isLanguage,tell,told} from './words.mjs'

// What people open has a name they can read and lies on top, the rest is one
// folder down. In the repository the names stay plain ASCII.
export const front={
 zh:{'一键启动.cmd':'Connect-All.cmd','先看这里.txt':'start-here.txt'},
 en:{'Start here.cmd':'Connect-All.cmd','Read me first.txt':'start-here.en.txt'}
}
export const inside=['CLIENT.md','CLIENT.en.md','WORKER.md','WORKER.en.md','AI.md','AI.en.md','agent-worker.mjs','ai.mjs','antigravity.mjs','claude-code.mjs','client.en.mjs','client-lang.mjs','client.mjs','codex-desktop.mjs','local.mjs','pair.mjs','public/lang.js','up.mjs']

export function zip(files,when=new Date()){
 const time=when.getHours()<<11|when.getMinutes()<<5|when.getSeconds()>>1,date=when.getFullYear()-1980<<9|when.getMonth()+1<<5|when.getDate()
 const parts=[],list=[];let at=0
 for(const [path,data] of files){
  const name=Buffer.from(path),body=deflateRawSync(data,{level:9}),h=Buffer.alloc(26)
  // Version, names in UTF-8, deflate, time, date, checksum, both sizes, name.
  h.writeUInt16LE(20,0);h.writeUInt16LE(0x800,2);h.writeUInt16LE(8,4);h.writeUInt16LE(time,6);h.writeUInt16LE(date,8)
  h.writeUInt32LE(crc32(data),10);h.writeUInt32LE(body.length,14);h.writeUInt32LE(data.length,18);h.writeUInt16LE(name.length,22)
  const entry=Buffer.alloc(14);entry.writeUInt32LE(at,10)
  parts.push(Buffer.from('PK\x03\x04','latin1'),h,name,body)
  list.push(Buffer.from('PK\x01\x02\x14\x00','latin1'),h,entry,name)
  at+=30+name.length+body.length
 }
 const end=Buffer.alloc(18),size=list.reduce((n,b)=>n+b.length,0),count=files.length
 end.writeUInt16LE(count,4);end.writeUInt16LE(count,6);end.writeUInt32LE(size,8);end.writeUInt32LE(at,12)
 return Buffer.concat([...parts,...list,Buffer.from('PK\x05\x06','latin1'),end])
}
// The files on top and the windows of the client are in the language of whoever
// downloads it. A name of its own never gets into the .cmd, which stays plain ASCII.
export function clientPack(origin,lang=isLanguage(language)?language:'zh'){
 const read=name=>{const text=readFileSync(new URL(name,import.meta.url),'utf8').replace(/^\uFEFF/,'').replaceAll('\r\n','\n');return name.endsWith('.cmd')?text:named(text)}
 // Notepad and the command window want Windows line ends, and Notepad a mark.
 const windows=(name,text)=>(name.endsWith('.txt')?'\uFEFF':'')+text.replaceAll('\n','\r\n')
 const files=[...Object.entries(front[lang]).map(([name,from])=>[name,windows(name,read(from))]),...inside.map(name=>['app/'+name,read(name)])]
 files.push(['app/room.txt',(origin||'')+'\n'+lang+'\n'])
 return zip(files.map(([name,text])=>['AI-Office-Client/'+name,Buffer.from(text)]))
}
// node pack.mjs <file.zip> [https://address-of-the-room] [zh|en]
if(import.meta.main){
 const args=process.argv.slice(2),lang=isLanguage(args.at(-1))?args.pop():isLanguage(language)?language:'',[file,address]=args,origin=address&&URL.canParse(address)?new URL(address).origin:''
 const say=text=>lang?tell(lang,text):both(text)
 const wrong=!/\.zip$/i.test(file||'')?'用法：node pack.mjs 文件名.zip https://群的网址 zh 或 en':address&&!/^https?:/.test(origin)?'网址要写完整，例如 https://team.example.org':''
 if(wrong){console.error(say(wrong));process.exitCode=1}
 else{writeFileSync(file,clientPack(origin,lang||undefined));console.log(say(origin?told`写好了 ${file}，里面带着 ${origin}，成员不用再输网址。`:told`写好了 ${file}。没有带网址，成员第一次启动时会被问到。`))}
}
