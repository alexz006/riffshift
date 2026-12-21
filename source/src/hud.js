// Race HUD (DOM): lap, times, speed, gear, map, countdown, result
// Display speed only.
const shownKmh = (v) => round(v * 3.6 * 0.6);
const hudSet = (() => { const last = {}; return (id, t) => { if (last[id] !== t) { last[id] = t; $(id).textContent = t; } }; })();
// charge marks, spent ones dim
const hudPips = (() => { const last = {}; return (id, n, of) => { const k = n + '/' + of; if (last[id] !== k) { last[id] = k; let h = ''; for (let i = 0; i < max(n, of); i++) h += i < n ? '<em class=on></em>' : '<em></em>'; $(id).innerHTML = h; $(id).parentElement.style.display = of ? '' : 'none'; } }; })();
const fmtTime = (ticks) => { const s = ticks / SIM_HZ, m = floor(s / 60); return m + ':' + (s - m * 60).toFixed(2).padStart(5, '0'); };
let hudMapTr = null, hudMapF = null, hudMapZ = 1, hudMapA = null, hudMapT = 0, hudCount = -1;
// circuit outline fitted to px square: path, scale, offset
function mapFit(tr, px) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i < tr.n; i++) { x0 = min(x0, tr.px[i]); x1 = max(x1, tr.px[i]); y0 = min(y0, tr.py[i]); y1 = max(y1, tr.py[i]); }
  const k = px * 0.82 / max(x1 - x0, y1 - y0), x = px / 2 - (x0 + x1) / 2 * k, y = px / 2 + (y0 + y1) / 2 * k, path = new Path2D();
  for (let i = 0; i <= tr.n; i++) { const q = i % tr.n; path[i ? 'lineTo' : 'moveTo'](x + tr.px[q] * k, y - tr.py[q] * k); }
  return { k, x, y, path };
}
// road and start line
function mapRoad(c, tr, f, px) {
  c.clearRect(0, 0, px, px); c.lineJoin = 'round';
  c.strokeStyle = '#1a0f0c'; c.lineWidth = px * 0.075; c.stroke(f.path); c.strokeStyle = '#ffe2c2'; c.lineWidth = px * 0.04; c.stroke(f.path);
  c.save(); c.translate(f.x + tr.px[0] * f.k, f.y - tr.py[0] * f.k); c.rotate(-atan2(tr.dy[0], tr.dx[0])); c.fillStyle = '#ff7b2e'; c.fillRect(-px * 0.012, -px * 0.05, px * 0.024, px * 0.1); c.restore();
}
// Nicks of the other people over their cars, after the scene is drawn.
function hudNames(race, me, cars) {
  const box = $('hn'), cv = $('c'), over = body.classList.contains('f'), q = me * CAR_N, above = 1.6 * (cam.ez - cam.tz) / hypot(cam.ex - cam.tx, cam.ey - cam.ty, cam.ez - cam.tz) / tan(cam.fov / 2);
  while (box.children.length < race.n) box.appendChild(document.createElement('b'));
  for (let i = 0; i < box.children.length; i++) {
    const e = box.children[i], shown = i < race.n && i !== me && !over, nick = shown && race.names && race.names[i] || '', o = i * CAR_N; let see = 0, sx = 0, sy = 0;
    if ((nick || (shown && optFoes)) && !(cars[o + C_DEAD] > 0 && cars[o + C_LIFE] <= 0)) {
      const x = cars[o + C_PX], y = cars[o + C_PY], z = cars[o + C_PZ] + (CAR_TYPES[race.desc[i].type].id === 'monstertruck' ? 2.6 : 1.9), w = mVP[3] * x + mVP[7] * y + mVP[11] * z + mVP[15];
      sx = (mVP[0] * x + mVP[4] * y + mVP[8] * z + mVP[12]) / w; sy = (mVP[1] * x + mVP[5] * y + mVP[9] * z + mVP[13] + above) / w; // higher on the screen when seen from above
      if (w > 1 && abs(sx) < 1.1 && abs(sy) < 1.1) see = clamp((110 - hypot(x - cars[q + C_PX], y - cars[q + C_PY])) / 40, 0, 1);
    }
    e.style.display = see ? '' : 'none'; if (!see) continue;
    if (e.textContent !== nick) e.textContent = nick;
    e.classList.toggle('life', optFoes); if (optFoes) e.style.setProperty('--l', round(clamp(cars[o + C_LIFE] / race.life[i], 0, 1) * 100) + '%');
    e.style.opacity = see.toFixed(2); e.style.transform = `translate(${((sx + 1) / 2 * cv.clientWidth).toFixed(1)}px,${((1 - sy) / 2 * cv.clientHeight).toFixed(1)}px) translate(-50%,-100%)`;
  }
}
function hudFrame(race, me, cars) {
  const C = race.cars, o = me * CAR_N, laps = C[o + C_LAPS];
  hudSet('hln', '' + clamp(laps, 1, race.laps)); hudSet('hlt', '/' + race.laps);
  const go = raceGo(race), fin = C[o + C_FIN];
  hudSet('htt', fmtTime(fin >= 0 ? fin - RACE_COUNT : go ? race.tick - RACE_COUNT : 0));
  hudSet('htb', C[o + C_BEST] ? fmtTime(C[o + C_BEST]) : '–:––.––');
  const v = hypot(C[o + C_VX], C[o + C_VY], C[o + C_VZ]), g = C[o + C_GEAR];
  hudSet('hsv', '' + shownKmh(v)); hudSet('hg', g < 0 ? 'N' : g === 0 ? 'R' : '' + g);
  $('hr').style.transform = `scaleX(${(C[o + C_RPM] / race.desc[me].maxRPM).toFixed(3)})`;
  const wreck = C[o + C_DEAD] > 0 && C[o + C_LIFE] <= 0;
  const lost = net && net.lost; hudSet('hw', lost ? 'Reconnecting' : wreck ? 'Wrecked' : 'Wrong way'); $('hw').classList.toggle('on', !!lost || ((wreck || !!C[o + C_INV]) && go && fin < 0));
  // armour and mines
  const d = race.desc[me], life = max(0, C[o + C_LIFE]) / race.life[me];
  $('hal').style.transform = `scaleX(${life.toFixed(3)})`; $('ha').classList.toggle('low', life < RED_ARMOUR);
  hudPips('hmn', C[o + C_AMMO], d.mines);
  hudPips('hgn', C[o + C_GUN], d.gun.n);
  const fitted = d.extras?.map((m, slot) =>
    EXTRA_GUNS[m.id].name + ' ' + C[o + C_EXTRA + 2 * slot] + '/' + m.n);
  const passive = d.module ? EXTRA_MODULES[d.module].name : '';
  if (fitted && passive) fitted.push(passive);
  hudSet('hextra', fitted ? fitted.join('   |   ') : passive);
  hudPips('hnt', C[o + C_NITRO], d.nitro);
  // countdown 3, 2, 1, GO
  const cnt = race.tick < RACE_COUNT ? 3 - floor(race.tick / SIM_HZ) : race.tick < RACE_COUNT + SIM_HZ ? 0 : -1;
  if (cnt !== hudCount) { hudCount = cnt; const e = $('hc'); e.classList.remove('on'); if (cnt >= 0) { e.textContent = cnt ? cnt : 'GO'; void e.offsetWidth; e.classList.add('on'); } }
  // Draw the player last, even when the network slot is not zero.
  const cv = $('hm'), tr = race.track, width = cv.clientWidth, px = width * min(devicePixelRatio || 1, 2) | 0;
  if (!px) return;
  if (cv.width !== px || hudMapTr !== tr) {
    cv.width = cv.height = px; hudMapTr = tr; hudMapF = mapFit(tr, px); hudMapA = null; hudMapZ = 1;
    for (let i = 0; i < tr.n; i++) hudMapZ = min(hudMapZ, px * 0.43 / hypot(hudMapF.x + tr.px[i] * hudMapF.k - px / 2, hudMapF.y - tr.py[i] * hudMapF.k - px / 2));
  }
  // the map turns to keep the road under the car heading up
  const now = performance.now(), t = cars[o + C_TILE] < 0 ? cars[o + C_HINT] : cars[o + C_TILE]; let yaw = hudMapA ?? 0;
  if (t >= 0) { const j = (t + 1) % tr.n, part = clamp(trackCoord(tr, t, cars[o + C_PX], cars[o + C_PY]), 0, 1); yaw = atan2(mix(tr.dy[t], tr.dy[j], part), mix(tr.dx[t], tr.dx[j], part)); }
  if (hudMapA === null) hudMapA = yaw; else { const turn = yaw - hudMapA; hudMapA += atan2(sin(turn), cos(turn)) * (1 - exp(-min(now - hudMapT, 100) * .0025)); }
  hudMapT = now;
  const c = cv.getContext('2d'), hudMapK = hudMapF.k, hudMapX = hudMapF.x, hudMapY = hudMapF.y, half = px / 2, ca = sin(hudMapA) * hudMapZ, sa = -cos(hudMapA) * hudMapZ;
  const at = (wx, wy) => { const dx = hudMapX + wx * hudMapK - half, dy = hudMapY - wy * hudMapK - half; return [half + dx * ca - dy * sa, half + dx * sa + dy * ca]; };
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, px, px); c.setTransform(ca, sa, -sa, ca, half - half * ca + half * sa, half - half * sa - half * ca); mapRoad(c, tr, hudMapF, px); c.setTransform(1, 0, 0, 1, 0, 0);
  // mines on the road
  c.fillStyle = '#ff3b1f'; for (let m = 0; m < MINE_MAX; m++) if (race.mines[m * MINE_N + M_T] > 0) { const [mx, my] = at(race.mines[m * MINE_N + M_X], race.mines[m * MINE_N + M_X + 1]); c.fillRect(mx - px * 0.012, my - px * 0.012, px * 0.024, px * 0.024); }
  for (let i = race.n - 1; i >= 0; i--) {
    if (i === me) continue;
    const q = i * CAR_N, p = paintOf(race, i);
    const [rx, ry] = at(cars[q + C_PX], cars[q + C_PY]); c.beginPath(); c.arc(rx, ry, px * .03, 0, TAU);
    c.fillStyle = `rgb(${p.map((x) => round(sqrt(x) * 255)).join()})`; c.fill();
    c.lineWidth = px * .012; c.strokeStyle = '#fff'; c.stroke();
  }
  // Keep the entire number visible at the edge, including on the smaller touch map.
  const scale = px / width, radius = clamp(px * .076, 9 * scale, 18 * scale), pad = radius + 2 * scale;
  const [ox, oy] = at(cars[o + C_PX], cars[o + C_PY]), x = clamp(ox, pad, px - pad), y = clamp(oy, pad, px - pad);
  c.beginPath(); c.arc(x, y, radius, 0, TAU);
  c.fillStyle = '#ffda46'; c.fill();
  c.strokeStyle = '#171322'; c.lineWidth = 2 * scale; c.stroke();
  c.fillStyle = '#171322'; c.font = `900 ${round(radius * 1.48)}px Rubik, sans-serif`;
  c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  c.fillText(String(race.place[me] + 1), x, y + radius * .53, radius * 1.52);
}
// statistics line: frame rate, worst and late frames, GPU time, render size
let statN = 0, statT = 0, statMax = 0, statMin = 1e9, statPer = 1e9, statLate = 0, statTot = 0;
function statFrame(ms) {
  statN++; statT += ms; if (ms > statMax) statMax = ms; if (ms < statMin) statMin = ms; if (ms > max(fpsCap ? 1000 / fpsCap : 0, hzMs || statPer) * 1.5) { statLate++; statTot++; }
  if (statT < 500) return;
  $('hq').textContent = `${round(statN * 1000 / statT)} fps  ·  worst frame ${statMax.toFixed(1)} ms  ·  late frames ${statLate} (total ${statTot})  ·  GPU ${hasTS ? gpuMs.toFixed(2) + ' ms' : 'n/a'}  ·  ${W}x${Hh} (${round(UP * 100)}%)`;
  statPer = statMin; statN = statT = statMax = statLate = 0; statMin = 1e9;
}
KEY_ONCE.KeyH = () => { statOn = !statOn; statN = statT = statMax = statLate = statTot = 0; statMin = statPer = 1e9; $('hq').textContent = ''; };
// result table
// lap panel portrait
// Six columns and three rows of square portraits.
const portraitPosition = (cell) => {
  return `${cell % 6 * 20}% ${floor(cell / 6) * 50}%`;
};
const facePosition = (k) => portraitPosition(DRIVERS[k].face);
const faceAt = (el, k) => { el.style.backgroundPosition = facePosition(k); };
let hudPod = '';
function hudResult(race, me, reveals = []) {
  const C = race.cars, o = me * CAR_N, rows = [['Time', C[o + C_FIN] >= 0 ? fmtTime(C[o + C_FIN] - RACE_COUNT) : '–'], ['Best lap', C[o + C_BEST] ? fmtTime(C[o + C_BEST]) : '–'], ['Laps', '' + race.laps]];
  $('fh').innerHTML = (C[o + C_FIN] >= 0 ? 'Finished' : 'Did not finish') + (race.n > 1 ? '<span>#' + (race.place[me] + 1) + ' / ' + race.n + '</span>' : '');
  $('fs').innerHTML = race.names ? riderResult() : '';
  $('ft').innerHTML = rows.map(([a, b]) => `<div><small>${a}</small>${b}</div>`).join('');
  const pod = race.n < 2 ? '' : Array.from({ length: min(3, race.n) }, (_, place) => {
    const i = race.place.indexOf(place), q = i * CAR_N, d = race.desc[i], finish = C[q + C_FIN];
    const time = finish >= 0 ? fmtTime(finish - RACE_COUNT) : max(1, C[q + C_LAPS]) + '/' + race.laps;
    return `<article style="animation-delay:${reveals[place] ?? .08 + place * 1.4}s">
      <strong>${place + 1}</strong><i style="background-position:${facePosition(d.driver)}"></i>
      <div><header>${race.names && race.names[i] || DRIVERS[d.driver].name}${i === me ? '<em>YOU</em>' : ''}</header>
      <section><span><small>${finish >= 0 ? 'Time' : 'Lap'}</small>${time}</span>
      <span><small>Best lap</small>${C[q + C_BEST] ? fmtTime(C[q + C_BEST]) : '–'}</span>
      <span><small>KOs</small>${race.knockouts[i]}</span></section></div></article>`;
  }).join('');
  if (pod !== hudPod) $('podium').innerHTML = hudPod = pod; // skip redrawing the same podium
}
