// Server match loop for one race.
import {
  validLevel, raceMake, raceStep, botKeys, raceSave, raceEvents, raceLap,
  IN_ACCEL, IN_BACK, IN_BRAKE, IN_BOOST, IN_FIRE, IN_MINE, SIM_HZ, raceQSize, raceSaveQ, RACE_COUNT, CAR_N, C_FIN, C_LAPS, EV_WRECK, INPUT_MAX, DRIVER_BYTES
} from './sim.mjs';
import { scoreMake } from './score.mjs';

const playerButtons = IN_ACCEL | IN_BACK | IN_BRAKE | IN_BOOST | IN_FIRE | IN_MINE, heldButtons = IN_ACCEL | IN_BACK | IN_BRAKE;
// ticks: held controls on a gap, autopilot on silence, race end after the first finisher, limit per lap
export const HOLD_TICKS = 12, AUTO_TICKS = SIM_HZ, AFTER_FIRST = 60 * SIM_HZ, LAP_LIMIT = 240 * SIM_HZ, QUEUE_MAX = INPUT_MAX;
export { DRIVER_BYTES };

export function createServerMatch(settings) {
  if (!validLevel(settings.level)) throw new RangeError('Server must choose a valid difficulty');
  const race = raceMake({ ...settings, money: false }), n = race.n;
  const buttons = new Uint8Array(n), steer = new Int8Array(n), levels = new Uint8Array(n).fill(255), keys = [0, 0], prev = new Float64Array(race.cars.length);
  // per slot: waiting samples, the last used one, ticks without input, binding generation
  const qSeq = new Uint32Array(n * QUEUE_MAX), qBtn = new Uint8Array(n * QUEUE_MAX), qSteer = new Int8Array(n * QUEUE_MAX), qLevel = new Uint8Array(n * QUEUE_MAX), qAt = new Uint8Array(n), qN = new Uint8Array(n);
  const ack = new Uint32Array(n), seen = new Uint8Array(n), lastBtn = new Uint8Array(n), lastSteer = new Int8Array(n), lastLevel = new Uint8Array(n).fill(255), silent = new Uint32Array(n).fill(AUTO_TICKS), gen = new Uint32Array(n);
  const score = settings.score ? scoreMake(race) : null;
  let scored = [];
  const events = [], limit = RACE_COUNT + race.laps * LAP_LIMIT;
  let deadline = Infinity, over = false, state = null;
  const emit = (kind, slot, value) => { if (kind >= EV_WRECK) events.push(kind, slot, value); };

  // One sample for one tick from the connection bound to the slot.
  const push = (slot, seq, b, s, l = 255) => {
    if (!Number.isInteger(seq) || seq < 0 || seq > 0xffffffff || !Number.isInteger(b) || b < 0 || (b & ~playerButtons) ||
        !Number.isInteger(s) || s < -127 || s > 127 || !Number.isInteger(l) || l < 0 || l > 255) return false;
    if (seen[slot] && seq <= (qN[slot] ? qSeq[slot * QUEUE_MAX + (qAt[slot] + qN[slot] - 1) % QUEUE_MAX] : ack[slot])) return false; // old or repeated
    if (qN[slot] === QUEUE_MAX) { qAt[slot] = (qAt[slot] + 1) % QUEUE_MAX; qN[slot]--; } // full: drop the oldest
    const at = slot * QUEUE_MAX + (qAt[slot] + qN[slot]++) % QUEUE_MAX;
    qSeq[at] = seq; qBtn[at] = b; qSteer[at] = s; qLevel[at] = l; seen[slot] = 1;
    return true;
  };

  return Object.freeze({
    slots: n,
    get tick() { return race.tick; },
    get over() { return over; },
    // [slot, award mask] of the people who finished on the last step
    get scored() { return scored; },
    // Bind a human slot to a new connection, return its input function.
    bind(slot) {
      if (!Number.isInteger(slot) || slot < 0 || slot >= n || race.bot[slot]) return null;
      const mine = ++gen[slot]; qN[slot] = 0; seen[slot] = 0; // clear the old connection's data
      return (seq, b, s, l) => mine === gen[slot] && push(slot, seq, b, s, l);
    },
    unbind(slot) { if (slot >= 0 && slot < n && !race.bot[slot]) { gen[slot]++; qN[slot] = 0; silent[slot] = AUTO_TICKS; } },
    // One tick. Returns the final events as [kind, slot, value, ...], valid until the next step.
    step() {
      events.length = 0; scored = []; if (over) return events;
      for (let i = 0; i < n; i++) {
        if (!race.bot[i] && qN[i]) {
          const at = i * QUEUE_MAX + qAt[i]; qAt[i] = (qAt[i] + 1) % QUEUE_MAX; qN[i]--;
          ack[i] = qSeq[at]; buttons[i] = lastBtn[i] = qBtn[at]; steer[i] = lastSteer[i] = qSteer[at]; levels[i] = lastLevel[i] = qLevel[at]; silent[i] = 0; race.auto[i] = 0;
          continue;
        }
        if (!race.bot[i] && ++silent[i] <= HOLD_TICKS) { buttons[i] = lastBtn[i] & heldButtons; steer[i] = lastSteer[i]; levels[i] = lastLevel[i]; continue; }
        if (!race.bot[i] && silent[i] < AUTO_TICKS) { buttons[i] = steer[i] = 0; continue; }
        if (!race.bot[i]) { race.auto[i] = 1; silent[i] = AUTO_TICKS; }
        botKeys(race, i, keys); buttons[i] = keys[0]; steer[i] = keys[1]; levels[i] = 255;
      }
      prev.set(race.cars);
      raceStep(race, buttons, steer, levels);
      raceEvents(race, prev, -1, emit);
      if (score) scored = score.step(events);
      // race end: every human finished, a minute after the first finisher, or the limit
      let humans = true, any = false;
      for (let i = 0; i < n; i++) { const f = race.cars[i * CAR_N + C_FIN] >= 0; any ||= f; if (!f && !race.bot[i]) humans = false; }
      if (any && deadline === Infinity) deadline = race.tick + AFTER_FIRST;
      over = humans || race.tick >= deadline || race.tick >= limit;
      return events;
    },
    // Race state bytes for the clients, valid until the next call.
    state() { return (state = raceSave(race, state)); },
    // the network state, raceSaveQ
    qSize: raceQSize(race), q(out) { return raceSaveQ(race, out); },
    // Per slot: last used input number (4 bytes), waiting samples, buttons and steer of this tick.
    drivers(out = new Uint8Array(n * DRIVER_BYTES)) {
      const v = new DataView(out.buffer, out.byteOffset, out.byteLength);
      for (let i = 0; i < n; i++) { const a = i * DRIVER_BYTES; v.setUint32(a, ack[i], true); out[a + 4] = qN[i]; out[a + 5] = buttons[i]; out[a + 6] = steer[i] & 255; out[a + 7] = levels[i]; }
      return out;
    },
    // the leader's lap, from 1
    lap() { let l = 1; for (let i = 0; i < n; i++) l = Math.max(l, race.cars[i * CAR_N + C_LAPS]); return Math.min(l, race.laps); },
    // Finishers by time, then the others by distance covered.
    result() {
      const C = race.cars, order = Array.from({ length: n }, (_, i) => i), fin = (i) => C[i * CAR_N + C_FIN];
      order.sort((a, b) => (fin(a) >= 0 ? (fin(b) >= 0 ? fin(a) - fin(b) || a - b : -1) : fin(b) >= 0 ? 1 : raceLap(race, b) - raceLap(race, a) || a - b));
      return order.map((slot) => ({ slot, time: fin(slot) >= 0 ? fin(slot) : -1, bot: !!race.bot[slot] }));
    },
    snapshot() {
      return {
        level: race.level, tick: race.tick, cars: race.cars.slice(), place: race.place.slice(),
        mines: race.mines.slice(), shots: race.shots.slice(), items: race.items.slice()
      };
    }
  });
}
