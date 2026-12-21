import assert from 'node:assert/strict';
import * as S from '../../server/sim.mjs';

const counts = [[0,0,0,0,0,0], [0,0,0,0,0,0], [1,1,1,1,1,1],
  [0,1,0,1,1,1], [1,1,2,2,1,2], [3,2,2,3,2,2]];
assert.deepEqual(S.SHAPE_ROWS.map(row => row.map(p => p.nx)), counts);
for (const [p,row] of S.SHAPE_ROWS.entries()) {
  for (const [index,plan] of row.entries()) {
    const style = S.shapeStyle(p,index);
    assert.ok(plan.corners.length <= 10);
    assert.ok(style.radius >= style.compactRadius && style.compactRadius >= S.STAGES[p].rmin);
    const make = seed => {
      const state = new Int32Array([seed]);
      return S.shapeGrid(plan,style.radius,3500, [0,260,280,280,340,515][p], () => S.rngStep(state,0));
    };
    const grid = make(977);
    assert.ok(grid);
    assert.deepEqual(grid, make(977));
    assert.notDeepEqual(grid, make(31337));
    const {vx,vy,nx} = grid;
    let crossings = 0;
    for (let i=0; i<vx.length; i++) {
      const j = (i+1)%vx.length, dx = vx[j]-vx[i], dy = vy[j]-vy[i];
      assert.ok(Math.hypot(dx,dy) > style.radius/.46);
      for (let a=0; a<i; a++) {
        const b = (a+1)%vx.length;
        if (b === i || j === a) continue;
        const ex = vx[b]-vx[a], ey = vy[b]-vy[a], det = dx*ey-dy*ex;
        const x = vx[a]-vx[i], y = vy[a]-vy[i];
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
    assert.equal(crossings,nx);
  }
}
console.log('PASS 36 stage outlines: clearance, crossings and repeatability');

for (const [p,target] of [1345,1700,1592,1543,1915,2171].entries()) {
  const fits = (plan,i) => S.shapeGrid(plan,S.shapeStyle(p,i).compactRadius,target,[0,260,283,282,314,448][p],()=>.5);
  const choices = S.SHAPE_ROWS[p].filter(fits);
  assert.ok(choices.length >= 3, 'at least three outlines at standard length on stage ' + (p+1));
}

for (let p=0; p<6; p++) {
  const net = [977,31337,20261207].map(seed => S.trackMake(seed,p,1,S.TRACK_DEFAULT).form);
  assert.equal(new Set(net).size,3);
  assert.ok(!net.includes(undefined));
  const seen = new Set();
  for (let i=1; i<=12; i++) for (const division of [0,1]) {
    const seed = i*977;
    const t = S.trackMake(seed,p,division,S.TRACK_DEFAULT);
    assert.ok(t.form >= 0 && t.form < 6, 'unexpected classic fallback ' + [seed,p,division]);
    seen.add(t.form);
    // Count total steering, including offsets, in quarter turns per lap.
    const turns = t.kap.reduce((sum,k,j) => sum + Math.abs(k)*t.dl[j],0)*2/Math.PI;
    assert.ok(turns < [9,9,9,11,9,11][p], [p,seed,turns]);
    const radius = S.shapeStyle(p,t.form).compactRadius;
    assert.ok(t.kap.every(k => Math.abs(k)*radius < 1.02));
    assert.ok(S.terrainReady(t,t.alt));
    if (p >= 4) assert.ok(t.aspect <= 2.5);
    if (p === 3) for (let k=0;k<t.items.length;k+=S.ITEM_N) {
      if (t.items[k] === S.IT_BACK) assert.ok(Math.abs(t.items[k+S.IT_SIDE]) >= 2.5);
    }
    assert.ok(t.cross.filter(c => c.kind === 2).length <= 2);
    if (p === 2) assert.equal(t.cross.length,1);
    if (p === 5) {
      assert.ok(t.cross.filter(c => c.kind === 1).length >= 2);
      assert.equal(t.jumps.filter(([k])=>k===3).length,division+1);
    }
    assert.equal(t.isl.some(Boolean),p===3);
    for (let j=-14;j<=10;j++) assert.ok(Math.abs(t.kap[(j+t.n)%t.n]) < .005);
    for (let j=0;j<t.n;j++) {
      const bridge = t.cross.some(c => c.kind === 1 &&
        [c.a,c.b].some(k => Math.min(Math.abs(k-j), t.n-Math.abs(k-j)) <= 26));
      assert.ok(Math.abs(t.uz[j]-t.uz[(j+1)%t.n]) <= (bridge ? .2 : .120001)*t.dl[j]);
    }
    for (const c of t.cross) if (c.kind === 2) assert.ok(Math.abs(t.pz[c.a]-t.pz[c.b]) < .01);
    for (const [kind,j] of t.jumps) {
      let bend = 0;
      for(let k=0;k<=S.jumpSpan(t,kind)+S.JUMP_LAND;k++) {
        const at = (j+k)%t.n;
        bend += Math.abs(t.kap[at])*t.dl[at];
      }
      assert.ok(bend <= .051);
    }
  }
  assert.ok(seen.size >= 3);
}
console.log('PASS playable forms, start, grades, crossings and landings');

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

// Measure the turn on the finished lap, independently of grid order and mirror.
for (const opts of [S.TRACK_DEFAULT, {len:3,wid:-2}, {len:3,wid:2}]) {
  for (const [seed, form] of [[14655,2],[3908,5],[977,1],[4885,4]]) {
    const t = S.trackMake(seed,1,1,opts);
    assert.equal(t.form,form);
    assert.ok(S.terrainReady(t,t.alt));
    const direction = form === 2 ? 1 : form === 5 ? -1 : 0;
    let returns = 0;
    for (let i=0;i<t.n;i++) {
      if (Math.abs(t.kap[i]) < .01) continue;
      const start = i;
      let turn = 0;
      while (i<t.n && Math.abs(t.kap[i]) >= .01) {
        turn += t.kap[i]*t.dl[i];
        i++;
      }
      if (Math.abs(turn) < 2.9) continue;
      returns++;
      assert.ok(Math.abs(Math.abs(turn)-Math.PI) < .2);
      assert.ok(direction*(t.uz[i]-t.uz[start]) >= 4);
      assert.ok(direction*(t.uz[i]-t.uz[i+28]) >= 4);
      for (const [kind,j] of t.jumps) assert.ok(j>i || j+S.jumpSpan(t,kind)+S.JUMP_LAND < start);
    }
    assert.equal(returns, Math.abs(direction));
    if (!direction) {
      const extremes = [];
      for (const z of t.uz) if (Math.abs(z)>1.5 && extremes.at(-1)!==Math.sign(z)) extremes.push(Math.sign(z));
      assert.deepEqual(extremes, form === 1 ? [1,-1,1,-1,1] : [-1,1,-1,1,-1]);
    }
  }
}
console.log('PASS rising and descending half-turns, waves and landing clearance');

// The long S crosses from one bank to the other without a square corner.
for (const seed of [42011,25402]) {
  const t = S.trackMake(seed,1,1,S.TRACK_DEFAULT);
  const arcs = [];
  let arc;
  for (let i=0; i<t.n; i++) {
    const k = t.kap[i];
    if (Math.abs(k)<.0001) { arc = null; continue; }
    if (!arc || arc.angle*k < 0) {
      arc = { angle:0, bank:0 };
      arcs.push(arc);
    }
    arc.angle += k*t.dl[i];
    if (Math.abs(t.bank[i]) > Math.abs(arc.bank)) arc.bank = t.bank[i];
  }
  const broad = a => Math.abs(a.angle) > Math.PI/4 && Math.abs(a.angle) < .44*Math.PI;
  assert.ok(arcs.some((a,i) => i && broad(a) && broad(arcs[i-1]) && a.bank*arcs[i-1].bank < 0));
}
console.log('PASS stage two S bends reverse banking');
