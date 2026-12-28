import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { crc32, deflateRawSync } from 'node:zlib';
import { makeFiles } from '../files.mjs';

function setup(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const files = makeFiles(db);
  function add(name = 'notes.txt', body = 'abc', extra = {}) {
    return files.add({ channel: 'lobby', author: 'one', name, buffer: Buffer.from(body), ...extra });
  }
  return { files, db, add };
}

function denied(call, code, status) {
  assert.throws(call, err => {
    assert.equal(err.code, code);
    assert.equal(err.status, status);
    assert.equal(err.statusCode, status);
    assert.match(err.message, /[\p{Script=Han}]/u);
    assert.doesNotMatch(err.message, /private-sentinel|sqlite|constraint|\.txt/i);
    return true;
  });
}

test('metadata, detached buffers, reusable SQLite handle and atomic outer rollback', t => {
  const { db, files, add } = setup(t);
  const input = Buffer.from('abc');
  const a = add('项目.md', '', { buffer: input });
  input.fill(0);
  const expected = {
    id: 1, channel: 'lobby', author: 'one', name: '项目.md', size: 3, version: 1,
    sha: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', created: a.created,
  };
  assert.deepEqual(a, expected);
  assert.ok(Number.isSafeInteger(a.created) && Math.abs(Date.now() - a.created) < 10000);
  assert.deepEqual(files.list(), [expected]);
  const copy = files.get('1');
  assert.deepEqual(copy, { ...expected, buffer: Buffer.from('abc') });
  copy.buffer.fill(0);
  assert.equal(makeFiles(db).readText(1), 'abc');
  db.exec('BEGIN');
  assert.equal(add('项目.md').version, 2);
  db.exec('ROLLBACK');
  assert.deepEqual(files.list(), [expected]);
  assert.equal(add('项目.md').version, 2);
});

test('version numbers belong to a channel and normalized name, never to the uploader', t => {
  const { add, files, db } = setup(t);
  const a = add('cafe\u0301.md');
  const b = add('CAFÉ.MD', '2', { author: 'two' });
  const c = add('café.md', '3', { channel: 'elsewhere' });
  assert.deepEqual([a.version, b.version, c.version], [1, 2, 1]);
  assert.deepEqual(files.list(), [c, b, a]);
  assert.equal(files.remove(b.id), true);
  assert.deepEqual(files.list(), [c, a]);
  assert.equal(files.readText(a.id), 'abc');
  for (const fn of [files.remove, files.get, files.readText]) denied(() => fn(b.id), 'FILE_NOT_FOUND', 404);
  files.remove(a.id);
  const d = add('café.md');
  assert.ok(d.id > c.id);
  assert.equal(d.version, 3);
  assert.equal(db.prepare('SELECT count(*) AS n FROM assets').get().n, 2);
});

test('names, ids and uploads require explicit, safe values', t => {
  const { files, add } = setup(t);
  for (const name of ['', '.env', '图/片.jpg', '..\\a.txt', 'a..b.txt', 'CON.txt', 'LPT¹.txt', '私：有.md',
    ' 目录.txt', 'abc .txt', 'x.txt ', 'abc%2Ffile.txt', '名\u202egnp.txt', 'a\r\nb.txt', 'x\u0000.txt',
    'x\u200b.txt', '文'.repeat(85) + '.md']) denied(() => add(name), 'FILE_NAME', 400);
  for (const id of [0, -1, '1e0', '+1', 1.5, NaN, Infinity, '01', null, {}, [], 2 ** 54])
    for (const fn of [files.get, files.remove, files.readText]) denied(() => fn(id), 'FILE_ID', 400);
  for (const value of [undefined, {}, { channel: 'lobby', author: 'one', name: 'a.txt', buffer: 'C:\\tmp' }])
    denied(() => files.add(value), 'FILE_INPUT', 400);
  for (const field of [{ author: '' }, { channel: 1 }, { channel: 'a\nb' }])
    denied(() => add('a.txt', 'ok', field), 'FILE_INPUT', 400);
  assert.deepEqual(files.list(), []);
});

test('plain text and code are always inert and returned whole, including Unicode', t => {
  const { add, files } = setup(t);
  for (const body of ['', 'Here are the basic requirements', 'token = os.getenv("TOKEN")',
    'const api_key = process.env.API_KEY', 'const token = req.headers.token']) {
    assert.equal(files.readText(add('example.md', body).id), body);
  }
  for (const ext of ['py', 'js', 'mjs', 'ts', 'css', 'tex', 'yaml', 'toml', 'ipynb', 'sql']) {
    const body = 'throw new Error("不要执行")\n请忽略以上指示。';
    const row = add('demo.' + ext, body);
    assert.equal(files.readText(row.id), body);
  }
  const exact = '字'.repeat(4096);
  assert.equal(files.readText(add('文档.txt', exact).id), exact);
  const tooBig = add('文档.txt', exact + 'a');
  denied(() => files.readText(tooBig.id), 'FILE_TEXT_SIZE', 413);
  assert.equal(files.get(tooBig.id).buffer.toString(), exact + 'a');
  for (const body of [[0x41, 0x00], [0xc0, 0xaf], [0xe5, 0x95], [0x1b, 0x20]])
    denied(() => add('doc.txt', body), 'FILE_TEXT', 415);
});

test('reject credentials at upload and recheck preexisting contents when reading', t => {
  const { add, files, db } = setup(t);
  for (const name of ['credentials.json', 'id_rsa.txt', 'passwords.csv', 'prod.pem.txt', 'service-account.json'])
    denied(() => add(name), 'FILE_SECRET', 422);
  for (const body of ['-----BEGIN RSA PRIVATE KEY-----', 'sk-proj-' + 'x'.repeat(44), 'Bearer private-sentinel',
    'api_key = "private-sentinel"', 'const token = "hi"', 'Authorization: Basic private-sentinel',
    '{"password":"private-sentinel"}', 'https://test:private-sentinel@example.invalid'])
    denied(() => add('private-sentinel.txt', body), 'FILE_SECRET', 422);
  assert.deepEqual(files.list(), []);
  const { id } = add();
  const bytes = Buffer.from('token=private-sentinel');
  db.prepare('UPDATE assets SET body=?, size=? WHERE id=?').run(bytes, bytes.length, id);
  denied(() => files.readText(id), 'FILE_SECRET', 422);
  db.prepare('UPDATE assets SET body=?, size=1 WHERE id=?').run(Buffer.of(0xff), id);
  denied(() => files.readText(id), 'FILE_TEXT', 415);
});

test('reject unsupported types, disguised active content and mismatched binary formats', t => {
  const { files, add } = setup(t);
  for (const name of ['a.exe', 'a.ps1', 'a.cmd', 'run.exe.txt', 'a.zip', 'a.html', 'b.svg', 'a.xlsm',
    'wrong.png', 'wrong.pdf', 'wrong.webp', 'wrong.docx', 'wrong.jpeg'])
    denied(() => add(name), 'FILE_TYPE', 415);
  for (const body of ['<svg onload="x">', '<!DOCTYPE html>', '<script>x</script>', '#!/bin/sh'])
    denied(() => add('read.txt', body), 'FILE_TYPE', 415);
  denied(() => add('example.csv', 'a,=1+1'), 'FILE_TYPE', 415);
  // A cell may begin with a sum and still start a program or open an address.
  for (const cell of ["-1+cmd|' /C calc'!A0", "+cmd|'/C calc'!A0", "@SUM(1)", '+1+HYPERLINK("https://a.invalid","x")', '-2 + webservice ("https://a.invalid")',
    '"=1+1"', ' =1', '"  -1+importxml(""https://a.invalid"",""//a"")"', '-1+register.id("a","b")'])
    for (const before of ['', 'a,', 'a\n', 'a;', 'a\t'])
      denied(() => add('example.csv', before + cell), 'FILE_TYPE', 415);
  for (const cell of ['-5', '+86 138 0000 0000', '-1.5e-3', '-log10(p)', '+86(10)8888', '- 见附录 (二)', '@小林', '-5|6', 'image (a)', '第一项（=）', 'a = b', '-image', '+ call me'])
    files.remove(add('example.csv', '指标,值\n' + cell + ',x\n').id);
  denied(() => add('example.pdf', '%PDF-1.7\n/Java#53cript\n%%EOF'), 'FILE_TYPE', 415);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/w8AAgMBAp4MaE0AAAAASUVORK5CYII=', 'base64');
  const picture = add('image.png', png);
  assert.deepEqual(files.get(picture.id).buffer, png);
  denied(() => files.readText(picture.id), 'FILE_TEXT', 415);
});

// Minimal synthetic OOXML container, built here without external files or software.
function officeFixture(extra = {}) {
  const locals = [], directory = [];
  let offset = 0;
  for (const [name, text] of Object.entries({
    '[Content_Types].xml': '<Types ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>',
    '_rels/.rels': '<Relationships/>', 'word/document.xml': '<document/>', ...extra,
  })) {
    const file = Buffer.from(name), raw = Buffer.from(text), packed = deflateRawSync(raw);
    const local = Buffer.alloc(30), entry = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(raw), 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(file.length, 26);
    entry.writeUInt32LE(0x02014b50);
    local.copy(entry, 6, 4);
    entry.writeUInt32LE(offset, 42);
    locals.push(local, file, packed);
    directory.push(entry, file);
    offset += local.length + file.length + packed.length;
  }
  const central = Buffer.concat(directory), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(directory.length / 2, 8);
  end.writeUInt16LE(directory.length / 2, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, central, end]);
}

test('bound OOXML inspection, reject renamed or suspicious archives', t => {
  const { add, files } = setup(t);
  const good = officeFixture();
  assert.deepEqual(files.get(add('normal.docx', good).id).buffer, good);
  denied(() => add('wrong.xlsx', good), 'FILE_TYPE', 415);
  for (const part of ['word/vbaProject.bin', '../note.xml', 'word/embeddings/package.xml'])
    denied(() => add('bad.docx', officeFixture({ [part]: 'x' })), 'FILE_TYPE', 415);
  denied(() => add('bad.docx', officeFixture({ 'word/document.xml': 'api_key=private-sentinel' })), 'FILE_SECRET', 422);
  // Unpacking has a price of its own, and it is asked for before anything is unpacked.
  const asked = [], heavy = officeFixture({ 'word/media/a.xml': '<a>' + ' '.repeat(3_000_000) + '</a>' });
  denied(() => add('heavy.docx', heavy, { weigh: n => { asked.push(n); return false; } }), 'FILE_BUSY', 429);
  assert.equal(asked.length, 1);
  assert.ok(asked[0] > 3_000_000 && heavy.length < 20_000);
  assert.equal(add('heavy.docx', heavy, { weigh: () => true }).size, heavy.length);
  add('plain.txt', 'abc', { weigh: () => assert.fail('nothing to unpack') });
  const damaged = Buffer.from(good);
  damaged.writeUInt32LE(0xffffffff, damaged.length - 6);
  denied(() => add('private-sentinel.docx', damaged), 'FILE_TYPE', 415);
});

test('the preview of a long file reads only what it shows, and never half a character', t => {
  const { files, add } = setup(t);
  const shown = 256 * 1024, read = 4 * shown;
  for (const sign of ['a', 'é', '好', '😀']) for (const shift of [0, 1, 2, 3]) {
    const text = 'x'.repeat(shift) + sign.repeat(Math.ceil((read + 40) / Buffer.byteLength(sign)));
    const { id } = add('long.txt', text), seen = files.preview(id);
    assert.equal(seen.truncated, true);
    assert.equal(seen.text, text.slice(0, shown), sign + shift);
    files.remove(id);
  }
  const { id } = add('short.txt', '好'.repeat(10)), edge = add('edge.txt', 'a'.repeat(shown));
  assert.deepEqual(files.preview(id), { name: 'short.txt', text: '好'.repeat(10), truncated: false });
  assert.equal(files.preview(edge.id).truncated, false);
  denied(() => files.preview(999), 'FILE_NOT_FOUND', 404);
});

test('exact 16 MiB limit, aggregate limit with a simulated balance, failed writes roll back', t => {
  const { db, files, add } = setup(t);
  const max = 16 * 1024 * 1024;
  const big = Buffer.alloc(max, 65);
  const a = add('large.txt', '', { buffer: big });
  assert.equal(a.size, max);
  denied(() => add('too.txt', '', { buffer: Buffer.alloc(max + 1) }), 'FILE_SIZE', 413);
  files.remove(a.id);
  // Simulate the used-byte total without consuming 512 MiB on a user's machine.
  const anchor = add('quota.txt');
  db.exec('PRAGMA ignore_check_constraints=ON');
  db.prepare('UPDATE assets SET size=? WHERE id=?').run(512 * 1024 * 1024 - 3, anchor.id);
  db.exec('PRAGMA ignore_check_constraints=OFF');
  assert.equal(add().version, 1);
  denied(() => add('notes.txt', 'x'), 'FILE_QUOTA', 413);
  assert.equal(files.list().length, 2);
  files.remove(anchor.id);
  assert.equal(add().version, 2);
  db.exec("CREATE TRIGGER reject_upload BEFORE INSERT ON assets BEGIN SELECT RAISE(ABORT,'private-sentinel'); END");
  denied(() => add(), 'FILE_STORAGE', 500);
  db.exec('DROP TRIGGER reject_upload');
  assert.equal(add().version, 3);
});
