// Keyboard and gamepad input into sim/car.js IN_* bits
// Held keys in press order (later opposite key wins), a tap counts for one step
const keyDown = new Map(), keyTap = new Set(); let keySeq = 0;
const KEY_ONCE = {}; // one-shot actions: cam, Escape, Enter
const KEY_GAME = /^(Arrow(Up|Down|Left|Right)|Space|Shift(Left|Right)|Key[WASDEFQ])$/;
// number pad key or no code: key name, then its old number
const KEY_NAME = { ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight', ' ': 'Space', Shift: 'ShiftLeft', Escape: 'Escape', Enter: 'Enter' };
const KEY_NUM = { 13: 'Enter', 16: 'ShiftLeft', 27: 'Escape', 32: 'Space', 37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown', 65: 'KeyA', 67: 'KeyC', 68: 'KeyD', 69: 'KeyE', 70: 'KeyF', 81: 'KeyQ', 83: 'KeyS', 87: 'KeyW' };
const keyCode = (e) => { const c = e.code || ''; return c && c.slice(0, 6) !== 'Numpad' ? c : KEY_NAME[e.key] || c || KEY_NUM[e.keyCode] || (e.key && e.key.length === 1 ? 'Key' + e.key.toUpperCase() : ''); };
const keysDrop = () => { keyDown.clear(); keyTap.clear(); };
// Shift state from the event flag
const keyMods = (e) => { if (e.shiftKey === false) { keyDown.delete('ShiftLeft'); keyDown.delete('ShiftRight'); } };
addEventListener('keydown', (e) => {
  const c = keyCode(e), racing = body.classList.contains('g');
  if (!racing && e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) { if ((c === 'Escape' || (e.target.type === 'text' && /^Arrow(Up|Down)$/.test(c))) && !keyWait && menuKey(c, e)) e.preventDefault(); return; } // in a race every key is the race's
  if (keysCatch(c, e)) return;
  if (!e.ctrlKey && !e.altKey && !e.metaKey && menuKey(c, e)) { e.preventDefault(); return; }
  if (c === 'KeyC' && (e.ctrlKey || e.metaKey)) return; // ignore copy shortcuts
  const a = keyAct(c); if (a === 'cam' && !e.repeat) { KEY_ONCE.cam(); e.preventDefault(); return; }
  if (!e.repeat && KEY_ONCE[c] && !(a && racing && !body.classList.contains('f'))) { KEY_ONCE[c](); e.preventDefault(); return; }
  if (c !== 'ShiftLeft' && c !== 'ShiftRight') keyMods(e);
  if (a || KEY_GAME.test(c)) { if (!keyDown.has(c)) { keyDown.set(c, ++keySeq); if (racing) { touchShow(false); keyTap.add(c); if (a === 'gas' && !e.repeat) gasTap(performance.now()); } } if (racing) e.preventDefault(); }
  // block Alt and Tab defaults in a race
  else if (racing && (c === 'AltLeft' || c === 'AltRight' || c === 'Tab' || c === 'F10' || c === 'ContextMenu')) e.preventDefault();
}, true);
addEventListener('keyup', (e) => {
  const c = keyCode(e); keyDown.delete(c); if (c === 'ShiftLeft' || c === 'ShiftRight') { if (!e.shiftKey) { keyDown.delete('ShiftLeft'); keyDown.delete('ShiftRight'); } } else keyMods(e);
  if (/^(Meta|OS)/.test(c)) keysDrop(); // keys let go under Cmd or Win send no keyup
  // block Space and Alt keyup defaults
  if (body.classList.contains('g') && (keyAct(c) || KEY_GAME.test(c) || c === 'AltLeft' || c === 'AltRight')) e.preventDefault();
}, true);
addEventListener('mousemove', keyMods);
addEventListener('contextmenu', (e) => { if (body.classList.contains('g')) e.preventDefault(); }); // keep the browser menu from taking the keyboard
// release all keys on focus loss, drop nothing on return
addEventListener('blur', keysDrop); addEventListener('pagehide', keysDrop);
document.addEventListener('visibilitychange', () => { if (document.hidden) keysDrop(); });
let me = 0; // the player's car
// Gamepad used last. Other layouts by the same button numbers, hat from axis 9.
let pad = null, padId = -1, padOld = 0, padBlock = 0, padAway = false, padDir = ''; const padFree = {};
let gasAt = -1e9, gasTwice = false; // the throttle pressed twice boosts
function gasTap(t) { if (t - gasAt < 300) { gasTwice = true; gasAt = -1e9; } else gasAt = t; }
function padRead(p) {
  const std = p.mapping === 'standard', old = padFree[p.index], free = old && old.id === p.id ? old : padFree[p.index] = Object.assign([], { id: p.id }), b = Array.from({ length: 16 }, (_, i) => p.buttons[i] ? p.buttons[i].value : 0);
  // use an axis of an unknown device after it was seen at rest
  const axis = (i) => { const v = p.axes[i] || 0; if (abs(v) < 0.3) free[i] = true; return std || free[i] ? v : 0; };
  if (!std && p.axes.length > 9) { const h = (p.axes[9] + 1) * 3.5, k = round(h); if (k >= 0 && k < 8 && abs(h - k) < 0.1) { if (k === 7 || k < 2) b[12] = 1; if (k > 2 && k < 6) b[13] = 1; if (k > 4) b[14] = 1; if (k > 0 && k < 4) b[15] = 1; } }
  let mask = 0; b.forEach((v, i) => { if (v > (i === 6 || i === 7 ? 0.15 : 0.5)) mask |= 1 << i; });
  const x = axis(0), y = axis(1), way = (h, v, at) => { if (abs(v) > 0.5 && abs(v) >= abs(h) * 0.9) mask |= 1 << at + (v > 0); if (abs(h) > 0.5 && abs(h) >= abs(v) * 0.9) mask |= 1 << at + 2 + (h > 0); };
  way(x, y, 16); if (std) way(axis(2), axis(3), 20);
  const dir = ['up', 'down', 'left', 'right'].find((_, i) => mask & 4096 << i) || ['up', 'down', 'left', 'right'].find((_, i) => mask & 65536 << i) || '';
  return { x, mask, dir, std, v: b };
}
// once a frame: menus, pause and camera
// no gamepad input while the window is hidden or out of focus
function padDrop() { pad = null; padOld = padBlock = 0; padAway = true; gasAt = -1e9; gasTwice = false; navHold('', performance.now()); }
addEventListener('blur', padDrop); addEventListener('pagehide', padDrop);
document.addEventListener('visibilitychange', () => { if (document.hidden) padDrop(); });
function padFrame(t) {
  if (document.hidden || !document.hasFocus()) return padDrop();
  const list = Array.from(navigator.getGamepads ? navigator.getGamepads() : []).filter((p) => p && p.connected), got = list.map((p) => [p, padRead(p)]);
  for (const i in padFree) if (!list.some((p) => p.index === +i)) delete padFree[i]; // a new device proves its rest anew
  for (const [p, r] of got) if (r.mask || r.dir) { padId = p.index; break; }
  const own = got.find(([p]) => p.index === padId) || got.find(([p]) => p.mapping === 'standard') || got[0]; pad = own ? own[1] : null;
  const mask = pad ? pad.mask : 0; let dir = pad ? pad.dir : '';
  if (padAway) { padAway = false; padOld = mask; padDir = dir; padBlock = mask & padBits('fire', 'mine', 'boost'); }
  if (dir === padDir) dir = ''; else padDir = '';
  const hit = mask & ~padOld; padOld = mask;
  if (body.classList.contains('g') && !body.classList.contains('f')) {
    padBlock &= mask; if (hit) touchShow(false);
    if (hit & padBits('gas')) gasTap(t);
    if (hit & padBits('pause')) KEY_ONCE.Escape(); else if (hit & padBits('cam')) KEY_ONCE.cam();
  } else { gasTwice = false; gasAt = -1e9; padBlock = mask & padBits('fire', 'mine', 'boost'); if (keyWait) { keysPad(hit); navHold(dir, t); } else menuPad(dir, hit, t); } // ignore buttons held since the menu
}
// Constant steering rate at a given speed.
function digitalSteer(direction, car, state) {
  if (!direction) return 0;
  const o = me * CAR_N, speed = Math.hypot(state[o + C_VX], state[o + C_VY]);
  // Stock response up to 10 m/s, 60% rate at 50 m/s and above.
  const rate = 1 - 0.4 * clamp((speed - 10) / 40, 0, 1);
  if (rate === 1) return direction;
  const angle = max(0, direction * state[o + C_STEER]);
  return direction * min(1, (angle + car.steerSpeed * SIM_DT * rate) / MAX_STEER);
}
// out[0]: IN_* bits, out[1]: wheel -127..127, out[2]: level of throttle, brake or reverse 1..255
function inputKeys(out) {
  const T = keyTable(), at = (a) => T[a].reduce((m, c) => c ? max(m, keyDown.get(c) || 0, keyTap.has(c) ? keySeq + 1 : 0) : m, 0), k = (a) => at(a) > 0;
  const up = at('gas'), dn = at('back'), lf = at('left'), rt = at('right');
  let b = (up > dn ? IN_ACCEL : dn > 0 ? IN_BACK : up > 0 ? IN_ACCEL : 0) | (k('brake') ? IN_BRAKE : 0) | (k('mine') ? IN_MINE : 0) | (k('fire') ? IN_FIRE : 0) | (k('boost') ? IN_BOOST : 0);
  let s = lf > rt ? 1 : rt > 0 ? -1 : lf > 0 ? 1 : 0, lg = up > 0 ? 1 : 0, lb = dn > 0 ? 1 : 0, lk = b & IN_BRAKE ? 1 : 0;
  keyTap.clear();
  let stick = false;
  if (pad) {
    // smooth steering from a stick side assigned to it
    const T = padTable(), sides = (T.left.includes(18) ? 1 << 18 : 0) | (T.right.includes(19) ? 1 << 19 : 0), x = sides & (pad.x < 0 ? 1 << 18 : 1 << 19) ? pad.x : 0;
    const m = pad.mask & ~padBlock & ~sides, any = (a) => (m & padBits(a)) !== 0, low = any('back') && (m & padBits('back') & 139264) !== 0;
    if (any('gas')) b |= IN_ACCEL; if (any('fire')) b |= IN_FIRE; if (any('back')) b |= IN_BACK; if (any('brake')) b |= IN_BRAKE; if (any('mine')) b |= IN_MINE; if (any('boost')) b |= IN_BOOST;
    if (low) b = b & ~IN_ACCEL | IN_BACK; // down brakes over the throttle
    const lv = (a) => T[a].reduce((q, i) => m >> i & 1 ? max(q, i === 6 || i === 7 ? clamp((pad.v[i] - 0.15) / 0.8, 0.02, 1) : 1) : q, 0);
    lg = max(lg, lv('gas')); lb = max(lb, lv('back')); lk = max(lk, lv('brake')); if ((b & IN_ACCEL) && (b & IN_BACK)) b &= lb > lg ? ~IN_ACCEL : ~IN_BACK;
    // stick: dead zone and response curve
    const ax = abs(x) < 0.12 ? 0 : sign(x) * ((abs(x) - 0.12) / 0.88) ** 1.5;
    if (any('left') || any('right')) s = any('right') ? -1 : 1;
    else if (abs(ax) > abs(s)) { s = -ax; stick = true; }
  }
  if (touchOn) {
    const T = touchKeys(); b |= T.b; if (T.b & IN_BACK) b &= ~IN_ACCEL;
    if (T.b & IN_ACCEL) lg = 1; if (T.b & IN_BACK) lb = 1; if (T.b & IN_BRAKE) lk = 1;
    if (T.x && abs(T.x) >= abs(s)) { s = -T.x; stick = T.stick; }
  }
  if (gasTwice) b |= IN_BOOST; gasTwice = false;
  if (!stick) s = digitalSteer(s, race.desc[me], race.cars);
  out[0] = b; out[1] = round(clamp(s, -1, 1) * 127); out[2] = round((b & IN_BRAKE ? lk : b & IN_ACCEL ? lg : b & IN_BACK ? lb : 1) * 255) || 255;
  return out;
}
