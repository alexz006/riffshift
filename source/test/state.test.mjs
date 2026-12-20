// Race state save and load: a race continued from any saved tick is bit-identical to the reference.
const S = await import('../../server/sim.mjs');
let bad = 0; const check = (ok, name, note = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${note ? '  ' + note : ''}`); if (!ok) bad++; };
const same = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
// every typed array of the race and its tick, copied without raceSave
const clone = (r) => { const o = { tick: r.tick }; for (const k of Object.keys(r)) if (ArrayBuffer.isView(r[k])) o[k] = new Uint8Array(r[k].buffer.slice(r[k].byteOffset, r[k].byteOffset + r[k].byteLength)); return o; };
const cloneSame = (a, b) => { const ka = Object.keys(a).sort(), kb = Object.keys(b).sort(); if (ka.join() !== kb.join()) return 'fields'; for (const k of ka) if (k === 'tick' ? a[k] !== b[k] : !same(a[k], b[k])) return k; return ''; };

const n = 8, STEP = 300;
for (const [planet, seed, humans, money] of [[4, 735398854, 2, false], [2, 977, 8, false], [5, 31337, 1, true]]) {
  const track = S.trackMake(seed, planet), desc = [], bots = [], grid = [];
  for (let i = 0; i < n; i++) { desc.push({ type: (i + seed) % 5 }); bots.push(i < humans ? 0 : 1); grid.push(i ? i - 1 : n - 1); }
  const make = () => S.raceMake({ track, cars: n, laps: 3, seed, desc, bots, grid, level: 1, money });
  const keysOf = (r, btn, st, out) => { for (let i = 0; i < n; i++) { S.botKeys(r, i, out); btn[i] = r.bot[i] ? out[0] : out[0] & ~S.IN_RESET; st[i] = out[1]; } };
  // pass 1: reference race, its inputs and moments to save
  const ref = make(), btn = new Uint8Array(n), st = new Int8Array(n), out = [0, 0], log = [], want = new Set([0, S.RACE_COUNT - 1, S.RACE_COUNT, S.RACE_COUNT + 1]);
  let air = -1, reuse = 0, laps = 0; const seenMine = new Uint8Array(S.MINE_MAX), seenShot = new Uint8Array(S.SHOT_MAX);
  for (let t = 0; t < 60 * 420; t++) {
    keysOf(ref, btn, st, out); log.push(btn.slice(), st.slice()); S.raceStep(ref, btn, st);
    const C = ref.cars; let all = true, lapSum = 0;
    for (let i = 0; i < n; i++) { if (C[i * S.CAR_N + S.C_FIN] < 0) all = false; lapSum += C[i * S.CAR_N + S.C_LAPS]; }
    if (lapSum !== laps) { laps = lapSum; want.add(ref.tick - 1); want.add(ref.tick); } // lap borders
    if (air < 0 && ref.tick > 600) for (let i = 0; i < n; i++) if (C[i * S.CAR_N + S.C_DEAD] > 0) { air = ref.tick; want.add(air); want.add(air + 20); break; } // first car lost and waiting to be restored
    for (let m = 0; m < S.MINE_MAX; m++) { const on = ref.mines[m * S.MINE_N + S.M_T] !== 0; if (on && seenMine[m] === 2) { reuse++; seenMine[m] = 3; if (reuse < 6) want.add(ref.tick); } else if (on && !seenMine[m]) seenMine[m] = 1; else if (!on && seenMine[m] === 1) seenMine[m] = 2; }
    for (let m = 0; m < S.SHOT_MAX; m++) { const on = ref.shots[m * S.SHOT_N + S.S_T] !== 0; if (on && seenShot[m] === 2) { reuse++; seenShot[m] = 3; if (reuse < 6) want.add(ref.tick); } else if (on && !seenShot[m]) seenShot[m] = 1; else if (!on && seenShot[m] === 1) seenShot[m] = 2; }
    if (all) break;
  }
  const end = ref.tick, endClone = clone(ref), name = `p${planet} seed ${seed}, ${humans} human${humans > 1 ? 's' : ''}${money ? ', money' : ''}`;
  for (let k = 1; k < 8; k++) want.add(Math.floor(end * k / 8));
  const ticks = [...want].filter((t) => t >= 0 && t < end).sort((a, b) => a - b);
  // pass 2: the same race again, saving at the wanted ticks and STEP later
  const saves = new Map(), clones = new Map(), need = new Set(ticks); for (const t of ticks) need.add(Math.min(end, t + STEP));
  { const r = make(); for (let t = 0; ; t++) { if (need.has(r.tick)) { saves.set(r.tick, S.raceSave(r)); clones.set(r.tick, clone(r)); } if (r.tick >= end) break; keysOf(r, btn, st, out); S.raceStep(r, log[t * 2], log[t * 2 + 1]); }
    check(cloneSame(clone(r), endClone) === '', name + ': a replay of the inputs ends the same'); }
  check(reuse > 0 && air > 0 && laps >= n * 3, name + ': the race reuses mine or shot slots, loses a car and counts laps', `reused ${reuse}, car lost at ${air}, ${ticks.length} saved ticks of ${end}`);
  // pass 3: continue from each save in a fresh race while another race runs in between
  const noise = S.raceMake({ track: S.trackMake(seed + 1, (planet + 1) % S.PLANETS.length), cars: 4, laps: 9, seed: 5, bots: [1, 1, 1, 1] }), nb = new Uint8Array(4), ns = new Int8Array(4);
  let wrong = '', keysWrong = 0, kept = true;
  for (const from of ticks) {
    const to = Math.min(end, from + STEP), snap = saves.get(from), before = snap.slice(), r = make();
    if (!S.raceLoad(r, snap)) { wrong = `load at ${from}`; break; }
    if (cloneSame(clone(r), clones.get(from))) { wrong = `after load at ${from}: ${cloneSame(clone(r), clones.get(from))}`; break; }
    for (let t = from; t < to; t++) {
      for (let i = 0; i < 4; i++) { S.botKeys(noise, i, out); nb[i] = out[0]; ns[i] = out[1]; } S.raceStep(noise, nb, ns);
      keysOf(r, btn, st, out); if (!same(btn, log[t * 2]) || !same(st, log[t * 2 + 1])) keysWrong++;
      S.raceStep(r, log[t * 2], log[t * 2 + 1]);
    }
    const d = cloneSame(clone(r), clones.get(to)); if (d) { wrong = `from ${from} to ${to}: ${d}`; break; }
    if (!same(S.raceSave(r), saves.get(to))) { wrong = `raceSave bytes from ${from}`; break; }
    if (!same(snap, before)) kept = false;
  }
  check(!wrong, name + `: ${ticks.length} continuations of ${STEP} ticks equal the reference in every field`, wrong);
  check(keysWrong === 0, name + ': the restored drivers press the same keys', keysWrong ? keysWrong + ' ticks differ' : '');
  check(kept, name + ': continuing does not change the saved bytes');
  // to the finish from an early and a late save
  for (const from of [ticks[4], ticks[ticks.length - 3]]) {
    const r = make(); S.raceLoad(r, saves.get(from)); for (let t = from; t < end; t++) { keysOf(r, btn, st, out); S.raceStep(r, log[t * 2], log[t * 2 + 1]); }
    check(cloneSame(clone(r), endClone) === '', name + `: from tick ${from} to the finish`, cloneSame(clone(r), endClone));
  }
  // raceSave covers every array the step changes
  { const a = clones.get(ticks[0]), changed = Object.keys(endClone).filter((k) => k !== 'tick' && !same(a[k], endClone[k])), missing = changed.filter((k) => !S.STATE_PARTS.includes(k));
    check(missing.length === 0, name + ': every changing array is saved', missing.join(' ') || changed.join(' ')); }
  { const r = make(), small = S.raceSave(S.raceMake({ track, cars: 2, laps: 3, seed })); check(S.raceLoad(r, small) === false && r.tick === 0, name + ': a state of another size is refused'); }
}
// input samples
{
  const b = new Uint8Array([S.IN_ACCEL, S.IN_ACCEL | S.IN_FIRE, 0]), s = new Int8Array([-127, 0, 127]), l = new Uint8Array([255, 5, 128]), p = S.inputPack(4000000000, b, s, 3, l), o = { buttons: new Uint8Array(S.INPUT_MAX), steer: new Int8Array(S.INPUT_MAX), level: new Uint8Array(S.INPUT_MAX) };
  check(S.inputUnpack(p, o) && o.seq === 4000000000 && o.n === 3 && same(o.buttons.subarray(0, 3), b) && same(o.steer.subarray(0, 3), s) && same(o.level.subarray(0, 3), l) && p.length === 13 && S.inputPack(1, b, s, 1)[6] === 255, 'input samples survive packing');
  check(!S.inputUnpack(new Uint8Array(4), o) && !S.inputUnpack(new Uint8Array(8), o) && !S.inputUnpack(new Uint8Array(4 + 3 * (S.INPUT_MAX + 1)), o), 'input packets of a wrong size are refused');
}
console.log(bad ? bad + ' FAILED' : 'state: all passed'); if (bad) process.exit(1);
