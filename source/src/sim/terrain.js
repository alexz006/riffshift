// Short, steep ramps and a raised straight. Flatten the road between the
// ramps so that a car can settle before it goes over the far edge.
const TABLE_JUMP = 5;
const jumpSlots = tr => tr.jumps.reduce((sum, [k]) => sum + (k === 1 ? 2 : 1), 0);
function terrainStraight(tr, turn, used, gapRun, seed, alt) {
  const { planet, n, pz, uz } = tr;
  if (!planet || !TERRAIN[planet]) return;
  const slots = jumpSlots(tr);
  const pair = planet >= 4 && slots <= 2 && !alt;
  if (slots >= 4) return;
  const kind = pair ? 1 : TABLE_JUMP, span = jumpSpan(tr, kind);
  const start = (seed >>> 0) % n;
  for (let k = 0; k < n; k++) {
    const at = (start + k) % n, end = at + span + JUMP_LAND;
    if (at < 18 || end >= n - 14 || turn(at - 3, end) > 0.05) continue;
    let clear = true;
    for (let j = at - 8; j <= end; j++) if (used[j] === 1 || tr.isl[j] || tr.w[j] < 7) { clear = false; break; }
    if (!clear || tr.jumps.some(([q, j]) => q === 3 && j > end && j - gapRun <= end)) continue;
    if (tr.cross.some(c => [c.a,c.b].some(j => j >= at-26 && j <= end+26))) continue;
    const lip = at + JUMP_LIP[kind], top = pz[at] + 5.4;
    if (!pair && abs(pz[at+span] - pz[at]) > 1.5) continue;
    tr.jumps.push([kind, at]);
    for (let i = at + 1; i < at + span; i++) {
      const z = pair ? pz[i] + jumpZ(kind, i-at) : i <= lip ? mix(pz[at], top, (i-at)/6)
        : i <= lip+14 ? top : mix(top, pz[at+span], (i-lip-14)/6);
      uz[i] -= z - pz[i];
      pz[i] = z;
    }
    used.fill(1, at-3, end+1);
    return;
  }
}

// A launch above a junction is intentional airtime, independent of the gentle
// grade budget. Keep the last five tiles intact for the shared junction mesh.
function terrainCrossJump(tr, turn, gapRun) {
  if (!TERRAIN[tr.planet] || tr.planet < 2) return;
  const slots = jumpSlots(tr);
  if (slots >= 4) return;
  const { n, pz, uz } = tr;
  for (const cross of tr.cross) if (cross.kind === 2) {
    for (const centre of [cross.a, cross.b]) {
      const at = centre - 13;
      if (at < 12 || centre + 10 >= n - 14 || turn(at, centre + 9) > 0.05) continue;
      if (tr.jumps.some(([kind, j]) => j - (kind === 3 ? gapRun : 10) <= centre + 9 &&
        j + jumpSpan(tr, kind) + JUMP_LAND >= at)) continue;
      if (tr.cross.some(c => c !== cross && [c.a, c.b].some(i => i >= at - 26 && i <= centre + 26))) continue;
      if (abs(pz[at + HUMP_UP] - pz[at]) > 1.8) continue;
      tr.jumps.push([0, at]);
      for (let h = 1; h < JUMP_SPAN[0]; h++) {
        const height = humpZ(h);
        pz[at + h] += height;
        uz[at + h] -= height;
      }
      return;
    }
  }
}

function terrainSignature(tr, alt = tr.alt) {
  const has = kind => tr.jumps.some(([k]) => k === kind);
  switch (tr.planet) {
    case 1: return has(TABLE_JUMP);
    case 2: {
      if (alt) return has(4);
      return tr.cross.some(c => c.kind === 1);
    }
    case 5: return tr.cross.length > 0 && has(alt ? TABLE_JUMP : 1);
    default: return true;
  }
}

// Profile builders by stage, independent of scenery. Empty slots keep the original road.
const TERRAIN = [
  ctx => ctx.seed & 1 ? terrainRun(ctx, [0, 1.8, -1.8, 0], 18) : terrainRun(ctx, [0, 3, 0], 23),
  ctx => terrainRun(ctx, ctx.random() < 0.5 ? [0, 6, -6, 0] : [0, -9, 0], 42),
  ctx => terrainShelf(ctx, ctx.tr.jumps.map(([, at]) => [at])) ||
    terrainRun(ctx, [0, 5, 5, 0], 22) || terrainRun(ctx, [0, 3, 0], 16),
  ctx => terrainShelf(ctx, ctx.tr.cross.filter(c => c.kind === 2).map(c => [c.a, c.b])) ||
    terrainRun(ctx, [0, 4, 4, 8, 8, 0], 26) || terrainRun(ctx, [0, 3, 3, 0], 16),
  ctx => terrainRun(ctx, [0, 10, -5, 0], 48) || terrainRun(ctx, [0, 7, 0], 28) ||
    terrainRun(ctx, [0, 4, 0], 18),
  ctx => {
    // Keep both gaps on one shelf. The second feature needs its own free stretch.
    if (!ctx.tr.jumps.length || !terrainShelf(ctx, [[ctx.tr.jumps[0][1]]])) terrainRun(ctx, [0, -6, 0], 26);
    return terrainRun(ctx, [0, 6, -4, 0], 35) || terrainRun(ctx, [0, 5, 0], 22) ||
      terrainRun(ctx, [0, 3, 0], 16);
  },
];

// Lift the entire run-up and landing, or both roads of a level crossing.
// Extend the shelf across touching reservations and taper only on free tiles.
function terrainShelf({ tr, random, wrap, busy, dz, fit }, groups, raised = false) {
  const start = floor(random() * groups.length), signH = raised ? 1 : random() < 0.5 ? -1 : 1;
  for (let k = 0; k < groups.length; k++) {
    const group = groups[(start + k) % groups.length];
    const pads = group.length === 2 ? [9, 16] : [0];
    for (const width of raised ? [46, 38, 32] : [34, 24, 16, 11]) for (const pad of pads) {
      for (const at of group) for (const dir of [-1, 1]) {
        let i = at;
        while (busy[i] === 1 || (!busy[i] && abs(i - at) <= pad)) {
          dz[i] = 1;
          i = wrap(i + dir);
        }
        // Blend overlapping approaches without a sharp seam.
        for (let s = 1; s < width; s++, i = wrap(i + dir))
          dz[i] = mix(1, dz[i], sstep(0, width, s));
      }
      for (let i = 0; i < tr.n; i++) dz[i] *= signH * (raised ? min(8, width * 0.24) : width * 0.24);
      if (fit()) return true;
    }
  }
  return false;
}

// Heights in metres, separated by the given number of tiles. Try a more
// compact version on short circuits, keeping crests rounded.
function terrainRun({ tr, random, busy, dz, fit }, heights, spacing) {
  const start = floor(random() * tr.n), segments = heights.length - 1;
  for (const factor of [1, 0.8, 0.6]) {
    const width = round(spacing * factor), length = segments * width;
    for (let k = 0; k < tr.n; k++) {
      const at = (start + k) % tr.n;
      if (at + length >= tr.n || busy[at]) continue;
      let end = at + length;
      while (end > at && !busy[end]) end--;
      if (end > at) continue;
      for (let j = 0; j < segments; j++) for (let i = 0; i < width; i++) {
        dz[at + j * width + i] = factor * mix(heights[j], heights[j + 1], sstep(0, width, i));
      }
      if (fit()) return true;
    }
  }
  return false;
}

// Put the crest just outside the half-turn. The steep part of the grade
// then runs through the curve, with the transition on the tangent.
function coasterCrest(kap, direction) {
  const n = kap.length;
  for (let i=0; i<n; i++) {
    if (abs(kap[i]) < .012 || kap[(i+n-1)%n]*sign(kap[i]) > .012) continue;
    let angle = 0, j = i;
    while (j<i+n && kap[j%n]*sign(kap[i]) > .012) angle += abs(kap[j++%n])*TRACK_DS;
    // A neighbouring, tighter switchback can also turn through 180 degrees.
    if (abs(angle-PI) <= .22 && abs((j-i)*TRACK_DS - PI*COASTER_RADIUS) < 2*TRACK_DS)
      return (direction > 0 ? j+10 : i+n-10) % n;
  }
  return -1;
}

// Climb from road level and return to it. Both ends and the summit are
// tangent to the horizontal. Limit the grade change to 0.46 m / 14 tiles.
function terrainPeak({ dz, fit }, crest, span) {
  const blend = 14;
  for (let j=0; j<span; j++) {
    const d = min(j,span-j);
    const ramp = d < blend ? d*d/(2*blend) : d-blend/2;
    const h = .46 * (2*j <= span ? span-blend-ramp : ramp);
    dz[crest-j] = dz[crest+j] = h;
  }
  return fit();
}

// Centre a downhill run over a bend. On a second ridge, require a sweeping
// return and enough room left after placing the grid, jumps and first hill.
function terrainRidge(ctx, minAngle = 0, maxSpan = 52) {
  const {tr, busy} = ctx;
  let crest, span = 0, best = 0;
  for (let i=0; i<tr.n;) {
    if (busy[i]) { i++; continue; }
    const start = i;
    while (i<tr.n && !busy[i]) i++;
    const margin = min(52, floor((i-start)/2));
    if (margin < 36) continue;
    for (let at=start+margin; at<=i-margin; at++) {
      const width = min(maxSpan, at-start, i-at);
      let angle = 0;
      for (let j=at+7; j<at+width-7; j++) angle += tr.kap[j]*TRACK_DS;
      if (abs(angle) < minAngle) continue;
      const score = width + 5*abs(angle);
      if (score > best) { crest = at; span = width; best = score; }
    }
  }
  return span && terrainPeak(ctx,crest,span);
}

function terrainApply(tr, seed, gapRun, trailer, style, ridges, hill) {
  const build = TERRAIN[tr.planet];
  if (!build) return;
  const { n, px, py, pz } = tr, state = new Int32Array([seed ^ 0x4ab79d13]);
  const random = () => rngStep(state, 0), wrap = i => (i + n) % n;
  const busy = new Uint8Array(n), dz = new Float64Array(n);
  // 1 may only move as a unit, 2 must stay at the original height.
  const reserve = (a, b, lock = 2) => {
    for (let i = a; i <= b; i++) busy[wrap(i)] = max(lock, busy[wrap(i)]);
  };
  reserve(-14, 8);
  for (let i = 0; i < n; i++) if (tr.isl[i]) reserve(i - 4, i + 4, 1);
  for (const { a, b, kind } of tr.cross) {
    const pad = kind === 1 ? 26 : 9;
    reserve(a - pad, a + pad, kind === 1 ? 2 : 1);
    reserve(b - pad, b + pad, kind === 1 ? 2 : 1);
  }
  for (const [kind, at] of tr.jumps)
    reserve(at - (kind === 3 ? gapRun : 10), at + jumpSpan(tr, kind) + JUMP_LAND + (kind === 4 ? 4 : 0), 1);

  // Fit the whole candidate before touching the road. Bound the extra height
  // and the resulting grade. A failed fit never requests another circuit.
  function apply() {
    for (const { a, b } of tr.cross) if (dz[a] !== dz[b]) return false;
    let scale = 1;
    for (let i = 0; i < n; i++) {
      if (busy[i] === 2 && dz[i]) return false;
      const j = (i + 1) % n, d = dz[j] - dz[i];
      // Limit convex curvature as well as grade. A short, gentle ramp can
      // still unload the suspension when the car goes over its crest.
      const prev = wrap(i - 1), bend = dz[i] - dz[prev] - d;
      if (bend > 1e-10) {
        const base = 2 * pz[i] - pz[prev] - pz[j];
        scale = min(scale, (0.00225 * TRACK_DS * TRACK_DS - base) / bend);
      }
      if (!d) continue;
      if (busy[i] && busy[j]) return false;
      const limit = 0.12 * hypot(px[j] - px[i], py[j] - py[i]), rise = pz[j] - pz[i];
      if (abs(rise) > limit) return false;
      scale = min(scale, (limit - sign(d) * rise) / abs(d));
    }
    if (scale < 0.4) return false;
    for (let i = 0; i < n; i++) if (dz[i]) {
      pz[i] += scale * dz[i];
      busy[i] = 2;
    }
    return true;
  }
  function fit() {
    const accepted = apply();
    dz.fill(0);
    return accepted;
  }
  const ctx = { tr, seed, random, wrap, busy, dz, fit };
  if (hill) {
    if (!terrainPeak(ctx,hill.crest,hill.span)) return false;
    if (tr.n < 330 || !terrainRidge(ctx, .75*PI)) terrainRun(ctx, [0,5,-4,0], 40);
    return true;
  }
  if (style?.waves) {
    const raised = terrainRidge(ctx);
    const waves = style.waves > 0 ? [0,6,-6,6,-6,6,0] : [0,-5,5,-5,5,-5,0];
    if (terrainRun(ctx, waves, 44) || terrainRun(ctx, [0,6,-6,0], 36) || raised) return;
  }
  if (!trailer && tr.planet === 0) {
    if (terrainRun(ctx, seed & 1 ? [0, 3, -3, 0] : [0, 4, 0], 32)) return;
  }
  if (!trailer && tr.planet === 5) {
    if (tr.jumps.length && terrainShelf(ctx, [[tr.jumps[0][1]]], true)) {
      terrainRun(ctx, [0, -8, 0], 32);
      return;
    }
    if (terrainRun(ctx, [0, -10, 4, 0], 43)) return;
  }
  // NHX: put the ridge on a hairpin or on a pair of turns. Keep the low hills on compact layouts.
  // Do not move a filler hill into the approach to a launch.
  if (style && tr.planet === 4 && terrainRidge(ctx, 0, 68)) {
    terrainRidge(ctx, .75*PI);
    return;
  }
  build(ctx);
  if (ridges) {
    // Keep the junction shelf, then fit a ridge and a hollow on free stretches.
    terrainShelf(ctx, tr.jumps.map(([, at]) => [at]), true);
    for (const h of [-9, 8, -6]) {
      if (!terrainRun(ctx, [0, h, 0], 35) &&
          !terrainRun(ctx, [0, h * .5, 0], 22)) break;
    }
  }
}
