import './zh.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {makeRoom} from '../server.mjs'
const password = 'synthetic-passphrase';
const drive = 'https://drive.google.com/file/d/Synthetic_id_001/view';
function api(origin, auth = {}) {
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  async function request(path, data, expected = 200) {
    const post = data !== undefined;
    const binary = Buffer.isBuffer(data);
    const res = await fetch(origin + '/api/' + path, {
      method: post ? 'POST' : 'GET',
      headers: post ? { ...auth, origin, 'x-room': '1',
        'content-type': binary ? 'application/octet-stream' : 'application/json' } : auth,
      body: binary ? data : JSON.stringify(data),
      signal: AbortSignal.timeout(5000), redirect: 'error'
    });
    assert.ok([expected].flat().includes(res.status),
      path + ' returned ' + res.status + ', expected ' + expected);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    return res;
  }
  async function signIn(path, data) {
    const res = await request(path, data);
    const cookie = res.headers.get('set-cookie');
    assert.match(cookie, /; HttpOnly; SameSite=Strict/i);
    assert.equal((await res.json()).ok, true);
    return api(origin, { cookie: cookie.split(';')[0] });
  }
  return {
    request, signIn,
    get: async (path, status) => (await request(path, undefined, status)).json(),
    post: async (path, body = {}, status) => (await request(path, body, status)).json(),
    upload: async (channel, name, text, status) =>
      (await request('files?' + new URLSearchParams({ channel, name }), Buffer.from(text), status)).json(),
    at: base => api(base, auth),
    bot: key => api(origin, { authorization: 'Bearer ' + key.token })
  };
}

async function setup(t) {
  const room = makeRoom({ starter: false });
  t.after(() => room.close());
  const guest = api(await room.start(0));
  const code = room.boot();
  const owner = await guest.signIn('bootstrap', { code });
  async function joinMember(name) {
    const { code } = await owner.post('invite');
    const member = await guest.signIn('join', { name, password, code });
    return { member, id: (await member.get('state')).me };
  }
  return { guest, owner, code, joinMember };
}


async function stage(t){
 const {owner,joinMember}=await setup(t)
 const {member,id}=await joinMember('Bea')
 const key=await owner.post('bot',{id:'local'})
 const bot=owner.bot(key)
 const ask=async (text,extra={})=>(await owner.post('messages',{channel:'general',text,mentions:['local'],...extra})).message
 const next=async ()=>(await bot.get('worker')).jobs[0]
 const post=(j,action,data={},status=200)=>bot.post('worker',{id:j.id,version:j.version,action,...data},status)
 const review=(j,action,status=200,who=owner)=>who.post('reviews',{id:j.id,version:j.version,action},status)
 return {owner,member,id,bot,ask,next,post,review}
}

test('AI name is owned, model from an actual receipt expires independently from heartbeat and re-pair',async t=>{
 const {owner,member,bot}=await stage(t)
 await member.post('botname',{id:'local',name:'Hijack'},403)
 await owner.post('botname',{id:'local',name:'Alpha'})
 const get=async()=>(await member.get('state')).users.find(u=>u.id==='local')
 await bot.post('worker',{action:'heartbeat'})
 assert.ok((await get()).workerAt)
 assert.equal((await get()).model,'')
 assert.equal((await get()).name,'Alpha')
 await bot.post('worker',{action:'heartbeat',model:'test-21'})
 const prev=await get()
 await bot.post('worker',{action:'heartbeat'})
 assert.equal((await get()).modelAt,prev.modelAt)
 assert.equal((await get()).model,'test-21')
 await bot.post('worker',{action:'leave'})
 assert.equal((await get()).workerAt,0,'a client that ends is away at once')
 await bot.post('worker',{action:'heartbeat'})
 assert.ok((await get()).workerAt)
 await owner.post('bot',{id:'local'})
 assert.equal((await get()).workerAt,0)
 assert.equal((await get()).model,'')
 await bot.get('worker',401)
})

test('revised, cancelled or recalled prompt cannot receive an earlier draft even from a legacy client',async t=>{
 const {owner,member,bot,ask,next,post,review,id}=await stage(t)
 await member.post('messages',{channel:'general',text:'x',mentions:['local'],reviewer:id},403)
 const a=await ask('old')
 const j=await next()
 await post(j,'start')
 await owner.post('message',{action:'edit',id:a.id,text:'new',mentions:['local']})
 await post(j,'draft',{text:'old response'},409)
 await bot.post('messages',{channel:'general',text:'old response',reply:a.id},409)
 const k=await next()
 assert.notEqual(k.id,j.id)
 assert.equal(k.text,'new')
 await post(k,'start')
 await post(k,'draft',{text:'private response',model:'local-2'})
 await review(k,'view',403,member)
 assert.ok(!JSON.stringify(await member.get('state')).includes('private response'))
 assert.ok(!JSON.stringify(await owner.get('messages')).includes('private response'))
 await owner.post('message',{action:'delete',id:a.id})
 await review(k,'approve',409)
 await bot.post('messages',{channel:'general',text:'old response',reply:a.id},409)
 assert.equal(await next(),undefined)
})

test('quoted context invalidation, retry generation and review publication are single use',async t=>{
 const {owner,member,ask,next,post,review,bot}=await stage(t)
 const x=(await member.post('messages',{channel:'general',text:'before'})).message
 await ask('quote',{reply:x.id})
 const j=await next();assert.equal(j.context[0].text,'before')
 await post(j,'start')
 await member.post('message',{action:'edit',id:x.id,text:'after'})
 await post(j,'draft',{text:'rejected'},409)
 await ask('next')
 const k=await next();await post(k,'start')
 await review(k,'retry')
 await post(k,'draft',{text:'rejected'},409)
 const r=await next();await post(r,'start');await post(r,'draft',{text:'ok'})
 const {id}=await review(r,'approve')
 await review(r,'approve',409)
 await bot.post('message',{action:'edit',id,text:'bypass'},403)
 await owner.post('message',{action:'edit',id,text:'revised'})
 assert.equal((await member.get('messages')).messages.at(-1).text,'revised')
 await owner.post('message',{action:'delete',id})
 assert.equal((await member.get('messages')).messages.at(-1).text,'[已撤回]')
})

test('task dispatch can be withdrawn or reassigned but cannot be detached by an edit',async t=>{
 const {owner,member,bot,next,post,review,id}=await stage(t)
 const {id:task}=await owner.post('tasks',{title:'summary',channel:'ideas',bot:'local',reviewer:'owner'})
 const dispatch=()=>owner.post('reviews',{action:'dispatch',task})
 const a=await dispatch()
 const j=await next()
 await post(j,'start')
 await owner.post('message',{id:a.message,action:'edit',text:'replace',mentions:['local']},409)
 await owner.post('message',{id:a.message,action:'delete'})
 const status=async ()=>(await owner.get('state')).tasks[0].progress
 assert.equal(await status(),'请求已取消')
 await dispatch()
 const k=await next()
 await post(k,'start');await post(k,'draft',{text:'no go'})
 await owner.post('tasks',{id:task,status:'doing',bot:'gemini'})
 await review(k,'approve',409,owner)
 assert.equal(await status(),'请求已取消')
 assert.ok(!(await bot.get('messages')).messages.some(m=>m.text==='no go'))
})

test('legacy AI text file must pass human review and only a human may retract it',async t=>{
 const {member,owner}=await stage(t)
 const b=member.bot(await member.post('bot',{name:'guest AI',provider:'other'}))
 const pending=await b.upload('general','report.md','text')
 assert.ok(pending.review)
 assert.equal((await owner.get('state')).files.length,0)
 await member.post('reviews',{action:'approve',id:pending.id,version:1})
 const file=(await owner.get('state')).files[0]
 await b.post('remove',{id:file.id},403)
 await member.post('remove',{id:file.id})
 assert.equal((await owner.get('state')).files.length,0)
})
