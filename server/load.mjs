// Load stand: server in a child process, players without graphics. Run on an isolated machine only.
// node load.mjs <rooms> <racers a room> <waiting a room> <seconds> [laps]
import { fork } from 'node:child_process';
import { WebSocket } from 'ws';
import { createNet, NET_V } from './net.mjs';
import * as S from './sim.mjs';

const TRACKS = [[4, 735398854], [0, 977], [2, 31337]];
if (process.argv[2] === 'server') {
  let ids = 0; const db = { enter: () => ({ id: ++ids, device: ids, earned: 0 }), add: (id, points) => points, nick() {} };
  const net = createNet({ db, addr: false, races: 1000, tracks: TRACKS }), port = await net.listen(0);
  process.send({ port });
  setInterval(() => { const m = process.memoryUsage(), c = process.cpuUsage(); process.send({ stats: net.stats(), load: net.load(), rss: m.rss, heap: m.heapUsed, buf: m.arrayBuffers, cpu: (c.user + c.system) / 1e6, at: performance.now() }); }, 5000);
} else {
  const [rooms, racers, waiters, secs, laps] = [2, 3, 4, 5, 6].map((i) => +process.argv[i] || 0), child = fork(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), ['server']);
  const port = await new Promise((ok) => child.once('message', (m) => ok(m.port))), hashes = new Map(), all = [], reports = [];
  const hash = (m) => { const k = [m.planet, m.seed, m.len, m.wid].join(':'); if (!hashes.has(k)) hashes.set(k, S.trackMake(m.seed, m.planet, 1, m).hash); return hashes.get(k); };
  child.on('message', (m) => { if (m.stats) reports.push(m); });
  // a player: joins, gets ready, confirms the track, sends input, counts messages
  function player(room, i) {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/`), c = { ws, room, racer: i < racers, racing: false, ready: false, bytes: 0, snaps: 0, seq: 0, ack: 0, base: 0, try: 0, id: all.length };
    const say = (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
    const enter = () => { if (!i) say({ t: 'create', players: Math.max(2, racers + waiters), laps: laps || 3 }); else if (room.code && (c.racer || room.racing)) say({ t: 'join', code: room.code }); else setTimeout(enter, 300); };
    ws.on('open', () => say({ t: 'hello', v: NET_V, nick: 'Load ' + all.length % 1000 }));
    ws.on('message', (data, bin) => {
      c.bytes += data.length;
      if (bin) { if (data[0] === 1) { c.snaps++; c.base = data.readUInt32LE(2); c.ack = data.readUInt32LE(8); } return; }
      const m = JSON.parse(data.toString());
      if (m.t === 'hi') enter();
      else if (m.t === 'room') {
        if (m.code === null) { c.ready = false; return void setTimeout(enter, 1000); }
        if (!i) room.code = m.code; room.racing = m.phase === 'race';
        if (c.racer && m.phase === 'lobby' && !c.ready && m.seats.length >= racers) { c.ready = true; say({ t: 'ready', on: true }); }
      }
      else if (m.t === 'load') say({ t: 'loaded', try: m.try, track: hash(m), sim: S.SIM_HASH });
      else if (m.t === 'start') { c.racing = true; c.try = m.run; c.seq = c.ack = c.base = 0; room.starts++; }
      else if (m.t === 'end') { c.racing = c.ready = false; }
    });
    ws.on('error', () => {}); ws.on('close', () => { c.racing = false; c.closed = true; });
    all.push(c); return c;
  }
  for (let r = 0; r < rooms; r++) { const room = { code: '', racing: false, starts: 0 }; for (let i = 0; i < racers + waiters; i++) player(room, i); }
  // input: two ticks a packet plus the ticks the server has not used
  setInterval(() => {
    for (const c of all) if (c.racing && c.ws.readyState === 1) {
      c.seq += 2; const k = Math.min(S.INPUT_MAX, c.seq, Math.max(2, c.seq - c.ack)), o = Buffer.alloc(9 + k * 3);
      o[0] = c.try; o.writeUInt32LE(c.base, 1); o.writeUInt32LE(c.seq - k + 1, 5);
      for (let j = 0; j < k; j++) { const q = c.seq - k + 1 + j; o[9 + j * 3] = S.IN_ACCEL | (q % 240 < 8 ? S.IN_FIRE : 0); o[10 + j * 3] = Math.round(50 * Math.sin(q / 90 + c.id)) & 255; o[11 + j * 3] = 255; }
      c.ws.send(o);
    }
  }, 1000 / 30);
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  for (let i = 0; i < 300 && all.filter((c) => c.racing).length < rooms * racers; i++) await sleep(200);
  await sleep(8000); const early = reports.reduce((s, x) => s + x.load.late, 0); reports.length = 0; for (const c of all) c.bytes = c.snaps = 0; const t0 = performance.now();
  await sleep(secs * 1000);
  const dt = (performance.now() - t0) / 1000, R = reports, first = R[0], last = R[R.length - 1], rate = (list) => list.length ? list.map((c) => c.bytes / dt) : [0], kb = (x) => (x / 1000).toFixed(1);
  const rc = rate(all.filter((c) => c.racer)), wt = rate(all.filter((c) => !c.racer)), turns = R.reduce((s, x) => s + x.load.turns, 0);
  console.log(`${rooms} rooms x ${racers} racers + ${waiters} waiting, ${dt.toFixed(0)} s: races ${last.stats.races}, connections ${last.stats.conns}, closed ${all.filter((c) => c.closed).length} | turn: half ${Math.max(...R.map((x) => x.load.p50))} ms, 99% ${Math.max(...R.map((x) => x.load.p99))} ms, longest ${Math.max(...R.map((x) => x.load.max))} ms, ${(turns / dt).toFixed(0)} turns/s | ticks behind ${R.reduce((s, x) => s + x.load.late, 0)}, at the starts ${early} | starts ${[...new Set(all.map((c) => c.room))].reduce((s, r) => s + r.starts / Math.max(1, racers), 0).toFixed(0)} | server CPU ${((last.cpu - first.cpu) / ((last.at - first.at) / 1000) * 100).toFixed(0)}% of a core | memory ${(first.rss / 1e6).toFixed(0)} -> ${(last.rss / 1e6).toFixed(0)} MB (by quarters ${[0.25, 0.5, 0.75].map((q) => (R[Math.floor(R.length * q)].rss / 1e6).toFixed(0)).join(", ")}), heap ${(first.heap / 1e6).toFixed(0)} -> ${(last.heap / 1e6).toFixed(0)} MB, buffers ${(first.buf / 1e6).toFixed(1)} -> ${(last.buf / 1e6).toFixed(1)} MB | to a racer ${kb(rc.reduce((s, x) => s + x, 0) / rc.length)} kB/s (most ${kb(Math.max(...rc))}), ${(all.filter((c) => c.racer).reduce((s, c) => s + c.snaps, 0) / dt / (rooms * racers)).toFixed(1)} snapshots/s, to a waiting player ${kb(wt.reduce((s, x) => s + x, 0) / wt.length)} kB/s`);
  child.kill(); process.exit(0);
}
