// Race server: sessions, rooms and the race loop over WebSocket. Messages: README.md
import { createServer } from 'node:http';
import { randomBytes, randomInt } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { createServerMatch, DRIVER_BYTES } from './match.mjs';
import { pointsOf } from './score.mjs';
import { keyOf } from './me.mjs';
import { circuitCache } from './circuits.mjs';
import { TRACK_LIMITS, trackMake, inputUnpack, deltaPack, fitPlanetCar as carFit, SIM_HASH, SIM_HZ, PLANETS, CAR_TYPES, rivalCars, DIFFICULTY, INPUT_MAX, MUSTANG_POINTS, netDesc } from './sim.mjs';

export const NET_V = 7, MSG_SNAP = 1, MSG_EVENTS = 2;
// bytes, messages a second, cars, ms to get ready, to load and to sit idle, starts missed in a row, steps of catch-up, ticks per snapshot, rooms in a list, races at once
export const LIMITS = { json: 4096, input: 64, rate: 80, cars: 8, ready: 60000, load: 20000, idle: 300000, missed: 2, catchUp: 4, snap: 3, list: 30, races: 10,
  // ms a lost racer keeps the car, total connections and rooms, limits per minute for one address (connections, rooms, wrong codes), unsent bytes that skip snapshots, ms of that before the close
  reserve: 30000, conns: 400, rooms: 200, perMin: [8, 3, 5], slow: 65536, slowFor: 5000 };
// Quick Race and the defaults of a new room, planet -1: the server draws one
export const STANDARD = { len: TRACK_LIMITS.len[0], wid: TRACK_LIMITS.wid[1], open: false, planet: -1, laps: 3, players: 8, level: 1, bots: -1 };
const RING = 16, NICK = /^[A-Za-z0-9 _-]{3,16}$/, CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', STEP = 1000 / SIM_HZ, PAINTS = 8, MUSTANG = CAR_TYPES.findIndex((c) => c.id === 'mustang');
// One seed per layout, in form order. All twelve fit every room size on each planet.
const CIRCUIT_SEEDS = [5862, 22471, 14655, 146488950, 4885, 3908, 31337, 112929568, 18563, 20261207, 8793, 454781130];
const TRACKS = PLANETS.flatMap((_, planet) => CIRCUIT_SEEDS.map((seed) => [planet, seed]));
// what a room's maker may set
const SET = {
  len: v => Number.isInteger(v) && v >= TRACK_LIMITS.len[0] && v <= TRACK_LIMITS.len[1],
  wid: v => Number.isInteger(v) && v >= TRACK_LIMITS.wid[0] && v <= TRACK_LIMITS.wid[1],
  bots: (v) => Number.isInteger(v) && v >= -1 && v < LIMITS.cars, open: (v) => typeof v === 'boolean', planet: (v) => Number.isInteger(v) && v >= -1 && v < PLANETS.length, laps: (v) => [1, 3, 5, 8].includes(v), players: (v) => Number.isInteger(v) && v >= 2 && v <= LIMITS.cars, level: (v) => Number.isInteger(v) && v >= 0 && v < DIFFICULTY.length };

// opts: db (players' book: enter, add; plain or promised answers), server (http.Server), origins (allowed Origin values), tracks ([[planet, seed]]), standard (settings), races (limit), now (clock, ms), timer (false: the host calls pump), lag (tests), addr (false: no limits by address), proxy (true: address from X-Real-IP), rtc (true or { ip, ...PeerConnection options }: snapshots and input over an unreliable WebRTC channel)
export function createNet(opts) {
  const db = opts.db;
  const now = opts.now || (() => performance.now()), origins = opts.origins || null, lag = opts.lag || null;
  const standard = { ...STANDARD, ...opts.standard }, maxRaces = opts.races || LIMITS.races;
  // Prewarm Quick Race. A custom build starts only when the room has a race slot.
  const custom = circuitCache(maxRaces, LIMITS.load);
  const tracks = (opts.tracks || TRACKS).map(([planet, seed]) => ({ planet, seed, track: trackMake(seed, planet, 1, standard) }));
  const sessions = new Map(), rooms = new Map(), conns = new Set(), handlers = {}, waiting = [];
  const inp = { seq: 0, n: 0, buttons: new Uint8Array(INPUT_MAX), steer: new Int8Array(INPUT_MAX), level: new Uint8Array(INPUT_MAX) };
  const addr = new Map(), hist = new Uint32Array(256); // turns by length, 0.25 ms a cell
  let worst = 0, late = 0;
  const held = new Set(); // devices whose profile is being changed
  let opening = 0, draining = false, drained = null, ids = 0, lagSeed = 1, checked = 0, ndc = null, pack = new Uint8Array(0), pv = null;
  const drv = new Uint8Array(LIMITS.cars * DRIVER_BYTES), rtc = opts.rtc === true ? {} : opts.rtc || null;
  if (rtc) import('node-datachannel').then((m) => { ndc = m.default; }, () => {});

  const http = opts.server || createServer((req, res) => { res.writeHead(426); res.end(); });
  const wss = new WebSocketServer({ noServer: true, maxPayload: LIMITS.json });
  http.on('upgrade', (req, sock, head) => {
    const ip = opts.proxy ? String(req.headers['x-real-ip'] || '') : req.socket.remoteAddress;
    if (origins && !origins.includes(req.headers.origin)) { sock.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
    if (conns.size + opening >= LIMITS.conns) { sock.end('HTTP/1.1 503 Service Unavailable\r\n\r\n'); return; }
    if (!count(ip, 0)) { sock.end('HTTP/1.1 429 Too Many Requests\r\n\r\n'); return; }
    const off = () => sock.destroy(), on = (me, broken) => { opening--; sock.off('error', off); wss.handleUpgrade(req, sock, head, (ws) => open(ws, ip, me, broken)); };
    opening++; sock.on('error', off);
    (async () => db.enter(keyOf(req)))().then((me) => on(me, false), (e) => { console.error('profile:', e.message); on(null, true); });
  });
  // a minute's count for an address: 0 connections, 1 rooms, 2 wrong codes
  const mine = (ip) => { const t = now(); let a = addr.get(ip); if (!a || t - a.at >= 60000) addr.set(ip, a = { at: t, n: [0, 0, 0] }); return a; };
  const over = (ip, k) => opts.addr !== false && mine(ip).n[k] >= LIMITS.perMin[k];
  const count = (ip, k) => opts.addr === false || ++mine(ip).n[k] <= LIMITS.perMin[k];

  // ---- connections: limits before parsing, the test network
  function open(ws, ip, me, broken) {
    const c = { ws, ip, me, broken, slowAt: 0, s: null, win: 0, n: 0, rx: [], tx: [], lag: null, pc: null, dc: null, offers: 0 };
    conns.add(c);
    ws.on('message', (data, bin) => incoming(c, data, bin));
    ws.on('close', () => { conns.delete(c); rtcOff(c); if (c.s && c.s.c === c) gone(c.s); });
    ws.on('error', () => {}); ws.on('pong', () => { c.ponged = true; });
  }
  function incoming(c, data, bin) {
    const t = now(); if (t - c.win >= 1000) { c.win = t; c.n = 0; }
    if (++c.n > LIMITS.rate || (bin && data.length > LIMITS.input)) return c.ws.close(1008);
    queue(c, 'up', () => receive(c, data, bin), data.length, bin);
  }
  const rtcOff = (c) => { const pc = c.pc; c.pc = c.dc = null; if (pc) try { pc.close(); } catch {} };
  const rint = opts.rint || randomInt; // circuit, race seed and grid fixed by tests
  const rnd = () => { lagSeed = (Math.imul(lagSeed, 1103515245) + 12345) | 0; return (lagSeed >>> 8) / 16777216; };
  // Release delayed messages in order. A lost segment (lag.loss) comes lag.back ms later, or never for loose data with lag.free.
  function queue(c, dir, fn, size, loose) {
    const L = c.lag || lag, q = dir === 'up' ? c.rx : c.tx;
    if (!L && !q.length) return fn();
    const lost = L && L.loss && rnd() < 1 - (1 - L.loss) ** Math.ceil(size / (L.mss || 1400));
    if (lost) L.hit = (L.hit || 0) + 1;
    if (lost && L.free && loose) return;
    q.push(now() + (L && L.jitter ? rnd() * L.jitter : 0) + (lost ? L.back : 0), fn);
  }
  function release(c, dir, t) {
    const L = c.lag || lag, q = dir === 'up' ? c.rx : c.tx, d = L ? L[dir] || 0 : 0;
    while (q.length && q[0] + d <= t) { const fn = q[1]; q.splice(0, 2); fn(); }
  }
  // loose data over the WebRTC channel when open
  const send = (c, data, loose) => { if (c) queue(c, 'down', () => {
    if (loose && c.dc) try { if (c.dc.isOpen() && c.dc.sendMessageBinary(data)) return; } catch {}
    if (c.ws.readyState !== 1) return;
    // slow reader: skip snapshots, close after the limit
    if (loose && c.ws.bufferedAmount > LIMITS.slow) { c.slowAt = c.slowAt || now(); if (now() - c.slowAt >= LIMITS.slowFor) c.ws.close(4002); return; }
    if (loose) c.slowAt = 0;
    c.ws.send(data);
  }, data.length, loose); };
  const tell = (s, m) => send(s.c, JSON.stringify(m));
  const err = (s, code) => tell(s, { t: 'err', code });
  const bad = (c) => c.ws.close(1008);

  function receive(c, data, bin) {
    const s = c.s;
    if (bin) {
      // race number, the snapshot the client holds, then the input
      if (!s || data.length < 12 || !inputUnpack(data.subarray(5), inp)) return bad(c);
      if (!s.put || data[0] !== s.run) return;
      s.base = data.readUInt32LE(1);
      for (let i = 0; i < inp.n; i++) s.put(inp.seq + i, inp.buttons[i], inp.steer[i], inp.level[i]);
      return;
    }
    let m; try { m = JSON.parse(data.toString()); } catch { return bad(c); }
    if (!m || typeof m !== 'object' || Array.isArray(m)) return bad(c);
    if (!s) return m.t === 'hello' ? hello(c, m) : bad(c);
    const h = Object.hasOwn(handlers, m.t) ? handlers[m.t] : null;
    if (h) h(s, m); else bad(c);
  }

  // ---- sessions
  const forget = (s) => { sessions.delete(s.token); if (s.old) sessions.delete(s.old); };
  const nickKeep = (s) => { (async () => db.nick(s.me.id, s.nick))().catch((e) => console.error('nick not saved:', e.message)); };
  function hello(c, m) {
    c.out = m.v !== NET_V; if (c.out) return send(c, JSON.stringify({ t: 'err', code: 'version' }));
    if (!c.me) return send(c, JSON.stringify({ t: 'err', code: c.broken ? 'base' : 'profile' }));
    let s = typeof m.token === 'string' ? sessions.get(m.token) : null;
    if (s && (s.me.id !== c.me.id || s.me.device !== c.me.device)) s = null; // accept a token only from its own device
    if (!s) {
      if (typeof m.nick !== 'string' || !NICK.test(m.nick)) return send(c, JSON.stringify({ t: 'err', code: 'nick' }));
      s = { id: ++ids, nick: m.nick, token: randomBytes(16).toString('hex'), c: null, room: null, state: '', ready: false, ok: false, slot: -1, put: null, base: 0, run: 0, car: 0, paint: ids % PAINTS, since: 0, missed: 0 };
      sessions.set(s.token, s);
    } else {
      if (s.c) { const old = s.c; old.s = null; old.ws.close(4001); } // one connection a session
      const other = m.token === s.token ? s.old : s.token; if (other) sessions.delete(other);
      s.old = m.token; s.token = randomBytes(16).toString('hex'); sessions.set(s.token, s); // keep the used token valid until the new one is used
    }
    s.c = c; c.s = s; s.me = c.me; s.lost = 0; nickKeep(s);
    tell(s, { t: 'hi', v: NET_V, earned: s.me.earned, id: s.id, nick: s.nick, token: s.token, sim: SIM_HASH, room: !!s.room });
    const r = s.room; if (!r) return;
    if (s.state === 'load' && r.pick.track) tell(s, loadMsg(r));
    if (s.state === 'race') { s.put = r.match.bind(s.slot); s.base = 0; tell(s, startMsg(r, s)); if (r.scores[s.slot]) tell(s, { ...r.scores[s.slot], earned: s.me.earned }); }
    roomTell(r);
  }
  // Connection lost: a racer keeps the car for LIMITS.reserve, others leave.
  function gone(s) {
    s.c = null;
    if (s.state === 'race') { s.room.match.unbind(s.slot); s.put = null; s.lost = now(); roomTell(s.room); return; }
    leave(s); forget(s);
  }

  // ---- players
  const all = () => new Set(sessions.values()), racing = (s) => s.ready || s.state === 'load' || s.state === 'race';
  const may = (s, type) => type !== MUSTANG || s.me.earned >= MUSTANG_POINTS;
  // player already racing in another session, a lost one of the same device gives up its place
  function elsewhere(s) {
    for (const x of all()) if (x !== s && x.me.id === s.me.id && racing(x)) { if (x.c || x.me.device !== s.me.device) return true; leave(x); forget(x); }
    return false;
  }
  // Close everything of signed out devices and cancel their race points.
  function signOut(ids) {
    const off = new Set(ids); if (!off.size) return;
    for (const s of all()) if (off.has(s.me.device)) { if (s.state === 'race') s.room.riders[s.slot] = 0; if (s.c) s.c.s = null; s.c = null; leave(s); forget(s); }
    for (const c of conns) if (c.me && off.has(c.me.device)) { c.me = null; rtcOff(c); c.ws.close(4003); }
  }
  // Write the points of a finish and send them to every page of the player.
  async function pay(r, slot, mask) {
    const id = r.riders[slot], points = pointsOf(mask), scores = r.scores; if (!id) return;
    const s = r.racers.find((x) => x.slot === slot), run = s && s.run; let earned = 0, saved = true;
    if (points) try { earned = await db.add(id, points); } catch (e) { saved = false; console.error('points not saved:', e.message); }
    for (const c of conns) if (c.me && c.me.id === id) { if (saved && points) c.me.earned = earned; if (c.s && c.s !== s) tell(c.s, { t: 'me', earned: c.me.earned }); }
    if (s) tell(s, scores[slot] = { t: 'score', run, mask, points, earned: saved && points ? earned : s.me.earned, saved }); // kept for a return before the end
  }

  // ---- rooms
  function roomTell(r, note) {
    const seats = r.members.map((x) => ({ id: x.id, nick: x.nick, state: x.state, ready: x.ready, on: !!x.c, car: carFit(x.car, r.pick.planet), paint: x.paint }));
    const m = { t: 'room', code: r.code, phase: r.phase, try: r.tryId, left: r.minute ? Math.max(0, Math.ceil(r.minute - now())) : 0, queue: waiting.indexOf(r) + 1,
      paused: r.phase === 'race' && !r.racers.some((x) => x.c), update: draining, quick: r.quick, set: r.set, planet: r.pick.planet, seed: r.pick.seed, seats, note };
    for (const s of r.members) tell(s, m);
  }
  // next circuit: the set planet or any
  function draw(r) { const fit = tracks.filter((t) => t.planet === r.set.planet), list = fit.length ? fit : tracks; r.pick = list[rint(list.length)]; }
  function roomMake(set, quick) {
    let code; do { code = Array.from({ length: 5 }, () => CODE[randomInt(CODE.length)]).join(''); } while (rooms.has(code));
    const r = { code, set, quick, members: [], racers: [], phase: 'lobby', minute: 0, tryId: 0, match: null, pick: null };
    draw(r); rooms.set(code, r); return r;
  }
  // Drop a room nobody can return to.
  function drop(r) {
    if (r.members.some((x) => x.c || x.state === 'race')) return false;
    for (const x of r.members) { x.room = null; forget(x); }
    unqueue(r); rooms.delete(r.code); return true;
  }
  const unqueue = (r) => { const i = waiting.indexOf(r); if (i < 0) return; waiting.splice(i, 1); for (const x of waiting.slice(i)) roomTell(x); };
  function enter(s, r) { s.room = r; s.ready = false; s.missed = 0; s.since = now(); s.state = r.phase === 'lobby' ? 'lobby' : 'wait'; r.members.push(s); roomTell(r); }
  function leave(s, note) {
    const r = s.room; if (!r) return;
    if (s.state === 'race') r.match.unbind(s.slot);
    r.members.splice(r.members.indexOf(s), 1); r.racers = r.racers.filter((x) => x !== s);
    s.room = null; s.state = ''; s.ready = false; s.slot = -1; s.put = null;
    if (note !== undefined) tell(s, { t: 'room', code: null, note });
    if (drop(r)) return;
    if (r.phase !== 'lobby' && !r.racers.length) return lobby(r); // every racer left: no result
    if ((r.phase === 'queue' || r.phase === 'load') && !r.set.bots && r.racers.length < 2) return lobby(r, 'duel');
    if (r.phase === 'load' && r.racers.every((x) => x.ok)) return begin(r);
    if (r.phase === 'lobby' && !r.set.bots && r.members.length === 1) r.members[0].ready = false;
    if (r.phase === 'lobby' && rule(r)) return;
    roomTell(r);
  }
  // Start rule: all ready start at once, half or more ready start a one minute timer, none ready cancels it.
  function rule(r) {
    let ready = 0; for (const s of r.members) if (s.ready) ready++;
    if (!ready || draining || (r.set.bots === 0 && ready < 2)) { r.minute = 0; return false; }
    if (ready === r.members.length || (r.minute && now() >= r.minute)) { fix(r); return true; }
    if (!r.minute && 2 * ready >= r.members.length) r.minute = now() + LIMITS.ready;
    return false;
  }
  const busy = () => { let n = 0; for (const r of rooms.values()) if (r.phase === 'load' || r.phase === 'race') n++; return n; };
  // Fix the roster: ready players race, others wait. Queue the room when over the race limit.
  function fix(r) {
    r.minute = 0; r.racers = r.members.filter((s) => s.ready); r.phase = 'queue';
    const out = [];
    for (const s of r.members) { s.state = s.ready ? 'load' : 'wait'; s.missed = s.ready ? 0 : s.missed + 1; s.ready = false; s.ok = false; if (s.missed >= LIMITS.missed) out.push(s); }
    for (const s of out) leave(s, 'idle');
    if (busy() < maxRaces && !waiting.length) return load(r);
    waiting.push(r); roomTell(r);
  }
  function load(r) {
    r.phase = 'load'; r.tryId++; r.until = now() + LIMITS.load; r.seed = rint(0x7fffffff);
    const attempt = r.tryId;
    const live = () => rooms.get(r.code) === r && r.phase === 'load' && r.tryId === attempt;
    const publish = () => {
      for (const s of r.racers) tell(s, loadMsg(r));
      roomTell(r);
    };
    if (r.set.len === standard.len && r.set.wid === standard.wid) return publish();
    // Copy the prebuilt entry shared with other rooms.
    r.pick = { planet: r.pick.planet, seed: r.pick.seed };
    roomTell(r);
    custom.get(r.pick, r.set).then(track => {
      if (!live()) return;
      r.pick.track = track;
      publish();
    }, () => { if (live()) lobby(r, 'load'); });
  }
  const loadMsg = (r) => ({ t: 'load', len: r.set.len, wid: r.set.wid, try: r.tryId, planet: r.pick.planet, seed: r.pick.seed });
  const startMsg = (r, s) => ({ t: 'start', len: r.set.len, wid: r.set.wid, try: r.tryId, run: s.run, planet: r.pick.planet, seed: r.pick.seed, race: r.seed, laps: r.set.laps, level: r.set.level, types: r.types, paints: r.paints, bots: r.bots, grid: r.grid, slot: s.slot, names: r.names });
  // Build the race of those who confirmed the track.
  function begin(r) {
    const go = r.racers.filter((s) => s.ok && may(s, s.car));
    for (const s of r.racers) if (!go.includes(s)) { s.state = 'wait'; s.slot = -1; }
    r.racers = go;
    if (!go.length) return lobby(r, 'load');
    if (!r.set.bots && go.length < 2) return lobby(r, 'duel');
    const T = r.pick, cars = r.set.bots < 0 ? LIMITS.cars : Math.min(LIMITS.cars, go.length + r.set.bots);
    // people in the first slots at the back of the grid in drawn order, bots in front
    const k = r.racers.length, order = r.racers.map((_, i) => i);
    for (let i = k - 1; i > 0; i--) { const j = rint(i + 1), t = order[i]; order[i] = order[j]; order[j] = t; }
    r.racers.forEach((s, i) => { s.slot = i; });
    r.grid = Array.from({ length: cars }, (_, i) => (i < k ? cars - k + order[i] : i - k));
    r.types = r.racers.map(s => carFit(s.car, T.planet)).concat(rivalCars(T.planet, cars - k, r.seed));
    r.paints = Array.from({ length: cars }, (_, i) => i % PAINTS);
    for (const s of r.racers) r.paints[s.slot] = s.paint;
    r.bots = r.types.map(() => 1); r.names = r.types.map(() => null);
    for (const s of go) { r.bots[s.slot] = 0; r.names[s.slot] = s.nick; }
    r.scores = []; r.riders = go.map((s) => s.me.id);
    r.match = createServerMatch({ score: r.quick, track: r.pick.track, seed: r.seed, cars, laps: r.set.laps, level: r.set.level, desc: r.types.map(netDesc), bots: r.bots, grid: r.grid });
    r.phase = 'race'; r.last = now(); r.acc = 0; r.ring = [];
    for (const s of go) { s.state = 'race'; s.base = 0; s.run = s.run % 255 + 1; s.put = r.match.bind(s.slot); tell(s, startMsg(r, s)); }
    roomTell(r);
  }
  // Back to the lobby: clear ready, draw the next circuit.
  function lobby(r, note) {
    unqueue(r); r.phase = 'lobby'; r.match = null; r.racers = []; r.minute = 0; draw(r);
    for (const s of r.members.slice()) {
      s.state = 'lobby'; s.ready = false; s.slot = -1; s.put = null; s.since = now();
      if (!s.c) { r.members.splice(r.members.indexOf(s), 1); s.room = null; forget(s); }
    }
    if (r.members.length) roomTell(r, note); else rooms.delete(r.code);
  }
  // settings from a message: base ones plus valid given fields, or null
  function setOf(m, base) {
    const set = { ...base };
    for (const k in SET) if (m[k] !== undefined) { if (!SET[k](m[k])) return null; set[k] = m[k]; }
    return set;
  }
  // check the limits for a new room
  const room = (s) => rooms.size < LIMITS.rooms && count(s.c.ip, 1);
  handlers.create = (s, m) => {
    const set = setOf(m, standard);
    if (s.room || !set) return err(s, s.room ? 'state' : 'set');
    if (!room(s)) return err(s, 'limit');
    enter(s, roomMake(set, false));
  };
  // Apply the maker's room changes and clear everybody's ready.
  handlers.set = (s, m) => {
    const r = s.room; if (!r || r.quick || r.phase !== 'lobby' || r.minute || r.members[0] !== s) return err(s, 'state');
    const set = setOf(m, r.set); if (!set || set.players < r.members.length) return err(s, 'set');
    const changePlanet = set.planet !== r.set.planet;
    r.set = set; if (changePlanet) draw(r);
    for (const x of r.members) x.ready = false;
    roomTell(r);
  };
  handlers.join = (s, m) => {
    if (s.room) return err(s, 'state');
    const r = typeof m.code === 'string' ? rooms.get(m.code.toUpperCase()) : null;
    if (over(s.c.ip, 2)) return err(s, 'limit');
    if (!r) { count(s.c.ip, 2); return err(s, 'code'); }
    if (r.members.length >= r.set.players) return err(s, 'full');
    enter(s, r);
  };
  // Quick Race: fullest open lobby, else a choice between a racing room and an own one.
  // leave: move the player from the present room
  handlers.quick = (s, m) => {
    const from = m.leave === true ? s.room : null;
    if (s.room && !from) return err(s, 'state');
    let best = null, racing = null;
    for (const r of rooms.values()) if (r !== from && r.quick && r.members.length < r.set.players) {
      if (r.phase !== 'lobby') { if (r.racers.some((x) => x.c)) racing = racing || r; }
      else if (!best || r.members.length > best.members.length) best = r;
    }
    if (best && m.own !== true) { leave(s); return enter(s, best); }
    if (racing && m.own !== true) return tell(s, { t: 'quick', code: racing.code, people: racing.members.length });
    if (rooms.size - (from && from.members.length === 1 ? 1 : 0) >= LIMITS.rooms || !count(s.c.ip, 1)) return err(s, 'limit');
    leave(s); enter(s, roomMake({ ...standard, open: true }, true));
  };
  handlers.rooms = (s) => {
    const list = [];
    for (const r of rooms.values()) if (r.set.open && list.length < LIMITS.list) list.push({ code: r.code, phase: r.phase, people: r.members.length, quick: r.quick, ...r.set, planet: r.pick.planet });
    tell(s, { t: 'rooms', list });
  };
  handlers.nick = (s, m) => {
    if (typeof m.nick !== 'string' || !NICK.test(m.nick)) return err(s, 'nick');
    if (s.ready || s.state === 'load' || s.slot >= 0) return err(s, 'state');
    s.nick = m.nick; nickKeep(s); if (s.room) roomTell(s.room);
  };
  handlers.car = (s, m) => {
    if (!Number.isInteger(m.type) || m.type < 0 || m.type >= CAR_TYPES.length || !Number.isInteger(m.paint) || m.paint < 0 || m.paint >= PAINTS) return bad(s.c);
    if (s.state === 'load' || s.slot >= 0) return err(s, 'state');
    if (!may(s, m.type)) return err(s, 'car');
    s.car = m.type; s.paint = m.paint; if (s.room) roomTell(s.room);
  };
  handlers.leave = (s) => { if (s.room) leave(s, ''); };
  handlers.ready = (s, m) => {
    const r = s.room; if (!r || typeof m.on !== 'boolean') return err(s, 'state');
    if (r.phase === 'queue' && s.state === 'load' && !m.on) return lobby(r, 'cancel'); // Cancel in the queue
    if (r.phase !== 'lobby') return err(s, 'state');
    if (m.on && !r.set.bots && r.members.length < 2) return err(s, 'duel');
    if (m.on && !may(s, s.car)) return err(s, 'car');
    if (m.on && (held.has(s.me.device) || elsewhere(s))) return err(s, 'busy');
    s.ready = m.on; s.since = now(); if (!rule(r)) roomTell(r);
  };
  handlers.loaded = (s, m) => {
    const r = s.room; if (!r || r.phase !== 'load' || s.state !== 'load' || m.try !== r.tryId) return; // ignore a late answer
    if (!r.pick.track) return;
    if (m.sim !== SIM_HASH || m.track !== r.pick.track.hash) { err(s, 'version'); leave(s, 'version'); return; }
    s.ok = true; if (r.racers.every((x) => x.ok)) begin(r);
  };
  // WebRTC offer from the client, no sdp: drop the channel
  handlers.rtc = (s, m) => {
    const c = s.c; rtcOff(c);
    if (!ndc || typeof m.sdp !== 'string' || ++c.offers > 3) return;
    const { ip, ...o } = rtc, pc = c.pc = new ndc.PeerConnection('p' + s.id, { iceServers: [], ...o }), say = (x) => send(c, JSON.stringify(x));
    pc.onLocalDescription((sdp) => say({ t: 'rtc', sdp }));
    // with rtc.ip replace every server address by it
    const told = new Set();
    pc.onLocalCandidate((cand, mid) => { const x = ip ? cand.replace(/^((?:a=)?candidate:)\S+( \d+ \S+ \d+ )\S+/, '$11$2' + ip) : cand; const key = x.split(' ').slice(4, 6).join(); if (!told.has(key)) { told.add(key); say({ t: 'ice', cand: x, mid }); } });
    pc.onDataChannel((dc) => { if (c.pc !== pc) return; c.dc = dc; dc.onClosed(() => { if (c.dc === dc) c.dc = null; }); dc.onMessage((data) => { if (typeof data !== 'string') incoming(c, data, true); }); });
    try { pc.setRemoteDescription(m.sdp, 'offer'); } catch { rtcOff(c); }
  };
  handlers.ping = (s, m) => { if (Number.isSafeInteger(m.n)) tell(s, { t: 'pong', n: m.n }); else bad(s.c); };

  // ---- race loop: fixed steps from an accumulator, snapshots and final events to the room
  const cast = (r, data) => { for (const s of r.racers) send(s.c, data); };
  // Send each racer the words that differ from the snapshot it holds.
  function snap(r) {
    const m = r.match, n = m.slots, e = r.ring.length < RING ? { tick: 0, q: new Uint32Array(m.qSize) } : r.ring.shift();
    e.tick = m.tick; m.q(e.q); r.ring.push(e); m.drivers(drv);
    if (pack.length < 64 + m.qSize * 6) { pack = new Uint8Array(64 + m.qSize * 6); pv = new DataView(pack.buffer); }
    for (const s of r.racers) if (s.c) {
      const base = s.base ? r.ring.find((x) => x.tick === s.base && x !== e) : null, o = s.slot * DRIVER_BYTES;
      // race number, tick, ticks back to the base (0: none), the racer's used input and queue, everybody's buttons, steer and level
      pack[0] = MSG_SNAP; pack[1] = s.run; pv.setUint32(2, e.tick, true); pv.setUint16(6, base ? e.tick - base.tick : 0, true); pack.set(drv.subarray(o, o + 5), 8);
      for (let i = 0; i < n; i++) { pack[13 + i * 3] = drv[i * DRIVER_BYTES + 5]; pack[14 + i * 3] = drv[i * DRIVER_BYTES + 6]; pack[15 + i * 3] = drv[i * DRIVER_BYTES + 7]; }
      send(s.c, Buffer.from(pack.subarray(0, deltaPack(e.q, base && base.q, pack, 13 + n * 3))), true);
    }
  }
  // race number, tick, count, then kind, slot and value of each event
  function eventsMsg(r, ev) {
    const k = ev.length / 3, out = Buffer.allocUnsafe(8 + k * 10);
    out[0] = MSG_EVENTS; out.writeUInt16LE(r.tryId & 65535, 1); out.writeUInt32LE(r.match.tick, 3); out[7] = k;
    for (let i = 0; i < k; i++) { out[8 + i * 10] = ev[i * 3]; out[9 + i * 10] = ev[i * 3 + 1]; out.writeDoubleLE(ev[i * 3 + 2], 10 + i * 10); }
    return out;
  }
  const places = (r) => r.match.result().map((x) => ({ ...x, nick: r.names[x.slot] }));
  function race(r, t) {
    const m = r.match, due = r.acc + t - r.last, most = LIMITS.catchUp * STEP;
    if (due > most) late += Math.floor((due - most) / STEP); // ticks the race is behind the clock
    r.acc = Math.min(due, most); r.last = t;
    while (r.acc >= STEP && !m.over) {
      r.acc -= STEP;
      const ev = m.step();
      for (const [slot, mask] of m.scored) pay(r, slot, mask);
      if (ev.length) cast(r, eventsMsg(r, ev));
      if (m.tick % LIMITS.snap === 0 || m.over) snap(r);
      // once a second: lap and order for those waiting
      if (m.tick % SIM_HZ === 0 && r.members.length > r.racers.length) { const w = { t: 'watch', lap: m.lap(), laps: r.set.laps, order: places(r) }; for (const s of r.members) if (s.state === 'wait') tell(s, w); }
    }
    if (!m.over) return;
    const result = places(r);
    for (const s of r.members) tell(s, { t: 'end', try: r.tryId, result });
    lobby(r);
  }
  function pump() { const t0 = performance.now(); turnOnce(); const d = performance.now() - t0; hist[Math.min(255, (d * 4) | 0)]++; if (d > worst) worst = d; }
  // One turn of the server: delayed input, room deadlines, race steps, the queue, delayed output.
  function turnOnce() {
    const t = now(), idle = t - checked >= 1000; if (idle) checked = t;
    for (const c of conns) release(c, 'up', t);
    for (const r of rooms.values()) {
      if (r.phase === 'race') {
        for (const s of r.racers.slice()) if (!s.c && t - s.lost >= LIMITS.reserve) { forget(s); leave(s); }
        // pause the race with no racer connected
        if (r.phase === 'race' && rooms.has(r.code)) { if (r.racers.some((x) => x.c)) race(r, t); else { r.last = t; r.acc = 0; } }
      }
      else if (r.phase === 'load') { if (t >= r.until) begin(r); }
      else if (r.phase === 'lobby') {
        if (r.minute && t >= r.minute) rule(r);
        // five minutes in the lobby without Ready
        if (idle && r.phase === 'lobby') for (const s of r.members.slice()) if (!s.ready && t - s.since >= LIMITS.idle) leave(s, 'idle');
      }
    }
    if (idle) for (const [k, a] of addr) if (t - a.at >= 60000) addr.delete(k);
    if (draining) { while (waiting.length) lobby(waiting[0]); if (drained && !busy()) { drained(); drained = null; } }
    if (waiting.length) {
      const before = waiting.length; while (waiting.length && busy() < maxRaces) load(waiting.shift());
      if (waiting.length !== before) for (const r of waiting) roomTell(r);
    }
    for (const c of conns) release(c, 'down', t);
  }
  const timer = opts.timer === false ? null : setInterval(pump, 4);
  // ping frames, close a connection without a pong or with a refused version
  const alive = setInterval(() => {
    for (const c of conns) if (c.ws.ping && c.ws.readyState === 1) { if (c.out || c.pinged && !c.ponged) c.ws.terminate(); else { c.pinged = true; c.ponged = false; c.ws.ping(); } } // no pong since the last ping: close
  }, opts.alive || 25000); alive.unref();

  return {
    http, pump, lag, signOut,
    // block Ready while the device's profile is being changed
    hold(device, on) { if (on) held.add(device); else held.delete(device); },
    // device is in a race or its profile is being changed
    busy: (device) => { if (held.has(device)) return true; for (const s of all()) if (s.me.device === device && racing(s)) return true; return false; },
    listen: (port, host = '127.0.0.1') => new Promise((ok) => http.listen(port, host, () => ok(http.address().port))),
    close() { custom.close(); clearInterval(timer); clearInterval(alive); for (const c of conns) { rtcOff(c); c.ws.terminate(); } wss.close(); http.close(); },
    // Host restart: close every connection with the restart code, wait a second at most.
    async stop() {
      clearInterval(timer); clearInterval(alive); http.close(); for (const c of conns) { rtcOff(c); c.ws.close(4004); }
      for (let i = 0; i < 20 && conns.size; i++) await new Promise((ok) => setTimeout(ok, 50)); this.close();
    },
    // Before a restart: stop new races, resolve when the running ones end.
    drain() { draining = true; for (const r of rooms.values()) roomTell(r); return new Promise((ok) => { drained = ok; }); },
    // counts for the host and the tests
    stats: () => ({ sessions: new Set(sessions.values()).size, rooms: rooms.size, conns: conns.size, races: busy(), queue: waiting.length }),
    // length of a turn in ms since the last call (half, 99%, longest) and the ticks races fell behind
    load() {
      let n = 0, k = 0, p50 = 0, p99 = 0; for (const x of hist) n += x;
      for (let i = 0, got50 = false; i < 256; i++) { k += hist[i]; if (!got50 && k >= n * 0.5) { p50 = (i + 1) / 4; got50 = true; } if (k >= n * 0.99) { p99 = (i + 1) / 4; break; } }
      const out = { turns: n, p50, p99, max: +worst.toFixed(2), late }; hist.fill(0); worst = late = 0; return out;
    },
    conns
  };
}
