import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as sim from '../../server/sim.mjs';

// Run the client rules with a controllable audio clock and synthetic race events.
const played = [], AC = {
  currentTime: 0,
  createGain: () => ({ connect() {}, gain: { setValueAtTime() {}, linearRampToValueAtTime() {} } }),
  createBufferSource: () => ({ connect() {}, stop() {}, start() { played.push(this.buffer); } })
};
const ctx = { ...sim, AC, aMaster: {}, optSound: true, optVol: { all: 1, voice: 1 }, Math: { ...Math, random: () => 0, round: Math.round, floor: Math.floor } };
const { voiceNew, bank, names, rules, step, reveals } = runInNewContext(
  readFileSync(new URL('../src/commentator.js', import.meta.url), 'utf8') +
  '\n({voiceNew, bank:voiceBank, names:voiceNames, rules:voiceRules, step:prev=>voiceRace.tick(prev), reveals:()=>voiceRace.reveals})', ctx);
for (const name of names) bank.set('names/' + name, { buffer: name, length: .5, offset: 0 });
for (const rule of Object.values(rules)) for (const clip of rule[3].replaceAll('*', '').split(' ')) {
  bank.set('lines/' + clip, { buffer: clip, length: 1, offset: 0 });
}
assert.equal(bank.size, 43);
let r, C, prev;
function reset(n = 1, driver = 6) {
  played.length = 0;
  C = new Float64Array(sim.CAR_N * n);
  C[sim.C_LIFE] = 100;
  C[sim.C_FIN] = -1;
  prev = C.slice();
  r = { cars: C, n, life: [100], laps: 3, tick: sim.RACE_COUNT, place: Array.from({length:n}, (_, i) => i),
    desc: Array.from({length:n}, () => ({driver})) };
  voiceNew(r);
}
function advance(ticks = 1) {
  while (ticks--) { r.tick++; AC.currentTime += sim.SIM_DT; step(prev); prev.set(C); }
}
for (const n of [1, 2, 3, 4, 6, 8]) {
  reset(n);
  r.place.reverse();
  C[sim.C_FIN] = r.tick;
  advance(3);
  const count = n === 1 ? 0 : Math.min(n, 3);
  const expected = ['win','second','third'].slice(0, count);
  if (n > 3) expected.push('last');
  assert.deepEqual(played, expected.flatMap(k => ['katrina', k]));
  assert.deepEqual([...reveals()], [.08, 2.08, 4.08].slice(0, count));
}
reset(3);
ctx.optVol.voice = 0;
C[sim.C_FIN] = r.tick;
advance();
assert.equal(reveals().length, 0);
assert.deepEqual(played, []);
ctx.optVol.voice = 1;
// Player finishes fifth, results follow the podium.
reset(6);
r.desc = [6, 5, 4, 9, 7, 11].map(driver => ({driver}));
r.place = [4, 2, 0, 5, 1, 3];
voiceNew(r);
C[sim.C_FIN] = r.tick;
advance(3);
assert.deepEqual(played, ['shredder', 'win', 'tarkin', 'second', 'viper', 'third', 'katrina', 'fifth', 'rift', 'last']);
for (const [i, line] of ['fourth', 'fifth', 'sixth', 'seventh'].entries()) {
  reset(8);
  r.place[0] = i + 3;
  r.place[i + 3] = 0;
  C[sim.C_FIN] = r.tick;
  advance(2);
  assert.deepEqual(played.slice(6), ['katrina', line, 'katrina', 'last']);
  assert.equal(reveals().length, 3);
}
reset(8);
C[sim.C_FIN] = r.tick;
advance();
assert.deepEqual(played.filter((_, i) => i % 2), ['win','second','third','last']);
reset();
r.tick = 0;
advance(5);
assert.deepEqual(played, ['start_1']);
reset();
C[sim.C_LAPS] = 3;
r.onCue('pickup', 0);
advance(2);
assert.deepEqual(played, ['last_lap']);
reset();
r.laps = 1;
C[sim.C_LAPS] = 1;
r.onCue('fire', 1);
advance();
assert.deepEqual(played, []);
C[sim.C_INV] = 1;
advance(5 * sim.SIM_HZ);
assert.deepEqual(played, ['wrong', 'lost']);
reset();
C[sim.C_LIFE] = 10;
r.onCue('ouch', 0);
advance();
assert.deepEqual(played, ['critical']);
for (const driver of [6, 1]) {
  reset(1, driver);
  prev[sim.C_FLAGS] = 1;
  C[sim.C_VZ] = 5;
  advance(sim.SIM_HZ);
  assert.deepEqual(played, driver === 6 ? ['wow'] : ['jump']);
}
reset(2);
r.desc[1].driver = 1;
r.place.reverse();
r.onCue('pad', 1);
advance(4 * sim.SIM_HZ);
r.onCue('pad', 0);
advance(11 * sim.SIM_HZ);
assert.deepEqual(played, ['blake', 'pad']);
r.onCue('pad', 0);
advance();
assert.deepEqual(played, ['blake', 'pad', 'pad']);
reset();
r.onCue('fire', 0);
advance();
r.onCue('pad', 0);
advance(4 * sim.SIM_HZ);
assert.deepEqual(played, ['fire']);
reset();
bank.delete('names/katrina');
r.onCue('mine', 0);
advance();
assert.deepEqual(played, ['mine']);
console.log('PASS announcer timing, priorities, driver names, missing audio and podium');
