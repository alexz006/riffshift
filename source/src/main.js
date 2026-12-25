// Game: menu, race loop, camera

// ---- current race, `demo`: pilot drives behind the menu
let optPlanet = clamp((QS.has('planet') ? +QS.get('planet') : +kept('scrapPlanet', 0)) | 0, 0, PLANETS.length - 1);
let track = null, race = null, prevCars = null, drawCars = null, demo = true, paused = false, held = false, raceSeed = optSeed; // held: race paused with Esc
const keysOut = [0, 0, 255], botOut = [0, 0], btnA = new Uint8Array(8), steerA = new Int8Array(8), levelA = new Uint8Array(8).fill(255);
// circuit cache shared by menu maps and race
const tracks = new Map();
const tkey = (seed, division = 1, profile = trackOffsets) =>
  [optPlanet, division, seed, profile.len, profile.wid].join(':');
function trackOf(seed, division = 1, profile = trackOffsets) {
  const key = tkey(seed, division, profile);
  if (!tracks.has(key)) {
    tracks.set(key, trackMake(seed, optPlanet, division, profile));
    if (tracks.size > 12) tracks.delete(tracks.keys().next().value);
  }
  return tracks.get(key);
}
// swap a car the planet lacks for its last one
let optCar = localCar(QS.has('car') ? +QS.get('car') : +kept('scrapCar', 0));
const carFit = () => { optCar = fitPlanetCar(optCar, optPlanet); keep('scrapCar', optCar); };
if (!QS.has('car')) carFit();
// Copy the player's position (track, cars, road place) to the clipboard
function placeCopy() {
  if (!race) return; const C = race.cars, q = me * CAR_N, t = C[q + C_TILE] >= 0 ? C[q + C_TILE] : C[q + C_HINT], r = (v) => +v.toFixed(2);
  const o = { seed: track.seed, planet: optPlanet, car: race.desc[me].type ?? optCar, me, bots: race.bot.reduce((a, b) => a + b, 0), laps: race.laps, lap: C[q + C_LAPS], tick: race.tick, x: r(C[q + C_PX]), y: r(C[q + C_PY]), z: r(C[q + C_PZ]),
    yaw: r(2 * atan2(C[q + C_QZ], C[q + C_QW])), v: r(hypot(C[q + C_VX], C[q + C_VY])), tile: t, side: t >= 0 ? r(trackSide(track, t, C[q + C_PX], C[q + C_PY])) : null, grip: r(C[q + C_CLUTCH]), armour: r(C[q + C_LIFE]) };
  if (track.tuning) o.tuning = track.tuning;
  const text = JSON.stringify(o), b = $('hp'), done = (ok) => { b.textContent = ok ? 'Copied' : 'Not copied'; setTimeout(() => { b.textContent = 'Copy place'; }, 1200); };
  const old = () => { const a = document.createElement('textarea'); a.value = text; a.style.position = 'fixed'; a.style.opacity = '0'; document.body.appendChild(a); a.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e) {} a.remove(); done(ok); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => done(true), old); else old();
}
$('hp').addEventListener('click', (e) => { placeCopy(); e.currentTarget.blur(); });
addEventListener('keydown', (e) => { if (e.code === 'KeyC' && (e.ctrlKey || e.metaKey) && !e.repeat && !demo && body.classList.contains('g')) { e.preventDefault(); placeCopy(); } });
let raceBusy = 0;
async function raceNew(seed, isDemo) { raceBusy++; try { return await raceBuild(seed, isDemo); } finally { raceBusy--; } }
async function raceBuild(seed, isDemo) {
  stopCombatTails();
  me = 0; $('fa').textContent = 'Race again';
  // show a "building" window before making a new planet or circuit
  const sr = campOn ? camp.ps[camp.planet] : -1, make = !track || skyRound !== -1 || track !== tracks.get(tkey(seed, sr < 0 ? 1 : sr)), ld = $('ld'), shown = make && !body.classList.contains('l');
  if (shown) { ld.className = 'on'; await new Promise((ok) => { const t = setTimeout(ok, 150); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); ok(); })); }); }
  skyRound = -1;
  try { if (make) { track = trackOf(seed, sr < 0 ? 1 : sr); sceneTrack(track); } } finally { if (shown) ld.className = ''; }
  const cr = campOn && !isDemo ? campRace() : null; // campaign race: its own cars, parts, charges
  const nb = cr ? 0 : clamp(optBots, 0, 7), desc = [{ type: optCar, driver: optDriver }], bots = [0], grid = [nb], paint = [optPaint];
  if (nb) desc.push(...singleRivals(optPlanet, nb, optDriver, seed, isDemo ? seed : Math.random() * 2 ** 31));
  for (let k = 1; k <= nb; k++) { bots.push(1); grid.push(k - 1); paint.push((optPaint + k) % PAINTS.length); }
  race = cr ? raceMake({ track, cars: cr.desc.length, laps: CAMP_LAPS, seed, desc: cr.desc, bots: cr.bots, grid: cr.grid, level: cr.level, money: true }) : raceMake({ track, cars: nb + 1, laps: isDemo ? 99 : optLaps, seed, desc, bots, grid, level: optLevel, money: false }); race.brakes = new Float32Array(race.n); race.paint = new Uint8Array(cr ? cr.paint : paint);
  if (!isDemo) applyLocalBotTuning(race, cr ? camp.planet : -1);
  prevCars = race.cars.slice(); drawCars = race.cars.slice(); demo = isDemo; raceSeed = seed; camSnap = true; simAcc = 0; lastLamp = -1; held = false; heldMark();
  voiceNew(isDemo ? null : race);
  if (!isDemo) watchPads(race);
  replayStart(race, cr);
  body.classList.remove('f');
}

// ---- camera: isometric, chase or drone
const cam = { ex: 0, ey: 0, ez: 50, tx: 0, ty: 0, tz: 0, fov: 0.5 };
const camNow = { ...camSet }; let camRoll = 0;
let camSnap = true, camYaw = 0, camLx = 0, camLy = 0, camZoom = 0.5, demoCam = -1, demoFix = null, orbA = 2.5, orbP = 0.3, orbD = 9, orbOff = 0.2, camWas = -2; // menu orbit view: mouse turns, wheel zooms
const carLift = new Float32Array(16); // per-car draw lift
let finT = 0, finShot = -1, finCar = 0; const FIN_FLY = 2.5, FIN_CUT = 4.5; // time since finish, broadcast shot, fly-on time, shot length
// lift a grounded car onto the drawn road, eased
function carSit(tr, cars, i, lift, snap, dt, d) {
  const o = i * CAR_N, t = cars[o + C_TILE] >= 0 ? cars[o + C_TILE] : cars[o + C_HINT], x = cars[o + C_PX], y = cars[o + C_PY]; let want = 0;
  if (t >= 0 && (cars[o + C_FLAGS] & 1) && trackRay(tr, x, y, cars[o + C_PZ] + 1, 0, 0, -1, 4, t)) want = clamp(roadDrawnZ(tr, t, x, y) - (cars[o + C_PZ] + 1 - TR_HIT[0]), 0, 0.3);
  lift[i] += snap ? want - lift[i] : clamp(want - lift[i], -0.1 * dt, 0.25 * dt); cars[o + C_PZ] += lift[i];
  // Visual bump stops under Mantix's tapered rear arches. Lift the shell
  // on a two-wheel landing while keeping the tyres at road height.
  if (CAR_TYPES[d.type].id === 'manticora') {
    const q = o + C_SUSP, stop = d.wz + d.restZ - d.wheelR - .135;
    const rise = max(0, stop - max(WHEEL_TOP, cars[q+2], cars[q+3]));
    cars[o + C_PZ] += rise;
    for (let w = 0; w < 4; w++) cars[q+w] = max(w < 2 ? WHEEL_TOP : stop, max(WHEEL_TOP, cars[q+w]) + rise);
  }
}
const CAM_TILT = atan2(52, 42 * sqrt(2));
function camFrame(dt, cars, me) {
  const o = me * CAR_N, x = cars[o + C_PX], y = cars[o + C_PY], z = cars[o + C_PZ], qx = cars[o + C_QX], qy = cars[o + C_QY], qz = cars[o + C_QZ], qw = cars[o + C_QW];
  const fx = 1 - 2 * (qy * qy + qz * qz), fy = 2 * (qx * qy + qw * qz), yaw = atan2(fy, fx), vx = cars[o + C_VX], vy = cars[o + C_VY];
  const k = (r) => camSnap ? 1 : 1 - exp(-dt * r);
  for (const f in camSet) { const hood = f === 'back' || f === 'drone'; if (hood && camSet[f] && camNow[f] < 5) camNow[f] = 5; camNow[f] += (camSet[f] - camNow[f]) * k(7); if (hood && !camSet[f] && camNow[f] < 5) camNow[f] = 0; }
  // the point over the bonnet, its height led by the climb rate
  const fz = 2 * (qx * qz - qw * qy), hood = () => { const d = race.desc[me], a = 0.55 * d.hx, h = d.z0 + 0.8 * (d.z1 - d.z0) + 0.1; return [x + fx * a + 2 * (qx * qz + qw * qy) * h, y + fy * a + 2 * (qy * qz - qw * qx) * h, z + fz * a + (1 - 2 * (qx * qx + qy * qy)) * h + cars[o + C_VZ] / 6]; };
  if (demo) { const m = demoFix !== null ? demoFix : -1; if (m !== demoCam) { demoCam = m; camSnap = true; } }
  const see = camSee(), mode = see >= 0 ? see : demo ? demoCam : optCam; if (mode !== camWas) { camWas = mode; camSnap = true; }
  // after the finish: fly on, then cycle broadcast drone shots
  const fin = !demo && mode >= 0 && cars[o + C_FIN] >= 0; if (fin) finT += dt; else { finT = 0; finShot = -1; }
  if (fin && finT > FIN_FLY) {
    const shot = floor((finT - FIN_FLY) / FIN_CUT) % 4, u = (finT - FIN_FLY) % FIN_CUT, cut = shot !== finShot || camSnap, kk = (r) => cut ? 1 : 1 - exp(-dt * r); finShot = shot;
    const cx = cos(yaw), cy = sin(yaw); let ex, ey, ez, tx, ty, tz, fov = 0.75;
    if (shot === 0) { const a = yaw + 2.3 + u * 0.22; ex = x + cos(a) * 11; ey = y + sin(a) * 11; ez = z + 4.2 + u * 0.3; tx = x; ty = y; tz = z + 0.6; fov = 0.7; }
    else if (shot === 1) { ex = x + cx * (20 - u * 2) + cy * 4; ey = y + cy * (20 - u * 2) - cx * 4; ez = z + 13 + u * 0.5; tx = x - cx * 4; ty = y - cy * 4; tz = z + 0.5; fov = 0.8; } // high ahead, looking back
    else if (shot === 2) { if (cut) { finCar = me; let best = 99; for (let i = 0; i < race.n; i++) if (cars[i * CAR_N + C_FIN] < 0 && race.place[i] < best) { best = race.place[i]; finCar = i; } } const q = finCar; // follow the leading car still racing, picked once per shot
      const p = q * CAR_N, w = cars[p + C_QW], a = cars[p + C_QX], b2 = cars[p + C_QY], c2 = cars[p + C_QZ], gx = 1 - 2 * (b2 * b2 + c2 * c2), gy = 2 * (a * b2 + w * c2), gl = hypot(gx, gy) || 1;
      ex = cars[p + C_PX] - gx / gl * 11; ey = cars[p + C_PY] - gy / gl * 11; ez = cars[p + C_PZ] + 5.5; tx = cars[p + C_PX] + gx / gl * 6; ty = cars[p + C_PY] + gy / gl * 6; tz = cars[p + C_PZ] + 0.6; fov = 0.85; }
    else { const al = 15 - u * 4; ex = x + cx * al - cy * 5.5; ey = y + cy * al + cx * 5.5; ez = z + 2 + u * 0.5; tx = x; ty = y; tz = z + 0.7; fov = 0.6; }
    cam.ex += (ex - cam.ex) * kk(3.5); cam.ey += (ey - cam.ey) * kk(3.5); cam.ez += (ez - cam.ez) * kk(3.5); cam.tx += (tx - cam.tx) * kk(6); cam.ty += (ty - cam.ty) * kk(6); cam.tz += (tz - cam.tz) * kk(6); cam.fov = fov;
  } else if (mode < 0) {
    // menu: orbit the standing car, view shifted left
    const aim = z + (CAR_TYPES[race.desc[me].type].id === 'monstertruck' ? .92 : .5);
    const a = yaw + orbA, c = cos(orbP) * orbD, off = orbD * orbOff, ox = x + sin(a) * off, oy = y - cos(a) * off;
    cam.tx += (ox - cam.tx) * k(14); cam.ty += (oy - cam.ty) * k(14); cam.tz += (aim - cam.tz) * k(8);
    cam.ex += (ox + cos(a) * c - cam.ex) * k(14); cam.ey += (oy + sin(a) * c - cam.ey) * k(14); cam.ez += (aim + sin(orbP) * orbD - cam.ez) * k(14); cam.fov = 0.6;
  } else if (mode === 0) {
    // look a little ahead along the motion
    camLx += (vx * 0.3 - camLx) * k(2.2); camLy += (vy * 0.3 - camLy) * k(2.2);
    cam.tx = x + camLx; cam.ty = y + camLy; cam.tz += (z - cam.tz) * k(4);
    // farther off at speed
    camZoom += (0.5 + min(hypot(vx, vy), 60) * 0.0035 - camZoom) * k(1.5);
    const rise = 52 * camNow.topH / 100 * camZoom, flat = rise / tan(CAM_TILT + camNow.topTilt * PI / 180) / sqrt(2);
    cam.ex = cam.tx + flat; cam.ey = cam.ty + flat; cam.ez = cam.tz + rise; cam.fov = 0.56;
  } else if (mode === 2) {
    // drone: aims at a road point ahead of the car, lagging
    const sp = hypot(vx, vy), tr = track; let t = cars[o + C_TILE], want = yaw; if (t < 0) t = cars[o + C_HINT];
    if (t >= 0) {
      let i = t, rest = 16 + sp * 0.6 + tr.dl[t] * trackCoord(tr, t, x, y);
      while (rest > tr.dl[i]) { rest -= tr.dl[i]; i = (i + 1) % tr.n; }
      const j = (i + 1) % tr.n, c = rest / tr.dl[i]; want = atan2(mix(tr.py[i], tr.py[j], c) - y, mix(tr.px[i], tr.px[j], c) - x);
    }
    let d = want - camYaw; d = atan2(sin(d), cos(d)); camYaw += d * k(2.4);
    // in the options the view stands where it trails at speed
    const far = camNow.drone / 100, run = see >= 0 ? max(sp, 45) : sp, back = (9.5 + run * 0.06 + (see >= 0 ? run / 5 : 0)) * far, cx = cos(camYaw), cy = sin(camYaw), at = far ? null : hood(), lead = at ? 1 / 9 : 0;
    if (at) { cam.ex = at[0]; cam.ey = at[1]; cam.ez += (at[2] - cam.ez) * k(6); }
    else { const rate = k(5 / far); cam.ex += (x - cx * back - cam.ex) * rate; cam.ey += (y - cy * back - cam.ey) * rate; cam.ez += (z + (5.2 + run * 0.025) * camNow.droneH / 100 - cam.ez) * k(3); }
    cam.tx += (x + cx * 7 + vx * lead - cam.tx) * k(9); cam.ty += (y + cy * 7 + vy * lead - cam.ty) * k(9); cam.tz += (z + 0.6 + (at ? fz * 7 : 0) - cam.tz) * k(6); cam.fov = 0.82 + min(run, 60) * 0.002;
  } else {
    let d = yaw - camYaw; d = atan2(sin(d), cos(d)); if (!(cars[o + C_CLUTCH] > 0) || camSnap) camYaw += d * k(5.5); // hold heading while the car slides
    const sp = hypot(vx, vy), back = (7.6 + sp * 0.045) * camNow.back / 100, cx = cos(camYaw), cy = sin(camYaw), at = back ? null : hood();
    if (at) { cam.ex = at[0]; cam.ey = at[1]; cam.ez += (at[2] - cam.ez) * k(6); }
    else { cam.ex = x - cx * back; cam.ey = y - cy * back; cam.ez += (z + 3.0 * camNow.backH / 100 - cam.ez) * k(6); }
    cam.tx = x + cx * 5; cam.ty = y + cy * 5; cam.tz += (z + 1.0 + (at ? fz * 5 : 0) - cam.tz) * k(8); cam.fov = 0.95 + min(sp, 60) * 0.004;
  }
  camSnap = false;
}

// step events of the player's car: sound and the finish
const EV_TONES = { [EV_BONUS]: [1320, 0.1], [EV_COUNT]: [440, 0.18], [EV_GO]: [880, 0.6], [EV_LAP]: [660, 0.12], [EV_FINISH]: [990, 0.9] };
const EV_BOOMS = { [EV_SHOT_BOOM]: 3, [EV_MINE_BOOM]: 4, [EV_WRECK]: 5 };
function raceCue(e) {
  if (e === EV_MINE) audioMine();
  else if (e === EV_NITRO || e === EV_PAD) combatBoost(e);
  else if (EV_TONES[e]) audioTone(...EV_TONES[e]);
}
function farCue(R, e, i, v) {
  const q = i * CAR_N, x = R.cars[q], y = R.cars[q + 1], z = R.cars[q + 2];
  if (e === EV_KNOCK) audioKnock(v, x, y, false, z);
  else if (e === EV_SHOT) combatShot(R.desc[i], v, x, y, z);
  else if (e === EV_MINE) audioMine(x, y, z);
  else if (e === EV_NITRO || e === EV_PAD) combatBoost(e, x, y, z, i);
  else if (e === EV_WRECK) combatPlay(5, x, y, z);
}
function stepEvent(e, i, v) {
  if (e === EV_HEAP || e === EV_CRASH) return combatContact(race,e,i,v,me);
  if (i !== me && e !== EV_SHOT_BOOM && e !== EV_MINE_BOOM && e !== EV_COUNT && e !== EV_GO) return farCue(race, e, i, v);
  if (e === EV_KNOCK) audioKnock(v); else if (EV_BOOMS[e]) combatPlay(EV_BOOMS[e], ...soundPosition(race, e, i));
  else if (e === EV_SHOT) combatShot(race.desc[i], v);
  if (e === EV_FINISH) { audioCarStop(); if (campOn) { campFinish(false); campShow('res'); } else { hudResult(race, me, voiceRace.reveals); body.classList.add('f'); } }
  raceCue(e);
}
// ---- network race: the server's roster, the player in its own slot
const netOff = new Float64Array(8 * 7), netOn = () => net && net.p && net.p.race === race; // netOff: drawn offsets that hide corrections
let netFresh = false, netSeen = null, netHome = 0, netLoads = 0, netBackdrop = null;
// until the start: own car alone on the new circuit
function netWait({ planet, seed, set, len, wid }, seat, profile = set ?? {len, wid}) {
  optPlanet = planet;
  const rebuild = !track || skyRound !== -1 || track !== tracks.get(tkey(seed, 1, profile));
  if (rebuild) { skyRound = -1; track = trackOf(seed, 1, profile); sceneTrack(track); }
  const type = fitPlanetCar(seat?.car ?? optCar, planet);
  const paint = seat?.paint ?? optPaint;
  if (!rebuild && demo && race.track === track && race.n === 1 && race.desc[0].type === type) { race.paint[0] = paint; return; }
  race = raceMake({ track, cars: 1, laps: 99, seed, desc: [{ type, driver: optDriver }], bots: [0], grid: [0], level: optLevel, money: false }); race.brakes = new Float32Array(1); race.paint = new Uint8Array([paint]);
  me = 0; prevCars = race.cars.slice(); drawCars = race.cars.slice(); demo = true; camSnap = true; simAcc = 0; lastLamp = -1; held = false; heldMark(); voiceNew(null);
}
function netPreview(m) {
  if (!m) {
    const home = netBackdrop;
    netBackdrop = null;
    if (home && demo) {
      raceSeed = home.seed;
      return netLoad(home, () => demo && !netBackdrop, true);
    }
    return;
  }
  if (m.phase === 'load' && mpMine()?.state === 'load') return;
  netBackdrop ??= { planet: netHome, seed: raceSeed };
  if (track.planet === m.planet && track.seed === m.seed) netWait(m, mpMine());
  else return netLoad(m, () => demo && mpOn() && (campScr === 'mproom' || campScr === 'mpopt') && mpRoom === m);
}
function netFrame() {
  $('ld').className = 'on';
  return new Promise(ok => requestAnimationFrame(() => setTimeout(ok, 0)));
}
async function netLoad(m, live, home = false) {
  const id = ++netLoads, ld = $('ld'); await netFrame();
  if (!live() || id !== netLoads) { if (id === netLoads) ld.className = ''; return null; }
  try { netWait(m, !home && mpRoom && mpMine(), home ? trackOffsets : undefined); } finally { ld.className = ''; }
  return track;
}
function netStart(m, tr) {
  stopCombatTails();
  keyWait = null; keyNote = '';
  me = m.slot; track = tr; netScore = null; netFresh = true;
  race = raceMake({ track: tr, cars: m.types.length, laps: m.laps, level: m.level, seed: m.race, desc: m.types.map(netDesc), bots: m.bots, grid: m.grid, money: false });
  race.desc.forEach((d, i) => { d.driver = PILOTS[i % PILOTS.length]; }); // faces and voices only
  race.names = m.names; race.brakes = new Float32Array(race.n); race.paint = Uint8Array.from(m.paints); $('fa').textContent = 'Back to the room';
  prevCars = race.cars.slice(); drawCars = race.cars.slice(); netSeen = race.cars.slice(); netOff.fill(0);
  demo = false; paused = held = false; raceSeed = m.seed; camSnap = true; simAcc = 0; heldMark();
  voiceNew(race, me); watchPads(race);
  body.className = 'g'; raceFocus(); audioStart(); voicePrepare(race); musicPlay(() => netOn() && race.cars[me * CAR_N + C_FIN] < 0 && !body.classList.contains('f'));
  return race;
}
// Wrecks are authoritative for all drivers. Only our own lap and finish affect the UI.
function netEvent(e, i, v) {
  if (!netOn() || (i !== me && e !== EV_WRECK)) return;
  if (e === EV_FINISH && race.cars[me * CAR_N + C_FIN] < 0) race.cars[me * CAR_N + C_FIN] = v;
  stepEvent(e, i, v);
}
// Race end: put the server's places and times on the finish screen.
function netEnd(m) {
  if (!netOn() || !body.classList.contains('g')) return;
  m.result.forEach((x, k) => { race.place[x.slot] = k; race.cars[x.slot * CAR_N + C_FIN] = x.time; });
  audioCarStop(); hudResult(race, me, voiceRace.reveals); body.classList.add('f');
}
const netLeave = () => { if (net && net.ws.readyState === 1 && !net.wait) netSay({ t: 'leave' }); else { netClose(); mpRoom = null; } };
const netSoon = (e, i, v) => { if (e < EV_WRECK) stepEvent(e, i, v); };
// Keep drawn cars in place after a snapshot and fade the offset.
function netShift() {
  const C = race.cars, W = net.was;
  for (let i = 0; i < race.n; i++) {
    const o = i * CAR_N, a = i * 7, far = hypot(W[o] - C[o], W[o + 1] - C[o + 1], W[o + 2] - C[o + 2]) > 5;
    const s = W[o + C_QX] * C[o + C_QX] + W[o + C_QY] * C[o + C_QY] + W[o + C_QZ] * C[o + C_QZ] + W[o + C_QW] * C[o + C_QW] < 0 ? -1 : 1;
    for (let k = 0; k < 7; k++) netOff[a + k] = far ? 0 : netOff[a + k] + (k < C_QX ? W[o + k] : s * W[o + k]) - C[o + k];
  }
}
// From a network race back to a menu screen with the menu car.
async function netMenu(scr) {
  if (!race.names) return;
  stopCombatTails();
  const id = ++netLoads;
  if (scr === 'mproom') await netFrame();
  if (id !== netLoads) return;
  if (scr === 'mproom' && mpRoom && net) {
    netBackdrop ??= { planet: netHome, seed: optSeed };
    try { netWait(mpRoom, mpMine()); } finally { $('ld').className = ''; }
    raceSeed = netBackdrop.seed;
  } else { $('ld').className = ''; netBackdrop = null; me = 0; optPlanet = netHome; await raceNew(optSeed, true); }
  menuShow(true); campShow(scr === 'mproom' && !mpRoom ? 'mp' : scr);
}
// ui: err(code), close() and one function per server message type
function netPlay(url, nick, ui) {
  if (!net) netHome = optPlanet;
  return netOpen(url, nick, { ...ui, load: netLoad, start: netStart, event: netEvent, score: (m) => { if (!net || m.run !== net.try) return; topDrop(); if (rider) rider.earned = m.earned; netScore = m; if (body.classList.contains('f')) $('fs').innerHTML = riderResult(); }, end: (m) => { netEnd(m); if (ui.end) ui.end(m); }, close: (why) => { netMenu('mp'); if (ui.close) ui.close(why); } });
}
// ---- one frame: up to six sim steps, then draw interpolated
let simAcc = 0, lastT = 0, lastLamp = -1, frameN = 0, simTime = 0;
function gameFrame(dt) {
  dt = min(dt, 0.25); frameN++; voiceFrame(dt); padFrame(performance.now()); navSync();
  if (trailerFrame) return trailerFrame(dt);
  if (campScr === 'flight') {
    if (combatTails.size || shotSounds.size) stopCombatTails();
    return;
  }
  if (campScr === 'ending') return endingFrame(dt);
  let online = netOn();
  if (online && netSync(prevCars)) {
    netShift();
    // back after the own finish: its screen again
    if (netFresh) { netFresh = false; const fin = race.cars[me * CAR_N + C_FIN]; if (fin >= 0) stepEvent(EV_FINISH, me, fin); }
  }
  online = netOn(); // netSync may give the connection up
  if (!paused) { simAcc += dt * (online ? netRate() : 1); simTime += dt; }
  let steps = 0;
  while (simAcc >= SIM_DT && steps < 6) {
    prevCars.set(race.cars);
    if (online) { // predicted step, server state comes in netSync
      if (!netReady()) { simAcc = 0; break; }
      keysOut[2] = 255; inputKeys(keysOut); if (!netStep(keysOut[0] & NET_KEYS, keysOut[1], keysOut[2])) { simAcc = 0; break; }
      for (let i = 0; i < race.n; i++) race.brakes[i] = (net.p.btn[i] & (i === me ? IN_BRAKE | IN_BACK : IN_BACK)) && race.cars[i * CAR_N + C_GEAR] !== 0 ? 1 : 0;
      voiceRace?.tick(netSeen); soundEvents(race, netSeen, netSoon, me, net.p.seq); netSeen.set(race.cars);
    } else {
    if (demo) { if (race.tick > 30) { simAcc -= SIM_DT; steps++; continue; } keysOut[0] = keysOut[1] = 0; } else { keysOut[2] = 255; inputKeys(keysOut); } // menu: cars stand on the grid
    btnA[0] = keysOut[0]; steerA[0] = keysOut[1]; levelA[0] = keysOut[2];
    for (let i = 1; i < race.n; i++) { botKeys(race, i, botOut); btnA[i] = botOut[0]; steerA[i] = botOut[1]; race.brakes[i] = (botOut[0] & IN_BACK) && race.cars[i * CAR_N + C_GEAR] !== 0 ? 1 : 0; }
    raceStep(race, btnA, steerA, levelA);
    race.brakes[0] = (keysOut[0] & (IN_BRAKE | IN_BACK)) && race.cars[C_GEAR] !== 0 ? 1 : 0;
    voiceRace?.tick(prevCars);
    if (replayRec) replayTick(prevCars);
    if (!demo) soundEvents(race, prevCars, stepEvent);
    }
    simAcc -= SIM_DT; steps++;
    const C = race.cars, mo = me * CAR_N;
    // no interpolation after a respawn
    if (hypot(C[mo + C_PX] - prevCars[mo + C_PX], C[mo + C_PY] - prevCars[mo + C_PY], C[mo + C_PZ] - prevCars[mo + C_PZ]) > 5) { prevCars.set(C); camSnap = true; }
    for (let i = 0; i < race.n; i++) { const q = i * CAR_N; if (i !== me && hypot(C[q + C_PX] - prevCars[q + C_PX], C[q + C_PY] - prevCars[q + C_PY], C[q + C_PZ] - prevCars[q + C_PZ]) > 5) prevCars.set(C.subarray(q, q + CAR_N), q); }
  }
  if (steps === 6) simAcc = 0;
  // interpolate cars between the last two steps
  const a = paused ? 1 : simAcc / SIM_DT, C = race.cars;
  for (let i = 0; i < race.n; i++) {
    const o = i * CAR_N;
    for (let k = 0; k < CAR_N; k++) drawCars[o + k] = k <= C_QW || (k >= C_SUSP && k < C_SUSP + 4) || k === C_STEER ? mix(prevCars[o + k], C[o + k], a) : C[o + k];
    // shortest path for attitude and wheel turn
    if (prevCars[o + C_QX] * C[o + C_QX] + prevCars[o + C_QY] * C[o + C_QY] + prevCars[o + C_QZ] * C[o + C_QZ] + prevCars[o + C_QW] * C[o + C_QW] < 0) for (let k = C_QX; k <= C_QW; k++) drawCars[o + k] = mix(-prevCars[o + k], C[o + k], a);
    if (online) for (let k = 0; k < 7; k++) drawCars[o + k] += netOff[i * 7 + k];
    const l = hypot(drawCars[o + C_QX], drawCars[o + C_QY], drawCars[o + C_QZ], drawCars[o + C_QW]); for (let k = C_QX; k <= C_QW; k++) drawCars[o + k] /= l;
    for (let w = 0; w < 4; w++) { let d = C[o + C_ROLL + w] - prevCars[o + C_ROLL + w]; d = atan2(sin(d), cos(d)); drawCars[o + C_ROLL + w] = prevCars[o + C_ROLL + w] + d * a; }
    carSit(track, drawCars, i, carLift, camSnap, dt, race.desc[i]);
  }
  if (online) { const f = exp(-dt * 12); for (let k = 0; k < netOff.length; k++) netOff[k] *= f; }
  camFrame(dt, drawCars, me);
  // start lights: a red per 0.5 s, then green for 2 s
  const lamps = demo ? 0 : race.tick < RACE_COUNT ? min(5, floor(race.tick / (RACE_COUNT / 6)) + 0) : race.tick < RACE_COUNT + 2 * SIM_HZ ? 6 : 0;
  combatEar(cam, !demo && !paused ? race : null, me, drawCars);
  sceneDraw(cam, race, drawCars, lamps, simTime, !demo && optFoes && body.classList.contains('g') && !body.classList.contains('f'));
  if (!demo) {
    hudFrame(race, me, drawCars); hudNames(race, me, drawCars);
    const o = me * CAR_N, d = race.desc[me], sl = max(C[o + C_SLIP], C[o + C_SLIP + 1], C[o + C_SLIP + 2], C[o + C_SLIP + 3]);
    audioFrame(C[o + C_RPM] / d.maxRPM, keysOut[0] & IN_ACCEL ? keysOut[2] / 255 : 0, hypot(C[o + C_VX], C[o + C_VY]), sl, C[o + C_FLAGS] & 1, !paused && C[o + C_FIN] < 0 && C[o + C_DEAD] === 0 && !body.classList.contains('f'), CAR_TYPES[d.type].id, looseUnder(race,me), PLANETS[race.track.planet].road===2); // no engine under the result
  } else audioFrame(0, 0, 0, 0, 0, false);
}

// ---- the menu
const menuShow = (m) => { body.className = m ? 'm' : 'g'; paused = false; if (m) musicStop(); };
// resume a race paused with Esc
function heldMark() { $('go').textContent = held ? 'Continue' : 'Race'; $('gn').style.display = held ? '' : 'none'; }
const raceHold = () => { paused = true; held = true; audioCarStop(); stopCombatTails(); voiceRace?.pause(true); musicStop(); heldMark(); campShow('pause'); };
document.addEventListener('visibilitychange', () => { if (document.hidden) stopCombatTails(); });
// drop button focus under the race
const raceFocus = () => { const a = document.activeElement; if (a && a !== body && a.blur) a.blur(); touchDrop(); setTimeout(touchTurn); };
const raceOn = () => { held = false; paused = false; body.className = 'g'; raceFocus(); heldMark(); audioStart(); voicePrepare(race); voiceRace?.pause(false); musicOn(); };
const optMark = () => {
  for (const b of document.querySelectorAll('#m [data-lv]')) b.classList.toggle('on', +b.dataset.lv === +kept('scrapLv', LV));
  for (const c of $('tp').children) c.classList.toggle('on', c.width > 0 && +c.dataset.seed === raceSeed);
  // chosen driver and car
  faceAt($('df'), optDriver); faceAt($('hf'), optDriver); $('dn').textContent = DRIVERS[optDriver].name; $('dk').textContent = DRIVERS[optDriver].perk;
  $('pn').textContent = (optPlanet + 1) + '. ' + PLANETS[optPlanet].name; $('pk').textContent = stageOf(optPlanet).note;
  const count = raceCars(optPlanet).length;
  $('cn').textContent = CAR_TYPES[optCar].name; $('ck').textContent = CAR_TYPES[optCar].note + (count < CAR_TYPES.length ? ' · ' + count + ' of ' + CAR_TYPES.length + ' cars here' : '');
  [...$('cp').children].forEach((b, k) => b.classList.toggle('on', k === optPaint));
  $('os').textContent = optSound ? 'On' : 'Off'; $('os').classList.toggle('on', optSound); $('ol').value = '' + optLaps; $('ob').value = '' + optBots;
  $('ap').classList.toggle('on', +kept('scrapLv', LV) !== LV);
};
let raceStarting = false; // ignore a second press during the race build
const raceStart = async () => { if (raceStarting || raceBusy) return; raceStarting = true; try { audioStart(); musicPlay(() => !demo && race.cars[C_FIN] < 0); await raceNew(raceSeed, false); body.className = 'g'; paused = false; raceFocus(); } finally { raceStarting = false; } };
// circuit picker: four maps from the set's seed, look-alikes passed over
let optSet = QS.has('seed') ? optSeed : +kept('scrapSet', optSeed), setJob = 0;
const setSeed = (base, k) => (Math.imul(base ^ Math.imul(k, 0x9e3779b1), 0x85ebca6b) >>> 1) || k;
const setTurns = new Map(), setDone = new Map();
// Heading change over 48 equal parts of the lap.
function trackTurns(tr) {
  const n = tr.n, q = tr.quad, X = [], Y = [], L = [0], out = new Float32Array(48);
  for (let i = 0; i <= n; i++) { const o = (i % n) * 12; X.push((q[o] + q[o + 3]) / 2); Y.push((q[o + 1] + q[o + 4]) / 2); if (i) L.push(L[i - 1] + hypot(X[i] - X[i - 1], Y[i] - Y[i - 1])); }
  const at = (d) => { d %= L[n]; let i = 0; while (i < n - 1 && L[i + 1] < d) i++; const t = (d - L[i]) / (L[i + 1] - L[i] || 1); return [mix(X[i], X[i + 1], t), mix(Y[i], Y[i + 1], t)]; };
  for (let k = 0, was = 0; k <= 48; k++) { const a = at(L[n] * k / 48), b = at(L[n] * (k + 0.5) / 48), h = atan2(b[1] - a[1], b[0] - a[0]); if (k) { const c = h - was; out[k - 1] = c - TAU * round(c / TAU); } was = h; }
  return out;
}
// Least difference of two laps over the start point, mirror image and direction.
function turnsApart(a, b) {
  let best = Infinity;
  for (let m = -1; m <= 1; m += 2) for (let back = 0; back < 2; back++) for (let s = 0; s < 48; s++) {
    let e = 0; for (let k = 0; k < 48 && e < best; k++) { const d = back ? a[k] + m * b[(s - k + 96) % 48] : a[k] - m * b[(s + k) % 48]; e += d * d; }
    best = min(best, e);
  }
  return sqrt(best / 48);
}
// Aim at missing families by seed, but judge the actual circuits. Once all
// four are represented, only try replacements for the closest pair.
async function setPick(base, first, lap, live) {
  const seeds = [base], families = [first.form % 4], turns = [setTurns.get(tkey(base))], distances = [[]];
  let best, count = 0, score = -1, close;
  for (let k = 1; k <= 256 && seeds.length <= 12; k++) {
    const seed = setSeed(base, k), family = shapeIndex(seed) % 4;
    if (seeds.includes(seed) || (count < 4 ? families.includes(family) : !close.includes(family))) continue;
    const tr = await lap(seed);
    if (!tr || !live()) return;
    const n = seeds.length, t = setTurns.get(tkey(seed));
    distances.push(turns.map(other => turnsApart(other, t)));
    seeds.push(seed); families.push(tr.form % 4); turns.push(t);
    for (let a = 1; a < n; a++) for (let b = a + 1; b < n; b++) {
      const ids = [0, a, b, n], size = new Set(ids.map(i => families[i])).size;
      if (size < count) continue;
      const d = min(distances[a][0], distances[b][0], distances[n][0], distances[b][a], distances[n][a], distances[n][b]);
      if (size === count && d <= score) continue;
      count = size; score = d; best = ids.map(i => seeds[i]);
      close = [a, b, n].filter(i => ids.some(j => i !== j && distances[max(i,j)][min(i,j)] === d)).map(i => families[i]);
    }
    if (count === 4 && (score >= .28 || (n >= 6 && score >= .20))) break;
  }
  return best;
}
const setKeep = (key, tr) => { tracks.delete(key); tracks.set(key, tr); if (tracks.size > 12) tracks.delete(tracks.keys().next().value); };
function setDraw(c, tr) {
  const px = max(64, round((c.clientWidth || 80) * min(devicePixelRatio || 1, 2)));
  c.width = c.height = px; c.disabled = false; c.style.pointerEvents = ''; const f = mapFit(tr, px), g = c.getContext('2d'); g.translate(px * 0.08, 0); g.scale(0.84, 0.84); mapRoad(g, tr, f, px); g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#ffe2c2'; g.font = `700 ${round(px * 0.14)}px system-ui, sans-serif`; g.textAlign = 'center'; g.fillText(round(tr.len) + ' m', px * 0.5, px * 0.95);
}
async function setShow() {
  const job = ++setJob, box = $('tp'), key = tkey(optSet), base = optSet, live = () => job === setJob && key === tkey(optSet) && campScr === 'single' && body.classList.contains('k');
  while (box.children.length < 4) { const c = document.createElement('canvas'); c.onclick = async () => { const s = +c.dataset.seed; if (s === raceSeed || !c.width) return; optSeed = s; keep('scrapSeed', s); keep('scrapSet', optSet); await raceNew(s, true); optMark(); }; box.appendChild(c); }
  for (let k = 0; k < 4; k++) { const c = box.children[k]; c.dataset.seed = k ? '' : base; c.title = 'Circuit ' + (k + 1); c.width = c.height = 0; c.disabled = true; c.style.pointerEvents = 'none'; }
  optMark(); if (!live()) return;
  const wait = () => new Promise((ok) => setTimeout(ok, 30)), made = new Map();
  const lap = async (seed) => {
    const id = tkey(seed);
    let tr = tracks.get(id) || made.get(seed);
    if (!tr) {
      await wait(); if (!live()) return null;
      tr = trackMake(seed, optPlanet, 1, trackOffsets); made.set(seed, tr);
    }
    if (!setTurns.has(id)) {
      setTurns.set(id, trackTurns(tr));
      if (setTurns.size > 96) setTurns.delete(setTurns.keys().next().value);
    }
    return tr;
  };
  const first = await lap(base); if (!first || !live()) return;
  setKeep(tkey(base), first); setDraw(box.children[0], first); optMark();
  let four = setDone.get(key);
  if (!four) {
    four = await setPick(base, first, lap, live);
    if (!four || !live()) return;
    setDone.set(key, four);
    if (setDone.size > 24) setDone.delete(setDone.keys().next().value);
  }
  if (!four.includes(optSeed)) { optSet = optSeed; return setShow(); }
  // The other three appear together when the choice is made.
  for (let k = 1; k < 4; k++) { const tr = await lap(four[k]); if (!tr || !live()) return; setKeep(tkey(four[k]), tr); }
  for (let k = 1; k < 4; k++) { const c = box.children[k]; c.dataset.seed = four[k]; setDraw(c, tracks.get(tkey(four[k]))); }
  optMark();
}
$('go').onclick = () => held ? raceOn() : raceStart(); $('gn').onclick = raceStart;
$('ol').onchange = () => { optLaps = +$('ol').value; keep('scrapLaps', optLaps); };
$('ob').onchange = () => { optBots = +$('ob').value; keep('scrapBots', optBots); raceNew(raceSeed, demo); };
$('on').onclick = async () => { const s = (Math.random() * 2 ** 31) | 0; keep('scrapSeed', s); keep('scrapSet', s); optSeed = optSet = s; await raceNew(s, true); setShow(); };
for (const b of document.querySelectorAll('#m [data-lv]')) b.onclick = () => { gfxSave(gfxPreset(+b.dataset.lv)); frameLimit(gfxFps(+b.dataset.lv), false); optMark(); };
$('os').onclick = () => {
  optSound = !optSound; keep('scrapSound', optSound ? '1' : '0');
  if (optSound) { audioStart(); loadCombatKit(); }
  else stopCombatTails();
  audioMute(!optSound); optMark();
  if (body.className === 'k' && optTab === 'sound' && (campScr === 'opt' || campScr === 'mpopt')) campDraw();
};
$('ap').onclick = () => { keep('scrapBoot', '0'); location.reload(); };
// step driver, car, colour
const pick = (key, n, d) => (((+kept(key, 0) + d) % n) + n) % n;
for (const [id, d] of [['d0', -1], ['d1', 1]]) $(id).onclick = () => { do optDriver = (optDriver + d + DRIVERS.length) % DRIVERS.length; while (!PILOTS.includes(optDriver)); keep('scrapDriver', optDriver); optMark(); }; // skip bosses
for (const [id, d] of [['c0', -1], ['c1', 1]]) $(id).onclick = async () => {
  const cars = raceCars(optPlanet);
  optCar = cars[(cars.indexOf(optCar) + d + cars.length) % cars.length];
  keep('scrapCar', optCar); await raceNew(raceSeed, true); optMark();
};
for (const [id, d] of [['p0', -1], ['p1', 1]]) $(id).onclick = async () => { optPlanet = pick('scrapPlanet', PLANETS.length, d); keep('scrapPlanet', optPlanet); carFit(); await raceNew(raceSeed, true); setShow(); optMark(); };
PAINTS.forEach((p, k) => { const b = document.createElement('button'); b.style.background = `rgb(${p.map((x) => round(sqrt(x) * 255)).join()})`; b.title = 'Colour ' + (k + 1); b.onclick = () => { optPaint = k; keep('scrapPaint', k); race.paint[0] = k; optMark(); }; $('cp').appendChild(b); });
$('fa').onclick = () => race.names ? netMenu('mproom') : raceStart();
// volume window
['all', 'music', 'engine', 'fx', 'voice'].forEach((k, i) => { const el = $('v' + i); el.value = round(optVol[k] * 100); el.oninput = () => { optVol[k] = el.value / 100; keep('scrapVol', JSON.stringify(optVol)); audioStart(); volSet(); }; });
$('ov').onclick = () => $('v').classList.add('on'); $('vx').onclick = () => $('v').classList.remove('on'); $('v').onclick = (e) => { if (e.target === $('v')) $('v').classList.remove('on'); };
$('fm').onclick = async () => { if (race.names) { netLeave(); return netMenu('mp'); } await raceNew(raceSeed, true); menuShow(true); campShow('single'); setShow(); };
$('bk').onclick = () => { held = false; heldMark(); campShow('main'); };
addEventListener('wheel', (e) => {
  if (demo || paused || body.className !== 'g' || camSee() >= 0 || race.cars[me * CAR_N + C_FIN] >= 0) return;
  e.preventDefault(); camRoll += e.deltaMode ? e.deltaY * 30 : e.deltaY;
  const n = Math.trunc(camRoll / 50), f = ['topH', 'back', 'drone'][optCam]; if (!n) return;
  camRoll -= n * 50; camSet[f] = min(CAM_LIMITS[f][1], max(CAM_LIMITS[f][0], camSet[f] + n * 5)); keep('scrapCamSet', JSON.stringify(camSet));
}, { passive: false });
KEY_ONCE.cam = () => { if (demo) return; camRoll = 0; optCam = (optCam + 1) % 3; keep('scrapCam', optCam); camSnap = true; };
// menu view: drag orbits, wheel zooms
{ const cv = $('c'); let on = false, px = 0, py = 0;
  cv.addEventListener('pointerdown', (e) => { if (!demo) return; on = true; px = e.clientX; py = e.clientY; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', (e) => { if (!on || !demo) return; orbA -= (e.clientX - px) * 0.006; orbP = min(1.35, max(0.04, orbP + (e.clientY - py) * 0.005)); px = e.clientX; py = e.clientY; });
  for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, () => { on = false; });
  cv.addEventListener('wheel', (e) => { if (!demo) return; e.preventDefault(); orbD = min(24, max(4.5, orbD * exp((e.deltaMode ? e.deltaY * 30 : e.deltaY) * 0.0012))); }, { passive: false }); }
KEY_ONCE.Escape = () => { if (race.names) { netLeave(); netMenu('mp'); } else if (body.classList.contains('g')) raceHold(); else if (held) raceOn(); };
KEY_ONCE.Enter = () => { if (race.names) { if (body.classList.contains('f')) netMenu('mproom'); } else if (held) { if (campScr !== 'opt') raceOn(); } else if (!campOn && (body.classList.contains('f') || (body.className === 'k' && campScr === 'single'))) raceStart(); };

// ---- start
// fonts and faces of the menu, loaded behind the loading screen
const menuFiles = Promise.race([Promise.all([document.fonts.load('600 20px Teko'), document.fonts.load('400 16px Rubik'), new Promise((ok) => { const i = new Image(); i.onload = i.onerror = ok; i.src = ver('faces.webp'); })]).catch(() => 0), new Promise((ok) => setTimeout(ok, 6000))]);
await say('Building the circuit', 0.8, 900, 'the road, its walls and the land round it');
await raceNew(optSeed, true);
await say('Preparing the cars', 0.95, 60); campThumbs(); await menuFiles;
await say('Ready', 1, 200);
tracks.set(tkey(track.seed), track); setShow();
gameFrame(0); // draw the first frame before the menu
await device.queue.onSubmittedWorkDone();
keep('scrapBoot', '0'); // startup done
campShow('main');
offlineKeep();
if (QS.has('trailer')) trailerOpen();
if (!OFF) {
  const loop = (t) => {
    frameSeen(t);
    if (!dead && frameDue(t)) {
      const dt = lastT ? (t - lastT) / 1000 : 0, scale = lastT ? dynFrame(t - lastT) : 0;
      if (scale) sceneScale(scale);
      if (statOn && lastT) statFrame(t - lastT);
      lastT = t; gameFrame(dt);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
