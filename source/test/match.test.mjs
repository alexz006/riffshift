// Server match: slot rights, input queue, autopilot, race end.
import assert from 'node:assert/strict';
import { createServerMatch, HOLD_TICKS, AUTO_TICKS, AFTER_FIRST, LAP_LIMIT, QUEUE_MAX, DRIVER_BYTES } from '../../server/match.mjs';
import * as S from '../../server/sim.mjs';

let bad = 0; const check = (ok, name, note = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${note ? '  ' + note : ''}`); if (!ok) bad++; };
const same = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
const seed = 735398854, track = S.trackMake(seed, 4);
const settings = { track, seed, cars: 3, bots: [0, 0, 1], level: 2, items: false };
// what a slot did on the last tick
const driver = (m, i) => { const d = m.drivers(), v = new DataView(d.buffer); return { ack: v.getUint32(i * DRIVER_BYTES, true), queued: d[i * DRIVER_BYTES + 4], buttons: d[i * DRIVER_BYTES + 5], steer: d[i * DRIVER_BYTES + 6] << 24 >> 24 }; };
const mirror = S.raceMake({ ...settings, money: false }), auto = (m, i) => { S.raceLoad(mirror, m.state()); return mirror.auto[i]; };

// ---- settings belong to the server
{
  for (const level of [undefined, -1, 3, '0', 0.5]) assert.throws(() => createServerMatch({ ...settings, level }), RangeError);
  const botRules = { corner: 0.1, baseTorque: 0.1, behind: 0, ahead: 0 };
  assert.equal(S.raceMake({ ...settings, botRules }).botRules, S.DIFFICULTY[2]);
  const match = createServerMatch({ ...settings, botRules }), control = createServerMatch(settings);
  const first = match.snapshot(); assert.equal(first.level, 2); first.cars.fill(0); first.level = 0;
  assert.deepEqual(match.snapshot(), control.snapshot());
  check(match.bind(2) === null && match.bind(3) === null && match.bind(-1) === null && match.bind(0.5) === null && match.bind('0') === null, 'a bot slot and a slot outside the race cannot be bound');
  const a = match.bind(0), b = control.bind(0), wrong = [[1, S.IN_RESET, 0], [1, 128, 0], [1, 256, 0], [1, -1, 0], [1, 0, 128], [1, 0, -128], [1, 0, NaN], [1, 0, 0.5], [1, 1.5, 0], [-1, 0, 0], [NaN, 0, 0], [2 ** 32, 0, 0], ['1', 0, 0], [1, '1', 0], [1, 0, '0'], [1, null, 0], [1, 0, undefined], [{}, [], () => 0]];
  let taken = 0, s = 12345; const R = () => { s = (Math.imul(s, 1103515245) + 12345) | 0; return (s >>> 8) / 16777216; };
  for (let t = 0; t < S.RACE_COUNT + 90; t++) {
    assert.equal(a(t + 1, S.IN_ACCEL, 0), true); assert.equal(b(t + 1, S.IN_ACCEL, 0), true);
    for (const w of wrong) if (a(...w)) taken++;
    for (let k = 0; k < 20; k++) { const junk = [R() < 0.5 ? -R() * 9 : R() * 1e12 + 2 ** 32, R() < 0.5 ? 128 + (R() * 1e6 | 0) : -1 - (R() * 9 | 0), R() < 0.5 ? 128 + (R() * 1e6 | 0) : -128 - (R() * 9 | 0)]; if (a(...junk)) taken++; }
    match.step(); control.step();
  }
  check(taken === 0, 'wrong samples are refused', `${wrong.length} kinds and random ones`);
  check(same(match.state(), control.state()) && match.tick === control.tick, 'refused samples change nothing in the race');
  const r = match.snapshot(), speed = (i) => Math.hypot(r.cars[i * S.CAR_N + S.C_VX], r.cars[i * S.CAR_N + S.C_VY]);
  check(speed(0) > 1 && speed(2) > 1, 'the bound player and the bot drive', `${speed(0).toFixed(1)} and ${speed(2).toFixed(1)} m/s`);
}
// ---- the queue: one sample a tick, in order, nothing twice
{
  const m = createServerMatch(settings), put = m.bind(0), used = [], sent = [];
  let s = 7; const R = () => { s = (Math.imul(s, 1103515245) + 12345) | 0; return (s >>> 8) / 16777216; };
  const mk = (q) => [q, [0, S.IN_ACCEL, S.IN_ACCEL | S.IN_FIRE, S.IN_BRAKE, S.IN_BACK | S.IN_MINE, S.IN_ACCEL | S.IN_BOOST][R() * 6 | 0], (R() * 255 | 0) - 127];
  // two samples every second tick, as the client sends them
  for (let t = 0; t < 600; t++) { if (t % 2 === 0) for (let k = 0; k < 2; k++) { const x = mk(sent.length + 1); sent.push(x); put(...x); } m.step(); const d = driver(m, 0); used.push([d.ack, d.buttons, d.steer]); }
  check(used.every((u, t) => u[0] === sent[t][0] && u[1] === sent[t][1] && u[2] === sent[t][2]), 'samples are used one a tick, in the order sent', `${used.length} ticks`);
  check(put(sent.length, 0, 0) === false && put(3, 0, 0) === false, 'an old and a repeated number are refused');
  // a flood: a hundred samples at once
  const t0 = m.tick; let ok = 0; for (let k = 0; k < 100; k++) if (put(1000 + k, S.IN_ACCEL, 0)) ok++;
  const acks = []; for (let k = 0; k < QUEUE_MAX + 2; k++) { m.step(); acks.push(driver(m, 0).ack); }
  check(m.tick === t0 + QUEUE_MAX + 2 && acks.slice(0, QUEUE_MAX).every((a, k) => a === 1100 - QUEUE_MAX + k) && driver(m, 0).queued === 0, 'a flood gives no extra ticks: the newest samples wait, the clock goes on by one', `kept ${QUEUE_MAX} of ${ok}`);
}
// ---- a gap in the input: hold, coast, autopilot
{
  const m = createServerMatch(settings), put = m.bind(0); const log = [];
  for (let t = 0; t < S.RACE_COUNT + 30; t++) { put(t + 1, S.IN_ACCEL | S.IN_FIRE | S.IN_BOOST | S.IN_MINE, 55); m.step(); }
  check(driver(m, 0).buttons === (S.IN_ACCEL | S.IN_FIRE | S.IN_BOOST | S.IN_MINE) && auto(m, 0) === 0 && auto(m, 1) === 1, 'the player drives its own car, the unbound slot is on autopilot');
  for (let t = 1; t <= AUTO_TICKS + 120; t++) { m.step(); const d = driver(m, 0); log.push([d.buttons, d.steer, auto(m, 0)]); }
  check(log.slice(0, HOLD_TICKS).every((x) => x[0] === S.IN_ACCEL && x[1] === 55 && x[2] === 0), 'a short gap holds throttle and steering only', `${HOLD_TICKS} ticks`);
  check(log.slice(HOLD_TICKS, AUTO_TICKS - 1).every((x) => x[0] === 0 && x[1] === 0 && x[2] === 0), 'then the car coasts');
  check(log.slice(AUTO_TICKS - 1).every((x) => x[2] === 1 && !(x[0] & (S.IN_FIRE | S.IN_MINE | S.IN_BOOST))) && log.slice(AUTO_TICKS - 1).some((x) => x[0] & S.IN_ACCEL), 'after a second the autopilot drives and spends nothing');
  put(5000, S.IN_BRAKE, -9); m.step();
  check(driver(m, 0).buttons === S.IN_BRAKE && driver(m, 0).steer === -9 && auto(m, 0) === 0, 'the first new sample takes the car back');
}
// ---- one connection a slot
{
  const m = createServerMatch(settings), old = m.bind(0); old(1, S.IN_ACCEL, 0); old(2, S.IN_ACCEL, 0);
  const now = m.bind(0); m.step();
  check(old(3, S.IN_ACCEL, 0) === false && auto(m, 0) === 1 && driver(m, 0).queued === 0, 'a new binding ends the old one and drops its waiting samples');
  check(now(1, S.IN_BRAKE, 3) === true, 'the new binding starts its own numbers'); m.step();
  check(driver(m, 0).buttons === S.IN_BRAKE && auto(m, 0) === 0, 'and drives');
  m.unbind(0); m.step();
  check(now(2, S.IN_ACCEL, 0) === false && auto(m, 0) === 1, 'an unbound slot goes to the autopilot at once');
}
// ---- match against an offline simulation loop: same state, same final events
{
  const set = { track, seed, cars: 8, laps: 2, level: 1, desc: Array.from({ length: 8 }, (_, i) => ({ type: i % 5 })), bots: [0, 0, 1, 1, 1, 1, 1, 1] };
  const m = createServerMatch(set), r = S.raceMake({ ...set, money: false }), btn = new Uint8Array(8), st = new Int8Array(8), k = [0, 0], prev = new Float64Array(r.cars.length);
  const mine = [], theirs = [], kinds = new Set(); let ticks = 0, okState = true;
  r.auto[0] = r.auto[1] = 1;
  while (!m.over && ticks < 60 * 600) {
    const ev = m.step(); for (let i = 0; i < ev.length; i += 3) { theirs.push(m.tick, ev[i], ev[i + 1], ev[i + 2]); kinds.add(ev[i]); }
    for (let i = 0; i < 8; i++) { S.botKeys(r, i, k); btn[i] = k[0]; st[i] = k[1]; }
    prev.set(r.cars); S.raceStep(r, btn, st); S.raceEvents(r, prev, -1, (e, i, v) => { if (e >= S.EV_WRECK) mine.push(r.tick, e, i, v); });
    ticks++; if (ticks % 500 === 0 && !same(m.state(), S.raceSave(r))) okState = false;
  }
  check(okState && same(m.state(), S.raceSave(r)), 'the match and an offline loop with the same drivers hold the same state', `${ticks} ticks`);
  check(same(theirs, mine) && kinds.has(S.EV_FINISH) && kinds.has(S.EV_LAP), 'and give the same final events', `${theirs.length / 4} events`);
  const res = m.result(), fin = res.filter((x) => x.time >= 0);
  check(m.over && res.length === 8 && new Set(res.map((x) => x.slot)).size === 8 && fin.every((x, i) => i === 0 || x.time >= fin[i - 1].time) && res.slice(fin.length).every((x) => x.time < 0) && res.filter((x) => !x.bot).every((x) => x.time >= 0), 'the race ends when both players have finished; the result lists every car once', `${fin.length} finished`);
  const t = m.tick, ev = m.step(); check(m.tick === t && ev.length === 0, 'a finished match does not step');
}
// ---- the race goes on without a standing player
{
  const set = { track, seed, cars: 3, laps: 1, level: 2, bots: [0, 1, 1], items: false }, m = createServerMatch(set), put = m.bind(0);
  let first = -1, n = 0; while (!m.over && n < 60 * 900) { put(++n, S.IN_BRAKE, 0); const ev = m.step(); for (let i = 0; i < ev.length; i += 3) if (ev[i] === S.EV_FINISH && first < 0) first = m.tick; }
  check(first > 0 && m.tick === first + AFTER_FIRST, 'a minute after the first finisher the race is over', `first at ${first}, over at ${m.tick}`);
  const res = m.result(); check(res[res.length - 1].slot === 0 && res[res.length - 1].time < 0 && res[0].time >= 0, 'the standing player is placed last, unfinished');
}
{
  const set = { track, seed, cars: 1, laps: 1, level: 1, bots: [0], items: false }, m = createServerMatch(set), put = m.bind(0);
  let n = 0; while (!m.over && n < S.RACE_COUNT + LAP_LIMIT + 10) { put(++n, S.IN_BRAKE, 0); m.step(); }
  check(m.over && m.tick === S.RACE_COUNT + LAP_LIMIT, 'a race nobody finishes ends at its time limit', `${m.tick} ticks`);
}
console.log(bad ? bad + ' FAILED' : 'match: all passed'); if (bad) process.exit(1);
