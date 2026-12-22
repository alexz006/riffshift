// The track: a closed loop of waypoints and tiles made from a seed (rrr3d Trace). Axes: x, y ground, z up.
const TRACK_LANES = 4;   // rrr3d Map: new Trace(4)
const TRACK_DS = 4;      // metres between waypoints
const TRACK_HW = 8;      // road half width, m
const TRACK_WALL = 1.1;  // wall height
function wallScale(style) {
  if (style === 6) return 1 / 3;
  return style === 2 || style === 4 || style === 5 ? .5 : 1;
}
function trackWallHeight(tr) {
  return tr.trailerWallHeight ?? TRACK_WALL * wallScale(PLANETS[tr.planet]?.road);
}
// A break in the upper deck still has a lower landing with its own rails.
const lowerRail = (tr, i) => (tr.gap[i] & 4) && tr.under[i];
const railBase = (tr, i, a, b, u) => lowerRail(tr, i)
  ? mix(tr.uz[i], tr.uz[(i + 1) % tr.n], u)
  : tr.quad[a + 2] + (tr.quad[b + 2] - tr.quad[a + 2]) * u;
const TRACK_RMIN = 26;   // tightest centre-line radius
const TRACK_BANK = 9 * D2R; // max banking
const HUMP_UP = 5, HUMP_DOWN = 3, HUMP_H = 2.4; // hump: rise tiles, fall tiles, height
const HUMP_TWO = 14;     // double jump: tiles to the second hump
const DROP_UP = 12, DROP_H = 1.8; // ledge: rise tiles, step height
const GAP_UP = 5, GAP_HOLE = 2, GAP_DOWN = 5, GAP_H = 2.9, GAP_LAND = 1.3; // hole jump: rise, hole, landing tiles, heights
const GAP_RUN = 22;      // tiles back to put a car lost at a hole
const BRIDGE_UP = 5.5, BRIDGE_DOWN = 3, BRIDGE_DECK = 9; // bridge: m up, m down, deck half length in tiles
const BRK_RISE = 12, BRK_UP = 15, BRK_H = 4.6, BRK_UNDER = 2; // broken bridge: rise tiles, end tile, height, road-below offset
const GAP_CLIMB = 7, GAP_CLEAR = 3; // most climb of a hole's run-up, land under a hole below its lower end, m
const JUMP_LAND = 14;    // straight tiles after a jump
const TR_UQ = new Float64Array(12); // road under a broken bridge's end, for trackRay
const ISLE_CORNER = 0.7; // radius shared by wall mesh and contacts
const ISLE_RUN = 3.1; // length of the ramp at an island end
const ISLE_HW = 2, ISLE_ROAD = 10.5; // island half width, road half width around it
const TR_HIT = new Float64Array(5); // trackRay result: distance, normal, tile
// Road items, ITEM_N numbers each: kind, position, normal, tile, metres from start, side offset.
const OIL_BLOBS = [[0, 0, 1.25], [0.85, 0.45, 0.75], [-0.8, 0.5, 0.62], [-0.45, -0.85, 0.75], [0.8, -0.7, 0.55], [1.5, 0.1, 0.3], [-1.3, -0.3, 0.34]]; // oil stain circles: x, y, radius
const ITEM_N = 10, IT_K = 0, IT_X = 1, IT_NX = 4, IT_TILE = 7, IT_SD = 8, IT_SIDE = 9;
const IT_OIL = 0, IT_MINE = 1, IT_FIX = 2, IT_AMMO = 3, IT_BOOST = 4, IT_PAD = 5, IT_SLOW = 6, IT_BACK = 7, IT_MONEY = 8, IT_SHELL = 9; // IT_PAD speed arrows, IT_BACK reversed arrows
// Names in the classic campaign order, with the original asset keys and generator salts.
// Appearance: key, generator salt, road style, skies, colours, light, spill.
const PLANETS = [
  { name: 'KhemVII', key: 'cinder', salt: 0, chasm: 1, road: 1, skies: ['cinder', 'cinder2'], col: ['#ff9a4a', '#7a2410'], oil: [0, 0, 0], heap: [0.80, 0.62, 0.38],
    sun: [9.2, 6.2, 3.9], hor: [1.05, 0.60, 0.33], zen: [0.07, 0.16, 0.40], soil: [1, 0.76, 0.6] },
  { name: 'Drakonix', key: 'verdigris', salt: 2, road: 3, skies: ['verdigris', 'verdigris2'], col: ['#9be08a', '#1f5a3a'], oil: [0, 0, 0], pool: [0.03, 0.42, 0.06] /* slowing patch drawn as a pool */, heap: [0.80, 0.62, 0.38],
    sun: [6.4, 7.6, 5.0], hor: [0.55, 0.80, 0.52], zen: [0.04, 0.20, 0.22], soil: [0.62, 1.05, 0.62] },
  { name: 'Fogmire', key: 'ashfall', salt: 3, road: 4, skies: ['ashfall', 'ashfall2'], night: 1, col: ['#5b6fd6', '#1b1238'], oil: [0.6, 0.16, 0.01], heap: [0.5, 0.48, 0.5],
    sun: [2.9, 3.3, 4.8], hor: [0.07, 0.065, 0.14], zen: [0.012, 0.012, 0.035], soil: [0.55, 0.50, 0.55] },
  { name: 'NeoMojara', key: 'ochre', salt: 5, road: 5, skies: ['mojave', 'mojave2'], dust: 0.0035, col: ['#f0c060', '#7a4a12'], oil: [0, 0, 0], heap: [0.86, 0.66, 0.36],
    sun: [9.0, 7.4, 4.6], hor: [0.95, 0.72, 0.42], zen: [0.10, 0.22, 0.42], soil: [1.05, 0.82, 0.5] },
  { name: 'NHX', key: 'brine', salt: 1, road: 2, skies: ['brine', 'brine2'], col: ['#6fe0d0', '#0f4a58'], ice: 1, oil: [0, 0, 0], heap: [0.93, 0.96, 1],
    sun: [7.6, 7.0, 6.2], hor: [0.62, 0.74, 0.80], zen: [0.05, 0.22, 0.42], soil: [0.72, 0.95, 1.25] },
  { name: 'Infernox', key: 'umbra', salt: 4, road: 6, skies: ['umbra', 'umbra2'], col: ['#ff682e', '#451313'], lava: true, oil: [1, .105, .004], heap: [0.6, 0.55, 0.8],
    sun: [8.2, 5.3, 3.8], hor: [.72,.24,.14], zen: [.12,.095,.15], soil: [.86,.13,.04] },
];
// Base jumps only. The raised table is fitted to the road after crossing alignment.
const humpZ = (h) => h < 0 || h > HUMP_UP + HUMP_DOWN ? 0 : h <= HUMP_UP ? HUMP_H * (h / HUMP_UP) ** 2 : HUMP_H * (1 - (h - HUMP_UP) / HUMP_DOWN);
const jumpZ = (k, h, g = GAP_HOLE) => k === 0 ? humpZ(h) : k === 1 ? humpZ(h) + humpZ(h - HUMP_TWO)
  : k === 2 ? (h < 0 || h > DROP_UP ? 0 : DROP_H * sstep(0, DROP_UP, h))
  : k === 4 ? (h < 0 || h > BRK_UP ? 0 : BRK_H * sstep(0, BRK_RISE, h))
  : h < 0 || h > GAP_UP + g + GAP_DOWN ? 0 : h <= GAP_UP ? GAP_H * (h / GAP_UP) ** 2 : h < GAP_UP + g ? mix(GAP_H, GAP_LAND, (h - GAP_UP) / g) : GAP_LAND * (1 - (h - GAP_UP - g) / GAP_DOWN);
const JUMP_SPAN = [HUMP_UP + HUMP_DOWN, HUMP_TWO + HUMP_UP + HUMP_DOWN, DROP_UP + 1, GAP_UP + GAP_HOLE + GAP_DOWN, BRK_UP + 1, 26];
const jumpSpan = (tr, kind) => JUMP_SPAN[kind] + (kind === 3 ? tr.hole - GAP_HOLE : 0);
const JUMP_LIP = [HUMP_UP, HUMP_UP, DROP_UP, GAP_UP, BRK_UP, 6];

// Circuit rules per place (rows 1-5 rrr3d worlds, 6 own): fig, wind, rmin/rvar, len m, hill, jumps, hole, items.
// Full rules for Division A, single and network races. Division B omits the planet's intro.
const STAGES = [
  { note: 'Gentle hills, jumps and sand drifts', noteB: 'Gentle hills and wide roads', intro: 'slow', fig: [0], more: 0, wind: 0.6, rmin: 26, rvar: 55, len: [1200, 2200], hill: 1, jumps: [0], hole: 2, narrow: 0, wmin: 8, isl: 0, cross: 0, oil: 0, slow: 3, mines: 0, bonus: 3, pads: 0, back: 0 },
  { note: 'Toxic green spills and boost arrows', noteB: 'Toxic green spills and narrow stretches', intro: 'pads', fig: [1, 0], more: 0, wind: 0.4, rmin: 24, rvar: 30, len: [1400, 2700], hill: 1.4, jumps: [0, 2], hole: 2, narrow: 2, wmin: 6.2, isl: 0, cross: 0, oil: 0, slow: 3, mines: 0, bonus: 4, pads: 1, back: 0 },
  { note: 'Slippery puddles, jumps and minefields', noteB: 'Swamp roads, slippery puddles and jumps', intro: 'mines', fig: [2, 1, 5], more: 0, wind: 0.5, rmin: 23, rvar: 40, len: [1400, 2600], hill: 1.6, jumps: [3, 4, 1], hole: 4, narrow: 2, wmin: 6, isl: 0, cross: 1, oil: 4, slow: 0, mines: 2, bonus: 4, pads: 1, back: 0 },
  { note: 'Desert forks, canyon jumps and reverse arrows', noteB: 'Desert forks and jumps over deep canyons', intro: 'back', fig: [3, 2, 5], more: 1, wind: 0.5, rmin: 22, rvar: 34, len: [1400, 2600], hill: 1.8, jumps: [3, 0, 2], hole: 6, narrow: 3, wmin: 5.8, isl: 1, cross: 2, oil: 5, slow: 0, mines: 4, bonus: 5, pads: 2, back: 1 },
  { note: 'Icy hills, snowdrifts and long jumps', noteB: 'Icy hills and long jumps', intro: 'slow', fig: [4, 3, 5], more: 1, wind: 0.45, rmin: 20, rvar: 26, len: [1700, 2900], hill: 2.1, jumps: [3, 4, 2, 0], hole: 7, narrow: 4, wmin: 5.4, isl: 0, cross: 3, oil: 7, slow: 3, mines: 6, bonus: 6, pads: 3, back: 1 },
  { note: 'Crossings, double gaps and reverse arrows on bends', noteB: 'Crossings, jumps and reverse arrows on bends', intro: 'gapPair', fig: [3, 4, 2], more: 2, wind: 0.45, rmin: 19, rvar: 24, len: [2100, 3300], hill: 2.2, jumps: [3], gapPair: 30, hole: 8, gapRun: 32, narrow: 4, wmin: 5.2, isl: 0, cross: 3, oil: 8, slow: 0, mines: 7, bonus: 6, pads: 3, back: 5, insidePads: true },
];
// figure params (rrr3d worlds, dumbbell own): block size, squares cut, crossings, grid unevenness, shear
const FIGS = [{ gsize: [2, 3], gcut: [1, 4], gx: [0, 0], gvar: 0.4, shear: 0 }, { gsize: [1, 1], gcut: [0, 0], gx: [0, 0], gvar: 0.15, shear: 0 }, { gsize: [2, 3], gcut: [1, 4], gx: [1, 2], gvar: 0.25, shear: 0.38 },
  { gsize: [1, 3], gcut: [0, 2], gx: [1, 2], gvar: 0.25, shear: 0 }, { gsize: [2, 4], gcut: [4, 9], gx: [2, 3], gvar: 0.2, shear: 0 }, { gsize: [2, 3], gcut: [0, 0], gx: [0, 0], gvar: 0.3, shear: 0 }];
function stageOf(pl, division = 1) {
  const stage = STAGES[min(pl, STAGES.length - 1)];
  return division === 0 ? { ...stage, [stage.intro]: 0, note: stage.noteB } : stage;
}
const INTRO_ITEM = { slow: IT_SLOW, pads: IT_PAD, mines: IT_MINE, back: IT_BACK };
// generator params for a place: planet record, stage row, one figure
function planetAt(pl, seed = 0, division = 1, trailer = false) {
  const S = stageOf(pl, division);
  const figures = trailer && pl === 5 ? [4, 3, 5] : S.fig;
  const type = figures[(Math.imul(seed | 0, 0x9E3779B1) >>> 16) % figures.length];
  const planet = Object.assign({}, PLANETS[pl], S, FIGS[type], { type });
  if (pl === 3 && division === 1 && !trailer) {
    planet.hill = 2.4;
    planet.ridges = true;
  }
  return planet;
}

// Draw a circuit on uneven squared paper. Figures: 0 block, 1 comb, 2 slanted block, 3 chain, 4 knot, 5 dumbbell.
// Returns the corners in order and the crossing count, or null.
function trackGrid(P, R2) {
  const N = 13, cell = new Uint8Array(N * N), at = (x, y) => x < 0 || y < 0 || x >= N || y >= N ? 0 : cell[y * N + x];
  const fill = (x0, y0, a, b) => { for (let y = y0; y < y0 + b; y++) for (let x = x0; x < x0 + a; x++) cell[y * N + x] = 1; };
  const ri = (a, b) => a + floor(R2() * (b - a + 1)); // integer a..b
  // check: `parts` pieces, no holes, exactly `pinch` corner-only contacts
  const ok = (parts, pinch) => {
    let cnt = 0; for (let k = 0; k < N * N; k++) if (cell[k]) cnt++;
    if (cnt < 1) return false;
    for (let k = 0; k < N; k++) if (cell[k] || cell[(N - 1) * N + k] || cell[k * N] || cell[k * N + N - 1]) return false; // rim stays free
    const seen = new Uint8Array(N * N), flood = (s, v) => { const st = [s]; let c = 0; seen[s] = 1; while (st.length) { const k = st.pop(), x = k % N, y = (k - x) / N; c++;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy, q = Y * N + X; if (X < 0 || Y < 0 || X >= N || Y >= N || seen[q] || cell[q] !== v) continue; seen[q] = 1; st.push(q); } } return c; };
    let pc = 0; for (let k = 0; k < N * N; k++) if (cell[k] && !seen[k]) { flood(k, 1); pc++; }
    if (pc !== parts || flood(0, 0) !== N * N - cnt) return false;
    let pn = 0; for (let y = 1; y < N; y++) for (let x = 1; x < N; x++) { const a = at(x - 1, y - 1), b = at(x, y - 1), c = at(x - 1, y), d = at(x, y); if ((a && d && !b && !c) || (b && c && !a && !d)) pn++; }
    return pn === pinch;
  };
  const T = P.type; let want = 0, parts = 1;
  if (P.compact) {
    // Two loops meeting at one corner, with a long side for the double gap.
    const a = ri(4, 6), b = ri(1, 2);
    fill(2, 3, a, b);
    fill(2 + a, 3 + b, ri(1, 2), ri(1, 2));
  } else if (T === 1) {
    const alt = R2() < 0.5, m = alt ? ri(3, 5 + P.more) : 2 * ri(2, 3) - 1, x0 = (N - m) >> 1, y0 = 6;
    for (let c = 0; c < m; c++) { cell[y0 * N + x0 + c] = 1; if (alt || !(c & 1)) { const h = ri(1, 3), up = alt && c & 1 ? -1 : 1; for (let e = 1; e <= h; e++) cell[(y0 + up * e) * N + x0 + c] = 1; } }
    if (!ok(1, 0)) return null;
  } else if (T === 5) {
    const a = ri(2, 3), b = ri(2, 3), c = ri(2, 3), d = ri(2, 3), L = ri(2, 3 + P.more), x0 = (N - a - L - c) >> 1, y0 = 5, ny = y0 + ri(0, b - 1);
    fill(x0, y0, a, b); fill(x0 + a, ny, L, 1); fill(x0 + a + L, ny - ri(0, d - 1), c, d);
    if (!ok(1, 0)) return null;
  } else {
    const a = ri(P.gsize[0], P.gsize[1]), b = ri(P.gsize[0], P.gsize[1]), cuts = ri(P.gcut[0], P.gcut[1]); fill((N - a) >> 1, (N - b) >> 1, a, b);
    for (let m = 0, done = 0; m < 80 && done < cuts; m++) {
      const x = 1 + floor(R2() * (N - 2)), y = 1 + floor(R2() * (N - 2)), k = y * N + x, was = cell[k], nb = at(x + 1, y) + at(x - 1, y) + at(x, y + 1) + at(x, y - 1);
      if (was ? nb === 4 : nb === 0) continue;
      cell[k] = 1 - was; if (ok(1, 0)) done++; else cell[k] = was;
    }
    want = ri(P.gx[0], P.gx[1]);
    // chain: add a block at a free corner per wanted crossing
    if (T === 3) { for (let m = 0; m < 60 && want > 0; m++) {
      const x = 1 + floor(R2() * (N - 1)), y = 1 + floor(R2() * (N - 1)), q = [at(x - 1, y - 1), at(x, y - 1), at(x - 1, y), at(x, y)];
      if (q[0] + q[1] + q[2] + q[3] !== 1) continue;
      const sx = q[0] || q[2] ? 1 : -1, sy = q[0] || q[1] ? 1 : -1, c = ri(1, 2), d = ri(1, 2), x0 = sx > 0 ? x : x - c, y0 = sy > 0 ? y : y - d;
      if (x0 < 1 || y0 < 1 || x0 + c > N - 1 || y0 + d > N - 1) continue;
      const keep = cell.slice(); fill(x0, y0, c, d);
      if (ok(parts + 1, parts)) { parts++; want--; } else cell.set(keep);
    } if (parts < 2) return null; want = 0; }
  }
  // trace the outline, going straight on where possible
  const hE = (x, y) => at(x, y - 1) !== at(x, y), vE = (x, y) => at(x - 1, y) !== at(x, y); // edge from node (x, y) right, up
  const edge = (x, y, dx, dy) => dx > 0 ? hE(x, y) : dx < 0 ? hE(x - 1, y) : dy > 0 ? vE(x, y) : vE(x, y - 1);
  let total = 0; for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) { if (x < N && hE(x, y)) total++; if (y < N && vE(x, y)) total++; }
  let sx = -1, sy = -1; for (let y = 0; y <= N && sx < 0; y++) for (let x = 0; x < N; x++) if (hE(x, y)) { sx = x; sy = y; break; }
  let V = [], x = sx, y = sy, dx = 1, dy = 0, walked = 0;
  do {
    x += dx; y += dy; walked++;
    if (!edge(x, y, dx, dy)) { const lx = -dy, ly = dx; V.push([x, y]); if (edge(x, y, lx, ly)) { dx = lx; dy = ly; } else if (edge(x, y, -lx, -ly)) { dx = -lx; dy = -ly; } else return null; }
  } while ((x !== sx || y !== sy || dx !== 1 || dy !== 0) && walked < 600);
  if (walked !== total || V.length < (T === 0 ? 6 : 4)) return null;
  // count crossings on the grid, or -1 if a line is reused or a crossing turns
  const check = (V) => {
    const pass = new Map(), used = new Set(); let cross = 0;
    for (let k = 0; k < V.length; k++) {
      const A = V[k], B = V[(k + 1) % V.length], ex = sign(B[0] - A[0]), ey = sign(B[1] - A[1]), l = abs(B[0] - A[0]) + abs(B[1] - A[1]);
      if ((ex !== 0) === (ey !== 0)) return -1;
      for (let s = 0; s < l; s++) {
        const px = A[0] + ex * s, py = A[1] + ey * s, e = (ex ? 'h' : 'v') + min(px, px + ex) + ',' + min(py, py + ey); if (used.has(e)) return -1; used.add(e);
        const key = px + ',' + py, was = pass.get(key), now = s === 0 ? 'c' : ex ? 'h' : 'v'; // corner, horizontal or vertical pass
        if (was === undefined) pass.set(key, now); else if (was === 'c' || now === 'c' || was === now || was === 'x') return -1; else { pass.set(key, 'x'); cross++; }
      }
    }
    return cross;
  };
  let got = check(V); if (got < 0) return null;
  // draw a corner as a loop
  for (let m = 0; m < 60 && want > 0; m++) {
    const c = floor(R2() * V.length), k = ri(1, 2), A = V[(c + V.length - 1) % V.length], C = V[c], B = V[(c + 1) % V.length];
    const d1x = sign(C[0] - A[0]), d1y = sign(C[1] - A[1]), d2x = sign(B[0] - C[0]), d2y = sign(B[1] - C[1]);
    const W = V.slice(); W.splice(c, 1, [C[0] + d1x * k, C[1] + d1y * k], [C[0] + d1x * k - d2x * k, C[1] + d1y * k - d2y * k], [C[0] - d2x * k, C[1] - d2y * k]);
    if (W.some((p) => p[0] < 1 || p[1] < 1 || p[0] > N - 1 || p[1] > N - 1)) continue;
    const g = check(W); if (g === got + 1) { V = W; got = g; want--; }
  }
  if (got < P.gx[0]) return null;
  // map grid to metres: uneven spacing, shear, scale to lap length, rotate, jitter corners
  const lx = [0], ly = [0]; for (let k = 0; k < N; k++) { lx.push(lx[k] + 1 + (R2() * 2 - 1) * P.gvar); ly.push(ly[k] + 1 + (R2() * 2 - 1) * P.gvar); }
  const sh = P.shear ? (R2() < 0.5 ? -1 : 1) * P.shear * (0.8 + 0.4 * R2()) : 0, pts = V.map((p) => [lx[p[0]] + sh * ly[p[1]], ly[p[1]]]);
  let U = 0, mx = 0, my = 0; pts.forEach((p, k) => { const c = pts[(k + 1) % pts.length]; U += hypot(c[0] - p[0], c[1] - p[1]); mx += p[0] / pts.length; my += p[1] / pts.length; });
  const G = (mix(P.len[0], P.len[1], 0.1 + 0.8 * R2()) + 10 * V.length) / U, an = R2() * TAU, ca = cos(an), sa = sin(an), vx = [], vy = [];
  for (const p of pts) { const px = (p[0] - mx) * G + (R2() - 0.5) * 5, py = (p[1] - my) * G + (R2() - 0.5) * 5; vx.push(px * ca - py * sa); vy.push(px * sa + py * ca); }
  return { vx, vy, nx: got };
}

const TRACK_DEFAULT = { len: -2, wid: 2 }, TRACK_LIMITS = { len: [-5, 3], wid: [-2, 7] };
function trackMake(seed, planet = 0, division = 1, profile = {}, primaryOnly = false) {
  const pl = clamp(planet | 0, 0, PLANETS.length - 1), s = seed | 0;
  if (profile.len != null && !profile.trailer) {
    const base = trackClassic(s, pl, division);
    const slot = clamp(profile.len | 0, ...TRACK_LIMITS.len), wid = clamp(profile.wid | 0, ...TRACK_LIMITS.wid);
    // A lap below the default length grows by steps until it keeps its features.
    for (let step = slot; ; step++) {
      const target = base.len * (.8 + (step - TRACK_DEFAULT.len) * .08);
      const form = trackForm(s, pl, division, target, wid, primaryOnly, step < TRACK_DEFAULT.len);
      if (form) return trackFinish(form, seed, form.alt, {len:slot, wid});
      if (primaryOnly) return null;
      if (step >= TRACK_DEFAULT.len) break;
    }
    if (slot < TRACK_DEFAULT.len) {
      const tr = trackClassic(seed, pl, division, {...profile, len: TRACK_DEFAULT.len});
      tr.tuning = {len:slot, wid};
      return tr;
    }
  }
  return trackClassic(seed, pl, division, profile);
}

// The unmodified lap is the distance reference, trailer and emergency fallback.
function trackClassic(seed, pl, division, profile = {}) {
  let tr = null, s = seed | 0;
  // Saved and network slots -2..3 represent 0..50% above the 80% default.
  // An omitted slot still selects the original circuit (e.g. the trailer).
  const slot = clamp(profile.len | 0, -2, 3);
  const len = profile.len == null ? 0 : (slot - TRACK_DEFAULT.len) * 8 - 20;
  const wid = clamp(profile.wid | 0, ...TRACK_LIMITS.wid);
  // Measure the actual default lap for this seed, including outline retries.
  const base = len || wid ? trackMake(seed, pl, division) : null;
  const shape = base ? {
    target: base.len * (1 + len / 100), delta: base.len * (len / 10) / 10, width: wid,
    crossings: base.cross, pair: base.jumps.some(([k]) => k === 1)
  } : profile;
  const featured = TERRAIN[pl] && !profile.trailer;
  // Choose the event once per race, independently of outline retries.
  const alt = !!(featured && (s & (pl === 1 ? 1 : pl === 2 ? 2 : pl === 5 ? 8 : 0)));
  const incomplete = 4096; // greater than all optional losses combined
  let valid = 0, selected = alt, best = Infinity, stop = 3000;
  const tune = base && featured && (len !== 0 || wid > 0);
  for (let k = base ? -1 : 0; k < stop; k++) {
    const candidate = k < 0 ? base.outline : (s + Math.imul(k, 7919)) | 0;
    // Only the slanted block can carry the third stage over itself.
    if (featured && pl === 2 && !alt && k < 1000 && planetAt(pl, candidate, division).type !== 2) continue;
    // Once we have a fallback, favour shapes that can restore crossings.
    if (tune && best < incomplete && base.cross.length && pl < 5 &&
        !planetAt(pl, candidate, division).gx[1]) continue;
    // On constrained laps trade the optional drop for the table, or
    // use twin crests where the long table cannot follow both gaps.
    const variant = len < 0 && valid >= 6 && pl === 1 ? true :
      base && valid >= 6 && pl === 5 ? false : alt;
    // Stretch the original outline before resizing the procedural grid.
    const layout = k < 0 && !len ? { width: shape.width } :
      k < 0 && len > 0 ? { ...shape, delta: 0 } : shape;
    const compact = k % 3 !== 0 && ((pl === 5 && (len === -20 && k >= 8 || len === -12 && k >= 100)) ||
      (pl === 1 && len === -20 && k >= 100));
    const t = trackTry(candidate, pl, division, s, compact ? { ...layout, compact } : layout, variant);
    if (!t) continue;
    if (tune) {
      // Rank only complete, safe outlines. Usable laps and raw retries after a match have limits.
      // On a very short third stage the broken bridge can replace the overpass.
      const useAlt = variant || (pl === 2 && k >= 1000 && !t.cross.length);
      const ready = terrainReady(t, useAlt);
      const loss = terrainLoss(base, t) + (ready ? 0 : incomplete);
      if (loss < best) { best = loss; tr = t; selected = useAlt; }
      if (!loss) break;
      if (ready) stop = min(stop, k + (pl === 5 ? 33 : 257));
      if (++valid >= (best >= incomplete ? 48 : 16)) break;
      continue;
    }
    tr ??= t;
    if (!featured || terrainSignature(t, variant)) { tr = t; selected = variant; break; }
    if (++valid >= 12) break;
  }
  if (!tr) throw new Error('no track for seed ' + seed);
  return trackFinish(tr, seed, selected, base && (profile.len == null ? { wid } : { len: slot, wid }));
}

function trackFinish(tr, seed, selected, tuning) {
  const outline = tr.seed;
  tr.seed = seed;
  tr.islandDeck = [];
  for (let i=0;i<tr.n;i++) if (tr.isl[i] && tr.isl[(i+1)%tr.n]) tr.islandDeck[i] = islandSurface(tr,i);
  tr.hash = trackHash(tr); // before the game adds its drawing data
  tr.outline = outline;
  tr.alt = selected;
  if (tuning) tr.tuning = tuning;
  return tr;
}

function trackForm(seed, pl, division, target, width, primaryOnly, near) {
  const first = shapeIndex(seed), dir = seed & 64 ? 1 : -1;
  const run = [0, 260, 283, 282, 314, division ? 448 : 318][pl];
  for (let i=0; i<(primaryOnly ? 1 : 6); i++) {
    const index = (first + dir*i + 6) % 6;
    const plan = SHAPE_ROWS[pl][index], style = shapeStyle(pl,index);
    // A short lap gives a crossing shape of the fourth stage three times the attempts.
    const attempts = style.attempts * (near && pl === 3 && plan.nx ? 3 : 1);
    for (let k=0; k<attempts; k++) {
      const candidate = (seed + Math.imul(1+k+index*11,7919)) | 0;
      const alt = pl === 1 ? !!(seed & 1) || k >= 3 : pl === 2 ? !!(seed & 2) && k < 5 : pl === 5 && !!(seed & 8) && k < 11;
      const tight = k >= (pl === 5 ? 9 : 5);
      const t = trackTry(candidate, pl, division, seed, {plan,style,target,width,run,tight,near,preferBend:style.classicBends && k < 2}, alt);
      if (!t || !terrainReady(t,alt)) continue;
      // Keep total steering below nine quarter turns, including the new bends.
      if (style.classicBends && t.kap.reduce((sum,v,j) => sum + abs(v)*t.dl[j],0) >= 9*PI/2) continue;
      if (t.uz.some((z,j) => {
        const grade = abs(z - t.uz[(j+1)%t.n]) / t.dl[j];
        if (grade <= .120001) return false;
        return grade > .2 || !t.cross.some(c => c.kind === 1 &&
          [c.a,c.b].some(k => min(abs(j-k), t.n-abs(j-k)) <= 26));
      })) continue;
      const bridges = t.cross.filter(c => c.kind === 1).length;
      if (t.cross.length - bridges > 2 || (pl === 5 && bridges < 2)) continue;
      if (pl >= 4) {
        t.aspect = shapeAspect(t);
        if (t.aspect > (pl === 5 && k < 9 ? 1.94 : 2.45)) continue;
      }
      t.form = index;
      t.alt = alt;
      return t;
    }
  }
  return null;
}

function trackTry(seed, pl, division, originalSeed = seed, profile = {}, alt = false) {
  // two random streams: corners and hills, then the rest
  const P = planetAt(pl, seed, division, profile.trailer), st = new Int32Array([P.salt ? seed ^ Math.imul(P.salt, 0x9e3779b1) : seed, (seed ^ 0x5bd1e997) + P.salt]), R = () => rngStep(st, 0), R2 = () => rngStep(st, 1);
  // Keep the original item and island layout in the recorded trailer shots.
  if (profile.trailer) P.isl = [0, 0, 1, 1, 2, 2][pl];
  if (profile.trailer && pl === 5) P.len = [1800, 3000];
  const extra = profile.width || 0, clearance = TRACK_HW + max(extra, 0);
  // Reserve the entire respawn approach before placing obstacles on any live lap.
  if (!profile.trailer && pl >= 2 && pl <= 4) P.gapRun = pl === 4 ? 32 : GAP_RUN;
  if (profile.delta) P.len = P.len.map(v => v + profile.delta);
  // Keep the grid close to the target length before checking turn radii.
  if (profile.compact) {
    P.wind = 0;
    P.len = [profile.target - 120, profile.target + 120];
    if (pl === 5) Object.assign(P, FIGS[3], { compact: true });
  }
  if (profile.plan) {
    // Keep fast cars rolling. Only the live library uses these radii.
    const {style,tight} = profile;
    P.rmin = tight || style.classicBends ? style.compactRadius : style.radius;
    if (!style.classicBends) {
      P.rvar = 18;
      P.wind = style.wind;
    }
    if (tight || style.coaster) P.wind = 0;
    if (style.coaster || style.waves) P.hill = 0;
    if (pl >= 4) P.hill *= .65;
    if (pl === 2 && !(originalSeed & 2)) P.jumps = [3,0,2];
    if (pl === 3 && originalSeed & 4) P.jumps = [3,2,0];
    P.len = [profile.target * .8, profile.target * 1.2];
  }
  const grid = profile.plan ? shapeGrid(profile.plan, P.rmin, profile.target, profile.run, R2, profile.style.coaster) : trackGrid(P, R2);
  if (!grid) return null;
  const vx = [], vy = [], soft = [], wantX = grid.nx;
  // bend long uncrossed sides (not the longest) into a bow or an S, rockAt: bow centres
  const rockAt = [];
  // Stage two uses the original broad bows and S bends. Leave the
  // half-turn tangents clear for the climb and the descent.
  const classicBends = !profile.plan || profile.style.classicBends;
  { const gx = grid.vx, gy = grid.vy, K = gx.length, len = (k) => hypot(gx[(k + 1) % K] - gx[k], gy[(k + 1) % K] - gy[k]);
    const meets = (k, j) => { const k1 = (k + 1) % K, j1 = (j + 1) % K; if (j === k || j === k1 || j1 === k) return false;
      const ax = gx[k1] - gx[k], ay = gy[k1] - gy[k], bx = gx[j1] - gx[j], by = gy[j1] - gy[j], d = ax * by - ay * bx; if (abs(d) < 1e-9) return false;
      const ex = gx[j] - gx[k], ey = gy[j] - gy[k], t = (ex * by - ey * bx) / d, u = (ex * ay - ey * ax) / d; return t > 0 && t < 1 && u > 0 && u < 1; };
    let longest = 0; for (let k = 1; k < K; k++) if (len(k) > len(longest)) longest = k;
    for (let k = 0; k < K; k++) {
      vx.push(gx[k]); vy.push(gy[k]); soft.push(0);
      const L = len(k), E = P.rmin / 0.46 + 8, room = L - 2 * E; let crossed = false; for (let j = 0; j < K; j++) if (meets(k, j)) crossed = true;
      if (k === longest || crossed || room < 96 || R2() >= P.wind) continue;
      if (!classicBends && (rockAt.length || room < 150)) continue;
      const m = profile.style?.offsets || (room >= 165 && R2() < 0.5 ? 2 : 1);
      const d = room / (m + 1), ux = (gx[(k + 1) % K] - gx[k]) / L, uy = (gy[(k + 1) % K] - gy[k]) / L;
      const A = classicBends ? clamp(d * 0.45, 20, 30) * (0.85 + 0.15 * R2()) : min(16, d * .19); let sg = R2() < 0.5 ? -1 : 1;
      for (let e = 0; e <= m + 1; e++) { const t = E + d * e, off = e === 0 || e === m + 1 ? 0 : A * sg; if (off) { rockAt.push([gx[k] + ux * t + uy * off * 0.12, gy[k] + uy * t - ux * off * 0.12]); sg = -sg; } vx.push(gx[k] + ux * t - uy * off); vy.push(gy[k] + uy * t + ux * off); soft.push(1); }
    } }
  if (profile.preferBend && !rockAt.length) return null;
  let minRadius = Infinity;
  const K = vx.length, X = [], Y = [], SUB = 0.5;
  // Join one short return with a single half-circle. Both tangents must
  // fit, and the incoming and outgoing straights must be parallel.
  let sweep = -1, sweepRadius = Infinity;
  if (profile.style?.sweep) {
    for (let k=0; k<K; k++) {
      const a = (k+K-1)%K, b = (k+1)%K, c = (k+2)%K;
      const ux = vx[k]-vx[a], uy = vy[k]-vy[a], dx = vx[b]-vx[k], dy = vy[b]-vy[k];
      const wx = vx[c]-vx[b], wy = vy[c]-vy[b], r = hypot(dx,dy)/2;
      if (profile.style.coaster && abs(r - COASTER_RADIUS) > .001) continue;
      if (r >= sweepRadius || r > P.rmin*1.65 || r > .46*min(hypot(ux,uy),hypot(wx,wy))) continue;
      if (abs(ux*dx+uy*dy) > 1e-6 || abs(wx*dx+wy*dy) > 1e-6 || ux*wx+uy*wy >= 0) continue;
      sweep = k; sweepRadius = r;
    }
  }
  if (profile.style?.coaster && sweep < 0) return null;
  for (let k = 0; k < K; k++) {
    const a = (k + K - 1) % K, c = (k + 1) % K;
    let ax = vx[k] - vx[a], ay = vy[k] - vy[a], bx = vx[c] - vx[k], by = vy[c] - vy[k]; const la = hypot(ax, ay), lb = hypot(bx, by);
    ax /= la; ay /= la; bx /= lb; by /= lb;
    const phi = atan2(ax * by - ay * bx, ax * bx + ay * by), tn = tan(abs(phi) / 2);
    const rc = sweep >= 0 && (k === sweep || a === sweep) ? sweepRadius :
      soft[k] ? min(220, 0.46 * min(la, lb) / tn) : min(P.rmin + P.rvar * R() * R(), 0.46 * min(la, lb) / tn);
    if (rc < P.rmin) return null;
    minRadius = min(minRadius, rc);
    const T = rc * tn, sg = phi < 0 ? -1 : 1, p1x = vx[k] - ax * T, p1y = vy[k] - ay * T, cx = p1x - ay * rc * sg, cy = p1y + ax * rc * sg;
    // straight to this corner's arc, then the arc
    if (X.length) { const sx = X[X.length - 1], sy = Y[Y.length - 1], l = hypot(p1x - sx, p1y - sy), m = max(1, round(l / SUB)); for (let i = 1; i <= m; i++) { X.push(mix(sx, p1x, i / m)); Y.push(mix(sy, p1y, i / m)); } }
    else { X.push(p1x); Y.push(p1y); }
    const a0 = atan2(p1y - cy, p1x - cx), m = max(2, round(rc * abs(phi) / SUB));
    for (let i = 1; i <= m; i++) { const t = a0 + phi * i / m; X.push(cx + rc * cos(t)); Y.push(cy + rc * sin(t)); }
  }
  { const sx = X[X.length - 1], sy = Y[Y.length - 1], l = hypot(X[0] - sx, Y[0] - sy), m = max(1, round(l / SUB)); for (let i = 1; i < m; i++) { X.push(mix(sx, X[0], i / m)); Y.push(mix(sy, Y[0], i / m)); } }
  const M = X.length; let L0 = 0;
  for (let i = 0; i < M; i++) { const c = (i + 1) % M; L0 += hypot(X[c] - X[i], Y[c] - Y[i]); }
  if (L0 < P.len[0] || L0 > P.len[1]) return null;
  // Scale only the outline. Lay out fresh 4 m tiles, jumps and landing zones.
  let S = profile.target ? profile.target / L0 : 1;
  if (S * minRadius < P.rmin) return null;
  L0 *= S;
  // waypoints at even steps along it
  const n = round(L0 / TRACK_DS), step = L0 / n, qx = new Float64Array(n), qy = new Float64Array(n);
  { let i = 0, acc = 0; for (let j = 0; j < n; j++) {
    const want = j * step;
    for (;;) { const c = (i + 1) % M, sl = S * hypot(X[c] - X[i], Y[c] - Y[i]); if (acc + sl >= want || i >= M - 1) { const t = sl > 0 ? clamp((want - acc) / sl, 0, 1) : 0; qx[j] = S * mix(X[i], X[c], t); qy[j] = S * mix(Y[i], Y[c], t); break; } acc += sl; i++; }
  } }
  if (profile.target) {
    // Match the sum of chords used by the lap counter.
    let length = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      length += hypot(qx[j] - qx[i], qy[j] - qy[i]);
    }
    const ratio = profile.target / length;
    for (let i = 0; i < n; i++) { qx[i] *= ratio; qy[i] *= ratio; }
    S *= ratio;
  }
  const circ = (a, b) => { const d = abs(a - b) % n; return min(d, n - d); };
  // A later point can approach by at most one chord per tile.
  // Skip whole runs outside the two-segment or wall clearance radius.
  let stride = step;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    stride = max(stride, hypot(qx[j] - qx[i], qy[j] - qy[i]));
  }
  stride += 1e-6;
  // find self-crossings, as many as the outline has
  const xs = [];
  if (wantX) {
    for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const far = max(abs(qx[i] - qx[j]), abs(qy[i] - qy[j])) / stride;
      if (far > 2) { j += ceil(far) - 3; continue; }
      const i1 = (i + 1) % n, j1 = (j + 1) % n, ax = qx[i1] - qx[i], ay = qy[i1] - qy[i], bx = qx[j1] - qx[j], by = qy[j1] - qy[j], d = ax * by - ay * bx;
      if (abs(d) < 1e-12) continue;
      const ex = qx[j] - qx[i], ey = qy[j] - qy[i], t = (ex * by - ey * bx) / d, u = (ex * ay - ey * ax) / d;
      if (t >= 0 && t < 1 && u >= 0 && u < 1) xs.push([i, j]);
    }
    if (xs.length !== wantX) return null;
  }
  // reject stretches closer than walls plus a gap, except crossings
  const far = ceil(60 / step), gap2 = (2 * clearance + 8) ** 2, cw = ceil(40 / step);
  for (let i = 0; i < n; i++) for (let j = i + far; j < n; j++) {
    if (n - (j - i) < far) continue;
    const dx = qx[i] - qx[j], dy = qy[i] - qy[j];
    if (dx * dx + dy * dy >= gap2) {
      j += max(0, floor((max(abs(dx), abs(dy)) - 2 * clearance - 8) / stride));
      continue;
    }
    if (xs.some(([cA, cB]) => (circ(i, cA) <= cw && circ(j, cB) <= cw) || (circ(i, cB) <= cw && circ(j, cA) <= cw))) continue;
    return null;
  }
  // turn per waypoint, start line on the straightest stretch
  const kap = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, c = (i + 1) % n, ux = qx[i] - qx[a], uy = qy[i] - qy[a], vx = qx[c] - qx[i], vy = qy[c] - qy[i];
    kap[i] = atan2(ux * vy - uy * vx, ux * vx + uy * vy) / step;
  }
  const bend = (j, a, b) => { let s = 0; for (let k = a; k <= b; k++) s += abs(kap[((j + k) % n + n) % n]); return s; };
  for (const [cA, cB] of xs) {
    // crossing roads differ in direction and run straight
    const a1 = (cA + 1) % n, b1 = (cB + 1) % n, ax = qx[a1] - qx[cA], ay = qy[a1] - qy[cA], bx = qx[b1] - qx[cB], by = qy[b1] - qy[cB], sw = 6;
    if (abs(ax * by - ay * bx) / (hypot(ax, ay) * hypot(bx, by)) < 0.77) return null;
    if (bend(cA, -sw, sw) * step > 0.06 || bend(cB, -sw, sw) * step > 0.06) return null;
  }
  const nearX = (j, d) => xs.some(([cA, cB]) => circ(((j % n) + n) % n, cA) < d || circ(((j % n) + n) % n, cB) < d);
  // after place 1, near-equal straightness ties go to the first
  const eps = PLANETS[pl].salt ? 1e-7 : 0;
  let i0 = -1, b0 = 1e9; for (let j = 0; j < n; j++) { if (nearX(j, 12)) continue; const b = bend(j, -14, 10); if (b < b0 - eps) { b0 = b; i0 = j; } }
  // Prefer a short straight for the starting grid. Long straights carry
  // the launch and the second feature, especially on the last stage.
  if (profile.plan && pl >= 2) {
    let best = Infinity;
    for (let j=0; j<n; j++) {
      if (nearX(j,16) || bend(j,-14,10)*step > .02) continue;
      const room = bend(j,-25,22) * step;
      const score = (room > .05 ? 0 : 1) + R2();
      if (score < best) { best = score; i0 = j; b0 = 0; }
    }
  }
  if (i0 < 0 || (profile.plan && b0 * step > .02)) return null;
  // heights: three slow waves plus jumps
  const hz = [2 + 3 * R(), 1 + 2 * R(), 0.5 + 1 * R()], hp = [R() * TAU, R() * TAU, R() * TAU];
  const tr = {
    n, seed, planet: pl, hw: TRACK_HW, len: 0, zmin: 1e9, zmax: -1e9,
    px: new Float64Array(n), py: new Float64Array(n), pz: new Float64Array(n),
    dx: new Float64Array(n), dy: new Float64Array(n), dl: new Float64Array(n), // tile direction and ground length
    mx: new Float64Array(n), my: new Float64Array(n), // mean direction at a waypoint
    nr: new Float64Array(n),   // waypoint to road edge (rrr3d Tile::_nodeRadius)
    kap: new Float64Array(n),  // curvature, rad/m, left positive
    bank: new Float64Array(n), // banking, positive: left edge lower
    sd: new Float64Array(n),   // metres from the start line
    quad: new Float64Array(n * 12), // tile corners: left, right, next right, next left
    nrm: new Float64Array(n * 6),   // two triangle normals
    w: new Float64Array(n).fill(TRACK_HW), // road half width
    isl: new Float64Array(n),  // island half width, 0 none
    deck: new Uint8Array(n),   // raised over the land (bridge, hole ends)
    gap: new Uint8Array(n),    // missing parts: 1 left wall, 2 right wall, 4 road
    cut: new Float32Array(n * 4).fill(9), // left and right wall extents along the tile, 0..1
    under: new Uint8Array(n),  // road below at heights uz (broken bridge end)
    uz: new Float64Array(n),
    back: new Int32Array(n),   // respawn tile
    jumps: [],                 // [kind, first tile] each
    marks: new Float32Array(8), // jump rise start and lip, m from start, up to four
    cross: [],                 // { a, b tiles, kind 1 bridge 2 level, up upper tile }
    items: new Float64Array(0),
  };
  for (let i = 0; i < n; i++) { const j = (i + i0) % n; tr.px[i] = qx[j]; tr.py[i] = qy[j]; tr.kap[i] = kap[j]; tr.back[i] = i; tr.cut[i * 4] = tr.cut[i * 4 + 2] = -9; }
  // Only legacy bows reserve space for a rock at the centre.
  if (!profile.plan) for (const [x, y] of rockAt) { let dm = 1e9; for (let i = 0; i < n; i++) dm = min(dm, hypot(tr.px[i] - S*x, tr.py[i] - S*y)); if (dm - clearance - 3 < 8) return null; R2(); }
  // features on the lap, used[i]: 1 taken, 2 items still allowed
  const used = new Uint8Array(n), md = (k) => ((k % n) + n) % n;
  const mark = (a, b, v) => { for (let k = a; k <= b; k++) used[md(k)] = v; };
  const free = (a, b) => { for (let k = a; k <= b; k++) if (used[md(k)]) return false; return true; };
  const turn = (a, b) => { let s = 0; for (let k = a; k <= b; k++) s += abs(tr.kap[md(k)]); return s * step; };
  // find a free stretch of `len` tiles with `pad` margin, turning at most `most` rad
  const find = (len, pad, most) => { const c = []; for (let j = 0; j < n; j++) if (free(j - pad, j + len + pad) && turn(j, j + len) <= most) c.push(j); return c.length ? c[floor(R2() * c.length)] : -1; };
  mark(-14, 8, 1); // start grid
  for (const [cA, cB] of xs) {
    const a = (cA - i0 + n) % n, b = (cB - i0 + n) % n, rolled = P.cross === 3 ? 1 + floor(R2() * 2) : P.cross || 2;
    // If only one of several junctions fits, retain the overpass.
    const kind = wantX === 1 && profile.crossings?.some(c => c.kind === 1)
      ? 1 : profile.crossings?.[tr.cross.length]?.kind ?? rolled;
    const bridge = profile.plan && (pl === 5 || (pl === 4 && (!tr.cross.length || wantX > 3)));
    tr.cross.push({ a, b, kind: bridge ? 1 : kind, up: R2() < 0.5 ? a : b });
    mark(a - 13, a + 13, 1); mark(b - 13, b + 13, 1);
  }
  // islands on gentle stretches, road widened round them
  let fork = -1;
  const wide = [], isles = () => { for (let q = 0; q < P.isl; q++) {
    const at = find(20, 6, 0.3); if (at < 0) continue;
    mark(at - 5, at + 25, 2);
    const split = TERRAIN[pl] && pl === 3;
    if (split) fork = at + 10;
    for (let k = 2; k <= 18; k++) {
      // Fan out the two lanes together. Keep the rounded entry and exit.
      const extra = split ? 2.8 * sstep(5, 1, abs(k - 10)) : 0;
      wide.push([md(at + k), ISLE_ROAD + extra]);
      if (k >= 4 && k <= 16) tr.isl[md(at + k)] = ISLE_HW + extra;
    }
  } };
  // place jumps on straights running JUMP_LAND tiles past the end, else a new outline
  tr.hole = P.hole;
  const gapRun = P.gapRun ?? GAP_RUN, near = !!profile.near; // a short lap packs its jumps closer
  const jfind = (kind) => { const sp = jumpSpan(tr, kind) + (P.gapPair || 0), pad = kind === 3 ? (P.gapRun ?? 16) : near ? 6 : 10, c = [];
    for (let j = 0; j < n; j++) if (free(j - pad, j + sp + (near ? 10 : pad + 4)) && turn(j - (kind === 3 ? (P.gapRun ?? 3) : 3), j + sp + (kind === 4 ? JUMP_LAND + 4 : JUMP_LAND)) <= 0.05) c.push(j);
    return c.length ? c[floor(R2() * c.length)] : -1; };
  for (let q = 0; q < P.jumps.length && tr.jumps.length < 4; q++) {
    if (pl === 1 && alt && q === 1) break;
    // A new pair on a stretched lap could displace both the ledge and a crest.
    let kind = P.jumps[q], at = -1;
    if (pl === 4 && TERRAIN[pl] && kind === 2 && (profile.trailer || (profile.pair ?? (Math.imul(originalSeed, 0x9e3779b1) < 0x18000000)))) {
      at = jfind(1);
      if (at >= 0) kind = 1;
    }
    if (at < 0) at = jfind(kind);
    // a jump that finds no room on a short lap becomes a hump
    if (at < 0 && near && q && kind) { at = jfind(0); kind = 0; }
    if (at < 0) { if (q === 0) return null; continue; }
    if (jumpSlots(tr) + (kind === 1 ? 2 : 1) > 4) continue;
    tr.jumps.push([kind, at]); mark(at - (near ? 6 : 10), at + jumpSpan(tr, kind) + (near ? 10 : 14), 1);
    if (P.gapRun && (!near || kind === 3)) {
      // Keep the full approach clear, also for the single gap in Division B.
      mark(at - gapRun, at + (P.gapPair || 0) + jumpSpan(tr, kind) + (near ? 10 : JUMP_LAND), 1);
      if (P.gapPair) tr.jumps.push([3, md(at + P.gapPair)]);
    }
    if (q === 0) isles();
    if (kind === 3) {
      for (const offset of P.gapPair ? [0, P.gapPair] : [0]) {
        for (let k = 0; k < tr.hole; k++) tr.gap[md(at + offset + GAP_UP + k)] = 7;
        for (let k = 2; k <= GAP_UP + tr.hole + 3; k++) tr.deck[md(at + offset + k)] = 1;
      }
      for (let k = -gapRun; k < (P.gapPair || 0) + GAP_UP + tr.hole; k++) tr.back[md(at + k)] = md(at - gapRun);
    }
    if (kind === 4) { // broken bridge: no last tile, road continues below
      tr.gap[md(at + BRK_UP)] = 7;
      for (let k = 4; k <= BRK_UP; k++) tr.deck[md(at + k)] = 1;
      for (let k = BRK_UP - BRK_UNDER; k <= BRK_UP; k++) tr.under[md(at + k)] = 1;
    }
  }
  if (!tr.jumps.length) isles();
  // narrow stretches
  for (let q = 0; q < P.narrow; q++) {
    const len = 10 + floor(R2() * 14), at = find(len, 8, 1e9); if (at < 0) continue;
    if (profile.plan && (pl === 5 || pl === 1) && turn(at-6, at+len+6) < .05) continue;
    mark(at - 6, at + len + 6, 2);
    for (let k = 0; k <= len; k++) wide.push([md(at + k), P.wmin]);
  }
  if (wide.length) {
    let a = tr.w, b = new Float64Array(n);
    for (const [k, v] of wide) a[k] = v;
    for (let p = 0; p < 3; p++) { for (let i = 0; i < n; i++) b[i] = (a[(i + n - 1) % n] + 2 * a[i] + a[(i + 1) % n]) / 4; [a, b] = [b, a]; }
    tr.w = a;
  }
  for (let i = 0; i < n; i++) {
    const u = i / n * TAU; let jz = 0;
    for (const [kind, at] of tr.jumps) { let h = md(i - at); if (h > n / 2) h -= n; jz += jumpZ(kind, h, tr.hole); }
    tr.uz[i] = -jz; tr.pz[i] = (hz[0] * sin(u + hp[0]) + hz[1] * sin(2 * u + hp[1]) + hz[2] * sin(3 * u + hp[2])) * P.hill + jz;
  }
  // crossing heights: try upper/lower per bridge until slopes are fine, else the steepest goes level
  const flatX = new Float64Array(n);
  if (tr.cross.length) {
    const X = tr.cross, PL = 4, OUT = 26, ctl = () => { // height corrections: [tile, metres]
      const pins = []; for (const c of X) { const zc = (tr.pz[c.a] + tr.pz[c.b]) / 2; for (const i of [c.a, c.b]) pins.push([i, zc + (c.kind === 1 ? (i === c.up ? BRIDGE_UP : -BRIDGE_DOWN) : 0) - tr.pz[i]]); }
      pins.sort((p, q) => p[0] - q[0]); const C = [];
      pins.forEach(([i, v], k) => { const nx = (pins[(k + 1) % pins.length][0] - i + n) % n || n, pv = (i - pins[(k + pins.length - 1) % pins.length][0] + n) % n || n;
        if (pv > 2 * OUT) C.push([i - OUT, 0]); C.push([i - PL, v], [i + PL, v]); if (nx > 2 * OUT) C.push([i + OUT, 0]); });
      return C; };
    const steep = (C) => { let m = 0; for (let k = 0; k < C.length; k++) { const A = C[k], B = C[(k + 1) % C.length], l = ((B[0] - A[0]) % n + n) % n || n; m = max(m, 1.5 * abs(B[1] - A[1]) / (l * step)); } return m; };
    let C = null;
    for (let tries = 0; tries < 8 && !C; tries++) {
      const br = X.filter((c) => c.kind === 1); let best = 1e9, bm = 0;
      for (let m = 0; m < 1 << br.length; m++) { br.forEach((c, k) => { c.up = m >> k & 1 ? c.a : c.b; }); const s = steep(ctl()); if (s < best) { best = s; bm = m; } }
      br.forEach((c, k) => { c.up = bm >> k & 1 ? c.a : c.b; });
      if (best <= 0.2) C = ctl(); else if (br.length) br[floor(R2() * br.length)].kind = 2; else return null;
    }
    if (!C) return null;
    const base = tr.pz.slice();
    C.forEach((A, k) => { const B = C[(k + 1) % C.length], l = ((B[0] - A[0]) % n + n) % n || n; for (let e = 0; e < l; e++) { const i = md(A[0] + e); tr.pz[i] = base[i] + mix(A[1], B[1], sstep(0, l, e)); } });
    // level crossings: both roads flat there
    for (const c of X) { const zc = (base[c.a] + base[c.b]) / 2; for (const i of [c.a, c.b]) { const zt = zc + (c.kind === 1 ? (i === c.up ? BRIDGE_UP : -BRIDGE_DOWN) : 0);
      for (let k = -9; k <= 9; k++) { const q = md(i + k); tr.pz[q] = mix(tr.pz[q], zt, 1 - sstep(3.5, 9, abs(k))); } } }
    for (const c of X) for (const i of [c.a, c.b]) for (let k = -16; k <= 16; k++) { const q = md(i + k); flatX[q] = max(flatX[q], 1 - sstep(8, 16, abs(k))); if (c.kind === 1 && i === c.up && abs(k) <= BRIDGE_DECK) tr.deck[q] = 1; }
  }
  terrainCrossJump(tr, turn, gapRun);
  terrainStraight(tr, turn, used, gapRun, originalSeed, alt);
  if (terrainApply(tr, originalSeed, gapRun, profile.trailer, profile.style, P.ridges) === false) return null;
  for (let i = 0; i < n; i++) tr.uz[i] += tr.pz[i]; // road height without jumps
  if (P.gapRun && tr.jumps.some(([, at]) => tr.pz[at] - tr.pz[tr.back[at]] > GAP_CLIMB)) return null;
  for (let i = 0; i < n; i++) {
    const c = (i + 1) % n, x = tr.px[c] - tr.px[i], y = tr.py[c] - tr.py[i], l = hypot(x, y);
    tr.dx[i] = x / l; tr.dy[i] = y / l; tr.dl[i] = l; tr.sd[i] = tr.len; tr.len += l;
  }
  { let m = 0; for (const [kind, at] of tr.jumps) for (let e = 0; e < (kind === 1 ? 2 : 1) && m < 4; e++, m++) { tr.marks[m * 2] = tr.sd[md(at + e * HUMP_TWO)]; tr.marks[m * 2 + 1] = tr.sd[md(at + e * HUMP_TWO + JUMP_LIP[kind])]; }
    for (; m < 4; m++) tr.marks[m * 2] = tr.marks[m * 2 + 1] = -1e6; }
  // Gate and grid stay standard. Keep full passing lanes around islands.
  if (extra) for (let i = 0; i < n; i++) {
    const gate = sstep(14, 24, circ(i, 0));
    const island = tr.isl[i] ? 0 : 1 - sstep(TRACK_HW, ISLE_ROAD, tr.w[i]);
    tr.w[i] = max(5.2, tr.w[i] + extra * gate * island);
  }
  // banking from bends, smoothed, none on jumps or crossings
  { let b = new Float64Array(n), t = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let f = 1;
      for (const [kind, at] of tr.jumps) { let h = md(i - at); if (h > n / 2) h -= n; const sp = jumpSpan(tr, kind); f *= 1 - sstep(-8, -3, h) * (1 - sstep(sp + 6, sp + 12, h)); }
      b[i] = TRACK_BANK * clamp(tr.kap[i] * 30, -1, 1) * f * (1 - flatX[i]);
    }
    for (let p = 0; p < 4; p++) { for (let i = 0; i < n; i++) t[i] = (b[(i + n - 1) % n] + 2 * b[i] + b[(i + 1) % n]) / 4; [b, t] = [t, b]; }
    for (let i = 0; i < n; i++) b[i] *= 1 - flatX[i];
    tr.bank.set(b); }
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, x = tr.dx[a] + tr.dx[i], y = tr.dy[a] + tr.dy[i], l = hypot(x, y);
    tr.mx[i] = x / l; tr.my[i] = y / l;
    tr.nr[i] = tr.w[i] / sqrt((1 + tr.dx[a] * tr.dx[i] + tr.dy[a] * tr.dy[i]) / 2);
  }
  for (let i = 0; i < n; i++) {
    const q = tr.quad, o = i * 12;
    for (let e = 0; e < 2; e++) {
      const k = (i + e) % n, lx = -tr.my[k] * tr.nr[k], ly = tr.mx[k] * tr.nr[k], dz = tr.w[k] * sin(tr.bank[k]);
      const L = o + (e ? 9 : 0), Rr = o + (e ? 6 : 3);
      q[L] = tr.px[k] + lx; q[L + 1] = tr.py[k] + ly; q[L + 2] = tr.pz[k] - dz;
      q[Rr] = tr.px[k] - lx; q[Rr + 1] = tr.py[k] - ly; q[Rr + 2] = tr.pz[k] + dz;
      tr.zmin = min(tr.zmin, tr.pz[k] - abs(dz)); tr.zmax = max(tr.zmax, tr.pz[k] + abs(dz));
    }
    // triangles: left, right, next right; left, next right, next left
    for (let t = 0; t < 2; t++) {
      const A = o, B = o + (t ? 6 : 3), Cc = o + (t ? 9 : 6);
      const ux = q[B] - q[A], uy = q[B + 1] - q[A + 1], uz = q[B + 2] - q[A + 2], vx = q[Cc] - q[A], vy = q[Cc + 1] - q[A + 1], vz = q[Cc + 2] - q[A + 2];
      let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = hypot(x, y, z) * (z < 0 ? -1 : 1);
      tr.nrm[i * 6 + t * 3] = x / l; tr.nrm[i * 6 + t * 3 + 1] = y / l; tr.nrm[i * 6 + t * 3 + 2] = z / l;
    }
  }
  // level crossing: cut each wall at the other road's edge
  tr.crossRoad = new Int32Array(n).fill(-1);
  for (const X of tr.cross) if (X.kind === 2) {
    const q = tr.quad, inRoad = (x, y, c) => { for (let t = c - 9; t <= c + 9; t++) if (trackOver(tr, md(t), x, y, 0)) return true; return false; };
    for (const [a, b] of [[X.a, X.b], [X.b, X.a]]) for (let t = a - 9; t <= a + 9; t++) {
      const i = md(t), o = i * 12;
      tr.crossRoad[i] = b;
      for (let s = 0; s < 2; s++) {
        const A = o + (s ? 3 : 0), B = o + (s ? 6 : 9), isIn = (u) => inRoad(mix(q[A], q[B], u), mix(q[A + 1], q[B + 1], u), b), iA = isIn(0), iB = isIn(1);
        if (iA === iB) { if (iA || isIn(0.5)) tr.gap[i] |= 1 << s; continue; }
        let lo = 0, hi = 1; for (let e = 0; e < 24; e++) { const m = (lo + hi) / 2; if (isIn(m) === iA) lo = m; else hi = m; }
        if (iA ? hi > 0.98 : lo < 0.02) tr.gap[i] |= 1 << s; else if (iA) tr.cut[(i * 2 + s) * 2] = hi; else tr.cut[(i * 2 + s) * 2 + 1] = lo;
      }
    }
  }
  // road items: oil and mines off start, jumps and crossings, bonuses spread round the lap
  { const it = [], taken = [], okAt = (i) => used[i] !== 1 && !tr.deck[i] && !taken.some((t) => circ(t, i) < 5);
    const put = (kind, i, side, slot = it.length) => {
      const j = (i + 1) % n, x = (tr.px[i] + tr.px[j]) / 2 - tr.dy[i] * side, y = (tr.py[i] + tr.py[j]) / 2 + tr.dx[i] * side;
      if (!trackRay(tr, x, y, trackZ(tr, i, 0.5) + 5, 0, 0, -1, 10, i)) return;
      if (slot === it.length) taken.push(i);
      it.splice(slot, ITEM_N, kind, x, y, trackZ(tr, i, 0.5) + 5 - TR_HIT[0], TR_HIT[1], TR_HIT[2], TR_HIT[3], i, tr.sd[i] + tr.dl[i] / 2, side);
    };
    // Positive curvature and positive side point left. Reserve bends before loose items.
    if (P.insidePads) {
      const centre = R2() < .5;
      for (let q = 0; q < P.back; q++) {
        const bends = [];
        for (let i = 0; i < n; i++) {
          const k = tr.kap[i], next = tr.kap[md(i + 1)];
          if (abs(k) > .006 && k * next > 0 && free(i - 2, i + 2) && okAt(i)) bends.push(i);
        }
        if (!bends.length) break;
        const i = bends[floor(R2() * bends.length)], w = min(tr.w[i], tr.w[md(i + 1)]);
        put(IT_BACK, i, q === P.back - 1 && centre && extra >= 0 ? 0 : Math.sign(tr.kap[i]) * (w - 2.15));
        mark(i - 6, i + 6, 1);
      }
    }
    // side offset clear of walls and island
    const across = (i) => { const il = max(tr.isl[i], tr.isl[(i + 1) % n]), w = min(tr.w[i], tr.w[(i + 1) % n]) - 1.6, s = (R2() * 2 - 1) * w; return il > 0 ? (s < 0 ? -1 : 1) * mix(il + 1.4, w, R2()) : s; };
    const clear = (a, b) => { for (let k = a; k <= b; k++) if (used[md(k)] === 1) return false; return true; };    // pads: only before 70 m of clear straight
    for (let q = 0; q < P.pads; q++) { const c = []; for (let j = 0; j < n; j++) if (free(j - 3, j + 6) && clear(j + 7, j + 17) && turn(j - 2, j + 17) <= 0.05 && okAt(j)) c.push(j);
      if (c.length) { const i = c[floor(R2() * c.length)]; put(IT_PAD, i, (R2() * 2 - 1) * (min(tr.w[i], tr.w[(i + 1) % n]) - 3)); mark(i - 6, i + 8, 1); } }
    // Keep the normal distribution around the lap. At most one supply
    // pickup can land on either lane of the split or its approaches.
    let supplied = false;
    const supplyAt = i => {
      if (!okAt(i)) return false;
      if (fork < 0 || circ(i, fork) > 14) return true;
      if (supplied) return false;
      supplied = true;
      return true;
    };
    for (let q = 0; q < P.bonus; q++) for (let e = 0; e < 40; e++) { const i = md(round((q + 0.5 + (R2() - 0.5) * 0.6) / P.bonus * n) + e * 3); if (supplyAt(i)) { put(IT_FIX + q % 3, i, across(i)); break; } }
    for (let q = 0; q < P.oil + P.mines; q++) for (let e = 0; e < 30; e++) { const i = floor(R2() * n); if (okAt(i)) { put(q < P.oil ? IT_OIL : IT_MINE, i, across(i)); break; } }
    // slowing heaps
    for (let q = 0; q < (P.slow || 0); q++) for (let e = 0; e < 30; e++) { const i = floor(R2() * n); if (okAt(i)) { put(IT_SLOW, i, across(i)); break; } }
    // reversed pads, on straights
    if (!P.insidePads) for (let q = 0; q < (P.back || 0); q++) {
      const c = [];
      for (let j = 0; j < n; j++) if (free(j - 6, j + 6) && turn(j - 6, j + 6) <= 0.05 && okAt(j)) c.push(j);
      if (c.length) {
        const i = c[floor(R2() * c.length)], room = min(tr.w[i], tr.w[md(i+1)]) - 3;
        const side = R2() * 2 - 1;
        // Leave a clear passing lane on narrow roads, even after a knockback.
        const edge = extra < 0 || profile.plan ? min(room, 2.5) : 0;
        put(IT_BACK, i, edge ? (side < 0 ? -1 : 1) * max(edge, abs(side) * room) : side * room);
        mark(i - 6, i + 8, 1);
      }
    }
    // money and shells, placed last between the other bonuses
    for (let q = 0; q < 4; q++) for (let e = 0; e < 40; e++) { const i = md(round((q + 0.25 + (R2() - 0.5) * 0.3) / 4 * n) + e * 3); if (supplyAt(i)) { put(q & 1 ? IT_SHELL : IT_MONEY, i, across(i)); break; } }
    // A reverse arrow can throw a car back into a spill repeatedly.
    // Check after placement: bend arrows are laid before hazards, straight ones after.
    if (profile.target || extra > 0) for (let a = 0; a < it.length; a += ITEM_N) {
      if (it[a] !== IT_BACK || abs(it[a + IT_SIDE]) >= 2.5) continue;
      const i = it[a + IT_TILE];
      for (let b = 0; b < it.length; b += ITEM_N) {
        if (it[b] !== IT_OIL && it[b] !== IT_SLOW && it[b] !== IT_MINE) continue;
        if (md(i - it[b + IT_TILE]) > 12) continue;
        const w = min(tr.w[i], tr.w[md(i + 1)]);
        const side = P.insidePads ? sign(tr.kap[i]) * (w - 2.15)
          : (it[a + IT_SIDE] < 0 ? -1 : 1) * min(w - 3, 2.5);
        put(IT_BACK, i, side, a);
        break;
      }
    }
    // Append desert drifts after all other draws so pickups, arrows and mines
    // stay in place. Scripted trailer runs keep their fixed layout.
    if (P.key === 'ochre' && !profile.trailer) {
      for (let q = 0; q < 3; q++) for (let e = 0; e < 40; e++) {
        const i = floor((q + R2()) * n / 3);
        if (!okAt(i) || tr.isl[i] || tr.isl[md(i+1)] || tr.gap[i] & 4) continue;
        if (it.some((kind, j) => j % ITEM_N === IT_K && kind === IT_BACK && md(it[j + IT_TILE] - i) <= 12)) continue;
        const w = min(tr.w[i], tr.w[md(i+1)]) - 2;
        put(IT_SLOW, i, (R2() * 2 - 1) * w);
        break;
      }
    }
    // Retry an outline with no safe place for the featured item.
    const required = INTRO_ITEM[P.intro];
    if (P[P.intro] && required !== undefined && !it.some((kind, i) => i % ITEM_N === IT_K && kind === required)) return null;
    tr.items = new Float64Array(it); }
  return tr;
}

// Cross sections shared by the wall renderer and suspension.
// Only the upper edge retreats into the end tile.
function islandRows(tr, k, dir) {
  const R = ISLE_CORNER, flat = tr.isl[k] - R, dx = tr.mx[k], dy = tr.my[k];
  const len = tr.dl[dir > 0 ? (k + tr.n - 1) % tr.n : k];
  const run = min(ISLE_RUN, len - R - .1);
  return Array.from({length:dir ? 9 : 1}, (_, step) => {
    const angle = dir ? step*PI/16 : PI/2, width = flat + R*sin(angle);
    return [-1,1].map(sg => [[width,0],[width-.1,TRACK_WALL*.27],[width-.17,TRACK_WALL]].map(([d,z]) => {
      const along = dir * (R*(cos(angle)-1) - run*z/TRACK_WALL);
      const z0 = dir ? mix(tr.pz[k],tr.pz[(k-dir+tr.n)%tr.n],abs(along)/len) : tr.pz[k];
      return [tr.px[k]+dx*along-dy*d*sg, tr.py[k]+dy*along+dx*d*sg, z0-d*sg*sin(tr.bank[k])+z, z];
    }));
  });
}
function islandSurface(tr, i) {
  const n = tr.n, j = (i+1)%n, faces = [];
  function quad(a,b,c,d) {
    for (const pt of [a,b,c,d]) faces.push(pt[0],pt[1],pt[2]);
  }
  function end(k,dir) {
    const rows = islandRows(tr,k,dir);
    if (dir) {
      const strip = (a,b) => { for (let h=0;h<2;h++) quad(a[h],b[h],b[h+1],a[h+1]); };
      strip(rows[0][dir>0 ? 0 : 1],rows[0][dir>0 ? 1 : 0]);
      for (let s=1;s<rows.length;s++) {
        const a = rows[s-1], b = rows[s];
        for (let e=0;e<2;e++) {
          if (e === (dir>0 ? 1 : 0)) strip(a[e],b[e]); else strip(b[e],a[e]);
        }
        quad(a[0][2],b[0][2],b[1][2],a[1][2]);
      }
    }
    return rows[rows.length-1];
  }
  const a = end(i,tr.isl[(i+n-1)%n] ? 0 : -1), b = end(j,tr.isl[(j+1)%n] ? 0 : 1);
  quad(a[0][2],b[0][2],b[1][2],a[1][2]);
  return new Float64Array(faces);
}

// ray vs one tile triangle (Moller-Trumbore): distance or -1
function trackTri(q, A, B, Cc, ox, oy, oz, dx, dy, dz) {
  const e1x = q[B] - q[A], e1y = q[B + 1] - q[A + 1], e1z = q[B + 2] - q[A + 2], e2x = q[Cc] - q[A], e2y = q[Cc + 1] - q[A + 1], e2z = q[Cc + 2] - q[A + 2];
  const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x, det = e1x * hx + e1y * hy + e1z * hz;
  if (det > -1e-12 && det < 1e-12) return -1;
  const inv = 1 / det, sx = ox - q[A], sy = oy - q[A + 1], sz = oz - q[A + 2], u = (sx * hx + sy * hy + sz * hz) * inv;
  if (u < -1e-7 || u > 1 + 1e-7) return -1;
  const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (dx * qx + dy * qy + dz * qz) * inv;
  if (v < -1e-7 || u + v > 1 + 1e-7) return -1;
  return (e2x * qx + e2y * qy + e2z * qz) * inv;
}
// Cast a ray from o along unit d up to tmax near tile `hint` (all if < 0), hit in TR_HIT.
function trackSheetZ(tr, i, x, y) {
  const q = tr.quad, o = i * 12; // along: share of the distances to the near and far edges
  const ax = q[o + 3] - q[o], ay = q[o + 4] - q[o + 1], bx = q[o + 6] - q[o + 9], by = q[o + 7] - q[o + 10];
  const near = max(0, (ax * (y - q[o + 1]) - ay * (x - q[o])) / hypot(ax, ay)), far = max(0, (by * (x - q[o + 9]) - bx * (y - q[o + 10])) / hypot(bx, by)), c = near + far > 0 ? near / (near + far) : 0;
  const lx = mix(q[o], q[o + 9], c), ly = mix(q[o + 1], q[o + 10], c), lz = mix(q[o + 2], q[o + 11], c), rx = mix(q[o + 3], q[o + 6], c), ry = mix(q[o + 4], q[o + 7], c), rz = mix(q[o + 5], q[o + 8], c);
  const wx = rx - lx, wy = ry - ly, t = clamp(((x - lx) * wx + (y - ly) * wy) / (wx * wx + wy * wy || 1), 0, 1);
  return mix(lz, rz, t);
}
// search triangles RAY_PAD beyond both ray ends, check range on the sheet
const RAY_PAD = 0.5;
function trackRay(tr, ox0, oy0, oz0, dx, dy, dz, tmax0, hint) {
  if (trackRayRange(tr, ox0, oy0, oz0, dx, dy, dz, tmax0, hint, 3)) return true;
  // Include the crossing road under a wheel while the chassis follows hint.
  const other = hint < 0 ? -1 : tr.crossRoad[hint];
  return other >= 0 && trackRayRange(tr, ox0, oy0, oz0, dx, dy, dz, tmax0, other, 9);
}
function trackRayRange(tr, ox0, oy0, oz0, dx, dy, dz, tmax0, hint, span) {
  const ox = ox0 - dx * RAY_PAD, oy = oy0 - dy * RAY_PAD, oz = oz0 - dz * RAY_PAD, tmax = tmax0 + RAY_PAD;
  const n = tr.n, q = tr.quad; let best = tmax + RAY_PAD, tile = -1, tri = 0, deckFace = 0;
  const a = hint < 0 ? 0 : hint - span, b = hint < 0 ? n - 1 : hint + span;
  for (let k = a; k <= b; k++) {
    const i = ((k % n) + n) % n, o = i * 12; let t;
    const deck = tr.islandDeck?.[i];
    if (deck && abs(trackSide(tr,i,ox0,oy0)) <= max(tr.isl[i], tr.isl[(i+1)%n]) + .5 + tmax*abs(dy*tr.dx[i]-dx*tr.dy[i])) {
      for (let f=0;f<deck.length;f+=12) {
        t = trackTri(deck,f,f+3,f+6,ox,oy,oz,dx,dy,dz);
        if (t >= 0 && t < best) { best=t; tile=i; tri=3; deckFace=f; }
        t = trackTri(deck,f,f+6,f+9,ox,oy,oz,dx,dy,dz);
        if (t >= 0 && t < best) { best=t; tile=i; tri=3; deckFace=f+6; }
      }
    }
    if (!(tr.gap[i] & 4)) { // not a hole
      t = trackTri(q, o, o + 3, o + 6, ox, oy, oz, dx, dy, dz); if (t >= 0 && t < best) { best = t; tile = i; tri = 0; }
      t = trackTri(q, o, o + 6, o + 9, ox, oy, oz, dx, dy, dz); if (t >= 0 && t < best) { best = t; tile = i; tri = 1; }
    }
    if (tr.under[i]) { // road below
      const U = TR_UQ, j = (i + 1) % n; for (let c = 0; c < 4; c++) { U[c * 3] = q[o + c * 3]; U[c * 3 + 1] = q[o + c * 3 + 1]; U[c * 3 + 2] = tr.uz[c < 2 ? i : j]; }
      t = trackTri(U, 0, 3, 6, ox, oy, oz, dx, dy, dz); if (t >= 0 && t < best) { best = t; tile = i; tri = 2; }
      t = trackTri(U, 0, 6, 9, ox, oy, oz, dx, dy, dz); if (t >= 0 && t < best) { best = t; tile = i; tri = 2; }
    }
  }
  if (tile < 0) return false;
  if (tri === 3) {
    if (best > tmax) return false;
    const d = tr.islandDeck[tile], a = deckFace, b = a+3, c = a%12 ? a-6 : a+6;
    const ux=d[b]-d[a], uy=d[b+1]-d[a+1], uz=d[b+2]-d[a+2];
    const vx=d[c]-d[a], vy=d[c+1]-d[a+1], vz=d[c+2]-d[a+2];
    const x=uy*vz-uz*vy, y=uz*vx-ux*vz, z=ux*vy-uy*vx, l=hypot(x,y,z)*(z<0?-1:1);
    TR_HIT[0]=max(0,best-RAY_PAD); TR_HIT[1]=x/l; TR_HIT[2]=y/l; TR_HIT[3]=z/l; TR_HIT[4]=tile;
    return true;
  }
  if (tri === 2) { if (best < RAY_PAD || best > tmax) return false; const sl = (tr.uz[(tile + 1) % n] - tr.uz[tile]) / tr.dl[tile], l = hypot(sl, 1); TR_HIT[0] = best - RAY_PAD; TR_HIT[1] = -sl * tr.dx[tile] / l; TR_HIT[2] = -sl * tr.dy[tile] / l; TR_HIT[3] = 1 / l; TR_HIT[4] = tile; return true; }
  const m = tile * 6 + tri * 3;
  // hit point and normal from the sheet
  let s = best, nx = tr.nrm[m], ny = tr.nrm[m + 1], nz = tr.nrm[m + 2];
  for (let k = 0; k < 2; k++) {
    const x = ox + dx * s, y = oy + dy * s, z0 = trackSheetZ(tr, tile, x, y), gx = (trackSheetZ(tr, tile, x + 0.05, y) - z0) / 0.05, gy = (trackSheetZ(tr, tile, x, y + 0.05) - z0) / 0.05, den = dz - gx * dx - gy * dy;
    if (den > -1e-6) break;
    s += (z0 - (oz + dz * s)) / den; const l = hypot(gx, gy, 1); nx = -gx / l; ny = -gy / l; nz = 1 / l;
  }
  if (s > tmax) return false;
  TR_HIT[0] = max(s - RAY_PAD, 0); TR_HIT[1] = nx; TR_HIT[2] = ny; TR_HIT[3] = nz; TR_HIT[4] = tile;
  return true;
}

// position along tile i, 0..1 (rrr3d Tile::ComputeCoordX)
const trackCoord = (tr, i, x, y) => clamp(((x - tr.px[i]) * tr.dx[i] + (y - tr.py[i]) * tr.dy[i]) / tr.dl[i], 0, 1);
// left offset from tile i's centre line, m
const trackSide = (tr, i, x, y) => (y - tr.py[i]) * tr.dx[i] - (x - tr.px[i]) * tr.dy[i];
// centre-line height along tile i
const trackZ = (tr, i, c) => { const j = (i + 1) % tr.n; return tr.pz[i] + (tr.pz[j] - tr.pz[i]) * c; };
// point on tile i, width + `werr`, near road height (rrr3d Tile::IsContains)
function trackHas(tr, i, x, y, z, werr) { return trackOver(tr, i, x, y, werr) && abs(trackZ(tr, i, trackCoord(tr, i, x, y)) - z) < tr.hw; }
// same, ignoring height
function trackOver(tr, i, x, y, werr) {
  const j = (i + 1) % tr.n;
  if ((x - tr.px[i]) * tr.mx[i] + (y - tr.py[i]) * tr.my[i] < 0 || (x - tr.px[j]) * tr.mx[j] + (y - tr.py[j]) * tr.my[j] >= 0) return false;
  return abs(trackSide(tr, i, x, y)) < mix(tr.w[i], tr.w[j], trackCoord(tr, i, x, y)) + werr;
}
// tile under a point or -1, near `hint` first (rrr3d Trace::IsTileContains)
function trackFind(tr, x, y, z, hint) {
  const n = tr.n;
  if (hint >= 0) {
    if (trackHas(tr, hint, x, y, z, 0)) return hint;
    for (let k = 1; k <= 8; k++) { let i = (hint + k) % n; if (trackHas(tr, i, x, y, z, 0)) return i; i = (hint - k + n) % n; if (trackHas(tr, i, x, y, z, 0)) return i; }
  }
  for (let i = 0; i < n; i++) if (trackHas(tr, i, x, y, z, 0)) return i;
  return -1;
}
// lane on tile i, 0 at the right (rrr3d Tile::ComputeTrackInd)
const trackLane = (tr, i, x, y) => clamp(floor(trackSide(tr, i, x, y) / (2 * tr.w[i] / TRACK_LANES) + TRACK_LANES / 2), 0, TRACK_LANES - 1);
// metres from start to a point on tile i
const trackDist = (tr, i, x, y) => tr.sd[i] + tr.dl[i] * trackCoord(tr, i, x, y);

// Land height at a point: follows the road `sink` lower, rolls away from it, mesas far out.
const landN = (x, y) => { const ix = floor(x), iy = floor(y), fx = x - ix, fy = y - iy, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy); return mix(mix(hash2(ix, iy), hash2(ix + 1, iy), ux), mix(hash2(ix, iy + 1), hash2(ix + 1, iy + 1), ux), uy); };
const landF = (x, y) => landN(x, y) * 0.5 + landN(x * 2.03 + 17, y * 2.03 + 9) * 0.25 + landN(x * 4.1 + 5, y * 4.1 + 31) * 0.125 + landN(x * 8.3 + 71, y * 8.3 + 3) * 0.0625;
// nearest ground road among waypoints a..b: distance gD, height gZ, half width gW, waypoint gI
let gD = 0, gZ = 0, gW = 0, gI = 0;
function groundNear(tr, x, y, a, b) {
  const n = tr.n; let bi = -1, bd = 1e18;
  for (let t = a; t <= b; t++) { const k = t >= n ? t - n : t < 0 ? t + n : t; if (tr.deck[k]) continue; const dx = x - tr.px[k], dy = y - tr.py[k], dd = dx * dx + dy * dy; if (dd < bd) { bd = dd; bi = k; } }
  gD = 1e9; gZ = 0; gW = tr.hw; gI = bi; if (bi < 0) return;
  // nearer of the two adjoining tiles
  for (let e = 0; e < 2; e++) {
    const k = e ? bi : (bi + n - 1) % n, k2 = (k + 1) % n; if (tr.deck[k] || tr.deck[k2]) continue;
    const c = trackCoord(tr, k, x, y), px = mix(tr.px[k], tr.px[k2], c), py = mix(tr.py[k], tr.py[k2], c), dd = hypot(x - px, y - py);
    if (dd < gD) { gD = dd; gW = mix(tr.w[k], tr.w[k2], c); const side = clamp(trackSide(tr, k, x, y), -gW - 1, gW + 1); gZ = mix(tr.pz[k], tr.pz[k2], c) - side * sin(mix(tr.bank[k], tr.bank[k2], c)); }
  }
  if (gD > 1e8) { gD = sqrt(bd); gZ = tr.pz[bi]; gW = tr.w[bi]; }
}
function trackGround(tr, x, y, sink = 0.4) {
  const n = tr.n;
  if (tr.gspan === undefined) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < n; i++) { x0 = min(x0, tr.px[i]); x1 = max(x1, tr.px[i]); y0 = min(y0, tr.py[i]); y1 = max(y1, tr.py[i]); }
    tr.gspan = max(x1 - x0, y1 - y0) + 900; tr.gx = (x0 + x1) / 2; tr.gy = (y0 + y1) / 2;
  }
  groundNear(tr, x, y, 0, n - 1);
  const dist = gD, hw = gW; let zr = gZ;
  // off the road: height weighted from all nearby roads (chasm: nearest road only)
  if (!PLANETS[tr.planet].chasm) { const e = max(0, dist - hw - 1.2); if (e > 0) {
    let sw = 0, sz = 0; for (let k = 0; k < n; k++) { if (tr.deck[k]) continue; const dx = x - tr.px[k], dy = y - tr.py[k], d2 = dx * dx + dy * dy + 4, w = 1 / (d2 * d2); sw += w; sz += w * tr.pz[k]; }
    zr = mix(zr, sz / sw, sstep(0, 5, e)); } }
  const land = (landF(x / 190, y / 190) - 0.47) * 34 + (landF(x / 37 + 9, y / 37) - 0.47) * 5;
  // chasm planet: no mesas, land falls away far out
  const edge = sstep(0.38, 0.5, hypot(x - tr.gx, y - tr.gy) / tr.gspan);
  const mesa = PLANETS[tr.planet].chasm ? -edge * edge * 420 : sstep(0.5, 0.58, landN(x / 260 + 3, y / 260 + 8)) * (42 + 30 * landN(x / 90, y / 90)) * sstep(150, 330, dist) + edge * 90;
  return holeLand(tr, x, y, mix(zr - sink, zr - 2 + land, sstep(hw + 1.2, hw + 70, dist)) + mesa);
}
// No hill rises into a hole.
function holeLand(tr, x, y, z) {
  for (const [kind, at] of tr.jumps) if (kind === 3) {
    const a = (at + GAP_UP) % tr.n, b = (a + tr.hole) % tr.n, dx = tr.px[b] - tr.px[a], dy = tr.py[b] - tr.py[a], l = hypot(dx, dy);
    const u = ((x - tr.px[a]) * dx + (y - tr.py[a]) * dy) / l, off = hypot(max(0, -u, u - l), max(0, abs((x - tr.px[a]) * dy - (y - tr.py[a]) * dx) / l - tr.w[a]));
    if (off < 24) z = min(z, mix(min(tr.pz[a], tr.pz[b]) - GAP_CLEAR, z, sstep(8, 24, off)));
  }
  return z;
}
