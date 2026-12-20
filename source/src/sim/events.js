// Events of one step, from the cars before and after it.
const EV_KNOCK = 1, EV_MINE = 2, EV_SHOT = 3, EV_NITRO = 4, EV_BONUS = 5, EV_SHOT_BOOM = 6, EV_MINE_BOOM = 7, EV_COUNT = 8, EV_GO = 9, EV_WRECK = 10, EV_LAP = 11, EV_FINISH = 12;
// Place of a burst or a wreck, empty for other events.
function boomAt(R, e, i) {
  const A = e === EV_SHOT_BOOM ? R.shots : e === EV_MINE_BOOM ? R.mines : e === EV_WRECK ? R.cars : null, q = i * (e === EV_SHOT_BOOM ? SHOT_N : e === EV_MINE_BOOM ? MINE_N : CAR_N);
  return A ? [A[q], A[q + 1]] : [];
}
// Calls emit(kind, slot, value) for car `only`, or for every car when it is below 0.
function raceEvents(race, prev, only, emit) {
  const C = race.cars, end = only < 0 ? race.n : only + 1;
  for (let i = only < 0 ? 0 : only; i < end; i++) {
    const o = i * CAR_N, lap = prev[o + C_LAPS], alive = prev[o + C_DEAD] === 0;
    if (C[o + C_HIT] > 0) emit(EV_KNOCK, i, C[o + C_HIT]);
    if (C[o + C_AMMO] < prev[o + C_AMMO]) emit(EV_MINE, i, 0);
    if (C[o + C_GUN] + C[o + C_EXTRA] + C[o + C_EXTRA + 2] + C[o + C_EXTRA + 4] < prev[o + C_GUN] + prev[o + C_EXTRA] + prev[o + C_EXTRA + 2] + prev[o + C_EXTRA + 4]) emit(EV_SHOT, i, 0);
    if (C[o + C_NITRO] < prev[o + C_NITRO]) emit(EV_NITRO, i, 0);
    const repair = race.desc[i].module === 'droid' && C[o+C_REPAIR] === SIM_HZ ? EXTRA_MODULES.droid.repair : 0;
    if (C[o + C_LAPS] === lap && alive && (C[o + C_NITRO] > prev[o + C_NITRO] || C[o + C_AMMO] > prev[o + C_AMMO] || C[o + C_LIFE] > prev[o + C_LIFE] + repair)) emit(EV_BONUS, i, 0);
    if (alive && C[o + C_DEAD] > 0 && C[o + C_LIFE] <= 0) emit(EV_WRECK, i, 0);
    if (C[o + C_LAPS] > lap && lap > 0 && C[o + C_FIN] < 0) emit(EV_LAP, i, C[o + C_LAPS]);
    if (prev[o + C_FIN] < 0 && C[o + C_FIN] >= 0) emit(EV_FINISH, i, C[o + C_FIN]);
  }
  for (let m = 0; m < SHOT_MAX; m++) if (race.shots[m * SHOT_N + S_T] === -1) emit(EV_SHOT_BOOM, m, 0);
  for (let m = 0; m < MINE_MAX; m++) if (race.mines[m * MINE_N + M_T] === -1) emit(EV_MINE_BOOM, m, 0);
  if (race.tick < RACE_COUNT && race.tick % SIM_HZ === 1) emit(EV_COUNT, 0, 0);
  if (race.tick === RACE_COUNT) emit(EV_GO, 0, 0);
}
