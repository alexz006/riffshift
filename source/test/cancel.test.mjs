// Cancelled circuit load or start changes nothing: after Leave and after the server gave the load up.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { riders } from './riders.mjs';
import { createNet, LIMITS } from '../../server/net.mjs';
import * as S from '../../server/sim.mjs';

let bad = 0; const check = (ok, name, note = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${note ? '  ' + note : ''}`); if (!ok) bad++; };
const src = readFileSync(new URL('../src/net.js', import.meta.url), 'utf8') + '\n({ netOpen, netSay, net: () => net })';
let T = 5000; const turn = () => new Promise((r) => setImmediate(r)), socks = [], timers = [], got = [], sent = [];
const server = createNet({ db: riders(), tracks: [[0, 977]], now: () => T, timer: false, addr: false, standard: { laps: 1, level: 0 } }), port = await server.listen(0);
const c = { room: null, starts: 0, loads: 0, ready: false, hold: null, live: null, closed: 0, why: null, rooms: 0 };
const api = runInNewContext(src, { ...S, performance: { now: () => T }, console, round: Math.round, setTimeout: (f, ms) => timers.push([T + ms, f]), WebSocket: function (url) { const ws = new WebSocket(url); socks.push(ws); return ws; } });
api.netOpen(`ws://127.0.0.1:${port}/`, 'Cancel', {
  hi: () => api.netSay({ t: 'create' }), err: () => {}, close: (why) => { c.closed++; c.why = why; }, event: () => {}, end: () => {},
  room: (m) => { c.rooms++; c.room = m; if (m.code && m.phase === 'lobby' && c.ready) { c.ready = false; api.netSay({ t: 'ready', on: true }); } },
  load: (m, live) => { c.loads++; c.live = live; const tr = S.trackMake(m.seed, m.planet, 1, m); return c.hold ? new Promise((ok) => { c.hold = () => ok(tr); }) : tr; },
  start: (m, track) => { c.starts++; return S.raceMake({ track, cars: m.types.length, laps: m.laps, level: m.level, seed: m.race, desc: m.types.map(S.netDesc), bots: m.bots, grid: m.grid, money: false }); }
});
const run = async (ms) => { for (const end = T + ms; T < end;) { T += 5; server.pump(); for (let i = timers.length - 1; i >= 0; i--) if (timers[i][0] <= T) timers.splice(i, 1)[0][1](); await turn(); await turn(); } };
const until = async (f, what) => { for (let i = 0; i < 2000; i++) { if (f()) return; await run(10); } throw new Error('timeout: ' + what); };
try {
  await until(() => socks[0] && socks[0].onmessage && socks[0].readyState === 1, 'socket');
  const ws = socks[0], real = ws.onmessage, put = ws.send.bind(ws); let lastIn = null, lastOut = null; ws.onmessage = (e) => { if (typeof e.data === 'string') got.push(e.data); else lastIn = e.data; return real(e); }; ws.send = (d) => { if (typeof d === 'string') sent.push(d); else lastOut = d; put(d); };
  const text = (t) => got.filter((d) => JSON.parse(d).t === t).pop(), said = (t) => sent.filter((d) => JSON.parse(d).t === t).length;
  await until(() => c.room && c.room.code, 'room'); c.ready = true; api.netSay({ t: 'ready', on: true }); c.ready = false;
  await until(() => c.starts === 1, 'start'); await run(2500); const lateSnap = lastIn, tick1 = new DataView(lateSnap).getUint32(2, true), oldRun = new Uint8Array(lateSnap)[1]; const load = text('load'), start = text('start'), old = text('room'), seen = c.rooms;
  check(c.loads === 1 && said('loaded') === 1, 'a race starts after one load');
  // Leave, then a load and a start the server had already sent
  api.netSay({ t: 'leave' }); const live0 = api.net().live; await real({ data: load }); await real({ data: start });
  check(live0 === false, 'Leave ends the race for the connection at once');
  check(c.loads === 1 && c.starts === 1 && said('loaded') === 1, 'after Leave a late load and a late start are ignored', `${c.loads} loads, ${c.starts} starts`);
  await real({ data: old }); check(c.rooms === seen, 'after Leave the old room is not shown again');
  await until(() => c.room && c.room.code === null, 'left'); await real({ data: start });
  check(c.room.own === true, 'the awaited exit is marked as the player\'s own');
  check(c.starts === 1 && api.net().track === null, 'and so is a start after the server confirmed the exit');
  // server gives a load up while the page waits for a frame
  c.hold = true; api.netSay({ t: 'create' }); await until(() => c.room && c.room.code, 'room 2'); api.netSay({ t: 'ready', on: true });
  await until(() => c.loads === 2, 'load 2'); const loaded = said('loaded');
  await run(LIMITS.load + 2000); const seat = c.room.seats.find((x) => x.id === api.net().id);
  check(seat.state !== 'load' && c.live() === false, 'the server gave the load up: the page knows it before it changes the scene', seat.state);
  c.hold(); await run(200);
  check(said('loaded') === loaded && api.net().track === null && c.starts === 1, 'the late circuit is not kept and not reported');
  // the next race works
  c.hold = null; c.ready = true; if (c.room.phase === 'lobby') { c.ready = false; api.netSay({ t: 'ready', on: true }); }
  await until(() => c.starts === 2, 'start 2');
  check(c.loads === 3 && api.net().track !== null, 'the next race loads and starts');
  // Leave and a new room at once, then a load of the old room
  api.netSay({ t: 'leave' }); api.netSay({ t: 'create' }); await real({ data: load });
  check(c.loads === 3 && said('loaded') === 2, 'a new room asked for before the exit is confirmed does not let the old load in', c.loads + ' loads');
  await until(() => c.room && c.room.code && c.room.phase === 'lobby' && api.net().left === false, 'room 3'); api.netSay({ t: 'ready', on: true }); await until(() => c.starts === 3, 'start 3');
  check(c.loads === 4, 'the race of the new room loads and starts');
  // unordered packet of the first race arrives in this one, with the same attempt number
  { const n3 = api.net(), at0 = n3.at; await real({ data: lateSnap }); const ses = [...server.conns][0].s, base0 = ses.base, pk = S.inputPack(1, [S.IN_ACCEL], [0], 1), old = new Uint8Array(5 + pk.length); old[0] = oldRun; new DataView(old.buffer).setUint32(1, 4242, true); old.set(pk, 5); put(old); await run(60);
    check(tick1 > at0 && n3.at < tick1 && n3.try !== oldRun, 'a snapshot of an earlier race is not taken', 'tick ' + tick1 + ', now ' + n3.at);
    check(ses.base !== 4242 && base0 !== 4242, 'input marked with an earlier race is not taken', String(ses.base)); }
  // out of a race, into a lobby, then the socket closes
  api.netSay({ t: 'leave' }); await until(() => c.room && c.room.code === null, 'left 3'); api.netSay({ t: 'leave' });
  check(api.net().left === false, 'Leave outside a room waits for nothing');
  api.netSay({ t: 'create' }); await until(() => c.room && c.room.code, 'room 4');
  T += LIMITS.idle + 1000; await until(() => c.room && c.room.code === null, 'idle');
  check(c.room.note === 'idle' && !c.room.own, 'an exit made by the server is not marked', String(c.room.note));
  api.netSay({ t: 'create' }); await until(() => c.room && c.room.code, 'room 5'); socks[0].close(); await run(4000);
  check(socks.length === 1 && c.closed === 1 && !c.why && api.net() === null, 'a socket closed in the lobby after a left race: no way back is tried, no session expired', socks.length + ' sockets, close ' + JSON.stringify(c.why));
} catch (e) { console.log('FAIL ' + e.message); bad++; }
for (const s of socks) try { s.close(); } catch (e) {}
await server.close?.();
console.log(bad ? bad + ' FAILED' : 'cancel: all passed'); process.exit(bad ? 1 : 0);
