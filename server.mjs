import {makeMeetings} from './meetings.mjs';
import {attachVoice} from './voice.mjs';
import {makeTeamwork} from './teamwork.mjs';
import {makeReviews} from './reviews.mjs';
import {makeOwn} from './own.mjs';
import {makeAccounts,hashPassSync,knownPass} from './accounts.mjs';
import {makeActivity} from './activity.mjs';
import {makePeople} from './people.mjs';
import {makeAssets,accepts} from './assets.mjs';
import * as config from './room.config.mjs';
import {cause,isLanguage,speak,tell,told,wanted} from './words.mjs';
import {languages,marks} from './public/lang.js';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { makeDots, dotSchema } from './dot.mjs';
import { makeDotSeats, dotSeatSchema } from './dot-seat.mjs';
import { makePush, pushSchema } from './push.mjs';
import { clientPack } from './pack.mjs';
import { post as callback } from './callback.mjs';
import { makeFiles } from './files.mjs';

const root=fileURLToPath(new URL('.',import.meta.url)), hash=s=>createHash('sha256').update(s).digest('hex');
const id=()=>randomBytes(10).toString('hex'), token=()=>randomBytes(32).toString('base64url'), now=()=>Date.now();
const day=86400_000;
// What went wrong is kept as it was written and put into words where the answer goes out.
const fail=(cond,msg='参数无效',status=400)=>{if(!cond)throw Object.assign(new Error(String(msg)),{status,told:msg})};
const str=(v,n=60)=>{fail(typeof v==='string'&&v.trim().length>0&&v.length<=n&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\u202a-\u202e\u2066-\u2069]/u.test(v),'请检查输入长度或字符');return v.trim()};
function publicData(v){
 fail(!/(?:(?:seat|rda|rdr)_[a-zA-Z0-9_-]{43}|dt_[A-Za-z0-9_-]{22}|sk-[\w-]{20,}|AIza[\w-]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|#(?:owner|invite|reset)=[\w-]{43})/u.test(JSON.stringify(v)),'内容可能包含密钥或邀请，请先移除',422)
}
// Phones write O’Brien where a keyboard writes O'Brien. It is one name.
const nameOf=v=>{const s=str(v,26).normalize('NFKC').replace(/[‘’]/g,"'"); fail(/^[\p{L}\p{N}_ ·.'-]{1,26}$/u.test(s)&&/[\p{L}\p{N}]/u.test(s),'名称可用中英文、数字、空格和短横线');publicData(s);return s};
// For people and AIs. The word that calls everybody is nobody's name.
const calledOf=v=>{const s=nameOf(v);fail(!marks.all.includes(s.toLowerCase()),'这个名字是用来叫所有人的，请换一个');return s};
// Written by hand in the settings file, and part of every address on the pages.
const idOf=v=>{fail(typeof v==='string'&&/^[a-z0-9][a-z0-9_-]{0,39}$/.test(v),'id 只能用小写英文字母、数字、短横线和下划线');return v};
const kindOf=v=>{fail(['codex','claude','gemini','local','other'].includes(v),'客户端（provider）只能是 codex、claude、gemini、local 或 other');return v};
const userId=v=>{fail(v===str(v,48),'标识符格式错误');return v};
function integer(v){const n=Number(v);fail(Number.isSafeInteger(n)&&n>0);return n}
async function read(req,limit=98304){
 const chunks=[];let n=0;
 for await(const x of req){n+=x.length;fail(n<=limit,'内容超过大小上限',413);chunks.push(x)}
 return Buffer.concat(chunks)
}
async function jsonBody(req){
 fail((req.headers['content-type']||'').split(';')[0]==='application/json','需要 JSON',415);
 const buf=await read(req);
 try{const b=JSON.parse(buf);if(b&&typeof b==='object'&&!Array.isArray(b))return b}catch{}
 fail(false,'无效请求')
}
function link(v){
 const s=str(v,1024);let u;
 try{u=new URL(s)}catch{}
 fail(u&&u.protocol==='https:'&&!u.username&&!u.password&&!u.port,'请使用 Google Drive HTTPS 分享链接');
 const ok=u.hostname==='drive.google.com'&&/^\/(?:file\/d\/|drive\/(?:u\/\d+\/)?folders\/)[\w-]{8,}(?:\/(?:view|preview))?\/?$/.test(u.pathname)
   || u.hostname==='docs.google.com'&&/^\/(?:document|spreadsheets|presentation|forms|drawings)\/(?:u\/\d+\/)?d\/(?:e\/)?[\w-]{8,}(?:\/(?:edit|view|preview|viewform|copy))?\/?$/.test(u.pathname);
 fail(ok,'只接受云端硬盘的文件、文件夹或 Google 文档分享链接');
 const key=u.searchParams.get('resourcekey'),gid=u.searchParams.get('gid');
 u.search='';u.hash='';
 if(key&&/^[\w-]{1,128}$/.test(key))u.searchParams.set('resourcekey',key);
 if(gid&&/^\d+$/.test(gid))u.searchParams.set('gid',gid);
 return u.href
}
const hostedDbId=0x41494f31; // "AIO1" in the SQLite application_id field.
function hostedOwner(db,password){
 // Only an empty SQLite database may be seeded. Never adopt an existing local room.
 if(db.prepare('SELECT 1 FROM sqlite_schema LIMIT 1').get()){
  fail(db.prepare('PRAGMA application_id').get().application_id===hostedDbId,'需要独立托管数据库');
  const row=db.prepare("SELECT pass FROM users WHERE id='owner' AND active=1 AND kind='human'").get();
  fail(knownPass(row?.pass),'已有数据库缺少有效群主，拒绝重设');
  return null
 }
 fail(typeof password==='string'&&/^[!-~]{32,160}$/.test(password)&&new Set(password).size>=12,
   '首次启动需要 ROOM_OWNER_PASSWORD，使用密码管理器生成 32 至 160 位随机口令');
 return hashPassSync(password)
}
// A message that holds a file and says nothing else about it.
const onlyFile=(text,name)=>marks.shared.some(w=>text===w+name);
const reactions=['👍','❤️','👀','💡','✅','🎉','😂','👏','🙏','🔥','🤔','➕','🚀','💯','😮','😢'];
export function makeRoom({dir,owner='Owner',external='',starter=true,hosted=false,initialPassword,cookie:cookieBase='room',outward=callback,first=config,lang=first.language||''}={}){
 if(external){const u=new URL(external);fail(u.protocol==='https:'&&external===u.origin,'外部地址必须是纯 HTTPS 域名')}
 if(hosted)fail(external&&dir&&fs.lstatSync(dir).isDirectory(),'托管需要 HTTPS 域名和已有持久卷');
 else if(dir)fs.mkdirSync(dir,{recursive:true,mode:0o700});
 const db=new DatabaseSync(dir?path.join(dir,'room.sqlite'):':memory:');
 const run=(sql,...a)=>db.prepare(sql).run(...a),one=(sql,...a)=>db.prepare(sql).get(...a),many=(sql,...a)=>db.prepare(sql).all(...a);
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const x=fn();db.exec('COMMIT');return x}catch(e){db.exec('ROLLBACK');throw e}};
 const byId=v=>one('SELECT * FROM users WHERE id=? AND active=1',userId(v));
 // Build schema and seed owner atomically. A failed first start can safely retry.
 let files,team,reviews,own,meetings,accounts,activity,people,say,title;
 try{
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000; PRAGMA secure_delete=ON;');
  files=tx(initialize);
 }catch(e){db.close();throw e}
 finally{initialPassword=undefined}
 function initialize(){
 const initialHash=hosted?hostedOwner(db,initialPassword):null;
 const fresh=!one("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='users'");
 db.exec('CREATE TABLE IF NOT EXISTS room_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL)');
 speakUp();
 db.exec('CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT NOT NULL UNIQUE COLLATE NOCASE,kind TEXT,owner TEXT,provider TEXT,active INTEGER DEFAULT 1,pass TEXT,keyhash TEXT UNIQUE,seen INTEGER DEFAULT 0);'+
 'CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,uid TEXT,expires INTEGER);'+
 'CREATE TABLE IF NOT EXISTS invites(hash TEXT PRIMARY KEY,expires INTEGER,used INTEGER DEFAULT 0);'+
 'CREATE TABLE IF NOT EXISTS channels(id TEXT PRIMARY KEY,name TEXT UNIQUE,topic TEXT);'+
 'CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY AUTOINCREMENT,channel TEXT,author TEXT,text TEXT,created INTEGER,reply INTEGER,file INTEGER,link INTEGER,pinned INTEGER DEFAULT 0,edited INTEGER,mentions TEXT);'+
 'CREATE INDEX IF NOT EXISTS channel_msg ON messages(channel,id);'+
 'CREATE TABLE IF NOT EXISTS reacts(mid INTEGER,uid TEXT,emoji TEXT,PRIMARY KEY(mid,uid,emoji));'+
 'CREATE TABLE IF NOT EXISTS tasks(id INTEGER PRIMARY KEY AUTOINCREMENT,channel TEXT,author TEXT,title TEXT,status TEXT,assignee TEXT,created INTEGER);'+
 'CREATE TABLE IF NOT EXISTS links(id INTEGER PRIMARY KEY AUTOINCREMENT,channel TEXT,author TEXT,name TEXT,url TEXT,created INTEGER)');
 db.exec('CREATE TABLE IF NOT EXISTS citations(mid INTEGER PRIMARY KEY, file INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS cite_file ON citations(file)');
 if(hosted){dotSchema(db);dotSeatSchema(db);pushSchema(db)}
 const storage=makeFiles(db,hosted?{maxTotalBytes:96*1024*1024,freeBytes:()=>{
  const {bavail,bsize}=fs.statfsSync(dir);
  return bavail*bsize
 }}:undefined);
 if(!byId('owner'))seed(storage,initialHash);
 team=makeTeamwork({say,db,one,many,run,tx,now,id,integer,fail,str,byId,channel,nameOf,send,under:first.channels.slice(1).map(c=>c.id),
  isMeeting:ch=>!!one('SELECT 1 FROM meetings WHERE channel=?',ch),
  isLive:ch=>!!one("SELECT 1 FROM meetings WHERE channel=? AND status!='done'",ch),
  borrow:(mid,bot,task)=>reviews.asks.open(mid,bot,{task}),reworded:(task,me)=>reviews.reworded(task,me)})
 reviews=makeReviews({say,db,one,many,run,tx,now,integer,fail,str,byId,send,msg,team,files:storage,publicData,
  guard:ch=>meetings.guard(ch),titles:()=>people.all(),aside:(...a)=>own.helped(...a)})
 own=makeOwn({say,db,one,many,run,now,integer,fail,str,byId,models:reviews.models,asks:reviews.asks,
  share:(me,bot,ch,text,model)=>{meetings.guard(channel(ch));return reviews.put(me,bot,ch,text,model)}})
 meetings=makeMeetings({say,db,one,many,run,tx,now,id,integer,fail,str,byId,channel,nameOf,send,team,reviews})
 accounts=makeAccounts({say,title,db,one,many,run,tx,token,now,fail,str,byId,nameOf:calledOf,fresh})
 activity=makeActivity({say,db,one,many,run,tx,now,integer,fail,str,byId,msg})
 people=makePeople({db,one,many,run,now,integer,fail,str,byId})
 return storage
 }
 // The room writes in one language: files, polls, tasks, minutes. It is settled when
 // the room is made and stays, unless the settings name another one. Rooms from
 // before that speak Chinese. What people see on their page is up to each of them.
 function speakUp(){
  if(lang&&!isLanguage(lang)){const t=told`room.config.mjs 里的 language（或环境变量 ROOM_LANG）只能是 ${Object.keys(languages).join(' / ')}`;throw Object.assign(Error(String(t)),{told:t})}
  const kept=one("SELECT value FROM room_meta WHERE key='language'")?.value;
  lang||=isLanguage(kept)?kept:'zh';
  run("INSERT INTO room_meta(key,value) VALUES('language',?1) ON CONFLICT(key) DO UPDATE SET value=?1 WHERE value!=?1",lang);
  say=speak(lang);title=tell(lang,config.name)
 }
 function channel(v){fail(one('SELECT * FROM channels WHERE id=?',userId(v)),'频道不存在',404);return v}
 function send(channel,author,text,{file=null,reply=null,link=null,mentions=[],pinned=0}={}){
  return run('INSERT INTO messages(channel,author,text,created,reply,file,link,mentions,pinned) VALUES(?,?,?,?,?,?,?,?,?)',channel,author,text,now(),reply,file,link,JSON.stringify(mentions),pinned).lastInsertRowid
 }
 function format(m){
  const citation=one('SELECT file FROM citations WHERE mid=?',m.id),spoken=team.spokenOf(m.id),works=spoken?team.works(m.id).map(t=>({id:t.id,...(t.was===null?{}:{more:true})})):[];
  const sent=!spoken&&one('SELECT task FROM ai_jobs WHERE source=? AND task IS NOT NULL',m.id);
  const about=sent||one('SELECT task FROM task_posts WHERE mid=?',m.id)
  return {...m,...(citation?{citation:citation.file}:{}),...(about?{task:about.task}:{}),...(works.length?{works}:{}),dispatch:!!sent,review:reviews.credit(m.id)||null,mentions:JSON.parse(m.mentions),reactions:many('SELECT uid,emoji FROM reacts WHERE mid=?',m.id)}
 }
 function msg(i){const m=one('SELECT * FROM messages WHERE id=?',integer(i));fail(m,'消息不存在',404);return m}
 // What a message gives the sender's own AIs to do, as the page showed it.
 function given(ch,b){
  if(b.work==null||b.work==='')return null;
  fail(!one('SELECT 1 FROM meetings WHERE channel=?',ch),'会内分工请通过纪要确认',409);
  return {title:b.work,task:b.task??null}
 }
 // Calling everyone is fine in a big room. AI seats cost quota, so they stay at twelve.
 const calls=v=>Array.isArray(v)&&v.length<=100&&v.every(byId)&&v.filter(id=>byId(id).kind==='bot').length<=12
 function seed(files,initialHash){
  if(hosted)db.exec('PRAGMA application_id='+hostedDbId);
  run("INSERT INTO users(id,name,kind,pass) VALUES('owner',?,'human',?)",calledOf(owner),initialHash);
  run("INSERT INTO users(id,name,kind) VALUES('system',?,'system')",say`工作台`);
  // Nothing is kept of a room whose settings have a mistake, and the mistake is named.
  const wrong=t=>{throw Object.assign(Error(String(t)),{told:t})};
  const put=(item,fn,about)=>{try{fn()}catch(e){wrong(about(item.name||item.id||'',e.code==='ERR_SQLITE_ERROR'?told`id 和名字都不能重复`:cause(e)))}};
  // The standard names and topics are known in every language. Own words stay as they are.
  for(const s of first.seats)put(s,()=>run("INSERT INTO users(id,name,kind,owner,provider) VALUES(?,?,'bot','owner',?)",idOf(s.id),calledOf(tell(lang,s.name)),kindOf(s.provider)),(name,why)=>told`room.config.mjs 里的席位“${name}”有问题。${why}`);
  if(first.channels[0]?.id!=='general')wrong(told`room.config.mjs 里第一个频道的 id 必须是 general`);
  for(const c of first.channels)put(c,()=>run('INSERT INTO channels(id,name,topic) VALUES(?,?,?)',idOf(c.id),nameOf(tell(lang,c.name)),c.topic?str(tell(lang,c.topic),120):''),(name,why)=>told`room.config.mjs 里的频道“${name}”有问题。${why}`);
  if(starter){
   const guide=['WELCOME.'+lang+'.md','WELCOME.md'].map(n=>path.join(root,n)).find(n=>fs.existsSync(n));
   const file=files.add({channel:'general',author:'system',name:say`团队协作指南.md`,buffer:fs.readFileSync(guide)});
   send('general','system',tell(lang,first.welcome),{file:file.id,pinned:1});
  }
 }
 const tickets=new Map(),streams=new Map(),take=(...a)=>fail(accounts.limiter.take(...a),'操作太频繁，请稍等片刻再试',429);
 const assets=makeAssets(path.join(root,'public'),{hosted,lang});
 function boot(){
  fail(!hosted,'托管模式不接受本机登录链接',403);
  tickets.clear(); const x=token();tickets.set(hash(x),now()+120000);return x
 }
 const push=(line,to)=>{for(const [r,s] of streams){if(!s.check()){streams.delete(r);r.end()}else if(!to||to(s.uid))r.write(line)}};
 const announce=()=>{push('data: changed\n\n');seats?.wake();alerts?.changed()};
 // Light, named signals. They never carry message text and cause no refetch.
 const emit=(name,data,to)=>push('event: '+name+'\ndata: '+JSON.stringify(data)+'\n\n',to);
 // Something moved in a private room. Only the people in it hear about it.
 const quietly=()=>{const list=own.news();for(const uid of list)emit('own',{},to=>to===uid);if(list.length){seats?.wake();alerts?.changed()}};
 const online=()=>[...new Set([...streams.values()].map(s=>s.uid))];
 // What a person has tried already, for the first steps on the page. Once true
 // it stays true, so the tables are asked for newcomers only.
 const tried=new Map();
 const began=uid=>{
  const t=tried.get(uid)||{};
  t.said||=!!one('SELECT 1 FROM messages WHERE author=? LIMIT 1',uid);
  t.asked||=!!one('SELECT 1 FROM ai_jobs WHERE author=?1 UNION ALL SELECT 1 FROM ai_asks WHERE asker=?1 UNION ALL SELECT 1 FROM own_talks WHERE owner=?1 LIMIT 1',uid);
  tried.set(uid,t);return t
 };
 const dots=hosted?makeDots({say,one,many,run,tx,hash,token,now,fail,take,jsonBody,send:(ch,...args)=>{meetings.guard(ch);return send(ch,...args)},announce}):null;
 // What an AI may work on now. A client on a personal plan gets less.
 function inbox(bot,plan){
  const {news,...work}=reviews.incoming(bot,plan);if(news)announce();
  work.jobs=[...tx(()=>own.incoming(bot,plan)),...work.jobs];quietly();return work
 }
 // Progress and answers. Nothing from a private room is anybody else's business.
 function handIn(bot,b){
  if(own.holds(b.id)){const out=tx(()=>own.worker(bot,b));if(b.action==='draft')reviews.pulse(bot.id,b.model);quietly();return {...out,hushed:true}}
  const out=reviews.worker(bot,b);
  if(b.action==='heartbeat'&&b.model===''){own.detach(bot.id);quietly()}
  return b.action==='watch'?{...out,hushed:true}:out
 }
 const seats=hosted?makeDotSeats({say,lang,title,one,many,run,tx,hash,token,now,id,fail,byId,nameOf:calledOf,publicData,read,take,log:accounts.log,external,post:outward,reviews,own,
  inbox:bot=>inbox(bot,1).jobs,handIn,changed:()=>{voice.refresh();announce()}}):null;
 // For people whose page is closed.
 const alerts=hosted?makePush({lang,one,many,run,now,fail,byId,take,external,post:outward,activity,open:key=>[...streams.values()].some(s=>s.key===key)}):null;
 const tick=setInterval(()=>{push(': tick\n\n');accounts.limiter.sweep();seats?.wake();alerts?.changed()},18000);tick.unref();
 let origin=hosted?external:'';
 // A body that never comes holds a place. A stranger gets ten seconds for it, and
 // when very many wait at once, the one that waited longest has to go.
 const slow=new Set(),uploading=new Set(),drop=r=>{if(slow.delete(r)&&!r.complete)r.socket.destroy()};
 function awaited(req){
  if(!(Number(req.headers['content-length'])>0||req.headers['transfer-encoding']))return;
  slow.add(req);const timer=setTimeout(drop,10000,req);timer.unref();
  req.once('close',()=>{clearTimeout(timer);slow.delete(req)});
  if(slow.size>200)drop(slow.values().next().value)
 }
 // Somebody else may have used this account. Whatever was connected from it has to
 // be connected again: its AIs, the Dot and the browser that reminds.
 function unpair(uid){
  for(const b of many("SELECT id,name,keyhash,provider FROM users WHERE owner=? AND kind='bot' AND active=1",uid))if(b.keyhash||b.provider==='dot'){
   reviews.detach(b.id);own.detach(b.id);seats?.drop(b.id);
   run('UPDATE users SET keyhash=NULL,seen=0 WHERE id=?',b.id);accounts.log('bot-unpaired',uid,b.id,b.name)
  }
  dots?.forget(uid);seats?.forget(uid);quietly();announce()
 }
 const cookieName=(hosted?'__Host-':'')+cookieBase+'=',deviceName=(hosted?'__Host-':'')+cookieBase+'-device=';
 const sockets=external?' '+external.replace(/^http/,'ws'):'';
 const policy=p=>"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' "+origin.replace(/^http/,'ws')+sockets+
  "; manifest-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"+(p==='/'?"; require-trusted-types-for 'script'; trusted-types room":'');
 const server=http.createServer(async(req,res)=>{
  awaited(req);
  const json=(obj,status=200)=>{
   let body=Buffer.from(JSON.stringify(obj));const head={'Content-Type':'application/json; charset=utf-8'};
   if(body.length>1400&&accepts(req,'gzip')){body=gzipSync(body,{level:5});head['Content-Encoding']='gzip';head.Vary='Accept-Encoding'}
   res.writeHead(status,head);res.end(body)
  };
  for(const [k,v] of [['Cache-Control','no-store'],['X-Content-Type-Options','nosniff'],['Referrer-Policy','no-referrer'],['X-Frame-Options','DENY'],
   ['X-Robots-Tag','noindex, nofollow'],['Cross-Origin-Opener-Policy','same-origin'],['Cross-Origin-Resource-Policy','same-origin'],
   ['Permissions-Policy','microphone=(self), camera=(), geolocation=(), payment=(), usb=(), display-capture=(), browsing-topics=()'],
   ['Content-Security-Policy',policy()]])res.setHeader(k,v);
  let route='';
  try{
   const host=req.headers.host,local=!hosted&&host===origin.slice(7), remote=!!external&&'https://'+host===external;
   // People type localhost. The room answers on one exact name only.
   if(!hosted&&req.method==='GET'&&req.url==='/'&&host===origin.slice(7).replace('127.0.0.1','localhost')){res.writeHead(302,{Location:origin+'/'});return res.end()}
   fail(local||remote,'域名未启用',403);
   if(hosted){
    fail(req.url.startsWith('/')&&!req.url.startsWith('//'),'不支持的地址',400);
    res.setHeader('Strict-Transport-Security','max-age=31536000')
   }
   const url=new URL(req.url,origin),p=url.pathname,q=url.searchParams;
   fail(url.origin===origin,'不支持的地址',400);route=p;
   const abroad=!!seats?.serves(p);
   if(hosted&&req.headers.origin!==undefined)fail(req.headers.origin===external||abroad&&req.headers.origin==='https://chatgpt.com','来源不匹配',403);
   const post=req.method==='POST';
   fail(post||req.method==='GET','不支持的请求',405);
   if(abroad)return await seats.handle({req,res,p,post,json});
   if(hosted)fail(!['/ready','/api/bootstrap','/api/password'].includes(p),'没有此资源',404);
   if(!post&&local&&p==='/ready')return json({service:'ai-office',pid:process.pid});
   // ChatGPT sends people here to connect their Dot, maybe in a window it keeps an
   // eye on. The page signs them in as usual and asks.
   const asking=hosted&&!post&&p==='/oauth/authorize',asset=!post&&assets.find(asking?'/':p);
   if(asset){
    if(p==='/'||asking)res.setHeader('Content-Security-Policy',policy('/'));
    if(asking)res.setHeader('Cross-Origin-Opener-Policy','unsafe-none');
    return assets.serve(req,res,asset)
   }
   const bearer=req.headers.authorization,entrance=['/api/bootstrap','/api/login','/api/join','/api/recover'].includes(p);
   if(req.headers.origin)fail(req.headers.origin===(local?origin:external),'来源不匹配',403);
   if(post&&(!bearer||(hosted&&entrance)))fail(req.headers['x-room']==='1'&&req.headers.origin===(local?origin:external),'请从工作群页面操作',403);
   const cookies=(req.headers.cookie||'').split(';').map(s=>s.trim()),crumb=name=>cookies.find(x=>x.startsWith(name))?.slice(name.length);
   const cookie=crumb(cookieName),key=hash(cookie||'');
   if(p.startsWith('/api/dot/')){
    fail(hosted,'没有此资源',404);
    fail(!bearer,'请使用独立浏览器配对',403);
    if(!['/api/dot/settings','/api/dot/seat'].includes(p))return await dots.handle({req,res,p,post,json,humanCookie:cookie})
   }
   const direct=local&&!req.headers['x-forwarded-for']&&!req.headers['forwarded'];
   const enter=uid=>{
    // This browser loses its former cookie here. Nobody could end that sign-in any
    // more, and its notices would go on to whoever sits here now.
    accounts.close('hash=?',key);
    const s=accounts.open(uid,req.headers['user-agent'],crumb(deviceName)),rest='; Path=/; HttpOnly; SameSite=Strict; Max-Age=',end=remote?'; Secure':'';
    res.setHeader('Set-Cookie',[cookieName+s.key+rest+1209600+end,deviceName+s.device+rest+15552000+end]);
    announce();json({ok:true})
   };
   if(post&&entrance){
    const b=await jsonBody(req);
    if(p==='/api/bootstrap'){
     const h=hash(str(b.code,100));
     if(dir&&direct){
      try{
       const ticketPath=path.join(dir,'owner-'+h);
       const age=now()-fs.statSync(ticketPath).mtimeMs;
       fs.unlinkSync(ticketPath);
       if(age>=0&&age<120000)tickets.set(h,now()+1000)
      }catch{}
     }
     fail(direct&&tickets.get(h)>now(),'本机链接已失效，请重新打开启动器',403);
     tickets.delete(h);return enter('owner')
    }
    accounts.attempt({lane:local?'local':'remote',device:crumb(deviceName),name:typeof b.name==='string'?b.name.trim():'',
     address:hosted?String(req.headers['x-real-ip']||'').slice(0,64):''});
    if(p==='/api/recover'){
     const code=str(b.code,128);
     if(b.check===true)return json({name:accounts.resetFor(code).name});
     const uid=await accounts.recover(code,b.password);
     if(b.apart===true)unpair(uid);
     return enter(uid)
    }
    if(p==='/api/join'){
     const h=hash(str(b.code,128));
     const valid=()=>one('SELECT 1 FROM invites WHERE hash=? AND used=0 AND expires>?',h,now());
     fail(valid(),'邀请已失效或已使用',403);
     if(b.check===true)return json({ok:true,host:byId('owner').name});
     const name=calledOf(b.name),uid=id(),secret=await accounts.seal(accounts.newPassword(b.password,name));
     tx(()=>{fail(valid(),'邀请已使用',403);
       fail(!one('SELECT 1 FROM users WHERE name=?',name),'名称已使用',409);
       run("INSERT INTO users(id,name,kind,pass) VALUES(?,?,'human',?)",uid,name,secret);
       run('UPDATE invites SET used=1 WHERE hash=?',h);
       activity.welcome(uid);accounts.log('joined',uid,uid)});
     return enter(uid)
    }
    const name=nameOf(b.name),pw=str(b.password,160);fail(pw.length>=10,'登录口令至少 10 个字符');
    const uid=await accounts.signIn(name,pw,b.otp);
    accounts.log('login',uid,uid);
    return enter(uid)
   }
   const auth=()=>bearer?one("SELECT * FROM users WHERE keyhash=? AND kind='bot' AND active=1",hash(bearer.match(/^Bearer (seat_[\w-]{43})$/)?.[1]||'')):
     one('SELECT users.* FROM users JOIN sessions ON users.id=sessions.uid WHERE hash=? AND expires>? AND active=1',key,now());
   const me=auth();fail(me,'请登录工作群',401);slow.delete(req);
   const self=me.id,admin=self==='owner',human=me.kind==='human';
   if(now()-me.seen>15000)run('UPDATE users SET seen=? WHERE id=?',now(),self);
   if(human)accounts.touch(key,self,req.headers['user-agent']);
   if(!post){
    if(p==='/api/events'){
     fail(human&&streams.size<160,'连接数已达上限',429);
     const mine=[...streams].filter(([,s])=>s.uid===self);
     if(mine.length>=8){streams.delete(mine[0][0]);mine[0][0].end()}
     res.writeHead(200,{'Content-Type':'text/event-stream','X-Accel-Buffering':'no'});
     res.write(': ready\n\n');
     if(!mine.length)emit('presence',{online:[...online(),self]});
     streams.set(res,{uid:self,key,check:()=>!!auth()});
     res.on('close',()=>{if(streams.delete(res)&&!online().includes(self))emit('presence',{online:online()})});return
    }
    take('get:'+self,600,20);
    if(p==='/api/dot/settings')return json(dots.settings(self));
    if(p==='/api/dot/seat'&&human)return json(seats.view(self));
    if(p==='/api/push'&&human&&hosted)return json(alerts.view(key));
    if(p==='/api/worker'){
     const plan=q.get('mine')!=='1'?0:q.get('own')==='1'?2:1,work=inbox(me,plan);
     return json(plan===2?{...work,own:true}:work)
    }
    if(p==='/api/state'){
     const profiles=people.all(),here=new Set(online());
     return json({me:self,external,hosted,dotSupported:hosted&&human,pushSupported:hosted&&human,maxTotalBytes:files.maxTotalBytes,channels:team.channels(),
      users:reviews.users().map(u=>({...u,...profiles.get(u.id),online:here.has(u.id),...(u.provider==='dot'?{wakes:!!seats?.listens(u.id)}:{})})),jobs:human?reviews.summary(me):[...own.rows(me),...reviews.summary(me)],tasks:team.tasks(),meetings:meetings.list(),
      citations:many('SELECT c.file,c.mid,m.channel FROM citations c JOIN messages m ON m.id=c.mid ORDER BY c.mid DESC LIMIT 2000'),
      files:files.list().map(f=>({...f,reviewer:one('SELECT j.reviewer FROM ai_jobs j JOIN messages m ON m.id=j.result WHERE m.file=?',f.id)?.reviewer})),
      links:many('SELECT * FROM links ORDER BY id DESC'),
      ...(human?{asks:reviews.asks.summary(self),reach:reviews.asks.reach(self),manners:reviews.asks.mine(self),models:reviews.models.mine(self),own:own.summary(self),votes:activity.undecided(self),reads:activity.summary(self),previews:activity.previews(),saved:activity.saved(self),began:began(self),reactions,build:assets.build(),hasPassword:!!me.pass}:{})})
    }
    if(p==='/api/messages'){
     const asc=q.has('after'),around=q.has('around')?integer(q.get('around')):0;
     let rows,root;
     if(q.has('thread')&&human)({root,rows}=activity.thread(integer(q.get('thread'))));
     else{
      let query='SELECT * FROM messages m WHERE 1=1',args=[];
      if(q.has('channel')){query+=' AND channel=?';args.push(channel(q.get('channel')))}
      if(q.has('q')){take('find:'+self,40,2);query+=' AND instr(lower(text), lower(?))>0';args.push(str(q.get('q'),120))}
      if(q.has('from')){query+=' AND author=?';args.push(userId(q.get('from')))}
      if(q.get('has')==='file')query+=' AND (file IS NOT NULL OR link IS NOT NULL)';
      if(q.get('pinned')==='1')query+=' AND pinned=1';
      if(q.get('mentions')==='1'){query+=' AND EXISTS (SELECT 1 FROM json_each(mentions) WHERE value=?)';args.push(self)}
      if(q.get('inbox')==='1'){
       query+=" AND author NOT IN ('system',?) AND (author NOT IN (SELECT id FROM users WHERE owner=?) OR EXISTS(SELECT 1 FROM ai_jobs j WHERE j.result=m.id AND j.auto=1)) AND (EXISTS (SELECT 1 FROM json_each(mentions) WHERE value=?) OR EXISTS (SELECT 1 FROM messages r WHERE r.id=m.reply AND r.author=?))";
       args.push(self,self,self,self)
      }
      if(q.get('saved')==='1'){query+=' AND id IN (SELECT mid FROM saved_messages WHERE uid=?)';args.push(self)}
      if(q.has('before')){query+=' AND id<?';args.push(integer(q.get('before')))}
      if(asc){query+=' AND id>?';args.push(q.get('after')==='0'?0:integer(q.get('after')))}
      const limit=Math.min(100,integer(q.get('limit')||60));
      if(around){
       const half=Math.ceil(limit/2);
       rows=[...many(query+' AND id<=? ORDER BY id DESC LIMIT ?',...args,around,half).reverse(),...many(query+' AND id>? ORDER BY id LIMIT ?',...args,around,half)]
      }else{
       rows=many(query+(asc?' ORDER BY id LIMIT ?':' ORDER BY id DESC LIMIT ?'),...args,limit);
       if(!asc)rows.reverse()
      }
     }
     const messages=rows.map(format);
     if(!human)return json({messages});
     const ids=rows.map(m=>m.id);
     return json({messages,threads:activity.threads(ids),polls:activity.polls(self,ids),...(root?{root}:{}),...(q.has('channel')?{readers:activity.readers(q.get('channel'))}:{})})
    }
    if(p==='/api/own'&&human){const out=tx(()=>own.view(me,q));quietly();return json(out)}
    if(p==='/api/tasks'&&human)return json({events:team.history(q.get('id'))});
    if(p==='/api/account'&&human)return json(accounts.view(me,key));
    if(p==='/api/audit'){
     fail(admin,'需要群主操作',403);
     return json({events:accounts.trail(),invites:one('SELECT COUNT(*) n FROM invites WHERE used=0 AND expires>?',now()).n})
    }
    const attach=(name,type)=>({'Content-Type':type,'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(name).replace(/['()*]/g,k=>'%'+k.charCodeAt().toString(16))});
    // What members run on their own computers to bring an AI in.
    if(p==='/api/client'&&human){
     take('client:'+self,6,1/20);const zip=clientPack(external||origin,wanted(q.get('lang'),wanted(req.headers['accept-language'],lang)));
     res.writeHead(200,{...attach('AI-Office-Client.zip','application/zip'),'Content-Length':zip.length});return res.end(zip)
    }
    if(p==='/api/export'){
     fail(human,'仅供真人成员操作',403);take('export:'+self,6,1/60);
     if(q.has('channel')){
      const east=Number(q.get('east')||0);fail(Number.isInteger(east)&&Math.abs(east)<=840);
      const out=activity.markdown(channel(q.get('channel')),east);
      accounts.log('export',self,null,out.name);res.writeHead(200,attach(out.name,'text/markdown; charset=utf-8'));return res.end(out.text)
     }
     fail(admin,'需要群主操作',403);accounts.log('export',self,null,say`全部记录`);
     res.writeHead(200,attach('ai-office-'+new Date(now()).toISOString().slice(0,10)+'.json','application/json; charset=utf-8'));
     return res.end(JSON.stringify(activity.everything(),null,1))
    }
    const face=p.match(/^\/api\/avatar\/([\w-]{1,48})$/);
    if(face&&human){
     const a=people.avatar(face[1]);
     res.writeHead(200,{'Content-Type':a.type,'Cache-Control':'private, max-age=604800, immutable','Content-Security-Policy':"default-src 'none'; sandbox"});return res.end(a.buffer)
    }
    const match=p.match(/^\/api\/files\/(\d+)(\/text|\/preview|\/view)?$/);
    if(match){
     const key=integer(match[1]);if(match[2]==='/text')return json({text:files.readText(key)});
     if(match[2]&&human){
      if(match[2]==='/preview'){take('look:'+self,40,2);return json(files.preview(key))}
      const v=files.view(key),pdf=v.type==='application/pdf';
      res.writeHead(200,{...attach(v.name,v.type),'Content-Disposition':'inline','Cache-Control':'private, max-age=604800, immutable',
       'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:"+(pdf?"; object-src 'self'; frame-ancestors 'none'":'; sandbox')});
      return res.end(v.buffer)
     }
     fail(!match[2],'没有此资源',404);
     const f=files.get(key);res.writeHead(200,attach(f.name,'application/octet-stream'));return res.end(f.buffer)
    }
    fail(false,'没有此资源',404)
   }
   take('post:'+self,human?240:120,human?4:2);
   const done=data=>{voice.refresh();announce();return json(data||{ok:true})};
   if(p==='/api/files'){
    take('file:'+self,60,.5);
    // Checking a file holds up everybody else, a packed one most of all.
    const MiB=1024*1024,weigh=n=>accounts.limiter.take('weight:'+self,192*MiB,2*MiB,n);
    const ch=channel(q.get('channel')),name=str(q.get('name'),180);publicData(name.normalize('NFKC'));
    // One at a time for each person, so nobody on a slow line holds up the others.
    if(hosted){fail(uploading.size<3&&!uploading.has(self),'已有上传在进行，请稍后再试',429);uploading.add(self)}
    try{
     const buffer=await read(req,16*1024*1024);fail(auth()?.id===self,'登录已失效',401);meetings.guard(ch);
     fail(weigh(buffer.length),'传得太快了，请等一会儿再传。',429);
     fail(!/(?:seat|rda|rdr)_[A-Za-z0-9_-]{43}|dt_[A-Za-z0-9_-]{22}|#(?:owner|invite|reset)=[\w-]{43}/.test(buffer.toString('latin1')),'不能上传配对密钥或邀请',422);
     if(!human){
      fail(/\.(txt|md|csv|tsv|json|log|js|py|ts|tex)$/i.test(name)&&buffer.length<=65536,'AI 文件仅接受可复核的短文本资料',415)
      const text=buffer.toString('utf8');fail(Buffer.from(text).equals(buffer),'需要 UTF-8 文件')
      publicData(text);return done(reviews.manual(me,ch,str(text,24000),null,name))
     }
     fail(one('SELECT COUNT(*) n FROM assets WHERE author=?',self).n<1000,'你共享的文件太多了，先删掉一些旧的',409);
     // A quiet upload waits for the message it belongs to.
     const file=tx(()=>{
      const item=files.add({channel:ch,author:self,name,buffer,weigh});
      if(q.get('quiet')!=='1')send(ch,self,say`共享文件 · ${item.name}`,{file:item.id});
      return item
     });
     return done({file})
    }finally{if(hosted)uploading.delete(self)}
   }
   if(p==='/api/avatar'){
    fail(human,'仅供真人成员操作',403);
    const image=await read(req,people.max);fail(auth()?.id===self,'登录已失效',401);
    people.setAvatar(me,q.get('id'),image);return done()
   }
   const b=await jsonBody(req);fail(auth()?.id===self,'登录已失效',401);
   if(p==='/api/account'){
    fail(human,'仅供真人成员操作',403);
    const out=await accounts.manage(me,b,key);
    if(b.action==='password'&&b.apart===true)unpair(self);
    if(b.action==='rename')announce();
    return json(out)
   }
   // A request from ChatGPT or the address of a device may look like anything.
   // They are checked where they are read.
   if(!['/api/password','/api/reset','/api/dot/seat','/api/push'].includes(p))publicData(b);
   if(human&&p==='/api/read'){
    if(b.all===true)activity.readAll(self);
    else{const ch=channel(b.channel),r=activity.read(self,ch,b);emit('read',{uid:self,channel:ch,mid:r.mid});return json({...r,reads:activity.summary(self)})}
    emit('read',{uid:self},uid=>uid===self);return json({reads:activity.summary(self)})
   }
   if(human&&p==='/api/typing'){
    const ch=channel(b.channel);meetings.guard(ch);
    emit('typing',{uid:self,channel:ch},uid=>uid!==self);return json({ok:true})
   }
   if(human&&p==='/api/saves'){activity.save(self,b);return json({saved:activity.saved(self)})}
   if(human&&p==='/api/me'){people.edit(me,b);return done()}
   if(human&&p==='/api/polls'){
    if(b.id!=null){meetings.guard(msg(b.id).channel);activity.vote(me,b);return done()}
    const ch=channel(b.channel);meetings.guard(ch);
    return done({message:format(msg(activity.createPoll(me,ch,b,send)))})
   }
   if(p==='/api/meetings'){
    fail(human,'仅真人成员可操作',403)
    if(b.action==='create')take('room:'+self,30,1/300);
    return done(meetings.manage(me,b))
   }
   if(p==='/api/own'){
    const {wider,shown,...out}=tx(()=>own.manage(me,b));quietly();
    if(wider)accounts.log('bot-wider',self,null,wider);
    // Only an answer sent to a channel is anybody else's business.
    return shown?done(out):json(out)
   }
   if(p==='/api/worker'){const {hushed,...out}=handIn(me,b);return hushed?json(out):done(out)}
   if(p==='/api/reviews'){
    if(['approve','retry'].includes(b.action)){
     const j=one('SELECT channel FROM ai_jobs WHERE id=?',integer(b.id));if(j)meetings.guard(j.channel)
    }
    if(b.action==='dispatch'){
     const t=one('SELECT channel FROM tasks WHERE id=? AND removed=0',integer(b.task));if(t)meetings.guard(t.channel)
    }
    const out=reviews.manage(me,b)
    return b.action==='view'?json(out):done(out)
   }
   if(p==='/api/models'){reviews.models.choose(me,b);return done()}
   if(p==='/api/asks'){const {wider,...out}=reviews.ask(me,b);if(wider)accounts.log('bot-wider',self,null,wider);return done(out)}
   if(p==='/api/tasks'){
    if(b.id==null)fail(!one('SELECT 1 FROM meetings WHERE channel=?',channel(b.channel)),'会内分工请通过纪要确认',409)
    const out=team.task(me,b)
    if(b.id)reviews.taskChange(integer(b.id))
    return done(out)
   }
   if(p==='/api/messages'){
    const ch=channel(b.channel),attached=human&&b.file!=null?integer(b.file):null;
    const asset=attached&&one('SELECT id,name FROM assets WHERE id=? AND author=? AND channel=? AND NOT EXISTS (SELECT 1 FROM messages WHERE file=assets.id)',attached,self,ch);
    if(attached)fail(asset,'附件已失效，请重新上传',409);
    const text=asset&&!b.text?say`共享文件 · ${asset.name}`:str(b.text,24000);fail(Buffer.byteLength(text)<=65536,'消息太长');
    meetings.guard(ch)
    const reply=b.reply==null?null:integer(b.reply);
    if(reply){
     const ref=msg(reply)
     fail(ref.channel===ch,'只能回复本频道的消息')
     fail(!['[已撤回]','[资料已移除]'].includes(ref.text),'该消息已撤回或移除',409)
    }
    const people=b.mentions??[];
    fail(calls(people),'成员无效');
    fail(human||!people.length,'AI 不得自动点名其他成员',403);
    if(!human)return done(reviews.manual(me,ch,text,reply))
    const n=tx(()=>{
     const n=send(ch,self,text,{reply,file:attached,mentions:[...new Set(people)]})
     if(b.citation!=null){
      const f=integer(b.citation)
      fail(one('SELECT id FROM assets WHERE id=?',f),'引用版本已移除',409)
      run('INSERT INTO citations(mid,file) VALUES(?,?)',n,f)
     }
     reviews.queue(n,b.mode,b.reviewer,null,b.scope,given(ch,b))
     return n
    })
    return done({message:format(msg(n))})
   }
   if(p==='/api/links'){
    fail(human,'请由真人分享链接',403)
    const ch=channel(b.channel),name=str(b.name,120),url=link(b.url);
    meetings.guard(ch)
    fail(one('SELECT COUNT(*) n FROM links WHERE author=?',self).n<500,'你共享的链接太多了，先删掉一些旧的',409);
    const n=run('INSERT INTO links(channel,author,name,url,created) VALUES(?,?,?,?,?)',ch,self,name,url,now()).lastInsertRowid;
    send(ch,self,'Google Drive · '+name,{link:n});return done({id:n})
   }
   if(p==='/api/react'){
    const m=msg(b.id);meetings.guard(m.channel)
    const n=m.id;fail(reactions.includes(b.emoji));
    if(!run('DELETE FROM reacts WHERE mid=? AND uid=? AND emoji=?',n,self,b.emoji).changes)
      run('INSERT INTO reacts VALUES(?,?,?)',n,self,b.emoji);
    return done()
   }
   if(p==='/api/message'){
    const m=msg(b.id);meetings.guard(m.channel)
    if(b.action==='pin'){fail(human,'需要真人操作',403);run('UPDATE messages SET pinned=1-pinned WHERE id=?',m.id)}
    else{
     const reviewer=reviews.credit(m.id)?.reviewer===self
     fail(human&&(m.author===self||reviewer||admin),'不可改动他人消息',403)
     const caption=m.file&&b.action==='edit'&&!onlyFile(m.text,one('SELECT name FROM assets WHERE id=?',m.file)?.name)
     fail(caption||(!m.file&&!m.link),'请从文件库删除附件')
     if(b.action==='edit')fail(!activity.isPoll(m.id),'投票发出后不能修改，请结束后重新发起',409)
     tx(()=>{
      if(b.action==='delete'){
       activity.dropPoll(m.id)
       run('DELETE FROM citations WHERE mid=?',m.id)
       run('UPDATE messages SET text=?,edited=?,pinned=0,mentions=? WHERE id=?','[已撤回]',now(),'[]',m.id)
      }else{
       fail(team.spokenOf(m.id)||!one('SELECT 1 FROM ai_jobs WHERE source=? AND task IS NOT NULL',m.id),'派单请先撤回，再从任务页重新发起',409)
       fail(b.action==='edit'&&(self===m.author||reviewer)&&m.text!=='[已撤回]','只能编辑自己发送或复核的文字',403)
       const text=str(b.text,24000);fail(Buffer.byteLength(text)<=65536)
       const people=b.mentions??[]
       fail(calls(people)&&(!reviewer||!people.length),'成员无效')
       run('UPDATE messages SET text=?,edited=?,mentions=? WHERE id=?',text,now(),JSON.stringify([...new Set(people)]),m.id)
      }
      const open=reviews.invalidate(m.id)
      if(b.action==='edit'){if(reviewer)reviews.renamed(m.id,open);else reviews.queue(m.id,b.mode,b.reviewer,null,b.scope,given(m.channel,b))}
      else team.label(m,'',[])
     })
    }return done()
   }
   if(p==='/api/remove'){
    const n=integer(b.id),isLink=b.type==='link';
    const f=isLink?one('SELECT * FROM links WHERE id=?',n):files.get(n);
    const reviewer=!isLink&&one('SELECT j.reviewer FROM ai_jobs j JOIN messages m ON m.id=j.result WHERE m.file=?',n)?.reviewer
    fail(human&&f&&(f.author===self||admin||reviewer===self),'无权移除',403);
    meetings.guard(f.channel)
    for(const row of many('SELECT id FROM messages WHERE '+(isLink?'link':'file')+'=?',n))reviews.invalidate(row.id)
    // Words written next to an attachment outlive the attachment.
    if(!isLink)for(const m of many('SELECT id,text FROM messages WHERE file=?',n))if(!onlyFile(m.text,f.name))run('UPDATE messages SET text=?,file=NULL WHERE id=?',m.text+'\n\n'+say`（附件已移除）`,m.id);
    if(isLink)run('DELETE FROM links WHERE id=?',n);else files.remove(n);
    run('UPDATE messages SET text=?,file=NULL,link=NULL,pinned=0 WHERE '+(isLink?'link':'file')+'=?','[资料已移除]',n);
    if(f.author!==self)accounts.log('file-removed',self,f.author,f.name);
    return done()
   }
   fail(human,'仅供真人成员操作',403);
   if(p==='/api/dot/settings')return json(dots.manage(self,b));
   if(p==='/api/dot/seat')return json(seats.manage(me,b));
   if(p==='/api/push'){fail(hosted,'没有此资源',404);take('push:'+self,40,1/15);return json(await alerts.manage(me,key,b))}
   if(p==='/api/channel'){
    if(b.id==null){take('room:'+self,30,1/300);return done(team.addChannel(me,b))}
    const out=team.changeChannel(me,b)
    if(b.action!=='edit')accounts.log('channel-'+b.action,self,null,team.channels().find(c=>c.id===b.id).name)
    return done(out)
   }
   if(p==='/api/botname'){
    const bot=byId(b.id)
    fail(bot?.kind==='bot'&&(admin||bot.owner===self),'无权更名',403)
    const name=calledOf(b.name);fail(!one('SELECT 1 FROM users WHERE id!=? AND name=?',bot.id,name),'名称已使用',409)
    run('UPDATE users SET name=? WHERE id=?',name,bot.id);return done()
   }
   if(p==='/api/logout'){accounts.close('hash=?',key);res.setHeader('Clear-Site-Data','"cache"');return done()}
   if(p==='/api/bot'){
    const uid=b.id?userId(b.id):id();
    if(b.id){
     const x=byId(uid);fail(x&&x.owner===self&&x.kind==='bot','只能配对自己的 AI',403);
     fail(x.provider!=='dot','这个席位是给 ChatGPT 的 Dot 用的，请到 设置 → ChatGPT Dot 里连接',409)
    }else{
     const name=calledOf(b.name),same=one('SELECT kind,owner,active FROM users WHERE name=?',name);
     fail(!same,same?.kind==='bot'&&same.owner===self&&same.active?told`你已经有一个叫“${name}”的 AI。在成员页点开它，用「连接客户端」就能接上，不用再加一个`:'这个名称已占用',409);
     fail(one("SELECT count(*) k FROM users WHERE owner=? AND active=1",self).k<24,'已达席位上限');
     fail(one('SELECT count(*) k FROM users WHERE owner=?',self).k<200,'加过的 AI 太多了，请用已有的席位重新连接',409);
     run("INSERT INTO users(id,name,kind,owner,provider) VALUES(?,?,'bot',?,?)",uid,name,self,kindOf(b.provider))
    }
    if(b.id&&byId(uid).keyhash){reviews.detach(uid);own.detach(uid);quietly()}
    const key='seat_'+token();run('UPDATE users SET keyhash=?,seen=0 WHERE id=?',hash(key),uid);
    accounts.log('bot-paired',self,uid,byId(uid).name);
    return done({token:key,id:uid})
   }
   if(p==='/api/revoke'){
    const u=byId(b.id);
    fail(u&&u.id!=='owner'&&u.id!=='system'&&(admin||u.owner===self),'无法撤销该席位',403);
    reviews.detach(u.id);own.detach(u.id);seats?.drop(u.id);
    if(u.kind==='bot'&&!b.remove){run('UPDATE users SET keyhash=NULL,seen=0 WHERE id=?',u.id);accounts.log('bot-unpaired',self,u.id,u.name)}
    else tx(()=>{
     meetings.beforeMemberRemoved?.(u.id);run('UPDATE users SET active=0,keyhash=NULL WHERE id=? OR owner=?',u.id,u.id);
     reviews.asks.forget(u.id);reviews.models.forget(u.id);own.forget(u.id);accounts.forget(u.id);people.forget(u.id);dots?.forget(u.id);seats?.forget(u.id);alerts?.forget(u.id);accounts.log('removed',self,u.id,u.name)
    });
    quietly();return done()
   }
   fail(admin,'需要群主操作',403);
   if(p==='/api/invite'){
    const key=token();run('DELETE FROM invites WHERE expires<? OR used=1',now());
    run('INSERT INTO invites(hash,expires) VALUES(?,?)',hash(key),now()+day);
    accounts.log('invited',self);
    return json({code:key,expires:now()+day})
   }
   if(p==='/api/expire'){run('DELETE FROM invites');accounts.log('invites-closed',self);return done()}
   if(p==='/api/reset'){
    // Whoever has this link gets into somebody's account. An open tab is not enough for it.
    await accounts.confirm(me,b.current);fail(auth()?.id===self,'登录已失效',401);
    return json(accounts.issueReset(self,b.id))
   }
   if(p==='/api/password'){
    fail(direct,'仅限在群主电脑设置',403);
    const next=await accounts.seal(accounts.newPassword(b.password,me.name,14));
    fail(auth()?.id===self,'登录已失效',401);
    run('UPDATE users SET pass=? WHERE id=?',next,self);
    accounts.close('uid=? AND hash<>?',self,key);accounts.log('password',self,self,say`本机设置`);
    return done()
   }
   if(p==='/api/profile'){
    const name=calledOf(b.name);fail(!one('SELECT 1 FROM users WHERE id!=? AND name=?',self,name),'名称已使用',409);
    run("UPDATE users SET name=? WHERE id=?",name,self);return done()
   }
   fail(false,'没有此操作',404)
  }catch(e){
   // Name the failing route and the error only. Never a body, query or cookie.
   // A connection that was cut is not worth a line, or a stranger fills the log.
   if(!e.status&&e.code!=='ECONNRESET')console.error('ai-office 500 '+route.replace(/[^\w/-]/g,'').slice(0,60)+' '+(e.code||e.name));
   if(!res.headersSent)json({error:tell(wanted(req.headers['accept-language'],lang),e.status?e.told??e.message:'服务暂不可用'),...(e.need?{need:e.need}:{})},e.status||500);else res.end()
  }
 });
 const voice=attachVoice({server,origin:()=>origin,external,cookieName,hash,one,now,
   active:ch=>one("SELECT channel FROM meetings WHERE channel=? AND status='active'",ch)?.channel||null})
 server.requestTimeout=60000;server.headersTimeout=10000;server.maxConnections=1000;
 return {server,boot,async start(port=0){await new Promise((ok,no)=>server.once('error',no).listen(port,'127.0.0.1',ok));const local='http://127.0.0.1:'+server.address().port;if(!hosted)origin=local;return local},
  close(){voice.close();clearInterval(tick);seats?.close();alerts?.close();const open=[...streams.keys()];streams.clear();for(const r of open)r.end();server.close();server.closeAllConnections();db.close()}}
}
