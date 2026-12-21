// Player's profile from the server: points for the Stallion, the code, the car for network races.
let rider = null, riderMsg = '', riderCode = '', riderText = '', riderAsk = '', riderBusy = '', riderOpen = null, netScore = null; // earned, coded, tag; issued code; typed code; action waiting for a second press; running operation
const SERVER_RESTART = 'The server is restarting. It will be back in a few seconds, your points are kept';
const RIDER_TEXT = { out: 'This device was signed out: enter your code or start a new profile', base: 'Profiles are unavailable: multiplayer is closed for now', code: 'No player with this code', busy: 'Finish the race first', limit: 'Too many tries: wait a minute', off: 'Server unavailable', restart: SERVER_RESTART, moved: 'The profile was changed in another tab: look at it and press again', lose: '' };
// One operation at a time in all tabs of the browser.
function riderCall(op, more) {
  if (op === 'open' && riderOpen) return riderOpen;
  const job = navigator.locks.request('rider', () => riderSend(op, more)).catch(() => 'off');
  if (op === 'open') { riderOpen = job; job.then(() => { riderOpen = null; }); }
  return job;
}
async function riderSend(op, more) {
  try {
    const r = await fetch('/me', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Rider': '1' }, body: JSON.stringify({ op, ...more }), signal: AbortSignal.timeout(10000) });
    if (r.status === 429) return 'limit';
    const m = await r.json();
    if (m.tag) { if (rider && rider.tag !== m.tag) { riderCode = ''; topDrop(); } rider = { earned: m.earned, coded: m.coded, tag: m.tag }; }
    if (r.ok) { if (op === 'claim' && m.nick) { mpNick = m.nick; keep('scrapNick', mpNick); } if (m.code) riderCode = m.code; if (op !== 'open') riderBell.postMessage(op); return ''; }
    if (m.err === 'out') { rider = null; riderCode = ''; topDrop(); }
    return m.err in RIDER_TEXT ? m.err : 'off';
  } catch (e) { return 'off'; }
}
// Points table beside the multiplayer menu, asked at most once a minute.
let topData = null, topAt = -1e9, topRun = 0;
// other profile or points: ask again, drop a late answer
function topDrop() { topData = null; topAt = -1e9; topRun++; const box = $('mptop'); if (box) { box.textContent = ''; box.parentNode.style.visibility = 'hidden'; } if (mpOn() && campScr === 'mp') topLoad(); }
function topRows() {
  if (!topData) return '';
  const line = (place, [nick, points], me) => `<div class=r style="gap:12px;align-items:baseline${me ? ';color:#ffd23f;font-weight:700' : ''}"${me ? ' id=mptme' : ''}><span class=d style="width:34px;text-align:right">${place}</span><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${nick}</span><span>${riderNum(points)}</span></div>`;
  return topData.rows.map((r, i) => line(i + 1, r, i + 1 === topData.place)).join('') + (topData.place > topData.rows.length ? line(topData.place, topData.mine, true) : '');
}
async function topLoad() {
  const t = performance.now(); if (t - topAt < 60000) return; topAt = t; const run = topRun;
  try {
    const r = await fetch('/me', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Rider': '1' }, body: '{"op":"top"}', signal: AbortSignal.timeout(10000) });
    if (!r.ok) return; const m = await r.json(); if (run !== topRun) return; topData = m;
  } catch (e) { return; }
  const box = $('mptop'); if (box) { box.innerHTML = topRows(); box.parentNode.style.visibility = ''; }
  return true;
}
// another tab changed the profile
const riderBell = new BroadcastChannel('rider');
riderBell.onmessage = () => { riderCode = riderAsk = ''; topDrop(); if (mpOn() && campScr === 'mpme') riderDo('open'); };
// The server closed this device's connection: show the browser's current profile.
async function riderLost() {
  rider = null; riderCode = riderAsk = ''; topDrop(); if (!mpOn()) return;
  campShow('mpme'); await riderDo('open'); if (rider) { riderMsg = RIDER_TEXT.moved; mpRedraw(); }
}
let netCar = clamp(+kept('scrapNetCar', 0) | 0, 0, CAR_TYPES.length - 1);
const netOwns = () => !!rider && rider.earned >= MUSTANG_POINTS;
const netCars = (p) => CAR_ORDER.filter((t) => (t !== MUSTANG || netOwns()) && carOn(t, p));
const riderNum = (v) => String(v).replace(/\B(?=(\d{3})+$)/g, ' ');
const riderGoal = (earned) => earned >= MUSTANG_POINTS ? `${riderNum(earned)} points &middot; Stallion unlocked` : `Stallion: ${riderNum(earned)} of ${riderNum(MUSTANG_POINTS)} points`;
// the awards line of the finish screen
function riderResult() {
  const m = netScore; if (!m) return '';
  if (!m.saved) return `<b>${riderNum(m.points)} points not saved: the server could not write them</b>`;
  const won = AWARDS.filter((a, i) => m.mask >> i & 1).map((a) => `${a[2]} <b>+${a[1]}</b>`).join(' &middot; '), opened = m.earned >= MUSTANG_POINTS && m.earned - m.points < MUSTANG_POINTS;
  return (won || 'No awards this time') + `<br>${opened ? '<b>' + riderGoal(m.earned) + '!</b>' : riderGoal(m.earned)}` + (m.points && rider && !rider.coded ? '<br>Get your player code in Multiplayer &rsaquo; Profile: it brings the points to another browser' : '');
}
function riderDraw(field) {
  const busy = !!riderBusy, left = '<div class="p col" style="width:560px;gap:10px"><div class=k>Stallion</div>' + (rider ? `<div class=h style="font-size:34px">${riderGoal(rider.earned)}</div><div class=bar><i style="width:${min(100, rider.earned / MUSTANG_POINTS * 100)}%"></i></div>` : '') +
    '<div class=d>Points come from Quick race only. The Stallion drives in any network race.</div>' + AWARDS.map((a) => `<div class=r style="gap:12px;align-items:baseline"><b style="width:130px">${a[2]}</b><span class=d style="flex:1">${a[3]}</span><span class=c>${a[1]}</span></div>`).join('') + '</div>';
  const code = !rider ? cBtn('mpnew', 'New profile', '', busy) :
    (riderCode ? `<div style="font-size:25px;user-select:text;-webkit-user-select:text"><b>${riderCode.replace(/(.{5})(?=.{2})/g, '$1 ')}</b></div><div class=d>Keep it now: it is not shown again. Whoever has it has the profile.</div>${cBtn('mpcopy', 'Copy', 'a')}` :
      `<div class=d>The code brings this profile to another browser. Without it, clearing this browser loses the points.${rider.coded ? ' A new code ends the old one and signs out your other devices.' : ''}</div>` +
      cBtn('mpcode', riderAsk === 'code' ? 'Yes, sign out the others' : rider.coded ? 'Get a new code' : 'Get the code', riderAsk === 'code' ? 'x' : 'a', busy));
  const lose = riderAsk === 'claim' && rider ? `<div><b>This browser leaves a profile with ${riderNum(rider.earned)} points. ${rider.coded ? 'Only its own code brings it back: make sure you have it.' : 'It has no code: the points will be lost.'}</b></div>` : '';
  return mpTop('Profile', '') + `<div class=r style="flex:1;min-height:0;align-items:flex-start">${left}<div class="p col" style="width:560px;gap:10px"><div class=k>Player code</div>${code}<div class=k style="margin-top:14px">Have a code?</div>` +
    `<div class=r style="gap:8px"><input id=mpk maxlength=40 autocomplete=off placeholder="Player code" value="${riderText.replace(/[^A-Za-z0-9 -]/g, '')}" style="${field};flex:1;text-transform:uppercase">${cBtn('mpclaim', lose ? 'Yes, replace' : 'Use it', lose ? 'x' : '', busy)}</div>` +
    lose + `<div${riderMsg === SERVER_RESTART ? ' class=alarm' : ' style="min-height:22px"'}><b>${riderMsg}</b></div></div></div><div class=r>${cBtn('mpscr:mp', 'Back', '', busy && riderBusy !== 'open')}</div>`;
}
async function riderDo(op, more) {
  if (riderBusy) return; riderBusy = op; riderAsk = riderMsg = ''; mpRedraw();
  const err = await riderCall(op, more); riderBusy = ''; riderMsg = err ? RIDER_TEXT[err] : op === 'claim' ? 'This browser now has the profile' : '';
  if (err === 'lose') riderAsk = 'claim'; // the server asks before points are left behind
  if (!err && op === 'claim') riderText = '';
  mpRedraw();
}
async function riderAct(k) {
  if (k === 'mpme') { mpCancel(); netClose(); riderCode = riderText = riderAsk = ''; campShow('mpme'); await riderDo('open'); }
  else if (k === 'mpnew') await riderDo('new');
  else if (k === 'mpcode') { if (rider.coded && riderAsk !== 'code') { riderAsk = 'code'; riderMsg = ''; mpRedraw(); } else await riderDo('code', { tag: rider.tag, coded: rider.coded }); }
  else if (k === 'mpcopy') { try { await navigator.clipboard.writeText(riderCode); riderMsg = 'Copied'; } catch (e) { riderMsg = 'Select the code and copy it'; } mpRedraw(); }
  else if (k === 'mpclaim' && riderText.trim()) await riderDo('claim', { code: riderText, tag: rider ? rider.tag : undefined, lose: riderAsk === 'claim' && rider ? rider.earned : undefined });
}
