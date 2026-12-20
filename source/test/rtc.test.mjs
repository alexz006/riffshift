// node test/rtc.test.mjs [wss://host/ws]: local server, or the one at the address.
// WebRTC channel on one UDP port: two real peer connections get snapshots and drive by it.
import { createRequire } from 'node:module';
import { riders } from './riders.mjs';
import { createNet, NET_V } from '../../server/net.mjs';
import * as S from '../../server/sim.mjs';

const ndc = createRequire(new URL('../../server/', import.meta.url))('node-datachannel');
let bad = 0; const check = (ok, name, note = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${note ? '  ' + note : ''}`); if (!ok) bad++; };
const live = process.argv[2], WS = live ? createRequire(new URL('../../server/', import.meta.url))('ws') : WebSocket;
const UDP = 41790, net = live ? null : createNet({ db: riders(), tracks: [[0, 977]], addr: false, standard: { laps: 1 }, rtc: { portRangeBegin: UDP, portRangeEnd: UDP, enableIceUdpMux: true, ip: "127.0.0.1" } }), port = live ? 0 : await net.listen(0);
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), until = async (f, what, ms = 15000) => { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error('timeout: ' + what); await sleep(20); } };
// a profile of the live server, as the page opens it
async function rider() {
  if (!live) return '';
  const site = new URL(live).origin.replace(/^ws/, 'http'), r = await fetch(site + '/me', { method: 'POST', headers: { Origin: site, 'Content-Type': 'application/json', 'X-Rider': '1' }, body: '{"op":"open"}' });
  if (!r.ok) throw new Error('/me ' + r.status); return r.headers.get('set-cookie').split(';')[0];
}
function player(nick, cookie) {
  const ws = live ? new WS(live, { origin: new URL(live).origin.replace(/^ws/, "http"), headers: { Cookie: cookie } }) : new WS(`ws://127.0.0.1:${port}/`), c = { ws, nick, room: null, start: null, end: null, viaRtc: 0, viaWs: 0, ack: 0, base: 0, seq: 0, open: false, cands: [] };
  const say = (m) => ws.send(JSON.stringify(m)), bin = (u, rtc) => { if (u[0] !== 1) return; rtc ? c.viaRtc++ : c.viaWs++; const v = new DataView(u.buffer, u.byteOffset); c.base = v.getUint32(2, true); c.ack = v.getUint32(8, true); };
  c.say = say; ws.binaryType = 'arraybuffer';
  ws.onopen = () => say({ t: 'hello', v: NET_V, nick });
  ws.onmessage = (e) => {
    if (typeof e.data !== 'string') return bin(new Uint8Array(e.data), false);
    const m = JSON.parse(e.data);
    if (m.t === 'hi') {
      c.hi = m; c.pc = new ndc.PeerConnection(nick, { iceServers: [] }); c.pc.onLocalDescription((sdp) => say({ t: 'rtc', sdp }));
      c.dc = c.pc.createDataChannel('r', { unordered: true, maxRetransmits: 0 }); c.dc.onOpen(() => { c.open = true; }); c.dc.onMessage((d) => { if (typeof d !== 'string') bin(d, true); });
    }
    else if (m.t === 'rtc') c.pc.setRemoteDescription(m.sdp, 'answer');
    else if (m.t === 'ice') { c.cands.push(m.cand); c.pc.addRemoteCandidate(m.cand, m.mid); }
    else if (m.t === 'room') c.room = m;
    else if (m.t === 'load') say({ t: 'loaded', try: m.try, track: S.trackMake(m.seed, m.planet, 1, m).hash, sim: S.SIM_HASH });
    else if (m.t === 'start') c.start = m;
    else if (m.t === 'end') c.end = m;
  };
  // input by the channel: race number, the snapshot held, two ticks
  c.drive = () => { if (!c.start || c.end || !c.open) return; c.seq += 2; const o = Buffer.alloc(15); o[0] = c.start.run; o.writeUInt32LE(c.base, 1); o.writeUInt32LE(c.seq - 1, 5); o[9] = o[12] = S.IN_ACCEL; o[11] = o[14] = 255; c.dc.sendMessageBinary(o); };
  return c;
}
try {
  const a = player('One', await rider()), b = player('Two', await rider());
  await until(() => a.open && b.open, 'both channels open');
  const ports = [...a.cands, ...b.cands].map((x) => +x.split(' ')[5]);
  check(a.cands.length === 1 && b.cands.length === 1 && (live ? ports[0] === ports[1] : ports.every((p) => p === UDP) && a.cands[0].split(' ')[4] === '127.0.0.1'), 'two players open their channels; the server tells one address on the one UDP port', 'port ' + ports[0]);
  a.say({ t: 'create' }); await until(() => a.room && a.room.code, 'room'); b.say({ t: 'join', code: a.room.code }); await until(() => a.room.seats.length === 2, 'two');
  a.say({ t: 'ready', on: true }); b.say({ t: 'ready', on: true }); await until(() => a.start && b.start, 'start');
  const t = setInterval(() => { a.drive(); b.drive(); }, 33); await sleep(4000); clearInterval(t);
  check(a.viaRtc > 60 && b.viaRtc > 60 && a.viaWs + b.viaWs <= 6, 'snapshots come by the channel, not by the socket', `${a.viaRtc} and ${b.viaRtc} by the channel, ${a.viaWs + b.viaWs} by the socket`);
  check(a.ack > 100 && b.ack > 100, 'input sent by the channel is used by the server', `${a.ack} and ${b.ack} ticks`);
  // the channel is given up: the socket takes over
  const n0 = a.viaWs; a.say({ t: 'rtc' }); await sleep(1500);
  check(a.viaWs - n0 > 15, 'without the channel the snapshots go by the socket', `${a.viaWs - n0} in 1.5 s`);
  a.pc.close(); b.pc.close(); a.ws.close(); b.ws.close(); await sleep(300);
} catch (e) { console.log('FAIL ' + e.message); bad++; }
if (net) net.close(); ndc.cleanup();
console.log(bad ? bad + ' FAILED' : 'rtc: all passed'); process.exit(bad ? 1 : 0);
