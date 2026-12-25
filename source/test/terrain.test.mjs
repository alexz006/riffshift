import assert from 'node:assert/strict';
import * as S from '../../server/sim.mjs';

// Pre-library hashes, ordered B/A for each stage.
const original = [
  [3590981722,2138729331,4022200823],[3844410947,3658833302,3243012376],
  [3038499491,1978168419,1021778174],[3511590892,828640928,3339094273],
  [1409456480,1329535677,3021321337],[4228191896,3778447933,2119524481],
  [232120978,2164727214,516598114],[2915238412,1726407761,2731798951],
  [2161815646,3710495335,2768080486],[3122269247,768404471,2458471807],
  [3729816513,2653144883,107923821],[2362970549,2392825343,2864298377],
];
// Untuned circuits establish the exact length for each seed, B/A per stage.
const live = [
  [987529838,2254712866,327530532,1736967256],
  [1426818980,3484093425,319421883,1027202782],
  [93131877,774058019,465336908,744688619],
  [4137392387,3205684373,3144034056,1064765788],
  [4054090287,1831300101,878535801,3455423408],
  [3267939401,1748873211,656703867,2268414561],
  [595479833,4036023453,4115605181,2256757217],
  [1054102629,2548815461,4003680944,1029081134],
  [3830070325,2102966481,2890596598,172557935],
  [4250240412,457809120,3170683657,2540986623],
  [4189011451,900857704,656491054,3269457524],
  [292814262,1957879918,1812942508,311297988],
];
live.forEach((hashes, i) => assert.deepEqual(
  [977, 20261207, 31337, 42].map(seed => S.trackMake(seed, i >> 1, i % 2).hash), hashes));
// Frame.pads has eight entries shared by both directions.
for (const stage of S.STAGES) assert.ok(stage.pads + stage.back <= 8);

// The last trailer race uses the untuned Infernox track, unlike the first five.
assert.deepEqual([0,1,2,3,4,5].map(p => S.trackMake(901+p, p, p&1, {trailer:true}).hash),
  [604545392, 1312909335, 2618319209, 1634328707, 2846110352, 1683850888]);
assert.equal(S.trackMake(803570359,5,1).hash,479373057);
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
for (const track of [S.trackMake(9770,3), S.trackMake(977,3,1,{len:3,wid:2})]) {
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
}
console.log('PASS crossing take-off and landing on untuned and tuned circuits');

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

// The same Infernox outline can fit a pair, one gap, or only a ramp.
// Start from rest at the actual return point, keep the throttle open and use no boost.
const gapStarts = t => t.jumps.filter(([kind])=>kind===3).map(([,at])=>at);
function driveGap(track, type, slow = false) {
  const starts = gapStarts(track);
  const from = track.back[starts[0]], n = track.n;
  const r = S.raceMake({track, seed:track.seed, cars:1, laps:3, items:false, desc:[{type}]});
  const C = r.cars, keys = [0,0];
  S.carPlace(r,0,from,0,0);
  r.tick = S.RACE_COUNT+1;
  let fell = false, airborne = false, next = 0;
  r.onFall = () => { fell=true; };
  for (let t=0;t<1500;t++) {
    S.pilotKeys(r,0,keys);
    const speed = Math.hypot(C[S.C_VX],C[S.C_VY]);
    S.raceStep(r,[slow && speed>12 ? 0 : keys[0]&S.IN_ACCEL],[keys[1]]);
    if (fell) return (C[S.C_HINT]-from+n)%n<3 ? 'restored' : 'lost';
    const dist = (C[S.C_HINT]-starts[next]+n)%n, end = S.GAP_UP+track.hole;
    if (!(C[S.C_FLAGS]&1) && dist>=S.GAP_UP-2 && dist<=end) airborne=true;
    if (airborne && dist>end && dist<=end+S.JUMP_LAND && (C[S.C_FLAGS]&1)) {
      if (++next===starts.length) return 'landed';
      airborne=false;
    }
  }
  return 'timeout';
}
for (const [len,want] of [[-3,2],[-4,1],[-5,0]]) {
  const t = S.trackMake(12701,5,1,{len,wid:7}), starts = gapStarts(t);
  assert.equal(t.form,S.shapeIndex(t.seed));
  assert.equal(starts.length,want);
  assert.equal(t.gap.filter(g=>g&4).length,want*t.hole);
  assert.ok(gapStarts(S.trackMake(t.seed,5,0,{len,wid:7})).length<=1);
  if (!want) {
    assert.ok(t.back.every((from,j)=>from===j));
    assert.ok(t.jumps.some(([k])=>k===0));
    continue;
  }
  const from = (starts[0]+t.n-S.STAGES[5].gapRun)%t.n;
  for (const at of starts) assert.equal(t.back[at],from);
  if (want===2) assert.equal((starts[1]-starts[0]+t.n)%t.n,S.STAGES[5].gapPair);
  for (const type of S.CAR_ORDER) assert.equal(driveGap(t,type),'landed','gap launch '+[type,len]);
  assert.equal(driveGap(t,0,true),'restored');
}
console.log('PASS paired, single and omitted gaps, landing and recovery');

// Both placement orders: straights after spills, bends before spills.
for (const [seed,p,len,wid] of [[5862,3,-2,2],[3908,4,2,-2],[977,5,-5,7]]) {
  const t = S.trackMake(seed,p,1,{len,wid}), a = t.items;
  let pairs = 0;
  for (let i=0;i<a.length;i+=S.ITEM_N) if (a[i]===S.IT_BACK) {
    for (let j=0;j<a.length;j+=S.ITEM_N) {
      if (![S.IT_OIL,S.IT_SLOW,S.IT_MINE].includes(a[j])) continue;
      if ((a[i+S.IT_TILE]-a[j+S.IT_TILE]+t.n)%t.n>12) continue;
      assert.ok(Math.abs(a[i+S.IT_SIDE])>=2.5);
      pairs++;
    }
  }
  assert.ok(pairs>0,'reverse arrow following a hazard on stage '+(p+1));
}
console.log('PASS tuned reverse arrows leave room after hazards');

assert.deepEqual(S.TRACK_DEFAULT,{len:-2,wid:2});
for (const seed of [15485863,851722465,31337]) for (const division of [0,1]) {
  const base = S.trackMake(seed,5,division);
  const t = S.trackMake(seed,5,division,S.TRACK_DEFAULT);
  assert.ok(Math.abs(t.len-base.len*.8)<1e-6);
  assert.ok(t.w.includes(10));
  assert.equal(t.form,S.shapeIndex(seed));
  assert.equal(gapStarts(t).length,1);
}
console.log('PASS default profile on the final stage');

// A shorter circuit may change variant or omit obstacles. Check the actual length,
// width and family, including cases with no room for a fork or a launch.
let forks = 0, plain = 0;
for (let p=0;p<S.STAGES.length;p++) for (const division of [0,1]) for (const seed of [977,1954,10747,12701]) {
  const base = S.trackMake(seed,p,division);
  for (const [len,wid] of [[-5,7],[-4,4],[-3,2],[-2,7],[-5,-2]]) {
    const t = S.trackMake(seed,p,division,{len,wid}), id = [p,division,seed,len,wid].join('/');
    assert.deepEqual(t.tuning,{len,wid});
    assert.equal(t.form%4,S.shapeIndex(seed)%4,'family '+id);
    assert.ok(Math.abs(t.len-base.len*.8*(1+(len+2)*.1))<1e-6,'length '+id);
    assert.ok(t.w.includes(S.TRACK_HW+wid),'width '+id);
    assert.ok(t.w.every((w,i)=>w>=5.2 && (!t.isl[i] || w-t.isl[i]>=8)),id);
    if (t.isl.some(Boolean)) {
      assert.equal(p,3,id);
      forks++;
    } else if (p===3) plain++;
    assert.ok(S.jumpSlots(t)<=4,id);
    for (const [kind,at] of t.jumps) {
      const first = kind===3 ? -((at-t.back[at]+t.n)%t.n) : 0;
      let bend = 0;
      for (let j=first;j<=S.jumpSpan(t,kind)+S.JUMP_LAND+(kind===4 ? 4 : 0);j++) {
        const k = (at+j+t.n)%t.n;
        bend += Math.abs(t.kap[k])*t.dl[k];
      }
      assert.ok(bend<=.051,'unsafe approach or landing '+id);
    }
  }
}
assert.ok(forks>0 && plain>0,'fork only when there is room on NeoMojara');

// These seeds used to escape from a D loop into a plain A outline at minimum length.
for (const [p,seeds] of [[3,[6839,26379]],[4,[7816,19540]],[5,[7816,13678,20517]]]) {
  for (const seed of seeds) for (const division of [0,1]) {
    const t = S.trackMake(seed,p,division,{len:-5,wid:7});
    assert.equal(t.form%4,3,'lost loop '+[p,division,seed]);
    assert.ok(Math.abs(t.len-S.trackMake(seed,p,division).len*.56)<1e-6);
    assert.ok(t.w.includes(15));
  }
}
console.log('PASS shorter and wider tracks retain the requested dimensions and family');
