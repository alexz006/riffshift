// Menu marks by arrows and gamepad, gamepad in a race, the menu sounds: node test/menu.test.mjs
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as sim from '../../server/sim.mjs';
let bad = 0; const check = (ok, name, note = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${note !== '' ? '  ' + note : ''}`); if (!ok) bad++; };
const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8'), audio = src('audio.js');
const classes = (s = '') => { const c = new Set(s.split(' ').filter(Boolean)); return { contains: (x) => c.has(x), add: (x) => c.add(x), remove: (x) => c.delete(x), set: (x) => { c.clear(); x.split(' ').filter(Boolean).forEach((y) => c.add(y)); } }; };
const node = (a, x, y, w = 100, h = 40, more = {}) => { const e = { tagName: 'BUTTON', dataset: a === undefined ? {} : { a }, id: '', disabled: false, classList: classes(more.cls), clicks: 0, focused: 0, getBoundingClientRect: () => ({ left: x, top: y, right: x + w, bottom: y + h, width: w }), closest: () => null, click() { e.clicks++; log.push(a || e.id); }, focus() { e.focused++; }, dispatchEvent: () => { log.push('input ' + e.value); }, ...more }; delete e.cls; return e; };
const log = [], sounds = [], on = {}, body = { classList: classes('k') }; let pads = [], T = 1000, focus = true;
const scope = (id) => ({ id, list: [], addEventListener() {}, querySelectorAll() { return this.list; }, querySelector(q) { return this.list.find((e) => q === '.cur' ? e.classList.contains('cur') : e.dataset.a === q.slice(9, -2)) || null; } });
const cg = scope('cg'), f = scope('f'), fm = node(undefined, 0, 0, 100, 40, { id: 'fm' });
const store = {}, env = { ...sim, structuredClone, keep: (k, v) => { store[k] = v; }, cTop: (t) => t, cBtn: (a, t) => `[${a}|${t}]`, campDraw() {}, kept: (k, d) => store[k] ?? d, Math, hypot: Math.hypot, body, console, performance: { now: () => T }, navigator: { getGamepads: () => pads }, Event: class {}, $: (id) => ({ cg, f, fm })[id], addEventListener: (n, h) => { (on[n] ??= []).push(h); },
  document: { hidden: false, hasFocus: () => focus, activeElement: body, addEventListener() {}, querySelectorAll: () => [...cg.list, ...f.list].filter((e) => e.classList.contains('cur')) }, race: { desc: [{ steerSpeed: 4 }], cars: new Float64Array(sim.CAR_N) } };
const g = runInNewContext(`let campScr = 'main', mainSee = '', held = false; const uiSound = (n) => SOUNDS.push(n), touchOn = false, touchShow = () => {};\n${src('keys.js')}\n${src('input.js')}\n${src('menunav.js')}\n;({ padFrame, navSync, inputKeys, KEY_ONCE, screen: (s) => { campScr = s; }, hold: (v) => { held = v; }, layout: (v) => { optPad = v; padOwn = null; }, keysAct, keysDraw, keyTable, padTable, wait: () => keyWait, note: () => keyNote, load: () => [keysLoad('scrapKeys', KEYS_STD, (c) => typeof c === 'string'), keysLoad('scrapPadBtn', PADS.modern.keys, Number.isInteger)] })`, { ...env, SOUNDS: sounds });
g.KEY_ONCE.Escape = () => log.push('Escape'); g.KEY_ONCE.cam = () => log.push('KeyC'); g.KEY_ONCE.Enter = () => log.push('old Enter');
const cur = () => { g.navSync(); const e = [...cg.list, ...f.list].filter((x) => x.classList.contains('cur')); return e.length === 1 ? e[0].dataset.a || e[0].id : e.length + ' marks'; };
const key = (code, more = {}) => { T += 200; for (const h of on.keydown) h({ code, key: code, repeat: false, preventDefault() {}, target: body, ...more }); };
const pad = (buttons = [], axes = [0, 0, 0, 0], more = {}) => ({ index: 0, connected: true, mapping: 'standard', axes, buttons: Array.from({ length: 16 }, (_, i) => ({ value: buttons.includes(i) ? 1 : 0 })), ...more });
const frame = (p, ms = 16) => { T += ms; pads = p ? [p] : []; g.padFrame(T); g.navSync(); }, take = (a) => a.splice(0).join();
const menu = () => [node('cont', 0, 100, 440, 40, { cls: 'a' }), node('single', 0, 150, 440), node('', 0, 200, 440), node('opt', 0, 250, 440), node('scr:new', 600, 250, 300)];
// ---- arrows
cg.list = menu(); g.navSync(); T += 2000;
key('Enter'); check(take(log) === 'old Enter', 'without a mark Enter keeps its old work');
key('ArrowDown'); check(cur() === 'cont' && take(sounds) === 'choice', 'the first arrow shows the mark on the main button');
key('ArrowDown'); key('ArrowDown'); check(cur() === 'opt', 'down steps over a button without an action', cur());
key('ArrowRight'); check(cur() === 'scr:new', 'right goes to the other column'); take(sounds); key('ArrowRight'); check(cur() === 'scr:new' && !sounds.length, 'nothing further: the mark stays, no sound');
key('ArrowLeft'); check(cur() === 'opt', 'left comes back'); key('Enter'); check(take(log) === 'opt', 'Enter presses the marked button');
cg.list = menu(); check(cur() === 'opt', 'the mark outlives a redraw');
cg.list = [node('mpready:1', 0, 0), node('mpleave', 200, 0)]; g.screen('mproom'); cg.list[0].classList.add('a'); check(cur() === 'mpready:1', 'a new screen marks its main button'); cg.list = [node('mpleave', 200, 0), node('mpready:0', 0, 0)]; check(cur() === 'mpready:0', 'a button that changed its value keeps the mark');
const range = node(undefined, 0, 0, 300, 20, { tagName: 'INPUT', type: 'range', min: 0, max: 100, step: 1, value: 50 }); range.dataset.v = 'fx'; cg.list = [range, node('optback', 0, 100)]; g.screen('opt'); g.navSync(); take(log); key('ArrowRight'); check(range.value === 55 && take(log) === 'input 55', 'left and right move a slider');
key('ArrowDown'); check(cur() === 'optback', 'down leaves the slider'); for (const h of on.mousemove) h({ movementX: 3, movementY: 0, shiftKey: true }); check(cur() === '0 marks', 'the mouse hides the mark');
// ---- gamepad in a menu
cg.list = menu(); g.screen('main'); frame(pad()); frame(pad([13])); frame(pad()); frame(pad([13])); check(cur() === 'single', 'the D-pad moves the mark', cur());
frame(pad([13]), 100); check(cur() === 'single', 'a short hold is one step'); frame(pad([13]), 400); check(cur() === 'opt', 'a long hold repeats'); frame(pad()); frame(pad([], [0, -1, 0, 0])); check(cur() === 'single', 'the stick moves it too');
frame(pad()); take(log); frame(pad([0])); frame(pad([0])); check(take(log) === 'single', 'A presses once');
cg.list = [node('scr:pad', 0, 0), node('buy', 0, 100, 100, 40, { cls: 'a' })]; g.screen('gar'); frame(pad()); frame(pad([1])); check(take(log) === 'scr:pad', 'B goes back');
key('Escape'); check(take(log) === 'scr:pad', 'Esc goes back'); key('Escape', { target: { tagName: 'INPUT', type: 'text' } }); check(take(log) === 'scr:pad', 'from a text field too');
cg.list = menu(); cg.list.push(node('mpscr:mp', 0, 300)); g.screen('main'); frame(pad()); key('Escape'); frame(pad([1])); frame(pad()); check(!log.length, 'the main menu has nowhere to go back');
// ---- gamepad in a race
const out = [0, 0]; frame(pad([2])); body.classList.set('g'); frame(pad([2, 0])); g.inputKeys(out); check(out[0] === sim.IN_ACCEL, 'Y held since the menu does not fire, the throttle works');
frame(pad([0])); frame(pad([2, 0])); g.inputKeys(out); check(out[0] === (sim.IN_ACCEL | sim.IN_FIRE), 'Y pressed again fires');
frame(pad([], [-1, 0, 0, 0])); g.inputKeys(out); check(out[1] === 127, 'the stick steers'); take(log); frame(pad([9])); frame(pad([9])); frame(pad([6])); check(take(log) === 'Escape,KeyC', 'Start pauses, ZL changes the camera');
body.classList.set('k'); g.hold(true); g.screen('pause'); cg.list = [node('resume', 0, 0)]; frame(pad()); T += 1000; frame(pad([9])); check(take(log) === 'Escape', 'Start in the pause continues'); g.hold(false);
body.classList.set('g'); frame(pad()); body.classList.set('g f'); const again = node(undefined, 0, 0, 100, 40, { id: 'fa', cls: 'a' }); f.list = [again, fm]; frame(pad()); frame(pad([0]), 300); check(!log.length, 'fire at the finish presses nothing'); frame(pad(), 1000); frame(pad([0])); check(take(log) === 'fa', 'later A races again');
// ---- another layout
body.classList.set('g'); const odd = (b, hat, x = 0) => pad(b, [x, 0, 0, 0, 0, 0, 0, 0, 0, hat], { mapping: '', index: 3 });
frame(odd([0], 3.28, -1)); g.inputKeys(out); check(out[0] === sim.IN_ACCEL && out[1] === 0, 'an unknown pad drives; its axis stuck from the start does not steer'); frame(odd([], 3.28, 0)); frame(odd([], 3.28, -1)); g.inputKeys(out); check(out[1] === 127, 'and steers after it was seen at rest');
frame(odd([], -1 + 2 * 2 / 7)); g.inputKeys(out); check(out[1] < 0, 'its hat to the right steers right'); frame(odd([], 0)); g.inputKeys(out); check(out[1] === 0, 'a hat that is not there does nothing'); frame(null); g.inputKeys(out); check(out[0] === 0 && out[1] === 0, 'a pulled out pad lets everything go');
// ---- SEGA and SNES layouts
{
  const { IN_ACCEL: GAS, IN_BACK: BACK, IN_FIRE: FIRE, IN_MINE: MINE, IN_BOOST: BOOST } = sim, hold = (...b) => { frame(pad()); g.inputKeys(out); T += 1000; frame(pad(b)); g.inputKeys(out); return out[0]; };
  g.layout('modern'); check(hold(0) === GAS && hold(2) === FIRE && hold(1) === MINE && hold(3) === BOOST && hold(7) === sim.IN_BRAKE && hold(0, 13) === BACK && hold(4, 5) === 0, 'Modern: B throttle, Y fire, A mine, X boost, ZR handbrake, down brakes');
  g.layout('xbox'); check(hold(0) === GAS && hold(2) === FIRE && hold(1) === MINE && hold(3) === BOOST && hold(7) === sim.IN_BRAKE && /fire:0\|X\]/.test(g.keysDraw()) && /brake:0\|RT\]/.test(g.keysDraw()), 'Xbox: the same places under its own letters');
  take(log); key('KeyC', { ctrlKey: true }); check(!log.length, 'Ctrl+C leaves the camera alone'); key('KeyC'); check(take(log) === 'KeyC', 'C changes it');
  g.layout('sega'); check(hold(1) === GAS && hold(0) === FIRE && hold(5) === MINE && hold(7) === MINE && [2, 3, 4, 6].every((i) => hold(i) === BOOST) && hold(1, 13) === BACK, 'SEGA: A fire, B throttle, C mine, X Y Z boost, down brakes');
  const raw = (b, x = 0, y = 0) => { frame(pad([], [0, 0], { mapping: '' })); g.inputKeys(out); T += 1000; frame(pad(b, [x, y], { mapping: '' })); g.inputKeys(out); return out[0]; };
  check(raw([9]) === sim.IN_BRAKE && raw([1], 0, 1) === BACK && raw([1], -1, 0) === GAS && out[1] > 0, 'a raw SEGA pad: R handbrake, its D-pad on the axes brakes and steers'); take(log); raw([11]); raw([8]); check(take(log) === 'Escape,KeyC', 'its Start pauses, L changes the camera'); frame(pad());
  hold(1); frame(pad(), 60); g.inputKeys(out); frame(pad([1]), 60); g.inputKeys(out); check(out[0] === (GAS | BOOST), 'SEGA: B twice boosts'); frame(pad([1])); g.inputKeys(out); check(out[0] === GAS, 'once, while B stays held');
  hold(1); frame(pad(), 60); frame(pad([1]), 500); g.inputKeys(out); check(out[0] === GAS, 'two slow presses do not boost');
  frame(pad()); body.classList.set('k'); frame(pad([0, 1])); body.classList.set('g'); frame(pad([0, 1])); g.inputKeys(out); check(out[0] === GAS, 'held since the menu: the throttle works, the gun waits'); g.layout('modern');
}
{
  body.classList.set('g'); g.layout('modern'); frame(pad([], [0, 0, 0, 0], { id: 'one' })); frame(null); frame(pad([], [-1, 0], { mapping: '', id: 'two' })); g.inputKeys(out); check(out[1] === 0, 'a new device in the old place proves its rest anew'); frame(null);
  const n = src('net.js'), at = n.indexOf('function netReady'), net = { live: true, p: { seq: 30, ack: 0 } }; let flushed = 0, ready = runInNewContext(n.slice(at, n.indexOf('function netStep')) + ';netReady', { net, PRED_MAX: sim.PRED_MAX, netFlush: () => flushed++ });
  T += 1000; for (const c of [1, 2]) { for (const h of on.keydown) h({ code: 'KeyW', key: 'w', repeat: false, preventDefault() {}, target: body }); if (c === 1) for (const h of on.keyup) h({ code: 'KeyW', key: 'w', preventDefault() {} }); T += 100; }
  const full = ready(); net.p.ack = 5; if (ready()) g.inputKeys(out); check(!full && flushed === 1 && out[0] === (sim.IN_ACCEL | sim.IN_BOOST), 'a double press waits for room in the queue'); for (const h of on.keyup) h({ code: 'KeyW', key: 'w', preventDefault() {} }); g.inputKeys(out);
}
// ---- the table of points
{
  const r = src('rider.js'), from = r.indexOf('let topData'), box = { innerHTML: '', parentNode: { style: {} }, set textContent(v) { this.innerHTML = v; } }, asks = [], turn = () => new Promise((d) => setImmediate(d));
  const t = runInNewContext(r.slice(from, r.indexOf('// another tab changed', from)) + ';({ topLoad, topDrop })', { performance: { now: () => 5000 }, fetch: () => new Promise((d) => asks.push(d)), AbortSignal, riderNum: String, campScr: 'mp', mpOn: () => true, $: () => box });
  const ans = (nick) => ({ ok: true, json: async () => ({ rows: [[nick, 5]], place: 1 }) });
  t.topLoad(); asks[0](ans('OLD')); await turn(); check(/OLD/.test(box.innerHTML) && !box.parentNode.style.visibility, 'the table is shown'); t.topDrop(); check(box.innerHTML === '' && box.parentNode.style.visibility === 'hidden' && asks.length === 2, 'another profile hides it at once and asks anew');
  asks[1]({ ok: false }); await turn(); check(box.innerHTML === '', 'a refusal brings nothing old back'); t.topDrop(); t.topDrop(); asks[3](ans('NEW')); asks[2](ans('LATE')); await turn(); check(/NEW/.test(box.innerHTML), 'a late answer is dropped');
}
// ---- the player's own buttons
{
  const keys = (...c) => { for (const x of c) for (const h of on.keydown) h({ code: x, key: x, repeat: false, preventDefault() {}, target: body }); g.inputKeys(out); for (const x of c) for (const h of on.keyup) h({ code: x, key: x, preventDefault() {} }); return out[0]; };
  const { IN_ACCEL: GAS, IN_FIRE: FIRE, IN_MINE: MINE, IN_BOOST: BOOST } = sim; frame(null); body.classList.set('k'); g.screen('keys'); cg.list = [node('keysback', 0, 0)]; take(log);
  g.keysAct('set', 'key', 'fire', '0'); check(/\[keys:set:key:fire:0\|Press/.test(g.keysDraw()), 'the cell waits'); key('F5'); check(g.wait() && g.note(), 'a browser key is refused'); key('Escape'); check(!g.wait() && !log.length && g.keyTable().fire[0] === 'KeyF', 'Esc cancels and goes nowhere');
  g.keysAct('set', 'key', 'fire', '0'); key('KeyX'); g.keysAct('set', 'key', 'mine', '0'); key('KeyW'); check(g.keyTable().fire.join() === 'KeyX,KeyQ' && g.keyTable().gas.join() === 'ArrowUp,' && g.keyTable().mine[0] === 'KeyW', 'a taken key moves to its new action');
  g.keysAct('set', 'key', 'mine', '0'); key('ArrowUp'); check(/Throttle has no button/.test(g.note()), 'an action left without a button is named'); g.keysAct('set', 'key', 'gas', '0'); key('Enter'); g.keysAct('set', 'key', 'boost', '1'); key('KeyC');
  body.classList.set('g'); check(keys('Enter') === GAS && keys('KeyX') === FIRE && keys('ArrowUp') === MINE && keys('KeyC') === BOOST && keys('KeyF') === 0 && !log.length, 'the new keys drive, the old ones are free');
  body.classList.set('k'); g.keysAct('set', 'key', 'boost', '1'); g.keysAct('set', 'key', 'boost', '1'); check(g.keyTable().boost.join() === 'ShiftLeft,' && !g.wait(), 'a second click empties the cell');
  const P = () => g.padTable(); g.keysAct('set', 'pad', 'fire', '0'); frame(pad([3])); check(P().fire.join() === '3' && !g.wait(), 'a gamepad button is taken'); frame(pad([3])); frame(pad()); g.keysAct('set', 'pad', 'pause', '0'); frame(pad([7])); check(P().pause.join() === '7' && !P().brake.length, 'a taken one moves too');
  g.keysAct('set', 'pad', 'gas', '0'); frame(pad()); frame(pad([0])); frame(pad()); body.classList.set('g'); frame(pad([0, 3])); g.inputKeys(out); check(out[0] === (GAS | FIRE), 'and they drive'); frame(pad()); frame(pad([7])); check(take(log) === 'Escape', 'the new pause pauses');
  body.classList.set('k'); frame(pad()); g.keysAct('set', 'pad', 'gas', '0'); frame(pad([], [0, -1, 0, 0])); check(P().gas.join() === '16' && g.keysDraw().includes('Stick &uarr;'), 'the stick can be given to an action'); g.keysAct('set', 'pad', 'fire', '0'); frame(pad()); frame(pad([], [0, 0, 1, 0])); frame(pad());
  body.classList.set('g'); frame(pad([], [-0.7, -0.7, 1, 0])); g.inputKeys(out); check(out[0] === (GAS | FIRE) && out[1] > 0, 'it drives there and still steers'); frame(pad());
  body.classList.set('k'); g.keysAct('set', 'pad', 'mine', '0'); frame(pad([], [-1, 0, 0, 0])); frame(pad()); body.classList.set('g'); frame(pad([], [-1, 0, 0, 0])); g.inputKeys(out); check(out[0] === MINE && out[1] === 0, 'a side given away steers no more'); frame(pad());
  body.classList.set('k'); g.keysAct('std'); frame(null); body.classList.set('g'); T += 1000; keys('KeyW'); T += 100; check(keys('ArrowUp') === (GAS | BOOST), 'the throttle key twice boosts'); T += 1000; check(keys('KeyW') === GAS, 'once does not'); body.classList.set('k'); g.keysAct('set', 'key', 'fire', '0'); key('KeyX'); g.keysAct('set', 'pad', 'fire', '0'); frame(pad()); frame(pad([3]));
  { const was = JSON.stringify(P().left); body.classList.set('k'); g.keysAct('pad', 'modern'); g.keysAct('set', 'pad', 'left', '0'); g.keysAct('set', 'pad', 'left', '0'); body.classList.set('g');
    frame(pad([], [-1, 0, 0, 0])); g.inputKeys(out); const l = out[1]; frame(pad([], [1, 0, 0, 0])); g.inputKeys(out); check(was && l === 0 && out[1] === -127, 'an emptied side of the stick steers no more, the other one does'); frame(pad());
    body.classList.set('k'); g.keysAct('set', 'pad', 'fire', '0'); frame(pad([3])); frame(pad()); }
  const [k1, p1] = g.load(); check(k1.fire[0] === 'KeyX' && p1.fire[0] === 3, 'both tables are kept'); store.scrapKeys = '{"gas":5}'; check(g.load()[0] === null, 'a broken one is dropped');
  body.classList.set('k'); g.keysAct('std'); g.keysAct('pad', 'modern'); check(g.keyTable().fire[0] === 'KeyF' && P().gas.join() === '0', 'Default brings the first buttons back');
}
// ---- a restart met at the entry, on each screen
for (const from of ['mp', 'mpmake', 'mplist']) {
  const s = { scr: from, up: false, timers: [] }, q = runInNewContext(src('netmenu.js') + ';({ go: () => mpDo({ t: "list" }), msg: () => mpMsg, html: () => mpDraw(campScr) })', new Proxy({ ...env, Promise, body: { className: 'k' }, SERVER_RESTART: 'RESTART', RIDER_TEXT: { restart: 'RESTART' }, riderCall: async () => 'restart', net: null, topAt: 0, topRows: () => '', topLoad: async () => s.up, mpRedraw() {}, campShow: (v) => { s.scr = v; }, setTimeout: (f) => { s.timers.push(f); }, setInterval() {}, rider: null, clamp: (v) => v }, { get: (o, k) => k === 'campScr' ? s.scr : o[k], has: (o, k) => k === 'campScr' || k in o }));
  const turns = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
  await q.go(); await turns(); let asked = 0; const html = q.html(), told = s.scr === 'mp' && /class=alarm>RESTART/.test(html) && s.timers.length === 1; asked = s.timers.length; s.up = true; s.timers.splice(0).forEach((x) => x()); await turns();
  check(told && q.msg() === 'The server is back', 'a restart at the entry from ' + from + ': red notice, then the server is back', told ? q.msg() : s.scr + ', ' + asked);
}
// ---- window out of focus
body.classList.set('k'); cg.list = menu(); g.screen('main'); frame(pad()); T += 2000; key('ArrowDown'); const at = cur(); take(log);
focus = false; frame(pad([13])); frame(pad()); frame(pad([0])); frame(pad()); check(cur() === at && !log.length, 'out of focus the gamepad does nothing in a menu', cur() + ' ' + log);
frame(pad([0, 13])); focus = true; frame(pad([0, 13])); frame(pad([0, 13]), 500); check(cur() === at && !log.length, 'buttons held at the return wait for a release', cur() + ' ' + log);
frame(pad()); frame(pad([13])); check(cur() !== at && !log.length, 'after a release the gamepad works again', cur());
body.classList.set('g'); frame(pad()); frame(pad([0])); g.inputKeys(out); const gas = out[0]; focus = false; frame(pad([0])); g.inputKeys(out); check(gas === sim.IN_ACCEL && out[0] === 0, 'out of focus the gamepad does not drive', gas + ' ' + out[0]);
focus = true; frame(pad([0, 2])); g.inputKeys(out); check(out[0] === sim.IN_ACCEL, 'at the return the throttle resumes and held fire waits', out[0]);
frame(pad([0])); frame(pad([0, 2])); g.inputKeys(out); check(out[0] === (sim.IN_ACCEL | sim.IN_FIRE), 'fire works after a release', out[0]);
// ---- sounds
const uiWave = runInNewContext(audio.slice(audio.indexOf('const UI_LEN'), audio.indexOf('const uiBuf')) + '\nuiWave', { ...sim, Math, Float32Array });
for (const n of ['choice', 'selected', 'car']) { const w = uiWave(n, 48000), top = Math.max(...w.map(Math.abs)), end = Math.max(...w.slice(-240).map(Math.abs)); check(w.every(Number.isFinite) && top > 0.1 && top < 0.5 && Math.abs(w[0]) < 0.01 && end < 0.002, n + ' is a clean short sound', `peak ${top.toFixed(2)}, ${(w.length / 48).toFixed(0)} ms`); }
console.log(bad ? bad + ' FAILED' : 'menu: all passed'); process.exit(bad ? 1 : 0);
