// Auto driver: steers at a point ahead, brakes for bends, writes the car's two key values.
const PILOT_CUT = 1.5; // most the aim point lies inside the car's line, m
function pilotKeys(race, ci, out, lanes) {
  const C = race.cars, o = ci * CAR_N, tr = race.track, n = tr.n;
  let t = C[o + C_TILE]; if (t < 0) t = C[o + C_HINT]; if (t < 0) t = 0;
  const x = C[o + C_PX], y = C[o + C_PY], q0 = C[o + C_QX], q1 = C[o + C_QY], q2 = C[o + C_QZ], q3 = C[o + C_QW];
  const fx = 1 - 2 * (q1 * q1 + q2 * q2), fy = 2 * (q0 * q1 + q3 * q2), v = C[o + C_VX] * fx + C[o + C_VY] * fy;
  // aim point
  let look = 9 + abs(v) * 0.42, i = t;
  // before and in a bend aim nearer, at most PILOT_CUT inside the car's straight line
  { let km = 0; for (let d = 0, m = t, k = 0; d < look && k < n; k++, m = (m + 1) % n) { km = max(km, abs(tr.kap[m])); d += tr.dl[m]; } if (km > 1e-4) look = min(look, max(9, sqrt(2 * PILOT_CUT / km))); }
  let rest = look + tr.dl[t] * trackCoord(tr, t, x, y);
  while (rest > tr.dl[i]) { rest -= tr.dl[i]; i = (i + 1) % n; }
  // Side offset: pass islands, take useful bonuses, avoid hazards.
  let off = 0; const j = (i + 1) % n, c = rest / tr.dl[i], sideNow = trackSide(tr, t, x, y), il = max(tr.isl[i], tr.isl[j]), T = tr.items;
  if (il > 0) off = (sideNow < 0 ? -1 : 1) * (il + min(tr.w[i], tr.w[j])) / 2;
  else if (race.items && race.items.length) {
    const sd = trackDist(tr, t, x, y), wl = min(tr.w[i], tr.w[j]) - 1.8;
    for (let pass = 0; pass < 2; pass++) for (let k = 0; k < race.items.length; k++) {
      const a = k * ITEM_N, kind = T[a]; let d = T[a + IT_SD] - sd; if (d < 0) d += tr.len;
      if (d < 3 || d > look + 16 || itemGone(tr, kind, race.items[k])) continue;
      if (!pass) { if (kind === IT_FIX ? C[o + C_LIFE] < race.life[ci] * 0.8 : kind === IT_AMMO ? C[o + C_AMMO] < race.desc[ci].mines : kind === IT_PAD || kind === IT_MONEY || (kind === IT_SHELL && C[o + C_GUN] < race.desc[ci].gun.n) || (kind === IT_BOOST && C[o + C_NITRO] < race.desc[ci].nitro)) off = T[a + IT_SIDE]; }
      else if (!lanes && kind === IT_BACK) { if (abs(T[a + IT_SIDE] - off) < 3.6) off = clamp(T[a + IT_SIDE] + ((T[a + IT_SIDE] > off ? T[a + IT_SIDE] - 4.6 >= -wl : T[a + IT_SIDE] + 4.6 > wl) ? -4.6 : 4.6), -wl, wl); } // non-lane autopilot
      else if (kind <= IT_MINE || kind === IT_SLOW) {
        const ps = T[a + IT_SIDE], space = 2.4 - .8 * (1 - heapScale(race.items[k]));
        if (abs(ps - off) >= space) continue;
        let dir = ps > off ? -1 : 1;
        if (abs(ps + dir * (space + 1)) > wl) dir = -dir;
        off = clamp(ps + dir * (space + 1), -wl, wl);
      } // go round on the side with room
    }
  }
  if (lanes) off = botLane(race, ci, off, il > 0, i, j, sideNow, v);
  // Look for reverse pads separately from the steering aim.
  if (lanes && il <= 0 && race.items?.length) {
    const sd = trackDist(tr, t, x, y), range = max(40, look + 16);
    const clear = PAD_L + race.desc[ci].hx + 1;
    for (let k = 0; k < race.items.length; k++) {
      const a = k * ITEM_N;
      if (T[a] !== IT_BACK) continue;
      let d = T[a + IT_SD] - sd;
      if (d < -clear) d += tr.len;
      if (d > range) continue;
      const ps = T[a + IT_SIDE], wl = min(tr.w[i], tr.w[j], tr.w[T[a + IT_TILE]]) - 1.8;
      // Stay on the near side until the rear clears, or take the far side if only it fits.
      const dir = ps + 4.6 > wl ? -1 : ps - 4.6 < -wl ? 1 : sideNow >= ps ? 1 : -1;
      off = clamp(ps + dir * max(4.6, dir * (off - ps)), -wl, wl);
    }
  }
  const ax = mix(tr.px[i], tr.px[j], c) - tr.dy[i] * off - x, ay = mix(tr.py[i], tr.py[j], c) + tr.dx[i] * off - y;
  const ang = atan2(fx * ay - fy * ax, fx * ax + fy * ay);
  // Braking distance from the active build, each wheel braking at the axle.
  const car = race.desc[ci], grip = min(car.turnGrip, G_ACC * car.latTire[1]);
  // Reserve 20% of braking for uneven wheel loads and turning.
  const brake = 0.8 * min(4 * car.brakeTorque / (car.mass * car.driveR), G_ACC * car.longTire[1]);
  // Estimate one throttle step ahead and lift before overshooting.
  const gear = max(1, C[o + C_GEAR]);
  const drive = carDriveTorque(car, gear, v, race.kTorque[ci]);
  const accel = max(0, ((car.driven * drive - 4 * car.restTorque) / car.driveR - car.drag * v * v) / car.mass);
  // Work in squared speed: v^2 = corner speed^2 + 2 * deceleration * usable distance.
  // Scale corner speed before adding braking distance and checking jumps.
  const pace = race.bot[ci] ? race.botRules.corner : race.auto[ci] ? DIFFICULTY[0].corner : 1;
  const allowAt = (vv) => {
    let limit2 = Infinity, d = -tr.dl[t] * trackCoord(tr, t, x, y);
    const reaction = max(0, vv) * (0.5 * MAX_STEER / car.steerSpeed + SIM_DT);
    for (let k = 0, m = t; d < 12 + vv * vv / (2 * brake) && k < n; k++, m = (m + 1) % n) {
      const curve = tr.kap[m], kk = abs(curve);
      let target2 = Infinity;
      if (kk > 1e-4) {
        const radius = (lanes ? clamp(1 - curve * off, 0.6, 1.4) : 1) / kk;
        target2 = (grip + G_ACC * tr.bank[m] * sign(curve)) * radius * (tr.hole > 4 && tr.back[m] !== m ? 1.44 : pace * pace); // faster on the run-up to a long gap
      }
      // Leave room to land before turning, airborne gravity is twice G_ACC.
      const next = (m + 1) % n, rise = tr.pz[next] - tr.pz[m];
      if (rise > 0.15 * tr.dl[m] && tr.pz[next] >= tr.pz[(next + 1) % n]) {
        const run = JUMP_LAND * TRACK_DS, slope = rise / tr.dl[m];
        const drop = tr.pz[next] - tr.pz[(next + JUMP_LAND) % n];
        target2 = min(target2, G_ACC * (1 + car.airGravity) * 0.5 * run * run / (slope * run + max(0, drop)));
      }
      if (target2 < limit2) {
        const drag = car.drag * (vv * vv + target2) / (2 * car.mass);
        limit2 = min(limit2, target2 + 2 * (brake + drag) * max(0, d - reaction));
      }
      d += tr.dl[m];
    }
    return sqrt(limit2);
  };
  const allow = allowAt(v);
  out[0] = v > allow + 1.5 ? IN_BACK : v + accel * SIM_DT < allow ? IN_ACCEL : 0;
  // Booster, spread over the first 0.7 of the lap. rrr3d AICar::AttackState::RunHyper
  if (out[0] === IN_ACCEL && v > 1 && C[o + C_NITRO] > 0 && C[o + C_JET] === 0) { const dd = race.desc[ci], lap = raceLap(race, ci), part = clamp((lap - floor(lap)) / 0.7, 0, 1);
    if (C[o + C_NITRO] - (1 - part) * dd.nitro > 0 && v + dd.nitroKick < allowAt(v + dd.nitroKick)) out[0] |= IN_BOOST; }
  out[1] = round(clamp(ang * 2.2, -1, 1) * 127); pilotAng = ang;
  return out;
}
let pilotAng = 0;
// Computer drivers: lanes, mines, gun, unstick. rrr3d AICar.cpp, AISystem::ComputeTracks
const BOT_LANES = 4;
const AI_N = 9, AI_LAP = 7, AI_TLAP = 8, AI_TBLOCK = 0, AI_BLOCK = 1, AI_BMODE = 2, AI_BMOVE = 3, AI_TBACK = 4, AI_TRESET = 5, AI_MINE = 6;
const botLock = new Uint8Array(BOT_LANES);
// Signed distance of car b ahead of car a along the road, m.
function botAhead(race, a, b) {
  const C = race.cars, tr = race.track, at = (ci) => { const o = ci * CAR_N; let t = C[o + C_TILE]; if (t < 0) t = C[o + C_HINT]; if (t < 0) t = 0; return tr.sd[t] + tr.dl[t] * clamp(trackCoord(tr, t, C[o + C_PX], C[o + C_PY]), 0, 1); };
  let d = at(b) - at(a); if (d > tr.len / 2) d -= tr.len; else if (d < -tr.len / 2) d += tr.len; return d;
}
const botSide = (race, ci) => { const C = race.cars, o = ci * CAR_N, tr = race.track; let t = C[o + C_TILE]; if (t < 0) t = C[o + C_HINT]; if (t < 0) t = 0; return trackSide(tr, t, C[o + C_PX], C[o + C_PY]); };
// Pick the lane offset. `off` is the wanted offset, `fixed` keeps it.
function botLane(race, ci, off, fixed, i, j, sideNow, v) {
  const C = race.cars, tr = race.track, n = tr.n, wl = max(1, min(tr.w[i], tr.w[j]) - 1.5), lw = 2 * wl / BOT_LANES;
  if (fixed) return off;
  const lane = (s) => clamp(floor((s + wl) / lw), 0, BOT_LANES - 1), mid = (k) => -wl + (k + 0.5) * lw;
  const cur = lane(sideNow); let want = off !== 0 ? lane(off) : clamp(cur, 1, BOT_LANES - 2);
  // inside lane before a bend (ComputeMovDir)
  if (off === 0) { let turn = 0; for (let k = 0, m = i; k < 6; k++, m = (m + 1) % n) turn += tr.kap[m] * tr.dl[m]; if (abs(turn) > PI / 12) want = turn > 0 ? BOT_LANES - 2 : 1; }
  // lock lanes held by nearby cars
  botLock.fill(0); let any = 0;
  for (let b = 0; b < race.n; b++) if (b !== ci && C[b * CAR_N + C_DEAD] === 0) { const ob = b * CAR_N, d = botAhead(race, ci, b), vb = hypot(C[ob + C_VX], C[ob + C_VY]);
    if (d < -5 || d > 9 + max(0, v - vb) * 1.5 || (d > 5 && vb > v + 1) || abs(C[ob + C_PZ] - C[ci * CAR_N + C_PZ]) > 2) continue;
    const sb = botSide(race, b); for (let k = 0; k < BOT_LANES; k++) if (abs(mid(k) - sb) < 0.5 * lw + 0.9) { botLock[k] = 1; any = 1; } }
  if (!any) return off !== 0 ? off : mid(want);
  let res = cur;
  if (want !== cur) { const inc = want > cur ? 1 : -1; let ok = false; for (let k = cur + inc; k !== want + inc; k += inc) { if (botLock[k]) break; res = k; ok = true; } if (!ok && botLock[cur]) res = botFree(cur); } // FindLastUnlockTrack
  else if (botLock[cur]) res = botFree(cur);
  return off !== 0 && res === lane(off) ? off : mid(res);
}
const botFree = (t) => t > 0 && !botLock[t - 1] ? t - 1 : t + 1 < BOT_LANES && !botLock[t + 1] ? t + 1 : t; // FindFirstSiblingUnlock
function botKeys(race, ci, out) {
  const C = race.cars, o = ci * CAR_N, A = race.ai, a = ci * AI_N, dd = race.desc[ci];
  pilotKeys(race, ci, out, true);
  if (!raceGo(race) || C[o + C_FIN] >= 0 || C[o + C_DEAD] > 0) { A[a + AI_TBLOCK] = A[a + AI_TRESET] = A[a + AI_TBACK] = 0; A[a + AI_BLOCK] = A[a + AI_BMODE] = A[a + AI_BMOVE] = 0; return out; }
  const sp = hypot(C[o + C_VX], C[o + C_VY], C[o + C_VZ]);
  // Stuck: reverse with opposite steering, then forward. rrr3d ControlState::Update
  if (sp < 0.5) { if ((A[a + AI_TBLOCK] += SIM_DT) > 1) { A[a + AI_TBLOCK] = 0; A[a + AI_BLOCK] = 1; } } else { A[a + AI_TBLOCK] = 0; A[a + AI_BLOCK] = 0; }
  if (!A[a + AI_BMODE]) { A[a + AI_BMODE] = A[a + AI_BMOVE] = A[a + AI_BLOCK]; A[a + AI_TBACK] = 0; }
  if (A[a + AI_BMODE]) {
    A[a + AI_TBACK] += SIM_DT;
    if (A[a + AI_TBACK] > 1 || (A[a + AI_BMOVE] && abs(pilotAng) < PI / 128 && A[a + AI_TBACK] > 0.5)) { A[a + AI_BMOVE] = A[a + AI_BMOVE] ? 0 : 1; A[a + AI_TBACK] = 0; A[a + AI_BMODE] = A[a + AI_BLOCK]; }
    if (A[a + AI_BMOVE]) { out[0] = IN_BACK; out[1] = -out[1]; } else out[0] = (out[0] & ~IN_BACK) | IN_ACCEL;
  }
  // reset after 3 s stuck or off road (UpdateResetCar)
  if (A[a + AI_BLOCK] || C[o + C_TILE] < 0 || sp < 0.5) { if ((A[a + AI_TRESET] += SIM_DT) > 3) { A[a + AI_TRESET] = 0; out[0] |= IN_RESET; } } else A[a + AI_TRESET] = 0;
  // own: reset if under 8 m of progress in 6 s
  { const tr = race.track, t = C[o + C_TILE];
    // raceLap keeps the furthest point reached before the fall.
    const lap = t >= 0 && tr.back[t] !== t
      ? C[o + C_LAPS] + trackDist(tr, t, C[o + C_PX], C[o + C_PY]) / tr.len
      : raceLap(race, ci);
    if (abs(lap - A[a + AI_LAP]) * tr.len > 8) { A[a + AI_LAP] = lap; A[a + AI_TLAP] = 0; }
    else if ((A[a + AI_TLAP] += SIM_DT) > 6) { A[a + AI_TLAP] = 0; out[0] |= IN_RESET; } }
  // Gun: fire at a car ahead in line within 100 m. rrr3d AttackState::ShotByEnemy
  if (C[o + C_GUN] > 0 && C[o + C_GUNT] === 0) { const lap = raceLap(race, ci), part = lap < 0 ? 0 : clamp((lap - floor(lap)) / 0.7, 0, 1);
    if (C[o + C_GUN] - (1 - part) * dd.gun.n > 0) { cbBasis(C, o); const fl = hypot(cb00, cb10) || 1, fx = cb00 / fl, fy = cb10 / fl;
      for (let b = 0; b < race.n; b++) if (b !== ci && C[b * CAR_N + C_DEAD] === 0) { const ob = b * CAR_N, ex = C[ob + C_PX] - C[o + C_PX], ey = C[ob + C_PY] - C[o + C_PY], along = ex * fx + ey * fy;
        if ((dd.gun.look === 2 ? abs(along) : along) > 3 && abs(along) < (dd.gun.reach || 100) && abs(ex * fy - ey * fx) < race.desc[b].out[2] && abs(C[ob + C_PZ] - C[o + C_PZ]) < 1.2) { out[0] |= IN_FIRE; break; } } } }
  // Mines, spread over the race, sooner with a car behind. rrr3d PlaceMine
  if (C[o + C_AMMO] > 0 && C[o + C_SHOT] === 0 && sp > 5 && C[o + C_TILE] >= 0) {
    if (A[a + AI_MINE] < 0) A[a + AI_MINE] = raceRnd(race) * 0.5;
    const lap = raceLap(race, ci); let part = lap < 0 ? 0 : clamp((lap - floor(lap) - 0.05) / 0.9, 0, 1);
    if (part > 0 && part < 1) { let near = false; for (let b = 0; b < race.n && !near; b++) if (b !== ci && C[b * CAR_N + C_DEAD] === 0) { const d = botAhead(race, ci, b); near = d < -4 && d > -30 && abs(botSide(race, b) - botSide(race, ci)) < 4; }
      part = clamp(part + (near ? 0.3 : 0) - A[a + AI_MINE], 0, 1); }
    const cnt = min(dd.mines, 3), left = cnt - min(dd.mines - C[o + C_AMMO], cnt);
    if (left - (1 - part) * cnt > 0) { out[0] |= IN_MINE; A[a + AI_MINE] = -1; }
  }
  if (race.auto[ci]) out[0] &= ~(IN_FIRE | IN_MINE | IN_BOOST); // the autopilot spends nothing
  return out;
}
