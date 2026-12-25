// Menus by arrow keys and gamepad: one marked button, kept through redraws.
let navOn = false, navName = '', navBox = null, navScreen = '', navQuiet = 0, navHeld = '', navNext = 0;
const NAV_BACK = ['skip', 'credits:back', 'resume', 'optback', 'after', 'scr:main', 'mpscr:mp', 'scr:pad', 'mpleave', 'mpexit', 'exit'];
const NAV_KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
function navScope() { return body.classList.contains('f') ? $('f') : body.classList.contains('k') ? $('cg') : null; }
const navItems = (scope) => [...scope.querySelectorAll('button, [data-a], a[href], input, #tp canvas')].filter((e) => !e.disabled && e.dataset.a !== '' && e.getBoundingClientRect().width > 0);
const navId = (e) => e.dataset.a || e.id || e.dataset.v || e.dataset.bot || e.dataset.track || e.dataset.cam || e.href || 'map' + [...e.parentNode.children].indexOf(e);
const navMid = (r) => [(r.left + r.right) / 2, (r.top + r.bottom) / 2];
// Nearest box in a direction: distance along it plus three times the sideways step.
function navPick(from, boxes, dir) {
  const flat = dir === 'left' || dir === 'right', s = dir === 'left' || dir === 'up' ? -1 : 1, [fx, fy] = navMid(from); let best = -1, cost = 1e9;
  boxes.forEach((b, i) => {
    const [x, y] = navMid(b), go = s * (flat ? x - fx : y - fy); if (go < 4) return;
    const gap = max(0, s > 0 ? (flat ? b.left - from.right : b.top - from.bottom) : (flat ? from.left - b.right : from.top - b.bottom));
    const side = max(0, flat ? max(b.top - from.bottom, from.top - b.bottom) : max(b.left - from.right, from.left - b.right));
    if (flat && side > 0) return; // left and right stay in the row
    const c = gap + side * 3 + abs(flat ? y - fy : x - fx) * 0.2; if (c < cost) { cost = c; best = i; }
  });
  return best;
}
function navMark(e) {
  for (const x of document.querySelectorAll('.cur')) x.classList.remove('cur');
  if (!e) return; e.classList.add('cur'); navName = navId(e); navBox = e.getBoundingClientRect();
  if (e.closest('[data-keep]')) e.scrollIntoView({ block: 'nearest' });
}
function navOff() { if (navOn) { navOn = false; navName = ''; navMark(null); } }
// Find the marked button after a redraw, or the main one on a new screen.
function navSync() {
  const scope = navScope(), screen = !scope ? '' : scope.id === 'f' ? 'f' : campScr;
  if (screen !== navScreen) { if (!navScreen) navQuiet = performance.now() + 900; navScreen = screen; navName = ''; navMark(null); }
  if (!navOn || !scope) return null;
  const now = scope.querySelector('.cur'); if (now && !now.disabled) return now;
  const items = navItems(scope), near = (list) => list.length && navBox ? list.map((e) => { const [x, y] = navMid(e.getBoundingClientRect()), [a, b] = navMid(navBox); return [hypot(x - a, y - b), e]; }).sort((p, q) => p[0] - q[0])[0][1] : null;
  const e = navName && (items.find((x) => navId(x) === navName) || near(items.filter((x) => navId(x).split(':')[0] === navName.split(':')[0])) || near(items)) || items.find((x) => x.classList.contains('a')) || items[0];
  navMark(e); return e || null;
}
function navStart() { const a = document.activeElement; if (a && a !== body && a.blur) a.blur(); if (navOn) return false; navOn = true; navSync(); return true; }
function navMove(dir) {
  const scope = navScope(); if (!scope) return;
  if (navStart()) return uiSound('choice');
  const e = navSync(); if (!e) return;
  if (e.type === 'range' && (dir === 'left' || dir === 'right')) {
    const step = max(+e.step || 1, (e.max - e.min) / 20); e.value = +e.value + (dir === 'left' ? -step : step);
    e.dispatchEvent(new Event('input', { bubbles: true })); return uiSound('choice');
  }
  const items = navItems(scope).filter((x) => x !== e), i = navPick(e.getBoundingClientRect(), items.map((x) => x.getBoundingClientRect()), dir);
  if (i >= 0) { navMark(items[i]); uiSound('choice'); }
}
function navPress() {
  if (navStart()) return uiSound('choice');
  const e = navSync(); if (!e) return;
  if (e.type === 'range') return; if (e.tagName === 'INPUT') e.focus(); else e.click();
}
function navBack() {
  const scope = navScope(); if (!scope) return; if (scope.id === 'f') return $('fm').click(); if (campScr === 'main' && mainSee !== 'install') { const on = scope.querySelector('.menuList .on'); if (on) on.click(); return; }
  for (const a of NAV_BACK) { const e = scope.querySelector(`[data-a="${a}"]`); if (e && !e.disabled) return e.click(); }
}
// Arrow, Enter or Esc in a menu. Returns false for any other key.
function menuKey(c, e) {
  if (!navScope()) return false;
  if (c === 'Escape') { if (!body.classList.contains('k')) return false; if (!e.repeat) navBack(); return true; }
  if (c === 'Enter') { if (!navOn || e.repeat || performance.now() < navQuiet) return false; navPress(); return true; }
  if (!NAV_KEYS[c]) return false;
  const t = performance.now(); if (e.repeat && t < navNext) return true;
  navNext = t + 110; navMove(NAV_KEYS[c]); return true;
}
const navHold = (dir, t) => { navHeld = dir; navNext = t + 380; };
// dir: the held direction, hit: buttons just pressed
function menuPad(dir, hit, t) {
  if (!navScope() || t < navQuiet) return navHold(dir, t);
  if (dir !== navHeld) { navHold(dir, t); if (dir) navMove(dir); } else if (dir && t >= navNext) { navNext = t + 130; navMove(dir); }
  if (hit & 1) navPress(); else if (hit & 2) navBack(); else if (hit & padBits('pause')) held ? KEY_ONCE.Escape() : navPress();
}
for (const n of ['mousemove', 'pointerdown']) addEventListener(n, (e) => { if (n === 'pointerdown' || e.movementX || e.movementY) navOff(); });
// Own sound for a car choice, bought car sound after payment.
for (const id of ['cg', 'f']) $(id).addEventListener('click', (e) => {
  const b = e.target.closest('button, [data-a], #tp canvas'); if (!b || b.disabled || b.dataset.a === '') return;
  const k = (b.dataset.a || '').split(':')[0]; if (k !== 'buy' && k !== 'listen') uiSound(['scar', 'mpcar'].includes(k) ? 'car' : 'selected');
});
