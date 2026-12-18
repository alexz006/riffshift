// Keyboard and gamepad buttons: defaults, the player's own and their screen.
const ACTS = [['gas', 'Throttle'], ['back', 'Brake, reverse'], ['left', 'Steer left'], ['right', 'Steer right'], ['fire', 'Fire'], ['mine', 'Mine'], ['boost', 'Boost'], ['brake', 'Handbrake'], ['cam', 'Camera'], ['pause', 'Pause']];
const KEYS_STD = { gas: ['ArrowUp', 'KeyW'], back: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], fire: ['KeyF', 'KeyQ'], mine: ['KeyE', ''], boost: ['ShiftLeft', 'ShiftRight'], brake: ['Space', ''], cam: ['KeyC', ''] };
// Button numbers per layout: 12-15 D-pad, 16-19 left stick, 20-23 right one. std: changes for a pad the browser knows.
const PAD_WAYS = { back: [13, 17], left: [14, 18], right: [15, 19] }, PAD_SIGNS = ['&uarr;', '&darr;', '&larr;', '&rarr;'];
const PAD_REST = [...PAD_SIGNS, ...PAD_SIGNS.map((s) => 'Stick ' + s), ...PAD_SIGNS.map((s) => 'R stick ' + s)], PAD_KEYS = { gas: [0], fire: [2], mine: [1], boost: [3], brake: [7], cam: [6], pause: [9], ...PAD_WAYS };
const PADS = {
  modern: { name: 'Modern', keys: PAD_KEYS, names: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', 'Select', 'Start', 'L stick', 'R stick', ...PAD_REST] },
  xbox: { name: 'Xbox', keys: PAD_KEYS, names: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L stick', 'R stick', ...PAD_REST] },
  sega: { name: 'SEGA', keys: { gas: [1], fire: [0], mine: [5, 7], boost: [2, 3, 4, 6], brake: [9], cam: [8], pause: [11], ...PAD_WAYS }, std: { brake: [], pause: [9] },
    names: ['A', 'B', 'X', 'Y', 'Z', 'C', 'Z', 'C', 'L', 'R', 'Mode', 'Start', ...PAD_SIGNS, ...PAD_SIGNS, ...PAD_SIGNS.map((s) => 'R stick ' + s)], stdNames: { 8: 'Mode', 9: 'Start', 10: 'L stick', 11: 'R stick' } }
};
// Replace an invalid saved table with the default one.
function keysLoad(name, std, ok) {
  try { const v = JSON.parse(kept(name, 'null')); if (v && Object.keys(std).every((a) => Array.isArray(v[a]) && v[a].length < 17 && v[a].every(ok))) return Object.fromEntries(Object.keys(std).map((a) => [a, v[a]])); } catch {}
  return null;
}
let optPad = kept('scrapPad', 'modern'); if (!Object.hasOwn(PADS, optPad)) optPad = 'modern';
let keyOwn = keysLoad('scrapKeys', KEYS_STD, (c) => typeof c === 'string' && /^\w*$/.test(c)), padOwn = keysLoad('scrapPadBtn', PADS.modern.keys, (i) => Number.isInteger(i) && i >= 0 && i < 24);
let keyWait = null, keyNote = ''; // the cell that waits for a button
const keyTable = () => keyOwn || KEYS_STD, padTable = () => padOwn || (pad && pad.std && PADS[optPad].std ? { ...PADS[optPad].keys, ...PADS[optPad].std } : PADS[optPad].keys);
const keyAct = (c) => { const T = keyTable(); if (c) for (const a in T) if (T[a].includes(c)) return a; return ''; };
const padBits = (...acts) => { let m = 0; for (const a of acts) for (const i of padTable()[a]) m |= 1 << i; return m; };
const KEY_SIGN = { ArrowUp: '&uarr;', ArrowDown: '&darr;', ArrowLeft: '&larr;', ArrowRight: '&rarr;', ShiftLeft: 'L Shift', ShiftRight: 'R Shift', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Backquote: '`', Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Minus: '-', Equal: '=', PageUp: 'Page Up', PageDown: 'Page Down', CapsLock: 'Caps Lock' };
const keyName = (c) => KEY_SIGN[c] || c.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
const padNames = (a) => [...new Set(padTable()[a].map((i) => pad && pad.std && PADS[optPad].stdNames?.[i] || PADS[optPad].names[i]))];
function keysSave() { keep('scrapKeys', JSON.stringify(keyOwn)); keep('scrapPadBtn', JSON.stringify(padOwn)); keep('scrapPad', optPad); }
// Assign a button, removing it from its old action.
function keySet(dev, act, slot, c) {
  const T = structuredClone(dev === 'key' ? keyTable() : padTable()); let from = '';
  if (c !== null) for (const a in T) if (a !== act && T[a].includes(c)) { from = a; T[a] = dev === 'key' ? T[a].map((x) => x === c ? '' : x) : T[a].filter((x) => x !== c); }
  if (dev === 'key') { T[act] = T[act].map((x) => x === c ? '' : x); T[act][slot] = c || ''; keyOwn = T; } else { T[act] = c === null ? [] : [c]; padOwn = T; }
  keyNote = from && !T[from].some((x) => x !== '') ? `${ACTS.find(([a]) => a === from)[1]} has no button now` : ''; keyWait = null; keysSave();
}
function keysAct(v, dev, act, slot) {
  if (v === 'touch') touchSet(dev, act);
  if (v === 'set') { const again = keyWait && keyWait.dev === dev && keyWait.act === act && keyWait.slot === +slot; if (again) keySet(dev, act, +slot, null); else { keyWait = { dev, act, slot: +slot }; keyNote = ''; } }
  else { keyWait = null; keyNote = ''; if (v === 'std') keyOwn = null; if (v === 'pad') { optPad = dev; padOwn = null; } keysSave(); }
  campDraw();
}
// Key for the waiting cell. Returns true when the key is used up.
function keysCatch(c, e) {
  if (!keyWait) return false; e.preventDefault(); if (e.repeat) return true;
  if (c === 'Escape') keyWait = null;
  else if (keyWait.dev === 'pad') return true;
  else if (!/^\w+$/.test(c) || /^(F\d+|(Meta|OS|Control|Alt)\w*|Tab|ContextMenu|NumLock|PrintScreen)$/.test(c)) keyNote = 'This key belongs to the browser, take another one';
  else { keySet('key', keyWait.act, keyWait.slot, c); uiSound('selected'); }
  campDraw(); return true;
}
function keysPad(hit) {
  if (!hit) return; const i = 31 - Math.clz32(hit & -hit);
  if (keyWait.dev === 'pad') { keySet('pad', keyWait.act, 0, i); uiSound('selected'); } else if (i === 1) keyWait = null; else return;
  campDraw();
}
function keysDraw() {
  const on = (d, a, s) => keyWait && keyWait.dev === d && keyWait.act === a && keyWait.slot === s;
  const cell = (d, a, s, text) => cBtn(`keys:set:${d}:${a}:${s}`, on(d, a, s) ? 'Press&hellip;' : text || '&ndash;', on(d, a, s) ? 'a' : '', false, 'min-height:36px;padding:5px 8px 1px;font-size:20px;text-transform:none;overflow:hidden');
  const line = (t, cells) => `<span>${t}</span>${cells}`, grid = (cols, inner) => `<div style="display:grid;grid-template-columns:${cols};gap:7px 10px;align-items:center">${inner}</div>`;
  const small = 'font-size:18px;min-height:32px;padding:4px 14px 1px', head = (t, btns) => `<div class=r style="align-items:center;gap:6px;min-height:34px"><div class=k style="margin-right:auto">${t}</div>${btns}</div>`;
  const help = keyWait ? (keyWait.dev === 'key' ? 'Press a key' : 'Press a gamepad button') + '. Esc cancels, a second click empties the cell' : 'Choose a cell, then press the new button. A button does one thing: it leaves its old place';
  const set = (k, t) => `<div>${t}</div><div class=r style="gap:6px">${TOUCH_SETS[k].map(([id, n]) => cBtn(`keys:touch:${k}:${id}`, n, touchOpt[k] === id ? 'on' : '', false, 'flex:1;font-size:22px;min-height:48px')).join('')}</div>`;
  return '<div class=r style="align-items:stretch"><div class="p col" style="flex:1;gap:9px">' + (touchOn ? head('Touch screen', '') + set('steer', 'Steering') + set('gas', 'Throttle') + '<div class=d style="font-size:15px">Stick: put a thumb anywhere on the left side and move it left or right. Automatic throttle: the car drives on by itself, the brake stops it and then reverses.</div>' :
    head('Keyboard', cBtn('keys:std', 'Default', keyOwn ? '' : 'on', false, small)) +
    grid('118px 1fr 1fr', ACTS.map(([a, t]) => line(t, a === 'pause' ? '<span class=d style="line-height:36px">Esc</span><span></span>' : [0, 1].map((s) => cell('key', a, s, keyTable()[a][s] && keyName(keyTable()[a][s]))).join(''))).join(''))) +
    '</div><div class="p col" style="flex:1;gap:9px">' + head('Gamepad', Object.entries(PADS).map(([id, p]) => cBtn('keys:pad:' + id, p.name, id === optPad && !padOwn ? 'on' : '', false, small)).join('')) +
    grid('118px 1fr', ACTS.map(([a, t]) => line(t, cell('pad', a, 0, padNames(a).join(' / ')))).join('')) +
    `</div></div><div class=d style="font-size:14px;line-height:18px;height:36px">${keyNote ? `<b class=c>${keyNote}</b>` : help + '.'} Throttle pressed twice: boost. Enter: start, continue. Mouse in the menus: drag to turn the view, wheel to zoom.</div>`;
}
