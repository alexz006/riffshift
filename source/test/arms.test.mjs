// Armour, wall marks, mines, booster, spikes, bot help: node test/arms.test.mjs
import * as S from '../../server/sim.mjs';
let bad = 0; const check = (name, ok, note = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (note !== '' ? '  ' + note : '')); if (!ok) bad++; };
const seed = 20261207, tr = S.trackMake(seed), btn = new Uint8Array(8), steer = new Int8Array(8);
const start = (o = {}) => { const race = S.raceMake(Object.assign({ track: tr, cars: 1, laps: 3, seed }, o)); btn.fill(0); steer.fill(0); for (let i = 0; i < S.RACE_COUNT + 30; i++) S.raceStep(race, btn, steer); return race; };
const yawOf = (C) => { const x = C[S.C_QX], y = C[S.C_QY], z = C[S.C_QZ], w = C[S.C_QW]; return Math.atan2(2 * (x * y + w * z), 1 - 2 * (y * y + z * z)); };
// ---- left wall at 45 deg, 20 m/s: armour lost, only left or front marked
{
  const race = start(), C = race.cars, k = C[S.C_TILE], a = Math.atan2(tr.dy[k], tr.dx[k]) + Math.PI / 4;
  C[S.C_QX] = 0; C[S.C_QY] = 0; C[S.C_QZ] = Math.sin(a / 2); C[S.C_QW] = Math.cos(a / 2); C[S.C_VX] = Math.cos(a) * 20; C[S.C_VY] = Math.sin(a) * 20;
  for (let i = 0; i < 90; i++) S.raceStep(race, btn, steer);
  const lost = race.life[0] - C[S.C_LIFE], w = [0, 1, 2, 3].map((q) => C[S.C_WEAR + q]);
  check('a hard knock on a wall at speed takes 5 of the armour and a little for the grind after it', lost >= S.WALL_HURT && lost < S.WALL_HURT + 3, lost.toFixed(2) + ' of ' + race.life[0]);
  { // scrape along the wall at 10 deg, 40 m/s: slows and wears armour
    const r2 = start(), D = r2.cars, b = Math.atan2(tr.dy[k], tr.dx[k]) + 10 * Math.PI / 180;
    D[S.C_QX] = 0; D[S.C_QY] = 0; D[S.C_QZ] = Math.sin(b / 2); D[S.C_QW] = Math.cos(b / 2); D[S.C_VX] = Math.cos(b) * 40; D[S.C_VY] = Math.sin(b) * 40;
    for (let i = 0; i < 120; i++) S.raceStep(r2, btn, steer);
    const l2 = r2.life[0] - D[S.C_LIFE]; check('grinding along a wall at speed wears the armour', l2 > 0.2, l2.toFixed(2) + ' of ' + r2.life[0] + ', speed left ' + Math.hypot(D[S.C_VX], D[S.C_VY]).toFixed(1)); }
  check('the side that met the wall is marked, the far side is not', w[0] + w[2] > 0.25 && w[1] === 0 && w[3] === 0, w.map((x) => x.toFixed(2)).join(' '));
}
// ---- booster (rrr3d hyperdrive): +10 m/s, 1.5 s flame, next waits
{
  const A = start(), Bc = start(), CA = A.cars, CB = Bc.cars, kb = new Uint8Array(8), sp = (C) => Math.hypot(C[S.C_VX], C[S.C_VY]);
  btn[0] = kb[0] = S.IN_ACCEL; for (let i = 0; i < 40; i++) { S.raceStep(A, btn, steer); S.raceStep(Bc, kb, steer); }
  const n0 = CA[S.C_NITRO]; btn[0] = S.IN_ACCEL | S.IN_BOOST; S.raceStep(A, btn, steer); S.raceStep(Bc, kb, steer); const d1 = sp(CA) - sp(CB), lit = CA[S.C_JET] > 1.4 && CA[S.C_NITRO] === n0 - 1;
  for (let i = 0; i < 40; i++) { S.raceStep(A, btn, steer); S.raceStep(Bc, kb, steer); }
  check('one charge lights the flame and builds speed without a first-step jump', lit && n0 === A.desc[0].nitro && d1 > 0 && d1 < 0.1 && Math.abs(sp(CA) - sp(CB) - 10) < 1.5, d1.toFixed(2) + ' then ' + (sp(CA) - sp(CB)).toFixed(2) + ' m/s');
  // count fired charges by new flames
  let fired = 0; const run = (n) => { for (let i = 0; i < n; i++) { const j0 = CA[S.C_JET]; S.raceStep(A, btn, steer); if (CA[S.C_JET] > j0) fired++; } };
  run(40); check('held on: no second charge while the flame burns', fired === 0 && CA[S.C_JET] > 0, fired + ' fired, flame ' + CA[S.C_JET].toFixed(2));
  run(20); check('the flame out: the next charge goes', fired === 1, fired + ' fired');
  btn[0] = 0; run(100); check('let go: the flame dies, no more charges fired', CA[S.C_JET] === 0 && fired === 1, CA[S.C_JET].toFixed(2));
}
// ---- charges refill after a full lap, not at the first crossing
{
  const A = start(), CA = A.cars, kk = [0, 0], bb = new Uint8Array(8), ss = new Int8Array(8);
  bb[0] = S.IN_ACCEL | S.IN_MINE | S.IN_BOOST; S.raceStep(A, bb, ss); const a1 = CA[S.C_AMMO], n1 = CA[S.C_NITRO], l0 = CA[S.C_LAPS];
  bb[0] = S.IN_ACCEL; for (let i = 0; i < 3000 && CA[S.C_LAPS] === l0; i++) S.raceStep(A, bb, ss);
  check('spent before the line: still spent after the first crossing', CA[S.C_LAPS] === l0 + 1 && a1 === A.desc[0].mines - 1 && n1 === A.desc[0].nitro - 1 && CA[S.C_AMMO] === a1 && CA[S.C_NITRO] === n1, CA[S.C_AMMO] + ' mines, ' + CA[S.C_NITRO] + ' charges');
  const l1 = CA[S.C_LAPS]; for (let i = 0; i < 60 * 90 && CA[S.C_LAPS] === l1; i++) { S.pilotKeys(A, 0, kk); bb[0] = kk[0] & ~S.IN_BOOST; ss[0] = kk[1]; S.raceStep(A, bb, ss); }
  check('a lap done: both full again', CA[S.C_LAPS] === l1 + 1 && CA[S.C_AMMO] === A.desc[0].mines && CA[S.C_NITRO] === A.desc[0].nitro, CA[S.C_AMMO] + ' mines, ' + CA[S.C_NITRO] + ' charges');
}
// ---- bot fires the booster over the lap (rrr3d RunHyper)
{
  const A = start(), CA = A.cars, kk = [0, 0], bb = new Uint8Array(8), ss = new Int8Array(8); let fired = 0, early = 0, braking = 0;
  for (let i = 0; i < 60 * 60 && CA[S.C_LAPS] < 2; i++) { S.pilotKeys(A, 0, kk); bb[0] = kk[0]; ss[0] = kk[1]; const j0 = CA[S.C_JET], lap = S.raceLap(A, 0); S.raceStep(A, bb, ss);
    if (CA[S.C_JET] > j0) { fired++; if (lap - Math.floor(lap) < 0.002) early++; if (kk[0] & S.IN_BACK) braking++; } }
  check('the pilot fires its booster in a lap: some charges, none on the line itself, none while braking', fired >= 1 && fired <= 2 * A.desc[0].nitro && early === 0 && braking === 0, fired + ' fired, ' + early + ' at the line');
}
// ---- spikes: no damage, car turns with its wheels, steering ignored
for (const dir of [1, -1]) {
  const race = start(), C = race.cars, M = race.mines;
  btn[0] = S.IN_ACCEL; for (let i = 0; i < 120; i++) S.raceStep(race, btn, steer);
  btn[0] = S.IN_ACCEL | S.IN_MINE; S.raceStep(race, btn, steer); btn[0] = S.IN_ACCEL;
  let at = -1; for (let m = 0; m < S.MINE_MAX; m++) if (M[m * S.MINE_N + S.M_T] > 0) at = m * S.MINE_N;
  for (let i = 0; i < 40; i++) S.raceStep(race, btn, steer);
  steer[0] = dir * 127; for (let i = 0; i < 6; i++) S.raceStep(race, btn, steer);
  const life0 = C[S.C_LIFE], y0 = yawOf(C);
  // Return to the road height at the contact point.
  C[S.C_PX] = M[at + S.M_X]; C[S.C_PY] = M[at + S.M_X + 1];
  C[S.C_PZ] = M[at + S.M_X + 2] + race.desc[0].restZ; C[S.C_VZ] = 0;
  S.raceStep(race, btn, steer);
  const gone = M[at + S.M_T] > 0 && M[at + S.M_K] === 4, held = C[S.C_CLUTCH] > S.SPIKE_TIME - 0.05; // spikes stay
  steer[0] = -dir * 127; for (let i = 0; i < 27; i++) S.raceStep(race, btn, steer); // opposite steer, no response
  let dy = yawOf(C) - y0; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); steer[0] = 0;
  check('spikes, the wheel to the ' + (dir > 0 ? 'left' : 'right') + ': no armour lost, the spikes still there, the car turned that way, the wheel dead for ' + S.SPIKE_TIME + ' s', gone && held && C[S.C_LIFE] === life0 && dy * dir > 0.1, 'turned ' + (dy * 57.3).toFixed(0) + ' deg');
}
// ---- skimmer mine: splits into four small ones after 1 s
{
  const race = start({ desc: [{ type: 4 }] }), C = race.cars, M = race.mines, lying = () => { const L = []; for (let m = 0; m < S.MINE_MAX; m++) if (M[m * S.MINE_N + S.M_T] > 0) L.push(m * S.MINE_N); return L; };
  btn[0] = S.IN_ACCEL | S.IN_MINE; S.raceStep(race, btn, steer); btn[0] = S.IN_ACCEL;
  for (let i = 0; i < S.MINE_SPLIT - 5; i++) S.raceStep(race, btn, steer);
  check('a skimmer lays one ball', lying().length === 1 && M[lying()[0] + S.M_K] === 1, lying().length + ' lying');
  for (let i = 0; i < 20; i++) S.raceStep(race, btn, steer);
  const L1 = lying(), h = L1.find((q) => M[q + S.M_K] === 2), far1 = L1.filter((q) => q !== h).map((q) => Math.hypot(M[q + S.M_X] - M[h + S.M_X], M[q + S.M_X + 1] - M[h + S.M_X + 1]));
  check('a second later there are five, the four still near the ball', L1.length === 5 && Math.max(...far1) < 0.5, L1.length + ' lying, ' + far1.map((x) => x.toFixed(2)).join(' '));
  for (let i = 0; i < S.MINE_FLY + 10; i++) S.raceStep(race, btn, steer);
  const sm = lying().filter((q) => q !== h), far = sm.map((q) => Math.hypot(M[q + S.M_X] - M[h + S.M_X], M[q + S.M_X + 1] - M[h + S.M_X + 1]));
  let cx = 0, cy = 0; for (const q of sm) { cx += M[q + S.M_X] - M[h + S.M_X]; cy += M[q + S.M_X + 1] - M[h + S.M_X + 1]; }
  check('the four come to lie ' + S.MINE_SPREAD + ' m from the ball, to four sides', sm.length === 4 && far.every((x) => Math.abs(x - S.MINE_SPREAD) < 0.05) && Math.hypot(cx, cy) < 0.05, far.map((x) => x.toFixed(2)).join(' '));
  const at = sm[0]; for (const q of lying()) if (q !== at) M[q + S.M_T] = 0;
  const life0 = C[S.C_LIFE]; if (S.trackRay(tr, C[S.C_PX], C[S.C_PY], C[S.C_PZ] + 2, 0, 0, -1, 10, C[S.C_HINT])) C[S.C_PZ] += M[at + S.M_X + 2] - (C[S.C_PZ] + 2 - S.TR_HIT[0]); /* keep height over the road */ C[S.C_PX] = M[at + S.M_X]; C[S.C_PY] = M[at + S.M_X + 1]; C[S.C_VX] *= 0.3; C[S.C_VY] *= 0.3; btn[0] = 0; S.raceStep(race, btn, steer);
  { const r2 = start({ desc: [{ type: 4 }] }), M2 = r2.mines, n2 = () => { let n = 0, b = 0; for (let m = 0; m < S.MINE_MAX; m++) { if (M2[m * S.MINE_N + S.M_T] > 0) n++; if (M2[m * S.MINE_N + S.M_T] < 0) b++; } return [n, b]; };
    btn[0] = S.IN_MINE; S.raceStep(r2, btn, steer); btn[0] = S.IN_ACCEL; for (let i = 0; i < S.MINE_LIFE - 30; i++) S.raceStep(r2, btn, steer);
    const before = n2()[0]; let most = 0; for (let i = 0; i < 80; i++) { S.raceStep(r2, btn, steer); most = Math.max(most, n2()[1]); }
    check('ten seconds on, the ball and its four go off by themselves', before === 5 && n2()[0] === 0 && most >= 4, before + ' lying before, ' + n2()[0] + ' after'); btn[0] = 0; }
  check('a small one takes ' + S.MINE_HURT_S + ' of the armour', M[at + S.M_T] < 0 && life0 - C[S.C_LIFE] === S.MINE_HURT_S, (life0 - C[S.C_LIFE]).toFixed(1));
}
// ---- standing still and clean pilot laps: no armour lost
{
  const race = start(), C = race.cars, k = [0, 0];
  for (let i = 0; i < 60 * 40; i++) { S.pilotKeys(race, 0, k); btn[0] = k[0]; steer[0] = k[1]; S.raceStep(race, btn, steer); }
  check('forty seconds of the pilot cost no armour', C[S.C_LIFE] === race.life[0], C[S.C_LIFE].toFixed(1));
}
// ---- mine: laid, armed, explodes under a returning car
{
  const race = start({ desc: [{ type: 2 }] }), C = race.cars, M = race.mines;
  btn[0] = S.IN_ACCEL | S.IN_MINE; for (let i = 0; i < 50; i++) S.raceStep(race, btn, steer);
  let lying = 0; for (let m = 0; m < S.MINE_MAX; m++) if (M[m * S.MINE_N + S.M_T] > 0) lying++;
  check('held down, the key lays one mine every 0.3 s', lying === 3 && C[S.C_AMMO] === S.CAR_BASE.mines - 3, lying + ' lying, ' + C[S.C_AMMO] + ' left');
  check('the car that laid them drives on unhurt', C[S.C_LIFE] === race.life[0]);
  // back over the first of them
  btn[0] = 0; const life0 = C[S.C_LIFE], yaw0 = yawOf(C);
  for (let m = 1; m < S.MINE_MAX; m++) M[m * S.MINE_N + S.M_T] = 0; // remove the others
  C[S.C_PX] = M[S.M_X] + 0.2; C[S.C_PY] = M[S.M_X + 1] + 0.3; C[S.C_VX] *= 0.5; C[S.C_VY] *= 0.5;
  const protectedRace = S.raceMake({track:tr,cars:1,desc:[{type:2,module:'reflector'}]});
  S.raceLoad(protectedRace,S.raceSave(race));
  S.raceStep(protectedRace,btn,steer);
  check('Reflector absorbs a quarter of mine damage', life0-protectedRace.cars[S.C_LIFE]===race.desc[0].mineHurt*.75);
  S.raceStep(race, btn, steer);
  check('a mine under the car goes off and takes armour', M[S.M_T] < 0 && life0 - C[S.C_LIFE] === race.desc[0].mineHurt && C[S.C_VZ] > 3, (life0 - C[S.C_LIFE]).toFixed(0));
  check('the grip is lost', C[S.C_CLUTCH] > 0.3);
  let turned = 0, prev = yaw0, spun = 0;
  for (let i = 0; i < 23; i++) { S.raceStep(race, btn, steer); let dd = yawOf(C) - prev; dd = Math.atan2(Math.sin(dd), Math.cos(dd)); turned += dd; prev = yawOf(C); }
  const during = Math.abs(turned);
  for (let i = 0; i < 30; i++) { S.raceStep(race, btn, steer); let dd = yawOf(C) - prev; dd = Math.atan2(Math.sin(dd), Math.cos(dd)); spun += Math.abs(dd); prev = yawOf(C); }
  check('it is thrown into one turn, which ends with the grip back', during > 0.5 && during < 1.4 && spun < 0.12, `${(during * 57.3).toFixed(0)} deg while it lasts, ${(spun * 57.3).toFixed(1)} deg in the half second after`);
  for (let i = 0; i < 70; i++) S.raceStep(race, btn, steer);
  check('a blown mine is cleared away', M[S.M_T] === 0);
}
// ---- no armour: wreck, respawn after 2 s
{
  const race = start({ desc: [{ type: 2 }] }), C = race.cars;
  C[S.C_LIFE] = 1; C[S.C_WEAR] = 0.9; btn[0] = S.IN_MINE; for (let i = 0; i < 30; i++) S.raceStep(race, btn, steer);
  C[S.C_PX] = race.mines[S.M_X]; C[S.C_PY] = race.mines[S.M_X + 1]; btn[0] = 0; S.raceStep(race, btn, steer);
  const dead = C[S.C_DEAD];
  for (let i = 0; i < 125; i++) S.raceStep(race, btn, steer);
  check('a car with no armour is a wreck, then whole again on the road', dead > 1.9 && C[S.C_DEAD] === 0 && C[S.C_LIFE] === race.life[0] && C[S.C_WEAR] === 0 && C[S.C_TILE] >= 0, `gone for ${dead.toFixed(1)} s`);
}
// ---- Distance adjustment changes bot torque only, with several human slots.
{
  const speeds = [];
  for (const [level, armour, base, behind, ahead] of [[0, 2, .70, .05, .30], [1, 1.5, .775, .25, .20], [2, 1, .85, .45, .10]]) {
    const r = S.raceMake({ track: tr, cars: 3, seed, bots: [0, 1, 0], level }), C = r.cars;
    const at = (i, metres) => {
      const o = i * S.CAR_N, m = (metres + tr.len) % tr.len;
      let t = 0;
      while (t + 1 < tr.n && tr.sd[t+1] <= m) t++;
      C[o + S.C_LAST] = t; C[o + S.C_LASTX] = (m - tr.sd[t]) / tr.dl[t]; C[o + S.C_LAPS] = metres < 0 ? 0 : 1;
    };
    at(0, 400); at(2, 1000);
    const torque = (m, expected) => {
      at(1, m); S.raceBots(r);
      return Math.abs(r.kTorque[1] - expected) < 1e-5 && r.kTorque[0] === 1 && r.kTorque[2] === 1;
    };
    check('armour and torque at difficulty ' + level,
      r.life[0] === r.desc[0].life * armour && r.life[2] === r.life[0] && r.life[1] === r.desc[1].life &&
      torque(380, base) && torque(420, base) && torque(290, base + behind / 2) && torque(510, base - ahead / 2) &&
      torque(200, base + behind) && torque(650, base - ahead) && torque(890, base + behind / 2));
    at(0, -6);
    check('difficulty across first start crossing ' + level, torque(6, base));
    const solo = S.raceMake({ track: tr, cars: 1, seed, bots: [1], level, laps: 1, items: false, desc: [{ type: 3, nitro: 0 }] });
    const k = [0, 0], c = solo.cars;
    let sum = 0, ticks = 0;
    while (c[S.C_FIN] < 0 && solo.tick < 70 * S.SIM_HZ) {
      S.botKeys(solo, 0, k);
      S.raceStep(solo, [k[0]], [k[1]]);
      if (Math.abs(tr.kap[c[S.C_TILE]]) > .018) { sum += Math.hypot(c[S.C_VX], c[S.C_VY]); ticks++; }
    }
    speeds.push(sum / ticks);
  }
  check('corner pace follows the preset', speeds[0] < speeds[1] && speeds[1] < speeds[2], speeds.map(v => v.toFixed(2)).join(' '));
}
// Recover beside the central reverse pad without steering back across it.
{
  const track = S.trackMake(458000166, 3);
  for (const side of [-4, 4]) {
    const r = S.raceMake({ track, cars: 1, laps: 1, bots: [1], level: 0, desc: [{ type: 3 }] });
    const c = r.cars, keys = [0, 0];
    r.tick = S.RACE_COUNT;
    S.carPlace(r, 0, 393, .4, side);
    c[S.C_TILE] = c[S.C_HINT] = c[S.C_LAST] = 393;
    c[S.C_LAPS] = 1;
    for (let j = 0; j < 4 * S.SIM_HZ && c[S.C_TILE] < 405; j++) {
      S.botKeys(r, 0, keys);
      S.raceStep(r, [keys[0]], [keys[1]]);
    }
    check('Battle Tread clears reverse pad from rest on side ' + side, c[S.C_TILE] >= 405);
  }
}
// ---- pilot drives every car 3 laps cleanly
const lapTime = [];
for (let type = 0; type < S.CAR_TYPES.length; type++) {
  const race = S.raceMake({ track: tr, cars: 1, laps: 3, seed, desc: [{ type, driver: type }] }), C = race.cars, k = [0, 0];
  let wall = 0, lost = 0, tilt = 0; btn.fill(0); steer.fill(0);
  for (let t = 0; t < 60 * 60 * 4 && C[S.C_FIN] < 0; t++) { S.pilotKeys(race, 0, k); btn[0] = k[0]; steer[0] = k[1]; S.raceStep(race, btn, steer); if (C[S.C_FLAGS] & 8) wall++; if (C[S.C_DEAD] > 0) lost++; tilt = Math.max(tilt, Math.acos(Math.min(1, 1 - 2 * (C[S.C_QX] ** 2 + C[S.C_QY] ** 2))) * 57.3); }
  check(`${S.CAR_TYPES[type].name}: three laps by the pilot`, C[S.C_FIN] >= 0 && lost === 0 && wall < race.tick * 0.02 && tilt < 32, `${(race.tick / 60).toFixed(1)} s, on a wall ${wall} steps, lost ${lost}, most tilt ${tilt.toFixed(1)} deg, armour ${C[S.C_LIFE].toFixed(0)} of ${race.life[0].toFixed(0)}`); lapTime.push(race.tick / 60);
}
// ---- engine and side grip from rrr3d: first car weakest, tracked and hover cars quickest
{
  const D = S.CAR_TYPES.map((c, type) => S.carDesc({ type })), pull = D.map((d) => d.wheelTorque * (d.lead[0] + d.lead[1] + d.lead[2] + d.lead[3]) / d.mass);
  check('rrr3d chassis mass, driven wheels and rolling radii', D.every((d, i) =>
    d.mass === (i === 6 ? 2500 : 2000) && d.lead.join() === ([6, 7, 8].includes(i) ? '1,1,1,1' : '1,1,0,0') && d.driveR === [0.42947, 0.377869, 0.493731, 0.34, 0.34, 0.341597, 0.626865, 0.342, 0.352351, 0.34][i]));
  check('no car pulls less for its weight than the Mauler', pull.every((p) => p >= pull[0] - 1e-9), pull.map((p) => (p / pull[0]).toFixed(2)).join(' '));
  check('the Battle Tread pulls 1.4 times the Mauler, as 1400 to 1000', Math.abs(pull[3] / pull[0] - 1.4) < 0.01);
  check('steering grip follows the tyres, three quarters of it for the high-grip cars', D.every((d, t) => Math.abs(d.turnGrip / D[0].turnGrip - [2, 2, 2.25, 4.125, 4.5, 2.25, 3, 3, 3.5, 4.5][t] / 2) < 0.01), D.map((d) => d.turnGrip.toFixed(0)).join(' '));
  check('both high-grip cars beat the Mauler on the reference circuit', lapTime[3] < lapTime[0] && lapTime[4] < lapTime[0], lapTime.map((t) => t.toFixed(0)).join(' ') + ' s');
}
// Fixed engine, no traffic or pickups, measure bot speed in tight bends.
{
  const track = S.trackMake(20261207), speeds = [];
  for (let tyre = 0; tyre < 3; tyre++) for (let type = 0; type < 5; type++) {
    const desc = { type, nitro: 0 };
    const lat = S.carDesc({ type }).latTire;
    desc.latTire = [lat[0], lat[1] + tyre * (type < 3 ? 0.5 : 0.25), lat[2], type === 3 ? [2.25, 2.6, 3][tyre] : lat[3] + tyre * 0.5];
    const race = S.raceMake({ track, cars: 1, laps: 1, bots: [1], level: 2, items: false, desc: [desc] });
    const C = race.cars, keys = [0, 0];
    let ticks = 0, speed = 0, walls = 0;
    for (let t = 0; t < 70 * S.SIM_HZ && C[S.C_FIN] < 0; t++) {
      S.botKeys(race, 0, keys);
      S.raceStep(race, [keys[0]], [keys[1]]);
      if (C[S.C_FLAGS] & 8) walls++;
      if (Math.abs(track.kap[C[S.C_TILE]]) > 0.018) {
        speed += Math.hypot(C[S.C_VX], C[S.C_VY]);
        ticks++;
      }
    }
    check(S.CAR_TYPES[type].name + ' clean cornering, tyre ' + (tyre + 1), C[S.C_FIN] >= 0 && ticks > 0 && walls === 0, (speed / ticks).toFixed(2) + ' m/s, walls ' + walls);
    speeds.push(speed / ticks);
  }
  for (let i = 0; i < 5; i++) check(S.CAR_TYPES[i].name + ' faster bends with each grip upgrade alone', speeds[i] < speeds[i + 5] && speeds[i + 5] < speeds[i + 10]);
  check('tracked and hover bots exploit their grip in bends', Math.min(speeds[3], speeds[4]) > speeds[0] * 1.2);
}
for (const [type,c] of S.CAR_TYPES.entries()) {
  const extras = [0,1,2,3].map(id=>({id,n:2})), r = start({cars:2, desc:[{type,extras}]}), C = r.cars;
  const count = [0,1,2,2,2,2,3,3,0,2][type];
  check(c.name + ' garage capacity in simulation', r.desc[0].extras.length === count);
  if (count < 3) continue;
  const a = S.C_EXTRA + 4, prev = C.slice();
  C[S.C_GUN] = C[S.C_EXTRA] = C[S.C_EXTRA+2] = 0;
  prev.set(C); btn[0] = S.IN_FIRE; S.raceStep(r,btn,steer);
  let cues = 0; S.raceEvents(r,prev,0,e=>{if(e===S.EV_SHOT) cues++});
  check(c.name + ' third mount fires alone, with one event', C[a]===1 && C[a+1]>0 && cues===1 && r.shots[S.S_SLOT]===3);
  const saved = S.raceSave(r); C[a] = 0; S.raceLoad(r,saved);
  check(c.name + ' third mount survives a snapshot', C[a]===1 && C[a+1]>0);
  S.carPlace(r,0,0,.5,0); C[S.C_LAST]=tr.n-1; C[S.C_LAPS]=1; S.raceProgress(r,0);
  check(c.name + ' third mount refills at lap crossing', C[a]===2);
}
// Campaign mounts: shared input, independent clocks and charge pools.
{
  const extras = [{ id:0, n:3 }, { id:5, n:2 }];
  const r = start({ desc:[{ type:2, extras }] }), C = r.cars, a = S.C_EXTRA;
  C[S.C_GUN] = 1;
  btn[0] = S.IN_FIRE;
  S.raceStep(r, btn, steer);
  check('one volley fires all ready mounts', !C[S.C_GUN] && C[a] === 2 && C[a+2] === 1);
  for (let t = 0; t < 6; t++) S.raceStep(r, btn, steer);
  check('empty main and cooling Crusher do not block Pulser', C[a] === 1 && C[a+2] === 1);
  S.carPlace(r,0,0,.5,0);
  C[S.C_LAST] = tr.n - 1; C[S.C_LAPS] = 1;
  S.raceProgress(r,0);
  check('refill respects purchased capacities', C[a] === 3 && C[a+2] === 2);
}
{
  const type = S.CAR_TYPES.findIndex(c => c.id === 'devildriver');
  const r = start({cars:3, desc:[{type}]}), C = r.cars, yaw = yawOf(C);
  S.carClutch(r,0,2);
  check('Doom Driver resists spinouts and applies engine torque per contact', !C[S.C_CLUTCH] && r.desc[0].wheelTorque === 800);
  for (let j=1;j<=2;j++) {
    const b=j*S.CAR_N;
    C[b+S.C_PX]=C[S.C_PX]+10*j*Math.cos(yaw); C[b+S.C_PY]=C[S.C_PY]+10*j*Math.sin(yaw);
    C[b+S.C_PZ]=C[S.C_PZ]; C[b+S.C_LIFE]=100;
  }
  S.shotFire(r,0,-1);
  for(let k=0;k<45;k++) S.shotsStep(r);
  const hits=[1,2].map(j=>100-C[j*S.CAR_N+S.C_LIFE]);
  check('Doom Driver wave passes both cars and applies contact damage', hits.every(x=>x>17 && x<19),hits.join('/'));
}
{
  const r=start({desc:[{type:6}]}), C=r.cars, d=r.desc[0];
  // Level the truck and the start straight, then measure pitch and reach.
  r.track={...tr, quad:tr.quad.map((v,i)=>i%3===2 ? 0 : v)};
  C[S.C_QX]=C[S.C_QY]=0;
  const yaw=Math.atan2(tr.dy[C[S.C_TILE]],tr.dx[C[S.C_TILE]]);
  C[S.C_QZ]=Math.sin(yaw/2); C[S.C_QW]=Math.cos(yaw/2);
  C[S.C_PZ]=d.restZ;
  S.shotFire(r,0); S.shotsStep(r);
  for (const q of [0,S.SHOT_N]) {
    const v=q+S.S_V, flat=Math.hypot(r.shots[v],r.shots[v+1]);
    const pitch=Math.atan2(-r.shots[v+2],flat)*180/Math.PI;
    check('Frost maintains emitter height and reaches 15.85 m at 7.5 degrees',
      Math.abs(r.shots[q+S.S_X+2]-2.08627)<1e-5 && Math.abs(pitch-7.5)<1e-4 && Math.abs(flat-15.85)<.01,flat);
  }
}
{
  // No car fits between the two visible beams.
  const r=start({cars:2,desc:[{type:6},{type:2}]}), C=r.cars, b=S.CAR_N, yaw=yawOf(C);
  for (const o of [0,b]) {
    C[o+S.C_QX]=C[o+S.C_QY]=0;
    C[o+S.C_QZ]=Math.sin(yaw/2); C[o+S.C_QW]=Math.cos(yaw/2);
  }
  C[b+S.C_PX]=C[S.C_PX]+10*Math.cos(yaw);
  C[b+S.C_PY]=C[S.C_PY]+10*Math.sin(yaw);
  const life=C[b+S.C_LIFE];
  S.shotFire(r,0); S.shotsStep(r);
  check('Frost grazes both edges of a centred Aeroblade for one damage tick',
    r.shots[S.S_TARGET]===1 && r.shots[S.SHOT_N+S.S_TARGET]===1 &&
    Math.abs(life-C[b+S.C_LIFE]-31*S.SIM_DT)<1e-6);
  C[b+S.C_PX]-=1.7*Math.sin(yaw); C[b+S.C_PY]+=1.7*Math.cos(yaw);
  S.shotsStep(r);
  check('Frost misses a car beyond the visible beam width',
    r.shots[S.S_TARGET]===-1 && r.shots[S.SHOT_N+S.S_TARGET]===-1);
}
{
  const r=start({cars:3,desc:[{type:6}]}), C=r.cars, yaw=yawOf(C), b=S.CAR_N;
  function place(j,dist) {
    C[j*b+S.C_PX]=C[S.C_PX]+dist*Math.cos(yaw);
    C[j*b+S.C_PY]=C[S.C_PY]+dist*Math.sin(yaw);
    C[j*b+S.C_PZ]=C[S.C_PZ]; C[j*b+S.C_LIFE]=100;
  }
  place(1,14); place(2,9);
  const ammo=C[S.C_GUN];
  S.shotFire(r,0);
  for(let t=0;t<S.SIM_HZ;t++) S.shotsStep(r);
  check('Frost uses one charge and hits only the nearest car for one second',
    C[S.C_GUN]===ammo-1 && C[b+S.C_LIFE]===100 && Math.abs(C[2*b+S.C_LIFE]-69)<1e-6,C[2*b+S.C_LIFE]);
  S.shotsStep(r);
  check('Frost beam expires',r.shots[S.S_T]===0);
  const q=new Uint32Array(S.raceQSize(r));
  S.raceSaveQ(r,q); C[2*b+S.C_FROST]=0; S.raceLoadQ(r,q);
  check('Frost survives network snapshots',C[2*b+S.C_FROST]===S.SIM_HZ);
  place(2,40); S.shotFire(r,0); S.shotsStep(r);
  check('Frost ignores distant targets',C[2*b+S.C_LIFE]===100);
  C[S.C_DEAD]=1; S.shotsStep(r);
  check('Frost ends on wreck',!r.shots[S.S_T]);
}
{
  const r=start({cars:2,desc:[{type:6}]}), C=r.cars, b=S.CAR_N, yaw=yawOf(C);
  C[b+S.C_PX]=C[S.C_PX]+10*Math.cos(yaw); C[b+S.C_PY]=C[S.C_PY]+10*Math.sin(yaw);
  C[b+S.C_VX]=36*Math.cos(yaw); C[b+S.C_VY]=36*Math.sin(yaw);
  btn[0]=S.IN_FIRE;
  S.raceStep(r,btn,steer); btn[0]=0;
  const speed=()=>Math.hypot(C[b+S.C_VX],C[b+S.C_VY],C[b+S.C_VZ]);
  check('Frost caps velocity on contact',Math.abs(speed()-20)<1e-6 && C[b+S.C_FROST]===S.SIM_HZ-1,speed());
  C[b+S.C_VX]=C[b+S.C_VY]=0;
  S.raceStep(r,btn,steer);
  check('Frost does not accelerate slow cars or refresh while active',speed()<2 && C[b+S.C_FROST]===S.SIM_HZ-2);
  for(let t=2;t<S.SIM_HZ;t++) S.raceStep(r,btn,steer);
  check('Frost timer expires after one second',C[b+S.C_FROST]===0);
}
{
  const r=start({cars:2,desc:[{type:7}]}), C=r.cars, b=S.CAR_N, yaw=yawOf(C);
  S.shotFire(r,0);
  const x=r.shots[S.S_X], y=r.shots[S.S_X+1], z=r.shots[S.S_X+2];
  C[b+S.C_PX]=x-1.75*Math.sin(yaw); C[b+S.C_PY]=y+1.75*Math.cos(yaw);
  C[b+S.C_PZ]=z-.5; C[b+S.C_LIFE]=100;
  S.shotsStep(r);
  check('Sonar misses the adjacent lane',C[b+S.C_LIFE]===100);
  C[b+S.C_PX]=x+1.2*Math.cos(yaw); C[b+S.C_PY]=y+1.2*Math.sin(yaw);
  const velocity=[30*Math.cos(yaw),30*Math.sin(yaw),0];
  C.set(velocity,b+S.C_VX);
  S.shotsStep(r);
  check('Sonar integrates 110 damage per second of contact',Math.abs(100-C[b+S.C_LIFE]-110*S.SIM_DT)<1e-6);
  for(let k=0;k<15;k++) S.shotsStep(r);
  check('Sonar rocks the target without changing its velocity',
    velocity.every((v,k)=>C[b+S.C_VX+k]===v) && Math.hypot(C[b+S.C_WX],C[b+S.C_WY])>0);
}
{
  const extras = [0,8,9].map(id=>({id,n:3}));
  const r = start({desc:[{type:6,extras}]}), C = r.cars, a = S.C_EXTRA;
  check('Hyper Blaster and Resonator fit alongside a conventional item bought first',
    r.desc[0].extras.map(m=>m.id).join() === '9,8,0');
  C[S.C_GUN] = 0; btn[0] = S.IN_FIRE;
  S.raceStep(r,btn,steer);
  check('Both fire on the same input', C[a]===2 && C[a+2]===2);
  for (let t=0;t<S.SIM_HZ/10;t++) S.raceStep(r,btn,steer);
  check('Hyper Blaster fires twice as often as Resonator', C[a]===2 && C[a+2]===1);
  const limited = start({desc:[{type:6,extras,module:'reflector'}]});
  check('Reflector reserves the last mount', limited.desc[0].extras.length===2);
}
{
  const r = start({desc:[{type:1,module:'droid'}]}), C = r.cars, hp = S.C_LIFE;
  C[hp] -= 7;
  for (let t=1;t<S.SIM_HZ;t++) S.raceStep(r,btn,steer);
  check('Droid waits a full second', C[hp]===r.life[0]-7);
  const state = S.raceSave(r), prev = C.slice(), events = [];
  S.raceStep(r,btn,steer);
  S.raceEvents(r,prev,0,e=>events.push(e));
  check('Droid restores 5 armour silently', C[hp]===r.life[0]-2 && !events.includes(S.EV_BONUS));
  S.raceLoad(r,state); S.raceStep(r,btn,steer);
  check('Droid timer survives state restore', C[hp]===r.life[0]-2);
  for (let t=0;t<S.SIM_HZ;t++) S.raceStep(r,btn,steer);
  check('Droid caps repairs at max armour', C[hp]===r.life[0]);
  S.raceLoad(r,state); C[hp]=0; S.raceStep(r,btn,steer);
  check('Droid cannot revive a wreck', C[hp]===0 && C[S.C_DEAD]>0 && !C[S.C_REPAIR]);
}
{
  const r = start({cars:2,money:true,desc:[{type:3},{type:1,module:'reflector'}]});
  const hp = S.CAR_N+S.C_LIFE;
  const C = r.cars, yaw = yawOf(C);
  C[S.CAR_N+S.C_PX] = C[S.C_PX]+3.7*Math.cos(yaw);
  C[S.CAR_N+S.C_PY] = C[S.C_PY]+3.7*Math.sin(yaw);
  C[S.CAR_N+S.C_PZ] = C[S.C_PZ];
  C[S.C_VX] = 18*Math.cos(yaw); C[S.C_VY] = 18*Math.sin(yaw);
  S.carsHit(r);
  check('Reflector leaves car collisions unchanged', r.life[1]-C[hp]===S.CARS_HURT);
  r.cars[hp] = 16;
  S.equipmentHit(r,0,1,20);
  check('Reflector applies before knockout credit', r.cars[hp]===1 && !r.knockouts[0] && !r.money[0]);
  S.equipmentHit(r,0,1,20);
  check('Reflector still allows lethal damage', !r.cars[hp] && r.knockouts[0]===1 && r.money[0]===S.MONEY_WRECK);
}
for (const [id,g] of S.EXTRA_GUNS.entries()) {
  const r = start({ cars:4, desc:[{type:g.heavy?3:2, extras:[{id,n:1}]}] }), C = r.cars;
  const yaw = yawOf(C);
  for (let j = 1; j <= 3; j++) {
    const b = j*S.CAR_N, dist = (g.reach ? 5 : 18) + (j-1)*7;
    C[b+S.C_PX] = C[S.C_PX] + dist*Math.cos(yaw);
    C[b+S.C_PY] = C[S.C_PY] + dist*Math.sin(yaw);
    C[b+S.C_PZ] = C[S.C_PZ]; C[b+S.C_LIFE] = 100;
  }
  S.shotFire(r,0,0);
  for (let t=0;t<90;t++) S.shotsStep(r);
  const lost = [1,2,3].map(j=>100-C[j*S.CAR_N+S.C_LIFE]);
  check(g.name + ' connects', lost[0] > 0, lost.join('/'));
  if (g.heavy) check(g.name + ' deals 20 to the first target only', lost.join()==='20,0,0');
  if (g.chain) check('phase pulse hits distinct cars with diminishing damage',
    lost.every((v,i)=>Math.abs(v-g.hurt/(i+1))<1e-6));
}
process.exit(bad ? 1 : 0);
