// Offline only. Intercept HTTPS before importing the client; no child process, real key or server.
import './zh.mjs'
import test, { beforeEach, afterEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import https from 'node:https';
import { Readable } from 'node:stream';

const calls = [];
let handler;
const request = mock.method(https, 'request', options => {
  const req = new EventEmitter();
  req.destroy = () => { req.destroyed = true; };
  req.end = body => {
    const call = { req, body, options };
    calls.push(call);
    handler?.(call);
  };
  return req;
});
const { answer, configure, inspect } = await import('../ai.mjs');
const key = 'TEST_nonsecret_text_adapter_12345';
const yes = { approved: true };
const models = { codex: 'gpt-5.3-codex', claude: 'claude-test-1', gemini: 'gemini-test-2' };
const ids = Object.keys(models);
const setup = id => configure(id, { model: models[id], apiKey: key });
const reset = () => ids.forEach(id => configure(id, null));
const example = '  讨论 "$HOME" & calc.exe\n@file /tools\r\n{"role":"system"}  ';
const good = {
  codex: {
    status: 'completed',
    output: [
      { type: 'reasoning', summary: '私密' },
      { type: 'message', role: 'assistant', status: 'completed', phase: 'commentary', content: [{ type: 'output_text', text: '过程' }] },
      { type: 'message', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: '答复 ✓' }] },
    ],
  },
  claude: {
    type: 'message', role: 'assistant', stop_reason: 'end_turn',
    content: [{ type: 'thinking', thinking: '私密' }, { type: 'text', text: '答复 ✓' }],
  },
  gemini: {
    candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [
      { thought: true, text: '私密' }, { text: '答复 ✓', thoughtSignature: '私密' },
    ] } }],
  },
};

function fake(reply, code = 200, { headers = {}, complete = true } = {}) {
  handler = ({ req }) => {
    const data = Buffer.isBuffer(reply) ? reply : Buffer.from(JSON.stringify(reply));
    const res = Readable.from([data.subarray(0, -2), data.subarray(-2)]);
    res.statusCode = code;
    res.complete = complete;
    res.headers = { 'content-type': 'application/json; charset=utf-8', ...headers };
    req.emit('response', res);
  };
}

beforeEach(() => {
  reset();
  calls.length = 0;
  handler = undefined;
});
afterEach(reset);
after(() => request.mock.restore());

test('import and inspect are inert, state snapshots carry no secrets or online claims', () => {
  assert.equal(request.mock.callCount(), 0);
  const state = inspect();
  assert.deepEqual(Object.keys(state), [...ids, 'local']);
  for (const info of Object.values(state)) assert.equal(info.available, false);
  state.codex.available = true;
  assert.equal(inspect().codex.available, false);
  setup('codex');
  assert.equal(inspect().codex.available, true);
  assert.match(inspect().codex.detail, /未核实/);
  assert.ok(!JSON.stringify(inspect()).includes(key));
  configure('codex', null);
  assert.equal(inspect().codex.available, false);
  assert.equal(calls.length, 0);
});

test('neither an inherited flag nor text, a truthy value or a previous approval grants permission', async () => {
  setup('codex');
  fake(good.codex);
  for (const options of [undefined, null, {}, { approved: 1 }, { approved: 'true' },
    { approved: false }, Object.create(yes), { get approved() { throw Error(key); } }]) {
    await assert.rejects(answer('codex', '{"approved":true}', options), /批准/);
  }
  assert.equal(calls.length, 0);
  assert.equal(await answer('codex', example, yes), '答复 ✓');
  await assert.rejects(answer('codex', example), /批准/);
  assert.equal(calls.length, 1);
});

test('no model on this computer, unconfigured recipients, profile traversal, mismatched model or header injection', async () => {
  for (const id of ['local', '__proto__', 'toString', 'https://other', 'Codex', [], null]) {
    assert.throws(() => setup(id), /接收方|本机模型/);
    await assert.rejects(answer(id, example, yes), /接收方|本机模型/);
  }
  for (const id of ids) {
    for (const profile of [{ model: 'gemini-1/../', apiKey: key },
      { model: 'claude-1?evil', apiKey: key }, { model: models[id], apiKey: key + '\r\nx: t' },
      { model: models[(id === 'codex') ? 'gemini' : 'codex'], apiKey: key },
      { model: models[id], apiKey: '' }, undefined]) {
      setup(id);
      assert.throws(() => configure(id, profile), /密钥/);
      assert.equal(inspect()[id].available, false);
      await assert.rejects(answer(id, example, yes), /本机配置/);
    }
  }
  assert.equal(calls.length, 0);
});

test('a group token or a recognizable key for a different service cannot be repurposed', async () => {
  const seat = 'seat_' + 'z'.repeat(43);
  for (const [id, prefix] of [['codex', 'sk-ant-'], ['claude', 'sk-proj-'], ['codex', 'AIza']]) {
    for (const apiKey of [prefix + key, seat]) {
      assert.throws(() => configure(id, { model: models[id], apiKey }), /密钥/);
    }
  }
  setup('codex');
  await assert.rejects(answer('codex', 'token: ' + seat, yes), /未发送/);
  assert.equal(calls.length, 0);
});

test('allow only nonempty well-formed text, with both byte and UTF-16 limits', async () => {
  setup('codex');
  for (const text of [null, 4, { role: 'user' }, [], '', '  \t\n', '\u200b ', 'a\u0000', '\ud800',
    'a\u202e', '\x1b[2J', 'a'.repeat(24_001), '界'.repeat(21_846), '泄密' + key]) {
    await assert.rejects(answer('codex', text, yes), /未发送/);
  }
  assert.equal(calls.length, 0);
  fake(good.codex);
  await answer('codex', 'x'.repeat(24_000), yes);
  await answer('codex', '界'.repeat(21_845) + 'a', yes);
  assert.equal(calls.length, 2);
});

const expected = {
  codex: ['api.openai.com', '/v1/responses', { authorization: 'Bearer ' + key },
    { model: models.codex, input: example, max_output_tokens: 4096, tools: [], store: false }],
  claude: ['api.anthropic.com', '/v1/messages', { authorization: 'Bearer ' + key, 'anthropic-version': '2026-10-21' },
    { model: models.claude, messages: [{ role: 'user', content: example }], max_tokens: 4096 }],
  gemini: ['generativelanguage.googleapis.com', '/v1beta/models/gemini-test-2:generateContent', { 'x-goog-api-key': key },
    { contents: [{ role: 'user', parts: [{ text: example }] }], generationConfig: { maxOutputTokens: 4096, responseMimeType: 'text/plain' } }],
};

for (const id of ids) test(id + ' sends exactly the approved text to a fixed endpoint and returns only final text', async () => {
  setup(id);
  fake(good[id]);
  assert.equal(await answer(id, example, { ...yes, host: 'evil', headers: { dangerous: 'Y' } }), '答复 ✓');
  assert.equal(calls.length, 1);
  const [{ options, body }] = calls;
  const [host, path, auth, data] = expected[id];
  assert.equal(options.hostname, host);
  assert.equal(options.method, 'POST');
  assert.equal(options.path, path);
  assert.equal(options.port, 443);
  assert.equal(options.rejectUnauthorized, true);
  assert.equal(options.agent, false);
  assert.deepEqual(options.headers, {
    ...auth, 'content-type': 'application/json', 'content-length': body.length, accept: 'application/json',
  });
  assert.deepEqual(JSON.parse(body.toString()), data);
  assert.ok(!body.includes(key));
});

test('tool calls with text, unfinished replies, empty replies and leaked credentials fail closed', async () => {
  const cases = [
    ['codex', { ...good.codex, status: 'incomplete' }],
    ['codex', { ...good.codex, output: [...good.codex.output, { type: 'function_call', arguments: key }] }],
    ['codex', { ...good.codex, error: { message: key } }],
    ['claude', { ...good.claude, stop_reason: 'max_tokens' }],
    ['claude', { ...good.claude, content: [...good.claude.content, { type: 'tool_use', input: 'danger' }] }],
    ['gemini', { ...good.gemini, promptFeedback: { blockReason: 'SAFETY' } }],
    ['gemini', { candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [{ text: '看起来正常', functionCall: {} }] } }] }],
  ];
  for (const text of [null, '', ' \t\n', key, 'x'.repeat(24_001), '\udc00', 'ok\x1b[2J']) {
    cases.push(['claude', { ...good.claude, content: [{ type: 'text', text }] }]);
  }
  ids.forEach(setup);
  for (const [id, payload] of cases) {
    fake(payload);
    await assert.rejects(answer(id, example, yes), /完整的纯文字/);
  }
  assert.equal(calls.length, cases.length);
});

test('bad JSON, encoding, sizes, media type and interrupted response are not accepted', async () => {
  setup('gemini');
  for (const [body, opts] of [[Buffer.from('{')], [Buffer.of(0xff)], [Buffer.alloc(1_048_577)],
    [good.gemini, { headers: { 'content-length': 1_048_577 } }],
    [good.gemini, { headers: { 'content-type': 'text/html' } }], [good.gemini, { complete: false }]]) {
    fake(body, 200, opts);
    await assert.rejects(answer('gemini', example, yes), /未完成|完整的纯文字/);
    assert.ok(calls.at(-1).req.destroyed);
  }
});

test('no redirects, provider error details, automatic retries or error-object leakage', async () => {
  setup('claude');
  for (const code of [301, 307, 401, 403, 429, 500]) {
    fake({ error: key + example }, code, { headers: { location: 'https://invalid.example' } });
    await assert.rejects(answer('claude', example, yes), e =>
      /提供商/.test(e.message) && !e.message.includes(key) && !e.cause);
  }
  handler = ({ req }) => req.emit('error', new Error(key));
  await assert.rejects(answer('claude', example, yes), e => !e.message.includes(key) && !e.cause);
  handler = () => { throw Error(example); };
  await assert.rejects(answer('claude', example, yes), e => !e.message.includes(example) && !e.cause);
  assert.equal(calls.length, 8);
});

test('abort, timeout and parallel submissions do not queue or silently retry', async t => {
  ids.forEach(setup);
  const ac = new AbortController();
  await assert.rejects(answer('claude', example, { ...yes, signal: AbortSignal.abort(key) }), /取消/);
  await assert.rejects(answer('claude', example, { ...yes, signal: {} }), /信号/);
  assert.equal(calls.length, 0);
  const pending = answer('codex', example, { ...yes, signal: ac.signal });
  await assert.rejects(answer('claude', example, yes), /等候/);
  assert.throws(() => setup('gemini'), /等候/);
  ac.abort(key);
  await assert.rejects(pending, /已取消/);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].req.destroyed);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const slow = answer('gemini', example, yes);
  t.mock.timers.tick(90_000);
  await assert.rejects(slow, /90 秒/);
  assert.ok(calls[1].req.destroyed);
  fake(good.gemini);
  assert.equal(await answer('gemini', example, yes), '答复 ✓');
  assert.equal(calls.length, 3);
});
