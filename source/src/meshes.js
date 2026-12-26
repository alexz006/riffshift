// ============================================================================
// Mesh kit, car, wheel, start gate, and track road, walls and ground
// Vertex: place, normal, colour, material, uv. Materials: 0 paint, 1 trim, 2 glass, 3 metal, 4 headlight,
// 5 tyre, 6 tail light, 7 lamp
// ============================================================================
const MV = 12;
const mNew = () => ({ v: [], i: [], r: null, t: null });
// Rotate following vertices about axis (0 x, 1 y, 2 z) by a and move to (x, y, z). mAt(m) ends it
const mAt = (m, x, y, z, axis = 2, a = 0) => {
  if (x === undefined) { m.r = m.t = null; return; }
  const c = cos(a), s = sin(a);
  m.r = axis === 0 ? [1, 0, 0, 0, c, -s, 0, s, c] : axis === 1 ? [c, 0, s, 0, 1, 0, -s, 0, c] : [c, -s, 0, s, c, 0, 0, 0, 1]; m.t = [x, y, z];
};
function mVert(m, x, y, z, nx, ny, nz, c, mat, u = 0, v = 0) {
  if (m.r) { const r = m.r, t = m.t; [x, y, z] = [r[0] * x + r[1] * y + r[2] * z + t[0], r[3] * x + r[4] * y + r[5] * z + t[1], r[6] * x + r[7] * y + r[8] * z + t[2]]; [nx, ny, nz] = [r[0] * nx + r[1] * ny + r[2] * nz, r[3] * nx + r[4] * ny + r[5] * nz, r[6] * nx + r[7] * ny + r[8] * nz]; }
  m.v.push(x, y, z, nx, ny, nz, c[0], c[1], c[2], mat, u, v);
  return m.v.length / MV - 1;
}
function mTri(m, a, b, c) {
  const v = m.v, A = a * MV, B = b * MV, Cc = c * MV;
  const ux = v[B] - v[A], uy = v[B + 1] - v[A + 1], uz = v[B + 2] - v[A + 2], wx = v[Cc] - v[A], wy = v[Cc + 1] - v[A + 1], wz = v[Cc + 2] - v[A + 2];
  const gx = uy * wz - uz * wy, gy = uz * wx - ux * wz, gz = ux * wy - uy * wx;
  if (gx * gx + gy * gy + gz * gz < 1e-14) return;
  if (gx * (v[A + 3] + v[B + 3] + v[Cc + 3]) + gy * (v[A + 4] + v[B + 4] + v[Cc + 4]) + gz * (v[A + 5] + v[B + 5] + v[Cc + 5]) < 0) m.i.push(a, c, b); else m.i.push(a, b, c);
}
const mQuad = (m, a, b, c, d) => { mTri(m, a, b, c); mTri(m, a, c, d); };
// Box with edges bevelled by b
function mBox(m, cx, cy, cz, hx, hy, hz, b, c, mat) {
  const h = [hx, hy, hz], o = [cx, cy, cz], id = {};
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) {
    const u = (a + 1) % 3, w = (a + 2) % 3, p = [0, 0, 0], n = [0, 0, 0];
    p[a] = s * h[a]; p[u] = s1 * (h[u] - b); p[w] = s2 * (h[w] - b); n[a] = s;
    const sg = [0, 0, 0]; sg[a] = s; sg[u] = s1; sg[w] = s2;
    id[a + ':' + sg.join()] = mVert(m, o[0] + p[0], o[1] + p[1], o[2] + p[2], n[0], n[1], n[2], c, mat);
  }
  const g = (a, x, y, z) => id[a + ':' + [x, y, z].join()];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) mTri(m, g(0, x, y, z), g(1, x, y, z), g(2, x, y, z));
  for (let a = 0; a < 3; a++) {
    const u = (a + 1) % 3, w = (a + 2) % 3, at = (k, sa, su, sw) => { const s = [0, 0, 0]; s[a] = sa; s[u] = su; s[w] = sw; return g(k, s[0], s[1], s[2]); };
    for (const s of [-1, 1]) {
      mQuad(m, at(a, s, -1, -1), at(a, s, 1, -1), at(a, s, 1, 1), at(a, s, -1, 1));
      // bevel to the next axis's face
      for (const su of [-1, 1]) mQuad(m, at(a, s, su, -1), at(a, s, su, 1), at(u, s, su, 1), at(u, s, su, -1));
    }
  }
}
// Tube a to b, radius r0 to r1. cap: 1 closes a, 2 closes b, 3 both
function mCyl(m, a, b, r0, r1, seg, c, mat, cap = 3) {
  let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; const l = hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
  let ux = abs(dz) < 0.9 ? -dy : 0, uy = abs(dz) < 0.9 ? dx : -dz, uz = abs(dz) < 0.9 ? 0 : dy; const ul = hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
  const wx = dy * uz - dz * uy, wy = dz * ux - dx * uz, wz = dx * uy - dy * ux, ring = [[], []];
  for (let k = 0; k <= seg; k++) {
    const t = k / seg * TAU, nx = ux * cos(t) + wx * sin(t), ny = uy * cos(t) + wy * sin(t), nz = uz * cos(t) + wz * sin(t);
    ring[0].push(mVert(m, a[0] + nx * r0, a[1] + ny * r0, a[2] + nz * r0, nx, ny, nz, c, mat, k / seg, 0));
    ring[1].push(mVert(m, b[0] + nx * r1, b[1] + ny * r1, b[2] + nz * r1, nx, ny, nz, c, mat, k / seg, 1));
  }
  for (let k = 0; k < seg; k++) mQuad(m, ring[0][k], ring[0][k + 1], ring[1][k + 1], ring[1][k]);
  for (let e = 0; e < 2; e++) if (cap & (e + 1)) {
    const p = e ? b : a, r = e ? r1 : r0, s = e ? 1 : -1, ce = mVert(m, p[0], p[1], p[2], dx * s, dy * s, dz * s, c, mat), rim = [];
    for (let k = 0; k <= seg; k++) { const t = k / seg * TAU; rim.push(mVert(m, p[0] + (ux * cos(t) + wx * sin(t)) * r, p[1] + (uy * cos(t) + wy * sin(t)) * r, p[2] + (uz * cos(t) + wz * sin(t)) * r, dx * s, dy * s, dz * s, c, mat)); }
    for (let k = 0; k < seg; k++) mTri(m, ce, rim[k], rim[k + 1]);
  }
}
// Lathe about y from prof [y, radius, v]. A repeated point makes a sharp edge
function mLathe(m, prof, seg, c, mat) {
  const P = prof.length, nrm = [];
  for (let k = 0; k < P; k++) {
    let ny = 0, nr = 0;
    for (const [a, b] of [[k - 1, k], [k, k + 1]]) { if (a < 0 || b >= P) continue; const dy = prof[b][0] - prof[a][0], dr = prof[b][1] - prof[a][1], l = hypot(dy, dr); if (l < 1e-9) { if (a === k - 1) { ny = nr = 0; } else break; continue; } ny -= dr / l; nr += dy / l; }
    const l = hypot(ny, nr) || 1; nrm.push([ny / l, nr / l]);
  }
  // split normals at repeated points
  for (let k = 0; k + 1 < P; k++) if (hypot(prof[k + 1][0] - prof[k][0], prof[k + 1][1] - prof[k][1]) < 1e-9) {
    const seg1 = (a, b) => { const dy = prof[b][0] - prof[a][0], dr = prof[b][1] - prof[a][1], l = hypot(dy, dr) || 1; return [-dr / l, dy / l]; };
    if (k > 0) nrm[k] = seg1(k - 1, k); if (k + 2 < P) nrm[k + 1] = seg1(k + 1, k + 2);
  }
  const rows = [];
  for (let k = 0; k < P; k++) { const row = []; for (let s = 0; s <= seg; s++) { const t = s / seg * TAU, [y, r, v] = prof[k], [ny, nr] = nrm[k]; row.push(mVert(m, r * cos(t), y, r * sin(t), nr * cos(t), ny, nr * sin(t), c, mat, s / seg, v || 0)); } rows.push(row); }
  for (let k = 0; k + 1 < P; k++) for (let s = 0; s < seg; s++) mQuad(m, rows[k][s], rows[k][s + 1], rows[k + 1][s + 1], rows[k + 1][s]);
}
// Closed hull through sections along x: [x, half width, bottom, top, squareness]
function mLoftRows(st, pts) {
  // spline-interpolated stations
  const fine = [], cr = (a, b, cc, d, t) => 0.5 * ((2 * b) + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t * t + (-a + 3 * b - 3 * cc + d) * t * t * t);
  for (let k = 0; k + 1 < st.length; k++) for (let s = 0; s < 4; s++) { const A = st[max(k - 1, 0)], B = st[k], Cc = st[k + 1], D = st[min(k + 2, st.length - 1)], t = s / 4; fine.push(B.map((_, q) => cr(A[q], B[q], Cc[q], D[q], t))); }
  fine.push(st[st.length - 1]);
  const ring = (s, q) => { const [x, w, z0, z1, e] = s, t = q / pts * TAU, cx = cos(t), sx = sin(t), p = 2 / e; return [x, w * sign(cx) * abs(cx) ** p, (z0 + z1) / 2 + (z1 - z0) / 2 * sign(sx) * abs(sx) ** p]; };
  return fine.map((s) => { const r = []; for (let q = 0; q < pts; q++) r.push(ring(s, q)); return r; });
}
function mLoft(m, st, pts, c, mat) {
  const P = mLoftRows(st, pts), R = P.length;
  // normals from ring and hull neighbours
  const rows = [];
  for (let k = 0; k < R; k++) {
    const row = [];
    for (let q = 0; q <= pts; q++) {
      const qq = q % pts, a = P[k][(qq + 1) % pts], b = P[k][(qq + pts - 1) % pts], f = P[min(k + 1, R - 1)][qq], g = P[max(k - 1, 0)][qq];
      const ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2], wx = f[0] - g[0], wy = f[1] - g[1], wz = f[2] - g[2];
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const p = P[k][qq], mid = P[k][0][2];
      if (ny * p[1] + nz * (p[2] - mid) < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const l = hypot(nx, ny, nz) || 1; row.push(mVert(m, p[0], p[1], p[2], nx / l, ny / l, nz / l, c, mat, q / pts, k / (R - 1)));
    }
    rows.push(row);
  }
  for (let k = 0; k + 1 < R; k++) for (let q = 0; q < pts; q++) mQuad(m, rows[k][q], rows[k][q + 1], rows[k + 1][q + 1], rows[k + 1][q]);
  for (const [k, s] of [[0, -1], [R - 1, 1]]) { const ce = mVert(m, P[k][0][0], 0, P[k][0][2], s, 0, 0, c, mat), rim = []; for (let q = 0; q <= pts; q++) { const p = P[k][q % pts]; rim.push(mVert(m, p[0], p[1], p[2], s, 0, 0, c, mat)); } for (let q = 0; q < pts; q++) mTri(m, ce, rim[q], rim[q + 1]); }
  return P;
}
// Pack for the GPU: 36 bytes a vertex (place, normal, rgb+material bytes, uv)
function mPack(m) {
  const n = m.v.length / MV, buf = new ArrayBuffer(n * 36), f = new Float32Array(buf), b = new Uint8Array(buf);
  for (let k = 0; k < n; k++) {
    const s = k * MV, o = k * 9;
    for (let q = 0; q < 6; q++) f[o + q] = m.v[s + q];
    for (let q = 0; q < 3; q++) b[k * 36 + 24 + q] = round(clamp(m.v[s + 6 + q], 0, 1) * 255);
    b[k * 36 + 27] = m.v[s + 9]; f[o + 7] = m.v[s + 10]; f[o + 8] = m.v[s + 11];
  }
  return { vb: vbuf(buf), ib: vbuf(new Uint32Array(m.i), BU.INDEX), n: m.i.length };
}

const COL_TRIM = [0.045, 0.045, 0.05], COL_STEEL = [0.56, 0.55, 0.54], COL_IRON = [0.16, 0.16, 0.17], COL_LAMP = [1, 0.86, 0.62];
// ---- car body about its centre of mass, wheel mounts from d
function carMesh(d) {
  // b: wheel centre height at rest, heights below are from it
  const m = mNew(), paint = [1, 1, 1], axZ = d.wz - (d.restZ + d.wz - d.wheelR), b = axZ, R = d.wheelR, blk = [0.012, 0.012, 0.014], silver = [0.8, 0.8, 0.82];
  // tub
  mLoft(m, [[-1.72, 0.42, b + 0.12, b + 0.48, 3], [-1.45, 0.53, b + 0.04, b + 0.64, 3.5], [-0.6, 0.6, b, b + 0.66, 4], [0.2, 0.62, b, b + 0.66, 4], [0.8, 0.6, b, b + 0.64, 3.5],
    [1.3, 0.56, b + 0.02, b + 0.54, 3], [1.65, 0.5, b + 0.06, b + 0.41, 2.8], [1.85, 0.42, b + 0.12, b + 0.31, 2.6]], 32, paint, 0);
  // cab with flush windows
  { const key = [[0.86, 0.5, 0.02], [0.78, 0.52, 0.19], [0.6, 0.55, 0.41], [0.46, 0.565, 0.55], [0.38, 0.57, 0.61], [0.2, 0.573, 0.64], [-0.3, 0.566, 0.63], [-0.55, 0.535, 0.57], [-0.85, 0.51, 0.42], [-1.15, 0.47, 0.26], [-1.45, 0.42, 0.12], [-1.66, 0.38, 0.03]]; // x, half width, height
    const cr = (a, bb, c, e, t) => 0.5 * ((2 * bb) + (-a + c) * t + (2 * a - 5 * bb + 4 * c - e) * t * t + (-a + 3 * bb - 3 * c + e) * t * t * t);
    const prof = (x) => { let k = 0; while (k < key.length - 2 && x < key[k + 1][0]) k++; const A = key[max(k - 1, 0)], B = key[k], Cc = key[k + 1], D = key[min(k + 2, key.length - 1)], t = clamp((x - B[0]) / (Cc[0] - B[0]), 0, 1); return [cr(A[1], B[1], Cc[1], D[1], t), max(cr(A[2], B[2], Cc[2], D[2], t), 0.005)]; };
    const z0 = b + 0.5, ex = 2 / 3, pos = (x, th) => { const [w, h] = prof(x), c = cos(th), s = sin(th); return [x, w * sign(c) * abs(c) ** ex, z0 + h * abs(s) ** ex]; };
    const nrm = (x, th) => { const e = 0.004, t0 = clamp(th, 0.02, PI - 0.02), a = pos(x, t0 - e), c = pos(x, t0 + e), f = pos(x + e, t0), r = pos(x - e, t0); let ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = f[0] - r[0], vy = f[1] - r[1], vz = f[2] - r[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = hypot(nx, ny, nz) || 1, p = pos(x, t0); if (nx * 0 + ny * p[1] + nz * (p[2] - z0) < 0) { nx = -nx; ny = -ny; nz = -nz; } return [nx / l, ny / l, nz / l]; };
    const xs = [0.86, 0.8, 0.76, 0.72, 0.68, 0.63, 0.57, 0.536, 0.51, 0.46, 0.42, 0.399, 0.38, 0.34, 0.24, 0.14, 0.04, -0.06, -0.12, -0.22, -0.32, -0.42, -0.48, -0.55, -0.595, -0.62, -0.7, -0.738, -0.8, -0.9, -1.0, -1.15, -1.3, -1.34, -1.45, -1.66];
    const half = [0, 6, 9, 12, 20, 29, 35, 38, 46, 49, 51, 54, 62, 70, 80, 90], ths = half.concat(half.slice(0, -1).reverse().map((a) => 180 - a)).map((a) => a * D2R);
    // Glazing and seals on the curved grid of the painted shell.
    for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < ths.length; j++) {
      const x = (xs[i] + xs[i + 1]) / 2, t = (ths[j] + ths[j + 1]) / (2 * D2R), side = min(t, 180 - t);
      const glass = (x < .76 && x > .42 && side > 38) ||
        (side > 12 && side < 46 && ((x < .34 && x > -.22) || (x < -.32 && x > -.7))) ||
        (x < -.62 && x > -1.3 && side > 54);
      const surround = (x < .8 && x > .399 && side > 35) ||
        (side > 9 && side < 49 && x < .38 && x > -.738) ||
        (x < -.595 && x > -1.34 && side > 51);
      const c = surround ? blk : paint, mt = glass ? 2 : surround ? 1 : 0;
      const v = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, t]) => { const p = pos(xs[a], ths[t]), n = nrm(xs[a], ths[t]); return mVert(m, p[0], p[1], p[2], n[0], n[1], n[2], c, mt); });
      mQuad(m, v[0], v[1], v[2], v[3]);
    }
  }
  // Three rally spots on a single saddle, with an intake behind the light bar.
  const charcoal = [.036, .041, .047], gold = [1, .41, .045], ivory = [.85, .79, .64];
  const tube = (a, q, r, c = charcoal, mat = 3) => mCyl(m, a, q, r, r, 12, c, mat);
  const lens = (x, y, z, r, col) => {
    mCyl(m, [x - .146, y, z], [x - .026, y, z], r * .77, r, 20, blk, 1);
    mCyl(m, [x - .028, y, z], [x, y, z], r, r * .93, 24, silver, 3);
    mCyl(m, [x, y, z], [x + .008, y, z], r * .82, r * .77, 24, col, 4, 2);
  };
  mBox(m, .264, 0, b + 1.156, .077, .38, .036, .024, charcoal, 1);
  for (const y of [-.224, 0, .224]) {
    tube([.26, y, b + 1.14], [.26, y, b + 1.244], .032);
    lens(.353, y, b + 1.271, .098, y ? COL_AMBER : COL_LAMP);
  }
  mLoft(m, [[-.68, .105, b + .962, b + 1.026, 3], [-.42, .16, b + 1.04, b + 1.17, 3],
    [-.094, .176, b + 1.102, b + 1.218, 4]], 24, paint, 0);
  mBox(m, -.092, 0, b + 1.178, .012, .142, .031, .011, blk, 1);

  // Continuous painted surface around the wheel arch.
  const fender = (wx, s, rear) => {
    const span = rear ? .31 : .275;
    let prev;
    for (let k = 0; k <= 32; k++) {
      const t = mix(10, 170, k / 32) * D2R, u = cos(t), v = sin(t);
      const y = .706 + .046 * v, width = span * (.68 + .32 * v);
      const row = [];
      for (const [w, h, ny, nr] of [
        [-1, .065, -.9, .3], [-.81, .155, -.47, .8], [-.32, .21, -.16, .95],
        [.38, .207, .19, .93], [.83, .154, .6, .75], [1, .096, .98, .21],
        [1, .06, 1, 0], [.98, .025, .81, -.48], [.77, .017, .14, -1], [-1, .024, -.1, -1]
      ]) {
        const radius = R + h + .038 * abs(u);
        row.push(mVert(m, wx + u * radius, s * (y + w * width), b + .036 + v * radius,
          nr * u, s * ny, nr * v, paint, 8));
      }
      if (prev) {
        for (let j = 0; j < row.length; j++) {
          const n = (j + 1) % row.length;
          mQuad(m, prev[j], row[j], row[n], prev[n]);
        }
      }
      if (k === 0 || k === 32) {
        const cap = row.map(i => mVert(m, m.v[i * MV], m.v[i * MV + 1], m.v[i * MV + 2], k ? -v : v, 0, k ? u : -u, paint, 8));
        for (let j = 1; j + 1 < cap.length; j++) mTri(m, cap[0], cap[j], cap[j + 1]);
      }
      prev = row;
    }
  };
  for (const s of [-1, 1]) {
    fender(d.wx[0], s, false);
    fender(d.wx[2], s, true);
    // Headlamp buckets, side indicators, mirrors and a tubular sill.
    lens(1.947, s * .696, b + .307, .138, COL_LAMP);
    mBox(m, 1.818, s * .907, b + .366, .042, .018, .025, .01, COL_AMBER, 4);
    tube([.33, s * .504, b + .723], [.39, s * .685, b + .776], .021);
    mAt(m, .394, s * .728, b + .795, 2, -.23 * s);
    mBox(m, 0, 0, 0, .05, .114, .064, .034, paint, 8);
    mBox(m, -.05, 0, 0, .006, .088, .042, .006, silver, 3);
    mAt(m);
    mBox(m, .045, s * .624, b + .094, .565, .125, .065, .04, charcoal, 1);
    tube([-.53, s * .752, b + .085], [.63, s * .752, b + .085], .041, COL_STEEL);
    for (const x of [-.36, .44]) tube([x, s * .46, b + .118], [x, s * .75, b + .085], .029);
    // Recessed door insert, cream race roundel and a single slanted numeral.
    const panel = (pts, y, col) => mPane(m, pts.map(([x, h]) => [x, s * y, b + h]), [0, s, 0], col, 1, 0);
    panel([[-.55, .185], [.614, .186], [.45, .405], [-.425, .376]], .628, charcoal);
    panel([[-.53, .178], [.584, .179], [.551, .212], [-.505, .211]], .635, gold);
    mCyl(m, [.034, s * .576, b + .364], [.034, s * .641, b + .364], .209, .205, 40, blk, 1);
    mCyl(m, [.034, s * .64, b + .364], [.034, s * .646, b + .364], .184, .184, 40, ivory, 1, 2);
    const number = pts => panel(pts.map(([x, z]) => [.034 - s * x, .364 + z]), .648, blk);
    number([[-.061, -.122], [.017, -.122], [.061, .12], [-.016, .12]]);
    number([[-.092, .074], [-.015, .12], [.018, .074], [-.098, .017]]);
    mBox(m, -.315, s * .606, b + .504, .083, .027, .018, .013, charcoal, 1);
    // Twin rear lamps and bumper rail.
    mBox(m, -1.757, s * .709, b + .312, .104, .168, .083, .046, charcoal, 1);
    for (const y of [.643, .775]) {
      tube([-1.85, s * y, b + .313], [-1.871, s * y, b + .313], .063, silver);
      tube([-1.87, s * y, b + .313], [-1.886, s * y, b + .313], .05, COL_RED, 6);
    }
    tube([-1.66, s * .39, b + .17], [-1.975, s * .572, b + .18], .044);
    tube([-1.975, s * .572, b + .18], [-1.847, s * .829, b + .18], .04);
    // Swept exhaust headers with a dark ceramic collar and a rolled titanium lip.
    const tip = t => [-1.815 - .448 * t, s * (.226 + .201 * t), b + .383 + .438 * t];
    tube([-1.49, s * .22, b + .325], tip(.085), .073, COL_STEEL);
    mCyl(m, tip(0), tip(.83), .076, .097, 18, COL_STEEL, 3, 0);
    mCyl(m, tip(.42), tip(.96), .109, .113, 24, charcoal, 3, 0);
    for (const t of [.43, .52, .87]) tube(tip(t), tip(t + .042), .117, COL_STEEL);
    mCyl(m, tip(.94), tip(1), .119, .108, 24, silver, 3, 0);
    mCyl(m, tip(.981), tip(.999), .098, .098, 24, [.19, .058, .009], 11, 2);
    mCyl(m, tip(.998), tip(1), .073, .073, 20, blk, 1, 2);
    mFlame(m, tip(1), tip(2.15), .087, [1, .72, .18]);
  }
  mBox(m, -1.75, 0, b + .335, .152, .373, .171, .049, charcoal, 3);
  for (let j = -4; j <= 4; j++) mBox(m, -1.908, j * .065, b + .353, .022, .014, .124, .008, COL_IRON, 3);
  mAt(m, -1.5, 0, b + .589, 1, -.45);
  mBox(m, 0, 0, 0, .199, .305, .038, .027, blk, 1);
  for (let j = 0; j < 4; j++) mBox(m, .148 - j * .096, 0, .04, .025, .281, .02, .012, COL_IRON, 3);
  mAt(m);
  tube([-1.975, -.572, b + .18], [-1.975, .572, b + .18], .044, COL_STEEL);
  // Tucked grille, lower splitter and central racing lamps.
  mBox(m, 1.837, 0, b + .228, .065, .445, .13, .054, charcoal, 1);
  for (const h of [.164, .215, .266]) mBox(m, 1.904, 0, b + h, .011, .38, .01, .006, COL_IRON, 3);
  mBox(m, 1.883, 0, b + .075, .14, .56, .048, .035, charcoal, 1);
  for (const s of [-1, 1]) {
    tube([1.76, s * .51, b + .207], [1.986, s * .428, b + .123], .032, COL_STEEL);
    lens(2.024, s * .258, b + .254, .081, COL_AMBER);
  }
  tube([1.986, -.428, b + .123], [1.986, .428, b + .123], .032, COL_STEEL);
  // twin gun on the bonnet
  { const gun = [0.16, 0.16, 0.17];
    mCyl(m, [1.1, 0, b + 0.44], [1.1, 0, b + 0.6], 0.115, 0.1, 20, gun, 3, 2); mBox(m, 1.09, 0, b + 0.648, 0.1, 0.105, 0.048, 0.02, COL_DARK, 3);
    for (const y of [-0.06, 0.06]) { mCyl(m, [1.17, y, b + 0.65], [1.42, y, b + 0.65], 0.037, 0.037, 12, gun, 3); mCyl(m, [1.42, y, b + 0.65], [1.52, y, b + 0.65], 0.022, 0.022, 10, COL_DARK, 3, 0); mCyl(m, [1.52, y, b + 0.65], [1.57, y, b + 0.65], 0.031, 0.031, 10, COL_DARK, 3); mCyl(m, [1.566, y, b + 0.65], [1.572, y, b + 0.65], 0.018, 0.018, 8, blk, 1, 2); }
  }
  mArms(m, d, axZ, 0.42);
  return m;
}
// Two arms and a spring per wheel, from yIn to the hub
function mArms(m, d, axZ, yIn, rise = .34) {
  for (let w = 0; w < 4; w++) {
    const wx = d.wx[w], s = sign(d.wy[w]);
    for (const e of [-0.13, 0.13]) mCyl(m, [wx + e * 1.6, s * yIn, axZ + 0.1], [wx + e * 0.5, s * (abs(d.wy[w]) - d.tyreW + 0.04), axZ], 0.028, 0.028, 8, COL_IRON, 3, 0);
    mCyl(m, [wx, s * (yIn + 0.02), axZ + rise], [wx, s * (abs(d.wy[w]) - d.tyreW + 0.03), axZ + 0.06], 0.045, 0.04, 10, [0.6, 0.1, 0.05], 3, 0); // spring
  }
}
// Booster flame a to b, radius r (material 12, u 1 at mouth, 0 at tip)
function mFlame(m, a, b, r, c) {
  const l = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l], q = abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  let e = [u[1] * q[2] - u[2] * q[1], u[2] * q[0] - u[0] * q[2], u[0] * q[1] - u[1] * q[0]]; const el = hypot(e[0], e[1], e[2]); e = [e[0] / el, e[1] / el, e[2] / el];
  const w = [u[1] * e[2] - u[2] * e[1], u[2] * e[0] - u[0] * e[2], u[0] * e[1] - u[1] * e[0]], N = 12, rings = [[0, 1, 1], [0.22, 1.18, 0.8], [0.58, 0.72, 0.42], [1, 0.05, 0]].map(([f, k, t]) => { const R = [];
    for (let i = 0; i < N; i++) { const an = i / N * TAU, nx = e[0] * cos(an) + w[0] * sin(an), ny = e[1] * cos(an) + w[1] * sin(an), nz = e[2] * cos(an) + w[2] * sin(an);
      R.push(mVert(m, a[0] + u[0] * l * f + nx * r * k, a[1] + u[1] * l * f + ny * r * k, a[2] + u[2] * l * f + nz * r * k, nx, ny, nz, c, 12, t, 0)); } return R; });
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < N; i++) mQuad(m, rings[k][i], rings[k][(i + 1) % N], rings[k + 1][(i + 1) % N], rings[k + 1][i]);
}
const COL_DARK = [0.1, 0.1, 0.11], COL_AMBER = [1, 0.55, 0.1], COL_RED = [1, 0.05, 0.03];
// Forward round lamp
function mLamp(m, x, y, z, r, col) {
  mCyl(m, [x - r * 0.9, y, z], [x, y, z], r * 0.7, r, 18, COL_TRIM, 1, 1); mCyl(m, [x, y, z], [x + 0.014, y, z], r, r * 0.9, 18, COL_STEEL, 3, 0);
  mCyl(m, [x + 0.006, y, z], [x + 0.008, y, z], r * 0.9, r * 0.9, 18, col, 4, 2);
}
// Smooth skin over a grid closed both ways, hint(u, v) points outward
function mSkin(m, P, c, mat, hint) {
  const U = P.length, V = P[0].length, id = [];
  for (let u = 0; u < U; u++) { const row = []; for (let v = 0; v < V; v++) {
    const p = P[u][v], a = P[(u + 1) % U][v], b = P[(u + U - 1) % U][v], f = P[u][(v + 1) % V], g = P[u][(v + V - 1) % V];
    let nx = (a[1] - b[1]) * (f[2] - g[2]) - (a[2] - b[2]) * (f[1] - g[1]), ny = (a[2] - b[2]) * (f[0] - g[0]) - (a[0] - b[0]) * (f[2] - g[2]), nz = (a[0] - b[0]) * (f[1] - g[1]) - (a[1] - b[1]) * (f[0] - g[0]);
    const h = hint(u, v); if (nx * h[0] + ny * h[1] + nz * h[2] < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const l = hypot(nx, ny, nz) || 1; row.push(mVert(m, p[0], p[1], p[2], nx / l, ny / l, nz / l, c, mat, u / U, v / V)); } id.push(row); }
  for (let u = 0; u < U; u++) for (let v = 0; v < V; v++) mQuad(m, id[u][v], id[(u + 1) % U][v], id[(u + 1) % U][(v + 1) % V], id[u][(v + 1) % V]);
}
// Tube hoop across the car at x
function mHoop(m, x, hw, z0, hz, r, c) { const pts = []; for (let k = 0; k <= 12; k++) { const t = k / 12 * PI; pts.push([x, hw * cos(t), z0 + hz * sin(t)]); } for (let k = 0; k < 12; k++) mCyl(m, pts[k], pts[k + 1], r, r, 10, c, 3, 0); }
// Wheel arch flare
function mArch(m, x, z, s, r) {
  // Radiused flare, rolled black lip and dark liner. Narrow the ends into the sill.
  const profile = [[.68, .18, .1], [.82, .17, .18], [.98, .123, .38], [1.075, .077, .68],
    [1.105, .042, .94], [1.11, -.018, 1], [1.075, -.045, .18], [.7, -.045, 0]];
  let last;
  for (let k = 0; k <= 28; k++) {
    const t = mix(17, 163, k / 28) * D2R, u = cos(t), v = sin(t), row = [];
    for (const [j, [width, dr, side]] of profile.entries()) {
      const col = j < 5 ? [1, 1, 1] : COL_TRIM, mat = j < 5 ? 8 : 1;
      const radial = j > 5 ? -1 : 1 - side * .85;
      const point = [x + (r + dr) * u, s * (width - .12 * u * u), z + (r + dr) * v,
        radial * u, side * s, radial * v];
      row.push(mVert(m, ...point, col, mat));
      // Share the edge position, keep paint (8), lamp (7) and trim (1) separate.
      if (j === 4) row.push(mVert(m, ...point, COL_TRIM, 1));
    }
    if (k === 0 || k === 28) {
      const cap = row.map(id => mVert(m, m.v[id * MV], m.v[id * MV + 1], m.v[id * MV + 2],
        k ? -v : v, 0, k ? u : -u, COL_TRIM, 1));
      for (let j = 1; j + 1 < cap.length; j++) mTri(m, cap[0], cap[j], cap[j + 1]);
    }
    if (last) for (let j = 0; j + 1 < row.length; j++) mQuad(m, last[j], row[j], row[j + 1], last[j + 1]);
    last = row;
  }
}
let BRAWLER_VAR = 3; // Dust Demon extras: 0 none, 1 armour and front bar, 2 plus weapons, 3 plus boosters
// Bake the scale into positions, keep unit normals and suspension travel.
function scaleCarMesh(m, scale, ground = 0) {
  for (let i = 0; i < m.v.length; i += MV) {
    m.v[i] *= scale;
    m.v[i + 1] *= scale;
    m.v[i + 2] = ground + (m.v[i + 2] - ground) * scale;
  }
  return m;
}
// ---- Dust Demon body
function jeepMesh(d) {
  // b: wheel centre height at rest
  const m = mNew(), paint = [1, 1, 1], axZ = d.wz - (d.restZ + d.wz - d.wheelR), b = axZ, R = d.wheelR, blk = [0.012, 0.012, 0.014], steel = [0.5, 0.5, 0.52], red = [0.6, 0.03, 0.02];
  const gold = [.95, .48, .105], graphite = [.045, .049, .056], bone = [.83, .78, .65];
  const V = BRAWLER_VAR, dk = COL_DARK, arm = [0.17, 0.17, 0.18];
  // Taper both ends of the tub. The belt line rises towards the rear haunches.
  const sec = (x, w, low, high, crown) => [x, [[0, b + low], [w - .14, b + low],
    [w - .032, b + low + .055], [w, b + low + .135], [w, b + high - .095],
    [w - .018, b + high - .045], [w - .062, b + high], [w * .7, b + crown - .012], [0, b + crown]]];
  const tub = [sec(2.015, .645, .42, .735, .765), sec(1.935, .766, .38, .79, .817),
    sec(1.71, .82, .37, .82, .845), sec(1.28, .84, .37, .855, .878), sec(.81, .79, .34, .89, .91),
    sec(.57, .77, .31, .895, .91), sec(-.55, .77, .31, .91, .926), sec(-1.22, .86, .36, .964, .98),
    sec(-1.64, .83, .38, .945, .968), sec(-1.87, .78, .4, .891, .933), sec(-1.97, .68, .45, .841, .878)];
  mHull(m, tub, paint, 8);
  // Raked wraparound glazing, with a continuous dark surround and painted roof.
  const cab = (u, t, s) => [mix(mix(.82, .17, t), mix(-1.56, -.88, t), u),
    s * mix(.711, .565, t), b + mix(.866 + u * .063, 1.261, t)];
  const bar = (a, q, r, col, mat = 1) => mCyl(m, a, q, r, r, 10, col, mat);
  for (const s of [-1, 1]) {
    const side = (u, t) => cab(u, t, s);
    // Glass, seals and pillars from matching panel edges.
    // The outer pillars wrap each corner with a narrow chamfer under the roof.
    const levels = [0, .13, .16, .91, .95, 1];
    const panels = (point, columns, materials, normal) => {
      for (let j = 1; j < columns.length; j++) {
        const l = columns[j - 1], r = columns[j];
        for (let i = 1; i < levels.length; i++) {
          const low = levels[i - 1], high = levels[i];
          let mat = materials[j - 1];
          if (mat === 2 && i !== 3) mat = 1;
          mPane(m, [point(l, low), point(r, low), point(r, high), point(l, high)],
            normal, mat === 8 ? paint : blk, mat, 0);
        }
      }
    };
    panels(side, [.022, .062, .076, .487, .54, .878, .895, .975],
      [8, 1, 2, 1, 2, 1, 8], [0, s, .4]);
    for (const u of [0, 1]) {
      const edge = (y, t) => {
        const p = side(u, t);
        p[1] *= y;
        p[2] += (1 - y) * .038;
        return p;
      };
      const dir = u ? -1 : 1, width = u ? .84 : .88;
      panels(edge, [0, width, width + .022, .96], [2, 1, 8], [dir, 0, 1]);
      panels((e, t) => e ? edge(.96, t) : side(u ? .975 : .022, t),
        [0, 1], [8], [dir, s, .8]);
    }
    // Rocker armour with an inset door and swept racing marks.
    const panel = (pts, y, col, mat = 1) => mPane(m, pts.map(([x, h]) => [x, s * y, b + h]), [0, s, 0], col, mat, 0);
    panel([[-.65, .31], [.65, .31], [.53, .49], [-.55, .46]], .781, graphite);
    panel([[-.56, .46], [.51, .49], [.45, .79], [-.55, .815]], .783, paint, 8);
    panel([[-.54, .46], [-.29, .47], [.03, .805], [-.22, .808]], .789, bone);
    panel([[-.23, .47], [-.14, .475], [.18, .797], [.09, .801]], .789, gold);
    bar([-.57, s * .786, b + .81], [.54, s * .786, b + .79], .012, graphite);
    mBox(m, -.32, s * .795, b + .752, .085, .014, .02, .009, graphite, 1);
    bar([.46, s * .69, b + .922], [.48, s * .834, b + 1.005], .023, graphite);
    mBox(m, .48, s * .865, b + 1.025, .049, .09, .047, .026, graphite, 1);
    mBox(m, .43, s * .865, b + 1.025, .006, .068, .031, .005, steel, 3);
    for (const wx of [d.wx[0], d.wx[2]]) mArch(m, wx, b + .035, s, R + .116);
    // side step bar
    mCyl(m, [-0.52, s * 0.8, b + 0.3], [0.52, s * 0.8, b + 0.3], 0.04, 0.04, 10, steel, 3); for (const x of [-0.38, 0.38]) mCyl(m, [x, s * 0.5, b + 0.33], [x, s * 0.8, b + 0.3], 0.022, 0.022, 6, COL_DARK, 3, 0);
    // frame rail
    mBox(m, 0, s * 0.42, b + 0.24, 1.9, 0.05, 0.07, 0.015, COL_DARK, 1);
    // Paired recessed rally lights and turn markers.
    mBox(m, 2.01, s * .47, b + .659, .05, .215, .105, .035, blk, 1);
    mLamp(m, 2.065, s * .556, b + .66, .079, COL_LAMP);
    mLamp(m, 2.065, s * .391, b + .66, .059, COL_LAMP);
    mBox(m, 1.902, s * .776, b + .692, .067, .015, .018, .008, COL_AMBER, 4);
    mBox(m, 2.17, s * .32, b + .31, .035, .047, .057, .013, gold, 1);
    // tail lamps, exhaust
    mBox(m, -1.981, s * .458, b + .775, .026, .214, .078, .019, blk, 1);
    for (let k = 0; k < 3; k++) mBox(m, -2.01, s * (.345 + k * .118), b + .775, .012, .043, .048, .01, COL_RED, 6);
    // Align the recessed glow and the plume with the exhaust tip's axis.
    mAt(m, -2.145, s * .5, b + .3, 2, PI / 2);
    mLathe(m, [[-.645, .054], [-.16, .066], [-.086, .094], [-.01, .094],
      [0, .087], [0, .074], [-.028, .068]], 24, steel, 3);
    mCyl(m, [0, -.052, 0], [0, -.026, 0], .068, .069, 24, V > 2 ? COL_AMBER : blk, V > 2 ? 11 : 1, 2);
    mCyl(m, [0, -.026, 0], [0, -.023, 0], .046, .046, 16, blk, 1, 2);
    if (V > 2) mFlame(m, [0, -.022, 0], [0, 1.205, 0], .065, [1, .42, .08]);
    mAt(m);
    bar([.145, s * .535, b + 1.301], [-.905, s * .535, b + 1.301], .026, graphite);
    for (const x of [.13, -.88]) bar([x, s * .51, b + 1.25], [x, s * .535, b + 1.303], .023, graphite);
  }
  const roof = (x, w, h) => [x, [[0, b + 1.225], [w - .05, b + 1.225], [w, b + 1.255],
    [w - .034, b + h - .022], [.38, b + h], [0, b + h + .008]]];
  mHull(m, [roof(.25, .555, 1.285), roof(.086, .589, 1.312), roof(-.69, .596, 1.317),
    roof(-.975, .558, 1.283)], paint, 8);
  // grille
  mBox(m, 2.025, 0, b + .625, .025, .302, .146, .023, blk, 1);
  for (let k = -3; k <= 3; k++) mBox(m, 2.055, k * .074, b + .634, .012, .014, .102, .008, COL_IRON, 3);
  // Mount the teeth in each bumper section's own frame, swept ends included.
  const tooth = (x, y, z) => {
    mCyl(m, [x - .018, y, z], [x + .016, y, z], .053, .049, 10, dk, 3);
    mCyl(m, [x + .012, y, z], [x + .147, y, z], .045, .004, 10, steel, 3, 2);
  };
  for (const dir of [-1, 1]) {
    const x = dir > 0 ? 2.095 : -2.028;
    mBox(m, x, 0, b + .36, .078, .5, .091, .037, COL_DARK, 3);
    if (dir > 0 && V > 0) for (const y of [-.21, 0, .21]) tooth(x + .078, y, b + .36);
    for (const s of [-1, 1]) {
      mAt(m, x - dir * .072, s * .622, b + .379, 2, dir * s * .38);
      mBox(m, 0, 0, 0, .084, .21, .075, .032, graphite, 1);
      mBox(m, dir * .083, 0, 0, .007, .112, .02, .006, gold, 1);
      if (dir > 0 && V > 0) tooth(.084, 0, 0);
      mAt(m);
    }
  }
  mBox(m, 0, 0, b + 0.34, 1.86, 0.6, 0.03, 0.01, blk, 1); // belly
  // Vented bonnet scoop
  const scoop = (x, w, h) => [x, [[0, b + .823], [w, b + .835], [w * .9, b + h - .026], [w * .72, b + h], [0, b + h + .01]]];
  mHull(m, [scoop(1.81, .295, .858), scoop(1.39, .326, .942), scoop(1.28, .335, .987),
    scoop(.947, .304, 1.014), scoop(.756, .269, .94)], graphite, 1);
  for (let j = 0; j < 3; j++) mBox(m, 1.006 + j * .112, 0, b + 1.021 - j * .009, .028, .218, .013, .008, COL_IRON, 3);
  // roof rack bars and lamps
  mBox(m, .11, 0, b + 1.352, .056, .535, .063, .028, graphite, 1);
  for (let k = 0; k < 4; k++) mLamp(m, .179, (k - 1.5) * .242, b + 1.371, .079, k === 0 || k === 3 ? COL_AMBER : COL_LAMP);
  if (V > 0) { // armour
    // Follow the crown of the bonnet with both stripes.
    for (const s of [-1, 1]) for (const [y, w, col] of [[.395, .044, bone], [.47, .018, gold]]) {
      const mark = (i, offset) => {
        const [x, profile] = tub[i], [width, edge] = profile[7];
        return [x, s * offset, mix(profile[8][1], edge, offset / width)];
      };
      for (let i = 1; i < 4; i++) mPane(m, [mark(i, y - w), mark(i, y + w), mark(i + 1, y + w), mark(i + 1, y - w)], [0, 0, 1], col, 1);
    }
    // bull bar, winch, skid plate, bumper teeth
    for (const s of [-1, 1]) { mCyl(m, [2.12, s * 0.3, b + 0.4], [2.15, s * 0.3, b + 0.82], 0.028, 0.028, 8, dk, 3); mCyl(m, [2.15, s * 0.3, b + 0.82], [2.08, s * 0.66, b + 0.6], 0.024, 0.024, 8, dk, 3); mCyl(m, [2.08, s * 0.66, b + 0.6], [2.1, s * 0.66, b + 0.4], 0.024, 0.024, 8, dk, 3); }
    mCyl(m, [2.15, -0.3, b + 0.82], [2.15, 0.3, b + 0.82], 0.028, 0.028, 8, dk, 3); mCyl(m, [2.135, -0.3, b + 0.6], [2.135, 0.3, b + 0.6], 0.02, 0.02, 8, dk, 3);
    mCyl(m, [2.11, -0.13, b + 0.47], [2.11, 0.13, b + 0.47], 0.05, 0.05, 14, COL_STEEL, 3); for (const e of [-1, 1]) mBox(m, 2.11, e * 0.15, b + 0.47, 0.06, 0.025, 0.06, 0.01, dk, 3);
    mAt(m, 1.96, 0, b + 0.2, 1, -0.5); mBox(m, 0, 0, 0, 0.16, 0.4, 0.01, 0.006, steel, 3); mAt(m);
  }
  if (V > 1) { // weapons
    for (const y of [-0.27, 0, 0.27]) mCyl(m, [0.2, y, b + 1.33], [-0.9, y, b + 1.33], 0.014, 0.014, 6, blk, 1); // rack floor
    // mine rack and chute
    mBox(m, -1.68, 0, b + 0.99, 0.18, 0.42, 0.04, 0.01, arm, 3); for (const y of [-0.27, 0, 0.27]) { mCyl(m, [-1.68, y, b + 1.03], [-1.68, y, b + 1.09], 0.11, 0.11, 16, dk, 3); mCyl(m, [-1.68, y, b + 1.09], [-1.68, y, b + 1.105], 0.04, 0.03, 10, red, 1, 2); }
    mAt(m, -1.9, 0, b + 0.93, 1, 0.6); mBox(m, 0, 0, 0, 0.12, 0.16, 0.008, 0.004, arm, 3); mAt(m);
  }
  if (V > 2) { // rear wing
    for (const s of [-1, 1]) {
      bar([-1.66, s * .49, b + .92], [-1.81, s * .49, b + 1.19], .028, dk, 3);
      mAt(m, -1.81, s * .767, b + 1.212, 1, .17);
      mBox(m, 0, 0, 0, .144, .018, .062, .015, graphite, 1);
      mBox(m, -.01, s * .018, 0, .085, .003, .012, .002, gold, 1);
      mAt(m);
    }
    mAt(m, -1.81, 0, b + 1.2, 1, .17);
    mBox(m, 0, 0, 0, .123, .76, .024, .021, paint, 8);
    mBox(m, -.115, 0, .019, .012, .756, .016, .008, graphite, 1);
    mAt(m);
  }
  // drivetrain: sump, gearbox, transfer box, prop shafts, differentials, half shafts
  { const iron = COL_IRON, joint = (p, q, r) => { const l = hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l, (q[2] - p[2]) / l]; mCyl(m, p, q, r, r, 10, steel, 3, 0);
      for (const [a, e] of [[p, 1], [q, -1]]) { mCyl(m, a, [a[0] + u[0] * 0.07 * e, a[1] + u[1] * 0.07 * e, a[2] + u[2] * 0.07 * e], r * 1.9, r * 1.2, 10, COL_DARK, 3, 3); } }; // shaft with end joints
    mBox(m, 0.95, 0, b + 0.25, 0.3, 0.2, 0.09, 0.03, iron, 3); for (let k = 0; k < 5; k++) mBox(m, 0.72 + k * 0.115, 0, b + 0.165, 0.012, 0.17, 0.012, 0.004, COL_DARK, 3); mCyl(m, [0.95, 0, b + 0.165], [0.95, 0, b + 0.14], 0.03, 0.03, 8, steel, 3, 2); // sump
    mCyl(m, [0.66, 0, b + 0.27], [0.3, 0, b + 0.25], 0.15, 0.1, 14, iron, 3, 3); // gearbox
    mBox(m, 0.14, 0.04, b + 0.22, 0.17, 0.15, 0.1, 0.03, iron, 3); for (const y of [-0.07, 0.15]) mCyl(m, [0.14, y, b + 0.3], [0.14, y, b + 0.2], 0.014, 0.014, 6, steel, 3, 0); // transfer box
    for (const wx of [d.wx[0], d.wx[2]]) { const f = sign(wx);
      mCyl(m, [wx, -0.15, b], [wx, 0.15, b], 0.12, 0.12, 16, iron, 3, 3); mCyl(m, [wx, 0, b], [wx - f * 0.17, 0, b + 0.01], 0.15, 0.07, 16, iron, 3, 2); mCyl(m, [wx, 0, b], [wx + f * 0.1, 0, b], 0.15, 0.12, 16, COL_DARK, 3, 2); // differential
      for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; mCyl(m, [wx + f * 0.085, cos(a) * 0.12, b + sin(a) * 0.12], [wx + f * 0.105, cos(a) * 0.12, b + sin(a) * 0.12], 0.012, 0.012, 6, steel, 3, 2); }
      for (const y of [-0.13, 0.13]) mBox(m, wx, y, b + 0.2, 0.05, 0.03, 0.12, 0.01, COL_DARK, 3); // hangers
      joint([0.14 + f * 0.17, 0.04, b + 0.2], [wx - f * 0.17, 0, b + 0.01], 0.032);
      for (const s of [-1, 1]) { const yo = abs(d.wy[0]) - d.tyreW; joint([wx, s * 0.15, b], [wx, s * (yo - 0.04), b], 0.034);
        for (const [y0, y1] of [[0.22, 0.3], [yo - 0.2, yo - 0.12]]) for (let k = 0; k < 3; k++) mCyl(m, [wx, s * (y0 + k * 0.027), b], [wx, s * (y0 + k * 0.027 + 0.027), b], 0.062 - k * 0.006, 0.05 - k * 0.006, 10, [0.02, 0.02, 0.022], 1, 0); } } } // boots
  // suspension mounts: hangers, pivots, cross tubes, spring cups, knuckles
  for (let w = 0; w < 4; w++) { const wx = d.wx[w], s = sign(d.wy[w]), yo = abs(d.wy[w]) - d.tyreW;
    mBox(m, wx, s * 0.42, b + 0.125, 0.27, 0.05, 0.075, 0.014, COL_DARK, 3);
    for (const e of [-0.208, 0.208]) mCyl(m, [wx + e, s * 0.36, b + 0.1], [wx + e, s * 0.48, b + 0.1], 0.04, 0.04, 10, COL_STEEL, 3);
    mCyl(m, [wx, s * 0.44, b + 0.37], [wx, s * 0.44, b + 0.29], 0.075, 0.062, 12, COL_DARK, 3, 2);
    mBox(m, wx, s * (yo - 0.01), b + 0.03, 0.11, 0.05, 0.075, 0.016, COL_IRON, 3); }
  for (const wx of [d.wx[0], d.wx[2]]) for (const e of [-0.208, 0.208]) mCyl(m, [wx + e, -0.42, b + 0.1], [wx + e, 0.42, b + 0.1], 0.026, 0.026, 8, COL_IRON, 3, 0);
  mArms(m, d, axZ, 0.42);
  return scaleCarMesh(m, d.modelScale, -d.restZ);
}
// Flat pane lifted off a panel
function mPane(m, P, hint, col = [0, 0, 0], mt = 2, off = 0.005) {
  const a = P[0], q = P[1], c = P[2]; let nx = (q[1] - a[1]) * (c[2] - a[2]) - (q[2] - a[2]) * (c[1] - a[1]), ny = (q[2] - a[2]) * (c[0] - a[0]) - (q[0] - a[0]) * (c[2] - a[2]), nz = (q[0] - a[0]) * (c[1] - a[1]) - (q[1] - a[1]) * (c[0] - a[0]);
  const l = hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; if (nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) { nx = -nx; ny = -ny; nz = -nz; }
  const v = P.map((p) => mVert(m, p[0] + nx * off, p[1] + ny * off, p[2] + nz * off, nx, ny, nz, col, mt)); mTri(m, v[0], v[1], v[2]); if (v.length > 3) mTri(m, v[0], v[2], v[3]);
}
// Flat outline P given thickness t, up picks the normal side
function mBlade(m, P, up, t, c, mat) {
  const a = P[0], q = P[1], e = P[2]; let nx = (q[1] - a[1]) * (e[2] - a[2]) - (q[2] - a[2]) * (e[1] - a[1]), ny = (q[2] - a[2]) * (e[0] - a[0]) - (q[0] - a[0]) * (e[2] - a[2]), nz = (q[0] - a[0]) * (e[1] - a[1]) - (q[1] - a[1]) * (e[0] - a[0]);
  const l = hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; if (nx * up[0] + ny * up[1] + nz * up[2] < 0) { nx = -nx; ny = -ny; nz = -nz; }
  const n = P.length, cen = [0, 1, 2].map((k) => P.reduce((s, p) => s + p[k], 0) / n);
  for (const sd of [-1, 1]) { const v = P.map((p) => mVert(m, p[0] + nx * t * sd, p[1] + ny * t * sd, p[2] + nz * t * sd, nx * sd, ny * sd, nz * sd, c, mat)); for (let k = 1; k + 1 < n; k++) mTri(m, v[0], v[k], v[k + 1]); }
  for (let k = 0; k < n; k++) { const p = P[k], r = P[(k + 1) % n], ex = r[0] - p[0], ey = r[1] - p[1], ez = r[2] - p[2]; let ox = ey * nz - ez * ny, oy = ez * nx - ex * nz, oz = ex * ny - ey * nx; const ol = hypot(ox, oy, oz) || 1; ox /= ol; oy /= ol; oz /= ol;
    if (ox * ((p[0] + r[0]) / 2 - cen[0]) + oy * ((p[1] + r[1]) / 2 - cen[1]) + oz * ((p[2] + r[2]) / 2 - cen[2]) < 0) { ox = -ox; oy = -oy; oz = -oz; }
    const v = [[p, -1], [p, 1], [r, 1], [r, -1]].map(([w, sd]) => mVert(m, w[0] + nx * t * sd, w[1] + ny * t * sd, w[2] + nz * t * sd, ox, oy, oz, c, mat)); mQuad(m, v[0], v[1], v[2], v[3]); }
}
// ---- winged racer body
function kiteMesh(d) {
  const m = mNew(), paint = [1, 1, 1], axZ = d.wz - (d.restZ + d.wz - d.wheelR), jet = [0.8, 0.1, 0.55], blk = [0.012, 0.012, 0.014], dark = [0.03, 0.03, 0.035], ice = [.16, .81, 1], pearl = [.78, .87, .94];
  // stations: x, deck height, painted half width
  const S = [[2.1, 0.61, 0.44], [1.98, 0.62, 0.6], [1.82, 0.635, 0.6], [1.7, 0.65, 0.34], [1.25, 0.7, 0.36], [0.5, 0.78, 0.56], [-0.3, 0.87, 0.86], [-0.9, 0.93, 0.93], [-1.8, 0.95, 0.93]];
  // deck with rounded edge and rear side wings
  { const D = [[2.17, 0.61, 0.345], ...S.slice(0, 7).map(([x, zd, we]) => [x + (x > 1.95 ? 0.03 : 0), zd, we]), [-0.62, 0.902, 0.9], [-0.85, 0.925, 1.06], [-1.5, 0.943, 1.1], [-1.8, 0.95, 0.93, 1], [-1.83, 0.95, 0.93, 1], ...[25, 50, 70, 85].map((a) => [-1.83 - 0.0425 * sin(a * D2R), 0.95, 0.93, cos(a * D2R)])], R0 = 0.0425;
    mHull(m, D.map(([x, zd, we, q = 1]) => { const r = R0 * q, yc = we + 0.055 - R0, zc = zd - 0.0125, o = [[0, zc - r], [yc, zc - r]]; for (let k = 1; k < 8; k++) { const t = (k / 8 - 0.5) * PI; o.push([yc + cos(t) * r, zc + sin(t) * r]); } o.push([yc, zc + r], [0, zc + r]); return [x, o]; }), paint, 8); }
  { // lower hull under the deck
    // stations: x, deck height, half width, belly height
    const F = [[1.84, 0.633, 0.56, 0.39], [1.7, 0.65, 0.34, 0.39], [1.6, 0.663, 0.345, 0.39], [1.25, 0.7, 0.36, 0.37], [0.5, 0.78, 0.56, 0.35], [-0.3, 0.87, 0.86, 0.35], [-0.9, 0.93, 0.93, 0.37], [-1.42, 0.941, 0.93, 0.41], [-1.68, 0.947, 0.93, 0.41]], NL = 10, XF = 1.6, DF = 0.24, XS = -1.42, DS = 0.26;
    const fp = (u, t, sd) => { const i = min(F.length - 2, floor(u)), f = u - i, g = (k) => mix(F[i][k], F[i + 1][k], f), x = g(0), zt = g(1) - 0.05, wb = min(0.4, g(2) + 0.03), ye = max(g(2) - 0.18, wb);
      const zk = mix(g(3), zt, min(1, max(0, (x - XF) / DF, (XS - x) / DS)) ** (1 / 2.6)), rc = min(0.1, (zt - zk) * 0.45), zc = zk + 0.03 * min(1, (zt - zk) / 0.2); // keel, chine radius, chine height
      if (t < 1) { const y = t * (wb - rc); return [x, sd * y, mix(zk, zc, t * t)]; }
      if (t < 2) { const an = (t - 1) * PI / 2; return [x, sd * (wb - rc + sin(an) * rc), zc + rc - cos(an) * rc]; }
      const q = t - 2; return [x, sd * (wb + (ye - wb) * q ** 3), mix(zc + rc, zt, q)]; };
    const NU = (F.length - 1) * NL, skin = (t0, t1, n, c, mat) => { for (const sd of [-1, 1]) { const G = [];
      for (let i = 0; i <= NU; i++) { const u = i / NL, row = []; for (let j = 0; j <= n; j++) { const t = mix(t0, t1, j / n), p = fp(u, t, sd), e = 0.02, a = fp(min(F.length - 1, u + e), t, sd), b = fp(max(0, u - e), t, sd), c2 = fp(u, min(3, t + e), sd), f = fp(u, max(0, t - e), sd);
          const ax = a[0] - b[0], ay = a[1] - b[1], az = a[2] - b[2], bx = c2[0] - f[0], by = c2[1] - f[1], bz = c2[2] - f[2]; let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = hypot(nx, ny, nz) || 1; if (ny * sd < 0 || (abs(ny) < 1e-6 && nz > 0)) { nx = -nx; ny = -ny; nz = -nz; }
          row.push(mVert(m, p[0], p[1], p[2], nx / l, ny / l, nz / l, c, mat)); } G.push(row); }
      for (let i = 0; i < NU; i++) for (let j = 0; j < n; j++) mQuad(m, G[i][j], G[i + 1][j], G[i + 1][j + 1], G[i][j + 1]); } };
    skin(0, 1.5, 9, dark, 1); skin(1.5, 3, 14, paint, 8);
    for (const sd of [-1, 1]) { // belly skids and stern fins
      const K = [[0.9, 0.376], [0.5, 0.365], [-0.3, 0.365], [-0.9, 0.385], [-1.3, 0.415]]; for (let k = 0; k + 1 < K.length; k++) mCyl(m, [K[k][0], sd * 0.22, K[k][1]], [K[k + 1][0], sd * 0.22, K[k + 1][1]], 0.022, 0.022, 8, COL_STEEL, 3, k === 0 ? 1 : k === K.length - 2 ? 2 : 0);
      for (const y of [0.11, 0.3]) mBlade(m, [[-1.36, sd * y, 0.4], [-1.74, sd * y, 0.8], [-1.74, sd * y, 0.89], [-1.36, sd * y, 0.89]], [0, 1, 0], 0.012, COL_DARK, 3); }
  }
  { // upper body on the deck
    // stations: x, deck height, ridge height, body half width, ridge half width
    const B = [[2.1, 0.61, 0.03, 0.44, 0.05], [1.98, 0.62, 0.05, 0.6, 0.06], [1.82, 0.635, 0.07, 0.6, 0.07], [1.7, 0.65, 0.09, 0.34, 0.08], [1.25, 0.7, 0.13, 0.36, 0.1], [0.5, 0.78, 0.2, 0.56, 0.12], [-0.3, 0.87, 0.5, 0.86, 0.16], [-0.9, 0.93, 0.6, 0.93, 0.15], [-1.8, 0.95, 0.62, 0.93, 0.14]];
    const cr = (a, b, c, e, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - e) * t * t + (3 * b - a - 3 * c + e) * t * t * t);
    const at = (u) => { const i = min(B.length - 2, floor(u)), t = u - i, g = (k) => B[max(0, min(B.length - 1, k))]; return [0, 1, 2, 3, 4].map((k) => cr(g(i - 1)[k], g(i)[k], g(i + 1)[k], g(i + 2)[k], t)); };
    const NV = 24, pt = (u, v) => { const [x, zd, h, we, wt] = at(u), sg = v < 0 ? -1 : 1, P = [[we + 0.2, 0], [we, 0], [0.62 * we, 0.1 * h], [max(0.34 * we, wt + 0.04), 0.45 * h], [wt, 0.88 * h], [0, h], [-wt, 0.88 * h]];
      const w = (1 - abs(v)) * 4, i = min(3, floor(w)), t = w - i; return [x, sg * max(0, cr(P[i][0], P[i + 1][0], P[i + 2][0], P[i + 3][0], t)), zd + 0.03 + max(0, cr(P[i][1], P[i + 1][1], P[i + 2][1], P[i + 3][1], t))]; };
    const NU = (B.length - 1) * 5, G = [];
    for (let i = 0; i <= NU; i++) { const u = i / 5, row = []; for (let j = -NV; j <= NV; j++) { const v = j / NV, p = pt(u, v), e = 0.01, a = pt(min(B.length - 1, u + e), v), b = pt(max(0, u - e), v), c = pt(u, min(1, v + e)), f = pt(u, max(-1, v - e));
        const ax = a[0] - b[0], ay = a[1] - b[1], az = a[2] - b[2], bx = c[0] - f[0], by = c[1] - f[1], bz = c[2] - f[2]; let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = hypot(nx, ny, nz) || 1; if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
        row.push(mVert(m, p[0], p[1], p[2], nx / l, ny / l, nz / l, paint, 8)); } G.push(row); }
    for (let i = 0; i < NU; i++) for (let j = 0; j < 2 * NV; j++) mQuad(m, G[i][j], G[i + 1][j], G[i + 1][j + 1], G[i][j + 1]);
    // Flashes on the station grid of the painted skin.
    for (const s of [-1, 1]) {
      const streak = (start, end, v0, v1, colour) => {
        let prev;
        for (let i = start; i <= end; i++) {
          const t = (i - start) / (end - start);
          const edge = mix(v0, v1, t), width = .072 * sin(PI * t) + .008;
          const row = [edge - width, edge + width].map(v => {
            const [x, y, z] = pt(i / 5, s * v);
            const n = G[i][NV + s * round(v * NV)] * MV;
            return mVert(m, x, y, z + .006, m.v[n + 3], m.v[n + 4], m.v[n + 5], colour, 1);
          });
          if (prev) mQuad(m, prev[0], row[0], row[1], prev[1]);
          prev = row;
        }
      };
      streak(14, 33, .38, .814, pearl);
      streak(19, 32, .72, .94, dark);
    }
    for (const [u, sx] of [[0, 1], [B.length - 1, -1]]) { const ce = mVert(m, at(u)[0], 0, at(u)[1] + 0.04, sx, 0, 0, paint, 8), v = []; for (let j = -NV; j <= NV; j++) { const p = pt(u, j / NV); v.push(mVert(m, p[0], p[1], p[2], sx, 0, 0, paint, 8)); } for (let j = 0; j < 2 * NV; j++) mTri(m, ce, v[j], v[j + 1]); } // end caps
  }
  // Swept nose, dark lower splitter and recessed light strips.
  mLoft(m, [[1.63, .28, .45, .66, 3], [1.86, .51, .47, .63, 4],
    [2.05, .49, .49, .628, 4], [2.19, .29, .51, .603, 3], [2.3, .07, .54, .58, 2]], 24, dark, 1);
  mLoft(m, [[1.45, .09, .69, .77, 2], [1.88, .18, .58, .731, 3],
    [2.14, .16, .56, .659, 3], [2.297, .069, .55, .587, 2]], 20, paint, 8);
  for (const s of [-1, 1]) {
    mAt(m, 2.101, s * .494, .592, 2, s * .565);
    mBox(m, 0, 0, 0, .047, .151, .048, .021, blk, 1);
    mBox(m, .046, 0, 0, .012, .134, .019, .01, [.65, .9, 1], 4);
    mAt(m);
    // Fuselage side intakes, running back to the wing tips.
    mAt(m, 0, s * .752, 0);
    mLoft(m, [[-.55, .166, .9, 1.125, 3], [-.72, .216, .886, 1.181, 3],
      [-1.12, .262, .92, 1.162, 3], [-1.55, .22, .903, 1.097, 4], [-1.835, .157, .905, 1.021, 4]], 24, paint, 8);
    mLoft(m, [[-.557, .151, .922, 1.113, 3], [-.528, .143, .926, 1.109, 3]], 20, COL_IRON, 3);
    mLoft(m, [[-.532, .129, .936, 1.095, 3], [-.521, .124, .94, 1.091, 3]], 20, blk, 1);
    for (const y of [-.072, 0, .072]) mBox(m, -.52, y, 1.017, .009, .008, .069, .005, COL_DARK, 3);
    for (let k = 0; k < 4; k++) {
      mAt(m, -.87 - k * .129, s * .81, 1.177 - k * .01, 2, -.34 * s);
      mBox(m, 0, 0, 0, .036, .107, .016, .012, dark, 1);
    }
    mAt(m);
    // Downturned side skirts between the axles.
    mAt(m, 0, s * .553, 0, 2, -.405 * s);
    mLoft(m, [[-.742, .117, .347, .93, 3], [-.527, .2, .287, .9, 3],
      [-.11, .185, .245, .802, 3], [.36, .14, .306, .746, 3], [.596, .076, .5, .719, 3]], 20, paint, 8);
    mBlade(m, [[-.694, s * .148, .385], [-.506, s * .256, .302], [.13, s * .221, .307],
      [.407, s * .124, .375], [.26, 0, .364], [-.6, 0, .364]], [0, 0, 1], .026, dark, 1);
    mAt(m);
  }
  { // chassis: cross members, rails, spring towers, side pipes, sump, shafts, front axle
    const zr = axZ + 0.1;
    for (const x of [1.46, 1.04, 0.3, -0.5, -0.94, -1.36]) mBox(m, x, 0, zr, 0.03, 0.32, 0.03, 0.008, COL_IRON, 3);
    for (const sd of [-1, 1]) { mBox(m, 0.075, sd * 0.32, zr, 1.495, 0.035, 0.045, 0.01, COL_IRON, 3);
      mBox(m, d.wx[0], sd * 0.35, (zr + 0.67) / 2, 0.06, 0.035, (0.67 - zr) / 2 + 0.02, 0.01, COL_IRON, 3); mBox(m, d.wx[2], sd * 0.35, (zr + 0.89) / 2, 0.06, 0.035, (0.89 - zr) / 2 + 0.02, 0.01, COL_IRON, 3);
      mCyl(m, [0.7, sd * 0.34, 0.6], [-1.7, sd * 0.34, 0.76], 0.035, 0.035, 10, COL_STEEL, 3); mCyl(m, [-1.7, sd * 0.34, 0.76], [-1.8, sd * 0.34, 0.767], 0.045, 0.045, 10, COL_DARK, 3);
      for (const x of [0.2, -0.6, -1.4]) mBox(m, x, sd * 0.3, 0.6 + (0.7 - x) / 2.4 * 0.16, 0.02, 0.05, 0.045, 0.006, COL_IRON, 3); } // pipe clips
    mBox(m, -0.45, 0, 0.33, 0.3, 0.17, 0.035, 0.012, COL_STEEL, 3); for (let k = 0; k < 6; k++) mBox(m, -0.7 + k * 0.1, 0, 0.292, 0.012, 0.15, 0.012, 0.003, COL_IRON, 3);
    mCyl(m, [-0.75, 0, 0.34], [d.wx[2] + 0.1, 0, axZ], 0.04, 0.04, 10, COL_IRON, 3); mCyl(m, [-0.15, 0, 0.33], [d.wx[0] - 0.1, 0, axZ + 0.02], 0.03, 0.03, 10, COL_IRON, 3);
    { const x = d.wx[0]; mCyl(m, [x - 0.1, 0, axZ + 0.02], [x + 0.1, 0, axZ + 0.02], 0.1, 0.1, 16, COL_IRON, 3); mCyl(m, [x, -(abs(d.wy[0]) - d.tyreW + 0.04), axZ], [x, abs(d.wy[0]) - d.tyreW + 0.04, axZ], 0.028, 0.028, 10, COL_IRON, 3); }
  }
  { // rear axle tube, housing, cover
    const x = d.wx[2]; mCyl(m, [x, -(abs(d.wy[2]) - d.tyreW + 0.04), axZ], [x, abs(d.wy[2]) - d.tyreW + 0.04, axZ], 0.04, 0.04, 12, COL_IRON, 3);
    mCyl(m, [x + 0.1, 0, axZ], [x - 0.1, 0, axZ], 0.13, 0.13, 18, COL_IRON, 3); mCyl(m, [x - 0.1, 0, axZ], [x - 0.13, 0, axZ], 0.1, 0.085, 16, COL_STEEL, 3); mBox(m, x - 0.135, 0, axZ, 0.006, 0.012, 0.05, 0.003, COL_DARK, 3);
    mBox(m, x, 0, axZ + 0.115, 0.07, 0.08, 0.03, 0.01, dark, 1); }
  // A continuous tinted bubble seated in a narrow metal surround.
  const glass = [[-.93, .12, 1.29, 1.55, 2], [-.68, .285, 1.13, 1.589, 2.1],
    [-.38, .335, 1.022, 1.565, 2.2], [-.058, .31, .931, 1.433, 2.2],
    [.319, .235, .852, 1.188, 2], [.627, .132, .828, .974, 2], [.762, .036, .802, .932, 2]];
  mLoft(m, glass.map(([x, w, lo, hi, e]) => [x, w + .019, lo - .012, (lo + hi) / 2 + .056, e]), 32, COL_IRON, 3);
  mLoft(m, glass, 40, [.025, .055, .085], 2);
  mLoft(m, [[-1.6, .087, 1.478, 1.591, 2], [-1.139, .219, 1.392, 1.685, 2.8],
    [-.922, .228, 1.38, 1.695, 3], [-.773, .189, 1.42, 1.659, 3]], 24, paint, 8);
  mBox(m, -.774, 0, 1.612, .009, .134, .035, .009, blk, 1);
  for (const y of [-.083, 0, .083]) mBox(m, -.762, y, 1.617, .006, .03, .009, .005, ice, 1);
  // Raked stabilizer with a contrasting leading edge and squadron flashes.
  const fin = (points, width, c, mat) => mBlade(m, points.map(([x, z]) => [x, 0, z]), [0, 1, 0], width, c, mat);
  fin([[-.975, 1.536], [-1.79, 1.48], [-1.98, 2.062], [-1.938, 2.1], [-1.711, 2.073]], .036, paint, 8);
  fin([[-1.161, 1.668], [-1.241, 1.658], [-1.779, 2.061], [-1.706, 2.07]], .039, dark, 1);
  fin([[-1.354, 1.635], [-1.558, 1.635], [-1.913, 1.981], [-1.815, 1.981]], .041, pearl, 1);
  fin([[-1.618, 1.635], [-1.706, 1.635], [-1.876, 1.846], [-1.835, 1.846]], .041, ice, 1);
  // tail panel and three jets
  { const X = -1.806, half = [[0, 1.0], [0.46, 1.06], [0.27, 1.21], [0.11, 1.46], [0, 1.51]]; for (const sd of [-1, 1]) { const ce = mVert(m, X, 0, 1.15, -1, 0, 0, dark, 1), v = half.map(([y, z]) => mVert(m, X, sd * y, z, -1, 0, 0, dark, 1)); for (let k = 0; k + 1 < v.length; k++) mTri(m, ce, v[k], v[k + 1]); } }
  for (const [y, z] of [[0, 1.324], [-.165, 1.113], [.165, 1.113]]) {
    // Start at the recessed face, then inner cone, lip and outer shell.
    mAt(m, 0, y, z, 2, -PI / 2);
    mLathe(m, [[-1.921, 0], [-1.921, .075]], 28, jet, 11);
    mLathe(m, [[-1.921, .075], [-1.961, .096]], 28, blk, 1);
    mLathe(m, [[-1.961, .096], [-1.961, .119], [-1.941, .125]], 28, COL_STEEL, 3);
    mLathe(m, [[-1.941, .125], [-1.938, .121], [-1.871, .128], [-1.854, .127]], 28, COL_IRON, 3);
    mLathe(m, [[-1.854, .127], [-1.854, .137], [-1.823, .141], [-1.82, .133]], 28, COL_STEEL, 3);
    mLathe(m, [[-1.82, .133], [-1.741, .137]], 28, COL_DARK, 3);
    mAt(m);
    mFlame(m, [-1.925, y, z], [-3.7, y, z], .069, [1, .2, .75]);
  }
  for (const s of [-1, 1]) {
    // Split the wing skin at the paint boundaries, including the trailing face.
    const section = y => {
      const t = (y - .052) / .974;
      return [mix(-1.064, -1.694, t), mix(-1.519, -1.862, t), mix(-1.635, -1.933, t)]
        .map(x => [x, s * y, 1.469 + .103 * y]);
    };
    const [root, inner, outer, tip] = [.052, .772, .872, 1.026].map(section);
    for (const [a, b] of [[root, inner], [outer, tip]]) {
      mBlade(m, [a[0], a[1], b[1], b[0]], [0, 0, 1], .03, paint, 8);
      mBlade(m, [a[1], a[2], b[2], b[1]], [0, 0, 1], .03, dark, 1);
    }
    mBlade(m, [inner[0], inner[2], outer[2], outer[0]], [0, 0, 1], .03, pearl, 1);
    mBlade(m, [[-1.602, s * 1.022, 1.477], [-1.937, s * 1.022, 1.485],
      [-1.967, s * 1.022, 1.73], [-1.856, s * 1.022, 1.73]], [0, 1, 0], .019, dark, 1);
    mBox(m, -1.871, s * .694, .945, .024, .226, .048, .021, blk, 1);
    for (let k = 0; k < 3; k++) mBox(m, -1.895, s * (.549 + k * .145), .946, .009, .063, .021, .009, COL_RED, 6);
  }
  mArms(m, d, axZ, 0.32);
  return m;
}
// Flat-panelled hull through sections [x, [[y, z], ...]], half outline keel to roof, mirrored
function mHull(m, st, c, mat) {
  const R = st.map(([x, p]) => { const r = p.map(([y, z]) => [x, y, z]); for (let k = p.length - 2; k >= 1; k--) r.push([x, -p[k][0], p[k][1]]); return r; }), n = R[0].length;
  const mids = R.map((r) => r.reduce((a, q) => a + q[2], 0) / n);
  let area = 0; { const r = R[R.length >> 1]; for (let q = 0; q < n; q++) { const a = r[q], b = r[(q + 1) % n]; area += a[1] * b[2] - b[1] * a[2]; } } const turn = sign(area) || 1;
  for (let k = 0; k + 1 < R.length; k++) for (let q = 0; q < n; q++) {
    const A = R[k][q], B = R[k][(q + 1) % n], Cc = R[k + 1][(q + 1) % n], D = R[k + 1][q];
    const ux = Cc[0] - A[0], uy = Cc[1] - A[1], uz = Cc[2] - A[2], vx = D[0] - B[0], vy = D[1] - B[1], vz = D[2] - B[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = hypot(nx, ny, nz); if (l < 1e-9) continue; nx /= l; ny /= l; nz /= l;
    let ey = B[1] - A[1], ez = B[2] - A[2]; if (hypot(ey, ez) < 1e-6) { ey = Cc[1] - D[1]; ez = Cc[2] - D[2]; }
    const dt = (ny * ez - nz * ey) * turn; if (abs(dt) > 1e-6 ? dt < 0 : nx * (R[k][0][0] - R[k + 1][0][0]) < 0) { nx = -nx; ny = -ny; nz = -nz; } // face outward
    const id = [A, B, Cc, D].map((p) => mVert(m, p[0], p[1], p[2], nx, ny, nz, c, mat)); mQuad(m, id[0], id[1], id[2], id[3]);
  }
  for (const [k, sg] of [[0, 1], [R.length - 1, -1]]) { const s = sign(R[k][0][0] - R[k === 0 ? 1 : k - 1][0][0]) || sg, ce = mVert(m, R[k][0][0], 0, mids[k], s, 0, 0, c, mat), rim = R[k].map((p) => mVert(m, p[0], p[1], p[2], s, 0, 0, c, mat)); for (let q = 0; q < n; q++) mTri(m, ce, rim[q], rim[(q + 1) % n]); }
}
// ---- tracked car
// Side pod: stations [x, bottom outer y, top outer y, bottom, top]
function mHull2(m, st, s, g, c) {
  const R = st.map(([x, yb, yt, z0, z1]) => [[x, s * 0.7, g + z0], [x, s * yb, g + z0], [x, s * yt, g + (z0 + z1) / 2], [x, s * (yt - 0.04), g + z1], [x, s * 0.7, g + z1]]);
  const quad = (a, b, cc, d, mid) => { let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    if (nx * (a[0] - mid[0]) + ny * (a[1] - mid[1]) + nz * (a[2] - mid[2]) < 0) { nx = -nx; ny = -ny; nz = -nz; }
    mQuad(m, ...[a, b, cc, d].map((p) => mVert(m, p[0], p[1], p[2], nx, ny, nz, c, 8))); };
  const mid = [(st[0][0] + st[st.length - 1][0]) / 2, s * 0.74, g + (st[1][3] + st[1][4]) / 2];
  for (let k = 0; k + 1 < R.length; k++) for (let q = 0; q < 4; q++) quad(R[k][q], R[k][q + 1], R[k + 1][q + 1], R[k + 1][q], mid);
  for (const r of [R[0], R[R.length - 1]]) { quad(r[0], r[1], r[2], r[4], mid); quad(r[2], r[3], r[4], r[4], mid); }
}
let CRAWLER_VAR = 3; // tracked car body: 0 plain, 1 armoured cabin, 2 plus plates and bar, 3 heaviest
// Battle Tread rear shell, from the last hull section to the recessed lamp panel.
function crawlerRearHull(m, g, paint, [x, joint]) {
  const lerp = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
  const blend = (a, b, t) => a.map((p, i) => lerp(p, b[i], t));
  // Side outline [depth, height]. Keep the lower facets and the lip above the
  // lamps straight, with short fillets where they meet the curved recess.
  const profile = [[1.726, .339], [1.887, .413]];
  const arc = (control, end, steps) => {
    const start = profile.at(-1);
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      profile.push(lerp(lerp(start, control, t), lerp(control, end, t), t));
    }
  };
  const toe = [1.897, .50174], slope = [1.738, .6251];
  arc([1.897, .418], [1.897, .427], 3);
  profile.push([toe[0], toe[1] - .011]);
  arc(toe, lerp(toe, slope, .084), 3);
  const bevel = profile.length - 1;
  profile.push(slope);
  arc([1.704, .6601], [1.704, .699], 8);
  profile.push([1.704, .741]);
  const shoulder = [1.704, .87643], lip = [1.938, 1.005];
  arc(shoulder, lerp(shoulder, lip, .46), 14);
  profile.push(lip);
  const tip = profile.length - 1;
  arc([1.945, 1.01], [1.945, 1.013], 3);
  profile.push([1.945, 1.024], [1.945, 1.029]);

  // Blend the flat centre into the outline across each half of the rear panel.
  // Columns: half-width and profile weights at the top, lamps and bottom.
  const panel = [[0, 0, 0, 0], [.265, 0, 0, 0], [.321, 0, .1, 0], [.333, .01, .3, 0],
    [.34, .04, .44, 0], [.475, .96, 1, .25], [.482, .99, 1, .26], [.49, 1, 1, .27], [.595, 1, 1, .68]];
  // Outer return: inset, lamp rim, top bevel, lower setback.
  const rim = [[.061, 0, 0, 0], [.038, .003, .001, .003], [.026, .011, .003, .008],
    [.02, .014, .005, .015], [.014, .011, .009, .022], [.005, .004, .017, .035], [0, -.002, .028, .045]];
  const back = profile.map(([d, z]) => {
    const top = sstep(.747, 1.029, z), bottom = 1 - sstep(.339, .418, z), low = 1 - sstep(.51, .701, z);
    const width = .811 - .061 * bottom - .018 * (1 - sstep(.418, .7, z)) - .047 * clamp((z - .833) / .196, 0, 1) ** 3;
    const centre = z - .094 * clamp((z - .793) / .236, 0, 1);
    const row = panel.map(([y, cap, lamp, base]) =>
      [mix(1.747 + .012 * bottom, d, mix(mix(lamp, base, low), cap, top)), y, mix(centre, z, cap)]);
    for (const [inset, ridge, drop, cut] of rim)
      row.push([d + ridge * (1 - bottom) * (1 - top) - cut * low, width - inset, z - drop * top]);
    return row;
  });
  // Split the grid along the pressed edges so only the curved panels share normals.
  const skin = (rows, nx, ny, nz) => {
    for (const s of [-1, 1]) {
      const points = rows.map(row => row.map(([d, y, z]) => [-d, s * y, g + z]));
      mGrid(m, points, paint, 8, () => [nx, s * ny, nz], false);
    }
  };
  for (const [a, b] of [[0, 3], [3, 6], [6, 8], [8, 11], [11, 15]]) {
    const strip = back.map(row => row.slice(a, b + 1));
    for (const [lo, hi] of [[0, 1], [1, bevel], [bevel, tip], [tip, back.length - 1]])
      skin(strip.slice(lo, hi + 1), -1, 0, 0);
  }
  // The sides, deck and underside share the same four stations at the corners.
  const edge = back.map(row => row.at(-1));
  const side = profile.map(([, z], i) => {
    const p = i < 2 ? joint[i + 1] : z <= .741 ? lerp(joint[2], joint[3], (z - .413) / .328)
      : lerp(joint[3], joint[4], (z - .741) / .288);
    return [-x, ...p];
  });
  const mid = side.map(([, y, z], i) => [1.493, mix(y, edge[i][1], .46) + .017, mix(z, edge[i][2], .54)]);
  const outer = blend(mid, edge, .86);
  for (const row of [mid, outer]) profile.forEach(([, z], i) => {
    row[i][1] -= .011 * sstep(.68, .8, z) * (1 - sstep(.82, .93, z));
  });
  const wall = [side, mid, outer, edge];
  skin(wall.map(row => row.slice(0, 2)), 0, 1, 0);
  skin(wall.map(row => row.slice(1)), 0, 1, 0);
  const cover = (first, inner, end, i) => {
    inner[inner.length - 1] = mid.at(i);
    const last = blend(inner, end, .86);
    last[last.length - 1] = outer.at(i);
    return [first, inner, last, end];
  };
  const deck = back.at(-1);
  // The repeated width at the engine well follows both ends of its vertical lip.
  const start = [0, .27, .34, .36, .36, .48, .487, .495, .572, .634, .658, .675, .687, .697, .71, .72]
    .map((y, i) => {
      const [a, b] = i < 4 ? [joint[7], joint[6]] : [joint[5], joint[4]];
      return [-x, y, mix(a[1], b[1], (y - a[0]) / (b[0] - a[0]))];
    });
  const crown = [.964, .921, .915, .915, .924, 1.005, 1.008, 1.009, 1.014, 1.027, 1.031, 1.034, 1.035, 1.035, 1.035, 1.032]
    .map((z, i) => [1.493, mix(start[i][1], deck[i][1], .48), z]);
  const roof = cover(start, crown, deck, -1);
  for (const [a, b] of [[0, 3], [3, 6], [6, 15]]) skin(roof.map(row => row.slice(a, b + 1)), 0, 0, 1);
  const base = back[0].map((_, i) => [-x, ...lerp(joint[0], joint[1], i / (back[0].length - 1))]);
  skin(cover(base, blend(base, back[0], .57), back[0], 0), 0, 0, -1);
  // Seat the vents just above the recess, parallel to its upper slope.
  const [depth, z] = lerp(shoulder, lip, .416);
  return { x: -depth - .012, z, pitch: -atan2(lip[0] - shoulder[0], lip[1] - shoulder[1]) };
}
// Battle Tread rear assembly. Heights are relative to the road.
function crawlerTail(m, g, paint, dark, black, jet, vent) {
  const box = (x, y, z, a, b, h, bevel, c, mat = 3) => mBox(m, x, y, g + z, a, b, h, bevel, c, mat);
  const rod = (a, b, r, c = dark, mat = 3, n = 10) =>
    mCyl(m, [a[0], a[1], g + a[2]], [b[0], b[1], g + b[2]], r, r, n, c, mat);
  const bolt = (x, y, z, r = .011) => rod([x + .005, y, z], [x - .004, y, z], r, COL_IRON, 3, 6);
  // Roll an insert across the panel, then pitch it along the slope of the deck.
  const mount = (x, y, z, roll, pitch) => {
    const a = cos(pitch), b = sin(pitch), c = cos(roll), d = sin(roll);
    m.t = [x, y, g + z];
    m.r = [a, b * d, b * c, 0, c, -d, -b, a * d, a * c];
  };
  // Clipped corners on the casing and the hollow, stepped outlet.
  mAt(m, -.021, 0, -.017);
  const port = (x, w, h, b) => [x, [[0, -h], [w - b, -h], [w, b - h], [w, h - b], [w - b, h], [0, h]]
    .map(([y, z]) => [y, g + .825 + z])];
  mHull(m, [port(-1.41, .211, .147, .074), port(-1.56, .289, .192, .085),
    port(-1.939, .286, .183, .091), port(-1.976, .256, .149, .074)], dark, 19);
  const rim = (x, w, h, b) => {
    const [, p] = port(x, w, h, b);
    return p.slice(1, 5).concat(p.slice(1, 5).reverse().map(([y, z]) => [-y, z]));
  };
  let prev;
  for (const [x, w, h, b, c, mat] of [
    [-1.962, .255, .145, .074], [-2.006, .247, .139, .069, black, 1],
    [-2.04, .237, .128, .06, COL_IRON, 3], [-2.057, .216, .111, .049, COL_STEEL, 3],
    [-2.057, .181, .074, .036, [.65, .71, .76], 19], [-2.043, .172, .066, .032, COL_IRON, 3],
    [-1.983, .158, .058, .026, [.03, .27, .61], 20]
  ]) {
    const points = rim(x, w, h, b);
    if (prev) for (let k = 0; k < 8; k++) {
      const j = (k + 1) % 8, dy = points[j][0] - points[k][0], dz = points[j][1] - points[k][1];
      const dx = x - prev.x, nx = dy * (points[k][1] - prev.points[k][1]) - dz * (points[k][0] - prev.points[k][0]);
      const ny = dz * dx, nz = -dy * dx, len = hypot(nx, ny, nz);
      const vertex = (a, i) => mVert(m, a.x, ...a.points[i], -nx / len, -ny / len, -nz / len, c, mat);
      const next = { x, points };
      mQuad(m, vertex(prev, k), vertex(prev, j), vertex(next, j), vertex(next, k));
    }
    prev = { x, points };
  }
  // Radiant core fades to deep blue at the inner edge of the bevel.
  const centre = mVert(m, prev.x, 0, g + .799, -1, 0, 0, [.39, .96, 1], 20);
  const lip = prev.points.map(([y, z]) => mVert(m, prev.x, y, z, -1, 0, 0, [.014, .19, .43], 20));
  for (let k = 0; k < lip.length; k++) mTri(m, centre, lip[k], lip[(k + 1) % lip.length]);
  for (let k = -2; k <= 2; k++) {
    bolt(-2.057, k * .068, .917, .006);
    mFlame(m, [-2.04, k * .059, g + .825], [-2.75 + abs(k) * .083, k * .044, g + .825], .049, jet);
  }
  for (let k = 0; k < 10; k++) box(-1.88 + k * .028, 0, 1.013, .01, .152, .007, .004, black, 1);
  mAt(m);
  // Recessed centre step with a pair of swept end guards.
  mHull(m, [[-1.764, .548, .299, .527], [-1.972, .582, .315, .48], [-2.06, .496, .339, .456]]
    .map(([x, w, lo, hi]) => [x, [[0, lo], [w - .026, lo], [w, lo + .026], [w, hi - .019], [w - .019, hi], [0, hi]].map(([y,z]) => [y, g + z])]), dark, 19);
  box(-1.829, 0, .511, .035, .564, .095, .028, COL_IRON, 19);
  box(-2.06, 0, .397, .012, .218, .044, .009, black, 1);
  for (const s of [-1, 1]) {
    mAt(m, -2.068, s * .379, g + .422, 2, -s * .205);
    mBox(m, 0, 0, 0, .06, .171, .098, .031, dark, 19);
    mBox(m, -.056, 0, .014, .012, .133, .042, .011, black, 1);
    mBox(m, -.069, 0, .017, .006, .105, .011, .005, paint, 8);
    mAt(m);
    rod([-2.086, s * .389, .494], [-1.854, s * .256, .563], .022);
    for (const y of [.07, .165]) {
      mBlade(m, [[-2.035, s * y, g + .449], [-1.85, s * y, g + .462],
        [-1.85, s * y, g + .573]], [0, 1, 0], .012, COL_IRON, 19);
    }
    box(-2.074, s * .118, .361, .042, .022, .044, .012, jet, 23);
    // Twin swept brake lights and three slanted vents above each housing.
    const y = s * .557;
    box(-1.727, y, .747, .031, .181, .088, .026, [.079, .008, .009], 1);
    for (const z of [.717, .772]) {
      box(-1.759, y - s * .032, z, .011, .121, .016, .009, COL_RED, 21);
      mAt(m, -1.759, y + s * .117, g + z + .014, 0, s * .414);
      mBox(m, 0, 0, 0, .011, .04, .016, .009, COL_RED, 21);
      mAt(m);
    }
    for (const z of [.669, .825]) rod([-1.787, y - .154, z], [-1.787, y + .154, z], .007, black, 1);
    for (const offset of [-.103, .077]) {
      const t = y + s * offset;
      rod([-1.79, t, .647], [-1.79, t + s * .034, .854], .008, black, 1);
      for (const [w, z] of [[t, .647], [t + s * .034, .854]])
        rod([-1.79, w, z], [-1.704, w, z], .008, black, 1);
    }
    for (let k = -1; k <= 1; k++) {
      mount(vent.x + sin(vent.pitch) * k * .006, y + s * k * .071, vent.z + cos(vent.pitch) * k * .006, -s * .36, vent.pitch);
      mBox(m, 0, 0, 0, .009, .021, .034, .008, COL_IRON, 19);
      mBox(m, -.009, 0, 0, .004, .013, .025, .004, black, 1);
      mAt(m);
    }
    for (let k = 0; k < 8; k++) {
      mAt(m, -1.924 + .042 * k, s * .244, g + .949, 0, -s * .8);
      mBox(m, 0, 0, 0, .012, .055, .007, .005, COL_IRON, 3);
      mAt(m);
    }
    // Dark shoulder inserts and the two raised deck covers.
    mount(-1.493, s * .589, 1.007, s * .06, .039);
    mBox(m, 0, 0, 0, .331, .097, .019, .018, black, 1);
    for (let k = 0; k < 7; k++) mBox(m, .061 + k * .035, 0, .019, .009, .073, .004, .003, COL_IRON, 19);
    mAt(m);
    box(-1.293, s * .251, .982, .156, .091, .061, .024, paint, 8);
    rod([-1.322, s * .25, 1.04], [-1.322, s * .25, 1.047], .052, COL_IRON);
    rod([-1.322, s * .25, 1.047], [-1.322, s * .25, 1.05], .044, paint, 8);
    bolt(-1.799, s * .49, .562);
    bolt(-1.75012, s * .33, .745);
  }
}
function crawlerMesh(d) {
  const V = CRAWLER_VAR;
  const graphite = [.075, .085, .104], bronze = [.66, .32, .078];
  // Lower the hull and return rollers, keep the running gear on the road.
  const road = -d.restZ, drop = .10, g = road - drop;
  const m = mNew(), paint = [1, 1, 1], rub = [0.03, 0.03, 0.033], blk = [0.012, 0.012, 0.014], up = (st) => st.map(([x, p]) => [x, p.map(([y, z]) => [y, g + z])]);
  mLoft(m, [[-1.7, 0.4, g + 0.28, g + 0.5, 6], [0.2, 0.4, g + 0.24, g + 0.44, 6], [1.6, 0.3, g + 0.28, g + 0.4, 5]], 18, COL_DARK, 3);
  // body with engine well. Outline: keel, bottom edge, two chines, deck edge, well lip and foot, middle
  const W = 0.36, F = 0.6, jet = [0.25, 0.7, 1], sec = (x, yb, zb, y1, z1, y2, z2, yd, zd, zt, well) => [x, [[0, zb], [yb, zb], [y1, z1], [y2, z2], [yd, zd], [min(W, yd * 0.7), zt], well ? [W - 0.02, F] : [min(W, yd * 0.7), zt + 0.03], [0, well ? F : zt + 0.06]]];
  const rear = sec(-1.19, 0.52, 0.34, 0.82, 0.46, 0.85, 0.84, 0.72, 1.04, 0.92);
  mHull(m, up([sec(2.06, 0.2, 0.34, 0.28, 0.38, 0.28, 0.6, 0.26, 0.64, 0.65), sec(1.84, 0.44, 0.32, 0.6, 0.38, 0.62, 0.62, 0.56, 0.68, 0.7), sec(1.5, 0.5, 0.3, 0.7, 0.38, 0.71, 0.6, 0.63, 0.72, 0.74),
    sec(1.3, 0.34, 0.3, 0.7, 0.57, 0.74, 0.62, 0.65, 0.74, 0.76), sec(0.9, 0.34, 0.3, 0.73, 0.6, 0.76, 0.65, 0.67, 0.77, 0.79),
    sec(-0.16, 0.52, 0.3, 0.74, 0.42, 0.78, 0.72, 0.66, 0.9, 0.88), sec(-0.2, 0.52, 0.3, 0.74, 0.42, 0.78, 0.72, 0.66, 0.9, 0.88, 1), sec(-0.7, 0.52, 0.32, 0.8, 0.44, 0.84, 0.8, 0.72, 1.0, 0.92, 1),
    sec(-1.15, 0.52, 0.34, 0.82, 0.46, 0.85, 0.84, 0.72, 1.04, 0.92, 1), rear]), paint, 8);
  const vent = crawlerRearHull(m, g, paint, rear);
  // glass cabin and band
  if (!V) { const cs = [[1.05, 0.42, 0.82, 0.9], [0.8, 0.56, 0.82, 0.99], [0.45, 0.6, 0.8, 1.06], [0.12, 0.6, 0.84, 1.08], [-0.04, 0.57, 0.86, 1.02]]; // x, half width, rim height, top
    mLoft(m, cs.map(([x, w, r, t]) => [x, w, g + 2 * r - t, g + t, 3]), 30, [0, 0, 0], 10);
    const cr = (a, b, c, d, t) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t), rim = [];
    for (let k = 0; k + 1 < cs.length; k++) for (let q = 0; q < 4; q++) { const A = cs[max(k - 1, 0)], B = cs[k], Cc = cs[k + 1], D = cs[min(k + 2, cs.length - 1)]; rim.push([0, 1, 2].map((e) => cr(A[e], B[e], Cc[e], D[e], q / 4))); }
    rim.push(cs[cs.length - 1]);
    for (const s of [-1, 1]) for (let k = 0; k + 1 < rim.length; k++) mCyl(m, [rim[k][0], s * (rim[k][1] + 0.004), g + rim[k][2]], [rim[k + 1][0], s * (rim[k + 1][1] + 0.004), g + rim[k + 1][2]], 0.018, 0.018, 8, [0.8, 0.8, 0.8], 1, 3);
    mCyl(m, [1.05, -0.42, g + 0.82], [1.05, 0.42, g + 0.82], 0.018, 0.018, 8, [0.8, 0.8, 0.8], 1);
    mLoft(m, [[-0.1, 0.585, g + 0.66, g + 1.045, 3], [-0.02, 0.595, g + 0.66, g + 1.055, 3]], 30, [0.8, 0.8, 0.8], 1); } // band
  else {
    // visor, engine shell with lit slits, light lines
    const gl = (x, w, r, wt, t, z0) => [x, [[0, g + z0], [w, g + z0], [w, g + r], [wt, g + t], [0, g + t + 0.02]]];
    // Wraparound glass with a low roof and bronze inlays.
    const shell = (rows, colour, mat) => mLoft(m, rows.map(([x, w, lo, hi]) =>
      [x, w, g + lo, g + hi, 4]), 32, colour, mat);
    shell([[-.24, .542, .787, 1.077], [.09, .603, .766, 1.106], [.36, .63, .735, 1.074],
      [.7, .582, .726, 1.005], [1.01, .497, .755, .921], [1.22, .346, .76, .843]], [.02, .04, .065], 2);
    shell([[-.375, .44, .911, 1.086], [-.186, .571, .923, 1.135], [.1, .576, 1.053, 1.145],
      [.338, .508, 1.06, 1.105], [.443, .421, 1.037, 1.062]], graphite, 3);
    shell([[-.397, .41, 1.008, 1.093], [-.179, .539, 1.057, 1.163], [.093, .526, 1.124, 1.173],
      [.327, .457, 1.079, 1.13], [.421, .381, 1.051, 1.08]], paint, 8);
    for (const s of [-1, 1]) {
      mAt(m, .029, .333 * s, g + 1.164, 1, .037);
      mBox(m, 0, 0, 0, .185, .046, .016, .012, graphite, 3);
      mBox(m, .012, 0, .016, .139, .021, .004, .003, bronze, 1);
      mAt(m);
    }
    mHull(m, [gl(-0.1, 0.63, 0.9, 0.5, 1.07, 0.8), gl(-0.16, 0.63, 0.9, 0.5, 1.07, 0.8), gl(-0.7, 0.54, 0.95, 0.36, 1.07, 0.8), gl(-1.24, 0.42, 0.93, 0.26, 1.0, 0.8), gl(-1.3, 0.36, 0.9, 0.2, 0.94, 0.8)], paint, 8);
    mBox(m, -0.72, 0, g + 1.085, 0.5, 0.05, 0.012, 0.008, COL_DARK, 3); // spine
    for (const s of [-1, 1]) {
      const pts = [[1.2, 0.415, 0.8], [0.78, 0.615, 0.795], [0.5, 0.63, 0.814], [0.2, 0.645, 0.857], [-0.1, 0.635, 0.904], [-0.7, 0.555, 0.975], [-1.24, 0.435, 0.98]], line = (q) => { for (let k = 0; k + 1 < q.length; k++) mCyl(m, [q[k][0], s * q[k][1], g + q[k][2]], [q[k + 1][0], s * q[k + 1][1], g + q[k + 1][2]], 0.009, 0.009, 5, jet, 4); };
      for (let k = 0; k + 1 < pts.length; k++) mCyl(m, [pts[k][0], s * pts[k][1], g + pts[k][2]], [pts[k + 1][0], s * pts[k + 1][1], g + pts[k + 1][2]], 0.009, 0.009, 5, jet, 4); // light line at the visor foot
      for (let k = 0; k < 4; k++) { mAt(m, -0.36 - k * 0.2, s * (0.3 - k * 0.03), g + 1.062 - (k > 1 ? (k - 1) * 0.014 : -k * 0.006), 0, s * -0.42); mBox(m, 0, 0, 0, 0.06, 0.1, 0.006, 0.003, blk, 1); mBox(m, 0, 0, 0.004, 0.035, 0.08, 0.004, 0.002, jet, 4); mAt(m); } // lit slits
      line([[0.88, 0.761, 0.65], [0.6, 0.77, 0.64], [0.05, 0.778, 0.7]]); line([[1.8, 0.632, 0.62], [1.54, 0.702, 0.6]]); // flank light lines
      mAt(m, 1.955, s * 0.455, g + 0.415, 2, s * 0.574); mBox(m, 0.016, 0, 0, 0.004, 0.14, 0.008, 0.002, COL_AMBER, 4); mAt(m); // amber strip
    }
    mBox(m, 2.062, 0, g + 0.615, 0.004, 0.22, 0.007, 0.002, jet, 4);
    if (V > 1) {
      // side armour pods with intake and light line
      for (const s of [-1, 1]) {
        mHull2(m, [[0.55, 0.8, 0.8, 0.62, 0.66], [0.2, 0.8, 0.9, 0.56, 0.8], [-0.9, 0.86, 0.94, 0.56, 0.9], [-1.5, 0.86, 0.9, 0.62, 0.84]], s, g, paint);
        mAt(m, 0.34, s * 0.862, g + 0.7, 2, s * 0.25); mBox(m, 0, 0, 0, 0.1, 0.006, 0.05, 0.004, blk, 1); mAt(m);
        { const q = [[0.15, 0.902, 0.683], [-0.9, 0.94, 0.73], [-1.45, 0.905, 0.73]]; for (let k = 0; k < 2; k++) mCyl(m, [q[k][0], s * q[k][1], g + q[k][2]], [q[k + 1][0], s * q[k + 1][1], g + q[k + 1][2]], 0.009, 0.009, 5, jet, 4); }
      }
    }
    if (V > 2) {
      // Nose blades
      for (const s of [-1, 1]) {
        mAt(m, 1.62, s * 0.74, g + 0.56, 2, s * -0.5); mBox(m, 0, 0, 0, 0.14, 0.09, 0.012, 0.01, paint, 8); mAt(m);
      }
    }
  }
  // engine in its well and bar frame over it
  mBox(m, -0.66, 0, g + 0.71, 0.3, 0.14, 0.1, 0.02, COL_DARK, 3);
  for (const s of [-1, 1]) {
    mBox(m, -0.66, s * 0.19, g + 0.74, 0.28, 0.07, 0.055, 0.015, [0.75, 0.3, 0.05], 3);
    for (let k = 0; k < 3; k++) mCyl(m, [-0.86 + k * 0.2, s * 0.065, g + 0.8], [-0.86 + k * 0.2, s * 0.075, g + 0.875], 0.04, 0.05, 10, COL_STEEL, 3, 0);
    mCyl(m, [-0.5, s * 0.28, g + 0.71], [-1.0, s * 0.25, g + 0.73], 0.04, 0.04, 10, COL_STEEL, 3); mCyl(m, [-0.5, s * 0.28, g + 0.71], [-0.42, s * 0.16, g + 0.73], 0.04, 0.04, 10, COL_STEEL, 3);
    mCyl(m, [-0.2, s * W, g + 0.895], [-1.17, s * W, g + 0.935], 0.026, 0.026, 8, COL_DARK, 3);
    mCyl(m, [-0.2, s * W, g + 0.895], [-0.68, 0, g + 0.925], 0.022, 0.022, 8, COL_DARK, 3, 0); mCyl(m, [-1.17, s * W, g + 0.935], [-0.68, 0, g + 0.925], 0.022, 0.022, 8, COL_DARK, 3, 0);
  }
  mCyl(m, [-1.02, -0.24, g + 0.74], [-1.02, 0.24, g + 0.74], 0.1, 0.1, 16, COL_STEEL, 3); mBox(m, -0.3, 0, g + 0.69, 0.07, 0.22, 0.08, 0.015, blk, 1);
  for (const x of [-0.2, -0.68, -1.17]) mCyl(m, [x, -W, g + 0.895 - (x + 0.2) * 0.041], [x, W, g + 0.895 - (x + 0.2) * 0.041], 0.026, 0.026, 8, COL_DARK, 3);
  // Recessed cooling grille, ribbed splitter and flared bonnet scoops.
  mBox(m, 2.062, 0, g + .483, .032, .239, .115, .024, graphite, 3);
  mBox(m, 2.096, 0, g + .483, .008, .207, .083, .007, blk, 1);
  for (let k = -4; k <= 4; k++) mBox(m, 2.108, k * .044, g + .483, .008, .009, .083, .005, COL_IRON, 3);
  mBox(m, 2.12, 0, g + .48, .015, .062, .046, .012, bronze, 3);
  mBox(m, 2.012, 0, g + .325, .108, .305, .047, .029, graphite, 3);
  for (const s of [-1, 1]) {
    mAt(m, 1.896, s * .463, g + .337, 2, s * .574);
    mBox(m, 0, 0, 0, .103, .246, .041, .023, graphite, 3);
    mBox(m, .103, 0, 0, .007, .191, .012, .006, bronze, 1);
    mAt(m, 0, s * .322, g);
    mLoft(m, [[1.066, .112, .743, .863, 3], [1.32, .178, .715, .887, 3],
      [1.735, .14, .672, .829, 4], [1.835, .115, .687, .798, 4]], 20, paint, 8);
    mBox(m, 1.836, 0, .75, .009, .092, .039, .008, blk, 1);
    for (const z of [.735, .758]) mBox(m, 1.846, 0, z, .006, .085, .005, .003, COL_IRON, 3);
    mAt(m, 1.463, s * .322, g + .863, 1, .133);
    for (let k = 0; k < 4; k++) mBox(m, k * .081 - .119, 0, .009, .023, .087, .01, .009, graphite, 3);
    mAt(m);
  }
  mAt(m, 1.563, 0, g + .795, 1, .143);
  mBox(m, 0, 0, 0, .36, .106, .024, .022, graphite, 3);
  for (const s of [-1, 1]) mBox(m, 0, s * .05, .025, .304, .017, .004, .003, bronze, 1);
  mAt(m);
  crawlerTail(m, g, paint, graphite, blk, jet, vent);
  // Canted winglets and a short dorsal fin behind the engine frame.
  for (const s of [-1, 1]) {
    mAt(m, -1.545, s * .736, g + 1.046, 0, -s * .5);
    mBox(m, 0, 0, 0, .234, .014, .137, .012, paint, 8);
    mBox(m, -.012, 0, .14, .185, .006, .005, .002, jet, 4);
    mAt(m);
  }
  mBlade(m, [[-1.137, 0, g + .917], [-1.485, 0, g + .896],
    [-1.538, 0, g + 1.254], [-1.431, 0, g + 1.254], [-1.137, 0, g + 1.045]], [0, 1, 0], .017, paint, 8);
  mCyl(m, [-1.143, 0, g + 1.052], [-1.43, 0, g + 1.256], .009, .009, 8, jet, 4);
  // belt path: convex hull of the wheel circles
  const circ = [[-1.36, 0.31], [-0.83, 0.15], [-0.31, 0.15], [0.21, 0.15], [0.73, 0.15], [1.26, 0.31]].map(([x, r]) => [x, road + r + .075, r]);
  const rollerZ = g + 1.02;
  circ.push([-.9, rollerZ, .18]);
  // Compress the fairing above its lower rail, fasteners and markings included.
  const panelZ = z => road + .41 + (z - .41) * (1 - drop / (1.02 - .41));
  let pts = []; for (const [x, z, r] of circ) for (let k = 0; k < 40; k++) pts.push([x + (r + 0.02) * cos(k / 40 * TAU), z + (r + 0.02) * sin(k / 40 * TAU)]);
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const crs = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = (list) => { const h = []; for (const p of list) { while (h.length >= 2 && crs(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  const loop = half(pts).concat(half(pts.slice().reverse())), L = loop.length, len = []; let per = 0;
  for (let k = 0; k < L; k++) { const a = loop[k], b = loop[(k + 1) % L]; len.push(hypot(b[0] - a[0], b[1] - a[1])); per += len[k]; }
  const NL = round(per / 0.1), mid = [-0.3, road + 0.45];
  // track units as a separate mesh, belt as a path plus one link mesh
  const u = mNew(), lk = mNew();
  // Steel shoes with inset rubber pads and paired raised tread bars.
  const trackSteel = 23; // Matte hardware, no view-dependent glints.
  const treadSteel = 24, treadRubber = 25;
  mBox(lk, 0, 0, -.006, .054, .208, .009, 0, graphite, treadSteel);
  mBox(lk, 0, 0, .008, .044, .168, .007, 0, rub, treadRubber);
  for (const e of [-1, 1]) {
    mAt(lk, 0, e * .087, .018, 2, e * .215);
    mBox(lk, 0, 0, 0, .012, .085, .004, 0, COL_IRON, treadSteel);
    mAt(lk);
    mBox(lk, 0, e * .189, .006, .034, .018, .009, 0, COL_DARK, trackSteel);
    mCyl(lk, [0, e * .207, -.005], [0, e * .217, -.005], .021, .016, 8, COL_IRON, trackSteel, 2);
  }
  { const a = loop[0], b = loop[1]; let low = 0; for (let k = 1; k < L; k++) if (loop[k][1] < loop[low][1]) low = k;
    const lz = loop[low][1], on = loop.filter((p) => p[1] < lz + .003).map((p) => p[0]); m.rig = u; m.link = lk; m.belt = { loop, len, per, n: NL, y: 1.12, out: (-(b[1] - a[1]) * (a[0] - mid[0]) + (b[0] - a[0]) * (a[1] - mid[1])) > 0 ? 1 : -1, dir: loop[(low + 1) % L][0] > loop[low][0] ? 1 : -1, x0: min(...on), x1: max(...on), z: road, rise: loop.filter((p) => p[1] <= lz + circ[0][2] + .02).map((p) => [p[0], p[1] - lz]) }; }
  for (const s of [-1, 1]) {
    const y = s * 1.12;
    const yp = y + s * .2, cap = 2;
    circ.forEach(([x, z, r], k) => {
      const yo = y + s * 0.17, big = k % 5 === 0, top = k === 6;
      mCyl(u, [x, y - 0.17, z], [x, y + 0.17, z], r, r, 28, [0.03, 0.03, 0.032], 1);
      if (big) {
        const disc = (depth, r0, r1, colour) => mCyl(u, [x, yo, z], [x, yo + s * depth, z], r0, r1, 36, colour, trackSteel, 2);
        disc(.014, .276, .263, COL_IRON);
        disc(.019, .236, .23, bronze);
        disc(.024, .207, .2, graphite);
        disc(.041, .116, .1, COL_STEEL);
        disc(.049, .075, .065, bronze);
        for (let q = 0; q < 10; q++) {
          mAt(u, x, yo, z, 1, q * TAU / 10);
          mBox(u, .152, s * .027, 0, .065, .009, .021, .006, COL_DARK, trackSteel);
          mCyl(u, [.246, s * .013, 0], [.246, s * .022, 0], .012, .009, 6, COL_STEEL, trackSteel, 2);
          mAt(u);
        }
      } else if (!top) { mCyl(u, [x, yo, z], [x, yo + s * 0.01, z], r * 0.5, r * 0.46, 16, COL_STEEL, trackSteel, cap); mCyl(u, [x, yo, z], [x, yo + s * 0.02, z], r * 0.36, r * 0.33, 14, COL_DARK, trackSteel, cap); mCyl(u, [x, yo, z], [x, yo + s * 0.03, z], r * 0.16, r * 0.13, 10, COL_STEEL, trackSteel, cap); }
    });
    // Faceted side fairing follows the slope of the upper belt.
    const panel = (outline, offset, depth, colour, mat) => mBlade(u,
      outline.map(([x, z]) => [x, yp + s * offset, panelZ(z)]), [0, s, 0], depth, colour, mat);
    panel([[-1.127, .549], [-1.025, 1.016], [-.87, 1.143], [.877, .62], [.976, .41], [-.925, .41]], -.027, .031, graphite, 3);
    panel([[-.907, .59], [-.827, 1.098], [.836, .6], [.894, .49], [-.613, .49]], .013, .013, paint, 8);
    panel([[-.555, .623], [-.445, .909], [.603, .598], [.451, .547], [-.429, .547]], .027, .006, blk, 1);
    panel([[-.37, .829], [.372, .607], [.087, .607], [-.41, .752]], .035, .003, bronze, 1);
    for (let k = 0; k < 3; k++) {
      const x = -.438 + k * .1;
      panel([[x, .59], [x + .04, .693], [x + .088, .693], [x + .048, .59]], .035, .003, jet, 4);
    }
    for (const [x, z] of [[-.62, .632], [.714, .585], [-.707, .83], [.154, .74]]) {
      mCyl(u, [x, yp, panelZ(z)], [x, yp + s * .035, panelZ(z)], .026, .019, 6, COL_STEEL, 3, 2);
    }
    for (const [r, depth, col] of [[.186, .029, COL_DARK], [.124, .035, bronze], [.078, .042, graphite]]) {
      mCyl(u, [-.9, yp - s * .016, rollerZ], [-.9, yp + s * depth, rollerZ], r, r * .93, 28, col, 3, 2);
    }
    for (let k = 1; k < 5; k++) { const x = circ[k][0], z = circ[k][1];
      mAt(u, x + 0.13, yp, road + 0.39, 1, 0.5); mBox(u, 0, 0, 0, 0.09, 0.012, 0.06, 0.012, blk, 1); mAt(u); // tooth, arm, damper
      mCyl(u, [x + 0.15, yp, road + 0.37], [x, yp, z], 0.03, 0.026, 8, COL_DARK, 3); mCyl(u, [x + 0.15, yp - s * 0.004, road + 0.37], [x + 0.15, yp + s * 0.02, road + 0.37], 0.016, 0.016, 8, COL_STEEL, 3, cap);
      mCyl(u, [x - 0.04, y + s * 0.185, road + 0.46], [x + 0.03, y + s * 0.185, z + 0.06], 0.018, 0.018, 8, COL_STEEL, 3, 0); mCyl(u, [x - 0.03, y + s * 0.185, road + 0.435], [x - 0.005, y + s * 0.185, road + 0.36], 0.03, 0.03, 10, [0.3, 0.5, 0.75], 3, 0); }
    // unit mounts: arm pairs, springs, axles
    for (const x of [-1.05, 1.08]) {
      for (const e of [-0.14, 0.14]) { mCyl(u, [x + e, s * 0.36, g + 0.6], [x + e * 0.4, s * 0.92, road + 0.44], 0.03, 0.026, 8, COL_DARK, 3, 0); mCyl(u, [x + e, s * 0.34, g + 0.38], [x + e * 0.4, s * 0.92, road + 0.32], 0.03, 0.026, 8, COL_DARK, 3, 0); }
      mCyl(u, [x, s * 0.66, g + 0.56], [x, s * 0.91, road + 0.4], 0.045, 0.04, 12, [0.75, 0.3, 0.05], 3, 0);
      mCyl(u, [x, s * 0.32, g + 0.48], [x, s * 0.95, road + 0.38], 0.035, 0.035, 10, COL_STEEL, 3, 0);
    }
    // flank recess with grip
    mBox(m, 0.15, s * 0.775, g + 0.56, 0.26, 0.006, 0.045, 0.004, blk, 1);
    mCyl(m, [0.25, s * 0.775, g + 0.56], [0.25, s * 0.815, g + 0.56], 0.011, 0.011, 6, COL_STEEL, 3, 0); mCyl(m, [0.05, s * 0.775, g + 0.56], [0.05, s * 0.815, g + 0.56], 0.011, 0.011, 6, COL_STEEL, 3, 0); mCyl(m, [0.05, s * 0.815, g + 0.56], [0.25, s * 0.815, g + 0.56], 0.013, 0.013, 6, COL_STEEL, 3);
    // nose corner lamp
    mAt(m, 1.955, s * 0.455, g + 0.5, 2, s * 0.574);
    mBox(m, 0, 0, 0, 0.012, 0.16, 0.075, 0.008, blk, 1);
    for (const [e, z] of [[-0.09, 0.028], [-0.03, 0.028], [0.03, 0.028], [0.09, 0.028], [-0.06, -0.024], [0, -0.024], [0.06, -0.024]]) mCyl(m, [0.01, e, z], [0.017, e, z], 0.027, 0.024, 6, COL_LAMP, 4, 2);
    for (const z of [0.002, -0.052, 0.058]) mBox(m, 0.02, 0, z, 0.004, 0.15, 0.003, 0.001, COL_DARK, 3);
    mAt(m);
    // hip launcher with four tubes
    mBox(m, -0.62, s * 0.66, g + 1.03, 0.2, 0.09, 0.035, 0.012, COL_DARK, 3); mBox(m, -0.6, s * 0.66, g + 1.155, 0.36, 0.13, 0.1, 0.03, paint, 8);
    mBox(m, -0.225, s * 0.66, g + 1.155, 0.022, 0.125, 0.095, 0.02, COL_DARK, 3); mBox(m, -0.975, s * 0.66, g + 1.155, 0.022, 0.12, 0.09, 0.02, COL_DARK, 3);
    for (const ey of [-0.055, 0.055]) for (const ez of [-0.05, 0.05]) { mCyl(m, [-0.21, s * 0.66 + ey, g + 1.155 + ez * 0.85], [-0.196, s * 0.66 + ey, g + 1.155 + ez * 0.85], 0.046, 0.04, 12, COL_STEEL, 3, 0); mCyl(m, [-0.205, s * 0.66 + ey, g + 1.155 + ez * 0.85], [-0.2, s * 0.66 + ey, g + 1.155 + ez * 0.85], 0.04, 0.04, 12, blk, 1, 2); }
    for (let k = 0; k < 3; k++) mBox(m, -0.8 + k * 0.2, s * 0.66, g + 1.257, 0.012, 0.132, 0.004, 0.002, blk, 1);
    mBox(m, -0.6, s * 0.792, g + 1.155, 0.2, 0.004, 0.05, 0.002, blk, 1);
  }
  return m;
}
// Smooth skin over rows R[v][u], loop closes each row, hint(v, u) points outward
function mGrid(m, R, c, mat, hint, loop, omit) {
  const V = R.length, U = R[0].length, id = [], at = (u) => loop ? (u + U) % U : clamp(u, 0, U - 1);
  for (let v = 0; v < V; v++) { const row = []; for (let u = 0; u < U; u++) {
    const p = R[v][u], a = R[v][at(u + 1)], b = R[v][at(u - 1)], f = R[min(v + 1, V - 1)][u], q = R[max(v - 1, 0)][u], h = hint(v, u);
    let nx = (a[1] - b[1]) * (f[2] - q[2]) - (a[2] - b[2]) * (f[1] - q[1]), ny = (a[2] - b[2]) * (f[0] - q[0]) - (a[0] - b[0]) * (f[2] - q[2]), nz = (a[0] - b[0]) * (f[1] - q[1]) - (a[1] - b[1]) * (f[0] - q[0]);
    if (nx * h[0] + ny * h[1] + nz * h[2] < 0) { nx = -nx; ny = -ny; nz = -nz; }
    let l = hypot(nx, ny, nz); if (l < 1e-9) { nx = h[0]; ny = h[1]; nz = h[2]; l = hypot(nx, ny, nz) || 1; }
    row.push(mVert(m, p[0], p[1], p[2], nx / l, ny / l, nz / l, c, mat, u / U, v / V)); } id.push(row); }
  for (let v = 0; v + 1 < V; v++) for (let u = 0; u < (loop ? U : U - 1); u++) if (!omit?.(v, u)) mQuad(m, id[v][u], id[v][at(u + 1)], id[v + 1][at(u + 1)], id[v + 1][u]);
}
// ---- hovercraft
function skimmerMesh(d) {
  const m = mNew(), paint = [1, 1, 1], g = -d.restZ, H = g + 0.52, RUB = [0.03, 0.03, 0.034], fan = mNew(), BLK = [0.02, 0.02, 0.024];
  // skirt path, evenly spaced, out[] is the outward normal
  const U = 240, path = [], out = [];
  { const F = 4000, fine = [], len = [0];
    for (let u = 0; u <= F; u++) { const t = u / F * TAU, c = cos(t), sn = sin(t); fine.push([-0.035 + 1.765 * sign(c) * abs(c) ** 0.5, 0.87 * sign(sn) * abs(sn) ** 0.5 * (1 - 0.2 * max(0, c) ** 2)]); if (u) len.push(len[u - 1] + hypot(fine[u][0] - fine[u - 1][0], fine[u][1] - fine[u - 1][1])); }
    for (let u = 0, e = 0; u < U; u++) { const want = u / U * len[F]; while (len[e + 1] < want) e++; const t = (want - len[e]) / (len[e + 1] - len[e]); path.push([mix(fine[e][0], fine[e + 1][0], t), mix(fine[e][1], fine[e + 1][1], t)]); } }
  for (let u = 0; u < U; u++) { const a = path[(u + 1) % U], b = path[(u + U - 1) % U], tx = a[0] - b[0], ty = a[1] - b[1], l = hypot(tx, ty) || 1; out.push([ty / l, -tx / l]); }
  // skirt with strake and seam bands
  { const V = 24, P = [], dir = [];
    for (let u = 0; u < U; u++) { const [x, y] = path[u], [ox, oy] = out[u], row = [], dr = [], k = u % 20 === 0 ? 1.045 : 1;
      for (let v = 0; v < V; v++) { const a = v / V * TAU, c = cos(a), sn = sin(a), r = 0.2 * k * sign(c) * abs(c) ** 0.5 + (v === 0 ? 0.024 : v === 1 || v === V - 1 ? 0.016 : 0); row.push([x + ox * r, y + oy * r, g + 0.205 + 0.2 * k * sign(sn) * abs(sn) ** 0.5]); dr.push([ox * c, oy * c, sn]); }
      P.push(row); dir.push(dr); }
    const start = m.v.length;
    mSkin(m, P, RUB, 27, (u, v) => dir[u][v]);
    for (let j = start; j < m.v.length; j += MV) m.v[j + 10] = m.v[j + 2] - g; }
  mLoft(m, [[-1.74, 0.6, g + 0.12, H - 0.06, 4], [0, 0.84, g + 0.1, H - 0.06, 4], [1.66, 0.5, g + 0.12, H - 0.06, 4]], 20, BLK, 1); // underside
  // deck rising from a bead on the skirt
  { const rows = [[-0.03, 0.36], [0, 0.4], [0.006, 0.435], [-0.02, 0.465], [-0.09, 0.49], [-0.3, 0.515]].map(([o, z]) => path.map((p, u) => [p[0] + out[u][0] * o, p[1] + out[u][1] * o, g + z]));
    rows.push(path.map(() => [-0.035, 0, g + 0.535]));
    mGrid(m, rows, paint, 8, (v, u) => [out[u][0], out[u][1], v < 2 ? 0.3 : 3], true); }
  // bolted steel strip at the hull-skirt joint
  { const P = [], dir = []; for (let u = 0; u < U; u++) { const [x, y] = path[u], [ox, oy] = out[u], row = [], dr = []; for (let v = 0; v < 6; v++) { const a = v / 6 * TAU, r = 0.012 + 0.02 * cos(a); row.push([x + ox * r, y + oy * r, g + 0.408 + 0.012 * sin(a)]); dr.push([ox * cos(a), oy * cos(a), sin(a)]); } P.push(row); dir.push(dr); }
    mSkin(m, P, COL_DARK, 3, (u, v) => dir[u][v]);
    for (let u = 0; u < U; u += 5) { const [x, y] = path[u], [ox, oy] = out[u]; mCyl(m, [x + ox * 0.058, y + oy * 0.058, g + 0.398], [x + ox * 0.058, y + oy * 0.058, g + 0.42], 0.015, 0.011, 6, COL_STEEL, 3, 2); }
    // seam plates
    for (let u = 0; u < U; u += 20) { const [x, y] = path[u], [ox, oy] = out[u], rows = [], mid = [], A0 = 0.94, A1 = 1.55, K = 0.2 * 1.045;
      for (let i = -1; i <= 9; i++) { const a = mix(A0, A1, clamp(i, 0, 8) / 8), c = cos(a), sn = sin(a), r = K * c ** 0.5, z = g + 0.205 + K * sn ** 0.5, th = i < 0 || i > 8 ? 0 : 0.009, row = [];
        // skirt section normal here
        const e = 0.005, dr = K * cos(a + e) ** 0.5 - K * cos(a - e) ** 0.5, dz = K * sin(a + e) ** 0.5 - K * sin(a - e) ** 0.5, l = hypot(dr, dz) || 1, nr = dz / l * (dz * 0 + 1), nz = -dr / l;
        for (const [w, t] of [[-0.035, 0], [0.035, 0], [0.035, th], [-0.035, th]]) row.push([x + ox * (r + nr * (t - 0.002)) - oy * w, y + oy * (r + nr * (t - 0.002)) + ox * w, z + nz * (t - 0.002)]);
        rows.push(row); mid.push([x + ox * r, y + oy * r, z + nz * 0.003]); }
      mGrid(m, rows, COL_DARK, 3, (v, q) => [rows[v][q][0] - mid[v][0], rows[v][q][1] - mid[v][1], rows[v][q][2] - mid[v][2] + 0.002], true); } }
  // hump: x, half width at the deck, height over the deck
  const SP = [[1.5, 0.14, -0.03], [1.4, 0.27, 0.03], [1.2, 0.43, 0.14], [0.9, 0.53, 0.27], [0.5, 0.57, 0.42], [0.05, 0.57, 0.54], [-0.6, 0.53, 0.54], [-1.15, 0.39, 0.45], [-1.45, 0.28, 0.36], [-1.62, 0.2, 0.22], [-1.71, 0.13, 0.07], [-1.745, 0.07, -0.03]], E = 1.25;
  const cr = (a, b, c, e, t) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - e) * t * t + (-a + 3 * b - 3 * c + e) * t * t * t);
  const sp = (x) => { let k = 0; while (k + 2 < SP.length && x < SP[k + 1][0]) k++; const A = SP[max(k - 1, 0)], B = SP[k], Cc = SP[k + 1], D = SP[min(k + 2, SP.length - 1)], t = clamp((x - B[0]) / (Cc[0] - B[0]), 0, 1); return [max(cr(A[1], B[1], Cc[1], D[1], t), 0.05), max(cr(A[2], B[2], Cc[2], D[2], t), -0.03)]; };
  const surf = (x, y) => { const [w, ht] = sp(x), q = min(abs(y) / w, 0.999); return H - 0.03 + (ht + 0.03) * (1 - q * q) ** E; };
  const nrm = (x, y) => { const e = 0.004, dx = (surf(x + e, y) - surf(x - e, y)) / (2 * e), dy = (surf(x, y + e) - surf(x, y - e)) / (2 * e), l = hypot(dx, dy, 1); return [-dx / l, -dy / l, 1 / l]; };
  { const NX = 56, Q = 18, rows = [], x0 = SP[0][0], x1 = SP[SP.length - 1][0];
    for (let i = 0; i <= NX; i++) { const x = mix(x0, x1, i / NX), [w, ht] = sp(x), row = []; for (let q = 0; q <= Q; q++) { const t = q / Q * PI, c = cos(t), sn = sin(t); row.push([x, w * c, H - 0.03 + (ht + 0.03) * abs(sn) ** (2 * E)]); } rows.push(row); }
    mGrid(m, rows, paint, 8, (v, u) => [0, rows[v][u][1], 0.6], false);
    for (const [i, s] of [[0, 1], [NX, -1]]) { const r = rows[i], ce = mVert(m, r[0][0], 0, H - 0.03, s, 0, 0, paint, 8), rim = r.map((p) => mVert(m, p[0], p[1], p[2], s, 0, 0, paint, 8)); for (let q = 0; q < Q; q++) mTri(m, ce, rim[q], rim[q + 1]); } }
  // decal on the hump from x0 to x1, between ya(x) and yb(x)
  const fn = (v) => typeof v === 'function' ? v : () => v;
  const decal = (x0, x1, ya, yb, off, c, mat, nx = 8, ny = 8) => { const rows = []; ya = fn(ya); yb = fn(yb);
    for (let i = 0; i <= nx; i++) { const x = mix(x0, x1, i / nx), row = []; for (let j = 0; j <= ny; j++) { const y = mix(ya(x), yb(x), j / ny), n = nrm(x, y); row.push([x + n[0] * off, y + n[1] * off, surf(x, y) + n[2] * off]); } rows.push(row); }
    mGrid(m, rows, c, mat, (v, u) => [0, rows[v][u][1], 0.6], false); };
  // Panoramic visor with a raised crown and a continuous perimeter seal.
  const ice = [.09, .69, 1], pearl = [.78, .87, .92], graphite = [.058, .073, .09];
  const visor = (length, width, offset, rise, colour, material) => {
    const rows = [];
    for (let i = 0; i <= 36; i++) {
      const t = PI * i / 36, x = .326 + length * cos(t);
      const w = width * sin(t) ** .68 * (1 - .16 * cos(t)), row = [];
      for (let j = -16; j <= 16; j++) {
        const q = j / 16, y = q * w, n = nrm(x, y);
        const h = rise * sin(t) ** 1.45 * (1 - q * q);
        row.push([x + n[0] * offset, y + n[1] * offset, surf(x, y) + n[2] * offset + h]);
      }
      rows.push(row);
    }
    mGrid(m, rows, colour, material, (v, u) => [0, rows[v][u][1], .45], false);
  };
  visor(.58, .432, .012, 0, graphite, 19);
  visor(.551, .412, .019, .137, BLK, 2);
  for (const s of [-1, 1]) {
    // Split racing stripe over each shoulder.
    const edge = x => s * (.225 + .117 * (x + 1.26) / .99);
    const stripe = x => s * .077 * max(0, sin(PI * (x + 1.26) / .99)) ** .65;
    decal(-1.26, -.27, edge, x => edge(x) + stripe(x), .009, pearl, 1, 24, 3);
    decal(-1.22, -.31, x => edge(x) + stripe(x) + s * .014, x => edge(x) + stripe(x) * 1.33 + s * .014, .01, graphite, 1, 24, 2);
    // Swept side fairing, deep intake and three vanes.
    mAt(m, 0, s * .605, g);
    const fairing = mLoft(m, [[-1.08, .069, .484, .551, 2], [-.816, .164, .476, .694, 3],
      [-.435, .206, .47, .795, 3], [-.257, .201, .462, .775, 3],
      [.153, .173, .46, .672, 3], [.86, .105, .463, .563, 2.5], [1.097, .036, .459, .514, 2]], 20, paint, 8);
    mAt(m, -.337, s * .793, g + .627, 2, -s * .055);
    mBox(m, 0, 0, 0, .262, .028, .084, .026, graphite, 19);
    mBox(m, 0, s * .029, 0, .239, .006, .061, .005, BLK, 1);
    for (let k = -1; k <= 1; k++) {
      mAt(m, -.34 + .109 * k, s * (.832 - k * .006), g + .627, 1, -.43);
      mBox(m, 0, 0, 0, .018, .013, .071, .008, COL_STEEL, 19);
    }
    // Follow the three crown samples of the 20-point fairing section.
    mAt(m, 0, s * .605, g);
    for (let k = 0; k < 4; k++) {
      const centre = -.68 + k * .082;
      const rows = [[-.024, -.009], [-.024, .006], [-.017, .014], [.017, .014], [.024, .006], [.024, -.009]].map(([dx, lift]) => {
        const x = centre + dx, i = fairing.findIndex(row => row[0][0] >= x);
        const a = fairing[i - 1], b = fairing[i], t = (x - a[0][0]) / (b[0][0] - a[0][0]);
        return [4, 5, 6].map(j => [x, mix(a[j][1], b[j][1], t), mix(a[j][2], b[j][2], t) + lift]);
      });
      mGrid(m, rows, graphite, 19, i => [i - 2.5, 0, 1], false);
      for (const j of [0, 2]) {
        const edge = rows.map(row => mVert(m, ...row[j], 0, 1 - j, 0, graphite, 19));
        for (let i = 1; i < edge.length - 1; i++) mTri(m, edge[0], edge[i], edge[i + 1]);
      }
    }
    mAt(m);
  }
  // nose hatch with two ribs
  { const on = (x, y, o) => { const n = nrm(x, y); return [x + n[0] * o, y + n[1] * o, surf(x, y) + n[2] * o]; }, x0 = 0.95, x1 = 1.3, hw = 0.175, NX = 10, NY = 10, rows = [];
    for (let i = 0; i <= NX; i++) { const row = []; for (let j = 0; j <= NY; j++) { const e = i === 0 || i === NX || j === 0 || j === NY, c = (i <= 1 || i >= NX - 1) && (j <= 1 || j >= NY - 1) ? 0.012 : 0; // cut corners
      const fx = i === 0 ? 0 : i === NX ? 1 : mix(0.03, 0.97, (i - 1) / (NX - 2)), fy = j === 0 ? 0 : j === NY ? 1 : mix(0.03, 0.97, (j - 1) / (NY - 2));
      row.push(on(mix(x0 + c, x1 - c, fx), mix(-hw + c, hw - c, fy), e ? 0.002 : 0.014)); } rows.push(row); }
    mGrid(m, rows, paint, 8, () => [0.3, 0, 1], false);
    for (const y of [-0.075, 0.075]) { const r = []; for (let i = 0; i <= 8; i++) { const x = mix(1.01, 1.22, i / 8), o = 0.014 + 0.012 * sin(i / 8 * PI) ** 0.5; r.push([on(x, y - 0.022, 0.013), on(x, y - 0.012, o), on(x, y + 0.012, o), on(x, y + 0.022, 0.013)]); } mGrid(m, r, paint, 8, () => [0.3, 0, 1], false); } }
  // radiator grille and filler caps
  { const on = (x, y, o) => { const n = nrm(x, y); return [x + n[0] * o, y + n[1] * o, surf(x, y) + n[2] * o]; }, GX0 = -0.74, GX1 = -0.34, GY = 0.2;
    // bar along pts on the skin, section ring of [across, height], across along (ax, ay)
    const bar = (pts, ax, ay, ring, c, mat, open) => { const rows = [], mid = [], mo = ring.reduce((q, r) => q + r[1], 0) / ring.length;
      pts.forEach(([x, y], i) => { const m0 = on(x, y, mo); if (i === 0) { rows.push(ring.map(() => m0)); mid.push(m0); } rows.push(ring.map(([d, o]) => on(x + ax * d, y + ay * d, o))); mid.push(m0); if (i === pts.length - 1) { rows.push(ring.map(() => m0)); mid.push(m0); } });
      mGrid(m, rows, c, mat, (v, q) => { const h = [rows[v][q][0] - mid[v][0], rows[v][q][1] - mid[v][1], rows[v][q][2] - mid[v][2]]; return open ? nrm(rows[v][q][0], rows[v][q][1]) : hypot(h[0], h[1], h[2]) > 1e-6 ? h : [v ? ay : -ay, v ? ax : -ax, 0]; }, !open); };
    const line = (x0, y0, x1, y1, n) => { const r = []; for (let i = 0; i <= n; i++) r.push([mix(x0, x1, i / n), mix(y0, y1, i / n)]); return r; };
    decal(GX0, GX1, -GY, GY, 0.003, [0.006, 0.006, 0.008], 1, 8, 16);
    const fr = [[-0.045, 0.0015], [-0.03, 0.01], [-0.014, 0.015], [0, 0.016], [0.014, 0.015], [0.03, 0.01], [0.045, 0.0015]]; // frame section
    // frame band with rounded corners
    { const N = 72, loop = [], rows = [];
      for (let i = 0; i < N; i++) { const t = i / N * TAU, c = cos(t), sn = sin(t); loop.push([(GX0 + GX1) / 2 + (GX1 - GX0) / 2 * sign(c) * abs(c) ** 0.3, GY * sign(sn) * abs(sn) ** 0.3]); }
      const outw = loop.map((p, i) => { const q = loop[(i + 1) % N], r = loop[(i + N - 1) % N], tx = q[0] - r[0], ty = q[1] - r[1], l = hypot(tx, ty) || 1; return [ty / l, -tx / l]; });
      for (const [d, o] of fr) rows.push(loop.map(([x, y], i) => on(x + outw[i][0] * d, y + outw[i][1] * d, o)));
      mGrid(m, rows, paint, 8, (v, u) => nrm(rows[v][u][0], rows[v][u][1]), true); }
    for (let k = 0; k < 5; k++) bar(line(GX0 + 0.05 + k * 0.075, -GY + 0.03, GX0 + 0.05 + k * 0.075, GY - 0.03, 12), 1, 0, [[0.022, 0.001], [-0.022, 0.005], [-0.022, 0.009], [0.022, 0.004]], [0.12, 0.12, 0.13], 3);
    }
  for (const s of [-1, 1]) { const x = -0.98, y = s * 0.27, z = surf(x, y), n = nrm(x, y); mCyl(m, [x - n[0] * 0.01, y - n[1] * 0.01, z - n[2] * 0.01], [x + n[0] * 0.014, y + n[1] * 0.014, z + n[2] * 0.014], 0.05, 0.043, 14, COL_STEEL, 3, 2); }
  // Rounded rub rails along the skirt and its tapered bow.
  const rail = (start, end, offset, z, radius, colour, mat) => {
    const rows = [], normals = [];
    for (let k = start; k < end + 2; k += 2) {
      const i = (min(k, end) + U) % U, [ox, oy] = out[i];
      const section = [[-.009, -radius], [0, -radius], [radius, -.52 * radius],
        [radius, .52 * radius], [0, radius], [-.009, radius]];
      rows.push(section.map(([r, h]) => [path[i][0] + ox * (offset + r), path[i][1] + oy * (offset + r), g + z + h]));
      normals.push([ox, oy]);
    }
    mGrid(m, rows, colour, mat, (i, j) => [...normals[i], j < 3 ? -1 : 1], false);
  };
  for (const s of [-1, 1]) {
    const a = s > 0 ? 0 : -120;
    for (const [lo, hi] of [[2, 32], [35, 85], [88, 118]]) {
      rail(a + lo, a + hi, .196, .319, .02, graphite, 19);
      rail(a + lo + 1, a + hi - 1, .214, .319, .007, lo === 35 ? ice : pearl, 1);
    }
    // fan duct, motor, stays (blades are a separate mesh)
    const v0 = m.v.length; mAt(m, 0.08, 0, 0); // shift the fan assembly forward
    const y = s * .52, z = H + .45, ri = .314;
    const tube = (x, end, r, r1, c, mat, cap = 0) =>
      mCyl(m, [x, y, z], [end, y, z], r, r1, 40, c, mat, cap);
    // Trace the duct from its inner wall around the brake ring to the inlet.
    // Revolve the section with axial and radial bevel normals.
    mAt(m, .08, y, z, 2, -PI / 2);
    const band = (profile, colour, mat) => mLathe(m, profile, 40, colour, mat);
    band([[-1.47, ri], [-1.95, ri], [-1.969, .322]], BLK, 1);
    band([[-1.969, .322], [-1.969, .342]], [.03, .44, .78], 22);
    band([[-1.969, .342], [-1.942, .365]], COL_STEEL, 19);
    band([[-1.942, .365], [-1.888, .369]], COL_DARK, 19);
    band([[-1.888, .369], [-1.84, .354], [-1.603, .346]], paint, 8);
    band([[-1.603, .346], [-1.568, .365]], COL_IRON, 3);
    band([[-1.568, .365], [-1.49, .365]], BLK, 1);
    band([[-1.49, .365], [-1.455, .34]], COL_STEEL, 19);
    band([[-1.455, .34], [-1.47, ri]], COL_IRON, 3);
    mAt(m, .08, 0, 0);
    tube(-1.755, -1.392, .09, .12, BLK, 19);
    tube(-1.392, -1.333, .12, .103, paint, 8);
    tube(-1.333, -1.284, .103, .052, COL_IRON, 19, 2);
    for (let k = 0; k < 5; k++) {
      const a = k * TAU / 5 - PI / 2;
      mCyl(m, [-1.435, y, z], [-1.528, y + cos(a) * .331, z + sin(a) * .331], .021, .014, 8, COL_IRON, 19, 0);
    }
    // Saddle and deck stays
    mBox(m, -1.56, y, H + 0.03, 0.075, 0.065, 0.085, 0.02, COL_DARK, 3); mBox(m, -1.52, y - s * 0.01, H - 0.03, 0.105, 0.09, 0.022, 0.006, COL_STEEL, 3);
    for (const bx of [-1.6, -1.44]) for (const by of [-0.08, 0.06]) mCyl(m, [bx, y + s * by, H - 0.02], [bx, y + s * by, H + 0.002], 0.016, 0.012, 6, COL_STEEL, 3, 2);
    for (const [fx, fy, tx, ty, tz] of [[-1.12, y + s * 0.1, -1.42, y, z - 0.1], [-1.2, y - s * 0.12, -1.53, y - s * 0.12, z - 0.33]]) {
      mCyl(m, [fx, fy, H - 0.02], [tx, ty, tz], 0.02, 0.02, 8, COL_DARK, 3, 0);
      mCyl(m, [fx, fy, H - 0.03], [fx, fy, H + 0.014], 0.06, 0.055, 12, COL_STEEL, 3, 2); for (const a of [0.8, 2.9, 5]) mCyl(m, [fx + cos(a) * 0.042, fy + sin(a) * 0.042, H + 0.01], [fx + cos(a) * 0.042, fy + sin(a) * 0.042, H + 0.024], 0.01, 0.008, 6, COL_DARK, 3, 2);
    }
    mAt(m);
    for (let q = v0 + 11; q < m.v.length; q += MV) m.v[q] = 9; // v = 9: no dents on the fan assembly
  }
  // Swept rotor blades with pitched faces and clearance inside the shroud.
  mCyl(fan, [.048, 0, 0], [-.053, 0, 0], .096, .103, 28, COL_IRON, 19);
  mCyl(fan, [-.053, 0, 0], [-.083, 0, 0], .103, .083, 28, COL_STEEL, 19, 0);
  mCyl(fan, [-.083, 0, 0], [-.112, 0, 0], .083, .053, 28, BLK, 1, 2);
  mCyl(fan, [-.112, 0, 0], [-.117, 0, 0], .038, .034, 20, [.07, .59, 1], 20, 2);
  for (let k = 0; k < 9; k++) {
    mAt(fan, 0, 0, 0, 0, k * TAU / 9);
    const blade = (pts, c, mat) => mBlade(fan, pts.map(([y, z]) => [y * .38, y, z]), [-1, 0, 0], .007, c, mat);
    blade([[-.019, .081], [-.052, .179], [-.033, .272], [.076, .259],
      [.025, .168], [.019, .081]], [.21, .29, .35], 19);
    blade([[-.033, .272], [-.019, .302], [.096, .286], [.076, .259]], [.24, .69, 1], 11);
  }
  mAt(fan);
  m.fan = fan; m.fanAt = [[-1.74, 0.52, H + 0.45], [-1.74, -0.52, H + 0.45]];
  return m;
}
// Body, plus wheel and guards for wheeled types
function manticoraMesh(d) {
  const m = mNew(), paint = [1,1,1], ink = [.014,.018,.026], gold = [.95,.42,.055], carbon = [.043,.052,.065], b = d.wheelR - d.restZ;
  const loft = (st,c = paint,mat = 0) => mLoft(m,st.map(([x,w,l,h,e=3])=>[x,w,b+l,b+h,e]),24,c,mat);
  const box = (x,y,z,u,v,w,r,c=ink,t=1) => mBox(m,x,y,b+z,u,v,w,r,c,t);
  loft([[-1.95,.49,-.12,.47],[-1.55,.635,-.18,.59],[-.94,.61,-.22,.58],[-.12,.7,-.23,.25],[.64,.56,-.21,.34],[1.2,.51,-.14,.29],[1.78,.41,-.09,.12],[1.94,.33,-.07,.06]]);
  loft([[-1.84,.49,-.22,-.07],[-.8,.59,-.29,-.12],[.1,.69,-.27,-.15],[1.73,.35,-.18,-.045]],carbon,1);
  // Swept canopy. The visor, roof and rear shoulders share the same sections.
  const canopy = [
    [-1.22,.415,.51,.575],[-1.02,.475,.568,.702],[-.81,.521,.569,.809],
    [-.65,.544,.53,.857],[-.57,.553,.501,.871],[-.375,.564,.45,.883],
    [-.16,.565,.412,.875],[-.057,.558,.386,.851],[.075,.545,.368,.793],
    [.267,.534,.365,.683],[.47,.493,.361,.552],[.63,.43,.346,.433],[.715,.35,.33,.365]
  ];
  for (const s of [-1,1]) {
    const rows = canopy.map(([x,w,z,h])=>{
      const r=h-z;
      return [[x,s*w*.86,b+.166],[x,s*w,b+z-.037],[x,s*w,b+z],
        [x,s*w*.975,b+z+r*.16],[x,s*w*.805,b+h-r*.18],[x,s*w*.736,b+h-r*.074],
        [x,s*w*.648,b+h-r*.028],[x,s*w*.37,b+h-r*.006],[x,0,b+h]];
    });
    const panel=(a,q,l,r,c,t)=>mGrid(m,rows.slice(a,q+1).map(row=>row.slice(l,r+1)),c,t,()=>[0,s,1]);
    panel(0,12,0,1,paint,8);
    panel(0,12,1,2,ink,1);
    panel(0,4,2,8,paint,8);
    panel(4,11,2,4,ink,2);
    panel(4,7,4,8,paint,8);
    panel(7,11,4,5,paint,8);
    panel(7,11,5,8,ink,2);
    panel(11,12,2,8,paint,8);
  }
  const steel = [.32,.37,.44], amber = [1,.32,.034], neon = [.22,.89,1];
  // Twin pods share the simulated shot origins.
  for (const [x,y,z] of d.gun.at) {
    const pod=(profile,c,t)=>mLathe(m,profile,16,c,t);
    box(-.34,y,.873,.306,.112,.086,.04,carbon);
    box(-.393,y,.957,.216,.121,.064,.043,paint,8);
    mAt(m,0,y,z,2,-PI/2);
    pod([[-.711,0],[-.711,.087],[-.68,.127],[-.587,.142],[-.52,.142],[-.498,.119],[-.157,.112],[-.103,.091],[-.103,0]],carbon,1);
    pod([[-.696,.11],[-.678,.134],[-.644,.141],[-.635,.135]],steel,19);
    pod([[-.607,.142],[-.596,.149],[-.565,.149],[-.552,.142]],gold,3);
    pod([[-.715,.061],[-.715,.083],[-.71,.089]],steel,19);
    pod([[-.72,.039],[-.722,.052],[-.715,.061]],carbon,1);
    pod([[-.721,0],[-.721,.039]],ink,1);
    pod([[-.124,.077],[.072,.073],[.091,.058],[x-.155,.056]],steel,19);
    for(let i=0;i<3;i++) {
      const t=-.087+i*.057;
      pod([[t,.074],[t+.008,.088],[t+.028,.088],[t+.035,.074]],ink,1);
    }
    pod([[x-.184,.056],[x-.154,.079],[x-.126,.079],[x-.116,.073],[x-.015,.073],[x,.063],[x,.045]],carbon,1);
    pod([[x-.05,.074],[x-.032,.074]],gold,3);
    pod([[x,.045],[x-.04,.042],[x-.04,0]],ink,1);
    pod([[x-.039,.032],[x-.039,0]],neon,4);
    mAt(m);
    for(let j=0;j<3;j++) box(-.433+j*.08,y,z-b+.101,.023,.064,.013,.008,steel,19);
  }
  // Exposed intake and belt housing
  loft([[.56,.18,.26,.38],[.83,.295,.21,.446],[1.35,.322,.16,.418],[1.58,.246,.115,.295],[1.9,.112,.032,.136]],ink,1);
  box(1.09,0,.443,.29,.198,.064,.03,steel,3);
  loft([[.685,.127,.427,.505],[.932,.22,.441,.636],[1.29,.25,.443,.625],[1.393,.236,.426,.603]],carbon,3);
  box(1.394,0,.514,.021,.232,.085,.021,steel,3);
  for (let k=-1;k<=1;k++) {
    box(1.419,k*.145,.514,.012,.063,.062,.012);
    box(1.433,k*.145,.51,.005,.041,.009,.003,amber,4);
  }
  for(const [x,z,r] of [[1.422,.354,.085],[1.54,.212,.063]]) {
    mCyl(m,[x-.09,0,b+z],[1.563,0,b+z],r,r,16,carbon,1);
    mCyl(m,[1.564,0,b+z],[1.579,0,b+z],r*.76,r*.76,12,steel,3);
    mCyl(m,[1.58,0,b+z],[1.592,0,b+z],r*.39,r*.39,6,gold,3);
  }
  // Twin rear blades
  for(const [x,z,w] of [[-1.91,.854,.096],[-1.733,.808,.059]]) {
    mAt(m,x,0,b+z,1,.22);
    mBox(m,0,0,0,w,.879,.031,.018,carbon,1);
    mBox(m,-w,0,0,.008,.854,.013,.005,gold,3);
    mAt(m);
  }
  box(-2.01,0,.864,.011,.335,.021,.008,COL_RED,6);
  for (const s of [-1,1]) {
    const tube = (a,q,r,c=COL_STEEL,t=3) => mCyl(m,[a[0],s*a[1],b+a[2]],[q[0],s*q[1],b+q[2]],r,r,12,c,t);
    mAt(m,0,s*.508,0);
    loft([[-1.86,.137,.24,.52],[-1.48,.142,.27,.68],[-.89,.142,.14,.726],[-.52,.144,-.02,.52],[.04,.179,-.1,.39],[.57,.164,-.1,.4],[.89,.096,-.085,.36],[1.53,.08,-.14,.26],[1.95,.117,-.22,.04],[2.23,.08,-.245,-.116]]);
    loft([[1.74,.083,-.166,-.08],[2,.138,-.239,-.13],[2.245,.087,-.268,-.211]],carbon,1);
    mAt(m,0,s*.846,0);
    loft([[-2.023,.177,.231,.411,4],[-1.944,.192,.253,.449,4],[-1.76,.225,.41,.562],[-1.38,.292,.565,.716],[-1.1,.29,.55,.72],[-.79,.258,.409,.609],[-.46,.162,.209,.41],[-.256,.089,.148,.258],[-.178,.026,.153,.175]],paint,8);
    loft([[-1.75,.043,.544,.567],[-1.38,.054,.706,.726],[-1.1,.051,.716,.73],[-.8,.04,.58,.62],[-.58,.018,.468,.49]],gold,1);
    mAt(m);
    const plate = (y,points,t,c,mt=1) => mBlade(m,points.map(([x,z])=>[x,y*s,b+z]),[0,s,0],t,c,mt);
    plate(.865,[[-2.116,.963],[-1.76,.895],[-1.44,.63],[-1.813,.508],[-2.04,.69]],.032,paint,8);
    plate(.901,[[-2.042,.907],[-1.81,.852],[-1.575,.658],[-1.797,.714]],.006,carbon);
    plate(.91,[[-2.023,.879],[-1.831,.828],[-1.755,.77],[-1.863,.799]],.004,gold);
    plate(.476,[[-1.97,.846],[-1.73,.81],[-1.422,.48],[-1.63,.465]],.038,steel,3);
    for(let j=0;j<4;j++) {
      const x=.81+j*.154;
      box(x,s*.271,.387,.063,.073,.065,.019,steel,3);
      tube([x,.267,.421],[x-.048,.397,.462],.044,COL_STEEL);
      tube([x-.048,.397,.462],[x-.132,.455,.28],.045,steel);
    }
    // Sweep the two headers into the leading edge of each rear arch.
    plate(.745,[[.583,.178],[.553,-.187],[-.568,-.22],[-.244,.143]],.057,ink);
    for(let j=0;j<2;j++) {
      const x=.295+j*.234, z=.053-j*.151, y=.931+j*.085;
      const path = [[x,.564,.273],[x,.728,.273],[x-.017,.817,.239],[x-.083,y-.047,z+.086],
        [x-.159,y-.009,z+.019],[x-.246,y,z],[-.121-j*.058,y,z],[-.23-j*.094,y,z+.03],
        [-.311-j*.121,y-.016,z+.126],[-.392-j*.144,y-.052,.232-j*.021],
        [-.479-j*.151,y-.081,.298+j*.023],[-.598-j*.15,y-.109,.369+j*.104]];
      const rings = path.map(([px,py,pz],i) => {
        const a = path[max(0,i-1)], q = path[min(i+1,path.length-1)];
        const angle = atan2(q[1]-a[1],q[0]-a[0]), pitch = atan2(q[2]-a[2],hypot(q[1]-a[1],q[0]-a[0]));
        return Array.from({length:14},(_,k)=>{
          const u = .064*cos(k*TAU/14), v = .064*sin(k*TAU/14);
          return [px-u*sin(angle)-v*cos(angle)*sin(pitch),s*(py+u*cos(angle)-v*sin(angle)*sin(pitch)),b+pz+v*cos(pitch)];
        });
      });
      mGrid(m,rings,steel,19,(i,k)=>rings[i][k].map((p,t)=>p-[path[i][0],s*path[i][1],b+path[i][2]][t]),true);
      tube([x,.646,.273],[x,.701,.273],.078,carbon,1);
      tube([-.072,y,z],[-.026,y,z],.069,carbon,1);
    }
    // Wing tapered around the recessed outlet pair, clear of the tyre and stay.
    box(-2.024,s*.846,.322,.016,.148,.073,.016,carbon);
    for(const dy of [-.071,.071]) {
      mAt(m,0,s*(.846+dy),b+.323,2,-PI/2);
      mLathe(m,[[-2.096,.049],[-2.096,.06],[-2.083,.065],[-2.038,.066]],16,steel,19);
      mLathe(m,[[-2.092,0],[-2.092,.049],[-2.096,.049]],16,ink,1);
      mAt(m);
    }
    box(-.048,s*.804,-.224,.573,.249,.042,.02,carbon);
    box(-.048,s*1.055,-.214,.526,.01,.011,.006,gold);
    // Front splitter and its outboard vanes
    const splitter = (z,t,shade,mt) => mBlade(m,[[1.776,.37],[1.828,.899],[1.955,1.016],[2.12,.969],[2.25,.373]].map(([x,y])=>[x,s*y,b+z]),[0,0,1],t,shade,mt);
    splitter(-.204,.032,carbon,1);
    splitter(-.244,.009,gold,3);
    plate(.94,[[1.822,.006],[1.998,-.062],[2.122,-.206],[1.835,-.212]],.023,paint,8);
    plate(.966,[[1.856,-.048],[1.994,-.099],[2.028,-.141],[1.86,-.106]],.004,ink);
    for(let j=0;j<3;j++) plate(.666+j*.084,[[2.076,-.182],[1.876,-.103],[1.84,-.121],[1.84,-.187]],.012,steel,3);
    mAt(m,0,s*.392,0);
    loft([[1.445,.029,.152,.216],[1.658,.099,.063,.192],[1.864,.146,-.015,.145],[1.961,.134,-.027,.121]],carbon,1);
    mAt(m);
    for (let j=0;j<2;j++) {
      const y=.336+j*.115;
      tube([1.943,y,.053],[1.99,y,.053],.057,steel);
      tube([1.991,y,.053],[2.005,y,.053],.043,neon,4);
    }
    tube([1.96,.513,-.025],[2.178,.513,-.128],.021,amber,4);
    box(-1.945,s*.315,.333,.04,.195,.096,.033);
    for(const z of [.303,.366]) box(-1.988,s*.315,z,.01,.154,.016,.009,COL_RED,6);
    mAt(m,0,s*.281,b+.04,2,-PI/2);
    mLathe(m,[[-2.045,0],[-2.045,.102]],24,[1,.32,.045],11);
    mLathe(m,[[-2.045,.102],[-2.13,.134]],24,ink,1);
    mLathe(m,[[-2.13,.134],[-2.13,.161],[-2.09,.173]],24,COL_STEEL,3);
    mLathe(m,[[-2.09,.173],[-2.01,.167],[-2,.182],[-1.83,.184]],24,COL_IRON,3);
    mAt(m);
    mFlame(m,[-2.06,s*.281,b+.04],[-3.73,s*.281,b+.04],.091,[1,.38,.07]);
    box(-1.862,s*.53,.393,.032,.082,.062,.025);
    box(-1.898,s*.53,.393,.009,.054,.023,.008,COL_RED,6);
  }
  box(1.929,0,-.041,.051,.292,.115,.029,ink);
  for(let j=-3;j<=3;j++) box(1.986,j*.074,-.039,.021,.012,.091,.009,steel,3);
  box(1.99,0,.062,.019,.287,.012,.008,gold);
  for(let i=0;i<5;i++) box(-1.17-i*.143,0,.59-i*i*.004,.044,.276,.038,.019,carbon);
  for(let i=-2;i<=2;i++) box(-1.882,i*.167,-.166,.164,.019,.084,.012,ink);
  mArms(m,d,b,.35,.146);
  m.rearWidth = 1.18;
  return m;
}
function manticoraWheel(d) {
  const m=mNew(), h=d.tyreW, r=d.wheelR, a=.324, bronze=[.74,.34,.075];
  mLathe(m,[[-h,a],[-h,r-.065],[-h+.03,r-.018],[-h+.07,r],[-.105,r],[-.097,r-.015],[-.086,r-.015],[-.08,r],[-.013,r],[-.008,r-.018],[.008,r-.018],[.013,r],[.08,r],[.086,r-.015],[.097,r-.015],[.105,r],[h-.07,r],[h-.03,r-.018],[h,r-.065],[h,a]].map(([y,z])=>[y,z,.5+y/(2*h)]),48,[0,0,0],5);
  mLathe(m,[[-h,0],[-h,a],[h,a],[h,a-.031],[h-.111,a-.054],[h-.111,0]],40,COL_TRIM,1);
  mLathe(m,[[h,a],[h+.006,a-.01],[h,a-.022]],48,bronze,19);
  for(let k=0;k<7;k++) {
    mAt(m,0,h-.045,0,1,k*TAU/7);
    mBlade(m,[[.052,0,-.045],[.212,0,-.045],[.307,0,.056],[.294,0,.121],[.134,0,.036],[.053,0,.034]],[0,1,0],.028,COL_IRON,3);
    mBlade(m,[[.094,.031,-.04],[.207,.031,-.04],[.302,.031,.059],[.188,.031,-.006]],[0,1,0],.005,bronze,3);
    mCyl(m,[.224,-.008,.026],[.224,.036,.026],.012,.013,8,COL_STEEL,3);
  }
  mAt(m);
  mCyl(m,[0,h-.116,0],[0,h+.016,0],.118,.086,12,COL_IRON,3);
  mCyl(m,[0,h+.016,0],[0,h+.033,0],.061,.05,6,bronze,3);
  return m;
}
// Monster X. Body stations are measured above the resting axles.
function truckMesh(d) {
  const m = mNew(), b = d.wheelR - d.restZ + .128, paint = [1,1,1], ink = [.009,.013,.019], black = [.034,.042,.054], steel = [.22,.265,.32], alloy = [.49,.54,.56], stripe = [.89,.91,.85], amber = [1,.23,.023], ice = [.48,.87,1];
  const box = (x,y,z,h,w,t,r,c=black,mat=1) => mBox(m,x,y,b+z,h,w,t,r,c,mat);
  const pipe = (a,q,r,c=steel,mat=19,n=10) => mCyl(m,[a[0],a[1],a[2]+b],[q[0],q[1],q[2]+b],r,r,n,c,mat);
  const hull = (st,c=paint,mat=8) => mHull(m,st.map(([x,w,l,h,r])=>[x,[[0,b+l],[w-r,b+l],[w,b+l+r],[w,b+h-r],[w-r,b+h],[0,b+h]]]),c,mat);
  const skin = (st,c=paint,mat=8) => mLoft(m,st.map(([x,w,l,h,r])=>[x,w,b+l,b+h,r]),20,c,mat);
  skin([[-2.038,.71,.49,.935,6],[-1.81,.596,.422,1.016,6],[-.878,.631,.387,1.055,6],[-.483,.796,.303,1.103,6],[.358,.798,.303,1.095,6],[.884,.639,.396,1.111,6],[1.375,.617,.422,1.092,6],[1.796,.694,.466,1.005,6],[2.065,.72,.478,.913,6]]);
  hull([[1.92,.516,.293,.564,.081],[.71,.632,.205,.48,.074],[.48,.711,.098,.411,.077],[-.5,.711,.098,.411,.077],[-1.84,.54,.275,.547,.093]],black,1);
  // Low fastback cab, continuous windscreen and a slim roof visor.
  const glass = skin([[-.87,.633,.996,1.196,4],[-.601,.685,.981,1.427,4],[-.343,.699,.98,1.47,5],[.159,.688,1,1.457,5],[.494,.682,1.006,1.354,4],[.924,.598,1.011,1.061,3]],ink,2);
  skin([[-.79,.556,1.303,1.358,5],[-.581,.678,1.384,1.484,6],[-.279,.694,1.424,1.519,6],[.122,.681,1.418,1.502,6],[.363,.601,1.394,1.421,5]]);
  box(.254,0,1.459,.062,.509,.032,.016);
  for(let k=-2;k<=2;k++) box(.317,k*.18,1.46,.009,.075,.015,.006,abs(k)===2?amber:ice,4);
  // Downswept bonnet, twin intake and a narrow upright radiator.
  skin([[.82,.234,1.069,1.127,5],[1.12,.337,1.061,1.163,5],[1.54,.369,.997,1.12,5],[2.127,.29,.855,.94,5]]);
  box(1.272,0,1.159,.251,.217,.068,.036,black);
  skin([[.983,.136,1.121,1.182,4],[1.244,.236,1.156,1.277,5],[1.525,.246,1.148,1.298,6]],steel,24);
  box(1.533,0,1.222,.018,.218,.057,.015,ink);
  box(1.551,0,1.222,.008,.012,.057,.005,alloy,24);
  box(2.129,0,.68,.069,.376,.236,.043,black);
  box(2.202,0,.71,.011,.327,.184,.01,ink);
  for(let j=-4;j<=4;j++) box(2.219,j*.067,.711,.012,.013,.155,.009,steel,24);
  box(2.192,0,.91,.032,.362,.024,.016,steel,24);
  // Projecting brush guard, tied into the lower skid plate.
  box(2.046,0,.436,.152,.739,.084,.057,black);
  mAt(m,2.079,0,b+.293,1,.619);
  mBox(m,0,0,0,.064,.466,.235,.034,steel,24);
  for(let j=-2;j<=2;j++) mBox(m,.063,.133*j,0,.008,.027,.111,.007,ink,1);
  mAt(m);
  pipe([2.376,-.329,.732],[2.376,.329,.732],.039,black,1);
  pipe([2.351,-.329,.386],[2.351,.329,.386],.044,black,1);
  // Bed-mounted turbine with a recessed luminous throat and a stepped outer shroud.
  box(-1.404,0,1.022,.61,.619,.067,.041,ink);
  box(-1.534,0,1.108,.515,.402,.083,.045,steel,24);
  mAt(m,0,0,b+1.285,2,-PI/2);
  const turbine = (profile,c,mat=24) => mLathe(m,profile,32,c,mat);
  turbine([[-2.248,.229],[-2.21,.27],[-2.11,.284],[-2.06,.256],[-1.947,.26],[-1.899,.32],[-1.33,.32],[-1.082,.275],[-.898,.195],[-.898,0]],black,1);
  turbine([[-2.093,0],[-2.093,.204]],ice,20);
  turbine([[-2.093,.202],[-2.221,.199],[-2.249,.217],[-2.248,.23]],alloy);
  for(const x of [-2.204,-2.131,-1.994]) turbine([[x,.259],[x,.289],[x+.038,.289],[x+.04,.25]],steel);
  for(const x of [-1.87,-1.377]) turbine([[x,.311],[x,.34],[x+.069,.34],[x+.069,.311]],steel);
  for(let i=0;i<5;i++) turbine([[-1.757+i*.076,.319],[-1.741+i*.076,.33],[-1.716+i*.076,.33],[-1.7+i*.076,.319]],i===2?ice:steel,i===2?11:24);
  mAt(m);
  mFlame(m,[-2.11,0,b+1.285],[-4.09,0,b+1.285],.175,ice);
  box(-2.034,0,.782,.036,.694,.165,.027,black);
  box(-2.076,0,.791,.012,.366,.12,.01,ink);
  for(let k=-2;k<=2;k++) box(-2.091,0,.79+.043*k,.009,.347,.008,.005,steel,19);
  box(-2.033,0,.209,.108,.772,.075,.037,black);
  // Flat crown, radiused shoulders and a bevel along the outside edge.
  const half = [[0,.991],[.27,.986],[.35,.978],[.413,.96],[.476,.928],
    [.589,.845],[.641,.791],[.681,.72],[.719,.611],[.773,.428]];
  const inner = half.slice(1).reverse().map(([x,h]) => [-x,h]);
  const rear = inner.concat(half), front = inner.concat([[0,.991],[.146,.984],[.28,.955],[.416,.903],
    [.563,.825],[.661,.749],[.73,.65],[.784,.54],[.832,.416]]);
  for (const s of [-1,1]) {
    const bar = (a,q,r,c,t,n) => pipe([a[0],a[1]*s,a[2]],[q[0],q[1]*s,q[2]],r,c,t,n);
    const panel = (y,path,t,c,mt=1) => mBlade(m,path.map(([x,z])=>[x,y*s,b+z]),[0,s,0],t,c,mt);
    // Side glass surround and mirrors
    panel(.674,[[-.875,1.043],[-.782,1.325],[-.557,1.455],[-.426,1.454],[-.54,1.052]],.039,paint,8);
    // Follow the two long edges of the curved glass, ends tucked into
    // the roof and cowl, reveal closed on both sides.
    let pillar;
    for(const ring of glass.slice(11)){
      const [x,y,z]=ring[1], [,w,h]=ring[2];
      const roof = max(0,1-x/.27), cowl = max(0,(x-.82)/.104);
      const rise = .028 + .016*roof;
      const edge = (v,t,ny,nz) => mVert(m,x,s*(v-.054*roof*roof),t+(b+1.444-t)*roof*roof-.026*cowl,.46*nz,s*ny,.888*nz,paint,8);
      const row = [edge(y-.022,z-.021,1,0),edge(y+.022,z-.009,1,0),
        edge(y+.021,z+rise*.55,.84,.54),edge(w+.009,h+rise,.39,.92),
        edge(w-.017,h+rise-.004,-.18,.98),edge(w-.017,h-.014,-1,0)];
      if(pillar) for(let k=1;k<row.length;k++) mQuad(m,pillar[k-1],pillar[k],row[k],row[k-1]);
      pillar=row;
    }
    bar([-.702,.69,1.056],[.785,.595,1.063],.022,black,1);
    bar([.522,.653,1.139],[.52,.851,1.183],.022);
    box(.52,s*.881,1.193,.067,.106,.049,.032,black);
    box(.453,s*.881,1.193,.007,.072,.028,.005,alloy,24);
    // Twin arcade plasma pods sit on the bed rails, clear of the cabin.
    box(-1.397,s*.698,1.072,.476,.207,.069,.046,black);
    box(-1.318,s*.774,1.182,.313,.144,.082,.043,steel,24);
    box(-1.338,s*FROST_Y,1.32,.252,.117,.102,.025,black);
    // One local frame for the pod, anchored at the beam origin.
    mAt(m,FROST_X,s*FROST_Y,FROST_Z,1,FROST_PITCH);
    mBox(m,-1.11,0,-.172,.31,.149,.046,.023,steel,24);
    mLoft(m,[[-1.621,.104,-.098,.098,4],[-1.461,.176,-.149,.149,4],[-.944,.178,-.154,.154,4],[-.764,.145,-.12,.12,4]],16,paint,8);
    mBox(m,-1.622,0,0,.023,.099,.085,.02,ink,1);
    for(let k=-1;k<=1;k++) mBox(m,-1.647,0,k*.038,.006,.064,.009,.004,COL_RED,6);
    for(let k=0;k<3;k++) mBox(m,-1.346+k*.121,s*.176,0,.034,.009,.054,.008,black,1);
    const tube=(x,y,r,c,t)=>mCyl(m,[x,0,0],[y,0,0],r,r,16,c,t);
    tube(-.876,-.683,.132,black,1);
    tube(-.692,-.122,.081,steel,24);
    for(let k=0;k<3;k++) tube(-.631+k*.094,-.586+k*.094,.102,ink,1);
    tube(-.242,-.015,.105,black,1);
    tube(-.116,-.079,.109,amber,25);
    tube(-.017,-.011,.078,steel,24);
    tube(-.011,-.005,.059,ink,1);
    tube(-.005,0,.034,ice,20);
    mAt(m);
    bar([-1.866,.479,1.046],[-1.41,.266,1.361],.051,alloy,24);
    // Flares, ladder frame and twin coilovers
    for(const e of [-1,1]) {
      const axle = e*1.32, arch = e>0 ? front : rear, last = arch.length-1;
      let prev, liner;
      for(let j=0;j<=last;j++){
        const [u,h]=arch[j], [x0,h0]=arch[max(0,j-1)], [x1,h1]=arch[min(last,j+1)];
        const len=hypot(x1-x0,h1-h0), nx=e*(h0-h1)/len, nz=(x1-x0)/len;
        const x=axle+e*u, y=.632+.205*u*u+(e>0 ? .119*max(0,1-abs(u-.406)*2.1) : 0);
        const point = (w,r,ny,nr,c,t) => mVert(m,x+nx*r,s*w,b+h+nz*r,nx*nr,s*ny,nz*nr,c,t);
        const row = [point(.421,.039,-.12,.99,paint,8),point(.788,.111,0,1,paint,8),point(1.007,.106,.08,.997,paint,8),
          point(1.058,.069,.98,.2,paint,8),point(1.059,.019,1,0,paint,8),point(1.059,.019,1,0,black,1),
          point(1.06,-.022,.88,-.47,black,1),point(.421,-.022,0,-1,black,1)];
        const wall = [point(y,0,1,0,ink,1),mVert(m,x,s*y,b+.334,0,s,0,ink,1)];
        if(prev) {
          for(let k=1;k<row.length;k++) if(k!==5) mQuad(m,prev[k-1],prev[k],row[k],row[k-1]);
          mQuad(m,liner[0],liner[1],wall[1],wall[0]);
        }
        if(j===0 || j===last) {
          const cap = row.map(i => mVert(m,m.v[i*MV],m.v[i*MV+1],m.v[i*MV+2],0,0,-1,black,25));
          for(let k=1;k<cap.length-1;k++) mTri(m,cap[0],cap[k],cap[k+1]);
        }
        prev=row; liner=wall;
      }
      bar([axle,.654,.13],[axle,.654,1.014],.079,ink,1);
      bar([axle,.654,.883],[axle,.654,.96],.109,steel,24);
      for(let j=0;j<8;j++) bar([axle,.654,.195+j*.09],[axle,.654,.232+j*.09],.103,amber,25);
      bar([axle,.446,.14],[.213*e,.345,.216],.049,steel);
    }
    box(.003,s*.779,.665,.498,.061,.335,.06,paint,8);
    panel(.848,[[-.48,.42],[.455,.46],[.473,.589],[-.102,.918],[-.48,.921]],.006,black);
    for(let j=0;j<3;j++){
      const x=-.397+j*.192;
      panel(.86,[[x,.47],[x+.094,.47],[x+.316,.806-j*.075],[x+.209,.806-j*.075]],.006,j===0?stripe:amber,25);
    }
    box(-.346,s*.86,.934,.092,.017,.024,.01,black);
    box(0,s*.799,.253,.534,.183,.059,.036);
    bar([-.52,.997,.258],[.52,.997,.258],.03,steel);
    for(let j=-3;j<=3;j++) box(j*.118,s*.911,.319,.033,.066,.008,.005,steel,19);
    // Lenses and bezels on the same swept-back plane.
    const lens = (path,depth,t,c,mat) => mBlade(m,path.map(([w,h])=>
      [2.229-.37*(h-.69)-.177*(w-.35)+depth,s*w,b+h]),[1,0,0],t,c,mat);
    lens([[.312,.434],[.875,.434],[1.007,.856],[.321,.898]],-.087,.081,paint,8);
    lens([[.319,.648],[.867,.633],[.997,.874],[.32,.902]],.002,.019,ink,1);
    lens([[.367,.692],[.808,.683],[.891,.84],[.36,.856]],.024,.009,steel,24);
    lens([[.403,.714],[.777,.711],[.833,.812],[.399,.827]],.041,.009,[.47,.416,.289],4);
    lens([[.854,.68],[.886,.707],[.957,.844],[.922,.844]],.032,.009,[.53,.152,.011],4);
    bar([2.351,.329,.386],[2.376,.329,.732],.052,black,1);
    bar([2.376,.329,.732],[2.137,.329,.749],.041,black,1);
    bar([2.351,.329,.386],[2.085,.329,.398],.05,black,1);
    bar([2.368,.329,.611],[2.239,.892,.588],.036,black,1);
    bar([2.239,.892,.588],[2.221,.812,.402],.036,black,1);
    bar([2.221,.812,.402],[2.351,.329,.386],.041,black,1);
    // Rounded elbows close the visible pipe ends.
    for(const [x,w,h,r] of [[2.376,.329,.732,.055],[2.351,.329,.386,.055],[2.239,.892,.588,.039],[2.221,.812,.402,.043]]){
      mAt(m,x,s*w,b+h);
      mLathe(m,[[-r,0],[-.707*r,.707*r],[0,r],[.707*r,.707*r],[r,0]],10,black,1);
      mAt(m);
    }
    // Pair of inset trail lights.
    bar([2.28,.157,.628],[2.393,.157,.628],.092,ink,1,16);
    bar([2.391,.157,.628],[2.409,.157,.628],.078,steel,24,16);
    bar([2.409,.157,.628],[2.415,.157,.628],.055,[.54,.18,.021],4,16);
    for(const w of [.496,.588]) bar([2.424-.24*w,w,.394],[2.456-.24*w,w,.299],.02,amber,25);
    bar([2.337,.49,.299],[2.314,.594,.299],.021,amber,25);
    box(-2.051,s*.573,.79,.055,.158,.147,.034,ink);
    for(let j=0;j<3;j++) box(-2.115,s*(.48+j*.092),.803,.014,.032,.096,.012,COL_RED,6);
    box(-1.937,s*.623,.356,.105,.088,.178,.044,black);
    box(-2.121,s*.637,.222,.021,.091,.027,.011,amber,1);
    mAt(m,0,s*.362,b+.41,2,-PI/2);
    mLathe(m,[[-2.038,0],[-2.038,.085],[-2.194,.086]],20,ink,1);
    mLathe(m,[[-2.194,.086],[-2.194,.105],[-2.169,.119],[-1.794,.119]],20,steel,24);
    mAt(m);
  }
  m.guard = [1,-1].map(s => {
    const g=mNew(), y=s*(.654-abs(d.wy[0]));
    mCyl(g,[0,y,0],[0,y,.56],.044,.044,12,alloy,19);
    mCyl(g,[0,y-.095*s,0],[0,0,0],.1,.103,12,black,1);
    for(const q of [-1,1]) mCyl(g,[.061*q,y,.012],[.306*q,y-.325*s,.36],.048,.042,10,steel,19);
    return scaleCarMesh(g, d.modelScale);
  });
  return scaleCarMesh(m, d.modelScale, -d.restZ);
}
function truckWheel(d) {
  const m=mNew(), r=d.wheelR, h=d.tyreW, rubber=[.014,.016,.018], iron=[.085,.103,.128], alloy=[.424,.466,.507], orange=[.95,.26,.043];
  const tire = [[.227,.346],[.307,.382],[.335,.485],[.328,.564],[.302,.646],[.236,.675],[0,.682]];
  mLathe(m,tire.slice(0,-1).map(([y,z])=>[-y,z]).concat(tire.slice().reverse()).map(([y,z])=>[y,z,.5+y/(2*h)]),48,rubber,1);
  for(let j=0;j<20;j++) {
    for(const s of [-1,1]) {
      mAt(m,0,0,0,1,(j+s*.115)*TAU/20);
      mBlade(m,[[-.046,0,r-.036],[.068,0,r-.036],[.147,s*.245,r-.036],[.025,s*.249,r-.036]],[0,0,1],.033,rubber,1);
      mBox(m,.081,s*.284,r-.097,.059,.05,.082,.021,rubber,1);
    }
  }
  mAt(m);
  mLathe(m,[[-.238,0],[-.238,.351],[.307,.351],[.318,.334],[.3,.278],[.142,.268],[.142,0]],40,iron,19);
  mLathe(m,[[.305,.359],[.325,.35],[.327,.323],[.307,.312]],48,orange,24);
  for(let j=0;j<8;j++){
    mAt(m,0,0,0,1,j*PI/4);
    mBlade(m,[[.085,.25,-.032],[.29,.25,-.079],[.29,.25,.079],[.085,.25,.032]],[0,1,0],.034,alloy,19);
    mBox(m,.204,.285,0,.048,.009,.02,.008,iron,1);
    for(const a of [-.066,.066]) mCyl(m,[.327,.324,a],[.327,.34,a],.011,.011,6,alloy,19);
  }
  mAt(m);
  mCyl(m,[0,.137,0],[0,.322,0],.134,.119,12,iron,19);
  mCyl(m,[0,.32,0],[0,.349,0],.077,.072,8,orange,24);
  mCyl(m,[0,.348,0],[0,.363,0],.049,.042,6,iron,1);
  return scaleCarMesh(m, d.modelScale);
}
// Doom Driver: low sled with four separate lift pods.
const DEVIL_TIP = [.058, 0, 1.695];
function devilMesh(d) {
  const m=mNew(), g=-d.restZ, paint=[1,1,1], ink=[.009,.013,.024], carbon=[.035,.046,.069],
    steel=[.28,.345,.406], chrome=[.67,.73,.78], gold=[1,.406,.046], arc=[.045,.52,1], lamp=[.62,.83,1];
  const box=(x,y,z,h,w,t,r,c=carbon,mat=1)=>mBox(m,x,y,g+z,h,w,t,r,c,mat);
  const loft=(y,st,c=paint,mat=8,n=20)=>{
    mAt(m,0,y,g); const rows=mLoft(m,st,n,c,mat); mAt(m); return rows;
  };
  const axial=(y,z,profile,c,mat=24,n=24)=>{
    mAt(m,0,y,g+z,2,-PI/2); mLathe(m,profile,n,c,mat); mAt(m);
  };
  // One continuous shell from the rear deck to the arched nose.
  loft(0,[[-2.06,.43,.399,.642,4],[-1.53,.81,.288,.714,4],[-.18,.805,.335,.651,4],[1.3,.773,.311,.615,4],[2.012,.548,.398,.58,5]],carbon,1);
  const deck=loft(0,[[-1.835,.738,.518,.986,5],[-1.516,.813,.501,1.065,4],[-.88,.782,.445,1.133,4],
    [-.24,.744,.48,1.118,4],[.245,.706,.473,1.045,3.55],[.55,.69,.467,1.054,2.7],
    [.986,.689,.47,1.111,2.14],[1.427,.706,.453,1.088,2.04],[1.815,.676,.46,1.015,2],
    [1.928,.636,.466,.957,2.06],[2.002,.593,.478,.898,2.1]],paint,8,28);
  // Pinstripes sample the facets of the bonnet, tapering at both ends.
  for(const s of [-1,1]) {
    const stripe=deck.slice(19,-1).map((row,i)=>{
      const t=i/(deck.length-21), flare=sin(PI*t)**.62, centre=.42+.81*t;
      return [centre-.38*flare,centre+.05*flare,centre+.14*flare,centre+.31*flare].map(q=>{
        const j=floor(q), a=row[7-s*j], b=row[7-s*(j+1)];
        return [a[0],mix(a[1],b[1],q-j),g+mix(a[2],b[2],q-j)+.004];
      });
    });
    for(const k of [0,2])mGrid(m,stripe.map(r=>r.slice(k,k+2)),k?gold:ink,25,()=>[0,0,1]);
  }
  // Wrap the glass around both sides, sweeping the painted roof down to the deck.
  const cab=[
    [-1.205,.287,1.062],[-1.073,.404,1.148],[-.925,.498,1.253],[-.778,.571,1.343],
    [-.631,.601,1.406],[-.459,.615,1.439],[-.279,.607,1.449],[-.132,.59,1.443],
    [-.03,.572,1.419],[.108,.548,1.354],[.231,.512,1.251],[.331,.455,1.132],[.419,.362,1.023]
  ];
  for(const s of [-1,1]){
    const rows=cab.map(([x,w,h])=>{
      const low=1.078-.101*max(x+.21,0), rise=max(.01,h-low);
      const point=(y,v)=>[x,s*w*y,g+low+rise*v];
      return [[x,s*.81*w,g+.91],point(.968,-.13),point(1,.17),point(.992,.4),point(.951,.614),
        point(.854,.794),point(.726,.894),point(.54,.955),point(.285,.99),point(0,1)];
    });
    // Paint and visor share a curved seam and its rounded rear corners.
    const edge=[4.08,3.71,3.34,3.21,3.44,4.47,6.53,7.99,8.52,8.72];
    const skin=rows.map((row,i)=>row.map((_,j)=>{
      const u=i<6 ? edge[j]*i/6 : mix(edge[j],12,(i-6)/6), k=min(11,floor(u));
      return rows[k][j].map((v,n)=>mix(v,rows[k+1][j][n],u-k));
    }));
    const normal=(i,j)=>[0,s*(9-j),j];
    mGrid(m,skin.slice(0,7),paint,8,normal);
    mGrid(m,skin.slice(6),ink,2,normal);
  }
  // Carry the arch into the two fenders and turn the lower edge under the bumper.
  const rim=deck.at(-1).map(([x,y,z])=>[x,y,g+z]);
  const frame=(x,w,top,base)=>rim.map(([,y,z],i)=>{
    const u=y/.593, h=(z-g-.688)/.21;
    return [x-.038*u*u,w*u,g+(i<=14 ? mix(base,top,h) : base+.178*max(-1,h*5.5))];
  });
  const nose=(a,c,mat)=>mGrid(m,a,c,mat,(_,i)=>[1,rim[i][1],(rim[i][2]-g-.688)*3],true);
  const lip=frame(2.093,.611,.869,.621), bevel=frame(2.109,.598,.843,.611);
  const inset=frame(2.104,.567,.815,.606), face=frame(2.07,.545,.788,.606);
  nose([rim,lip,bevel],paint,8);
  nose([bevel,inset],carbon,1);
  nose([inset,face],carbon,24);
  mGrid(m,[face.slice(0,15),[face[0],...face.slice(14).reverse()]],ink,1,()=>[1,0,0]);
  for(const s of [-1,1]){
    const contact=(profile,c,mat=24)=>axial(.259*s,.622,profile,c,mat,12);
    contact([[2.035,.112],[2.102,.112],[2.127,.092],[2.127,.066]],carbon,1);
    contact([[2.125,.081],[2.149,.081],[2.158,.071],[2.158,0]],steel);
    contact([[2.128,.083],[2.138,.083]],arc,20);
    box(2.183,s*.259,.622,.042,.062,.047,.012,ink);
    box(2.202,s*.259,.622,.045,.045,.031,.009,steel,24);
    box(2.249,s*.259,.622,.004,.032,.011,.003,gold,24);
    for(const z of [.57,.669])axial(.422*s,z,[[2.039,.014],[2.069,.014],[2.069,0]],steel,24,8);
  }
  for(const y of [-.066,0,.066])box(2.075,y,.644,.012,.013,.069,.006,carbon);
  loft(0,[[1.81,.92,.306,.523,5],[2.081,.871,.321,.499,6],[2.187,.635,.358,.493,7],[2.242,.29,.404,.479,5]],paint,8,16);
  // Narrow pedestal under the aerial. The return loom bends back to the deck.
  box(-1.319,0,1.066,.196,.153,.065,.028,carbon);
  box(-1.319,0,1.306,.085,.098,.208,.018,steel,24);
  box(-1.319,0,1.481,.112,.127,.072,.026,carbon);
  box(-1.432,0,1.477,.008,.081,.013,.006,COL_RED,6);
  box(-1.797,0,.95,.126,.159,.094,.035,carbon);
  box(-1.797,0,1.035,.093,.132,.022,.012,steel,24);
  const [tip,,axis]=DEVIL_TIP;
  const coil=(profile,c,mat=24,n=12)=>axial(0,axis,profile,c,mat,n);
  coil([[-1.525,0],[-1.525,.119],[-1.474,.16],[-1.183,.16],[-1.16,.176],[-.905,.176],[-.856,.135],[-.856,0]],carbon,1);
  coil([[-1.553,.069],[-1.553,.1],[-1.513,.133],[-1.486,.136]],steel);
  const loom=[[-1.51,axis],[-1.646,1.707],[-1.736,1.706],[-1.808,1.679],[-1.862,1.619],[-1.887,1.542],[-1.879,1.453],[-1.817,1.261],[-1.797,1.157],[-1.797,1.038]];
  for(let i=-1;i<=1;i++){
    const rings=loom.map(([x,z],k)=>{
      const [a,b]=loom[max(0,k-1)], [u,v]=loom[min(loom.length-1,k+1)], l=hypot(u-a,v-b);
      return Array.from({length:8},(_,j)=>{
        const t=j*TAU/8, r=.031*sin(t);
        return [x+r*(b-v)/l,.063*i+.031*cos(t),g+z+r*(u-a)/l];
      });
    });
    mGrid(m,rings,i?carbon:ink,24,(k,j)=>rings[k][j].map((v,a)=>v-[loom[k][0],.063*i,g+loom[k][1]][a]),true);
  }
  for(const [x,z,a] of [[-1.687,1.706,PI/2],[-1.884,1.51,0],[-1.805,1.191,-.17]]){
    mAt(m,x,0,g+z,1,a);
    mBox(m,0,0,0,.042,.105,.017,.012,steel,24);
    mAt(m);
  }
  for(let j=0;j<5;j++){
    const x=-1.172+j*.055;
    coil([[x,.164],[x+.006,.19],[x+.031,.19],[x+.037,.165]],j===4?gold:steel,j===4?25:24);
  }
  // Open resonators around a tapered, luminous aerial.
  coil([[-.868,.138],[-.81,.117],[-.783,.082],[-.783,0]],steel);
  coil([[-.795,.086],[-.46,.057],[tip-.048,.019],[tip,.012],[tip,0]],arc,20,20);
  for(let j=0;j<3;j++){
    const x=-.692+j*.294, r=.193-j*.039, w=.026-j*.003;
    coil([[x-w,r],[x-w*.6,r+w],[x+w*.5,r+w],[x+w,r],[x+w*.5,r-w],[x-w*.6,r-w],[x-w,r]],steel,24,24);
    coil([[x-w*.4,r+w],[x-w*.3,r+w+.003],[x+w*.17,r+w+.003],[x+w*.27,r+w]],chrome,24,24);
    for(let s=0;s<3;s++){
      mAt(m,0,0,g+axis,0,TAU*s/3);
      mBox(m,x,0,-r*.5,.011,.009,r*.5,0,steel,24);
      mAt(m);
    }
  }
  // Recessed rectangular twin drives over a finned lower valance.
  loft(0,[[-2.112,.519,.396,.586,5],[-2.024,.62,.357,.621,5],[-1.714,.637,.348,.73,4]],ink,1,16);
  for(let i=-5;i<=5;i++){
    const y=i*.092, h=.422+.001*i*i;
    mBlade(m,[[-2.148,y,g+h],[-2.124,y,g+.56],[-2.058,y,g+.557],[-2.079,y,g+h-.012]],[0,1,0],.011,[.067,.084,.114],24);
  }
  // The aft skin folds down from the engine deck and into both sockets.
  const outline=[[0,.561],[.165,.556],[.533,.558],[.651,.607],[.676,.802],[.568,.863],[.164,.902],[0,.91]];
  const aftX=(y,z)=>-2.13+.14*y*y-.21*(z-.735);
  const contour=side=>outline.map(([y,z])=>[aftX(y,z),side*y,g+z]);
  // Match the deck's 28 vertices and its tangent at the join, starting at bottom centre.
  const edge=[...contour(1),...contour(-1).slice(1,-1).reverse()];
  const stern=edge.flatMap((p,i)=>[p,p.map((v,k)=>(v+edge[(i+1)%edge.length][k])*.5)]);
  const seam=stern.map((_,i)=>deck[0][(i+21)%28].map((v,k)=>k===2?v+g:v));
  const tangent=seam.map((p,i)=>p.map((v,k)=>v+deck[0][(i+21)%28][k]-deck[1][(i+21)%28][k]));
  mGrid(m,[stern,stern.map(([x,y,z])=>[x+.053,y*1.053,z+(z-g-.73)*.126]),tangent,seam],
    paint,8,(_,i)=>[0,stern[i][1],stern[i][2]-g-.73],true);
  mAt(m,-2.131,0,g+.73,1,-.207);
  for(let j=-1;j<=1;j++) mBox(m,0,0,.043*j,.009,.093+j*.012,.01,.006,ink,1);
  mAt(m);
  for(let i=0;i<3;i++) box(-1.406,0,1.216+.058*i,.005,.06,.009,.004,ink);
  for(const s of [-1,1]){
    const panel=(y,path,t,c,mat=1)=>mBlade(m,path.map(([x,z])=>[x,y*s,g+z]),[0,s,0],t,c,mat);
    const yJet=.36*s;
    const path=[[-1,-.68],[-.83,-1],[.83,-1],[1,-.68],[1,.68],[.83,1],[-.83,1],[-1,.68]];
    const lip=(depth,w,h)=>path.map(([u,v])=>{
      const y=yJet+s*(u*w+.017*v), z=.726+v*h;
      return [aftX(y,z)+depth,y,g+z];
    });
    const rim=(a,b,c,mat)=>mGrid(m,[a,b],c,mat,()=>[-1,0,0],true);
    const socket=lip(0,.222,.111), outer=lip(.021,.205,.098), inner=lip(.014,.177,.076);
    rim(contour(s),socket,paint,8);
    rim(socket,outer,carbon,24);
    rim(outer,inner,steel,24);
    const throat=lip(.052,.159,.059);
    rim(inner,throat,ink,1);
    rim(throat,throat.map(([,y,z])=>[-1.994,y,z]),ink,1);
    box(-1.991,yJet,.726,.013,.183,.09,.009,ink);
    for(let k=-1;k<=1;k++) box(-2.021,yJet+s*.009*k,.726+k*.035,.018,.15,.011,.005,[.042,.23,.84],11);
    mFlame(m,[-2.047,yJet,g+.726],[-3.73,yJet,g+.726],.068,arc);
    // The lower fairing rises into one sill between the two lift fields.
    const skirt=[[.321,.114,.426,.531,3],[.77,.273,.283,.402,4],[1.382,.302,.242,.355,5],
      [1.822,.268,.268,.389,5],[2.012,.192,.307,.474,4]];
    loft(.836*s,[...skirt.map(([x,...p])=>[-x,...p]).reverse(),
      [-.15,.077,.456,.548,3],[0,.063,.461,.55,3],[.15,.077,.456,.548,3],...skirt],paint,8,16);
    for(const dir of [-1,1]) {
      const pod=(st,c,mat)=>loft(.836*s,(dir<0 ? st.reverse() : st).map(([x,...p])=>[dir*x,...p]),c,mat,16);
      pod([[.467,.093,.376,.493,3],[.864,.215,.22,.337,4],[1.569,.235,.215,.301,4],[1.93,.16,.263,.406,3]],ink,1);
      pod([[.412,.084,.422,.58,3],[.712,.201,.356,.598,3],[1.353,.229,.302,.636,3],[1.83,.204,.344,.625,3],[1.987,.171,.402,.585,3]],ink,1);
      pod([[.453,.084,.461,.537,2],[.77,.286,.368,.595,2],[1.365,.324,.306,.633,2],[1.774,.289,.329,.638,2],[1.982,.147,.419,.557,2]],arc,26);
    }
    for(const y of [.765,.907]) axial(y*s,.389,[[-2.019,0],[-2.019,.017],[-2.011,.023]],carbon,24,8);
    // One fender from tail light to headlight, rolled rear lip
    // tapered into a narrow waist below the door vents.
    // x, half width, underside, crown, lateral extension, outer edge height
    const shoulder=[
      [-2.048,.221,.564,.818,0,.641],[-2.033,.249,.564,.847,.009,.61],[-1.987,.277,.565,.893,.031,.581],
      [-1.912,.306,.566,.951,.076,.579],[-1.804,.333,.569,1.005,.136,.604],[-1.69,.351,.571,1.038,.192,.643],
      [-1.56,.36,.573,1.067,.238,.694],[-1.402,.363,.574,1.083,.26,.727],[-1.242,.358,.573,1.082,.255,.741],
      [-1.128,.349,.571,1.068,.231,.742],[-1.052,.338,.568,1.051,.21,.738],[-.909,.311,.563,1.012,.163,.724],
      [-.731,.268,.554,.94,.098,.699],[-.575,.218,.545,.855,.048,.666],[-.452,.182,.535,.769,.017,.637],
      [-.349,.15,.528,.684,0,.609]
    ].map(([x,w,low,high,flare,edge])=>{
      // Soft ridge above the field, blended into the light and the sill.
      const f=sstep(0,.176,flare);
      const pt=(y,h,k=0)=>[x,s*(.822+w*y+flare*k),g+mix(low,high,h)];
      const lip=(y,h,k)=>[x,s*(.822+w*y+flare*k),g+mix(edge,high,h)];
      const under=(y,h,k)=>[x,s*(.822+w*y+flare*k),g+mix(low,edge,h)];
      return [pt(-1,.52),pt(-.98,.8),pt(-.84,.933),pt(-.6,.982),pt(-.29,.998),pt(-.145,.9995),
        pt(0,1),lip(.33,.945,.008),lip(.57,.799,.017),lip(.711,.642-.089*f,.025),
        lip(.762,.535-.125*f,.035),lip(.79,.48-.116*f,.073),lip(.966,.189-.053*f,.68),
        lip(1,0,1),under(.994,.74+.084*f,.988),under(.978,.48+.331*f,.741),
        under(.934,.23+.531*f,.47),under(.89,.11+.561*f,.17),under(.824,.047+.46*f,.062),
        pt(.72,.018),pt(.51,0),pt(-.59,0),pt(-.89,.077),pt(-.982,.223)];
    });
    const front=mLoftRows([[-.349,.156,.528,.684,3],[-.216,.11,.522,.598,3],[-.063,.079,.52,.569,3],
      [.094,.073,.525,.592,3],[.257,.09,.534,.651,3],
      [.625,.235,.545,.773,3],[1.176,.298,.565,.899,4],[1.762,.292,.572,.871,4],[2.087,.199,.541,.706,4]],24);
    let prev;
    const last=shoulder.at(-1);
    for(const row of front.slice(1)){
      // Blend the rolled lip into the round sill, keeping the same winding.
      shoulder.push(row.map((_,j)=>{
        const q=(36-j)%24, [x,y,z]=row[q], [,y0,z0]=front[0][q], t=sstep(-.349,-.132,x);
        return [x,mix(last[j][1]+s*(y-y0),s*(.816+y),t),mix(last[j][2]+z-z0,g+z,t)];
      }));
      const [x,w,z]=row[0], [,v,h]=row[1];
      if(x<.54 || x>=1.99)continue;
      const t=clamp((x-.54)/1.52,0,1), a=.64-.43*t, taper=clamp((x-.61)*3,0,1);
      const mark=(f,c)=>mVert(m,x,s*(.821+mix(w,v,f)),g+mix(z,h,f),0,s,.28,c,25);
      const strip=[mark(.07,ink),mark(mix(.07,a,taper),ink),mark(mix(.07,a+.02,taper),gold),mark(mix(.07,a+.1+.17*t,taper),gold)];
      if(prev)for(let k=0;k<4;k+=2)mQuad(m,prev[k],prev[k+1],strip[k+1],strip[k]);
      prev=strip;
    }
    mGrid(m,shoulder,paint,8,(i,j)=>{
      const row=shoulder[i], a=row[(j+row.length-1)%row.length], b=row[(j+1)%row.length];
      return [0,s*(a[2]-b[2]),s*(b[1]-a[1])];
    },true);
    for(const dir of [-1,1]){
      const row=dir<0?shoulder[0]:shoulder.at(-1);
      const centre=mVert(m,row[0][0],(row[0][1]+row[12][1])/2,(row[6][2]+row[18][2])/2,dir,0,0,paint,8);
      const ends=row.map(p=>mVert(m,...p,dir,0,0,paint,8));
      ends.forEach((v,i)=>mTri(m,centre,v,ends[(i+1)%ends.length]));
    }
    // Arched dorsal scoops with a forward intake and short ribs on the trailing face.
    loft(.766*s,[[-1.411,.147,.469,.723,4],[-.709,.145,.427,.632,4],[.088,.109,.424,.515,3],[.884,.147,.451,.619,3]],steel,24,12);
    loft(.742*s,[[-2.03,.057,.761,.917,3],[-1.907,.072,.85,1.244,3],[-1.779,.089,.924,1.323,3],[-1.32,.095,.933,1.304,3],[-1.045,.093,.928,1.237,3],[-.862,.09,.889,1.097,3],[-.634,.06,.813,.91,3]],paint,8,16);
    mAt(m,-.871,.742*s,g+1.081,1,-.785);
    mBox(m,-.016,0,0,.046,.074,.157,.021,carbon,1);
    mBox(m,.032,0,0,.007,.063,.142,.006,ink,1);
    for(let k=-2;k<=2;k++) mBox(m,.043,0,k*.051,.011,.062,.008,.005,steel,24);
    mAt(m);
    for(let i=0;i<4;i++){
      const z=1.006+i*.059;
      box(-1.976+i*.022,.742*s,z,.045,.052,.009,.007,steel,24);
    }
    // A slim, swept lens with separate brake segments.
    const lens=(x,points,t,c,mat)=>mBlade(m,points.map(([y,z])=>[x,s*y,g+z]),[-1,0,0],t,c,mat);
    lens(-2.049,[[.603,.709],[.672,.768],[.914,.767],[1.046,.719],[.938,.666],[.678,.659]],.015,ink,1);
    lens(-2.066,[[.621,.71],[.683,.75],[.91,.751],[1.026,.717],[.933,.681],[.686,.675]],.006,[.19,.006,.005],1);
    for(let j=0;j<4;j++){
      const y=.673+.078*j, z=.712+.002*j, h=j===3?.023:.033;
      lens(-2.074,[[y,z-h],[y+.021,z+h],[y+.083,z+h],[y+.062,z-h]],.004,COL_RED,6);
    }
    box(2.075,s*.816,.63,.033,.183,.068,.025,ink);
    for(let j=-1;j<=1;j++) box(2.11,s*(.816+.106*j),.633,.009,.044,.023,.008,lamp,4);
    // Keep the cooling vanes seated in the sloped deck.
    mAt(m,-1.47,.446*s,g+1.025,1,-.133);
    mBox(m,0,0,-.035,.307,.118,.089,.029,ink,1);
    for(let i=-2;i<=2;i++) mBox(m,i*.106,0,.054,.032,.092,.017,.009,steel,24);
    mAt(m);
    panel(.727,[[-.633,.615],[-.438,.87],[.171,.815],[.037,.566]],.051,carbon);
    panel(.78,[[-.525,.65],[-.4,.833],[.106,.788],[-.006,.606]],.006,ink);
    for(let i=0;i<4;i++){
      const x=-.503+i*.128;
      panel(.789,[[x,.65-.011*i],[x+.051,.645-.011*i],[x+.156,.821-.011*i],[x+.107,.825-.011*i]],.008,steel,24);
    }
    box(2.061,.984*s,.632,.026,.022,.035,.01,gold,4);
    // Each bow leaves the sloping hood side and sinks into the front fender.
    for(let i=0;i<3;i++) {
      const x=.986+.213*i, z=.861-i*.014;
      const rings=Array.from({length:13},(_,j)=>{
        const a=PI*j/12;
        return Array.from({length:10},(_,k)=>{
          const t=TAU*k/10, r=.033*cos(t);
          return [x-.071*cos(a)+.031*sin(t),s*(.613-(.176+r)*cos(a)-.012*sin(t)),
            g+z+(.184+r)*sin(a)-.085*max(0,-cos(a))**2];
        });
      });
      mGrid(m,rings,chrome,19,(j,k)=>[sin(TAU*k/10),-s*cos(PI*j/12)*cos(TAU*k/10),sin(PI*j/12)*cos(TAU*k/10)],true);
    }
  }
  return scaleCarMesh(m, d.modelScale, -d.restZ);
}
// Raised V8 coupe. Heights measured from the axle at rest.
function mustangMesh(d) {
  const drop=.12, g=d.wheelR-d.restZ-drop;
  const m=mNew(), paint=[1,1,1], ink=[.009,.011,.014], tyre=[.027,.03,.034], iron=[.111,.118,.128], steel=[.39,.4,.415], bright=[.68,.67,.625];
  const box=(x,y,z,h,w,t,r,c=ink,mat=1)=>mBox(m,x,y,z+g,h,w,t,r,c,mat);
  const blade=(p,n,t,c=paint,mat=8)=>mBlade(m,p.map(([x,y,z])=>[x,y,z+g]),n,t,c,mat);
  const rod=(a,b,r,c=steel,mat=19,n=10)=>mCyl(m,[a[0],a[1],a[2]+g],[b[0],b[1],b[2]+g],r,r,n,c,mat);
  const line=(p,...args)=>p.slice(1).forEach((q,i)=>rod(p[i],q,...args));
  const grid=(rows,n,c=paint,mat=8)=>mGrid(m,rows.map(row=>row.map(([x,y,z])=>[x,y,z+g])),c,mat,()=>n);
  const axial=(y,z,prof,c,mat=19)=>{
    mAt(m,0,y,g+z,2,-PI/2); mLathe(m,prof,24,c,mat); mAt(m);
  };
  // Each cross section runs from the wheel opening over the hip to the bonnet.
  const rear=d.wx[2], front=d.wx[0];
  const arc=[[-.574,.035],[-.562,.238],[-.541,.375],[-.503,.461],[-.438,.526],[-.343,.576],[-.24,.61],[-.12,.632],[0,.639],[.12,.632],[.24,.61],[.343,.576],[.438,.526],[.503,.461],[.541,.375],[.562,.238],[.574,.035]];
  const sections=[[-1.987,.31],[-1.949,.206],[-1.864,.158],[-1.71,.122],
    ...arc.map(([x,z])=>[x+rear,max(z,-x*.196)]),[-.397,.012],[-.242,-.004],[.149,-.009],[.473,0],[.641,.008],
    ...arc.map(([x,z])=>[x+front,max(z,x*.246)]),[2.023,.151],[2.102,.196],[2.14,.284]];
  const bump=(x,r)=>max(0,1-(x/r)**2)**2;
  const section=([x,z])=>{
    const a=bump(x-rear,.981), b=bump(x-front,.94), f=max(x-1.42,0), r=max(-x-1.46,0);
    const h=.717+.056*a+.017*b-.154*f*f-.061*r*r, w=.916+.062*a+.048*b-.088*f*f-.195*r*r;
    const lip=.031*(a+b), arch=.031*min(1,z*4), l=min(h-.062,z+.037), waist=.09*max(0,1-z*2.7);
    return [[w-.047-waist,z],[w-.009-waist,z+.004],[w+arch-waist,z+.026],[w+arch-.002-waist*.72,l],
      [w+.003,mix(l,h-.055,.45)],[w+.006,h-.055],[w+.006,h-.048],[w-.009,h-.041],
      [w-.027,h-.012],[w-.065,h+.021+lip],[w-.122,h+.033+lip],[w-.143,h+.032+lip],
      [w-.186,h+.016],[.582,h+.014],[.392,h+.025],[0,h+.033]];
  };
  const rows=sections.map(section);
  for(const s of [-1,1]){
    const edge=(i,k)=>[sections[i][0],rows[i][k][0]*s,rows[i][k][1]];
    const strip=(a,b,n,c,mat)=>grid(rows.map((row,i)=>row.slice(a,b+1).map((_,k)=>edge(i,a+k))),n,c,mat);
    strip(0,3,[0,s,-.35]); strip(3,6,[0,s,0]); strip(6,11,[0,s,1]); strip(11,15,[0,0,1]);
    // Dark returns behind the flared openings, and a continuous folded shoulder seam.
    grid(sections.map(([x,z],i)=>[edge(i,0),[x,.476*s,z-.009]]),[0,0,-1],tyre,1);
    grid(sections.map(([x,z],i)=>[[x,(rows[i][6][0]+.003)*s,rows[i][6][1]],[x,(rows[i][6][0]+.004)*s,rows[i][6][1]-.009]]),[0,s,0],iron,19);
    // Bridge the rolled edge to the inset dark end panel.
    for(const i of [0,sections.length-1]){
      const x=sections[i][0];
      const rim=rows[i].map((_,k)=>edge(i,k));
      const pole=mVert(m,x,0,g+.481,sign(x),0,0,paint,8);
      let prev;
      for(const [u,y,z] of rim){
        const id=mVert(m,u,y,g+z,sign(x),0,0,paint,8);
        if(prev!==undefined) mTri(m,pole,prev,id);
        prev=id;
      }
    }
    // Door shut lines follow the taper from sill to window.
    for(const x of [-.397,.641]){
      const i=sections.findIndex(q=>q[0]===x);
      grid(rows[i].slice(2,12).map((_,k)=>[-.005,.005].map(off=>{
        const [,y,z]=edge(i,k+2);return [x+off,y+s*.004,z+.003];
      })),[0,s,.3],tyre,1);
    }
    box(.145,s*.803,.019,.614,.041,.046,.02,iron,19);
    box(.134,s*.846,.055,.589,.016,.012,.004,steel,19);
    // Hood and deck panel gaps trace the inboard edge of each raised fender.
    for(const dir of [-1,1]){
      const path=sections.flatMap(([x],i)=>dir*x>(dir<0?1.27:.565)?[edge(i,12)]:[]);
      grid(path.map(([x,y,z])=>[[x,y,z+.003],[x,y-.012*s,z+.003]]),[0,0,1],iron,1);
    }
    box(-.242,s*.924,.565,.078,.013,.028,.012,ink);
    box(-.241,s*.94,.574,.068,.011,.013,.009,bright,3);
  }
  box(.077,0,.345,1.946,.497,.338,.082,tyre);
  // Swept cabin with a broad sail panel. Glass and reveals share a curved skin.
  const cabin=[[-1.437,.724,.709,.777],[-1.249,.739,.734,.851],[-1.074,.744,.748,.964],[-.858,.691,.724,1.112],[-.692,.654,.716,1.164],[-.476,.647,.709,1.183],[-.148,.643,.704,1.186],[.059,.641,.703,1.166],[.177,.661,.702,1.108],[.37,.717,.7,.934],[.586,.77,.703,.749]];
  const skin=cabin.map(([x,w,l,h])=>{
    const half=[[0,h],[.51*w,h-.005],[.81*w,h-.019],[.91*w,h-.032],[w-.018,h-.053],[w,h-.069],[.769,l-.05]];
    return half.slice(1).reverse().map(([y,z])=>[x,-y,z]).concat(half.map(([y,z])=>[x,y,z]));
  });
  const panel=(a,b,i,j,n,c,mat)=>grid(skin.slice(a,b+1).map(row=>row.slice(i,j+1)),n,c,mat);
  for(const [a,b,dir] of [[0,1,0],[1,3,-1],[3,8,0],[8,10,1]]){
    const n=[dir,0,1];
    if(!dir) panel(a,b,1,11,n);
    else {
      panel(a,b,3,9,n,ink,2);
      panel(a,b,1,3,n); panel(a,b,9,11,n);
      for(const i of [a,b]) line(skin[i].slice(3,10),.011,steel);
      for(const i of [3,9]) line(skin.slice(a,b+1).map(r=>r[i]),.013,bright);
    }
  }
  panel(0,10,0,1,[0,-1,.3]); panel(0,10,11,12,[0,1,.3]);
  for(const s of [-1,1]){
    const side=[0,s,0];
    const pane=[[-.945,.827],[-.681,1.054],[-.53,1.106],[-.443,1.116],[.046,1.093],[.12,1.061],[.431,.812],[.395,.777],[-.397,.776]];
    const win=([x,z])=>[x,s*(.773-(z-.77)*.367),z];
    blade(pane.map(win),side,.017,ink,2);
    const seal=pane.concat([pane[0]]).map(win);
    line(seal,.022,tyre,1); line(seal.map(([x,y,z])=>[x,y+.018*s,z]),.012,bright);
    line([[-.431,.778],[-.475,1.113]].map(win).map(([x,y,z])=>[x,y+.018*s,z]),.014,steel);

    rod([.393,.766*s,.785],[.405,.922*s,.841],.014,steel);
    rod([.39,.945*s,.859],[.437,.945*s,.859],.063,steel,19,16);
    rod([.385,.945*s,.859],[.39,.945*s,.859],.051,iron,19,16);
    for(let i=0;i<3;i++){
      const x=.685+.06*i;
      // Press both rows of vents into the skin using the fender profile.
      const cut=(lo,hi)=>{
        const slots=[0,.029].map(dx=>[lo,hi].map(([k,t,dz])=>{
          const u=x+dx+dz, row=section([u,.016]), [w,z]=row[k], [w1,z1]=row[k+1];
          return [u,s*(mix(w,w1,t)+.005),mix(z,z1,t)+.003];
        }));
        grid(slots,[0,s,1],ink,1);
      };
      cut([4,.49,0],[4,.84,.026]);
      cut([7,.58,0],[8,.94,.03]);
    }
    if(s===1){
      rod([-1.344,.81,.763],[-1.344,.856,.839],.082,bright,19,20);
      rod([-1.344,.856,.839],[-1.344,.86,.846],.064,iron,1,20);
      rod([-1.344,.86,.846],[-1.344,.865,.853],.041,steel,19,20);
    }
  }
  // Belt-driven blower sunk into a rolled hood opening.
  const pad=[[-.34,.002],[-.275,.033],[0,.045],[.275,.033],[.34,.002]];
  grid([[.778,.716],[.82,.748],[1.355,.76],[1.62,.741],[1.692,.707]].map(([x,h])=>pad.map(([y,z])=>[x,y,h+z])),[0,0,1],ink,1);
  axial(0,.813,[[.878,0],[.878,.16],[1.472,.16],[1.485,.13],[1.485,0]],iron);
  for(let i=0;i<7;i++){
    const x=.92+.081*i;
    axial(0,.815,[[x,.154],[x+.009,.175],[x+.03,.175],[x+.038,.154]],steel);
  }
  box(1.184,0,.958,.261,.142,.037,.026,iron,19);
  mLoft(m,[[.913,.165,g+.945,g+.995,4],[1.061,.231,g+.949,g+1.061,4],[1.372,.261,g+.962,g+1.101,5],[1.484,.253,g+.968,g+1.104,4]],16,steel,3);
  for(let i=-1;i<=1;i++) axial(i*.15,1.036,[[1.47,.065],[1.502,.065],[1.511,.056],[1.498,.048]],bright);
  for(let i=-1;i<=1;i++) axial(i*.15,1.036,[[1.505,.051],[1.505,0]],ink,1);
  for(const z of [.779,.891]){
    axial(0,z,[[1.483,.067],[1.571,.066],[1.581,.054],[1.581,0]],tyre,1);
    axial(0,z,[[1.581,.043],[1.597,.043],[1.598,0]],steel);
  }
  // Body-colour brows wrap into the recessed grille and rear lamp panel.
  box(2.12,0,.534,.047,.823,.126,.041,ink);
  // Raised hood centre running into the grille divider.
  grid([[1.67,.73],[1.778,.728],[2.038,.703],[2.14,.682],[2.211,.657]].map(([x,z])=>{
    const w=2.23-x;
    return [[x-w*.25,-w*.58,z-.033],[x,-w*.09,z+.014],[x,0,z+.022],[x,w*.09,z+.014],[x-w*.25,w*.58,z-.033]];
  }),[0,0,1]);
  box(-1.967,0,.555,.043,.853,.149,.04,ink);
  // Low body-colour spoiler. The slim section rolls down at both tips.
  const span=[[0,.911,1],[.48,.906,1],[.66,.901,1],[.72,.896,.99],[.77,.883,.96],
    [.81,.862,.9],[.843,.836,.8],[.854,.826,.6],[.86,.82,0]];
  const foil=[[-.103,.008],[-.098,.018],[-.062,.021],[.055,.014],[.092,.005],
    [.102,-.007],[.095,-.017],[.064,-.021],[-.075,-.009],[-.098,-.003]];
  const wing=span.slice(1).reverse().map(([y,z,k])=>[-y,z,k]).concat(span);
  mGrid(m,wing.map(([y,z,k])=>foil.map(([x,h])=>[-1.866+.045*y*y+x*k,y,g+z+h*k])),
    paint,8,(_,i)=>[foil[i][0],0,foil[i][1]],true);
  for(const s of [-1,1]){
    box(-1.84,.475*s,.811,.054,.032,.082,.012,paint,8);
  }
  for (const s of [-1,1]){
    const face=(x,z,path,r,c,mat=19)=>line(path.map(([y,h,off=0])=>[x+off,y*s,z+h]),r,c,mat);
    face(2.172,.544,[[0,.139,.046],[.632,.14],[.789,.124,-.01],[.839,.081,-.018],[.844,-.062,-.023],[.805,-.113,-.01],[0,-.116,.034]],.015,steel);
    face(-2.01,.552,[[0,.142],[.74,.139],[.841,.104,.012],[.844,-.081,.018],[.801,-.132],[0,-.133]],.012,steel);
    for(let i=-3;i<=3;i++) face(2.174,.542,[[.025,.029*i,.029],[.424,.029*i]],.006,iron,24);
    for(const y of [.534,.723]){
      axial(y*s,.55,[[2.148,.091],[2.184,.095],[2.2,.087],[2.199,.074],[2.186,.071]],steel,3);
      axial(y*s,.55,[[2.183,.072],[2.19,.065],[2.197,.055],[2.202,0]],[.33,.292,.222],4);
    }
    for(const y of [.519,.721]){
      axial(y*s,.561,[[-2.009,.095],[-2.029,.096],[-2.04,.086],[-2.04,.075],[-2.029,.07]],steel);
      axial(y*s,.561,[[-2.028,0],[-2.031,.055],[-2.037,.067],[-2.031,.077]],ink,6);
      axial(y*s,.561,[[-2.035,0],[-2.035,.037]],ink,21);
    }
    box(-2.012,s*.306,.56,.01,.093,.083,.01,iron,19);
    for(let j=0;j<4;j++) box(-2.025,s*.306,.51+.032*j,.004,.076,.008,.003,tyre);
    // Contoured steel bumpers with slim overriders.
    for(const [x,dir,z] of [[2.176,1,.337],[-2.015,-1,.346]]){
      const cross=[[-.061,-.053],[.006,-.049],[.03,-.034],[.038,.009],[.025,.044],[-.063,.059]];
      grid([[0,.032],[.394,.026],[.776,.009],[.846,.002],[.898,-.038],[.916,-.119],[.923,-.157],[.89,-.194]].map(([y,u])=>cross.map(([k,h])=>[x+dir*(u+k),s*y,z+h])),[dir,s*.1,0],steel,19);
    }
    face(2.215,.303,[[.412,.123,-.01],[.412,.102,.049],[.412,-.035,.043],[.412,-.109,.002],[.412,-.114,-.115]],.031,steel);
    box(2.068,s*.406,.23,.087,.38,.053,.037,iron);
    box(1.995,s*.904,.476,.084,.028,.024,.009,[.72,.142,.018],4);
    box(-1.789,s*.913,.471,.078,.022,.02,.008,ink,6);
    axial(s*.539,.168,[[-1.95,.067],[-2.034,.071],[-2.053,.064],[-2.053,.056],[-2.019,.051]],steel);
    axial(s*.539,.168,[[-2.024,0],[-2.024,.055]],ink,1);
    box(-1.82,s*.524,.184,.146,.17,.077,.034,tyre);
  }
  box(2.209,0,.55,.024,.017,.122,.013,bright,19);
  box(2.114,0,.222,.098,.403,.081,.039,steel,19);
  for(let i=-2;i<=2;i++) box(2.212,i*.138,.222,.009,.043,.018,.008);
  box(-2.009,0,.552,.019,.147,.079,.016,iron,19);
  box(-2.029,0,.552,.005,.136,.065,.004,tyre);
  for(let i=-2;i<=2;i++) box(-2.036,i*.04,.555,.005,.012,.029,.004,steel,19);
  // Raise the body at the rear axle while keeping the nose 5 cm below its pre-tilt height.
  const rearLift=.02, sn=(.05+rearLift)/(2.246-rear), cs=Math.sqrt(1-sn*sn), hub=g+drop, v=m.v;
  for(let i=0;i<v.length;i+=MV){
    const x=v[i]-rear, z=v[i+2]-hub, nx=v[i+3], nz=v[i+5];
    v[i]=rear+cs*x+sn*z; v[i+2]=hub+rearLift-sn*x+cs*z;
    v[i+3]=cs*nx+sn*nz; v[i+5]=cs*nz-sn*nx;
  }
  for(const x of [front,rear]){
    rod([x,-.75,.008+drop],[x,.75,.008+drop],.084,iron,1);
    box(x,0,.017+drop,.132,.18,.124,.058,iron);
  }
  return m;
}
function mustangWheel(d) {
  const m=mNew(), r=d.wheelR-.023, tyre=[.027,.026,.025], iron=[.121,.112,.103], rim=[.41,.4,.36];
  const p=[[.138,.207],[.165,.252],[.173,.309],[.164,.363],[.132,r-.033],[.09,r-.012],[0,r-.012]];
  mLathe(m,p.slice(0,-1).map(([y,z])=>[-y,z]).concat(p.slice().reverse()),40,tyre,1);
  // Alternating shoulder blocks turn onto the sidewall.
  for(let i=0;i<32;i++) for(const s of [-1,1]){
    mAt(m,0,0,0,1,(i+.16*s)*TAU/32);
    mBlade(m,[[-.035,0,r-.013],[.028,0,r-.013],[.048,s*.131,r-.013],[-.016,s*.131,r-.013]],[0,0,1],.014,tyre,1);
    mBlade(m,[[-.018,.113*s,r],[.047,.113*s,r],[.042,.162*s,r-.071],[-.008,.162*s,r-.069]],[0,s,1],.011,tyre,1);
  }
  mAt(m);
  mLathe(m,[[.171,.277],[.177,.281],[.178,.293],[.171,.296]],36,tyre,1);
  mLathe(m,[[-.14,0],[-.14,.216],[.17,.23],[.175,.213],[.089,.179],[.089,0]],36,iron,19);
  mLathe(m,[[.17,.239],[.182,.229],[.182,.217],[.172,.21],[.128,.195]],36,rim,19);
  for(let i=0;i<8;i++){
    mAt(m,0,0,0,1,i*PI/4);
    mBlade(m,[[.052,.128,-.021],[.2,.128,-.04],[.2,.128,.04],[.052,.128,.021]],[0,1,0],.014,iron,19);
    mCyl(m,[.087,.139,0],[.087,.154,0],.012,.011,6,rim,19);
  }
  mAt(m);
  mLathe(m,[[.125,.103],[.159,.067],[.17,.062],[.17,0]],18,iron,19);
  mLathe(m,[[.17,.048],[.179,.042],[.179,0]],16,rim,19);
  return m;
}
// zCar: endurance coupe with flared arches, a segmented crest and dished wheels.
function xCarMesh(d) {
  const m=mNew(), g=-d.restZ, paint=[1,1,1], ink=[.008,.011,.019], trim=[.037,.044,.058],
    steel=[.28,.34,.39], silver=[.68,.765,.82], yellow=[1,.51,.01], white=[.79,.92,1];
  const box=(x,y,z,h,w,t,b,c=ink,mat=1)=>mBox(m,x,y,g+z,h,w,t,b,c,mat);
  const blade=(path,n,t,c=paint,mat=8)=>mBlade(m,path.map(([x,y,z])=>[x,y,g+z]),n,t,c,mat);
  const loft=(y,st,c=paint,mat=8,n=20)=>{
    mAt(m,0,y,g);mLoft(m,st,n,c,mat);mAt(m);
  };
  const beam=(a,b,r,c,mat=24)=>mCyl(m,[a[0],a[1],g+a[2]],[b[0],b[1],g+b[2]],r,r,8,c,mat);
  const front=d.wx[0], rear=d.wx[2];
  loft(0,[[-2.08,.633,.185,.493,5],[-1.535,.662,.157,.65,6],[-.65,.706,.161,.758,5],[.4,.719,.161,.73,5],[1.33,.642,.16,.619,5],[2.064,.667,.185,.499,5]],ink,1,16);
  // Continuous surface from the arch lip to the centre hood crease.
  const stations=[[-2.082,.27,.87],[-2.061,.258,.941],[-2.008,.24,.991],[-1.925,.224,1.027]];
  const arch=x=>{
    stations.push([x-.513,.214,1.05]);
    for(let i=0;i<=18;i++){
      const a=i*PI/18;
      stations.push([x-.496*cos(a),.426+.516*sin(a),1.056+.024*sin(a)]);
    }
    stations.push([x+.513,.214,1.05]);
  };
  arch(rear);
  stations.push([-.783,.212,1.017],[-.69,.208,.975],[-.642,.205,.962],[-.462,.2,.918],[-.29,.2,.893],[0,.2,.89],[.103,.2,.893],[.193,.2,.896],[.267,.2,.899],[.406,.2,.913],[.53,.205,.951],[.596,.208,.977],[.672,.21,1.016]);
  arch(front);
  stations.push([1.855,.216,1.031],[1.91,.22,1.017],[1.953,.191,.981]);
  // Extended roof, sloped back and a short deck with a chamfer over the lamps.
  const roof=x=>{
    if(x>=-.783) return 1.385-(x < -.25 ? .08 : .58)*(x+.25)**2;
    if(x < -1.925) return .946-12.8*(x+1.925)**2;
    const t=(-x-.783)/1.142;
    return mix(1.362,.946,t)+.028*4*t*(1-t);
  };
  for(const s of [-1,1]){
    const rows=stations.map(([x,z,w])=>{
      const dist=min(abs(x-rear),abs(x-front)), f=max(0,1-(dist/.908)**2);
      const base=x>0?.852-.072*x-.039*x*x:.855-.046*x-.085*x*x;
      const archTop=max(z+.063,base+f*(x>0?.293:.241));
      const top=x < rear ? max(archTop,min(roof(x)-.051,.998)) : archTop;
      const fall=min(.113,(top-z)*.53);
      const row=[[x,(w-.37)*s,g+z],[x,(w-.055)*s,g+z],[x,w*s,g+z+.019],
        [x,(x===1.953?w:w-.006)*s,g+top-fall],[x,(w-.058)*s,g+top-fall*.22],[x,(w-.166)*s,g+top]];
      // Roof, fastback and rear shoulders in one skin down to the tail.
      const at=(y,h)=>row.push([x,s*y,g+h]);
      if(x>=-.69 && x<=.672){
        // Sill, side glass, rounded pillar, windshield and roof share edge vertices.
        const h=x<=.193 ? roof(x) : 1.271-.71*(x-.193);
        const rake=clamp((x-.103)/.493,0,1);
        const join=clamp((x-.53)/.142,0,1);
        const sill=mix(.868-.037*x+.024*max(0,(x-.406)/.266),.935,join);
        const corner=x===-.69 || x===.53;
        at(.7,mix(top,sill,.58));
        at(.626,sill+(corner?.025:0));
        at(.568+.03*rake,mix(h-.078-(corner?.032:0),.928,join));
        at(.538+.014*rake,mix(h-.024,.923,join));
        at(.469,h-.009);
        at(.18,h-.002);
        at(0,h);
      }else if(x<-.69){
        const h=roof(x), flare=clamp((-x-.65)*1.6,0,1), e=.562+.069*flare;
        const crown=max(0,1-((x+1.21)/.52)**2);
        at(.7,mix(top,h,(.31+.12*crown)*flare));
        at(.626+.025*flare+.022*crown,mix(.891,mix(top,h,.46+.15*crown),min(1,1.52*flare)));
        at(e+.021*crown,mix(h-.11,mix(top,h,.81+.05*crown),flare));
        at(e-.044,mix(h-.046,mix(top,h,.955),flare));
        at(.439,h-.012);
        at(.18,h-.002);
        at(0,h);
      }else{
        const h=.919-.193*(x-.7)**2;
        at(min(.684,w-.181),mix(top,h,.22));
        at(min(.601,w-.202),mix(top,h,.63));
        at(.552,h+.01);
        at(.484,h);
        at(.39,h);
        at(.18,h+.005);
        at(0,h+.012);
      }
      return row;
    });
    const section=x=>stations.findIndex(st=>st[0]===x);
    const sideStart=section(-.69), sideEnd=section(.53), screen=section(.193), cowl=section(.672);
    const tip=section(1.953), tail=stations.findIndex(([x])=>x>1.46);
    const cutout=(i,k)=>(k===4||k===5) ? i>=tail&&i<tip : k===7 ? i>=sideStart&&i<sideEnd : k>=10&&i>=screen&&i<cowl;
    mGrid(m,rows,paint,8,(_,u)=>u<2?[0,0,-1]:u<4?[0,s,0]:[0,0,1],false,cutout);
    mGrid(m,rows.slice(sideStart,sideEnd+1).map(r=>r.slice(7,9)),ink,2,()=>[0,s,0]);
    mGrid(m,rows.slice(screen,cowl+1).map(r=>r.slice(10)),ink,2,()=>[1,0,1]);
    // Paint, lenses and centre divider in one convex wing section.
    // Point 5 is the crest, with the two parallel lights straddling it.
    const lightStart=rows[tail][5], lightEnd=rows[tip][5];
    const ribbons=rows.slice(tail,tip+1).map(row=>{
      const [x,,z]=row[5], t=(x-lightStart[0])/(lightEnd[0]-lightStart[0]);
      const centre=mix(lightStart[1],lightEnd[1],t), bulge=4*t*(1-t);
      const point=dy=>{
        const edge=row[dy>0?4:6], y=centre+s*dy;
        const u=(y-centre)/(edge[1]-centre);
        const h=mix(z+.014*bulge,edge[2],mix(u,u*u,bulge));
        return [x,y,h];
      };
      return [row[4],point(.07),point(.042),point(.014),point(0),point(-.014),point(-.042),point(-.07),row[6]];
    });
    for(const [a,b] of [[0,1],[1,2],[2,3],[3,5],[5,6],[6,7],[7,8]]){
      const lamp=a===2||a===5, border=a===0||a===7;
      const strip=ribbons.map(row=>row.slice(a,b+1));
      if(lamp){
        mGrid(m,strip.slice(0,2),ink,2,()=>[0,0,1]);
        mGrid(m,strip.slice(-2),ink,2,()=>[0,0,1]);
      }
      mGrid(m,lamp?strip.slice(1,-1):strip,border?paint:lamp?[.165,.32,.45]:ink,border?8:lamp?4:2,()=>[0,0,1]);
    }
    // One curved skin from the bonnet through the lamps to the lower lip.
    const edge=rows[tip].slice(3).reverse();
    const ys=[0,.09,.18,.28,.39,.43,.484,.527,.538,.552,.59,.601,.616,.628,.63,.652,.656,.668,.684,
      .694,.712,.74,.746,.768,.772,.815,.821,.867,.89,.906,.923,.929,.95,.968,.981];
    const nose=ys.map(y=>{
      const k=max(1,edge.findIndex(p=>abs(p[1])>=y-1e-6));
      const a=edge[k-1], b=edge[k], z=mix(a[2],b[2],(s*y-a[1])/(b[1]-a[1]))-g;
      const r=y/.981, x=2.165-.094*r*r-.118*r**10;
      const at=(h,dx=0)=>[x+dx*(1-r**10),s*y,g+h];
      const wing=clamp((y-.43)/.122,0,1), end=clamp((y-.867)/.039,0,1);
      const lo=.443-.044*wing+.03*max(0,(y-.552)/.315)+.032*end**2;
      const hi=.512+.007*wing-.031*end**2;
      const lens=t=>at(mix(lo,hi,t));
      const rise=.018*clamp((y-.552)/.078,0,1);
      const slats=y<=.527?[.345,.338,.31,.303,.275,.268,.24]:[.344,.319,.3,.275,.256,.231,.22].map(z=>z+rise);
      const bevel=.023*clamp(min((y-.552)/.064,(.89-y)/.069),0,1);
      const hood=t=>[mix(1.953,x,t*(1.12-.12*t)),s*y,g+mix(z,.538,t)];
      return [hood(0),hood(.42),hood(.79),at(.538),at(hi),lens(.84),lens(.72),lens(.48),lens(.21),at(lo),
        at(.372),...slats.map(z=>at(z)),at(.21),[x+.039*(1-r**10),s*(y+bevel),g+.208],
        at(.14,.042),[1.953,s*y,g+.136]];
    });
    const panel=(a,b,u,v,c=paint,mat=8,n=[1,s*.35,0])=>{
      const strip=nose.slice(ys.indexOf(a),ys.indexOf(b)+1).map(row=>row.slice(u,v+1));
      mGrid(m,strip,c,mat,()=>n);
    };
    panel(0,.981,0,4,paint,8,[1,s*.35,1]);
    panel(.906,.981,4,9);
    panel(0,.906,4,5,ink,1);
    panel(0,.43,5,7,[.122,.18,.225],19);
    panel(0,.43,7,9,ink,1);
    panel(.43,.906,5,6,[.035,.068,.106],2);
    panel(.43,.906,7,8,[.087,.165,.245],4);
    for(const [a,b] of [[.43,.538],[.59,.616],[.668,.694],[.746,.772],[.821,.906]]) panel(a,b,6,7,[.035,.068,.106],2);
    for(const [a,b] of [[.538,.59],[.616,.668],[.694,.746],[.772,.821]]) panel(a,b,6,7,[.269,.378,.451],4);
    panel(.43,.906,8,9,ink,1);
    panel(0,.981,9,10);
    panel(.527,.538,10,18);
    panel(.538,.552,10,18,ink,1);
    panel(.63,.652,10,18,ink,1);
    panel(.652,.981,10,18);
    for(let i=10;i<18;i++){
      const rib=i===11||i===13||i===15;
      panel(0,.527,i,i+1,rib?steel:ink,rib?24:1);
      panel(.552,.63,i,i+1,rib?yellow:ink,rib?25:1);
    }
    panel(0,.981,18,19,ink,1,[0,0,1]);
    const marks=[0,.616,.668,.694,.746,.772,.821,.981];
    for(let i=1;i<marks.length;i++) panel(marks[i-1],marks[i],19,20,i%2?ink:yellow,i%2?1:25);
    panel(0,.981,20,21,ink,1,[0,0,-1]);
    // Follow the shoulder of the arch with a swept, three-pronged stripe.
    const decal=(i,k,t)=>{
      const a=rows[i][k], b=rows[i][k+1];
      return [a[0],mix(a[1],b[1],t)+.004*s,mix(a[2],b[2],t)-g+.004];
    };
    for(let i=5;i<13;i++){
      const edge=[.05,.86,.27,.92,.35,.98,.44,.74,.03];
      const p=decal(i,3,.94), q=decal(i+1,3,.94);
      blade([p,q,decal(i+1,4,edge[i-4])],[0,s,1],.001,white,25);
      blade([p,decal(i+1,4,edge[i-4]),decal(i,4,edge[i-5])],[0,s,1],.001,white,25);
    }
    for(const x of [rear,front]){
      const arc=[];
      for(let j=0;j<=18;j++){
        const a=j*PI/18, c=-cos(a), h=sin(a);
        arc.push([[x+.495*c,1.058+.024*h,.426+.516*h],[x+.48*c,1.061+.024*h,.426+.495*h],
          [x+.476*c,.68,.426+.495*h],[x+.476*c,.68,.382]].map(([X,Y,Z])=>[X,s*Y,Z+g]));
      }
      mGrid(m,arc,trim,1,(j,u)=>u===2?[cos(j*PI/18),0,-sin(j*PI/18)]:[0,s,0]);
    }
    // Doors and rocker panels.
    const side=(y,path,t,c=paint,mat=8)=>blade(path.map(([x,z])=>[x,y*s,z]),[0,s,0],t,c,mat);
    // Trace the door shut lines over the side and shoulder of the body.
    const flank=(i,z,lift=.005)=>{
      const [,y,a]=rows[i][2], [x,v,b]=rows[i][3];
      return [x,mix(y,v,(g+z-a)/(b-a))+lift*s,g+z];
    };
    const seam=path=>mGrid(m,path,ink,1,()=>[0,s,1]);
    const start=section(-.642), end=section(.406);
    const lower=[], moved=(a,b,d)=>a.map((v,k)=>mix(v,b[k],d/abs(a[0]-b[0])));
    for(let i=start;i<=end;i++){
      const step=i===start?1:i===end?-1:0;
      const edge=z=>step?moved(flank(i,z),flank(i+step,z),.072):flank(i,z);
      lower.push([edge(.34),edge(.354)]);
    }
    seam(lower);
    for(const i of [start,end]){
      const path=j=>[flank(j,.411),...rows[j].slice(3,8).map(([x,y,z],k)=>[x,y+s*(k<2?.005:0),z+(k>0?.007:0)])];
      const a=path(i-1), b=path(i+1);
      const strip=path(i).map((p,k)=>[moved(p,a[k],.007),moved(p,b[k],.007)]);
      const edge=i===start?lower[0]:lower[lower.length-1];
      seam([i===start ? edge : edge.slice().reverse(),...strip]);
    }
    loft(.912*s,[[-.855,.09,.171,.392,4],[-.683,.118,.165,.312,4],[.492,.106,.166,.291,5],[.744,.099,.183,.388,4]]);
    box(-.061,.955*s,.167,.767,.083,.045,.024,ink);
    for(const end of [-1,1]) for(let j=0;j<3;j++){
      const x=-.061+end*(.453+.111*j);
      side(1.039,[[x-.047,.13],[x+.016,.13],[x+.058,.203],[x-.005,.203]],.004,yellow,25);
    }
    const patch=(a,b,z0,z1,lift,c)=>{
      const strip=[];
      for(let i=section(a);i<=section(b);i++)strip.push([flank(i,z0,lift),flank(i,z1,lift)]);
      mGrid(m,strip,c,1,()=>[0,s,0]);
    };
    patch(-.462,-.29,.618,.662,.006,ink);
    blade([[-.451,.64],[-.427,.655],[-.302,.655],[-.311,.64]].map(([x,z])=>[x,(.858-.145*x)*s,z]),[0,s,0],.006,steel,24);
    patch(0,.267,.422,.66,.006,white);
    // X marking as one continuous shape.
    const mark=(x,z)=>[x,(.901+.034*x)*s,g+z];
    for(const dir of [-1,1]){
      const arm=(x,z)=>mark(.133+dir*x,z);
      seam([[arm(.038,.452),arm(.084,.452)],[arm(0,.508),arm(.046,.541)],
        [arm(0,.574),arm(.046,.541)],[arm(.038,.63),arm(.084,.63)]]);
    }
    beam([.314,.59*s,.894],[.245,.77*s,.951],.029,trim);
    box(.22,.795*s,.968,.066,.103,.057,.032,paint,8);
    box(.153,.795*s,.968,.008,.084,.039,.006,steel,19);
  }
  // Central crest, arced polished vanes and an inset spine.
  const ridge=[-1.88,-1.673,-1.395,-1.088,-.783,-.442,-.111,.193].map(x=>[x,roof(x)+.013]).concat([[.56,1.039],[.814,.945],[1.254,.896],[1.553,.811],[1.861,.678]]);
  loft(0,ridge.map(([x,z])=>[x,.062,z-.119,z+.023,4]),steel,24,12);
  for(let i=1;i<ridge.length-3;i++){
    const [x,z]=ridge[i], [u,v]=ridge[i+1], h=i===1||i===9?.139:.213;
    blade([[x,0,z],[x-.107,0,z+h],[x+.035,0,z+h*.724],[mix(x,u,.73),0,mix(z,v,.73)]],[0,1,0],.024,silver,19);
  }

  // Twin air channels and vents aligned with the fastback.
  for(const s of [-1,1]){
    loft(.275*s,[[.859,.053,.836,.909,4],[1.157,.112,.814,.916,4],[1.505,.139,.753,.886,5],[1.588,.124,.712,.861,5]]);
    box(1.59,.275*s,.827,.014,.112,.032,.012,ink);
    for(let k=-2;k<=2;k++) box(1.607,.275*s+k*.037,.827,.004,.004,.024,.002,steel,24);
    for(let i=0;i<4;i++){
      const x=-1.042-.073*i;
      blade([[x,.164],[x-.034,.164],[x-.034,.416],[x,.416]].map(([u,y])=>[u,s*y,roof(u)-.003]),[0,0,1],.011,trim,1);
    }
  }
  loft(0,[[1.75,1.024,.137,.203,7],[1.895,1.012,.133,.211,6],[1.953,.981,.136,.21,16]],ink,1,16);
  // Tail fascia and lower diffuser.
  loft(0,[[-2.137,.885,.158,.439,8],[-2.016,1.034,.156,.422,8],[-1.85,1.068,.17,.398,8]],trim,1,16);
  loft(0,[[-2.094,.869,.395,.61,6],[-1.975,.983,.389,.685,5],[-1.845,.968,.45,.69,4]]);
  box(-2.106,0,.514,.026,.481,.08,.016,ink);
  for(let k=-1;k<=1;k++)box(-2.136,0,.514+k*.035,.008,.454,.006,.004,steel,24);
  for(let k=-3;k<=3;k++)box(-2.121,k*.097,.232,.054,.012,.084,.009,ink);
  for(const s of [-1,1]){
    box(-2.085,.675*s,.541,.026,.199,.092,.026,ink);
    for(let j=0;j<3;j++){
      const y=(.562+j*.115)*s;
      box(-2.111,y,.54,.017,.05,.058,.015,COL_RED,6);
      box(-2.13,y,.54,.004,.047,.006,.003,trim);
    }
    const nozzle=(prof,c,mat)=>{mAt(m,0,.579*s,g+.307,2,-PI/2);mLathe(m,prof,16,c,mat);mAt(m);};
    nozzle([[-2.103,.069],[-2.172,.081],[-2.179,.093],[-2.155,.109],[-2.077,.123]],steel,24);
    nozzle([[-2.145,0],[-2.145,.074]],yellow,11);
    mFlame(m,[-2.15,.579*s,g+.307],[-3.713,.579*s,g+.319],.071,yellow);
  }
  return m;
}

function xCarWheel(d){
  const m=mNew(), r=d.wheelR-.021, w=d.tyreW, rubber=[.022,.025,.032], dark=[.055,.061,.084], alloy=[.62,.68,.73];
  const p=[[w,.284],[w+.003,.333],[w-.009,r-.042],[w-.038,r-.012],[w-.075,r],[0,r]];
  mLathe(m,p.slice(0,-1).map(([y,z])=>[-y,z]).concat(p.slice().reverse()),36,rubber,1);
  mLathe(m,[[-w,0],[-w,.293],[w,.297],[w+.008,.285],[.085,.261],[.052,.219],[.047,.106],[.065,0]],36,dark,24);
  mLathe(m,[[w,.307],[w+.014,.298],[w+.014,.278],[w+.008,.27],[.092,.243],[.062,.137],[.076,.104]],36,alloy,19);
  for(let i=0;i<12;i++){
    mAt(m,0,0,0,1,i*PI/6);
    mBlade(m,[[.05,.101,-.009],[.257,.146,-.04],[.255,.146,-.004],[.064,.104,.013]],[0,1,0],.011,dark,24);
  }
  mAt(m);
  mLathe(m,[[.06,.107],[.131,.103],[.154,.075],[.154,0]],20,alloy,19);
  mLathe(m,[[.152,.061],[.171,.051],[.18,0]],12,[.73,.102,.017],24);
  return m;
}
const carBody = d => [carMesh, jeepMesh, kiteMesh, crawlerMesh, skimmerMesh, manticoraMesh, truckMesh, devilMesh, mustangMesh, xCarMesh][d.type](d);
function carParts(d) {
  const body = carBody(d);
  const wheel = [marauderWheelMesh, dirtWheelMesh, airbladeWheelMesh, null, null, manticoraWheel, truckWheel, null, mustangWheel, xCarWheel][d.type];
  return { body: mPack(body), rearWidth: body.rearWidth || 1, wheel: wheel ? mPack(wheel(d)) : null, guard: body.guard ? body.guard.map(g=>mPack(g)) : null,
    fan: body.fan ? mPack(body.fan) : null, fanAt: body.fanAt || null, rig: body.rig ? mPack(body.rig) : null, link: body.link ? mPack(body.link) : null, belt: body.belt || null };
}
// ---- wheel guard about the wheel centre, moves with the hub. s: 1 left wheel, -1 right
function guardMesh(d, s) {
  const m = mNew(), paint = [1, 1, 1], wx = 0, axZ = 0, y0 = -d.tyreW - 0.03, y1 = d.tyreW + 0.03, r = d.wheelR + 0.085, a0 = 18 * D2R, a1 = 168 * D2R, N = 14, rows = [];
    for (let k = 0; k <= N; k++) {
      const t = mix(a0, a1, k / N), cx = cos(t), sz = sin(t), lip = 0.03 * sstep(0.75, 1, abs(k / N * 2 - 1));
      rows.push([mVert(m, wx + cx * (r - lip), s * y0, axZ + sz * (r - lip), cx, 0, sz, paint, 8), mVert(m, wx + cx * (r - lip), s * y1, axZ + sz * (r - lip), cx * 0.8, s * 0.6, sz * 0.8, paint, 8),
        mVert(m, wx + cx * (r - 0.02 - lip), s * y0, axZ + sz * (r - 0.02 - lip), -cx, 0, -sz, COL_TRIM, 1), mVert(m, wx + cx * (r - 0.02 - lip), s * y1, axZ + sz * (r - 0.02 - lip), -cx, 0, -sz, COL_TRIM, 1),
        mVert(m, wx + cx * (r - lip), s * y1, axZ + sz * (r - lip), 0, s, 0, paint, 8), mVert(m, wx + cx * (r - 0.02 - lip), s * y1, axZ + sz * (r - 0.02 - lip), 0, s, 0, paint, 8)]);
    }
    for (let k = 0; k < N; k++) { mQuad(m, rows[k][0], rows[k][1], rows[k + 1][1], rows[k + 1][0]); mQuad(m, rows[k][2], rows[k][3], rows[k + 1][3], rows[k + 1][2]); mQuad(m, rows[k][4], rows[k][5], rows[k + 1][5], rows[k + 1][4]); }
  // stay from the hub
  mCyl(m, [0, s * (y0 + 0.01), 0], [0, s * (y0 + 0.01), r - 0.02], 0.02, 0.02, 8, COL_IRON, 3, 0);
  return m;
}
// ---- wheel about its y axis, outer face at +y
// Dust Demon: staggered chevron blocks and a recessed eight-spoke beadlock wheel.
// Local +Y faces out on both sides (the wheel instance mirrors the right side).
function dirtWheelMesh(d) {
  const m = mNew(), R = d.wheelR, h = d.tyreW, rim = R * .57;
  const rubber = [.032, .029, .027], bronze = [.84, .43, .14], alloy = [.46, .42, .37];
  mLathe(m, [[-h + .035, rim, -.5], [-h, rim + .045, -.36], [-h, R - .13, -.24],
    [-h + .022, R - .078, -.08], [-h + .075, R - .045, 0], [0, R - .035, .5],
    [h - .075, R - .045, 1], [h - .022, R - .078, 1.08], [h, R - .13, 1.24],
    [h, rim + .045, 1.36], [h - .035, rim, 1.5]], 48, rubber, 5);
  for (let k = 0; k < 20; k++) for (const s of [-1, 1]) {
    const a = (k + (s > 0 ? .5 : 0)) * TAU / 20;
    // Offset the two halves of each lug and wrap the tread down the sidewall.
    mAt(m, 0, 0, 0, 1, a);
    mBox(m, R - .026, s * .081, 0, .026, .085, .047, .012, rubber, 1);
    mAt(m, 0, 0, 0, 1, a + .093);
    mBox(m, R - .045, s * .19, 0, .04, .061, .052, .012, rubber, 1);
    mBox(m, R - .098, s * .248, 0, .052, .023, .039, .01, rubber, 1);
  }
  mAt(m);
  mLathe(m, [[-h + .035, 0], [-h + .035, rim], [h - .035, rim], [h - .02, rim - .026],
    [h - .115, rim - .058], [h - .13, 0]], 40, COL_DARK, 3);
  mLathe(m, [[h - .036, rim + .018], [h + .005, rim + .012], [h + .012, rim],
    [h + .012, rim - .034], [h + .003, rim - .047], [h - .035, rim - .047]], 48, bronze, 1);
  for (let k = 0; k < 16; k++) {
    mAt(m, 0, 0, 0, 1, k * TAU / 16);
    mCyl(m, [rim - .017, h + .011, 0], [rim - .017, h + .02, 0], .012, .011, 6, COL_DARK, 3, 2);
    if (k % 2) continue;
    mBox(m, .166, h - .071, 0, .101, .034, .032, .012, alloy, 3);
    mBox(m, .18, h - .037, 0, .048, .004, .011, .003, COL_DARK, 1);
    mCyl(m, [.083, h - .029, 0], [.083, h - .006, 0], .014, .012, 6, COL_STEEL, 3, 2);
  }
  mAt(m);
  mCyl(m, [0, h - .118, 0], [0, h - .028, 0], .13, .112, 16, COL_DARK, 3, 2);
  mCyl(m, [0, h - .028, 0], [0, h + .006, 0], .063, .05, 8, bronze, 1, 2);
  return scaleCarMesh(m, d.modelScale);
}
// Mauler: balloon tyres with staggered centre ribs, polished five-spoke dished rims.
function marauderWheelMesh(d) {
  const m = mNew(), h = d.tyreW, R = d.wheelR, rim = R * .615;
  const rubber = [.025, .024, .023], silver = [.82, .8, .74], dark = [.043, .048, .052];
  const ring = (prof, col, mat) => mLathe(m, prof, 48, col, mat);
  ring([[-h + .025, rim, -.5], [-h - .01, R - .116, -.34], [-h, R - .082, -.22],
    [-h + .025, R - .046, -.12], [-h + .07, R - .029, 0], [0, R - .021, .5],
    [h - .07, R - .029, 1], [h - .025, R - .046, 1.12], [h, R - .082, 1.22],
    [h + .01, R - .116, 1.34], [h - .012, rim, 1.5]], rubber, 5);
  for (let k = 0; k < 28; k++) for (const s of [-1, 1]) {
    const a = (k + (s > 0 ? .5 : 0)) * TAU / 28;
    mAt(m, 0, 0, 0, 1, a);
    mBox(m, R - .018, s * .06, 0, .018, .054, .033, .008, rubber, 1);
    mAt(m, 0, 0, 0, 1, a + .055);
    mBox(m, R - .034, s * .157, 0, .022, .053, .034, .01, rubber, 1);
    mBox(m, R - .058, s * .212, 0, .021, .019, .025, .008, rubber, 1);
  }
  mAt(m);
  ring([[h + .009, .356], [h + .015, .35], [h + .009, .344]], [.74, .69, .56], 1);
  ring([[-h + .025, 0], [-h + .025, rim], [h - .023, rim], [h - .04, rim - .015],
    [h - .139, rim - .034], [h - .139, 0]], dark, 3);
  ring([[h - .028, rim + .005], [h, rim + .004], [h + .004, rim - .008],
    [h, rim - .018], [h - .054, rim - .037]], silver, 3);
  for (let k = 0; k < 5; k++) {
    mAt(m, 0, h - .074, 0, 1, k * TAU / 5);
    mLoft(m, [[.055, .029, -.066, .066, 4], [.098, .032, -.055, .055, 4],
      [.204, .023, -.032, .032, 3], [.268, .028, -.048, .048, 4]], 8, silver, 3);
    mCyl(m, [.073, .027, 0], [.073, .042, 0], .012, .011, 6, silver, 3, 2);
  }
  mAt(m);
  mCyl(m, [0, h - .127, 0], [0, h - .045, 0], .109, .091, 20, dark, 3);
  mCyl(m, [0, h - .046, 0], [0, h - .019, 0], .052, .043, 10, [.97, .29, .035], 1, 2);
  return m;
}
// Aeroblade: grooved racing slicks and swept turbine blades around a centre lock.
function airbladeWheelMesh(d) {
  const m = mNew(), R = d.wheelR, h = d.tyreW, rim = R * .715;
  const rubber = [0, 0, 0], alloy = [.49, .55, .63], ice = [.14, .8, 1];
  const profile = [[-h, rim], [-h - .01, R - .065], [-h, R - .029], [-h + .022, R - .007], [-h + .05, R]];
  for (const y of [-.094, 0, .094]) profile.push([y - .012, R], [y - .007, R - .016], [y + .007, R - .016], [y + .012, R]);
  profile.push([h - .05, R], [h - .022, R - .007], [h, R - .029], [h + .01, R - .065], [h, rim]);
  mLathe(m, profile.map(([y, r]) => [y, r, .5 + y / (2 * h)]), 56, rubber, 5);
  mLathe(m, [[-h, 0], [-h, rim], [h, rim], [h, rim - .02], [h - .09, rim - .04], [h - .09, 0]], 48, COL_DARK, 3);
  mLathe(m, [[h, rim], [h + .005, rim - .006], [h + .005, rim - .015], [h, rim - .02]], 56, ice, 1);
  for (let k = 0; k < 10; k++) {
    mAt(m, 0, h - .047, 0, 1, k * TAU / 10);
    mBlade(m, [[.066, 0, -.02], [.145, 0, -.03], [.291, 0, .047], [.274, 0, .125], [.155, 0, .018], [.066, 0, .018]], [0, 1, 0], .022, alloy, 3);
  }
  mAt(m);
  mCyl(m, [0, h - .1, 0], [0, h - .014, 0], .112, .09, 32, COL_DARK, 3, 2);
  mCyl(m, [0, h - .015, 0], [0, h, 0], .068, .059, 12, ice, 1, 2);
  mCyl(m, [0, h, 0], [0, h + .006, 0], .043, .039, 6, COL_STEEL, 3, 2);
  return m;
}
// ---- start gate: two towers, girder, lamp board (lamps are a separate mesh)
// Infernox: furnace towers and a braced lintel with five shuttered signal bays.
function gateMesh6(hw) {
  const m = mNew(), iron = [.055,.041,.046], scale = [.145,.092,.075], black = [.016,.013,.018], copper = [.38,.115,.042], fire = [1,.115,.008];
  const block = (x,y,z,a,b,c,col,bevel=.06) => mBox(m,x,y,z,a,b,c,min(bevel,a*.6,b*.6,c*.6),col,col === fire ? 4 : bevel > .06 && col !== scale ? 31 : 1);
  block(0,0,7.23,.52,hw+1,.51,iron,.13);
  block(0,0,7.76,.39,hw+.7,.09,copper);
  for (const d of [-1,1]) {
    const y = hw+1.52;
    block(0,d*y,-1,2.1,2.05,.75,iron,.24);
    block(0,d*y,4.4,1.22,1.12,5.4,black,.23);
    for (let j=-1;j<=1;j++) {
      const t=5.1-j*.8;
      mAt(m,0,d*(y+j*.84),t-1,0,d*.055);
      block(0,0,0,1.42,.39,t,iron,.15);
      for(const f of [-1,1]) {
        block(f*1.43,0,.52,.06,.19,t-1.42,black);
        block(f*1.5,0,.6,.025,.075,t-1.65,fire);
      }
      block(0,0,t-.42,1.47,.412,.12,copper);
      // Recessed cooling shutters on the exposed flanks.
      if(j!==0) {
        const side=d*j;
        block(0,side*.4,.65,1.16,.045,t-1.6,black);
        for(let l=-3;l<=3;l++) block(0,side*.47,.65+l*.68,1.18,.09,.11,scale);
        for(const f of [-1,1]) block(f*1.04,side*.51,.65,.065,.09,t-1.54,copper);
      }
      mAt(m);
    }
    for (const f of [-1,1]) {
      mAt(m,f*.72,d*(hw-1.52),6.31,0,-d*.36);
      block(0,0,0,.41,3.55,.47,scale,.12);
      block(f*.416,0,0,.035,3.24,.21,black);
      block(f*.46,0,.075,.016,3.15,.048,fire);
      for(let j=-3;j<=3;j++) block(f*.51,j*.86,0,.08,.063,.44,iron);
      mAt(m);
    }
    for(let j=0;j<7;j++) block(0,d*(3.74+j*.62),7.9,.61,.145,.35+.12*j,iron);
  }
  block(0,0,6.85,.615,3.45,.95,black,.2);
  for(const z of [5.93,7.77]) block(0,0,z,.79,3.32,.095,scale);
  for(let j=-2;j<=2;j++) {
    block(0,j*1.2,6.85,.73,.54,.79,scale,.13);
    block(0,j*1.2,6.85,.769,.445,.69,black);
  }
  return m;
}
function lampMesh6() {
  const m=mNew();
  for(let j=-1;j<=1;j++) mBox(m,-.022,0,j*.36,.05,.334,.14,.04,[1,1,1],7);
  return m;
}

function gateMesh(hw) {
  const m = mNew(), Y = hw + 1.4, H = 7.4, org = [0.86, 0.36, 0.05];
  for (const s of [-1, 1]) {
    mBox(m, 0, s * Y, H / 2 - 1.5, 0.42, 0.42, H / 2 + 1.5, 0.05, COL_IRON, 3);
    mBox(m, 0, s * Y, -0.2, 0.75, 0.75, 1.3, 0.1, [0.4, 0.38, 0.36], 1);
    for (let k = 0; k < 4; k++) mBox(m, 0, s * Y, 1.6 + k * 1.3, 0.44, 0.44, 0.22, 0.02, k & 1 ? [0.8, 0.78, 0.74] : org, 1);
  }
  // girder chords and bracing
  for (const z of [H - 1.1, H]) for (const x of [-0.45, 0.45]) mCyl(m, [x, -Y, z], [x, Y, z], 0.07, 0.07, 8, COL_IRON, 3);
  const N = 12;
  for (let k = 0; k < N; k++) {
    const y0 = mix(-Y, Y, k / N), y1 = mix(-Y, Y, (k + 1) / N), up = k & 1;
    for (const x of [-0.45, 0.45]) mCyl(m, [x, y0, up ? H : H - 1.1], [x, y1, up ? H - 1.1 : H], 0.04, 0.04, 6, COL_IRON, 3, 0);
    mCyl(m, [-0.45, y0, H], [0.45, y1, H], 0.035, 0.035, 6, COL_IRON, 3, 0);
  }
  // lamp board
  mBox(m, -0.55, 0, H - 0.55, 0.08, 3.3, 0.62, 0.03, [0.03, 0.03, 0.035], 1);
  for (let k = 0; k < 5; k++) mCyl(m, [-0.64, (k - 2) * 1.2, H - 0.55], [-0.78, (k - 2) * 1.2, H - 0.55], 0.34, 0.37, 20, COL_IRON, 3, 0);
  return m;
}
// One unbroken tube through pts [x, y, z, radius], never along x. rough: uneven sides
function mTube(m, pts, seg, c, mat, rough = 0) {
  const N = pts.length - 1, rows = [];
  for (let k = 0; k <= N; k++) {
    const p = pts[k], a = pts[max(0, k - 1)], b = pts[min(N, k + 1)], l = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l];
    const ul = hypot(d[1], d[2]), u = [0, d[2] / ul, -d[1] / ul], w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], row = [], cap = [];
    for (let e = 0; e <= seg; e++) {
      const q = e / seg * TAU, n = [0, 1, 2].map((s) => u[s] * cos(q) + w[s] * sin(q)), r = p[3] * (1 + rough * sin(3 * q + k * 1.9) + rough * 0.6 * sin(2 * q - k * 2.7));
      row.push(mVert(m, p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r, n[0], n[1], n[2], c, mat));
      if (k === 0 || k === N) { const s = k ? 1 : -1; cap.push(mVert(m, p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r, d[0] * s, d[1] * s, d[2] * s, c, mat)); }
    }
    if (cap.length) { const s = k ? 1 : -1, o = mVert(m, p[0], p[1], p[2], d[0] * s, d[1] * s, d[2] * s, c, mat); for (let e = 0; e < seg; e++) mTri(m, o, cap[e], cap[e + 1]); }
    rows.push(row);
  }
  for (let k = 0; k < N; k++) for (let e = 0; e < seg; e++) mQuad(m, rows[k][e], rows[k][e + 1], rows[k + 1][e + 1], rows[k + 1][e]);
}
// Style 1 start gate: two spires, both arches end inside them, lamp stalks hang from the lower arch
function gateMesh1(hw) {
  const m = mNew(), Y = hw + 1.4, H = 7.4, dark = [0.035, 0.03, 0.036], rock = [0.075, 0.052, 0.045], rust = [0.19, 0.085, 0.045], emb = [1, 0.42, 0.08];
  const girth = [[0, 1.05], [0.35, 0.86], [0.7, 0.64], [0.84, 0.44], [1, 0.03]];
  // spire axis and radius at height z, for the side s
  const spire = (z, s) => { const f = (z + 1.2) / (H + 4.1); let k = 1; while (k < 4 && f > girth[k][0]) k++; const [a, ra] = girth[k - 1], [b, rb] = girth[k]; return [0.25 * f, s * (Y + 0.7 - 0.9 * f), z, mix(ra, rb, (f - a) / (b - a))]; };
  for (const s of [-1, 1]) {
    // rock shelf under the spires
    mBox(m, 0, s * (hw + 2.6), -0.75, 2.3, 2.2, 0.6, 0.18, rock, 31);
    mCyl(m, [0, s * (hw + 2.7), -1.2], [0.3, s * (hw + 1.2), -9], 2.5, 0.06, 6, dark, 31, 0);
    mTube(m, [0, 0.12, 0.24, 0.35, 0.47, 0.59, 0.7, 0.77, 0.84, 0.92, 1].map((f) => spire(-1.2 + f * (H + 4.1), s)), 9, dark, 31, 0.03);
    mCyl(m, [0.7, s * (Y + 1.3), -1.2], [1.1, s * (Y + 1.9), H - 2.4], 0.7, 0.04, 6, rock, 31);
    mCyl(m, [-0.8, s * (Y + 1.1), -1.2], [-1.3, s * (Y + 1.4), 3.6], 0.6, 0.04, 5, rust, 31);
    mCyl(m, [0.15, s * (Y + 2.2), -1.2], [-0.1, s * (Y + 2.9), 1.9], 0.5, 0.04, 5, dark, 31);
    // glowing slivers on the road faces of the spire
    const on = (z, x) => { const p = spire(z, s); return [p[0] + x * p[3], p[1] - s * 0.75 * p[3], z]; };
    mCyl(m, on(1.2, -0.66), on(4.4, -0.66), 0.07, 0.015, 4, emb, 4, 0);
    mCyl(m, on(2.4, 0.66), on(5.2, 0.66), 0.06, 0.012, 4, emb, 4, 0);
  }
  const arch = (foot, sag, x) => (y) => { const p = spire(foot, 1), t = y / p[1]; return [mix(x, p[0], t ** 4) + 0.07 * sin(t * 5) * (1 - t * t), y, foot + sag * (1 - t * t)]; };
  const upper = arch(H + 0.5, 1.5, 0.1), lower = arch(H - 0.15, 0.75, -0.25);
  for (const [at, foot, r0, r1, col] of [[upper, H + 0.5, 0.3, 0.42, rock], [lower, H - 0.15, 0.16, 0.27, rust]]) {
    const end = spire(foot, 1)[1];
    mTube(m, Array.from({ length: 21 }, (_, k) => { const t = k / 10 - 1; return [...at(t * end), mix(r0, r1, abs(t))]; }), 8, col, 31, 0.05);
  }
  // five lamp stalks and claws (crystals in lampMesh1)
  for (let k = 0; k < 5; k++) { const y = (k - 2) * 1.2, zc = H - 0.55;
    mCyl(m, [-0.6, y, zc + 0.5], lower(y), 0.07, 0.12, 6, rock, 31, 0);
    mCyl(m, [-0.6, y, zc + 0.42], [-0.6, y, zc + 0.72], 0.2, 0.09, 6, dark, 31, 0);
    for (let f = 0; f < 3; f++) { const a = f * 2 * PI / 3 + k * 0.7; mCyl(m, [-0.6 + cos(a) * 0.17, y + sin(a) * 0.17, zc + 0.5], [-0.6 + cos(a) * 0.3, y + sin(a) * 0.3, zc + 0.02], 0.05, 0.012, 4, rust, 31, 0); } }
  return m;
}
// Faceted ice block: jittered sphere cut by planes
function mBerg(m, c0, r, seed, col, mat, nLon = 9, nLat = 6) {
  const rnd = (a) => { const x = sin(a * 127.1 + seed * 311.7) * 43758.5453; return x - Math.floor(x); }, planes = [], pts = [];
  for (let k = 0; k < 8; k++) { const a = rnd(k + 0.1) * TAU, z = rnd(k + 0.2) * 2 - 1, s = sqrt(1 - z * z); planes.push([cos(a) * s, sin(a) * s, z, 0.58 + 0.32 * rnd(k + 0.3)]); }
  for (let la = 0; la <= nLat; la++) for (let lo = 0; lo < nLon; lo++) { const th = la / nLat * PI, ph = (lo + (la % 2) * 0.5) / nLon * TAU, x = sin(th) * cos(ph), y = sin(th) * sin(ph), z = cos(th);
    let rr = 0.84 + 0.3 * rnd(la * 17 + lo + 1); for (const [px, py, pz, d] of planes) { const dd = x * px + y * py + z * pz; if (dd * rr > d) rr = d / dd; }
    pts.push([c0[0] + x * rr * r[0], c0[1] + y * rr * r[1], c0[2] + z * rr * r[2]]); }
  const tri = (A, B, Cc) => { const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], wx = Cc[0] - A[0], wy = Cc[1] - A[1], wz = Cc[2] - A[2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = hypot(nx, ny, nz); if (l < 1e-7) return;
    const s = (nx * ((A[0] + B[0] + Cc[0]) / 3 - c0[0]) + ny * ((A[1] + B[1] + Cc[1]) / 3 - c0[1]) + nz * ((A[2] + B[2] + Cc[2]) / 3 - c0[2]) < 0 ? -1 : 1) / l; nx *= s; ny *= s; nz *= s;
    mTri(m, mVert(m, A[0], A[1], A[2], nx, ny, nz, col, mat), mVert(m, B[0], B[1], B[2], nx, ny, nz, col, mat), mVert(m, Cc[0], Cc[1], Cc[2], nx, ny, nz, col, mat)); };
  for (let la = 0; la < nLat; la++) for (let lo = 0; lo < nLon; lo++) { const a = pts[la * nLon + lo], b = pts[la * nLon + (lo + 1) % nLon], c = pts[(la + 1) * nLon + lo], d = pts[(la + 1) * nLon + (lo + 1) % nLon];
    if (la % 2) { tri(a, b, d); tri(a, d, c); } else { tri(a, b, c); tri(b, d, c); } }
}
// Faceted crystal shaft a to b, optional off-axis tips
function mShaft(m, a, b, r0, r1, sides, col, mat, tip1 = 0, tip0 = 0, off = 0.25) {
  let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; const l = hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
  // u level across the axis, w as near up as possible
  let ux = abs(dz) < 0.95 ? -dy : 1, uy = abs(dz) < 0.95 ? dx : 0, uz = 0; const ul = hypot(ux, uy); ux /= ul; uy /= ul;
  const wx = dy * uz - dz * uy, wy = dz * ux - dx * uz, wz = dx * uy - dy * ux, ring = [[], []], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], sid = ((a[0] * 12.9898 + a[1] * 78.233 + b[2] * 37.719) % 50 + 50) % 50; // sid: shaft id for shading
  for (let k = 0; k < sides; k++) { const g = -PI / 2 - PI / sides + k * TAU / sides, cx = ux * cos(g) + wx * sin(g), cy = uy * cos(g) + wy * sin(g), cz = uz * cos(g) + wz * sin(g);
    ring[0].push([a[0] + cx * r0, a[1] + cy * r0, a[2] + cz * r0]); ring[1].push([b[0] + cx * r1, b[1] + cy * r1, b[2] + cz * r1]); }
  const flat = (P, E) => { const A = P[0], B = P[1], Cc = P[2]; let nx = (B[1] - A[1]) * (Cc[2] - A[2]) - (B[2] - A[2]) * (Cc[1] - A[1]), ny = (B[2] - A[2]) * (Cc[0] - A[0]) - (B[0] - A[0]) * (Cc[2] - A[2]), nz = (B[0] - A[0]) * (Cc[1] - A[1]) - (B[1] - A[1]) * (Cc[0] - A[0]);
    const nl = hypot(nx, ny, nz); if (nl < 1e-9) return; let cx = 0, cy = 0, cz = 0; for (const q of P) { cx += q[0]; cy += q[1]; cz += q[2]; }
    const s = (nx * (cx / P.length - mid[0]) + ny * (cy / P.length - mid[1]) + nz * (cz / P.length - mid[2]) < 0 ? -1 : 1) / nl; nx *= s; ny *= s; nz *= s;
    const id = P.map((q, e) => mVert(m, q[0], q[1], q[2], nx, ny, nz, col, mat, sid, E[e])); mTri(m, id[0], id[1], id[2]); if (id.length > 3) mTri(m, id[0], id[2], id[3]); };
  for (let k = 0; k < sides; k++) { const k2 = (k + 1) % sides; flat([ring[0][k], ring[0][k2], ring[1][k2], ring[1][k]], [-1, 1, 1, -1]);
    if (tip1) { const ap = [b[0] + dx * tip1 + ux * r1 * off, b[1] + dy * tip1 + uy * r1 * off, b[2] + dz * tip1 + uz * r1 * off]; flat([ring[1][k], ring[1][k2], ap], [-1, 1, 0]); }
    if (tip0) { const ap = [a[0] - dx * tip0 - ux * r0 * off, a[1] - dy * tip0 - uy * r0 * off, a[2] - dz * tip0]; flat([ring[0][k], ring[0][k2], ap], [-1, 1, 0]); } }
}
// ---- style 2 (ice) start gate: crystal clusters, fallen crystal, lamp icicles (lampMesh2)
function gateMesh2(hw) {
  const m = mNew(), Y = hw + 3.0, ice = [0.66, 0.76, 0.76], ice2 = [0.54, 0.68, 0.7], rime = [0.86, 0.88, 0.88], I = 13, RM = 14;
  const rnd = (a) => { const r = sin(a * 127.1 + 311.7) * 43758.5453; return r - Math.floor(r); };
  for (const s of [-1, 1]) {
    if (s < 0) {
      mShaft(m, [0, s * (Y + 0.2), -9], [-0.2, s * (Y - 0.3), 10.6], 2.0, 1.75, 6, ice, I, 2.8, 5, 0.3);
      mShaft(m, [1.4, s * (Y + 1.9), -6], [2.0, s * (Y + 2.7), 7.4], 1.4, 1.2, 6, ice2, I, 1.9, 3, -0.3);
      mShaft(m, [-1.6, s * (Y + 1.6), -5], [-2.5, s * (Y + 2.5), 5.0], 1.1, 0.95, 6, ice, I, 1.5, 2.5, 0.3);
      mShaft(m, [0.9, s * (Y + 3.3), -3], [1.5, s * (Y + 4.7), 3.0], 0.8, 0.7, 6, ice, I, 1.1, 2, 0.25);
      mShaft(m, [-0.7, s * (Y + 3.0), -2], [-1.1, s * (Y + 4.9), 2.0], 0.65, 0.55, 6, ice2, I, 0.9, 1.5, -0.25);
    } else {
      // other side, not mirrored
      mShaft(m, [0.3, Y + 0.4, -9], [0.1, Y - 0.1, 9.9], 2.3, 2.0, 6, ice, I, 1.5, 5, 0.1);
      mShaft(m, [-1.8, Y + 2.2, -7], [-3.3, Y + 4.0, 8.8], 1.5, 1.15, 6, ice2, I, 2.6, 3, 0.2);
      mShaft(m, [1.8, Y + 1.5, -4], [2.2, Y + 1.8, 3.4], 1.3, 1.15, 6, ice, I, 0.9, 2, -0.2);
      mShaft(m, [0.5, Y + 3.7, -2], [0.3, Y + 5.6, 4.6], 0.7, 0.55, 6, ice2, I, 1.2, 1.5, 0.3);
      mShaft(m, [-0.6, Y + 4.4, -2], [-1.3, Y + 6.3, 2.6], 0.5, 0.42, 6, ice, I, 0.8, 1, -0.1);
      mShaft(m, [2.3, Y + 2.6, 1.75], [5.2, Y + 5.6, 2.1], 0.62, 0.5, 6, ice2, I, 0.9, 0.5, 0.15);
    }
    // prop under the fallen crystal
    mShaft(m, [0.5, s * (Y - 0.9), 3.6], [0.2, s * (Y - 4.9), 8.35], 0.6, 0.5, 6, ice2, I, 0.9, 0, 0.2);
    // snow drifts
    for (let k = 0; k < 4; k++) { const a = k * 1.5 + s; mBerg(m, [cos(a) * 2.4, s * (Y + 1.3 + abs(sin(a)) * 2.0), 1.35], [1.5, 1.4, 0.55], k * 2.3 + s + 20, rime, RM, 8, 5); }
  }
  // fallen crystal with snow on top
  const E = Y - 1.3, zc = (y) => 8.85 + 0.45 * y / E, rb = (y) => 1.375 - 0.075 * y / E;
  mShaft(m, [0.2, -E, zc(-E)], [-0.2, E, zc(E)], 1.45, 1.3, 6, ice, I, 1.3, 1.3, 0);
  for (let k = 0; k < 7; k++) { const y = (k / 6 * 2 - 1) * (E - 1.5); mBerg(m, [(rnd(k + 0.3) - 0.5) * 0.5, y, zc(y) + rb(y) * 0.866 + 0.1], [0.75, 1.5, 0.3 + 0.12 * rnd(k)], k * 2.9 + 80, rime, RM, 8, 5); }
  // icicles, short over the middle
  for (let k = 0; k < 56; k++) { const y = ((k + rnd(k + 0.2)) / 56 * 2 - 1) * (E - 0.8), x = -0.2 * y / E + (rnd(k + 0.5) - 0.5) * 1.1, mid = abs(y) < 3.3, len = mid ? 0.15 + 0.3 * rnd(k + 0.8) : 0.35 + 2.0 * rnd(k + 0.8) ** 2;
    mCyl(m, [x, y, zc(y) - rb(y) * 0.866 + 0.06], [x, y, zc(y) - rb(y) * 0.866 - len], 0.07 + 0.055 * len, 0.008, 6, rime, RM, 0); }
  // lamp icicles
  for (let k = 0; k < 5; k++) { const y = (k - 2) * 1.2; mCyl(m, [-0.6, y, zc(y) - rb(y) * 0.866 + 0.08], [-0.6, y, 6.95], 0.3, 0.07, 7, rime, RM, 0); }
  return m;
}
// Style 2 lamp: star with core, six rays, two short ones
const lampMesh2 = () => { const m = mNew(), c = [0.18, 0, -0.1], w = [1, 1, 1]; mCyl(m, c, [0.18, 0, 0.16], 0.17, 0.01, 6, w, 7, 0); mCyl(m, c, [0.18, 0, -0.36], 0.17, 0.01, 6, w, 7, 0);
  for (let k = 0; k < 6; k++) { const a = k * PI / 3 + PI / 6, l = k % 2 ? 0.44 : 0.66; mCyl(m, [0.18, sin(a) * 0.05, -0.1 + cos(a) * 0.05], [0.18, sin(a) * l, -0.1 + cos(a) * l], 0.075, 0.004, 5, w, 7, 0); }
  for (const s of [-1, 1]) mCyl(m, c, [0.18 + s * 0.3, 0, -0.1], 0.07, 0.004, 5, w, 7, 0); return m; };
// Style 1 lamp: two six-sided points base to base
// Style 3 (copper) start gate: ribbed arch, hollow stems, lamp bells (lenses in lampMesh3)
function gateMesh3(hw) {
  const m = mNew(), Y = hw + 2.3, br = [0.2, 0.115, 0.06], dk = [0.085, 0.052, 0.034], cu = [0.36, 0.2, 0.09], M = 15;
  const chain = (pts, seg, col) => { for (let k = 0; k + 1 < pts.length; k++) mCyl(m, pts[k], pts[k + 1], pts[k][3], pts[k + 1][3], seg, col, M, k === 0 ? 1 : 0); };
  const arch = (t) => { const th = t * PI / 2; return [0.25 * sin(th * 2), Y * cos(th) ** 0.62, -0.5 + 9.9 * sin(th) ** 0.72]; };
  for (const s of [-1, 1]) {
    // base dish and stalk
    mCyl(m, [0, s * (Y + 0.3), -0.25], [0, s * (Y + 0.3), -1.5], 2.9, 1.2, 14, br, M, 1);
    chain([[0, s * (Y + 0.3), -1.5, 1.2], [0.1, s * (Y + 0.2), -4, 0.62], [0.25, s * (Y + 0.1), -9, 0.42], [0.3, s * Y, -22, 0.25]], 10, dk);
    mCyl(m, [0, s * (hw + 0.4), -0.6], [0, s * (Y - 1), -0.9], 0.5, 0.7, 8, dk, M, 0);
    // spine
    const N = 16, sp = []; for (let k = 0; k <= N; k++) { const t = k / N, a = arch(t); sp.push([a[0] * s, a[1] * s, a[2], mix(0.66, 0.24, t ** 0.8)]); }
    chain(sp, 10, br);
    // rib pairs
    for (let k = 2; k < N; k++) { const t = (k + (s > 0 ? 0 : 0.5)) / N; if (t > 0.985) continue; const a = arch(t), b = arch(t + 0.01), ty = (b[1] - a[1]) * s, tz = b[2] - a[2], tl = hypot(ty, tz) || 1;
      const ny = tz / tl * s, nz = -ty / tl * s, L = 0.75 + 1.25 * sin(PI * t) ** 1.4, r = mix(0.66, 0.24, t ** 0.8); // n: out of the arch
      for (const f of [-1, 1]) { const Q = (u, w, rr) => [a[0] * s + f * u * L, a[1] * s - ny * w * L, a[2] - nz * w * L, rr];
        chain([Q(r * 0.5 / L, -0.1, 0.13), Q(0.75, -0.16, 0.12), Q(1.35, 0.12, 0.095), Q(1.72, 0.62, 0.065), Q(1.78, 1.2, 0.012)], 5, k % 3 ? br : cu); } }
    // hollow stems
    for (const [x0, y0, x1, y1, z1, r0, r1] of [[1.25, 0.9, 1.7, 1.4, s > 0 ? 5.4 : 7.2, 0.56, 0.47], [-1.2, 0.7, -1.75, 0.95, s > 0 ? 3.3 : 2.4, 0.5, 0.44], [0.2, 1.75, 0.3, 2.5, 1.7, 0.42, 0.38]]) {
      mCyl(m, [x0, s * (Y + y0), -0.5], [x1, s * (Y + y1), z1], r0, r1, 10, br, M, 0);
      mCyl(m, [x1, s * (Y + y1), z1 - 0.02], [x1 + (x1 - x0) * 0.004, s * (Y + y1), z1 + 0.01], r1 * 0.999, r1 * 0.8, 10, cu, M, 0);
      mCyl(m, [x1, s * (Y + y1), z1 - 0.35], [x1, s * (Y + y1), z1 - 0.3], r1 * 0.82, r1 * 0.82, 10, [0.01, 0.012, 0.01], 1, 2); }
    // spine foot collar
    mCyl(m, [0, s * (Y - 0.02), 0.55], [0.02, s * (Y - 0.05), 0.95], 0.8, 0.78, 12, cu, M, 3);
  }
  // dish on a stalk, left side
  { const x = 1.7, y = -(Y + 1.4); chain([[x, y, 7.0, 0.16], [x + 0.1, y - 0.15, 8.6, 0.12], [x + 0.15, y - 0.2, 9.5, 0.1]], 6, br); mCyl(m, [x + 0.15, y - 0.2, 9.45], [x + 0.17, y - 0.22, 9.95], 0.14, 1.45, 14, br, M, 2); }
  // lamp stalks and bells
  const zs = (y) => -0.5 + 9.9 * sin(Math.acos(min(1, (abs(y) / Y) ** (1 / 0.62)))) ** 0.72;
  for (let k = 0; k < 5; k++) { const y = (k - 2) * 1.2;
    chain([[-0.1, y, zs(y) - 0.1, 0.07], [-0.5, y, 8.4, 0.05], [-0.78, y, 7.62, 0.045]], 5, dk);
    mCyl(m, [-0.78, y, 7.66], [-0.78, y, 7.08], 0.07, 0.5, 10, br, M, 0);
    mCyl(m, [-0.78, y, 7.1], [-0.78, y, 7.04], 0.5, 0.53, 10, cu, M, 0); }
  // spine lenses
  for (const f of [-1, 1]) for (let k = -2; k <= 2; k++) { const y = k * 1.05, z = zs(y), th = Math.acos((abs(y) / Y) ** (1 / 0.62)), x = 0.25 * sin(th * 2) * Math.sign(y), r = mix(0.66, 0.24, (th * 2 / PI) ** 0.8);
    mCyl(m, [x + f * (r - 0.04), y, z], [x + f * (r + 0.09), y, z], 0.12, 0.07, 8, [0.2, 1, 0.6], 4, 2); }
  return m;
}
// Style 4 (ash) start gate: capped pumice towers, a span between, glass stalks and thickets (drops in lampMesh4)
// NeoMojara ring. Extrude a circular sector about the local X (racing) axis.
function gateArc(m, a, b, r, R, x, X, colour, mat = 18) {
  const count = Math.ceil((b - a) * 32);
  const vertex = (t, h, d, nx, nr, nt) => {
    const c = cos(t), s = sin(t);
    return mVert(m, d, h * c, h * s, nx, nr * c - nt * s, nr * s + nt * c, colour, mat);
  };
  for (const sign of [-1, 1]) {
    const h = sign > 0 ? R : r, d = sign > 0 ? X : x, t = sign > 0 ? b : a;
    mQuad(m, ...[[r, x], [R, x], [R, X], [r, X]].map(([u, w]) => vertex(t, u, w, 0, 0, sign)));
    let last;
    for (let k = 0; k <= count; k++) {
      const u = mix(a, b, k / count);
      const row = [vertex(u, r, d, sign, 0, 0), vertex(u, R, d, sign, 0, 0),
        vertex(u, h, x, 0, sign, 0), vertex(u, h, X, 0, sign, 0)];
      if (last) for (const j of [0, 2]) mQuad(m, last[j], last[j + 1], row[j + 1], row[j]);
      last = row;
    }
  }
}
const GATE5_CLEAR = TRACK_HW + 1.65;
function gateMesh5() {
  const m = mNew(), R = GATE5_CLEAR, step = PI / 36;
  const iron = [.066, .059, .054], recess = [.018, .016, .015], bronze = [.21, .165, .122], ivory = [.58, .50, .39];
  const arc = (a, b, r, h, x, y, col) => gateArc(m, a, b, R + r, R + h, x, y, col);
  // A continuous dark spine with recessed machinery between two armoured rims.
  arc(0, 2 * PI, .07, 4.12, -1.02, 1.02, recess);
  for (const [r, h, d] of [[.02, .38, 1.18], [.42, 1.2, 1.38], [1.32, 1.51, 1.23],
    [2.83, 3.04, 1.2], [3.1, 4.16, 1.39], [4.18, 4.26, .67]]) arc(0, 2 * PI, r, h, -d, d, iron);
  for (let k = 0; k < 72; k++) {
    const a = k * step + .0013, b = (k + 1) * step - .0013;
    const faded = ivory.map(c => c * (.82 + .16 * sin(k * 73.1)));
    arc(a, b, 0, .13, -1.08, 1.08, k % 5 ? bronze : iron);
    arc(a, b, 4.08, 4.24, -.97, .97, k % 4 ? iron : bronze);
    for (const s of [-1, 1]) {
      const plate = (r, h, d, D, col, start = a, end = b) =>
        arc(start, end, r, h, s < 0 ? -D : d, s < 0 ? -d : D, col);
      for (const r of [.44, 3.13]) {
        if ((k + (r > 2 ? 3 : 0)) % 11 < 2) {
          for (let j = 0; j < 5; j++) plate(r, r + .71, 1.38, 1.51, bronze, a + j * .017, a + j * .017 + .006);
        } else {
          plate(r, r + .7, 1.37, 1.55 + .045 * sin(k * 4.3), faded);
          plate(r + .58, r + .65, 1.49, 1.61, bronze, a + .009, a + .033);
          if (k % 4 === 1) plate(r + .04, r + .54, 1.48, 1.62, bronze, b - .013, b - .008);
        }
      }
      plate(3.92, 4.14, 1.38, 1.5, faded);
      plate(.17, .31, 1.16, 1.29, bronze);
      plate(1.84, 2.71, 1, 1.09, k % 7 ? bronze : recess);
      if (k % 7 === 0 || k % 11 === 3) {
        plate(1.45, 1.94, 1.19, 1.39, iron, a, a + .029);
        plate(2.46, 2.93, 1.19, 1.39, bronze, b - .023, b);
      }
      plate(1.9, 2.61, 1.08, 1.18, k % 6 ? iron : bronze, a + .006, b - .006);
      plate(1.83, 2.7, 1.08, 1.25, bronze, a, a + .005);
      if (k % 3) plate(2.12, 2.58, 1.16, 1.22, k % 5 === 1 ? faded : bronze, a + .014, b - .023);
    }
  }
  // Ribbed couplings at the cardinal points and small aerials on the outer hull.
  for (let k = 0; k < 4; k++) {
    const t = k * PI / 2;
    mAt(m, 0, 0, 0, 0, t);
    for (const z of [-.36, 0, .36]) {
      mBox(m, 0, R + 2.1, z, 1.84, 2.37, .15, .06, bronze, 18);
      for (const s of [-1, 1]) {
        mBox(m, s * 1.83, R + 2.1, z, .1, 1.85, .09, .03, z ? bronze : ivory, 18);
        mBox(m, s * 1.89, R + 2.1, z, .09, .49, .08, .02, ivory, 18);
      }
    }
    for (const off of [.39, 1.14]) {
      mAt(m, 0, 0, 0, 0, t + off);
      mBox(m, 0, R + 4.3, 0, .6, .16, .32, .05, iron, 18);
      for (const z of [-.19, 0, .19]) mBox(m, .22, R + 4.45, z, .025, z ? .55 : .96, .025, 0, iron, 18);
    }
    mAt(m);
  }
  return m;
}
// Five independently switched sectors, each repeated on the underside of the track.
function lampMesh5() {
  const m = mNew(), R = GATE5_CLEAR, white = [1, 1, 1];
  for (const a of [0, PI]) for (let j = 0; j < 4; j++) {
    const t = a + j * PI / 20, start = t + (j ? .009 : .018), end = t + PI / 20 - (j === 3 ? .018 : .007);
    for (const s of [-1, 1]) for (const r of [1.61, 2.73])
      gateArc(m, start, end, R + r, R + r + (r < 2 ? .065 : .043), s < 0 ? -1.27 : 1, s < 0 ? -1 : 1.27, white, 7);
    for (const r of [-.03, 4.245]) gateArc(m, start, end, R + r, R + r + .05, -.063, .063, white, 7);
  }
  return m;
}
const ASHFALL_WALL_DROP = (TRACK_WALL - .12) * (1 - wallScale(4));
const GATE4_TIP = [6.9, 6.1, 7.3, 6.45, 7.05]; // heights of the five lit spike ends
function gateMesh4(hw) {
  const m = mNew(), Y = hw + 0.62, T = TRACK_WALL - ASHFALL_WALL_DROP, bo = [0.9, 0.3, 0.3], M = 16, rn = (a) => { const r = sin(a * 12.9898) * 43758.5453; return r - floor(r); };
  const lump = (x, y, z) => sin(x * 2.3 + y * 1.1 + 0.7) * sin(y * 1.9 + z * 2.7 + 2.1) * 0.6 + sin(x * 5.1 + z * 4.3) * sin(y * 4.7 + z * 1.3 + 1.0) * 0.4;
  // smooth lumpy tube through [x, y, z, r] points
  const tube = (P, seg, wob = 0.12, sw = 1, vf = null) => { const R = []; for (let k = 0; k < P.length; k++) { const a = P[max(k - 1, 0)], b = P[min(k + 1, P.length - 1)]; let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const l = hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
      let ux = 1 - tx * tx, uy = -tx * ty, uz = -tx * tz; const ul = hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul; const wx = ty * uz - tz * uy, wy = tz * ux - tx * uz, wz = tx * uy - ty * ux, ring = [];
      for (let e = 0; e <= seg; e++) { const f = (e % seg) / seg * TAU, nx = ux * cos(f) + wx * sin(f), ny = uy * cos(f) + wy * sin(f), nz = uz * cos(f) + wz * sin(f), c = P[k], r = c[3] * (1 + (sw - 1) * sin(f) ** 2) * (1 + wob * lump(c[0] + nx * c[3], c[1] + ny * c[3], c[2] + nz * c[3]));
        ring.push(mVert(m, c[0] + nx * r, c[1] + ny * r, c[2] + nz * r, nx, ny, nz, vf ? [0.9, ty * 0.5 + 0.5, tz * 0.5 + 0.5] : bo, M, e / seg, vf ? vf(k) : 0)); }
      R.push(ring); }
    for (let k = 0; k + 1 < R.length; k++) for (let e = 0; e < seg; e++) mQuad(m, R[k][e], R[k][e + 1], R[k + 1][e + 1], R[k + 1][e]); };
  const blob = (x, y, z, r, ax, ay, az, seg = 10) => { const P = []; for (let k = 0; k <= 6; k++) { const f = k / 6 * PI; P.push([x - ax * r * cos(f), y - ay * r * cos(f), z - az * r * cos(f), max(r * sin(f), 0.004)]); } tube(P, seg, 0.2); };
  // arched body of vertebrae: pinched between, taller than wide, swelling into feet on the barriers
  const KN = 23, N = KN * 8, SW = 1.3, zs = (a) => T + 0.2 + (8.9 - T) * max(cos(a), 0) ** 0.75, C = (a) => [-0.78 * max(cos(a), 0) ** 1.5, Y * sin(a), zs(a)];
  const sc = (a) => (a / PI + 0.5) * KN, rr = (a) => { const fr = sc(a) - floor(sc(a)), d = min(fr, 1 - fr); return (0.4 + 0.5 * sin(a) ** 6) * (1 - 0.17 * exp(-((d / 0.07) ** 2)) + 0.05 * sin(fr * PI)); }, body = [], bodyA = [];
  for (let k = 0; k <= N; k++) { const a = (k / N - 0.5) * PI * 0.985, c = C(a); body.push([c[0], c[1], c[2], rr(a)]); bodyA.push(1 + sc(a)); } tube(body, 20, 0.07, SW, (k) => bodyA[k]);
  for (const s of [-1, 1]) { for (const [dx, r] of [[-0.75, 0.62], [0.7, 0.55], [0.05, 0.8]]) blob(dx, s * (Y + 0.05), T + 0.25, r, 0, 0, 1, 12);
    for (const dx of [-3.0, -1.7, 1.6, 2.8]) tube([[dx * 0.12, s * Y, T + 0.75, 0.42], [dx * 0.45, s * (Y + 0.04), T + 0.42, 0.3], [dx * 0.8, s * Y, T + 0.2, 0.2], [dx, s * Y, T + 0.08, 0.05]], 8, 0.15); }
  // one stubby flat-topped process on each vertebra, threads dripping underneath
  for (let k = 0; k < KN; k++) { const a = ((k + 0.5) / KN - 0.5) * PI, c = C(a), p0 = C(a - 0.02), p1 = C(a + 0.02), L = hypot(p1[1] - p0[1], p1[2] - p0[2]), ny = -(p1[2] - p0[2]) / L, nz = (p1[1] - p0[1]) / L, r = rr(a) * SW, s = (0.85 + 0.35 * rn(k * 2.3)) * (k < 1 || k > KN - 2 ? 0.7 : 1), dx = (rn(k * 5.1) - 0.5) * 0.06;
    tube([[-0.25, 0.4], [0.02, 0.33], [0.22, 0.24], [0.42, 0.215], [0.56, 0.235], [0.64, 0.21], [0.69, 0.12], [0.7, 0.01]].map(([h, q]) => [c[0] + dx, c[1] + ny * (r * 0.85 + h * s), c[2] + nz * (r * 0.85 + h * s), q * s]), 10, 0.16);
    if (abs(a) < 1.25) for (let e = 0; e < 4; e++) { const g = rn(k * 7.3 + e * 1.9), x = c[0] + (rn(k * 3.7 + e) - 0.5) * 0.45, y = c[1] + (rn(k * 1.3 + e * 4.1) - 0.5) * 0.4, z0 = c[2] - r * 0.55, len = r * 0.5 + 0.12 + 0.75 * g * g;
      tube([[x, y, z0, 0.05], [x, y, z0 - len * 0.45, 0.022], [x, y, z0 - len * 0.85, 0.011], [x, y, z0 - len, 0.003]], 5, 0); } }
  // uneven spikes hanging underneath, five end in the start lights
  const hang = (y, len, lamp) => { const a = Math.asin(y / Y), c = C(a), r = rr(a) * SW, z0 = c[2] - r * 0.6, x1 = lamp ? -0.78 : c[0] + (rn(y * 7.7) - 0.5) * 0.3, zt = lamp ? len : z0 - len, b = lamp ? 0.2 : 0.09 + 0.06 * min(len, 2), bend = (rn(y * 2.9) - 0.5) * 0.25;
    tube([[c[0], y, z0 + r * 0.3, b * 2.2], [c[0], y, z0 - 0.1, b * 1.3], [mix(c[0], x1, 0.4), y + bend, mix(z0, zt, 0.35), b * 0.85], [mix(c[0], x1, 0.8), y + bend * 1.3, mix(z0, zt, 0.7), b * 0.55], [x1, y + (lamp ? 0 : bend), zt, lamp ? 0.1 : 0.012]], 8, 0.1); };
  for (let l = 0; l < 5; l++) hang((l - 2) * 1.2, GATE4_TIP[l], 1);
  for (let k = 0; k < 26; k++) { const y = (k / 25 * 2 - 1) * (Y - 1.6) + (rn(k * 1.7) - 0.5) * 0.3; if (abs(((y / 1.2) % 1 + 1.5) % 1 - 0.5) < 0.22 && abs(y) < 2.9) continue; hang(y, 0.35 + 1.5 * rn(k * 3.1) ** 2 * (abs(y) < Y - 3.5 ? 1 : 0.5), 0); }
  return m;
}
// Style 4 start lamp: the glowing end of a spike under the gate's arch
const lampMesh4 = () => { const m = mNew(); mCyl(m, [0, 0, 0.25], [0, 0, 0.05], 0.1, 0.075, 10, [1, 1, 1], 7, 0); mCyl(m, [0, 0, 0.05], [0, 0, -0.2], 0.075, 0.035, 10, [1, 1, 1], 7, 0); mCyl(m, [0, 0, -0.2], [0, 0, -0.34], 0.035, 0.004, 10, [1, 1, 1], 7, 2); return m; };
// Style 3 lamp lens
const lampMesh3 = () => { const m = mNew(); mCyl(m, [0, 0, 0.2], [0, 0, 0], 0.16, 0.36, 10, [1, 1, 1], 7, 0); mCyl(m, [0, 0, 0], [0, 0, -0.2], 0.36, 0.12, 10, [1, 1, 1], 7, 2); return m; };
const lampMesh1 = () => { const m = mNew(); mCyl(m, [0.18, 0, 0.1], [0.18, 0, 0.5], 0.27, 0.05, 6, [1, 1, 1], 7, 0); mCyl(m, [0.18, 0, 0.1], [0.18, 0, -0.62], 0.27, 0.01, 6, [1, 1, 1], 7, 0); return m; };
const lampMesh = () => { const m = mNew(); mCyl(m, [0, 0, 0], [-0.03, 0, 0], 0.31, 0.29, 20, [1, 1, 1], 7, 2); return m; };
// ---- mine on the road: iron dish, band, studs, top lamp
function mineMesh() {
  const m = mNew();
  mCyl(m, [0, 0, 0], [0, 0, 0.05], 0.44, 0.46, 20, COL_IRON, 3); mCyl(m, [0, 0, 0.05], [0, 0, 0.13], 0.46, 0.36, 20, COL_IRON, 3, 0);
  mCyl(m, [0, 0, 0.13], [0, 0, 0.17], 0.36, 0.33, 20, [0.85, 0.6, 0.04], 1, 2); mCyl(m, [0, 0, 0.17], [0, 0, 0.2], 0.2, 0.17, 16, COL_TRIM, 1, 2);
  for (let k = 0; k < 8; k++) { const a = k / 8 * TAU, c = cos(a), s = sin(a); mCyl(m, [c * 0.4, s * 0.4, 0.07], [c * 0.6, s * 0.6, 0.1], 0.05, 0.012, 6, COL_STEEL, 3, 2); }
  mCyl(m, [0, 0, 0.2], [0, 0, 0.3], 0.15, 0.09, 12, [1, 1, 1], 7, 2);
  return m;
}
// ---- spike stars on the road
function spikesMesh() {
  const m = mNew(), P = [[0, 0, 0], [0.3, 0.12, 1], [-0.22, 0.26, 2.2], [-0.3, -0.14, 0.7], [0.1, -0.32, 1.6], [0.36, -0.2, 2.9], [0.05, 0.36, 0.3], [-0.05, -0.02, 2], [0.2, 0.3, 1.2], [-0.4, 0.08, 2.6]];
  for (const [x, y, a] of P) { const h = 0.06, L = 0.17;
    mCyl(m, [x, y, h], [x, y, h + L], 0.024, 0.002, 6, COL_STEEL, 3, 0);
    for (let k = 0; k < 3; k++) { const t = a + k / 3 * TAU; mCyl(m, [x, y, h], [x + cos(t) * L * 0.94, y + sin(t) * L * 0.94, 0.004], 0.024, 0.002, 6, COL_STEEL, 3, 0); } }
  return m;
}
// ---- hovercraft mine: spiked red ball with lamp ring
function ballMineMesh() {
  const m = mNew(), R = 0.3, zc = 0.4, prof = [];
  for (let k = 0; k <= 12; k++) { const a = -PI / 2 + PI * k / 12; prof.push([sin(a) * R, max(cos(a) * R, 0.001), k / 12]); }
  mAt(m, 0, 0, zc); mLathe(m, prof, 22, [0.5, 0.012, 0.012], 3); mAt(m);
  for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const a = R - 0.02, b = R + (z < 0 ? 0.1 : 0.14); mCyl(m, [x * a, y * a, zc + z * a], [x * b, y * b, zc + z * b], 0.075, 0.004, 10, COL_STEEL, 3, 0); }
  mCyl(m, [0, 0, zc + R * 0.935], [0, 0, zc + R * 0.975], 0.17, 0.12, 16, [1, 1, 1], 7, 0);
  return m;
}
// ---- road items: oil pools and bonus signs
// Slowing heap (sand, snow) in colour c
const SLOW_HEAP = [[0, 0, 1.2, 0.1], [0.8, 0.5, 0.75, 0.07], [-0.85, 0.4, 0.66, 0.08], [-0.4, -0.85, 0.72, 0.06], [0.8, -0.65, 0.6, 0.07], [1.45, 0, 0.34, 0.04], [-1.3, -0.35, 0.36, 0.04]];
// Visual spread only. The braking footprint stays independent of the skirt.
const DRIFT_SPREAD = 1.35;
// A single continuous surface. The buried skirt closes the fringe on slopes.
function driftMesh(sand = false, cinder = false) {
  const m = mNew(), N = 64, step = 4 / N, heights = new Float32Array((N+1)**2);
  const at = (i,j) => i + j * (N+1);
  for (let j=0; j<=N; j++) for (let i=0; i<=N; i++) {
    const x = step*i-2, y = step*j-2;
    const grain = landN(x*3+59, y*3) - .5, swell = landN(x*1.7,y*1.7+91) - .5;
    let z = -.16;
    if (cinder) {
      // Fold the plateau's warped ridges into the trap footprint.
      const u = x+.27*y, v = y-.27*x, warp = landF(u*.7,v*.7);
      const ridge = landN(u*1.1+warp,v*1.9)+.22*grain;
      const spine = sstep(.48,.92,ridge);
      const skirt = 1-sstep(.12,1.64,hypot(u*.88,v*1.17)+.29*swell+.14*grain);
      z = skirt*(.42+.46*warp+.34*spine+.055*landN(x*8,y*8))-.055;
    } else for (const [cx,cy,r,h] of SLOW_HEAP) {
      const t = hypot(x-cx,y-cy)/r + .14*swell + .09*grain;
      const cap = 1 - sstep(.18,1.08,t);
      const bank = h * (cx === 0 ? 5.3 : 2.9) * cap + .065 * (1-t) - .045;
      // Smooth maximum joins wind-packed lobes without overlapping shells.
      z = max(z, bank) + .025 * max(0, 1 - abs(z-bank)/.1)**2;
    }
    if (sand && !cinder) {
      const apron = .15*(1-sstep(.75,1.95,hypot(x*.95-.05,y*1.02+.05)+.42*swell+.12*grain)) - .012;
      z = max(z,apron) + .03*max(0,1-abs(z-apron)/.13)**2;
    }
    heights[at(i,j)] = z + (.105*swell + .055*grain) * sstep(-.05,.17,z);
  }
  for (let j=0; j<=N; j++) for (let i=0; i<=N; i++) {
    const k = at(i,j), z = heights[k];
    const nx = heights[at(max(0,i-1),j)] - heights[at(min(N,i+1),j)];
    const ny = heights[at(i,max(0,j-1))] - heights[at(i,min(N,j+1))];
    const slope = cinder ? sstep(.045,.27,z) : sand ? sstep(.01,.14,z) : 1;
    const nz = 2*step*DRIFT_SPREAD, len = hypot(nx*slope,ny*slope,nz);
    mVert(m,(step*i-2)*DRIFT_SPREAD,(step*j-2)*DRIFT_SPREAD,z,nx*slope/len,ny*slope/len,nz/len,[1,1,1],sand ? 30 : 29);
    if (i && j && max(z,heights[k-1],heights[k-N-1],heights[k-N-2]) > -.08)
      mQuad(m,k-N-2,k-N-1,k,k-1);
  }
  return m;
}
function slowMesh(c) {
  const m = mNew(), P = SLOW_HEAP;
  P.forEach(([x, y, r, h], k) => { const d = 0.9 + (k % 3) * 0.05, cc = [c[0] * d, c[1] * d, c[2] * d]; mCyl(m, [x, y, 0.002], [x, y, h * 0.5], r, r * 0.8, 20, cc, 28, 0); mCyl(m, [x, y, h * 0.5], [x, y, h], r * 0.8, r * 0.4, 20, cc, 28, 0); mCyl(m, [x, y, h], [x, y, h + 0.012], r * 0.4, 0.01, 20, cc, 28, 0); });
  return m;
}
// Puddle colours by planet: body, glow, glow strength, 1 for ice set in the road
const OIL_BLACK = [[.002,.002,.003],[0,0,0],0,0];
const PUDDLES = {
  cinder: OIL_BLACK, verdigris: OIL_BLACK, ochre: OIL_BLACK,
  ashfall: [[.12,.06,.2],[.5,.2,1],1.5,0],
  brine: [[.03,.098,.118],[0,0,0],0,1],
  umbra: [[.25,.02,.002],[1,.15,.006],2,0],
  toxic: [[.015,.16,.02],[.08,1,.05],1.1,0]
};
// A flat square, the shader cuts the shore out of it
function puddleMesh([body]) {
  const m = mNew(), R = 2.1, at = (x,y) => mVert(m,x,y,.03,0,0,1,body,32);
  mQuad(m,at(-R,-R),at(R,-R),at(R,R),at(-R,R));
  return m;
}
function fixMesh() { const m = mNew(), g = [0.08, 1, 0.22]; mBox(m, 0, 0, 0, 0.36, 0.1, 0.1, 0.02, g, 4); mBox(m, 0, 0, 0, 0.1, 0.36, 0.1, 0.02, g, 4); mBox(m, 0, 0, 0, 0.1, 0.1, 0.36, 0.02, g, 4); return m; }
function ammoMesh() {
  const m = mNew(); mAt(m, 0, 0, 0, 0, 1.1);
  mCyl(m, [0, 0, -0.07], [0, 0, 0.07], 0.34, 0.34, 18, COL_IRON, 3);
  for (const e of [-1, 1]) { mCyl(m, [0, 0, e * 0.07], [0, 0, e * 0.11], 0.26, 0.22, 16, [0.85, 0.6, 0.04], 1, 2); mCyl(m, [0, 0, e * 0.11], [0, 0, e * 0.16], 0.12, 0.08, 12, [1, 0.25, 0.04], 4, 2); }
  mAt(m); return m;
}
// Gold coin on edge, and a gun shell
function moneyMesh() { const m = mNew(), g = [0.5, 0.27, 0.02]; mAt(m, 0, 0, 0, 0, 1.1); mCyl(m, [0, 0, -0.05], [0, 0, 0.05], 0.36, 0.36, 22, g, 4); for (const e of [-1, 1]) mCyl(m, [0, 0, e * 0.05], [0, 0, e * 0.075], 0.25, 0.25, 18, [0.8, 0.42, 0.02], 4, 2); mAt(m); return m; }
function shellMesh() { const m = mNew(), u = [0.707, 0, 0.707], P = (t) => [u[0] * t, 0, u[2] * t]; mCyl(m, P(-0.34), P(0.1), 0.13, 0.13, 14, [0.9, 0.62, 0.12], 3); mCyl(m, P(-0.38), P(-0.34), 0.16, 0.16, 14, [0.6, 0.4, 0.08], 3); mCyl(m, P(0.1), P(0.38), 0.13, 0.02, 14, [0.72, 0.78, 0.86], 3); return m; }
// Speed pad: dark plate with three arrows along x
function boostMesh() {
  const m = mNew(), c = [0.06, 0.2, 0.7];
  mCyl(m, [-0.24, 0, 0], [0.2, 0, 0], 0.15, 0.15, 16, c, 3, 0); mCyl(m, [-0.24, 0, 0], [-0.32, 0, 0], 0.15, 0.09, 16, c, 3, 2); mCyl(m, [0.2, 0, 0], [0.28, 0, 0], 0.15, 0.07, 16, c, 3, 0);
  mCyl(m, [0.28, 0, 0], [0.38, 0, 0], 0.07, 0.07, 12, COL_IRON, 3, 2);
  for (const x of [-0.12, 0.08]) mCyl(m, [x - 0.035, 0, 0], [x + 0.035, 0, 0], 0.158, 0.158, 16, [0.15, 0.6, 1], 4, 0);
  return m;
}
// ---- projectiles and blast ball (radius 1)
// Rocket with nose along x, hovercraft shot orb
function rocketMesh() { const m = mNew(); mCyl(m, [-0.34, 0, 0], [0.22, 0, 0], 0.07, 0.07, 12, [0.72, 0.72, 0.75], 3, 0); mCyl(m, [0.22, 0, 0], [0.5, 0, 0], 0.07, 0.006, 12, COL_RED, 1, 0);
  mCyl(m, [-0.34, 0, 0], [-0.4, 0, 0], 0.07, 0.045, 12, COL_DARK, 3, 0); mCyl(m, [-0.4, 0, 0], [-0.405, 0, 0], 0.045, 0.045, 12, [1, 0.12, 0.03], 4, 3);
  for (let k = 0; k < 4; k++) { const a = k * PI / 2 + PI / 4, c = cos(a), sn = sin(a); mBlade(m, [[-0.1, c * 0.06, sn * 0.06], [-0.36, c * 0.06, sn * 0.06], [-0.4, c * 0.19, sn * 0.19], [-0.3, c * 0.19, sn * 0.19]], [0, -sn, c], 0.008, COL_RED, 1); }
  return m; }
function orbMesh() { const m = mNew(), col = [1, 0.06, 0.04], N = 10, M2 = 16, G = [];
  for (let i = 0; i <= N; i++) { const a = -PI / 2 + PI * i / N, row = []; for (let j = 0; j <= M2; j++) { const b = TAU * j / M2, x = cos(a) * cos(b), y = cos(a) * sin(b), z = sin(a); row.push(mVert(m, x * 0.19, y * 0.19, z * 0.19, x, y, z, col, 17)); } G.push(row); }
  for (let i = 0; i < N; i++) for (let j = 0; j < M2; j++) mQuad(m, G[i][j], G[i][j + 1], G[i + 1][j + 1], G[i + 1][j]);
  return m; }
function ballMesh() { const m = mNew(), prof = []; for (let k = 0; k <= 14; k++) { const a = -PI / 2 + PI * k / 14; prof.push([sin(a), max(cos(a), 0.001), k / 14]); } mLathe(m, prof, 24, [1, 1, 1], 9); return m; }

// ---- track road and walls
// Mesh with its triangles grouped by 48 m squares
// parts: per square its box (min x y z, max x y z), first index, index count
function cellMesh(v, NF, ix) {
  const C = 48, T = ix.length / 3, cell = new Uint32Array(T);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity;
  for (let i = 0; i < v.length; i += NF) { x0 = min(x0, v[i]); x1 = max(x1, v[i]); y0 = min(y0, v[i + 1]); }
  const row = floor((x1 - x0) / C) + 1, boxes = [];
  for (let t = 0; t < T; t++) {
    const a = ix[t * 3] * NF, b = ix[t * 3 + 1] * NF, c = ix[t * 3 + 2] * NF;
    const k = cell[t] = floor(((v[a + 1] + v[b + 1] + v[c + 1]) / 3 - y0) / C) * row + floor(((v[a] + v[b] + v[c]) / 3 - x0) / C);
    const B = boxes[k] ??= [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity, 0, 0];
    for (const o of [a, b, c]) for (let e = 0; e < 3; e++) { if (v[o + e] < B[e]) B[e] = v[o + e]; if (v[o + e] > B[e + 3]) B[e + 3] = v[o + e]; }
    B[7] += 3;
  }
  const parts = [], next = new Uint32Array(boxes.length), out = new Uint32Array(ix.length); let at = 0;
  boxes.forEach((B, k) => { B[6] = next[k] = at; at += B[7]; parts.push(B); });
  for (let t = 0; t < T; t++) { const o = next[cell[t]]; next[cell[t]] += 3; out[o] = ix[t * 3]; out[o + 1] = ix[t * 3 + 1]; out[o + 2] = ix[t * 3 + 2]; }
  return { vb: vbuf(v), ib: vbuf(out, BU.INDEX), n: out.length, parts };
}
function roadMesh(tr) {
  const n = tr.n, q = tr.quad, SUB = 8, v = [], ix = [], nrm = [], X = tr.cross.filter((c) => c.kind === 2), circ = (a, b) => { const d = abs(a - b) % n; return min(d, n - d); };
  // smooth normal per waypoint from adjacent tiles
  for (let i = 0; i < n; i++) { const a = ((i + n - 1) % n) * 6, b = i * 6, N = tr.nrm; let x = N[a] + N[a + 3] + N[b] + N[b + 3], y = N[a + 1] + N[a + 4] + N[b + 1] + N[b + 4], z = N[a + 2] + N[a + 5] + N[b + 2] + N[b + 5]; const l = hypot(x, y, z); nrm.push([x / l, y / l, z / l]); }
  for (let i = 0; i <= n; i++) {
    const k = i % n, o = k * 12, s = i === n ? tr.len : tr.sd[k];
    let plain = 0; for (const c of X) plain = max(plain, 1 - sstep(2.5, 5, min(circ(k, c.a), circ(k, c.b))));
    for (let c = 0; c <= SUB; c++) { const t = c / SUB; v.push(mix(q[o], q[o + 3], t), mix(q[o + 1], q[o + 4], t), mix(q[o + 2], q[o + 5], t), nrm[k][0], nrm[k][1], nrm[k][2], t * 2 - 1, s, tr.kap[k], tr.w[k], plain); }
  }
  // Replace overlapping level roads with one junction.
  // Match the corners to the cuts in wallMesh, keep each approach's texture axes.
  const skip = new Uint8Array(n), row = SUB + 1, stride = 11;
  for (const { a, b } of X) {
    const arms = [];
    for (const at of [a, b]) for (const dir of [-1, 1]) {
      const corners = [0, 1].map(side => {
        // Walk in from the straight to the first open wall tile,
        // within the nine tiles reserved on each side.
        let i = at + 9*dir;
        while (i !== at-dir && !(tr.gap[i-dir] & (1 << side))) i -= dir;
        const t = clamp(tr.cut[4*i + side*2 + (dir < 0 ? 1 : 0)], 0, 1);
        const j = (i*row + side*SUB)*stride;
        const p = v.slice(j,j+stride).map((u,k) => mix(u,v[j+row*stride+k],t));
        p[10] = 1;
        return { at:i+t, p };
      });
      const [l,r] = corners;
      // Stop at the first intact row.
      const end = dir < 0 ? ceil(min(l.at,r.at)) - 1 : floor(max(l.at,r.at)) + 1;
      skip.fill(1, min(at,end), max(at,end));
      arms.push({ corners, end, dir });
    }
    const main = arms.slice(2).flatMap(arm => arm.corners);
    for (const { corners } of arms.slice(0,2)) for (const { p } of corners) {
      const dist = q => hypot(p[0]-q.p[0],p[1]-q.p[1]);
      const near = main.reduce((m,q) => dist(q) < dist(m) ? q : m);
      for (let j = 0; j < 3; j++) p[j] = near.p[j] = (p[j]+near.p[j])*.5;
    }
    for (const { corners, end, dir } of arms) {
      const base = row*end, rim = [];
      for (let j = 0; j <= SUB; j++) rim.push(base+j);
      for (const side of [1,0]) {
        const c = corners[side], edge = [];
        for (let i = end-dir; (i-c.at)*dir > 1e-6; i -= dir) edge.push(i*row+side*SUB);
        c.id = v.length/stride; v.push(...c.p);
        if (side) rim.push(...edge,c.id); else rim.push(c.id,...edge.reverse());
      }
      if (dir > 0) rim.reverse();
      const centre = v.length/stride;
      for (let k = 0; k < stride; k++) v.push((v[base*stride+k]+v[(base+SUB)*stride+k]+corners[0].p[k]+corners[1].p[k])*.25);
      // On a skew junction keep the centre on the approach slope.
      const at = (2*end+corners[0].at+corners[1].at)*.25, i = floor(at);
      v[centre*stride+2] = mix(tr.pz[i],tr.pz[i+1],at-i);
      for (let j = 0; j < rim.length; j++) ix.push(centre,rim[j],rim[(j+1)%rim.length]);
    }
    const [l,r,L,R] = main.map(c => c.id);
    ix.push(l,r,R,l,R,L);
  }
  // triangles split like the physics tiles, skipping holes and junctions
  for (let i = 0; i < n; i++) if (!skip[i] && !(tr.gap[i] & 4)) for (let c = 0; c < SUB; c++) { const a = i * (SUB + 1) + c, b = a + SUB + 1; ix.push(a, a + 1, b + 1, a, b + 1, b); }
  // road under a broken bridge end
  for (let i = 0; i < n; i++) if (tr.under[i]) {
    const b0 = v.length / 11;
    for (let e = 0; e < 2; e++) { const k = (i + e) % n, o = k * 12; for (let c = 0; c <= SUB; c++) { const t = c / SUB; v.push(mix(q[o], q[o + 3], t), mix(q[o + 1], q[o + 4], t), tr.uz[k], 0, 0, 1, t * 2 - 1, tr.sd[i] + (e ? tr.dl[i] : 0), tr.kap[k], tr.w[k], 0); } }
    for (let c = 0; c < SUB; c++) { const a = b0 + c, b = a + SUB + 1; ix.push(a, a + 1, b + 1, a, b + 1, b); }
  }
  return cellMesh(new Float32Array(v), 11, ix);
}
// Walls along both edges, islands, bridge undersides and piers, hole faces. Style 1: shard ridge
function wallMesh(tr, depth, style = 0, ground = null) {
  const n = tr.n, q = tr.quad, v = [], ix = [], NF = 11;
  if (style === 4) depth = max(depth, 2.4); // thick body
  if (style === 5) depth = max(depth, 2.0);
  const zg5 = style === 5 ? Math.min(...tr.pz) - (PLANETS[tr.planet].key === 'ochre' ? 32 : 172) : 0;
  const prof = style === 6 ? [[0,0],[.15,.21],[.24,TRACK_WALL],[.24,TRACK_WALL],[.97,TRACK_WALL],[.97,TRACK_WALL],[1.32,-depth]] : style === 4 ? [[0, 0], [0.08, 0.3], [0.16, TRACK_WALL - 0.12], [0.16, TRACK_WALL - 0.12], [0.06, TRACK_WALL + 0.02], [0.22, TRACK_WALL + 0.2], [0.6, TRACK_WALL + 0.26], [1.0, TRACK_WALL + 0.14], [1.2, TRACK_WALL - 0.12], [1.08, TRACK_WALL - 0.42], [0.86, TRACK_WALL - 0.5], [0.86, TRACK_WALL - 0.5], [0.86, -1.35], [0.98, -1.5], [0.9, -depth]] : style === 5 ? [[0, 0], [0.12, 0.36], [0.3, TRACK_WALL], [0.3, TRACK_WALL], [1.05, TRACK_WALL - 0.04], [1.05, TRACK_WALL - 0.04], [1.3, -depth]] : style ? [[0, 0], [0.1, 0.34], [0.3, TRACK_WALL], [0.3, TRACK_WALL], [0.37, TRACK_WALL], [0.37, TRACK_WALL], [0.62, -depth]] : [[0, 0], [0.1, 0.3], [0.17, TRACK_WALL], [0.17, TRACK_WALL], [0.55, TRACK_WALL], [0.55, TRACK_WALL], [0.62, -depth]], P = prof.length, EX = prof[P - 1][0];
  const scale = wallScale(style), wallTop = TRACK_WALL * scale;
  // Keep the material coordinates of the inner lights and the size of the caps.
  const faceScale = style === 4 ? 1 : scale;
  if (faceScale !== 1) {
    for (let p = 1; p <= 5; p++) prof[p][1] *= faceScale;
  }
  // Shorten the inner wall and translate its entire rounded cap intact.
  if (style === 4) {
    prof[1][1] *= wallScale(4);
    for (let p = 2; p <= 11; p++) prof[p][1] -= ASHFALL_WALL_DROP;
  }
  // style 4: the roll swells and thins along the lap
  const pxf = (p, k, side) => style === 4 && p > 4 && p < 10 ? prof[p][0] * (0.9 + 0.25 * (0.5 + 0.5 * sin(k * 0.83 + side * 2.1) * sin(k * 0.31 + 1.3))) : prof[p][0];
  const pz = (p, k, side) => { if (style === 4) return prof[p][1] + (p > 4 && p < 9 ? 0.1 * sin(k * 1.37 + side * 1.9) * sin(k * 0.53 + 0.7) : 0); if (!style || style > 2 || p < 2 || p > 5) return prof[p][1]; const r = sin(k * 12.9898 + side * 78.233) * 43758.5453; return prof[p][1] * (0.72 + 0.62 * (r - Math.floor(r))); };
  // per-point outline normals, doubled points give sharp edges
  const pn = (style === 4 ? [[0, 1], [0, 2], [1, 2], [3, 4], [3, 5], [4, 6], [5, 7], [6, 8], [7, 9], [8, 10], [9, 10], [11, 12], [11, 13], [12, 14], [13, 14]] : [[0, 1], [0, 2], [1, 2], [3, 4], [3, 4], [5, 6], [5, 6]]).map(([a, b]) => { const dx = prof[b][0] - prof[a][0], dz = prof[b][1] - prof[a][1], l = hypot(dx, dz); return [-dz / l, dx / l]; });
  // NeoMojara: height of the sand at the outer foot
  const land = style === 5 && PLANETS[tr.planet].key === 'ochre' && !gfxActive.terrain ? mojaveOnce(tr).H : null;
  const heights = land || ground;
  const sandAt = (x, y) => {
    const c = tr.gspan/BASIN_N, a = clamp((x-tr.gx)/c+BASIN_N/2,0,BASIN_N-1), b = clamp((y-tr.gy)/c+BASIN_N/2,0,BASIN_N-1), i = floor(a), j = floor(b), o = j*(BASIN_N+1)+i;
    return mix(mix(heights[o],heights[o+1],a-i),mix(heights[o+BASIN_N+1],heights[o+BASIN_N+2],a-i),b-j);
  };
  // lowest ground within r of a point, above a surface if one is given
  const lowest = (x, y, r, base = () => 0) => {
    let z = 1e9;
    for (let e = 0; e < 36; e++) { const a = e*PI/6, d = r*(1+floor(e/12))/3, px = x+cos(a)*d, py = y+sin(a)*d; z = min(z, sandAt(px, py) - base(px, py)); }
    return z;
  };
  // underside of the road near tile k
  const slabAt = k => (x, y) => {
    let b = k, bd = 1e9;
    for (let j = k - 10; j <= k + 10; j++) { const m = (j+n)%n, d = hypot(tr.px[m]-x, tr.py[m]-y); if (d < bd) { bd = d; b = m; } }
    const o = b*12, lx = q[o+3]-q[o], ly = q[o+4]-q[o+1], u = clamp(((x-q[o])*lx+(y-q[o+1])*ly)/(lx*lx+ly*ly),0,1);
    return mix(q[o+2], q[o+5], u) - depth;
  };
  const ends = [];
  for (let side = 0; side < 2; side++) {
    const base = v.length / NF, sg = side ? -1 : 1; // left edge: outwards is +left
    for (let i = 0; i <= n; i++) {
      const k = i % n, o = k * 12 + (side ? 3 : 0), ox = -tr.my[k] * sg, oy = tr.mx[k] * sg, s = i === n ? tr.len : tr.sd[k];
      const sandy = land && min(-.06,sandAt(q[o]+ox*1.3,q[o+1]+oy*1.3)-q[o+2]);
      for (let p = 0; p < P; p++) v.push(q[o] + ox * pxf(p, k, side), q[o + 1] + oy * pxf(p, k, side), q[o + 2] + pz(p, k, side), ox * pn[p][0], oy * pn[p][0], pn[p][1], pz(p, k, side) / (p < 5 ? faceScale : 1), s, land && p > 4 ? sandy : -tr.kap[k] * sg, style === 4 ? (p < 3 ? 0 : p < 11 ? 2 : 1) : p > 4 ? 1 : 0, 0);
    }
    for (let i = 0; i < n; i++) {
      const lower = lowerRail(tr, i);
      if ((tr.gap[i] >> side & 1) && !lower) continue;
      const c0 = tr.cut[(i * 2 + side) * 2], c1 = tr.cut[(i * 2 + side) * 2 + 1]; let r0 = base + i * P, r1 = r0 + P;
      const cutRing = t => {
        const c = v.length / NF, a = (base + i * P) * NF;
        for (let e = a; e < a + P * NF; e++) v.push(mix(v[e], v[e + P * NF], t));
        return c;
      };
      if (lower) {
        r0 = cutRing(0);
        const dz = tr.uz[i] - v[r0 * NF + 2];
        for (let p = 0; p < P; p++) v[(r0 + p) * NF + 2] += dz;
      } else if (c0 > 0) r0 = cutRing(c0);
      if (c1 < 1) r1 = cutRing(c1);
      const prev = (i + n - 1) % n;
      if (lower || c0 > 0 || ((tr.gap[prev] >> side & 1) && !lowerRail(tr, prev))) ends.push({ r: r0, next: r1, i, sg, d: 1 });
      if (c1 < 1 || (tr.gap[(i + 1) % n] >> side & 1)) ends.push({ r: r1, next: r0, i, sg, d: -1 });
      for (let p = 0; p + 1 < P; p++) { const a = r0 + p, b = r1 + p; if (side) ix.push(a, b + 1, a + 1, a, b, b + 1); else ix.push(a, a + 1, b + 1, a, b + 1, b); }
    }
  }
  // Mitre the two outlines at a level crossing. Cuts within 2% of a tile end snap to it.
  for (const a of ends) {
    if (a.joined) continue;
    const A = a.r * NF, other = tr.crossRoad[a.i];
    const b = other >= 0 && ends.find(e => e !== a && !e.joined && min(abs(e.i - other), n - abs(e.i - other)) <= 9 &&
      hypot(v[A] - v[e.r * NF], v[A + 1] - v[e.r * NF + 1]) < 0.2);
    if (!b) { // exposed end at a gap
      const c = v.length / NF;
      for (let p = 0; p < P; p++) {
        const k = A + p * NF;
        v.push(v[k], v[k + 1], v[k + 2], -a.d * tr.dx[a.i], -a.d * tr.dy[a.i], 0, v[k + 6], v[k + 7], 0, 0, 0);
      }
      for (let p = 1; p + 1 < P; p++) ix.push(c, c + p, c + p + 1);
      continue;
    }
    a.joined = b.joined = true;
    const B = b.r * NF, x = (v[A] + v[B]) / 2, y = (v[A + 1] + v[B + 1]) / 2;
    const ax = -a.sg * tr.dy[a.i], ay = a.sg * tr.dx[a.i], bx = -b.sg * tr.dy[b.i], by = b.sg * tr.dx[b.i];
    const scale = 1 / (1 + ax * bx + ay * by), mx = (ax + bx) * scale, my = (ay + by) * scale;
    // Reserve the outside of the mitre on a very short cut tile.
    for (const e of [a, b]) {
      const k = e.next * NF, step = e.d * P * NF;
      if (hypot(v[k] - x, v[k + 1] - y) < 1.4 * hypot(mx, my))
        for (let j = k + NF; j < k + P * NF; j++) v[j] = mix(v[j], v[j + step], 0.5);
    }
    for (let p = 0; p < P; p++) {
      const u = A + p * NF, w = B + p * NF, off = prof[p][0];
      v[u] = v[w] = x + mx * off;
      v[u + 1] = v[w + 1] = y + my * off;
      // Shared foot at the pavement's corner height.
      v[u + 2] = v[w + 2] = (v[u + 2] + v[w + 2]) / 2;
    }
  }
  // flat face from four [x, y, z, paint height] points and a normal
  let fmk = 0; // face kind: 0 plain, 1 rime and icicles, 2 pier crystal
  const face = (A, B, Cc, D, nx, ny, nz, s) => { const c0 = v.length / NF; for (const p of [A, B, Cc, D]) v.push(p[0], p[1], p[2], nx, ny, nz, p[3], s, 0, fmk, 0); ix.push(c0, c0 + 1, c0 + 2, c0, c0 + 2, c0 + 3); };
  // Sweep the island wall around two quarter circles and across the flat end.
  const deckKind = style === 2 || style === 5 ? 9 : 0;
  const isle = (k, dir = 0) => {
    const R = ISLE_CORNER, flat = tr.isl[k] - R, dx = tr.mx[k], dy = tr.my[k];
    const rows = islandRows(tr, k, dir);
    if (!dir) return rows[0];
    // Drive the chasing lights by distance around the end.
    const strip = (row, angle) => row.map((edge, e) => {
      const sg = e ? 1 : -1, u = dir * cos(angle), w = sg * sin(angle);
      const s = (style === 5 ? .8 : .6) + dir * sg * (flat + R * angle), start = v.length / NF;
      for (const pt of edge) v.push(pt[0], pt[1], pt[2], dx * u - dy * w, dy * u + dx * w, .15, pt[3], s, .012, 0, 0);
      return start;
    });
    const join = (a, b) => {
      for (let p = 0; p < 2; p++) ix.push(a + p, b + p, b + p + 1, a + p, b + p + 1, a + p + 1);
    };
    let row = rows[0], prev = strip(row, 0);
    join(prev[dir > 0 ? 0 : 1], prev[dir > 0 ? 1 : 0]);
    for (let step = 1; step <= 8; step++) {
      const angle = step * PI / 16, next = rows[step], cur = strip(next, angle);
      for (let e = 0; e < 2; e++) {
        if (e === (dir > 0 ? 1 : 0)) join(prev[e], cur[e]); else join(cur[e], prev[e]);
      }
      fmk = deckKind;
      face(row[0][2], next[0][2], next[1][2], row[1][2], 0, 0, 1, tr.sd[k]);
      fmk = 0;
      row = next; prev = cur;
    }
    return row;
  };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n; if (!tr.isl[i] || !tr.isl[j]) continue;
    const A = isle(i, tr.isl[(i + n - 1) % n] ? 0 : -1), B = isle(j, tr.isl[(j + 1) % n] ? 0 : 1), s = tr.sd[i];
    for (let e = 0; e < 2; e++) for (let p = 0; p < 2; p++) face(A[e][p], B[e][p], B[e][p + 1], A[e][p + 1], -tr.dy[i] * (e ? 1 : -1), tr.dx[i] * (e ? 1 : -1), p ? 0.1 : 0.3, s);
    fmk = deckKind;
    const T = (pt) => [pt[0], pt[1], pt[2], 1.2]; face(T(A[0][2]), T(B[0][2]), T(B[1][2]), T(A[1][2]), 0, 0, 1, s);
    fmk = 0;
  }
  const pierKind = style ? (style === 2 ? 2 : 4) : 0;
  const pierHead = k => tr.pz[k] - depth + .35;
  // Map the whole end wall in metres. A single (s,h) can sample one
  // emissive barrier lamp across the entire face of a gap.
  const gapEnd = (a, b, k, dir) => {
    const start = v.length;
    fmk = style === 2 ? 0 : 1; // the ice crust belongs on top of the barrier
    face(top(a), top(b), low(b, k, -1, depth), low(a, k, 1, depth),
      dir * tr.mx[k], dir * tr.my[k], 0, tr.sd[k]);
    fmk = 0;
    for (let j = start; j < v.length; j += NF) {
      v[j + 6] = v[j + 2] - tr.pz[k];
      v[j + 7] += (v[j + 1] - tr.py[k]) * tr.mx[k] - (v[j] - tr.px[k]) * tr.my[k];
    }
  };
  // deck undersides and hole faces
  const H = 0.55, low = (o, k, sg, dz) => [q[o] - tr.my[k] * sg * EX, q[o + 1] + tr.mx[k] * sg * EX, q[o + 2] - dz, H], top = (o) => [q[o], q[o + 1], q[o + 2], H];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, o = i * 12, s = tr.sd[i];
    if (tr.deck[i] && tr.deck[j] && !(tr.gap[i] & 4)) {
      const start = v.length;
      face(low(o, i, 1, depth), low(o + 3, i, -1, depth), low(o + 6, j, -1, depth), low(o + 9, j, 1, depth), 0, 0, -1, s);
      // Copper decks: metres across and along the road, -1 marks the underside.
      if (style === 3) [[-tr.w[i], 0], [tr.w[i], 0], [tr.w[j], tr.dl[i]], [-tr.w[j], tr.dl[i]]].forEach(([across, along], c) => { const a = start + c * NF; v[a + 6] = across; v[a + 7] = s + along; v[a + 8] = -1; });
    }
    // Where a broken deck drops to a lower road, close the riser at the lip
    // and continue the lower slab to the first regular tile.
    if (tr.under[i]) {
      const lip = tr.gap[i] & 4, start = v.length;
      fmk = pierKind;
      const foot = (a, k, sg) => low(a, k, sg, q[a + 2] - tr.uz[k] + depth);
      const L = foot(o, i, 1), R = foot(o + 3, i, -1);
      const l = foot(o + 9, j, 1), r = foot(o + 6, j, -1);
      const A = low(o, i, 1, depth), B = low(o + 3, i, -1, depth);
      if (lip) {
        face(top(o), top(o + 3), B, A, tr.mx[i], tr.my[i], 0, s);
        face(A, B, R, L, tr.mx[i], tr.my[i], 0, s);
      }
      const landing = (a, k) => [q[a], q[a + 1], tr.uz[k], H];
      face(lip ? landing(o, i) : A, lip ? landing(o + 9, j) : low(o + 9, j, 1, depth), l, L, -tr.dy[i], tr.dx[i], 0, s);
      face(lip ? landing(o + 6, j) : low(o + 6, j, -1, depth), lip ? landing(o + 3, i) : B, R, r, tr.dy[i], -tr.dx[i], 0, s);
      face(L, l, r, R, 0, 0, -1, s);
      // Anchor every panel to the same pier.
      let k = i;
      while (tr.under[(k + n - 1) % n]) k = (k + n - 1) % n;
      for (let a = start; a < v.length; a += NF) {
        v[a + 6] = v[a + 2] - pierHead(k);
        v[a + 7] = tr.sd[k];
      }
      fmk = 0;
    } else if (tr.gap[i] & 4) {
      if (!(tr.gap[(i + n - 1) % n] & 4)) gapEnd(o, o + 3, i, 1);
      if (!(tr.gap[j] & 4)) gapEnd(o + 9, o + 6, j, -1);
    }
  }
  // bridge piers and the wall under a broken bridge
  const piers = [], pierDepth = 900;
  for (const X of tr.cross) if (X.kind === 1) for (const off of [-6, 6]) { const k = (((X.up + off) % n) + n) % n; piers.push([k, tr.w[k] - 1.5]); }
  for (const [kind, at] of tr.jumps) if (kind === 4) { const k = (at + BRK_UP - BRK_UNDER) % n; piers.push([k, tr.w[k] + 0.6]); }
  for (const [k, hw] of piers) {
    const fx = tr.mx[k], fy = tr.my[k], lx = -fy, ly = fx, hl = 1.1;
    // Extend crossing and broken-deck supports below the abyss mist.
    const z1 = pierHead(k); let z0 = z1 - pierDepth;
    if (ground) {
      let floorZ = 1e9; for (let b = -4; b <= 4; b++) floorZ = min(floorZ, lowest(tr.px[k] + lx * b / 4 * hw, tr.py[k] + ly * b / 4 * hw, 1.6));
      if (floorZ > z1 - .25) continue;
      z0 = floorZ - 2;
    }
    fmk = pierKind;
    const pt = (a, b, z) => [tr.px[k] + fx * a * hl + lx * b * hw, tr.py[k] + fy * a * hl + ly * b * hw, z, z - z1];
    for (const [a0, b0, a1, b1, nx, ny] of [[1, -1, 1, 1, fx, fy], [-1, 1, -1, -1, -fx, -fy], [1, 1, -1, 1, lx, ly], [-1, -1, 1, -1, -lx, -ly]]) face(pt(a0, b0, z0), pt(a1, b1, z0), pt(a1, b1, z1), pt(a0, b0, z1), nx, ny, 0, tr.sd[k]);
  }
  fmk = 0;
  const has = (i, side) => { i = (i % n + n) % n; return !(tr.gap[i] >> side & 1) && !(tr.gap[i] & 4) && tr.cut[(i * 2 + side) * 2] <= 0 && tr.cut[(i * 2 + side) * 2 + 1] >= 1; };
  const lamps = [], piers1 = [], vents = []; let fume = null;
  if (style) {
    // slab floor between the barriers' outer feet, skipping holes
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, e = prof[P - 1][0]; if (tr.gap[i] & 4 || style === 3 && tr.deck[i] && tr.deck[j]) continue;
      const at = (k, side) => { const o = k * 12 + (side ? 3 : 0), sg = side ? -1 : 1; return [q[o] - tr.my[k] * sg * e, q[o + 1] + tr.mx[k] * sg * e, q[o + 2] - depth, -depth]; };
      face(at(i, 0), at(j, 0), at(j, 1), at(i, 1), 0, 0, -1, tr.sd[i]); }
    const fr = (x) => x - Math.floor(x), circ = (a, b) => { const d = abs(a - b) % n; return min(d, n - d); };
    // style 2: lumpy rime crust over the barrier, frozen tongues and icicles
    if (style === 2 && FX_RIME) {
      const h2 = (a, b, sd) => fr(sin(a * 127.1 + b * 311.7 + sd * 74.7) * 43758.5453);
      const vn = (x, y, sd) => { const ix = floor(x), iy = floor(y), fx = x - ix, fy = y - iy, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy); return mix(mix(h2(ix, iy, sd), h2(ix + 1, iy, sd), ux), mix(h2(ix, iy + 1, sd), h2(ix + 1, iy + 1, sd), ux), uy); };
      const smooth = (a, b, x) => { const k = min(1, max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
      const SUB = FX_RIME > 1 ? 4 : 2, RT = n * SUB;
      // rim blocks with their own offsets and notches between
      const block = (side, u) => { const c = u / 3.6 + 0.35 * vn(u / 9, 7.5, 61 + side), id = floor(c), f = c - id, nt = 1 - smooth(0, 0.14, min(f, 1 - f));
        return { B: 0.5 * h2(id, 3, 71 + side) - 0.22 * nt, Hh: 0.3 * h2(id, 5, 73 + side) - 0.2 * nt }; };
      // row frame: edge point, outward, barrier top, crust amount
      const row = (side, rr) => { const i = floor(rr / SUB), t = (rr % SUB) / SUB, j = (i + 1) % n, sg = side ? -1 : 1, o = i * 12 + (side ? 3 : 0), o2 = j * 12 + (side ? 3 : 0);
        let ox = -mix(tr.my[i], tr.my[j], t) * sg, oy = mix(tr.mx[i], tr.mx[j], t) * sg; const ol = hypot(ox, oy) || 1;
        const g = has(i, side) ? min(has(i - 1, side) ? 1 : t, has(i + 1, side) ? 1 : 1 - t) : 0;
        return { bx: mix(q[o], q[o2], t), by: mix(q[o + 1], q[o2 + 1], t), bz: mix(q[o + 2], q[o2 + 2], t), ox: ox / ol, oy: oy / ol, hT: mix(pz(2, i, side), pz(2, j, side), t), g: g * g * (3 - 2 * g), i, s: mix(tr.sd[i], i === n - 1 ? tr.len : tr.sd[j], t), u: rr * 4 / SUB, ...block(side, rr * 4 / SUB) }; };
      const strip = (side, outline, amp, sd) => { const J = outline(row(side, 0)).length, P3 = new Float32Array(RT * J * 3), ref = new Float32Array(RT * J * 3), hs = new Float32Array(RT * J), ss = new Float32Array(RT), base = v.length / NF;
        for (let rr = 0; rr < RT; rr++) { const w = row(side, rr), pf = outline(w); ss[rr] = w.s;
          for (let j = 0; j < J; j++) { const a = pf[max(j - 1, 0)], b = pf[min(j + 1, J - 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
            const edge = min(1, j / 1.5, (J - 1 - j) / 1.5), d = amp * edge * ((vn(w.u / 1.9, j * 0.55, sd) * 0.6 + vn(w.u / 0.75, j * 0.95, sd + 3) * 0.4) * 1.35 - 0.3);
            // fade crust into the barrier at its ends
            const gg = w.g; let X = pf[j][0] + nx * d, Z = pf[j][1] + nz * d; X = mix(0.36, X, gg); Z = mix(min(Z, w.hT - 0.04), Z, gg);
            const e = (rr * J + j) * 3; P3[e] = w.bx + w.ox * X; P3[e + 1] = w.by + w.oy * X; P3[e + 2] = w.bz + Z; ref[e] = w.ox * nx; ref[e + 1] = w.oy * nx; ref[e + 2] = nz; hs[rr * J + j] = Z; } }
        for (let r = 0; r <= RT; r++) { const rr = r % RT, ra = (rr + RT - 1) % RT, rb = (rr + 1) % RT;
          for (let j = 0; j < J; j++) { const e = (rr * J + j) * 3, A = (ra * J + j) * 3, B = (rb * J + j) * 3, Cc = (rr * J + max(j - 1, 0)) * 3, D = (rr * J + min(j + 1, J - 1)) * 3;
            const ux = P3[B] - P3[A], uy = P3[B + 1] - P3[A + 1], uz = P3[B + 2] - P3[A + 2], wx = P3[D] - P3[Cc], wy = P3[D + 1] - P3[Cc + 1], wz = P3[D + 2] - P3[Cc + 2];
            let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = hypot(nx, ny, nz) || 1, sgn = nx * ref[e] + ny * ref[e + 1] + nz * ref[e + 2] < 0 ? -1 : 1;
            v.push(P3[e], P3[e + 1], P3[e + 2], nx / l * sgn, ny / l * sgn, nz / l * sgn, hs[rr * J + j], r === RT ? tr.len : ss[rr], 0, j < J - 5 ? 3 : 2.75, 0); } }
        for (let rr = 0; rr < RT; rr++) { if (!has(floor(rr / SUB), side)) continue;
          for (let j = 0; j + 1 < J; j++) { const a = base + rr * J + j, b = a + J; if (side) ix.push(a, b + 1, a + 1, a, b, b + 1); else ix.push(a, a + 1, b + 1, a, b + 1, b); } } };
      const icicle = (w, X, Z, len, r, a) => { const x = w.bx + w.ox * X, y = w.by + w.oy * X, z = w.bz + Z, A = [x, y, z - len, Z - len];
        for (let f = 0; f < 5; f++) { const g0 = a + f * 2 * PI / 5, g1 = a + (f + 1) % 5 * 2 * PI / 5, m = g0 + PI / 5; face([x + cos(g0) * r, y + sin(g0) * r, z, Z], [x + cos(g1) * r, y + sin(g1) * r, z, Z], A, A, cos(m), sin(m), -0.1, w.s); } };
      // tongue length along u
      const tongue = (side, u) => 0.15 + 2.7 * smooth(0.3, 0.8, vn(u / 5.3, 1.5, 21 + side)) * (0.25 + 0.75 * vn(u / 1.15, 4.5, 33 + side)) ** 1.5;
      fmk = 3;
      for (let side = 0; side < 2; side++) {
        // One continuous cross-section, lips and crown share vertices and normals.
        strip(side, (w) => {
          const hT = w.hT, h = hT + w.Hh, B = w.B;
          const mask = smooth(0.5, 0.7, vn(w.u / 6.5, 3.5, 95 + side));
          const Li = (hT - 0.5 * scale) * (0.35 + 0.65 * vn(w.u / 1.3, 2.5, 91 + side));
          // Leave the moving guide visible below the overhanging snow.
          const z2 = max(.31, hT - .25 * scale - Li), z1 = max(z2 + .03, hT - .15 * scale - Li * .45);
          const inner = (z, offset) => mix(.36, .1 + .2 * (z - prof[1][1]) / (hT - prof[1][1]) + offset, mask);
          const L = tongue(side, w.u);
          const outer = FX_RIME > 1 ? [
            [1.8+B,h+.42], [1.98+B,h+.12], [2.04+B,h-.3-L*.3],
            [1.98+B,h-.4-L*.7], [1.84+B,h-.5-L], [1.5+B,h-.45-L*.88]
          ] : [[1.74+B,h+.36], [1.78+B,h-.45], [1.72+B,h-1], [1.44+B*.6,h-1.28]];
          return [[inner(z2,.08),z2-.06], [inner(z2,-.2),z2], [inner(z1,-.26),z1],
            [inner(hT,-.2),hT-.02], [mix(.32,.16,mask),h+.2], [.36,h+.43],
            [.95,h+.6], [1.5+B,h+.56], ...outer,
            [1.3,-.95], [1.1,-depth*.85], [.88,-depth-.3], [.58,-depth-.03]];
        }, .12, 5 + side * 11);
        // icicles from tongue ends (finer level) or under the lip
        for (let rr = 0; rr < RT; rr++) { const w = row(side, rr); if (w.g < 0.99) continue;
          for (let c = 0; c < (FX_RIME > 1 ? 2 : 3); c++) { const a = rr * 7.13 + side * 3.3 + c * 1.9, r1 = fr(sin(a + 1.1) * 43758.5453), r2 = fr(sin(a + 2.3) * 43758.5453); if (r2 < 0.3) continue;
            const w2 = row(side, (rr + r1) % RT); if (FX_RIME > 1) { const L = tongue(side, w2.u), len = 0.25 + (0.5 + 1.7 * r1 * r1) * min(1, 0.35 + L); icicle(w2, 1.82 + w2.B + 0.12 * r2, w2.hT + w2.Hh - 0.44 - L * 0.97, len, 0.07 + 0.05 * len, a); }
            else { const len = 0.25 + 1.9 * r1 * r1 * r1 + 0.3 * r2; icicle(w2, 1.5 + w2.B * 0.7 + 0.12 * r2, w2.hT + w2.Hh - 1.2, len, 0.08 + 0.05 * len, a); } } }
      }
      // icicles under the slab
      for (let i = 0; i < n; i++) { if (tr.gap[i] & 4) continue; const j = (i + 1) % n, o = i * 12, o2 = j * 12, big = 0.2 + 0.8 * fr(sin(floor(i / 2) * 12.9898 + 1.7) * 43758.5453) ** 2;
        for (let c = 0; c < (FX_RIME > 1 ? 3 : 1); c++) { const a = i * 5.31 + c * 2.7, f = 0.06 + 0.88 * fr(sin(a) * 43758.5453), u = fr(sin(a + 1.3) * 43758.5453), r1 = fr(sin(a + 2.1) * 43758.5453);
          const lx = mix(q[o], q[o2], u), ly = mix(q[o + 1], q[o2 + 1], u), lz = mix(q[o + 2], q[o2 + 2], u), rx = mix(q[o + 3], q[o2 + 3], u), ry = mix(q[o + 4], q[o2 + 4], u), rz = mix(q[o + 5], q[o2 + 5], u);
          const len = (0.3 + 3.4 * r1 * r1 * r1) * big, r = 0.08 + 0.055 * len; icicle({ bx: mix(lx, rx, f), by: mix(ly, ry, f), bz: mix(lz, rz, f), ox: 0, oy: 0, s: tr.sd[i] }, 0, -depth + 0.06, len, r, a); } }
      fmk = 0;
    }
    // style 2: icicles under the slab edges, five a tile
    if (style === 2 && FX_VENTS) { fmk = 1.4; for (let side = 0; side < 2; side++) for (let i = 0; i < n; i++) { if (!has(i, side)) continue;
      const j = (i + 1) % n, e = prof[P - 1][0], sg = side ? -1 : 1, oi = i * 12 + (side ? 3 : 0), oj = j * 12 + (side ? 3 : 0), big = 0.25 + 0.75 * fr(sin(floor(i / 3) * 12.9898 + side * 4.1) * 43758.5453) ** 2;
      for (let c = 0; c < 5; c++) { const a = i * 7.13 + side * 3.3 + c * 1.9, u = (c + fr(sin(a) * 43758.5453)) / 5, r1 = fr(sin(a + 1.1) * 43758.5453), r2 = fr(sin(a + 2.3) * 43758.5453);
        const ins = 0.05 + 0.45 * r2, x = q[oi] + (q[oj] - q[oi]) * u - tr.my[i] * sg * (e - ins), y = q[oi + 1] + (q[oj + 1] - q[oi + 1]) * u + tr.mx[i] * sg * (e - ins), z = q[oi + 2] + (q[oj + 2] - q[oi + 2]) * u - depth + 0.08;
        const len = (0.3 + 4.2 * r1 * r1 * r1 + 0.5 * r2) * big, r = 0.09 + 0.05 * r2 + 0.055 * len, A = [x + (r2 - 0.5) * 0.1, y + (r1 - 0.5) * 0.1, z - len, -depth - len], tw = r1 * 6;
        for (let f = 0; f < 5; f++) { const g0 = tw + f * 2 * PI / 5, g1 = tw + (f + 1) % 5 * 2 * PI / 5, m = g0 + PI / 5; face([x + cos(g0) * r, y + sin(g0) * r, z, -depth], [x + cos(g1) * r, y + sin(g1) * r, z, -depth], A, A, cos(m), sin(m), -0.1, tr.sd[i]); } } } fmk = 0; }
    // style 3 pipe through points [x, y, z, radius, paint height, metres from start], kind 4
    const pipe = (pts, S, ref, lit = 0) => { const c0 = v.length / NF, N = pts.length;
      for (let a = 0; a < N; a++) { const p = pts[a], A = pts[max(a - 1, 0)], B = pts[min(a + 1, N - 1)]; let tx = B[0] - A[0], ty = B[1] - A[1], tz = B[2] - A[2]; const tl = hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
        const d = ref[0] * tx + ref[1] * ty + ref[2] * tz; let ux = ref[0] - tx * d, uy = ref[1] - ty * d, uz = ref[2] - tz * d; const ul = hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
        const wx = ty * uz - tz * uy, wy = tz * ux - tx * uz, wz = tx * uy - ty * ux;
        for (let e = 0; e <= S; e++) { const g = e / S * 2 * PI, nx = ux * cos(g) + wx * sin(g), ny = uy * cos(g) + wy * sin(g), nz = uz * cos(g) + wz * sin(g); v.push(p[0] + nx * p[3], p[1] + ny * p[3], p[2] + nz * p[3], nx, ny, nz, p[4], p[5], 0, lit ? 0 : 4, lit); } }
      for (let a = 0; a + 1 < N; a++) for (let e = 0; e < S; e++) { const i0 = c0 + a * (S + 1) + e, i1 = i0 + S + 1; ix.push(i0, i1 + 1, i1, i0, i0 + 1, i1 + 1); } };
    // light bead, kind 2
    const bead = (x, y, z, r, s) => { const c0 = v.length / NF; for (const [dx, dy, dz] of [[r, 0, 0], [0, r, 0], [-r, 0, 0], [0, -r, 0], [0, 0, r], [0, 0, -r]]) v.push(x + dx, y + dy, z + dz, dx / r, dy / r, dz / r, -1, s, 0, 0, 2);
      for (let e = 0; e < 4; e++) ix.push(c0 + e, c0 + (e + 1) % 4, c0 + 4, c0 + (e + 1) % 4, c0 + e, c0 + 5); };
    // style 3: top rail, side pipe, rows of clawed ribs, lit tips on bend outsides
    if ((style === 3 && FX_RIBS) || (style === 4 && FX_CAPS)) {
      const at = (i, t, side) => { const j = (i + 1) % n, sg = side ? -1 : 1, o = i * 12 + (side ? 3 : 0), o2 = j * 12 + (side ? 3 : 0); let ox = -mix(tr.my[i], tr.my[j], t) * sg, oy = mix(tr.mx[i], tr.mx[j], t) * sg; const ol = hypot(ox, oy) || 1;
        return { x: mix(q[o], q[o2], t), y: mix(q[o + 1], q[o2 + 1], t), z: mix(q[o + 2], q[o2 + 2], t), ox: ox / ol, oy: oy / ol, s: mix(tr.sd[i], i === n - 1 ? tr.len : tr.sd[j], t) }; };
      const P = (w, X, Z, r) => [w.x + w.ox * X, w.y + w.oy * X, w.z + Z, r, Z, w.s];
      if (style === 4) {
        // style 4: bone ribs from under the roll to a knuckle, then round under the body
        const tile = tr.len / n, per = max(1, round(tile / (FX_CAPS > 1 ? 0.8 : 1.6))), zt = TRACK_WALL - ASHFALL_WALL_DROP - 0.4, zb = -1.3;
        for (let side = 0; side < 2; side++) for (let i = 0; i < n; i++) { if (!has(i, side)) continue;
          for (let c = 0; c < per; c++) { const w = at(i, (c + 0.5) / per, side), Q = (X, Z, r) => [w.x + w.ox * X, w.y + w.oy * X, w.z + Z, r, 60, w.s];
            pipe([Q(1.0, zt + 0.06, 0.23), Q(0.98, zt - 0.2, 0.15), Q(0.97, zt - 0.6, 0.105), Q(0.97, zb + 0.45, 0.105), Q(0.98, zb + 0.15, 0.14), Q(0.99, zb, 0.18), Q(0.99, zb - 0.08, 0.1), Q(1.0, zb - 0.2, 0.17), Q(0.97, -depth + 0.2, 0.12), Q(0.8, -depth - 0.1, 0.1), Q(0.4, -depth - 0.05, 0.04)], FX_CAPS > 1 ? 6 : 5, [tr.dx[i], tr.dy[i], 0]); } }
      } else {
      const tile = tr.len / n, per = FX_RIBS > 1 ? max(1, round(tile / 2.1)) : 1, S = FX_RIBS > 1 ? 5 : 4;
      for (let side = 0; side < 2; side++) {
        for (const [X, Z, r, S2] of FX_RIBS > 1 ? [[0.335, TRACK_WALL + 0.1, 0.17, 6], [0.8, -0.42, 0.2, 6]] : [[0.335, TRACK_WALL + 0.1, 0.17, 5]]) { let run = [];
          for (let i = 0; i <= n; i++) { if (i < n && has(i, side)) { if (!run.length) run.push(P(at(i, 0, side), X, Z, r)); run.push(P(at(i, 1, side), X, Z, r)); } else { if (run.length > 1) pipe(run, S2, [0, 0, 1]); run = []; } } }
        for (let i = 0; i < n; i++) { if (!has(i, side) || (FX_RIBS < 2 && tile < 3 && i % 2)) continue;
          for (let c = 0; c < per; c++) { const w = at(i, (c + 0.5) / per, side), a = i * 7.13 + c * 1.9 + side * 3.3, r1 = fr(sin(a) * 43758.5453), r2 = fr(sin(a + 1.7) * 43758.5453);
            const hg = 0.35 + 0.95 * (0.5 + 0.5 * sin(w.s * 0.085 + side * 2.1)) * (0.5 + 0.5 * sin(w.s * 0.021 + 1.3 + side)) + 0.22 * r1, T = TRACK_WALL;
            const j = (i + 1) % n, ref = [tr.px[j] - tr.px[i], tr.py[j] - tr.py[i], tr.pz[j] - tr.pz[i]];
            pipe([P(w, 1.0, -2.4 - 1.3 * r2, 0.02), P(w, 1.2, -1.4, 0.11), P(w, 1.22, -0.4, 0.17), P(w, 1.0, T * 0.5, 0.18), P(w, 0.62, T + 0.3, 0.16), P(w, 0.36, T + 0.42 + hg * 0.5, 0.12), P(w, 0.16, T + 0.4 + hg * 0.9, 0.07), P(w, 0.04, T + 0.22 + hg * 0.95, 0.012)], S, ref);
            // lit claw tip on the bend outside
            if (-tr.kap[i] * (side ? -1 : 1) > 0.009) pipe([P(w, 0.3, T + 0.42 + hg * 0.66, 0.01), P(w, 0.2, T + 0.41 + hg * 0.82, 0.1), P(w, 0.11, T + 0.34 + hg * 0.93, 0.075), P(w, 0.02, T + 0.2 + hg * 0.95, 0.008)], 6, ref, 2); } }
      }
    } }
    // NeoMojara sandstone caps. Follow the actual wall edge, including its grade.
    const cap5 = (w, tx, ty, slope, L, height, skew, cut, lit) => {
      const outline = [[-.84 + cut, -1], [.82 + cut, -1], [1, -.12], [.84 - cut, 1], [-.8 - cut, 1], [-1, .14]];
      // The foot spans the wall top edge to edge, and the sides carry on its slopes
      const Rg = [[0, 1, 1], [.72, .94, 1], [1, .78 + cut * .5, .78]].map(([t, kl, kw]) =>
        outline.map(([a, b]) => {
          const al = (a * kl + skew * t * .3) * L, up = height * t * (1 + skew * a + cut * b), u = .5 + b * kw * .5;
          const ob = mix(prof[3][0] + .2 * up, prof[4][0] - .08 * up, u), z = mix(prof[3][1], prof[4][1], u) + up;
          return [w.x + tx * al + w.ox * ob, w.y + ty * al + w.oy * ob, w.z + slope * al + z];
        }));
      const mx = w.x + w.ox * .675, my = w.y + w.oy * .675, mz = w.z + wallTop + height * .4;
      const quad = (A, B, Cc, D, lt = 0, kd = 5) => { let nx = (B[1] - A[1]) * (D[2] - A[2]) - (B[2] - A[2]) * (D[1] - A[1]), ny = (B[2] - A[2]) * (D[0] - A[0]) - (B[0] - A[0]) * (D[2] - A[2]), nz = (B[0] - A[0]) * (D[1] - A[1]) - (B[1] - A[1]) * (D[0] - A[0]);
        const sg = (nx * ((A[0] + Cc[0]) / 2 - mx) + ny * ((A[1] + Cc[1]) / 2 - my) + nz * ((A[2] + Cc[2]) / 2 - mz) < 0 ? -1 : 1) / (hypot(nx, ny, nz) || 1), c0 = v.length / NF;
        // Map the lamp onto the stone itself. Its corners stay attached to the face.
        for (const p of sg < 0 ? [A, D, Cc, B] : [A, B, Cc, D]) v.push(p[0], p[1], p[2], nx * sg, ny * sg, nz * sg,
          lt ? +(p === Cc || p === D) : p[2] - w.z, w.s, lt ? +(p === B || p === Cc) : 0, kd, lt);
        ix.push(c0, c0 + 1, c0 + 2, c0, c0 + 2, c0 + 3); };
      for (let a = 0; a < 2; a++) for (let e = 0; e < 6; e++) {
        const next = (e + 1) % 6;
        quad(Rg[a][e], Rg[a][next], Rg[a + 1][next], Rg[a + 1][e], lit && !a && !e ? 3 : 0);
      }
      const top = Rg[2];
      quad(top[0], top[1], top[2], top[5]);
      quad(top[5], top[2], top[3], top[4]);
      if (lit) { const A = Rg[0][0], B = Rg[0][1], Cc = Rg[1][1], D = Rg[1][0], Q = (u, t) => [mix(mix(A[0], B[0], u), mix(D[0], Cc[0], u), t) - w.ox * 0.03, mix(mix(A[1], B[1], u), mix(D[1], Cc[1], u), t) - w.oy * 0.03, mix(mix(A[2], B[2], u), mix(D[2], Cc[2], u), t)];
        quad(Q(0.28, 0.5), Q(0.72, 0.5), Q(0.7, 0.74), Q(0.3, 0.74), 2); } };
    if (style === 5 && FX_TEETH) {
      const tile = tr.len / n, per = max(1, round(tile / (FX_TEETH > 1 ? 2.5 : 4.5)));
      for (let side = 0; side < 2; side++) for (let i = 0; i < n; i++) { if (!has(i, side)) continue; const j = (i + 1) % n, sg = side ? -1 : 1, o = i * 12 + (side ? 3 : 0), o2 = j * 12 + (side ? 3 : 0);
        const dx = q[o2] - q[o], dy = q[o2 + 1] - q[o + 1], span = hypot(dx, dy);
        if (span < .1) continue;
        for (let c = 0; c < per; c++) { const t = (c + 0.5) / per, a = i * 7.13 + c * 1.9 + side * 3.3, r1 = fr(sin(a) * 43758.5453), r2 = fr(sin(a + 1.7) * 43758.5453), r3 = fr(sin(a + 3.1) * 43758.5453);
          let ox = -mix(tr.my[i], tr.my[j], t) * sg, oy = mix(tr.mx[i], tr.mx[j], t) * sg; const ol = hypot(ox, oy) || 1;
          const w = { x: mix(q[o], q[o2], t), y: mix(q[o + 1], q[o2 + 1], t), z: mix(q[o + 2], q[o2 + 2], t), ox: ox / ol, oy: oy / ol, s: mix(tr.sd[i], i === n - 1 ? tr.len : tr.sd[j], t) };
          const big = (0.5 + 0.5 * sin(w.s * 0.11 + side * 2.1)) * (0.5 + 0.5 * sin(w.s * 0.027 + 1.3 + side));
          cap5(w, dx / span, dy / span, (q[o2 + 2] - q[o + 2]) / span,
            span / per * (.39 + .1 * r2), .31 + .34 * big + .2 * r1,
            .32 * (r3 - .5), .24 * (r2 - .5), -tr.kap[i] * sg > .009);
        }
      }
    }
    // lit eight-faced crystal lamp, kind 1
    const gem = (x, y, z, r, rz, s) => { const c0 = v.length / NF; for (const [dx, dy, dz] of [[r, 0, 0], [0, r, 0], [-r, 0, 0], [0, -r, 0], [0, 0, rz], [0, 0, -rz]]) v.push(x + dx, y + dy, z + dz, dx / r || 0, dy / r || 0, dz / rz || 0, -1, s, 0, 0, 1);
      for (let e = 0; e < 4; e++) ix.push(c0 + e, c0 + (e + 1) % 4, c0 + 4, c0 + (e + 1) % 4, c0 + e, c0 + 5); lamps.push([x, y, z]); };
    // style 1: smoking stretches of about 60 m a side, seeded by the circuit, with chimney vents
    const FM = max(6, round(60 * n / tr.len)), FN = floor(n / FM);
    fume = { on: (k, side) => k < FN * FM && fr(sin((floor(k / FM) * 2 + side) * 12.9898 + tr.px[0] * 0.37 + tr.py[0] * 0.11) * 43758.5453) < 0.45, env: (k) => sin(PI * (k % FM + 0.5) / FM) };
    // six-sided chimney from b along a for len, r0 to r1, lamp in the mouth
    const tube = (bx, by, bz, ax, ay, az, len, r0, r1, s) => { const al = hypot(ax, ay, az); ax /= al; ay /= al; az /= al; const hl = hypot(ax, ay) || 1, ux = -ay / hl, uy = ax / hl, wx = ay * 0 - az * uy, wy = az * ux, wz = ax * uy - ay * ux;
      const P = (g, t, r) => [bx + ax * len * t + (ux * cos(g) + wx * sin(g)) * r, by + ay * len * t + (uy * cos(g) + wy * sin(g)) * r, bz + az * len * t + wz * sin(g) * r, -2 - t];
      for (let e = 0; e < 6; e++) { const g0 = e * PI / 3, g1 = (e + 1) % 6 * PI / 3, m = g0 + PI / 6; face(P(g0, 0, r0), P(g1, 0, r0), P(g1, 1, r1), P(g0, 1, r1), ux * cos(m) + wx * sin(m), uy * cos(m) + wy * sin(m), wz * sin(m), s + e * 1.7); }
      const mx = bx + ax * (len - 0.25), my = by + ay * (len - 0.25), mz = bz + az * (len - 0.25); gem(mx, my, mz, r1 * 0.75, r1 * 0.75, s); vents.push([bx + ax * len, by + ay * len, bz + az * len, ax, ay]); };
    const cluster = (bx, by, bz, ox, oy, tx, ty, s) => { for (const [al, ln, r0, r1, lean] of [[-1.1, 2.5, 0.6, 0.34, -0.18], [0.1, 3.3, 0.66, 0.38, 0.05], [1.25, 1.9, 0.52, 0.3, 0.22]]) tube(bx + tx * al, by + ty * al, bz, ox * 0.72 + tx * lean, oy * 0.72 + ty * lean, 0.7, ln, r0, r1, s + al); };
    // style 3 vent: swan-neck horn with a bell and lit throat, plus a half-size one
    const horn = (bx, by, bz, ox, oy, tx, ty, s) => { for (const [k, al, tl] of [[1, 0, 0.12], [0.52, 1.9, -0.3]]) {
      const Q = (X, Z, r, d = 0) => [bx + tx * (al + tl * X * k) + ox * (0.3 + X * k), by + ty * (al + tl * X * k) + oy * (0.3 + X * k), bz + Z * k + d, r * k, -3 - Z * 0.1, s + al];
      pipe([Q(0, 0, 0.3), Q(0.9, -0.55, 0.3), Q(1.9, -0.35, 0.32), Q(2.55, 0.6, 0.34), Q(2.72, 1.7, 0.36), Q(2.72, 1.9, 0.5), Q(2.71, 2.05, 0.5), Q(2.7, 2.2, 0.38), Q(2.6, 3.0, 0.46), Q(2.48, 3.55, 0.72), Q(2.4, 3.85, 1.08), Q(2.36, 3.98, 1.38)], 12, [tx, ty, 0]); // ends at the rim
      const m = Q(2.52, 3.35, 0); pipe([Q(2.62, 2.9, 0.02), Q(2.58, 3.08, 0.24), Q(2.53, 3.3, 0.3), Q(2.49, 3.5, 0.2), Q(2.47, 3.6, 0.02)], 8, [tx, ty, 0], 1); lamps.push([m[0], m[1], m[2]]); /* throat light */ const e =Q(2.38, 3.95, 0); vents.push([e[0], e[1], e[2], ox, oy]); } };
    // style 4 vent: three pumice cones with lit throats
    const cone = (bx, by, bz, ox, oy, tx, ty, s) => { for (const [k, al, out] of [[1, 0, 1.5], [0.6, 1.7, 1.1], [0.42, -1.5, 1.2]]) { const X = bx + tx * al + ox * out, Y = by + ty * al + oy * out;
      const Q = (z, r, d = 0) => [X + ox * d * k, Y + oy * d * k, bz + z * k, r * k, 60, s + al];
      pipe([Q(-2.6, 0.02), Q(-1.2, 0.6), Q(-0.2, 1.05), Q(0.8, 0.95, 0.05), Q(1.9, 0.7, 0.12), Q(2.8, 0.5, 0.2), Q(3.2, 0.5, 0.22), Q(3.3, 0.42, 0.22), Q(3.0, 0.3, 0.2)], 10, [tx, ty, 0]);
      pipe([Q(2.6, 0.02, 0.2), Q(2.72, 0.3, 0.2), Q(2.85, 0.02, 0.2)], 8, [tx, ty, 0], 1); const m = Q(2.72, 0, 0.2), e = Q(3.3, 0, 0.22); lamps.push([m[0], m[1], m[2]]); vents.push([e[0], e[1], e[2], ox, oy]); } };
    const vent = style === 3 ? horn : style === 4 ? cone : cluster;
    for (let side = 0; FX_VENTS && style < 5 && side < 2; side++) for (let s0 = 0; s0 < FN * FM; s0 += FM) { const k = s0 + (FM >> 1); if (!fume.on(k, side) || !has(k, side) || !has(k - 1, side)) continue;
      const o = k * 12 + (side ? 3 : 0), sg = side ? -1 : 1, ox = -tr.my[k] * sg, oy = tr.mx[k] * sg; vent(q[o] + ox * 0.3, q[o + 1] + oy * 0.3, q[o + 2] - 1.5, ox, oy, tr.mx[k], tr.my[k], tr.sd[k]); }
    if (style === 6) {
      // Recess the grille along the road on the outer wall.
      const grate = mNew(), box = (x,y,z,a,b,c,mat) =>
        mBox(grate,x,y,z,a,b,c,min(.045,c*.5,b*.5,a*.5),[0,0,0],mat);
      box(0,0,-.045,1.04,.42,.13,6);
      box(0,0,.09,.75,.275,.025,8);
      for (const d of [-1,1]) {
        box(0,d*.335,.13,.86,.075,.09,7);
        box(d*.87,0,.135,.12,.4,.14,6);
        box(d*.875,0,.279,.035,.28,.009,7);
        box(0,d*.42,-.01,.67,.015,.022,8);
      }
      for (let j=-3;j<=3;j++) {
        mAt(grate,j*.205,0,.174,1,-.38);
        box(0,0,0,.06,.298,.067,6);
      }
      for (let k=6;k<n-9;k+=9) {
        const side = fr(sin((k + tr.seed % 997)*127.1+311.7)*43758.5453) < .5 ? 0 : 1;
        if (tr.isl[k] || tr.back[k] !== k || tr.deck[k] || tr.crossRoad[k] >= 0 ||
            tr.gap.slice(k-4,k+5).some(g => g & (4 | (1 << side)))) continue;
        const sg = side ? -1 : 1, taper = (EX-prof[5][0])/(wallTop+depth);
        const mount = i => {
          const o = i*12+side*3, h = (.29 - 1.66)*.5; // midway between the two wallForge seams
          const d = sg*(prof[5][0]+taper*(wallTop-h));
          return [q[o]-tr.my[i]*d,q[o+1]+tr.mx[i]*d,q[o+2]+h];
        };
        const A=mount(k), B=mount(k+1), x=(A[0]+B[0])*.5, y=(A[1]+B[1])*.5, z=(A[2]+B[2])*.5;
        const dx=B[0]-A[0], dy=B[1]-A[1], len=hypot(dx,dy), slope=(B[2]-A[2])/len;
        const tx=dx/len, ty=dy/len, base=v.length/NF, g=grate.v;
        for (let j=0;j<g.length;j+=MV) {
          const u=g[j], height=-sg*g[j+1], w=sg*(.52*g[j+2]-taper*height);
          const ny=sg*g[j+5]/.52, nz=-sg*g[j+4]+taper*sg*ny, nx=g[j+3]-slope*nz;
          v.push(x+tx*u-ty*w,y+ty*u+tx*w,z+height+slope*u,tx*nx-ty*ny,ty*nx+tx*ny,nz,height,tr.sd[k]+u,0,g[j+9],0);
        }
        for (const i of grate.i) ix.push(base+i);
        vents.push([x-ty*sg*.28,y+tx*sg*.28,z+.24]);
      }
    }
    // style 1: lamps in the barrier outer faces about every 28 m, sides staggered
    const M = max(3, round(28 * n / tr.len));
    for (let side = 0; side < 2; side++) for (let k = side ? M >> 1 : 0; k < n; k += M) { if (!has(k, side) || !has(k - 1, side)) continue;
      const o = k * 12 + (side ? 3 : 0), sg = side ? -1 : 1; const lo = style === 2 && FX_RIME ? 2.15 : style === 6 ? 1.18 : style === 5 ? 1.24 : 0.72; gem(q[o] - tr.my[k] * sg * lo, q[o + 1] + tr.mx[k] * sg * lo, q[o + 2] - 1.0, style === 5 ? 0.1 : 0.2, style === 5 ? 0.16 : 0.42, tr.sd[k]); }
    // style 1: piers about every 70 m where nothing lies under, away from holes and jumps
    const stepK = max(6, round(70 * n / tr.len)), jumpAt = (k) => { for (const [kind, at] of tr.jumps) if (circ(k, at) < 6 || (k - at + n) % n < jumpSpan(tr, kind) + 16) return true; return false; };
    // Centre a full-size pier between the first landing and the next takeoff.
    const pair = tr.jumps[0]?.[0] === 3 && tr.jumps[1]?.[0] === 3 ? (tr.jumps[1][1] - tr.jumps[0][1] + n) % n : 0;
    const middle = pair ? (tr.jumps[0][1] + GAP_UP + round((pair + tr.hole) / 2)) % n : -1;
    const sites = [];
    for (let k = stepK >> 1; k < n; k += stepK) if (!jumpAt(k)) sites.push(k);
    if (middle >= 0) sites.push(middle);
    for (const k of sites) {
      let free = true; const cx = tr.px[k], cy = tr.py[k], R0 = min(tr.w[k] - 0.6, 8); let zt = 1e9;
      for (let j = 0; j < n && free; j++) {
        const dh = hypot(tr.px[j] - cx, tr.py[j] - cy);
        if (circ(j, k) > 8) { if (tr.pz[j] < tr.pz[k] - 0.5 && dh < tr.w[j] + 6) free = false; }
        else { if (tr.gap[j] & 4) free = false; if (dh < R0 + 6) zt = min(zt, tr.pz[j] - (tr.w[j] + 1) * abs(sin(tr.bank[j])) - 0.12 * dh); }
      }
      if (!free) continue;
      zt -= 0.8; let zb = zt - pierDepth;
      if (ground) { const R = max(R0, 4.2); if (lowest(cx, cy, R, slabAt(k)) > .1) continue; zb = min(zt - 9, lowest(cx, cy, R) - 2); }
      fmk = style === 2 ? 2 : 0;
      const hex = (ox, oy, r0, z0, r1, z1, tw) => { for (let e = 0; e < 6; e++) { const a = e * PI / 3 + tw, b = (e + 1) % 6 * PI / 3 + tw, m = a + PI / 6;
        face([cx + ox + cos(a) * r0, cy + oy + sin(a) * r0, z0, z0 - zt], [cx + ox + cos(b) * r0, cy + oy + sin(b) * r0, z0, z0 - zt], [cx + ox + cos(b) * r1, cy + oy + sin(b) * r1, z1, z1 - zt], [cx + ox + cos(a) * r1, cy + oy + sin(a) * r1, z1, z1 - zt], cos(m), sin(m), 0, tr.sd[k] + e * 2.3 + ox); } };
      const tw = fr(k * 0.618) * PI / 3;
      if (style >= 3) {
        // style 3: round stem with a bowl top, collars and three side pipes
        const S = style === 6 ? 8 : style === 5 ? 9 : style === 4 ? 20 : 14, Rt = max(R0, 4.2), RW = min(tr.w[k], 8.6) + (style === 5 ? .8 : 1.05), sd = tr.sd[k], top = (x, y) => { let b = k, bd = 1e9; for (let j = k - 10; j <= k + 10; j++) { const m = (j % n + n) % n, d = hypot(tr.px[m] - x, tr.py[m] - y); if (d < bd) { bd = d; b = m; } }
          const o = b * 12, lx = q[o + 3] - q[o], ly = q[o + 4] - q[o + 1], u = clamp(((x - q[o]) * lx + (y - q[o + 1]) * ly) / (lx * lx + ly * ly), 0, 1); return q[o + 2] + (q[o + 5] - q[o + 2]) * u - 0.3; };
        // Stone shoulder tapered into a shaft that ends under the ground.
        const rings = style === 6
          ? [[RW,0],[RW,-depth],[5.3,-depth-2],[5.3,-depth-3],[4,-depth-3.4],[4,-depth-4],[4.5,-depth-4.25],[4.5,-depth-5],[3.3,-depth-8],[3.3,-86]]
          : style === 5
          ? [[RW, 0], [RW, -depth + .3], [RW * .84, -depth - .6], [4.1, -depth - 4], [3.2, -depth - 8], [2.8, zg5 - zt]]
          : style === 4 ? [[RW, 0], [RW, -depth + 0.5], [RW * 0.97, -depth - 0.6], [RW * 0.8, -depth - 2.6], [RW * 0.55, -depth - 6], [3.3, -depth - 11], [2.7, -24], [3.1, -42], [3.7, -70], [3.1, -115]] : [[Rt, 0], [Rt * 0.86, -1.5], [Rt * 0.58, -3.6], [3.3, -5.6], [2.7, -7.6]]; // style 4: ribbed stem flaring into the road's body
        if (style === 3) for (const zc of [-9.5, -24, -44, -70, -110]) rings.push([2.6, zc + 1.0], [3.05, zc + 0.7], [3.05, zc - 0.7], [2.6, zc - 1.0]);
        if (style !== 5) rings.push([2.6, -300], [3.4, zb - zt]);
        const c0 = v.length / NF, N = rings.length;
        for (let a = 0; a < N; a++) { const A = rings[max(a - 1, 0)], B = rings[min(a + 1, N - 1)], dr = B[0] - A[0], dz = B[1] - A[1], l = hypot(dr, dz) || 1, nr = abs(dz) / l, nz = dr / l * (dz < 0 ? 1 : -1);
          for (let e = 0; e <= S; e++) { const g = e / S * 2 * PI + tw, x = cx + cos(g) * rings[a][0], y = cy + sin(g) * rings[a][0], z = a ? zt + rings[a][1] : top(x, y); v.push(x, y, z, cos(g) * nr, sin(g) * nr, nz, z - zt, sd, 0, 4, 0); } }
        for (let a = 0; a + 1 < N; a++) for (let e = 0; e < S; e++) { const i0 = c0 + a * (S + 1) + e, i1 = i0 + S + 1; ix.push(i0, i1 + 1, i1, i0, i0 + 1, i1 + 1); }
        if (style === 3) for (let c = 0; c < 3; c++) { const a = c * 2 * PI / 3 + tw + 0.3, ca = cos(a), sa = sin(a), Q = (r, z, rr) => [cx + ca * r, cy + sa * r, zt + z, rr, z, sd];
          pipe([Q(2.5, -40, 0.3), Q(3.3, -34, 0.34), Q(3.9, -24, 0.34), Q(4.1, -13, 0.3), Q(Rt * 0.6 + 0.6, -5.2, 0.26), Q(Rt * 0.78, -2.3, 0.2), Q(Rt * 0.9, -0.7, 0.16)], 6, [-sa, ca, 0]); }
        for (let c = 0; style < 5 && c < 6; c++) { const a = c * PI / 3 + tw; if (style === 4) gem(cx + cos(a) * 3.5, cy + sin(a) * 3.5, zt - 33 - (c % 2) * 45, 0.22, 0.5, sd); else gem(cx + cos(a) * 3.2, cy + sin(a) * 3.2, zt - 24 - (c % 2) * 20, 0.22, 0.5, sd); }
      } else {
      // six-sided column
      hex(0, 0, 3.5, zt - 4, 3.5, zb, tw);
      for (let c = 0; c < 6; c++) { const a = c * PI / 3 + tw;
        gem(cx + cos(a) * 3.75, cy + sin(a) * 3.75, zt - 13 - (c % 2) * 22, 0.22, 0.5, tr.sd[k]); }
      // head: collar, then spreading to the road width
      hex(0, 0, 3.9, zt - 6.2, 3.9, zt - 7.4, tw); // head rim follows the road above
      { const Rt = max(R0, 4.2), top = (x, y) => { let b = k, bd = 1e9; for (let j = k - 10; j <= k + 10; j++) { const m = (j % n + n) % n, d = hypot(tr.px[m] - x, tr.py[m] - y); if (d < bd) { bd = d; b = m; } }
          const o = b * 12, lx = q[o + 3] - q[o], ly = q[o + 4] - q[o + 1], u = clamp(((x - q[o]) * lx + (y - q[o + 1]) * ly) / (lx * lx + ly * ly), 0, 1); return q[o + 2] + (q[o + 5] - q[o + 2]) * u - 0.3; };
        for (let e = 0; e < 6; e++) { const a = e * PI / 3 + tw, b = (e + 1) % 6 * PI / 3 + tw, m = a + PI / 6, ax = cx + cos(a) * Rt, ay = cy + sin(a) * Rt, bx = cx + cos(b) * Rt, by = cy + sin(b) * Rt, za = top(ax, ay), zb2 = top(bx, by);
          face([ax, ay, za, za - zt - 2], [bx, by, zb2, zb2 - zt - 2], [cx + cos(b) * 3.9, cy + sin(b) * 3.9, zt - 6.2, -6.2], [cx + cos(a) * 3.9, cy + sin(a) * 3.9, zt - 6.2, -6.2], cos(m) * 0.8, sin(m) * 0.8, -0.6, tr.sd[k] + e * 2.3); } } hex(0, 0, 3.9, zt - 7.4, 2.9, zt - 8.2, tw); }
      fmk = 0; const smoky = fr(sin(k * 7.77 + tr.px[0] * 0.21) * 43758.5453) < 0.5; piers1.push([cx, cy, zt, smoky]);
      if (smoky && FX_VENTS && style < 5) for (let c = 0; c < 3; c++) { const a = c * 2 * PI / 3 + tw + 0.5; vent(cx + cos(a) * 2.5, cy + sin(a) * 2.5, zt - 9.5, cos(a), sin(a), -sin(a), cos(a), tr.sd[k] + c * 5); }
    }
  }
  return { ...cellMesh(new Float32Array(v), 11, ix), lamps, piers: piers1, fume, vents };
}
// Style 1 smoke (smokeMesh): billboard puffs with centre, nearest lamp, radius, id
// ---- wind-blown scraps (ASH_WGSL): n quads with place, speed, size, ember or ash, id
function ashMesh(n) {
  const v = [], ix = [], rnd = (a) => { const r = sin(a * 127.1 + 311.7) * 43758.5453; return r - Math.floor(r); };
  for (let i = 0; i < n; i++) { const em = rnd(i + 0.5) < 0.55 ? 1 : 0, sp = 0.6 + 0.8 * rnd(i + 0.1), sz = em ? 0.04 + 0.05 * rnd(i + 0.2) : 0.012 + 0.014 * rnd(i + 0.2), c0 = i * 4;
    for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) v.push(rnd(i * 3 + 0.3), rnd(i * 3 + 1.3), rnd(i * 3 + 2.3), sp, sz, em, a, c, i % 251 + rnd(i + 0.7), 0, 0);
    ix.push(c0, c0 + 1, c0 + 2, c0, c0 + 2, c0 + 3); }
  return { vb: vbuf(new Float32Array(v)), ib: vbuf(new Uint32Array(ix), BU.INDEX), n: ix.length };
}
function smokeMesh(tr, wall, mistZ = null) {
  const n = tr.n, q = tr.quad, v = [], ix = [], L = wall.lamps; let id = 0;
  const rnd = (a) => { const r = sin(a * 127.1 + 311.7) * 43758.5453; return r - Math.floor(r); };
  const puff = (x, y, z, r, st = 1) => { /* st: thickness 0..1; 2 + phase: vent puff; -1 - phase: pier mist */ let b = null, bd = 1e9; for (const l of L) { const d = hypot(l[0] - x, l[1] - y, l[2] - z); if (d < bd) { bd = d; b = l; } } if (!b) b = [x, y, z - 1e4];
    const c0 = v.length / 11; for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) v.push(x, y, z, b[0], b[1], b[2], a, c, r, id, st); ix.push(c0, c0 + 1, c0 + 2, c0, c0 + 2, c0 + 3); id++; };
  // barrier puffs on smoking stretches, thickest mid-stretch
  for (let side = 0; side < 2; side++) for (let k = 0; k < n; k++) { if ((tr.gap[k] >> side & 1) || !wall.fume.on(k, side)) continue; const env = wall.fume.env(k); if (env < 0.14) continue;
    const o = k * 12 + (side ? 3 : 0), sg = side ? -1 : 1, ox = -tr.my[k] * sg, oy = tr.mx[k] * sg;
    for (let e = 0; e < (FX_SMOKE > 1 ? 3 : 2); e++) { const a = k * 6 + side * 3 + e, r = (3.6 + 3.6 * rnd(a)) * (0.55 + 0.45 * env), out = 0.6 + r * (0.75 + 0.4 * rnd(a + 0.3)), al = (rnd(a + 0.6) - 0.5) * 5;
      puff(q[o] + ox * out + tr.mx[k] * al, q[o + 1] + oy * out + tr.my[k] * al, q[o + 2] + 0.3 - 0.3 * r - 2.6 * rnd(a + 0.9), r, env); } }
  // seven rising puffs per vent, last value 2 + start phase
  if (roadStyle(tr.planet) === 6) {
    const count = FX_SMOKE > 1 ? 8 : 5;
    wall.vents.forEach(([x, y, z], i) => {
      for (let e = 0; e < count; e++)
        puff(x, y, z, 1.15 + .65 * rnd(i * count + e), 2 + (rnd(i) + e / count) % 1);
    });
  } else if (FX_SMOKE > 1) wall.vents.forEach(([x, y, z], i) => { for (let e = 0; e < 7; e++) puff(x, y, z, 0.75 + 0.3 * rnd(i * 7 + e), 2 + (e / 7 + rnd(i * 1.37)) % 1); });
  // low puffs across the road on some 45 m smoking stretches
  const M = max(4, round(45 * n / tr.len)), over = [];
  for (let s0 = 0; s0 + M <= n; s0 += M) { const km = s0 + (M >> 1); if (rnd(s0 * 0.731 + tr.px[0] * 0.37 + tr.py[0] * 0.11) > 0.5 || !(wall.fume.on(km, 0) || wall.fume.on(km, 1))) continue; over.push(km);
    for (let k = s0; k < s0 + M; k++) { if (tr.gap[k] & 4) continue; const f = 0.45 + 0.55 * sin(PI * (k - s0 + 0.5) / M);
      for (let e = 0; e < 2; e++) { const a = k * 3.3 + e * 1.7 + 0.2, r = (2.6 + 2.6 * rnd(a)) * f, sd = (rnd(a + 0.4) * 2 - 1) * tr.w[k];
        puff(tr.px[k] - tr.my[k] * sd, tr.py[k] + tr.mx[k] * sd, tr.pz[k] + 0.3 + r * 0.3, r); } } }
  for (const [cx, cy, zt, smoky] of wall.piers) for (let e = 0; smoky && e < (FX_SMOKE > 1 ? 22 : 12); e++) { const a = cx * 0.37 + cy * 0.11 + e, an = rnd(a) * 2 * PI, r = 6 + 5 * rnd(a + 0.3), d = 2 + 4 * rnd(a + 0.6);
    const g = rnd(a + 0.9) ** 1.4; puff(cx + cos(an) * d, cy + sin(an) * d, zt - 3 - 60 * g, r * (1 + 0.5 * g), 1 - 0.75 * g); } // pier puffs, wider and thinner lower down
  // mist bank round every pier where it fades out (mistZ: height the fade starts at)
  if (mistZ !== null) for (const [cx, cy] of wall.piers) for (let e = 0; e < (FX_SMOKE > 1 ? 20 : 10); e++) { const a = cx * 0.53 + cy * 0.29 + e * 1.31, an = rnd(a) * 2 * PI, g = rnd(a + 0.9), d = 3 + 9 * rnd(a + 0.6);
    puff(cx + cos(an) * d, cy + sin(an) * d, mistZ - 10 - 40 * g, 10 + 7 * rnd(a + 0.3), -1 - rnd(cx * 0.171 + cy * 0.093)); }
  return { vb: vbuf(new Float32Array(v)), ib: vbuf(new Uint32Array(ix), BU.INDEX), n: ix.length, over }; // over: mid-points of on-road smoke stretches
}
// ---- ground height grid
// depth of the land under the road, more on a coarse grid
function groundSink(tr) { trackGround(tr, 0, 0); /* sets the land extent */ return 0.4 + tr.gspan / TERR_N * 0.25; }
// Clusters of sandstone or ice crystals, rooted at grid vertices. Keep the whole
// footprint outside the road, including elevated decks and jump corridors.
// Match the simulation at the verge, then blend into the planet's ridges.
function plateauLand(tr, N, cell, marsh) {
  const H = new Float32Array((N+1)**2), clear = new Float32Array(H.length).fill(100), cap = new Float32Array(H.length).fill(1e9);
  const below = new Set(tr.cross.filter((c) => c.kind === 1).flatMap((c) => Array.from({length: 33}, (_, i) => ((c.a === c.up ? c.b : c.a)+i-16+tr.n)%tr.n)));
  const x0 = tr.gx - tr.gspan/2, y0 = tr.gy - tr.gspan/2;
  const slab = groundSink(tr)+1.7;
  for (let k = 0; k < tr.n; k++) {
    const x = tr.px[k], y = tr.py[k], radius = tr.w[k] + tr.dl[k] + 60;
    const b = (k+1)%tr.n, bridge = tr.deck[k] && tr.deck[b], low = !bridge && below.has(k);
    const endX = floor((x+radius-x0)/cell), endY = floor((y+radius-y0)/cell);
    for (let j = ceil((y-radius-y0)/cell); j <= endY; j++) {
      const dy = y0+j*cell-y;
      for (let i = ceil((x-radius-x0)/cell); i <= endX; i++) {
        const dx = x0+i*cell-x, a = j*(N+1)+i;
        const d = sqrt(dx*dx+dy*dy)-tr.w[k];
        clear[a] = min(clear[a], d);
        if ((bridge || low) && d < 26) {
          // Land stays below the bridge slab and rises evenly from the road under it.
          const u = x+dx, v = y+dy, t = trackCoord(tr,k,u,v), side = clamp(trackSide(tr,k,u,v),-tr.w[k]-1,tr.w[k]+1);
          const past = bridge ? max((x-u)*tr.mx[k]+(y-v)*tr.my[k],(u-tr.px[b])*tr.mx[b]+(v-tr.py[b])*tr.my[b])-.65*cell : 0;
          const out = hypot(u-mix(x,tr.px[b],t),v-mix(y,tr.py[b],t))-tr.w[k];
          cap[a] = min(cap[a], mix(tr.pz[k],tr.pz[b],t)-side*sin(mix(tr.bank[k],tr.bank[b],t))-(bridge ? slab : .4)-cell*.12+.65*max(0,out-cell*1.42-1,past));
        }
      }
    }
  }
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const a = j*(N+1)+i, x = x0+i*cell, y = y0+j*cell, d = clear[a];
    const warp = landF(x/83,y/83), ridge = landN(x/52+warp,y/29+warp*.45);
    const spine = sstep(.48,.92,ridge + .22*(landN(x/10,y/10)-.5));
    const scree = (landN(x/6,y/6)-.5)*sstep(5,19,d);
    const far = marsh ? (warp-.53)*24 - 4 + spine*8 : (warp-.5)*18 - 3 + spine*(5+19*warp);
    const apron = d < 42 ? trackGround(tr,x,y,.4+cell*.12) : far;
    const rim = 1-sstep(0,155,min(i,j,N-i,N-j)*cell);
    H[a] = mix(apron,far,sstep(8,42,d)) + scree*(.7+spine*2) - 74*rim*rim;
    if (marsh && d > 5) {
      // Broken mineral shelves above shallow sinks, clear of the banked road.
      const fold = landN(x/24+warp,y/13+ridge)+.16*scree;
      const shelf = sstep(.51,.68,fold)*(1.2+spine*3.6);
      const z = H[a]+shelf+1.6*(fold-.55);
      H[a] = mix(H[a],max(-4.5,z),sstep(5,24,d)*(1-rim));
    }
    H[a] = min(H[a],cap[a]);
  }
  return { H, clear };
}

// Verdigris: hollow oxidised stacks and fluted cups. Keep the same groups
// across detail levels and vary only the tessellation of the rings.
// A torn copper pipe: joint collars, a ragged split rim and rusted holes through both faces.
function copperPipe(verts, ids, roll, x, y, z, r, h, lean) {
  const q = gfxActive.terrain, sides = [44,24,14][q], rows = [[0,.13,.26,.39,.5,.58,.65,.72,.79,.86,.93,1],[0,.25,.5,.65,.8,.9,1],[0,.5,.75,1]][q].map((f) => [f,1]);
  const wide = .46*r, joint = .24+.2*roll(), phase = roll()*PI*2, split = roll()*PI*2, deep = .14+.24*roll(), open = .3+.25*roll();
  if (q < 2) for (const f of roll() < .5 ? [joint] : [joint,joint+.3]) rows.push([f-.012,1.01],[f-.006,1.09],[f+.006,1.09],[f+.012,1.01]);
  rows.sort((a, b) => a[0]-b[0]);
  const inside = rows.findIndex(([f]) => f >= .5), skin = [...rows, ...rows.slice(inside).reverse().map(([f]) => [f,.9]), [.5,0]], L = skin.length;
  const holes = q ? [] : Array.from({length: 1+floor(roll()*3)}, () => [roll()*PI*2,.58+.24*roll(),.26+.26*roll(),.05+.05*roll()]);
  const base = verts.length/6, rim = [], gone = [];
  for (let k = 0; k < sides; k++) {
    const t = k*PI*2/sides, off = abs(atan2(sin(t-split),cos(t-split)));
    rim.push(1-.045*(1+sin(3*t+phase))-.02*(1+sin(7*t+split))-.012*(1+sin(13*t+3*phase))-.02*roll()-deep*sstep(open,.25*open,off));
  }
  for (let k = 0; k < sides; k++) {
    const at = k*PI*2/sides;
    for (let l = 0; l < L; l++) {
      const [level, out] = skin[l], inner = l >= rows.length; let t = at, f = level;
      for (const hole of holes) {
        const [ha,hf,ra,rf] = hole, d = atan2(sin(at-ha),cos(at-ha))/ra, e = (level-hf)/rf, m = hypot(d,e);
        if (m < 1 && l < L-1) { const edge = (.86+.14*sin(5*atan2(e,d)+phase))/max(m,.05); t = ha+d*ra*edge; f = hf+e*rf*edge; gone[k*L+l] = 1; break; }
      }
      const u = cos(t), w = sin(t), dent = 1+.022*cos(2*t+phase)+.012*sin(5*t), up = f <= .5 ? f : .5+(f-.5)*(rim[k]-.5)/.5;
      const radius = wide*out*dent*(level === 1 ? .98+.05*roll() : 1);
      verts.push(x+radius*u+lean*up*up,y+radius*w,z+(l ? h*up : -8),inner ? -u : u,inner ? -w : w,l === L-1 ? 1 : level === 1 ? .35 : 0);
    }
  }
  for (let k = 0; k < sides; k++) for (let l = 1; l < L; l++) {
    const p = k*L+l, o = (k+1)%sides*L+l;
    for (const face of [[p-1,o-1,p],[p,o-1,o]]) if (!face.every((a) => gone[a])) ids.push(...face.map((a) => base+a));
  }
}
function verdigrisStacks(tr, v, clear, N, cell) {
  const verts = [], ids = [], step = ceil(25/cell);
  for (let j = step; j < N; j += step) for (let i = step; i < N; i += step) {
    const a = j*(N+1)+i, d = clear[a];
    if (d < 12 || d >= 60) continue;
    let seed = (tr.seed ^ Math.imul(a,2654435761)) >>> 0;
    const roll = () => (seed = (Math.imul(seed,1664525)+1013904223) >>> 0)/4294967296;
    if (roll() > .47) continue;
    const cup = roll() < .39, count = cup ? 2 : 3+floor(roll()*4);
    const size = min((d-6)*.16,1.3+roll()*3.6), axis = roll()*PI*2;
    for (let b = 0; b < count; b++) {
      const angle = axis+b*2.4, offset = b ? size*(.9+.9*roll()) : 0;
      const x = v[a*6]+cos(angle)*offset, y = v[a*6+1]+sin(angle)*offset;
      const baseZ = v[(a+round((x-v[a*6])/cell)+round((y-v[a*6+1])/cell)*(N+1))*6+2];
      const r = size*(b ? .27+.34*roll() : 1), h = r*(cup ? 1.8+roll() : 2+roll()*4);
      const lean = r*(roll()-.5), phase = roll()*PI*2, sides = [36,24,16][gfxActive.terrain];
      if (!cup) { copperPipe(verts,ids,roll,x,y,baseZ,r,h,lean); continue; }
      // radius, height, radial and vertical normal components
      const rings = [[.24,0,1,0],[.09,.38,1,0],[.14,.66,1,-.4],[.43,.78,.5,-1],[.81,.86,.6,-1],[1,1,1,-.6],[.96,1,-.5,1],[.76,.89,-.6,1],[.32,.81,-.4,1],[0,.78,0,1]];
      const base = verts.length/6;
      for (let k = 0; k < sides; k++) {
        const t = k*PI*2/sides, u = cos(t), w = sin(t);
        const flute = .06*cos(6*t+phase)+.045*sin(3*t);
        const lip = .04*sin(6*t+phase)+.08*u-.13*roll()**2;
        for (let l = 0; l < rings.length; l++) {
          const [width,f,nr,nz] = rings[l], radius = r*width*(1+flute);
          const z = l ? h*f + r*lip*sstep(.65,1,f) : -8;
          verts.push(x+radius*u+lean*f*f,y+radius*w,baseZ+z,u*nr,w*nr,nz);
          const p = base+k*rings.length+l, q = base+(k+1)%sides*rings.length+l;
          if (l) ids.push(p-1,q-1,p,p,q-1,q);
        }
      }
    }
  }
  vergeRocks(v,clear,N,cell,verts,ids,false);
  return {verts,ids};
}
function vergeRocks(v,clear,N,cell,verts,ids,basalt) {
  // Low outcrops in broken groups along the verges. Anchor each in the grid
  // and bury the lower ring even on a steep slope.
  const stride = ceil((basalt ? 6 : 8)/cell);
  for (let j = stride; j < N; j += stride) for (let i = stride; i < N; i += stride) {
    const a = j*(N+1)+i, d = clear[a], z = v[6*a+2];
    if (d < 6 || d > 55 || z < -4.25 || v[6*a+5] < 0) continue;
    let seed = (tr.seed ^ Math.imul(a,1597334677)) >>> 0;
    const roll = () => (seed = (Math.imul(seed,1664525)+1013904223) >>> 0)/4294967296;
    const x = v[6*a], y = v[6*a+1];
    if (roll() > .52*landN(x/23,y/17)) continue;
    const radius = (basalt ? .26 : .48)+roll()**2*1.72, axis = roll()*PI*2;
    for (let b = 0; b < [6,4,2][gfxActive.terrain]; b++) {
      const r = b ? radius*(.18+.36*roll()) : radius;
      const h = r*(.33+.72*roll()), t = axis+b*2.4, offset = b ? radius*(.7+.7*roll()) : 0;
      const cx = x+offset*cos(t), cy = y+offset*sin(t), base = verts.length/6;
      for (let s = 0; s < 7; s++) {
        const angle = axis+s*PI*2/7, u = cos(angle), w = sin(angle);
        const len = r*(.73+.54*roll()), top = h*(.75+.22*u+.18*roll());
        verts.push(cx+u*len,cy+w*len,z-r-1,u,w,.08,
          cx+u*len*.86,cy+w*len*.86,z+top*.46,u,w,.36,
          cx+u*len*.59,cy+w*len*.59,z+top,u*.42,w*.42,1,
          cx,cy,z+h,0,0,1);
        const p = base+4*s, q = base+4*((s+1)%7);
        for (let k = 0; k < 3; k++) {
          ids.push(p+k,q+k,p+k+1);
          if (k < 2) ids.push(p+k+1,q+k,q+k+1);
        }
      }
    }
  }
}

// Stepped hexagonal columns: heights fall away from a peak set off the centre.
function basaltColumns(verts, ids, roll, x, y, z, r, axis) {
  const R = [4,3,2][gfxActive.terrain], p = r*1.5/(R+.5), top = r*(1.5+1.5*roll()), px = r*.5*(roll()-.5), py = r*.5*(roll()-.5);
  for (let a = -R; a <= R; a++) for (let b = max(-R,-R-a); b <= min(R,R-a); b++) {
    const ox = p*(a+b/2), oy = p*b*.866, fall = 1-hypot(ox-px,oy-py)/(r*1.65), f = fall*(.72+.5*roll());
    if (f < .1) continue;
    const cx = x+ox*cos(axis)-oy*sin(axis), cy = y+ox*sin(axis)+oy*cos(axis);
    const h = top*ceil(f*7)/7+p*.35*roll(), rad = p*.57*(.93+.08*roll()), tip = p*.3*(roll()-.5), base = verts.length/6;
    for (let k = 0; k < 6; k++) {
      const t = axis+PI/6+k*PI/3, u = cos(t), w = sin(t);
      verts.push(cx+rad*u,cy+rad*w,z-r-2,u,w,0, cx+rad*u,cy+rad*w,z+h-.1*p+tip*u,u,w,.1, cx+rad*.86*u,cy+rad*.86*w,z+h+tip*u,u*.3,w*.3,1, cx,cy,z+h,0,0,1);
      const c = base+k*4, d = base+(k+1)%6*4;
      for (let l = 1; l < 4; l++) ids.push(c+l-1,d+l-1,c+l, c+l,d+l-1,d+l);
    }
  }
}
// Leaning crags with ledges and chipped tops, flat in section, grown together at the foot.
function basaltCrags(verts, ids, roll, x, y, z, r, axis) {
  const count = [7,5,4][gfxActive.terrain], sides = [9,8,6][gfxActive.terrain], rows = [10,7,5][gfxActive.terrain], top = r*(1.7+1.4*roll());
  for (let b = 0; b < count; b++) {
    const t = axis+b*2.4, off = b ? r*(.45+.6*roll()) : 0, cx = x+off*cos(t), cy = y+off*sin(t);
    const h = top*(b ? .22+.42*roll() : 1), long = r*(b ? .36+.28*roll() : .68), thin = long*(.55+.25*roll()), turn = axis+(b ? 1.4*(roll()-.5) : 0);
    const lean = h*(.06+.16*roll()), way = b ? t : axis+1.1, base = verts.length/6, rib = [];
    for (let k = 0; k < sides; k++) rib.push(.72+.5*roll());
    for (let k = 0; k < sides; k++) {
      const g = k*PI*2/sides, u = cos(g), w = sin(g), step = roll();
      for (let l = 0; l < rows; l++) {
        const f = l/(rows-1), ledge = mix(f,floor(f*3.4+step)/3.4,.55), wide = l === rows-1 ? 0 : (1.12*(1-clamp(ledge,0,1))**.9+.13)*rib[k]*(.8+.36*roll());
        const ex = long*wide*u, ey = thin*wide*w, up = l ? h*(f+(l < rows-1 ? .5*(roll()-.5)/rows : 0)) : -r-2;
        const nx = u*cos(turn)-w*sin(turn), ny = u*sin(turn)+w*cos(turn);
        verts.push(cx+ex*cos(turn)-ey*sin(turn)+lean*f*f*cos(way),cy+ex*sin(turn)+ey*cos(turn)+lean*f*f*sin(way),z+up,nx,ny,.3);
        const p = base+k*rows+l, q = base+(k+1)%sides*rows+l;
        if (l) ids.push(p-1,q-1,p, p,q-1,q);
      }
    }
  }
}
// Clusters of fractured basalt with offset, bevelled crowns and talus.
function cinderStone(tr, v, clear, N, cell) {
  const verts = [], ids = [], step = ceil(21/cell);
  for (let j = step; j < N; j += step) for (let i = step; i < N; i += step) {
    const a = j*(N+1)+i, d = clear[a];
    if (d < 7 || d > 60) continue;
    let seed = (tr.seed ^ Math.imul(a, 2654435761)) >>> 0;
    const roll = () => (seed = (Math.imul(seed,1664525)+1013904223) >>> 0)/4294967296;
    if (roll() > .47) continue;
    const x = v[a*6], y = v[a*6+1], z = v[a*6+2];
    const r = min((d-4)*.26, 1.1 + 7*roll()**2), h = r*(.55+3.1*roll()**2);
    const axis = roll()*PI*2, tilt = .06+.16*roll(), kind = r > 1.6 ? roll() : 1;
    if (kind < .4) basaltColumns(verts,ids,roll,x,y,z,r,axis);
    else if (kind < .85) basaltCrags(verts,ids,roll,x,y,z,r,axis);
    for (let b = kind < .85 ? 7 : 0; b < [18,12,7][gfxActive.terrain]; b++) {
      const angle = axis+b*2.4, spread = b ? .6+roll() : 0;
      const cx = x+r*cos(angle)*spread, cy = y+r*sin(angle)*spread;
      const size = b > 6 ? .08+.19*roll() : b ? .27+.39*roll() : 1;
      const height = h*size*(b > 6 ? .32 : .72+.56*roll());
      const taper = .28+.65*roll(), slope = .05+.26*roll();
      const layers = [[1.35,-r-4],[1,.17*height],[.72+taper*.25,.56*height],[taper,.92*height],[taper*.81,height],[0,height]];
      const base = verts.length/6, sides = b ? 6 : 8;
      for (let k = 0; k < sides; k++) {
        const t = axis+k*PI*2/sides, u = cos(t), w = sin(t), radius = r*size*(.74+.32*roll());
        for (let l = 0; l < layers.length; l++) {
          const [width, level] = layers[l], rad = radius*width*(.94+.12*roll());
          const dz = level + (l > 2 ? rad*u*slope : 0), shift = max(0,level)*tilt;
          verts.push(cx+rad*u+shift*cos(axis),cy+rad*w+shift*sin(axis),z+dz,u,w,l >= 4 ? 1 : .1);
          const p = base+k*layers.length+l, q = base+(k+1)%sides*layers.length+l;
          if (l) ids.push(p-1,q-1,p,p,q-1,q);
        }
      }
    }
  }
  return { verts, ids };
}
// Sandstone buttes, walls, spire groups and domes: pillars grown together over a talus fan.
// Per pillar: offset along and across the group, half length and width, height share.
const MOJAVE_ROCKS = {
  butte: { rise:[.72,.36], shoulder:.17, taper:.14, beds:5, parts:[[0,0,.72,.6,1],[.72,.12,.52,.5,.74],[-.68,-.1,.5,.48,.5],[.14,.56,.44,.4,.36]] },
  wall: { rise:[.75,.35], shoulder:.2, taper:.1, beds:4, parts:[[-.98,.05,.5,.44,.74],[-.34,-.06,.54,.56,1],[.36,.08,.52,.5,.9],[.98,-.04,.46,.42,.62]] },
  spires: { rise:[1.1,.4], shoulder:.1, taper:.24, beds:6, parts:[[-.36,0,.5,.46,.84],[.28,.1,.56,.5,1],[.86,-.04,.46,.42,.62],[-.92,.1,.42,.42,.44]] },
  dome: { rise:[.5,.25], shoulder:.55, taper:.12, beds:3, parts:[[0,0,.8,.66,1],[.84,.1,.58,.5,.7],[-.76,-.12,.56,.5,.56]] },
};
let mojaveTrack = null, mojaveCache = null;
function mojaveOnce(tr) {
  if (mojaveTrack !== tr) { mojaveCache = mojaveLand(tr); mojaveTrack = tr; }
  return mojaveCache;
}
// Height of the terrain grid at a point
function gridHeight(v, N, cell) {
  const lerp = (a, b, t) => a+(b-a)*t;
  return (x, y) => {
    const gx = clamp((x-v[0])/cell,0,N-1.001), gy = clamp((y-v[1])/cell,0,N-1.001), i = floor(gx), j = floor(gy), o = (j*(N+1)+i)*6+2, w = (N+1)*6;
    return lerp(lerp(v[o],v[o+6],gx-i),lerp(v[o+w],v[o+w+6],gx-i),gy-j);
  };
}
// Rings of `sides` points, joined upwards, with normals averaged over the faces.
function ringSkin(verts, ids) {
  return (sides, rows, at) => {
    const base = verts.length/6, first = ids.length;
    for (let k = 0; k < sides; k++) for (let l = 0; l < rows; l++) {
      const [x,y,z] = at(k,l); verts.push(x,y,z,0,0,0);
      const p = base+k*rows+l, q = base+(k+1)%sides*rows+l;
      if (l) ids.push(p-1,q-1,p, p,q-1,q);
    }
    for (let i = first; i < ids.length; i += 3) {
      const [a,b,c] = [ids[i]*6,ids[i+1]*6,ids[i+2]*6];
      const ux = verts[b]-verts[a], uy = verts[b+1]-verts[a+1], uz = verts[b+2]-verts[a+2];
      const wx = verts[c]-verts[a], wy = verts[c+1]-verts[a+1], wz = verts[c+2]-verts[a+2];
      for (const o of [a,b,c]) { verts[o+3] += uy*wz-uz*wy; verts[o+4] += uz*wx-ux*wz; verts[o+5] += ux*wy-uy*wx; }
    }
    for (let o = base*6; o < verts.length; o += 6) {
      const l = hypot(verts[o+3],verts[o+4],verts[o+5]) || 1;
      for (let i = 3; i < 6; i++) verts[o+i] /= l;
    }
  };
}
function mojaveStone(tr, v, clear, N, cell) {
  const verts = [], ids = [], detail = 2 - gfxActive.terrain, lerp = (a, b, t) => a+(b-a)*t;
  const ground = gridHeight(v, N, cell), skin = ringSkin(verts, ids);
  function pillar(roll, x0, y0, z, axis, long, short, height, sides, beds, shoulder, taper) {
    const ax = cos(axis), ay = sin(axis), wall = 1-shoulder, rows = [], cuts = [0];
    for (let b = 0; b < beds; b++) cuts.push(cuts[b]+.6+.8*roll());
    let inset = 0;
    for (let b = 0; b < beds; b++) {
      const low = cuts[b]/cuts[beds]*wall, high = cuts[b+1]/cuts[beds]*wall;
      rows.push([low+(b ? .012 : 0),1-taper*low-inset],[lerp(low,high,.86),1-taper*high-inset+.012]);
      inset = clamp(inset+.075*roll()-.026,0,.08);
    }
    const last = 1-taper*wall-inset;
    rows.push([wall+shoulder*.5,last*.95],[wall+shoulder*.86,last*.82],[wall+shoulder*.97,last*.5],[1,0]);
    const cleft = new Float32Array(sides), wave = [roll()*TAU,roll()*TAU,roll()*TAU], tilt = roll()*TAU, dip = .12+.14*roll();
    for (let k = 0, c = floor(roll()*sides); k < 4; k++, c += 2+floor(sides*(.1+.2*roll()))) cleft[c%sides] = .15+.15*roll();
    const shift = rows.map(() => .985+.03*roll());
    skin(sides, rows.length+1, (k,l) => {
      const t = k*TAU/sides, c = cos(t), s = sin(t), [u,w] = rows[max(0,l-1)];
      const edge = (abs(c)**3+abs(s)**3)**(-1/3)*(1+.07*cos(2*t+wave[0])+.055*cos(3*t+wave[1])+.035*cos(5*t+wave[2]));
      const rad = w*edge*shift[max(0,l-1)]*(1-cleft[k]*(1-.35*u))*(.985+.03*roll());
      const x = c*long*rad, y = s*short*rad, px = x0+x*ax-y*ay, py = y0+x*ay+y*ax;
      return [px,py,l ? z+height*(u+dip*cos(t-tilt)*w*u*u) : min(z,ground(px,py))-1.5];
    });
  }
  function talus(roll, x0, y0, axis, long, short, height, sides) {
    const ax = cos(axis), ay = sin(axis), wave = [roll()*TAU,roll()*TAU], fan = [[1,-.5],[.86,.1],[.7,.34],[.55,.66],[.4,1]];
    skin(sides, fan.length, (k,l) => {
      const t = k*TAU/sides, rad = fan[l][0]*(1+.13*cos(3*t+wave[0])+.09*cos(5*t+wave[1])+.08*(roll()-.5));
      const x = cos(t)*long*rad, y = sin(t)*short*rad, px = x0+x*ax-y*ay, py = y0+x*ay+y*ax;
      return [px,py,ground(px,py)+(l ? height*fan[l][1]*(.85+.3*roll()) : -.5)];
    });
  }
  function group(a, roll, r, kind, far) {
    const x = v[a*6], y = v[a*6+1], z = v[a*6+2], axis = roll()*TAU, ax = cos(axis), ay = sin(axis), flip = roll() < .5 ? -1 : 1;
    const { rise, shoulder, taper, beds, parts } = MOJAVE_ROCKS[kind], h = r*(rise[0]+rise[1]*roll());
    const mid = clear[a] >= 32, sides = far ? 9 : [10,mid ? 12 : 16,mid ? 14 : r > 3.2 ? 26 : 20][detail], layers = far ? 2 : max(2,beds-(2-detail)-(r > 3.2 && !mid ? 0 : mid ? 2 : 1));
    let reach = 0;
    for (const [along,across,long,short,share] of parts.slice(0,far ? 2 : mid ? 3 : 4)) {
      const u = (along+.12*(roll()-.5))*r*flip, w = (across+.16*(roll()-.5))*r, size = .9+.2*roll();
      const px = x+u*ax-w*ay, py = y+u*ay+w*ax, foot = ground(px,py)-.2, tall = h*share*(.88+.24*roll());
      reach = max(reach,abs(u)+long*r);
      pillar(roll, px, py, foot, axis+(roll()-.5)*.5, long*r*size, short*r*size, max(tall*.45,z+tall-foot), sides, layers, shoulder*(.8+.4*roll()), taper);
    }
    if (far) return;
    talus(roll, x, y, axis, reach*1.16, r*.98, h*.1, sides);
    for (let b = 0; b < (mid ? 1+detail : 2+detail*3); b++) {
      const t = roll()*TAU, d = .74+.4*roll(), size = r*(.05+.13*roll()**2), u = cos(t)*reach*1.3*d, w = sin(t)*r*1.2*d;
      const px = x+u*ax-w*ay, py = y+u*ay+w*ax;
      pillar(roll, px, py, ground(px,py)-size*.25, roll()*TAU, size*1.25, size*(.75+.35*roll()), size*(.9+.6*roll()), 7, 1, .5, .1);
    }
  }
  const rollOf = (a, salt) => { let seed = (tr.seed ^ Math.imul(a,salt)) >>> 0; return () => (seed = (Math.imul(seed,1664525)+1013904223) >>> 0)/4294967296; };
  const step = ceil(19/cell);
  for (let j = step; j < N; j += step) for (let i = step; i < N; i += step) {
    const a = j*(N+1)+i, d = clear[a], roll = rollOf(a,7919);
    if (d < 8 || d >= 60 || roll() > .33 || v[a*6+2] < -12) continue;
    const pick = roll(), r = min((d-5)*.29,1.2+8*roll()**2);
    group(a, roll, r, pick < .4 ? 'butte' : pick < .62 ? 'wall' : pick < .84 && r > 3 ? 'spires' : 'dome');
  }
  // Outcrops on the crests and cut banks of the high dunes
  const pitch = ceil(9/cell), reach = ceil(15/cell);
  for (let j = reach; j <= N-reach; j += pitch) for (let i = reach; i <= N-reach; i += pitch) {
    const a = j*(N+1)+i, d = clear[a], z = v[a*6+2], roll = rollOf(a,1597334677);
    const far = d >= 60;
    if (d < 14 || z < -8 || far && ((i-reach)/pitch+(j-reach)/pitch*3) % 7) continue;
    const rise = z-(v[(a-reach)*6+2]+v[(a+reach)*6+2]+v[(a-reach*(N+1))*6+2]+v[(a+reach*(N+1))*6+2])/4;
    const bank = v[a*6+5] < .84;
    if (!(rise > 2.4 && roll() < (far ? .55 : .9)) && !(bank && roll() < (far ? .35 : .75))) continue;
    group(a, roll, min((d-5)*.27,(far ? 4 : 2.4)+3.6*roll()), roll() < (bank ? .6 : .25) ? 'dome' : roll() < .6 ? 'wall' : 'butte', far);
  }
  return { verts, ids };
}
// Ice of NHX: leaning crystal clusters, towers of cubic blocks and split blades, with debris at the foot.
function iceStone(tr, v, clear, N, cell) {
  const verts = [], ids = [], detail = 2 - gfxActive.terrain;
  const ground = gridHeight(v, N, cell), skin = ringSkin(verts, ids);
  // Straight body along a leaning axis. rings: [share of length, width, sideways shift of the ring]
  function shaft(x, y, z, turn, lean, toward, length, outline, rings, cut = 0) {
    const l = hypot(lean,1), d = [lean*cos(toward)/l,lean*sin(toward)/l,1/l];
    const k = cos(turn)*d[0]+sin(turn)*d[1], m = hypot(cos(turn)-d[0]*k,sin(turn)-d[1]*k,d[2]*k);
    const u = [(cos(turn)-d[0]*k)/m,(sin(turn)-d[1]*k)/m,-d[2]*k/m];
    const w = [d[1]*u[2]-d[2]*u[1],d[2]*u[0]-d[0]*u[2],d[0]*u[1]-d[1]*u[0]];
    skin(outline.length, rings.length, (i,r) => {
      const [t,s,shift = 0] = rings[r], a = outline[i][0]*s+shift*outline[0][0], b = outline[i][1]*s;
      const along = length*t+(t > .5 ? cut*a : 0);
      return [x+d[0]*along+u[0]*a+w[0]*b,y+d[1]*along+u[1]*a+w[1]*b,z+d[2]*along+u[2]*a+w[2]*b];
    });
  }
  function crystal(roll, x, y, z, r, length, lean, toward) {
    const outline = [];
    for (let k = 0; k < 6; k++) { const t = k*TAU/6, q = r*(.88+.24*roll()); outline.push([q*cos(t),q*.82*sin(t)]); }
    const neck = 1-min(.3,r*(1+.5*roll())/length), split = .3+.3*roll(), rings = [[-.25,1.06]];
    if (detail && r > .7) rings.push([split,.99],[split+.012,.93]);
    rings.push([neck,.88],[neck+(1-neck)*.68,.4,.16],[1,0,.24]);
    shaft(x, y, z, roll()*TAU, lean, toward, length, outline, rings, .16*(roll()-.5));
  }
  function block(roll, x, y, z, turn, a, b, height, lean = 0, toward = 0) {
    const c = detail ? .07+.06*roll() : 0, outline = detail
      ? [[a,b*(1-c)],[a*(1-c),b],[-a*(1-c),b],[-a,b*(1-c)],[-a,-b*(1-c)],[-a*(1-c),-b],[a*(1-c),-b],[a,-b*(1-c)]]
      : [[a,b],[-a,b],[-a,-b],[a,-b]];
    for (const p of outline) { p[0] *= .96+.08*roll(); p[1] *= .96+.08*roll(); }
    shaft(x, y, z, turn, lean, toward, height, outline, [[0,0],[0,.95],[.05,1],[.94,.98],[1,.92],[1,0]], .14*(roll()-.5));
  }
  // Low snow bank that seats a group in the slope
  function bank(roll, x, y, reach, height) {
    const wave = [roll()*TAU,roll()*TAU], fan = [[1.45,-.4],[1.2,.12],[.92,.5],[.6,.85],[.25,1]];
    skin(detail ? 18 : 10, fan.length, (k,l) => {
      const t = k*TAU/(detail ? 18 : 10), q = reach*fan[l][0]*(1+.13*cos(2*t+wave[0])+.09*cos(3*t+wave[1])), px = x+cos(t)*q, py = y+sin(t)*q;
      return [px,py,ground(px,py)+height*fan[l][1]];
    });
  }
  function debris(roll, x, y, r, reach, count) {
    bank(roll, x, y, reach, r*.16);
    for (let b = 0; b < count; b++) {
      const t = roll()*TAU, far = reach*(.8+.5*roll()), size = r*(.05+.14*roll()**2);
      const px = x+cos(t)*far, py = y+sin(t)*far, z = ground(px,py)-size*.5;
      if (roll() < .55) block(roll, px, py, z, roll()*TAU, size, size*(.6+.4*roll()), size*(1.1+.7*roll()), .5*roll(), roll()*TAU);
      else crystal(roll, px, py, z, size*.6, size*(2.4+2*roll()), .25+.7*roll(), t);
    }
  }
  const step = ceil(19/cell);
  for (let j = step; j < N; j += step) for (let i = step; i < N; i += step) {
    const a = j*(N+1)+i, d = clear[a];
    if (d < 8 || d >= 60) continue;
    let seed = (tr.seed ^ (a*7919)) >>> 0;
    const roll = () => (seed = (Math.imul(seed,1664525)+1013904223) >>> 0)/4294967296;
    const x = v[a*6], y = v[a*6+1], z = v[a*6+2];
    if (roll() > .25 || z < -12) continue;
    const r = min((d-5)*.29,1.2+7.5*roll()**2), pick = roll(), axis = roll()*TAU, near = d < 32;
    if (pick < .34 && r > 1.6) {
      // Cubic blocks in shrinking tiers
      const tiers = r > 3 ? 4 : 3; let level = min(z,ground(x+r,y),ground(x-r,y),ground(x,y+r),ground(x,y-r))-.6;
      for (let k = 0; k < tiers; k++) {
        const half = r*(.94-.19*k), tall = half*(.8+.35*roll())+(k ? 0 : .6), top = k === tiers-1;
        for (let q = 0; q < (top ? 1 : 4); q++) {
          if (!top && k && roll() < .24) continue;
          const u = top ? half*.3*(roll()-.5) : (q&1 ? 1 : -1)*half*(.47+.08*roll()), w = top ? half*.3*(roll()-.5) : (q&2 ? 1 : -1)*half*(.47+.08*roll()), size = top ? half*.72 : half*(.46+.13*roll());
          block(roll, x+u*cos(axis)-w*sin(axis), y+u*sin(axis)+w*cos(axis), level-(k ? .12*half : 0), axis+.4*(roll()-.5), size, size*(.8+.35*roll()), tall*(.78+.5*roll()), .09*roll(), roll()*TAU);
        }
        level += tall*.94;
      }
      debris(roll, x, y, r, r*1.15, near ? 2+detail*3 : detail);
    } else if (pick < .56 && r > 1.4) {
      // Blades split off one broad slab, cut at a slant
      const h = r*(1.7+1.1*roll()), lean = .06+.12*roll();
      for (let k = 0; k < 2+min(detail,near ? 2 : 1); k++) {
        const u = (k ? (k&1 ? 1 : -1)*(.5+.14*k) : 0)*r, w = k ? .3*(roll()-.5)*r : 0, wide = r*(k ? .3+.12*roll() : .46), c = .16+.1*roll();
        const px = x+u*cos(axis)-w*sin(axis), py = y+u*sin(axis)+w*cos(axis), thick = wide*(.58+.2*roll()), tall = h*(k ? .4+.35*roll() : 1), split = .35+.25*roll();
        shaft(px, py, ground(px,py)-.8, axis+.2*(roll()-.5), lean, axis+(k ? .5 : 0), tall, [[wide,thick*(1-c)],[wide*(1-c),thick],[-wide,thick*.9],[-wide*.94,-thick*(1-c)],[-wide*(1-c),-thick],[wide*.96,-thick*.92]],
          [[-.2,1.05],[split,1],[split+.012,.93],[.93,.9],[1,.76],[1,0]], (roll() < .5 ? -1 : 1)*(.35+.4*roll()));
      }
      for (let k = 0; k < 1+detail; k++) { const t = roll()*TAU, px = x+cos(t)*r*.8, py = y+sin(t)*r*.8; crystal(roll, px, py, ground(px,py)-.4, r*(.12+.1*roll()), r*(.6+.8*roll()), .2+.3*roll(), t); }
      debris(roll, x, y, r, r*1.2, near ? 1+detail*2 : detail);
    } else {
      // Crystals fanning out of one root
      const count = 3+detail+floor(roll()*3), h = r*(1.7+1.2*roll());
      for (let k = 0; k < count; k++) {
        const t = axis+k*2.4, off = k ? r*(.34+.34*roll()) : 0, px = x+cos(t)*off, py = y+sin(t)*off;
        crystal(roll, px, py, ground(px,py)-.5, r*(k ? .15+.17*roll() : .36), h*(k ? .32+.46*roll() : 1), k ? .16+.4*roll() : .1*roll(), t);
      }
      debris(roll, x, y, r, r*1.1, near ? 2+detail*2 : detail);
    }
  }
  return { verts, ids };
}
function basinStone(tr, v, clear, N, cell) {
  const basalt = PLANETS[tr.planet].lava;
  const verts = [], ids = [], step = Math.ceil(19 / cell);
  const peaks = [];
  function group(a, interior) {
    const d = clear[a];
    const x = v[a * 6], y = v[a * 6 + 1], z = v[a * 6 + 2];
    let seed = (tr.seed ^ (a * 7919)) >>> 0;
    const roll = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    if (!interior && (roll() > (basalt ? .48 : .33) || z < -12)) return;
    const r = interior ? min((d-5)*.28,7+roll()*6) : min((d - 5) * .29, 1 + 8 * roll() ** 2);
    const h = r * (interior ? .94+.62*roll() : .6 + 2.4 * roll());
    if (basalt && r > 1.5) peaks.push({x,y,r});
    const detail = 2 - gfxActive.terrain;
    // Inside the loop, build one broad crest with two adjoining lower shelves.
    const axis = interior ? roll()*TAU : 0, ax = cos(axis), ay = sin(axis);
    const ledge = interior ? .48+.19*roll() : 0;
    for (let b = 0; b < 3 + detail * 2; b++) {
      const rubble = b >= 3;
      const shelf = interior && !rubble;
      const size = shelf && b ? .63+.25*roll() : rubble ? .09 + .2 * roll() : b ? .25 + .45 * roll() : 1;
      const angle = shelf ? axis+(b===2 ? PI : 0)+.58*(roll()-.5) : roll() * PI * 2;
      const offset = rubble ? 1.4 * r : b ? (shelf ? 1.12 : 1)*r : 0;
      const cx = x + cos(angle) * offset, cy = y + sin(angle) * offset;
      const sides = shelf ? 16+detail*8 : rubble ? 7 : 8 + detail * 4, base = verts.length / 6, height = h * size * (rubble ? .55 : 1);
      const lean = shelf ? .04 : detail ? (roll() - .5) * .32 : .13;
      // Alternating ledges and undercuts follow the same bedding around a spire.
      const layers = [[1.45,-r-3,.18],[1,.26,.4],[.74,.87,.13],[.58,1,.64],[0,1,1]];
      if (shelf) {
        layers.splice(0,layers.length,[1.47,-r-12,.1],[1.39,-.44,.36],[1.28,-.14,.04],[1.17,-.09,.5],[1.19,.04,.5],[.96,.29,.45],
          [.91,.32,.07],[.87,ledge,.04],[.81,ledge+.075,.23],[.76,.86,.06],
          [.72,.98,.15],[.69,1,.95],[0,1,1]);
      } else if (basalt) {
        layers.splice(0, layers.length, [1.32,-r-7,.1],[1,.19,.48],[.84,.32,.1],
          [.79,.57,.07],[.72,.76,.14],[.68,.98,.08],[.65,1,.95],[0,1,1]);
      }
      for (let k = 0; k < sides; k++) {
        const t = angle + k * PI * 2 / sides, u = cos(t), w = sin(t);
        const flute = detail ? .12 * sin(3*t) + .09 * cos(5*t + angle) : 0;
        const radius = r * size * (shelf ? .89+.19*roll()+.1*cos(4*t+axis)+.06*sin(7*t) : .75 + roll() * .4 + flute);
        const top = height * (shelf ? .95+.09*roll()+.087*w+.055*cos(3*t) : .9 + roll() * .1 + (detail ? .085 * u : 0))
          * (basalt ? 1+.17*cos(t+angle)+.065*sin(4*t+axis) : 1);
        const fault = shelf ? height*(.083*sin(3*t+axis)+.064*(roll()-.5)) : 0;
        const stretch = shelf ? .37*(u*ax+w*ay) : 0;
        let previous = Infinity;
        for (let l = 0; l < layers.length; l++) {
          const [width, level, up] = layers[l], dz = !l ? level : width ? top * level + fault*(1-level) : height;
          const raw = width * radius * (shelf ? .93+.13*roll() : detail ? .96 + .08 * roll() : 1);
          // Keep the upper faces receding even where individual slabs are chipped.
          const scale = basalt && level > .32 ? min(previous*.985,raw) : raw;
          previous = scale;
          // Distinguish the mesa material by normal length in the terrain shader.
          const gain = shelf ? 3 : 1;
          verts.push(cx + (u+stretch*ax) * scale + lean * max(0,dz), cy + (w+stretch*ay) * scale, z + dz, u * (1-up)*gain, w * (1-up)*gain, up*gain);
          const p = base + k * layers.length + l, q = base + (k+1)%sides * layers.length + l;
          if (l) ids.push(p-1,q-1,p, p,q-1,q);
        }
      }
    }
  }
  for (let j = step; j < N; j += step) for (let i = step; i < N; i += step) {
    const a = j*(N+1)+i;
    if (clear[a] >= 8 && clear[a] < 60) group(a,false);
  }
  if (basalt) {
    // Scan the closed centreline in pairs, including loops at crossings.
    const sites = [], pitch = ceil(6/cell);
    for (let j=pitch; j<N; j+=pitch) {
      const row = j*(N+1), y = v[6*row+1], cuts = [];
      for (let k=0, b=tr.n-1; k<tr.n; b=k++) {
        if ((tr.py[k]>y) === (tr.py[b]>y)) continue;
        cuts.push(mix(tr.px[k],tr.px[b],(y-tr.py[k])/(tr.py[b]-tr.py[k])));
      }
      cuts.sort((a,b)=>a-b);
      for (let i=pitch, k=0; i<N; i+=pitch) {
        const a = row+i, x = v[6*a];
        while (k<cuts.length && cuts[k]<x) k++;
        if (!(k&1) || clear[a]<12 || v[6*a+5]<.65 || v[6*a+2]<=INFERNOX_LAVA_Z+.25) continue;
        sites.push({a,x,y,score:clear[a]+17*landN(x/31,y/27)});
      }
    }
    sites.sort((a,b)=>b.score-a.score);
    for (const {a,x,y} of sites) {
      const space = 14+min(21,clear[a]*.6);
      if (peaks.some(p=>(p.x-x)**2+(p.y-y)**2 < (space+p.r)**2)) continue;
      group(a,true);
    }
  }
  return { verts, ids };
}
// Fixed volumes above the water. Only their exit faces are shaded.
function lakeMist(v, clear, N, cell, molten) {
  const verts = [], ids = [], step = ceil([14,18,23][gfxActive.effects]/cell);
  for (let j = step; j < N; j += step) for (let i = step; i < N; i += step) {
    let seed = Math.imul(j*(N+1)+i,2654435761) >>> 0;
    const roll = () => (seed = (Math.imul(seed,1664525)+1013904223) >>> 0)/4294967296;
    const a = (j+round((roll()-.5)*step*.62))*(N+1)+i+round((roll()-.5)*step*.62);
    const ground = v[a*6+2], pool = molten?.[a];
    if (molten) {
      // Jump pools lie directly under the racing line. Elsewhere keep
      // vapour on the channels and low shelves, away from the road.
      if (!pool && (clear[a]<10 || ground>-2.5 || v[a*6+5]<hypot(v[a*6+3],v[a*6+4]))) continue;
    } else if (abs(ground+4.5) > .14 || clear[a] < 12 || v[a*6+5] < .95) continue;
    const radius = min(pool ? 17 : clear[a]-4,step*cell*(.91+.31*roll()));
    const x = v[a*6], y = v[a*6+1], z = molten ? ground-.45 : -4.5;
    const height = pool ? 3.1+roll()*1.5 : 3.4+roll()*3.2, k = verts.length/11;
    for (const h of [0,height]) for (const [u,w] of [[-1,-1],[1,-1],[1,1],[-1,1]])
      verts.push(x+radius*u,y+radius*w,z+h,x,y,z,0,0,radius,0,-height);
    ids.push(k,k+2,k+1,k,k+3,k+2,k+4,k+5,k+6,k+4,k+6,k+7);
    for (let b = 0; b < 4; b++) {
      const m = k+b, n = k+(b+1)%4;
      ids.push(m,n,n+4,m,n+4,m+4);
    }
  }
  return ids.length ? {vb:vbuf(new Float32Array(verts)),ib:vbuf(new Uint32Array(ids),BU.INDEX),n:ids.length} : null;
}
// Ashfall keeps the road cut, bridge clearance and jump channels of the
// basin grid. Beyond the shoulders, folded ridges descend into mist.
function ashfallLand(tr) {
  const land = mojaveLand(tr), {H, clear} = land;
  const N = BASIN_N, cell = tr.gspan/N;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const a = j*(N+1)+i, d = clear[a];
    if (d < 5) continue;
    const x = tr.gx+(i-N/2)*cell, y = tr.gy+(j-N/2)*cell;
    const curl = landF(x/62,y/62);
    const fold = landN(x/33+curl*1.6,y/24+curl);
    const lip = sstep(.41,.78,fold+.13*landN(x/8,y/8));
    H[a] += sstep(5,32,d)*(lip*6-3+(curl-.46)*12)
      - sstep(16,60,d)*(6+21*sstep(.45,.72,1-fold));
  }
  return land;
}

// Walls of jointed ribs under a sagging hide roof, and low domes.
function ashfallRibs(tr, v, clear, N, cell) {
  const verts = [], ids = [], domes = [], hollows = [], step = ceil(20/cell);
  // rows of points going up a closed surface, counterclockwise from above
  const skin = (sides, rows, at) => {
    const base = verts.length/6;
    for (let k = 0; k < sides; k++) for (let l = 0; l < rows; l++) {
      const [x,y,z] = at(k*PI*2/sides,l), p = base+k*rows+l, q = base+(k+1)%sides*rows+l;
      verts.push(x,y,z,0,0,0);
      if (l) ids.push(p-1,q-1,p,p,q-1,q);
    }
    return base*6;
  };
  const RIB = [[1.46,0,1.8],[1.31,.06,1.35],[1.12,.15,1.05],[.94,.27,.92],[.82,.4,.9],[.79,.47,1.35],[.79,.505,1.35],[.8,.57,.9],[.86,.68,.9],[.95,.8,1],[1.03,.93,1.5]];
  const RIB_LOW = [0,2,3,5,6,8,10].map((l) => RIB[l]);
  const ROOF = [[.8,.92],[1.05,.915],[1.24,.9],[1.32,.915],[1.32,.95],[1.24,.985],[1.06,1.01],[.75,1.03],[.38,1.04],[0,1.04]];
  const wallGrowth = (x, y, a, r, h, lean, roll) => {
    const level = gfxActive.terrain, gx = clear[a+1]-clear[a-1], gy = clear[a+N+1]-clear[a-N-1], form = roll(), wall = form < .24, tower = !wall && form < .5, horn = !wall && !tower && form < .68, mesa = form >= .68 && form < .84;
    const yaw = tower || mesa ? roll()*PI*2 : atan2(gy,gx)+PI/2+(roll()-.5)*(wall ? .9 : .4), cy = cos(yaw), sy = sin(yaw), phase = roll()*PI*2;
    const room = (clear[a]-4)*.58, swing = roll();
    const long = min(r*(wall ? 1.45+.5*swing : tower ? .58+.24*swing : horn ? 1.35+.3*swing : mesa ? 1+.25*swing : 1.05+.35*swing),room);
    const deep = tower ? long*(.78+.22*roll()) : mesa ? long*(.8+.2*roll()) : r*(horn ? .36+.08*roll() : .5+.14*roll());
    // horns curl their ends away from the road, waves lean over to one side
    const bend = wall ? (roll()-.5)*1.3 : horn ? -2-1.1*roll() : (roll()-.5)*.5, push = wall || tower || horn || mesa ? 0 : r*(roll() < .5 ? -.75 : .6);
    const lobe = mesa ? .17 : .05, tilt = (roll()-.5)*(tower ? .7 : .4);
    h *= tower ? 1.25+.35*roll() : mesa ? .5+.25*roll() : horn ? .9+.3*roll() : 1;
    const count = clamp(round((long+deep)*1.6),9,26), thick = 2.55*(long+deep)/count*.28;
    const place = (t, width, f) => {
      const grow = width*(1+lobe*sin(t*3+phase)+lobe*.5*sin(t*2-phase));
      const u = cos(t)*long*grow, w = sin(t)*deep*grow+bend*deep*cos(t)**2*width+push*f*f;
      return [x+u*cy-w*sy+r*lean*f, y+u*sy+w*cy];
    };
    const floorAt = (px, py) => { const g = a+round((px-x)/cell)+round((py-y)/cell)*(N+1); return min(v[6*a+2],v[6*g+2] ?? v[6*a+2]); };
    const rootAt = (t, width) => { const [px,py] = place(t,width,0); return floorAt(px,py)-v[6*a+2]; };
    const lift = (t, width, f = 1) => r*sstep(.25,.92,f)*(tilt*cos(t)*width+.11*sin(cos(t)*width*2.2+phase)+.035*sin(cos(t)*width*5-phase)+.04*sin(sin(t)*width*3-phase));
    const z = v[6*a+2], rows = level ? RIB_LOW : RIB;
    for (let k = 0; k < 96; k++) {
      const [px,py] = place(k*PI/12,.35*(1+floor(k/24)),0), g = a+round((px-x)/cell)+round((py-y)/cell)*(N+1);
      if (v[6*g+2] > z+h*.7) return;
    }
    const from = skin(level ? 14 : 28,level ? 5 : 20,(t,l) => {
      const f = l/(level ? 4 : 19), p = place(t,.76-.16*sin(f*PI)+(level || l%2 ? 0 : .1),f);
      return [p[0],p[1],z+h*f*.97+lift(t,.76,f)+rootAt(t,.8)*(1-f)**2-(l ? 0 : 2)];
    });
    hollows.push([from,verts.length]);
    for (let k = 0; k < count; k++) {
      const t = (k+(roll()-.5)*.35)*PI*2/count, size = thick*(.8+.45*roll()), knot = (roll()-.5)*.05, root = rootAt(t,1.46);
      skin([6,5,4][level],rows.length,(e,l) => {
        const [width,f,fat] = rows[l], g = f+(f > .4 && f < .6 ? knot : 0), p = place(t,width,g);
        const px = p[0]+cos(e)*size*fat, py = p[1]+sin(e)*size*fat;
        return [px,py,z+h*g*(1-.03*g)+lift(t,width,g)+root*(1-g)**2-(l ? 0 : 1.2)];
      });
    }
    const edge = (t) => 1.08+.07*sin(t*2+phase)+.05*sin(t*5-phase*2)+.02*sin(t*11+phase)+.012*sin(t*17-phase);
    skin([44,26,16][level],ROOF.length,(t,l) => {
      const [width,f] = ROOF[l], p = place(t,width*(l ? edge(t) : 1),f), rim = 1-min(1,abs(l-3.5)/3);
      return [p[0],p[1],z+h*.92+(f-.92)*max(h,r*1.9)+lift(t,width)-min(r,h*.55)*(rim*(.04+.035*sin(t*3+phase)+.018*sin(t*8-phase)+.01*sin(t*15+phase)))];
    });
    if (level < 2) for (let k = 0; k < (level ? 6 : 14); k++) {
      const t = roll()*PI*2, p = place(t,1.3*edge(t),.87), len = h*(.08+.26*roll()**2), size = .05+.05*roll();
      skin(4,3,(e,l) => [p[0]+cos(e)*size*l,p[1]+sin(e)*size*l,z+h*.89+lift(t,1.3)-len*[1,.45,0][l]]);
    }
  };
  for (let j = step; j < N; j += step) for (let i = step; i < N; i += step) {
    const a = j*(N+1)+i, d = clear[a], z = v[6*a+2];
    if (d < 8 || d >= 60 || z < -17) continue;
    let seed = (tr.seed ^ Math.imul(a,2654435761)) >>> 0;
    const roll = () => (seed = (Math.imul(seed,1664525)+1013904223) >>> 0)/4294967296;
    if (roll() > .53) continue;
    const x = v[6*a], y = v[6*a+1], tall = d > 21 && roll() < .6;
    if (!tall && roll() > .42) continue;
    const big = !tall && d > 13 && roll() < .42;
    const r = min((d-4)*(big ? .62 : .43),tall ? 5+6*roll() : big ? 5+9*roll()**1.4 : 1.1+4*roll()**1.5);
    const h = r*(tall ? 1.5+roll()*1.1 : .62+roll()*.36);
    if (tall) { wallGrowth(x,y,a,r,h,(roll()-.5)*.4,roll); continue; }
    const ribs = 8+floor(roll()*6), sides = ribs*[6,4,3][gfxActive.terrain], calm = big ? .4 : 1;
    const phase = roll()*PI*2, lean = (roll()-.5)*.54;
    const rings = [[1.2,0],[1.02,.07],[.97,.26],[.87,.5],[.71,.71],[.5,.87],[.26,.97],[0,1]];
    const base = verts.length/6;
    for (let k = 0; k < sides; k++) {
      const t = k*PI*2/sides, u = cos(t), w = sin(t);
      const rib = .5+.5*cos(ribs*t), wave = sin(t*3+phase)*.09+cos(t*2)*.12;
      for (let l = 0; l < rings.length; l++) {
        const [width,f] = rings[l], crown = sstep(.84,1,f);
        const radius = r*width*(1+calm*(wave+.07*rib*(1-crown)));
        const dz = l ? h*f+calm*width*r*(wave*.43+rib*.036)*f : -r-6;
        const p = base+(k*rings.length+l), q = base+((k+1)%sides*rings.length+l);
        const ox = radius*u+r*lean*f, oy = radius*w*.84;
        const foot = l ? z : min(z,v[6*(a+round(ox/cell)+round(oy/cell)*(N+1))+2]);
        verts.push(x+ox,y+oy,foot+dz,0,0,0);
        if (l) { ids.push(p-1,q-1,p); if (width) ids.push(p,q-1,q); }
      }
    }
    domes.push([base*6,verts.length,2*clamp(round(r/3.2),1,4)]);
  }
  // Area-weighted normals follow the fluting through the overhang.
  for (let i = 0; i < ids.length; i += 3) {
    const a = ids[i]*6, b = ids[i+1]*6, c = ids[i+2]*6;
    const x = verts[b]-verts[a], y = verts[b+1]-verts[a+1], z = verts[b+2]-verts[a+2];
    const u = verts[c]-verts[a], w = verts[c+1]-verts[a+1], h = verts[c+2]-verts[a+2];
    for (const p of [a,b,c]) {
      verts[p+3] += y*h-z*w; verts[p+4] += z*u-x*h; verts[p+5] += x*w-y*u;
    }
  }
  for (let p = 3; p < verts.length; p += 6) {
    const len = hypot(verts[p],verts[p+1],verts[p+2]) || 1;
    verts[p] /= len; verts[p+1] /= len; verts[p+2] /= len;
  }
  // Short normals mark the dark hollow behind the ribs, long ones the honeycomb domes.
  for (const [from,to] of hollows) for (let p = from; p < to; p += 6) { verts[p+3] *= .35; verts[p+4] *= .35; verts[p+5] *= .35; }
  for (const [from,to,size] of domes) for (let p = from; p < to; p += 6) { verts[p+3] *= size; verts[p+4] *= size; verts[p+5] *= size; }
  return {verts,ids};
}
// Follow the connected bed of each jump trench. A nearby lower road acts
// as a bank, and the level drops downstream into the deeper parts of the cut.
function infernoxPools(tr, H, N, cell) {
  const molten = new Uint8Array(H.length), stride = N+1;
  const x0 = tr.gx-tr.gspan/2, y0 = tr.gy-tr.gspan/2;
  const visited = new Uint32Array(H.length), stack = [];
  for (let k = 0; k < tr.n; k++) {
    if (!(tr.gap[k]&4) || (tr.gap[(k+tr.n-1)%tr.n]&4) || tr.under[k]) continue;
    let b = k;
    do { b = (b+1)%tr.n; } while (tr.gap[b]&4);
    const x = (tr.px[k]+tr.px[b])/2, y = (tr.py[k]+tr.py[b])/2;
    const lip = min(tr.pz[k],tr.pz[b]), level = lip-8;
    const downstream = min(level,max(INFERNOX_LAVA_Z,lip-16));
    const nearby = [];
    for (let m = 0; m < tr.n; m++) {
      if (!(tr.gap[m]&4) && tr.pz[m] <= level+3 && hypot(tr.px[m]-x,tr.py[m]-y) < 225) nearby.push(m);
    }
    stack.push(round((y-y0)/cell)*stride+round((x-x0)/cell));
    while (stack.length) {
      const a = stack.pop();
      if (visited[a] === k+1) continue;
      visited[a] = k+1;
      const i = a%stride, j = floor(a/stride);
      if (!i || !j || i === N || j === N || H[a] >= level) continue;
      const u = x0+i*cell, v = y0+j*cell, distance = hypot(u-x,v-y);
      // The canyon tapers back to uncut terrain by 180 m. Keep high
      // launch points from spilling over the surrounding plateau.
      const surface = mix(level,downstream,sstep(tr.w[k]+6,58,distance))
        - 24*sstep(118,180,distance);
      if (H[a] >= surface) continue;
      let cap = surface;
      for (const m of nearby) {
        const d = hypot(u-tr.px[m],v-tr.py[m])-tr.w[m];
        cap = min(cap,tr.pz[m]-3+max(0,d-cell*1.5-tr.dl[m]));
      }
      if (H[a] >= cap) continue;
      H[a] = cap;
      molten[a] = 1;
      stack.push(a-1,a+1,a-stride,a+stride);
    }
  }
  return molten;
}

// Spread heat from the shoreline. Interpolate metres before applying falloff
// so a tall triangle and a short one cool at the same height above the pool.
function lavaBanks(v,H,molten,N,cell) {
  const stride = N+1, radius = Math.ceil(12/cell);
  const hot = a => molten[a] || H[a] === INFERNOX_LAVA_Z;
  const distance = new Float32Array(H.length).fill(48);
  for (let a=0; a<H.length; a++) {
    if (!hot(a)) continue;
    distance[a] = 0;
    if (hot(a-1) && hot(a+1) && hot(a-stride) && hot(a+stride)) continue;
    const x = a%stride, y = floor(a/stride);
    for (let j=max(0,y-radius); j<=min(N,y+radius); j++) {
      for (let i=max(0,x-radius); i<=min(N,x+radius); i++) {
        const b = j*stride+i;
        if (hot(b)) continue;
        const dz = H[b]-H[a], dx = i-x, dy = j-y;
        distance[b] = min(distance[b],Math.sqrt(dz*dz+cell*cell*(dx*dx+dy*dy)));
      }
    }
  }
  // Store proximity in normal length after placing rocks. Keep the pool sign.
  for (let a=0; a<H.length; a++) {
    const scale = 2-distance[a]/48, o = 6*a;
    v[o+3] *= scale; v[o+4] *= scale; v[o+5] *= scale;
  }
}
// Infernox: broad fractured shelves cut by winding lava channels.
function infernoxLand(tr) {
  const land = mojaveLand(tr), {H, clear} = land;
  const N = BASIN_N, cell = tr.gspan/N;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const a = j*(N+1)+i, d = clear[a];
    if (d < 5 || H[a] < -12) continue;
    const x = tr.gx+(i-N/2)*cell, y = tr.gy+(j-N/2)*cell;
    const warp = landF(x/78,y/78);
    const field = landN(x/92+warp*.68,y/71-warp*.49);
    const cut = abs(field-.5)+.055*(landN(x/12,y/12)-.5);
    const shelf = landN(x/48+warp,y/53)+.11*landN(x/9,y/9);
    const cliffs = sstep(.57,.66,shelf)*9+sstep(.73,.82,shelf)*12;
    const edge = sstep(5,24,d)*sstep(-12,-4,H[a]);
    const rock = H[a]+(warp-.49)*9+cliffs*sstep(19,58,d);
    const bed = mix(INFERNOX_LAVA_Z,max(INFERNOX_LAVA_Z+.6,rock),sstep(.074,.17,cut));
    H[a] = mix(H[a],bed,edge);
  }
  land.molten = infernoxPools(tr,H,N,cell);
  return land;
}
// Metres from a grid point to the road or the nearest stone, up to 48, kept in the length of its normal.
function openGround(v, clear, verts, N, cell) {
  const D = Float32Array.from(clear), W = N+1;
  for (let o = 0; o < verts.length; o += 6) {
    const a = round((verts[o+1]-v[1])/cell)*W+round((verts[o]-v[0])/cell);
    if (verts[o+2] < v[a*6+2]) D[a] = 0;
  }
  for (let j = 1; j < N; j++) for (let i = 1; i < N; i++) { const a = j*W+i; D[a] = min(D[a],D[a-1]+cell,D[a-W]+cell,D[a-W-1]+cell*1.4,D[a-W+1]+cell*1.4); }
  for (let j = N-1; j > 0; j--) for (let i = N-1; i > 0; i--) { const a = j*W+i; D[a] = min(D[a],D[a+1]+cell,D[a+W]+cell,D[a+W+1]+cell*1.4,D[a+W-1]+cell*1.4); }
  for (let a = 0; a < D.length; a++) { const k = 2-clamp(D[a],0,48)/48; v[a*6+3] *= k; v[a*6+4] *= k; v[a*6+5] *= k; }
}
function groundMesh(tr, basin = false) {
  const sink = groundSink(tr), span = tr.gspan, cx = tr.gx, cy = tr.gy, N = basin ? BASIN_N : TERR_N, cell = span / N;
  const cinder = basin && PLANETS[tr.planet].key === 'cinder';
  const marsh = basin && PLANETS[tr.planet].key === 'verdigris';
  const ashfall = basin && PLANETS[tr.planet].key === 'ashfall';
  const lava = basin && PLANETS[tr.planet].lava;
  const { H, clear, molten } = cinder || marsh ? plateauLand(tr, N, cell, marsh)
    : ashfall ? ashfallLand(tr) : lava ? infernoxLand(tr)
    : basin ? mojaveOnce(tr) : { H: new Float32Array((N + 1) ** 2) };
  if (!basin) for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) H[j * (N + 1) + i] = trackGround(tr, cx + (i / N - 0.5) * span, cy + (j / N - 0.5) * span, sink);
  const v = new Float32Array((N + 1) * (N + 1) * 6), ix = new Uint32Array(N * N * 6);
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const o = (j * (N + 1) + i) * 6, h = (a, b) => H[clamp(b, 0, N) * (N + 1) + clamp(a, 0, N)];
    let nx = (h(i - 1, j) - h(i + 1, j)) / (2 * cell), ny = (h(i, j - 1) - h(i, j + 1)) / (2 * cell); const l = hypot(nx, ny, 1);
    v[o] = cx + (i / N - 0.5) * span; v[o + 1] = cy + (j / N - 0.5) * span; v[o + 2] = H[j * (N + 1) + i]; v[o + 3] = nx / l; v[o + 4] = ny / l; v[o + 5] = 1 / l;
    // The grid normal always points up. Reserve its sign for local lava beds.
    if (molten?.[j*(N+1)+i]) v[o+5] *= -1;
  }
  // Keep the contact triangles near the track at every setting. Distant blocks
  // share their full perimeter with neighbours so coarser fans cannot leave cracks.
  const step = basin ? [1, 4, 8][gfxActive.terrain] : 1;
  let count = 0;
  for (let j = 0; j < N; j += step) for (let i = 0; i < N; i += step) {
    const start = j * (N + 1) + i, mid = start + step / 2 * (N + 2);
    if (step > 1 && clear[mid] >= 60) {
      let a = start;
      for (const delta of [1, N + 1, -1, -N - 1]) for (let k = 0; k < step; k++) {
        ix[count++] = mid; ix[count++] = a; a += delta; ix[count++] = a;
      }
    } else for (let y = 0; y < step; y++) for (let x = 0; x < step; x++) {
      const a = start + y * (N + 1) + x, b = a + N + 1;
      ix[count++] = a; ix[count++] = a + 1; ix[count++] = b + 1;
      ix[count++] = a; ix[count++] = b + 1; ix[count++] = b;
    }
  }
  if (basin) {
    const { verts, ids } = (ashfall ? ashfallRibs : marsh ? verdigrisStacks : cinder ? cinderStone : lava ? basinStone : PLANETS[tr.planet].key === 'brine' ? iceStone : mojaveStone)(tr, v, clear, N, cell);
    if (lava) {
      vergeRocks(v,clear,N,cell,verts,ids,true);
      lavaBanks(v,H,molten,N,cell);
    }
    if (cinder) openGround(v,clear,verts,N,cell);
    const all = new Float32Array(v.length + verts.length), ind = new Uint32Array(count + ids.length);
    all.set(v); all.set(verts, v.length); ind.set(ix.subarray(0, count));
    for (let k = 0; k < ids.length; k++) ind[count + k] = ids[k] + v.length / 6;
    return { ...cellMesh(all, 6, ind), basin: true,
      mist: marsh || lava ? lakeMist(v,clear,N,cell,molten) : null };
  }
  return cellMesh(v, 6, ix);
}
