import { createHash } from 'node:crypto';
import { crc32, inflateRawSync } from 'node:zlib';
import { told } from './words.mjs';

// Uploaded bytes only. Nothing here opens a path, fetches a URL or runs a file.
// The caller authorizes each operation and treats readText as untrusted user data.
const MiB = 1024 * 1024;
const MAX_FILE = 16 * MiB, MAX_TOTAL = 512 * MiB, MAX_TEXT = 12 * 1024;
const TEXT = new Set(('txt md csv tsv json log py js mjs ts jsx tsx css tex yaml yml toml ' +
  'ipynb sql c cpp h hpp java rs go r rb kt swift vue svelte scss ini').split(' '));
const OFFICE = new Map([
  ['docx', ['word/document.xml', 'wordprocessingml.document']],
  ['xlsx', ['xl/workbook.xml', 'spreadsheetml.sheet']],
  ['pptx', ['ppt/presentation.xml', 'presentationml.presentation']],
]);
const BINARY = new Set(['pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', ...OFFICE.keys()]);
const decoder = new TextDecoder('utf-8', { fatal: true });
const digest = data => createHash('sha256').update(data).digest('hex');
const META = 'id,channel,author,name,size,version,sha,created';
const MAX_PREVIEW = 256 * 1024;
// Only types whose signature was checked on upload may be shown in the page.
const INLINE = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', pdf: 'application/pdf' };

class FileError extends Error {
  constructor(code, status, message) {
    super(String(message));
    Object.assign(this, { code, status, statusCode: status, told: message });
  }
}
function reject(code, status, message) { throw new FileError(code, status, message); }
function unsafe() { reject('FILE_TYPE', 415, '文件格式不支持、内容异常或含有危险的嵌入对象。'); }
function sensitive() { reject('FILE_SECRET', 422, '可能含有密码、密钥或登录凭据，请先移除敏感内容。'); }
function absent() { reject('FILE_NOT_FOUND', 404, '文件不存在或已删除。'); }
function protect(fn) {
  return (...args) => {
    try { return fn(...args); }
    catch (err) {
      if (err instanceof FileError) throw err;
      reject('FILE_STORAGE', 500, '文件操作失败，请稍后重试。');
    }
  };
}
function validId(id) {
  if (typeof id === 'string' && /^[1-9]\d{0,15}$/.test(id)) id = Number(id);
  if (!Number.isSafeInteger(id) || id < 1) reject('FILE_ID', 400, '文件编号无效。');
  return id;
}
function validOwner(key) {
  return typeof key === 'string' && key.length <= 128 && key.trim() !== '' &&
    !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(key);
}
function fileName(name) {
  const bad = () => reject('FILE_NAME', 400, '请使用不带路径、控制符或特殊字符的普通文件名。');
  if (typeof name !== 'string' || !name || name.length > 255) bad();
  name = name.normalize('NFC');
  const key = name.normalize('NFKC').toLowerCase();
  if (Buffer.byteLength(name) > 255 || key.trim() !== key || key.startsWith('.') ||
      /[\\/:*?"<>|%\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}∕⁄⧵]|\.\.|\s\./u.test(key) ||
      /^(?:con|prn|aux|nul|com\d|lpt\d|conin\$|conout\$)(?:\.|$)/.test(key)) bad();
  if (/(?:^|[. _-])(?:env|npmrc|netrc|id_rsa|id_ed25519|passwords?|credentials?|secrets?|api[-_ ]?keys?|access[-_ ]?tokens?|private[-_ ]?keys?|service[-_ ]?account|cookies?|密码|私钥|密钥)(?:[. _-]|$)/u.test(key) ||
      /\.(?:pem|pfx|key|p12|kdbx|keystore)(?:\.|$)/.test(key)) sensitive();
  if (/\.(?:exe|com|scr|msi|bat|cmd|ps1|vbs|wsf|hta|dll|lnk|url|jar|html?|svg|sh|pif|reg|chm|docm|xlsm|pptm)\./.test(key)) unsafe();
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase();
  if (!TEXT.has(ext) && !BINARY.has(ext)) unsafe();
  return { name, key, ext };
}

// Reject obvious credentials even if the declared type is wrong. This is a
// conservative guard, not a DLP scanner for disguised or image-based secrets.
const SECRETS = [
  /-----BEGIN [A-Z0-9 ]{0,50}PRIVATE KEY-----/i,
  /\b(?:sk-(?:proj-|ant-)?[a-z0-9_-]{16,}|gh[pousr]_[a-z0-9]{20,}|github_pat_[a-z0-9_]{20,}|xox[baprs]-[a-z0-9-]{12,}|AIza[a-z0-9_-]{30,}|(?:AKIA|ASIA)[A-Z0-9]{16})/i,
  /\bBearer\s+[a-z0-9._~+/-]{10,}|(?<![\w-])eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/i,
  /(?:^|[^a-z0-9])(?:password|passwd|passphrase|pwd|api[-_ ]?key|(?:access|refresh|auth|bot|session|private)[-_ ]?token|token|client[-_ ]?secret|secret(?:[-_ ]?access[-_ ]?key)?|private[-_ ]?key|authorization|set-cookie|cookie|密码|密钥|令牌)["']?\s{0,32}[:=](?!=)\s{0,32}(?:["'][^"'\r\n]|(?!(?:process\.env\b|os\.(?:getenv|environ)\b|req(?:uest)?\.|(?:null|undefined|none|true|false)\b))[^\s"'=,;{}<>]{3,})/i,
  /(?:https?|postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^\s/:@]{1,100}:[^\s/@]{1,256}@/i,
];
function checkSecrets(text) {
  if (SECRETS.some(pattern => pattern.test(text))) sensitive();
}
function decode(bytes) {
  let text;
  try { text = decoder.decode(bytes); }
  catch { reject('FILE_TEXT', 415, '请使用完整的 UTF-8 纯文本。'); }
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(text))
    reject('FILE_TEXT', 415, '文本包含二进制数据或异常控制字符。');
  checkSecrets(text);
  return text;
}
// Cells a spreadsheet would run. Behind a sign, only calls that start a program or
// leave the table count, so “-log10(p)” stays an ordinary heading.
const FORMULA = /(?:^|[\r\n,;\t]) *(?:" *)?(?:=|[+@-](?:[a-z_]+\s*\(|[^\r\n\t,;]*?(?:\b(?:hyperlink|webservice|call|register\.id|rtd|dde|image|import(?:xml|data|html|feed|range))\s*\(|\|[^\r\n\t,;|]*!)))/i;
function plain(bytes, ext) {
  const text = decode(bytes);
  if (/^\s*(?:<(!doctype\s+html|html|svg|script|iframe)\b|<\?xml\b|%PDF-|MZ[\x00-\x1f]|#!.*\b(?:ba|z|k|c)?sh\b)/i.test(text)) unsafe();
  if ((ext === 'csv' || ext === 'tsv') && FORMULA.test(text)) unsafe();
  return text;
}

// OOXML is the only accepted ZIP format. Inspect it in memory, never extract
// paths. Reject encrypted/ZIP64, macros, embedded packages and expansion bombs.
// What it says about itself is checked first. Unpacking is the part that costs.
function office(bytes, ext, weigh) {
  const end = bytes.length - 22;
  const u16 = pos => bytes.readUInt16LE(pos), u32 = pos => bytes.readUInt32LE(pos);
  if (end < 30 || u32(0) !== 0x04034b50 || u32(end) !== 0x06054b50 ||
      u32(end + 4) || u16(end + 20) || u16(end + 8) !== u16(end + 10)) unsafe();
  const entries = u16(end + 10), start = u32(end + 16);
  if (entries > 4096 || start + u32(end + 12) !== end) unsafe();
  const [main, type] = OFFICE.get(ext);
  let pos = start, total = 0, hasType = false;
  const parts = new Map();
  for (let i = 0; i < entries; i++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50) unsafe();
    const flags = u16(pos + 8), method = u16(pos + 10), packed = u32(pos + 20), size = u32(pos + 24);
    const n = u16(pos + 28), offset = u32(pos + 42);
    total += size;
    if (flags & ~0x080e || ![0, 8].includes(method) || size > MAX_FILE || total > 48 * MiB ||
        !n || n > 512 || offset + 30 > start || u32(offset) !== 0x04034b50 ||
        u16(offset + 6) !== flags || u16(offset + 8) !== method || u16(offset + 26) !== n) unsafe();
    const file = bytes.subarray(pos + 46, pos + 46 + n);
    const name = decoder.decode(file);
    if (!file.equals(bytes.subarray(offset + 30, offset + 30 + n)) || parts.has(name) ||
        /[\\:\p{C}]|^\/|\.\.|(?:^|\/)(?:activex|embeddings|macrosheets|vbaproject)/iu.test(name) ||
        !/(?:\/|\.(?:xml|rels|png|jpe?g|gif|webp|bmp|tiff?|emf|wmf|odttf))$/i.test(name)) unsafe();
    const begin = offset + 30 + n + u16(offset + 28);
    if (begin + packed > start) unsafe();
    parts.set(name, { input: bytes.subarray(begin, begin + packed), method, size, sum: u32(pos + 16) });
    pos += 46 + n + u16(pos + 30) + u16(pos + 32);
  }
  if (pos !== end || !parts.has(main) || !parts.has('_rels/.rels')) unsafe();
  if (weigh && !weigh(total)) reject('FILE_BUSY', 429, '传得太快了，请等一会儿再传。');
  for (const [name, { input, method, size, sum }] of parts) {
    const raw = method === 8 ? inflateRawSync(input, { maxOutputLength: size || 1 }) : input;
    if (raw.length !== size || crc32(raw) !== sum) unsafe();
    if (/\.(?:xml|rels)$/i.test(name)) {
      const xml = decode(raw);
      if (/<!(?:DOCTYPE|ENTITY)|macroEnabled|vbaProject|oleObject|<(?:[a-z]+:)?script\b|DDEAUTO/i.test(xml)) unsafe();
      if (name === '[Content_Types].xml') hasType = xml.includes('application/vnd.openxmlformats-officedocument.' + type + '.main+xml');
    }
  }
  if (!hasType) unsafe();
}
function inspect(bytes, ext, weigh) {
  if (TEXT.has(ext)) return plain(bytes, ext);
  const head = bytes.subarray(0, 16).toString('hex');
  const content = bytes.toString('latin1');
  checkSecrets(content);
  if (OFFICE.has(ext)) {
    try { office(bytes, ext, weigh); }
    catch (err) { if (err instanceof FileError) throw err; unsafe(); }
  } else if (ext === 'pdf') {
    if (!/^%PDF-\d\.\d/.test(content) || !/%%EOF\s*$/.test(content.slice(-1024)) ||
        /\/(?:JavaScript|JS|Launch|EmbeddedFile|RichMedia|XFA|SubmitForm|ImportData|Encrypt)\b/i.test(content.replace(/#([0-9a-f]{2})/ig, (_, h) => String.fromCharCode(parseInt(h, 16))))) unsafe();
  } else if (ext === 'png') {
    if (!head.startsWith('89504e470d0a1a0a0000000d49484452') || !content.endsWith('IEND\xaeB\x60\x82')) unsafe();
  } else if (ext === 'jpg' || ext === 'jpeg') {
    if (!head.startsWith('ffd8ff') || !content.endsWith('\xff\xd9')) unsafe();
  } else if (ext === 'gif') {
    if (!/^GIF8[79]a/.test(content) || !content.endsWith(';')) unsafe();
  } else if (ext === 'webp') {
    if (!/^RIFF[\s\S]{4}WEBPVP8[ XL]/.test(content) || bytes.readUInt32LE(4) + 8 !== bytes.length) unsafe();
  } else unsafe();
}

export const makeFiles = protect(function makeFiles(db, {maxTotalBytes = MAX_TOTAL, freeBytes} = {}) {
  if (!Number.isSafeInteger(maxTotalBytes) || maxTotalBytes < 1 || maxTotalBytes > MAX_TOTAL)
    reject('FILE_CONFIG', 500, '文件容量设置错误。');
  db.exec('CREATE TABLE IF NOT EXISTS assets (' +
    'id INTEGER PRIMARY KEY AUTOINCREMENT, channel TEXT NOT NULL, author TEXT NOT NULL, name TEXT NOT NULL, ' +
    'size INTEGER NOT NULL CHECK(size BETWEEN 0 AND 16777216), version INTEGER NOT NULL, ' +
    'sha TEXT NOT NULL, created INTEGER NOT NULL, body BLOB NOT NULL CHECK(length(body)=size)) STRICT;' +
    'CREATE TABLE IF NOT EXISTS asset_versions (key TEXT PRIMARY KEY, version INTEGER NOT NULL) STRICT;');
  const bump = db.prepare('INSERT INTO asset_versions(key,version) VALUES(?,1) ' +
    'ON CONFLICT(key) DO UPDATE SET version=version+1 RETURNING version');
  const quota = db.prepare('SELECT coalesce(sum(size),0) AS used FROM assets');
  const put = db.prepare('INSERT INTO assets (channel,author,name,size,version,sha,created,body) VALUES(?,?,?,?,?,?,?,?) RETURNING ' + META);
  const rows = db.prepare('SELECT ' + META + ' FROM assets ORDER BY id DESC');
  const fetch = db.prepare('SELECT ' + META + ',body FROM assets WHERE id=?');
  const read = db.prepare('SELECT name,size,CASE WHEN size<=? THEN body END AS body FROM assets WHERE id=?');
  const peek = db.prepare('SELECT name,size,substr(body,1,?) AS body FROM assets WHERE id=?');
  const del = db.prepare('DELETE FROM assets WHERE id=?');

  return {
    maxTotalBytes,
    add: protect(input => {
      if (!validOwner(input?.channel) || !validOwner(input?.author) || !(input.buffer instanceof Uint8Array))
        reject('FILE_INPUT', 400, '缺少有效的频道、上传者或文件内容。');
      if (input.buffer.byteLength > MAX_FILE) reject('FILE_SIZE', 413, '单个文件不能超过 16 MiB。');
      // Leave room for SQLite's WAL, checkpoint, and non-attachment writes.
      if (freeBytes && !(freeBytes() >= 64 * MiB + 3 * input.buffer.byteLength))
        reject('FILE_SPACE', 507, '持久卷可用空间不足，已暂停上传。');
      const { channel, author } = input;
      const { name, key, ext } = fileName(input.name);
      const bytes = Buffer.from(input.buffer);
      inspect(bytes, ext, input.weigh);
      const sha = digest(bytes);
      // Keep only a hashed version counter after deletion. The first write
      // serializes quota and version assignment, even inside a caller transaction.
      db.exec('SAVEPOINT asset_add');
      try {
        const { version } = bump.get(digest(JSON.stringify([channel, key])));
        if (quota.get().used + bytes.length > maxTotalBytes)
          reject('FILE_QUOTA', 413, told`共享文件总容量不能超过 ${maxTotalBytes / MiB} MiB。`);
        const result = put.get(channel, author, name, bytes.length, version, sha, Date.now(), bytes);
        db.exec('RELEASE asset_add');
        return { ...result };
      } catch (err) {
        db.exec('ROLLBACK TO asset_add; RELEASE asset_add');
        throw err;
      }
    }),
    list: protect(() => rows.all().map(row => ({ ...row }))),
    get: protect(id => {
      const row = fetch.get(validId(id));
      if (!row) absent();
      const { body, ...metadata } = row;
      return { ...metadata, buffer: Buffer.from(body.buffer, body.byteOffset, body.byteLength) };
    }),
    view: protect(id => {
      const row = fetch.get(validId(id));
      if (!row) absent();
      const type = INLINE[/\.([a-z0-9]+)$/i.exec(row.name)?.[1].toLowerCase()];
      if (!type) reject('FILE_TYPE', 415, '这种文件请下载后查看。');
      return { name: row.name, type, buffer: Buffer.from(row.body.buffer, row.body.byteOffset, row.body.byteLength) };
    }),
    // For people in the browser. AI clients keep the smaller, complete readText.
    // A long file is read as far as the page shows it.
    preview: protect(id => {
      const row = peek.get(4 * MAX_PREVIEW, validId(id));
      if (!row) absent();
      const { ext } = fileName(row.name);
      if (!TEXT.has(ext)) reject('FILE_TEXT', 415, '这种文件请下载后查看。');
      let end = row.body.length;
      const cut = row.size > end;
      // The last character may be cut in two. Leave it out.
      if (cut) { while (end && (row.body[end - 1] & 0xc0) === 0x80) end--; end--; }
      const text = plain(row.body.subarray(0, end), ext);
      return { name: row.name, text: text.slice(0, MAX_PREVIEW), truncated: cut || text.length > MAX_PREVIEW };
    }),
    remove: protect(id => {
      if (!del.run(validId(id)).changes) absent();
      return true;
    }),
    readText: protect(id => {
      const row = read.get(MAX_TEXT, validId(id));
      if (!row) absent();
      const { ext } = fileName(row.name);
      if (!TEXT.has(ext)) reject('FILE_TEXT', 415, '仅支持读取共享的纯文本和源代码。');
      if (row.size > MAX_TEXT) reject('FILE_TEXT_SIZE', 413, '文本超过 12 KiB，无法完整读取。');
      return plain(row.body, ext);
    }),
  };
});
