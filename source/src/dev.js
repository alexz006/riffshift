// Dev tools for dev.html only, #offscreen: frames are stepped by window.game
window.game = {
  // one frame of `ms` ms, awaited on the GPU
  async step(ms = 1000 / 60) { gameFrame(ms / 1000); await Q.onSubmittedWorkDone(); return frameN; },
  // n frames, no wait
  // run until the player loses grip, report place, nearest oil and mine
  async slip(max, ms = 1000 / 60) { const C = race.cars, T = track.items, M = race.mines; let n = 0, was = C[C_CLUTCH];
    for (; n < max; n++) { gameFrame(ms / 1000); const c = C[C_CLUTCH]; if (c > 0 && was === 0) break; was = c; }
    await Q.onSubmittedWorkDone(); let oil = 1e9, mine = 1e9, mk = -1;
    for (let a = 0; a < T.length; a += ITEM_N) if (T[a] === IT_OIL) oil = min(oil, hypot(T[a + IT_X] - C[C_PX], T[a + IT_X + 1] - C[C_PY]));
    for (let m = 0; m < MINE_MAX; m++) { const q = m * MINE_N; if (M[q + M_T] !== 0) { const dd = hypot(M[q + M_X] - C[C_PX], M[q + M_X + 1] - C[C_PY]); if (dd < mine) { mine = dd; mk = M[q + M_K] + (M[q + M_T] < 0 ? 100 : 0); } } }
    return JSON.stringify({ frames: n, clutch: +C[C_CLUTCH].toFixed(2), oil: +oil.toFixed(1), mine: +mine.toFixed(1), mineKind: mk, life: +C[C_LIFE].toFixed(0), tick: race.tick }); },
  async run(n, ms = 1000 / 60) { for (let i = 0; i < n; i++) gameFrame(ms / 1000); await Q.onSubmittedWorkDone(); return frameN; },
  // start a race, demo: pilot drives
  async race(seed, isDemo, camMode) { await raceNew(seed === undefined ? raceSeed : seed, !!isDemo); if (camMode !== undefined) { optCam = camMode; } body.className = isDemo ? 'm' : 'g'; return track.seed; },
  // one sim step without drawing, returns suspension state
  sim() { simAcc = SIM_DT; const dr = sceneDraw; sceneDraw = () => 0; try { gameFrame(0); } finally { sceneDraw = dr; } return race.tick; },
  susp() { const C = race.cars; return { air: !(C[C_FLAGS] & 1), min: Math.min(C[C_SUSP], C[C_SUSP + 1], C[C_SUSP + 2], C[C_SUSP + 3]) }; },
  // hold keys: IN_* bits, wheel -127..127, null releases
  laps(n) { optLaps = n; },
  item(kind) { const T = track.items; for (let a = 0; a < T.length; a += ITEM_N) if (T[a] === kind) return [T[a + IT_X], T[a + IT_X + 1], T[a + IT_X + 2]]; return null; },
  guns() { return [race.cars[C_GUN], [...race.shots].filter((x, i) => i % SHOT_N === S_T && x > 0).length, [...race.shots].filter((x, i) => i % SHOT_N === S_T && x < 0).length, Array.from({ length: race.n }, (_, i) => +race.cars[i * CAR_N + C_LIFE].toFixed(0))]; }, // charges, shots, ended shots, armour
  keys(bits, wheel) { if (bits === null) { inputKeys = realKeys; return; } inputKeys = (o) => { o[0] = bits; o[1] = wheel || 0; return o; }; },
  // pilot drives the player's car
  // any expression in the game's scope
  js(code) { return eval(code); },
  auto(on) { inputKeys = on ? (o) => pilotKeys(race, 0, o) : realKeys; },
  // keys held now, the bits last sent to the sim and the race step
  held() { return { keys: [...keyDown.keys()].sort().join(' '), bits: keysOut[0], wheel: keysOut[1], tick: race.tick, go: raceGo(race), demo, paused }; },
  // smoke stretches: middle and road direction
  // item places of one kind
  items(kind) { const T = track.items, r = []; for (let a = 0; a < T.length; a += ITEM_N) if (T[a] === kind) r.push([T[a + 1], T[a + 2], T[a + 3]]); return r; },
  roadSmoke() { return gSmoke ? gSmoke.over.map((k) => [track.px[k], track.py[k], track.pz[k], track.mx[k], track.my[k]]) : []; },
  // smoke vent mouths
  vents() { return gWall && gWall.vents ? gWall.vents.map((v) => v.slice(0, 3)) : []; },
  // free camera: eye, target, no args releases
  look(ex, ey, ez, tx, ty, tz, fov) { if (ex === undefined) { camFrame = realCam; return; } camFrame = () => { Object.assign(cam, { ex, ey, ez, tx, ty, tz, fov: fov || 0.8 }); }; },
  state() { const C = race.cars; return { w: W, h: Hh, fmt: FMT, lv: LV, seed: track.seed, tick: race.tick, tiles: track.n, len: +track.len.toFixed(1), x: +C[C_PX].toFixed(2), y: +C[C_PY].toFixed(2), z: +C[C_PZ].toFixed(2), v: +hypot(C[C_VX], C[C_VY], C[C_VZ]).toFixed(2), laps: C[C_LAPS], fin: C[C_FIN] >= 0, tile: C[C_TILE], gear: C[C_GEAR], yaw: +atan2(2 * (C[C_QX] * C[C_QY] + C[C_QW] * C[C_QZ]), 1 - 2 * (C[C_QY] * C[C_QY] + C[C_QZ] * C[C_QZ])).toFixed(3), life: C[C_LIFE], ammo: C[C_AMMO], dead: +C[C_DEAD].toFixed(2), cam: demo ? demoCam : optCam, errors: gpuErrors.slice(0, 8), cls: body.className }; },
  // set damage and armour, lay or trigger a mine, menu view 0..2
  wear(f, r, l, rt, life) { const C = race.cars; C[C_WEAR] = f; C[C_WEAR + 1] = r; C[C_WEAR + 2] = l; C[C_WEAR + 3] = rt; if (life !== undefined) C[C_LIFE] = life; },
  side(l) { const C = race.cars, x = C[C_QX], y = C[C_QY], z = C[C_QZ], w = C[C_QW], a = Math.atan2(2 * (x * y + w * z), 1 - 2 * (y * y + z * z)); C[C_PX] -= Math.sin(a) * l; C[C_PY] += Math.cos(a) * l; },
  bbox() { const d = race.desc[0], m = carBody(d), r = [9, -9, 9, -9, 9, -9]; for (const g of [m, m.rig]) if (g) for (let k = 0; k < g.v.length; k += MV) for (let a = 0; a < 3; a++) { r[a * 2] = Math.min(r[a * 2], g.v[k + a]); r[a * 2 + 1] = Math.max(r[a * 2 + 1], g.v[k + a]); } if (m.belt) for (const p of m.belt.loop) { r[0] = Math.min(r[0], p[0] - 0.03); r[1] = Math.max(r[1], p[0] + 0.03); r[3] = Math.max(r[3], m.belt.y + 0.21); r[2] = -r[3]; } return r.map((x) => +x.toFixed(2)).concat([d.hx, d.hy, d.z0, d.z1, +d.restZ.toFixed(3), d.wy[0], d.tyreW, d.wheelR, d.wx[0], d.wx[2]]); },
  mine() { return mineLay(race, 0); },
  // fire a rocket with side view, hold car i as a wreck
  rocket(side = 3, back = 1.5, up = 1.2, look = 1) { const C = race.cars, d = race.desc[0], g = d.gun; d.gun = { ...g, look, speed: 40, life: 12.5, hurt: 12, turn: 0 }; C[C_GUN] = 5; C[C_GUNT] = 0; shotFire(race, 0); d.gun = g;
    camFrame = () => { const S = race.shots; for (let m = 0; m < SHOT_MAX; m++) { const q = m * SHOT_N; if (!(S[q + S_T] > 0) || S[q + S_KIND] !== 1) continue; const vl = hypot(S[q + S_V], S[q + S_V + 1]) || 1, ux = S[q + S_V] / vl, uy = S[q + S_V + 1] / vl, x = S[q + S_X], y = S[q + S_X + 1], z = S[q + S_X + 2];
        Object.assign(cam, { ex: x - uy * side - ux * back, ey: y + ux * side - uy * back, ez: z + up, tx: x - ux * 2.2, ty: y - uy * 2.2, tz: z, fov: 0.8 }); return; } realCam(); }; },
  wreck(i, age, dist = 11) { const C = race.cars, o = i * CAR_N; camFrame = () => { C[o + C_LIFE] = 0; C[o + C_DEAD] = RACE_RESTORE - age; Object.assign(cam, { ex: C[o + C_PX] + dist * 0.7, ey: C[o + C_PY] - dist * 0.7, ez: C[o + C_PZ] + dist * 0.5, tx: C[o + C_PX], ty: C[o + C_PY], tz: C[o + C_PZ] + 1.6, fov: 0.8 }); }; },
  // planet, circuit jumps, crossings, islands, items
  async planet(p) { optPlanet = p; await raceNew(raceSeed, demo); return track.planet; },
  track() { const t = track, isl = []; for (let i = 0; i < t.n; i++) if (t.isl[i] > 1.9) { isl.push(i); break; } return { n: t.n, jumps: t.jumps, cross: t.cross, isl, items: [...t.items].map((x) => +x.toFixed(2)), w: [...t.w].map((x) => +x.toFixed(1)) }; },
  at(i) { const t = track; i = ((i % t.n) + t.n) % t.n; return [t.px[i], t.py[i], t.pz[i], t.dx[i], t.dy[i]]; },
  put(i, side) { carPlace(race, 0, ((i % track.n) + track.n) % track.n, 0.5, side || 0); prevCars.set(race.cars); },
  jets() { return [race.tick >= RACE_COUNT, race.cars[C_NITRO], +race.cars[C_JET].toFixed(2)]; }, // race on, boost charges, flame
  jet(on) { if (on && !this.jd) { const dr = this.jd = sceneDraw; sceneDraw = (...a) => { a[2][C_JET] = 1.5; return dr(...a); }; } else if (!on && this.jd) { sceneDraw = this.jd; this.jd = 0; } }, // keep the booster lit
  blow() { const C = race.cars, M = race.mines; for (let m = 0; m < MINE_MAX; m++) if (M[m * MINE_N + M_T] > 0) { M[m * MINE_N + M_T] = MINE_ARM; C[C_PX] = M[m * MINE_N + M_X]; C[C_PY] = M[m * MINE_N + M_X + 1]; return true; } return false; },
  // menu car type and colour
  async car(type, paint) { optCar = type; optPaint = paint || 0; await raceNew(raceSeed, demo); return race.desc[0].type; },
  vol() { return JSON.parse(JSON.stringify(optVol)); },
  musicEnd(left) { if (music && music.duration) music.currentTime = music.duration - left; },
  music() { return music ? { src: music.src.split('/').slice(-2).join('/'), paused: music.paused, at: +music.currentTime.toFixed(2), vol: music.volume, muted: music.muted, err: musicErr, list: MUSIC } : { list: MUSIC }; },
  // network race through the stand. o: nick, code (none: a new room), players (ready when that many are seated), auto (the pilot drives)
  async net(url, o = {}) {
    const st = this.netSt = { code: null, phase: '', seats: 0, end: null, err: null, fix: [], ms: [], lead: [], snaps: 0 };
    if (o.auto) inputKeys = (k) => pilotKeys(race, me, k);
    if (!this.netReal) { const real = this.netReal = netSync; netSync = (prev) => { const t0 = performance.now(), ok = real(prev), s = this.netSt; if (ok) { const q = me * CAR_N, W = net.was, C = race.cars; s.snaps++; s.fix.push(hypot(W[q] - C[q], W[q + 1] - C[q + 1], W[q + 2] - C[q + 2])); s.ms.push(performance.now() - t0); s.lead.push(net.p.seq - net.p.ack); } return ok; }; }
    await riderCall('open');
    netPlay(url, o.nick || 'Dev', { hi: () => netSay(o.code ? { t: 'join', code: o.code } : { t: 'create' }), err: (c) => { st.err = c; }, end: (m) => { st.end = m.result; },
      room: (m) => { st.code = m.code; st.phase = m.phase; st.seats = m.seats ? m.seats.length : 0; if (m.phase === 'lobby' && !st.ready && st.seats >= (o.players || 1)) { st.ready = true; netSay({ t: 'ready', on: true }); } } });
  },
  netState() { const s = this.netSt, p = net && net.p, pc = (a, q) => a.length ? +a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, floor(a.length * q))].toFixed(3) : 0, C = race.cars, o = me * CAR_N;
    return JSON.stringify({ code: s.code, phase: s.phase, seats: s.seats, end: s.end, err: s.err, on: !!net, rtc: !!(net && net.dc), slot: me, tick: race.tick, snaps: s.snaps, seq: p ? p.seq : 0, ack: p ? p.ack : 0, depth: p ? p.depth : 0, rtt: net ? round(net.rtt) : -1, frames: frameN, cls: body.className,
      fix50: pc(s.fix, 0.5), fix99: pc(s.fix, 0.99), fixMax: pc(s.fix, 1), ms50: pc(s.ms, 0.5), ms95: pc(s.ms, 0.95), ms99: pc(s.ms, 0.99), lead50: pc(s.lead, 0.5), lead99: pc(s.lead, 0.99), fin: C[o + C_FIN], place: race.place[me], x: +C[o].toFixed(2), y: +C[o + 1].toFixed(2), v: +hypot(C[o + C_VX], C[o + C_VY]).toFixed(1), hash: track ? track.hash : 0 }); },
  hold(on) { if (on) raceHold(); else raceOn(); return [held, paused, race.tick, document.body.className]; },
  belt() { const C = race.cars; return [C[C_ROLL], C[C_ROLL + 1], C[C_AX], +beltAt[0].toFixed(3), +beltAt[1].toFixed(3), kitOf(race.desc[0].type).belt && kitOf(race.desc[0].type).belt.dir, +hypot(C[C_VX], C[C_VY]).toFixed(2)]; },
  variant(v) { CRAWLER_VAR = v; carKit[3] = null; return v; },
  bvar(v) { BRAWLER_VAR = v; carKit[1] = null; return v; },
  view(m) { demoFix = m === undefined ? null : m; },
  orbit(a, p, d) { if (a !== undefined) { orbA = a; orbP = p; orbD = d; } return [orbA, orbP, orbD]; },
  // last frame as base64 (offscreen only)
  async grab() {
    if (!tOff) return '';
    const W = tOff.width, Hh = tOff.height;
    const bpr = (W * 4 + 255) & ~255, b = device.createBuffer({ size: bpr * Hh, usage: BU.COPY_DST | BU.MAP_READ }), e = device.createCommandEncoder();
    e.copyTextureToBuffer({ texture: tOff }, { buffer: b, bytesPerRow: bpr }, [W, Hh]); Q.submit([e.finish()]);
    await b.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(b.getMappedRange()), out = new Uint8Array(W * Hh * 4);
    for (let y = 0; y < Hh; y++) out.set(src.subarray(y * bpr, y * bpr + W * 4), y * W * 4);
    b.unmap(); b.destroy();
    let s = ''; for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode.apply(null, out.subarray(i, i + 0x8000));
    return btoa(s);
  },
};
const realKeys = inputKeys, realCam = camFrame;
$('hp').style.display = 'block'; // the copy-place button is a dev tool

// campaign: end the current race, read the save
game.campFinish = (gaveUp) => { campFinish(!!gaveUp); return JSON.stringify([camp, campMsg]); };
game.campEnd = (place, money) => { if (money !== undefined) { camp.money = money; campSave(); } race.place[0] = place; for (let i = 1; i < race.n; i++) race.place[i] = i <= place ? i - 1 : i; campFinish(false); campShow('res'); return 1; };
game.keysNow = () => { const o = realKeys([0, 0]); return o[0] + ',' + o[1]; }; // current key input
game.picks = () => JSON.stringify({ t: race.tick, money: race.money ? [...race.money] : null, gun: Array.from({ length: race.n }, (x, i) => race.cars[i * CAR_N + C_GUN]), lap: race.cars[C_LAPS] });
// ?ending preview: clips of races the autopilot has just driven.
function endingSample() {
  const clips = new Map(), driver = PILOTS[floor(Math.random() * PILOTS.length)];
  PLANETS.forEach((_, planet) => { if (planet !== 2) clips.set(planet, replaySample(planet, driver)); });
  return replayShow(clips, { driver, paint: optPaint, car: optCar });
}
function replaySample(planet, driver = optDriver) {
  const track = trackMake(901 + planet, planet, planet & 1), cars = raceCars(planet), n = 6, o = [0, 0], B = new Uint8Array(n), T = new Int8Array(n);
  const rivals = [4, 5, 6, 7, 8, 9].filter(id => id !== driver);
  const desc = Array.from({ length: n }, (_, i) => ({ type: cars[(i + planet) % cars.length], driver: i ? rivals[i - 1] : driver }));
  const r = raceMake({ track, cars: n, laps: 1, seed: 77 + planet, level: 1, desc, bots: [0, 1, 1, 1, 1, 1], grid: [5, 0, 1, 2, 3, 4], money: true }), prev = r.cars.slice();
  replayStart(r, { desc, paint: [optPaint, 1, 2, 3, 5, 6] }); r.brakes = new Uint8Array(n);
  let clip = null;
  while (replayRec) { prev.set(r.cars); for (let i = 0; i < n; i++) { botKeys(r, i, o); B[i] = o[0]; T[i] = o[1]; } raceStep(r, B, T); replayTick(prev); if (r.cars[C_FIN] === r.tick) { r.place[0] = planet % 3; replayTake(planet, planet & 1, 0, (c) => { clip = c; }); } }
  return clip;
}
if (QS.has('ending')) endingRun(endingSample()).finally(() => campShow('main'));
// ?fly preview: KhemVII to NHX without touching the campaign save.
if (QS.has('fly')) campaignFlight(0, 4)
  .catch(e => console.warn('Flight preview unavailable', e))
  .finally(() => campShow('main'));
// ?road=N: the road style N on any planet
function devRoadPick() { return QS.get('road'); }
