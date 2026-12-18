// Touch controls of a race: stick or arrows on the left, buttons on the right
const TOUCH_STD = { steer: 'stick', gas: 'auto' }, TOUCH_SETS = { steer: [['stick', 'Stick'], ['arrows', 'Arrows']], gas: [['auto', 'Automatic'], ['pedal', 'Pedal']] };
const touchOpt = Object.fromEntries(Object.entries(TOUCH_SETS).map(([k, list]) => { const v = kept('scrapTouch_' + k, TOUCH_STD[k]); return [k, list.some(([id]) => id === v) ? v : TOUCH_STD[k]]; }));
const TOUCH_BITS = { gas: IN_ACCEL, back: IN_BACK, brake: IN_BRAKE, fire: IN_FIRE, mine: IN_MINE, boost: IN_BOOST };
const touches = new Map(); // pointer id: { act, gas, x, y, dx }
const touchUpright = matchMedia('(orientation: portrait) and (max-width: 600px)');
let touchOn = false, touchTap = 0, touchQuit = 0, fullOff = false; // touchQuit: timer of the second tap
function touchShow(on) {
  if (on === touchOn) return;
  touchOn = on; document.documentElement.classList.toggle('t', on); if (!on) touchDrop();
  if (body.classList.contains('k') && optTab === 'keys') campDraw();
}
function touchMark() {
  const acts = new Set([...touches.values()].flatMap((p) => p.gas ? [p.act, 'gas'] : [p.act]));
  for (const b of $('t').querySelectorAll('[data-t]')) b.classList.toggle('on', acts.has(b.dataset.t));
}
function touchAsk(on) { clearTimeout(touchQuit); touchQuit = on ? setTimeout(touchAsk, 2500) : 0; $('t').classList.toggle('quit', !!on); }
function touchDrop() { touches.clear(); touchTap = 0; touchAsk(false); touchStick(null); touchMark(); }
// The stick stands where the thumb came down.
function touchStick(p) {
  const s = $('ts'), r = p && p.r; s.classList.toggle('on', !!p);
  s.style.left = p ? p.x - r + 'px' : ''; s.style.top = p ? p.y - r + 'px' : ''; s.style.bottom = p ? 'auto' : '';
  $('tk').style.transform = p ? `translateX(${clamp(p.dx, -r, r).toFixed(1)}px)` : '';
}
// The button under a point, its edge widened a little.
function touchAt(x, y) {
  let best = '', near = 12;
  for (const b of $('t').querySelectorAll('[data-t]')) {
    const r = b.getBoundingClientRect(); if (!r.width) continue;
    const d = hypot(max(r.left - x, 0, x - r.right), max(r.top - y, 0, y - r.bottom)); if (d < near) { near = d; best = b.dataset.t; }
  }
  return best;
}
function touchPress(p, act) { p.act = act; if (act === 'gas') p.gas = true; touchTap |= TOUCH_BITS[act] || 0; }
function touchDown(e) {
  if (e.pointerType === 'mouse' && e.button) return;
  e.preventDefault(); const x = e.clientX, y = e.clientY, act = touchAt(x, y);
  if (act === 'cam') return KEY_ONCE.cam();
  if (act === 'pause') {
    // leaving a network race takes a second tap
    if (race.names && !touchQuit) return touchAsk(true);
    touchDrop(); return KEY_ONCE.Escape();
  }
  if (e.pointerType === 'mouse') $('t').setPointerCapture(e.pointerId);
  const p = { act: '', gas: false, x, y, dx: 0, r: 0 };
  if (!act && touchOpt.steer === 'stick' && x < innerWidth * 0.45 && ![...touches.values()].some((q) => q.act === 'stick')) { p.act = 'stick'; p.r = $('ts').offsetWidth / 2; touchStick(p); } else touchPress(p, act);
  touches.set(e.pointerId, p); touchMark();
}
function touchMove(e) {
  const p = touches.get(e.pointerId); if (!p) return;
  if (p.act === 'stick') {
    p.dx = e.clientX - p.x;
    // past its edge the stick follows the thumb
    if (abs(p.dx) > p.r) { p.x += p.dx - sign(p.dx) * p.r; p.dx = sign(p.dx) * p.r; }
    return touchStick(p);
  }
  const act = touchAt(e.clientX, e.clientY);
  if (act !== p.act && act !== 'pause' && act !== 'cam') { touchPress(p, act); touchMark(); }
}
function touchUp(e) { const p = touches.get(e.pointerId); if (!p) return; touches.delete(e.pointerId); if (p.act === 'stick') touchStick(null); touchMark(); }
// out: held buttons, wheel -1..1 to the right, analog or not
function touchKeys() {
  let b = touchTap, x = 0, stick = false; touchTap = 0; if (touchCovered()) return { b: 0, x, stick }; if (touchOpt.gas === 'auto') b |= IN_ACCEL;
  for (const p of touches.values()) {
    b |= TOUCH_BITS[p.act] || 0; if (p.gas) b |= IN_ACCEL;
    if (p.act === 'left') x = -1; else if (p.act === 'right') x = 1;
    else if (p.act === 'stick') { const v = p.dx / p.r; stick = true; x = abs(v) < 0.08 ? 0 : sign(v) * ((abs(v) - 0.08) / 0.92) ** 1.4; }
  }
  if (b & IN_BACK) b &= ~IN_ACCEL;
  return { b, x, stick };
}
function touchSet(k, v) { touchOpt[k] = v; keep('scrapTouch_' + k, v); touchLook(); }
function touchLook() { const c = $('t').classList; c.toggle('arrows', touchOpt.steer === 'arrows'); c.toggle('pedal', touchOpt.gas === 'pedal'); }
// Full screen held sideways, where the browser lets a page have it.
function touchFull() {
  const d = document.documentElement; if (!touchOn || APP || fullOff || document.fullscreenElement || !d.requestFullscreen) return;
  d.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
}
const touchCovered = () => document.hidden || touchUpright.matches;
const touchTurn = () => { if (touchCovered()) { touchDrop(); touchHold(); } };
const touchHold = () => { if (touchOn && body.className === 'g' && !demo && !race.names && !paused) raceHold(); };
touchLook(); touchShow(matchMedia('(pointer: coarse)').matches);
$('t').addEventListener('pointerdown', touchDown);
$('t').addEventListener('touchstart', (e) => e.preventDefault(), { passive: false }); // no zoom, loupe or late click
addEventListener('pointermove', touchMove);
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, touchUp);
addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') touchShow(true); }, true);
addEventListener('click', (e) => { if (!touchOn) return; audioStart(); musicReady(); musicTap(); const b = e.target.closest?.('button'); if (b && !/^install/.test(b.dataset.a)) touchFull(); });
addEventListener('touchend', () => { if (AC) { audioStart(); musicTap(); } }, { passive: true });
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && !document.hidden) fullOff = true; });
for (const n of ['blur', 'pagehide']) addEventListener(n, touchDrop);
document.addEventListener('visibilitychange', touchTurn);
touchUpright.addEventListener('change', touchTurn);
addEventListener('focusout', () => { if (touchOn) scrollTo(0, 0); }); // iOS leaves the page moved after its keyboard
