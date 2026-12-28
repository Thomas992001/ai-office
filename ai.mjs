// Optional, member-side only. No subprocesses, login discovery, tools or API probes.
import https from 'node:https';
import { rootCertificates } from 'node:tls';
import { addAbortListener } from 'node:events';
import { debuglog } from 'node:util';
import { tr } from './client-lang.mjs';

const providers = new Map([
  ['codex', { label: 'Codex · OpenAI API', host: 'api.openai.com', model: /(?:^|-)codex(?:-|$)/ }],
  ['claude', { label: 'Claude · Anthropic API', host: 'api.anthropic.com', model: /^claude-.+/ }],
  ['gemini', { label: 'Gemini · Google API', host: 'generativelanguage.googleapis.com', model: /^gemini-.+/ }],
]);
const local = new Map();
const limit = 1024 * 1024;
const deadline = 90_000;
const maxTokens = 4_096;
const busyMessage = tr`本机正在等候另一条回复，请稍后重新确认。`;
const cancelled = tr`本次等待已取消。已经发出的请求可能仍会计费。`;
const manual = tr`本机模型不走这里，请用 node client.mjs worker 启动。`;
const invalid = tr`未收到完整的纯文字答复，请在本机核对接口和模型。`;
const seatToken = /seat_[A-Za-z0-9_-]{43}/;
let busy = false;

export function inspect() {
  const state = {};
  for (const [id, { label }] of providers) {
    const available = local.has(id);
    state[id] = {
      available, label,
      detail: available ? tr`本机已配置，连接情况未核实。每条需另行批准。` : tr`未配置独立 API，可人工转交。`,
    };
  }
  state.local = { available: false, label: tr`本机模型`, detail: manual };
  return state;
}

function provider(id) {
  if (id === 'local') throw new Error(manual);
  if (!providers.has(id)) throw new Error(tr`未识别的接收方。`);
  return providers.get(id);
}

// Called only by the member's trusted terminal. Passing null forgets this binding.
export function configure(id, profile) {
  const service = provider(id);
  if (busy) throw new Error(busyMessage);
  local.delete(id);
  if (profile === null) return;
  if (debuglog('http').enabled || debuglog('https').enabled) {
    throw new Error(tr`本机启用了网络调试日志，未接受密钥。`);
  }
  const { model, apiKey } = profile ?? {};
  if (typeof model !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,127}$/.test(model) ||
      !service.model.test(model) || typeof apiKey !== 'string' ||
      !/^[A-Za-z0-9._~+-]{16,512}$/.test(apiKey) || model.includes(apiKey) ||
      seatToken.test(model) || apiKey.startsWith('seat_') ||
      (apiKey.startsWith('sk-ant-') && id !== 'claude') ||
      (apiKey.startsWith('sk-proj-') && id !== 'codex') ||
      (apiKey.startsWith('AIza') && id !== 'gemini')) {
    throw new Error(tr`请检查本机模型名和该提供商的独立 API 密钥。`);
  }
  local.set(id, { model, apiKey });
}

function allowedText(text) {
  if (typeof text !== 'string' || text.length > 24_000 || !text.isWellFormed() ||
      Buffer.byteLength(text) > 65_536 || !/[^\s\p{Cf}]/u.test(text) ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(text)) return false;
  if (seatToken.test(text)) return false;
  for (const { apiKey } of local.values()) if (text.includes(apiKey)) return false;
  return true;
}

function requestFor(id, prompt, { model, apiKey }) {
  switch (id) {
    case 'codex':
      return {
        path: '/v1/responses',
        auth: { authorization: 'Bearer ' + apiKey },
        data: { model, input: prompt, store: false, max_output_tokens: maxTokens, tools: [] },
      };
    case 'claude':
      return {
        path: '/v1/messages',
        auth: { authorization: 'Bearer ' + apiKey, 'anthropic-version': '2026-10-21' },
        data: { model, messages: [{ role: 'user', content: prompt }], max_tokens: maxTokens },
      };
    case 'gemini':
      return {
        path: '/v1beta/models/' + model + ':generateContent',
        auth: { 'x-goog-api-key': apiKey },
        data: {
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { maxOutputTokens: maxTokens, responseMimeType: 'text/plain' },
        },
      };
  }
}

// Fail closed on tool calls, abnormal endings, non-text content and truncated results.
// Reasoning, diagnostics, receipts, citations and response headers are never forwarded.
function replyFrom(id, message) {
  if (!message || message.error) return;
  let parts;
  if (id === 'codex') {
    if (message.status !== 'completed' || message.incomplete_details || !Array.isArray(message.output)) return;
    for (const item of message.output) {
      if (item.type === 'reasoning') continue;
      if (item.type !== 'message' || item.role !== 'assistant' || item.status !== 'completed' ||
          !Array.isArray(item.content) || item.content.some(c => c.type !== 'output_text')) return;
      if (item.phase === 'commentary') continue;
      if (parts || (item.phase && item.phase !== 'final_answer')) return;
      parts = item.content;
    }
  } else if (id === 'claude') {
    if (message.type !== 'message' || message.role !== 'assistant' ||
        message.stop_reason !== 'end_turn' || !Array.isArray(message.content)) return;
    parts = message.content.filter(c => !['thinking', 'redacted_thinking'].includes(c.type));
    if (parts.some(c => c.type !== 'text')) return;
  } else if (id === 'gemini') {
    if (message.promptFeedback?.blockReason || !Array.isArray(message.candidates) ||
        message.candidates.length !== 1) return;
    const [{ finishReason, content }] = message.candidates;
    if (finishReason !== 'STOP' || content?.role !== 'model' || !Array.isArray(content.parts)) return;
    if (content.parts.some(c => Object.keys(c).some(k => !['text', 'thought', 'thoughtSignature'].includes(k)))) return;
    parts = content.parts.filter(c => !c.thought);
  }
  if (!parts?.length || parts.some(c => typeof c.text !== 'string')) return;
  const result = parts.map(c => c.text).join('\n');
  return allowedText(result) ? result.trim() : undefined;
}

function post(id, { host }, { path, auth, data }, signal) {
  return new Promise((resolve, reject) => {
    let req, response, listener, done = false;
    const timer = setTimeout(() => finish(tr`等待超过 90 秒，已断开。请求可能仍会计费。`), deadline);
    function finish(error, result) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      listener?.[Symbol.dispose]();
      if (error) {
        response?.destroy();
        req?.destroy();
        reject(new Error(error));
      } else {
        resolve(result);
      }
    }
    const failed = () => finish(tr`连接未完成，请检查本机网络。请求可能已经发出。`);
    try {
      if (signal) listener = addAbortListener(signal, () => finish(cancelled));
      if (signal?.aborted) return finish(cancelled);
      const body = Buffer.from(JSON.stringify(data));
      req = https.request({
        hostname: host, port: 443, method: 'POST', path,
        agent: false, rejectUnauthorized: true, ca: rootCertificates,
        headers: { ...auth, 'content-type': 'application/json', 'content-length': body.length, accept: 'application/json' },
      });
      req.once('error', failed);
      req.once('response', res => {
        res.once('error', failed);
        if (done) return res.destroy();
        response = res;
        const code = res.statusCode;
        if (code === 401 || code === 403) return finish(tr`提供商拒绝访问，请在本机核对密钥和模型权限。`);
        if (code === 429) return finish(tr`提供商限流或额度不足。本机没有自动重试。`);
        if (code !== 200) return finish(tr`提供商未返回成功状态。本机没有转发或重试。`);
        if (!/^application\/json(?:\s*;|$)/i.test(res.headers['content-type'] ?? '') ||
            Number(res.headers['content-length']) > limit) return finish(invalid);
        let size = 0;
        const chunks = [];
        res.on('data', chunk => {
          if (done) return;
          size += chunk.length;
          if (size > limit) return finish(invalid);
          chunks.push(chunk);
        });
        res.once('close', () => { if (!res.complete) failed(); });
        res.once('end', () => {
          if (done || !res.complete) return failed();
          try {
            const raw = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
            const text = replyFrom(id, JSON.parse(raw));
            if (!text) return finish(invalid);
            finish(null, text);
          } catch { finish(invalid); }
        });
      });
      req.end(body);
    } catch { failed(); }
  });
}

// Approval is a decision of the local interactive caller, never a field of an incoming message.
export async function answer(id, prompt, options = {}) {
  if (Object.getOwnPropertyDescriptor(options ?? {}, 'approved')?.value !== true) {
    throw new Error(tr`尚未在本机批准这次外发。`);
  }
  const service = provider(id);
  const profile = local.get(id);
  if (!profile) throw new Error(tr`请在本机配置独立 API 或使用人工转交。`);
  if (busy) throw new Error(busyMessage);
  if (!allowedText(prompt)) throw new Error(tr`请核对文本长度、控制字符及密钥，未发送。`);
  const { signal } = options;
  if (signal !== undefined && !(signal instanceof AbortSignal)) throw new Error(tr`取消信号无效。`);
  if (signal?.aborted) throw new Error(cancelled);
  busy = true;
  try {
    return await post(id, service, requestFor(id, prompt, profile), signal);
  } finally {
    busy = false;
  }
}
