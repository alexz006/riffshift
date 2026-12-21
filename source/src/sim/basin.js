// NeoMojara uses the same triangles for sand contact on every client and the server.
// Rendering requests the whole grid. Simulation only rasterizes small patches on demand.
const BASIN_N = 512;
function mojaveLand(tr, left = 0, top = 0, size = BASIN_N) {
  if (tr.gspan === undefined) trackGround(tr, 0, 0);
  const N = BASIN_N, cell = tr.gspan / N, right = left + size, bottom = top + size;
  const stride = size + 1, H = new Float32Array(stride * stride);
  const x0 = tr.gx - tr.gspan / 2, y0 = tr.gy - tr.gspan / 2;
  const distance = new Float32Array(H.length).fill(100), cap = new Float32Array(H.length).fill(Infinity);
  const bed = new Float32Array(H.length), weights = new Float32Array(H.length);
  const clear = new Float32Array(H.length).fill(60);
  for (let k = 0; k < tr.n; k++) {
    const b = (k + 1) % tr.n, x = tr.px[k], y = tr.py[k], radius = 62 + tr.dl[k] + tr.w[k];
    const endX = min(right, floor((x + radius - x0) / cell)), endY = min(bottom, floor((y + radius - y0) / cell));
    for (let j = max(top, Math.ceil((y - radius - y0) / cell)); j <= endY; j++) {
      for (let i = max(left, Math.ceil((x - radius - x0) / cell)); i <= endX; i++) {
        const u = x0 + i * cell, v = y0 + j * cell, t = trackCoord(tr, k, u, v), a = (j - top) * stride + i - left;
        const dx = u - mix(x, tr.px[b], t), dy = v - mix(y, tr.py[b], t), w = mix(tr.w[k], tr.w[b], t);
        const d = sqrt(dx * dx + dy * dy) - w;
        if (d >= 60) continue;
        clear[a] = min(clear[a], d);
        const side = clamp(trackSide(tr, k, u, v), -w - 1, w + 1);
        const z = mix(tr.pz[k], tr.pz[b], t) - side * sin(mix(tr.bank[k], tr.bank[b], t));
        const bridge = tr.deck[k] && tr.deck[b];
        if (d < cell * 1.42 + 1) cap[a] = min(cap[a], z - (bridge ? 2.5 : .48) - cell * .12);
        if (bridge) continue;
        const weight = (1 - d / 60) ** 2 / (9 + max(0, d) ** 2);
        weights[a] += weight; bed[a] += weight * z;
        if (d < distance[a]) { distance[a] = d; H[a] = z; }
      }
    }
  }
  for (let j = top; j <= bottom; j++) for (let i = left; i <= right; i++) {
    const a = (j - top) * stride + i - left, x = x0 + i * cell, y = y0 + j * cell, d = distance[a];
    const base = weights[a] ? mix(H[a], bed[a] / weights[a], sstep(1, 15, d)) : 0;
    const warp = landN(x / 53, y / 53), sand = landF(x / 80, y / 80);
    // Break up parallel crests with wind-shaped patches of different lengths.
    const drift = landN((x - y * .42) / 39 + warp, (y + x * .42) / 15 + sand);
    const dunes = (sand - .47) * 6 + (drift - .5) * (.55 + 1.1 * warp);
    const ridge = landN(x / 38 + warp, y / 26) + .18 * landN(x / 9, y / 9);
    const rocks = sstep(.77, .98, ridge) * (3 + 9 * warp) * sstep(13, 49, d);
    let h = base * (1 - sstep(22, 58, d)) - .65 + dunes * sstep(2, 36, d) + rocks;
    if (d > 3 && min(i, j, N - i, N - j) * cell > 120) {
      const ledge = landN(x / 23 + warp, y / 16);
      h += sstep(3, 26, d) * 1.5 * sstep(.59, .79, ledge);
      h += sstep(5, 23, d) * (landN(x / 7, y / 7) - .5) * .55;
    }
    // Drop the perimeter below the horizon without painting sky over solid rock.
    const rim = 1 - sstep(0, 115, min(i, j, N - i, N - j) * cell);
    H[a] = holeLand(tr, x, y, min(h, cap[a])) - 65 * rim * rim;
  }
  // One winding channel per continuous gap, crossing the road at right angles.
  for (let k = 0; k < tr.n; k++) {
    if (!(tr.gap[k] & 4) || (tr.gap[(k + tr.n - 1) % tr.n] & 4)) continue;
    let b = k;
    do { b = (b + 1) % tr.n; } while (tr.gap[b] & 4);
    const x = (tr.px[k] + tr.px[b]) / 2, y = (tr.py[k] + tr.py[b]) / 2;
    const half = hypot(tr.px[b] - x, tr.py[b] - y), reach = 185 + half;
    const endX = min(right, floor((x + reach - x0) / cell)), endY = min(bottom, floor((y + reach - y0) / cell));
    for (let j = max(top, ceil((y - reach - y0) / cell)); j <= endY; j++) {
      for (let i = max(left, ceil((x - reach - x0) / cell)); i <= endX; i++) {
        const a = (j - top) * stride + i - left, u = x0 + i * cell - x, v = y0 + j * cell - y;
        const side = v * tr.dx[k] - u * tr.dy[k], span = abs(side);
        const bend = sstep(tr.w[k], 65, span) * (13 * sin(side * .056) + 6 * sin(side * .12));
        const across = abs(u * tr.dx[k] + v * tr.dy[k] - bend);
        const bank = across - half - 2 - 5 * landN(u / 11, v / 11);
        if (span > 180 || bank > 13) continue;
        const depth = (1 - sstep(110, 180, span)) * (1 - sstep(0, 13, bank));
        const protect = span <= tr.w[k] + 8 ? 1 : sstep(0, 12, distance[a]);
        const floorZ = min(tr.pz[k], tr.pz[b]) - 20 - 5 * landN(u / 16, v / 16);
        H[a] = mix(H[a], min(H[a], floorZ), depth * protect);
      }
    }
  }
  return { H, clear };
}

const basinPatches = new WeakMap();
function sandHeight(tr, x, y) {
  if (tr.gspan === undefined) trackGround(tr, 0, 0);
  const N = BASIN_N, u = clamp((x - tr.gx) * N / tr.gspan + N / 2, 0, N);
  const v = clamp((y - tr.gy) * N / tr.gspan + N / 2, 0, N);
  const i = min(N - 1, floor(u)), j = min(N - 1, floor(v));
  const size = 8, left = i - i % size, top = j - j % size, key = top * N + left;
  let cache = basinPatches.get(tr);
  if (!cache) basinPatches.set(tr, cache = new Map());
  let h = cache.get(key);
  if (!h) {
    h = mojaveLand(tr, left, top, size).H;
    cache.set(key, h);
  }
  const a = (j - top) * (size + 1) + i - left, b = a + size + 1, dx = u - i, dy = v - j;
  return dx >= dy ? h[a] + dx * (h[a + 1] - h[a]) + dy * (h[b + 1] - h[a + 1])
                  : h[a] + dy * (h[b] - h[a]) + dx * (h[b + 1] - h[b]);
}
