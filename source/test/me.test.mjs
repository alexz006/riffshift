// Players' book and profile: file, POST /me, device cookie, code, sign-out, Mustang right, points of a real Quick Race.
import http from 'node:http';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb, DEVICES, CODE_LEN } from '../../server/db.mjs';
import { openBook } from '../../server/book.mjs';
import { meServe } from '../../server/me.mjs';
import { createNet, NET_V, LIMITS, MSG_SNAP } from '../../server/net.mjs';
import { pointsOf } from '../../server/score.mjs';
import * as S from '../../server/sim.mjs';

let bad = 0; const check = (ok, name, note = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${note ? '  ' + note : ''}`); if (!ok) bad++; };
const dir = mkdtempSync(path.join(os.tmpdir(), 'riders-')), file = path.join(dir, 'riders.db'), track = S.trackMake(977, 0, 1, S.TRACK_DEFAULT), MUSTANG = S.CAR_TYPES.findIndex((c) => c.id === 'mustang');
let T = 1000; const turn = () => new Promise((r) => setImmediate(r)), ORIGIN = 'https://game.example';
let db = await openDb(file), net, port, me, failing = false, gate = null;
// the book with a switch that breaks it
const book = { enter: (k) => { if (failing) throw new Error('test: closed'); return db.enter(k); }, add: (...a) => { if (failing) throw new Error('test: closed'); const v = db.add(...a); return gate ? gate(v) : v; }, create: () => db.create(), nick: (...a) => db.nick(...a), top: (...a) => db.top(...a), claim: (...a) => db.claim(...a), code: (m) => { const v = db.code(m); return gate ? gate(v) : v; } };
const server = http.createServer((q, s) => { if (q.url === '/me') me(q, s); else s.writeHead(404).end(); });
net = createNet({ db: book, server, origins: [ORIGIN], tracks: [[0, 977]], now: () => T, timer: false, addr: false }); me = meServe(book, net, [ORIGIN]); port = await net.listen(0);

const tags = new Map(); // what a page of each device knows
async function post(body, cookie = '', headers = {}) {
  if (body.op && !('tag' in body)) body = { tag: tags.get(cookie), coded: true, ...body };
  const r = await fetch(`http://127.0.0.1:${port}/me`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'X-Rider': '1', ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  const set = r.headers.get('set-cookie'), m = await r.json().catch(() => ({})), now = set ? set.split(';')[0] : cookie; if (m.tag) tags.set(now, m.tag); return { status: r.status, set, cookie: now, ...m };
}
const until = async (f, what, ms = 5000) => { const t0 = Date.now(); for (;;) { net.pump(); const v = f(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timeout: ' + what); await turn(); } };
async function socket(cookie, nick = 'Rider', token) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers: { Origin: ORIGIN, ...(cookie ? { Cookie: cookie } : {}) } }), c = { ws, got: [], room: null, hi: null, closed: 0, bin: null }; ws.binaryType = 'arraybuffer';
  ws.onmessage = (e) => { if (typeof e.data !== 'string') { if (c.bin) c.bin(new Uint8Array(e.data)); return; } const m = JSON.parse(e.data); if (m.t === 'room') c.room = m; if (m.t === 'hi') c.hi = m; c.got.push(m); }; ws.onclose = (e) => { c.closed = e.code || 1; };
  c.send = (m) => ws.send(JSON.stringify(m)); c.take = (t) => { const i = c.got.findIndex((m) => m.t === t); return i < 0 ? null : c.got.splice(i, 1)[0]; }; c.wait = (t) => until(() => c.take(t), nick + ' ' + t);
  await until(() => ws.readyState === 1, 'open'); c.send({ t: 'hello', v: NET_V, nick, token }); return c;
}
const enter = async (cookie, nick, token) => { const c = await socket(cookie, nick, token); await c.wait('hi'); return c; };
const load = async (c) => { const m = await c.wait('load'); c.track = S.trackMake(m.seed, m.planet, 1, { len: m.len, wid: m.wid }); c.send({ t: 'loaded', try: m.try, track: c.track.hash, sim: S.SIM_HASH }); c.start = await c.wait('start'); };
// the own pilot drives from the snapshots
const drive = (c) => {
  const race = S.raceMake({ track: c.track, cars: c.start.types.length, laps: c.start.laps, level: c.start.level, seed: c.start.race, desc: c.start.types.map(S.netDesc), bots: c.start.bots, grid: c.start.grid, money: false }), keys = [0, 0]; let seq = 0;
  c.bin = (u) => {
    if (u[0] !== MSG_SNAP || c.stop) return; const q = new Uint32Array(S.raceQSize(race)); if (!S.deltaUnpack(u, 13 + race.n * 3, null, q) || !S.raceLoadQ(race, q)) return;
    S.botKeys(race, c.start.slot, keys); const k = keys[0] & ~S.IN_RESET, a = S.inputPack(seq + 1, [k, k, k], [keys[1], keys[1], keys[1]], 3), o = new Uint8Array(5 + a.length); o[0] = c.start.run; o.set(a, 5); seq += 3; if (c.ws.readyState === 1) c.ws.send(o);
  };
};
const step = async (f, what) => { for (let i = 0; i < 40000; i++) { const v = f(); if (v) return v; T += 1000 / S.SIM_HZ; net.pump(); await turn(); await turn(); } throw new Error('timeout: ' + what); };
const bye = async (...list) => { for (const c of list) c.ws.close(); await until(() => list.every((c) => c.closed), 'close'); for (let i = 0; i < 8; i++) { await turn(); net.pump(); } };
try {
  // ---- POST /me
  const a = await post({ op: 'open' });
  check(a.status === 200 && a.earned === 0 && a.coded === false && /^__Host-rider=[0-9a-f]{64}; Path=\/; Max-Age=\d+; Secure; HttpOnly; SameSite=Strict$/.test(a.set), 'the first entry makes a profile and a device cookie');
  const again = await post({ op: 'open' }, a.cookie); check(again.status === 200 && again.cookie === a.cookie, 'the same cookie opens the same profile');
  const refused = [await post({ op: 'open' }, '', { Origin: 'https://other.example' }), await post({ op: 'open' }, '', { 'X-Rider': '' }), await post({ op: 'open' }, '', { 'Content-Type': 'text/plain' }), await post({ op: 'drop' }), await post('{'), await post({ op: 'open', pad: 'x'.repeat(2000) })].map((r) => r.status);
  check(refused.join() === '403,403,403,400,413,413', 'another site, a plain form, an unknown or a long request is refused', refused.join(' '));
  const strange = await post({ op: 'open' }, '__Host-rider=' + 'a'.repeat(64)); check(strange.status === 401 && !strange.set, 'an unknown key makes no silent profile');
  const anew = await post({ op: 'new' }, '__Host-rider=' + 'a'.repeat(64)); check(anew.status === 200 && anew.set, 'a new profile is made when asked for');
  // ---- the code
  const c1 = await post({ op: 'code' }, a.cookie); check(new RegExp(`^[A-HJ-NP-Z2-9]{${CODE_LEN}}$`).test(c1.code) && c1.coded, 'a code is issued on request');
  db.add(1, 500);
  const spaced = c1.code.toLowerCase().replace(/(.{5})/g, '$1 '), b = await post({ op: 'claim', code: spaced }), b2 = await post({ op: 'claim', code: c1.code });
  check(b.status === 200 && b.earned === 500 && b2.status === 200 && b.cookie !== b2.cookie && b.cookie !== a.cookie, 'the code gives other devices the same profile and is not used up');
  const wrong = [await post({ op: 'claim', code: 'A'.repeat(CODE_LEN) }), await post({ op: 'claim', code: 5 }), await post({ op: 'claim' })].map((r) => r.status); check(wrong.every((s) => s === 404), 'a wrong code is refused', wrong.join(' '));
  const self = await post({ op: 'claim', code: c1.code }, a.cookie); check(self.status === 200 && !self.set && (await post({ op: 'open' }, a.cookie)).earned === 500, 'the own code changes nothing');
  // ---- a page behind the truth, points left behind
  const e = await post({ op: 'open' }), was = e.tag; const bare = await post({ op: 'code', coded: false }, e.cookie), again2 = await post({ op: 'code', coded: false }, e.cookie), foreign = await post({ op: 'code', tag: was + 'x' }, e.cookie), blind = await post({ op: 'claim', code: c1.code, tag: undefined }, e.cookie);
  check(bare.status === 200 && again2.status === 409 && again2.err === 'moved' && again2.coded === true && foreign.err === 'moved' && blind.err === 'moved' && (await post({ op: 'claim', code: bare.code })).status === 200, 'a page that does not know of the code, or shows another profile, changes nothing');
  const id = db.who(e.cookie.split('=')[1]).id; db.add(id, 700);
  const ask = await post({ op: 'claim', code: c1.code }, e.cookie); db.add(id, 100); const older = await post({ op: 'claim', code: c1.code, lose: 700 }, e.cookie), stay = await post({ op: 'open' }, e.cookie), none404 = await post({ op: 'claim', code: 'A'.repeat(CODE_LEN) }, e.cookie), gone = await post({ op: 'claim', code: c1.code, lose: 800 }, e.cookie);
  check(ask.status === 409 && ask.err === 'lose' && ask.earned === 700 && older.err === 'lose' && older.earned === 800 && stay.earned === 800 && none404.status === 404 && gone.status === 200 && gone.earned === 500 && gone.tag !== was, 'a profile with points is left only after a yes to their present number');
  // ---- two changes at once
  {
    const p = await post({ op: 'open' }); let free; const held = new Promise((ok) => { free = ok; }); let asked = false; gate = (v) => { asked = true; return held.then(() => v); };
    const first = post({ op: 'code' }, p.cookie); await until(() => asked, 'first change'); gate = null; const second = await post({ op: 'code' }, p.cookie); free(); const one = await first, then = await post({ op: 'code' }, p.cookie);
    check(one.status === 200 && second.status === 409 && second.err === 'busy' && then.status === 200, 'one change of a profile at a time');
    const two = await post({ op: 'claim', code: then.code }), k = (x) => x.cookie.split('=')[1], m1 = db.who(k(p)), m2 = db.who(k(two)), won = db.code(m1), late = db.code(m2);
    check(won.gone.join() === String(m2.device) && late === null && db.who(k(p)) && db.claim(won.code, m2), 'of two devices that ask for a code at once one stays, its code works');
  }
  // ---- sign-out of open sockets
  const wa = await enter(a.cookie, 'Own'), wb = await enter(b.cookie, 'Other'); const c2 = await post({ op: 'code' }, a.cookie); await until(() => wb.closed, 'signed out');
  check(wb.closed === 4003 && !wa.closed && c2.code !== c1.code && (await post({ op: 'open' }, b.cookie)).status === 401 && (await post({ op: 'claim', code: c1.code })).status === 404, 'a new code signs out the other devices at once and ends the old code');
  const out = await socket(b.cookie, 'Out'); check((await out.wait('err')).code === 'profile', 'a signed out device gets no session');
  const none = await socket('', 'None'); check((await none.wait('err')).code === 'profile', 'there is no play without a profile');
  const thief = await enter((await post({ op: 'open' })).cookie, 'Thief', wa.hi.token); check(thief.hi.id !== wa.hi.id, 'a session token of another device is worth nothing');
  await bye(wa, out, none, thief);
  // ---- the Mustang
  db.add(1, 9499); const poor = await enter(a.cookie, 'Poor'); poor.send({ t: 'car', type: MUSTANG, paint: 0 }); const no = (await poor.wait('err')).code;
  poor.send({ t: 'quick' }); await until(() => poor.room && poor.room.code, 'room'); check(poor.hi.earned === 9999 && no === 'car' && poor.room.seats[0].car === 0, '9999 points: the Mustang is refused and the car stays', no);
  await bye(poor); db.add(1, 1); let rich = await enter(a.cookie, 'Rich'); rich.send({ t: 'car', type: MUSTANG, paint: 0 }); rich.send({ t: 'create', planet: 0, laps: 1 }); await until(() => rich.room && rich.room.code, 'room');
  check(rich.hi.earned === 10000 && rich.room.seats[0].car === MUSTANG, '10000 points: the Mustang goes to any room');
  // ---- one race at a time
  const c3 = await post({ op: 'code' }, a.cookie), d = await post({ op: 'claim', code: c3.code }), second = await enter(d.cookie, 'Second');
  rich.send({ t: 'ready', on: true }); await load(rich); second.send({ t: 'quick' }); await until(() => second.room && second.room.code, 'quick'); second.send({ t: 'ready', on: true });
  check((await second.wait('err')).code === 'busy', 'a player has one race at a time');
  check((await post({ op: 'code' }, a.cookie)).status === 409 && (await post({ op: 'claim', code: c3.code }, a.cookie)).status === 409, 'a racing device does not change its profile');
  // the own room brings no points
  drive(rich); await step(() => rich.take('end'), 'end of the own room'); check(!rich.take('score'), 'a race in an own room brings no points');
  await bye(second);
  // ---- points of a Quick Race
  rich.send({ t: 'leave' }); await until(() => rich.room.code === null, 'left'); rich.send({ t: 'quick' }); await until(() => rich.room.code, 'quick'); rich.send({ t: 'car', type: 1, paint: 0 });
  const other = await enter(d.cookie, 'Mirror');
  const told = async (c, t) => { for (let i = 0; i < 20; i++) { const m = c.take(t); if (m) return m; await turn(); net.pump(); } return {}; };
  const score = async () => { rich.send({ t: 'ready', on: true }); await load(rich); drive(rich); const m = await step(() => rich.take('end'), 'end').then(() => told(rich, 'score')); rich.bin = null; return m; };
  let m;
  for (let i = 0; i < 6 && !m?.points; i++) {
    m = await score();
    const update = await other.wait('me');
    check(update.earned === m.earned && (m.points || update.earned === 10000),
      'another page receives the total for this race', 'attempt ' + (i + 1) + ', total ' + update.earned);
  }
  let book1 = (await post({ op: 'open' }, d.cookie)).earned;
  check(m.points > 0 && m.points === pointsOf(m.mask) && m.saved && m.earned === 10000 + m.points && book1 === m.earned, 'a Quick Race pays its awards once, after they are written', `${m.points} points, mask ${m.mask}`);
  // the connection is lost between the own finish and the end
  {
    const mine = () => db.who(a.cookie.split('=')[1]).earned, mate = await enter((await post({ op: 'open' })).cookie, 'Mate'); mate.send({ t: 'join', code: rich.room.code }); await until(() => rich.room.seats.length === 2, 'mate');
    rich.send({ t: 'ready', on: true }); mate.send({ t: 'ready', on: true }); await Promise.all([load(rich), load(mate)]); drive(rich); const paid = await step(() => rich.take('score'), 'own finish'), bank = mine();
    rich.ws.close(); await until(() => rich.closed, 'lost'); const back = await enter(a.cookie, 'Rich', rich.hi.token), start = await back.wait('start'), told = await back.wait('score');
    const race = S.raceMake({ track, cars: start.types.length, laps: start.laps, level: start.level, seed: start.race, desc: start.types.map(S.netDesc), bots: start.bots, grid: start.grid, money: false }); let fin = -1;
    back.bin = (u) => { if (u[0] !== MSG_SNAP) return; const q = new Uint32Array(S.raceQSize(race)); if (S.deltaUnpack(u, 13 + race.n * 3, null, q) && S.raceLoadQ(race, q)) fin = race.cars[start.slot * S.CAR_N + S.C_FIN]; }; await step(() => fin >= 0, 'finish in the snapshot');
    check(JSON.stringify(told) === JSON.stringify(paid) && told.run === start.run && mine() === bank, 'a return after the own finish brings the same awards and the finish, nothing is paid twice', told.points + ' points');
    back.bin = null; mate.send({ t: 'leave' }); await step(() => back.take('end'), 'end'); await bye(mate); rich = back; book1 = bank;
  }
  // the connection is lost while the points are being written
  {
    const mine = () => db.who(a.cookie.split('=')[1]).earned; let hit = null, start, back;
    for (let i = 0; i < 6 && !hit; i++) {
      const mate = await enter((await post({ op: 'open' })).cookie, 'Mate'); mate.send({ t: 'join', code: rich.room.code }); await until(() => rich.room.seats.length === 2, 'mate');
      rich.send({ t: 'ready', on: true }); mate.send({ t: 'ready', on: true }); await Promise.all([load(rich), load(mate)]); drive(rich);
      gate = (v) => new Promise((ok) => { hit = () => ok(v); }); await step(() => hit || rich.take('score'), 'own finish'); gate = null;
      if (hit) { rich.ws.close(); await until(() => rich.closed, 'lost'); for (let k = 0; k < 8; k++) { await turn(); net.pump(); } hit(); await turn(); back = await enter(a.cookie, 'Rich', rich.hi.token); start = await back.wait('start'); const told = await back.wait('score'); check(told.points > 0 && told.saved && told.run === start.run && told.earned === mine() && back.hi.earned === mine(), 'points written while the player was away are in the sum told on the return', `${told.earned}`); rich = back; }
      mate.send({ t: 'leave' }); await step(() => rich.take('end'), 'end'); rich.bin = null; await bye(mate);
    }
    check(hit, 'a finish with points was met'); book1 = mine();
  }
  // a book that fails
  const noise = console.error; console.error = () => {}; let f; for (let i = 0; i < 6 && !(f && f.points); i++) { failing = true; f = await score(); failing = false; }
  failing = true; const shut = await socket(a.cookie, 'Shut'), code = (await shut.wait('err')).code, status = (await post({ op: 'open' }, a.cookie)).status; failing = false; console.error = noise;
  check(f.points > 0 && f.saved === false && f.earned === book1 && code === 'base' && status === 503 && (await post({ op: 'open' }, d.cookie)).earned === book1, 'a failing book: the points are told as not saved and nobody enters', `${code} ${status}`);
  // signed out in the middle of a race
  rich.send({ t: 'ready', on: true }); await load(rich); await post({ op: 'code' }, d.cookie); await until(() => rich.closed, 'racer out');
  check(rich.closed === 4003 && net.stats().races === 0 && (await post({ op: 'open' }, d.cookie)).earned === book1, 'a racer signed out from another device loses the race');
  await bye(other, shut);
  // ---- the file
  const code4 = (await post({ op: 'code' }, d.cookie)).code, keys = []; for (let i = 0; i < DEVICES + 2; i++) keys.push((await post({ op: 'claim', code: code4 })).cookie);
  const alive = []; for (const k of keys) alive.push((await post({ op: 'open' }, k)).status); check(alive.filter((s) => s === 200).length === DEVICES && alive.at(-1) === 200, `${DEVICES} devices at most, entry is never blocked`, alive.join(' '));
  await db.copy('2026-01-01'); for (let i = 2; i < 12; i++) await db.copy('2026-01-' + String(i).padStart(2, '0'));
  const copies = readdirSync(path.join(dir, 'backup')); check(copies.length === 5 && ['07', '08', '09', '10', '11'].every((d) => copies.includes(`riders-2026-01-${d}.db`)), 'five copies are kept, the oldest go', copies.join(' '));
  const copy = await openDb(path.join(dir, 'backup', 'riders-2026-01-11.db')); check(copy.enter(keys.at(-1).split('=')[1]).earned === book1, 'a copy opens and holds the points'); copy.close();
  db.close(); db = await openDb(file); check((await post({ op: 'open' }, keys.at(-1))).earned === book1, 'points and devices outlive a restart');
  check(db.sweep() === 0, 'fresh profiles are not swept');
  // ---- nicks and the table
  {
    const a = db.create(), b = db.create(), c = db.create(); db.nick(a.me.id, 'Alpha'); db.add(a.me.id, 34700); db.add(b.me.id, 1500);
    const ask = (p) => post({ op: 'top' }, p ? `__Host-rider=${p.key}` : ''), t = await ask(a), u = await ask(b), n = await ask(c), x = await ask(null);
    check(t.place === 1 && t.rows[0].join() === 'Alpha,34700' && db.enter(a.key).nick === 'Alpha', 'the nick is kept and leads the table'); check(/^Guest-\d{4}$/.test(u.rows[u.place - 1][0]) && u.rows[u.place - 1][1] === 1500, 'a player without a nick is a guest');
    check(n.place === 0 && x.place === 0 && !n.mine && x.rows.length >= 2 && x.rows.every((r, i) => r.length === 2 && (!i || r[1] <= x.rows[i - 1][1])), 'no points, no place; the rows go down and hold only nicks and points');
    { const m = await openDb(':memory:'), L = Array.from({ length: 101 }, () => m.create()); for (const p of L) m.add(p.me.id, 50000); const { tableOf, TABLE } = await import('../../server/table.mjs'), at = (i) => tableOf(m.top(L[i].key, TABLE)).place; check(at(0) === 1 && at(99) === 100 && at(100) === 101, 'equal points: the earlier player stands higher, the one past the table too'); m.close(); }
    const { DatabaseSync } = await import('node:sqlite'), old = path.join(dir, 'v1.db'), o = new DatabaseSync(old); o.exec("CREATE TABLE players (id INTEGER PRIMARY KEY, code TEXT UNIQUE, earned INTEGER NOT NULL DEFAULT 0, made INTEGER NOT NULL, seen INTEGER NOT NULL); CREATE TABLE devices (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL UNIQUE, player INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE, made INTEGER NOT NULL, seen INTEGER NOT NULL); INSERT INTO players VALUES (7, NULL, 900, 1, 1); PRAGMA user_version = 1"); o.close();
    const m = await openDb(old); m.nick(7, 'Old'); check(m.top('', 9).list[0].nick === 'Old' && m.top('', 9).list[0].earned === 900, 'a book of version 1 keeps its points'); m.close(); const made = readdirSync(path.join(dir, 'backup')); check(made.length === 5 && made.some((f) => /^riders-before-v2-\d+\.db$/.test(f)), 'a copy is made before the tables change, among the five');
  }
  // ---- the book in its own thread
  {
    let lost = 0; const b = await openBook(path.join(dir, 'thread.db'), () => lost++), p = await b.create(), key = p.key;
    const order = await Promise.all([b.add(p.me.id, 5), b.copy('2026-02-01'), b.add(p.me.id, 6), b.enter(key), b.code(p.me), b.enter(key)]), refused = await b.add(999, 1).then(() => '', (e) => e.message);
    const last = b.add(p.me.id, 1); await b.close(); check(order[0] === 5 && order[2] === 11 && order[3].earned === 11 && !order[3].coded && order[5].coded && /no such player/.test(refused) && await last === 12 && !lost, 'the thread answers in order, tells its errors and writes everything before it closes');
    const after = await b.add(p.me.id, 1).then(() => '', (e) => e.message), broken = await openBook(path.join(dir, 'no', 'such', 'riders.db')).then(() => '', (e) => e.message); check(after && broken, 'a closed or missing book is an error, not silence', broken);
  }
} catch (e) { console.log('FAIL ' + (e.stack || e.message)); bad++; }
net.close(); db.close(); await new Promise((r) => setTimeout(r, 200)); rmSync(dir, { recursive: true, force: true });
console.log(bad ? bad + ' FAILED' : 'me: all passed'); process.exit(bad ? 1 : 0);
