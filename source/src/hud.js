// Race HUD (DOM): lap, times, speed, gear, map, countdown, result
// Display speed only.
const shownKmh = (v) => round(v * 3.6 * 0.6);
const hudSet = (() => { const last = {}; return (id, t) => { if (last[id] !== t) { last[id] = t; $(id).textContent = t; } }; })();
// charge marks, spent ones dim
const hudPips = (() => { const last = {}; return (id, n, of) => { const k = n + '/' + of; if (last[id] !== k) { last[id] = k; let h = ''; for (let i = 0; i < max(n, of); i++) h += i < n ? '<em class=on></em>' : '<em></em>'; $(id).innerHTML = h; $(id).parentElement.style.display = of ? '' : 'none'; } }; })();
const fmtTime = (ticks) => { const s = ticks / SIM_HZ, m = floor(s / 60); return m + ':' + (s - m * 60).toFixed(2).padStart(5, '0'); };
let hudMapTr = null, hudMapF = null, hudMapZ = 1, hudMapA = null, hudMapT = 0, hudCount = -1;
const mapOptions = {
  corner: ['Bottom left', 'Bottom right', 'Top left', 'Top right'],
  view: ['Full track', 'Navigator 3D'],
  rotate: ['Fixed', 'Follow track'],
  style: ['Classic', 'Neon', 'Guide'],
  marker: ['Circle', 'Cursor']
};
const mapPrefs = {};
for (const key of Object.keys(mapOptions)) {
  const saved = +kept('scrapMap.' + key, -1);
  if (mapOptions[key][saved]) mapPrefs[key] = saved;
}
const mapCorners = ['bl','br','tl','tr'];
const mapSliders = { size: ['Size',70,150,100], transparency: ['Transparency',0,100,0] };
for (const [key, [,lo,hi,initial]] of Object.entries(mapSliders)) {
  const saved = +kept('scrapMap.' + key, initial);
  mapPrefs[key] = saved >= lo && saved <= hi && saved % 5 === 0 ? saved : initial;
}
function mapAppearance() {
  body.style.setProperty('--map-scale', mapPrefs.size / 100);
  body.style.setProperty('--map-opacity', 1 - mapPrefs.transparency / 100);
}
mapAppearance();
const mapCorner = () => mapPrefs.corner ?? (touchOn ? 2 : 0);
const mapRotates = () => mapPrefs.rotate !== 0;
const mapHorizon = () => mapRotates() ? .26 : .05;
const mapPosition = () => {
  $('h').dataset.map = mapCorners[mapPrefs.corner] ?? 'auto';
  $('hm').style.setProperty('--map-lift', mapPrefs.view ? -100 * mapHorizon() + '%' : '0%');
};
mapPosition();
// circuit outline fitted to px square: path, scale, offset
function mapFit(tr, px) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i < tr.n; i++) { x0 = min(x0, tr.px[i]); x1 = max(x1, tr.px[i]); y0 = min(y0, tr.py[i]); y1 = max(y1, tr.py[i]); }
  const k = px * 0.82 / max(x1 - x0, y1 - y0), x = px / 2 - (x0 + x1) / 2 * k, y = px / 2 + (y0 + y1) / 2 * k, path = new Path2D();
  for (let i = 0; i <= tr.n; i++) { const q = i % tr.n; path[i ? 'lineTo' : 'moveTo'](x + tr.px[q] * k, y - tr.py[q] * k); }
  return { k, x, y, path };
}
function mapZoom(tr, f, px, width) {
  // Reserve space for the marker before projecting the road, including at the tip of a hairpin.
  const radius = clamp(width * .076, 9, 18);
  const room = .5 - ((mapPrefs.marker === 1 ? 1.65 : 1) * radius + 2) / width;
  if (!mapRotates()) return min(1, room / .41);
  let z = 1;
  for (let i = 0; i < tr.n; i++) z = min(z, px * min(.43, room) / hypot(f.x + tr.px[i] * f.k - px / 2, f.y - tr.py[i] * f.k - px / 2));
  return z;
}
// road and start line
function mapRoad(c, tr, f, px, style = 0) {
  c.clearRect(0, 0, px, px); c.lineJoin = 'round';
  const line = (color, w) => { c.strokeStyle = color; c.lineWidth = px * w; c.stroke(f.path); };
  if (style === 1) {
    line('#10102a', .081); line('#55f5ff', .057); line('#20346d', .028);
  } else if (style === 2) {
    line('#0a1225', .087); line('#baf7cd', .065); line('#104844', .049);
    // Sample by lap distance, independent of tile density and map orientation.
    if (!f.arrows) {
      const arrows = f.arrows = new Path2D(), count = max(6, round(tr.len * f.k / (px * .17)));
      for (let a = 0, i = 0; a < count; a++) {
        const s = (a + .5) * tr.len / count;
        while (i + 1 < tr.n && tr.sd[i + 1] <= s) i++;
        const dx = tr.dx[i], dy = -tr.dy[i], d = (s - tr.sd[i]) * f.k;
        const x = f.x + tr.px[i] * f.k + dx * d, y = f.y - tr.py[i] * f.k + dy * d, r = px * .025;
        arrows.moveTo(x - (dx + dy) * r, y + (dx - dy) * r);
        arrows.lineTo(x + dx * r, y + dy * r);
        arrows.lineTo(x - (dx - dy) * r, y - (dx + dy) * r);
      }
    }
    c.strokeStyle = '#102623'; c.lineWidth = px * .035; c.stroke(f.arrows);
    c.strokeStyle = '#a4ff75'; c.lineWidth = px * .018; c.stroke(f.arrows);
  } else {
    line('#1a0f0c', .075); line('#ffe2c2', .04);
  }
  c.save(); c.translate(f.x + tr.px[0] * f.k, f.y - tr.py[0] * f.k); c.rotate(-atan2(tr.dy[0], tr.dx[0])); c.fillStyle = '#ff7b2e'; c.fillRect(-px * 0.012, -px * 0.05, px * 0.024, px * 0.1); c.restore();
}
const navTilt = .46;
function mapPlayer(c, px, scale, ox, oy, angle, place) {
  const cursor = mapPrefs.marker === 1;
  const r = clamp(px * .076, 9 * scale, 18 * scale) * (cursor && mapPrefs.view ? 1.15 : 1);
  const pad = (cursor ? 1.65 : 1) * r + 2 * scale;
  const padY = mapPrefs.view ? pad * 1.25 * navTilt : pad;
  const x = clamp(ox, pad, px - pad), y = clamp(oy, padY, px - padY);
  c.save(); c.translate(x,y); c.beginPath();
  // Tilt the marker in the road plane before applying the car heading.
  if (mapPrefs.view) c.scale(1.25, 1.25 * navTilt);
  if (cursor) {
    c.save(); c.rotate(angle);
    c.moveTo(1.65*r,0); c.lineTo(-1.1*r,1.18*r); c.lineTo(-.72*r,0); c.lineTo(-1.1*r,-1.18*r);
    c.closePath(); c.restore();
  } else c.arc(0,0,r,0,TAU);
  c.fillStyle = '#ffda46'; c.fill();
  c.strokeStyle = '#171322'; c.lineWidth = 2 * scale; c.lineJoin = 'round'; c.stroke();
  // Keep the tilted place digit narrow enough to read on the small map.
  if (mapPrefs.view) c.scale(.72, 1.12);
  const size = cursor ? 1.13 : 1.48;
  c.fillStyle = '#171322'; c.font = `900 ${round(r * size)}px Rubik, sans-serif`;
  c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  c.fillText(String(place), 0, r * size * .36, r * size);
  c.restore();
}
// Tilt the local road plane in perspective. Clamp the denominator behind the
// near edge so distant cars behind the player cannot wrap over the horizon.
function mapNavigator(c, tr, px, wx, wy, angle, tile) {
  // Lower the player and the road together, keeping the far end at the same horizon.
  const ca = cos(angle), sa = sin(angle);
  const base = mapRotates() ? min(.89, 1 - (mapPrefs.marker ? 12 : 10) / c.canvas.clientWidth) : .68;
  const project = (x,y) => {
    const dx = x-wx, dy = y-wy, across = ca*dx + sa*dy, ahead = ca*dy - sa*dx;
    const k = px / max(45, 98 + .52*ahead);
    return [px*.5 + across*k, px*base - navTilt*ahead*k];
  };
  c.resetTransform(); c.clearRect(0,0,px,px);
  const style = mapPrefs.style, rim = new Path2D(), road = new Path2D(), centre = new Path2D();
  const guide = new Path2D(), finish = new Path2D(), nearby = new Path2D();
  const origin = tile >= 0 ? trackDist(tr,tile,wx,wy) : 0;
  const point = (i,w,d=0) => project(tr.px[i]-tr.my[i]*w+tr.mx[i]*d, tr.py[i]+tr.mx[i]*w+tr.my[i]*d);
  // Shared cross sections keep the ribbon continuous through changes in width.
  const strip = (path,i,j,a,b) => {
    path.moveTo(...point(i,a)); path.lineTo(...point(i,-a));
    path.lineTo(...point(j,-b)); path.lineTo(...point(j,b)); path.closePath();
  };
  for (let i=0; i<tr.n; i++) {
    const dx=tr.px[i]-wx, dy=tr.py[i]-wy, ahead=ca*dy-sa*dx;
    if (ahead < -85 || ahead > 500 || abs(ca*dx+sa*dy) > 85+.4*ahead) continue;
    const j=(i+1)%tr.n, a=clamp(tr.w[i],7,12), b=clamp(tr.w[j],7,12);
    // Keep a crossing or a return leg visible beneath the current route.
    const along = (tr.sd[i] - origin + tr.len) % tr.len;
    if (style !== 2 && tile >= 0 && along > 380 && along < tr.len-125) {
      strip(nearby,i,j,a,b);
      continue;
    }
    strip(rim,i,j,a+2,b+2);
    strip(road,i,j,a,b);
    if (style === 1) strip(centre,i,j,a*.67,b*.67);
    if (i===0) strip(finish,i,j,a+3,b+3);
    const mark = (floor(tr.sd[i]/24)+1)*24 - tr.sd[i];
    if (style === 2 && mark <= tr.dl[i]) {
      // Project the whole chevron, including its thickness, into the road plane.
      guide.moveTo(...point(i,5,mark-5)); guide.lineTo(...point(i,0,mark+1)); guide.lineTo(...point(i,-5,mark-5));
      guide.lineTo(...point(i,-5,mark-1)); guide.lineTo(...point(i,0,mark+5)); guide.lineTo(...point(i,5,mark-1));
      guide.closePath();
    }
  }
  c.fillStyle='#8996ae99'; c.fill(nearby);
  c.fillStyle='#101324'; c.fill(rim);
  c.fillStyle=style===2 ? '#104844' : style===1 ? '#55f5ff' : '#ffe2c2'; c.fill(road);
  if (style===1) { c.fillStyle='#20346d'; c.fill(centre); }
  if (style===2) { c.fillStyle='#a4ff75'; c.fill(guide); }
  c.fillStyle='#ff7b2e'; c.fill(finish);
  return project;
}
function mapFade(c,px) {
  c.save(); c.globalCompositeOperation='destination-in';
  for (const vertical of [true,false]) {
    const fade=c.createLinearGradient(0,0,vertical ? 0 : px,vertical ? px : 0);
    // Hide the far clipping plane above the last visible stretch.
    const horizon = vertical ? mapHorizon() : 0;
    fade.addColorStop(horizon,'transparent'); fade.addColorStop(horizon + (vertical ? .1 : .09),'black');
    fade.addColorStop(.91,'black'); fade.addColorStop(1,'transparent');
    c.fillStyle=fade; c.fillRect(0,0,px,px);
  }
  c.restore();
}
// Fills out with the armour bars of the other cars as screen quads at the depth of each car.
function hudBars(race, cars, out) {
  const cv = $('c'), rem = parseFloat(getComputedStyle(document.documentElement).fontSize), q = me * CAR_N, above = 1.6 * (cam.ez - cam.tz) / hypot(cam.ex - cam.tx, cam.ey - cam.ty, cam.ez - cam.tz) / tan(cam.fov / 2);
  const hw = 1.7 * rem + 1, hh = .17 * rem + 1; let n = 0;
  for (let i = 0; i < race.n && n < 8; i++) {
    const o = i * CAR_N; if (i === me || (cars[o + C_DEAD] > 0 && cars[o + C_LIFE] <= 0)) continue;
    const x = cars[o + C_PX], y = cars[o + C_PY], z = cars[o + C_PZ] + (CAR_TYPES[race.desc[i].type].id === 'monstertruck' ? 2.6 : 1.9), w = mVP[3] * x + mVP[7] * y + mVP[11] * z + mVP[15];
    const sx = (mVP[0] * x + mVP[4] * y + mVP[8] * z + mVP[12]) / w, sy = (mVP[1] * x + mVP[5] * y + mVP[9] * z + mVP[13] + above) / w;
    const see = w > 1 && abs(sx) < 1.1 && abs(sy) < 1.1 ? clamp((110 - hypot(x - cars[q + C_PX], y - cars[q + C_PY])) / 40, 0, 1) : 0; if (!see) continue;
    out.set([sx, sy + (.15 * rem + hh) * 2 / cv.clientHeight, (mVP[2] * x + mVP[6] * y + mVP[10] * z + mVP[14]) / w, see, hw * 2 / cv.clientWidth, hh * 2 / cv.clientHeight, clamp(cars[o + C_LIFE] / race.life[i], 0, 1), 0, 1 / hw, 1 / hh], n++ * 10);
  }
  return n;
}
// Nicks of the other people over their cars, after the scene is drawn.
function hudNames(race, me, cars) {
  const box = $('hn'), cv = $('c'), over = body.classList.contains('f'), q = me * CAR_N, above = 1.6 * (cam.ez - cam.tz) / hypot(cam.ex - cam.tx, cam.ey - cam.ty, cam.ez - cam.tz) / tan(cam.fov / 2);
  while (box.children.length < race.n) box.appendChild(document.createElement('b'));
  for (let i = 0; i < box.children.length; i++) {
    const e = box.children[i], shown = i < race.n && i !== me && !over, nick = shown && race.names && race.names[i] || '', o = i * CAR_N; let see = 0, sx = 0, sy = 0;
    if (nick && !(cars[o + C_DEAD] > 0 && cars[o + C_LIFE] <= 0)) {
      const x = cars[o + C_PX], y = cars[o + C_PY], z = cars[o + C_PZ] + (CAR_TYPES[race.desc[i].type].id === 'monstertruck' ? 2.6 : 1.9), w = mVP[3] * x + mVP[7] * y + mVP[11] * z + mVP[15];
      sx = (mVP[0] * x + mVP[4] * y + mVP[8] * z + mVP[12]) / w; sy = (mVP[1] * x + mVP[5] * y + mVP[9] * z + mVP[13] + above) / w; // higher on the screen when seen from above
      if (w > 1 && abs(sx) < 1.1 && abs(sy) < 1.1) see = clamp((110 - hypot(x - cars[q + C_PX], y - cars[q + C_PY])) / 40, 0, 1);
    }
    e.style.display = see ? '' : 'none'; if (!see) continue;
    if (e.textContent !== nick) e.textContent = nick;
    e.classList.toggle('life', optFoes);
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
  if (mapPrefs.transparency === 100) return;
  const cv = $('hm'), tr = race.track;
  const width = cv.clientWidth, px = width * min(devicePixelRatio || 1, 2) | 0;
  if (!px) return;
  if (cv.width !== px || hudMapTr !== tr) {
    cv.width = cv.height = px; hudMapTr = tr; hudMapF = mapFit(tr, px); hudMapA = null; hudMapZ = mapZoom(tr, hudMapF, px, width);
  }
  // the map turns to keep the road under the car heading up
  const now = performance.now(), t = cars[o + C_TILE] < 0 ? cars[o + C_HINT] : cars[o + C_TILE]; let yaw = hudMapA ?? 0;
  if (t >= 0) { const j = (t + 1) % tr.n, part = clamp(trackCoord(tr, t, cars[o + C_PX], cars[o + C_PY]), 0, 1); yaw = atan2(mix(tr.dy[t], tr.dy[j], part), mix(tr.dx[t], tr.dx[j], part)); }
  if (hudMapA === null) hudMapA = yaw; else { const turn = yaw - hudMapA; hudMapA += atan2(sin(turn), cos(turn)) * (1 - exp(-min(now - hudMapT, 100) * .0025)); }
  hudMapT = now;
  const angle = mapRotates() ? hudMapA - PI / 2 : 0, zoom = hudMapZ;
  const c = cv.getContext('2d'), hudMapK = hudMapF.k, hudMapX = hudMapF.x, hudMapY = hudMapF.y, half = px / 2, ca = cos(angle) * zoom, sa = sin(angle) * zoom;
  const at = mapPrefs.view ? mapNavigator(c,tr,px,cars[o+C_PX],cars[o+C_PY],angle,t) :
    (wx, wy) => { const dx = hudMapX + wx * hudMapK - half, dy = hudMapY - wy * hudMapK - half; return [half + dx * ca - dy * sa, half + dx * sa + dy * ca]; };
  if (!mapPrefs.view) {
    c.resetTransform(); c.clearRect(0, 0, px, px); c.setTransform(ca, sa, -sa, ca, half - half * ca + half * sa, half - half * sa - half * ca); mapRoad(c, tr, hudMapF, px, mapPrefs.style); c.resetTransform();
  }
  // mines on the road
  c.fillStyle = '#ff3b1f'; for (let m = 0; m < MINE_MAX; m++) if (race.mines[m * MINE_N + M_T] > 0) { const [mx, my] = at(race.mines[m * MINE_N + M_X], race.mines[m * MINE_N + M_X + 1]); c.fillRect(mx - px * 0.012, my - px * 0.012, px * 0.024, px * 0.024); }
  for (let i = race.n - 1; i >= 0; i--) {
    if (i === me) continue;
    const q = i * CAR_N, p = paintOf(race, i);
    const [rx, ry] = at(cars[q + C_PX], cars[q + C_PY]); c.beginPath(); c.arc(rx, ry, px * .03, 0, TAU);
    c.fillStyle = `rgb(${p.map((x) => round(sqrt(x) * 255)).join()})`; c.fill();
    c.lineWidth = px * .012; c.strokeStyle = '#fff'; c.stroke();
  }
  // The cursor follows the car independently of the course, even when facing backwards.
  const qx = cars[o+C_QX], qy = cars[o+C_QY], qz = cars[o+C_QZ], qw = cars[o+C_QW];
  const heading = atan2(2*(qx*qy+qw*qz), 1-2*(qy*qy+qz*qz));
  const [ox,oy] = at(cars[o+C_PX], cars[o+C_PY]);
  if (mapPrefs.view) mapFade(c,px);
  mapPlayer(c, px, px / width, ox, oy, angle - heading, race.place[me] + 1);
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
