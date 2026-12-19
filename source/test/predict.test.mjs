// Client prediction against the real server over a delayed network: node test/predict.test.mjs [laps]
// Two clients run src/net.js with the pilot and measure how far each snapshot moves the predicted cars.
// Race seed and grid fixed (env DICE picks another). Contact: a knock in the last 30 ticks, or forecast bodies within TOUCH before or after the snapshot.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { riders } from './riders.mjs';
import { createNet, LIMITS } from '../../server/net.mjs';
import * as S from '../../server/sim.mjs';
import { touching } from './contact.mjs';

let bad = 0; const check = (ok, name, note = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${note ? '  ' + note : ''}`); if (!ok) bad++; };
const laps = +process.argv[2] || 1, STEP = 1000 / S.SIM_HZ, KEYS = S.IN_ACCEL | S.IN_BACK | S.IN_BRAKE | S.IN_BOOST | S.IN_FIRE | S.IN_MINE;
const src = readFileSync(new URL('../src/net.js', import.meta.url), 'utf8') + '\n({ netOpen, netStep, netSync, netRate, netSay, net: () => net })';
let T = 5000;
const turn = () => new Promise((r) => setImmediate(r));
const pct = (a, p) => a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : 0, cm = (x) => (x * 100).toFixed(1);

async function run(rtt, jitter) {
  T = 5000;
  let dice = +process.env.DICE || 20261215; const rint = (n) => { dice = (Math.imul(dice, 1103515245) + 12345) | 0; return (dice >>> 8) % n; };
  const lag = { up: rtt / 2, down: rtt / 2, jitter }, server = createNet({ db: riders(), rint, tracks: [[0, 977]], now: () => T, timer: false, addr: false, lag, standard: { laps, level: 0 } });
  const port = await server.listen(0), clients = [];
  const client = (nick, phase) => {
    const c = { nick, phase, acc: 0, race: null, me: -1, prev: null, keys: [0, 0], own: [], near: [], free: [], ownHit: [], ownTouch: [], rival: [], bots: [], lead: [], stalls: 0, jerk: 0, room: null, end: null, events: [], hitAt: null, frames: 0 };
    c.api = runInNewContext(src, { ...S, WebSocket, performance: { now: () => T }, console, round: Math.round });
    c.api.netOpen(`ws://127.0.0.1:${port}/`, nick, {
      hi: () => { if (clients[0] === c) c.api.netSay({ t: 'create' }); }, err: (e) => { throw new Error('server refused: ' + e); }, close: () => {},
      room: (m) => { c.room = m; if (m.phase === 'lobby' && !c.end && m.seats.length === 2 && !c.ready) { c.ready = true; c.api.netSay({ t: 'ready', on: true }); } },
      load: (m) => S.trackMake(m.seed, m.planet, 1, m),
      start: (m, track) => { c.me = m.slot; c.bot = m.bots; c.race = S.raceMake({ track, cars: m.types.length, laps: m.laps, level: m.level, seed: m.race, desc: m.types.map(S.netDesc), bots: m.bots, grid: m.grid, money: false }); c.prev = new Float64Array(c.race.cars.length); return c.race; },
      event: (kind, slot, value) => c.events.push([kind, slot, value].join(':')), end: (m) => { c.end = m.result; }
    });
    clients.push(c); return c;
  };
  // one client frame: take a snapshot, measure the correction, step the clock
  const frame = (c) => {
    const n = c.api.net(); if (!n || !n.p || c.end) return;
    const C = c.race.cars, P = n.p;
    if (c.api.netSync(c.prev)) {
      c.lead.push(P.seq - P.ack);
      for (let i = 0; i < c.race.n; i++) {
        const o = i * S.CAR_N, d = Math.hypot(C[o] - n.was[o], C[o + 1] - n.was[o + 1], C[o + 2] - n.was[o + 2]);
        if (!c.hitAt) c.hitAt = new Float64Array(c.race.n).fill(-999);
        if (C[o + S.C_HIT] > 0 || n.was[o + S.C_HIT] > 0) c.hitAt[i] = c.race.tick;
        if (i === c.me) { const knock = c.race.tick - c.hitAt[i] < 30, touch = touching(S, c.race, C, i) || touching(S, c.race, n.was, i), hit = knock || touch; (knock ? c.ownHit : touch ? c.ownTouch : c.own).push(d);
          if (!hit) { let gap = 1e9; for (let j = 0; j < c.race.n; j++) if (j !== i) gap = Math.min(gap, Math.hypot(C[j * S.CAR_N] - C[o], C[j * S.CAR_N + 1] - C[o + 1])); (gap < 6 ? c.near : c.free).push(d); } if (!hit && d > 0.5 && C[o + S.C_DEAD] === 0 && n.was[o + S.C_DEAD] === 0) c.jerk++; }
        else { (c.bot[i] ? c.bots : c.rival).push(d); if (!c.bot[i]) { let q = 0; for (let k = S.C_QX; k < S.C_QX + 4; k++) q += C[o + k] * n.was[o + k]; (c.turn || (c.turn = [])).push(2 * Math.acos(Math.min(1, Math.abs(q))) * 180 / Math.PI); } }
      }
    }
    c.acc += STEP * c.api.netRate(); c.frames++;
    while (c.acc >= STEP) {
      c.acc -= STEP; S.pilotKeys(c.race, c.me, c.keys);
      if (process.env.TAPS) c.keys[1] = Math.abs(c.keys[1]) > 20 ? Math.sign(c.keys[1]) * 127 : 0; // full lock or nothing, as from a keyboard
      if (!c.api.netStep(c.keys[0] & KEYS, c.keys[1])) { c.stalls++; c.acc = 0; }
    }
  };
  const a = client('Ahead', 0), b = (await (async () => { for (let i = 0; i < 200000 && !(a.room && a.room.code); i++) { T += 1; server.pump(); await turn(); } })(), client('Behind', 7));
  b.api.net().on.hi = () => b.api.netSay({ t: 'join', code: a.room.code });
  // 1 ms of game time a turn: the server pumps, each client draws a frame every 1/60 s at its own phase
  let next = [T + a.phase, T + b.phase], guard = 0;
  while (!(a.end && b.end) && guard++ < 60 * 1000 * 12) {
    T += 1; server.pump();
    for (let k = 0; k < 2; k++) if (T >= next[k]) { next[k] += STEP; frame(clients[k]); }
    await turn(); if (guard % 8 === 0) await turn();
  }
  server.close();
  const name = `RTT ${rtt} ms, jitter ${jitter}`;
  for (const c of clients) {
    const slot = c.end && c.end.find((x) => x.slot === c.me);
    console.log(`  ${name}, ${c.nick}: own ${cm(pct(c.own, 0.5))} / ${cm(pct(c.own, 0.99))} / ${cm(Math.max(0, ...c.own))} cm (median / 99% / max, ${c.own.length} snapshots; within 6 m of a car ${cm(pct(c.near, 0.99))} cm in ${c.near.length}, farther ${cm(pct(c.free, 0.99))} cm in ${c.free.length}), bodies within 0.5 m without a knock ${cm(pct(c.ownTouch, 0.99))} / ${cm(Math.max(0, ...c.ownTouch))} cm (99% / max) in ${c.ownTouch.length}, after a knock ${cm(pct(c.ownHit, 0.99))} / ${cm(Math.max(0, ...c.ownHit))} cm (99% / max) in ${c.ownHit.length}, other player ${cm(pct(c.rival, 0.5))} / ${cm(pct(c.rival, 0.99))} cm and ${pct(c.turn || [0], 0.9).toFixed(1)} / ${pct(c.turn || [0], 0.99).toFixed(1)} deg (90% / 99%), bots ${cm(pct(c.bots, 0.99))} cm, inputs ahead ${pct(c.lead, 0.5)} / ${pct(c.lead, 0.99)}, stalls ${c.stalls}, finished ${slot && slot.time >= 0}`);
  }
  check(a.end && b.end && JSON.stringify(a.end) === JSON.stringify(b.end) && a.events.join() === b.events.join(), `${name}: both clients end with the server's result and events`);
  check(clients.every((c) => pct(c.own, 0.99) <= 0.05), `${name}: without contact a snapshot moves the own car 5 cm or less in 99% of snapshots`, clients.map((c) => cm(pct(c.own, 0.99))).join(' and ') + ' cm');
  check(clients.every((c) => c.jerk === 0), `${name}: no jump over 0.5 m of the own car outside contact`, clients.map((c) => c.jerk).join(' and '));
  check(clients.every((c) => pct(c.lead, 0.99) <= 15 && c.stalls === 0), `${name}: a replay is 15 steps or shorter in 99% of snapshots`, clients.map((c) => pct(c.lead, 0.99)).join(' and '));
  check(clients.every((c) => c.end.find((x) => x.slot === c.me).time >= 0), `${name}: both drivers finish`);
}
for (const [rtt, jitter] of process.env.ONLY ? [[+process.env.ONLY, 20]] : [[0, 0], [50, 20], [100, 20], [150, 20]]) await run(rtt, jitter);
console.log(bad ? bad + ' FAILED' : 'predict: all passed'); process.exit(bad ? 1 : 0);
