import assert from 'node:assert/strict';
import * as S from '../../server/sim.mjs';

for (const seed of [1287985019, 1117424057]) {
  const track = S.trackMake(seed, 3), { H } = S.mojaveLand(track), n = S.BASIN_N;
  // Check both halves of a mesh quad, including boundaries of cached patches.
  let worst = 0;
  for (let j = 0; j < n; j += 7) for (let i = 0; i < n; i += 7) {
    const a = j * (n + 1) + i, b = a + n + 1;
    for (const [u, v, middle] of [[.75, .25, a + 1], [.25, .75, b]]) {
      const x = track.gx + ((i + u) / n - .5) * track.gspan;
      const y = track.gy + ((j + v) / n - .5) * track.gspan;
      const z = (H[a] + 2 * H[middle] + H[b + 1]) / 4;
      worst = Math.max(worst, Math.abs(z - S.sandHeight(track, x, y)));
    }
  }
  assert.ok(worst < 1e-8, 'terrain mismatch: ' + worst);
  let drops = 0;
  for (let k = 0; k < track.n; k += 13) for (const side of [-1, 1]) {
    const x = track.px[k] - track.my[k] * side * (track.w[k] + 8);
    const y = track.py[k] + track.mx[k] * side * (track.w[k] + 8);
    const z = S.sandHeight(track, x, y);
    if (track.pz[k] - z > 6 || track.px.some((_, i) => S.trackOver(track, i, x, y, 4))) continue;
    const r = S.raceMake({track, cars: 1, seed, desc: [{type: k % S.CAR_TYPES.length}]}), C = r.cars;
    S.carPlace(r, 0, k, 0, 0);
    C[S.C_TILE] = -1; C[S.C_LAST] = k;
    C[S.C_PX] = x; C[S.C_PY] = y; C[S.C_PZ] = z + 5;
    let fell = false;
    r.onFall = () => { fell = true; };
    for (let tick = 0; tick < 90 && !fell; tick++) {
      S.raceStep(r, [0], [0]);
      if (!fell) assert.ok(C[S.C_PZ] > z, 'sank before recovery');
      if (tick < 15) assert.ok(!fell, 'restored above sand');
    }
    assert.ok(fell && C[S.C_TILE] >= 0, 'missing recovery at ' + k);
    drops++;
  }
  assert.ok(drops > 10);
  console.log({seed, worst, drops});
}
