// Lost connections and limits on a controlled clock: kept car, token, paused race, addresses, slow reader, restart.
import { riders, as } from './riders.mjs';
import { createNet, NET_V, LIMITS } from '../../server/net.mjs';
import * as S from '../../server/sim.mjs';

let bad = 0; const check = (ok, name, note = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${note ? '  ' + note : ''}`); if (!ok) bad++; };
const built = new Map(), trackOf = ({planet:p, seed, len, wid}) => { const k = [p, seed, len, wid].join(':'); if (!built.has(k)) built.set(k, S.trackMake(seed, p, 1, {len, wid})); return built.get(k); };
const packet = (race, base, seq, b, s, n) => { const a = S.inputPack(seq, b, s, n), o = new Uint8Array(5 + a.length); o[0] = race & 255; new DataView(o.buffer).setUint32(1, base, true); o.set(a, 5); return o; };
let T = 1000;
const turn = () => new Promise((r) => setImmediate(r)), settle = async () => { for (let i = 0; i < 6; i++) await turn(); await new Promise((r) => setTimeout(r, 8)); for (let i = 0; i < 6; i++) await turn(); };
function setup(opts) {
  const keys = new Map(); let made = 0;
  const net = createNet({ db: riders(), tracks: [[0, 977]], now: () => T, timer: false, addr: false, standard: { laps: 1 }, ...opts });
  const until = async (f, what, ms = 4000) => { const t0 = Date.now(); for (;;) { net.pump(); const v = f(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timeout: ' + what); await turn(); } };
  function client(key = 'rider' + ++made) {
    const ws = new WebSocket(`ws://127.0.0.1:${net.port}/`, as(key)), c = { ws, got: [], room: null, closed: 0, opened: false, hi: null, snaps: 0, tick: 0, ack: 0 };
    ws.binaryType = 'arraybuffer'; ws.onopen = () => { c.opened = true; };
    ws.onmessage = (e) => { if (typeof e.data !== 'string') { const u = new Uint8Array(e.data), v = new DataView(e.data); if (u[0] === 1) { c.snaps++; c.tick = v.getUint32(2, true); c.ack = v.getUint32(8, true); } return; } const m = JSON.parse(e.data); if (m.t === 'room') c.room = m; if (m.t === 'hi') { c.hi = m; keys.set(m.token, key); } c.got.push(m); };
    ws.onclose = (e) => { c.closed = e.code || 1; }; ws.onerror = () => {};
    c.send = (m) => ws.send(JSON.stringify(m));
    c.take = (t) => { const i = c.got.findIndex((m) => m.t === t); return i < 0 ? null : c.got.splice(i, 1)[0]; };
    c.wait = (t) => until(() => c.take(t), t);
    c.seat = () => c.room.seats.find((x) => x.id === c.hi.id);
    c.go = async () => { c.send({ t: 'ready', on: true }); const m = await c.wait('load'); c.send({ t: 'loaded', try: m.try, track: trackOf(m).hash, sim: S.SIM_HASH }); c.start = await c.wait('start'); return c.start; };
    return c;
  }
  async function player(nick, token) { const c = client(keys.get(token)); await until(() => c.opened, 'open'); c.send({ t: 'hello', v: NET_V, nick, token }); await c.wait('hi'); return c; }
  const flush = async () => { await settle(); net.pump(); await settle(); };
  const step = async (n) => { for (let i = 0; i < n; i++) { T += 1000 / S.SIM_HZ; net.pump(); if (i % 4 === 0) await turn(); } await flush(); };
  const done = async (list) => { for (const c of list) c.ws.close(); await until(() => list.every((c) => c.closed), 'close'); await flush(); };
  return { net, until, client, player, flush, step, done, start: async () => { net.port = await net.listen(0); } };
}
const o = setup(); await o.start();
// ---- the kept car and the token
{
  const a = await o.player('Racer 1'); a.send({ t: 'create' }); await o.until(() => a.room && a.room.code, 'room');
  const b = await o.player('Racer 2'); b.send({ t: 'join', code: a.room.code }); await o.until(() => a.room.seats.length === 2, 'two');
  a.send({ t: 'ready', on: true }); b.send({ t: 'ready', on: true });
  for (const c of [a, b]) { const m = await c.wait('load'); c.send({ t: 'loaded', try: m.try, track: trackOf(m).hash, sim: S.SIM_HASH }); }
  a.start = await a.wait('start'); b.start = await b.wait('start');
  await o.step(60); const token = b.hi.token; b.ws.close(); await o.until(() => b.closed && !a.room.seats[1].on, 'b lost'); await o.step(600);
  check(a.room.seats.length === 2 && a.room.seats[1].state === 'race' && a.room.paused === false, 'a racer who lost the connection keeps the car while the others race');
  const b1 = await o.player('Other nick', token); await b1.wait('start');
  const b2 = await o.player('Other nick', token); const s2 = await b2.wait('start'), old = await o.player('Old token', b1.hi.token);
  check(b2.hi.id === b.hi.id && b2.hi.room === true && b2.hi.token !== token && s2.slot === b.start.slot && s2.run === b.start.run, 'the token returns the racer to the same car and is changed for a new one; used again, as when the answer was lost, it still works');
  check(old.hi.id !== b.hi.id && old.hi.room === false && !old.take('start'), 'the token that was issued and never used is dead after that: a new session outside the room');
  // an input packet of another race does nothing
  await o.step(30); b2.ws.send(packet(s2.run + 1, 0, 1, [S.IN_ACCEL], [0], 1)); await o.step(30); const before = b2.ack;
  b2.ws.send(packet(s2.run, 0, 1, [S.IN_ACCEL], [0], 1)); await o.step(30);
  check(before === 0 && b2.ack === 1, 'input with another race number is dropped, with the right number it is used');
  // the reserve runs out
  b2.ws.close(); await o.until(() => b2.closed && !a.room.seats[1].on, 'b2 lost'); const t0 = a.tick;
  T += LIMITS.reserve - 1500; await o.step(30); const still = a.room.seats.length; await o.step(120); await o.until(() => a.room.seats.length === 1, 'seat freed');
  const late = await o.player('Late', b2.hi.token);
  check(still === 2 && a.tick > t0 && late.hi.id !== b.hi.id && late.hi.room === false && a.room.phase === 'race', `the car is kept for ${LIMITS.reserve / 1000} s, then the seat is freed and the token is dead; the race goes on`);
  // ---- the race stands still without racers
  const w = await o.player('Waiter'); w.send({ t: 'join', code: a.room.code }); await o.until(() => w.room && w.room.code, 'waiter'); await o.step(30);
  const tick = a.tick, ta = a.hi.token; a.ws.close(); await o.until(() => a.closed && w.room.paused, 'paused'); await o.step(300);
  const a2 = await o.player('x', ta); await a2.wait('start'); await o.step(6);
  check(w.seat().state === 'wait' && w.snaps === 0 && a2.tick - tick < 30 && a2.tick > tick && w.room.paused === false, 'with no racer connected the race stands still and goes on from the same tick at the return', `${tick} -> ${a2.tick} after 5 s`);
  // the waiter cannot take the car
  const tw = w.hi.token; w.ws.close(); await o.until(() => w.closed && a2.room.seats.length === 1, 'waiter lost'); const w2 = await o.player('Waiter', tw);
  check(w2.hi.id !== w.hi.id && w2.hi.room === false && !w2.take('start'), 'a waiting player who lost the connection has no seat and no car to return to');
  w2.send({ t: 'join', code: a2.room.code }); await o.until(() => w2.room && w2.room.code, 'waiter again');
  a2.ws.close(); await o.until(() => a2.closed && w2.room.paused, 'paused 2'); T += LIMITS.reserve + 100; await o.until(() => w2.room.phase === 'lobby', 'lobby');
  check(w2.room.seats.length === 1 && w2.seat().state === 'lobby' && !w2.take('end') && w2.snaps === 0 && o.net.stats().races === 0, 'the racers did not come back: the race is dropped without a result, the waiting player is in the lobby');
  await o.done([w2, old, late]);
  // no players: the room waits for its racer, hidden from Quick Race, counted as a race
  const x = await o.player('Alone'); x.send({ t: 'quick' }); await o.until(() => x.room && x.room.code, 'quick'); await x.go(); await o.step(30); x.ws.close(); await o.until(() => x.closed, 'x lost'); await o.flush();
  const y = await o.player('Seeker'); y.send({ t: 'quick' }); await o.until(() => y.room && y.room.code, 'y room'); const st = o.net.stats();
  check(st.rooms === 2 && st.races === 1 && y.room.code !== x.room.code && !y.take('quick') && y.room.phase === 'lobby', 'a race that stands still is hidden from Quick Race and still counted as a race');
  T += LIMITS.reserve + 100; await o.step(6); check(o.net.stats().rooms === 1 && o.net.stats().sessions === 1, 'then it goes with its room and session');
  // ---- a reader that falls behind
  await y.go(); await o.step(60); const conn = [...o.net.conns].find((c) => c.s && c.s.id === y.hi.id), n0 = y.snaps;
  Object.defineProperty(conn.ws, 'bufferedAmount', { get: () => LIMITS.slow + 1, configurable: true }); await o.step(120); const n1 = y.snaps, open = !y.closed;
  await o.step(LIMITS.slowFor / 1000 * S.SIM_HZ); await o.until(() => y.closed, 'slow closed');
  check(n0 > 10 && n1 - n0 <= 1 && open && y.closed === 4002, 'a reader that falls behind gets no snapshots and is closed after ' + LIMITS.slowFor / 1000 + ' s');
  T += LIMITS.reserve + 100; await o.step(6);
  // ---- before a restart
  const p = await o.player('Driver'); p.send({ t: 'create' }); await o.until(() => p.room && p.room.code, 'p room'); await p.go(); await o.step(30);
  const q = await o.player('Lobby'); q.send({ t: 'create' }); await o.until(() => q.room && q.room.code, 'q room');
  let over = false; o.net.drain().then(() => { over = true; }); await o.until(() => q.room.update && p.room.update, 'update'); q.send({ t: 'ready', on: true }); await o.step(120);
  check(!over && q.room.phase === 'lobby' && !q.take('load') && p.room.phase === 'race', 'before a restart no race starts, the lobby is told, the running race goes on');
  p.send({ t: 'leave' }); await o.until(() => over, 'drained'); check(o.net.stats().races === 0, 'when the last race is over the server may stop');
  await o.net.stop(); await o.until(() => p.closed && q.closed, 'stop'); check(p.closed === 4004 && q.closed === 4004, 'a stopping server tells everybody by the close code');
}
o.net.close();
// ---- limits by address
{
  const n = setup({ addr: true }); await n.start(); const C = [];
  for (let i = 0; i < LIMITS.perMin[0]; i++) C.push(await n.player('Guest ' + i));
  const extra = n.client(); await n.until(() => extra.closed, 'refused'); await n.done(C.slice(4));
  check(!extra.opened && C.every((c) => c.opened), `${LIMITS.perMin[0]} connections a minute from one address pass, the next is refused`);
  // rooms
  const made = []; for (let i = 0; i < LIMITS.perMin[1] + 1; i++) { C[0].send({ t: 'create' }); await n.until(() => C[0].got.some((m) => m.t === 'err') || (C[0].room && C[0].room.code), 'made'); const e = C[0].take('err'); made.push(e ? e.code : 'ok'); if (!e) { C[0].send({ t: 'leave' }); await n.until(() => C[0].room.code === null, 'left'); } }
  check(made.join() === 'ok,ok,ok,limit', `${LIMITS.perMin[1]} rooms a minute from one address, the next is refused`, made.join());
  // codes
  T += 60001; C[1].send({ t: 'create' }); await n.until(() => C[1].room && C[1].room.code, 'room'); const code = C[1].room.code, tries = [];
  for (let i = 0; i < LIMITS.perMin[2] + 1; i++) { C[2].send({ t: 'join', code: 'ZZZZ' + i }); tries.push((await C[2].wait('err')).code); }
  C[2].send({ t: 'join', code }); const right = (await C[2].wait('err')).code; T += 60001; C[2].send({ t: 'join', code }); await n.until(() => C[2].room && C[2].room.code === code, 'joined');
  check(tries.join() === 'code,code,code,code,code,limit' && right === 'limit', `${LIMITS.perMin[2]} wrong codes a minute, then every join is refused until the minute is over`, tries.join());
  const again = await n.player('Later'); check(again.opened, 'a minute later the address may connect again');
  n.net.close();
}
console.log(bad ? bad + ' FAILED' : 'drop: all passed'); process.exit(bad ? 1 : 0);
