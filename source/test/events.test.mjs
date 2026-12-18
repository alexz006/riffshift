// raceEvents gives the player's car the events of the conditions written out here.
const S = await import('../../server/sim.mjs');
let bad = 0; const check = (ok, name, note = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${note ? '  ' + note : ''}`); if (!ok) bad++; };
const seen = new Set();
for (const [planet, seed] of [[4, 735398854], [0, 977], [5, 31337]]) {
  const n = 6, track = S.trackMake(seed, planet), r = S.raceMake({ track, cars: n, laps: 3, seed, desc: Array.from({ length: n }, (_, i) => ({ type: (i + seed) % 5 })), bots: [0, 1, 1, 1, 1, 1] });
  const btn = new Uint8Array(n), st = new Int8Array(n), k = [0, 0], prev = new Float64Array(r.cars.length), C = r.cars, old = [], now = [];
  const { C_FIN, C_LAPS, C_AMMO, C_NITRO, C_GUN, C_EXTRA, C_DEAD, C_LIFE, C_HIT } = S;
  for (let t = 0; t < 60 * 420 && C[C_FIN] < 0; t++) {
    for (let i = 0; i < n; i++) { S.botKeys(r, i, k); btn[i] = i ? k[0] : k[0] & ~S.IN_RESET; st[i] = k[1]; }
    prev.set(C);
    const was = C[C_FIN], lap0 = C[C_LAPS], ammo0 = C[C_AMMO], nit0 = C[C_NITRO], gun0 = C[C_GUN] + C[C_EXTRA] + C[C_EXTRA + 2] + C[C_EXTRA + 4], dead0 = C[C_DEAD], life0 = C[C_LIFE];
    S.raceStep(r, btn, st);
    // the former conditions, kind by kind
    const o = [];
    if (C[C_HIT] > 0) o.push(S.EV_KNOCK, C[C_HIT]);
    if (C[C_AMMO] < ammo0) o.push(S.EV_MINE, 0);
    if (C[C_GUN] + C[C_EXTRA] + C[C_EXTRA + 2] + C[C_EXTRA + 4] < gun0) o.push(S.EV_SHOT, 0);
    for (let m = 0; m < S.SHOT_MAX; m++) if (r.shots[m * S.SHOT_N + S.S_T] === -1) o.push(S.EV_SHOT_BOOM, 0);
    if (C[C_NITRO] < nit0) o.push(S.EV_NITRO, 0);
    if (C[C_LAPS] === lap0 && dead0 === 0 && (C[C_NITRO] > nit0 || C[C_AMMO] > ammo0 || C[C_LIFE] > life0)) o.push(S.EV_BONUS, 0);
    for (let m = 0; m < S.MINE_MAX; m++) if (r.mines[m * S.MINE_N + S.M_T] === -1) o.push(S.EV_MINE_BOOM, 0);
    if (dead0 === 0 && C[C_DEAD] > 0 && C[C_LIFE] <= 0) o.push(S.EV_WRECK, 0);
    if (r.tick <= S.RACE_COUNT && r.tick % S.SIM_HZ === 1 && r.tick < S.RACE_COUNT) o.push(S.EV_COUNT, 0);
    if (r.tick === S.RACE_COUNT) o.push(S.EV_GO, 0);
    if (C[C_LAPS] > lap0 && lap0 > 0 && C[C_FIN] < 0) o.push(S.EV_LAP, 0);
    if (was < 0 && C[C_FIN] >= 0) o.push(S.EV_FINISH, 0);
    const e = []; S.raceEvents(r, prev, 0, (kind, slot, v) => { e.push(kind, kind === S.EV_KNOCK ? v : 0); seen.add(kind); if (kind < S.EV_SHOT_BOOM || kind >= S.EV_WRECK) if (slot !== 0) e.push('slot'); });
    // the order inside a tick is free
    const key = (a) => { const p = []; for (let i = 0; i < a.length; i += 2) p.push(a[i] + ':' + a[i + 1]); return p.sort().join(' '); };
    old.push(key(o)); now.push(key(e));
  }
  let diff = -1; for (let i = 0; i < old.length; i++) if (old[i] !== now[i]) { diff = i; break; }
  check(diff < 0 && C[C_FIN] >= 0, `p${planet} seed ${seed}: the same events on every tick of the race`, diff < 0 ? `${old.length} ticks, ${old.filter(Boolean).length} with events` : `tick ${diff}: ${old[diff]} | ${now[diff]}`);
}
check([S.EV_KNOCK, S.EV_MINE, S.EV_SHOT, S.EV_NITRO, S.EV_BONUS, S.EV_SHOT_BOOM, S.EV_MINE_BOOM, S.EV_COUNT, S.EV_GO, S.EV_WRECK, S.EV_LAP, S.EV_FINISH].every((k) => seen.has(k)), 'every kind of event took place', [...seen].sort((a, b) => a - b).join(' '));
console.log(bad ? bad + ' FAILED' : 'events: all passed'); if (bad) process.exit(1);
