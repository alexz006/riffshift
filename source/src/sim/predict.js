// Client prediction: server snapshot plus the player's inputs the server has not used.
const DRIVER_BYTES = 8, PRED_HIST = 64, PRED_MAX = 30, PRED_HELD = IN_ACCEL | IN_BACK | IN_BRAKE, PRED_FADE = 4, PRED_STEADY = 2;
function predMake(race, me) {
  return { race, me, seq: 0, ack: 0, depth: 0, hb: new Uint8Array(PRED_HIST), hs: new Int8Array(PRED_HIST), hl: new Uint8Array(PRED_HIST),
    btn: new Uint8Array(race.n), steer: new Int8Array(race.n), ob: new Uint8Array(race.n), os: new Int8Array(race.n), lvl: new Uint8Array(race.n), ol: new Uint8Array(race.n).fill(255), keys: [0, 0], age: 0, held: new Uint8Array(race.n) };
}
// One step: player's input, bots by their driver, others by their last input with fading steer.
function predRun(p, b, s, l) {
  const r = p.race, age = p.age++;
  for (let i = 0; i < r.n; i++) {
    if (i === p.me) { p.btn[i] = b; p.steer[i] = s; p.lvl[i] = l; }
    else if (r.bot[i] || r.auto[i]) { botKeys(r, i, p.keys); p.btn[i] = p.keys[0]; p.steer[i] = p.keys[1]; p.lvl[i] = 255; }
    else { p.lvl[i] = p.ol[i]; p.btn[i] = p.ob[i] & PRED_HELD; p.steer[i] = round(p.os[i] * max(0, 1 - age / (PRED_FADE * (1 + p.held[i])))); }
  }
  raceStep(r, p.btn, p.steer, p.lvl);
}
// New tick with the player's input, false while the server is too far behind.
function predStep(p, b, s, l = 255) {
  if (p.seq - p.ack >= PRED_MAX) return false;
  p.seq++; p.hb[p.seq % PRED_HIST] = b; p.hs[p.seq % PRED_HIST] = s; p.hl[p.seq % PRED_HIST] = l;
  predRun(p, b, s, l); return true;
}
// Loads a snapshot and replays the unused inputs.
function predSnap(p, drivers, state, prev) {
  const r = p.race, cue = r.onCue;
  if (!raceLoadQ(r, state)) return false;
  // Particle bursts consume confirmed wear only, before input replay.
  if (r.heapContacts) (p.confirmedItems ??= new Uint8Array(r.items.length)).set(r.items);
  for (let i = 0; i < r.n; i++) { const s = drivers[i * DRIVER_BYTES + 6] << 24 >> 24; p.held[i] = abs(s - p.os[i]) <= 16 ? min(PRED_STEADY, p.held[i] + 1) : 0; p.ob[i] = drivers[i * DRIVER_BYTES + 5]; p.ol[i] = drivers[i * DRIVER_BYTES + 7]; p.os[i] = s; }
  p.ack = min(new DataView(drivers.buffer, drivers.byteOffset).getUint32(p.me * DRIVER_BYTES, true), p.seq); p.depth = drivers[p.me * DRIVER_BYTES + 4];
  r.onCue = null; p.age = 0; if (prev) prev.set(r.cars);
  for (let q = p.ack + 1; q <= p.seq; q++) { if (prev && q === p.seq) prev.set(r.cars); predRun(p, p.hb[q % PRED_HIST], p.hs[q % PRED_HIST], p.hl[q % PRED_HIST]); }
  r.onCue = cue; return true;
}
