// Race state as bytes, shared by server and browser.
const STATE_PARTS = ['cars', 'mines', 'shots', 'ai', 'kTorque', 'life', 'rng', 'items', 'heapContacts', 'heapExcess', 'knockouts', 'place', 'bot', 'auto', 'lapAwards', 'money'], STATE_HEAD = 8;
const stateBytes = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
function raceStateSize(race) { let n = STATE_HEAD; for (const k of STATE_PARTS) if (race[k]) n += race[k].byteLength; return n; }
// Writes the tick and every array raceStep changes.
function raceSave(race, out) {
  const size = raceStateSize(race); if (!out || out.length !== size) out = new Uint8Array(size);
  const v = new DataView(out.buffer, out.byteOffset, STATE_HEAD); v.setUint32(0, race.tick, true); v.setUint32(4, size, true);
  let at = STATE_HEAD; for (const k of STATE_PARTS) if (race[k]) { out.set(stateBytes(race[k]), at); at += race[k].byteLength; }
  return out;
}
// Load a state made by raceSave for a race with the same settings, false on a size mismatch.
function raceLoad(race, buf) {
  if (buf.length !== raceStateSize(race)) return false;
  const v = new DataView(buf.buffer, buf.byteOffset, STATE_HEAD); if (v.getUint32(4, true) !== buf.length) return false;
  race.tick = v.getUint32(0, true);
  let at = STATE_HEAD; for (const k of STATE_PARTS) if (race[k]) { const n = race[k].byteLength; stateBytes(race[k]).set(buf.subarray(at, at + n)); at += n; }
  return true;
}
// Input for consecutive ticks: the first tick's number, then buttons, steer and level for each.
const INPUT_MAX = 8;
function inputPack(seq, buttons, steer, n, level) {
  const out = new Uint8Array(4 + n * 3); new DataView(out.buffer).setUint32(0, seq, true);
  for (let i = 0; i < n; i++) { out[4 + i * 3] = buttons[i]; out[5 + i * 3] = steer[i] & 255; out[6 + i * 3] = level ? level[i] : 255; }
  return out;
}
// Fill o.seq, o.n, o.buttons, o.steer, o.level. Returns false on a wrong size.
function inputUnpack(buf, o) {
  const n = (buf.length - 4) / 3; if (!(n >= 1 && n <= INPUT_MAX) || n !== (n | 0)) return false;
  o.seq = new DataView(buf.buffer, buf.byteOffset, 4).getUint32(0, true); o.n = n;
  for (let i = 0; i < n; i++) { o.buttons[i] = buf[4 + i * 3]; o.steer[i] = buf[5 + i * 3] << 24 >> 24; o.level[i] = buf[6 + i * 3]; }
  return true;
}
// Hash of a built track.
const hashF = new Float64Array(1), hashB = new Uint8Array(hashF.buffer);
function trackHash(v, h = 0x811c9dc5) {
  if (typeof v === 'number') { hashF[0] = v; for (let i = 0; i < 8; i++) h = Math.imul(h ^ hashB[i], 16777619); }
  else if (v && typeof v === 'object') {
    if (!ArrayBuffer.isView(v) && !Array.isArray(v)) v = Object.keys(v).sort().map((k) => v[k]);
    for (let i = 0; i < v.length; i++) h = trackHash(v[i], h);
    h = trackHash(v.length, h);
  }
  return h >>> 0;
}
// Network state in 4-byte words: the tick, Float64 parts as float32, other parts unchanged.
function raceQSize(race) { let n = 1; for (const k of STATE_PARTS) if (race[k]) n += race[k].BYTES_PER_ELEMENT === 8 ? race[k].length : (race[k].byteLength + 3) >> 2; return n; }
function raceSaveQ(race, q) {
  const f = new Float32Array(q.buffer, q.byteOffset, q.length), b = stateBytes(q); let at = 1; q[0] = race.tick;
  for (const k of STATE_PARTS) { const a = race[k]; if (!a) continue; if (a.BYTES_PER_ELEMENT === 8) { f.set(a, at); at += a.length; } else { b.set(stateBytes(a), at * 4); at += (a.byteLength + 3) >> 2; } }
  return q;
}
function raceLoadQ(race, q) {
  if (q.length !== raceQSize(race)) return false;
  const f = new Float32Array(q.buffer, q.byteOffset, q.length), b = stateBytes(q); let at = 1; race.tick = q[0];
  for (const k of STATE_PARTS) { const a = race[k]; if (!a) continue; if (a.BYTES_PER_ELEMENT === 8) { a.set(f.subarray(at, at + a.length)); at += a.length; } else { stateBytes(a).set(b.subarray(at * 4, at * 4 + a.byteLength)); at += (a.byteLength + 3) >> 2; } }
  return true;
}
// The words of cur that differ from base (null: zeros) as runs of skip, count, words. Returns the end in out.
function deltaPack(cur, base, out, at) {
  const n = cur.length, b = stateBytes(cur);
  for (let i = 0; i < n;) {
    let s = 0, c = 0; while (i < n && s < 255 && cur[i] === (base ? base[i] : 0)) { i++; s++; }
    const from = i; while (i < n && c < 255 && cur[i] !== (base ? base[i] : 0)) { i++; c++; }
    if (!c && i >= n) break;
    out[at++] = s; out[at++] = c; out.set(b.subarray(from * 4, i * 4), at); at += c * 4;
  }
  return at;
}
// Fill out from base and a delta, false on a delta that does not fit.
function deltaUnpack(buf, at, base, out) {
  const n = out.length, b = stateBytes(out); let i = 0;
  if (!base) out.fill(0); else if (base !== out) out.set(base);
  while (at + 2 <= buf.length) { i += buf[at]; const c = buf[at + 1]; at += 2; if (i + c > n || at + c * 4 > buf.length) return false; b.set(buf.subarray(at, at + c * 4), i * 4); i += c; at += c * 4; }
  return at === buf.length;
}
