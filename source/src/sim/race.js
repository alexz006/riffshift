// Race state and step, SIM_HZ steps a second from held keys. rrr3d World::MainProgress, Player.cpp
const RACE_COUNT = 3 * SIM_HZ;  // countdown, steps
const RACE_RESTORE = 2;         // s before a lost car is reset (Player::cTimeRestoreCar)
const RACE_DEEP = 25;           // m below the track's lowest point where a car is lost
// Mines, MINE_N numbers each in race.mines. rrr3d Proj::MinePrepare, MineContact
const MINE_MAX = 96, MINE_N = 12;
// Shots, SHOT_N numbers each in race.shots. rrr3d Proj::ptRocket
const SHOT_STRAIGHT = 0.4; // s a homing shot flies straight first
const SHOT_MAX = 64, SHOT_N = 16, S_SLOT = 13, S_TARGET = 14, S_HITS = 15, S_KIND = 12, S_X = 0, S_V = 3, S_T = 6, S_OWN = 7, S_HURT = 8, S_H = 9, S_LEFT = 10 /* s left */, S_TURN = 11; // S_T: 0 none, > 0 flying steps, < 0 burst
const SONAR_HZ = 8, SONAR_ROCK = 40;
const SHOT_GONE = 20, SHOT_UP = 0.7, SHOT_GRADE = 0.5 /* own: steepest road a shot follows */, ROCKET_FAST = 1.1 /* own */, LOB_G = 25 /* own: pull on a lobbed shot, m/s2 */;
const M_X = 0, M_NX = 3;        // position, road normal
const M_T = 6;                  // 0 none, > 0 steps lying, < 0 steps since blown
const M_OWN = 7;                // owner car
const M_K = 8;                  // 0 dish, 1 ball, 2 split ball, 3 small, 4 spikes
const M_DX = 9;                 // heading when laid, or a small one's flight direction
const M_H = 11;                 // road tile
const MINE_SPLIT = SIM_HZ;      // steps until a ball splits
const MINE_FLY = 1.5 * SIM_HZ;  // flight steps of a small one
const MINE_SPREAD = 2.6;        // small one's distance from the ball, m
const MINE_R_S = 0.4, MINE_HURT_S = 5; // small one: trigger radius, damage
const MINE_LIFE = 5 * SIM_HZ;   // steps until a ball and its small ones self-detonate
const SPIKE_SPIN = 0.8;         // spikes: spin, doubled at full lock
const SPIKE_TIME = 0.5;         // s of dead steering after spikes
const MINE_ARM = 0.4 * SIM_HZ;  // LockMine(0.4f)
const MINE_R = 0.6;             // trigger distance from the car outline, m
const MINE_SPIN = 3;            // spin (carClutch)
const MINE_GONE = SIM_HZ;       // steps a blown mine stays visible
const MINE_EVERY = 0.3;         // s between mines of one car (rrr3d: 0.2)
// Road items from track.js
const MONEY_PICK = 2000, MONEY_WRECK = 1000, MONEY_LAP = 5000;
function rewardWreck(race, owner, victim, damage) {
  if (owner < 0 || owner >= race.n || owner === victim) return;
  const life = race.cars[victim * CAR_N + C_LIFE];
  if (life > 0 && life <= damage) {
    race.knockouts[owner]++; race.onWreck?.(owner, victim);
    if (race.lapAwards && owner === 0) race.money[0] += MONEY_WRECK;
  }
}
function rewardLaps(race) {
  const C = race.cars;
  if (C[C_LAPS] < 2 || C[C_FIN] >= 0 && C[C_FIN] !== race.tick) return;
  const progress = raceLap(race, 0);
  for (let j = 1; j < race.n; j++) {
    // raceLap has a discontinuity at the first start crossing.
    const gap = progress - raceLap(race, j) - (C[j * CAR_N + C_LAPS] === 0 ? 1 : 0);
    if (gap >= race.lapAwards[j] + 1) {
      race.lapAwards[j]++;
      race.money[0] += MONEY_LAP;
    }
  }
}
const OIL_TURNS = 1, OIL_TIME = 1.2, SLOW_V = 20 / 3.6 /* heap exit speed (Proj::LushaContact) */, PICK_R = 0.8, FIX_PART = 0.4, AMMO_MORE = 2;

// Snow and sand drifts use the item byte as cumulative wear.
const loosePlanet = tr => PLANETS[tr.planet]?.key === 'brine' || PLANETS[tr.planet]?.key === 'ochre' || PLANETS[tr.planet]?.key === 'cinder';
const itemGone = (tr, kind, value) => kind === IT_SLOW && loosePlanet(tr) ? value === 255 : value > 0;
const heapScale = wear => wear === 255 ? 0 : 1 - .7 * wear / 255;

function raceMake(o) {
  const tr = o.track, n = o.cars || 1;
  const race = {
    track: tr, n, laps: o.laps || 3, tick: 0, springBorders: o.springBorders === undefined ? 1 : o.springBorders,
    desc: [], cars: new Float64Array(n * CAR_N), knockouts: new Uint16Array(n), rng: new Int32Array([o.seed | 0]),
    place: new Uint8Array(n), // place, 0 = leader
    mines: new Float64Array(MINE_MAX * MINE_N), shots: new Float64Array(SHOT_MAX * SHOT_N),
    // bot flags, preset ID and per-step torque multipliers
    bot: new Uint8Array(n), auto: new Uint8Array(n) /* human cars the autopilot drives */, level: localLevel(o.level), kTorque: new Float32Array(n).fill(1),
    life: new Float32Array(n), // full armour
    ai: new Float32Array(n * AI_N), // bot driver state (pilot.js)
    items: new Uint16Array(o.items === false ? 0 : tr.items.length / ITEM_N), // 0 lying, 1 taken; destructible heaps 0..255
  };
  if (loosePlanet(tr) && race.items.length) {
    let count = 0;
    for (let k = 0; k < race.items.length; k++) if (tr.items[k * ITEM_N] === IT_SLOW) count++;
    if (count) {
      // Per driver and heap: wear at entry plus one (zero = outside),
      // and the retained speed above SLOW_V for that pass.
      race.heapContacts = new Uint8Array(n * count);
      race.heapExcess = new Float32Array(n * count);
    }
  }
  // Derive rules from the preset, ignore overrides in match settings.
  race.botRules = DIFFICULTY[race.level];
  if (o.money === true) { race.lapAwards = new Uint8Array(race.n); race.money = new Int32Array(race.n); }
  if (o.money === false) for (let k = 0; k < race.items.length; k++) if (tr.items[k * ITEM_N] === IT_MONEY) race.items[k] = 1; // no money outside the campaign
  for (let k = 0; k < race.items.length; k++) if (tr.items[k * ITEM_N] === IT_MINE) {
    const M = race.mines, q = mineSlot(M), T = tr.items, a = k * ITEM_N;
    for (let e = 0; e < 3; e++) { M[q + M_X + e] = T[a + IT_X + e]; M[q + M_NX + e] = T[a + IT_NX + e]; }
    M[q + M_T] = MINE_ARM; M[q + M_OWN] = -1; M[q + M_K] = 0; M[q + M_DX] = 1; M[q + M_DX + 1] = 0; M[q + M_H] = T[a + IT_TILE];
  }
  for (let i = 0; i < n; i++) {
    const car = carDesc(o.desc && o.desc[i]);
    const slots = CAR_TYPES[car.type].slots;
    if (!slots || !Object.hasOwn(EXTRA_MODULES, car.module)) delete car.module;
    if (car.extras) {
      car.extras = car.extras.filter(m => m && Number.isInteger(m.id) && EXTRA_GUNS[m.id] && extraFits(car.type, EXTRA_GUNS[m.id]) && m.n > 0)
        .slice(0, slots - (car.module ? 1 : 0))
        .map(m => ({ id:m.id, n:clamp(m.n | 0, 1, EXTRA_GUNS[m.id].cap) }));
      // Third optional mount: conventional weapons only, other mounts keep the purchase order.
      if (car.extras.length === 3 && EXTRA_GUNS[car.extras[2].id].heavy) {
        const k = car.extras.findIndex(m => !EXTRA_GUNS[m.id].heavy);
        if (k < 0) car.extras.pop();
        else [car.extras[k], car.extras[2]] = [car.extras[2], car.extras[k]];
      }
    }
    race.desc.push(car); race.bot[i] = o.bots && o.bots[i] ? 1 : 0;
    if (race.bot[i]) race.kTorque[i] = race.botRules.baseTorque;
    // grid: rows of two, 8 m apart
    const g = o.grid ? o.grid[i] : i, row = g >> 1, back = 6 + row * 8, t = tr.n - 1 - floor(back / TRACK_DS), c = 1 - (back % TRACK_DS) / TRACK_DS;
    carPlace(race, i, t, c, (g & 1 ? -1 : 1) * tr.hw * 0.4); race.ai[i * AI_N + AI_MINE] = -1;
    const C = race.cars, q = i * CAR_N;
    C[q + C_TILE] = t; C[q + C_LAST] = -1; C[q + C_LASTX] = 0.5; C[q + C_LAPS] = 0; C[q + C_INV0] = -1; C[q + C_INV] = 0; C[q + C_DEAD] = 0; C[q + C_FIN] = -1; C[q + C_LAPT] = 0; C[q + C_BEST] = 0;
    race.life[i] = race.desc[i].life * (race.bot[i] ? 1 : DIFFICULTY[race.level].armour);
    refillExtras(race, i);
    C[q + C_LIFE] = race.life[i]; C[q + C_AMMO] = race.desc[i].mines; C[q + C_NITRO] = race.desc[i].nitro; C[q + C_GUN] = race.desc[i].gun.n; C[q + C_GUNT] = 0; C[q + C_JET] = 0; C[q + C_SHOT] = 0; C[q + C_SPIN] = 0; C[q + C_KNOCK] = 0; for (let w = 0; w < 4; w++) C[q + C_WEAR + w] = 0;
  }
  return race;
}
const raceGo = (r) => r.tick >= RACE_COUNT;        // countdown over
const raceDone = (r, ci) => r.cars[ci * CAR_N + C_FIN] >= 0;
// Race random in [0, 1).
function raceRnd(race) { let s = race.rng[0] | 0; if (!s) s = 0x9e3779b9 | 0; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; race.rng[0] = s; return (s >>> 0) / 4294967296; }
// ---- car vs car: compound footprints, push apart and exchange one impulse
// Hit speed and damage. rrr3d GameCar::OnContact (touchCarDamage)
const CARS_HARD = 4.6, CARS_HURT = 5;
const WRECK_R = 8, WRECK_PUSH = 10; // wreck blast: radius m, push m/s
// rrr3d carMaterial: restitution 0, friction 0.08
const CARS_BOUNCE = 0, CARS_LEVER = 0.5, CARS_MU = 0.08, CARS_DENT = 0.012;
// Car contacts only: convex sections overlapping behind the bodywork.
// Pairs are x, half-width in metres at the rendered scale, from tail to nose.
const carSections = {
  marauder: [
    [-2.10,.54, -1.65,1.08, -.92,1.08, -.22,.58],
    [-1,.70, 1,.70],
    [.24,.57, .80,1.09, 1.59,1.09, 2.01,.63]
  ],
  dirtdevil: [
    [-1.97,.60, -1.5,1.10, -.77,1.10, -.2,.64],
    [-1,.73, 1,.73],
    [.2,.64, .77,1.10, 1.5,1.10, 2.09,.61]
  ],
  airblade: [
    [-1.96,.97, -1.25,1.05, -.38,.95, .44,.53],
    [-.4,.60, 1.52,.60],
    [.42,.48, .85,.97, 1.58,.97, 2.15,.42]
  ],
  guseniza: [
    [-2.12,.53, -1.62,1.33, 1.55,1.33, 2.12,.42]
  ],
  podushka: [
    [-1.99,.53, -1.76,.88, -1.03,1.06, .87,1.06, 1.54,.88, 1.90,.47]
  ],
  manticora: [
    [-2.10,.73, -1.60,1.18, -.95,1.18, -.09,.92],
    [-1,1.01, 1,1.01],
    [.14,.94, .94,1.14, 1.58,1.14, 2.22,.93]
  ],
  monstertruck: [
    [-1.93,.75, -1.65,1.28, -.66,1.28, -.24,.71],
    [-1,.87, 1,.87],
    [.24,.71, .66,1.28, 1.69,1.28, 2.02,.68]
  ],
  devildriver: [
    [-2.05,.57, -1.65,1.19, -1.35,1.34, -.83,1.25, -.15,.80],
    [-1,.87, 1,.87],
    [.13,.79, .84,1.08, 1.62,1.08, 2.05,.91]
  ],
  mustang: [
    [-2.04,.78, -1.65,.96, -.95,.99, -.23,.90],
    [-1,.93, 1,.93],
    [.22,.88, 1.12,.99, 1.74,.99, 2.225,.82, 2.26,.40]
  ],
  xCar: [
    [-2.12,.80, -1.88,1.03, -1.23,1.055, -.78,1.055, -.24,.82],
    [-1,.89, 1,.89],
    [.18,.82, .78,1.055, 1.57,1.055, 2.03,.96, 2.14,.55]
  ]
};
function contactPolygon(section) {
  const points = [];
  for (let i = 0; i < section.length; i += 2) points.push([section[i], -section[i+1]]);
  for (let i = section.length-2; i >= 0; i -= 2) points.push([section[i], section[i+1]]);
  return points.map(([x,y], i) => {
    const next = points[(i+1) % points.length], dx = next[0]-x, dy = next[1]-y, len = hypot(dx,dy);
    return { x, y, nx: dy/len, ny: -dx/len, len };
  });
}
const carHulls = CAR_TYPES.map(({ id }) => carSections[id].map(contactPolygon));
// Build the convex envelope of all sections once for deep overlaps.
const carEnvelopes = carHulls.map(parts => {
  const top = [];
  for (const p of parts.flat().filter(p => p.y > 0).sort((a,b) => a.x-b.x || b.y-a.y)) {
    if (top.length && p.x === top[top.length-1].x) continue;
    while (top.length >= 2) {
      const a = top[top.length-2], b = top[top.length-1];
      if ((b.x-a.x)*(p.y-a.y) < (b.y-a.y)*(p.x-a.x)) break;
      top.pop();
    }
    top.push(p);
  }
  return contactPolygon(top.flatMap(p => [p.x,p.y]));
});

// Rotate about the car centre once for all neighbours.
function contactParts(C, o, type) {
  const x = C[o+C_QX], y = C[o+C_QY], z = C[o+C_QZ], w = C[o+C_QW];
  const fx = 1 - 2*(y*y + z*z), fy = 2*(x*y + w*z), l = hypot(fx,fy);
  const c = l ? fx/l : 1, s = l ? fy/l : 0;
  return { c, s, type, parts: carHulls[type].map(part => rotateContactPart(part, c, s)) };
}
function rotateContactPart(part, c, s) {
  return part.map(p => ({
    x: c*p.x - s*p.y, y: s*p.x + c*p.y,
    nx: c*p.nx - s*p.ny, ny: s*p.nx + c*p.ny, len: p.len
  }));
}

// Signed separation on the best separating axis of two convex sections.
// The contact is halfway along the shared span of the supporting edges.
function partGap(A, B, dx, dy, hit, singleAxis = false) {
  let gap = -Infinity, face, other, side, tie;
  for (let k = 0; k < 2; k++) {
    const P = k ? B : A, Q = k ? A : B, sg = k ? -1 : 1;
    for (let i = 0; i < P.length; i++) {
      const p = P[i], nx = p.nx, ny = p.ny;
      let lo = Infinity;
      for (let j = 0; j < Q.length; j++) lo = min(lo, nx*Q[j].x + ny*Q[j].y);
      const d = lo + nx*(sg*dx-p.x) + ny*(sg*dy-p.y);
      if (hit && d >= -1e-9) return d;
      // For a deep overlap keep one full axis, ties broken by
      // angle to the line of centres.
      if (d > gap + 1e-9 || (singleAxis && d >= gap - 1e-9 &&
          sg*(nx*dy-ny*dx) > side*(face.nx*dy-face.ny*dx) + 1e-9)) {
        gap = d; face = p; other = Q; side = sg; tie = null;
      }
      else if (hit && !singleAxis && d >= gap - 1e-9 && abs(nx*face.nx + ny*face.ny) < .999999) {
        tie = { face: p, other: Q, side: sg };
      }
    }
  }
  if (hit) {
    contactFace(face, other, side, dx, dy, gap, hit);
    if (tie) {
      // Tie break for exactly symmetric corners.
      contactFace(tie.face, tie.other, tie.side, dx, dy, gap, tie);
      const x = hit.nx + tie.nx, y = hit.ny + tie.ny, len = hypot(x,y);
      hit.nx = x/len; hit.ny = y/len;
      hit.x = (hit.x + tie.x)*.5; hit.y = (hit.y + tie.y)*.5;
    }
  }
  return gap;
}

function contactFace({ x, y, nx, ny, len }, other, side, dx, dy, gap, hit) {
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < other.length; j++) {
    const u = other[j].x + side*dx - x, v = other[j].y + side*dy - y;
    if (nx*u + ny*v > gap + 1e-7) continue;
    const t = clamp(nx*v - ny*u, 0, len);
    lo = min(lo,t); hi = max(hi,t);
  }
  const t = (lo+hi)*.5;
  hit.nx = side*nx; hit.ny = side*ny;
  hit.x = x - ny*t + nx*gap*.5 + (side < 0 ? dx : 0);
  hit.y = y + nx*t + ny*gap*.5 + (side < 0 ? dy : 0);
}

// Resolve neighbouring sections together: the first contact drives
// impulse, damage and sound, later passes remove residual overlap.
function carContact(A, B, dx, dy) {
  const hit = {};
  let contact = null, sx = 0, sy = 0;
  for (let pass = 0; pass < 8; pass++) {
    let depth = 1e-9, nx = 0, ny = 0, x = 0, y = 0, count = 0;
    for (const p of A.parts) for (const q of B.parts) {
      const d = -partGap(p, q, dx+sx, dy+sy, hit);
      if (d <= 1e-9) continue;
      if (d > depth + 1e-8 || !count) {
        depth = d; nx = hit.nx; ny = hit.ny; x = hit.x; y = hit.y; count = 1;
      } else if (abs(d-depth) <= 1e-8 && nx*hit.nx + ny*hit.ny >= 0) {
        // Balance the normals and lever arms of a centred push on both arches.
        nx += hit.nx; ny += hit.ny; x += hit.x; y += hit.y; count++;
      }
    }
    if (!count) break;
    if (count > 1) { const len = hypot(nx,ny); nx /= len; ny /= len; }
    if (!contact) contact = { nx, ny, x: x/count, y: y/count };
    sx += nx*depth; sy += ny*depth;
    // Opposite pushes at great depth: restart from the original poses.
    if (sx*sx + sy*sy > 1 || (pass === 7 && depth > .0001)) {
      const a = rotateContactPart(carEnvelopes[A.type], A.c, A.s);
      const b = rotateContactPart(carEnvelopes[B.type], B.c, B.s);
      const move = -partGap(a, b, dx, dy, hit, true);
      hit.sx = hit.nx*move; hit.sy = hit.ny*move;
      return hit;
    }
  }
  if (contact) { contact.sx = sx; contact.sy = sy; }
  return contact;
}

function carsHit(race) {
  const C = race.cars, n = race.n, shapes = [];
  for (let a = 0; a < n; a++) { const oa = a * CAR_N; if (C[oa + C_DEAD] > 0) continue;
    for (let b = a + 1; b < n; b++) { const ob = b * CAR_N; if (C[ob + C_DEAD] > 0) continue;
      const ex = C[ob + C_PX] - C[oa + C_PX], ey = C[ob + C_PY] - C[oa + C_PY]; if (ex * ex + ey * ey > 40 || abs(C[ob + C_PZ] - C[oa + C_PZ]) > 1.2) continue;
      const da = race.desc[a], db = race.desc[b];
      const A = shapes[a] ??= contactParts(C, oa, da.type), B = shapes[b] ??= contactParts(C, ob, db.type);
      const hit = carContact(A, B, ex, ey);
      if (!hit) continue;
      const { nx, ny, sx, sy } = hit, px = C[oa+C_PX] + hit.x, py = C[oa+C_PY] + hit.y;
      const ima = 1 / da.mass, imb = 1 / db.mass, ka = imb / (ima + imb);
      C[oa + C_PX] -= sx * (1 - ka); C[oa + C_PY] -= sy * (1 - ka); C[ob + C_PX] += sx * ka; C[ob + C_PY] += sy * ka;
      const rax = (px - C[oa + C_PX]) * CARS_LEVER, ray = (py - C[oa + C_PY]) * CARS_LEVER, rbx = (px - C[ob + C_PX]) * CARS_LEVER, rby = (py - C[ob + C_PY]) * CARS_LEVER;
      const vx = (C[ob + C_VX] - C[ob + C_WZ] * rby) - (C[oa + C_VX] - C[oa + C_WZ] * ray), vy = (C[ob + C_VY] + C[ob + C_WZ] * rbx) - (C[oa + C_VY] + C[oa + C_WZ] * rax), vn = vx * nx + vy * ny;
      if (vn >= 0) continue;
      const ca = rax * ny - ray * nx, cb = rbx * ny - rby * nx, J = -(1 + CARS_BOUNCE) * vn / (ima + imb + da.ii[2] * ca * ca + db.ii[2] * cb * cb);
      // friction impulse
      const tx = -ny, ty = nx, vt = vx * tx + vy * ty, ta = rax * ty - ray * tx, tb = rbx * ty - rby * tx, Jt = -clamp(vt / (ima + imb + da.ii[2] * ta * ta + db.ii[2] * tb * tb), -CARS_MU * J, CARS_MU * J);
      if (-vn > CARS_HARD) { const ea = da.mass * (C[oa + C_VX] ** 2 + C[oa + C_VY] ** 2), eb = db.mass * (C[ob + C_VX] ** 2 + C[ob + C_VY] ** 2), o = ea > eb ? ob : oa; rewardWreck(race, o === ob ? a : b, o === ob ? b : a, CARS_HURT); C[o + C_LIFE] = max(0, C[o + C_LIFE] - CARS_HURT); C[o + C_KNOCK] += CARS_HURT; race.onCue?.('ouch', o / CAR_N); }
      const jx = nx * J + tx * Jt, jy = ny * J + ty * Jt;
      C[oa + C_VX] -= jx * ima; C[oa + C_VY] -= jy * ima; C[oa + C_WZ] -= (rax * jy - ray * jx) * da.ii[2];
      C[ob + C_VX] += jx * imb; C[ob + C_VY] += jy * imb; C[ob + C_WZ] += (rbx * jy - rby * jx) * db.ii[2];
      for (let k = 0; k < 2; k++) { const o = k ? ob : oa, sg = k ? -1 : 1, axes = k ? B : A;
        const nf = (axes.c * nx + axes.s * ny) * sg, nl = (axes.c * ny - axes.s * nx) * sg;
        const zone = C_WEAR + (abs(nf) > abs(nl) ? (nf > 0 ? 0 : 1) : (nl > 0 ? 2 : 3));
        C[o + C_HIT] = max(C[o + C_HIT], -vn); C[o + C_FLAGS] |= 4; if (-vn > 3) C[o + zone] = min(1, C[o + zone] + -vn * CARS_DENT); }
    } }
}
// ---- guns
// workshop.xml: stable save IDs, charge price/cap, shotDelay and projList.
const EXTRA_GUNS = [
  { name:'Pulser', cost:12000, open:0, cap:7, hurt:11, every:.1, speed:40, life:300/40, hue:1 },
  { name:'Rocket', cost:14000, open:0, cap:7, hurt:13, every:.1, speed:40, life:300/40, look:1 },
  { name:'Flamer', cost:18000, open:1, cap:4, hurt:18, every:1.5, speed:0, life:1.6, reach:12, width:.75, hue:3 },
  { name:'Torpedo', cost:25000, open:1, cap:2, hurt:40, every:.2, speed:30, min:20, life:300/30, turn:PI, look:1 },
  { name:'Turret', cost:16000, open:2, cap:7, hurt:15, every:.1, speed:45, life:300/45, hue:3 },
  { name:'Crusher', cost:26000, open:2, cap:5, hurt:55, every:4, speed:0, life:4, reach:3, width:.25, hue:2 },
  { name:'Mortar', cost:20000, charge:21000, open:3, cap:3, hurt:24, every:.1, speed:40, life:500/40, lob:6, look:2 },
  { name:'Phase lance', cost:22000, open:3, cap:7, hurt:8, every:.1, speed:30, life:100/30, chain:true, hue:2 },
  { name:'Hyper Blaster', cost:18000, open:4, cap:7, hurt:20, every:.1, speed:40, life:300/40, heavy:true, halfLength:1.5 },
  { name:'Resonator', cost:18000, open:4, cap:7, hurt:20, every:.2, speed:40, life:300/40, heavy:true, halfLength:1, spin:32 }
];
const extraFits = (type,g) => !g.heavy || ['guseniza','podushka','xCar','monstertruck','devildriver'].includes(CAR_TYPES[type].id);
const EXTRA_MODULES = {
  reflector: { name:'Reflector', cost:30000, open:2, reduction:.25 },
  droid: { name:'Droid', cost:35000, open:4, repair:5 }
};
// A passive takes the last mount.
const C_REPAIR = C_EXTRA + 5;
function repairStep(r, i, go) {
  const C = r.cars, o = i*CAR_N, t = o+C_REPAIR, hp = o+C_LIFE;
  if (!go || C[o+C_DEAD] || C[o+C_FIN] >= 0 || C[hp] <= 0 || C[hp] >= r.life[i]) { C[t] = 0; return; }
  C[t] = C[t] % SIM_HZ + 1;
  if (C[t] === SIM_HZ) C[hp] = min(r.life[i], C[hp] + EXTRA_MODULES.droid.repair);
}
// Impacts with cars and walls bypass the reflector.
function equipmentHit(r, owner, victim, damage) {
  const C = r.cars, o = victim*CAR_N;
  if (r.desc[victim].module === 'reflector') damage *= 1 - EXTRA_MODULES.reflector.reduction;
  rewardWreck(r, owner, victim, damage);
  C[o+C_LIFE] = max(0, C[o+C_LIFE] - damage);
  C[o+C_KNOCK] += damage;
}
const EXTRA_MOUNTS = [[[1.9, .65, .32]], [[1.9, -.65, .32]], [[2.18, 0, .8]]];
function refillExtras(race, i) {
  const extras = race.desc[i].extras;
  if (extras) extras.forEach((mount, slot) => { race.cars[i * CAR_N + C_EXTRA + slot * 2] = mount.n; });
}

// Select targets at launch, a phase pulse can take two more distinct cars.
function extraTarget(r, q, forward) {
  const S = r.shots, C = r.cars;
  let best = 150 ** 2, target = -1;
  for (let j = 0; j < r.n; j++) {
    const o = j * CAR_N;
    if (j === S[q + S_OWN] || (S[q + S_HITS] & (1 << j)) || C[o + C_DEAD] || C[o + C_LIFE] <= 0 || C[o + C_FIN] >= 0) continue;
    const x = C[o + C_PX] - S[q], y = C[o + C_PY] - S[q + 1], dist = x*x + y*y;
    if (dist >= best || abs(C[o + C_PZ] - S[q + 2]) > 3) continue;
    if (forward && x * S[q + S_V] + y * S[q + S_V + 1] <= 0) continue;
    best = dist; target = j;
  }
  S[q + S_TARGET] = target;
}
function extraGuide(r, q, g) {
  const S = r.shots, C = r.cars, j = S[q + S_TARGET], o = j * CAR_N;
  if (j < 0 || C[o + C_DEAD] || C[o + C_FIN] >= 0) { extraTarget(r, q, false); return; }
  const x = C[o + C_PX] - S[q], y = C[o + C_PY] - S[q + 1], vx = S[q + S_V], vy = S[q + S_V + 1];
  const a = atan2(vx*y - vy*x, vx*x + vy*y) * (g.chain ? 1 : g.turn * SIM_DT);
  S[q + S_V] = vx*cos(a) - vy*sin(a);
  S[q + S_V + 1] = vx*sin(a) + vy*cos(a);
  // Close on the target's body.
  const distance = hypot(x,y);
  if (distance < 12) {
    const dz = C[o + C_PZ] + .55 - S[q + 2];
    S[q + S_V + 2] = clamp(dz * hypot(vx,vy) / max(distance,1), -12, 12);
    return true;
  }
}

// Flamer and Crusher stay attached to the owner's car and deal damage per second.
function contactStep(r, q, g) {
  const S = r.shots, C = r.cars, i = S[q + S_OWN], o = i * CAR_N;
  if (C[o + C_DEAD] || C[o + C_FIN] >= 0) return false;
  cbBasis(C, o);
  const at = EXTRA_MOUNTS[S[q + S_SLOT] - 1][0];
  S[q] = C[o + C_PX] + cb00 * at[0] + cb01 * at[1];
  S[q + 1] = C[o + C_PY] + cb10 * at[0] + cb11 * at[1];
  S[q + 2] = C[o + C_PZ] + cb20 * at[0] + cb21 * at[1] + .25;
  S[q + S_V] = cb00 * g.reach; S[q + S_V + 1] = cb10 * g.reach; S[q + S_V + 2] = cb20 * g.reach;
  for (let j = 0; j < r.n; j++) {
    const b = j * CAR_N;
    if (j === i || C[b + C_DEAD] || C[b + C_LIFE] <= 0 || C[b + C_FIN] >= 0) continue;
    const x = C[b + C_PX] - S[q], y = C[b + C_PY] - S[q + 1], z = C[b + C_PZ] - S[q + 2];
    const along = x*cb00 + y*cb10 + z*cb20;
    if (along < 0 || along > g.reach + r.desc[j].hx || abs(x*cb01 + y*cb11 + z*cb21) > g.width + r.desc[j].hy || abs(x*cb02 + y*cb12 + z*cb22) > 1.3) continue;
    equipmentHit(r, i, j, g.hurt * SIM_DT);
  }
  return true;
}
function shotFire(race, ci, slot = -1, cue = true) {
  const C = race.cars, o = ci * CAR_N, d = race.desc[ci], S = race.shots;
  const g = slot < 0 ? d.gun : EXTRA_GUNS[d.extras[slot].id], mounts = slot < 0 ? g.at : EXTRA_MOUNTS[slot];
  const ammo = o + (slot < 0 ? C_GUN : C_EXTRA + 2 * slot);
  let fired = false;
  cbBasis(C, o);
  for (let mount=0; mount<mounts.length; mount++) { const at=mounts[mount]; let q = -1; for (let m = 0; m < SHOT_MAX && q < 0; m++) if (S[m * SHOT_N + S_T] === 0) q = m * SHOT_N; if (q < 0) break;
    if (!fired) {
      C[ammo]--; C[ammo + 1] = g.every;
      if (cue) race.onCue?.('fire', ci);
      fired = true;
    }
    S[q + S_SLOT] = slot + 1; S[q + S_HITS] = g.look===4 ? mount : 0; S[q + S_TARGET] = -1;
    S[q + S_X] = C[o + C_PX] + cb00 * at[0] + cb01 * at[1] + cb02 * at[2]; S[q + S_X + 1] = C[o + C_PY] + cb10 * at[0] + cb11 * at[1] + cb12 * at[2]; S[q + S_X + 2] = C[o + C_PZ] + cb20 * at[0] + cb21 * at[1] + cb22 * at[2];
        const kS = 1 /* rrr3d speeds */, vn = max(0, C[o + C_VX] * cb00 + C[o + C_VY] * cb10 + C[o + C_VZ] * cb20), fast = g.look === 1 ? ROCKET_FAST : 1, sp = (g.min ? max(g.speed * kS, g.min * kS + vn) : g.speed * kS + vn) * fast; // plus car's forward speed
    S[q + S_V] = cb00 * sp; S[q + S_V + 1] = cb10 * sp; S[q + S_V + 2] = cb20 * sp + (g.lob || 0);
    S[q + S_T] = 1; S[q + S_OWN] = ci; S[q + S_HURT] = g.hurt; S[q + S_LEFT] = g.life / fast; S[q + S_TURN] = g.turn || 0; S[q + S_KIND] = g.look || 0; S[q + S_H] = C[o + C_HINT] >= 0 ? C[o + C_HINT] : max(0, C[o + C_TILE]);
    if (slot >= 0 && (g.turn || g.chain)) extraTarget(race, q, true);
  }
  return fired;
}
// Two parallel rays share one damage tick per target and shooter.
const frostHits = new Uint8Array(8);
function frostStep(r, q) {
  const S = r.shots, C = r.cars, i = S[q+S_OWN], o = i*CAR_N, g = r.desc[i].gun;
  if (C[o+C_DEAD] || C[o+C_LIFE] <= 0 || C[o+C_FIN] >= 0 || S[q+S_T] > g.life*SIM_HZ) {
    S[q+S_T] = 0;
    return;
  }
  cbBasis(C,o);
  const a = g.at[S[q+S_HITS]], ca = cos(FROST_PITCH), sa = sin(FROST_PITCH);
  const x = S[q] = C[o+C_PX]+cb00*a[0]+cb01*a[1]+cb02*a[2];
  const y = S[q+1] = C[o+C_PY]+cb10*a[0]+cb11*a[1]+cb12*a[2];
  const z = S[q+2] = C[o+C_PZ]+cb20*a[0]+cb21*a[1]+cb22*a[2];
  const vx = cb00*ca-cb02*sa, vy = cb10*ca-cb12*sa, vz = cb20*ca-cb22*sa;
  let length = trackRayRange(r.track,x,y,z,vx,vy,vz,g.reach,C[o+C_HINT],8) ? TR_HIT[0] : g.reach, hit = -1;
  for (let j=0; j<r.n; j++) {
    const b = j*CAR_N, d = r.desc[j];
    if (i===j || C[b+C_DEAD] || C[b+C_LIFE]<=0 || C[b+C_FIN]>=0) continue;
    cbBasis(C,b);
    const dx = x-C[b+C_PX], dy = y-C[b+C_PY], dz = z-C[b+C_PZ];
    let near = 0, far = length;
    for (let axis=0; axis<3; axis++) {
      const nx = axis===0 ? cb00 : axis===1 ? cb01 : cb02;
      const ny = axis===0 ? cb10 : axis===1 ? cb11 : cb12;
      const nz = axis===0 ? cb20 : axis===1 ? cb21 : cb22;
      const p = dx*nx+dy*ny+dz*nz, v = vx*nx+vy*ny+vz*nz;
      const hi = (axis===0 ? d.hx : axis===1 ? d.hy : d.z1) + FROST_RADIUS;
      const lo = axis===2 ? d.z0 - FROST_RADIUS : -hi;
      if (abs(v)<1e-8) { if (p<lo || p>hi) far=-1; continue; }
      const u = (lo-p)/v, w = (hi-p)/v;
      near = max(near,min(u,w)); far = min(far,max(u,w));
    }
    if (near<=far && near<length) { length=near; hit=j; }
  }
  S[q+S_V]=vx*length; S[q+S_V+1]=vy*length; S[q+S_V+2]=vz*length;
  S[q+S_TARGET]=hit; S[q+S_T]++;
  if (hit<0 || (frostHits[i] & (1<<hit))) return;
  frostHits[i] |= 1<<hit;
  const b = hit*CAR_N;
  equipmentHit(r, i, hit, g.hurt*SIM_DT);
  if (!C[b+C_FROST]) C[b+C_FROST]=SIM_HZ;
}
function frostLimit(C,o) {
  if (C[o+C_DEAD]) { C[o+C_FROST]=0; return; }
  C[o+C_FROST]--;
  const v = hypot(C[o+C_VX],C[o+C_VY],C[o+C_VZ]);
  if (v>20) { C[o+C_VX]*=20/v; C[o+C_VY]*=20/v; C[o+C_VZ]*=20/v; }
}
function shotsStep(race) {
  frostHits.fill(0);
  const S = race.shots, C = race.cars, tr = race.track, n = tr.n;
  for (let m = 0; m < SHOT_MAX; m++) { const q = m * SHOT_N, t = S[q + S_T]; if (t === 0) continue;
    if (t < 0) { S[q + S_T] = t - 1 < -SHOT_GONE ? 0 : t - 1; continue; }
    if (S[q+S_KIND]===4) { frostStep(race,q); continue; }
    let burst = (S[q + S_LEFT] -= SIM_DT) <= 0;
    const wave = S[q + S_KIND] === 3;
    const slot = S[q + S_SLOT], g = slot && EXTRA_GUNS[race.desc[S[q + S_OWN]].extras[slot - 1].id];
    const half = wave ? 1.5 : g && g.halfLength;
    if (g && g.reach) {
      S[q + S_T] = !burst && contactStep(race, q, g) ? t + 1 : 0;
      continue;
    }
    let closing = false;
    if (g && (g.turn || g.chain) && t > SHOT_STRAIGHT * SIM_HZ) closing = extraGuide(race, q, g);
    else if (!slot && S[q + S_TURN] > 0 && !burst && S[q + S_T] > SHOT_STRAIGHT * SIM_HZ) { // Proj::TorpedaPrepare
      // home on the nearest car ahead, or any for kind 2 (Proj::ptTorpeda)
      let best = 150 * 150, tx = 0, ty = 0; const vx = S[q + S_V], vy = S[q + S_V + 1];
      for (let j = 0; j < race.n; j++) { const oj = j * CAR_N; if (j === S[q + S_OWN] || C[oj + C_DEAD] > 0) continue; const dx = C[oj + C_PX] - S[q + S_X], dy = C[oj + C_PY] - S[q + S_X + 1], dd = dx * dx + dy * dy; if (dd < best && (S[q + S_KIND] === 2 || dx * vx + dy * vy > 0) && abs(C[oj + C_PZ] - S[q + S_X + 2]) < 3) { best = dd; tx = dx; ty = dy; } }
      if (tx || ty) { const a = clamp(atan2(vx * ty - vy * tx, vx * tx + vy * ty), -S[q + S_TURN] * SIM_DT, S[q + S_TURN] * SIM_DT), c = cos(a), sn = sin(a); S[q + S_V] = vx * c - vy * sn; S[q + S_V + 1] = vx * sn + vy * c; } }
    for (let sub = 0; sub < 3 && !burst; sub++) {
      for (let e = 0; e < 3; e++) S[q + S_X + e] += S[q + S_V + e] * SIM_DT / 3;
      const x = S[q + S_X], y = S[q + S_X + 1], z = S[q + S_X + 2];
      for (let j = 0; j < race.n && !burst; j++) { const oj = j * CAR_N; if (j === S[q + S_OWN] || C[oj + C_DEAD] > 0) continue; // skip own car (Proj::RocketContact)
        if (g && g.chain && ((S[q + S_HITS] & (1 << j)) || (S[q + S_TARGET] >= 0 && j !== S[q + S_TARGET]))) continue;
        const dx = x - C[oj + C_PX], dy = y - C[oj + C_PY], dz = z - C[oj + C_PZ]; if (dx * dx + dy * dy > (half ? 36 : 16)) continue;
        cbBasis(C, oj); const d = race.desc[j], O = d.out, lx = cb00 * dx + cb10 * dy + cb20 * dz, ly = cb01 * dx + cb11 * dy + cb21 * dz, lz = cb02 * dx + cb12 * dy + cb22 * dz;
        let ux, uy;
        if (half) {
          // Width 1 m, height 2 m. Test both pairs of horizontal separating axes.
          const ax=S[q+S_V], ay=S[q+S_V+1], speed=hypot(ax,ay)||1;
          ux=ax/speed; uy=ay/speed;
          const c=abs(ux*cb00+uy*cb10), s=abs(ux*cb01+uy*cb11);
          if (lz<d.z0-1 || lz>d.z1+1 ||
              abs(ux*dx+uy*dy)>half+d.hx*c+d.hy*s || abs(ux*dy-uy*dx)>.5+d.hx*s+d.hy*c ||
              abs(lx)>d.hx+half*c+.5*s || abs(ly)>d.hy+half*s+.5*c) continue;
        } else if (lx < O[1] - 0.15 || lx > O[0] + 0.15 || abs(ly) > O[2] + 0.15 || lz < d.z0 - 0.25 || lz > d.z1 + 0.25) continue;
        if (wave) {
          const dt = SIM_DT/3, hurt = S[q+S_HURT]*dt;
          if (C[oj+C_LIFE] <= 0) continue;
          equipmentHit(race,S[q+S_OWN],j,hurt);
          const phase = TAU*SONAR_HZ*S[q+S_LEFT], roll = SONAR_ROCK*sin(phase)*dt, pitch = SONAR_ROCK*cos(phase)*dt;
          C[oj+C_WX] += ux*roll-uy*pitch; C[oj+C_WY] += uy*roll+ux*pitch;
          if (!(S[q+S_HITS] & (1<<j))) {
            S[q+S_HITS] |= 1<<j;
            const hit = race.desc[S[q+S_OWN]].gun.hit, w = (2.5+hit*.12)/3, off = max(-1,min(1,(dx*uy-dy*ux)/O[2]));
            C[oj+C_WX] -= uy*w; C[oj+C_WY] += ux*w;
            if (abs(off) > .15) carClutch(race,j,off*(1.2+hit*.08)/3/(d.mass*d.ii[2]),.22);
          }
          continue;
        }
        // damage and dent on the hit side
        const hurt = S[q + S_HURT], sp = hypot(S[q + S_V], S[q + S_V + 1]) || 1, zone = C_WEAR + (abs(lx) * O[2] > abs(ly) * O[0] ? (lx > 0 ? 0 : 1) : (ly > 0 ? 2 : 3));
        equipmentHit(race, S[q + S_OWN], j, hurt);
        C[oj + zone] = min(1, C[oj + zone] + hurt * 0.03);
        if (g && g.chain) {
          S[q + S_HITS] |= 1 << j;
          const next = round(g.hurt / hurt) + 1;
          if (next <= 3 && S[q + S_TARGET] >= 0) {
            extraTarget(race, q, false);
            if (S[q + S_TARGET] >= 0) {
              S[q + S_HURT] = g.hurt / next;
              closing = extraGuide(race, q, g);
              break;
            }
          }
          burst = true; break;
        }
        // own: pitch, swing by hit offset
        { const ux = S[q + S_V] / sp, uy = S[q + S_V + 1] / sp, w = 2.5 + hurt * 0.12, off = max(-1, min(1, (dx * uy - dy * ux) / O[2]));
          C[oj + C_WX] -= uy * w; C[oj + C_WY] += ux * w;
          if (abs(off) > 0.15) carClutch(race, j, off * (1.2 + hurt * 0.08) / (d.mass * d.ii[2]), 0.22); }
        burst = true; }
    }
    if (!burst) { // follow road height, burst on wall or ground
      const x = S[q + S_X], y = S[q + S_X + 1], z = S[q + S_X + 2]; let h = S[q + S_H], on = false;
      for (let k = 0; k < 5 && !on; k++) { const i = (h + k) % n, j = (i + 1) % n; if ((x - tr.px[i]) * tr.mx[i] + (y - tr.py[i]) * tr.my[i] >= 0 && (x - tr.px[j]) * tr.mx[j] + (y - tr.py[j]) * tr.my[j] < 0) { h = i; on = true; } }
      if (on) { S[q + S_H] = h; const j = (h + 1) % n, c = trackCoord(tr, h, x, y), sd = trackSide(tr, h, x, y), w = mix(tr.w[h], tr.w[j], c), zr = trackZ(tr, h, c);
        if (abs(sd) > w && z < zr + trackWallHeight(tr) + 0.6 && !(tr.gap[h] >> (sd > 0 ? 0 : 1) & 1)) burst = true;
        else if (trackRay(tr, x, y, z + 3, 0, 0, -1, 9, h)) { const zg = z + 3 - TR_HIT[0], lob = S[q + S_KIND] === 2, far = abs(TR_HIT[4] - h), need = zg + SHOT_UP - z;
          // the road of the same level, no steeper than a ramp, carries the shot
          const step = !lob && min(far, n - far) <= 3 ? hypot(S[q + S_V], S[q + S_V + 1]) * SIM_DT * SHOT_GRADE + 0.1 : 0;
          // a shot that came in through the side of an island hits it
          const isle = tr.isl[h] && tr.isl[j] ? mix(tr.isl[h], tr.isl[j], c) : max(tr.isl[h], tr.isl[j]);
          const was = isle ? abs(trackSide(tr, h, x - S[q + S_V] * SIM_DT, y - S[q + S_V + 1] * SIM_DT)) : 0, flank = abs(sd) < isle && was >= isle - ISLE_CORNER && was - abs(sd) > 0.3;
          if (z < zg + 0.05) { if (need > step || flank) burst = true; else S[q + S_X + 2] = closing ? zg + 0.1 : zg + SHOT_UP; }
          else if (lob && (S[q + S_V + 2] > 1 || z > zg + SHOT_UP + 0.2)) S[q + S_V + 2] -= LOB_G * SIM_DT; /* lobbed orb in the air */ else if (!closing) { S[q + S_X + 2] += clamp(need, -0.2 - step, flank ? 0.2 : max(0.2, step)); S[q + S_V + 2] *= 0.9; } } }
    }
    S[q + S_T] = burst ? -1 : t + 1;
  }
}
// Laps with fraction, for places (CarState::GetLap).
function raceLap(r, ci) {
  const C = r.cars, o = ci * CAR_N, tr = r.track, t = C[o + C_LAST] >= 0 ? C[o + C_LAST] : C[o + C_TILE];
  if (t < 0) return C[o + C_LAPS];
  let dist = tr.sd[t] + tr.dl[t] * (C[o + C_LAST] >= 0 ? C[o + C_LASTX] : 0);
  // negative before the first crossing
  if (C[o + C_LAPS] === 0) dist -= tr.len;
  return C[o + C_LAPS] + dist / tr.len;
}

// One step. btn[i]: IN_* bits, steer[i]: -127..127, level[i]: 0..255, full without it.
function raceStep(race, btn, steer, level) {
  const C = race.cars, tr = race.track, go = raceGo(race);
  race.tick++;
  raceBots(race);
  for (let i = 0; i < race.n; i++) {
    const o = i * CAR_N;
    if (C[o + C_DEAD] > 0) { C[o + C_KNOCK] = 0; C[o + C_JET] = 0; C[o + C_HIT] = 0; if ((C[o + C_DEAD] -= SIM_DT) <= 0) { C[o + C_DEAD] = 0; raceRestore(race, i); } continue; }
    // brake before start and after finish
    const free = go && C[o + C_FIN] < 0, b = free ? btn[i] : IN_BRAKE;
    carStep(race, i, b, free ? steer[i] : 0, free && level ? level[i] : 255);
    // Spread the mass-independent velocity change over a smooth thrust pulse.
    const dd = race.desc[i];
    C[o + C_JET] = max(0, C[o + C_JET] - SIM_DT);
    if (free && (b & IN_BOOST) && C[o + C_NITRO] > 0 && C[o + C_JET] === 0) {
      C[o + C_NITRO]--; C[o + C_JET] = dd.nitroTime;
    }
    const elapsed = dd.nitroTime - C[o + C_JET];
    if (elapsed < dd.nitroPush) {
      const dv = dd.nitroKick * (sstep(0, dd.nitroPush, elapsed + SIM_DT) - sstep(0, dd.nitroPush, elapsed));
      cbBasis(C, o);
      C[o + C_VX] += cb00 * dv; C[o + C_VY] += cb10 * dv; C[o + C_VZ] += cb20 * dv;
    }
    raceProgress(race, i);
    if (free && (race.bot[i] || race.auto[i]) && (b & IN_RESET) && C[o + C_DEAD] === 0) C[o + C_DEAD] = 0.2;
    C[o + C_SHOT] = max(0, C[o + C_SHOT] - SIM_DT);
    if (free && (b & IN_MINE) && C[o + C_SHOT] === 0 && C[o + C_AMMO] > 0 && C[o + C_DEAD] === 0) mineLay(race, i);
    C[o + C_GUNT] = max(0, C[o + C_GUNT] - SIM_DT);
    const firing = free && (b & IN_FIRE) && C[o + C_DEAD] === 0;
    let fired = firing && C[o + C_GUNT] === 0 && C[o + C_GUN] > 0 && shotFire(race, i);
    for (let slot = 0; slot < (dd.extras?.length || 0); slot++) {
      const ammo = o + C_EXTRA + 2 * slot;
      C[ammo + 1] = max(0, C[ammo + 1] - SIM_DT);
      if (firing && C[ammo] > 0 && C[ammo + 1] < 1e-8) fired = shotFire(race, i, slot, !fired) || fired;
    }
  }
  carsHit(race);
  shotsStep(race);
  itemsStep(race);
  minesStep(race);
  // Wreck cars with no armour, blast pushes nearby cars (own).
  for (let i = 0; i < race.n; i++) { const o = i * CAR_N; if (C[o + C_LIFE] <= 0 && C[o + C_DEAD] === 0) { C[o + C_DEAD] = RACE_RESTORE; clearHeapContacts(race, i);
      for (let j = 0; j < race.n; j++) { const p = j * CAR_N; if (j === i || C[p + C_DEAD] > 0) continue; let dx = C[p + C_PX] - C[o + C_PX], dy = C[p + C_PY] - C[o + C_PY]; const dz = C[p + C_PZ] - C[o + C_PZ], dd = hypot(dx, dy); if (dd > WRECK_R || abs(dz) > 3) continue;
        if (dd < 0.1) { dx = 1; dy = 0; } else { dx /= dd; dy /= dd; } const k = 1 - dd / WRECK_R, v = WRECK_PUSH * k;
        C[p + C_VX] += dx * v; C[p + C_VY] += dy * v; C[p + C_VZ] += v * 0.3; C[p + C_WZ] += (dx * C[p + C_VY] - dy * C[p + C_VX] > 0 ? 1 : -1) * 0.8 * k; C[p + C_HIT] = max(C[p + C_HIT], v); C[p + C_FLAGS] |= 4; } } }
  for (let i=0; i<race.n; i++) {
    if (C[i*CAR_N+C_FROST]) frostLimit(C,i*CAR_N);
    if (race.desc[i].module === 'droid') repairStep(race,i,go);
  }
  if (race.lapAwards) rewardLaps(race);
  // places: finished by time, others by distance
  for (let i = 0; i < race.n; i++) {
    let p = 0; const fi = C[i * CAR_N + C_FIN], li = raceLap(race, i);
    for (let j = 0; j < race.n; j++) if (j !== i) {
      const fj = C[j * CAR_N + C_FIN];
      if (fi >= 0 ? fj >= 0 && (fj < fi || (fj === fi && j < i)) : fj >= 0 || raceLap(race, j) > li || (raceLap(race, j) === li && j < i)) p++;
    }
    race.place[i] = p;
  }
}

// A tilted car can touch a dune with one wheel while its centre is still over a hollow.
function carTouchesSand(tr, C, o, d) {
  cbBasis(C, o);
  for (let w = 0; w < 4; w++) {
    const u = d.wx[w], v = d.wy[w], h = d.wz - C[o + C_SUSP + w];
    const x = C[o + C_PX] + cb00 * u + cb01 * v + cb02 * h;
    const y = C[o + C_PY] + cb10 * u + cb11 * v + cb12 * h;
    const z = C[o + C_PZ] + cb20 * u + cb21 * v + cb22 * h;
    if (z - d.wheelR <= sandHeight(tr, x, y)) return true;
  }
  return false;
}

// a car on the road 7 to 12 tiles ahead of its last counted tile, with one plain bend between them
function cornerCut(tr, C, o, last, cur) {
  if (last < 0 || cur <= last + 6 || cur > last + 12 || C[o + C_VX] * tr.dx[cur] + C[o + C_VY] * tr.dy[cur] <= 0) return false;
  let turn = 0, dir = 0;
  for (let i = last; i <= cur; i++) {
    if (tr.gap[i] || tr.under[i] || tr.deck[i] || tr.crossRoad[i] >= 0) return false;
    if (i === last) continue;
    const bend = tr.dx[i - 1] * tr.dy[i] - tr.dy[i - 1] * tr.dx[i];
    if (abs(bend) > .001) { if (bend * dir < 0) return false; dir = sign(bend); }
    turn += abs(bend);
  }
  return turn > .05 && turn < 1.65;
}

// Track position, laps, wrong way, falling off (CarState::Update).
function raceProgress(race, ci) {
  const C = race.cars, o = ci * CAR_N, tr = race.track, n = tr.n, x = C[o + C_PX], y = C[o + C_PY], z = C[o + C_PZ];
  const cur = trackFind(tr, x, y, z, C[o + C_HINT]);
  C[o + C_TILE] = cur; if (cur >= 0) C[o + C_HINT] = cur;
  // a car deep under the road goes back before this tile counts
  if (cur >= 0 && !tr.under[cur] && !(tr.gap[cur] & 4) && z < trackZ(tr, cur, trackCoord(tr, cur, x, y)) - 3) { race.onFall?.(ci); raceRestore(race, ci); return; }
  let last = C[o + C_LAST], progress = cur;
  // Car above trackFind's height window:
  // follow the local road directly below, keep the wheel hints.
  const maxAdvance = 6;
  if (cur < 0 && last >= 0 && !(C[o + C_FLAGS] & 1)) {
    for (let k = 0; k <= maxAdvance; k++) {
      const i = (last + k) % n;
      if (trackOver(tr, i, x, y, 0) && z >= trackZ(tr, i, trackCoord(tr, i, x, y)) + tr.hw) {
        progress = i;
        break;
      }
    }
  }
  if (progress >= 0 && progress !== last) {
    const ahead = last < 0 ? 0 : (progress - last + n) % n;
    if (last < 0 || (ahead >= 1 && ahead <= maxAdvance) || cornerCut(tr, C, o, last, cur)) {
      const lapped = last >= 0 && progress < last; // wrapped to the start
      C[o + C_LAST] = last = progress; C[o + C_LASTX] = 0.5;
      if (lapped) {
        const laps = ++C[o + C_LAPS];
        if (laps > 1) { const t = race.tick - C[o + C_LAPT]; if (!C[o + C_BEST] || t < C[o + C_BEST]) C[o + C_BEST] = t; }
        C[o + C_LAPT] = race.tick;
        // refill weapons after each full lap
        if (laps > 1) { refillExtras(race, ci); C[o + C_AMMO] = race.desc[ci].mines; C[o + C_NITRO] = race.desc[ci].nitro; C[o + C_GUN] = race.desc[ci].gun.n; }
        if (laps > race.laps) C[o + C_FIN] = race.tick;
      }
    }
  }
  if (last >= 0 && (progress === last || trackHas(tr, last, x, y, z, 0))) C[o + C_LASTX] = trackCoord(tr, last, x, y);
  // wrong way: facing back for over 20 m
  if (cur >= 0) {
    const q0 = C[o + C_QX], q1 = C[o + C_QY], q2 = C[o + C_QZ], q3 = C[o + C_QW], fx = 1 - 2 * (q1 * q1 + q2 * q2), fy = 2 * (q0 * q1 + q3 * q2);
    if (fx * tr.dx[cur] + fy * tr.dy[cur] < 0) {
      const dist = trackDist(tr, cur, x, y);
      if (C[o + C_INV0] < 0) C[o + C_INV0] = dist;
      let back = C[o + C_INV0] - dist; if (back < -tr.len / 2) back += tr.len; // across the start line
      if (back > 20) C[o + C_INV] = 1;
    } else { C[o + C_INV0] = -1; C[o + C_INV] = 0; }
  }
  // Reset a car with wheels on the ground off the road.
  if (cur < 0 || (tr.gap[cur] & 4 && !tr.under[cur])) {
    const d = race.desc[ci];
    const touched = PLANETS[tr.planet].key === 'ochre' ? carTouchesSand(tr, C, o, d)
      : z + d.wz - d.travel - d.wheelR <= trackGround(tr, x, y);
    if (touched) { race.onFall?.(ci); raceRestore(race, ci); return; }
  }
  if (z < tr.zmin - RACE_DEEP) { race.onFall?.(ci); C[o + C_DEAD] = RACE_RESTORE; }
}

// Reset a car on its last tile, stepping back 6 m until the road is solid (Player::ResetCar).
function raceRestore(race, ci) {
  const C = race.cars, o = ci * CAR_N, tr = race.track, n = tr.n;
  let node = C[o + C_LAST] >= 0 ? C[o + C_LAST] : C[o + C_HINT]; if (node < 0) node = 0;
  const run = tr.back[node] !== node; if (run) node = tr.back[node]; // run-up before a jump
  // clear spikes off the run-up
  if (run) for (let q = 0, M = race.mines; q < M.length; q += MINE_N) if (M[q + M_T] > 0 && M[q + M_K] === 4 && tr.back[M[q + M_H]] === node) M[q + M_T] = 0;
  let dist = run ? 0 : tr.dl[node] * (C[o + C_LAST] >= 0 ? C[o + C_LASTX] : 0), at = node, atC = trackCoord(tr, node, tr.px[node] + tr.dx[node] * dist, tr.py[node] + tr.dy[node] * dist);
  for (let i = 0; i < 5; i++) {
    let ok = true;
    for (const off of [0, -2, 2]) {
      const c = clamp((dist + off) / tr.dl[node], 0, 1), j = (node + 1) % n;
      if (!trackRay(tr, mix(tr.px[node], tr.px[j], c), mix(tr.py[node], tr.py[j], c), trackZ(tr, node, c) + tr.hw / 2, 0, 0, -1, tr.hw, node)) { ok = false; break; }
    }
    if (ok) { at = node; atC = clamp(dist / tr.dl[node], 0, 1); break; }
    // then try the tile start (Player.cpp)
    if (i === 0 && dist > 0) { dist = 0; continue; }
    dist -= 6; if (dist < 0) { node = (node - 1 + n) % n; dist = max(tr.dl[node] + dist, 0); }
  }
  // beside an island
  { const il = max(tr.isl[at], tr.isl[(at + 1) % n]); carPlace(race, ci, at, atC, il > 0 ? (il + min(tr.w[at], tr.w[(at + 1) % n])) / 2 : 0); }
  // A persistent spike mat on the recovery point can spin the car forever.
  // Clear only the immediate footprint, not traps on a different road level.
  for (let q = 0, M = race.mines; q < M.length; q += MINE_N) {
    if (M[q + M_T] <= 0 || M[q + M_K] !== 4) continue;
    const dx = M[q + M_X] - C[o + C_PX], dy = M[q + M_X + 1] - C[o + C_PY];
    if (abs(M[q + M_X + 2] - C[o + C_PZ]) < 2 && dx * dx + dy * dy < 25) M[q + M_T] = 0;
  }
  C[o + C_TILE] = at; C[o + C_INV0] = -1; C[o + C_INV] = 0;
  if (C[o + C_LIFE] <= 0) { C[o + C_LIFE] = race.life[ci]; for (let w = 0; w < 4; w++) C[o + C_WEAR + w] = 0; }
}

// ---- road items
// Pad: half length, half width, speed (rrr3d Proj::SpeedArrowContact, scaled by SHOT_K)
const PAD_L = 2.5, PAD_W = 1.5, PAD_V = 200 / 3.6;
// Is a wheel on the oil stain? lx, ly: stain in car space, fx, fy: car nose, turn: stain angle.
function oilUnder(d, lx, ly, fx, fy, turn) {
  const fl = hypot(fx, fy) || 1, c = cos(turn), s = sin(turn); fx /= fl; fy /= fl;
  for (let w = 0; w < 4; w++) { const wx = (d.wx[w] - lx) * fx - (d.wy[w] - ly) * fy, wy = (d.wx[w] - lx) * fy + (d.wy[w] - ly) * fx, px = wx * c + wy * s, py = wy * c - wx * s; // wheel in stain space
    for (const b of OIL_BLOBS) if ((px - b[0]) ** 2 + (py - b[1]) ** 2 < (b[2] + 0.1) ** 2) return true; }
  return false;
}
function clearHeapContacts(race, i) {
  if (!race.heapContacts) return;
  const stride = race.heapContacts.length / race.n;
  race.heapContacts.fill(0, i * stride, (i + 1) * stride);
  race.heapExcess.fill(0, i * stride, (i + 1) * stride);
}

// All entrants see the same pre-impact heap. The exit margin only rearms
// the contact. It never widens the braking zone or holds the car back.
function hitHeap(race, k, number) {
  const contact = race.heapContacts, excess = race.heapExcess, stride = contact.length / race.n;
  const a = k * ITEM_N, T = race.track.items, C = race.cars;
  const wear = race.items[k];
  let damage = 0;
  for (let i = 0; i < race.n; i++) {
    const b = stride * i + number, o = i * CAR_N, d = race.desc[i];
    const x = T[a + IT_X] - C[o + C_PX], y = T[a + IT_X + 1] - C[o + C_PY], z = T[a + IT_X + 2] - C[o + C_PZ];
    if (C[o + C_DEAD] > 0 || abs(x) + abs(y) > 8) { contact[b] = excess[b] = 0; continue; }
    cbBasis(C, o);
    const lx = x*cb00 + y*cb10 + z*cb20, ly = x*cb01 + y*cb11 + z*cb21, lz = x*cb02 + y*cb12 + z*cb22;
    // Hold the entry footprint until exit, even when the hit shrinks the pile.
    // The extra 15 cm only debounce contact. They never limit speed.
    const entry = contact[b] ? contact[b] - 1 : wear, radius = .8 * heapScale(entry);
    if (abs(lx) > d.hx + radius + .15 || abs(ly) > d.hy + radius + .15 || lz < -1.35 || lz > d.z0 + .65) {
      contact[b] = excess[b] = 0;
      continue;
    }
    if (abs(lx) > d.hx + radius || abs(ly) > d.hy + radius || lz <= -1.2 || lz >= d.z0 + .5) continue;
    const vx = C[o + C_VX], vy = C[o + C_VY], vz = C[o + C_VZ], speed = hypot(vx, vy, vz);
    if (!contact[b]) {
      contact[b] = entry + 1;
      excess[b] = max(0, speed - SLOW_V) * entry / 255;
      const forward = vx*cb00 + vy*cb10 + vz*cb20, lateral = vx*cb01 + vy*cb11 + vz*cb21;
      const closing = (forward*lx + lateral*ly) / max(.01, hypot(lx,ly));
      if (closing > .1) damage += max(1, round(64 * 3.6 * closing / 100));
    }
    const limit = SLOW_V + excess[b];
    if (speed > limit) {
      const f = limit / speed;
      C[o + C_VX] *= f; C[o + C_VY] *= f; C[o + C_VZ] *= f;
    }
  }
  race.items[k] = min(255, wear + damage);
  if (race.items[k] === 255) for (let b = number; b < contact.length; b += stride) contact[b] = excess[b] = 0;
}

function itemsStep(race) {
  let heap = 0;
  const C = race.cars, T = race.track.items, S = race.items;
  for (let k = 0; k < S.length; k++) {
    const a = k * ITEM_N, kind = T[a];
    if (kind === IT_SLOW && race.heapContacts) {
      if (!itemGone(race.track, kind, S[k])) hitHeap(race, k, heap);
      heap++;
      continue;
    }
    if (S[k] > 0) continue;
    if (kind === IT_MINE) continue; // handled as a mine
    for (let i = 0; i < race.n; i++) {
      const o = i * CAR_N, d = race.desc[i]; if (C[o + C_DEAD] > 0) continue;
      const dx = T[a + IT_X] - C[o + C_PX], dy = T[a + IT_X + 1] - C[o + C_PY], dz = T[a + IT_X + 2] - C[o + C_PZ];
      if (abs(dx) + abs(dy) > 8) continue;
      cbBasis(C, o);
      const lx = dx * cb00 + dy * cb10 + dz * cb20, ly = dx * cb01 + dy * cb11 + dz * cb21, lz = dx * cb02 + dy * cb12 + dz * cb22, r = kind === IT_OIL ? 1.9 : kind === IT_SLOW ? 0.8 : PICK_R;
      // pad: set speed along its arrows
      if (kind === IT_PAD || kind === IT_BACK) { const tl = T[a + IT_TILE], tr = race.track, sg = kind === IT_BACK ? -1 : 1, ux = tr.dx[tl] * sg, uy = tr.dy[tl] * sg;
        if (abs(lx) < d.hx + PAD_L && abs(ly) < d.hy + PAD_W && lz < d.z0 + 0.5 && lz > -1.2 && C[o + C_FLAGS] & 1) {
          const v = max(PAD_V * SHOT_K[clamp(tr.planet | 0, 0, SHOT_K.length - 1)], C[o + C_VX] * ux + C[o + C_VY] * uy);
          if (kind === IT_PAD) race.onCue?.('pad', i);
          C[o + C_VX] = ux * v; C[o + C_VY] = uy * v; if (cb00 * ux + cb10 * uy > 0.5) C[o + C_JET] = max(C[o + C_JET], 0.35); }
        continue; }
      if (abs(lx) > d.hx + r || abs(ly) > d.hy + r || lz > d.z0 + 1.6 || lz < -1.6) continue;
      if (kind === IT_OIL) { if (!d.clutchImmunity && lz < d.z0 + 0.5 && lz > -1.2 && oilUnder(d, lx, ly, cb00, cb10, k * 2.4)) { if (hypot(C[o + C_VX], C[o + C_VY], C[o + C_VZ]) > 3 && C[o + C_CLUTCH] <= 0) { race.onCue?.('spin', i); carClutch(race, i, (abs(ly) > 0.1 && ly < 0 ? -1 : 1) * OIL_TURNS * TAU / OIL_TIME / (d.mass * d.ii[2]), OIL_TIME); } } continue; } // rrr3d MasloContact
      if (kind === IT_SLOW) { if (lz < d.z0 + 0.5 && lz > -1.2) { const v = hypot(C[o + C_VX], C[o + C_VY], C[o + C_VZ]); if (v > SLOW_V) { const f = SLOW_V / v; C[o + C_VX] *= f; C[o + C_VY] *= f; C[o + C_VZ] *= f; } } continue; }
      if (kind === IT_FIX) { if (C[o + C_LIFE] >= race.life[i]) continue; C[o + C_LIFE] = min(race.life[i], C[o + C_LIFE] + FIX_PART * race.life[i]); for (let w = 0; w < 4; w++) C[o + C_WEAR + w] *= 0.5; }
      else if (kind === IT_AMMO) { if (C[o + C_AMMO] >= d.mines) continue; C[o + C_AMMO] = min(d.mines, C[o + C_AMMO] + AMMO_MORE); }
      else if (kind === IT_MONEY) (race.money || (race.money = new Int32Array(race.n)))[i] += MONEY_PICK;
      else if (kind === IT_SHELL) {
        let added = C[o + C_GUN] < d.gun.n;
        if (added) C[o + C_GUN] = min(d.gun.n, C[o + C_GUN] + (d.gun.step || 1));
        d.extras?.forEach((mount, slot) => {
          const ammo = o + C_EXTRA + 2 * slot;
          if (C[ammo] < mount.n) { C[ammo]++; added = true; }
        });
        if (!added) continue;
      }
      else { if (C[o + C_NITRO] >= d.nitro) continue; C[o + C_NITRO]++; }
      if (kind !== IT_MONEY) race.onCue?.('pickup', i);
      S[k] = 1; break;
    }
  }
}

// ---- mines
// Free mine slot, else the oldest.
function mineSlot(M) {
  let at = 0, old = -1;
  for (let m = 0; m < MINE_MAX; m++) { const t = M[m * MINE_N + M_T]; if (t === 0) { at = m; break; } if (t > old) { old = t; at = m; } }
  return at * MINE_N;
}
// Lay a mine under the car's tail if there is road.
function mineLay(race, ci) {
  const C = race.cars, o = ci * CAR_N, d = race.desc[ci], M = race.mines;
  cbBasis(C, o);
  const bx = -d.hx - 0.7, x = C[o + C_PX] + cb00 * bx, y = C[o + C_PY] + cb10 * bx, z = C[o + C_PZ] + cb20 * bx + 2;
  if (C[o + C_HINT] < 0 || !trackRay(race.track, x, y, z, 0, 0, -1, 4, C[o + C_HINT])) return false;
  const q = mineSlot(M), hl = hypot(cb00, cb10) || 1;
  M[q + M_X] = x; M[q + M_X + 1] = y; M[q + M_X + 2] = z - TR_HIT[0]; M[q + M_NX] = TR_HIT[1]; M[q + M_NX + 1] = TR_HIT[2]; M[q + M_NX + 2] = TR_HIT[3]; M[q + M_T] = 1; M[q + M_OWN] = ci;
  M[q + M_K] = d.cluster ? 1 : d.spikes ? 4 : 0; M[q + M_DX] = cb00 / hl; M[q + M_DX + 1] = cb10 / hl; M[q + M_H] = TR_HIT[4];
  C[o + C_AMMO]--; C[o + C_SHOT] = MINE_EVERY;
  return true;
}
// Mine timers, splitting, flight, and hits on cars.
function minesStep(race) {
  const C = race.cars, M = race.mines;
  for (let m = 0; m < MINE_MAX; m++) {
    const q = m * MINE_N; let t = M[q + M_T];
    if (t === 0) continue;
    if (t < 0) { M[q + M_T] = t <= -MINE_GONE ? 0 : t - 1; continue; }
    M[q + M_T] = ++t;
    const kind = M[q + M_K], small = kind === 3, mr = small ? MINE_R_S : MINE_R, hurt = small ? MINE_HURT_S : (race.desc[M[q + M_OWN]] ?? CAR_BASE).mineHurt, mk = small ? 0.6 : 1;
    // ball and small ones self-detonate
    if (kind >= 1 && kind <= 3 && t >= (small ? MINE_LIFE - MINE_SPLIT + 6 + (m & 3) * 7 : MINE_LIFE)) { M[q + M_T] = -1; continue; }
    // ball splits into four: forward, back, both sides
    if (kind === 1 && t >= MINE_SPLIT) {
      M[q + M_K] = 2;
      for (let e = 0; e < 4; e++) {
        const c = mineSlot(M), fx = M[q + M_DX], fy = M[q + M_DX + 1], a = e & 1 ? -1 : 1; if (c === q) continue;
        for (let j = 0; j < MINE_N; j++) M[c + j] = M[q + j];
        M[c + M_T] = 1; M[c + M_K] = 3; M[c + M_DX] = e < 2 ? a * fx : -a * fy; M[c + M_DX + 1] = e < 2 ? a * fy : a * fx;
      }
    }
    // small one flies over the road, stops at the edge
    if (small && t <= MINE_FLY && (M[q + M_DX] !== 0 || M[q + M_DX + 1] !== 0)) {
      const es = (u) => u * u * (3 - 2 * u), st = MINE_SPREAD * (es(t / MINE_FLY) - es((t - 1) / MINE_FLY)), ux = M[q + M_DX], uy = M[q + M_DX + 1];
      const x = M[q + M_X] + ux * st, y = M[q + M_X + 1] + uy * st, z = M[q + M_X + 2] + 1;
      // stop before the owner car
      const oo = M[q + M_OWN] * CAR_N, od = race.desc[M[q + M_OWN]], ex = x - C[oo + C_PX], ey = y - C[oo + C_PY]; cbBasis(C, oo);
      if (C[oo + C_DEAD] === 0 && ex * ux + ey * uy < -0.1 && abs(ex * cb00 + ey * cb10) < od.hx + mr + 0.15 && abs(ex * cb01 + ey * cb11) < od.hy + mr + 0.15) M[q + M_DX] = M[q + M_DX + 1] = 0;
      else if (trackRay(race.track, x + ux * 0.5, y + uy * 0.5, z, 0, 0, -1, 3, M[q + M_H]) && trackRay(race.track, x, y, z, 0, 0, -1, 3, M[q + M_H])) {
        M[q + M_X] = x; M[q + M_X + 1] = y; M[q + M_X + 2] = z - TR_HIT[0]; M[q + M_NX] = TR_HIT[1]; M[q + M_NX + 1] = TR_HIT[2]; M[q + M_NX + 2] = TR_HIT[3]; M[q + M_H] = TR_HIT[4];
      } else M[q + M_DX] = M[q + M_DX + 1] = 0;
    }
    for (let i = 0; i < race.n; i++) {
      const o = i * CAR_N, d = race.desc[i];
      if (C[o + C_DEAD] > 0 || (M[q + M_OWN] === i && t < MINE_ARM)) continue;
      const dx = M[q + M_X] - C[o + C_PX], dy = M[q + M_X + 1] - C[o + C_PY], dz = M[q + M_X + 2] - C[o + C_PZ];
      if (abs(dx) + abs(dy) > 8) continue;
      cbBasis(C, o);
      const lx = dx * cb00 + dy * cb10 + dz * cb20, ly = dx * cb01 + dy * cb11 + dz * cb21, lz = dx * cb02 + dy * cb12 + dz * cb22;
      if (abs(lx) > d.hx + mr || abs(ly) > d.hy + mr || lz > d.z0 + 0.5 || lz < -1.2) continue;
      // spikes: spin the car the way it steers, no damage, then vanish
      if (kind === 4) { const st = C[o + C_STEER] / MAX_STEER; carClutch(race, i, (st !== 0 ? sign(st) : race.tick & 1 ? 1 : -1) * SPIKE_SPIN * (1 + abs(st)), SPIKE_TIME); M[q + M_T] = 0; break; }
      M[q + M_T] = -1;
      if (hurt > 0 && C[o + C_LIFE] > 0) race.onCue?.('mine', i);
      equipmentHit(race, M[q + M_OWN], i, hurt);
      for (let w = 0; w < 4; w++) C[o + C_WEAR + w] = min(1, C[o + C_WEAR + w] + (w === (abs(lx) > abs(ly) * 2 ? (lx > 0 ? 0 : 1) : (ly > 0 ? 2 : 3)) ? 0.3 : 0.1));
      C[o + C_VX] *= 0.9; C[o + C_VY] *= 0.9; C[o + C_VZ] = max(C[o + C_VZ], 0) + 6 * mk;
      // tip the car by hit position
      { const k = clamp(lx / d.hx, -1, 1) * -1.6 * mk; C[o + C_WX] += cb01 * k; C[o + C_WY] += cb11 * k; C[o + C_WZ] += cb21 * k; }
      carClutch(race, i, (abs(ly) > 0.1 ? ly < 0 : race.tick & 1) ? MINE_SPIN : -MINE_SPIN);
      break;
    }
  }
}

// raceLap jumps from 0 to 1 at the first start crossing. Keep later laps
// when finding the nearest active human on either side of the line.
const raceProgressMetres = (race, i) => (raceLap(race, i) - (race.cars[i * CAR_N + C_LAPS] > 0 ? 1 : 0)) * race.track.len;
function raceBots(race) {
  const rules = race.botRules;
  race.kTorque.fill(1);
  for (let i = 0; i < race.n; i++) if (race.bot[i]) {
    race.kTorque[i] = rules.baseTorque;
    // Lift the difficulty penalty for a standing retry at a gap.
    const tile = race.cars[i * CAR_N + C_TILE];
    if (tile >= 0 && race.track.back[tile] !== tile && !race.track.deck[tile]) {
      race.kTorque[i] = 1;
      continue;
    }
    const pos = raceProgressMetres(race, i);
    let gap = Infinity;
    for (let j = 0; j < race.n; j++) if (!race.bot[j] && !raceDone(race, j)) {
      const delta = pos - raceProgressMetres(race, j);
      if (abs(delta) < abs(gap)) gap = delta;
    }
    if (gap === Infinity || abs(gap) <= BOT_NEAR) continue;
    const weight = min(1, (abs(gap) - BOT_NEAR) / (BOT_FAR - BOT_NEAR));
    race.kTorque[i] += weight * (gap > 0 ? -rules.ahead : rules.behind);
  }
}

// Hash of the race state.
function raceHash(race) {
  const b = new Uint8Array(race.cars.buffer, race.cars.byteOffset, race.cars.byteLength); let h = 0x811c9dc5 ^ race.tick;
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 0x01000193);
  const m = new Uint8Array(race.mines.buffer, race.mines.byteOffset, race.mines.byteLength);
  for (let i = 0; i < m.length; i++) h = Math.imul(h ^ m[i], 0x01000193);
  { const g = new Uint8Array(race.shots.buffer, race.shots.byteOffset, race.shots.byteLength); let any = 0; for (let i = S_T; i < race.shots.length; i += SHOT_N) if (race.shots[i]) any = 1; if (any) for (let i = 0; i < g.length; i++) h = Math.imul(h ^ g[i], 0x01000193); }
  if (race.heapContacts) {
    for (const byte of race.heapContacts) h = Math.imul(h ^ byte, 0x01000193);
    for (const byte of new Uint8Array(race.heapExcess.buffer)) h = Math.imul(h ^ byte, 0x01000193);
  }
  for (let i = 0; i < race.items.length; i++) h = Math.imul(h ^ race.items[i], 0x01000193);
  return (h ^ race.rng[0]) >>> 0;
}
