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

// A flight across the inside of a bend that lands 8 tiles ahead.
{
  const race = S.raceMake({ track, cars: 1, laps: 3, seed: 977, desc: [{ type: 0 }], bots: [0], grid: [0] }), C = race.cars;
  let fell = false; race.onFall = () => { fell = true; };
  S.carPlace(race, 0, 184, 0, 0);
  C[0] = -2.511; C[1] = 313.845; C[2] = 4.281; S.carSetEuler(C, 0, 0, 0, .1467);
  C[S.C_VX] = 39.57; C[S.C_VX + 1] = 5.848; C[S.C_VZ] = 2; C[S.C_LAST] = C[S.C_HINT] = C[S.C_TILE] = 184;
  const btn = new Uint8Array(1), steer = new Int8Array(1);
  for (let t = 0; t < 90; t++) S.raceStep(race, btn, steer);
  assert.ok(!fell && C[S.C_TILE] >= 192 && C[S.C_LAST] === C[S.C_TILE], `tile ${C[S.C_TILE]}, counted ${C[S.C_LAST]}`);
}
console.log('corner ok');
