// Lobby rules on a controlled clock: room settings, the list, Quick Race, cars, idle players, the race queue.
import { riders, as } from './riders.mjs';
import { createNet, NET_V, LIMITS, STANDARD } from '../../server/net.mjs';
import { circuitCache } from '../../server/circuits.mjs';
import * as S from '../../server/sim.mjs';

let bad = 0; const check = (ok, name, note = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${note ? '  ' + note : ''}`); if (!ok) bad++; };
const built = new Map(), trackOf = ({planet:p, seed, len, wid}) => { const k = [p, seed, len, wid].join(':'); if (!built.has(k)) built.set(k, S.trackMake(seed, p, 1, {len, wid})); return built.get(k); };
let T = 1000;
const turn = () => new Promise((r) => setImmediate(r)), settle = async () => { for (let i = 0; i < 6; i++) await turn(); await new Promise((r) => setTimeout(r, 8)); for (let i = 0; i < 6; i++) await turn(); };
function setup(opts) {
  const db = riders(), net = createNet({ db, tracks: [[0, 977], [3, 1591331398], [4, 735398854], [5, 715934757]], now: () => T, timer: false, addr: false, ...opts });
  const until = async (f, what, ms = 4000) => { const t0 = Date.now(); for (;;) { net.pump(); const v = f(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timeout: ' + what); await turn(); } };
  async function player(nick, key = '') {
    const ws = new WebSocket(`ws://127.0.0.1:${net.port}/`, as(key)), c = { ws, got: [], room: null, closed: 0, hi: null };
    ws.onmessage = (e) => { if (typeof e.data !== 'string') return; const m = JSON.parse(e.data); if (m.t === 'room') c.room = m; if (m.t === 'hi') c.hi = m; c.got.push(m); };
    ws.onclose = (e) => { c.closed = e.code || 1; };
    c.send = (m) => ws.send(JSON.stringify(m));
    c.take = (t) => { const i = c.got.findIndex((m) => m.t === t); return i < 0 ? null : c.got.splice(i, 1)[0]; };
    c.wait = (t) => until(() => c.take(t), nick + ' ' + t);
    c.seat = () => c.room.seats.find((x) => x.id === c.hi.id);
    c.in = (code) => until(() => c.room && c.room.code === code, nick + ' in ' + code);
    c.loaded = (m) => c.send({ t: 'loaded', try: m.try, track: trackOf(m).hash, sim: S.SIM_HASH });
    await until(() => ws.readyState === 1, 'open'); c.send({ t: 'hello', v: NET_V, nick }); await c.wait('hi'); return c;
  }
  async function party(n, set) { const P = []; for (let i = 0; i < n; i++) { const c = await player('Racer ' + (i + 1)); c.send(i ? { t: 'join', code: P[0].room.code } : { t: 'create', ...set }); await until(() => c.room && c.room.code, 'room'); P.push(c); } await until(() => P.every((c) => c.room.seats.length === n), 'seats'); return P; }
  const flush = async () => { await settle(); net.pump(); await settle(); };
  const done = async (list) => { for (const c of list) c.ws.close(); await until(() => list.every((c) => c.closed), 'close'); await flush(); };
  return { net, db, until, player, party, flush, done, start: async () => { net.port = await net.listen(0); } };
}
{
  const o = setup(); await o.start();
  for (const [bots, count] of [[0, 0], [2, 2], [7, 6], [-1, 6]]) {
    const pair = await o.party(2, { players: 2, bots });
    pair[0].send({ t: 'ready', on: true });
    await o.until(() => pair[1].room.seats[0].ready, 'first ready');
    if (!bots) check(!pair[1].room.left, 'no countdown for a single ready human without bots');
    pair[1].send({ t: 'ready', on: true });
    for (const p of pair) p.loaded(await p.wait('load'));
    const starts = await Promise.all(pair.map(p => p.wait('start')));
    check(starts.every(m => m.types.length === 2 + count && m.bots.filter(Boolean).length === count && new Set(m.grid).size === m.types.length && !m.bots[m.slot]), 'two players with bots setting ' + bots + ' get ' + count + ' bots');
    T += 100; await o.flush();
    await o.done(pair);
  }
  const [a,b] = await o.party(2, { bots: 0 });
  for (const p of [a,b]) p.send({ t: 'ready', on: true });
  a.loaded(await a.wait('load')); await b.wait('load'); await o.flush();
  T += LIMITS.load + 1; await o.until(() => a.room.phase === 'lobby', 'duel timeout');
  check(!a.take('start') && a.room.note === 'duel', 'a missing driver never becomes a bot in a duel');
  b.send({ t: 'leave' }); await o.until(() => a.room.seats.length === 1, 'alone');
  a.send({ t: 'ready', on: true });
  check((await a.wait('err')).code === 'duel', 'a lone driver cannot start without bots');
  await o.done([a,b]); o.net.close();
}
const o = setup(); await o.start();
// ---- settings
{
  const a = await o.player('Maker'), errs = [];
  for (const set of [{ len:-6 }, { len:4 }, { len:1.5 }, { wid:-3 }, { wid:8 }, { wid:'1' }, { bots: -2 }, { bots: 8 }, { bots: 1.5 }, { bots: false }, { laps: 2 }, { laps: '3' }, { players: 9 }, { players: 1 }, { players: 2.5 }, { planet: 6 }, { planet: -2 }, { level: 3 }, { level: -1 }, { open: 'yes' }, { open: 1 }]) { a.send({ t: 'create', ...set }); errs.push((await a.wait('err')).code); }
  check(errs.every((e) => e === 'set') && o.net.stats().rooms === 0, 'settings outside the list make no room', `${errs.length} kinds`);
  a.send({ t: 'create', open: true, planet: 4, laps: 5, players: 3, level: 2, seed: 1, cars: 99, botRules: {} }); await o.until(() => a.room && a.room.code, 'room');
  check(JSON.stringify(a.room.set) === JSON.stringify({ ...S.TRACK_DEFAULT, open: true, planet: 4, laps: 5, players: 3, level: 2, bots: -1 }) && a.room.planet === 4 && a.room.seed === 735398854 && !a.room.quick, 'a room takes the listed settings; the server names the circuit', `seed ${a.room.seed}`);
  const b = await o.player('Guest'); b.send({ t: 'join', code: a.room.code }); await b.in(a.room.code);
  b.send({ t: 'set', laps: 1 }); const guest = (await b.wait('err')).code;
  b.send({ t: 'ready', on: true }); await o.until(() => a.room.left === LIMITS.ready, 'minute'); a.send({ t: 'set', laps: 1 }); const locked = (await a.wait('err')).code;
  b.send({ t: 'ready', on: false }); await o.until(() => a.room.left === 0 && !a.room.seats[1].ready, 'no minute');
  b.send({ t: 'ready', on: true }); await o.until(() => a.room.seats[1].ready, 'ready'); b.send({ t: 'ready', on: false }); await o.until(() => !a.room.seats[1].ready, 'unready');
  a.send({ t: 'set', players: 1 }); const few = (await a.wait('err')).code; a.send({ t: 'set', laps: 4 }); const odd = (await a.wait('err')).code;
  b.send({ t: 'ready', on: true }); await o.until(() => a.room.seats[1].ready, 'ready 2'); b.send({ t: 'ready', on: false }); await o.until(() => !a.room.seats[1].ready, 'unready 2');
  check(guest === 'state' && locked === 'state' && few === 'set' && odd === 'set', 'only the maker changes the room, only before the minute, only to listed values');
  // a change takes Ready from everybody
  const c = await o.player('Third'); c.send({ t: 'join', code: a.room.code }); await c.in(a.room.code); c.send({ t: 'ready', on: true }); await o.until(() => a.room.seats[2].ready, 'c ready');
  check(a.room.left === 0, 'one of three ready starts no minute');
  a.send({ t: 'set', laps: 1, planet: 0 }); await o.until(() => a.room.set.laps === 1, 'set');
  check(a.room.planet === 0 && a.room.seed === 977 && a.room.seats.every((x) => !x.ready), 'a change draws the circuit again and takes Ready from everybody');
  c.send({ t: 'car', type: 4, paint: 1 }); await o.until(() => a.room.seats[2].paint === 1, 'car');
  check(a.room.seats[2].car !== 4 && S.carOn(a.room.seats[2].car, 0), 'a car the planet lacks is listed as the one that will start', 'car ' + a.room.seats[2].car);
  a.send({ t: 'leave' }); await o.until(() => b.room.seats.length === 2, 'maker left'); b.send({ t: 'set', laps: 8 }); await o.until(() => c.room.set.laps === 8, 'new maker');
  check(true, 'when the maker leaves, the next player may change the room');
  b.send({ t: 'set', planet: -1 }); await o.until(() => c.room.set.planet === -1, 'random');
  const { planet, seed } = c.room;
  for (const changes of [{ laps: 3 }, { level: 0 }, { players: 4 }, { open: false }]) {
    const key = Object.keys(changes)[0];
    b.send({ t: 'set', ...changes }); await o.until(() => c.room.set[key] === changes[key], key);
    check([b, c].every(x => x.room.planet === planet && x.room.seed === seed), key + ' preserves the circuit for maker and guest');
  }
  await o.done([a, b, c]);
}
// Custom circuit: both players must receive and build the same profile.
{
  const P = await o.party(2, {planet: 5, len: 3, wid: -2});
  check(P.every(c => c.room.set.len === 3 && c.room.set.wid === -2), 'room carries both track choices');
  P[0].send({t:'set', len:1, wid:0});
  await o.until(() => P.every(c => c.room.set.len === 1 && c.room.set.wid === 0), 'profile change');
  for (const c of P) c.send({t:'ready', on:true});
  for (const c of P) {
    const m = await c.wait('load');
    check(m.len === 1 && m.wid === 0 && m.planet === 5, 'load uses the new track settings');
    c.loaded(m);
  }
  for (const c of P) {
    const m = await c.wait('start');
    check(m.len === 1 && m.wid === 0, 'start confirms the room profile');
    c.send({t:'leave'});
  }
  await o.done(P);
}
// ---- 3 of 8, 4 of 8, the last seat
{
  const P = await o.party(8);
  for (let i = 0; i < 3; i++) P[i].send({ t: 'ready', on: true }); await o.until(() => P[7].room.seats.filter((x) => x.ready).length === 3, '3 ready'); const three = P[7].room.left;
  P[3].send({ t: 'ready', on: true }); await o.until(() => P[7].room.seats.filter((x) => x.ready).length === 4, '4 ready');
  check(three === 0 && P[7].room.left === LIMITS.ready, 'three of eight ready start nothing, four of eight start the minute');
  const x = await o.player('Ninth'); x.send({ t: 'join', code: P[0].room.code }); const full = (await x.wait('err')).code;
  P[7].send({ t: 'leave' }); await o.until(() => P[0].room.seats.length === 7, 'left');
  const y = await o.player('Tenth'); x.send({ t: 'join', code: P[0].room.code }); y.send({ t: 'join', code: P[0].room.code });
  await o.until(() => (x.room ? 1 : 0) + (y.room ? 1 : 0) + x.got.filter((m) => m.t === 'err').length + y.got.filter((m) => m.t === 'err').length >= 2, 'two answers');
  check(full === 'full' && !!(x.room && x.room.code) !== !!(y.room && y.room.code) && P[0].room.seats.length === 8, 'two players come for the last seat: one gets it');
  await o.done([...P, x, y]);
}
// ---- the list of open rooms, Quick Race, the waiting player
{
  const priv = await o.player('Private'); priv.send({ t: 'create' }); await o.until(() => priv.room, 'private');
  const pub = await o.player('Public'); pub.send({ t: 'create', open: true, laps: 1, planet: 4 }); await o.until(() => pub.room, 'public');
  const q1 = await o.player('Quick 1'); q1.send({ t: 'quick', len:3, wid:-2 }); await o.until(() => q1.room, 'quick room'); q1.send({ t: 'rooms' }); const list = (await q1.wait('rooms')).list;
  check(list.length === 2 && list.every((r) => r.code !== priv.room.code) && list.find((r) => r.code === pub.room.code).laps === 1 && list.find((r) => r.code === q1.room.code).quick && list.every((r) => r.phase === 'lobby' && r.people === 1 && r.players === STANDARD.players), 'the list shows open rooms only, with their settings and people');
  check(q1.room.set.len === -2 && q1.room.set.wid === 2 && q1.room.quick && q1.room.set.open && q1.room.set.laps === STANDARD.laps && q1.room.set.level === STANDARD.level, 'Quick Race without rooms opens a standard public room');
  const q2 = await o.player('Quick 2'); q2.send({ t: 'quick' }); await q2.in(q1.room.code);
  check(q2.room.seats.length === 2, 'the next Quick Race joins that lobby, not the custom public room');
  q2.send({ t: 'leave' }); await o.until(() => q1.room.seats.length === 1, 'q2 left');
  // the room races: a choice
  q1.send({ t: 'ready', on: true }); q1.loaded(await q1.wait('load')); await q1.wait('start');
  q2.send({ t: 'quick' }); const offer = await q2.wait('quick');
  check(offer.code === q1.room.code && offer.people === 1 && !(q2.room && q2.room.code), 'while the only quick room races, the player is offered a choice');
  q2.send({ t: 'quick', own: true }); await o.until(() => q2.room && q2.room.code && q2.room.code !== q1.room.code, 'own room');
  const q3 = await o.player('Quick 3'); q3.send({ t: 'quick' }); await q3.in(q2.room.code);
  check(q3.room.phase === 'lobby', 'with a lobby open, Quick Race goes there and not to the racing room');
  // waiting in the racing room
  const w = await o.player('Waiter'); w.send({ t: 'join', code: q1.room.code }); await w.in(q1.room.code);
  for (let i = 0; i < 70; i++) { T += 1000 / S.SIM_HZ; o.net.pump(); await turn(); }
  const watch = await w.wait('watch');
  check(w.seat().state === 'wait' && watch.lap === 1 && watch.laps === STANDARD.laps && watch.order.length === LIMITS.cars && watch.order.filter((x) => x.nick === 'Quick 1').length === 1, 'the waiting player sees the leader\'s lap and the order once a second');
  w.send({ t: 'ready', on: true }); const no = (await w.wait('err')).code; check(no === 'state', 'the waiting player cannot get into the running race');
  await o.done([priv, pub, q1, q2, q3, w]); T += LIMITS.reserve; o.net.pump(); await o.flush(); check(o.net.stats().rooms === 0 && o.net.stats().sessions === 0, 'nothing is left on the server');
}
// ---- the player's car
{
  const start = async (planet, car, paint, key) => { const c = await o.player('Driver', key); c.send({ t: 'car', type: car, paint }); c.send({ t: 'create', planet }); await o.until(() => c.room && c.room.code, 'room'); const seat = c.seat(); c.send({ t: 'ready', on: true }); c.loaded(await c.wait('load')); const st = await c.wait('start'); await o.done([c]); return { st, seat }; };
  const top = S.CAR_TYPES.findIndex(c => c.id === 'podushka'), far = await start(4, top, 5), near = await start(0, top, 2);
  const truck = S.CAR_TYPES.findIndex(c => c.id === 'monstertruck'), lifted = await start(3, truck, 4);
  check(!S.carOn(truck, 2) && lifted.st.types[lifted.st.slot] === truck && lifted.st.paints[lifted.st.slot] === 4, 'Monster X opens on planet four and starts in the chosen paint');
  const devil = S.CAR_TYPES.findIndex(c => c.id === 'devildriver'), early = await start(4, devil, 6), hover = await start(5, devil, 6);
  check(early.seat.car !== devil && early.st.types[early.st.slot] === early.seat.car, 'NHX replaces Doom Driver in the lobby and race');
  check(hover.seat.car === devil && hover.st.types[hover.st.slot] === devil && hover.st.paints[hover.st.slot] === 6, 'Doom Driver opens on Infernox and keeps the selected paint');
  const muscle = S.CAR_TYPES.findIndex(c => c.id === 'mustang'); o.db.enter('owner'); o.db.known.get('owner').earned = 10000; const v8 = await start(0, muscle, 7, 'owner');
  const x = S.CAR_TYPES.findIndex(c => c.id === 'xCar'), coupe = await start(4, x, 0), fallback = await start(3, x, 1);
  check(coupe.seat.car === x && coupe.st.types[coupe.st.slot] === x, 'zCar can start on NHX');
  check(fallback.seat.car !== muscle && S.carOn(fallback.seat.car, 3) && fallback.st.types[fallback.st.slot] === fallback.seat.car, 'zCar fallback skips the reward car');
  check(v8.seat.car === muscle && v8.st.types[v8.st.slot] === muscle && v8.st.paints[v8.st.slot] === 7, 'Mustang keeps its type and paint at race start');
  const roadster = S.CAR_TYPES.findIndex(c => c.id === 'manticora'), first = await start(0, roadster, 2);
  check(first.seat.car === roadster && first.st.types[first.st.slot] === roadster, 'Mantix can start on the first planet');
  check(far.seat.car === top && far.seat.paint === 5 && far.st.types[far.st.slot] === top && far.st.paints[far.st.slot] === 5 && S.carOn(top, 4), 'the player races the chosen car and colour', S.CAR_TYPES[top].name);
  { const a = await o.player('Fixed'); a.send({ t: 'car', type: 0, paint: 1 }); a.send({ t: 'create', planet: 0 }); await o.until(() => a.room && a.room.code, 'room'); a.send({ t: 'ready', on: true }); const ld = await a.wait('load');
    a.send({ t: 'car', type: 1, paint: 3 }); const e = await a.wait('err'), seat = a.seat();
    check(e.code === 'state' && seat.car === 0 && seat.paint === 1, 'a player in the load keeps the car and colour', e.code + ', car ' + seat.car + ', colour ' + seat.paint); a.loaded(ld); const st = await a.wait('start');
    check(st.types[st.slot] === 0 && st.paints[st.slot] === 1, 'and starts in them'); await o.done([a]); }
  check(!S.carOn(top, 0) && S.carOn(near.st.types[near.st.slot], 0) && near.st.paints[near.st.slot] === 2, 'a car the planet lacks is replaced with one it has', S.CAR_TYPES[near.st.types[near.st.slot]].name);
  for (const { st } of [first, lifted, far, hover]) {
    const types = st.types.filter((_, i) => st.bots[i]);
    check(types.join() === S.rivalCars(st.planet, types.length, st.race).join(),
      'server draws the planet roster with the race seed', JSON.stringify(st.types));
  }
  const codes = []; for (const m of [{ type: S.CAR_TYPES.length, paint: 0 }, { type: -1, paint: 0 }, { type: 0, paint: 8 }, { type: 0.5, paint: 0 }, { type: 0 }]) { const c = await o.player('Cheat'); c.send({ t: 'car', ...m }); await o.until(() => c.closed, 'closed'); codes.push(c.closed); }
  check(codes.every((x) => x === 1008), 'a car or colour outside the list closes the connection');
}
// ---- idle players
{
  const [a, b, c] = await o.party(3); a.send({ t: 'ready', on: true }); await o.until(() => c.room.seats[0].ready, 'ready');
  T += LIMITS.idle - 1000; o.net.pump(); await o.flush(); const still = c.room.seats.length;
  T += 2000; o.net.pump(); await o.until(() => b.room.code === null && c.room.code === null, 'removed'); const la = await a.wait('load');
  check(still === 3 && b.room.note === 'idle' && c.room.note === 'idle' && a.room.seats.length === 1 && !!la, 'five minutes in the lobby without Ready: removed for inactivity; the ready one starts');
  await o.done([a, b, c]);
  const [p, q] = await o.party(2);
  p.send({ t: 'ready', on: true }); await o.until(() => q.room.left === LIMITS.ready, 'minute'); T += LIMITS.ready; o.net.pump(); await p.wait('load');
  await o.until(() => q.seat() && q.seat().state === 'wait', 'q waits'); T += LIMITS.load; o.net.pump(); await o.until(() => p.room.phase === 'lobby', 'lobby');
  p.send({ t: 'ready', on: true }); await o.until(() => q.room.left === LIMITS.ready, 'minute 2'); T += LIMITS.ready; o.net.pump(); await p.wait('load'); await o.until(() => q.room.code === null, 'q removed');
  check(q.room.note === 'idle' && p.room.seats.length === 1, 'two starts missed in a row: removed for inactivity');
  await o.done([p, q]);
}
o.net.close();
// ---- the limit of races and the queue
{
  const n = setup({ races: 1 }); await n.start();
  const go = async (nick) => { const c = await n.player(nick); c.send({ t: 'create' }); await n.until(() => c.room && c.room.code, 'room'); c.send({ t: 'ready', on: true }); return c; };
  const a = await go('First'); a.loaded(await a.wait('load')); await a.wait('start');
  const b = await go('Second'); await n.until(() => b.room.phase === 'queue', 'queue b'); const c = await go('Third'); await n.until(() => c.room.phase === 'queue', 'queue c');
  check(b.room.queue === 1 && c.room.queue === 2 && !b.take('load') && n.net.stats().races === 1 && n.net.stats().queue === 2, 'over the limit of races a room waits in a queue and sees its place');
  b.send({ t: 'ready', on: false }); await n.until(() => b.room.phase === 'lobby', 'cancel');
  check(b.room.note === 'cancel' && !b.seat().ready, 'Cancel takes the room out of the queue, back to the lobby');
  await n.flush(); check(c.room.queue === 1, 'the room behind moves up at once', 'place ' + c.room.queue);
  b.send({ t: 'ready', on: true }); await n.until(() => b.room.phase === 'queue' && b.room.queue === 2, 'queue again');
  a.send({ t: 'leave' }); const lc = await c.wait('load'); await n.until(() => b.room.queue === 1, 'b moves up');
  check(!!lc && c.room.phase === 'load' && b.room.phase === 'queue', 'a finished race lets the first of the queue in, the others move up');
  await n.done([a, b, c]); check(n.net.stats().rooms === 0 && n.net.stats().queue === 0, 'the queue is empty when the rooms are gone');
  n.net.close();
}
{ // room change: the seat is kept until the new room is ready
  const o = setup({}); await o.start(); const w1 = await o.player('Stay 1'); w1.send({ t: 'quick' }); await o.until(() => w1.room && w1.room.code, 'room');
  const A = w1.room.code; w1.send({ t: 'ready', on: true }); w1.loaded(await w1.wait('load')); await w1.wait('start');
  const w2 = await o.player('Stay 2'); w2.send({ t: 'join', code: A }); await w2.in(A);
  w2.send({ t: 'quick', own: true }); check((await w2.wait('err')).code === 'state', 'Quick Race from inside a room is refused without the leave mark');
  const keep = LIMITS.rooms; LIMITS.rooms = 1;
  w2.send({ t: 'quick', own: true, leave: true }); const e = await w2.wait('err'); await settle();
  check(e.code === 'limit' && w2.room.code === A && w1.room.seats.length === 2 && o.net.stats().rooms === 1, 'Race bots now refused by the server: the player keeps the seat in the room');
  LIMITS.rooms = keep; w2.send({ t: 'quick', own: true, leave: true }); await o.until(() => w2.room && w2.room.code && w2.room.code !== A, 'own room'); await o.until(() => w1.room.seats.length === 1, 'left');
  check(w2.room.phase === 'lobby' && o.net.stats().rooms === 2, 'Race bots now: out of the racing room into an own one');
  const w3 = await o.player('Stay 3'); w3.send({ t: 'join', code: A }); await w3.in(A);
  w3.send({ t: 'quick', own: true, leave: true }); await o.until(() => w3.room && w3.room.code && w3.room.code !== A, 'own room 2'); await settle();
  check(w3.room.code !== w2.room.code && w3.room.seats.length === 1 && w2.room.seats.length === 1, 'Race bots now with an open lobby of another player: an own room, not that lobby');
  const w4 = await o.player('Old nick'); w4.send({ t: 'nick', nick: 'New nick' }); w4.send({ t: 'quick', own: true }); await o.until(() => w4.room && w4.room.code, 'room of w4');
  check(w4.room.seats[0].nick === 'New nick', 'a nick changed after the connection is the one the room shows');
  o.net.close();
}
{ // close a connection that does not answer the ping
  const { createRequire } = await import('node:module'), WS = createRequire(new URL('../../server/', import.meta.url))('ws');
  const o = setup({ alive: 120 }); await o.start(); const good = await o.player('Alive'), dead = new WS(`ws://127.0.0.1:${o.net.port}/`, { autoPong: false }); let closed = false; dead.on('close', () => { closed = true; }); dead.on('error', () => {});
  await new Promise((r) => dead.on('open', r)); dead.send(JSON.stringify({ t: 'hello', v: NET_V, nick: 'Silent' })); await o.until(() => o.net.stats().conns === 2, 'two');
  const past = new WS(`ws://127.0.0.1:${o.net.port}/`); let shut = false, told = ''; past.on('close', () => { shut = true; }); past.on('error', () => {}); past.on('message', (d) => { told = JSON.parse(d).code; });
  await new Promise((r) => past.on('open', r)); past.send(JSON.stringify({ t: 'hello', v: NET_V - 1, nick: 'Past' }));
  await new Promise((r) => setTimeout(r, 500)); await settle();
  check(closed && good.ws.readyState === 1 && o.net.stats().conns === 1, 'a connection without a pong is closed, one that answers stays');
  check(told === 'version' && shut, 'a connection of another protocol version is told so and closed at the next round', told);
  o.net.close();
}
// A slow room can time out while its worker is busy. A later result must
// not start the old race or prevent a new attempt on the same connection.
{
  const o = setup({tracks:[[5,31337]]}); await o.start();
  const [runner] = await o.party(1, {});
  runner.send({t:'ready', on:true});
  runner.loaded(await runner.wait('load'));
  await runner.wait('start');
  const [host] = await o.party(1, {len:3, wid:-2});
  const pause = async () => {
    host.send({t:'ready', on:true});
    await o.until(() => host.room.phase === 'load', 'custom race loading');
  };
  await pause();
  T += LIMITS.load + 1;
  await o.until(() => host.room.note === 'load', 'room returned after load timeout');
  host.got.length = 0;
  host.send({t:'set', len:-1, wid:1});
  await o.until(() => host.room.set.len === -1, 'new profile after timeout');
  o.net.load();
  let last = performance.now(), worst = 0;
  await pause();
  const m = await o.until(() => {
    const now = performance.now();
    worst = Math.max(worst, now - last);
    T += now - last; last = now;
    return host.take('load');
  }, 'custom circuit');
  check(m.try === 2 && m.len === -1 && runner.room.phase === 'race', 'only the live attempt loads while another race runs', 'longest pump interval ' + worst.toFixed(1) + ' ms');
  host.loaded(m);
  await host.wait('start');
  await o.done([runner, host]); o.net.close();
}
// Exercise the real pool through both draws, overriding only the random index.
{
  let index = 0, size;
  const o = setup({tracks: undefined, rint: n => { size = n; return index % n; }});
  await o.start();
  const host = await o.player('Pool host'), quick = await o.player('Pool racer');
  const picks = [];
  let valid = true;
  for (let form = 0; form < 12; form++) for (let planet = 0; planet < S.PLANETS.length; planet++) {
    index = form;
    host.send({t: picks.length ? 'set' : 'create', planet});
    const room = await host.wait('room');
    if (size !== 12 || room.planet !== planet || S.shapeIndex(room.seed) !== form) valid = false;
    index = 12 * planet + form;
    quick.send({t:'quick', own:true, leave:true});
    const draw = await quick.wait('room');
    if (size !== 72 || draw.planet !== planet || draw.seed !== room.seed) valid = false;
    picks.push({planet, seed:room.seed, form});
  }
  check(valid && picks.length === 72, 'Quick Race and fixed-planet rooms draw the same twelve layouts per planet');
  await o.done([host, quick]); o.net.close();

  // Compare the worker and the client's simulation for every network circuit.
  const cache = circuitCache(2, LIMITS.load);
  try {
    const first = await cache.get(picks[0], S.TRACK_DEFAULT);
    const race = S.raceMake({track:first, cars:1});
    let matches = true;
    for (const {planet, seed, form} of picks) {
      for (const settings of [S.TRACK_DEFAULT, {len:-5, wid:7}, {len:3, wid:-2}]) {
        const tr = await cache.get({planet, seed}, settings);
        if (tr.fallback || tr.form !== form || tr.hash !== S.trackMake(seed, planet, 1, settings).hash) matches = false;
      }
    }
    check(matches && cache.size === 32, 'all 216 circuit layouts and hashes match and the cache stays bounded');
    S.raceStep(race, [0], [0]);
    check(race.track === first && first !== await cache.get(picks[0], S.TRACK_DEFAULT), 'eviction keeps the active circuit usable');
    const pick = {planet: 5, seed: 31337}, settings = {len:-1, wid:1};
    const [a, b] = await Promise.all([cache.get(pick, settings), cache.get(pick, settings)]);
    check(a === b && b === await cache.get(pick, settings), 'rooms share a pending build and its cached result');
  } finally { cache.close(); }
}
console.log(bad ? bad + ' FAILED' : 'lobby: all passed'); process.exit(bad ? 1 : 0);
