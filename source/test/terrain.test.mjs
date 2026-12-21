import assert from 'node:assert/strict';
import * as S from '../../server/sim.mjs';

// Pre-library hashes, ordered B/A for each stage.
const original = [
  [1387706424,1954329777,4029160620],[3032272091,351923246,1804200507],
  [3171886912,1827551996,28617970],[1949087805,2096138200,1871406942],
  [2860639603,4073899759,2304158119],[111920434,2249946250,1690623497],
  [542069701,2751791676,2547596675],[1342928531,1984447876,1248694148],
  [3089981551,966714723,3447882996],[862586880,194398028,3864946153],
  [1441794444,2358468882,2066004192],[272633231,2234146388,1983630537],
];
// Live circuits, B/A per stage, including the three network seeds.
const live = [
  [939058848,4069575199,4286505836,1467791513],
  [1649615491,3594308806,1578611109,888856458],
  [2749746997,4251655937,2366666110,2649294856],
  [1788839867,724728532,608130412,2743746021],
  [2731163318,1805224648,248273652,2130466895],
  [4200276205,1635897697,2108014287,996020602],
  [3578545916,1040909841,1500845849,1880280717],
  [4026180965,3371108430,1585731738,3130436004],
  [3950334341,602606880,41563335,2304007640],
  [3403974015,342476943,298602066,3371251152],
  [3689441827,2075589858,2517032205,3503575714],
  [1471685828,1380560471,3321618943,3295159059],
];
live.forEach((hashes, i) => assert.deepEqual(
  [977, 20261207, 31337, 42].map(seed => S.trackMake(seed, i >> 1, i % 2).hash), hashes));
// Frame.pads has eight entries shared by both directions.
for (const stage of S.STAGES) assert.ok(stage.pads + stage.back <= 8);

// The trailer is cut to these exact tracks and item positions.
assert.deepEqual([0,4,5].map(p => S.trackMake(901+p, p, p&1, {trailer:true}).hash),
  [1377753888, 3859752919, 4025968294]);
const builders = S.TERRAIN.slice();
try {
  S.TERRAIN.length = 0;
  original.forEach((hashes, i) => assert.deepEqual(
    [977, 20261207, 42].map(seed => S.trackMake(seed, i >> 1, i % 2, {trailer:true}).hash), hashes));
} finally {
  S.TERRAIN.push(...builders);
}
console.log('PASS empty terrain plan, 36 unchanged tracks');

for (let p = 0; p < builders.length; p++) {
  if ([1, 2, 5].includes(p)) {
    const variants = new Map(), outlines = new Set();
    for (let k = 1; k <= 40; k++) {
      const t = S.trackMake(k * 977, p);
      assert.ok(S.terrainSignature(t));
      const key = t.jumps.map(([kind]) => kind).join(',');
      variants.set(key, (variants.get(key) || 0) + 1);
      outlines.add(S.planetAt(p, t.outline).type);
    }
    assert.ok(outlines.size >= 2 && Math.max(...variants.values()) <= 28);
  }
  let visible = 0;
  for (let k = 1; k <= (p ? 16 : 40); k++) {
    const seed = k * 977, division = (k >> 1) & 1;
    const tr = S.trackMake(seed, p, division), n = tr.n;
    S.TERRAIN[p] = null;
    const base = S.trackTry(tr.outline, p, division, seed, {}, tr.alt);
    S.TERRAIN[p] = builders[p];
    assert.ok(S.terrainSignature(tr), 'missing stage feature ' + p + '/' + seed);
    assert.equal(tr.hash, S.trackMake(seed, p, division).hash);
    assert.equal(tr.isl.some(Boolean), p === 3);
    if (p === 3) {
      const start = tr.isl.findIndex(v => v > 0);
      assert.ok(start >= 0);
      const supplies = [S.IT_FIX, S.IT_AMMO, S.IT_BOOST, S.IT_SHELL, S.IT_MONEY];
      let near = 0;
      for (let i = 0; i < tr.items.length; i += S.ITEM_N) {
        if (!supplies.includes(tr.items[i])) continue;
        if (Math.abs(tr.items[i + S.IT_TILE] - start - 6) <= 14) near++;
      }
      assert.ok(near <= 1, 'no pile of supplies at the fork');
    }
    for (const key of ['px', 'py', 'cross', 'gap']) assert.deepEqual(tr[key], base[key]);
    const unchanged = p === 4 ? base.jumps.filter(([kind]) => kind === 3 || kind === 4) : base.jumps;
    assert.deepEqual(tr.jumps.slice(0, unchanged.length), unchanged);
    assert.ok(tr.jumps.reduce((slots, [k]) => slots + (k === 1 ? 2 : 1), 0) <= 4);
    if (tr.jumps.length === unchanged.length && unchanged.length === base.jumps.length) assert.deepEqual(tr.bank, base.bank);
    for (const [kind, at] of tr.jumps.slice(unchanged.length)) {
      if (kind === S.TABLE_JUMP) {
        const end = at + S.jumpSpan(tr,kind) + S.JUMP_LAND;
        assert.ok(tr.cross.every(c => [c.a,c.b].every(j => j < at-26 || j > end+26)));
        for (let j = at-8; j <= end; j++) assert.ok(!tr.isl[j] && tr.w[j] >= 7);
        assert.ok(tr.pz[at+6]-tr.pz[at] > 5);
        for (let j = at+7; j <= at+20; j++) assert.ok(Math.abs(tr.pz[j]-tr.pz[at+6]) < 1e-8);
      } else if (kind === 1) {
        for (const j of [at+5,at+S.HUMP_TWO+5]) assert.ok(tr.pz[j]-tr.uz[j] > 2);
      } else if (p !== 4) {
        assert.equal(kind, 0);
        assert.ok(tr.cross.some(c => c.kind === 2 && [c.a,c.b].includes(at + 13)));
        assert.ok(tr.pz[at+5] - tr.uz[at+5] > 2);
      }
      assert.ok(tr.marks.includes(Math.fround(tr.sd[at])));
      let bend = 0;
      for (let j = at; j <= at + S.jumpSpan(tr,kind) + S.JUMP_LAND; j++) bend += Math.abs(tr.kap[j%n])*tr.dl[j%n];
      assert.ok(bend <= 0.051);
    }
    // Measure the background separately from deliberate launches.
    const dz = tr.uz.map((z, i) => z - base.uz[i]);
    const span = Math.max(...dz) - Math.min(...dz);
    if (span > 0.5) visible++;
    if (p === 2 && k === 2) assert.ok(tr.jumps.some(([, at]) => Math.abs(dz[at]) > 3));
    if (p === 3 && k === 10) assert.ok(tr.cross.some(c => c.kind === 2 && Math.abs(dz[c.a]) > 3));
    if (p === 4 && k === 1) assert.ok(span > 9);
    if (p === 1 && k === 2) assert.ok(tr.jumps.some(([kind]) => kind === S.TABLE_JUMP));
    if (p === 5 && [6,3].includes(k)) {
      assert.ok(tr.jumps.some(([kind]) => kind === 1));
      assert.equal(tr.jumps.filter(([kind]) => kind === 3).length, 2);
    }
    if (p === 5 && [11,14].includes(k)) {
      assert.equal(tr.jumps.filter(([kind]) => kind === 3).length, 2);
      assert.ok(Math.abs(dz[tr.jumps[0][1]]) > 6);
      const runs = dz.filter((v, i) => Math.abs(v) > 1e-6 && Math.abs(dz[i-1]) < 1e-6);
      assert.equal(runs.length, 2);
    }
    if (!p) {
      assert.ok(span >= 3 && span <= 6 + 1e-8);
      assert.equal(Math.min(...dz) < -0.1, !!(seed & 1));
    }
    const constant = (from, to, h) => {
      for (let i = from; i <= to; i++) assert.ok(Math.abs(dz[(i+n)%n] - h) < 1e-9);
    };
    constant(-14, 8, 0);
    for (let i = 0; i < n; i++) {
      const j = (i+1)%n;
      if (tr.isl[i]) constant(i-4, i+4, dz[i]);
      const prev = (i+n-1)%n;
      if (2*dz[i]-dz[prev]-dz[j] > 1e-9)
        assert.ok(2*tr.uz[i]-tr.uz[prev]-tr.uz[j] <= 0.00225*S.TRACK_DS**2 + 1e-9);
      if (Math.abs(dz[i]-dz[j]) > 1e-9)
        assert.ok(Math.abs(tr.uz[j]-tr.uz[i]) <= 0.12 * tr.dl[i] + 1e-9);
    }
    for (const [kind, at] of tr.jumps) {
      const pad = kind === 3 ? (S.stageOf(p, division).gapRun ?? S.GAP_RUN) : 10;
      constant(at-pad, at+S.jumpSpan(tr, kind)+S.JUMP_LAND+(kind===4 ? 4 : 0), dz[at]);
    }
    for (const {a,b,kind} of tr.cross) {
      const pad = kind === 1 ? 26 : 9;
      for (const i of [a,b]) constant(i-pad, i+pad, kind === 1 ? 0 : dz[a]);
    }
  }
  assert.ok(visible >= 15, 'terrain coverage at stage ' + (p+1));
  console.log('PASS stage', p+1, visible, 'of', p ? 16 : 40, 'tracks with visible relief');
}

// Drive across a junction at race speed. Both cars must clear the ramp,
// cross the other lane in the air and regain wheel contact on their own road.
{
  const track = S.trackMake(9770, 3);
  const [, at] = track.jumps.find(([, j]) => track.cross.some(c => [c.a,c.b].includes(j+13)));
  for (const type of [0, 8]) {
    const r = S.raceMake({track, cars:1, items:false, desc:[S.netDesc(type)]});
    const C = r.cars, start = at-2;
    S.carPlace(r, 0, start, 0, 0);
    r.tick = S.RACE_COUNT+1;
    C[S.C_VX] = 54*track.dx[start];
    C[S.C_VY] = 54*track.dy[start];
    C[S.C_VZ] = 54*(track.pz[start+1]-track.pz[start])/track.dl[start];
    let flew = false, landed = false;
    r.onFall = () => assert.fail('fell at crossing');
    for (let t = 0; t < 180; t++) {
      S.raceStep(r, [S.IN_ACCEL], [0]);
      const tile = C[S.C_HINT]-at, down = C[S.C_FLAGS]&1;
      assert.ok(tile >= -3 && tile <= 23, 'car stays on its own crossing arm');
      if (tile >= 11 && tile <= 14 && !down) flew = true;
      if (tile > 14 && tile <= 22 && down) { landed = true; break; }
    }
    assert.ok(flew && landed);
  }
  console.log('PASS crossing take-off and landing');
}

// The return point can precede both launches in a paired gap.
for (let p = 2; p < S.STAGES.length; p++) for (const division of [0, 1]) {
  for (let k = 1; k <= 40; k++) {
    const t = S.trackMake(977 * k, p, division);
    for (const [kind, at] of t.jumps) if (kind === 3) {
      const start = t.back[at], run = (at - start + t.n) % t.n + S.GAP_UP;
      assert.ok(run >= (p >= 4 ? 32 : S.GAP_RUN) + S.GAP_UP);
      for (let a = 0; a < t.items.length; a += S.ITEM_N) {
        const offset = (t.items[a + S.IT_TILE] - start + t.n) % t.n;
        assert.ok(offset >= run, 'clear stock approach ' + [p, division, k, at]);
      }
    }
  }
}
console.log('PASS stock gap run-ups');

// Offline offsets are measured against this exact lap, not the stage average.
for (let p = 0; p < S.STAGES.length; p++) for (const division of [0, 1]) {
  const seed = division ? 977 : 20261207;
  const stock = S.trackMake(seed, p, division);
  assert.equal(S.trackMake(seed, p, division, {wid:0}).hash, stock.hash);
  for (const len of [-2, -1, 0, 1, 2, 3]) for (const wid of [-2, 2]) {
    const t = S.trackMake(seed, p, division, {len, wid});
    assert.ok(Math.abs(t.len - stock.len * .8 * (1 + (len + 2) * .1)) < 1e-6);
    assert.deepEqual(t.tuning, {len, wid});
    for (const [kind, at] of t.jumps) if (kind === 3) {
      const start = t.back[at], run = (at - start + t.n) % t.n + S.GAP_UP;
      let turn = 0;
      for (let j = 0; j < run; j++) {
        const k = (start + j) % t.n;
        turn += Math.abs(t.kap[k]) * t.dl[k];
      }
      assert.ok(turn < .051);
      for (let a = 0; a < t.items.length; a += S.ITEM_N) {
        const offset = (t.items[a + S.IT_TILE] - start + t.n) % t.n;
        assert.ok(offset >= run, 'clear respawn approach to gap');
      }
    }
    assert.equal(t.w[0], S.TRACK_HW);
    assert.ok(t.w.includes(S.TRACK_HW + wid));
    assert.ok(t.w.every((w, i) => w >= 5.2 && (!t.isl[i] || w - t.isl[i] >= 8)));
    assert.equal(t.hash, S.trackMake(seed, p, division, {len, wid}).hash);
  }
  assert.equal(S.trackMake(seed, p, division).hash, stock.hash);
}
console.log('PASS offline track length, road width and stock circuit isolation');

for (const seed of [15632, 37126]) {
  const t = S.trackMake(seed, 3, 1, { len: 2, wid: -2 });
  const a = t.items.findIndex((kind, i) => i % S.ITEM_N === 0 && kind === S.IT_BACK);
  assert.ok(a >= 0 && Math.abs(t.items[a + S.IT_SIDE]) >= 2.5);
}
console.log('PASS narrow road leaves room to bypass reverse arrows');

// Match features, not positions. Each shorter lap uses new landing zones.
for (const division of [0, 1]) {
  for (const len of [-2, -1]) for (const wid of [-2, 0, 2]) {
    const t = S.trackMake(480061753, 1, division, {len, wid});
    assert.ok(t.jumps.some(([k]) => k === S.TABLE_JUMP), 'short second stage retains table');
  }
  // These specific outlines are regression fixtures for the classic fallback.
  for (const [seed, p, profile] of [
    [572976931, 4, {wid:2}], [3910, 4, {len:3}], [263259671, 4, {len:-2}], [480061753, 3, {len:-2}]
  ]) {
    const stock = S.trackClassic(seed, p, division), t = S.trackClassic(seed, p, division, profile);
    const remaining = t.jumps.map(([k]) => k);
    for (const [kind] of stock.jumps) {
      assert.ok(remaining.includes(kind), 'missing launch ' + [seed, p, kind]);
      remaining.splice(remaining.indexOf(kind), 1);
    }
    assert.ok(S.terrainSignature(t));
  }
  const fork = S.trackClassic(77429315, 3, division, {len:-2});
  assert.ok(fork.isl.some(Boolean) && fork.jumps.length >= 2);
  assert.equal(fork.cross.filter(c => c.kind === 2).length, 2);
}
const shortFinal = S.trackClassic(92915178, 5, 1, {len:-1});
assert.ok(shortFinal.cross.some(c => c.kind === 2));
assert.ok(shortFinal.jumps.some(([k]) => k === S.TABLE_JUMP));
assert.equal(shortFinal.jumps.filter(([k]) => k === 3).length, 2);
console.log('PASS tuned laps retain stock crossings and launch types');

// A reverse arrow must leave a passing lane if it sends cars back into a hazard.
// Include both placement orders: straights after spills, bends before spills.
for (const [seed, p] of [[5862, 3], [977, 4], [977, 5]]) {
  const t = S.trackClassic(seed, p, 1, {len:3, wid:2}), a = t.items;
  let pairs = 0;
  for (let i = 0; i < a.length; i += S.ITEM_N) if (a[i] === S.IT_BACK) {
    for (let j = 0; j < a.length; j += S.ITEM_N) {
      if (![S.IT_OIL, S.IT_SLOW, S.IT_MINE].includes(a[j])) continue;
      if ((a[i + S.IT_TILE] - a[j + S.IT_TILE] + t.n) % t.n > 12) continue;
      assert.ok(Math.abs(a[i + S.IT_SIDE]) >= 2.5);
      pairs++;
    }
  }
  assert.ok(pairs > 0);
}
console.log('PASS tuned reverse arrows leave room after hazards');

assert.deepEqual(S.TRACK_DEFAULT, {len:-2, wid:2});
for (const seed of [15485863, 851722465, 31337]) for (const division of [0, 1]) {
  const base = S.trackMake(seed, 5, division);
  const t = S.trackMake(seed, 5, division, S.TRACK_DEFAULT);
  assert.ok(Math.abs(t.len - base.len * .8) < 1e-6);
  assert.ok(t.w.includes(10) && S.terrainSignature(t));
  assert.equal(t.jumps.filter(([k]) => k === 3).length, division + 1);
}
console.log('PASS default profile on the final stage');

for (const division of [0, 1]) {
  const base = S.trackMake(13017, 1, division);
  const t = S.trackClassic(13017, 1, division, S.TRACK_DEFAULT);
  assert.ok(Math.abs(t.len - base.len * .8) < 1e-6);
  assert.ok(S.terrainSignature(t) && t.jumps.some(([k]) => k === S.TABLE_JUMP));
  assert.ok((t.outline - 13017) / 7919 < 300, 'short second stage avoids excessive retries');
}
console.log('PASS short second-stage grid fallback');
// Wider and shorter laps: built from every seed, complete, never longer than the default lap.
for (let p = 0; p < S.STAGES.length; p++) for (const division of [0, 1]) for (const seed of [977, 10747, 12701]) {
  const stock = S.trackMake(seed, p, division, S.TRACK_DEFAULT);
  for (const [len, wid] of [[-5, 7], [-4, 4], [-3, 2], [-2, 7], [-5, -2]]) {
    const t = S.trackMake(seed, p, division, {len, wid});
    assert.deepEqual(t.tuning, {len, wid});
    assert.ok(S.terrainReady(t, t.alt), `stage ${p} seed ${seed} len ${len} wid ${wid}`);
    assert.ok(t.len <= stock.len * 1.001);
    if (p === 5) assert.ok(t.cross.filter(c => c.kind === 1).length >= 2);
  }
}
console.log('Wider and shorter laps passed');
