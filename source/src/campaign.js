// Campaign: planets, divisions, prizes, garage, workshop (rrr3d Race.cpp Tournament, Garage, Workshop)
// parts: engine, armour, tyres, exhaust, 3 levels (rrr3d Workshop::BuyUpgrade)
const PART_COST = { e: [0, 32000, 55000], a: [0, 30000, 47000], w: [0, 25000, 35000], t: [0, 16000, 27000] }, PART_NAME = { e: 'Engine', a: 'Armour', w: 'Tyres', t: 'Exhaust' };
const ARMOR_BEST = 150; // max armour, scale of the armour bar
// A purchased charge raises capacity for every lap.
const extraPrice = g => g.charge ?? g.cost;
const extraSale = (g, n) => floor((g.cost + (n - 1) * extraPrice(g)) / 2);
const extraOrder = EXTRA_GUNS.map((g, id) => id).sort((a,b) => EXTRA_GUNS[a].cost - EXTRA_GUNS[b].cost);
const freeSlots = (sh,ch) => sh.free - (ch?.extras?.length || 0) - (Object.hasOwn(EXTRA_MODULES,ch?.module) ? 1 : 0);
let advancedShop = false;
function extraTrade(action, id) {
  if (camp.car < 0) return;
  const ch = camp.ch, free = freeSlots(shopOf(camp.car),ch);
  if (Object.hasOwn(EXTRA_MODULES,id)) {
    const mod = EXTRA_MODULES[id];
    if (action === 'equip' && !ch.module && free > 0 && camp.open >= mod.open && camp.money >= mod.cost) {
      camp.money -= mod.cost; ch.module = id;
    } else if (action === 'sell' && ch.module === id) {
      camp.money += mod.cost / 2; delete ch.module;
    } else return;
    campSave(); return;
  }
  const g = EXTRA_GUNS[id];
  if (!g || !Number.isInteger(id) || !extraFits(camp.car,g)) return;
  const list = ch.extras ??= [];
  const mount = list.find(m => m.id === id);
  if (action === 'equip') {
    if (mount || g.open > camp.open || camp.money < g.cost || free <= 0) return;
    camp.money -= g.cost;
    list.push({ id, n:1 });
  } else if (action === 'charge') {
    if (!mount || mount.n >= g.cap || camp.money < extraPrice(g)) return;
    camp.money -= extraPrice(g); mount.n++;
  } else if (action === 'sell' && mount) {
    camp.money += extraSale(g, mount.n);
    list.splice(list.indexOf(mount), 1);
  } else return;
  campSave();
}
// Render a two-column contact sheet with the race meshes, shaders and bloom.
// Shift each sample along the camera axis to fit its cell.
const extraThumbs = [];
function renderExtraThumbs() {
  if (extraThumbs.length || !track) return;
  sceneSize();
  const r = raceMake({ track, cars:1, desc:[{type:0}] }), S = r.shots;
  r.desc[0].extras = EXTRA_GUNS.map((g,id) => ({id,n:1}));
  const cv = $('c'), rows = Math.ceil(EXTRA_GUNS.length/2), w = min(cv.width/2, cv.height*3.2/rows), h = w/3.2;
  const fov = .65, focal = cv.height / (2*tan(fov/2));
  // Local extents along the shot, including its trail.
  const bounds = [[-2.8,.33],[-3.2,.5],[-.65,12.7],[-3.2,.63],[-1.6,.23],[-.16,3.05],[-2.8,.27],[-3.6,.39],[-2,1.5],[-2,1]];
  EXTRA_GUNS.forEach((g,id) => {
    const q = id * SHOT_N, [left,right] = bounds[id], scale = (right-left)*1.14/w;
    const a = g.reach ? .08 : .12, center = (left+right)/2, speed = g.reach || g.speed;
    S[q] = ((id%2)-.5)*w*scale - center*cos(a);
    S[q+1] = focal*scale;
    S[q+2] = (rows/2-.5-floor(id/2))*h*scale - center*sin(a);
    S[q+S_V] = speed*cos(a); S[q+S_V+2] = speed*sin(a);
    S[q+S_T] = SIM_HZ; S[q+S_KIND] = g.look || 0; S[q+S_SLOT] = id+1;
  });
  sceneDraw({ex:0,ey:0,ez:0,tx:0,ty:1,tz:0,fov,shotsOnly:true}, r, r.cars, 0, .35);
  const tile = document.createElement('canvas'), ctx = tile.getContext('2d');
  tile.width = 288; tile.height = 90;
  EXTRA_GUNS.forEach((g,id) => {
    ctx.drawImage(cv, cv.width/2 + (id%2-1)*w, cv.height/2 + (floor(id/2)-rows/2)*h, w,h, 0,0,tile.width,tile.height);
    extraThumbs[id] = tile.toDataURL('image/webp', .94);
  });
}
function extraShop(sh, list) {
  renderExtraThumbs();
  const free = freeSlots(sh,camp.ch), passive = camp.ch.module;
  const opens = g => '<span class=d>Opens on<br>' + PLANETS[g.open].name + '</span>';
  const cards = extraOrder.filter(id => !!EXTRA_GUNS[id].heavy === advancedShop).map(id => {
    const g = EXTRA_GUNS[id], mount = list.find(m => m.id === id), locked = g.open > camp.open;
    const action = mount ? 'charge' : 'equip', price = mount ? extraPrice(g) : g.cost;
    const full = mount && mount.n >= g.cap;
    const label = full ? 'Full' : (mount ? '+1 ' : 'Buy ') + money(price);
    const button = locked ? opens(g) : !extraFits(camp.car,g) ? '<span class=d>Incompatible car</span>' :
      cBtn(action + ':' + id, label, 'g', full || camp.money < price || (!mount && free <= 0));
    return `<div class="p col ${mount ? 'sel' : 'q'}"><div class=h>${g.name}</div>
      <img alt="" src="${extraThumbs[id]}">
      <span class=d>Damage ${g.hurt}${g.reach ? '/s' : g.heavy ? ' · ' + g.every + ' s' : ''}</span>
      <span class=c>${mount ? 'Fitted ' + mount.n + '/' + g.cap : 'Max ' + g.cap}</span>
      ${button}${mount ? cBtn('sell:' + id, 'Sell ' + money(extraSale(g,mount.n)), 'x') : ''}</div>`;
  }).join('');
  const modules = !advancedShop ? '' : Object.entries(EXTRA_MODULES).map(([id,m]) => {
    const fitted = passive === id;
    const button = fitted ? cBtn('sell:' + id, 'Sell ' + money(m.cost/2), 'x') :
      m.open > camp.open ? opens(m) : cBtn('equip:' + id, 'Buy ' + money(m.cost),'g', passive || free <= 0 || camp.money < m.cost);
    return `<div class="p col ${fitted ? 'sel' : 'q'}"><div class=h>${m.name}</div>
      <div class="modIcon ${id}">${icon(m.repair ? 'repair' : 'shield')}</div>
      <span class=d>${m.repair ? '+' + m.repair + ' armour/s' : '−' + m.reduction*100 + '% weapon damage'}</span>
      <span class=c>${fitted ? 'Fitted' : 'Passive'}</span>${button}</div>`;
  }).join('');
  return `<div class="sb shelves">${cBtn('shelf:0','Weapons',advancedShop ? '' : 'on')}${cBtn('shelf:1','Advanced',advancedShop ? 'on' : '')}
    <span class=d>${free} of ${sh.free} slots free</span></div>
    <div class=extraShop>${cards}${modules}</div><div class=d style="font-size:14px">${advancedShop ?
      'One passive module per car · Uses the last slot · No charges needed' :
      'Fire all ready weapons together · Each weapon includes one charge'}</div>`;
}
// points to pass B and A, prizes for top 3, races per division, laps
const divisionName = (ps) => ps === 0 ? 'Division B' : 'Division A';
const CAMP_PTS = [[1400, 1600], [1600, 1800], [1800, 2000], [2000, 2200], [2200, 2400], [2200, 2400]], CAMP_PRIZE = [[10000, 400], [7000, 200], [4000, 100]], CAMP_RACES = 8, CAMP_LAPS = 4, CAMP_START = 20000;
// Driver order: indices are stored in saves.
const PILOTS = [0, 1, 2, 3, 6, 7, 11], TWINS = [4, 9];
const rivalsFor = (p, driver, seed) => {
  const pool = PILOTS.filter(k => k !== driver);
  const start = (seed >>> 0) % pool.length;
  return [BOSSES[p], ...TWINS, ...pool.slice(start), ...pool.slice(0, start)];
};
const BOSSES = [5, 12, 8, 10, 16, 14];
// Infernox: fully upgraded opponents in single races and both divisions.
const maxHover = type => {
  const s = shopOf(type);
  return [type, s.engine.length - 1, s.armor.length - 1, 0, 0, s.gun[2], CHARGE_MAX, CHARGE_MAX];
};
const infernoxGrid = [...Array(4).fill(maxHover(7)), maxHover(4)];
const rivalDesc = (r, driver) => campDesc(r[0], { e: r[1], a: r[2], w: r[3], t: r[4] }, { gun: r[5], mine: r[6], boost: r[7] }, driver);
function singleRivals(p, count, driver, seed, draw) {
  const drivers = rivalsFor(p, driver, seed);
  return rivalCars(p, count, draw).map((type, i) =>
    p === 5 ? rivalDesc(maxHover(type), drivers[i]) : { type, driver: drivers[i] });
}
// rrr3d pass 1/2 loadouts, with Battle Tread replacing Havex before NHX.
// Rivals per planet and division, boss first: [car, engine, armour, tyres, exhaust, guns, mines, boosts]
const CAMP_RIV = [
  [[[BOSS_CARS[0], 0, 0, 0, 0, 2, 1, 1], [0, 0, 0, 0, 0, 3, 1, 0], [1, 0, 0, 0, 0, 3, 1, 0], [1, 0, 0, 0, 1, 1, 2, 0], [1, 0, 0, 0, 0, 1, 1, 0]],
   [[BOSS_CARS[0], 0, 0, 0, 0, 3, 3, 2], [0, 0, 0, 0, 1, 4, 1, 0], [0, 0, 0, 0, 1, 6, 1, 0], [0, 0, 0, 0, 1, 5, 0, 0], [1, 0, 0, 0, 0, 2, 1, 0]]],
  [[[BOSS_CARS[1], 0, 0, 0, 0, 2, 2, 1], [2, 0, 0, 1, 0, 2, 2, 2], [0, 0, 1, 1, 1, 12, 2, 0], [2, 0, 0, 0, 0, 1, 2, 2], [0, 0, 1, 1, 1, 10, 1, 0]],
   [[BOSS_CARS[1], 0, 0, 0, 0, 3, 2, 2], [2, 0, 1, 1, 0, 2, 3, 2], [2, 0, 1, 1, 0, 2, 2, 2], [2, 0, 0, 0, 0, 2, 2, 3], [2, 0, 1, 0, 0, 3, 2, 2]]],
  [[[BOSS_CARS[2], 0, 0, 0, 0, 3, 3, 3], [3, 0, 0, 0, 0, 2, 3, 3], [2, 0, 1, 1, 1, 3, 4, 5], [2, 0, 1, 0, 1, 2, 4, 5], [2, 1, 1, 0, 0, 3, 3, 5]],
   [[BOSS_CARS[2], 1, 2, 0, 0, 7, 4, 4], [3, 1, 0, 0, 0, 4, 4, 3], [3, 1, 0, 0, 0, 4, 3, 4], [3, 1, 0, 0, 0, 3, 3, 4], [2, 1, 1, 1, 1, 4, 3, 4]]],
  [[[BOSS_CARS[3], 2, 2, 2, 1, 2, 3, 3], [3, 1, 1, 0, 0, 3, 3, 3], [3, 1, 1, 0, 0, 3, 3, 6], [3, 1, 1, 0, 0, 3, 3, 3], [3, 1, 1, 0, 0, 3, 3, 3]],
   [[BOSS_CARS[3], 2, 2, 2, 2, 3, 5, 4], [3, 1, 1, 0, 0, 5, 4, 4], [3, 1, 1, 1, 0, 5, 4, 6], [3, 1, 1, 0, 0, 3, 4, 4], [3, 1, 1, 1, 0, 3, 3, 2]]],
  [[[BOSS_CARS[4], 1, 1, 0, 0, 4, 4, 4], [4, 1, 1, 0, 0, 4, 4, 3], [4, 2, 2, 0, 0, 4, 3, 3], [4, 1, 1, 0, 0, 4, 3, 3], [3, 1, 1, 2, 2, 4, 5, 5]],
   [[BOSS_CARS[4], 2, 2, 0, 0, 5, 6, 7], [3, 2, 2, 2, 2, 3, 4, 5], [4, 2, 2, 0, 0, 5, 4, 5], [3, 2, 2, 2, 1, 4, 4, 5], [3, 2, 2, 2, 2, 7, 7, 6]]],
  [infernoxGrid, infernoxGrid],
];

// garage stat bars (rrr3d Garage::GetSpeedSkill)
const campSpeed = (type, up) => {
  const s = shopOf(type), d = CAR_TYPES[type].d, wl = s.truba ? up.w : up.e;
  const torque = s.engine[up.e] + (s.truba ? s.truba[up.t] : 0);
  return torque / (s.torqueScale ?? 1) + max(s.lon - 5, 0) * 300 + max(s.lat[wl] - 1.5, 0) * 2000;
};
const CAMP_TOP = { e: 2, a: 2, w: 2, t: 2 }, SOLD = CAR_ORDER.filter(shopOf), SPEED_BEST = max(...SOLD.map((t) => campSpeed(t, CAMP_TOP))), DMG_BEST = max(...SOLD.map((t) => shopOf(t).dmg));

// ---- campaign state, saved to localStorage
const MUSTANG = CAR_TYPES.findIndex(c => c.id === 'mustang'); // network races only
let camp = null, campOn = false, campScr = 'main', campSee = 0, campLv = DEFAULT_LEVEL, campDr = 0, campMsg = '', campRes = null;
try { camp = JSON.parse(kept('scrapCamp', 'null')); if (camp && (camp.v !== 1 || !camp.up || camp.car === MUSTANG)) camp = null; if (camp) { for (const a of [camp.ps, camp.done]) while (a.length < PLANETS.length) a.push(0); if (!PILOTS.includes(camp.driver)) camp.driver = PILOTS[0]; } // old save with fewer planets
} catch { camp = null; }
if (!PILOTS.includes(optDriver)) optDriver = PILOTS[0];
const campSave = () => keep('scrapCamp', JSON.stringify(camp));
const raceCarOn = (t, p) => t !== MUSTANG && carOn(t, p);
const localCar = v => { const t = clamp(v | 0, 0, CAR_TYPES.length - 1); return t === MUSTANG ? 0 : t; };
const raceCars = p => CAR_ORDER.filter(t => raceCarOn(t, p));
const campSeed = () => (Math.imul(camp.salt ^ (camp.planet * 97 + camp.ps[camp.planet] * 13 + camp.track + 1), 0x9e3779b1) >>> 1) || 1;
// Each block visits all four families. Recreate it from the save, including
// the previous block's last family at the division boundary.
function campForm() {
  const race = camp.ps[camp.planet] * CAMP_RACES + camp.track, block = floor(race / 4);
  const salt = camp.salt ^ Math.imul(camp.planet + 1, 0x9e3779b1);
  const state = new Int32Array([salt]), order = [0, 1, 2, 3];
  for (let b = 0; b <= block; b++) {
    const last = order[3];
    for (let i = 3; i > 0; i--) {
      const j = floor(rngStep(state, 0) * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    if (b && order[0] === last) [order[0], order[1]] = [order[1], order[0]];
  }
  const family = order[race % 4], variant = (floor(hash2(salt, family) * 3) + block) % 3;
  return family + 4 * variant;
}

let lastCircuit;
function campCircuitSeed() {
  const base = campSeed(), form = campForm(), division = camp.ps[camp.planet];
  const key = [camp.planet,division,base,form,trackOffsets.len,trackOffsets.wid].join(':');
  if (lastCircuit?.key === key) return lastCircuit.seed;
  // A short circuit may fit another layout. Prefer an exact match, keeping
  // the first playable member of the family in reserve.
  let attempts = 0, match;
  for (let k = 0; k < 192 && attempts < 9; k++) {
    const seed = (base + Math.imul(k, 0x45d9f3b)) & 0x7fffffff;
    const wanted = shapeIndex(seed);
    if (!seed || wanted % 4 !== form % 4 || (attempts < 6 && wanted !== form)) continue;
    attempts++;
    const actual = trackOf(seed, division).form;
    if (actual === form) { match = seed; break; }
    if (actual % 4 === form % 4) match ??= seed;
    if (attempts >= 6 && match !== undefined) break;
  }
  lastCircuit = {key, seed: match ?? base};
  return lastCircuit.seed;
}
// Swap comparable cars per race, keeping division equipment and the boss:
// one Mantix on the opening planet, a rotating Havex slot on Infernox.
function campaignRivals(p, division, seed) {
  const field = CAMP_RIV[p][division], slot = 1 + floor(hash2(seed, 0) * (field.length - 1));
  return field.map((r, i) => {
    if (!i) return r;
    if (p === 5) return i === slot ? field[4] : field[1];
    let type = r[0];
    if (p === 0 && i === slot) type = 5;
    else if (hash2(seed, i) < .5) {
      if (type === 2) type = 5;                       // Aeroblade / Mantix
      if (type === 3 && carOn(6, p)) type = 6;       // Battle Tread / Monster X
      if (type === 4) type = 9;                       // Havex / zCar
    }
    return type === r[0] ? r : [type, ...r.slice(1)];
  });
}
// next race: player at the back, boss, four others
function campRace() {
  const p = camp.planet, seed = campSeed(), R = campaignRivals(p, camp.ps[p], seed), others = rivalsFor(p, camp.driver, camp.salt >>> 3);
  const desc = [campDesc(camp.car, camp.up, camp.ch, camp.driver)], paint = [camp.paint];
  R.forEach((r, k) => { desc.push(rivalDesc(r, others[k])); paint.push((camp.paint + 1 + k) % PAINTS.length); });
  return { desc, bots: [0, 1, 1, 1, 1, 1], grid: [5, 0, 1, 2, 3, 4], paint, seed, level: camp.level };
}
// race over: prize, points, division verdict
function campFinish(gaveUp) {
  const p = camp.planet, ps = camp.ps[p], pl = gaveUp ? 5 : race.place[0], pz = CAMP_PRIZE[pl] || [0, 0], was = camp.money, found = gaveUp || !race.money ? 0 : race.money[0]; let note = '';
  const top = gaveUp ? [] : [0, 1, 2].map((q) => { const i = race.place.indexOf(q), d = race.desc[i]; return i < 0 ? null : { driver: d.driver, type: d.type, me: i === 0, place: q }; }).filter(Boolean);
  campRes = { top, place: pl, n: camp.track + 1, planet: p, ps, prize: pz[0], pts: pz[1], was, found };
  camp.money += pz[0] + found; camp.points += pz[1]; camp.track++; campRes.points = camp.points; campRes.need = CAMP_PTS[p][ps];
  if (camp.track >= CAMP_RACES) {
    const need = CAMP_PTS[p][ps];
    if (camp.points < need) note = `Not enough points: ${camp.points} of ${need}. ${divisionName(ps)} starts over.`;
    else if (ps === 0) { camp.ps[p] = 1; note = 'Division B complete. Division A is open.'; }
    else {
      if (p === PLANETS.length - 1 && !camp.done[p]) camp.ending = 1;
      camp.done[p] = 1;
      if (p < PLANETS.length - 1) {
        camp.open = max(camp.open, p + 1);
        note = `${PLANETS[p].name} is finished. You can fly to ${PLANETS[p + 1].name}.`;
      } else note = 'Campaign won!';
    }
    camp.points = 0; camp.track = 0;
  }
  campRes.note = note; campMsg = note; campSave();
  if (!gaveUp) replayTake(p, ps, camp.salt, replayOffer);
}

// The ceremony: once after the last race (save: ending 1, then 2), later by the button.
async function campEnding(ask = false) {
  const c = camp;
  if (endingOn || (ask ? !c.done[PLANETS.length - 1] : c.ending !== 1)) return;
  replayRest();
  try { await endingRun(replayLoad(c.salt).then((clips) => replayShow(clips, { driver: c.driver, paint: c.paint, car: max(0, c.car) }))); }
  finally { if (c === camp && c.ending === 1) { c.ending = 2; campSave(); } }
  return true;
}
async function campReturn(ask = false) {
  const toMenu = await campEnding(ask);
  campSee = max(0, camp.car);
  await campView(camp.car);
  paused = false;
  if (toMenu) { campOn = false; campShow('main'); return; }
  if (camp.car < 0) campThumbs();
  campShow(camp.car < 0 ? 'gar' : 'pad');
}

// Browser-only offsets in percentage points, kept out of campaign and match data.
const botFields = {
  corner: ['Corner speed', 'Slower', 'Faster'],
  baseTorque: ['Base torque', 'Weaker', 'Stronger'],
  behind: ['Catch-up boost', 'Weaker', 'Stronger'],
  ahead: ['Leader slowdown', 'Faster', 'Slower']
};
const botRange = 20, botOffsets = {};
let savedOffsets;
try { savedOffsets = JSON.parse(kept('scrapBotOffsets', '{}')); } catch {}
for (const key of Object.keys(botFields)) {
  const v = savedOffsets?.[key];
  botOffsets[key] = Number.isFinite(v) ? round(clamp(v, -botRange, botRange) * 2) / 2 : 0;
}
// Campaign rivals by level and place: Warrior has the rrr3d catch-up (185%), the rest is own.
const CAMP_CHASE = { 1: [{ behind: 0.525, corner: 0.8 }, { behind: 0.525, corner: 0.7625 }], 2: [{ behind: 1, corner: 1 }, { behind: 1, corner: 0.925 }, { behind: 1 }] };
const SINGLE_WARRIOR_CORNER = [1.05, 1.05, 1.05, 1.05, .95, .80];
function applyLocalBotTuning(r, place = -1) {
  const rules = { ...DIFFICULTY[r.level], ...CAMP_CHASE[r.level]?.[place] };
  if (place === -1 && r.level === 2) rules.corner = SINGLE_WARRIOR_CORNER[r.track.planet];
  for (const key of Object.keys(botFields)) rules[key] = max(0, rules[key] + botOffsets[key] / 100);
  r.botRules = Object.freeze(rules);
  for (let i = 0; i < r.n; i++) if (r.bot[i]) r.kTorque[i] = rules.baseTorque;
}
const botPercent = v => (v > 0 ? '+' : '') + v + '%';
function botSliders() {
  return '<div class="p col botTune"><div class=r style="align-items:center"><div class=k>Bot tuning</div><span class=d>Single race &amp; campaign only</span>' +
    cBtn('resetBots', 'Reset to 0%', '', false, 'margin-left:auto;font-size:21px;min-height:34px;padding:6px 14px 3px') + '</div>' +
    Object.entries(botFields).map(([key, [title, left, right]]) =>
      `<label><span>${title}</span><small>${left}</small><input type=range aria-label="${title}" min=-${botRange} max=${botRange} step=0.5 value="${botOffsets[key]}" data-bot="${key}"><small>${right}</small><output>${botPercent(botOffsets[key])}</output></label>`
    ).join('') + '<div class=d>0% keeps the selected difficulty. Multiplayer uses room settings.</div></div>';
}
// ---- screens: 1280x720 stage, scaled and centred
const money = (v) => '$ ' + String(round(v)).replace(/\B(?=(\d{3})+$)/g, ' ');
// Reuse the same shaded globes at both menu sizes. Terrain uses the track noise
// functions without advancing the random stream for the next race.
const planetGlobes = [];
function planetGlobe({ key, salt, col }, r = 96) {
  const globe = document.createElement('canvas');
  globe.width = globe.height = 2 * r;
  globe.style.cssText = 'display:block;width:100%;height:100%;border-radius:50%';
  const ctx = globe.getContext('2d'), pixels = ctx.createImageData(2 * r, 2 * r);
  const ramp = {
    cinder: [0x591e26, 0xb43e22, 0xed7133, 0xffc080, 0xffedc4],
    verdigris: [0x072932, 0x126646, 0x41873b, 0xadf434, 0xf6ff9e],
    ashfall: [0x14103c, 0x392778, 0x6050bc, 0x969fff, 0xffdcff],
    ochre: [0x632923, 0xba6328, 0xe7a542, 0xffda83, 0xfff6d4],
    brine: [0x073272, 0x007fa6, 0x54d8e6, 0xc3faff, 0xffffff],
    umbra: [0x170e20, 0x50303a, 0xe42609, 0xff7805, 0xfff583]
  }[key], haze = parseInt(col[0].slice(1), 16);
  const craters = [[-.42,-.33,.23],[.29,.34,.16],[-.21,.48,.09],[.45,-.5,.12],[-.71,.14,.08]];
  for (let i = 0; i < 4 * r * r; i++) {
    const x = (i % (2 * r) + .5) / r - 1, y = (floor(i / (2 * r)) + .5) / r - 1;
    const distance = sqrt(x*x + y*y);
    const coverage = clamp((1 - distance)*r + .5, 0, 1);
    if (!coverage) continue;
    const z = sqrt(max(0, 1 - x*x - y*y)), light = clamp(.64*z - .54*x - .57*y, 0, 1);
    const u = (x - .32*y) * 4 / (1 + z) + salt * 13, v = (y + .32*x) * 4 / (1 + z);
    const n = landF(u, v), detail = landF(u*5, v*5) - .47, h = n + detail*.32;
    let t = .5 + (h - .47)*1.8, glow = 0;
    switch (key) {
      case 'cinder':
        for (const [cx, cy, radius] of craters) {
          const a = (x-cx)/radius, b = (y-cy)/radius, d = a*a + b*b + detail*.22;
          if (d < 1.25) t += d < .85 ? -.22 + .18*(a+b) : .18 - .14*(a+b);
        }
        break;
      case 'verdigris':
        glow = sstep(.48, .54, h);
        t = .24 + detail*.6 + glow*.58;
        break;
      case 'ashfall':
        t = .13 + .83*landF(u + n, v*3 + n*4) + detail*.4;
        break;
      case 'ochre':
        t = .54 + .23*Math.sin(v*9 + n*9) + detail*.55 - .5*sstep(.09, 0, abs(v*.35 + h - .47));
        break;
      case 'brine':
        t = .85 + detail - .62*sstep(.12, 0, abs(h - .45)) + .23*y*y;
        break;
      case 'umbra':
        glow = sstep(.105, 0, abs(h - .47));
        t = .14 + detail*.45 + .85*glow;
        break;
    }
    const tone = clamp(t*4, 0, 3.999), j = floor(tone);
    const shade = .11 + .95*light + glow*(key === 'umbra' ? .85 : .21);
    const rim = (1-z)**3 * (.29 + light);
    for (let c = 0; c < 3; c++) {
      const shift = 16 - 8*c;
      const base = mix(ramp[j] >> shift & 255, ramp[j+1] >> shift & 255, tone-j);
      pixels.data[i*4+c] = base*shade + (haze >> shift & 255)*rim + c*5;
    }
    pixels.data[i*4+3] = 255*coverage;
  }
  ctx.putImageData(pixels, 0, 0);
  return globe;
}

// A room list can show the same planet more than once.
function mountPlanets(root) {
  for (const slot of root.querySelectorAll('[data-globe]:empty')) {
    const k = +slot.dataset.globe;
    const globe = planetGlobes[k] ||= planetGlobe(PLANETS[k]);
    if (!globe.isConnected) slot.appendChild(globe);
    else {
      const copy = globe.cloneNode();
      copy.getContext('2d').drawImage(globe, 0, 0);
      slot.appendChild(copy);
    }
  }
}

function planetIcon(k, size, selected, locked = false) {
  const gap = size === 54 ? 4 : 8;
  const ring = PLANETS[k].key === 'ashfall' ? '<svg viewBox="-75 -20 150 40" style="pointer-events:none;position:absolute;width:136%;left:-18%;top:32%;transform:rotate(-25deg)" fill="none" stroke="#cbc1ff"><path d="M-50 -9C-118 15 118 15 50 -9" stroke-width="5"/><path d="M-52 -12C-132 20 132 20 52 -12" stroke-width="1.5"/></svg>' : '';
  return `<div aria-hidden="true" style="position:relative;width:${size}px;height:${size}px;border-radius:50%;box-shadow:0 0 ${size*.3}px ${PLANETS[k].col[0]}55;${locked ? 'filter:grayscale(.85) brightness(.55);' : ''}${selected ? 'outline:3px solid #ffd23f;outline-offset:' + gap + 'px' : ''}"><div data-globe="${k}" style="height:100%"></div>${ring}</div>`;
}
const cFace = (k, w) => `<i class=fc style="width:${w}px;height:${w}px;background-position:${facePosition(k)}"></i>`;
const cSeg = (label, v, val) => `<div><div class=sb><span class=k>${label}</span>` +
  // `<span>${val || ''}</span>` +
  '</div><div class=sg>' + Array.from({ length: 10 }, (x, i) => i < round(v * 10) ? '<i class=on></i>' : '<i></i>').join('') + '</div></div>';
// Equipment rating relative to the best build (rrr3d), without pilot rank.
function carStats(type, up) {
  const sh = shopOf(type), speed = campSpeed(type, up) / SPEED_BEST, armour = sh.armor[up.a];
  return cSeg('Speed', speed, round(speed * 100) + ' / 100') +
    cSeg('Armour', armour / ARMOR_BEST, armour + ' / ' + ARMOR_BEST) +
    cSeg('Damage', sh.dmg / DMG_BEST, sh.dmg);
}
const cPips = (n, of, col) => '<span class=pi>' + Array.from({ length: of }, (x, i) => `<i${i < n ? ` style="background:${col}"` : ''}></i>`).join('') + '</span>';
const cBtn = (act, text, cls, off, st) => `<button data-a="${act}"${cls ? ' class=' + cls : ''}${off ? ' disabled' : ''}${st ? ` style="${st}"` : ''}>${text}</button>`;
const cTop = (t, right, size) => `<div class=tp><div><div class=h style="font-size:${size || 52}px">${t}</div><div class=hz style="width:180px;margin-top:6px"></div></div><div class=r style="gap:24px;align-items:center">${right || ''}</div></div>`;
const cPaint = (k) => `rgb(${PAINTS[k].map((x) => round(sqrt(x) * 255)).join()})`;
// car side outline
function cCar(type, w, col) {
  const wh = (x, r) => `<circle cx="${x}" cy="${74 - r}" r="${r}" fill="#07080b"/><circle cx="${x}" cy="${74 - r}" r="${round(r * 0.42)}" fill="#4a5466"/>`;
  let under = wh(52, 14) + wh(150, 14), extra = '', gun = '<path d="M150 30h42v4h-42z" fill="#8a94a6"/>';
  if (type === 1) { under = wh(50, 18) + wh(152, 18); gun = '<path d="M146 27h44v3h-44zM146 34h44v3h-44z" fill="#8a94a6"/>'; }
  if (type === 2) extra = `<path d="M14 40 6 12h24l12 26z" fill="${col}"/>`;
  if (type === 3) { under = '<rect x="26" y="48" width="150" height="26" rx="13" fill="#07080b"/>' + [42, 72, 102, 132, 160].map((x) => `<circle cx="${x}" cy="61" r="7" fill="#4a5466"/>`).join(''); gun = '<path d="M120 12h70v6h-70z" fill="#8a94a6"/><path d="M96 10h34v14H96z" fill="#5d6677"/>'; }
  if (shopOf(type).truba === null && CAR_TYPES[type].id !== 'xCar') under = '<path d="M8 56h186l-10 16H18z" fill="#07080b"/><path d="M14 58h174" stroke="#4a5466" stroke-width="3"/>';
  return `<svg viewBox="0 0 200 84" width="${w}" style="display:block;flex:none" role="img" aria-label="${CAR_TYPES[type].name}"><ellipse cx="100" cy="78" rx="94" ry="6" fill="#000" opacity=".55"/>${extra}<path d="M10 54 22 40 70 36 88 22h40l22 16 36 4 6 12z" fill="${col}"/><path d="M92 26h32l14 11H84z" fill="#0b0d12"/><path d="M22 40 70 36 88 22h40l22 16 36 4" stroke="#fff" stroke-width="2" fill="none" opacity=".4"/>${gun}${under}</svg>`;
}
const CAR_COL = ['#c0392b', '#e8a23a', '#3c8fd0', '#4fa35a', '#7a55c7', '#c0392b', '#e96921', '#b6c4df', '#e8a23a', '#d23727'];
// car shown behind the screens
async function campView(type) {
  optPlanet = camp.planet; optDriver = camp.driver; optPaint = camp.paint; optCar = type < 0 ? 0 : type;
  await raceNew(campCircuitSeed(), true);
}
// Garage car thumbnails rendered by the scene, per planet
let campTh = [], campThAt = -1;
const TH_PAINT = [0, 3, 1, 2, 5, 0, 4, 6, 3, 0];
function campThumbs() {
  const pl = campOn && camp ? camp.planet : optPlanet, dr = campOn && camp ? camp.driver : optDriver; if (campThAt === pl || !track) return;
  const cv = $('c'), c2 = document.createElement('canvas'), g = c2.getContext('2d'), keys = new Uint8Array(16), steer = new Float32Array(16); c2.width = 320; c2.height = 150; campTh = [];
  for (let t = 0; t < CAR_TYPES.length; t++) {
    const r = raceMake({ track, cars: 1, laps: 1, seed: track.seed, desc: [{ type: t, driver: dr }], bots: [0], grid: [0] }); r.brakes = new Float32Array(1); r.paint = new Uint8Array([TH_PAINT[t]]);
    for (let k = 0; k < 40; k++) raceStep(r, keys, steer);
    const C = r.cars, x = C[C_PX], y = C[C_PY], z = C[C_PZ], yaw = 2 * atan2(C[C_QZ], C[C_QW]), truck = CAR_TYPES[t].id === 'monstertruck', a = yaw + (truck || ['mustang','xCar'].includes(CAR_TYPES[t].id) ? .77 : 2.45), d = truck ? 11.6 : 10.5, aim = z + (truck ? .86 : .4);
    sceneDraw({ ex: x + cos(a) * d * 0.95, ey: y + sin(a) * d * 0.95, ez: aim + d * 0.3, tx: x, ty: y, tz: aim, fov: 0.6, thumbnail: true }, r, C, 0, 0);
    const h = cv.height * 0.5, w = min(cv.width, h * 320 / 150); g.drawImage(cv, (cv.width - w) / 2, (cv.height - h) / 2, w, h, 0, 0, 320, 150); campTh[t] = c2.toDataURL('image/jpeg', 0.85);
  }
  campThAt = pl;
}
// Show the loading window, then draw the thumbnails and the screen again.
function campThumbsSoon(scr) {
  if (campThAt === (campOn && camp ? camp.planet : optPlanet) || !track) return;
  const ld = $('ld'); let done = false; ld.className = 'on';
  const go = () => { if (done) return; done = true; try { campThumbs(); } finally { ld.className = ''; } if (campScr === scr && body.className === 'k') campDraw(); };
  requestAnimationFrame(() => setTimeout(go, 0)); setTimeout(go, 300);
}
// garage cars: planet's stock plus the player's
// Store the active setup in up/ch, as in older saves.
const parkedCar = t => camp.garage?.[CAR_TYPES[t].id] ?? null;
const campCars = () => SOLD.filter(t => t === camp.car || parkedCar(t) || raceCarOn(t, camp.planet));
const newParts = t => { const l = shopOf(t).start ?? 0; return { e: l, a: l, w: l, t: l }; };
function takeCar(t) {
  if (t === camp.car || !campCars().includes(t)) return false;
  const sh = shopOf(t), saved = parkedCar(t);
  if (!saved && camp.money < sh.cost) return false;
  const garage = camp.garage ??= {};
  if (camp.car >= 0) garage[CAR_TYPES[camp.car].id] = { up: camp.up, ch: camp.ch };
  if (saved) delete garage[CAR_TYPES[t].id];
  else camp.money -= sh.cost;
  camp.car = t;
  camp.up = saved ? saved.up : newParts(t);
  camp.ch = saved ? saved.ch : { gun: sh.gun[1], mine: 1, boost: 1 };
  campSave();
  return true;
}
function campFit() { const s = getComputedStyle($('t')), side = max(parseFloat(s.paddingLeft) || 0, parseFloat(s.paddingRight) || 0), H = innerHeight - (parseFloat(s.paddingBottom) || 0), k = min(H / 720, (innerWidth - 2 * side) / 1280); $('f').style.setProperty('--stage-scale', k); $('cg').style.transform = `translateX(-50%) scale(${k})`; $('cg').style.top = max(0, (H - 720 * k) / 2) + 'px'; }
addEventListener('resize', campFit); campFit();
// Single: first of the three cars shown, -1 keeps the chosen car in view.
let carFrom = -1;
const singleFrom = (L) => carFrom >= 0 ? carFrom % L.length : min(max(0, L.indexOf(optCar) - 1), max(0, L.length - 3));
let mainSee = ''; // main menu, right side: '', credits or install
const CREDITS = [
  ['rrr3d', 'Car physics, computer drivers, weapons and track rules, ported from C++', 'https://github.com/q4a/rrr3d'],
];
const trackFields = { len: ['Lap length', 'Shorter', 'Longer'], wid: ['Road width', 'Narrower', 'Wider'] };
const trackOffsets = {}, TRACK_MENU = { len: TRACK_DEFAULT.len, wid: TRACK_LIMITS.wid[1] };
for (const k of Object.keys(trackFields))
  trackOffsets[k] = clamp(+kept('scrapTrack_' + k, TRACK_MENU[k]) | 0, ...TRACK_LIMITS[k]);
function trackLengthLabel(slot) {
  const percent = (slot - TRACK_DEFAULT.len) * 10;
  return (percent > 0 ? '+' : '') + percent + '%';
}
function trackValue(k) {
  const v = trackOffsets[k];
  return k === 'len' ? trackLengthLabel(v) : (2 * (TRACK_HW + v)) + ' m';
}
function trackSliders() {
  return '<div class="p col botTune" style="gap:14px"><div class=r style="align-items:center"><div class=k>Tracks</div><span class=d>Single race &amp; campaign only</span>' +
    cBtn('resetTracks', 'Reset', '', false, 'margin-left:auto;font-size:21px;min-height:34px;padding:6px 14px 3px') + '</div>' +
    Object.entries(trackFields).map(([k, [title, left, right]]) =>
      `<label><span>${title}</span><small>${left}</small><input type=range aria-label="${title}" min="${TRACK_LIMITS[k][0]}" max="${TRACK_LIMITS[k][1]}" step=1 value="${trackOffsets[k]}" aria-valuetext="${trackValue(k)}" data-track="${k}"><small>${right}</small><output>${trackValue(k)}</output></label>`
    ).join('') + '<div id="trackCompare" aria-live="polite"></div>' +
    '<div class=d>Changes apply from the next race. Multiplayer uses room settings.</div></div>';
}
let previewTimer;
function compareTracks() {
  clearTimeout(previewTimer);
  const box = $('trackCompare');
  if (!box || !track) return;
  box.style.opacity = '.55';
  if (!box.firstChild) box.textContent = 'Building preview…';
  previewTimer = setTimeout(() => {
    if (!box.isConnected) return;
    const seed = track.seed, division = campOn ? camp.ps[camp.planet] : 1;
    const laps = [trackOf(seed, division, TRACK_MENU), trackOf(seed, division)];
    const fits = laps.map(t => mapFit(t, 260)), scale = min(fits[0].k, fits[1].k);
    box.innerHTML = '<div class="d" style="margin-bottom:8px">' + PLANETS[optPlanet].name + ' · Same scale</div><div style="display:flex;gap:12px">' +
      laps.map((t, i) => {
        const color = i ? '#ffd23f' : '#b9c0e8';
        const width = 2 * (TRACK_HW + (t.tuning?.wid || 0));
        const narrow = Math.min(...t.w) * 2, wide = Math.max(...t.w) * 2;
        const span = round(narrow * 10) === round(wide * 10) ? round(narrow) : +(narrow.toFixed(1)) + '–' + +(wide.toFixed(1));
        return `<div style="flex:1;background:#090e22;border-top:2px solid ${color};padding:10px">
          <div class=r style="justify-content:space-between;color:${color}"><b>${i ? 'Your settings' : 'Default'}</b><b>${round(t.len)} m</b></div>
          <canvas width="620" height="260" style="display:block;width:100%;height:130px;object-fit:contain"></canvas>
          <div class=d>Road ${width} m · Range ${span} m</div>
          <div style="background:#28304a;height:5px;margin-top:5px"><div style="height:100%;width:${50 * width / (TRACK_HW + TRACK_LIMITS.wid[1])}%;background:${color}"></div></div></div>`;
      }).join('') + '</div>';
    box.querySelectorAll('canvas').forEach((canvas, i) => {
      const t = laps[i], f = fits[i], g = canvas.getContext('2d');
      g.translate(310, 130);
      g.scale(scale / f.k, scale / f.k);
      g.translate(-130, -130);
      g.strokeStyle = i ? '#ffd23f' : '#b9c0e8';
      g.lineWidth = max(3, 2 * (TRACK_HW + (t.tuning?.wid || 0)) * f.k);
      g.lineJoin = 'round';
      g.stroke(f.path);
      g.translate(f.x + t.px[0] * f.k, f.y - t.py[0] * f.k);
      g.rotate(-atan2(t.dy[0], t.dx[0]));
      g.fillStyle = '#ff633e';
      g.fillRect(-3, -9, 6, 18);
    });
    box.style.opacity = '1';
  }, 180);
}
const OPT_TABS = { game: 'Game', minimap: 'Minimap', detail: 'Graphics', sound: 'Sound', tracks: 'Tracks', bots: 'Bot tuning', keys: 'Controls' };
const optTabs = (st) => Object.entries(OPT_TABS).map(([id, t]) => cBtn('otab:' + id, t, id === optTab ? 'on' : '', false, st)).join('');
let gfxBusy = false, gfxNotice = '', fpsPick = null, fpsPickOwn = false;
// The frame rate waits for Apply. A new preset brings its rate, unless the player chose one after it.
const fpsShown = () => fpsPick ?? fpsCap, optChanged = () => gfxChanged() || (fpsPick !== null && fpsPick !== fpsCap);
function fpsApply() { if (fpsPick !== null) frameLimit(fpsPick, fpsPickOwn); fpsPick = null; }
const gfxValue = (key) => key === 'scale' ? Math.round(gfxResolution(gfxPick) * 100) : gfxPick[key];
function gfxPanel() {
  const g = gfxPick, levels = ['High','Medium','Low'], off = ['High','Medium','Off'];
  const row = (key, name, labels) => '<div class="gfxRow"><span>' + name + (gfxRestart.includes(key) ? ' *' : '') + '</span>' +
    labels.map((label, i) => cBtn('gfx:' + key + ':' + i, label, g[key] === i ? 'on' : '')).reverse().join('') + '</div>';
  const slider = (key, name, high, step) => `<div class="gfxRow"><span>${name}</span>` +
    (key === 'scale' ? cBtn('gfx:scale:0','Auto',g.scale ? '' : 'on') : '') +
    `<input id="gfx-${key}" type=range min=50 max="${high}" step="${step}" value="${gfxValue(key)}" data-gfx="${key}" aria-label="${name}" aria-valuetext="${gfxValue(key)}%"><output>${gfxValue(key)}%</output></div>`;
  return '<div class="p gfx">' + row('lv','Preset',levels) +
    '<div class="gfxRow"><span>Frame rate</span>' + frameRates.map(rate => cBtn('fps:' + rate, rate ? rate + ' FPS' : 'Display', fpsShown() === rate ? 'on' : '')).join('') + '</div>' +
    slider('scale','Resolution',100,5) +
    '<div class="gfxRow"><span>Upscaling</span>' + cBtn('gfx:up:0','Off',g.up ? '' : 'on') +
    cBtn('gfx:up:1','Auto',g.up ? 'on' : '') + '</div>' +
    row('aa','Anti-aliasing',['MSAA 4×','SMAA','FXAA']) + row('shadows','Shadows',off) + row('glow','Glow',off) +
    row('terrain','Terrain detail',levels) + slider('distance','Detail distance',200,10) +
    row('effects','Effects',levels) +
    '<div class="gfxFoot"><span>' + (gfxNotice || (held && gfxReload() ? 'Reloading ends this race' : '* Requires reload')) + '</span>' +
    cBtn('apply',gfxBusy ? 'Applying…' : gfxReload() ? 'Apply and reload' : 'Apply','a',gfxBusy || !optChanged()) + '</div></div>';
}
const camFields = { topH: ['Height', 0], topTilt: ['Tilt', 0], back: ['Distance', 1], backH: ['Height', 1], drone: ['Distance', 2], droneH: ['Height', 2] };
const camValue = (k) => (k === 'back' || k === 'drone') && !camSet[k] ? 'Hood' : k === 'topTilt' ? round(CAM_TILT * 180 / PI + camSet[k]) + '&deg;' : camSet[k] + '%';
const camSee = () => body.className === 'k' && (campScr === 'opt' || campScr === 'mpopt') && optTab === 'game' ? optCam : -1;
function gamePanel() {
  const big = 'flex:1;font-size:22px;min-height:42px';
  return '<div class="p col camTune" style="width:420px;gap:12px"><div class=r style="align-items:center"><div class=k>Camera</div>' + cBtn('resetCam', 'Reset', '', false, 'margin-left:auto;font-size:21px;min-height:34px;padding:6px 14px 3px') + '</div>' +
    `<div class=r style="gap:6px">${['Top', 'Behind', 'Drone'].map((t, i) => cBtn('camv:' + i, t, i === optCam ? 'on' : '', false, big)).join('')}</div>` +
    Object.entries(camFields).filter(([, f]) => f[1] === optCam).map(([k, [title]]) =>
      `<label><span>${title}</span><input type=range aria-label="${title}" min="${CAM_LIMITS[k][0]}" max="${CAM_LIMITS[k][1]}" step="${k === 'topTilt' ? 1 : 5}" value="${camSet[k]}" data-cam="${k}"><output>${camValue(k)}</output></label>`).join('') +
    `<div class=k>Rival armour bars</div><div class=r style="gap:6px">${cBtn('foes:1', 'On', optFoes ? 'on' : '', false, big)}${cBtn('foes:0', 'Off', optFoes ? '' : 'on', false, big)}</div></div>`;
}
function minimapPanel() {
  const row = (key, title, selected = mapPrefs[key] ?? 0) =>
    `<div class=k>${title}</div><div class=r style="gap:6px">` +
    mapOptions[key].map((label, i) => cBtn('minimap:' + key + ':' + i, label, selected === i ? 'on' : '', false,
      'flex:1;font-size:22px;min-height:44px;padding-inline:8px')).join('') + '</div>';
  return '<div class="p r" style="gap:28px;align-items:center;padding:20px">' +
    '<div class="col camTune" style="flex:1;gap:8px">' +
    Object.entries(mapSliders).map(([key,[title,lo,hi]]) =>
      `<label style="grid-template-columns:140px 1fr 62px"><span class=k>${title}</span><input id="map${title}" data-map-slider="${key}" type=range aria-label="Minimap ${key}" min="${lo}" max="${hi}" step=5 value="${mapPrefs[key]}" aria-valuetext="${mapPrefs[key]}%"><output>${mapPrefs[key]}%</output></label>`).join('') +
    row('view','View') +
    row('corner','Position',mapCorner()) + row('rotate','Rotation',+mapRotates()) +
    row('style','Map style') + row('marker','Player marker') + '</div>' +
    '<div class=col style="width:300px;align-items:center"><div class=k>Preview</div>' +
    '<div style="display:grid;place-items:center;height:300px"><canvas id=mapPreview width=600 height=600></canvas></div>' +
    '<div class=d style="text-align:center">Guide arrows show the race direction. The cursor points where your car faces.</div></div></div>';
}
function minimapPreview(cv) {
  cv.style.width = cv.style.height = 2 * mapPrefs.size + 'px';
  const tr = track || trackOf(1), px = cv.width, half = px / 2, c = cv.getContext('2d'), f = mapFit(tr,px);
  c.resetTransform(); c.clearRect(0,0,px,px);
  const i = floor(tr.n * .21), heading = atan2(tr.dy[i], tr.dx[i]);
  const angle = mapRotates() ? heading - PI / 2 : 0, z = mapZoom(tr,f,px,cv.clientWidth);
  if (mapPrefs.view) {
    const at = mapNavigator(c,tr,px,tr.px[i],tr.py[i],angle,i);
    mapFade(c,px);
    mapPlayer(c,px,px/cv.clientWidth,...at(tr.px[i],tr.py[i]),angle-heading,1);
    return;
  }
  c.translate(half,half); c.rotate(angle); c.scale(z,z); c.translate(-half,-half);
  mapRoad(c,tr,f,px,mapPrefs.style);
  const pos = c.getTransform().transformPoint({x:f.x + tr.px[i]*f.k, y:f.y - tr.py[i]*f.k});
  c.resetTransform();
  mapPlayer(c,px,px/cv.clientWidth,pos.x,pos.y,angle-heading,1);
}
function soundPanel() {
  const V = [['all', 'Master'], ['music', 'Music'], ['voice', 'Voices'], ['engine', 'Engine'], ['fx', 'Effects']];
  return '<div class="p col" style="gap:16px">' +
     `<div class=k>Sound</div><div class=r style="gap:6px">${cBtn('snd:1', 'On', optSound ? 'on' : '', false, 'flex:1;font-size:22px;min-height:42px')}${cBtn('snd:0', 'Off', optSound ? '' : 'on', false, 'flex:1;font-size:22px;min-height:42px')}</div>` +
     V.map((q) => `<label class=r style="align-items:center"><span style="width:80px">${q[1]}</span><input type=range min=0 max=100 value="${round(optVol[q[0]] * 100)}" data-v="${q[0]}" style="flex:1;accent-color:#ffd23f"></label>`).join('') +
     '</div>';
}
function optBody() {
  if (optTab === 'minimap') return minimapPanel();
  return optTab === 'game' ? gamePanel() : optTab === 'tracks' ? trackSliders() : optTab === 'keys' ? keysDraw() : optTab === 'bots' ? botSliders() : optTab === 'sound' ? soundPanel() : gfxPanel();
}
const creditsPanel = () => '<div class="p col cred"><div class=k>Credits</div>' + CREDITS.map(([name, what, url]) => {
  const text = `<div class=h>${name}</div><div class=d>${what}</div>`;
  return url ? `<a href="${url}" target=_blank rel=noopener>${text}<div class=c>${url.slice(8)}</div></a>` : `<div>${text}</div>`;
}).join('') + '<div class=tip><div class=h>RIFFSHIFT by alexz006</div><div class=d>The page of the game: <a class=c href="https://wasd.fly/riffshift/" target=_blank rel=noopener>wasd.fly/riffshift</a></div><div class=d>Source code, GPL-3.0: <a class=c href="https://github.com/alexz006/riffshift" target=_blank rel=noopener>github.com/alexz006/riffshift</a></div></div><div class=ends>' + (canInstall() ? cBtn('install', icon('install') + 'Install', 'g') : '') + `<a class=coffee href="https://wasd.fly/donate/" target=_blank rel=noopener>${icon('coffee')}Buy me a coffee</a></div></div>`;
let optFrom = 'pause';
const optScreen = () => cTop('Options', '') + '<div class=r style="flex:1;min-height:0;align-items:flex-start"><div class=col style="width:200px;gap:8px">' + optTabs('text-align:left') + '</div><div class=col style="flex:1;min-width:0' + (optTab === 'game' ? ';align-items:flex-end' : '') + '">' + optBody() +
  `</div></div><div class=r style="justify-content:flex-end">${cBtn('optback', 'Back')}</div>`;
function campDraw() {
  const s = campScr; let h = '';
  // the nick field of the room keeps its focus over a redraw
  const typed = s === 'mproom' && document.activeElement, caret = typed && typed.id === 'mpn' ? [typed.selectionStart, typed.selectionEnd] : null;
  const pilotCard = (id, size = 56, detail = '') => `<div class=r style="align-items:center;gap:12px">
    ${cFace(id, size)}<div><div class=h style="font-size:26px">${DRIVERS[id].name}</div>
    <div class=c style="font-size:14px;line-height:1.2;white-space:nowrap">${DRIVERS[id].perk.split(' · ').join('<br>')}</div>${detail}</div></div>`;
  const who = () => `${pilotCard(camp.driver)}<span class=m>${money(camp.money)}</span>`;
  if (s.startsWith('mp')) h = mpDraw(s);
  else if (s === 'main') {
    const mi = (a, ic, t, cls) => cBtn(a, `<i>${icon(ic)}</i>${t}`, cls);
    h = '<div class=r style="flex:1;gap:30px;padding:14px 10px 0"><div class="col menuList" style="width:440px;gap:10px"><div class=h>RIFFSHIFT</div><div class=hz style="width:400px"></div><div class=d>Interplanetary Combat Racing</div>' +
      mi(camp ? 'cont' : 'scr:new', 'trophy', 'Campaign', 'a') + mi('single', 'flag', 'Single race') + mi('mpscr:mp', 'players', 'Multiplayer') + mi('opt', 'gear', 'Options') + mi('credits', 'star', 'Credits', mainSee === 'credits' || mainSee === 'install' ? 'on' : '') + '</div>' +
      `<div style="flex:1;display:flex;flex-direction:column;justify-content:${mainSee ? 'flex-start;padding-top:28px' : 'flex-end'};gap:18px">` + (mainSee === 'credits' ? creditsPanel() : mainSee === 'install' ? installPanel() : '<div class="p col" style="gap:12px"><div class=k>Campaign</div>' +
      (camp ? `<div class=r style="align-items:center;gap:14px">${cFace(camp.driver, 58)}<div style="flex:1"><div class=h style="font-size:30px">Continue</div><div class=d>${DRIVERS[camp.driver].name} &middot; ${camp.car < 0 ? 'no car yet' : CAR_TYPES[camp.car].name} &middot; ${PLANETS[camp.planet].name}, ${divisionName(camp.ps[camp.planet])} &middot; race ${camp.track + 1} of ${CAMP_RACES}</div></div><span class=m>${money(camp.money)}</span></div>` : '<div class=d>No saved game yet</div>') +
      `<div class=r>${camp ? cBtn('cont', 'Continue', 'a', false, 'flex:1') : ''}${cBtn('scr:new', 'New game', camp ? '' : 'a', false, 'flex:1')}</div></div>`) + '</div></div>' +
      (newBuild ? `<div class=r style="align-items:center;padding:0 10px"><span class=d style="font-size:14px">A new version of the game is out</span>${cBtn('reload', 'Update', 'g', false, 'font-size:20px;min-height:0;padding:5px 16px 1px;margin:-6px 0')}</div>` :
      '<div class=d style="font-size:14px;padding:0 10px">The game saves itself after every race</div>');
  } else if (s === 'new') {
    const list = PILOTS, at = list.indexOf(campDr), from = min(max(0, at - 2), list.length - 6);
    h = cTop('New game', `<span class=d>You start with</span><span class=m>${money(CAMP_START)}</span><span class=d>and no car</span>`) + '<div class=k>Difficulty</div><div class=r>' +
      DIFFICULTY.map((d, k) => `<div class="p col act ${k === campLv ? 'sel' : 'q'}" data-a="lv:${k}" style="flex:1;text-align:center"><div class=h style="font-size:40px">${d.name}</div></div>`).join('') + '</div><div class=k>Driver</div>' +
      `<div class=r style="gap:10px;align-items:stretch">${cBtn('dr:-1', '&lsaquo;', '', false, 'padding:10px 18px;align-self:center')}` + list.slice(from, from + 6).map((k) => `<div class="p col act ${k === campDr ? 'sel' : 'q'}" data-a="drv:${k}" style="flex:1;align-items:center;padding:12px 6px;gap:8px">${cFace(k, 76)}<div class=h style="font-size:20px;text-align:center">${DRIVERS[k].name}</div></div>`).join('') + `${cBtn('dr:1', '&rsaquo;', '', false, 'padding:10px 18px;align-self:center')}</div>` +
      `<div class=r style="margin-top:auto;justify-content:space-between;align-items:flex-end"><div class="p r sel" style="align-items:center;gap:16px;width:560px">${pilotCard(campDr, 52, `<div class=d style="font-size:14px">Driver ${at + 1} of ${list.length}${camp ? ' &middot; the saved campaign will be replaced' : ''}</div>`)}</div><div class=r>${cBtn('scr:main', 'Back')}${cBtn('begin', 'Next: buy a car', 'a')}</div></div>`;
  } else if (s === 'single') {
    const SB = 'padding:6px 16px 2px;min-height:40px', row = (label, inner) => `<div class=col style="gap:4px"><div class=k>${label}</div>${inner}</div>`;
    const step = (a, mid) => `<div class=r style="align-items:center;gap:10px">${cBtn(a + ':-1', '&lsaquo;', '', false, SB)}<div class=r style="flex:1;align-items:center;gap:12px;min-width:0">${mid}</div>${cBtn(a + ':1', '&rsaquo;', '', false, SB)}</div>`;
    const seg = (a, list, cur, names) => `<div class=r style="gap:6px">${list.map((n, i) => cBtn(a + ':' + n, names ? names[i] : n, n === cur ? 'on' : '', false, 'flex:1;padding:6px 0 2px;min-height:38px;font-size:22px')).join('')}</div>`;
    const pilot = DRIVERS[optDriver], [first, ...rest] = pilot.perk.split(' · ');
    const driverInfo = `<div><b>${pilot.name}</b><div class=d style="font-size:13px;white-space:nowrap">${first}<br>${rest.join(' · ')}</div></div>`;
    const L = raceCars(optPlanet), from = singleFrom(L);
    const car = (t) => `<div class="p col act ${t === optCar ? 'sel' : 'q'}" data-a="scar:${t}" style="width:200px;height:152px;padding:6px 6px 2px;gap:0;align-items:center;text-align:center">${campTh[t] ? `<img src="${campTh[t]}" alt="" style="width:100%;height:84px;object-fit:cover;border-radius:9px;display:block;margin-bottom:3px">` : ''}<div class=h style="font-size:22px">${CAR_TYPES[t].name}</div><div class=d style="font-size:12px;line-height:16px">${CAR_TYPES[t].note}</div></div>`;
    const pl = (k) => { return `<div class="col act" data-a="splp:${k}" style="flex:1;align-items:center;gap:13px">${planetIcon(k, 54, k === optPlanet)}<div class=h style="font-size:18px${k === optPlanet ? ';color:#ffd23f' : ''}">${PLANETS[k].name}</div></div>`; };
    h = cTop('Single race', '<span class=d>One race as you set it: no money, no points</span>' + cBtn('opt', 'Options', '', false, 'font-size:20px;min-height:38px;padding:7px 16px 3px')) + '<div class=r style="flex:1;min-height:0;align-items:flex-start"><div class="p col" style="width:420px;gap:9px">' +
      row('Driver', step('sd', cFace(optDriver, 44) + driverInfo)) + row('Difficulty', seg('slv', DIFFICULTY.map((_, i) => i), optLevel, DIFFICULTY.map(d => d.name))) +
      row('Laps', seg('sl', [1, 3, 5, 8], optLaps)) + row('Opponents', seg('sb', [0, 1, 2, 3, 4, 5, 7], optBots)) +
      '</div><div style="flex:1"></div><div class="p col" style="width:470px;gap:8px"><div class=k>Planet</div><div class=r style="gap:4px;padding:8px 0 0">' + PLANETS.map((x, k) => pl(k)).join('') + `</div><div class=d style="font-size:13px;min-height:34px">${stageOf(optPlanet).note}</div>` +
      `<div class=sb style="align-items:center"><span class=k>Circuit</span>${cBtn('snew', 'Four new ones', '', false, 'font-size:18px;min-height:34px;padding:5px 14px 2px')}</div><div id=sct></div></div></div>` +
      '<div class=r style="align-items:flex-end;justify-content:space-between"><div class=col style="gap:6px"><div class=r style="gap:8px;align-items:center">' + cBtn('sc:-1', '&lsaquo;', '', L.length < 4, 'padding:14px 20px') + L.slice(0, 3).map((t, i) => car(L[(from + i) % L.length])).join('') + cBtn('sc:1', '&rsaquo;', '', L.length < 4, 'padding:14px 20px') + '</div>' +
      '<div class=r style="gap:6px;padding:0 62px">' + PAINTS.map((q, k) => `<button data-a="sp:${k}" aria-label="Colour ${k + 1}" class=sw style="flex:1;height:26px;background:linear-gradient(155deg,rgba(255,255,255,.55) 0 16%,rgba(255,255,255,.12) 17% 46%,transparent 47%),${cPaint(k)};border-color:${k === optPaint ? '#ffd23f' : '#8690d0'}"></button>`).join('') + '</div></div>' +
      `<div class=r>${cBtn('exit', 'Main menu')}${cBtn('sgo', 'Start race', 'a', false, 'font-size:32px;padding:10px 44px 6px')}</div></div>`;
  } else if (s === 'opt') {
    h = optScreen();
  } else if (s === 'pause') {
    h = cTop('Paused', campOn ? who() : '') + '<div class="p col" style="width:420px;margin:auto">' + cBtn('resume', 'Continue the race', 'a') + cBtn('opt', 'Options') +
      (campOn ? cBtn('giveup', 'Give up: last place', 'x') + '<div class=d style="font-size:14px;text-align:center">Giving up counts as the last place: no prize, no points, and the race is spent</div>' : cBtn('sgo', 'Start again') + cBtn('squit', 'Leave the race', 'x')) + '</div>';
  } else if (s === 'res') {
    const R = campRes, H = [250, 200, 184], pod = (q) => { const t = R.top.find((x) => x.place === q); if (!t) return '<div style="flex:1"></div>'; const z = CAMP_PRIZE[q];
      return `<div class=col style="--arrival:${voiceRace?.reveals[q] ?? .08 + q * 1.4}s;flex:1;align-items:center;gap:4px;justify-content:flex-end">${t.me ? '<div class=you>You</div>' : ''}<span${t.me ? ' class=me' : ''}>${cFace(t.driver, t.me ? 92 : 70)}</span><div class=h style="font-size:${t.me ? 32 : 26}px${t.me ? ';color:#ffd23f' : ''}">${DRIVERS[t.driver].name}</div><div class=d style="font-size:14px">${CAR_TYPES[t.type].name}</div><div class="p ${t.me ? 'sel' : 'q'}" style="width:100%;height:${H[q]}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px"><div class=h style="font-size:64px;color:#ffd23f">${q + 1}</div><div class=m>${money(z[0])}</div><div class=c style="font-size:18px">+${z[1]} pts</div></div></div>`; };
    h = cTop('Race results', `<span class=c style="font-size:18px">${PLANETS[R.planet].name} &middot; ${divisionName(R.ps)} &middot; race ${R.n} of ${CAMP_RACES}</span>`) + `<div class="r standings" style="flex:1;min-height:0;align-items:flex-end;padding:0 120px;gap:10px">${pod(1)}${pod(0)}${pod(2)}</div>` +
      `<div class="p q r" style="align-items:center;gap:28px"><div style="flex:1"><div class=sb><span class=k>Your place: ${R.place + 1} of 6 &middot; ${divisionName(R.ps)}</span><span>${R.points} of ${R.need} points &middot; ${CAMP_RACES - R.n} races left</span></div><div class=bar><i style="width:${min(100, R.points / R.need * 100)}%"></i></div></div><div><div class=k>Money</div><div><span class=d>${money(R.was)} &rarr;</span> <span class=m>${money(R.was + R.prize + R.found)}</span></div>${R.found ? `<div class=d style="font-size:13px">with ${money(R.found)} in race bonuses</div>` : ''}</div>${cBtn('after', 'Continue', 'a')}</div>` +
      `<div style="font-size:16px;min-height:21px">${R.note ? '<b>' + R.note + '</b>' : ''}</div>`;
  } else {
    const p = camp.planet, ps = camp.ps[p], has = camp.car >= 0, bossCar = CAMP_RIV[p][ps][0][0];
    if (s === 'pad') {
      const need = CAMP_PTS[p][ps], ch = camp.ch, sh = has ? shopOf(camp.car) : null, prize = (pl, z) => `<div class=r style="align-items:center;gap:12px"><span class=h style="font-size:30px;width:48px;color:#ffd23f">${pl}</span><span class=m style="font-size:22px;flex:1">${money(z[0])}</span><span class=c>${z[1]} pts</span></div>`;
      h = cTop(PLANETS[p].name, who(), 64) + `<div class=c style="font-size:20px;margin-top:-8px">${divisionName(ps)} &middot; race ${camp.track + 1} of ${CAMP_RACES} &middot; ${CAMP_LAPS} laps</div><div class=r style="flex:1;min-height:0;align-items:flex-end">` +
        `<div class="p col" style="width:320px;gap:8px"><div class=k>Points for ${ps ? 'the planet' : 'Division A'}</div><div><span class=h style="font-size:54px;color:#74dcff">${camp.points}</span><span class="h d" style="font-size:28px"> / ${need}</span></div><div class=bar><i style="width:${min(100, camp.points / need * 100)}%"></i></div>` +
        (campMsg ? `<b>${campMsg}</b>` : `<div class=d style="font-size:14px">Short of it after race ${CAMP_RACES} &mdash; ${divisionName(ps)} starts over</div>`) + '<div class=k style="margin-top:6px">Prizes</div>' + prize('1st', CAMP_PRIZE[0]) + prize('2nd', CAMP_PRIZE[1]) + prize('3rd', CAMP_PRIZE[2]) + '</div>' +
        '<div class=col style="flex:1;align-items:center;gap:10px;justify-content:flex-end">' + (has ? `<div class="p q" style="width:100%;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px 18px">${carStats(camp.car, camp.up)}` +
          (`<div style="grid-column:1 / -1;display:flex;justify-content:space-between"><span>Gun ${cPips(ch.gun / sh.gun[1], sh.gun[2] / sh.gun[1], '#ff8a5c')}</span><span>Mines ${cPips(ch.mine, CHARGE_MAX, '#ffd166')}</span><span>Boost ${cPips(ch.boost, CHARGE_MAX, '#9fd8ff')}</span></div></div>`) : '<div class="p sel"><b>Buy a car in the garage first</b></div>') + '</div>' +
        `<div class="p col" style="width:250px;gap:8px;align-items:center;border-color:#ff8a5c"><div class=k style="color:#ff8a5c;align-self:flex-start">Planet boss</div>${cFace(BOSSES[p], 88)}<div class=h style="font-size:26px">${DRIVERS[BOSSES[p]].name}</div>${campTh[bossCar] ? `<img src="${campTh[bossCar]}" alt="${CAR_TYPES[bossCar].name}" style="width:190px;height:89px;object-fit:cover;border-radius:9px;display:block">` : ''}<div class=d style="font-size:14px">${CAR_TYPES[bossCar].name}</div><div class=d style="font-size:14px;text-align:center">In every race here. ${CAMP_RIV[p][ps] === infernoxGrid ? 'Fully upgraded in both divisions.' : 'Better equipped in Division A.'}</div></div></div>` +
        '<div class=r style="gap:6px">' + [['go', 'Start race', !has], ['scr:shop', 'Workshop', !has], ['scr:gar', 'Garage'], ['scr:pl', 'Planets'], ...(camp.done[PLANETS.length - 1] ? [['ending', 'Ceremony']] : []), ['exit', 'Main menu']].map((b, k) => cBtn(b[0], b[1], k ? '' : 'a', b[2], `flex:${k ? 1 : 2};padding:10px 8px 6px;font-size:${k ? 22 : 30}px;min-height:60px`)).join('') + '</div>';
    } else if (s === 'gar') {
      const t = campSee, c = CAR_TYPES[t], sh = shopOf(t), mine = t === camp.car, saved = parkedCar(t), shortOnCash = !mine && !saved && camp.money < sh.cost, up0 = mine ? camp.up : saved?.up ?? newParts(t), L = campCars(), from = min(max(0, L.indexOf(t) - 1), max(0, L.length - 3));
      const thumb = (k) => { const q = shopOf(k), o = !parkedCar(k); return `<div class="p col act ${k === t ? 'sel' : 'q'}" data-a="pick:${k}" style="width:228px;padding:6px 6px 4px;gap:0;align-items:center;text-align:center">${campTh[k] ? `<img src="${campTh[k]}" alt="" style="width:100%;height:96px;object-fit:cover;border-radius:9px;display:block;margin-bottom:4px">` : cCar(k, 108, CAR_COL[k])}<div class=h style="font-size:22px">${CAR_TYPES[k].name}</div><div class="${o && k !== camp.car ? 'm' : 'd'}" style="font-size:${o && k !== camp.car ? 20 : 13}px">${k === camp.car ? 'Yours' : o ? money(q.cost) : 'Owned'}</div></div>`; };
      const dealer = `<div class=r style="align-items:center;gap:12px"><i class=fc style="width:60px;height:60px;background-position:${portraitPosition(17)}"></i><div><div class=k>Car dealer</div><div class=h style="font-size:30px">Fast Eddie</div></div></div>`;
      h = cTop('Garage', `${dealer}${who()}`) + `<div class=r style="flex:1;min-height:0;align-items:center"><div style="flex:1"></div>` +
        `<div class="p col" style="width:400px;gap:6px;padding:12px 14px"><div class=sb style="align-items:baseline"><div><div class=h style="font-size:44px">${c.name}</div></div><span class=m style="font-size:32px">${mine ? 'Yours' : saved ? 'Owned' : money(sh.cost)}</span></div>` +
        `<div class=d style="font-size:14px">${c.note}. Own gun, mines and boost · ${freeSlots(sh, mine ? camp.ch : saved?.ch)} of ${sh.free} slots free</div>${carStats(t, up0)}` +
        '<div class=k>Colour &middot; free</div><div class=r style="gap:6px">' + PAINTS.map((q, k) => `<button data-a="paint:${k}" aria-label="Colour ${k + 1}" class=sw style="background:linear-gradient(155deg,rgba(255,255,255,.55) 0 16%,rgba(255,255,255,.12) 17% 46%,transparent 47%),${cPaint(k)};border-color:${k === camp.paint ? '#ffd23f' : '#8690d0'}"></button>`).join('') + '</div></div></div>' +
        `<div class=r style="gap:8px;align-items:center">${cBtn('see:-1', '&lsaquo;', '', L.length < 2, 'padding:14px 20px')}${L.slice(from, from + 3).map(thumb).join('')}${cBtn('see:1', '&rsaquo;', '', L.length < 2, 'padding:14px 20px')}</div>` +
        `<div class=r style="justify-content:space-between;align-items:center"><span class=d style="font-size:14px;max-width:800px">${shortOnCash ? 'Not enough cash · ' + money(camp.money) + ' available' : 'Keep your cars, upgrades and charges throughout this campaign'}</span><div class=r>${has ? cBtn('scr:pad', 'Back') : cBtn('exit', 'Main menu')}${cBtn('buy', saved ? 'Select' : 'Buy', 'g', mine || shortOnCash)}</div></div>`;
    } else if (s === 'shop') {
      const sh = shopOf(camp.car), up = camp.up, ch = camp.ch, parts = sh.truba ? ['e', 'a', 'w', 't'] : ['e', 'a'];
      const slot = (n, st, btn, extra) => `<div class="sl r"><div><div class=h style="font-size:22px">${n}</div><div class=d style="font-size:14px">${st}</div></div><div class=r style="align-items:center;gap:12px">${extra || ''}${btn}</div></div>`;
      const sb = (a, t, off) => cBtn(a, t, 'g', off, 'padding:8px 22px 4px;min-height:44px;font-size:20px');
      const part = (k) => { const l = up[k], nx = l < 2 ? PART_COST[k][l + 1] : 0; return slot(PART_NAME[k], `Level ${l + 1} of 3` + (k === 'a' ? ' &middot; ' + sh.armor[l] : ''), l < 2 ? sb('up:' + k, `Level ${l + 2} &middot; ${money(nx)}`, camp.money < nx) : '<span class=d>The best</span>'); };
      const chg = (k, name, col, n, of, cost, step) => { const add = min(step, of - n); return slot(name, 'Comes with the car', n < of ? sb('ch:' + k, `+${add} &middot; ${money(cost * add)}`, camp.money < cost * add) : '<span class=d>Full</span>', cPips(n / step, of / step, col)); };
      h = cTop('Workshop', `<span style="font-size:18px">${CAR_TYPES[camp.car].name}</span>${who()}`, 46) + '<div class=r style="flex:1;min-height:0"><div class=col style="width:540px;gap:5px"><div class=k>Parts &middot; three levels, each at its full price</div>' + parts.map(part).join('') +
        '<div class=k style="margin-top:2px">Weapons &middot; refilled before every race</div>' + chg('gun', 'Gun', '#ff8a5c', ch.gun, sh.gun[2], sh.gun[0], sh.gun[1]) + chg('mine', 'Mines', '#ffd166', ch.mine, CHARGE_MAX, sh.mine, 1) + chg('boost', 'Boost', '#9fd8ff', ch.boost, CHARGE_MAX, sh.boost, 1) + '</div>' +
        '<div class=col style="flex:1;gap:10px">' + extraShop(sh, ch.extras || []) +
        `<div class="p q" style="margin-top:auto;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px">${carStats(camp.car, up)}</div></div></div>` +
        `<div class=r style="justify-content:space-between;align-items:center"><span class=d style="font-size:14px">Equipment sells for half its cost including charges</span>${cBtn('scr:pad', 'Back')}</div>`;
    } else if (s === 'pl') {
      const pl = (k) => { const st = k === p ? 'You are here &middot; ' + divisionName(ps) : (camp.done[k] ? 'Completed' : k <= camp.open ? 'Open' : 'Closed: finish ' + PLANETS[k - 1].name) + (k <= camp.open ? ' &middot; click to fly' : ''), size = 110 + k * 8;
        return `<div class="col${k <= camp.open && k !== p ? ' act" data-a="fly:' + k : ''}" style="flex:1;align-items:center;gap:20px">${planetIcon(k, size, k === p, k > camp.open)}<div class=h style="font-size:30px">${PLANETS[k].name}</div><div class="${k === p ? 'c' : 'd'}" style="font-size:15px;text-align:center">${st}</div></div>`; };
      h = cTop('Planets', `<span class=m>${money(camp.money)}</span>`) + `<div class=r style="align-items:flex-end;padding:18px 0 4px;border-bottom:2px dashed #2c3340">${PLANETS.map((x, k) => pl(k)).join('')}</div><div class=r style="flex:1;min-height:0">` +
        `<div class="p col" style="flex:1;gap:8px"><div class=h style="font-size:40px">${PLANETS[p].name}</div><div class=d>${stageOf(p, ps).note}</div><div class=r style="gap:36px"><div><div class=k>Division B</div><div>${CAMP_RACES} races &middot; ${CAMP_PTS[p][0]} pts</div></div><div><div class=k>Division A</div><div>${CAMP_RACES} races &middot; ${CAMP_PTS[p][1]} pts</div></div><div><div class=k>Each race</div><div>${CAMP_LAPS} laps &middot; 6 cars</div></div></div>` +
        '<div class=d style="font-size:14px;margin-top:auto">A planet opens when the one before it is finished. Flying is free. Leaving resets your current division points. Finishing the last planet ends the campaign.</div></div>' +
        `<div class="p r" style="width:380px;gap:14px;align-items:center;border-color:#ff8a5c">${cFace(BOSSES[p], 88)}<div class=col style="gap:4px"><div class=k style="color:#ff8a5c">Planet boss</div><div class=h style="font-size:26px">${DRIVERS[BOSSES[p]].name}</div>${campTh[bossCar] ? `<img src="${campTh[bossCar]}" alt="${CAR_TYPES[bossCar].name}" style="width:190px;height:89px;object-fit:cover;border-radius:9px;display:block">` : ''}<div class=d style="font-size:14px">${CAR_TYPES[bossCar].name}</div></div></div></div><div class=r style="justify-content:flex-end">${cBtn('scr:pad', 'Back')}</div>`;
    }
  }
  const tp = $('tp'); if (tp.parentNode !== $('tph')) $('tph').appendChild(tp); // reuse circuit maps
  $('cg').innerHTML = h;
  if (caret) { const field = $('mpn'); if (field && !field.disabled) { field.focus(); field.setSelectionRange(caret[0], caret[1]); } }
  if (optTab === 'tracks' && $('trackCompare')) compareTracks();
  if ($('mapPreview')) minimapPreview($('mapPreview'));
  if (s === 'single' || s === 'pl' || s === 'mpmake' || s === 'mproom' || s === 'mplist') mountPlanets($('cg'));
  if (s === 'single') $('sct').appendChild(tp);
}
// per screen: backdrop dim, car side
const CAMP_DIM = { mp: 0.8, mpme: 0.8, mpmake: 0.8, mplist: 0.8, mproom: 0.35, mpopt: 0.8, main: 0.55, new: 0.8, res: 0.62, pl: 0.94, pause: 0.62, shop: 0.35, pad: 0.22, gar: 0.15, single: 0.15, opt: 0.8 }, CAMP_OFF = { gar: -0.2, pad: 0.02, shop: 0.3, single: 0.02 };
let optTab = 'game', optLevel = localLevel(+kept('scrapLevel', DEFAULT_LEVEL)); // single race difficulty 0..2
const campDim = () => { $('cb').style.opacity = camSee() >= 0 ? 0.12 : CAMP_DIM[campScr]; };
function campShow(scr) {
  campScr = scr; mainSee = keyNote = ''; keyWait = null; body.className = 'k'; campDim(); orbOff = CAMP_OFF[scr] === undefined ? 0.2 : CAMP_OFF[scr];
  if (scr === 'pad' || scr === 'pl' || scr === 'gar' || scr === 'single') campThumbsSoon(scr);
  const stage = $('cg');
  stage.dataset.screen = scr;
  campDraw();
  // Animate on entry only.
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const parts = scr === 'main' ? stage.querySelectorAll('.menuList > .h, .menuList > button, .p') : stage.children;
  Array.from(parts).forEach((el, i) => {
    if (el.classList.contains('standings')) return;
    const side = scr === 'main' ? (el.classList.contains('p') ? 1 : -1) : i % 2 ? 1 : -1;
    el.animate([{ translate: (side * 72) + 'px', opacity: 0 }, { translate: '0px', opacity: 1 }],
      { duration: 360, delay: i * 36, easing: 'cubic-bezier(.16,.88,.25,1)', fill: 'backwards' });
  });
}
async function campAct(a) {
  if (campScr === 'flight' || campScr === 'ending' || campScr === 'trailer') return;
  const [k, v, w] = a.split(':');
  if (k.startsWith('mp')) return mpAct(k, v, w);
  if (k === 'scr') { if (v === 'gar') { campSee = campCars().includes(camp.car) ? camp.car : 0; await campView(campSee); campThumbs(); } if (v === 'shop') campMsg = ''; if (v === 'new') { campDr = optDriver; campLv = DEFAULT_LEVEL; } campShow(v); return; }
  if (k === 'credits') { mainSee = mainSee === k || (mainSee === 'install' && v !== 'back') ? '' : k; keyWait = null; keyNote = ''; campDraw(); return; }
  if (k === 'install') return installAct(v);
  if (k === 'reload') { location.replace(location.pathname + (QS.has('app') ? '?app&fresh' : '?fresh')); return; }
  if (k === 'opt') { optFrom = campScr === 'single' || campScr === 'main' ? campScr : 'pause'; campShow('opt'); return; }
  if (k === 'camv') { optCam = +v; keep('scrapCam', optCam); campDraw(); return; }
  if (k === 'minimap') { mapPrefs[v] = +w; keep('scrapMap.' + v, w); mapPosition(); hudMapTr = null; campDraw(); return; }
  if (k === 'foes') { optFoes = v === '1'; keep('scrapFoes', v); campDraw(); return; }
  if (k === 'resetCam') { for (const f in camFields) if (camFields[f][1] === optCam) camSet[f] = CAM_DEFAULT[f]; keep('scrapCamSet', JSON.stringify(camSet)); campDraw(); return; }
  if (k === 'optback') { const single = campScr !== 'mpopt' && optFrom === 'single' && track !== tracks.get(tkey(raceSeed)); if (single) await raceNew(raceSeed, true); campShow(campScr !== 'mpopt' ? optFrom : mpBack === 'mproom' && !mpRoom ? 'mp' : mpBack); if (campScr === 'single') setShow(); return; }
  if (k === 'resetTracks') {
    for (const key of Object.keys(trackFields)) {
      trackOffsets[key] = TRACK_MENU[key];
      try { localStorage.removeItem('scrapTrack_' + key); } catch {}
    }
    campDraw(); return;
  }
  if (k === 'resetBots') {
    for (const key of Object.keys(botFields)) botOffsets[key] = 0;
    keep('scrapBotOffsets', JSON.stringify(botOffsets));
    campDraw(); return;
  }
  if (k === 'fps') { gfxNotice = ''; fpsPick = +v === fpsCap && gfxPick.lv === gfxActive.lv ? null : +v; fpsPickOwn = true; campDraw(); return; }
  if (k === 'gfx') {
    gfxNotice = '';
    if (v === 'lv') { gfxPick = gfxPreset(+w); fpsPick = +w === gfxActive.lv ? null : gfxFps(+w); fpsPickOwn = false; }
    else gfxPick[v] = +w;
    campDraw(); return;
  }
  if (k === 'apply') {
    if (gfxBusy || !optChanged()) return;
    if (!gfxChanged()) { fpsApply(); campDraw(); return; }
    if (!gfxReload()) {
      const pick = { ...gfxPick };
      gfxBusy = true; gfxNotice = ''; campDraw();
      try {
        await sceneGraphics(pick);
        gfxSave(pick); fpsApply();
      } catch (err) {
        console.warn('Graphics settings', err);
        gfxNotice = 'Could not apply settings. Try again.';
      } finally {
        gfxBusy = false;
        if ($('cg').querySelector('.gfx')) campDraw();
      }
      return;
    }
    fpsApply(); gfxSave(gfxPick);
    const url = new URL(location.href);
    for (const key of ['lv','up','fsr','ash','ribs','caps','teeth','rime']) url.searchParams.delete(key);
    if (url.href === location.href) location.reload(); else location.replace(url.href);
    return;
  }
  if (k === 'keys') { keysAct(v, w, ...a.split(':').slice(3)); return; }
  if (k === 'otab') { optTab = v; keyWait = null; keyNote = ''; campDim(); campDraw(); return; }
  if (k === 'snd') { if (optSound !== (v === '1')) $('os').onclick(); return; }
  if (k === 'sd') { $(+v < 0 ? 'd0' : 'd1').onclick(); campDraw(); return; }
  if (k === 'sc') { const L = raceCars(optPlanet); carFrom = (singleFrom(L) + +v + L.length) % L.length; campDraw(); return; }
  if (k === 'splp') { if (+v === optPlanet) return; optPlanet = +v; carFrom = -1; keep('scrapPlanet', optPlanet); carFit(); await raceNew(raceSeed, true); campThumbs(); campDraw(); setShow(); return; }
  if (k === 'scar') { if (+v === optCar || !raceCars(optPlanet).includes(+v)) return; optCar = +v; keep('scrapCar', optCar); await raceNew(raceSeed, true); campDraw(); return; }
  if (k === 'slv') { optLevel = localLevel(+v); keep('scrapLevel', optLevel); campDraw(); return; }
  if (k === 'sp') { $('cp').children[+v].onclick(); campDraw(); return; }
  if (k === 'sl') { optLaps = +v; keep('scrapLaps', optLaps); campDraw(); return; }
  if (k === 'sb') { optBots = +v; keep('scrapBots', optBots); await raceNew(raceSeed, true); campDraw(); return; }
  if (k === 'snew') { await $('on').onclick(); return; }
  if (k === 'sgo') { held = false; await raceStart(); return; }
  if (k === 'squit') { held = false; await raceNew(raceSeed, true); paused = false; campShow('single'); setShow(); return; }
  if (k === 'single') { campOn = false; carFrom = -1; orbOff = 0.2; optPlanet = min(PLANETS.length - 1, max(0, +kept('scrapPlanet', 0) | 0)); optCar = localCar(+kept('scrapCar', 0)); optPaint = min(7, max(0, +kept('scrapPaint', 0) | 0)); optDriver = +kept('scrapDriver', 0) | 0; if (!PILOTS.includes(optDriver)) optDriver = PILOTS[0]; carFit(); held = false; await raceNew(optSeed, true); campShow('single'); setShow(); return; }
  if (k === 'lv') campLv = localLevel(+v);
  else if (k === 'dr') { do campDr = (campDr + +v + DRIVERS.length) % DRIVERS.length; while (!PILOTS.includes(campDr)); }
  else if (k === 'drv') campDr = +v;
  else if (k === 'begin') { camp = { v: 1, level: campLv, driver: campDr, car: -1, paint: optPaint, money: CAMP_START, points: 0, planet: 0, ps: PLANETS.map(() => 0), track: 0, open: 0, done: PLANETS.map(() => 0), up: { e: 0, a: 0, w: 0, t: 0 }, ch: { gun: 0, mine: 0, boost: 0 }, salt: (Math.random() * 2 ** 31) | 0 }; campSave(); replayClean(camp.salt); campOn = true; held = false; campMsg = ''; campSee = 0; await campView(0); campThumbs(); campShow('gar'); return; }
  else if (k === 'cont') { campOn = true; held = false; campMsg = ''; replayOpen().catch(() => 0); return campReturn(); }
  else if (k === 'exit') { campOn = false; campShow('main'); return; }
  else if (k === 'see' || k === 'pick') { const L = campCars(); if (k === 'pick' && !L.includes(+v)) return; campSee = k === 'pick' ? +v : L[(L.indexOf(campSee) + +v + L.length) % L.length]; await campView(campSee); }
  else if (k === 'paint') { camp.paint = +v; optPaint = +v; if (race) race.paint[0] = +v; campSave(); }
  else if (k === 'buy') { if (!takeCar(campSee)) return; uiSound('car'); }
  else if (k === 'up') { const l = camp.up[v], c = PART_COST[v][l + 1]; if (l > 1 || camp.money < c) return; camp.money -= c; camp.up[v] = l + 1; campSave(); }
  else if (k === 'shelf') advancedShop = v === '1';
  else if (k === 'equip' || k === 'charge' || k === 'sell') extraTrade(k, Object.hasOwn(EXTRA_MODULES,v) ? v : +v);
  else if (k === 'ch') { const sh = shopOf(camp.car), of = v === 'gun' ? sh.gun[2] : CHARGE_MAX, step = v === 'gun' ? sh.gun[1] : 1, add = min(step, of - camp.ch[v]), c = (v === 'gun' ? sh.gun[0] : sh[v]) * add; if (add <= 0 || camp.money < c) return; camp.money -= c; camp.ch[v] += add; campSave(); }
  else if (k === 'fly') {
    const from = camp.planet, p = +v;
    if (!PLANETS[p] || p > camp.open || p === from) return;
    camp.planet = p; camp.points = 0; camp.track = 0; campMsg = ''; campSave();
    try { await campaignFlight(from, p); } catch (e) { console.warn('Flight animation unavailable', e); }
    try { await campView(camp.car); campThumbs(); } finally { campShow('pl'); }
    return;
  }
  else if (k === 'go') { if (camp.car < 0) return; campMsg = ''; optPlanet = camp.planet; raceSeed = campCircuitSeed(); await raceStart(); return; }
  else if (k === 'resume') { raceOn(); return; }
  else if (k === 'giveup') { held = false; musicStop(); campFinish(true); return campReturn(); }
  else if (k === 'after') { musicStop(); return campReturn(); }
  else if (k === 'ending') return campReturn(true);
  else return;
  campDraw();
}
$('cg').addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b && !b.disabled && b.dataset.a) campAct(b.dataset.a); });
$('cg').addEventListener('input', (e) => {
  const slider = e.target.dataset.mapSlider;
  if (Object.hasOwn(mapSliders, slider)) {
    mapPrefs[slider] = e.target.valueAsNumber;
    keep('scrapMap.' + slider, mapPrefs[slider]);
    e.target.setAttribute('aria-valuetext', mapPrefs[slider] + '%');
    e.target.closest('label').querySelector('output').value = mapPrefs[slider] + '%';
    mapAppearance();
    if (slider === 'size') minimapPreview($('mapPreview'));
    return;
  }
  const setting = e.target.dataset.gfx;
  if (setting) {
    gfxPick[setting] = e.target.valueAsNumber;
    e.target.setAttribute('aria-valuetext', gfxValue(setting) + '%');
    e.target.closest('.gfxRow').querySelector('output').value = gfxValue(setting) + '%';
    const panel = e.target.closest('.gfx');
    if (setting === 'scale') panel.querySelector('[data-a="gfx:scale:0"]').classList.remove('on');
    panel.querySelector('[data-a="apply"]').disabled = gfxBusy || !optChanged();
    return;
  }
  const view = e.target.dataset.cam;
  if (Object.hasOwn(camFields, view)) {
    camSet[view] = e.target.valueAsNumber;
    keep('scrapCamSet', JSON.stringify(camSet));
    e.target.closest('label').querySelector('output').innerHTML = camValue(view);
    return;
  }
  const field = e.target.dataset.track;
  if (Object.hasOwn(trackFields, field)) {
    trackOffsets[field] = e.target.valueAsNumber;
    keep('scrapTrack_' + field, trackOffsets[field]);
    e.target.setAttribute('aria-valuetext', trackValue(field));
    e.target.closest('label').querySelector('output').value = trackValue(field);
    compareTracks();
    return;
  }
  const k = e.target.dataset.bot;
  if (!k || !Object.hasOwn(botFields, k)) return;
  botOffsets[k] = e.target.valueAsNumber;
  e.target.closest('label').querySelector('output').value = botPercent(botOffsets[k]);
  keep('scrapBotOffsets', JSON.stringify(botOffsets));
});
$('cg').addEventListener('input', (e) => {
  const k = e.target.dataset.v; if (!k) return;
  optVol[k] = e.target.value / 100; keep('scrapVol', JSON.stringify(optVol)); audioStart(); volSet();
});
