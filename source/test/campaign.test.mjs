import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as sim from '../../server/sim.mjs';

const source = readFileSync(new URL('../src/campaign.js', import.meta.url), 'utf8');
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const cache = main.slice(main.indexOf('const tracks ='),main.indexOf('// swap a car'));
const last = sim.PLANETS.length - 1, mustang = sim.CAR_TYPES.findIndex(c => c.id === 'mustang');
const devil = sim.CAR_TYPES.findIndex(c => c.id === 'devildriver');
const save = { v: 1, up: {}, car: 0, money: 100000, driver: 0, planet: last, track: 7, points: 2000,
  ps: sim.PLANETS.map(() => 1), done: sim.PLANETS.map((_, i) => +(i < last)) };
const store = new Map(), els = {};
const shows = [];
function load(data, trackMake = sim.trackMake) {
  store.set('scrapCamp', JSON.stringify(data));
  return runInNewContext(source + '\n' + cache + '\n({ campForm, campCircuitSeed, trackOf, ending: campEnding, camp, applyLocalBotTuning, campFinish, campCars, raceCars, localCar, campRace, singleRivals, shopOf, CHARGE_MAX, takeCar, extraTrade, shelf: advanced => { advancedShop = advanced; return extraShop(shopOf(camp.car), camp.ch.extras || []); }, buy: t => { campSee = t; return campAct("buy"); }, note: () => campRes.note, act: campAct, car: () => optCar, html: () => $("cg").innerHTML, single: () => { campScr = "single"; campDraw(); } })', {
    replayTake() {}, replayRest() {}, replayOffer() {}, replayOpen: async () => 0, replayLoad: async () => new Map(), replayShow: (clips, who) => who, endingOn: false, endingRun: async (show) => { shows.push(await show); }, voiceNew() {}, musicStop() {}, raceNew: async () => 0, document: { createElement: () => ({ getContext: () => null }) }, track: null, icon: name => name, getComputedStyle: () => ({}),
    ...sim, trackMake, PAINTS: Array(8), optDriver: 0, innerWidth: 1280, innerHeight: 720, addEventListener() {},
    facePosition: () => "0 0", optLevel: 1, optCar: 0, optPlanet: data.planet, optLaps: 3, optBots: 5, optPaint: 0, raceSeed: 1,
    $: id => id === 'mapPreview' ? null : els[id] ??= { addEventListener() {}, appendChild() {}, querySelectorAll() { return []; }, style: { setProperty() {} } },
    kept: (k, d) => store.get(k) ?? d, keep: (k, v) => store.set(k, v),
    race: { place: [0, 1, 2], desc: [{}, {}, {}] }
  });
}
// Mustang in network races only: no reward, garage place, old save or flag gives it.
store.set('scrapMustang', '1');
assert.equal(load({ ...save, car: mustang }).camp, null);
// Single: the list's arrows only scroll it.
{
  const g = load(save), shown = () => [...g.html().matchAll(/data-a="scar:(\d+)"/g)].map((m) => +m[1]).join(), chosen = g.car();
  g.single(); const first = shown(), all = new Set(first.split(','));
  assert.deepEqual([...g.html().matchAll(/data-globe="(\d+)"/g)].map(m => +m[1]), sim.PLANETS.map((_, i) => i));
  for (let i = 0; i < g.raceCars(last).length; i++) { await g.act('sc:1'); shown().split(',').forEach((t) => all.add(t)); }
  assert.equal(g.car(), chosen); assert.equal(shown(), first); assert.equal(all.size, g.raceCars(last).length);
  await g.act('sc:-1'); assert.notEqual(shown(), first); assert.equal(g.car(), chosen);
  console.log('PASS Car arrows in Single scroll the list and choose nothing');
}
// The ceremony: once after the last race, again after a reload until seen, then by the button.
{
  const saved = () => JSON.parse(store.get('scrapCamp')), g = load({ ...save, garage: {} });
  g.campFinish(false); assert.equal(saved().ending, 1);
  const h = load(saved()); await h.ending(); assert.equal(shows.length, 1); assert.equal(saved().ending, 2); assert.deepEqual({ ...shows[0] }, { driver: 0, paint: undefined, car: 0 });
  await h.ending(); assert.equal(shows.length, 1); await h.ending(true); assert.equal(shows.length, 2);
  h.camp.planet = last; h.camp.track = 7; h.camp.points = 2000; h.campFinish(false); assert.equal(saved().ending, 2);
  const old = load({ ...save, done: save.done.map(() => 1) }); await old.ending(); assert.equal(shows.length, 2); await old.ending(true); assert.equal(shows.length, 3);
  const early = load({ ...save, planet: 0, done: save.done.map(() => 0) }); early.campFinish(false); assert.equal(saved().ending, undefined); await early.ending(true); assert.equal(shows.length, 3);
  console.log('PASS The ceremony plays once after the last race, later only when asked');
}
const game = load({ ...save, garage: { mustang: { up: {}, ch: {} } } });
await game.buy(mustang);
assert.equal(game.camp.car, save.car);
assert(!game.takeCar(mustang));
game.campFinish(false);
assert.equal(game.note(), 'Campaign won!');
assert.equal(game.shopOf(mustang), undefined);
assert.equal(game.localCar(mustang), 0);
assert.equal(game.localCar(devil), devil);
for (const level of [0, 1, 2]) for (const place of [0, 1, 2, 3, 4, 5]) {
  const r = { level, n: 2, bot: [0, 1], kTorque: [1, 0] }, base = sim.DIFFICULTY[level], own = { 1: [[0.525, 0.8], [0.525, 0.7625]], 2: [[1, 1], [1, 0.925], [1, 0.85]] }[level]?.[place] ?? [base.behind, base.corner];
  game.applyLocalBotTuning(r, place);
  assert.deepEqual({ ...r.botRules }, { ...base, behind: own[0], corner: own[1] });
  assert.deepEqual(r.kTorque, [1, base.baseTorque]);
}
for (const corner of [-20, 0, 20]) {
  store.set('scrapBotOffsets', JSON.stringify({ corner }));
  const single = load(save);
  for (const level of [0,1,2]) for (let planet=0; planet<=last; planet++) {
    const r = { level, track: { planet }, n: 2, bot: [0,1], kTorque: [1,0] };
    single.applyLocalBotTuning(r, -1);
    const base = sim.DIFFICULTY[level];
    const pace = level === 2 ? [1.05,1.05,1.05,1.05,.95,.8][planet] : base.corner;
    assert.deepEqual({ ...r.botRules }, { ...base, corner: pace + corner/100 });
    assert.deepEqual(r.kTorque, [1, base.baseTorque]);
  }
}
store.delete('scrapBotOffsets');
assert.equal(sim.DIFFICULTY[2].corner, .85);
console.log("PASS Veteran and Warrior rivals chase harder on the first places of the campaign only");
for (let p = 0; p <= last; p++) {
  game.camp.planet = p;
  const ordered = sim.CAR_TYPES.map((_, t) => t).filter(t => t !== mustang && sim.carOn(t, p))
    .sort((a, b) => sim.CAR_TYPES[a].from - sim.CAR_TYPES[b].from || game.shopOf(a).cost - game.shopOf(b).cost);
  assert.deepEqual([...game.raceCars(p)], ordered);
  assert.deepEqual([...game.campCars()], ordered);
  assert.equal(sim.fitPlanetCar(mustang, p), mustang); // network rooms on any planet
  if (p < last) assert.equal(sim.fitPlanetCar(devil, p), ordered.at(-1));
}
console.log('PASS Mustang stays out of the campaign and single races');

for (const [id, level, life, torque] of [['monstertruck', 1, 120, 2325], ['devildriver', 2, 150, 1050], ['guseniza', 0, 90, 1400]]) {
  const type = sim.CAR_TYPES.findIndex(c => c.id === id), g = load({ ...save, money: 200000 });
  assert(g.takeCar(type));
  assert.deepEqual({ ...g.camp.up }, { e: level, a: level, w: level, t: level });
  assert.equal(g.camp.money, 200000 - g.shopOf(type).cost);
  const d = g.campRace().desc[0];
  assert.deepEqual([d.life, d.maxTorque], [life, torque]);
}
console.log('PASS Cars are sold with their rrr3d upgrade level');

const havex = sim.CAR_TYPES.findIndex(c => c.id === 'podushka');
{
  const type = sim.CAR_TYPES.findIndex(c => c.id === 'xCar');
  const g = load({ ...save, planet: 3, money: 135000 });
  assert(!g.takeCar(type));
  g.camp.planet = 4;
  assert(g.takeCar(type));
  assert.equal(g.camp.money, 0);
  assert.equal(g.campRace().desc[0].life, 85);
  assert.equal(g.shopOf(type).free, 2);
  assert(!g.takeCar(havex));
  assert(g.takeCar(0));
  assert(g.takeCar(type));
}
{
  const first = { e: 2, a: 1, w: 1, t: 2 }, charges = { gun: 12, mine: 4, boost: 2, extras: [{ id: 1, n: 3 }] };
  const g = load({ ...save, up: first, ch: charges, money: 135000 });
  assert(g.takeCar(havex));
  assert.equal(g.camp.money, 0);
  assert(!g.takeCar(havex));
  assert(!g.takeCar(devil));
  g.camp.up.e = 2;
  g.camp.ch.boost = 6;
  assert(g.takeCar(0));
  assert.deepEqual(JSON.parse(JSON.stringify(g.camp.up)), first);
  assert.deepEqual(JSON.parse(JSON.stringify(g.camp.ch)), charges);
  const resumed = load(JSON.parse(store.get('scrapCamp')));
  resumed.camp.planet = 0;
  assert(resumed.campCars().includes(havex));
  assert(resumed.takeCar(havex));
  assert.equal(resumed.camp.money, 0);
  assert.equal(resumed.camp.up.e, 2);
  assert.equal(resumed.camp.ch.boost, 6);
  assert.equal(resumed.camp.ch.extras, undefined);
  assert(resumed.takeCar(0));
  assert.equal(resumed.camp.ch.extras[0].n, 3);
  const fresh = load({ ...save, car: -1, money: 20000, planet: 0 });
  assert(!fresh.takeCar(havex));
  assert(fresh.takeCar(0));
  assert.equal(fresh.camp.money, 2000);
}
console.log('PASS Garage ownership, upgrades, extras, planet changes, reload and fresh campaigns');
{
  const player = { ...save, car:devil, open:1, money:500000, paint:0, salt:123,
    up:{e:0,a:0,w:0,t:0}, ch:{gun:1,mine:1,boost:1} };
  const g = load(player), trade = g.extraTrade, c = g.camp;
  trade('equip','reflector');
  assert.equal(c.ch.module,undefined);
  c.open = 2; trade('equip','reflector');
  assert.equal(c.ch.module,'reflector');
  trade('charge','reflector'); trade('sell','droid');
  assert.equal(c.money,470000);
  trade('sell','reflector');
  c.open = 3;
  for (const id of [8,9,'droid']) trade('equip',id);
  assert.equal(c.money,485000);
  c.open = 4;
  trade('equip','droid'); trade('equip','reflector');
  for (const id of [8,9]) {
    trade('equip',id); trade('equip',id);
    for (let j=0;j<7;j++) trade('charge',id);
  }
  trade('equip',0);
  assert.equal(c.money,485000-35000-14*18000);
  assert.match(g.shelf(false),/0 of 3 slots free/);
  const advanced = g.shelf(true);
  for (const id of [8,9,'droid']) assert(advanced.includes('sell:'+id));
  assert.equal(g.campRace().desc[0].module,'droid');
  assert(g.takeCar(0));
  assert.equal(g.campRace().desc[0].module,undefined);
  const resumed = load(JSON.parse(store.get('scrapCamp')));
  assert(resumed.takeCar(devil));
  const desc = resumed.campRace().desc[0];
  assert.equal(desc.module,'droid');
  assert.equal(desc.extras.map(m=>m.id+'x'+m.n).join(),'8x7,9x7');
  const cash = resumed.camp.money;
  for (const id of ['droid',8,9]) resumed.extraTrade('sell',id);
  assert.equal(resumed.camp.money,cash+17500+14*9000);
  assert.match(resumed.shelf(true),/3 of 3 slots free/);
  for (const [car,type] of sim.CAR_TYPES.entries()) {
    if (car === mustang) continue;
    const game = load({...player,car,open:5});
    game.extraTrade('equip',8); game.extraTrade('equip',9);
    assert.equal(game.camp.ch.extras?.length || 0,[3,4,6,7,9].includes(car)?2:0,type.name);
    game.extraTrade('equip','reflector');
    assert.equal(!!game.camp.ch.module, type.slots > (game.camp.ch.extras?.length || 0), type.name);
  }
}
console.log('PASS Advanced workshop unlocks, compatibility, capacity, purchases, charges, sales and persistence');
for (const division of [0, 1]) {
  const g = load({ ...save, car: havex, paint: 0, up: { e: 0, a: 0 }, ch: { gun: 1, mine: 1, boost: 1 } });
  g.camp.ps[last] = division;
  const rivals = g.campRace().desc.slice(1);
  assert.equal(rivals[0].type, devil);
  assert.equal(rivals.filter(d => d.type === devil).length, 4);
  assert.equal(rivals.filter(d => d.type === havex).length, 1);
  for (const d of rivals) {
    const shop = g.shopOf(d.type);
    assert.equal(d.maxTorque, shop.engine.at(-1));
    assert.equal(d.life, shop.armor.at(-1));
    assert.equal(d.gun.n, shop.gun[2]);
    assert.equal(d.mines, g.CHARGE_MAX);
    assert.equal(d.nitro, g.CHARGE_MAX);
  }
}
console.log('PASS Infernox campaign grid and full upgrades in both divisions');

for (let p = 0; p <= last; p++) {
  const g = load({ ...save, planet: p, salt: 76251, up: { e: 0, a: 0, w: 0, t: 0 }, ch: { gun: 4, mine: 1, boost: 1 } });
  const pool = sim.PLANET_RIVALS[p];
  const draws = new Set();
  for (let seed = 0; seed < 32; seed++) {
    const count = seed % 8, rivals = g.singleRivals(p, count, 0, 123, seed);
    const types = Array.from(rivals, d => d.type);
    assert.deepEqual(types, sim.rivalCars(p, count, seed));
    assert.equal(types.length, count);
    if (count) assert.equal(types[0], sim.BOSS_CARS[p]);
    assert.equal(new Set(types.slice(0, pool.length)).size, Math.min(pool.length, count));
    if (count === 7) draws.add(types.join());
    for (const d of rivals) {
      assert(pool.includes(d.type) && d.type !== mustang && sim.carOn(d.type, p));
      if (p === last) assert.equal(d.maxTorque, g.shopOf(d.type).engine.at(-1));
    }
  }
  assert(draws.size > 1);
  for (const division of [0, 1]) {
    g.camp.ps[p] = division;
    const grids = new Set(), models = new Set();
    for (let track = 0; track < 8; track++) {
      g.camp.track = track;
      const field = g.campRace().desc.slice(1);
      assert.deepEqual(field, g.campRace().desc.slice(1));
      assert.equal(field[0].type, p === last ? devil : sim.BOSS_CARS[p]);
      grids.add(field.map(d => d.type).join());
      for (const d of field) {
        assert(sim.carOn(d.type, p) && d.type !== mustang);
        assert(d.gun.n <= g.shopOf(d.type).gun[2] && d.life > 0 && d.maxTorque > 0);
        models.add(sim.CAR_TYPES[d.type].id);
      }
    }
    assert(grids.size > 1 && models.has(['manticora','manticora','manticora','monstertruck','xCar','devildriver'][p]));
  }
}
console.log('PASS Rival draws across all planets, field sizes and campaign divisions');

// These seeds include layouts with no safe pad on Drakonix and no reverse pad on NeoMojara.
const featured = [sim.IT_SLOW, sim.IT_PAD, sim.IT_MINE, sim.IT_BACK, sim.IT_SLOW];
const count = (tr, kind) => tr.items.filter((k, i) => i % sim.ITEM_N === sim.IT_K && k === kind).length;
for (const seed of [20261207, 19839, 977]) for (let p = 0; p <= last; p++) {
  const b = sim.trackMake(seed, p, 0), a = sim.trackMake(seed, p, 1);
  assert.equal(sim.trackMake(seed, p).hash, a.hash);
  assert.notEqual(sim.stageOf(p, 0).note, sim.stageOf(p).note);
  if (p < last) {
    assert.equal(count(b, featured[p]), 0);
    assert(count(a, featured[p]) > 0);
    if (p === 1) assert(count(b, sim.IT_SLOW) > 0);
    if (p >= 2) assert(count(b, sim.IT_OIL) > 0);
    if (p >= 3) assert(count(b, sim.IT_MINE) > 0);
  } else {
    const gaps = tr => tr.jumps.filter(([kind]) => kind === 3);
    assert.equal(gaps(b).length, 1);
    assert.equal(gaps(a).length, 2);
    for (const tr of [b, a]) {
      assert(count(tr, sim.IT_BACK) > 0 && count(tr, sim.IT_OIL) > 0);
      assert.equal(tr.gap.filter(g => g === 7).length, gaps(tr).length * tr.hole);
      const start = tr.jumps[0][1], run = sim.stageOf(p).gapRun;
      for (const [, at] of gaps(tr)) assert.equal(tr.back[at], (start - run + tr.n) % tr.n);
    }
  }
}
console.log('PASS Campaign track features by division and full rules outside campaign');

for (const profile of [sim.TRACK_DEFAULT, {len: -5, wid: 7}]) {
  store.set('scrapTrack_len', profile.len); store.set('scrapTrack_wid', profile.wid);
  for (let planet = 0; planet <= last; planet++) {
    const g = load({...save, planet, salt: 977}), forms = [], families = [];
    for (let division = 0; division < 2; division++) for (let j = 0; j < 8; j++) {
      g.camp.ps[planet] = division;
      g.camp.track = j;
      const seed = g.campCircuitSeed(), preview = g.trackOf(seed, division), form = g.campForm();
      assert.equal(preview.form, form, [profile.len, planet, division, j, seed, form].join());
      assert.equal(preview, g.trackOf(g.campCircuitSeed(), division), 'preview and race use the same circuit');
      forms.push(preview.form); families.push(preview.form % 4);
      if (j === 0 || j === 4) {
        const resumed = load(g.camp);
        assert.equal(resumed.campCircuitSeed(), seed);
        assert.equal(resumed.trackOf(seed, division).hash, preview.hash);
        assert.equal(sim.trackMake(seed, planet, division, profile).hash, preview.hash);
      }
    }
    for (let j = 0; j < forms.length; j += 4) {
      assert.equal(new Set(families.slice(j, j + 4)).size, 4);
      if (j) assert.notEqual(families[j - 1], families[j]);
      if (j >= 8) assert.equal(new Set(forms.slice(j - 8, j + 4)).size, 12);
    }
  }
}
store.delete('scrapTrack_len'); store.delete('scrapTrack_wid');
// The preferred plan can fail on a short track. Keep trying for an exact
// match, then keep the right family even if another scheme was built.
for (const exact of [true, false]) {
  let attempts = 0;
  const g = load(save, seed => {
    const form = sim.shapeIndex(seed);
    attempts++;
    return {form: (form + (attempts === 1 ? 1 : exact && attempts === 3 ? 0 : 4)) % 12};
  });
  const seed = g.campCircuitSeed();
  assert.equal(g.trackOf(seed).form, (g.campForm() + (exact ? 0 : 4)) % 12);
  assert.equal(attempts, exact ? 3 : 6);
}
console.log('PASS campaign visits four families per block and cycles twelve layouts across divisions and reloads');

// Single race: use the real picker, cache and selection marks with a canvas
// that records the track it was asked to draw.
function picker(saved, query, planet, profile) {
  const box = {children: [], appendChild(c) { this.children.push(c); }};
  const noop = () => {}, other = {children: [], classList: {toggle: noop}};
  const seed = query ?? saved.get('scrapSeed'), built = [];
  const ctx = {
    ...sim, optPlanet: planet, trackOffsets: profile, optSeed: seed, raceSeed: seed, campScr: 'single',
    QS: {has: k => k === 'seed' && query !== undefined}, kept: (k, d) => saved.get(k) ?? d, keep: (k, v) => saved.set(k, v),
    trackMake(...args) { built.push(args[0]); return sim.trackMake(...args); },
    body: {classList: {contains: s => s === 'k'}}, $: id => id === 'tp' ? box : other,
    document: {querySelectorAll: () => [], createElement: () => {
      const c = {style: {}, dataset: {}, classList: {toggle: (_, on) => { c.selected = on; }}};
      c.getContext = () => ({c, translate: noop, scale: noop, setTransform: noop, fillText: noop});
      return c;
    }},
    devicePixelRatio: 1, mapFit: noop, mapRoad: (g, tr) => { g.c.track = tr; },
    faceAt: noop, optDriver: 0, optCar: 0, optLaps: 3, optBots: 0, optSound: true, LV: 0, raceCars: () => [],
    setTimeout: fn => setImmediate(fn)
  };
  const code = cache + main.slice(main.indexOf('const optMark ='), main.indexOf("$('go').onclick ="));
  const api = runInNewContext(code + '\ntrackOf(optSeed); async function raceNew(seed) { raceSeed = trackOf(seed).seed; }\n({setShow, trackOf})', ctx);
  return {...api, ctx, built, maps: box.children};
}
{
  const saved = new Map([['scrapSet', 12], ['scrapSeed', 34]]);
  const p = picker(saved, 0, 0, sim.TRACK_DEFAULT);
  const pending = p.setShow();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(p.maps[0].selected && p.maps[0].track.seed === 0, 'URL seed is marked before the other tracks are ready');
  assert.ok(p.maps.slice(1).every(c => c.disabled && !c.selected));
  await p.maps[2].onclick();
  assert.equal(p.ctx.raceSeed, 0);
  p.ctx.body.classList.contains = () => false;
  await pending;
  assert.deepEqual(p.built, [0], 'no more candidates after the race starts');
  assert.equal(saved.get('scrapSeed'), 34);
}
{
  // A saved choice no longer in the regenerated set still opens first.
  const saved = new Map([['scrapSet', 34], ['scrapSeed', 977]]);
  const p = picker(saved, undefined, 0, sim.TRACK_DEFAULT);
  await p.setShow();
  assert.ok(p.maps[0].selected && p.maps[0].track.seed === 977);
  assert.equal(new Set(p.maps.map(c => c.track.form % 4)).size, 4);
}
{
  // First a fallback into the base family, then two different families
  // with identical geometry. A seed-only or base-only check misses one.
  const p = picker(new Map(), 977, last, sim.TRACK_DEFAULT);
  const make = p.ctx.trackMake, first = p.trackOf(977);
  let second;
  p.ctx.trackMake = (...args) => {
    const tr = make(...args);
    if (p.built.length === 2) return {...tr, form: first.form};
    if (p.built.length === 3) second = tr;
    if (p.built.length === 4) return {...second, seed: tr.seed, form: tr.form};
    return tr;
  };
  await p.setShow();
  assert.equal(new Set(p.maps.map(c => c.track.form % 4)).size, 4);
  assert.equal(new Set(p.maps.map(c => c.track.quad)).size, 4);
}
for (const [planet, profile] of [[0, sim.TRACK_DEFAULT], [last, {len: -5, wid: 7}]]) {
  const saved = new Map([['scrapSeed', 977]]), p = picker(saved, undefined, planet, profile);
  await p.setShow();
  const seeds = p.maps.map(c => +c.dataset.seed);
  assert.equal(seeds[0], 977);
  assert.equal(new Set(p.maps.map(c => c.track.form % 4)).size, 4);
  const builds = p.built.length;
  assert.ok(builds <= 13);
  for (const c of p.maps) {
    assert.equal(p.trackOf(+c.dataset.seed), c.track);
    await c.onclick();
    assert.equal(p.ctx.raceSeed, c.track.seed);
    assert.deepEqual(p.maps.filter(m => m.selected), [c]);
  }
  await p.setShow();
  assert.equal(p.built.length, builds, 'reuse the four circuits when returning to the picker');
  const restored = picker(saved, undefined, planet, profile);
  await restored.setShow();
  assert.deepEqual(restored.maps.map(c => +c.dataset.seed), seeds);
  assert.ok(restored.maps[3].selected);
}
console.log('PASS Single: four distinct families, first selection, cancellation, cache and saved choice');
