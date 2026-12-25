// A nick typed while the connection opens is shown in the room, a bad one sends nothing.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { riders } from './riders.mjs';
import { createNet } from '../../server/net.mjs';
import * as S from '../../server/sim.mjs';

let bad = 0, t = 5000; const check = (ok, name, note = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${note ? '  ' + note : ''}`); if (!ok) bad++; };
const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const srv = createNet({ db: riders(), tracks: [[0, 977]], now: () => t, timer: false, addr: false, lag: { up: 75, down: 75, jitter: 0 }, standard: { laps: 1, level: 0 } }), port = await srv.listen(0);
const run = async (ms) => { for (let i = 0; i < ms; i++) { t += 1; srv.pump(); await new Promise((r) => setImmediate(r)); } };
function page(old) {
  const p = { path: [], input: null, socks: [] };
  const ctx = { ...S, performance: { now: () => t }, round: Math.round, WebSocket: function (u) { const w = new WebSocket(u); p.socks.push(w); return w; }, location: { host: '127.0.0.1:' + port }, kept: () => 'Alice', keep() {}, optCar: 0, optPaint: 0, body: { className: 'k' }, campScr: 'mp',
    campShow: (s) => { p.path.push(s); ctx.campScr = s; }, campDraw() {}, $: () => ({ addEventListener: (k, f) => { p[k] = f; }, querySelector: () => null, parentNode: { style: {} } }), setInterval() {}, setTimeout() {}, demo: false, console };
  ctx.MUSTANG = S.CAR_TYPES.findIndex((c) => c.id === 'mustang'); ctx.fetch = async () => ({ ok: true, status: 200, json: async () => ({ earned: 0, coded: false, tag: 'a' }) }); ctx.navigator = { locks: { request: async (n, f) => f() } }; ctx.BroadcastChannel = class { postMessage() {} }; ctx.AbortSignal = AbortSignal;
  p.draws = 0; ctx.campDraw = () => { p.draws++; };
  p.a = runInNewContext((old ? read('../src/net.js').replace(/const NET_V = [0-9]+,/, 'const NET_V = 1,') : read('../src/net.js')) + '\n' + read('../src/rider.js') + '\n' + read('../src/netmenu.js') + "\nfunction netPlay(u, n, h) { netOpen(u, n, { ...h, load: m => trackMake(m.seed, m.planet, 1, m) }); }\n;({ act: mpAct, room: () => mpRoom, msg: () => mpMsg, me: () => mpMine(), net: () => net, rider: () => rider, busy: () => riderBusy, code: () => riderCode, down: (c) => netDown(net, c) })", ctx); p.ctx = ctx;
  p.type = (v) => p.input({ target: { id: 'mpn', value: v } });
  return p;
}
try {
  const one = page();
  await one.a.act('mplist'); await run(90); await one.a.act('mpscr', 'mp'); one.type('Bob'); await one.a.act('mpquick'); await run(900);
  const seats = one.a.room() ? one.a.room().seats.map((x) => x.nick) : [];
  check(seats.join() === 'Bob', 'a nick changed before the server answered is the one in the room', seats.join() || 'no room');
  // the nick field of the room
  const nicks = () => one.a.room().seats.map((x) => x.nick).join();
  one.ctx.campScr = 'mproom'; one.type('Dave'); one.change({ target: { id: 'mpn' } }); await run(400);
  check(nicks() === 'Dave', 'a nick typed in the room is shown there', nicks());
  one.type('x'); one.change({ target: { id: 'mpn' } }); await run(400);
  check(/Nick/.test(one.a.msg()) && nicks() === 'Dave', 'a bad nick in the room sends nothing', one.a.msg() + ' | ' + nicks());
  // a room for two without bots: Ready does not start the race alone
  const host = page(), guest = page();
  await host.a.act('mpm', 'bots', '0'); await host.a.act('mpcreate'); await run(900);
  await guest.a.act('mpgo', host.a.room().code); await run(900);
  host.ctx.campScr = 'mproom'; host.type('Gus'); await host.a.act('mpready', '1'); await run(400);
  check(host.a.me().nick === 'Gus' && host.a.me().ready, 'Ready sends a nick that is still in the field', host.a.me().nick + ' ' + host.a.me().ready);
  host.a.net().nick = ''; host.type('Hal'); host.change({ target: { id: 'mpn' } }); await run(400);
  check(host.a.me().nick === 'Gus', 'the server keeps the nick of a ready player', host.a.me().nick);
  for (const w of [...host.socks, ...guest.socks]) w.close();
  // two quick presses of the next-car arrow
  await one.a.act('mpcar', '1'); await run(40); await one.a.act('mpcar', '1'); await run(900);
  check(one.a.me().car === S.CAR_ORDER[2], 'two quick presses of the arrow move two cars on', 'car ' + one.a.me().car);
  // a list that answers after Back draws nothing
  const three = page(); await three.a.act('mplist'); await run(400); await three.a.act('mplist'); await run(20); await three.a.act('mpscr', 'mp'); const drawn = three.draws; await run(600);
  check(three.draws === drawn, 'a room list that arrives after Back does not redraw the screen', three.draws - drawn + ' redraws');
  // a page of another protocol version
  const past = page(true); await past.a.act('mpquick'); await run(600); const m1 = past.a.msg(), gone = !past.a.net() && past.socks[0].readyState >= 2;
  await past.a.act('mpquick'); await run(600);
  check(gone && !past.a.room() && /reload/.test(m1) && past.a.msg() === m1 && !past.a.net() && past.socks.length === 2, 'another protocol version is refused before entry: the reload text, no connection left', m1 + ', ' + past.socks.length + ' sockets');
  const two = page();
  await two.a.act('mplist'); await run(90); await two.a.act('mpscr', 'mp'); two.type('x'); await two.a.act('mpquick'); const said = two.a.msg(); await run(900);
  check(/Nick/.test(said) && two.a.msg() === said && !two.a.room() && !two.path.includes('mproom'), 'a bad nick: the message stays and nothing is sent', two.a.msg() + ' | ' + two.path.join(' > '));
  two.type('Carol'); await two.a.act('mpquick'); await run(900);
  const seats2 = two.a.room() ? two.a.room().seats.map((x) => x.nick) : [];
  check(seats2.includes('Carol') && !seats2.includes('Alice'), 'and the corrected nick enters', seats2.join() || 'no room');
  // ---- profile and entry at the same time, /me answers wait for p.answer
  const slow = () => { const p = page(), jobs = []; p.calls = []; p.ctx.fetch = (u, o) => new Promise((ok) => { p.calls.push(JSON.parse(o.body).op); jobs.push((status, m) => ok({ ok: status === 200, status, json: async () => m })); }); p.answer = async (status = 200, m = { earned: 5, coded: true, tag: 'a' }) => { jobs.shift()(status, m); await run(5); }; return p; };
  const p1 = slow(); p1.a.act('mpquick'); await run(2); p1.a.act('mpme'); await run(2); await p1.answer(); await run(900);
  check(p1.calls.join() === 'open' && !p1.socks.length && p1.ctx.campScr === 'mpme' && p1.a.rider().earned === 5 && !p1.a.room(), 'Quick race and Profile at once: one request, the profile stays, no late connection', p1.calls.join() + ', ' + p1.socks.length + ' sockets');
  p1.a.act('mpcode'); await run(2); p1.a.act('mpcode'); await run(2); p1.a.act('mpclaim'); p1.a.act('mpnew'); await run(2);
  check(p1.calls.join() === 'open,code' && p1.a.busy() === 'code', 'one operation at a time', p1.calls.join());
  await p1.answer(200, { earned: 5, coded: true, tag: 'a', code: 'ABC' }); check(p1.a.code() === 'ABC', 'the issued code is kept');
  const p2 = slow(); p2.a.act('mpquick'); await run(2); await p2.answer(); await run(30); await p2.a.act('mpscr', 'mp'); await run(900);
  check(!p2.a.room() && !p2.path.includes('mproom'), 'Back before the answer: no room opens later', p2.path.join(' > '));
  const p3 = slow(); p3.a.act('mplist'); await run(2); await p3.answer(); await run(500); p3.a.down(4003); await run(5); const shown = p3.ctx.campScr, none = p3.a.rider(); await p3.answer(401, { err: 'out' });
  check(shown === 'mpme' && none === null && p3.a.rider() === null && !p3.a.net() && p3.calls.join() === 'open,open', 'signed out: the old profile is gone from the page, the profile screen asks the server again');
  for (const p of [p1, p2, p3]) for (const s of p.socks) try { s.close(); } catch (e) {}
  // Real lobby and race preview with a stub renderer and menu plumbing.
  const main = read('../src/main.js');
  const view = { ...S, demo: true, optDriver: 0, optLevel: 0, optCar: 4, optPaint: 3, skyRound: 1, track: null, net: {}, mpRoom: one.a.room(),
    mpMine: () => view.mpRoom.seats[0], trackOffsets: { len: 2, wid: -1 }, builds: 0, sceneTrack: () => view.builds++,
    netBackdrop: { planet: 0, seed: 977 }, netLoads: 0, ld: {}, $: () => view.ld, requestAnimationFrame: cb => view.frame = cb, setTimeout,
    audioStops: 0, stopCombatTails() { view.audioStops++; },
    heldMark() {}, voiceNew() {}, menuShow() {}, campShow() {} };
  view.mpRoom = { ...view.mpRoom, seats: [{ car: 2, paint: 1 }] };
  const preview = runInNewContext(main.slice(main.indexOf('const tracks ='), main.indexOf('// swap a car')) +
    main.slice(main.indexOf('function netWait('), main.indexOf('function netStart(')) +
    main.slice(main.indexOf('async function netMenu('), main.indexOf('// ui: err')) + '\n;({netWait,netMenu,netPreview})', view);
  preview.netWait(view.mpRoom, view.mpMine());
  const first = view.race;
  check(first.track.hash === S.trackMake(977, 0, 1, view.mpRoom.set).hash, 'local sliders do not affect the lobby track');
  check(first.n === 1 && first.track.seed === 977 && first.track.planet === 0 && first.desc[0].type === 2 && first.paint[0] === 1 && view.optCar === 4, 'Quick Race shows the assigned car and circuit without losing the preference');
  preview.netWait(view.mpRoom, { car: 2, paint: 5 });
  check(view.builds === 1 && view.race === first && first.paint[0] === 5, 'colour and repeated room updates reuse the circuit');
  view.demo = false; view.race = { names: ['Bob'] }; view.mpRoom = { quick: true, planet: 4, seed: 735398854, seats: [{ car: 4, paint: 3 }] };
  const back = preview.netMenu('mproom');
  check(view.audioStops === 1, 'the lobby stops race effects');
  check(view.ld.className === 'on' && view.builds === 1, 'return from finish waits for a loader frame');
  view.frame(); await back;
  check(view.demo && view.builds === 2 && view.track.planet === 4 && view.track.seed === 735398854 && view.race.desc[0].type === 4, 'returning from the finish shows the next Quick Race');
  view.mpRoom = null;
  const leaving = preview.netPreview(null);
  check(view.ld.className === 'on' && view.builds === 2, 'Leave shows the loader before rebuilding the menu circuit');
  view.frame(); await leaving;
  check(view.ld.className === '' && view.builds === 3, 'Leave hides the loader after the rebuild');
  check(view.track.planet === 0 && view.track.seed === 977 && view.optCar === 4 && !view.netBackdrop, 'leaving restores the menu circuit and keeps the preferred car');
  check(view.track.hash === S.trackMake(977, 0, 1, view.trackOffsets).hash && view.track !== first.track, 'leaving restores tuned track for the same seed');
  Object.assign(view, { netHome: 0, mpOn: () => true, campScr: 'mproom' });
  for (const seat of [0, 1]) {
    view.mpRoom = { quick: false, phase: 'lobby', planet: 4, seed: 735398854, seats: [{ car: 3, paint: 2 }, { car: 4, paint: 1 }] };
    view.mpMine = () => view.mpRoom.seats[seat];
    const join = preview.netPreview(view.mpRoom); view.frame(); await join;
    check(view.track.planet === 4 && view.track.seed === 735398854 && view.race.desc[0].type === 3 + seat, 'custom room shows the circuit and own car for seat ' + seat);
    view.mpRoom = null;
    const leave = preview.netPreview(null); view.frame(); await leave;
    check(view.track.planet === 0 && view.track.seed === 977, 'custom room restores the menu circuit for seat ' + seat);
  }
  Object.assign(view, { demo: false, race: { names: ['Bob'] }, optSeed: 977, mpRoom: { quick: false, planet: 4, seed: 735398854, seats: [{}, { car: 4, paint: 1 }] } });
  const finish = preview.netMenu('mproom'); view.frame(); await finish;
  check(view.track.planet === 4 && view.netBackdrop?.seed === 977, 'custom room finish remembers the original circuit even without a lobby preview');
  for (const p of [one, two, three, past]) for (const s of p.socks) try { s.close(); } catch (e) {}
} catch (e) { console.log('FAIL ' + e.message); bad++; }
srv.close(); await new Promise((r) => setTimeout(r, 300));
console.log(bad ? bad + ' FAILED' : 'nick: all passed'); process.exit(bad ? 1 : 0);
