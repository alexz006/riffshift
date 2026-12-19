// Off-road respawn on touch, wall knock turn: node test/ground.test.mjs
import * as S from '../../server/sim.mjs';
let bad = 0; const check = (name, ok, note = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (note !== '' ? '  ' + note : '')); if (!ok) bad++; };
const btn = new Uint8Array(8), steer = new Int8Array(8);
for (const seed of [20261207, 7, 1234]) {
  const tr = S.trackMake(seed);
  // Ignore stale manual reset commands while retaining stuck-bot recovery.
  {
    const race = S.raceMake({ track: tr, cars: 2, bots: [0, 1], seed });
    for (let i = 0; i < S.RACE_COUNT + 1; i++) S.raceStep(race, btn, steer);
    S.raceStep(race, [S.IN_RESET, S.IN_RESET], steer);
    check('reset is reserved for stuck bots', race.cars[S.C_DEAD] === 0 && race.cars[S.CAR_N + S.C_DEAD] > 0);
  }
  // ---- thrown over each wall at several places
  let deepest = 1e9, slowest = 0, back = 0, n = 0;
  for (const t of [10, 60, 110, 170, 230]) for (const side of [-1, 1]) {
    const race = S.raceMake({ track: tr, cars: 1, laps: 3, seed }), C = race.cars;
    for (let i = 0; i < S.RACE_COUNT + 5; i++) S.raceStep(race, btn, steer);
    const k = t % tr.n, ox = -tr.dy[k] * side, oy = tr.dx[k] * side; // across the road, outwards
    C[S.C_PX] = tr.px[k] + ox * (tr.hw + 6); C[S.C_PY] = tr.py[k] + oy * (tr.hw + 6); C[S.C_PZ] = tr.pz[k] + 4;
    C[S.C_VX] = ox * 25 + tr.dx[k] * 20; C[S.C_VY] = oy * 25 + tr.dy[k] * 20; C[S.C_VZ] = 3; C[S.C_LAST] = k; C[S.C_TILE] = -1;
    let steps = 0, low = 1e9;
    for (; steps < 600; steps++) {
      S.raceStep(race, btn, steer);
      if (C[S.C_TILE] >= 0) break;
      low = Math.min(low, C[S.C_PZ] - S.trackGround(tr, C[S.C_PX], C[S.C_PY]));
    }
    n++; if (C[S.C_TILE] >= 0) back++; slowest = Math.max(slowest, steps); deepest = Math.min(deepest, low);
  }
  check(`seed ${seed}: every car thrown off comes back`, back === n, `${back} of ${n}, the slowest after ${(slowest / 60).toFixed(2)} s`);
  check(`seed ${seed}: none sinks into the land`, deepest > -0.2, `lowest centre ${deepest.toFixed(2)} m above it`);
  // ---- left wall at 45 deg, 14 m/s: nose turn in that step
  { const race = S.raceMake({ track: tr, cars: 1, laps: 3, seed, springBorders: 0 }), C = race.cars;
    for (let i = 0; i < S.RACE_COUNT + 60; i++) S.raceStep(race, btn, steer);
    const k = C[S.C_TILE], a = Math.atan2(tr.dy[k], tr.dx[k]) + Math.PI / 4, yaw = () => { const x = C[S.C_QX], y = C[S.C_QY], z = C[S.C_QZ], w = C[S.C_QW]; return Math.atan2(2 * (x * y + w * z), 1 - 2 * (y * y + z * z)); };
    C[S.C_QX] = 0; C[S.C_QY] = 0; C[S.C_QZ] = Math.sin(a / 2); C[S.C_QW] = Math.cos(a / 2); C[S.C_VX] = Math.cos(a) * 14.1; C[S.C_VY] = Math.sin(a) * 14.1;
    let turned = 0, hit = false;
    for (let i = 0; i < 120 && !hit; i++) { const y0 = yaw(); S.raceStep(race, btn, steer); if (C[S.C_FLAGS] & 8) { hit = true; let d = yaw() - y0; d = Math.atan2(Math.sin(d), Math.cos(d)); turned = d * 180 / Math.PI; } }
    check(`seed ${seed}: a knock turns the nose from the wall by about 3 degrees`, hit && turned < -1.5 && turned > -4.5, `${turned.toFixed(2)} deg`); }
}
// Start with the nose flush against either wall on a flat straight.
{
  const track = S.trackMake(20261207), yaw = Math.atan2(track.dy[0], track.dx[0]);
  S.CAR_TYPES.forEach(({ name }, type) => {
    const advance = (side, angle, steer, throttle, seconds) => {
      const race = S.raceMake({ track, cars: 1, desc: [{ type }] }), C = race.cars;
      S.carPlace(race, 0, 0, .5, side * (track.w[0] - race.desc[0].out[0]));
      S.carSetEuler(C, 0, 0, 0, yaw + side * angle * Math.PI / 180);
      const x = C[S.C_PX], y = C[S.C_PY];
      for (let t = 0; t < seconds * S.SIM_HZ; t++) {
        S.carStep(race, 0, throttle, side * steer);
        C[S.C_HINT] = S.trackFind(track, C[S.C_PX], C[S.C_PY], C[S.C_PZ], C[S.C_HINT]);
      }
      return (C[S.C_PX] - x) * track.dx[0] + (C[S.C_PY] - y) * track.dy[0];
    };
    for (const side of [-1, 1]) {
      check(name + ' slides along wall ' + side + ' under throttle',
        [60, 90].every(angle => advance(side, angle, 0, S.IN_ACCEL, 2) > 1.5));
      check(name + ' follows steering at wall ' + side,
        advance(side, 90, -127, S.IN_ACCEL, 1) > .3 && advance(side, 90, 127, S.IN_ACCEL, 1) < -.3);
      check(name + ' stays put without throttle at wall ' + side, Math.abs(advance(side, 90, 0, 0, 2)) < .1);
    }
  });
}
// Driveable island ends with rounded corners, approached from either direction.
{
  const track = S.trackMake(2442, 3), first = track.isl.findIndex(h => h > 0), last = track.isl.lastIndexOf(S.ISLE_HW);
  check('island has full width through both ends', first >= 0 && last > first &&
    track.isl[first] === S.ISLE_HW && track.isl[last] === S.ISLE_HW &&
    track.isl.slice(first, last + 1).every(h => h >= S.ISLE_HW) && Math.max(...track.isl) > 4);
  for (const dir of [1, -1]) {
    const i = dir > 0 ? first : last, dx = dir * track.mx[i], dy = dir * track.my[i];
    for (let type=0; type<S.CAR_TYPES.length; type++) {
      const r = S.raceMake({track,cars:1,desc:[{type}]}), C = r.cars;
      S.carPlace(r,0,i-dir,.5,0);
      S.carSetEuler(C,0,0,0,Math.atan2(dy,dx));
      C[S.C_PX] = track.px[i]-dx*3; C[S.C_PY] = track.py[i]-dy*3;
      C[S.C_VX] = dx*10; C[S.C_VY] = dy*10;
      let distance = -3, hit = false, above = false;
      for (let t=0; t<140 && !(above && C[S.C_FLAGS] & 1); t++) {
        S.carStep(r,0,S.IN_ACCEL,0);
        S.raceProgress(r,0);
        if (C[S.C_FLAGS] & 8) hit = true;
        distance = (C[S.C_PX]-track.px[i])*dx + (C[S.C_PY]-track.py[i])*dy;
        above ||= distance>=12 && C[S.C_PZ] > S.trackSheetZ(track,C[S.C_HINT],C[S.C_PX],C[S.C_PY])+S.TRACK_WALL;
      }
      check(S.CAR_TYPES[type].name + ' climbs island ' + dir,
        !hit && above && (C[S.C_FLAGS] & 1) && C[S.C_DEAD] === 0);
    }
    for (const side of [0, -1.8, 1.8, -2.5, 2.5, -3.5, 3.5, -4.2, 4.2]) {
      const race = S.raceMake({ track, cars: 1 }), C = race.cars;
      // One wheel on the rounded end at +/-2.5, diagonal entry from the side at +/-3.5.
      const diagonal = Math.abs(side) === 3.5, start = diagonal ? 5 : -3;
      const yaw = Math.atan2(dy, dx) - (diagonal ? Math.sign(side) * .28 : 0);
      S.carPlace(race, 0, i - dir, .5, side * dir);
      S.carSetEuler(C, 0, 0, 0, yaw);
      C[S.C_PX] = track.px[i] + dx * start - dy * side;
      C[S.C_PY] = track.py[i] + dy * start + dx * side;
      C[S.C_VX] = Math.cos(yaw) * 36; C[S.C_VY] = Math.sin(yaw) * 36;
      const height = () => C[S.C_PZ] - S.trackSheetZ(track, C[S.C_HINT], C[S.C_PX], C[S.C_PY]);
      const initial = height();
      let lift = 0, clean = true;
      for (let t = 0; t < 24; t++) {
        S.carStep(race, 0, S.IN_ACCEL, 0);
        S.raceProgress(race, 0);
        lift = Math.max(lift, height() - initial);
        if ((C[S.C_FLAGS] & 8) || C[S.C_KNOCK] || C[S.C_VX]*dx + C[S.C_VY]*dy < 30) clean = false;
      }
      if (Math.abs(side) > 4) check('clear lane beside island ' + [dir, side], clean && lift < .1);
      else check('climbs island without impact ' + [dir, side], clean && lift > .2);
    }
  }
}
process.exit(bad ? 1 : 0);
