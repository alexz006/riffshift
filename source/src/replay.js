// Campaign replays: recording, storage, playback, and the finale that shows them.
const REPLAY_FORMAT = 2, REPLAY_EVERY = 3, REPLAY_SPAN = 18 * SIM_HZ, REPLAY_TAIL = 2 * SIM_HZ, REPLAY_EDGE = 1.5 * SIM_HZ; // steps between frames, before the finish, after it, steps a moment needs before itself
// Stored fields: name, first index, count. Saved with the clip, so a later layout can still read it.
const REPLAY_CAR = [['pose', C_PX, 7], ['vel', C_VX, 3], ['steer', C_STEER, 1], ['gear', C_GEAR, 1], ['rpm', C_RPM, 1], ['flags', C_FLAGS, 1], ['tile', C_TILE, 1], ['laps', C_LAPS, 1], ['dead', C_DEAD, 1], ['fin', C_FIN, 1], ['hint', C_HINT, 1], ['susp', C_SUSP, 4], ['slip', C_SLIP, 4], ['roll', C_ROLL, 4], ['life', C_LIFE, 1], ['wear', C_WEAR, 4], ['jet', C_JET, 1], ['frost', C_FROST, 1]];
const REPLAY_MINE = [['pos', M_X, 3], ['normal', M_NX, 3], ['time', M_T, 1], ['own', M_OWN, 1], ['kind', M_K, 1], ['dir', M_DX, 2], ['tile', M_H, 1]];
const REPLAY_SHOT = [['pos', S_X, 3], ['vel', S_V, 3], ['time', S_T, 1], ['own', S_OWN, 1], ['tile', S_H, 1], ['left', S_LEFT, 1], ['kind', S_KIND, 1], ['slot', S_SLOT, 1], ['target', S_TARGET, 1], ['hits', S_HITS, 1]];
const replayWidth = (list) => list.reduce((n, f) => n + f[2], 0);
const replayNames = (list) => list.map(([name, , n]) => [name, n]);
function replayPack(list, from, at, out, to) { for (const [, k, n] of list) for (let j = 0; j < n; j++) out[to++] = from[at + k + j]; return to; }
// Live mines or shots of a step: slot number, then the fields.
function replayLive(list, from, size, time) {
  let n = 0; for (let q = 0; q < from.length; q += size) if (from[q + time]) n++;
  const out = new Float32Array(n * (1 + replayWidth(list))); let to = 0;
  for (let q = 0; q < from.length; q += size) if (from[q + time]) { out[to++] = q / size; to = replayPack(list, from, q, out, to); }
  return out;
}
// Points of a moment by kind. All are own, set by the look of recorded races.
const REPLAY_POINTS = { lead: 5, pass: 3, knockout: 4, jump: 1, lost: -4, wrong: -5 }, REPLAY_LAST = 1.25;
let replayRec = null;
// setup: campRace() of the race, null turns recording off.
function replayStart(race, setup) {
  replayRest(); replayRec = null;
  if (!setup) return;
  const slots = (REPLAY_SPAN + REPLAY_TAIL) / REPLAY_EVERY + 3;
  const rec = replayRec = { race, setup, slots, ring: Array.from({ length: slots }, () => ({ tick: -1, cars: new Float32Array(race.n * replayWidth(REPLAY_CAR)), brakes: new Uint8Array(race.n), items: new Uint8Array(race.items.length), mines: null, shots: null })), at: 0, events: [], moments: [], best: null, place: race.n - 1, passed: null, air: 0, wrong: 0 };
  race.onWreck = (owner, victim) => { if (owner === 0 && victim !== 0) replayMoment(rec, 'knockout', victim); };
}
function replayMoment(rec, kind, rival = -1, points = REPLAY_POINTS[kind], tick = rec.race.tick) {
  const last = rec.race.cars[C_LAPS] >= rec.race.laps;
  rec.moments.push({ kind, rival, tick, points: points > 0 && last ? points * REPLAY_LAST : points });
}
// Single mounts keep their numeric value in old clips. A volley carries every
// mount that spent a charge, once per gun even when it fires two projectiles.
function shotMount(r,prev,i){
  const o=i*CAR_N;
  if(!r.desc[i].extras?.length)return 0;
  const fired=[];
  if(r.cars[o+C_GUN]<prev[o+C_GUN])fired.push(0);
  for(let j=0;j<(r.desc[i].extras?.length||0);j++){
    const a=o+C_EXTRA+2*j;
    if(r.cars[a]<prev[a])fired.push(j+1);
  }
  return fired.length>1 ? fired : fired[0]??0;
}
// Local cues only. Keep the simulation and its wire events unchanged.
const EV_HEAP = -1, EV_CRASH = -2, EV_PAD = -3, heapAudio = new WeakMap();
// The simulation reports a pad on every tick of contact, even during nitro.
// Collect all drivers before the commentator filters its own announcements.
function watchPads(r) {
  const cue = r.onCue, pads = r.padAudio = { touching: 0, last: 0 };
  r.onCue = (kind, i) => {
    if (kind === 'pad') pads.touching |= 1 << i;
    cue?.(kind, i);
  };
}
// Append height to local recordings. Older events with just x and y still play.
function soundPosition(r,e,i){
  const p=boomAt(r,e,i);
  if(p.length)p.push(e===EV_SHOT_BOOM ? r.shots[i*SHOT_N+S_X+2] :
    e===EV_MINE_BOOM ? r.mines[i*MINE_N+M_X+2] : r.cars[i*CAR_N+C_PZ]);
  return p;
}
function soundEvents(r, prev, emit, player = 0, step = r.tick) {
  const C = r.cars;
  raceEvents(r, prev, -1, (e, i, v) => {
    if (e === EV_SHOT) v = shotMount(r, prev, i);
    if (e === EV_KNOCK && v >= 1.5) {
      // carsHit writes the same normal speed to both participants.
      const a = i * CAR_N;
      for (let j = 0; j < r.n; j++) {
        const b = j * CAR_N;
        if (j === i || C[b + C_HIT] !== v || Math.hypot(C[a]-C[b], C[a+1]-C[b+1]) > 7) continue;
        // Report the pair once, with the local driver's slot if involved.
        if (j > i) emit(EV_CRASH, j === player ? j : i, v);
        return;
      }
    }
    emit(e, i, v);
  });
  const pads = r.padAudio;
  if (pads) {
    // Recording and live sound share a step. Online, a correction can repeat
    // a simulation tick, so the client supplies its input sequence instead.
    if (pads.step !== step) {
      pads.step = step;
      pads.entered = pads.touching & ~pads.last;
      pads.last = pads.touching;
      pads.touching = 0;
    }
    if (pads.entered) for (let i = 0; i < r.n; i++)
      if (pads.entered & (1 << i)) emit(EV_PAD, i, 0);
  }
  if (!r.heapContacts) return;
  // The recorder and live audio can read the same tick, in either order.
  let state = heapAudio.get(r);
  if (!state) {
    const heaps = [];
    for (let k = 0; k < r.items.length; k++)
      if (r.track.items[k * ITEM_N] === IT_SLOW) heaps.push({k, wear:r.items[k]});
    heapAudio.set(r, state = {heaps, hits:[]});
  }
  if (state.tick !== r.tick) {
    state.tick = r.tick;
    state.hits.length = 0;
    for (const heap of state.heaps) {
      const wear = r.items[heap.k];
      if (wear > heap.wear) state.hits.push([heap.k, wear - heap.wear]);
      heap.wear = wear;
    }
  }
  for (const [k, damage] of state.hits) emit(EV_HEAP, k, damage);
}
// One step of the race, called before the game reads its events.
function replayTick(prev) {
  const rec = replayRec, r = rec.race, C = r.cars; if (r.tick < RACE_COUNT) return;
  const fin = C[C_FIN] >= 0 && prev[C_FIN] < 0, over = C[C_FIN] >= 0 && !fin;
  soundEvents(r, prev, (e, i, v) => rec.events.push([r.tick, e, i, v, ...soundPosition(r, e, i)]));
  const old = r.tick - REPLAY_SPAN - REPLAY_TAIL - REPLAY_EVERY;
  while (rec.events.length && rec.events[0][0] < old) rec.events.shift();
  while (rec.moments.length && rec.moments[0].tick < old) rec.moments.shift();
  if (r.tick % REPLAY_EVERY === 0 || fin) {
    const f = rec.ring[rec.at++ % rec.slots]; f.tick = r.tick;
    for (let i = 0, to = 0; i < r.n; i++) { to = replayPack(REPLAY_CAR, C, i * CAR_N, f.cars, to); f.brakes[i] = r.brakes ? r.brakes[i] : 0; }
    f.items.set(r.items); f.mines = replayLive(REPLAY_MINE, r.mines, MINE_N, M_T); f.shots = replayLive(REPLAY_SHOT, r.shots, SHOT_N, S_T);
  }
  if (over) { if (r.tick >= C[C_FIN] + REPLAY_TAIL) { replayRec = null; replayCut(rec); rec.keep?.(); } return; }
  // Player's moments. The crowded first seconds are left out.
  if (r.tick > RACE_COUNT + 5 * SIM_HZ) {
    const p = r.place[0];
    if (p < rec.place && p < 3) rec.passed = { tick: r.tick, place: p, rival: r.place.indexOf(p + 1) };
    if (rec.passed && p > rec.passed.place) rec.passed = null;
    if (rec.passed && r.tick - rec.passed.tick === SIM_HZ) { replayMoment(rec, rec.passed.place ? 'pass' : 'lead', rec.passed.rival, undefined, rec.passed.tick); rec.passed = null; }
    if (C[C_DEAD] > 0 && !prev[C_DEAD]) replayMoment(rec, 'lost');
    rec.wrong = C[C_INV] && !C[C_DEAD] ? rec.wrong + 1 : 0; if (rec.wrong === SIM_HZ / 2) replayMoment(rec, 'wrong');
    if (C[C_DEAD] || C[C_FLAGS] & 1) rec.air = 0; else if (prev[C_FLAGS] & 1) rec.air = C[C_VZ] > 3 ? 1 : 0; else if (rec.air && ++rec.air === Math.round(.65 * SIM_HZ) && C[C_TILE] >= 0) replayMoment(rec, 'jump');
  }
  rec.place = r.place[0];
  if (fin) { if (rec.passed) replayMoment(rec, rec.passed.place ? 'pass' : 'lead', rec.passed.rival, undefined, rec.passed.tick); replayLast(rec); replayCut(rec); }
}
// Run the rest of a clip at once when the race is left right after the finish.
function replayRest() {
  const rec = replayRec; if (!rec?.keep) return;
  const r = rec.race, prev = r.cars.slice(), B = new Uint8Array(r.n), T = new Int8Array(r.n), o = [0, 0];
  while (replayRec === rec) { prev.set(r.cars); for (let i = 1; i < r.n; i++) { botKeys(r, i, o); B[i] = o[0]; T[i] = o[1]; } raceStep(r, B, T); replayTick(prev); }
}
// The player's finish as a moment: the closer the nearest car, the better.
function replayLast(rec) {
  const r = rec.race, C = r.cars, p = r.place[0], rival = r.place.indexOf(p ? p - 1 : 1), o = rival * CAR_N; let gap = 99;
  if (rival >= 0) gap = p ? (C[C_FIN] - C[o + C_FIN]) / SIM_HZ : (raceLap(r, 0) - raceLap(r, rival)) * r.track.len / max(5, hypot(C[o + C_VX], C[o + C_VY]));
  replayMoment(rec, 'finish', rival, gap < 1 ? 6 : gap < 3 ? 3 : 1);
}
// The clip: the last seconds before the finish and what is recorded after it.
function replayCut(rec) {
  const end = rec.race.tick, fin = rec.race.cars[C_FIN], start = fin - REPLAY_SPAN; let score = 0, knocks = 0, top = null;
  for (const m of rec.moments) {
    if (m.tick > fin || m.tick < start + (m.points > 0 ? REPLAY_EDGE : 0) || m.kind === 'knockout' && ++knocks > 2) continue;
    score += m.points; if (m.points > 0 && (!top || m.points > top.points)) top = m;
  }
  const frames = rec.ring.filter((f) => f.tick >= start && f.tick <= end).sort((a, b) => a.tick - b.tick), join = (k, T) => { const n = frames[0][k].length, out = new T(n * frames.length); frames.forEach((f, i) => out.set(f[k], i * n)); return out; };
  rec.best = { score, event: top ? top.kind : null, rival: top && top.rival >= 0 ? rec.race.desc[top.rival].driver : null, start: frames[0].tick, fin, end, moment: top ? top.tick : fin, ticks: Int32Array.from(frames, (f) => f.tick), cars: join('cars', Float32Array), brakes: join('brakes', Uint8Array), items: join('items', Uint8Array), mines: frames.map((f) => f.mines), shots: frames.map((f) => f.shots), events: rec.events.filter((e) => e[0] > frames[0].tick) };
}
// Hand the finished race's clip to keep at once, and again with the seconds after the line. Nothing below the podium.
function replayTake(planet, division, salt, keep) {
  const rec = replayRec;
  if (!rec || !rec.best || rec.race.cars[C_FIN] < 0 || rec.race.place[0] > 2) { replayRec = null; return; }
  const place = rec.race.place[0] + 1;
  rec.keep = () => keep({ ...replayClip(rec, planet, division, salt), place }); rec.keep();
}
function replayClip(rec, planet, division, salt) {
  const r = rec.race;
  return { format: REPLAY_FORMAT, salt, planet, division, place: r.place[0] + 1, laps: r.laps, level: r.level, ...rec.best, track: r.track, desc: rec.setup.desc, types: rec.setup.desc.map((d) => CAR_TYPES[d.type].id), paint: [...rec.setup.paint], fields: { car: replayNames(REPLAY_CAR), mine: replayNames(REPLAY_MINE), shot: replayNames(REPLAY_SHOT) } };
}
// Better place first, then the score, then the longer clip. An equal one keeps the old.
const replayBeats = (a, b) => !b || (b.place - a.place || a.score - b.score || a.end - a.start - b.end + b.start) > 0;
// Best clips: in the browser's database by campaign and planet, in memory until written (or for the visit if that fails).
const REPLAY_WAIT = 2000, replayKept = new Map(), replayKey = (salt, planet) => salt + ':' + planet;
let replayDb = null;
function replayOpen() {
  return replayDb ??= new Promise((ok, no) => {
    const q = indexedDB.open('riffshift', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('clips');
    q.onerror = () => no(q.error);
    q.onsuccess = () => {
      const db = q.result, drop = () => { replayDb = null; };
      db.onversionchange = () => { drop(); db.close(); }; db.onclose = drop; ok(db);
    };
  }).catch((e) => { replayDb = null; throw e; });
}
// work(store, done) inside one transaction. Resolves once it is complete, reopens a closed database once.
async function replayBase(mode, work) {
  for (let again = false; ; again = true) {
    const db = await replayOpen(); let tx;
    try { tx = db.transaction('clips', mode); } catch (e) { replayDb = null; if (again) throw e; continue; }
    return new Promise((ok, no) => { let out; tx.oncomplete = () => ok(out); tx.onabort = tx.onerror = () => no(tx.error); work(tx.objectStore('clips'), (v) => { out = v; }); });
  }
}
const replayFits = (c, salt) => !!c && c.format === REPLAY_FORMAT && c.salt === salt;
async function replayOffer(clip) {
  if (!clip) return;
  const key = replayKey(clip.salt, clip.planet);
  if (!replayBeats(clip, replayKept.get(key))) return;
  replayKept.set(key, clip);
  try {
    await replayBase('readwrite', (store) => {
      if (camp?.salt !== clip.salt) return;
      const q = store.get(key); q.onsuccess = () => { if (replayBeats(clip, replayFits(q.result, clip.salt) ? q.result : null)) store.put(clip, key); };
    });
    if (replayKept.get(key) === clip) replayKept.delete(key);
  } catch (e) { console.warn('Replay not stored', e); }
}
// Clips of a campaign by planet, never later than REPLAY_WAIT.
async function replayLoad(salt) {
  const out = new Map(), take = (c) => { if (replayFits(c, salt) && replayBeats(c, out.get(c.planet))) out.set(c.planet, c); };
  const held = [...replayKept.values()];
  const read = replayBase('readonly', (store, done) => { const list = []; done(list); PLANETS.forEach((_, p) => { const q = store.get(replayKey(salt, p)); q.onsuccess = () => list.push(q.result); }); });
  let timer; const late = new Promise((ok) => { timer = setTimeout(ok, REPLAY_WAIT, []); });
  try { (await Promise.race([read, late])).forEach(take); } catch (e) { console.warn('Replays not read', e); } finally { clearTimeout(timer); }
  for (const c of [...held, ...replayKept.values()]) take(c);
  return out;
}
// A new campaign drops the clips of the others.
async function replayClean(salt) {
  for (const [k, c] of replayKept) if (c.salt !== salt) replayKept.delete(k);
  try { await replayBase('readwrite', (store) => { const q = store.getAllKeys(); q.onsuccess = () => { for (const k of q.result) if (!String(k).startsWith(salt + ':')) store.delete(k); }; }); } catch (e) { console.warn('Old replays stay', e); }
}
// ---- playback
const REPLAY_PANO = 5500; // longest wait for the horizon in ms
// Where the saved fields of a clip go in today's layout.
function replayMap(saved, now) {
  const list = []; let width = 0;
  for (const [name, n] of saved) { const f = now.find((g) => g[0] === name && g[2] === n); if (f) list.push([width, f[1], n]); width += n; }
  return { list, width };
}
const replayPut = (map, from, at, out, to) => { for (const [a, b, n] of map.list) for (let j = 0; j < n; j++) out[to + b + j] = from[at + a + j]; };
// Plan cuts from the recorded trajectory. Older saves have a shorter run-in.
function replayShots(clip, map) {
  const { ticks, cars, track } = clip, stride = map.width * clip.types.length;
  const pose = map.list.find(([, dest]) => dest === C_PX)[0];
  const fin = (clip.fin - clip.start) / SIM_HZ, moment = (clip.moment - clip.start) / SIM_HZ;
  const points = Array.from(ticks, (tick, i) => {
    const j = i * stride + pose;
    return { t: (tick - clip.start) / SIM_HZ, x: cars[j], y: cars[j+1], z: cars[j+2] };
  });
  const point = i => points[clamp(i, 0, points.length-1)];
  for (let i=0; i<points.length; i++) {
    const a=point(i-6), b=point(i+6), p=points[i];
    const d=hypot(b.x-a.x,b.y-a.y);
    p.yaw = d>.5 && d<60 ? atan2(b.y-a.y,b.x-a.x) : i ? points[i-1].yaw : 0;
  }
  const bend = i => sin(point(i+8).yaw - point(i-8).yaw);
  const variants = [
    ['aerial','low','bank','front','chase'],
    ['front','aerial','bank','chase','side'],
    ['aerial','side','chase','bank','low'],
    ['side','bank','aerial','low','front'],
    ['low','aerial','front','bank','chase'],
    ['aerial','bank','low','side','front']
  ];
  const views = fin<12 ? ['chase','side'] : variants[clip.planet].slice();
  const line = max(0,fin-.95), shots=[];
  for (let i=0; i<views.length; i++) {
    let from = line*i/views.length;
    if (i && abs(from-moment)<.95) from = moment + (from<moment ? -.95 : .95);
    shots.push({from,view:views[i]});
  }
  shots.push({from:line,view:'line'});
  if (clip.end-clip.fin>=1.5*SIM_HZ) shots.push({from:fin+.32,view:'orbit'});
  const focus = shots.findIndex((s,i)=>s.from<=moment && shots[i+1]?.from>moment);
  const preferred = {jump:'side',lead:'front',pass:'front',knockout:'chase'}[clip.event];
  if (preferred && focus>=0 && focus<views.length) {
    const other=views.indexOf(preferred);
    if(other>=0) shots[other].view=shots[focus].view;
    shots[focus].view=preferred;
  }
  for(const [i,s] of shots.entries()){
    s.until=shots[i+1]?.from ?? (clip.end-clip.start)/SIM_HZ;
    if(s.view==='line'){
      // Tripod just inside the barrier, looking back under the arch.
      const tx=track.px[0],ty=track.py[0],c=track.dx[0],d=track.dy[0];
      const w=(clip.planet%2 ? 1 : -1)*(TRACK_HW-.35);
      s.fixed={ex:tx+12*c-w*d,ey:ty+12*d+w*c,ez:track.pz[0]+3.1,
        tx,ty,tz:track.pz[0]+1,fov:.87};
      continue;
    }
    const mid=(s.from+s.until)/2;
    let j=0, best=-Infinity;
    for(let k=0;k<points.length;k++){
      const delta=abs(points[k].t-mid);
      const score=(s.view==='bank' && delta<.72 ? abs(bend(k))*2 : 0)-delta;
      if(score>best){best=score;j=k;}
    }
    s.side=abs(bend(j))>.12 ? (bend(j)>0 ? 1 : -1) : (clip.planet+i)%2 ? 1 : -1;
    // A panning trackside camera. Choose the clearer side of the bend;
    // a tight hairpin must not carry the car through the lens.
    if(s.view==='bank'){
      const p=point(j), c=cos(p.yaw), d=sin(p.yaw);
      let clearance=-Infinity;
      for(const side of [s.side,-s.side]){
        const w=side*15;
        const x=p.x-d*w,y=p.y+c*w;
        let gap=30;
        for(const q of points) if(q.t>=s.from && q.t<=s.until) gap=min(gap,hypot(q.x-x,q.y-y));
        if(gap>clearance){clearance=gap;s.post={x,y,z:p.z+6.5};}
      }
      if(clearance<6){s.post=null;s.view='aerial';}
    }
  }
  return {shots,points};
}
// A clip on its own race object. frame(dt) draws and returns false at the end.
function replayPlayer(clip, directed = false) {
  const track = clip.track, n = clip.types.length, types = clip.types.map((id) => CAR_TYPES.findIndex((t) => t.id === id)), ticks = clip.ticks, count = ticks.length;
  if (types.includes(-1)) throw new Error('unknown car in a replay');
  const race = raceMake({ track, cars: n, laps: clip.laps, level: clip.level, seed: 1, desc: clip.desc.map((d, i) => ({ ...d, type: types[i] })), bots: types.map(() => 1), grid: types.map((_, i) => i), money: true });
  race.brakes = new Float32Array(n); race.paint = Uint8Array.from(clip.paint);
  const maps = { car: replayMap(clip.fields.car, REPLAY_CAR), mine: replayMap(clip.fields.mine, REPLAY_MINE), shot: replayMap(clip.fields.shot, REPLAY_SHOT) };
  const C = race.cars, A = new Float64Array(C.length), B = new Float64Array(C.length), lift = new Float32Array(n), nextShots = new Float64Array(race.shots.length), {shots,points} = directed ? {shots:[]} : replayShots(clip,maps.car), limit = max(clip.end, clip.fin + SIM_HZ), eye = { ex: 0, ey: 0, ez: 0, tx: 0, ty: 0, tz: 0, fov: .8 };
  let at = clip.start, k = -1, event = 0, shot = -1, snap = true, leap = false, yaw = 0, z = 0;
  const live = (map, list, out, size) => { out.fill(0); for (let q = 0; q < list.length; q += map.width + 1) replayPut(map, list, q + 1, out, list[q] * size); };
  const carsAt = (f, out) => { for (let i = 0; i < n; i++) replayPut(maps.car, clip.cars, (f * n + i) * maps.car.width, out, i * CAR_N); };
  function seek() {
    const was = k; while (k < 0 || k < count - 1 && ticks[k + 1] <= at) k++;
    if (k !== was) {
      snap ||= leap; leap = false;
      carsAt(k, A); carsAt(min(k + 1, count - 1), B); live(maps.mine, clip.mines[k], race.mines, MINE_N); live(maps.shot, clip.shots[min(k + 1, count - 1)], nextShots, SHOT_N);
      for (let i = 0; i < n; i++) race.brakes[i] = clip.brakes[k * n + i];
      race.items.set(clip.items.subarray(k * race.items.length, (k + 1) * race.items.length));
    } else live(maps.mine, clip.mines[k], race.mines, MINE_N);
    live(maps.shot, clip.shots[k], race.shots, SHOT_N);
    race.tick = floor(at);
  }
  // Cars, mines and shots at the fractional step `at`.
  function blend(dt) {
    const past = at - ticks[k], span = max(1, ticks[min(k + 1, count - 1)] - ticks[k]), u = clamp(past / span, 0, 1), M = race.mines, S = race.shots;
    C.set(A);
    for (let i = 0; i < n; i++) {
      const o = i * CAR_N, d = race.desc[i], far = hypot(B[o + C_PX] - A[o + C_PX], B[o + C_PY] - A[o + C_PY], B[o + C_PZ] - A[o + C_PZ]), v = max(hypot(A[o + C_VX], A[o + C_VY], A[o + C_VZ]), hypot(B[o + C_VX], B[o + C_VY], B[o + C_VZ]));
      if (A[o + C_DEAD] > 0) C[o + C_DEAD] = max(.001, A[o + C_DEAD] - past * SIM_DT);
      if (A[o + C_DEAD] > 0 === B[o + C_DEAD] > 0 && far <= v * span * SIM_DT + 1) {
        for (const [f, w] of [[C_PX, 3], [C_VX, 3], [C_STEER, 1], [C_RPM, 1], [C_SUSP, 4], [C_SLIP, 4]]) for (let j = 0; j < w; j++) C[o + f + j] = mix(A[o + f + j], B[o + f + j], u);
        const q = o + C_QX, side = A[q] * B[q] + A[q + 1] * B[q + 1] + A[q + 2] * B[q + 2] + A[q + 3] * B[q + 3] < 0 ? -1 : 1;
        for (let j = 0; j < 4; j++) C[q + j] = mix(A[q + j], side * B[q + j], u);
        const l = hypot(C[q], C[q + 1], C[q + 2], C[q + 3]) || 1; for (let j = 0; j < 4; j++) C[q + j] /= l;
        // whole wheel turns between two frames come from the speed
        const ahead = (C[o + C_VX] * (1 - 2 * (C[q + 1] ** 2 + C[q + 2] ** 2)) + C[o + C_VY] * 2 * (C[q] * C[q + 1] + C[q + 3] * C[q + 2])) * span * SIM_DT / d.wheelR;
        for (let w = 0; w < 4; w++) { const r = B[o + C_ROLL + w] - A[o + C_ROLL + w]; C[o + C_ROLL + w] = A[o + C_ROLL + w] + (r + TAU * round((ahead - r) / TAU)) * u; }
      } else if (i === 0) leap = true; // the camera jumps with the next frame
      carSit(track, C, i, lift, snap, dt, d);
    }
    for (let q = 0; q < M.length; q += MINE_N) if (M[q + M_T]) M[q + M_T] += M[q + M_T] < 0 ? -past : past;
    for (let q = 0; q < S.length; q += SHOT_N) {
      const t = S[q + S_T]; if (!t) continue;
      S[q + S_T] = t < 0 ? t - past : t + past; if (t < 0) continue;
      const same = nextShots[q + S_T] && nextShots[q + S_OWN] === S[q + S_OWN] && (nextShots[q + S_T] < 0 || nextShots[q + S_T] > t);
      for (let j = 0; j < 3; j++) S[q + S_X + j] = same ? mix(S[q + S_X + j], nextShots[q + S_X + j], u) : S[q + S_X + j] + S[q + S_V + j] * past * SIM_DT;
    }
  }
  function look(dt) {
    const time=(at-clip.start)/SIM_HZ;
    let now=0;
    while(now+1<shots.length && shots[now+1].from<=time) now++;
    if(now!==shot){shot=now;snap=true;}
    if(shots[now].fixed){
      Object.assign(eye,shots[now].fixed);
      return;
    }
    const {from,until,view,side,post}=shots[now];
    const u=clamp((time-from)/max(.01,until-from),0,1), ease=u*u*(3-2*u);
    const x=C[C_PX], y=C[C_PY], speed=hypot(C[C_VX],C[C_VY]);
    const follow=r=>snap?1:1-exp(-dt*r);
    const a=points[k], b=points[min(k+1,count-1)];
    const turn=b.yaw-a.yaw;
    const dir=a.yaw+atan2(sin(turn),cos(turn))*clamp((time-a.t)/max(.001,b.t-a.t),0,1)-yaw;
    yaw+=atan2(sin(dir),cos(dir))*follow(view==='aerial'?3:7);
    z+=(C[C_PZ]-z)*follow(10);
    const c=cos(yaw),s=sin(yaw);
    let forward=0, lateral=0, height=0, lead=0, fov=.8;
    if(post){
      eye.ex=post.x;eye.ey=post.y;height=post.z-z;
      const distance=hypot(x-post.x,y-post.y,height);
      fov=clamp(2*Math.atan(6.5/distance),.24,.92);
    }else{
      switch(view){
        case 'aerial':
          forward=mix(-22,-7,ease); lateral=side*mix(16,10,ease);
          height=mix(24,11,ease);lead=4;fov=.88-.13*ease;break;
        case 'low':
          forward=-7.8-.035*speed; lateral=side*mix(2.4,.4,ease);
          height=1.05+ease*.85;lead=2;fov=.94+.13*ease;break;
        case 'front':
          forward=mix(15,9,ease);lateral=side*mix(2,5,ease);
          height=mix(4.5,2.4,ease);lead=-1.6;fov=.64+.1*ease;break;
        case 'side':
          forward=mix(-5,4,ease);lateral=side*11.5;
          height=mix(3.8,2.2,ease);lead=1;fov=.73;break;
        case 'orbit': {
          const arc=.6+1.48*ease;
          forward=cos(arc)*10;lateral=-side*sin(arc)*10;
          height=3+3*ease;fov=.72+.12*ease;break;
        }
        default:
          forward=-11-.035*speed;lateral=side*(4-5*ease);
          height=5-2*ease;lead=3;fov=.87;
      }
      eye.ex=x+c*forward-s*lateral;eye.ey=y+s*forward+c*lateral;
    }
    // Include a nearby rival in wider shots without changing targets mid-shot.
    let dx=0,dy=0;
    if(view==='aerial'||view==='front'||view==='chase'){
      let weight=1;
      for(let i=1;i<n;i++){
        const o=i*CAR_N,rx=C[o+C_PX]-x,ry=C[o+C_PY]-y;
        const w=max(0,1-hypot(rx,ry,C[o+C_PZ]-C[C_PZ])/14);
        if(!C[o+C_DEAD]){dx+=rx*w;dy+=ry*w;weight+=w;}
      }
      dx/=weight;dy/=weight;fov+=min(.14,(weight-1)*.12);
    }
    eye.tx=x+c*lead+dx;eye.ty=y+s*lead+dy;eye.tz=z+.65;
    // Probe the road under the lens and between it and the player. Raise
    // quickly over a crest, then settle gradually instead of snapping down.
    let required=z+height;
    for(let j=1;j<=4;j++){
      const t=j/4,px=mix(x,eye.ex,t),py=mix(y,eye.ey,t);
      if(trackRay(track,px,py,z+6,0,0,-1,14,-1)){
        const margin=(post||view==='side'||view==='orbit') ? TRACK_WALL+.6 : .8;
        required=max(required,eye.tz+(z+6-TR_HIT[0]+margin-eye.tz)/t);
      }
    }
    eye.ez=max(required,mix(eye.ez,required,follow(6)));
    eye.fov=mix(eye.fov,fov,follow(post?16:6));
  }
  function sound() {
    for (; event < clip.events.length && clip.events[event][0] <= at; event++) {
      const [, e, i, v, x, y, z] = clip.events[event];
      if (e === EV_HEAP || e === EV_CRASH) combatContact(race,e,i,v);
      else if (EV_BOOMS[e]) combatPlay(EV_BOOMS[e], x, y, z);
      else if (i === 0 && e === EV_SHOT) combatShot(race.desc[i],v);
      else if (i === 0 && e === EV_KNOCK) audioKnock(v); else if (i === 0) raceCue(e); else farCue(race, e, i, v);
    }
    audioFrame(C[C_RPM] / race.desc[0].maxRPM, race.brakes[0] || C[C_FIN] >= 0 ? 0 : 1, hypot(C[C_VX], C[C_VY]), max(C[C_SLIP], C[C_SLIP + 1], C[C_SLIP + 2], C[C_SLIP + 3]), C[C_FLAGS] & 1, C[C_DEAD] === 0, clip.types[0], looseUnder(race,0), PLANETS[race.track.planet].road===2);
  }
  return {
    race, eye, clip, time: () => (at - clip.start) / SIM_HZ, view: () => shots[shot]?.view,
    // The trailer advances monotonically through the recording with its own camera and sound.
    sample(tick, dt, cut) {
      snap = cut;
      at = tick;
      seek();
      blend(dt);
    },
    frame(dt, quiet = false) {
      const seconds = abs(at - clip.fin) / SIM_HZ;
      const ramp = clamp((seconds - .18) / .55, 0, 1);
      const step = dt * (.48 + .52 * ramp * ramp * (3 - 2 * ramp));
      at = min(at + step * SIM_HZ, limit); simTime += step; seek(); blend(dt); look(dt); snap = false;
      if (!quiet) combatEar(eye, race);
      sceneDraw(eye, race, C, 0, simTime); if (!quiet) sound();
      return at < limit;
    },
  };
}
// What the finale gets: six stories and the player behind its window.
function replayShow(clips, who) {
  let id = 0, play = null, on = false;
  const list = PLANETS.map((_, p) => clips.get(p) || null);
  return {
    ...who,
    stories: list.map((c, planet) => ({ planet, division: c ? c.division : 1, place: c ? c.place : null, rival: c ? c.rival : null, event: c ? c.event : null, hasClip: !!c })),
    replay: {
      async load(i) {
        const my = ++id, clip = list[i], began = performance.now(); play = null; on = false;
        if (!clip) return false;
        try {
          const rest = (ms) => new Promise((ok) => setTimeout(ok, ms));
          await rest(50); if (my !== id) return false;
          const p = replayPlayer(clip); skyRound = -1;
          for (const _ of sceneParts(clip.track)) { await rest(30); if (my !== id) return false; }
          for (const d of p.race.desc) if (!carKit[d.type]) { kitOf(d.type); await rest(30); if (my !== id) return false; }
          p.frame(0, true);
          await Q.onSubmittedWorkDone();
          while (my === id && PANO[PV(clip.planet)] && panoOn !== clip.planet && performance.now() - began < REPLAY_PANO) await rest(50);
          if (my !== id) return false;
          p.frame(0, true); play = p; return true;
        } catch (e) { console.warn('Replay not shown', e); return false; }
      },
      start() { on = !!play; },
      frame(dt) { if (on && !(on = play.frame(dt))) { audioCarStop(); stopCombatTails(); } return on; },
      stop() { id++; on = false; play = null; audioCarStop(); stopCombatTails(); },
      now: () => play,
    },
  };
}
let endingOn = false;
// Run the finale, then put the scene back. The caller shows the next screen. coming: the show or its promise.
async function endingRun(coming) {
  if (endingOn) return;
  endingOn = true;
  audioStart(); audioCarStop(); stopCombatTails(); voiceNew(null); musicPlay(() => endingOn);
  const stage = $('cg'), sky = skyRound; let show = null;
  campScr = stage.dataset.screen = 'ending'; body.className = 'k'; stage.innerHTML = ''; $('cb').style.opacity = 1;
  try { show = await coming; $('cb').style.opacity = 0; await endingShow(stage, show); } catch (e) { console.warn('Finale stopped', e); } finally {
    endingOn = false;
    show?.replay.stop(); endingClose(); musicStop(); audioCarStop();
    skyRound = sky; sceneTrack(track); camSnap = true;
  }
}
