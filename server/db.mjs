// Players' book: SQLite file with points and player devices
import { DatabaseSync, backup } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readdirSync, rmSync, existsSync, renameSync, statSync } from 'node:fs';
import path from 'node:path';

const CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', VERSION = 2, DAY = 86400;
export const CODE_LEN = 26, DEVICES = 10, EMPTY_DAYS = 90, COPIES = 5;
const hash = (s) => createHash('sha256').update(s).digest('hex'), now = () => Math.floor(Date.now() / 1000);

export async function openDb(file) {
  const disk = file !== ':memory:', dir = disk ? path.join(path.dirname(file), 'backup') : '', old = disk && existsSync(file);
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 0; PRAGMA foreign_keys = ON');
  const version = db.prepare('PRAGMA user_version').get().user_version;
  if (version > VERSION) throw new Error(`the players' book is of version ${version}, this server knows ${VERSION}`);
  // keep the last COPIES, skip a copy already written
  async function copy(name = new Date().toISOString().slice(0, 10)) {
    const to = path.join(dir, `riders-${name}.db`), tmp = path.join(dir, 'tmp.db'); if (!disk || existsSync(to)) return;
    mkdirSync(dir, { recursive: true }); for (const f of readdirSync(dir)) if (f.startsWith('tmp.db')) rmSync(path.join(dir, f));
    // copy through an own connection in one step
    const src = new DatabaseSync(file, { readOnly: true }); try { await backup(src, tmp, { rate: 1e9 }); } finally { src.close(); }
    const made = new DatabaseSync(tmp); let state; try { made.exec('PRAGMA journal_mode = DELETE'); state = made.prepare('PRAGMA quick_check').get().quick_check; } finally { made.close(); }
    if (state !== 'ok') throw new Error("a copy of the players' book is broken: " + state);
    renameSync(tmp, to);
    const all = readdirSync(dir).filter((f) => /^riders-.+\.db$/.test(f)).map((f) => [statSync(path.join(dir, f)).mtimeMs, f]).sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1));
    for (const [, f] of all.slice(0, -COPIES)) rmSync(path.join(dir, f));
  }
  // copy the book before changing tables, VERSION marks an incompatible book
  if (old && version < VERSION) await copy(`before-v${VERSION}-${now()}`);
  if (version < 1) db.exec(`BEGIN;
    CREATE TABLE players (id INTEGER PRIMARY KEY, code TEXT UNIQUE, earned INTEGER NOT NULL DEFAULT 0, made INTEGER NOT NULL, seen INTEGER NOT NULL);
    CREATE TABLE devices (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL UNIQUE, player INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE, made INTEGER NOT NULL, seen INTEGER NOT NULL);
    CREATE INDEX devices_player ON devices (player);
    PRAGMA user_version = 1; COMMIT`);
  if (version < 2) db.exec('BEGIN; ALTER TABLE players ADD COLUMN nick TEXT; CREATE INDEX players_earned ON players (earned); PRAGMA user_version = 2; COMMIT');
  const Q = Object.fromEntries(Object.entries({
    who: 'SELECT d.id AS device, p.id, p.nick, p.earned, p.code IS NOT NULL AS coded FROM devices d JOIN players p ON p.id = d.player WHERE d.key = ?',
    at: 'SELECT d.id AS device, p.id, p.nick, p.earned, p.code IS NOT NULL AS coded FROM devices d JOIN players p ON p.id = d.player WHERE d.id = ?',
    seenPlayer: 'UPDATE players SET seen = ? WHERE id = ?', seenDevice: 'UPDATE devices SET seen = ? WHERE id = ?',
    player: 'INSERT INTO players (made, seen) VALUES (?, ?)', device: 'INSERT INTO devices (key, player, made, seen) VALUES (?, ?, ?, ?)',
    spare: 'SELECT id FROM devices WHERE player = ? ORDER BY seen DESC, id DESC LIMIT -1 OFFSET ?', drop: 'DELETE FROM devices WHERE id = ?',
    byCode: 'SELECT id, earned FROM players WHERE code = ?', code: 'UPDATE players SET code = ? WHERE id = ?', others: 'SELECT id FROM devices WHERE player = ? AND id <> ?',
    add: 'UPDATE players SET earned = earned + ? WHERE id = ? RETURNING earned',
    nick: 'UPDATE players SET nick = ?1 WHERE id = ?2 AND nick IS NOT ?1', top: 'SELECT id, nick, earned FROM players WHERE earned > 0 ORDER BY earned DESC, id LIMIT ?', above: 'SELECT count(*) AS n FROM players WHERE earned > ?1 OR (earned = ?1 AND id < ?2)',
    sweep: 'DELETE FROM players WHERE earned = 0 AND code IS NULL AND seen < ?'
  }).map(([k, sql]) => [k, db.prepare(sql)]));
  const all = (f) => { db.exec('BEGIN IMMEDIATE'); try { const r = f(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  // new key for the player, longest unseen devices over the limit removed
  function device(player, t) {
    const key = randomBytes(32).toString('hex'), gone = Q.spare.all(player, DEVICES - 1).map((d) => d.id);
    for (const id of gone) Q.drop.run(id);
    Q.device.run(hash(key), player, t, t); return { key, gone };
  }
  const who = (key) => typeof key === 'string' && /^[0-9a-f]{64}$/.test(key) && Q.who.get(hash(key)) || null;
  return {
    who,
    // player of a device key, marked as seen, or null
    enter(key) { const p = who(key); if (p) { const t = now(); Q.seenPlayer.run(t, p.id); Q.seenDevice.run(t, p.device); } return p; },
    create: () => all(() => { const t = now(), { key } = device(Number(Q.player.run(t, t).lastInsertRowid), t); return { key, me: who(key) }; }),
    // add a device for the owner of the code. `from`: asking device, leaves its old player, `lose`: points agreed to leave
    claim: (code, asker, lose) => all(() => {
      const from = asker && Q.at.get(asker.device);
      const p = Q.byCode.get(hash(code)); if (!p) return null;
      if (from && from.id === p.id) return { key: null, me: from, gone: [] };
      if (from && from.earned && from.earned !== lose) return { ask: true, me: from };
      if (from) Q.drop.run(from.device);
      const t = now(), { key, gone } = device(p.id, t); Q.seenPlayer.run(t, p.id); return { key, me: who(key), gone: from ? [from.device, ...gone] : gone };
    }),
    // replace the code and sign out every other device, null: already signed out
    code: (me) => all(() => {
      if (!Q.at.get(me.device)) return null;
      const code = Array.from(randomBytes(CODE_LEN), (b) => CODE[b & 31]).join(''), gone = Q.others.all(me.id, me.device).map((d) => d.id);
      Q.code.run(hash(code), me.id); for (const id of gone) Q.drop.run(id); return { code, gone };
    }),
    add(id, points) { const r = Q.add.get(points, id); if (!r) throw new Error('no such player'); return r.earned; },
    nick(id, nick) { Q.nick.run(nick, id); },
    // the richest players and the owner of the key
    top(key, n) { const me = who(key); return { list: Q.top.all(n), me, above: me ? Q.above.get(me.earned, me.id).n : 0 }; },
    sweep: () => Number(Q.sweep.run(now() - EMPTY_DAYS * DAY).changes),
    copy, close: () => db.close()
  };
}
