// Network race: socket, protocol, input packets, clock rate.
const NET_V = 6, NET_KEYS = IN_ACCEL | IN_BACK | IN_BRAKE | IN_BOOST | IN_FIRE | IN_MINE;
let net = null;
const NET_RING = 16, netSay = (m) => {
  if (!net || net.ws.readyState !== 1) return;
  if (m.t === 'leave') { if (net.in) net.left = true; net.want = -1; net.track = null; net.live = false; }
  net.ws.send(JSON.stringify(m));
};
// on: load(m) gives the track, start(m, track) gives the race, event(kind, slot, value), close(why), err(code), and one function per other message type
function netOpen(url, nick, on, token) {
  if (net) netClose();
  const n = net = { url, nick, ws: null, on, lost: 0, id: 0, token: token || '', p: null, snap: null, was: null, track: null, rtt: 0, pinged: 0, oq: 0, last: 0, pc: null, dc: null, ring: [], drv: null, at: 0, ack: 0, try: 0, live: false, got: 0, want: -1, left: false, in: false };
  netWire(n); return n;
}
function netWire(n) {
  const ws = n.ws = new WebSocket(n.url), on = n.on; let hi = false; n.got = n.ok = performance.now();
  ws.binaryType = 'arraybuffer';
  ws.onopen = () => net === n && n.ws === ws && netSay({ t: 'hello', v: NET_V, nick: n.nick, token: n.token });
  ws.onclose = (e) => {
    if (net === n && n.ws === ws) netDown(n, e.code);
  };
  ws.onmessage = async (e) => {
    if (net !== n || n.ws !== ws) return;
    if (typeof e.data !== 'string') return netBin(n, e.data);
    const m = JSON.parse(e.data);
    if (m.t === 'err' && !hi) { net = null; netRtcOff(n); ws.close(); return on.close(m.code); }
    if (m.t === 'hi') { hi = true; n.id = m.id; n.token = m.token; if (n.lost && !m.room) { net = null; ws.close(); return on.close('expired'); } netRtc(n); }
    if (n.left && (m.t === 'watch' || m.t === 'room' && m.code !== null)) return;
    if (m.t === 'room') { if (n.left && !m.note) m.own = true; const me = m.code === null ? null : m.seats.find((x) => x.id === n.id); n.in = m.code !== null; if (!n.in) n.left = false; if (!me || me.state === 'lobby' || me.state === 'wait') { n.want = -1; n.track = null; n.live = false; } }
    if (m.t === 'err') on.err(m.code);
    else if (m.t === 'pong') n.rtt = performance.now() - m.n;
    else if (m.t === 'rtc') { if (n.pc) n.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }).catch(() => {}); }
    else if (m.t === 'ice') { if (n.pc) n.pc.addIceCandidate({ candidate: m.cand, sdpMid: m.mid }).catch(() => {}); }
    else if (m.t === 'load') { if (n.left) return; n.p = n.snap = null; n.want = m.try; const live = () => net === n && n.want === m.try, track = await on.load(m, live); if (live() && track) { n.track = track; netSay({ t: 'loaded', try: m.try, track: track.hash, sim: SIM_HASH }); } }
    else if (m.t === 'start') {
      if (n.left || !n.track) return;
      const race = on.start(m, n.track); n.p = predMake(race, m.slot); n.was = new Float64Array(race.cars.length); n.drv = new Uint8Array(race.n * DRIVER_BYTES);
      n.snap = null; n.ring = []; n.oq = n.at = n.ack = n.lost = 0; n.try = m.run; n.live = true; n.wait = false; n.got = n.ok = performance.now();
    }
    else { if (m.t === 'end') n.live = false; if (on[m.t]) on[m.t](m); }
  };
}
// The socket is gone: in a race, come back with the token.
function netDown(n, code) {
  netRtcOff(n); const t = performance.now();
  if (code === 4003 || code === 4004) { net = null; n.on.close(code === 4003 ? 'out' : 'restart'); return; }
  if (n.live && code !== 4001 && t - (n.lost = n.lost || t) < 30000) { n.wait = true; setTimeout(() => { if (net === n) netWire(n); }, 1500); return; }
  net = null; n.on.close(n.lost ? 'expired' : '');
}
// Unreliable channel for snapshots and input.
function netRtc(n) {
  try {
    const pc = n.pc = new RTCPeerConnection(), dc = pc.createDataChannel('r', { ordered: false, maxRetransmits: 0 });
    dc.binaryType = 'arraybuffer'; dc.onopen = () => { if (n.pc === pc) n.dc = dc; }; dc.onclose = () => { if (n.dc === dc) n.dc = null; }; dc.onmessage = (e) => netBin(n, e.data);
    pc.createOffer().then((o) => pc.setLocalDescription(o)).then(() => netSay({ t: 'rtc', sdp: pc.localDescription.sdp })).catch(() => {});
  } catch (e) {}
}
function netRtcOff(n) { const pc = n.pc; n.pc = n.dc = null; if (pc) pc.close(); }
// Reads events or a snapshot delta.
function netBin(n, data) {
  const u = new Uint8Array(data), v = new DataView(u.buffer, u.byteOffset, u.byteLength), p = n.p; if (!p) return;
  if (u[0] === 2) { for (let i = 0; i < u[7]; i++) n.on.event(u[8 + i * 10], u[9 + i * 10], v.getFloat64(10 + i * 10, true)); return; }
  if (u[0] !== 1 || u[1] !== n.try) return;
  const tick = v.getUint32(2, true), back = v.getUint16(6, true), cars = p.race.n; if (tick <= n.at) return;
  const base = back ? n.ring.find((x) => x.t === tick - back) : null; if (back && !base) { n.ack = 0; return; }
  const e = n.ring.length < NET_RING ? { t: 0, q: new Uint32Array(raceQSize(p.race)) } : n.ring.shift();
  e.t = deltaUnpack(u, 13 + cars * 3, base && base.q, e.q) ? tick : 0; n.ring.push(e); if (!e.t) return;
  n.at = n.ack = tick; n.snap = e; n.got = performance.now(); n.drv.set(u.subarray(8, 13), p.me * DRIVER_BYTES);
  const a = v.getUint32(8, true); if (a !== n.sa) { n.sa = a; n.moved = true; } // the server took more input
  for (let i = 0; i < cars; i++) { n.drv[i * DRIVER_BYTES + 5] = u[13 + i * 3]; n.drv[i * DRIVER_BYTES + 6] = u[14 + i * 3]; n.drv[i * DRIVER_BYTES + 7] = u[15 + i * 3]; }
}
function netClose() { const n = net; net = null; if (n) { netRtcOff(n); n.ws.close(); } }
// A packet: race number, the snapshot held, then the last ticks the server has not used, up to INPUT_MAX.
function netFlush() {
  const n = net, p = n.p, k = min(INPUT_MAX, p.seq, max(n.oq, p.seq - p.ack)); n.oq = 0; if (!k || n.wait) return;
  const o = new Uint8Array(9 + k * 3), v = new DataView(o.buffer); o[0] = n.try; v.setUint32(1, n.ack, true); v.setUint32(5, p.seq - k + 1, true);
  for (let i = 0; i < k; i++) { const q = (p.seq - k + 1 + i) % PRED_HIST; o[9 + i * 3] = p.hb[q]; o[10 + i * 3] = p.hs[q] & 255; o[11 + i * 3] = p.hl[q]; }
  if (n.dc && n.dc.readyState === 'open') n.dc.send(o); else if (n.ws.readyState === 1) n.ws.send(o);
}
// One predicted tick with the player's input.
// Check before reading the input whether a step will be taken.
function netReady() { const p = net && net.p; if (!p) return false; if (!net.live || p.seq - p.ack < PRED_MAX) return true; netFlush(); return false; }
function netStep(b, s, l = 255) {
  const n = net, p = n && n.p; if (!p) return false;
  if (!n.live) { p.ack = p.seq; return predStep(p, b, s, l); } // after the end the race runs on here, without the server
  if (!predStep(p, b, s, l)) { netFlush(); return false; }
  if (++n.oq > 1 || b !== n.last) netFlush();
  n.last = b; return true;
}
// Takes the newest snapshot, if one came.
function netSync(prev) {
  const n = net, p = n.p, e = n.snap, t = performance.now();
  if (t - n.pinged > 1000) { n.pinged = t; netSay({ t: 'ping', n: round(t) }); }
  // quiet = time without a snapshot or without the server taking input
  if (!p || p.seq - p.ack < PRED_MAX || n.moved) { n.ok = t; n.moved = false; }
  const quiet = n.live ? t - min(n.got, n.ok) : 0;
  // a failing channel: back to the socket
  if (quiet > 1000 && n.dc) { netRtcOff(n); netSay({ t: 'rtc' }); }
  // three quiet seconds: reconnect
  if (quiet > 3000 && n.ws.readyState < 2) { const ws = n.ws; ws.onclose = null; ws.close(); netDown(n, 0); return false; }
  if (!p || !e) return false;
  n.snap = null; n.was.set(p.race.cars);
  return predSnap(p, n.drv, e.q, prev);
}
// Clock rate that keeps two to four inputs waiting on the server.
const netRate = () => { const p = net && net.p; return !p ? 1 : p.depth < 2 ? 1.03 : p.depth > 4 ? 0.97 : 1; };
