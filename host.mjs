// Entry for a container behind an HTTPS proxy. Importing this module never opens
// a listener.
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import * as config from './room.config.mjs';
import { both, cause, isLanguage, tell, told } from './words.mjs';

const language = config.language || process.env.ROOM_LANG;
const wrong = text => Object.assign(Error(text), {told: text});
// Whoever reads the log may not know the language of the room, so without a
// setting it says everything in each of them.
const say = text => isLanguage(language) ? tell(language, text) : both(text);

// The mount is checked for real, so that a room never starts on a disk that is
// gone after the next deployment. Railway names its volume and domain itself.
export function hostConfig(env, mountInfo) {
  const dir = '/data';
  const mounted = mountInfo.split('\n').some(line => {
    const fields = line.split(' ');
    return fields[4] === dir && fields[5]?.split(',').includes('rw');
  });
  if ((env.RAILWAY_VOLUME_MOUNT_PATH ?? dir) !== dir || !mounted)
    throw wrong('需要挂载可写的 /data 持久卷');
  if (!/^[1-9]\d{0,4}$/.test(env.PORT) || Number(env.PORT) > 65535)
    throw wrong('PORT 要是 1 到 65535 之间的整数，例如 8080');
  const external = env.ROOM_PUBLIC_ORIGIN ?? ('https://' + (env.RAILWAY_PUBLIC_DOMAIN || ''));
  if (external.length > 261 || !/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(external)
      || /\.(?:internal|local|localhost)$/.test(external) || new URL(external).origin !== external)
    throw wrong('需要一个 HTTPS 公网地址，不带路径和端口。用 ROOM_PUBLIC_ORIGIN 填写，Railway 上先生成域名');
  return {dir, external, port: Number(env.PORT)};
}

// Whoever has a shell on the host already controls the data. For an owner who
// lost the password or the second factor, print one short-lived reset link.
export function ownerReset({dir, external}) {
  const db = new DatabaseSync(path.join(dir, 'room.sqlite')), code = randomBytes(32).toString('base64url');
  try {
    db.exec('PRAGMA busy_timeout=3000');
    db.prepare("DELETE FROM resets WHERE uid='owner'").run();
    db.prepare("INSERT INTO resets(hash,uid,expires) VALUES(?,'owner',?)")
      .run(createHash('sha256').update(code).digest('hex'), Date.now() + 15 * 60_000);
    const lang = db.prepare("SELECT value FROM room_meta WHERE key='language'").get()?.value;
    db.prepare("INSERT INTO audit(at,kind,target,note) VALUES(?,'reset-issued','owner',?)").run(Date.now(), tell(isLanguage(lang) ? lang : 'zh', '服务器命令行'));
  } finally { db.close(); }
  return external + '/#reset=' + code;
}

if (import.meta.main) {
  try {
    const {dir, external, port} = hostConfig(process.env, fs.readFileSync('/proc/self/mountinfo', 'utf8'));
    if (process.argv[2] === 'owner-reset') {
      console.log(say('15 分钟内有效，只能使用一次，请勿转发。') + '\n' + ownerReset({dir, external}));
      process.exit(0);
    }
    const {makeRoom} = await import('./server.mjs');
    const room = makeRoom({dir, external, hosted:true, initialPassword:process.env.ROOM_OWNER_PASSWORD});
    delete process.env.ROOM_OWNER_PASSWORD;
    room.server.once('error', () => {
      console.error(say('无法监听服务端口'));
      process.exit(1);
    });
    room.server.listen(port, '0.0.0.0', () => console.log(say('工作群已启动，等 HTTPS 代理转来请求')));
    for (const signal of ['SIGTERM','SIGINT'])
      process.once(signal, () => {room.close(); process.exit(0)});
  } catch (e) {
    // The own checks say what is missing. Anything else is not printed: a raw
    // exception may hold a path or a value of the environment.
    const why = e.told || e.status ? cause(e) : told`请检查 /data 持久卷和里面的数据库`;
    console.error(say(told`启动失败。${why}。见 HOSTING.md。`));
    process.exitCode = 1;
  }
}
