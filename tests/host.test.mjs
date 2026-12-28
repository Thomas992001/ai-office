import './zh.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {randomBytes} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {hostConfig} from '../host.mjs';
import {makeRoom} from '../server.mjs';

const domain='team.example.invalid',external='https://'+domain;
const password=()=>randomBytes(32).toString('base64url');
const mount='42 25 8:1 / /data rw,relatime - ext4 /dev/sdb rw';
const env={RAILWAY_VOLUME_MOUNT_PATH:'/data',PORT:'8080',RAILWAY_PUBLIC_DOMAIN:domain};

test('host entry requires the intended writable mount, a single HTTPS origin and a valid port',()=>{
  const config=hostConfig(env,mount);
  assert.deepEqual(config,{dir:'/data',external,port:8080});
  // Any other container host gives the address itself. The mount is still checked.
  const plain={PORT:'8080',ROOM_PUBLIC_ORIGIN:external};
  assert.deepEqual(hostConfig(plain,mount),config);
  for(const [e,m] of [[plain,''],[plain,mount.replace('rw,','ro,')],[{PORT:'8080'},mount]])assert.throws(()=>hostConfig(e,m));
  assert.equal(hostConfig({...env,ROOM_PUBLIC_ORIGIN:'https://other.invalid'},mount).external,'https://other.invalid');
  for(const m of ['',mount.replace('/data','/data2'),mount.replace('rw,','ro,')])
    assert.throws(()=>hostConfig(env,m));
  for(const overrides of [{PORT:'0'},{PORT:'65536'},{RAILWAY_VOLUME_MOUNT_PATH:'/app'},{RAILWAY_PUBLIC_DOMAIN:''}])
    assert.throws(()=>hostConfig({...env,...overrides},mount));
  for(const origin of ['http://team.invalid','https://127.0.0.1','https://localhost','https://user@team.invalid',
      external+':443',external+'/path',external+'?a',external+'#x',external+' ',external+'@other.invalid'])
    assert.throws(()=>hostConfig({...env,ROOM_PUBLIC_ORIGIN:origin},mount));
  assert.equal(JSON.stringify(hostConfig({...env,ROOM_OWNER_PASSWORD:password()},mount)),JSON.stringify(config));
});

function sandbox(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synthetic-host-'));
  let room;
  t.after(()=>{room?.close();fs.rmSync(dir,{recursive:true,force:true,maxRetries:5})});
  const options={hosted:true,dir,external,starter:false};
  return {options,open:async initialPassword=>{
    room?.close();room=makeRoom({...options,initialPassword});
    assert.throws(()=>room.boot(),{status:403});
    const local=await room.start(0);
    assert.match(local,/^http:\/\/127\.0\.0\.1:\d+$/);
    return (route,status=200,body,headers={})=>new Promise((resolve,reject)=>{
      const post=body!==undefined;
      const h={host:domain,...(post?{origin:external,'x-room':'1','content-type':'application/json'}:{}),...headers};
      if(h.origin===null)delete h.origin;
      const req=http.request(local,{path:route,method:post?'POST':'GET',headers:h,signal:AbortSignal.timeout(5000)},res=>{
        let raw='';res.setEncoding('utf8');res.on('data',s=>raw+=s);
        res.on('end',()=>{
          try{
            assert.equal(res.statusCode,status,route+' yielded '+res.statusCode);
            const cookie=res.headers['set-cookie']?.[0];
            if(cookie)assert.match(cookie,/^__Host-room=[\w-]+; Path=\/; HttpOnly; SameSite=Strict; Max-Age=\d+; Secure$/);
            resolve({data:res.headers['content-type'].includes('json')?JSON.parse(raw):raw,
              auth:cookie?{cookie:cookie.split(';')[0]}:null});
          }catch(e){reject(e)}
        })
      });
      req.on('error',reject);
      req.end(post?(Buffer.isBuffer(body)?body:JSON.stringify(body)):undefined);
    })
  }};
}

test('missing directory and weak credentials fail closed; local databases cannot be made public',t=>{
  const {options}=sandbox(t);
  const absent=path.join(options.dir,'not-a-mount');
  assert.throws(()=>makeRoom({...options,dir:absent,initialPassword:password()}));
  assert.equal(fs.existsSync(absent),false);
  for(const initialPassword of [undefined,'short','x'.repeat(40),' '+password()])
    assert.throws(()=>makeRoom({...options,initialPassword}),/ROOM_OWNER_PASSWORD/);
  makeRoom({dir:options.dir,starter:false}).close();
  assert.throws(()=>makeRoom({...options,initialPassword:password()}),/独立托管数据库/);
});

test('an interrupted first initialization rolls back schema and owner together',t=>{
  const {options}=sandbox(t);
  const config={...options,starter:true,initialPassword:password()};
  const probe=t.mock.method(fs,'statfsSync',()=>({bsize:1,bavail:0}));
  assert.throws(()=>makeRoom(config),{status:507});
  probe.mock.restore();
  assert.throws(()=>makeRoom(options),/ROOM_OWNER_PASSWORD/);
  makeRoom(config).close();
  makeRoom(options).close();
});

test('host rejects aliases, forged forwarding, local endpoints and unauthenticated group operations',async t=>{
  const call=await sandbox(t).open(password());
  await call('/');
  await call('/ready',404);
  for(const host of ['127.0.0.1:8080','localhost','wrong.invalid']){
    await call('/',403,undefined,{host,'x-forwarded-host':domain,'x-forwarded-proto':'https'});
    await call('/api/bootstrap',403,{code:'sample'},{host});
  }
  await call('/api/bootstrap',404,{code:'sample'});
  await call('/api/password',404,{password:password()});
  await call('/api/login',403,{}, {origin:'https://wrong.invalid'});
  await call('/api/login',403,{}, {origin:null,authorization:'Bearer irrelevant'});
  await call('/api/login',403,{}, {'x-room':'0'});
  for(const route of ['state','messages','events','files/1','files/1/text'])await call('/api/'+route,401);
  await call('/api/files?name=example.txt&channel=general',401,Buffer.from('test'));
  await call('/api/invite',401,{});
  for(let i=0;i<19;i++)await call('/api/join',i<18?403:429,{name:'Test',password:password(),code:'invalid'},
    {'x-forwarded-for':'192.0.2.'+i});
});

test('owner, invites, bot access and file data survive restart; the initial secret cannot reset a room',async t=>{
  const {open}=sandbox(t);
  const login={name:'Owner',password:password()},replacement={...login,password:password()};
  let call=await open(login.password);
  await call('/api/login',403,replacement);
  const {auth}=await call('/api/login',200,login);
  const {data}=await call('/api/state',200,undefined,auth);
  assert.equal(data.me,'owner');assert.equal(data.hosted,true);assert.equal(data.external,external);
  assert.equal(data.maxTotalBytes,96*1024*1024);
  assert.equal(JSON.stringify(data).includes(login.password),false);
  await call('/api/password',404,replacement,auth);
  const invite=await call('/api/invite',200,{},auth);
  const join={name:'Member',password:password(),code:invite.data.code};
  const member=await call('/api/join',200,join);
  await call('/api/join',403,{...join,name:'Other'});
  await call('/api/invite',403,{},member.auth);
  const key=await call('/api/bot',200,{id:'codex'},auth);
  const bot={authorization:'Bearer '+key.data.token};
  assert.equal((await call('/api/state',200,undefined,bot)).data.external,external);
  const file=await call('/api/files?channel=general&name=example.txt',200,Buffer.from('abc'),member.auth);
  call=await open(replacement.password);
  await call('/api/login',403,replacement);
  await call('/api/login',200,login);
  call=await open();
  await call('/api/login',200,login);
  await call('/api/join',403,{...join,name:'Other'});
  assert.equal((await call('/api/files/'+file.data.file.id+'/text',200,undefined,bot)).data.text,'abc');
  await call('/api/logout',200,{},auth);
  await call('/api/state',401,undefined,auth);
});

test('hosted aggregate capacity and filesystem headroom independently reject uploads',async t=>{
  const {options,open}=sandbox(t),login={name:'Owner',password:password()};
  const call=await open(login.password),{auth}=await call('/api/login',200,login);
  const send=(text,status)=>call('/api/files?channel=general&name=quota.txt',status,Buffer.from(text),auth);
  const anchor=await send('abc',200);
  // Simulate aggregate usage on this disposable database without allocating 96 MiB.
  const db=new DatabaseSync(path.join(options.dir,'room.sqlite'));
  try{
    db.exec('PRAGMA ignore_check_constraints=ON');
    db.prepare('UPDATE assets SET size=? WHERE id=?').run(96*1024*1024-3,anchor.data.file.id);
  }finally{db.close()}
  assert.equal((await send('abc',200)).data.file.version,2);
  assert.match((await send('x',413)).data.error,/96 MiB/);
  await call('/api/remove',200,{id:anchor.data.file.id,type:'file'},auth);
  const probe=t.mock.method(fs,'statfsSync',()=>({bsize:1024,bavail:65536}));
  await send('x',507);
  probe.mock.restore();
  assert.equal((await send('x',200)).data.file.version,3);
});
