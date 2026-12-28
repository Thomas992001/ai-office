import './zh.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {makeRoom} from '../server.mjs';

const domain='dot.example.invalid',external='https://'+domain;
const hour=3600_000,day=24*hour,password=()=>randomBytes(32).toString('base64url');
const settings='dot/settings',inbox='dot/inbox',pair='dot/pair',nudge='dot/nudge',logout='dot/logout';
const enable={action:'group',enabled:true};
const denied=status=>status>=400&&status<500;

// Only Date.now moves. Real HTTP timeouts and socket timers are left alone.
// Each room starts on a random loopback port with its own disposable volume.
async function setup(t){
  let clock=Date.now(),room,local;
  t.mock.method(Date,'now',()=>clock);
  const dir=mkdtempSync(join(tmpdir(),'synthetic-dot-'));
  t.after(()=>{room?.close();rmSync(dir,{recursive:true,force:true,maxRetries:5})});
  async function open(initialPassword){
    room?.close();room=makeRoom({hosted:true,dir,external,starter:false,initialPassword});
    local=await room.start(0);
    assert.match(local,/^http:\/\/127\.0\.0\.1:\d+$/);
  }
  function client(auth={}){
    function request(route,body,expected=200,overrides={}){
      const post=body!==undefined,binary=Buffer.isBuffer(body);
      const headers={host:domain,...auth,...(post?{origin:external,'x-room':'1',
        'content-type':binary?'application/octet-stream':'application/json'}:{}),...overrides};
      for(const k in headers)if(headers[k]===null)delete headers[k];
      return new Promise((resolve,reject)=>{
        const req=http.request(local,{path:'/api/'+route,method:post?'POST':'GET',headers,
          signal:AbortSignal.timeout(5000)},res=>{
          let raw='';res.setEncoding('utf8');res.on('data',s=>raw+=s);
          res.on('end',()=>{
            try{
              const status=res.statusCode;
              assert.ok(typeof expected==='function'?expected(status):status===expected,route+' returned '+status);
              assert.equal(res.headers['cache-control'],'no-store');
              resolve({status,data:JSON.parse(raw),cookies:res.headers['set-cookie']??[]});
            }catch(e){reject(e)}
          });
        });
        req.on('error',reject);req.end(binary?body:JSON.stringify(body));
      });
    }
    return {auth,request,get:async(route,status)=>(await request(route,undefined,status)).data,
      post:async(route,body,status)=>(await request(route,body,status)).data};
  }
  const guest=client();
  async function human(route,body){
    const {cookies}=await guest.request(route,body);
    return client({cookie:cookies[0].split(';')[0]});
  }
  const first=password();await open(first);
  const owner=await human('login',{name:'Owner',password:first});
  async function member(name='SyntheticMember'){
    const {code}=await owner.post('invite',{});
    const user=await human('join',{code,name,password:password()});
    user.id=(await user.get('state')).me;
    return user;
  }
  async function issue(user){
    const {code,expires}=await user.post(settings,{action:'issue'});
    assert.match(code,/^dt_[\w-]{22}$/);
    assert.equal(expires,clock+600_000);
    return {code};
  }
  function paired({cookies,data}){
    assert.deepEqual(data,{ok:true});
    assert.equal(cookies.length,1);
    const [token,...attrs]=cookies[0].split(/;\s*/);
    assert.match(token,/^__Host-dot=[\w-]+$/);
    for(const a of ['Path=/','HttpOnly','SameSite=Strict','Secure','Max-Age=2592000'])
      assert.ok(attrs.includes(a),'missing '+a);
    assert.ok(!attrs.some(a=>/^domain=/i.test(a)));
    return client({cookie:token});
  }
  async function connect(user){return paired(await guest.request(pair,await issue(user)))}
  return {guest,owner,member,issue,paired,connect,client,restart:()=>open(),advance:ms=>clock+=ms};
}

async function mention(user,id,channel='ideas'){
  return (await user.post('messages',{channel,text:'private text',mentions:[id]})).message;
}
async function task(user,id,channel='library'){
  return (await user.post('tasks',{channel,title:'private title',assignee:id})).id;
}

test('Dot pairing is single-use under races, expires, rotates and can be revoked before or after redemption',async t=>{
  const {owner,guest,advance,issue,paired,connect}=await setup(t);
  const initial=await owner.get(settings);
  assert.equal(initial.paired,false);assert.equal(initial.group,false);
  await guest.get(inbox,401);
  await owner.post(settings,enable,denied);
  const expired=await issue(owner);
  advance(600_001);
  await guest.post(pair,expired,denied);
  const replaced=await issue(owner),ticket=await issue(owner);
  await guest.post(pair,replaced,denied);
  const attempts=await Promise.all([0,1].map(()=>guest.request(pair,ticket,s=>s===200||denied(s))));
  assert.equal(attempts.filter(r=>r.status===200).length,1);
  const dot=paired(attempts.find(r=>r.status===200));
  await guest.post(pair,ticket,denied);
  assert.equal((await owner.get(settings)).paired,true);
  assert.deepEqual(await dot.get(inbox),{events:[],group:false,expires:Date.now()+30*day,cooldownUntil:0,more:false});
  await owner.post(settings,enable);
  const pending=await issue(owner);
  await dot.get(inbox,401);
  await owner.post(settings,{action:'revoke'});
  await guest.post(pair,pending,denied);
  const fresh=await connect(owner);
  assert.equal((await fresh.get(inbox)).group,false);
  await owner.post(settings,{action:'revoke'});
  await fresh.get(inbox,401);
  const last=await connect(owner);
  advance(30*day-1);await last.get(inbox);
  advance(2);await last.get(inbox,401);
});

test('Dot sessions are separate from room sessions and bot access, including mixed credentials',async t=>{
  const {owner,member,guest,client,issue,paired}=await setup(t);
  const user=await member(),ticket=await issue(user);
  const {token}=await owner.post('bot',{id:'codex'});
  const bearer={authorization:'Bearer '+token},bot=client(bearer);
  await bot.get('state');
  for(const c of [guest,bot]){
    await c.get(settings,denied);
    await c.post(settings,{action:'issue'},denied);
  }
  for(const c of [owner,user,bot])await c.post(pair,ticket,denied);
  const dot=paired(await guest.request(pair,ticket));
  for(const path of ['state','messages','files/1',settings])await dot.get(path,denied);
  await dot.post(settings,enable,denied);
  await dot.post('messages',{channel:'ideas',text:'write'},denied);
  await user.get(inbox,denied);
  await client({cookie:dot.auth.cookie.replace('__Host-dot=','__Host-room=')}).get('state',denied);
  await client({cookie:user.auth.cookie.replace('__Host-room=','__Host-dot=')}).get(inbox,denied);
  await user.post(settings,enable);
  const item={type:'task',id:await task(owner,user.id)};
  const ownerTicket=await issue(owner);
  for(const c of [client({...dot.auth,...bearer}),client({cookie:owner.auth.cookie+'; '+dot.auth.cookie})]){
    await c.post(pair,ownerTicket,denied);
    await c.get(inbox,denied);await c.post(nudge,item,denied);await c.post(logout,{},denied);
  }
  await guest.post(pair,ownerTicket);
  assert.equal((await dot.get(inbox)).events[0].sent,false);
  await dot.post(logout,{});await dot.get(inbox,401);
  assert.equal((await user.get(settings)).paired,false);
  assert.equal((await user.get('state')).me,user.id);
});

test('Dot pairing throttles repeated guesses, and they never hold up the right code',async t=>{
  const {guest,owner,issue}=await setup(t);
  const ticket=await issue(owner),guess=(status,headers)=>guest.request(pair,{code:'dt_'+randomBytes(16).toString('base64url')},status,headers);
  // An address the sender made up does not count, only the one the host saw.
  for(let i=0;i<30;i++)await guess(s=>denied(s)&&s!==429,{'x-forwarded-for':'192.0.2.'+(i+1)});
  await guess(429,{'x-forwarded-for':'192.0.2.99'});
  await guess(s=>denied(s)&&s!==429,{'x-real-ip':'192.0.2.50'});
  await guest.post(pair,ticket);
  await guest.post(pair,ticket,429);
});

test('a stranger asking for browser pairings does not use up what others need',async t=>{
  const room=await setup(t),{guest,owner,advance}=room,from=ip=>({'x-real-ip':ip});
  for(let i=0;i<10;i++)await guest.request('dot/device',{},200,from('192.0.2.1'));
  await guest.request('dot/device',{},429,from('192.0.2.1'));
  const {approve}=await requestDevice(room);
  assert.equal((await owner.post(settings,approve)).paired,true);
  advance(6001);
  await guest.request('dot/device',{},200,from('192.0.2.1'));
});

test('Dot mutations require a matching origin, x-room and JSON before consuming any capability',async t=>{
  const {owner,member,guest,issue,paired}=await setup(t);
  const user=await member();
  async function check(c,path,body){
    for(const headers of [{origin:null},{origin:'https://other.invalid'},{'x-room':null},{'content-type':'text/plain'}])
      await c.request(path,body,denied,headers);
  }
  const ticket=await issue(user);
  await check(guest,pair,ticket);
  const dot=paired(await guest.request(pair,ticket));
  await check(user,settings,enable);
  await user.post(settings,{action:'group',enabled:'false'},denied);
  assert.equal((await dot.get(inbox)).group,false);
  await user.post(settings,enable);
  const item={type:'task',id:await task(owner,user.id)};
  await check(dot,nudge,item);await check(dot,logout,{});
  await dot.post(nudge,item);
  await dot.post(logout,{});await dot.get(inbox,401);
});

test('Dot inbox includes only current personal metadata and rechecks eligibility before sending',async t=>{
  const {owner,member,connect,advance}=await setup(t);
  const user=await member(),dot=await connect(user);
  const old=await mention(owner,user.id),longTask=await task(owner,user.id),created=Date.now();
  advance(7*day+1);
  const mine=await mention(user,user.id),other=await mention(user,'owner');
  await owner.post('messages',{channel:'ideas',text:'@SyntheticMember'});
  const active=await task(owner,user.id),done=await task(owner,user.id),foreign=await task(user,'owner');
  await owner.post('tasks',{id:active,status:'doing'});
  await owner.post('tasks',{id:done,status:'done'});
  const valid=await mention(owner,user.id);
  const feed=await dot.get(inbox);
  assert.equal(feed.more,false);
  assert.deepEqual(feed.events.sort((a,b)=>a.id-b.id),[
    {type:'task',id:longTask,created,status:'todo',sent:false},
    {type:'task',id:active,created:Date.now(),status:'doing',sent:false},
    {type:'mention',id:valid.id,created:valid.created,status:'mention',sent:false}
  ]);
  await dot.post(nudge,{type:'mention',id:valid.id},denied);
  await user.post(settings,enable);
  await owner.post('message',{action:'edit',id:valid.id,text:'mention removed'});
  await owner.post('tasks',{id:active,status:'done'});
  for(const msg of [mine,other,old,valid])await dot.post(nudge,{type:'mention',id:msg.id},denied);
  for(const id of [done,foreign,active])await dot.post(nudge,{type:'task',id},denied);
  assert.deepEqual((await dot.get(inbox)).events,[feed.events[0]]);
  await dot.post(nudge,{type:'task',id:longTask});
});

test('A task that is assigned or handed over reaches Dot once, while the room still names the person',async t=>{
  const {owner,member,connect}=await setup(t);
  const first=await member('First'),second=await member('Second'),a=await connect(first),b=await connect(second);
  const id=await task(owner,first.id),only=async dot=>(await dot.get(inbox)).events.map(e=>[e.type,e.id]);
  assert.deepEqual(await only(a),[['task',id]]);
  await owner.post('tasks',{id,assignee:second.id});
  assert.deepEqual(await only(a),[]);assert.deepEqual(await only(b),[['task',id]]);
  const told=await second.get('messages?channel=library&mentions=1');
  assert.equal(told.messages.length,1);assert.match(told.messages[0].text,/交给 @Second$/);
});

test('Dot returns the latest 50 eligible items across both types and signals overflow',async t=>{
  const {owner,member,connect,advance}=await setup(t);
  const user=await member(),dot=await connect(user),expected=[];
  let oldest;
  for(let i=0;i<53;i++){
    advance(1);
    const type=i%2?'task':'mention';
    const id=i%2?await task(owner,user.id):(await mention(owner,user.id)).id;
    if(i===0)oldest={type,id};
    expected.push(type+id);
    if(i===49)assert.equal((await dot.get(inbox)).more,false);
  }
  const {events,more}=await dot.get(inbox);
  assert.equal(more,true);
  assert.deepEqual(events.map(e=>e.type+e.id).sort(),expected.slice(-50).sort());
  await user.post(settings,enable);
  await dot.post(nudge,oldest,denied);
  const {type,id}=events[0];
  await dot.post(nudge,{type,id});
});

test('Dot nudges are fixed, scoped and non-recursive; per-user cooldown and item dedup survive restart and re-pair',async t=>{
  const {owner,member,connect,advance,restart}=await setup(t);
  const user=await member(),ownerDot=await connect(owner);
  let dot=await connect(user);
  await owner.post(settings,enable);await user.post(settings,enable);
  const a={type:'mention',id:(await mention(owner,user.id)).id};
  const b={type:'task',id:await task(owner,user.id)};
  assert.equal(a.id,b.id); // independent item namespaces
  const other={type:'mention',id:(await mention(user,'owner')).id};
  await dot.post(nudge,other,denied);await ownerDot.post(nudge,a,denied);
  for(const id of [0,-1,String(a.id),[a.id],true,1.5,Number.MAX_SAFE_INTEGER+1])
    await dot.post(nudge,{type:a.type,id},denied);
  for(const extra of [{text:'override'},{channel:'general'},{mentions:['owner']}])
    await dot.post(nudge,{...a,...extra},denied);
  const race=await Promise.all([0,1].map(()=>dot.request(nudge,a,s=>s===200||denied(s))));
  assert.equal(race.filter(r=>r.status===200).length,1);
  await dot.post(nudge,b,denied);
  await ownerDot.post(nudge,other);
  await restart();
  const feed=await dot.get(inbox);
  assert.equal(feed.group,true);assert.equal(feed.cooldownUntil,Date.now()+hour);
  assert.equal(feed.events.length,2);
  assert.equal(feed.events.find(e=>e.type==='mention').sent,true);
  assert.equal(feed.events.find(e=>e.type==='task').sent,false);
  dot=await connect(user);await user.post(settings,enable);
  advance(hour-1);await dot.post(nudge,b,denied);
  advance(2);await dot.post(nudge,a,denied);await dot.post(nudge,b);
  const messages=(await owner.get('messages')).messages.filter(m=>m.author==='system');
  assert.deepEqual(messages.map(m=>[m.channel,m.mentions]),[
    ['ideas',[user.id]],['ideas',['owner']],['library',[user.id]]
  ]);
  assert.deepEqual(messages.map(m=>m.reply),[a.id,other.id,null]);
  assert.equal(messages[0].text,messages[1].text);
  for(const m of messages)assert.doesNotMatch(m.text,/private|override/);
  advance(hour+1);
  await dot.post(nudge,{type:'mention',id:messages[0].id},denied);
  assert.equal((await dot.get(inbox)).events.length,2);
  assert.equal((await ownerDot.get(inbox)).events.length,1);
  await user.post(settings,{action:'group',enabled:false});
  await dot.post(nudge,{type:'task',id:await task(owner,user.id)},denied);
});

test('Removing a member disables their Dot access and invalidates unredeemed codes',async t=>{
  const {owner,member,connect,issue,guest,restart}=await setup(t);
  const a=await member('First'),b=await member('Second'),dot=await connect(a);
  await a.post(settings,enable);
  const ticket=await issue(b),item={type:'task',id:await task(owner,a.id)};
  for(const user of [a,b])await owner.post('revoke',{id:user.id});
  await dot.get(inbox,401);await dot.post(nudge,item,denied);
  await restart();
  await guest.post(pair,ticket,denied);await dot.get(inbox,401);
});

test('Dot codes cannot be shared through visible room fields, attachments or settings readback',async t=>{
  const {owner,member,issue,guest}=await setup(t);
  const user=await member(),ticket=await issue(user),{code}=ticket;
  const message=await mention(owner,user.id);
  for(const path of [settings,'state','messages'])assert.ok(!JSON.stringify(await user.get(path)).includes(code));
  await owner.post('messages',{channel:'ideas',text:'paste '+code},denied);
  await owner.post('message',{action:'edit',id:message.id,text:code},denied);
  await owner.post('tasks',{channel:'ideas',title:code},denied);
  await owner.post('files?channel=ideas&name='+code+'.txt',Buffer.from('sample'),denied);
  await owner.post('files?channel=ideas&name=test.txt',Buffer.from('paste '+code),denied);
  assert.equal((await user.get('state')).files.length,0);
  assert.equal((await user.get('messages')).messages.length,1);
  await guest.post(pair,ticket);
});
async function requestDevice({guest,client}){
  const {data,cookies}=await guest.request('dot/device',{});
  assert.match(data.device,/^[0-9A-F]{16}$/);
  assert.deepEqual(data,{device:data.device,expires:Date.now()+600_000});
  assert.equal(cookies.length,1);
  const [cookie,...attrs]=cookies[0].split(/;\s*/);
  assert.match(cookie,/^__Host-dot=[\w-]+$/);
  assert.notEqual(cookie,'__Host-dot='+data.device);
  for(const flag of ['Path=/','HttpOnly','Secure','SameSite=Strict'])assert.ok(attrs.includes(flag),'missing '+flag);
  assert.ok(!attrs.some(a=>/^domain=/i.test(a)));
  return {browser:client({cookie}),approve:{action:'approve',device:data.device}};
}

test('Dot device approval grants only the requesting browser access, never the public identifier',async t=>{
  const room=await setup(t),{guest,client,owner,member}=room;
  const user=await member(),{token}=await owner.post('bot',{id:'codex'});
  const bot=client({authorization:'Bearer '+token});
  for(const c of [user,bot])await c.post('dot/device',{},denied);
  const {browser,approve}=await requestDevice(room),other=await requestDevice(room);
  const mine=await task(owner,user.id);
  await task(user,'owner');
  await browser.get(inbox,denied);
  for(const c of [guest,bot,browser])await c.post(settings,approve,denied);
  assert.equal((await user.post(settings,approve)).paired,true);
  const feed=await browser.get(inbox);
  assert.equal(feed.group,false);
  assert.deepEqual(feed.events.map(e=>e.id),[mine]);
  await browser.get('state',denied);
  await guest.get(inbox,denied);
  await other.browser.get(inbox,denied);
  await client({cookie:'__Host-dot='+approve.device}).get(inbox,denied);
  await guest.post(pair,{code:approve.device},denied);
  await owner.post(settings,approve,denied);
  assert.equal((await owner.get(settings)).paired,false);
  await user.post(settings,{action:'revoke'});
  await browser.get(inbox,denied);
  await owner.post(settings,approve,denied);
});

test('Dot device approval cannot replace a pending code or a connected browser without revocation',async t=>{
  const room=await setup(t),{owner,guest,issue,paired}=room;
  const ticket=await issue(owner),{browser,approve}=await requestDevice(room);
  await owner.post(settings,approve,denied);
  assert.equal((await owner.get(settings)).pending,true);
  const original=paired(await guest.request(pair,ticket));
  await owner.post(settings,approve,denied);
  await original.get(inbox);
  await browser.get(inbox,denied);
  await owner.post(settings,{action:'revoke'});
  assert.equal((await owner.post(settings,approve)).paired,true);
  await original.get(inbox,denied);
  await browser.get(inbox);
});

test('Dot device approval expires after ten minutes and competing members cannot claim the same browser',async t=>{
  const room=await setup(t),{owner,member,advance}=room;
  const user=await member(),expired=await requestDevice(room);
  advance(600_001);
  await owner.post(settings,expired.approve,denied);
  await expired.browser.get(inbox,denied);
  const {browser,approve}=await requestDevice(room);
  const users=[owner,user],ids=[await task(user,'owner'),await task(owner,user.id)];
  advance(599_999);
  const attempts=await Promise.all(users.map(c=>c.request(settings,approve,s=>s===200||denied(s))));
  assert.equal(attempts.filter(r=>r.status===200).length,1);
  const winner=attempts.findIndex(r=>r.status===200);
  assert.equal(attempts[winner].data.paired,true);
  assert.equal((await users[1-winner].get(settings)).paired,false);
  advance(2);
  assert.deepEqual((await browser.get(inbox)).events.map(e=>e.id),[ids[winner]]);
  await users[winner].post(settings,{action:'revoke'});
  await browser.get(inbox,denied);
});
