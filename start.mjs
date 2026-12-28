import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
// A mistake is said in one line, not as a trace through the program.
const quit=message=>{console.error(message);process.exit(1)};
// Said before the room is loaded: an older Node.js stops there without a clear word.
if(parseInt(process.versions.node)<24)quit('需要 Node.js 24 或更新的版本，这台电脑上是 '+process.version+'。请到 https://nodejs.org/ 下载，装好以后再试一次。');
const {makeRoom}=await import('./server.mjs').catch(e=>quit(e.message));
const command=process.argv[2]||'open', port=Number(process.env.ROOM_PORT||47800);
if(!Number.isInteger(port)||port<1024||port>65535)quit('ROOM_PORT 要是 1024 到 65535 之间的整数。');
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
if(['open','start','serve'].includes(command))fs.mkdirSync(dir,{recursive:true,mode:0o700});
if(command==='serve'){
 let app;
 try{
  // Cookies ignore ports, so every room on this computer has its own name for them.
  app=makeRoom({dir,owner:process.env.ROOM_OWNER||'群主',external:process.env.ROOM_ORIGIN||'',cookie:'room-'+port});
  await app.start(port)
 }catch(e){quit(e.code==='EADDRINUSE'?'端口 '+port+' 已经被别的程序占用。关掉那个程序，或者用环境变量 ROOM_PORT 换一个端口。':'工作群没能启动。'+e.message)}
 fs.writeFileSync(pidfile,String(process.pid),{mode:0o600});
 for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>{app.close();process.exit(0)});
 console.log('工作群 '+url)
}else if(command==='open'||command==='start'){
 const running=await active();
 if(!running){
  const log=fs.openSync(logfile,'w',0o600);
  const proc=spawn(process.execPath,['--no-warnings',here,'serve'],{cwd:path.dirname(here),detached:true,stdio:['ignore',log,log],windowsHide:true});
  fs.closeSync(log);
  let over=false;proc.on('exit',()=>{over=true});proc.on('error',()=>{over=true});
  proc.unref();
  // A busy computer needs its time. When the room gave up, there is nothing to wait for.
  for(let i=0;i<150&&!over;i++){await new Promise(r=>setTimeout(r,200));if(await active())break}
 }
 if(!running&&!await active())quit(fs.readFileSync(logfile,'utf8').trim()||'工作群没能启动。运行 node start.mjs serve 可以看到原因。');
 console.log((running?'工作群已经开着，网址 ':'工作群开好了，网址 ')+url);
 if(command==='open'){
  for(const f of fs.readdirSync(dir))if(/^owner-[0-9a-f]{64}$/.test(f)&&Date.now()-fs.statSync(path.join(dir,f)).mtimeMs>120000)fs.unlinkSync(path.join(dir,f));
  const code=randomBytes(32).toString('base64url');
  const marker=path.join(dir,'owner-'+createHash('sha256').update(code).digest('hex'));
  fs.writeFileSync(marker,'',{mode:0o600,flag:'wx'});
  const dest=url+'/#owner='+code;
  const opener=process.platform==='win32'?'explorer.exe':process.platform==='darwin'?'open':'xdg-open';
  const sub=spawn(opener,[dest],{stdio:'ignore',windowsHide:false});
  sub.on('error',()=>console.error('启动浏览器失败，请核对系统默认浏览器。'));sub.unref();
  for(let i=0;i<35&&fs.existsSync(marker);i++)await new Promise(resolve=>setTimeout(resolve,200));
  if(fs.existsSync(marker)){
   if(process.stdout.isTTY && process.stdin.isTTY){
    console.log('浏览器没有自动进入？请将以下一次性地址复制到本机浏览器。两分钟内有效，切勿转发。');
    console.log(dest);
    console.log('进入后按回车关闭本窗口。');
    process.stdin.resume();
    await new Promise(resolve=>{
     const timer=setTimeout(resolve,113000);
     process.stdin.once('data',()=>{clearTimeout(timer);resolve()});
    });
    process.stdin.pause();
   }else console.log('尚未检测到群主登录，请在本机交互终端运行 npm start 或双击 Open.cmd。');
  }
 }
}else if(command==='stop'){
 const pid=await active();if(pid)process.kill(pid,'SIGTERM');
 console.log(pid?'工作群停了，数据都还在。':'端口 '+port+' 上没有你开着的工作群。')
}else quit('用法：node start.mjs open、start、serve 或 stop');
