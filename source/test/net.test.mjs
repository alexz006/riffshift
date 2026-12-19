// Net service on a controlled clock: limits, sessions, room by code, start rule, loading, a whole race, test network.
import http from 'node:http';
import { createNet, NET_V, LIMITS, MSG_SNAP, MSG_EVENTS, STANDARD } from '../../server/net.mjs';
import { riders, as } from './riders.mjs';
import { DRIVER_BYTES } from '../../server/match.mjs';
import * as S from '../../server/sim.mjs';

// an input packet: race number, the snapshot held, the input
const packet = (race, base, seq, b, s, n) => { const a = S.inputPack(seq, b, s, n), o = new Uint8Array(5 + a.length); o[0] = race & 255; new DataView(o.buffer).setUint32(1, base, true); o.set(a, 5); return o; };
let bad = 0; const check = (ok, name, note = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${note ? '  ' + note : ''}`); if (!ok) bad++; };
const TRACKS = [[4, 735398854], [2, 977]], built = new Map(), trackOf = ({planet:p, seed, len, wid}) => { const k = [p, seed, len, wid].join(':'); if (!built.has(k)) built.set(k, S.trackMake(seed, p, 1, {len, wid})); return built.get(k); };
let T = 1000;
const turn = () => new Promise((r) => setImmediate(r)), settle = async () => { for (let i = 0; i < 6; i++) await turn(); await new Promise((r) => setTimeout(r, 8)); for (let i = 0; i < 6; i++) await turn(); };

function setup(opts) {
  const db = riders(), keys = new Map(); let made = 0;
  const net = createNet({ db, tracks: TRACKS, now: () => T, timer: false, addr: false, ...opts });
  const all = [];
  const until = async (f, what, ms = 4000) => { const t0 = Date.now(); for (;;) { net.pump(); const v = f(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timeout: ' + what); await turn(); } };
  // a client: JSON messages by type, binary ones to a handler
  function client(key = 'rider' + ++made) {
    const ws = new WebSocket(`ws://127.0.0.1:${net.port}/`, as(key)); ws.binaryType = 'arraybuffer';
    const c = { ws, got: [], room: null, closed: 0, bin: null, hi: null };
    ws.onmessage = (e) => { if (typeof e.data !== 'string') { if (c.bin) c.bin(new Uint8Array(e.data)); return; } const m = JSON.parse(e.data); if (m.t === 'room') c.room = m; if (m.t === 'hi') { c.hi = m; keys.set(m.token, key); } c.got.push(m); };
    ws.onclose = (e) => { c.closed = e.code || 1; };
    c.send = (m) => ws.send(typeof m === 'string' || m instanceof Uint8Array ? m : JSON.stringify(m));
    c.take = (t) => { const i = c.got.findIndex((m) => m.t === t); return i < 0 ? null : c.got.splice(i, 1)[0]; };
    c.wait = (t) => until(() => c.take(t), t);
    c.open = () => until(() => ws.readyState === 1, 'open');
    c.seat = () => c.room && c.room.seats && c.room.seats.find((x) => x.id === c.hi.id);
    all.push(c); return c;
  }
  async function player(nick, token) { const c = client(keys.get(token)); await c.open(); c.send({ t: 'hello', v: NET_V, nick, token }); await c.wait('hi'); return c; }
  // players in one new room
  async function party(n, set) { const P = []; for (let i = 0; i < n; i++) { const c = await player('Racer ' + (i + 1)); if (i) c.send({ t: 'join', code: P[0].room.code.toLowerCase() }); else c.send({ t: 'create', ...set }); await until(() => c.room && c.room.code, 'room'); P.push(c); } await until(() => P.every((c) => c.room.seats.length === n), 'seats'); return P; }
  const flush = async () => { await settle(); net.pump(); await settle(); };
  const done = async (list) => { for (const c of list) c.ws.close(); await until(() => list.every((c) => c.closed), 'close'); await flush(); };
  return { net, until, client, player, party, flush, done, start: async () => { net.port = await net.listen(0); } };
}
const loaded = (c, m, over = {}) => c.send({ t: 'loaded', try: m.try, track: trackOf(m).hash, sim: S.SIM_HASH, ...over });

// ---- who may connect, what is refused before parsing
{
  const o = setup({ origins: ['https://game.example'] }); await o.start();
  const upgrade = (origin) => new Promise((ok) => {
    const req = http.request({ port: o.net.port, host: '127.0.0.1', headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': 13, 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==', ...(origin ? { Origin: origin } : {}) } });
    req.on('upgrade', (res, sock) => { sock.destroy(); ok(101); }); req.on('response', (res) => { res.resume(); ok(res.statusCode); }); req.on('error', () => ok(0)); req.end();
  });
  const codes = [await upgrade('https://game.example'), await upgrade('https://other.example'), await upgrade(), await upgrade('https://game.example.evil.test')];
  check(codes.join() === '101,403,403,403', 'only the game\'s own Origin may open a socket', codes.join(' '));
  o.net.close();
}
const o = setup(); await o.start();
{
  const closes = async (first, what, hello = true) => { const c = hello ? await o.player('Limit') : o.client(); await c.open(); c.send(first); await o.until(() => c.closed, what); return c.closed; };
  const codes = [await closes({ t: 'create' }, 'no hello', false), await closes('{"t":', 'broken json'), await closes('[1]', 'array'), await closes('null', 'null'), await closes({ t: 'nothing' }, 'unknown type'), await closes({ t: 'constructor' }, 'object key'),
    await closes(new Uint8Array(6), 'input before hello', false), await closes(new Uint8Array(5), 'input of a wrong size'), await closes(new Uint8Array(LIMITS.input + 1), 'long input'), await closes({ t: 'ping', n: 'x' }, 'wrong field')];
  check(codes.every((c) => c === 1008), 'a message outside the protocol closes the connection', codes.join(' '));
  const big = await closes(JSON.stringify({ t: 'ping', n: 1, pad: 'x'.repeat(LIMITS.json) }), 'big json');
  check(big === 1009 || big === 1006, 'a message over 1 kB closes it before parsing', 'code ' + big);
  const v = o.client(); await v.open(); v.send({ t: 'hello', v: NET_V + 1, nick: 'Racer' }); const e1 = await v.wait('err');
  const nicks = ['ab', 'a'.repeat(17), 'Ра сер', 'a<b>c', 'tab\tname', '', 5, null, undefined];
  const errs = []; for (const nick of nicks) { v.send({ t: 'hello', v: NET_V, nick }); errs.push((await v.wait('err')).code); }
  check(e1.code === 'version' && errs.every((x) => x === 'nick') && o.net.stats().sessions === 0, 'another protocol version and a nick outside the rule get no session', `${nicks.length} nicks`);
  v.send({ t: 'hello', v: NET_V, nick: 'Max_Power-7 x' }); const hi = await v.wait('hi');
  check(/^[0-9a-f]{32}$/.test(hi.token) && hi.sim === S.SIM_HASH && hi.nick === 'Max_Power-7 x', 'a valid nick gets a 128-bit token and the simulation hash');
  // rate: 80 messages a second
  const r = await o.player('Rate'); T += 1000;
  for (let i = 0; i < LIMITS.rate; i++) r.send({ t: 'ping', n: i }); await o.until(() => r.got.filter((m) => m.t === 'pong').length === LIMITS.rate, 'pongs');
  T += 1000; for (let i = 0; i < LIMITS.rate; i++) r.send({ t: 'ping', n: i }); await o.until(() => r.got.filter((m) => m.t === 'pong').length === 2 * LIMITS.rate, 'pongs 2');
  const alive = !r.closed; r.send({ t: 'ping', n: 0 }); await o.until(() => r.closed, 'rate close');
  check(alive && r.closed === 1008, `${LIMITS.rate} messages a second pass, one more closes the connection`);
  r.send; const k = await o.player('Input'); k.ws.send(packet(0, 0, 1, [S.IN_ACCEL], [0], 1)); k.send({ t: 'ping', n: 7 }); await k.wait('pong');
  check(!k.closed, 'input outside a race is dropped without harm');
  await o.done([v, k]); check(o.net.stats().sessions === 0 && o.net.stats().conns === 0, 'closed connections leave no session');
}
// ---- the room by code
{
  const P = await o.party(4, { players: 4 }), code = P[0].room.code;
  check(/^[A-HJ-NP-Z2-9]{5}$/.test(code) && P.every((c) => c.room.code === code && c.room.phase === 'lobby' && c.room.seats.map((x) => x.nick).join() === 'Racer 1,Racer 2,Racer 3,Racer 4'), 'four players meet in a room by its code', code);
  const x = await o.player('Fifth'); x.send({ t: 'join', code }); const full = (await x.wait('err')).code;
  x.send({ t: 'join', code: 'ZZZZZ' }); const none = (await x.wait('err')).code; x.send({ t: 'join', code: 5 }); const odd = (await x.wait('err')).code;
  P[1].send({ t: 'create' }); const twice = (await P[1].wait('err')).code;
  check(full === 'full' && none === 'code' && odd === 'code' && twice === 'state', 'a full room, a wrong code and a second room are refused');
  // start rule: 2 of 4 start the minute, the fifth is refused
  P[0].send({ t: 'ready', on: true }); await o.until(() => P[3].room.seats[0].ready, 'ready 1'); const one = P[3].room.left;
  P[1].send({ t: 'ready', on: true }); await o.until(() => P[3].room.seats[1].ready, 'ready 2'); const two = P[3].room.left;
  check(one === 0 && two === LIMITS.ready && P[3].room.phase === 'lobby', 'one of four ready starts nothing, two of four start the minute');
  P[3].send({ t: 'leave' }); await o.until(() => P[3].room.code === null && P[3].room.note === '' && P[0].room.seats.length === 3, 'leave');
  x.send({ t: 'join', code }); await o.until(() => x.room && x.room.code === code, 'join freed seat');
  T += 30000; x.send({ t: 'ready', on: false }); await o.until(() => x.room.left !== LIMITS.ready, 'room again');
  check(x.room.left === 30000 && P[0].room.phase === 'lobby', 'the minute is not restarted by people coming and going', 'left ' + x.room.left);
  P[0].send({ t: 'ready', on: false }); P[1].send({ t: 'ready', on: false }); await o.until(() => P[2].room.left === 0 && !P[2].room.seats[1].ready, 'unready');
  T += 60001; o.net.pump(); await o.flush();
  check(P[0].room.phase === 'lobby' && !P[0].take('load'), 'nobody ready cancels the minute');
  await o.done([...P, x]); check(o.net.stats().rooms === 0, 'an empty room is removed');
}
// ---- start rule and loading
{
  const [a] = await o.party(1); a.send({ t: 'ready', on: true }); const l1 = await a.wait('load');
  check(a.room.phase === 'load' || (await o.until(() => a.room.phase === 'load', 'phase')), 'a single player is ready and loads at once');
  loaded(a, l1, { try: l1.try + 1 }); loaded(a, l1, { try: 'x' }); await o.flush();
  check(a.room.phase === 'load' && !a.take('start'), 'an answer for another start attempt is dropped');
  loaded(a, l1); const st = await a.wait('start');
  check(st.laps === STANDARD.laps && st.level === STANDARD.level && st.bots.join('') === '01111111' && st.slot === 0 && st.grid.slice().sort().join('') === '01234567' && st.grid[0] === 7 && st.names[0] === 'Racer 1' && st.types.length === LIMITS.cars, 'the race is the standard one: 3 laps, Rookie bots, eight cars, the player at the back', JSON.stringify(st.types));
  a.send({ t: 'leave' }); await o.until(() => a.room.code === null, 'leave race'); check(o.net.stats().rooms === 0, 'the only racer leaves: the race and the room are removed');
  // wrong hashes
  for (const [what, over] of [['simulation', { sim: '0'.repeat(16) }], ['track', { track: 1 }]]) {
    a.send({ t: 'create' }); await o.until(() => a.room.code, 'room'); a.send({ t: 'ready', on: true }); loaded(a, await a.wait('load'), over);
    const e = await a.wait('err'); await o.until(() => a.room.code === null, 'out');
    check(e.code === 'version' && o.net.stats().rooms === 0, `another ${what} hash is not let into the race`);
  }
  await o.done([a]);
  // two players: the minute, its deadline to the millisecond, a late loader
  const [p, q] = await o.party(2); p.send({ t: 'ready', on: true }); await o.until(() => q.room.left === LIMITS.ready, 'minute');
  T += LIMITS.ready - 1; o.net.pump(); await o.flush(); const before = q.room.phase;
  T += 1; o.net.pump(); const l2 = await p.wait('load'); await o.until(() => q.room.phase === 'load', 'phase');
  check(before === 'lobby' && p.seat().state === 'load' && q.seat().state === 'wait' && !q.take('load'), 'at the deadline the ready one loads, the other waits for the next race');
  q.send({ t: 'ready', on: true }); const late = (await q.wait('err')).code;
  T += LIMITS.load - 1; o.net.pump(); await o.flush(); const mid = p.room.phase;
  T += 1; o.net.pump(); await o.until(() => p.room.phase === 'lobby', 'back');
  check(late === 'state' && mid === 'load' && p.room.note === 'load' && p.room.seats.every((x) => x.state === 'lobby' && !x.ready) && !p.take('start'), 'nobody loaded in 20 s: no race, the room is back in the lobby with a note');
  p.send({ t: 'ready', on: true }); q.send({ t: 'ready', on: true }); const lp = await p.wait('load'), lq = await q.wait('load');
  check(lp.try === l2.try + 1 && lq.try === lp.try && lp.seed === lq.seed, 'both ready: both load the same track at once');
  loaded(p, lp); await o.flush(); const waits = !p.take('start');
  T += LIMITS.load; o.net.pump(); const sp = await p.wait('start'); await o.until(() => q.room.phase === 'race', 'race');
  check(waits && sp.bots[q === p ? 0 : 1 - sp.slot] === 1 && sp.bots[sp.slot] === 0 && sp.bots.filter((b) => !b).length === 1 && q.seat().state === 'wait' && !q.take('start'), 'a late loader waits, a bot takes the car');
  p.ws.close(); await o.until(() => p.closed && !q.room.seats[0].on, 'p closed'); const kept = o.net.stats().sessions;
  await o.done([q]); const held = o.net.stats().rooms; T += LIMITS.reserve; o.net.pump(); await o.flush();
  check(kept === 2 && held === 1 && o.net.stats().rooms === 0 && o.net.stats().sessions === 0, 'a race with nobody connected waits for its racer, then goes with its room');
}
// ---- a whole race: two drivers, a watcher, a lost and restored connection
{
  const [a, b] = await o.party(2);
  a.send({ t: 'ready', on: true }); b.send({ t: 'ready', on: true });
  // a driver: builds the race from the start message, loads every snapshot, steers with the bot driver
  const drive = (c) => {
    const d = { c, snaps: 0, tick: -1, okLoad: true, okStep: true, acks: [], auto: [], events: [], ids: [], held: new Map(), sizes: [], deltas: 0, sending: true, seq: 0, start: null, race: null, keys: [0, 0] };
    c.bin = (u) => {
      if (u[0] === MSG_EVENTS) { const v = new DataView(u.buffer, u.byteOffset); for (let i = 0; i < u[7]; i++) { d.ids.push(v.getUint16(1, true) * 1e12 + v.getUint32(3, true) * 100 + i); d.events.push([v.getUint32(3, true), u[8 + i * 10], u[9 + i * 10], v.getFloat64(10 + i * 10, true)].join(':')); } return; }
      if (u[0] !== MSG_SNAP || !d.race) { d.okLoad = false; return; }
      const v = new DataView(u.buffer, u.byteOffset), tick = v.getUint32(2, true), back = v.getUint16(6, true), q = new Uint32Array(S.raceQSize(d.race));
      if (u[1] !== d.start.run || (back && !d.held.has(tick - back)) || !S.deltaUnpack(u, 13 + LIMITS.cars * 2, back ? d.held.get(tick - back) : null, q) || !S.raceLoadQ(d.race, q) || d.race.tick !== tick) { d.okLoad = false; return; }
      d.held.set(tick, q); d.sizes.push(u.length); if (back) d.deltas++;
      if (d.tick >= 0 && d.race.tick !== d.tick + LIMITS.snap && d.snaps > 1) d.okStep = d.okStep && d.last;
      d.tick = d.race.tick; d.snaps++; d.acks.push(v.getUint32(8, true)); d.auto.push(d.race.auto[d.start.slot]);
      if (!d.sending || c.ws.readyState !== 1) return;
      S.botKeys(d.race, d.start.slot, d.keys); const k = d.keys[0] & (S.IN_ACCEL | S.IN_BACK | S.IN_BRAKE | S.IN_BOOST | S.IN_FIRE | S.IN_MINE);
      c.ws.send(packet(d.start.run, tick, d.seq + 1, [k, k, k], [d.keys[1], d.keys[1], d.keys[1]], LIMITS.snap)); d.seq += LIMITS.snap;
    };
    d.begin = (m) => { d.start = m; d.race = S.raceMake({ track: trackOf(m), cars: m.types.length, laps: m.laps, level: m.level, seed: m.race, desc: m.types.map(S.netDesc), bots: m.bots, grid: m.grid, money: false }); };
    return d;
  };
  let A = drive(a), B = drive(b);
  const la = await a.wait('load'), lb = await b.wait('load'); loaded(a, la); loaded(b, lb);
  A.begin(await a.wait('start')); B.begin(await b.wait('start'));
  check(A.start.slot !== B.start.slot && A.start.bots.join() === B.start.bots.join() && A.start.grid.join() === B.start.grid.join() && A.start.race === B.start.race && [A.start.grid[0], A.start.grid[1]].sort().join() === '6,7', 'two racers get different slots and the same race');
  const w = await o.player('Watcher'); w.send({ t: 'join', code: a.room.code }); await o.until(() => w.room && w.room.code, 'watcher'); let wbin = 0; w.bin = () => { wbin++; };
  const step = async (n) => { for (let i = 0; i < n; i++) { T += 1000 / S.SIM_HZ; o.net.pump(); await turn(); await turn(); } };
  await step(600);
  check(w.seat().state === 'wait' && w.room.phase === 'race' && wbin === 0, 'a player who comes during the race waits and gets no race data');
  check(A.snaps > 190 && A.okLoad && B.okLoad && A.acks.at(-1) > 500 && B.acks.at(-1) > 500 && !A.auto.slice(5).some(Boolean), 'snapshots come at 20 Hz, load into the client race, and report the used input', `${A.snaps} snapshots in 600 ticks, input ${A.acks.at(-1)}`);
  // B loses the connection, comes back with the token
  const token = b.hi.token; b.ws.close(); await o.until(() => b.closed, 'b closed'); await step(150);
  const seatB = a.room.seats.find((x) => x.id === b.hi.id), autoB = A.race.auto[B.start.slot];
  const stale = await o.client(); await stale.open(); stale.send({ t: 'hello', v: NET_V, nick: 'Thief', token: 'f'.repeat(32) }); const other = await stale.wait('hi');
  const b2 = await o.player('ignored', token); const B2 = drive(b2); B2.begin(await b2.wait('start')); B2.seq = 100000; await step(120);
  check(seatB && !seatB.on && seatB.state === 'race' && autoB === 1, 'a racer who lost the connection keeps the seat, the autopilot drives');
  check(other.id !== b.hi.id && other.nick === 'Thief' && b2.hi.id === b.hi.id && b2.hi.token !== token && b2.hi.room === true && b2.hi.nick === 'Racer 2' && B2.start.slot === B.start.slot && A.race.auto[B.start.slot] === 0 && B2.acks.at(-1) > 100000, 'the token returns the racer to the same car; an unknown token gives a new session');
  // second connection with the same token takes the session over
  const b3 = await o.player('ignored', b2.hi.token); await o.until(() => b2.closed, 'old closed'); const B3 = drive(b3); B3.begin(await b3.wait('start')); B3.seq = 200000; await step(60);
  check(b2.closed === 4001 && B3.acks.at(-1) > 200000, 'a new connection of a session closes the old one');
  B = B3; const end = [];
  for (let i = 0; i < 60 * 600 && !a.got.some((m) => m.t === 'end'); i += 50) await step(50);
  const ea = await a.wait('end'), eb = await b3.wait('end'), ew = await w.wait('end'); await o.until(() => a.room.phase === 'lobby', 'lobby');
  const fin = A.events.filter((e) => +e.split(':')[1] === S.EV_FINISH).map((e) => +e.split(':')[2]);
  check(ea.result.length === LIMITS.cars && JSON.stringify(ea) === JSON.stringify(eb) && JSON.stringify(ea) === JSON.stringify(ew) && ea.result.filter((x) => x.time >= 0).map((x) => x.slot).join() === fin.join() && ea.result.filter((x) => !x.bot).map((x) => x.nick).sort().join() === 'Racer 1,Racer 2', 'the race ends with one result for everybody, in the order of the finish events', `${fin.length} finished, ${A.tick} ticks`);
  check(A.events.length > 8 && A.ids.every((x, i) => !i || x > A.ids[i - 1]) && A.events.filter((e) => +e.split(':')[0] > 600 + 150 + 120 + 60 + 10).join() === B.events.filter((e) => +e.split(':')[0] > 600 + 150 + 120 + 60 + 10).join(), 'final events have rising numbers and are the same for both racers', `${A.events.length} events`);
  check(A.okLoad && B.okLoad && A.race.cars[A.start.slot * S.CAR_N + S.C_FIN] >= 0, 'the last snapshot is the finished race');
  check(a.room.seats.length === 3 && a.room.seats.every((x) => x.state === 'lobby' && !x.ready && x.on), 'after the race everybody is in the lobby, not ready');
  await o.done([a, b3, w, stale]); check(o.net.stats().rooms === 0 && o.net.stats().sessions === 0, 'nothing is left on the server');
}
o.net.close();
// ---- the test network: delay each way, jitter, order, a spike, a stalled sender
{
  const lag = { up: 50, down: 50, jitter: 20 }, n = setup({ lag }); await n.start();
  const c = n.client(); await n.until(() => c.ws.readyState === 1, 'open'); const t0 = T;
  const at = async (t) => { T = t; n.net.pump(); await settle(); };
  c.send({ t: 'hello', v: NET_V, nick: 'Lagged' }); await settle();
  await at(t0 + 49); await at(t0 + 99); const early = !c.hi;
  await at(t0 + 100 + 2 * lag.jitter); await at(t0 + 100 + 2 * lag.jitter); // the answer starts its way when the question has arrived
  await at(t0 + 160 + 2 * lag.jitter);
  check(early && !!c.hi, 'a round trip takes the two delays', '50 + 50 ms, jitter 20');
  const order = () => c.got.filter((m) => m.t === 'pong').map((m) => m.n);
  for (let i = 0; i < 30; i++) c.send({ t: 'ping', n: i }); await settle();
  lag.up = 400; for (let i = 30; i < 40; i++) c.send({ t: 'ping', n: i }); await settle(); // a spike
  lag.up = 50; for (let i = 40; i < 50; i++) c.send({ t: 'ping', n: i }); await settle();
  for (let t = T; t < T + 400 && order().length < 50; ) await at(t += 5);
  check(order().length === 50 && order().every((x, i) => x === i), 'jitter and a delay spike do not change the order', `${order().length} answers`);
  const conn = [...n.net.conns][0]; conn.lag = { up: Infinity, down: 0 }; c.got.length = 0;
  for (let i = 0; i < 20; i++) c.send({ t: 'ping', n: i }); await settle(); await at(T + 2000); const held = order().length;
  conn.lag = null; await at(T + 1); await at(T + 100);
  check(held === 0 && order().length === 20 && order().every((x, i) => x === i), 'a stalled sender\'s messages arrive later, all and in order');
  n.net.close();
}
console.log(bad ? bad + ' FAILED' : 'net: all passed'); process.exit(bad ? 1 : 0);
