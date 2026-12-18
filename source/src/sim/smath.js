// Math helpers for the simulation (no DOM, no GPU).
const { sqrt, min, max, abs, floor, ceil, PI, pow, exp, round, sign, log2 } = Math;
// Trigonometry and hypot from + - * / and sqrt (fdlibm kernels), bit-identical in every engine.
const DM_S1 = -1.66666666666666324348e-01, DM_S2 = 8.33333333332248946124e-03, DM_S3 = -1.98412698298579493134e-04, DM_S4 = 2.75573137070700676789e-06, DM_S5 = -2.50507602534068634195e-08, DM_S6 = 1.58969099521155010221e-10;
const DM_C1 = 4.16666666666666019037e-02, DM_C2 = -1.38888888888741095749e-03, DM_C3 = 2.48015872894767294178e-05, DM_C4 = -2.75573143513906633035e-07, DM_C5 = 2.08757232129817482790e-09, DM_C6 = -1.13596475577881948265e-11;
const dmSin = (x, y, iy) => { const z = x * x, w = z * z, r = DM_S2 + z * (DM_S3 + z * DM_S4) + z * w * (DM_S5 + z * DM_S6), v = z * x; return iy ? x - ((z * (0.5 * y - v * r) - y) - v * DM_S1) : x + v * (DM_S1 + z * r); };
const dmCos = (x, y) => { const z = x * x, w = z * z, r = z * (DM_C1 + z * (DM_C2 + z * DM_C3)) + w * w * (DM_C4 + z * (DM_C5 + z * DM_C6)), hz = 0.5 * z, a = 1 - hz; return a + (((1 - a) - hz) + (z * r - x * y)); };
// x = n * pi/2 + dmY0 + dmY1, returns n
let dmY0 = 0, dmY1 = 0;
const dmRem = (x) => {
  if (Math.abs(x) > 1e6) x %= 6.283185307179586;
  const fn = x * 6.36619772367581382433e-01 + 6755399441055744 - 6755399441055744, ax = Math.abs(x);
  let r = x - fn * 1.57079632673412561417e+00, w = fn * 6.07710050650619224932e-11, y = r - w;
  if (Math.abs(y) < ax * 1.52587890625e-5) {
    let t = r; w = fn * 6.07710050630396597660e-11; r = t - w; w = fn * 2.02226624879595063154e-21 - ((t - r) - w); y = r - w;
    if (Math.abs(y) < ax * 1.7763568394002505e-15) { t = r; w = fn * 2.02226624871116645580e-21; r = t - w; w = fn * 8.47842766036889956997e-32 - ((t - r) - w); y = r - w; }
  }
  dmY0 = y; dmY1 = (r - y) - w; return fn;
};
const sin = (x) => {
  if (!(Math.abs(x) <= 0.7853981633974483)) { if (x - x !== 0) return NaN; const n = dmRem(x) & 3; return n === 0 ? dmSin(dmY0, dmY1, 1) : n === 1 ? dmCos(dmY0, dmY1) : n === 2 ? -dmSin(dmY0, dmY1, 1) : -dmCos(dmY0, dmY1); }
  return x === 0 ? x : dmSin(x, 0, 0);
};
const cos = (x) => {
  if (!(Math.abs(x) <= 0.7853981633974483)) { if (x - x !== 0) return NaN; const n = dmRem(x) & 3; return n === 0 ? dmCos(dmY0, dmY1) : n === 1 ? -dmSin(dmY0, dmY1, 1) : n === 2 ? -dmCos(dmY0, dmY1) : dmSin(dmY0, dmY1, 1); }
  return dmCos(x, 0);
};
const tan = (x) => sin(x) / cos(x);
const hypot = (a, b, c = 0, d = 0) => Math.sqrt(a * a + b * b + c * c + d * d);
const DM_AH = [4.63647609000806093515e-01, 7.85398163397448278999e-01, 9.82793723247329054082e-01, 1.57079632679489655800e+00], DM_AL = [2.26987774529616870924e-17, 3.06161699786838301793e-17, 1.39033110312309984516e-17, 6.12323399573676603587e-17];
const atan = (v) => {
  if (v !== v) return NaN;
  const neg = v < 0 || (v === 0 && 1 / v < 0); let x = neg ? -v : v, id = -1;
  if (x >= 7.378697629483821e19) return neg ? -DM_AH[3] : DM_AH[3];
  if (x < 0.4375) { if (x < 7.450580596923828e-9) return v; }
  else if (x < 1.1875) { if (x < 0.6875) { id = 0; x = (2 * x - 1) / (2 + x); } else { id = 1; x = (x - 1) / (x + 1); } }
  else if (x < 2.4375) { id = 2; x = (x - 1.5) / (1 + 1.5 * x); } else { id = 3; x = -1 / x; }
  const z = x * x, w = z * z;
  const s1 = z * (3.33333333333329318027e-01 + w * (1.42857142725034663711e-01 + w * (9.09088713343650656196e-02 + w * (6.66107313738753120669e-02 + w * (4.97687799461593236017e-02 + w * 1.62858201153657823623e-02)))));
  const s2 = w * (-1.99999999998764832476e-01 + w * (-1.11111104054623557880e-01 + w * (-7.69187620504482999495e-02 + w * (-5.83357013379057348645e-02 + w * -3.65315727442169155270e-02))));
  if (id < 0) return v - v * (s1 + s2);
  const r = DM_AH[id] - ((x * (s1 + s2) - DM_AL[id]) - x); return neg ? -r : r;
};
const atan2 = (y, x) => {
  if (x !== x || y !== y) return NaN;
  const PIH = 3.1415926535897931160E+00, PIL = 1.2246467991473531772E-16;
  const m = (y < 0 || (y === 0 && 1 / y < 0) ? 1 : 0) | (x < 0 || (x === 0 && 1 / x < 0) ? 2 : 0);
  if (y === 0) return m === 0 || m === 1 ? y : m === 2 ? PIH : -PIH;
  if (x === 0) return m & 1 ? -PIH / 2 : PIH / 2;
  const ax = Math.abs(x), ay = Math.abs(y);
  if (ax === Infinity) { const q = ay === Infinity ? (m & 2 ? 3 * PIH / 4 : PIH / 4) : (m & 2 ? PIH : 0); return m & 1 ? -q : q; }
  if (ay === Infinity) return m & 1 ? -PIH / 2 : PIH / 2;
  let z;
  if (ay > ax * 18446744073709551616) z = PIH / 2 + 0.5 * PIL;
  else if ((m & 2) && ay * 18446744073709551616 < ax) z = 0;
  else z = atan(ay / ax);
  return m === 0 ? z : m === 1 ? -z : m === 2 ? PIH - (z - PIL) : (z - PIL) - PIH;
};
const dmR = (z) => z * (1.66666666666666657415e-01 + z * (-3.25565818622400915405e-01 + z * (2.01212532134862925881e-01 + z * (-4.00555345006794114027e-02 + z * (7.91534994289814532176e-04 + z * 3.47933107596021167570e-05))))) /
  (1 + z * (-2.40339491173441421878e+00 + z * (2.02094576023350569471e+00 + z * (-6.88283971605453293030e-01 + z * 7.70381505559019352791e-02))));
const asin = (v) => {
  const PH = 1.57079632679489655800e+00, PL = 6.12323399573676603587e-17, x = Math.abs(v);
  if (!(x < 1)) return x === 1 ? v * PH + v * 7.52316384526264005100e-37 : NaN;
  if (x < 0.5) return x < 7.450580596923828e-9 ? v : v + v * dmR(v * v);
  const z = (1 - x) * 0.5, s = Math.sqrt(z), r = dmR(z); let o;
  if (x >= 0.975) o = PH - (2 * (s + s * r) - PL);
  else { const t = s * 134217729, f = t - (t - s), c = (z - f * f) / (s + f); o = 0.5 * PH - (2 * s * r - (PL - 2 * c) - (0.5 * PH - 2 * f)); }
  return v < 0 ? -o : o;
};
const acos = (v) => {
  const PH = 1.57079632679489655800e+00, PL = 6.12323399573676603587e-17, x = Math.abs(v);
  if (!(x < 1)) return x === 1 ? (v > 0 ? 0 : 2 * PH + 7.52316384526264005100e-37) : NaN;
  if (x < 0.5) return x < 1.3877787807814457e-17 ? PH + 7.52316384526264005100e-37 : PH - (v - (PL - v * dmR(v * v)));
  if (v < 0) { const z = (1 + v) * 0.5, s = Math.sqrt(z), w = dmR(z) * s - PL; return 2 * (PH - (s + w)); }
  const z = (1 - v) * 0.5, s = Math.sqrt(z), t = s * 134217729, f = t - (t - s), c = (z - f * f) / (s + f), w = dmR(z) * s + c; return 2 * (f + w);
};
const TAU = PI * 2, D2R = PI / 180;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const fract = (x) => x - floor(x);
// mulberry32 random in [0, 1), state kept in an Int32Array cell.
const rngStep = (st, i) => {
  const s = (st[i] = (st[i] + 0x6D2B79F5) | 0);
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
// Hash two ints to [0, 1).
const hash2 = (a, b) => {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
