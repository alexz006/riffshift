// Sim gate (npm test), PASS/FAIL lines: node test/sim.test.mjs [seed] [-v]
import * as S from '../../server/sim.mjs';

const seed = +(process.argv.find((a) => /^\d+$/.test(a)) || 20261207), verbose = process.argv.includes('-v');
let failed = 0;
const check = (ok, name, note = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (note ? '  ' + note : '')); if (!ok) failed++; };
const { CAR_N, C_PX, C_PY, C_PZ, C_VX, C_VY, C_VZ, C_LAPS, C_FIN, C_BEST, C_FLAGS, C_HIT, C_GEAR, C_DEAD, C_QX, C_QY, C_QZ, C_QW, C_TILE, SIM_HZ } = S;

S.PLANETS.forEach(({ name }, i) => {
  check([S.BOSS_CARS[i], ...S.PLANET_RIVALS[i]].every(t => S.carOn(t, i)), name + ' rival cars available');
  const cars = S.CAR_TYPES.filter((_, t) => S.carOn(t, i));
  check(cars.map(c => c.id).join() === ['marauder', 'dirtdevil', 'airblade', 'guseniza', 'podushka'].slice(0, [3, 3, 4, 4, 5, 5][i]).concat('manticora', i >= 3 ? ['monstertruck'] : [], i >= 5 ? ['devildriver'] : [], 'mustang', i >= 4 ? ['xCar'] : []).join(), name + ' car selection');
});

{
  const type = S.CAR_TYPES.findIndex(c => c.id === 'mustang');
  const d = S.carDesc({ type });
  check(d.driven === 4 && d.maxTorque === 1200 + 300 && d.wheelTorque === 1500 && d.life === 80 && d.tireSpring === 8, 'Mustang fixed third-tier equipment');
  check(S.DRIVERS.every((_, driver) => {
    const c = S.carDesc({ type, driver });
    return !c.mines && !c.gun.n && !c.nitro;
  }), 'Mustang stays unarmed with every pilot');
}

for (const [id, scale] of [['monstertruck', .9021], ['devildriver', .96]]) {
  const type = S.CAR_TYPES.findIndex(c => c.id === id);
  const original = S.carDesc({ type, modelScale: 1 }), d = S.carDesc({ type });
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  const scaledHeight = (a, b) => near(a + d.restZ, (b + original.restZ) * scale);
  check(d.modelScale === scale && d.out.every((v, i) => near(v, original.out[i] * scale)) &&
    near(d.hx, original.hx * scale) && near(d.hy, original.hy * scale) &&
    scaledHeight(d.z0, original.z0) && scaledHeight(d.z1, original.z1), id + ' scaled collision bounds');
  check(d.gun.at.every(([x,y,z], i) => {
    const [u,v,w] = original.gun.at[i];
    return near(x, u * scale) && near(y, v * scale) && scaledHeight(z, w);
  }), id + ' mounts follow the model');
  check(d.ii.every((v, i) => v === original.ii[i]) && d.wheelTorque === original.wheelTorque &&
    d.restZ === original.restZ && d.travel === original.travel, id + ' retains inertia, torque and suspension');
}

// Car contacts are independent of wall, tyre and weapon dimensions.
{
  const index = id => S.CAR_TYPES.findIndex(c => c.id === id);
  const n = CAR_N, test = (first, second, x, y, angle, speed) => {
    const desc = [first, second].map(id => S.carDesc(S.netDesc(index(id))));
    const cars = new Float64Array(2*n);
    cars[C_QW] = 1; cars[n+C_QZ] = Math.sin(angle/2); cars[n+C_QW] = Math.cos(angle/2);
    cars[C_PZ] = desc[0].restZ; cars[n+C_PZ] = desc[1].restZ;
    cars[n+C_PX] = x; cars[n+C_PY] = y; cars[C_VX] = speed;
    cars[S.C_LIFE] = cars[n+S.C_LIFE] = 100;
    const r = { n:2, cars, desc };
    S.carsHit(r);
    return r;
  };
  for (const side of [-1,1]) {
    const push = x => test('mustang', 'xCar', x, 0, side*Math.PI/2, 10);
    const free = push(3.35).cars;
    check(free[C_VX] === 10 && free[n+C_PX] === 3.35 && !free[C_HIT], 'Mustang clears the empty space at zCar door ' + side);
    const r = push(3.27), C = r.cars;
    // At right angles the bumper meets the two arches at ~3.284 m.
    check(Math.abs(C[n+C_PX]-C[C_PX]-3.284) < .005 && C[n+C_VX] > 0 &&
      Math.abs(C[S.C_WZ])+Math.abs(C[n+S.C_WZ]) < 1e-8, 'centred door push without artificial yaw ' + side);
    S.carsHit(r);
    check(C[n+S.C_LIFE] === 100-S.CARS_HURT && C[n+S.C_WEAR+(side>0?2:3)] > 0,
      'one damage event across both arches on the struck side ' + side);
  }
  check(!test('guseniza','guseniza',4.05,2.52,0,10).cars[C_HIT], 'clearance at the trimmed corners of two Battle Treads');
  check(S.carHulls.every(parts => parts.every(poly => poly.every(p =>
    poly.every(q => (q.x-p.x)*p.nx+(q.y-p.y)*p.ny <= 1e-9)))), 'each contact section is convex');
  const angles = [0, Math.PI/4, Math.PI/2, Math.PI];
  let valid = true;
  for (const {id:a} of S.CAR_TYPES) for (const {id:b} of S.CAR_TYPES) for (const angle of angles) {
    // Approach from outside.
    let r, x = 5;
    do { x -= .05; r = test(a,b,x,.15,angle,2); } while (x > 2 && r.cars[n+C_PX] === x);
    const C = r.cars;
    const d = C[n+C_PX]-C[C_PX], e = C[n+C_PY]-C[C_PY];
    S.carsHit(r);
    valid &&= C[C_HIT] > 0 && C.every(Number.isFinite) &&
      Math.hypot(C[n+C_PX]-C[C_PX]-d,C[n+C_PY]-C[C_PY]-e) < .001;
  }
  check(valid, 'all model pairs separate in one step at four headings');

  // Respawn over another car, then check the remaining overlap.
  const clear = (a,b,x,y,angle) => {
    const r = test(a,b,x,y,angle,0), C = r.cars;
    const A = S.contactParts(C,0,r.desc[0].type), B = S.contactParts(C,n,r.desc[1].type);
    const dx = C[n+C_PX]-C[C_PX], dy = C[n+C_PY]-C[C_PY];
    return Math.hypot(dx-x,dy-y) < 3.8 && A.parts.every(p =>
      B.parts.every(q => S.partGap(p,q,dx,dy) >= -.001));
  };
  check(clear('dirtdevil','marauder',.416,-.21,-.209) && clear('mustang','dirtdevil',.06,-.557,.516)
    && clear('dirtdevil','xCar',.733,.05,-.042) && clear('manticora','dirtdevil',.961,.147,.02),
    'overlapping sections do not trap respawned cars');
  check(S.CAR_TYPES.every(({id:a}) => S.CAR_TYPES.every(({id:b}) =>
    [...angles,.17,-.41,1.8].every(yaw => [0,.5,1,1.5].every(d => clear(a,b,d*.8,-d*.6,yaw))))),
    'occupied respawn: all model pairs clear even at identical centres');
}

// Acceleration, top speed, jumping and handling in guide order.
for (const [name, expected] of Object.entries({
  'Blake Saunders': '1100', Cyberfalcon: '1010', 'Ivan Zephyr': '0110',
  'Katrina Lynx': '0011', 'Jack Badrocks': '1001', Tarkin: '0101', Olrik: '1101'
})) {
  const driver = S.DRIVERS.findIndex(d => d.name === name);
  check(S.CAR_TYPES.every((_, type) => {
    const base = S.carDesc({ type }), d = S.carDesc({ type, driver });
    return [d.launch > 1, d.drag < base.drag, d.airGravity < 1, d.turnGrip > base.turnGrip].map(Number).join('') === expected
      && d.life === base.life && d.brakeTorque === base.brakeTorque && d.maxTorque === base.maxTorque;
  }), name + ' skills');
}

// Compare top speed with and without air resistance on the same straight.
{
  const track = S.trackMake(20261207);
  S.CAR_TYPES.forEach(({ name }, type) => {
    const r = S.raceMake({ track, cars: 1, items: false, desc: [{ type }] }), C = r.cars;
    S.carPlace(r, 0, 0, 0.5, 0);
    r.tick = S.RACE_COUNT + 1;
    const x = C[C_PX], y = C[C_PY];
    const step = (boost) => {
      C[C_PX] = x; C[C_PY] = y;
      S.raceStep(r, [S.IN_ACCEL | boost], [0]);
    };
    for (let i = 0; i < 20 * SIM_HZ; i++) step(0);
    const speed = () => Math.hypot(C[C_VX], C[C_VY]);
    const cruise = speed();
    check(r.desc[0].drag === [2, 2.5, 1.7, 3, 1.9, 2.9, 2.4, 2.45, 2.85, 1.9][type] && cruise > 48 && C[C_GEAR] >= 4,
      name + ' passes the former tyre limits with drag');
    const free = S.raceMake({ track, cars: 1, items: false, desc: [{ type, drag: 0 }] });
    S.carPlace(free, 0, 0, 0.5, 0);
    free.tick = S.RACE_COUNT + 1;
    // Compare at the same elapsed time.
    for (let i = 0; i < 20 * SIM_HZ; i++) {
      free.cars[C_PX] = x; free.cars[C_PY] = y;
      S.raceStep(free, [S.IN_ACCEL], [0]);
    }
    check(free.cars[C_GEAR] === 5 && Math.hypot(free.cars[C_VX], free.cars[C_VY]) > cruise,
      name + ' reaches fifth without drag');
    let peakStep = 0;
    for (let i = 0; i < r.desc[0].nitroPush * SIM_HZ; i++) {
      const prev = speed();
      step(i === 0 ? S.IN_BOOST : 0);
      peakStep = Math.max(peakStep, speed() - prev);
    }
    if (!r.desc[0].nitro) check(peakStep < .1 && Math.abs(speed() - cruise) < .5, name + ' cannot boost with fixed equipment');
    else check(peakStep < 0.8 && speed() - cruise > 8, name + ' smooth boost with air resistance');
  });
}

// Cornering on one flat tile, without banking, walls and driver bonuses.
{
  const track = { n: 1, quad: [-500, 500, 0, -500, -500, 0, 500, -500, 0, 500, 500, 0],
    px: [-500], py: [0], dx: [1], dy: [0], dl: [1000], nrm: [0, 0, 1, 0, 0, 1], gap: [0], under: [0] };
  S.CAR_TYPES.forEach(({ name, id }, type) => {
    const d = S.carDesc({ type });
    const centred = id === 'guseniza' || id === 'podushka';
    check(d.steer.join() === (centred ? '0,0,0,0' : '1,1,0,0'), name + ' steering contacts');
    for (const speed of [20, -8]) for (const steer of [-127, 127]) {
      const C = new Float64Array(CAR_N);
      C[C_QW] = 1; C[C_PZ] = d.restZ; C[C_FLAGS] = 3; C[S.C_HINT] = -1; C[C_VX] = speed;
      S.carStep({ cars: C, desc: [d], track }, 0, 0, steer);
      // Remove translation from velocity, leaving the displacement from yaw.
      const dx = C[C_PX] - C[C_VX] / SIM_HZ, dy = C[C_PY] - C[C_VY] / SIM_HZ;
      const turned = C[C_QZ] * speed * steer > 0;
      check(turned && (centred ? Math.hypot(dx, dy) < 1e-10 : dy * C[C_QZ] > 0),
        name + ' steering pivot at ' + speed + ' m/s, input ' + steer);
    }
    check(d.travel === [0.30, 0.20, 0.25, 0.10, 0.10, 0.25, 0.65, 0.40, 0.20, 0.10][type], name + ' RRR3D suspension travel');
    if (type === 1 || type === 2) check(d.damper === 6000, name + ' retains damping');
    const oldHeight = d.wheelR + 0.30 - 5 / 70 - 0.559;
    check(Math.abs(d.restZ - oldHeight) < 1e-6, name + ' ride height');
    let peak = 0, lift = 0;
    for (const steer of [-127, 127, 55]) {
      const C = new Float64Array(CAR_N), race = { cars: C, desc: [d], track };
      C[C_QW] = 1; C[C_PZ] = d.restZ; C[S.C_HINT] = -1;
      for (let t = 0; t < 2 * SIM_HZ; t++) S.carStep(race, 0, 0, 0);
      for (let t = 0; t < 10 * SIM_HZ && C[C_VX] < 30; t++) S.carStep(race, 0, S.IN_ACCEL, 0);
      check(C[C_VX] >= 30, name + ' reaches 108 km/h before steering ' + steer);
      let off = 0;
      for (let t = 0; t < SIM_HZ; t++) {
        S.carStep(race, 0, S.IN_ACCEL, steer);
        const x = C[C_QX], y = C[C_QY], z = C[C_QZ], w = C[C_QW];
        peak = Math.max(peak, Math.abs(Math.atan2(2 * (y * z + w * x), 1 - 2 * (x * x + y * y))) * 180 / Math.PI);
        if (C.subarray(S.C_SUSP, S.C_SUSP + 4).some(drop => drop >= d.travel)) off++;
      }
      lift = Math.max(lift, off);
    }
    check(peak < [3, 2.5, 4, 1.6, 1.5, 3, 3, 3, 3, 1.6][type] && lift < SIM_HZ * 0.15,
      name + ' cornering stability', peak.toFixed(2) + ' deg, wheel lift ticks ' + lift);
  });
}

// ---- the track
const tr = S.trackMake(seed);
{
  const crossing = S.trackMake(1591331398, 3);
  const n = crossing.n, near = (i, x, y) => { for (let k = -14; k <= 14; k++) if (S.trackOver(crossing, (i + k + n) % n, x, y, 0)) return true; return false; };
  let rays = 0, held = 0, corners = 0, phantom = 0;
  for (let i = 0; i < n; i++) {
    const o = crossing.crossRoad[i], j = (i + 1) % n; if (o < 0) continue;
    // side below 1 is on the road, above 1 is beside it
    for (const side of [-1.2, -.8, 0, .8, 1.2]) for (const c of [.1, .5, .9]) {
      const x = crossing.px[i] + (crossing.px[j] - crossing.px[i]) * c - crossing.dy[i] * side * crossing.w[i];
      const y = crossing.py[i] + (crossing.py[j] - crossing.py[i]) * c + crossing.dx[i] * side * crossing.w[i];
      const off = Math.abs(side) > 1; if (off && (near(i, x, y) || near(o, x, y))) continue;
      for (const hint of [i, o]) {
        const hit = S.trackRay(crossing, x, y, S.trackSheetZ(crossing, i, x, y) + 2, 0, 0, -1, 4, hint);
        if (off) { corners++; if (hit) phantom++; } else { rays++; if (hit) held++; }
      }
    }
  }
  check(rays > 0 && held === rays, 'wheel support across both arms of a level crossing', held + ' of ' + rays);
  check(corners > 0 && !phantom, 'no phantom pavement beyond the crossing corner', phantom + ' of ' + corners);
}
{
  const r = S.raceMake({ track: tr, cars: 2, money: true });
  const C = r.cars;
  C[CAR_N + S.C_LIFE] = 5;
  S.rewardWreck(r, 0, 1, 4);
  S.rewardWreck(r, 0, 1, 5);
  check(r.money[0] === 1000 && S.MONEY_PICK === 2000, 'classic wreck and pickup rewards');
  C[S.C_LAST] = C[CAR_N + S.C_LAST] = 1;
  C[C_LAPS] = 2;
  C[CAR_N + C_LAPS] = 1;
  S.rewardLaps(r);
  S.rewardLaps(r);
  check(r.money[0] === 6000, 'pay once per full lap gained');
}
{
  let rmin = 1e9, slope = 0, bank = 0;
  for (let i = 0; i < tr.n; i++) { rmin = Math.min(rmin, 1 / Math.max(Math.abs(tr.kap[i]), 1e-9)); slope = Math.max(slope, Math.abs(tr.pz[(i + 1) % tr.n] - tr.pz[i]) / tr.dl[i]); bank = Math.max(bank, Math.abs(tr.bank[i])); }
  console.log(`track ${seed}: ${tr.n} tiles, ${tr.len.toFixed(0)} m, tightest radius ${rmin.toFixed(1)} m, steepest ${(Math.atan(slope) * 57.3).toFixed(1)} deg, banking ${(bank * 57.3).toFixed(1)} deg, jump at tile ${tr.hump}, heights ${tr.zmin.toFixed(1)}..${tr.zmax.toFixed(1)}`);
  check(tr.len > S.STAGES[0].len[0] && tr.len < S.STAGES[0].len[1], 'track length');
  check(rmin > S.TRACK_HW * 2, 'bends leave an inner edge', rmin.toFixed(1));
  // centre and edge points found by tile search and ray
  let lost = 0;
  for (let i = 0; i < tr.n; i++) for (const side of [-0.97, 0, 0.97]) for (const c of [0.02, 0.5, 0.98]) {
    const j = (i + 1) % tr.n, x = tr.px[i] + (tr.px[j] - tr.px[i]) * c - tr.dy[i] * side * tr.hw, y = tr.py[i] + (tr.py[j] - tr.py[i]) * c + tr.dx[i] * side * tr.hw, z = tr.pz[i] + (tr.pz[j] - tr.pz[i]) * c;
    const t = S.trackFind(tr, x, y, z, -1);
    if (t < 0 || !S.trackRay(tr, x, y, z + 5, 0, 0, -1, 10, t)) lost++;
  }
  check(lost === 0, 'the road is whole under every tile', lost + ' points lost');
  const b = S.trackMake(seed); let same = b.n === tr.n; for (let i = 0; same && i < tr.n * 12; i++) same = b.quad[i] === tr.quad[i];
  check(same, 'the same seed gives the same track');
}

// ---- pilot-driven race
const drive = (laps, hook) => {
  const race = S.raceMake({ track: tr, cars: 1, laps, seed }), btn = new Uint8Array(1), steer = new Int8Array(1), k = [0, 0];
  const log = [];
  for (let t = 0; t < SIM_HZ * 60 * 6 && race.cars[C_FIN] < 0; t++) {
    S.pilotKeys(race, 0, k); btn[0] = k[0]; steer[0] = k[1];
    log.push(k[0], k[1]);
    S.raceStep(race, btn, steer);
    if (hook) hook(race, t);
  }
  return { race, log };
};
{
  const st = { top: 0, wall: 0, air: 0, airMax: 0, airNow: 0, dead: 0, lowZ: 1e9, tilt: 0, stand: 0, t0: -1, t100: -1 };
  let lapAt = [];
  const { race, log } = drive(3, (r, t) => {
    const C = r.cars, v = Math.hypot(C[C_VX], C[C_VY], C[C_VZ]);
    if (!S.raceGo(r)) { if (t > 60) st.stand = Math.max(st.stand, v); return; }
    if (st.t0 < 0) st.t0 = t; if (st.t100 < 0 && v >= 27.78) st.t100 = t;
    st.top = Math.max(st.top, v); if (C[C_FLAGS] & 8) st.wall++;
    if (!(C[C_FLAGS] & 1)) { st.air++; st.airNow++; st.airMax = Math.max(st.airMax, st.airNow); } else st.airNow = 0;
    if (C[C_DEAD] > 0) st.dead++;
    if (C[C_LAPS] > lapAt.length) lapAt.push(t);
    const up = 1 - 2 * (C[C_QX] ** 2 + C[C_QY] ** 2); st.tilt = Math.max(st.tilt, Math.acos(Math.min(1, up)) * 57.3);
    if (verbose && t % 30 === 0) console.log(`  t ${(t / 60).toFixed(1)} tile ${C[C_TILE]} v ${v.toFixed(1)} gear ${C[C_GEAR]} z ${C[C_PZ].toFixed(2)} flags ${C[C_FLAGS]}`);
  });
  const C = race.cars, laps = lapAt.slice(1).map((t, i) => ((t - lapAt[i]) / 60).toFixed(2));
  console.log(`pilot: finished ${C[C_FIN] >= 0} in ${(race.tick / 60).toFixed(1)} s, laps ${laps.join(' ')} s, top ${st.top.toFixed(1)} m/s (${(st.top * 3.6).toFixed(0)} km/h), 0-100 km/h ${((st.t100 - st.t0) / 60).toFixed(2)} s, steps on a wall ${st.wall}, in the air ${st.air} (longest ${(st.airMax / 60).toFixed(2)} s), lost ${st.dead}, most tilt ${st.tilt.toFixed(1)} deg, speed standing on the grid ${st.stand.toFixed(3)}`);
  check(C[C_FIN] >= 0, 'the pilot finishes three laps');
  check(st.stand < 0.05, 'the car stands still on the grid', st.stand.toFixed(3));
  check(st.dead === 0, 'the car is never lost');
  check(st.airMax > 12, 'the jump throws the car', (st.airMax / 60).toFixed(2) + ' s');
  check(st.tilt < 31, 'roll and pitch stay within their limits', st.tilt.toFixed(1));
  check(st.wall < race.tick * 0.02, 'the pilot keeps off the walls', st.wall + ' steps');
  // ---- determinism, also from a mid-race copy
  const race2 = S.raceMake({ track: S.trackMake(seed), cars: 1, laps: 3, seed }), btn = new Uint8Array(1), steer = new Int8Array(1);
  let copy = null, half = (log.length >> 2) * 2;
  for (let i = 0; i < log.length; i += 2) { if (i === half) { copy = S.raceMake({ track: race2.track, cars: 1, laps: 3, seed }); if (race2.money) copy.money = new Int32Array(1); if (!S.raceLoad(copy, S.raceSave(race2))) throw new Error("state size"); } btn[0] = log[i]; steer[0] = log[i + 1]; S.raceStep(race2, btn, steer); }
  check(S.raceHash(race2) === S.raceHash(race), 'replaying the keys gives the same race', S.raceHash(race).toString(16));
  for (let i = half; i < log.length; i += 2) { btn[0] = log[i]; steer[0] = log[i + 1]; S.raceStep(copy, btn, steer); }
  check(S.raceHash(copy) === S.raceHash(race), 'a copy taken half way ends the same');
}
// ---- cars stay on the road when hitting walls or unsteered
{
  for (const [name, keys] of [['full throttle, no steering', [S.IN_ACCEL, 0]], ['full throttle, hard left', [S.IN_ACCEL, 127]], ['reverse, hard right', [S.IN_BACK, -127]]]) {
    const race = S.raceMake({ track: tr, cars: 1, laps: 3, seed }), btn = new Uint8Array([keys[0]]), steer = new Int8Array([keys[1]]);
    let off = 0, nan = false, top = 0;
    for (let t = 0; t < SIM_HZ * 40; t++) { S.raceStep(race, btn, steer); const C = race.cars;
      if (verbose && !keys[1] && t >= 180 && t < 600 && t % 20 === 0) console.log(`  t ${((t - 180) / 60).toFixed(2)} v ${Math.hypot(C[C_VX], C[C_VY]).toFixed(1)} gear ${C[C_GEAR]} rpm ${C[S.C_RPM].toFixed(0)} flags ${C[C_FLAGS]}`); if (C[C_TILE] < 0 && C[C_FLAGS] & 1) off++; if (C[C_DEAD] > 0) off++; if (!(C[C_PX] === C[C_PX])) nan = true; top = Math.max(top, Math.hypot(C[C_VX], C[C_VY])); }
    check(!nan && off === 0, 'walls hold: ' + name, `top ${top.toFixed(1)} m/s, off the road ${off} steps`);
  }
}
// Infernox gaps from a standstill at the return point, without boost. A slow car falls and returns.
for (const [seed, division] of [[-2009123192, 0], [-1582824294, 0], [-2134072869, 1], [199989, 0], [999917, 1]]) {
  const track = S.trackMake(seed, 5, division), n = track.n, at = track.jumps[0][1], from = track.back[at], far = (track.jumps.findLast(([k]) => k === 3)[1] - from + n) % n + track.hole + 9, keys = [0, 0];
  const run = (type, full, slow) => {
    const r = S.raceMake({ track, seed, cars: 1, laps: 3, items: false, desc: [full ? S.netDesc(type) : { type }], money: false }); let falls = 0; r.onFall = () => falls++;
    S.carPlace(r, 0, from, 0, 0); r.tick = S.RACE_COUNT + 1;
    for (let t = 0; t < 1500 && !falls; t++) {
      S.pilotKeys(r, 0, keys); if (slow && Math.hypot(r.cars[C_VX], r.cars[C_VY]) > 12) keys[0] = 0; S.raceStep(r, [keys[0] & S.IN_ACCEL], [keys[1]]);
      const gone = (r.cars[S.C_HINT] - from + n) % n; if (gone > far && gone < n / 2 && r.cars[C_FLAGS] & 1) return 'over';
    }
    return falls && (r.cars[S.C_HINT] - from + n) % n < 3 ? 'back' : 'lost';
  };
  const all = S.CAR_ORDER.flatMap((type) => [run(type, false), run(type, true)]), slow = run(0, false, true);
  check(all.every((x) => x === 'over') && slow === 'back', 'every car clears the Infernox gaps from the return point, a slow one falls and returns', `${seed} ${division ? 'A' : 'B'} slow: ${slow}`);
}
// Bots take the bent run-up to a long gap fast enough, slow cars do not fall there forever.
{
  const seed = 555555, n = 6, ids = [0, 1, 2, 3, 4, 5], race = S.raceMake({ track: S.trackMake(seed, 4), seed, cars: n, laps: 2, level: 1, money: false, desc: ids.map((i) => ({ type: (i + seed) % 10 })), bots: ids.map(() => 1), grid: ids }), keys = [0, 0], falls = new Array(n).fill(0);
  race.onFall = (i) => falls[i]++; const done = () => ids.every((i) => race.cars[i * S.CAR_N + S.C_FIN] >= 0);
  for (let t = 0; t < 18000 && !done(); t++) { const k = ids.map((i) => { S.botKeys(race, i, keys); return keys.slice(); }); S.raceStep(race, k.map((x) => x[0]), k.map((x) => x[1])); }
  check(done() && Math.max(...falls) <= 3, 'six bots finish on NHX with a bend before the gap', 'falls ' + falls.join(' '));
}
// A car put back on a run-up finds it free of spikes, spikes elsewhere stay.
{
  const track = S.trackMake(159380, 3), race = S.raceMake({ track, cars: 1, items: false }), M = race.mines, hole = track.gap.findIndex((g) => g & 4), from = track.back[hole];
  [(from + 18) % track.n, (from + track.n - 30) % track.n].forEach((tile, i) => { M[i * S.MINE_N + S.M_T] = 60; M[i * S.MINE_N + S.M_K] = 4; M[i * S.MINE_N + S.M_H] = tile; });
  race.cars[S.C_LAST] = hole; S.raceRestore(race, 0);
  check(race.cars[S.C_TILE] === from && M[S.M_T] === 0 && M[S.MINE_N + S.M_T] === 60, 'a return to a run-up clears its spikes only');
}
// A spike mat can pin a restored car indefinitely. Only remove nearby mats
// on this deck. Distant mats, the lower road and normal mines are untouched.
{
  const track = S.trackMake(977), r = S.raceMake({track, cars:1}), C = r.cars, M = r.mines;
  C[S.C_LAST] = 50;
  S.raceRestore(r, 0);
  for (const [i, dx, dz, kind] of [[0, 4, 0, 4], [1, 6, 0, 4], [2, 0, -3, 4], [3, 1, 0, 1]]) {
    const q = i * S.MINE_N;
    M[q+S.M_T] = 60; M[q+S.M_K] = kind;
    M[q+S.M_X] = C[C_PX] + dx; M[q+S.M_X+1] = C[C_PY]; M[q+S.M_X+2] = C[C_PZ] + dz;
  }
  S.raceRestore(r, 0);
  check([0,60,60,60].every((v,i) => M[i*S.MINE_N+S.M_T] === v), 'restore clears only nearby spike mats on the same road');
}
// A mat just before the run-up can overlap its first tile (NHX, seed 6839).
{
  const track = S.trackMake(6839, 4), r = S.raceMake({track, cars:1}), C = r.cars, M = r.mines;
  const [, at] = track.jumps.find(([kind]) => kind === 3);
  C[S.C_LAST] = at;
  S.raceRestore(r, 0);
  M[S.M_T] = 60; M[S.M_K] = 4; M[S.M_H] = track.back[at] - 1;
  M[S.M_X] = C[C_PX] - 1; M[S.M_X+1] = C[C_PY]; M[S.M_X+2] = C[C_PZ];
  M.copyWithin(S.MINE_N, 0, S.MINE_N);
  M[S.MINE_N+S.M_X] = C[C_PX] + 6;
  S.raceRestore(r, 0);
  check(M[S.MINE_N+S.M_T] === 60, 'run-up leaves distant spikes before the return point');
  check(M[S.M_T] === 0, 'run-up clears overlapping spikes from the preceding tile');
}
// Boosted Doom Driver above trackFind's height window
// on the first Infernox gap keeps its progress.
{
  // This regression drives through specific tile numbers on the original course.
  const seed = 20261207, track = S.trackMake(seed, 5, 1, {trailer:true});
  const r = S.raceMake({ track, seed, laps: 3, desc: [{ type: 7, driver: 0 }], money: false });
  const C = r.cars;
  r.tick = S.RACE_COUNT + 1;
  S.carPlace(r, 0, 245, .5, 0);
  C[C_LAPS] = 3;
  C[C_TILE] = C[S.C_LAST] = 245;
  let high = false;
  for (let t = 0; t < 600 && C[C_TILE] < 391; t++) {
    S.raceStep(r, [S.IN_ACCEL | (C[S.C_HINT] >= 247 ? S.IN_BOOST : 0)], [0]);
    if (C[C_TILE] < 0 && C[C_PZ] > track.pz[331] + track.hw) high = true;
  }
  check(high && C[C_TILE] >= 391 && C[S.C_LAST] === C[C_TILE], 'high jump keeps lap progress over both gaps', C[S.C_LAST] + '/' + C[C_TILE]);
  // Follow the remaining road, then cross the line a second time without a lap.
  for (let i = 392; i <= track.n; i++) {
    S.carPlace(r, 0, i % track.n, .5, 0);
    S.raceProgress(r, 0);
  }
  check(C[C_LAPS] === 4 && C[C_FIN] === r.tick, 'finish on the third lap after a high jump');
  for (const i of [track.n - 1, 0]) {
    S.carPlace(r, 0, i, .5, 0);
    S.raceProgress(r, 0);
  }
  check(C[C_LAPS] === 4, 'reversing over the line does not earn another lap');
}
{
  const track = S.trackMake(20261207, 5, 1, {trailer:true}), r = S.raceMake({ track }), C = r.cars;
  C[S.C_LAST] = 330;
  C[C_LAPS] = 1;
  for (const [tile, side, height] of [[331, track.hw + 2, 10], [331, 0, -10], [337, 0, 10], [337, 0, 0]]) {
    S.carPlace(r, 0, tile, .5, side);
    C[C_PZ] += height;
    C[C_FLAGS] = 0;
    S.raceProgress(r, 0);
    check(C[S.C_LAST] === 330, 'reject invalid jump progress', [tile, side, height].join('/'));
  }
}
// A stationary player below the bridge, a leading bot restored after missing the gap.
{
  const track = S.trackMake(735398854, 4);
  for (const level of [0, 1, 2]) {
    const r = S.raceMake({ track, cars: 2, bots: [0, 1], desc: [{ type: 4 }, { type: 4 }], items: false, level });
    const C = r.cars, out = [0, 0];
    r.tick = S.RACE_COUNT + 1;
    S.carPlace(r, 0, 262, 0.5, 1.45);
    S.carPlace(r, 1, track.back[330], 0, 0);
    C[C_LAPS] = C[CAR_N + C_LAPS] = 1;
    C[S.C_LAST] = 262;
    C[CAR_N + S.C_LAST] = 330;
    C[CAR_N + S.C_NITRO] = 0;
    let reset = false;
    for (let t = 0; t < 20 * SIM_HZ && C[CAR_N + S.C_LAST] < 340; t++) { // a second run-up is allowed
      S.botKeys(r, 1, out);
      if (out[0] & S.IN_RESET) reset = true;
      S.raceStep(r, [S.IN_BRAKE, out[0]], [0, out[1]]);
    }
    check(!reset && C[CAR_N + S.C_LAST] >= 340, 'gap run-up without a reset, level ' + level);
  }
}
// ---- grid drivers lay nothing on the start line, a car driven straight from the last place keeps its grip
{
  const n = 6, desc = [{ type: 0 }], bots = [0], grid = [n - 1];
  for (const type of S.rivalCars(0, n - 1, seed)) { desc.push({ type }); bots.push(1); grid.push(grid.length - 1); }
  const race = S.raceMake({ track: tr, cars: n, laps: 3, seed, desc, bots, grid, level: 1 }), C = race.cars, btn = new Uint8Array(8), steer = new Int8Array(8), out = [0, 0];
  let first = -1, slid = 0, laid = 0, early = 0;
  for (let t = 0; t < S.RACE_COUNT + SIM_HZ * 60; t++) {
    btn[0] = t < S.RACE_COUNT + SIM_HZ * 5 ? S.IN_ACCEL | S.IN_BOOST | S.IN_FIRE : 0; let ammo = 0;
    const was = [0], lap = [0]; for (let i = 1; i < n; i++) { S.botKeys(race, i, out); btn[i] = out[0]; steer[i] = out[1]; ammo += C[i * CAR_N + S.C_AMMO]; was[i] = C[i * CAR_N + S.C_AMMO]; lap[i] = S.raceLap(race, i); }
    S.raceStep(race, btn, steer);
    for (let i = 1; i < n; i++) { ammo -= C[i * CAR_N + S.C_AMMO]; if (C[i * CAR_N + S.C_AMMO] < was[i] && (lap[i] < 0 || lap[i] - Math.floor(lap[i]) < 0.049)) early++; }
    if (ammo > 0) { laid += ammo; if (first < 0) first = t - S.RACE_COUNT; }
    if (t < S.RACE_COUNT + SIM_HZ * 4 && C[S.C_CLUTCH] > 0) slid++;
  }
  check(early === 0 && laid > 0, 'no mine is laid before the line or in the first 5% of a lap', early + ' early of ' + laid + ', the first after ' + (first / SIM_HZ).toFixed(1) + ' s');
  check(laid > 0, 'mines are laid later in the race', laid + ' in the first minute');
  check(slid === 0, 'throttle, booster and gun held from the last place: the grip is never lost in the first four seconds', slid + ' steps');
}
// ---- several seeds make a track
{ let ok = 0; const lens = []; for (let s = 1; s <= 12; s++) { try { const t = S.trackMake(s * 977); ok++; lens.push(t.len.toFixed(0)); } catch (e) { lens.push('-'); } } check(ok === 12, 'twelve seeds, twelve tracks', lens.join(' ')); }
process.exit(failed ? 1 : 0);
