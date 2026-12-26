import assert from 'node:assert/strict';
import * as S from '../../server/sim.mjs';

const turn = (t, a, b) => { let s = 0; for (let i = a + 1; i <= b; i++) s += t.dx[i - 1] * t.dy[i] - t.dy[i - 1] * t.dx[i]; return s; };
const plain = (t, a, b) => { for (let i = a; i <= b; i++) if (t.gap[i] || t.under[i] || t.deck[i] || t.crossRoad[i] >= 0) return false; return true; };
const bend = (t, a, b) => {
  const s = Math.sign(turn(t, a, b));
  for (let i = a + 1; i <= b; i++) if (turn(t, i - 1, i) * s < -.001) return false;
  return Math.abs(turn(t, a, b)) > .2 && Math.abs(turn(t, a, b)) < 1.5;
};
const find = (t, ok, what) => { for (let i = 1; i < t.n - 14; i++) if (ok(i)) return i; assert.fail('the track has no ' + what); };

// Put the car on the road `ahead` tiles after its last counted tile and step once.
function counted(track, a, ahead, back = false, drop = 0) {
  const race = S.raceMake({ track, cars: 1, laps: 3, seed: 1, desc: [{ type: 0 }], bots: [0], grid: [0] }), C = race.cars, to = (a + ahead) % track.n;
  S.carPlace(race, 0, to, .5, 0);
  const v = back ? -20 : 20; C[S.C_VX] = track.dx[to] * v; C[S.C_VX + 1] = track.dy[to] * v;
  C[S.C_LAST] = a; C[2] -= drop;
  S.raceStep(race, new Uint8Array(1), new Int8Array(1));
  return C[S.C_LAST] !== a;
}

const track = S.trackMake(977, 1, 1, S.TRACK_DEFAULT);
const a = find(track, (i) => plain(track, i, i + 13) && bend(track, i, i + 7) && bend(track, i, i + 12), 'plain bend');
for (const k of [6, 7, 12]) assert.ok(counted(track, a, k), `a bend, ${k} tiles ahead`);
assert.ok(!counted(track, a, 13), 'a bend, 13 tiles ahead');
assert.ok(!counted(track, a, 9, true), 'a bend, moving back');
assert.ok(counted(track, a, 9, false, 2) && !counted(track, a, 9, false, 5), 'a bend, under the road');

const b = find(track, (i) => plain(track, i, i + 12) && Math.abs(turn(track, i, i + 12)) < .02, 'straight');
assert.ok(counted(track, b, 6) && !counted(track, b, 9), 'a straight');
assert.ok(!counted(track, track.n - 4, 9), 'across the start line');

// The same bend with a crossing or a bridge deck marked on the way.
for (const flag of ['crossRoad', 'deck']) {
  const keep = track[flag][a + 4]; track[flag][a + 4] = 1;
  assert.ok(counted(track, a, 3) && !counted(track, a, 9), flag + ' on the way');
  track[flag][a + 4] = keep;
}

// A flight over the inner rail of a sharp bend: off the road, back 7 to 12 tiles ahead, down on the wheels.
{
  const race = S.raceMake({ track, cars: 1, laps: 3, seed: 977, desc: [{ type: 0 }], bots: [0], grid: [0] }), C = race.cars;
  let fell = false; race.onFall = () => { fell = true; };
  const from = find(track, (i) => plain(track, i, i + 14) && bend(track, i, i + 9) && Math.abs(turn(track, i, i + 9)) > .9, 'sharp bend'), to = from + 10;
  const side = Math.sign(turn(track, from, to)) * (track.hw - .5);
  S.carPlace(race, 0, from, 0, side);
  const dx = track.px[to] - track.dy[to] * side - C[0], dy = track.py[to] + track.dx[to] * side - C[1], l = Math.hypot(dx, dy);
  C[2] = Math.max(track.pz[from], track.pz[to]) + 3; S.carSetEuler(C, 0, 0, 0, Math.atan2(dy, dx));
  C[S.C_VX] = dx / l * 40; C[S.C_VX + 1] = dy / l * 40; C[S.C_VZ] = 12; C[S.C_LAST] = C[S.C_HINT] = C[S.C_TILE] = from;
  const btn = new Uint8Array(1), steer = new Int8Array(1);
  let off = false, jump = 0, down = false;
  for (let t = 0; t < 90 && !down; t++) {
    const last = C[S.C_LAST];
    S.raceStep(race, btn, steer);
    if (C[S.C_TILE] < 0) off = true;
    else if (off && !jump) jump = C[S.C_LAST] - last;
    else if (jump) down = !!(C[S.C_FLAGS] & 1);
  }
  assert.ok(off, 'the car never left the road');
  assert.ok(jump >= 7 && jump <= 12, `counted ${jump} tiles on return`);
  assert.ok(down && !fell, 'the car did not land on the road');
}
console.log('corner ok');
