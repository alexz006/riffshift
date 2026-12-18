// Count the Quick Race awards of one race, each once.
import { SIM_HZ, RACE_COUNT, CAR_N, C_KNOCK, EV_WRECK, EV_LAP, EV_FINISH, AWARDS } from './sim.mjs';

// ticks between kills in a row, kills for devastator, autopilot ticks allowed
export const KILL_GAP = 4 * SIM_HZ, KILLS = 5, AUTO_MAX = 10 * SIM_HZ;
const [FIRST, DOUBLE, TRIPLE, MANY, LEAD, CLEAN, BREAK, ALIVE] = AWARDS.map((_, i) => 1 << i);
export const pointsOf = (mask) => AWARDS.reduce((sum, [, points], i) => sum + (mask >> i & 1 ? points : 0), 0);

// step(events) runs after each raceStep and returns [slot, mask] of the people who finished on this tick.
export function scoreMake(race) {
  const n = race.n, by = new Int8Array(n).fill(-1), fin = new Uint8Array(n), hit = new Set();
  const P = Array.from({ length: n }, () => ({ mask: 0, kills: 0, row: 0, at: -1, hurt: false, died: false, lead: 0, place: -1, auto: 0, lap: 0, done: false }));
  let first = false;
  race.onWreck = (owner, victim) => { by[victim] = owner; };
  race.onFall = (i) => { P[i].died = P[i].hurt = true; };
  const human = (i) => !race.bot[i] && !P[i].done, drives = (i) => human(i) && !race.auto[i];

  function kill(owner, victim) {
    if (fin[victim]) return; // skip cars past their finish
    const opening = !first; first = true;
    if (!drives(owner) || race.auto[victim]) return;
    if (!race.bot[victim]) { const k = owner * n + victim; if (hit.has(k)) return; hit.add(k); } // a person counts once a race
    const p = P[owner];
    if (opening) p.mask |= FIRST;
    p.row = p.at >= 0 && race.tick - p.at < KILL_GAP ? p.row + 1 : 1; p.at = race.tick;
    if (p.row >= 2) p.mask |= DOUBLE;
    if (p.row >= 3) p.mask |= TRIPLE;
    if (++p.kills >= KILLS) p.mask |= MANY;
  }
  return {
    step(events) {
      const out = [];
      for (let i = 0; i < n; i++) if (human(i) && race.tick > RACE_COUNT) {
        if (race.auto[i]) P[i].auto++;
        if (P[i].lap < 2 && race.cars[i * CAR_N + C_KNOCK] > 0) P[i].hurt = true;
      }
      for (let e = 0; e < events.length; e += 3) if (events[e] === EV_WRECK) {
        const victim = events[e + 1]; P[victim].died = P[victim].hurt = true;
        if (by[victim] >= 0 && by[victim] !== victim) kill(by[victim], victim);
      }
      by.fill(-1);
      for (let e = 0; e < events.length; e += 3) {
        const kind = events[e], i = events[e + 1], p = P[i]; if (kind === EV_FINISH) fin[i] = 1;
        if ((kind !== EV_LAP && kind !== EV_FINISH) || !human(i)) continue;
        const place = race.place[i], lap = p.lap = kind === EV_LAP ? events[e + 2] : race.laps + 1, drove = drives(i);
        if (drove && place === 0) p.lead++;
        if (drove && lap === 2 && !p.hurt) p.mask |= CLEAN;
        if (kind === EV_LAP) { p.place = drove ? place : -1; continue; }
        p.done = true;
        if (p.lead >= race.laps) p.mask |= LEAD;
        if (p.place - place >= n - 1 && n > 1) p.mask |= BREAK;
        if (!p.died) p.mask |= ALIVE;
        if (drove && p.auto <= AUTO_MAX) out.push([i, p.mask]);
      }
      return out;
    }
  };
}
