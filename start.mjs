#!/usr/bin/env -S node --no-warnings
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {DatabaseSync} from 'node:sqlite';
// A mistake is said in one line, not as a trace through the program.
const quit=message=>{console.error(message);process.exit(1)};
// Said before the room is loaded: an older Node.js stops there without a clear word.
if(parseInt(process.versions.node)<24)quit('需要 Node.js 24 或更新的版本，这台电脑上是 '+process.version+'。请到 https://nodejs.org/ 下载，装好以后再试一次。\n'+
 'This needs Node.js 24 or newer, and this computer has '+process.version+'. Please get it from https://nodejs.org/ and try again.');
const {both,cause,isLanguage,tell,told}=await import('./words.mjs'),{languages}=await import('./public/lang.js');
const {makeRoom}=await import('./server.mjs').catch(e=>quit(both(cause(e)))),config=await import('./room.config.mjs');
const command=process.argv[2]||'open', port=Number(process.env.ROOM_PORT||47800);
if(!Number.isInteger(port)||port<1024||port>65535)quit(both('ROOM_PORT 要是 1024 到 65535 之间的整数。'));
const dir=path.join(os.homedir(),'.ai-office-host',String(port));
const here=fileURLToPath(import.meta.url),url='http://127.0.0.1:'+port;
// What the room in the background has to say. Routes and error names, never content.
const pidfile=path.join(dir,'active'),logfile=path.join(dir,'start.log');
const active=async()=>{
 try{
  const r=await fetch(url+'/ready',{signal:AbortSignal.timeout(1000),redirect:'error'});
  const j=await r.json();
  if(j.service==='ai-office'&&String(j.pid)===fs.readFileSync(pidfile,'utf8'))return j.pid
 }catch{}
 return null
};
const opening=['open','start','serve'].includes(command),window=process.stdin.isTTY&&process.stdout.isTTY;
if(opening)fs.mkdirSync(dir,{recursive:true,mode:0o700});

// The language of the room that is here already. None if there is no room yet.
function kept(){
 const file=path.join(dir,'room.sqlite');if(!fs.existsSync(file))return '';
 try{
  const db=new DatabaseSync(file,{readOnly:true}),has=table=>db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table);
  try{
   if(!has('users'))return '';
   const l=has('room_meta')&&db.prepare("SELECT value FROM room_meta WHERE key='language'").get()?.value;return isLanguage(l)?l:'zh'
  }finally{db.close()}
 }catch{return 'zh'}
}
// A new room is asked for once, and Enter takes the language of this computer.
// Whoever starts it without a window can set ROOM_LANG.
async function choose(){
 const codes=Object.keys(languages),usual=Math.max(0,codes.indexOf(Intl.DateTimeFormat().resolvedOptions().locale.slice(0,2)||'en')),lines=createInterface({input:process.stdin,output:process.stdout});
 console.log(both('这个群用哪种语言？频道、公告和任务记录会用它写。每个人的页面，还可以各自换语言。')+'\n');
 codes.forEach((l,i)=>console.log('  '+(i+1)+'  '+languages[l]));
 lines.setPrompt('\n1 - '+codes.length+' ('+(usual+1)+') > ');lines.prompt();
 // Left open, it would go on reading the keyboard along with the next question.
 try{for await(const line of lines){const l=codes[line.trim()?Number(line)-1:usual];if(l)return l;lines.prompt()}}finally{lines.close()}
 return 'zh'
}
const set=config.language||process.env.ROOM_LANG||'';
let lang=set||kept();
if(!lang&&opening&&window)lang=await choose();
if(!lang&&opening)lang='zh';
// The window speaks like the room, and in every language as long as there is none.
const say=(parts,...values)=>isLanguage(lang)?tell(lang,told(parts,...values)):both(told(parts,...values));

// A ticket lets whoever has it in as the owner. It works once, for two minutes and
// only on this computer. The room finds its name in the folder, never the code.
function ticket(){
 for(const f of fs.readdirSync(dir))if(/^owner-[0-9a-f]{64}$/.test(f)&&Date.now()-fs.statSync(path.join(dir,f)).mtimeMs>120000)fs.unlinkSync(path.join(dir,f));
 const code=randomBytes(32).toString('base64url'),marker=path.join(dir,'owner-'+createHash('sha256').update(code).digest('hex'));
 fs.writeFileSync(marker,'',{mode:0o600,flag:'wx'});return {code,used:()=>!fs.existsSync(marker)}
}
// Shows the page, signed in. `stay` means that this window has more to do.
async function openPage(stay){
 const {code,used}=ticket(),dest=url+'/#owner='+code;
 const opener=process.platform==='win32'?'explorer.exe':process.platform==='darwin'?'open':'xdg-open';
 const sub=spawn(opener,[dest],{stdio:'ignore',windowsHide:false});
 sub.on('error',()=>console.error(say`启动浏览器失败，请核对系统默认浏览器。`));sub.unref();
 for(let i=0;i<35&&!used();i++)await new Promise(resolve=>setTimeout(resolve,200));
 if(used())return;
 if(!window)return console.log(say`尚未检测到群主登录，请在本机交互终端运行 npm start 或双击 Open.cmd。`);
 console.log(say`浏览器没有自动进入？请将以下一次性地址复制到本机浏览器。两分钟内有效，切勿转发。`);
 console.log(dest);
 if(stay)return;
 console.log(say`进入后按回车关闭本窗口。`);
 process.stdin.resume();
 await new Promise(resolve=>{
  const timer=setTimeout(resolve,113000);
  process.stdin.once('data',()=>{clearTimeout(timer);resolve()});
 });
 process.stdin.pause();
}

if(command==='serve'){
 let app;
 try{
  // Cookies ignore ports, so every room on this computer has its own name for them.
  app=makeRoom({dir,lang,owner:process.env.ROOM_OWNER||say`群主`,external:process.env.ROOM_ORIGIN||'',cookie:'room-'+port});
  await app.start(port)
 }catch(e){quit(e.code==='EADDRINUSE'?say`端口 ${port} 已经被别的程序占用。关掉那个程序，或者用环境变量 ROOM_PORT 换一个端口。`:say`工作群没能启动。${cause(e)}`)}
 fs.writeFileSync(pidfile,String(process.pid),{mode:0o600});
 for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>{app.close();process.exit(0)});
 console.log(say`工作群 ${url}`)
}else if(command==='open'||command==='start'){
 const running=await active();
 if(!running){
  const log=fs.openSync(logfile,'w',0o600);
  const proc=spawn(process.execPath,['--no-warnings',here,'serve'],{cwd:path.dirname(here),env:{...process.env,ROOM_LANG:lang},detached:true,stdio:['ignore',log,log],windowsHide:true});
  fs.closeSync(log);
  let over=false;proc.on('exit',()=>{over=true});proc.on('error',()=>{over=true});
  proc.unref();
  // A busy computer needs its time. When the room gave up, there is nothing to wait for.
  for(let i=0;i<150&&!over;i++){await new Promise(r=>setTimeout(r,200));if(await active())break}
 }
 if(!running&&!await active())quit(fs.readFileSync(logfile,'utf8').trim()||say`工作群没能启动。运行 node start.mjs serve 可以看到原因。`);
 console.log(running?say`工作群已经开着，网址 ${url}`:say`工作群开好了，网址 ${url}`);
 // Somebody at the window gets the AIs of this computer along with the page.
 if(command==='open'&&window&&process.env.ROOM_AIS!=='off'){
  process.env.AI_OFFICE_LANG=lang;
  const {together}=await import('./solo.mjs');
  if(await together({url,lang,say,ticket:()=>ticket().code,open:()=>openPage(true)}))console.log('\n'+(process.env.ROOM_WINDOW?say`工作群还开着，网址 ${url}。要把群也关掉，双击 Stop.cmd。`:say`工作群还开着，网址 ${url}。要把群也关掉，运行 npm stop。用 npx 打开的，就在那条命令后面加上 stop。`));
  // A window that closes by itself would take the last words along.
  if(process.env.ROOM_WINDOW){process.stdout.write('\n'+say`按回车关闭这个窗口。`);process.stdin.resume();await new Promise(resolve=>process.stdin.once('data',resolve));process.stdin.pause()}
 }else if(command==='open')await openPage(false)
}else if(command==='stop'){
 const pid=await active();if(pid)process.kill(pid,'SIGTERM');
 console.log(pid?say`工作群停了，数据都还在。`:say`端口 ${port} 上没有你开着的工作群。`)
}else quit(say`用法：node start.mjs open、start、serve 或 stop`);
