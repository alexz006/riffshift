// Multiplayer menu: nick, Quick Race, rooms, the room lobby.
const MP_NICK = /^[A-Za-z0-9 _-]{3,16}$/, MP_TEXT = { duel: 'Two players must load to race without bots', nick: 'Nick: 3 to 16 letters, digits, spaces, _ or -', code: 'No room with this code', full: 'The room is full', version: 'The game was updated: reload the page', idle: 'Removed for inactivity', lost: 'Connection lost', restart: SERVER_RESTART, off: 'Server unavailable', load: 'Nobody loaded the circuit in time', cancel: 'Start cancelled', expired: 'Session expired', limit: 'Too many tries: wait a minute', car: 'The Stallion takes ' + MUSTANG_POINTS + ' points from Quick race', busy: 'This player is already in a race', profile: RIDER_TEXT.out, out: RIDER_TEXT.out, base: RIDER_TEXT.base };
let mpNick = kept('scrapNick', '') || 'Guest-' + (1000 + floor(Math.random() * 9000)), mpCode = '', mpMsg = '', mpRoom = null, mpList = null, mpOffer = null, mpWatch = null, mpWant = null, mpAt = 0, mpAll = false;
const mpSet = { len: TRACK_LIMITS.len[0], wid: TRACK_LIMITS.wid[1], open: true, planet: -1, laps: 3, players: 8, level: 0, bots: -1 };
const mpOn = () => body.className === 'k' && campScr.startsWith('mp'), mpRedraw = () => { if (!mpOn()) return; const at = ($('cg').querySelector('[data-keep]') || {}).scrollTop; campDraw(); const box = $('cg').querySelector('[data-keep]'); if (box && at) box.scrollTop = at; };
const mpMine = () => mpRoom && mpRoom.seats.find((x) => x.id === net.id);
// Options keep the screen to go back to. Server news changes it without closing them.
let mpBack = 'mp';
const mpGo = (scr) => { if (campScr === 'mpopt') mpBack = scr; else campShow(scr); };
const mpTop = (t, right) => cTop(t, (right || '') + cBtn('mpopt', 'Options', '', false, 'font-size:20px;min-height:38px;padding:7px 16px 3px'));
const mpNickText = () => mpNick.replace(/[&<"]/g, (ch) => '&#' + ch.charCodeAt(0) + ';');
// Sends a nick typed in the room. False for a bad one.
function mpNickSend() {
  if (!net || !net.id || mpNick === net.nick) return true;
  if (!MP_NICK.test(mpNick)) { mpMsg = MP_TEXT.nick; mpRedraw(); return false; }
  if (mpMsg === MP_TEXT.nick) mpMsg = '';
  keep('scrapNick', mpNick); net.nick = mpNick; netSay({ t: 'nick', nick: mpNick });
  return true;
}
// Send to the server, connecting first when needed.
let mpWantNick = null, mpEnter = 0, mpEnters = 0, mpAsk = false; // mpEnter: entry waiting for the profile, mpAsk: a room was asked for
const mpSend = (m) => { mpAsk = m.t !== 'rooms'; netSay(m); };
// Leaving a screen ends its unanswered entry.
function mpCancel() { mpWant = mpWantNick = null; mpEnter = 0; if (mpAsk) { mpAsk = false; netClose(); } }
async function mpDo(m) {
  mpMsg = ''; mpOffer = null;
  if (net && net.id) {
    if (mpNick !== net.nick) { if (!MP_NICK.test(mpNick)) { mpMsg = MP_TEXT.nick; return mpRedraw(); } keep('scrapNick', mpNick); net.nick = mpNick; netSay({ t: 'nick', nick: mpNick }); }
    return mpSend(m);
  }
  if (!MP_NICK.test(mpNick)) { mpWant = mpWantNick = null; mpMsg = MP_TEXT.nick; return mpRedraw(); }
  keep('scrapNick', mpNick); mpWant = m; mpWantNick = mpNick; mpMsg = 'Connecting';
  if (net || mpEnter) return mpRedraw();
  const id = mpEnter = ++mpEnters; mpRedraw();
  const why = await riderCall('open'); if (mpEnter !== id) return; mpEnter = 0;
  if (why) { mpWant = mpWantNick = null; mpMsg = RIDER_TEXT[why]; if (why === 'out' && mpOn()) { riderMsg = mpMsg; mpGo('mpme'); } else if (why === 'restart') { if (mpOn()) mpGo('mp'); mpRestart(); } else mpRedraw(); return; }
  try {
    netPlay((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws', mpNick, {
      hi: (m) => {
        if (rider) rider.earned = m.earned; const w = mpWant, nick = mpWantNick; mpWant = mpWantNick = null; if (mpMsg === 'Connecting') mpMsg = '';
        if (!m.room) { if (nick && nick !== net.nick) { net.nick = nick; netSay({ t: 'nick', nick }); } if (netCar === MUSTANG && !netOwns()) { netCar = 0; keep('scrapNetCar', netCar); mpMsg = MP_TEXT.car; } netSay({ t: 'car', type: netCar, paint: optPaint }); }
        if (w) mpSend(w);
      },
      me: (m) => { if (rider && rider.earned !== m.earned) { rider.earned = m.earned; topDrop(); } mpRedraw(); },
      err: (c) => { mpAsk = false; mpMsg = MP_TEXT[c] || ''; mpRedraw(); },
      close: (why) => { mpWant = mpWantNick = null; mpAsk = false; mpMsg = why ? MP_TEXT[why] : mpRoom || mpMsg !== 'Connecting' ? MP_TEXT.lost : MP_TEXT.off; mpRoom = mpList = mpOffer = null; if (demo) netPreview(null); if (why === 'restart') mpRestart(); if (why === 'out') riderLost(); else if (mpOn()) mpGo('mp'); },
      quick: (m) => { mpAsk = false; if (mpRoom) mpMsg = 'No open lobby now'; else mpOffer = m; mpRedraw(); }, rooms: mpRooms, watch: (m) => { mpWatch = m; mpRedraw(); },
      room: (m) => {
        mpAsk = false; mpAt = performance.now(); mpWatch = m.phase === 'race' ? mpWatch : null;
        if (m.code === null) { mpRoom = null; if (demo) netPreview(null); if (m.own) return; mpMsg = MP_TEXT[m.note] || ''; if (mpOn()) mpGo('mp'); return; }
        const first = !mpRoom; mpRoom = m; if (m.note) mpMsg = MP_TEXT[m.note] || '';
        if (mpOn()) {
          if (campScr === 'mpopt') mpBack = 'mproom'; else if (first || campScr !== 'mproom') campShow('mproom'); else campDraw();
          if (demo) netPreview(m);
        }
      }
    });
  } catch (e) { mpMsg = MP_TEXT.off; }
  mpRedraw();
}
// Watches a restarting server until it answers.
async function mpRestart() {
  for (let i = 0; i < 24 && mpMsg === MP_TEXT.restart; i++) {
    await new Promise((ok) => setTimeout(ok, 5000)); if (mpMsg !== MP_TEXT.restart) return;
    topAt = -1e9; const up = await topLoad(); if (mpMsg !== MP_TEXT.restart) return;
    if (up) { mpMsg = 'The server is back'; mpRedraw(); return; }
  }
  if (mpMsg === MP_TEXT.restart) { mpMsg = MP_TEXT.off; mpRedraw(); }
}
const mpClock = (ms) => { const s = max(0, ceil(ms / 1000)); return floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const mpTrack = S => trackLengthLabel(S.len) + ' · ' + (TRACK_HW + S.wid) * 2 + ' m';
const botLabel = S => S.bots === 0 ? 'No bots' : (S.bots < 0 ? 'Auto' : 'Up to ' + S.bots) + ' · ' + DIFFICULTY[S.level].name + ' bots';
function mpRows() {
  const L = (mpList || []).filter((r) => mpAll || (r.phase === 'lobby' && r.people < r.players));
  return L.length ? L.map((r) => `<div data-room="${r.code}" class=r style="align-items:center;gap:16px"><b style="width:80px">${r.code}</b>${planetIcon(r.planet, 32)}<span style="flex:1">${PLANETS[r.planet].name} &middot; ${r.laps} laps &middot; ${mpTrack(r)} &middot; ${botLabel(r)}</span><span>${r.people}/${r.players}</span><span class=k style="width:70px">${r.people >= r.players ? 'Full' : r.phase === 'lobby' ? 'Lobby' : 'Racing'}</span>${cBtn('mpgo:' + r.code, 'Join', '', r.people >= r.players, 'min-height:34px;font-size:20px;padding:4px 16px 2px')}</div>`).join('') : `<div class=d>${mpList ? 'No rooms now. Quick race opens one.' : 'Loading'}</div>`;
}
function mpRooms(m) {
  const prev = mpList; mpList = m.list;
  if (!mpOn() || campScr !== 'mplist') return;
  const box = $('cg').querySelector('[data-keep]');
  if (!box) return;
  const msg = $('mpListMsg');
  if (msg.textContent !== mpMsg) msg.textContent = mpMsg;
  if (JSON.stringify(prev) === JSON.stringify(mpList)) return;
  const rows = document.createElement('template');
  rows.innerHTML = mpRows();
  const old = new Map(Array.from(box.children, row => [row.dataset.room, row]));
  for (const [i, row] of Array.from(rows.content.children).entries()) {
    const code = row.dataset.room, current = old.get(code), at = box.children[i];
    if (!current || !code) { box.insertBefore(row, at || null); continue; }
    if (at !== current) box.insertBefore(current, at);
    old.delete(code);
    // Replacing a globe moves it out of the live row.children collection.
    for (let i = row.children.length - 1; i >= 0; i--) {
      const a = current.children[i], b = row.children[i];
      if (b.firstElementChild?.dataset.globe !== a.firstElementChild?.dataset.globe) {
        a.replaceWith(b);
        continue;
      }
      if (a.textContent !== b.textContent) a.textContent = b.textContent;
      if (a.disabled !== b.disabled) a.disabled = b.disabled;
    }
  }
  for (const row of old.values()) row.remove();
  mountPlanets(box);
}
function mpDraw(s) {
  const seg = (a, list, cur, names) => `<div class=r style="gap:6px">${list.map((n, i) => cBtn(a + ':' + n, names ? names[i] : n, n === cur ? 'on' : '', false, 'flex:1;padding:6px 0 2px;min-height:38px;font-size:' + (a === 'mps:bots' || a === 'mps:len' || a === 'mps:wid' ? 18 : 22) + 'px')).join('')}</div>`;
  const row = (label, inner) => `<div class=col style="gap:4px"><div class=k>${label}</div>${inner}</div>`, field = 'font:inherit;font-size:22px;padding:8px 12px;border-radius:10px;border:2px solid #8690d0;background:#0b0d24;color:#fff;user-select:text;-webkit-user-select:text;min-width:0';
  const planets = [-1, ...PLANETS.map((p, k) => k)], down = mpMsg === MP_TEXT.restart, msg = `<div style="min-height:22px"><b>${down ? '' : mpMsg}</b></div>`;
  const setRows = (S, a) => {
    const planetRow = list => `<div class=r style="gap:6px">${list.map(k => cBtn(a + ':planet:' + k,
      k < 0 ? 'Random' : planetIcon(k, 30) + PLANETS[k].name, k === S.planet ? 'on' : '', false,
      `display:flex;align-items:center;justify-content:center;gap:6px;flex:${k < 0 ? .72 : 1};padding:2px 0 4px;min-height:38px;font-size:${a === 'mps' ? 17 : 19}px`)).join('')}</div>`;
    const list = ([a, b]) => Array.from({ length: b - a + 1 }, (v, i) => a + i), lengths = list(TRACK_LIMITS.len), widths = list(TRACK_LIMITS.wid);
    const compact = (label, inner) => a === 'mpm' ? row(label, inner) :
      `<div class=r style="align-items:center;gap:6px"><div class=k style="width:104px;font-size:15px">${label}</div><div style="flex:1">${inner}</div></div>`;
    const course = row('Planet', planetRow(planets.slice(0, 4)) + planetRow(planets.slice(4))) +
      compact('Lap length', seg(a + ':len', lengths, S.len, lengths.map(trackLengthLabel))) +
      compact('Road width, m', seg(a + ':wid', widths, S.wid, widths.map(w => (TRACK_HW + w) * 2))) +
      compact('Laps', seg(a + ':laps', [1, 3, 5, 8], S.laps));
    const bots = compact('Bots', seg(a + ':bots', [-1, 0, 1, 2, 3, 4, 5, 6, 7], S.bots, ['Auto', 'Off', 1, 2, 3, 4, 5, 6, 7])) +
      (S.bots === 0 ? '' : compact('Bot difficulty', seg(a + ':level', DIFFICULTY.map((d, i) => i), S.level, DIFFICULTY.map(d => d.name))));
    if (a === 'mps') return course + bots;
    return '<div class=r style="gap:22px;align-items:flex-start"><div class="p col" style="flex:1.2;gap:18px">' + course +
      '</div><div class="p col" style="flex:1;gap:18px">' +
      row('Access', seg('mpm:open', [true, false], S.open, ['Public', 'By code only'])) +
      row('Max players', seg('mpm:players', [2, 3, 4, 5, 6, 7, 8], S.players)) + bots + '</div></div>';
  };
  if (s === 'mpopt') return optScreen();
  if (s === 'mp') topLoad();
  if (s === 'mp') return mpTop('Multiplayer', '<span class=d>Quick race fills empty slots with bots</span>') + (down ? `<div class=alarm>${mpMsg}</div>` : '') + '<div class=r style="flex:1;min-height:0;align-items:flex-start"><div class="p col" style="width:440px;gap:12px">' +
    row('Your nick', `<input id=mpn maxlength=16 value="${mpNickText()}" style="${field}">`) + cBtn('mpquick', 'Quick race', 'a', false, 'font-size:32px;padding:10px 0 6px') + cBtn('mplist', 'Public rooms') + cBtn('mpscr:mpmake', 'Create a room') + cBtn('mpme', 'Profile') +
    `<div class=r style="gap:8px"><input id=mpc maxlength=5 placeholder="Room code" value="${mpCode}" style="${field};flex:1;text-transform:uppercase">${cBtn('mpjoin', 'Join')}</div>` + msg + '</div>' +
    (mpOffer ? `<div class="p col sel" style="width:400px;gap:10px"><div class=k>Quick race</div><div>A race with ${mpOffer.people} player${mpOffer.people > 1 ? 's' : ''} is running. Wait for the next one in its room, or race bots now.</div>${cBtn('mpgo:' + mpOffer.code, 'Wait in the room')}${cBtn('mpown', 'Race bots now', 'a')}</div>` : '') +
    `<div class="p col" style="flex:1;max-width:460px;margin-left:auto;max-height:100%;gap:10px${topData ? '' : ';visibility:hidden'}"><div class=sb style="align-items:baseline"><span class=k>Top racers</span><span class=d style="font-size:14px">Points from Quick race</span></div><div id=mptop data-keep class=col style="min-height:0;gap:5px;overflow:auto;padding-right:10px">${topRows()}</div></div>` +
    '</div><div class=r>' + cBtn('mpexit', 'Main menu') + '</div>';
  if (s === 'mpmake') return mpTop('Create a room', '<span class=d>Auto fills the grid to 8. Players take priority over bots.</span>') + setRows(mpSet, 'mpm') + msg +
    '<div class=r style="margin-top:auto">' + cBtn('mpscr:mp', 'Back') + cBtn('mpcreate', 'Create', 'a') + '</div>';
  if (s === 'mplist') {
    return mpTop('Public rooms', cBtn('mpall', mpAll ? 'All rooms' : 'Joinable', 'on')) + '<div data-keep class="p col" style="flex:1;min-height:0;gap:6px;overflow:auto">' + mpRows() +
      '</div><div style="min-height:22px"><b id=mpListMsg>' + mpMsg + '</b></div><div class=r>' + cBtn('mpscr:mp', 'Back') + cBtn('mplist', 'Refresh') + '</div>';
  }
  if (s === 'mpme') return riderDraw(field);
  // the room
  const R = mpRoom, I = mpMine(), N = R.seats.filter((x) => x.state === 'lobby').length, rd = R.seats.filter((x) => x.ready).length, left = R.left - (performance.now() - mpAt), maker = !R.quick && R.seats[0].id === net.id && R.phase === 'lobby' && !R.left;
  const cars = netCars(R.planet), mine = I.car, busy = I.state === 'load' || I.state === 'race', fixed = busy || cars.length < 2;
  const state = { lobby: 'Not ready', load: 'Loading', race: 'Racing', wait: 'Waits for the next race' };
  const solo = !R.set.bots && N < 2, humans = R.phase === 'lobby' ? (R.left ? rd : N) : R.seats.filter(x => x.state === 'load' || x.state === 'race').length;
  const bots = Math.min(8 - humans, R.set.bots < 0 ? 8 : R.set.bots);
  const lineup = humans + (humans === 1 ? ' player' : ' players') + ' + ' + bots + (bots === 1 ? ' bot' : ' bots');
  let status = '';
  if (R.update && R.phase === 'lobby') status = 'Server update &middot; new races paused';
  else if (I.state === 'wait' && R.paused) status = 'The race is paused: its players lost the connection';
  else if (I.state === 'wait') status = 'The race is on' + (mpWatch ? `: lap ${mpWatch.lap} of ${mpWatch.laps}` : '') + '. You race in the next one.';
  else if (R.phase === 'queue') status = `The server is full: place ${R.queue} in the queue`;
  else if (R.phase === 'load') status = 'Building the circuit';
  else if (R.left) status = I.ready ? `The race starts in ${mpClock(left)}, or when everybody is ready` : `Press Ready within ${mpClock(left)} to race`;
  else if (solo) status = 'Waiting for a second player to race without bots';
  else if (!R.set.bots && N === 2) status = `${rd}/2 ready &middot; The race starts when both players are ready`;
  else if (N > 1) status = `${rd}/${N} ready &middot; ${max(R.set.bots ? 1 : 2, ceil(N / 2)) - rd} more to start the countdown`;
  else status = 'Press Ready to race the bots now, or wait for players';
  return mpTop('Room ' + R.code, `${planetIcon(R.planet, 48)}<span class=c style="font-size:18px">${PLANETS[R.planet].name} &middot; ${R.set.laps} laps &middot; ${mpTrack(R.set)} &middot; ${botLabel(R.set)} &middot; ${R.set.open ? 'public' : 'by code'}</span>`) + '<div class=r style="flex:1;min-height:0;align-items:flex-start"><div class="p col" style="width:480px;gap:6px"><div class=k>Players ' + R.seats.length + '/' + R.set.players + '</div>' + (R.phase === 'race' ? '' : '<div class=d>' + (R.phase === 'lobby' ? (R.left ? 'Ready: ' : 'If all ready: ') : 'Grid: ') + lineup + '</div>') +
    (mpWatch && I.state === 'wait' ? mpWatch.order.map((x, i) => `<div class=r style="gap:10px"><span class=k style="width:24px">${i + 1}</span><span${x.nick === I.nick ? ' style="color:#ffd23f"' : ''}>${x.nick || 'Bot'}</span></div>`).join('') :
      R.seats.map((x) => `<div class=r style="align-items:center;gap:10px"><i style="width:14px;height:14px;border-radius:50%;background:${cPaint(x.paint)}"></i><b style="flex:1${x.id === net.id ? ';color:#ffd23f' : ''}">${x.nick}</b><span class=d>${CAR_TYPES[x.car].name}</span><span class=k style="width:150px;text-align:right${x.ready ? ';color:#7dff9c' : ''}">${x.ready ? 'Ready' : x.on ? state[x.state] : 'No connection'}</span></div>`).join('')) +
    '</div><div style="flex:1"></div><div class="p col" style="width:540px;gap:4px">' +
    row('Your nick', `<input id=mpn maxlength=16 value="${mpNickText()}"${I.ready || busy ? ' disabled' : ''} style="${field};font-size:20px;padding:5px 12px">`) +
    row('Your car', `<div class=r style="align-items:center;gap:10px">${cBtn('mpcar:-1', '&lsaquo;', '', fixed, 'padding:6px 16px 2px')}<div style="flex:1;text-align:center"><div class=h style="font-size:26px">${CAR_TYPES[mine].name}</div><div class=d style="font-size:13px">${CAR_TYPES[mine].note}</div></div>${cBtn('mpcar:1', '&rsaquo;', '', fixed, 'padding:6px 16px 2px')}</div>`) +
    '<div class=r style="gap:6px">' + PAINTS.map((q, k) => `<button data-a="mppaint:${k}"${busy ? ' disabled' : ''} aria-label="Colour ${k + 1}" class=sw style="flex:1;height:24px;background:${cPaint(k)};border-color:${k === I.paint ? '#ffd23f' : '#8690d0'}"></button>`).join('') + '</div>' +
    (maker ? setRows(R.set, 'mps') : '') + '</div></div>' +
    `<div style="font-size:20px;min-height:26px"><b>${status}</b>${mpMsg ? ' &middot; ' + mpMsg : ''}${net.rtt > 200 ? ' &middot; Slow connection: ' + round(net.rtt) + ' ms' : ''}</div><div class=r style="justify-content:space-between">` + cBtn('mpleave', 'Leave') +
    (I.state === 'wait' ? cBtn('mpown', 'Race bots now', 'a') : R.phase === 'queue' ? cBtn('mpready:0', 'Cancel') : R.phase === 'lobby' ? (R.quick && N === 1 && R.try ? cBtn('mpfind', 'Find more players') : '') + cBtn('mpready:' + (I.ready ? 0 : 1), I.ready ? 'Not ready' : 'Ready', I.ready ? '' : 'a', solo && !I.ready, 'font-size:32px;padding:10px 44px 6px') : '') + '</div>';
}
async function mpAct(k, v, w) {
  const R = mpRoom;
  if (['mpme', 'mpnew', 'mpcode', 'mpcopy', 'mpclaim'].includes(k)) await riderAct(k);
  else if (k === 'mpexit') { mpCancel(); netClose(); mpRoom = mpList = mpOffer = null; mpMsg = ''; campShow('main'); }
  else if (k === 'mpscr') { mpCancel(); mpMsg = ''; campShow(v); }
  else if (k === 'mpopt') { mpBack = campScr; campShow('mpopt'); }
  else if (k === 'mpquick') mpDo({ t: 'quick' });
  else if (k === 'mpown' || k === 'mpfind') mpDo({ t: 'quick', own: k === 'mpown', leave: true }); // the server moves the player
  else if (k === 'mplist') { if (campScr === 'mplist') mpRedraw(); else { mpCancel(); campShow('mplist'); } mpDo({ t: 'rooms' }); }
  else if (k === 'mpall') { mpAll = !mpAll; campDraw(); }
  else if (k === 'mpjoin') { if (mpCode.length === 5) mpDo({ t: 'join', code: mpCode }); else { mpMsg = MP_TEXT.code; campDraw(); } }
  else if (k === 'mpgo') mpDo({ t: 'join', code: v });
  else if (k === 'mpm') { mpSet[v] = v === 'open' ? w === 'true' : +w; campDraw(); }
  else if (k === 'mpcreate') mpDo({ t: 'create', ...mpSet });
  else if (k === 'mps') netSay({ t: 'set', [v]: +w });
  else if (k === 'mpleave') { netSay({ t: 'leave' }); mpRoom = null; if (demo) netPreview(null); campShow('mp'); }
  else if (k === 'mpready') { if (v !== '1' || mpNickSend()) netSay({ t: 'ready', on: v === '1' }); }
  else if (k === 'mpcar' || k === 'mppaint') {
    const cars = netCars(R.planet), I = mpMine(); if (I.state === 'load' || I.state === 'race') return;
    if (k === 'mppaint') optPaint = +v; else netCar = cars[(max(0, cars.indexOf(cars.includes(netCar) ? netCar : I.car)) + +v + cars.length) % cars.length];
    keep('scrapNetCar', netCar); keep('scrapPaint', optPaint); netSay({ t: 'car', type: netCar, paint: optPaint });
  }
}
$('cg').addEventListener('input', (e) => { if (e.target.id === 'mpn') mpNick = e.target.value; if (e.target.id === 'mpc') mpCode = e.target.value.toUpperCase(); if (e.target.id === 'mpk') riderText = e.target.value; });
$('cg').addEventListener('change', (e) => { if (e.target.id === 'mpn' && campScr === 'mproom') mpNickSend(); });
// the countdown and the room list refresh themselves
setInterval(() => { if (!mpOn()) return; if (campScr === 'mproom' && mpRoom && mpRoom.left) campDraw(); if (campScr === 'mplist' && net && net.id) netSay({ t: 'rooms' }); }, 1000);
