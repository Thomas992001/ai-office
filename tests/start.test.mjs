import './zh.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {makeRoom} from '../server.mjs';

// A private simulated terminal and a disposable localhost server. No native apps.
for(const interactive of [true,false])test('owner link fallback, interactive terminal = '+interactive,async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'room-open-'));
 const room=makeRoom({dir:tmp,starter:false});
 try{
  const base=await room.start();
  fs.writeFileSync(path.join(tmp,'active'),String(process.pid));
  const script=`
   import cp from 'node:child_process';
   import {syncBuiltinESMExports} from 'node:module';
   import {EventEmitter} from 'node:events';
   import os from 'node:os';
   import path from 'node:path';
   const sandbox=process.argv[1], port=process.env.ROOM_PORT;
   os.homedir=()=>sandbox;
   const getPath=path.join;
   path.join=(...parts)=>parts[0]===sandbox&&parts[1]==='.ai-office-host'&&parts[2]===port?sandbox:getPath(...parts);
   let url;
   cp.spawn=(_,args)=>{url=args[0];return Object.assign(new EventEmitter(),{unref(){}})};
   syncBuiltinESMExports();
   for (const tty of [process.stdin,process.stdout]) Object.defineProperty(tty,'isTTY',{value:${interactive}});
   const wait=setTimeout;
   globalThis.setTimeout=(fn,n)=>wait(fn,n===200?1:n===113000?2:n);
   const log=[];
   console.log=(...args)=>log.push(args[0]);
   process.stdin.resume=()=>{};
   process.argv[2]='open';
   await import(${JSON.stringify(new URL('../start.mjs',import.meta.url).href)});
   if(!url||log.includes(url)!==${interactive})throw Error('wrong terminal visibility');
   process.send(url);
  `;
  const child=spawn(process.execPath,['--no-warnings','--input-type=module','-e',script,tmp],{
   env:{...process.env,ROOM_PORT:new URL(base).port,ROOM_AIS:'off'},
   stdio:['ignore','ignore','inherit','ipc'],windowsHide:true
  });
  const exit=once(child,'exit');
  const [url]=await Promise.race([once(child,'message',{signal:AbortSignal.timeout(8000)}),
    exit.then(()=>{throw Error('launcher exited without testing the fallback')})]);
  assert.deepEqual(await exit,[0,null]);
  assert.equal(new URL(url).origin,base);
  const code=new URLSearchParams(new URL(url).hash.slice(1)).get('owner');
  const join=()=>fetch(base+'/api/bootstrap',{method:'POST',headers:{
    'content-type':'application/json','x-room':'1',origin:base},body:JSON.stringify({code})});
  assert.equal((await join()).status,200);
  assert.equal((await join()).status,403);
 }finally{
  room.close();
  fs.rmSync(tmp,{recursive:true,force:true,maxRetries:5});
 }
});
