// Socket silent in a race, both ways or one: the client drops it after three seconds and returns to its car.
// After 30 seconds without a way back it leaves the race without an error.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { riders, as } from './riders.mjs';
import { createNet } from '../../server/net.mjs';
import * as S from '../../server/sim.mjs';

let bad = 0; const check = (ok, name, note = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${note ? '  ' + note : ''}`); if (!ok) bad++; };
const STEP = 1000 / S.SIM_HZ, src = readFileSync(new URL('../src/net.js', import.meta.url), 'utf8') + '\n({ netOpen, netStep, netSync, netSay, netRate, net: () => net })';
let T = 5000, down = false; const turn = () => new Promise((r) => setImmediate(r)), socks = [], timers = [];
const server = createNet({ db: riders(), tracks: [[0, 977]], now: () => T, timer: false, addr: false, lag: { up: 75, down: 75, jitter: 0 }, standard: { laps: 3, level: 0 } }), port = await server.listen(0);
const c = { race: null, me: -1, prev: null, room: null, starts: 0, closed: '', steps: 0, stalls: 0 };
const api = runInNewContext(src, { ...S, performance: { now: () => T }, console, round: Math.round, setTimeout: (f, ms) => timers.push([T + ms, f]), WebSocket: function (url) { const ws = down ? { readyState: 0, send() {}, close() { this.readyState = 3; } } : new WebSocket(url, as('watch')); socks.push(ws); return ws; } });
api.netOpen(`ws://127.0.0.1:${port}/`, 'Watch', {
  hi: () => { if (!c.room) api.netSay({ t: 'create' }); }, err: (e) => { throw new Error('server refused: ' + e); }, close: (why) => { c.closed = why || 'closed'; },
  room: (m) => { c.room = m; if (m.phase === 'lobby' && !c.ready) { c.ready = true; api.netSay({ t: 'ready', on: true }); } },
  load: (m) => S.trackMake(m.seed, m.planet, 1, m), event: () => {}, end: () => {},
  start: (m, track) => { c.starts++; c.me = m.slot; c.race = S.raceMake({ track, cars: m.types.length, laps: m.laps, level: m.level, seed: m.race, desc: m.types.map(S.netDesc), bots: m.bots, grid: m.grid, money: false }); c.prev = new Float64Array(c.race.cars.length); return c.race; }
});
// ms of game time: the server pumps, timers fire, the client draws a frame every 1/60 s
let next = T; const run = async (ms) => {
  for (const end = T + ms; T < end;) {
    T += 1; server.pump(); for (let i = timers.length - 1; i >= 0; i--) if (timers[i][0] <= T) timers.splice(i, 1)[0][1]();
    // game frame: step after netSync, also when netSync dropped the connection
    if (T >= next) { next += STEP; const n = api.net(); if (n && n.p) { api.netSync(c.prev); api.netStep(S.IN_ACCEL, 0) ? c.steps++ : c.stalls++; api.netRate(); } }
    await turn(); if (T % 8 === 0) await turn();
  }
};
try {
  for (let i = 0; i < 400 && !c.starts; i++) await run(50);
  await run(6000); const slot = c.me, s0 = c.steps;
  check(c.starts === 1 && s0 > 100 && c.stalls === 0 && socks.length === 1, 'the race runs on one socket', `${s0} steps`);
  // the socket goes silent without closing
  socks[0].onmessage = null; socks[0].send = () => {};
  await run(2800); const n1 = api.net();
  check(c.stalls > 60 && socks.length === 1 && !n1.lost, 'without snapshots the prediction stops and the socket is kept for three seconds', `${c.stalls} stalled frames`);
  await run(700); check(!!api.net().lost && socks.length === 1, 'after three seconds the client takes the socket for dead');
  for (let i = 0; i < 80 && c.starts < 2; i++) await run(100);
  const s1 = c.steps; await run(1500); const n2 = api.net();
  check(socks.length === 2 && c.starts === 2 && c.me === slot && n2 && !n2.lost && n2.live && c.steps - s1 > 60 && !c.closed, 'it comes back by a new socket to the same car and drives on', `slot ${c.me}, ${c.steps - s1} steps in 1.5 s`);
  check(server.stats().sessions === 1 && server.stats().conns === 1, 'the server holds one session and one connection');
  check(n2.sa > 0 && n2.sa <= n2.p.seq, 'after the return the server takes the new input', `server at input ${n2.sa}, client at ${n2.p.seq}`);
  // one way: snapshots come, the input does not reach the server
  const st0 = c.stalls; socks[1].send = () => {}; await run(2800);
  check(c.stalls - st0 > 60 && socks.length === 2, 'input that does not reach the server stops the prediction though snapshots come', `${c.stalls - st0} stalled frames`);
  for (let i = 0; i < 80 && c.starts < 3; i++) await run(100);
  const s2 = c.steps; await run(1500);
  check(socks.length === 3 && c.starts === 3 && c.me === slot && !api.net().lost && c.steps - s2 > 60, 'after three seconds it comes back by a new socket and drives on', `${c.steps - s2} steps in 1.5 s`);
  // no way back: 30 seconds of tries, then leave the race
  down = true; socks[2].onmessage = null; socks[2].send = () => {}; let threw = '';
  try { await run(36000); } catch (e) { threw = String(e); }
  check(!threw && c.closed === 'expired' && api.net() === null && socks.length > 5, 'with no way back the client tries for 30 seconds and gives up without an error', threw || `${socks.length - 3} tries, ${c.closed}`);
} catch (e) { console.log('FAIL ' + e.message); bad++; }
server.close(); console.log(bad ? bad + ' FAILED' : 'watch: all passed'); process.exit(bad ? 1 : 0);
