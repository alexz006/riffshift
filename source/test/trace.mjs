// Driving bench for simulation changes, run by hand, no game changes:
//   node test/trace.mjs self                  the bench checks itself
//   node test/trace.mjs report [out.json]     measure one build (--sim file.mjs, --quick)
//   node test/trace.mjs compare A.mjs B.mjs   same recorded inputs on both builds, then free runs (--quick)
//   node test/trace.mjs gaps [work|reserve]   every car over every hole jump (--sim file.mjs, --planet 4)
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'server', 'sim.mjs'), DEG = 180 / Math.PI;
const args = process.argv.slice(2), flag = (name) => { const i = args.indexOf(name); return i < 0 ? undefined : args.splice(i, 2)[1]; };
const simFile = flag('--sim') || HERE, onePlanet = flag('--planet'), quick = args.includes('--quick') && !!args.splice(args.indexOf('--quick'), 1);
const load = (file) => import(pathToFileURL(path.resolve(file)).href);
// The reserve is for the final check only, never for tuning.
export const WORK = [555555, 20261207, 977, 31337, 4242, 11, 222, 3333, 44444, ...Array.from({ length: 31 }, (_, i) => 1000 + (i + 1) * 7919)];
export const RESERVE = Array.from({ length: 40 }, (_, i) => 5000011 + i * 104729);
const round = (x, n = 2) => +x.toFixed(n), sum = (a) => a.reduce((x, y) => x + y, 0);
const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? round((s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2) : null; };
const nameOf = (S, type) => S.CAR_TYPES[type].name;

// ---- one car on an endless flat sheet
const SHEET = { n: 1, quad: [-9000, 9000, 0, -9000, -9000, 0, 9000, -9000, 0, 9000, 9000, 0], px: [-9000], py: [0], dx: [1], dy: [0], dl: [18000], nrm: [0, 0, 1, 0, 0, 1], gap: [0], under: [0] };
const yaw = (S, C) => Math.atan2(2 * (C[S.C_QX] * C[S.C_QY] + C[S.C_QW] * C[S.C_QZ]), 1 - 2 * (C[S.C_QY] ** 2 + C[S.C_QZ] ** 2));
const speed = (S, C, o = 0) => Math.hypot(C[o + S.C_VX], C[o + S.C_VY], C[o + S.C_VZ]);
const slide = (S, C) => { const a = yaw(S, C), c = Math.cos(a), s = Math.sin(a); return Math.atan2(c * C[S.C_VY] - s * C[S.C_VX], c * C[S.C_VX] + s * C[S.C_VY]) * DEG; };
function sheetCar(S, type, v, lift = 0, roll = 0, pitch = 0) {
  const d = S.carDesc({ type }), C = new Float64Array(S.CAR_N), race = { n: 1, cars: C, desc: [d], track: SHEET };
  S.carSetEuler(C, 0, roll / DEG, pitch / DEG, 0);
  C[S.C_PZ] = d.restZ + lift; C[S.C_HINT] = -1; C[S.C_VX] = v; C[S.C_GEAR] = v > 0 ? 3 : -1; C[S.C_FLAGS] = lift ? 0 : 3;
  for (let w = 0; w < 4; w++) { C[S.C_AX + w] = v / d.driveR; C[S.C_SUSP + w] = lift ? d.travel : d.restZ + d.wz - d.wheelR; }
  return { race, C, d };
}
function sheetReport(S, type) {
  const out = {}, G = S.IN_ACCEL;
  { const { race, C } = sheetCar(S, type, 0); let t = 0; for (; t < 1200 && C[S.C_VX] < 40; t++) { S.carStep(race, 0, G, 0); if (!out.to20 && C[S.C_VX] >= 20) out.to20 = round((t + 1) / 60); } out.to40 = C[S.C_VX] >= 40 ? round(t / 60) : null;
    for (; t < 1800; t++) S.carStep(race, 0, G, 0); out.top = round(C[S.C_VX]); }
  { const { race, C } = sheetCar(S, type, 40); let t = 0; for (; t < 900 && C[S.C_VX] > 0.5; t++) S.carStep(race, 0, S.IN_BACK, 0); out.brakeM = round(C[S.C_PX]); }
  out.turn = [15, 30, 45].flatMap((v) => [32, 64, 127].map((steer) => {
    const { race, C } = sheetCar(S, type, v); let most = 0, a0 = 0, t = 0; for (; t < 120; t++) { if (t === 90) a0 = Math.atan2(C[S.C_VY], C[S.C_VX]); S.carStep(race, 0, G, steer); most = Math.max(most, Math.abs(slide(S, C))); }
    let turned = Math.atan2(C[S.C_VY], C[S.C_VX]) - a0; turned = Math.atan2(Math.sin(turned), Math.cos(turned));
    const end = speed(S, C), radius = Math.abs(turned) > 1e-3 ? end / 2 / Math.abs(turned) : null; for (t = 0; t < 300 && Math.abs(slide(S, C)) > 2; t++) S.carStep(race, 0, G, 0);
    return { v, steer, lost: round(v - end), radius: radius && round(radius, 1), slide: round(most, 1), release: round(t / 60) }; }));
  // lost grip by oil and by a mine, both ways
  out.spin = [[S.OIL_TURNS ?? 1, S.OIL_TIME ?? 1.2], [S.MINE_SPIN ?? 3, 0.38]].flatMap(([spin, time]) => [1, -1].map((side) => {
    const { race, C } = sheetCar(S, type, 30); S.carClutch(race, 0, spin * side, time); let last = 0; for (let t = 0; t < 300; t++) { S.carStep(race, 0, G, 0); if (C[S.C_CLUTCH] > 0 || Math.abs(slide(S, C)) > 2) last = t + 1; }
    return { spin: spin * side, turned: round(yaw(S, C) * DEG, 1), back: round(last / 60) }; }));
  // landings: height, speed, roll, pitch
  out.land = [[1, 0, 0, 0], [2, 0, 0, 0], [4, 0, 0, 0], [2, 25, 0, 0], [2, 40, 0, 0], [2, 50, 0, 0], [2, 40, 15, 0], [2, 40, -15, 0], [2, 40, 0, 15], [2, 40, 0, -15]].map(([lift, v, roll, pitch]) => {
    const { race, C, d } = sheetCar(S, type, v, lift, roll, pitch); let touch = -1, up = 0, bounce = 0, hops = 0, down = true, rising = false, floor = 0, settle = 0, over = 0, wander = 0;
    for (let t = 0; t < 360; t++) { S.carStep(race, 0, v ? G : 0, 0); const on = !!(C[S.C_FLAGS] & 1); if (on && touch < 0) touch = t; if (touch < 0) continue;
      rising ||= C[S.C_VZ] > 0; if (rising) bounce = Math.max(bounce, C[S.C_PZ] - d.restZ); if (!on) { up++; if (down) hops++; } down = on; if (C[S.C_FLAGS] & 4) floor++; if (Math.abs(C[S.C_VZ]) > 0.05) settle = t - touch;
      for (let w = 0; w < 4; w++) over = Math.max(over, -C[S.C_SUSP + w]); if (t - touch === 60) wander = Math.atan2(C[S.C_VY], Math.max(C[S.C_VX], 1e-9)) * DEG; }
    return { lift, v, roll, pitch, bounce: round(bounce, 3), hops, air: round(up / 60), settle: round(settle / 60), over: round(over, 3), floor, wander: v ? round(wander, 1) : 0 }; });
  return out;
}

// ---- walls, from both sides
function wallReport(S, type) {
  const track = S.trackMake(20261207), base = Math.atan2(track.dy[0], track.dx[0]), rows = [];
  for (const angle of [10, 30, 60, 85]) for (const v of [20, 40]) for (const side of [1, -1]) for (const away of [false, true]) {
    const race = S.raceMake({ track, cars: 1, desc: [{ type }], items: false }), C = race.cars, d = race.desc[0], a = base + side * angle / DEG;
    S.carPlace(race, 0, 0, .5, side * (track.w[0] - 3.5)); S.carSetEuler(C, 0, 0, 0, a); C[S.C_VX] = Math.cos(a) * v; C[S.C_VY] = Math.sin(a) * v; C[S.C_GEAR] = 3; for (let w = 0; w < 4; w++) C[S.C_AX + w] = v / d.driveR;
    const life = C[S.C_LIFE], r = { angle, v, side, away, steps: 0, touches: 0 }; let hit = -1, was = 0;
    for (let t = 0; t < 180; t++) {
      const k = Math.max(0, C[S.C_HINT]); let rel = yaw(S, C) - Math.atan2(track.dy[k], track.dx[k]); rel = Math.atan2(Math.sin(rel), Math.cos(rel)) * side;
      const steer = away && hit >= 0 && t >= hit + 15 ? Math.max(-127, Math.min(127, Math.round(-rel * 200))) * side : 0;
      S.carStep(race, 0, S.IN_ACCEL, steer); S.raceProgress(race, 0);
      const wall = C[S.C_FLAGS] & 8, along = C[S.C_VX] * track.dx[k] + C[S.C_VY] * track.dy[k], off = -side * (C[S.C_VY] * track.dx[k] - C[S.C_VX] * track.dy[k]);
      if (wall) { r.steps++; if (!was) r.touches++; if (hit < 0) { hit = t; r.along0 = round(along); r.off0 = round(off); } } was = wall;
      if (hit >= 0 && t === hit + 30) { r.along = round(along); r.off = round(off); r.course = round(rel * DEG, 1); }
      if (hit >= 0 && r.free === undefined && t > hit + 15 && along > 10) r.free = round((t - hit) / 60);
    }
    r.free ??= null; r.hurt = round(life - C[S.C_LIFE]); rows.push(r);
  }
  return rows;
}

// ---- two cars, the contact alone: momentum, energy, slot order, no contact at different heights
function pairReport(S) {
  let hits = 0, momentum = 0, energy = 0, swap = 0, apart = 0; const N = S.CAR_N, track = S.trackMake(20261207);
  for (let a = 0; a < S.CAR_TYPES.length; a++) for (let b = 0; b < S.CAR_TYPES.length; b++) for (const [dx, dy, va, vb, dz] of [[3.8, .3, [30, 0], [10, 0], 0], [3.8, .5, [25, 0], [-25, 0], 0], [.4, 1.9, [20, 5], [20, -5], 0], [1.4, 1.9, [30, 3], [20, -3], 0], [.4, 1.9, [20, 5], [20, -5], 3]]) {
    const go = (turned) => { const types = turned ? [b, a] : [a, b], race = S.raceMake({ track, cars: 2, desc: types.map((type) => ({ type })), items: false }), C = race.cars, A = turned ? N : 0, B = turned ? 0 : N, da = race.desc[turned ? 1 : 0], db = race.desc[turned ? 0 : 1];
      for (const o of [A, B]) { C.fill(0, o, o + 13); C[o + S.C_QW] = 1; } C[B] = dx; C[B + 1] = dy; C[B + 2] = dz; [C[A + S.C_VX], C[A + S.C_VY]] = va; [C[B + S.C_VX], C[B + S.C_VY]] = vb;
      const state = () => { const v = [S.C_VX, S.C_VY, S.C_WZ].flatMap((k) => [C[A + k], C[B + k]]); return { v, p: [da.mass * v[0] + db.mass * v[1], da.mass * v[2] + db.mass * v[3]], e: da.mass * (v[0] ** 2 + v[2] ** 2) + db.mass * (v[1] ** 2 + v[3] ** 2) + v[4] ** 2 / da.ii[2] + v[5] ** 2 / db.ii[2] }; };
      const was = state(); S.carsHit(race); return { was, now: state(), hit: C[A + S.C_HIT] > 0, scale: (da.mass + db.mass) * 30 }; };
    const x = go(false), y = go(true); if (dz) { if (x.hit) apart++; continue; } if (!x.hit) continue; hits++;
    momentum = Math.max(momentum, Math.hypot(x.now.p[0] - x.was.p[0], x.now.p[1] - x.was.p[1]) / x.scale); energy = Math.max(energy, x.now.e / x.was.e); swap = Math.max(swap, ...x.now.v.map((v, i) => Math.abs(v - y.now.v[i])));
  }
  return { hits, ok: momentum < 1e-12 && energy < 1 + 1e-12 && swap < 1e-9 && !apart, hitsAtHeight: apart };
}

// ---- races
const grid = (n) => Array.from({ length: n }, (_, i) => i);
const botRace = (S, planet, seed, shift, level = 1, n = 6, laps = 2) => S.raceMake({ track: S.trackMake(seed, planet), cars: n, laps, seed, level, money: false, desc: grid(n).map((i) => ({ type: (i + seed + shift) % S.CAR_TYPES.length })), bots: grid(n).map(() => 1), grid: grid(n) });
// Drives the bots and counts events, not frames.
function driveBots(S, race, limit = 18000) {
  const n = race.n, C = race.cars, btn = new Uint8Array(n), steer = new Int8Array(n), keys = [0, 0], r = { touches: 0, knocks: 0, resets: 0, falls: 0, reverses: 0, slow: 0, slowSteps: 0, repeat: 0 };
  const wall = [], knock = [], back = [], run = new Array(n).fill(0), fell = new Array(n).fill(-1); race.onFall = (i) => { r.falls++; const at = C[i * S.CAR_N + S.C_LAST]; if (at === fell[i]) r.repeat++; fell[i] = at; };
  let t = 0; for (; t < limit; t++) {
    for (let i = 0; i < n; i++) { S.botKeys(race, i, keys); btn[i] = keys[0]; steer[i] = keys[1]; if (keys[0] & S.IN_RESET && !C[i * S.CAR_N + S.C_DEAD]) r.resets++; const b = race.ai[i * S.AI_N + S.AI_BMOVE]; if (b && !back[i]) r.reverses++; back[i] = b; }
    S.raceStep(race, btn, steer); let all = true;
    for (let i = 0; i < n; i++) { const o = i * S.CAR_N, w = C[o + S.C_FLAGS] & 8, k = C[o + S.C_HIT] > 3; if (w && !wall[i]) r.touches++; if (k && !knock[i]) r.knocks++; wall[i] = w; knock[i] = k;
      const going = C[o + S.C_FIN] < 0, crawl = going && t > S.RACE_COUNT + 120 && !(C[o + S.C_DEAD] > 0) && speed(S, C, o) < 4; if (going) all = false;
      if (crawl) run[i]++; else { if (run[i] >= 90) { r.slow++; r.slowSteps += run[i]; } run[i] = 0; } }
    if (all) break;
  }
  const fin = grid(n).map((i) => C[i * S.CAR_N + S.C_FIN]); return { ...r, out: fin.filter((f) => f < 0).length, time: round(sum(fin.filter((f) => f >= 0)) / 60) };
}
// A lone car over whole laps: time without any fall, wall touches, landings.
function soloLap(S, type, planet, seed, bot) {
  const race = S.raceMake({ track: S.trackMake(seed, planet), cars: 1, laps: 2, seed, level: 1, items: false, bots: [bot], desc: [{ type }], money: false }), C = race.cars, keys = [0, 0], r = { falls: 0, touches: 0, flights: 0, hops: 0 }; let air = 0, land = -99, wall = 0; race.onFall = () => r.falls++;
  for (let t = 0; t < 18000 && C[S.C_FIN] < 0 && r.falls < 6; t++) { S.pilotKeys(race, 0, keys, !!bot); S.raceStep(race, [keys[0]], [keys[1]]); const f = C[S.C_FLAGS]; if (f & 8 && !wall) r.touches++; wall = f & 8; if (!S.raceGo(race) || C[S.C_DEAD] > 0) { air = 0; continue; }
    if (!(f & 1)) air++; else { if (air >= 3) { if (t - air - land < 30) r.hops++; if (air >= 9) r.flights++; land = t; } air = 0; } }
  return { ...r, time: C[S.C_FIN] >= 0 ? round(C[S.C_FIN] / 60) : null };
}
function raceReport(S) {
  const seeds = quick ? [20261207] : [20261207, 977, 31337], planets = S.PLANETS.map((_, p) => p), out = { solo: {}, bots: [] };
  for (const bot of [0, 1]) S.CAR_TYPES.forEach((_, type) => { const laps = planets.flatMap((p) => seeds.map((seed) => soloLap(S, type, p, seed, bot))), clean = laps.filter((l) => l.time !== null && !l.falls);
    out.solo[(bot ? 'bot ' : 'pilot ') + nameOf(S, type)] = { median: median(clean.map((l) => l.time)), clean: clean.length, of: laps.length, falls: sum(laps.map((l) => l.falls)), touches: sum(laps.map((l) => l.touches)), flights: sum(laps.map((l) => l.flights)), hops: sum(laps.map((l) => l.hops)) }; });
  for (const p of planets) { const rows = seeds.flatMap((seed) => [0, 5].map((shift) => driveBots(S, botRace(S, p, seed, shift)))), row = { planet: S.PLANETS[p].name }; for (const k in rows[0]) row[k] = round(sum(rows.map((r) => r[k]))); out.bots.push(row); }
  return out;
}

// ---- hole jumps: from the return point and after a real fall
const bare = (track) => track.jumps.filter((j) => j[0] === 3);
function gapRuns(track) { // [return tile, tile safely past the last hole]
  const n = track.n, runs = new Map(); for (const [, at] of bare(track)) { const hole = grid(track.hole + 12).map((k) => (at + k) % n).find((i) => track.gap[i] & 4); runs.set(track.back[hole], [track.back[hole], hole, at]); }
  return [...runs.values()].map(([from, hole, at]) => { const last = bare(track).map((j) => j[1]).filter((a) => track.back[(a + hole - at + n) % n] === from).sort((a, b) => (a - from + n) % n - (b - from + n) % n).at(-1); return { from, hole, far: (last - from + n) % n + track.hole + 9 }; });
}
function gapTry(S, track, run, type, mode, fallen) {
  const bot = mode.startsWith('bot'), n = track.n, race = S.raceMake({ track, seed: 1, cars: 1, laps: 9, items: false, money: false, level: bot ? +mode[3] : 1, bots: [bot ? 1 : 0], desc: [{ type }] }), C = race.cars, keys = [0, 0], r = { ok: false, touches: 0, hole: 0, lifted: 0 };
  S.carPlace(race, 0, run.from, 0, 0); race.tick = S.RACE_COUNT + 1; let falls = 0, wall = 0; race.onFall = () => falls++;
  // Crawl into the hole first, the race itself returns the car.
  if (fallen) { for (let t = 0; t < 3000 && !falls; t++) { S.pilotKeys(race, 0, keys); S.raceStep(race, [Math.hypot(C[S.C_VX], C[S.C_VY]) > 12 ? 0 : S.IN_ACCEL], [keys[1]]); } for (let t = 0; t < 120 && C[S.C_DEAD] > 0; t++) S.raceStep(race, [0], [0]); if (!falls) return { ...r, hole: -1 }; falls = 0; }
  for (let t = 0; t < 1500 && !falls; t++) {
    S.pilotKeys(race, 0, keys, bot); const on = C[S.C_FLAGS] & 1, pos = (C[S.C_HINT] - run.from + n) % n; if (mode === 'gas') keys[0] = S.IN_ACCEL; else if (on && pos < (run.hole - run.from + n) % n && !(keys[0] & S.IN_ACCEL)) r.lifted++;
    S.raceStep(race, [keys[0] & (S.IN_ACCEL | S.IN_BACK)], [keys[1]]); const f = C[S.C_FLAGS], h = (C[S.C_HINT] - run.from + n) % n; if (f & 8 && !wall) r.touches++; wall = f & 8;
    if (h > run.far && h < n / 2 && f & 1) r.ok = true; if (r.ok && h > run.far + S.JUMP_LAND + 12) break;
  }
  if (falls) r.ok = false; return r;
}
function gapReport(S, seeds, planets = [2, 3, 4, 5]) {
  const MODES = ['bot0', 'bot1', 'bot2', 'pilot', 'gas'], out = {};
  for (const p of planets) { const row = out[S.PLANETS[p].name] = { maps: 0, fails: {}, touches: 0, lifted: 0, botOnly: [], gas: [], notFallen: 0 }, seen = new Set();
    for (const seed of seeds) for (const division of [0, 1]) { const track = S.trackMake(seed, p, division), key = S.trackHash([track.px, track.py, track.pz, track.gap, track.back, track.w]); if (seen.has(key) || !bare(track).length) continue; seen.add(key); row.maps++;
      for (const run of gapRuns(track)) for (let type = 0; type < S.CAR_TYPES.length; type++) if (S.carOn(type, p)) for (const fallen of [false, true]) { const got = {};
        for (const mode of MODES) { const r = got[mode] = gapTry(S, track, run, type, mode, fallen); if (r.hole < 0) row.notFallen++; row.touches += r.touches; row.lifted += r.lifted; if (!r.ok) { const k = mode + ' ' + nameOf(S, type); row.fails[k] = (row.fails[k] || 0) + 1; } }
        const id = `${seed}/${division} ${nameOf(S, type)}${fallen ? ' after a fall' : ''}`; if (!got.gas.ok) row.gas.push(id); else if (MODES.some((m) => !got[m].ok)) row.botOnly.push(id + ' ' + MODES.filter((m) => !got[m].ok).join()); } } }
  return out;
}

// ---- two builds in step on the inputs recorded from the first
function field(S, race, at) { // the byte of a saved race by name
  at -= S.STATE_HEAD; if (at < 0) return { part: 'tick' };
  for (const part of S.STATE_PARTS) { const a = race[part]; if (!a) continue; if (at >= a.byteLength) { at -= a.byteLength; continue; } const i = Math.floor(at / a.BYTES_PER_ELEMENT), per = part === 'cars' ? S.CAR_N : part === 'ai' ? S.AI_N : 1, slot = i % per, head = part === 'cars' ? 'C_' : 'AI_';
    if (per === 1) return { part, index: i }; const names = Object.keys(S).filter((k) => k.startsWith(head) && S[k] <= slot).sort((x, y) => S[y] - S[x]); return { part, car: Math.floor(i / per), name: names[0] + (S[names[0]] < slot ? '+' + (slot - S[names[0]]) : '') }; }
}
function lockstep(A, B, planet, seed, shift, limit = 18000) {
  const a = botRace(A, planet, seed, shift), b = botRace(B, planet, seed, shift), n = a.n, keys = [0, 0], btn = new Uint8Array(n), steer = new Int8Array(n);
  if (A.trackHash(a.track) !== B.trackHash(b.track)) return { track: 'differs' };
  let sa, sb, t = 0; for (; t < limit; t++) {
    // Run the driver in both builds, drive both with the first one's keys.
    let think = null; for (let i = 0; i < n; i++) { B.botKeys(b, i, keys); const k = keys.slice(); A.botKeys(a, i, keys); btn[i] = keys[0]; steer[i] = keys[1]; if (!think && (k[0] !== keys[0] || k[1] !== keys[1])) think = { tick: a.tick + 1, car: i, keys: keys.slice(), other: k }; }
    if (think) return { drivers: think };
    A.raceStep(a, btn, steer); B.raceStep(b, btn, steer); sa = A.raceSave(a, sa); sb = B.raceSave(b, sb);
    if (Buffer.compare(sa, sb)) { let i = 0; while (sa[i] === sb[i]) i++; return { state: { tick: a.tick, ...field(A, a, i) } }; }
    if (grid(n).every((i) => a.cars[i * A.CAR_N + A.C_FIN] >= 0)) break;
  }
  return null;
}
// The physics alone: the first build's keys are replayed, the second one's driver is not asked.
function replay(A, B, planet, seed, shift, limit = 18000) {
  const a = botRace(A, planet, seed, shift), b = botRace(B, planet, seed, shift), n = a.n, keys = [0, 0], btn = new Uint8Array(n), steer = new Int8Array(n), N = A.CAR_N; if (A.trackHash(a.track) !== B.trackHash(b.track)) return { track: 'differs' };
  for (let t = 0; t < limit; t++) { for (let i = 0; i < n; i++) { A.botKeys(a, i, keys); btn[i] = keys[0]; steer[i] = keys[1]; } A.raceStep(a, btn, steer); B.raceStep(b, btn, steer);
    for (let i = 0; i < n * N; i++) if (a.cars[i] !== b.cars[i]) return { state: { tick: a.tick, ...field(A, a, A.STATE_HEAD + i * 8) } };
    if (grid(n).every((i) => a.cars[i * N + A.C_FIN] >= 0)) break; }
  return null;
}
const changes = (a, b, at = '') => a && b && typeof a === 'object' && typeof b === 'object' ? [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => changes(a[k], b[k], at ? at + '.' + k : k)) : a === b ? [] : [`${at}: ${a} -> ${b}`];
const report = (S) => ({ node: process.version, sim: S.SIM_HASH, quick, cars: Object.fromEntries(S.CAR_TYPES.map((c, type) => [c.name, { sheet: sheetReport(S, type), wall: wallReport(S, type) }])), pairs: pairReport(S), races: raceReport(S) });

async function self() {
  let bad = 0; const check = (ok, name, note = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (note ? '  ' + note : '')); if (!ok) bad++; };
  const S = await load(simFile), dir = mkdtempSync(path.join(tmpdir(), 'trace-'));
  try {
    const text = readFileSync(simFile, 'utf8'), at = "  carsHit(race);", copy = async (name, body) => { const f = path.join(dir, name); writeFileSync(f, body); return load(f); };
    check(text.split(at).length === 2, 'the place for the test change is found');
    const same = await copy('same.mjs', text), off = await copy('off.mjs', text.replace(at, at + " if (race.tick === 900) race.cars[2 * CAR_N + C_VX] += 1e-9;"));
    for (const planet of [0, 4]) check(lockstep(S, same, planet, 977, 0) === null && replay(S, same, planet, 977, 0) === null, 'one build repeats itself exactly, planet ' + planet);
    for (const [name, f] of [['lockstep', lockstep], ['replay', replay]]) { const d = f(S, off, 4, 977, 0)?.state; check(d?.tick === 900 && d.part === 'cars' && d.car === 2 && d.name === 'C_VX', name + ' names the step, car and field of a small change', JSON.stringify(d)); }
    for (const planet of [0, 2, 4, 5]) { // continue from the middle in another race object
      const a = botRace(S, planet, 977, 5), b = botRace(S, planet, 977, 5), keys = [0, 0], step = (r) => { const k = grid(r.n).map((i) => { S.botKeys(r, i, keys); return keys.slice(); }); S.raceStep(r, k.map((x) => x[0]), k.map((x) => x[1])); };
      for (let t = 0; t < 1500; t++) step(a); check(S.raceLoad(b, S.raceSave(a)), 'a saved race loads, planet ' + planet); let first = -1; for (let t = 0; t < 1500 && first < 0; t++) { step(a); step(b); if (Buffer.compare(S.raceSave(a), S.raceSave(b))) first = a.tick; } check(first < 0, 'and goes on the same', first < 0 ? '' : 'differs at ' + first); }
    const pairs = pairReport(S); check(pairs.ok && pairs.hits > 300, 'car contacts keep momentum and do not depend on the slots', JSON.stringify(pairs));
    check(!WORK.some((s) => RESERVE.includes(s)) && new Set(WORK).size === 40 && new Set(RESERVE).size === 40, 'work and reserve seeds are 40 each and apart');
    const run = S.trackMake(20261207, 2), slow = gapRuns(run)[0]; check(slow && run.gap[slow.hole] & 4 && slow.from !== slow.hole, 'a hole and its return point are found');
    if (slow) { const weak = S.CAR_TYPES[0].d, was = weak.maxTorque; weak.maxTorque = 300; const lost = gapTry(S, run, slow, 0, 'gas', false); if (was === undefined) delete weak.maxTorque; else weak.maxTorque = was; const full = gapTry(S, run, slow, 0, 'gas', true); check(!lost.ok && full.ok, 'a weak car falls, a stock one gets over after a fall'); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
  console.log(bad ? bad + ' FAIL' : 'all ok'); process.exitCode = bad ? 1 : 0;
}

const [what, first, second] = args;
if (what === 'self') await self();
else if (what === 'report') { const r = report(await load(simFile)); if (first) writeFileSync(first, JSON.stringify(r, null, 1)); else console.log(JSON.stringify(r.races, null, 1)); console.log('sim', r.sim, 'node', r.node, first ? '-> ' + first : ''); }
else if (what === 'compare' && second) {
  const A = await load(first), B = await load(second); console.log(`A ${A.SIM_HASH}  B ${B.SIM_HASH}  node ${process.version}${A.SIM_HASH === B.SIM_HASH ? '  SAME HASH' : ''}`);
  for (let p = 0; p < A.PLANETS.length; p++) for (const seed of quick ? [977] : [977, 31337]) { const x = replay(A, B, p, seed, 0), y = lockstep(A, B, p, seed, 0); console.log(`${A.PLANETS[p].name} ${seed}: same keys ${x ? JSON.stringify(x) : 'equal'} | own drivers ${y ? JSON.stringify(y) : 'equal'}`); }
  const diff = changes(report(A), report(B)).filter((l) => !l.startsWith('sim:')); console.log(diff.length ? diff.join('\n') : 'reports equal');
} else if (what === 'gaps') { const S = await load(simFile); console.log('sim', S.SIM_HASH, first || 'work'); for (const [name, r] of Object.entries(gapReport(S, first === 'reserve' ? RESERVE : WORK, onePlanet === undefined ? undefined : [+onePlanet]))) console.log(name, JSON.stringify(r, null, 1)); }
else { console.log('node test/trace.mjs self | report [out.json] | compare A.mjs B.mjs | gaps [work|reserve]   (--sim file, --quick, --planet n)'); process.exitCode = what ? 1 : 0; }
