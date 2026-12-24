import assert from 'node:assert/strict';
import * as S from '../../server/sim.mjs';

// A short, wide Fogmire circuit with a broken bridge and a lower landing.
const seed = 4885, track = S.trackMake(seed, 2, 1, { len: -5, wid: 7 });
const k = track.under.findIndex((below, i) => below && (track.gap[i] & 4));
assert.ok(k > 0 && track.jumps.some(([kind, at]) => kind === 4 && at + S.BRK_UP === k));
const dx = track.dx[k], dy = track.dy[k];
for (const type of [0, 3]) for (const speed of [-12, -42, 30]) {
  const race = S.raceMake({ track, cars: 1, seed, desc: [{ type }], bots: [0] });
  const C = race.cars, start = speed < 0 ? k + 1 : k - 1;
  S.carPlace(race, 0, start, .55, -2.76);
  race.tick = S.RACE_COUNT + 30;
  C[S.C_TILE] = C[S.C_LAST] = start;
  C[S.C_VX] = speed * dx; C[S.C_VY] = speed * dy;
  let hit = false, along;
  for (let frame = 0; frame < 40; frame++) {
    S.raceStep(race, [0], [0]);
    along = (C[S.C_PX] - track.px[k]) * dx + (C[S.C_PY] - track.py[k]) * dy;
    if (speed < 0) assert.ok(along > 1, 'body entered the riser');
    if (C[S.C_FLAGS] & 8) hit = true;
  }
  assert.equal(hit, speed < 0, 'only a return along the lower road hits the wall');
  if (speed > 0) assert.ok(along > 4);
}
function rollOff(track, k, type, speed, angle = 0) {
  const dx = track.dx[k], dy = track.dy[k];
  assert.ok(track.under[k] && (track.gap[k] & 4));
  const race = S.raceMake({ track, cars: 1, seed, desc: [{ type }], bots: [0] });
  const C = race.cars;
  S.carPlace(race, 0, k - 1, .5, 0);
  race.tick = S.RACE_COUNT + 30;
  C[S.C_TILE] = C[S.C_LAST] = k - 1;
  C[S.C_VX] = speed * (dx * Math.cos(angle) - dy * Math.sin(angle));
  C[S.C_VY] = speed * (dy * Math.cos(angle) + dx * Math.sin(angle));
  for (let frame = 0; frame < 200; frame++) {
    const x = C[S.C_PX], y = C[S.C_PY];
    S.raceStep(race, [0], [0]);
    const shift = (C[S.C_PX] - x - C[S.C_VX] / S.SIM_HZ) * dx + (C[S.C_PY] - y - C[S.C_VY] / S.SIM_HZ) * dy;
    assert.ok(shift < .001, 'riser pushed a car off the deck');
  }
}
for (const type of [0, 1, 3]) for (const speed of [2, 3, 5, 8]) rollOff(track, k, type, speed);
const crest = S.trackMake(7919, 2, 1);
for (const type of [1, 7]) for (const angle of [0, .5]) rollOff(crest, 332, type, 3, angle);
// An impact can launch the car back into the upper half of the riser.
{
  const race = S.raceMake({ track: crest, cars: 1, seed: 7919, desc: [{ type: 0 }], bots: [0] });
  const C = race.cars, lip = 332, start = lip + 2;
  S.carPlace(race, 0, start, .5, 0);
  race.tick = S.RACE_COUNT + 30;
  C[S.C_TILE] = C[S.C_LAST] = start;
  C[S.C_VX] = -25 * crest.dx[start]; C[S.C_VY] = -25 * crest.dy[start]; C[S.C_VZ] = 12;
  for (let frame = 0; frame < 120; frame++) {
    S.raceStep(race, [0], [0]);
    const along = (C[S.C_PX] - crest.px[lip])*crest.mx[lip] + (C[S.C_PY] - crest.py[lip])*crest.my[lip];
    assert.ok(along >= 0 || C[S.C_PZ] >= crest.pz[lip], 'launched through the riser');
  }
}
for (const side of [-1, 1]) {
  const race = S.raceMake({ track, cars: 1, seed, desc: [{ type: 3 }], bots: [0] });
  const C = race.cars;
  S.carPlace(race, 0, k, .65, side * (track.w[k] - race.desc[0].out[2] - .12));
  race.tick = S.RACE_COUNT + 30;
  C[S.C_TILE] = C[S.C_LAST] = k;
  C[S.C_VX] = -side * dy * 6; C[S.C_VY] = side * dx * 6;
  let hit = false;
  for (let frame = 0; frame < 10; frame++) {
    S.raceStep(race, [0], [0]);
    if (C[S.C_FLAGS] & 8) hit = true;
  }
  assert.ok(hit, 'missing landing rail on side ' + side);
}
// Turning away from the riser can swing a corner into it even as the centre recedes.
for (const angle of [-120, 120]) {
  const race = S.raceMake({ track, cars: 1, seed, desc: [{ type: 3 }], bots: [0] });
  const C = race.cars, [front, back, half] = race.desc[0].out;
  S.carPlace(race, 0, k, .5, 0);
  race.tick = S.RACE_COUNT + 30;
  C[S.C_TILE] = C[S.C_LAST] = k;
  S.carSetEuler(C, 0, 0, 0, Math.atan2(dy, dx) + angle * Math.PI / 180);
  function clearance() {
    const x = C[S.C_QX], y = C[S.C_QY], z = C[S.C_QZ], w = C[S.C_QW];
    const f = dx * (1 - 2*(y*y + z*z)) + dy * 2*(x*y + w*z);
    const l = dx * 2*(x*y - w*z) + dy * (1 - 2*(x*x + z*z));
    return (C[S.C_PX] - track.px[k])*dx + (C[S.C_PY] - track.py[k])*dy
      + Math.min(f*front, f*back) - Math.abs(l)*half;
  }
  const shift = .05 - clearance();
  C[S.C_PX] += shift * dx; C[S.C_PY] += shift * dy;
  for (let frame = 0; frame < 150; frame++) {
    S.raceStep(race, [S.IN_ACCEL], [1]);
    assert.ok(clearance() > -.15, 'corner exceeded the body chamfer');
  }
}
console.log('Broken bridge riser and rails passed');
