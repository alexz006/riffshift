import assert from 'node:assert/strict';
import * as S from '../../server/sim.mjs';

// Each group of four is one variant of A (perimeter), B (pocket), C (offset) and D (special).
const counts = [
  [0,0,0,0, 0,0,0,0, 0,0,0,0],
  [0,0,0,0, 0,0,0,0, 0,0,0,0],
  [0,0,1,1, 0,0,1,3, 0,0,1,2],
  [0,0,1,2, 0,0,1,1, 0,0,1,2],
  [0,0,2,2, 0,0,1,2, 0,0,2,3],
  [1,2,2,3, 1,1,3,3, 1,1,2,4]
];
assert.deepEqual(S.SHAPE_ROWS.map(row => row.map(p => p.nx)), counts);
for (const [p,row] of S.SHAPE_ROWS.entries()) {
  for (const [index,plan] of row.entries()) {
    assert.equal(plan.radius, [26,27,28,31,30,31][p]);
    assert.equal(plan.coaster, p === 1 ? [0,1,0,-1][index%4] : 0);
    const corners = plan.corners.map(([x,y]) => [plan.axes[0][x], plan.axes[1][y]]);
    assert.ok(corners.length >= 4);
    let crossings = 0;
    for (let i=0; i<corners.length; i++) {
      const j = (i+1)%corners.length, dx = corners[j][0]-corners[i][0], dy = corners[j][1]-corners[i][1];
      assert.ok(dx || dy);
      for (let a=0; a<i; a++) {
        const b = (a+1)%corners.length;
        if (b === i || j === a) continue;
        const ex = corners[b][0]-corners[a][0], ey = corners[b][1]-corners[a][1], det = dx*ey-dy*ex;
        const x = corners[a][0]-corners[i][0], y = corners[a][1]-corners[i][1];
        if (Math.abs(det)<1e-6) {
          if (Math.abs(x*dy-y*dx)<1e-6) {
            const t = x*dx+y*dy, u = t+ex*dx+ey*dy;
            assert.ok(Math.max(t,u)<0 || Math.min(t,u)>dx*dx+dy*dy);
          }
          continue;
        }
        const t = (x*ey-y*ex)/det, u = (x*dy-y*dx)/det;
        if (t< -1e-8 || t>1+1e-8 || u< -1e-8 || u>1+1e-8) continue;
        assert.ok(t>1e-8 && t<1-1e-8 && u>1e-8 && u<1-1e-8);
        crossings++;
      }
    }
    assert.equal(crossings,plan.nx);
  }
}
console.log('PASS 72 outlines, crossings and stage radii');

// Measure turns on the finished lap. Count a mirrored or rotated shape the same way.
function arcsOf(t, threshold) {
  const arcs = [];
  let arc;
  for (let i=0;i<t.n;i++) {
    const k = t.kap[i];
    if (Math.abs(k)<threshold) { arc = null; continue; }
    if (!arc || arc.angle*k < 0) {
      arc = { start:i, end:i, angle:0, bank:0 };
      arcs.push(arc);
    }
    arc.end = i+1;
    arc.angle += k*t.dl[i];
    if (Math.abs(t.bank[i]) > Math.abs(arc.bank)) arc.bank = t.bank[i];
  }
  return arcs;
}

function checkCoaster(t, direction, label, minRise = 13) {
  const turns = arcsOf(t,.012).filter(a => Math.abs(Math.abs(a.angle)-Math.PI)<.22);
  const z = t.uz;
  // Several half-turns may be adjacent. The long one must climb or descend
  // all the way through the arc, with its crest outside the bend.
  const turn = turns.find(({start,end}) => direction*(z[end]-z[start]) >= minRise);
  assert.ok(turn,'missing graded half-turn '+label);
  const {start,end} = turn;
  const from = direction > 0 ? end : start-14;
  const peak = Math.max(...z.slice(from, from+15)), crest = z.indexOf(peak,from);
  assert.ok(peak >= 15 && (direction > 0 ? crest > end : crest < start),'hill too low or misplaced '+label);
  assert.ok(crest-48 > 8 && crest+48 < t.n-14,'slope on grid '+label);
  for (let j=crest-48; j<crest+48; j++) {
    const grade = (z[j+1]-z[j])/t.dl[j];
    assert.ok(Math.abs(grade)<=.120001 && grade*(j<crest ? 1 : -1)>0,'coaster grade '+label);
    assert.ok(2*z[j]-z[j-1]-z[j+1]<=.00225*S.TRACK_DS**2+1e-8,'sharp crest '+label);
  }
  for (const [kind,j] of t.jumps)
    assert.ok(j-10 >= crest+48 || j+S.jumpSpan(t,kind)+S.JUMP_LAND <= crest-48,'jump on slope '+label);
}

// Both directions, a tight neighbouring return and a short course with a ramp.
for (const [seed, direction, len, wid, rise] of [[22471,1,-2,2,15],[146488950,-1,-2,2,15],[13678,-1,-5,7,13],[189538,1,-5,7,13]]) {
  const t = S.trackMake(seed,1,1,{len,wid});
  checkCoaster(t,direction,'Drakonix '+seed,rise);
}
for (const seed of [5862,4885,18563]) {
  const t = S.trackMake(seed,1,1,S.TRACK_DEFAULT);
  assert.ok(Math.max(...t.uz) >= 16,'high outer loop '+seed);
}
assert.ok(S.trackMake(189538,1,1,{len:-5,wid:7}).jumps.length,'short course lost its jump');

function hasWave(t) {
  const extremes = [];
  for (const z of t.uz) if (Math.abs(z)>1.5 && extremes.at(-1)!==Math.sign(z)) extremes.push(Math.sign(z));
  return extremes.length >= 5;
}

function hasS(t) {
  const arcs = arcsOf(t,.0001);
  const broad = a => Math.abs(a.angle) > Math.PI/4 && Math.abs(a.angle) < .44*Math.PI;
  return arcs.some((a,i) => i && broad(a) && broad(arcs[i-1]) && a.bank*arcs[i-1].bank < 0);
}

function checkLap(t,p,profile,label) {
  assert.ok(!t.fallback && Number.isInteger(t.form) && t.form>=0 && t.form<12, 'unexpected fallback '+label);
  assert.equal(t.form%4,S.shapeIndex(t.seed)%4,'lost family '+label);
  const plan = S.SHAPE_ROWS[p][t.form], family = t.form%4;
  assert.equal(t.cross.length,plan.nx,label);
  assert.ok(t.kap.every(k => Math.abs(k)*plan.radius < 1.02), 'tight bend '+label);
  if (p>=4) assert.ok(t.aspect <= 3, 'elongated outline '+label);
  if (family===0 && p<4) {
    const arcs = arcsOf(t,.006);
    const changes = arcs.filter((a,i) => a.angle*arcs[(i+1)%arcs.length].angle<0).length;
    assert.equal(changes,2*p,'perimeter steering changes '+label);
  }
  if (plan.coaster) checkCoaster(t,plan.coaster,label);
  if (p===3) for (let k=0;k<t.items.length;k+=S.ITEM_N) {
    if (t.items[k] === S.IT_BACK) assert.ok(Math.abs(t.items[k+S.IT_SIDE]) >= 2.5,'no passing lane '+label);
  }
  assert.ok(t.cross.filter(c => c.kind === 2).length <= 2,label);
  if (p!==3) assert.ok(!t.isl.some(Boolean),label);
  assert.equal(t.w[0],S.TRACK_HW,label);
  assert.ok(t.w.includes(S.TRACK_HW+profile.wid),'lost road width '+label);
  for (let j=-14;j<=10;j++) assert.ok(Math.abs(t.kap[(j+t.n)%t.n]) < .005,'curved grid '+label);
  for (let j=0;j<t.n;j++) {
    const bridge = t.cross.some(c => c.kind===1 &&
      [c.a,c.b].some(k => Math.min(Math.abs(k-j),t.n-Math.abs(k-j)) <= 26));
    assert.ok(Math.abs(t.uz[j]-t.uz[(j+1)%t.n]) <= (bridge ? .2 : .120001)*t.dl[j],'grade '+label);
  }
  for (const c of t.cross) if (c.kind===2) assert.ok(Math.abs(t.pz[c.a]-t.pz[c.b]) < .01,label);
  // A missing feature must not leave a hole or a respawn point behind.
  let holes = 0;
  for (const [kind,j] of t.jumps) {
    if (kind===3) {
      holes += t.hole;
      const run = (j-t.back[j]+t.n)%t.n;
      assert.ok(run >= (p>=4 ? 32 : S.GAP_RUN),'short run-up '+label);
      for (let k=0;k<t.hole;k++) assert.ok(t.gap[(j+S.GAP_UP+k)%t.n]&4,label);
    } else if (kind===4) {
      holes++;
      assert.ok(t.gap[(j+S.BRK_UP)%t.n]&4,label);
    }
    let bend = 0;
    for (let k=0;k<=S.jumpSpan(t,kind)+S.JUMP_LAND;k++) {
      const at = (j+k)%t.n;
      bend += Math.abs(t.kap[at])*t.dl[at];
    }
    assert.ok(bend <= .051,'curved landing '+label);
  }
  assert.equal(t.gap.filter(g => g&4).length,holes,label);
  if (!t.jumps.some(([k])=>k===3)) assert.ok(t.back.every((b,i)=>b===i),label);
}

// Check the full lap, including the second summit and its exit.
const double = S.trackMake(112929568,1,1,S.TRACK_DEFAULT);
checkLap(double,1,S.TRACK_DEFAULT,'double descent');
assert.ok(arcsOf(double,.0001).filter(a => Math.abs(Math.abs(a.angle)-Math.PI)<.22 &&
  double.uz[a.start]-double.uz[a.end]>12).length>=2,'two downhill half-turns on the long switchback');
assert.ok(double.uz.every((z,i,a) => 2*z-a[(i+a.length-1)%a.length]-a[(i+1)%a.length] <=
  .00225*S.TRACK_DS**2+1e-8),'sharp crest on the double descent');

// On NHX measure the drop through the turn itself, including the tangent
// between two quarter-turns. A high point elsewhere on the lap is not enough.
for (const [seed, drop] of [[5862,18],[22471,18],[31337,18],[146488950,10],[20261207,16]]) {
  const t = S.trackMake(seed,4,1,S.TRACK_DEFAULT), z = t.uz;
  const arcs = arcsOf(t,.0001), descents = [];
  for (const [i,a] of arcs.entries()) {
    let {start,end,angle} = a;
    const b = arcs[i+1];
    if (Math.abs(angle)<2 && b && angle*b.angle>0 && b.start-end<=20) {
      end = b.end;
      angle += b.angle;
    }
    if (Math.abs(Math.abs(angle)-Math.PI)>.15) continue;
    if (z.slice(start,end).every((h,k) => h>z[start+k+1])) descents.push(z[start]-z[end]);
  }
  assert.ok(Math.max(...descents)>=drop,'missing downhill turn on NHX '+seed);
  if (seed===20261207) assert.ok(descents.filter(h => h>=10).length>=2,'second NHX descent');
  for (const {a,b} of t.cross) assert.ok(Math.abs(Math.abs(z[a]-z[b])-8.5)<1e-6,'NHX bridge clearance');
}

// Exercise every requested index with real seeds. Only generated forms count towards coverage.
const seeds = [];
for (let i=1;i<=128;i++) {
  const seed = i*977, index = (Math.imul(seed,0x9e3779b1)>>>13)%12;
  assert.equal(S.shapeIndex(seed),index);
  seeds[index] ??= seed;
}
assert.equal(seeds.filter(Number.isInteger).length,12);
let waves = 0, bends = 0;
for (let p=0; p<6; p++) {
  const seen = new Set();
  for (const seed of seeds) for (const division of [0,1]) {
    const base = S.trackMake(seed,p,division);
    for (const profile of [S.TRACK_DEFAULT,{len:-5,wid:7},{len:3,wid:-2}]) {
      const t = S.trackMake(seed,p,division,profile), label = [p,seed,division,profile.len,profile.wid,t.form].join('/');
      checkLap(t,p,profile,label);
      seen.add(t.form);
      const target = base.len*(.8+.08*(profile.len-S.TRACK_DEFAULT.len));
      assert.ok(Math.abs(t.len-target)<1e-6,'changed length '+label);
      if (profile===S.TRACK_DEFAULT && division) assert.equal(S.trackMake(seed,p,division,profile).hash,t.hash,label);
      if (p===1 && t.form%4===0 && hasWave(t)) waves++;
      if (p===1 && t.form%4===2 && hasS(t)) bends++;
    }
  }
  assert.equal(seen.size,12,'missing variants on planet '+(p+1));
}
assert.ok(waves>0,'stage two waves on the outer loop');
assert.ok(bends>0,'stage two S bends reverse banking');
console.log('PASS 72 playable forms, repeatability, starts, grades, crossings and landings');

// Simulate a landing on a nearby, unrelated arm after a gap launch.
// The race must not accept a shortcut or restore on the other arm.
for (const p of [3,4]) {
  // Fixed legacy layouts keep the adjacent arm within 60 m despite wider live bends.
  const t = S.trackMake(p === 3 ? 53735 : 14655,p,1);
  const j = t.jumps.find(([kind])=>kind===3)[1];
  let nearest = Infinity, other;
  for (let i=0;i<t.n;i++) {
    if (Math.min(Math.abs(j-i),t.n-Math.abs(j-i)) < 22 || t.gap[i] || t.isl[i]) continue;
    const dist = Math.hypot(t.px[i]-t.px[j],t.py[i]-t.py[j]);
    if (dist < nearest) { nearest = dist; other = i; }
  }
  assert.ok(nearest < 60 && nearest > 40);
  const r = S.raceMake({track:t,cars:1,seed:t.seed}), C = r.cars;
  S.carPlace(r,0,other,.5,0);
  C[S.C_HINT] = C[S.C_LAST] = j;
  C[S.C_LAPS] = 1;
  S.raceProgress(r,0);
  assert.equal(C[S.C_TILE],other);
  assert.equal(C[S.C_LAPS],1);
  assert.equal(C[S.C_LAST],j);
  S.raceRestore(r,0);
  assert.equal(C[S.C_TILE],t.back[j]);
}
console.log('PASS no shortcut or recovery on adjacent arm');
