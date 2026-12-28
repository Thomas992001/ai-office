import './zh.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeRoom } from '../server.mjs';


test('local owner enables another device, rejects a wrong password and evicts old sessions on reset',async t=>{
  const {guest,owner,joinMember}=await setup(t);
  const {member}=await joinMember('Other');
  await member.post('password',{password},403);
  await owner.post('profile',{name:'Host'});
  await owner.post('password',{password:'short'},400);
  await owner.post('password',{password});
  await guest.post('login',{name:'Host',password:'different-password'},403);
  const second=await guest.signIn('login',{name:'Host',password});
  assert.equal((await second.get('state')).me,'owner');
  await owner.post('password',{password:password+'-2'});
  await second.get('state',401);
  await guest.post('login',{name:'Host',password},403);
  assert.equal((await member.get('state')).users.find(u=>u.id==='owner').name,'Host');
});

test('obvious seat secrets and invitations rejected in messages, labels, edits and file bytes', async t=>{
  const {owner}=await setup(t);
  const {token}=await owner.post('bot',{id:'gemini'});
  const {code}=await owner.post('invite');
  const msg=await owner.post('messages',{channel:'general',text:'visible'});
  for(const s of [token,'#invite='+code]){
    await owner.post('messages',{channel:'general',text:'payload '+s},422);
    await owner.post('message',{id:msg.message.id,action:'edit',text:s},422);
    await owner.post('tasks',{channel:'general',title:s},422);
    await owner.upload('general','file.txt',s,422);
    await owner.upload('general',s+'.txt','text',422);
  }
  assert.equal((await owner.get('messages')).messages.length,1);
  assert.equal((await owner.get('state')).files.length,0);
  // Wide letters become plain ones in a name, so a key must not hide in them.
  const wide=s=>s.replace(/[!-~]/g,c=>String.fromCharCode(c.charCodeAt()+0xfee0));
  for(const name of ['sk-'+'x'.repeat(22),wide('sk-'+'x'.repeat(22)),wide('dt_'+'x'.repeat(22))]){
    await owner.post('bot',{name,provider:'other'},422);
    await owner.post('channel',{name},422);
    await owner.upload('general',name+'.txt','text',422);
  }
});

test('one member cannot keep the room busy with files', async t=>{
  const {owner}=await setup(t),MiB=1024*1024,big=Buffer.alloc(16*MiB,'a');
  let sent=0,status=200;
  while(status===200&&sent<20){
    const res=await owner.request('files?'+new URLSearchParams({channel:'general',name:'big'+sent+'.txt',quiet:'1'}),big,[200,429]);
    ({status}=res);const {file,error}=await res.json();
    if(status===200){sent++;await owner.post('remove',{type:'file',id:file.id})}else assert.match(error,/等一会儿/);
  }
  assert.ok(sent>=12&&sent<=14,'refused after '+sent);
  const {file}=await owner.upload('general','small.txt','abc',[200,429]);
  if(file)assert.equal((await owner.get('files/'+file.id+'/preview')).text,'abc');
});

test('public-origin simulation keeps bootstrap local and sets Secure session cookies',async t=>{
  const external='https://work.invalid';
  const room=makeRoom({external,starter:false});
  t.after(()=>room.close());
  const local=await room.start(0);
  const {request}=await import('node:http');
  function remote(route,body){
    return new Promise((resolve,reject)=>{
      const req=request(local+'/api/'+route,{method:'POST',headers:{
        host:'work.invalid',origin:external,'x-forwarded-for':'192.0.2.1','x-room':'1',
        'content-type':'application/json'}},res=>{
          res.resume(); res.once('end',()=>resolve(res));
        });
      req.on('error',reject);req.end(JSON.stringify(body));
    });
  }
  const code=room.boot();
  assert.equal((await remote('bootstrap',{code})).statusCode,403);
  const owner=await api(local).signIn('bootstrap',{code});
  const ticket=await owner.post('invite');
  const result=await remote('join',{name:'Browser',password,code:ticket.code});
  assert.equal(result.statusCode,200);
  assert.match(result.headers['set-cookie'][0],/; Secure$/);
});

// All accounts, keys and documents are made inside disposable test rooms.
// Never follow a redirect or use a public endpoint, including for Drive.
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

test('owner ticket and invitation are single-use, even for concurrent joins', async t => {
  const { guest, owner, code } = await setup(t);
  await guest.get('state', 401);
  await guest.get('messages', 401);
  await guest.post('bootstrap', { code }, 403);
  assert.equal((await owner.get('state')).me, 'owner');
  const invite = await owner.post('invite');
  const requests = ['Kit', 'Lee'].map(name =>
    guest.request('join', { name, password, code: invite.code }, [200, 403]));
  const responses = await Promise.all(requests);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 403]);
  await Promise.all(responses.map(r => r.json()));
  assert.equal((await owner.get('state')).users.filter(u => u.kind === 'human').length, 2);
  const pending = await owner.post('invite');
  await owner.post('expire');
  await guest.post('join', { name: 'Cam', password, code: pending.code }, 403);
});

test('session logout, group roles, AI key rotation and removal of a member with their AI', async t => {
  const { guest, owner, joinMember } = await setup(t);
  const { member, id } = await joinMember('Sam');
  const login = () => guest.signIn('login', { name: 'Sam', password });
  const other = await login();
  await other.post('logout');
  await other.get('state', 401);
  const ownKey = await owner.post('bot', { id: 'codex' });
  const ownBot = owner.bot(ownKey);
  const key = await member.post('bot', { name: 'Sam的助手', provider: 'other' });
  const bot = member.bot(key);
  const state = await bot.get('state');
  assert.equal(state.me, key.id);
  assert.equal(state.users.find(u => u.id === key.id).owner, id);
  for (const u of state.users) {
    for (const field of ['pass', 'keyhash', 'token', 'password']) assert.equal(field in u, false);
  }
  for (const actor of [member, bot, ownBot]) {
    await actor.post('invite', {}, 403);
    await actor.post('expire', {}, 403);
    await actor.post('profile', { name: 'NewOwner' }, 403);
    await actor.post('channel', { name: '新频道' }, 403);
    await actor.post('bot', { id: 'codex' }, 403);
    await actor.post('revoke', { id: 'owner' }, 403);
  }
  await owner.post('bot', { id: key.id }, 403);
  await member.post('revoke', { id: 'codex' }, 403);
  await bot.post('bot', { name: '小助手', provider: 'other' }, 403);
  const rotated = member.bot(await member.post('bot', { id: key.id }));
  await bot.get('state', 401);
  assert.equal((await rotated.get('state')).me, key.id);
  await member.post('revoke', { id: key.id });
  await rotated.get('state', 401);
  const replacement = member.bot(await member.post('bot', { id: key.id }));
  const second = await login();
  await owner.post('revoke', { id });
  for (const actor of [member, second, replacement]) await actor.get('state', 401);
  await guest.post('login', { name: 'Sam', password }, 403);
  assert.equal((await ownBot.get('state')).me, 'codex');
});

test('revocation immediately ends the member’s open notification stream', async t => {
  const { owner, joinMember } = await setup(t);
  const { member, id } = await joinMember('Rae');
  const stream = await member.request('events');
  const reader = stream.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    assert.match((await reader.read()).value, /ready/);
    await owner.post('messages', { channel: 'general', text: 'visible' });
    assert.match((await reader.read()).value, /data: changed/);
    await owner.post('revoke', { id });
    await owner.post('messages', { channel: 'general', text: 'after removal' });
    assert.equal((await reader.read()).done, true);
  } finally {
    await reader.cancel().catch(() => {});
  }
});

test('shared channels, replies, scoped mentions, paging, reactions, moderation', async t => {
  const { owner, joinMember } = await setup(t);
  const { member, id } = await joinMember('Lou');
  const bot = owner.bot(await owner.post('bot', { id: 'codex' }));
  const { id: channel } = await owner.post('channel', { name: '草稿', topic: '仅测试' });
  await owner.post('channel', { name: '草稿' }, 409);
  assert.ok((await member.get('state')).channels.some(c => c.id === channel && c.topic === '仅测试'));
  const { message: first } = await owner.post('messages',
    { channel, text: '@Codex Test discussion', mentions: ['codex', 'codex'] });
  assert.equal(first.author, 'owner');
  assert.deepEqual(first.mentions, ['codex']);
  assert.deepEqual((await bot.get('messages?mentions=1')).messages, [first]);
  assert.deepEqual((await owner.get('messages?mentions=1')).messages, []);
  await member.post('messages', { channel, text: 'test', mentions: ['absent'] }, 400);
  await bot.post('messages', { channel, text: 'test', mentions: [id] }, 403);
  await bot.post('messages', { channel: 'general', text: 'wrong channel', reply: first.id }, 400);
  const draft = await bot.post('messages', { channel, text: 'answer', reply: first.id });
  assert.equal(draft.review, true);
  assert.deepEqual((await member.get('messages?channel=' + channel)).messages, [first]);
  const approval = { action: 'approve', id: draft.id, version: 1 };
  await member.post('reviews', approval, 403);
  const published = await owner.post('reviews', approval);
  const reply = (await member.get('messages?channel=' + channel)).messages.find(m => m.id === published.id);
  assert.equal(reply.text, 'answer');
  assert.equal(reply.author, 'codex');
  assert.equal(reply.reply, first.id);
  const path = 'messages?channel=' + channel;
  assert.deepEqual((await owner.get(path + '&before=' + reply.id)).messages, [first]);
  assert.deepEqual((await owner.get(path + '&after=' + first.id)).messages, [reply]);
  assert.deepEqual((await owner.get(path + '&q=DISCUSSION')).messages, [first]);
  await bot.post('message', { id: first.id, action: 'pin' }, 403);
  await owner.post('message', { id: first.id, action: 'pin' });
  await member.post('react', { id: first.id, emoji: '👍' });
  const pins = () => owner.get(path + '&pinned=1').then(r => r.messages);
  assert.deepEqual((await pins())[0].reactions, [{ uid: id, emoji: '👍' }]);
  await member.post('react', { id: first.id, emoji: '👍' });
  assert.deepEqual((await pins())[0].reactions, []);
  await member.post('message', { id: reply.id, action: 'delete' }, 403);
  await bot.post('message', { id: first.id, action: 'edit', text: 'change' }, 403);
  await owner.post('message', { id: first.id, action: 'edit', text: 'revised' });
  assert.deepEqual((await bot.get('messages?mentions=1')).messages, []);
  assert.equal((await pins())[0].text, 'revised');
  await owner.post('message', { id: first.id, action: 'delete' });
  assert.deepEqual(await pins(), []);
  const history = (await owner.get(path)).messages;
  assert.equal(history[0].text, '[已撤回]');
  assert.equal(history[1].reply, history[0].id);
});

test('a successful write cannot orphan a channel, mention or assignee by retaining padding', async t => {
  const { owner } = await setup(t);
  const r = await owner.post('messages', { channel: ' general ', text: 'one' }, [200, 400, 404]);
  const m = await owner.post('messages',
    { channel: 'general', text: 'two', mentions: [' owner '] }, [200, 400]);
  const task = await owner.post('tasks',
    { channel: 'general', title: 'list', assignee: ' owner ' }, [200, 400]);
  const visible = (await owner.get('messages?channel=general')).messages;
  if (r.message) assert.ok(visible.some(x => x.id === r.message.id));
  const mentions = (await owner.get('messages?mentions=1')).messages;
  if (m.message) assert.ok(mentions.some(x => x.id === m.message.id));
  const state = await owner.get('state');
  if (task.id) assert.equal(state.tasks.find(x => x.id === task.id).assignee, 'owner');
  assert.deepEqual((await owner.get('messages')).messages, visible);
});

test('attachment bytes and versions, authenticated access, per-channel history and removal', async t => {
  const { owner, guest, joinMember } = await setup(t);
  const { member, id } = await joinMember('Jin');
  const bot = owner.bot(await owner.post('bot', { id: 'gemini' }));
  const text = '模拟记录\r\nα β γ\n';
  const name = '纪要.md';
  const { file: v1 } = await member.upload('general', name, text);
  const { file: v2 } = await owner.upload('general', name, 'v2');
  const { file: other } = await owner.upload('ideas', name, 'other channel');
  assert.deepEqual([v1.version, v2.version, other.version], [1, 2, 1]);
  assert.equal(v1.author, id);
  assert.equal(v1.size, Buffer.byteLength(text));
  assert.equal(v1.sha, createHash('sha256').update(text).digest('hex'));
  assert.deepEqual((await member.get('state')).files, [other, v2, v1]);
  const url = 'files/' + v1.id;
  await guest.get(url, 401);
  await guest.get(url + '/text', 401);
  const download = await owner.request(url);
  assert.equal(download.headers.get('content-type'), 'application/octet-stream');
  assert.ok(download.headers.get('content-disposition').includes(encodeURIComponent(name)));
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), Buffer.from(text));
  assert.equal((await bot.get(url + '/text')).text, text);
  await member.upload('general', 'empty.pdf', 'not a PDF', 415);
  await owner.upload('general', 'credentials.txt', 'synthetic', 422);
  await bot.post('remove', { type: 'file', id: v1.id }, 403);
  await member.post('remove', { type: 'file', id: v2.id }, 403);
  const history = async () => (await owner.get('messages?channel=general')).messages;
  const posts = await history();
  assert.deepEqual(posts.map(m => m.file), [v1.id, v2.id]);
  await member.post('message', { id: posts[0].id, action: 'delete' }, 400);
  await owner.post('remove', { type: 'file', id: v1.id });
  await member.get(url, 404);
  await bot.get(url + '/text', 404);
  const removed = (await history())[0];
  assert.equal(removed.file, null);
  assert.ok(!removed.text.includes(name));
  assert.equal((await owner.get('files/' + v2.id + '/text')).text, 'v2');
  assert.equal((await member.upload('general', name, 'v3')).file.version, 3);
});

test('Drive references are limited to shared files, folders and documents', async t => {
  const { owner, joinMember } = await setup(t);
  const { member } = await joinMember('Aki');
  const add = (url, status) => owner.post('links', { channel: 'ideas', name: '演示资料', url }, status);
  const folder = 'https://drive.google.com/drive/folders/Synthetic_folder';
  const sheet = 'https://docs.google.com/spreadsheets/d/Synthetic_sheet/edit';
  const { id } = await add(drive + '?usp=sharing&resourcekey=synthetic');
  await add(folder);
  await add(sheet + '?gid=123&usp=sharing');
  for (const url of [
    drive.replace('https:', 'http:'), 'https://example.org/file/d/Synthetic_id_001/view',
    'https://drive.google.com/drive/my-drive', 'https://docs.google.com/',
    'https://drive.google.com/drive/shared-with-me', 'unshared document'
  ]) await add(url, 400);
  const { links } = await member.get('state');
  assert.deepEqual(links.map(x => x.url), [sheet + '?gid=123', folder, drive + '?resourcekey=synthetic']);
  assert.ok(links.every(x => x.author === 'owner' && x.channel === 'ideas'));
  const history = async () => (await member.get('messages?channel=ideas')).messages;
  assert.deepEqual((await history()).map(x => x.link), links.map(x => x.id).reverse());
  await member.post('remove', { type: 'link', id }, 403);
  await owner.post('remove', { type: 'link', id });
  assert.equal((await history())[0].link, null);
  assert.ok(!(await member.get('state')).links.some(x => x.id === id));
});

test('humans create and claim tasks, only authorized people update assigned tasks', async t => {
  const { owner, joinMember } = await setup(t);
  const { member: first, id } = await joinMember('Morgan');
  const { member: second } = await joinMember('Alex');
  const bot = owner.bot(await owner.post('bot', { id: 'claude' }));
  const data = { channel: 'library', title: '整理模拟结论' };
  const { id: task } = await owner.post('tasks', data);
  const getTask = async () => (await bot.get('state')).tasks.find(x => x.id === task);
  assert.equal((await getTask()).status, 'todo');
  assert.equal((await getTask()).assignee, null);
  await bot.post('tasks', data, 403);
  await bot.post('tasks', { id: task, status: 'doing' }, 403);
  await first.post('tasks', { id: task, status: 'done' }, 403);
  await first.post('tasks', { id: task, status: 'doing' });
  assert.equal((await getTask()).assignee, id);
  await second.post('tasks', { id: task, status: 'done' }, 403);
  await first.post('tasks', { id: task, status: 'done' });
  assert.equal((await getTask()).status, 'done');
  await owner.post('tasks', { id: task, status: 'todo' });
  assert.equal((await getTask()).status, 'todo');
  const assigned = await second.post('tasks', { ...data, assignee: id });
  await first.post('tasks', { id: assigned.id, status: 'done' });
  assert.equal((await second.get('state')).tasks.find(x => x.id === assigned.id).status, 'done');
  assert.equal((await first.get('messages?channel=library')).messages.length, 2);
});

test('a fresh Node process reopens the same temporary room with intact history', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'synthetic-room-'));
  try {
    const room = makeRoom({ dir, starter: false });
    let guest, owner, member, bot, invite, snapshot, history, file;
    try {
      guest = api(await room.start(0));
      owner = await guest.signIn('bootstrap', { code: room.boot() });
      invite = await owner.post('invite');
      member = await guest.signIn('join', { name: 'Min', password, code: invite.code });
      bot = member.bot(await member.post('bot', { name: 'M助手', provider: 'other' }));
      const { id: channel } = await owner.post('channel', { name: '恢复测试' });
      const { message } = await member.post('messages',
        { channel, text: '记录一', mentions: [(await bot.get('state')).me] });
      const draft = await bot.post('messages', { channel, text: '记录二', reply: message.id });
      assert.equal(draft.review, true);
      assert.deepEqual((await owner.get('messages?channel=' + channel)).messages, [message]);
      const approval = { action: 'approve', id: draft.id, version: 1 };
      await owner.post('reviews', approval, 403);
      const published = await member.post('reviews', approval);
      assert.equal((await owner.get('messages?channel=' + channel)).messages.find(m => m.id === published.id).text, '记录二');
      await member.post('react', { id: message.id, emoji: '✅' });
      await member.post('tasks', { channel, title: '复核记录', assignee: 'owner' });
      await owner.post('links', { channel, name: '资料', url: drive });
      await owner.upload(channel, 'sample.txt', 'first');
      file = (await member.upload(channel, 'sample.txt', 'second')).file;
      snapshot = await owner.get('state');
      history = await owner.get('messages');
    } finally {
      room.close();
    }
    // The new process receives only the disposable path. It cannot inherit
    // the old server's JS objects, tickets, ports or in-memory session state.
    const source = [
      'import { makeRoom } from ' + JSON.stringify(new URL('../server.mjs', import.meta.url).href) + ';',
      'const room = makeRoom({dir:process.argv[1],starter:false});',
      'process.once("disconnect",()=>room.close());',
      'process.send(await room.start(0));'
    ].join('\n');
    const child = spawn(process.execPath,
      ['--no-warnings', '--input-type=module', '--eval', source, dir],
      { stdio: ['ignore', 'ignore', 'inherit', 'ipc'], windowsHide: true });
    const exit = once(child, 'exit');
    try {
      const [base] = await Promise.race([
        once(child, 'message', { signal: AbortSignal.timeout(8000) }),
        exit.then(() => { throw new Error('Child exited before opening the test room'); })
      ]);
      const resumed = owner.at(base);
      const state = await resumed.get('state');
      for (const key of ['me', 'channels', 'tasks', 'links', 'files'])
        assert.deepEqual(state[key], snapshot[key]);
      assert.deepEqual(await resumed.get('messages'), history);
      assert.equal((await bot.at(base).get('messages?mentions=1')).messages[0].text, '记录一');
      assert.equal((await member.at(base).get('files/' + file.id + '/text')).text, 'second');
      assert.equal((await resumed.upload(file.channel, file.name, 'third')).file.version, 3);
      const fresh = guest.at(base);
      const login = await fresh.signIn('login', { name: 'Min', password });
      assert.equal((await login.get('state')).me, file.author);
      await fresh.post('join', { name: 'NewUser', password, code: invite.code }, 403);
    } finally {
      if (child.connected) child.disconnect();
      assert.deepEqual(await exit, [0, null]);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});
