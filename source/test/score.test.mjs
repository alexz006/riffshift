// Quick Race awards on made-up steps: every condition, autopilot, people as victims.
import * as S from '../../server/sim.mjs';
import { scoreMake, pointsOf, AUTO_MAX, KILL_GAP } from '../../server/score.mjs';

let bad = 0; const check = (ok, name, note = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${note ? '  ' + note : ''}`); if (!ok) bad++; };
const { AWARDS, EV_WRECK, EV_LAP, EV_FINISH, CAR_N, C_KNOCK, RACE_COUNT } = S;
// slots 0 and 1 are people, the rest bots. plan(step) plays the race, result: mask of slot 0 or null
function run(plan, { laps = 3, n = 8, humans = 2 } = {}) {
  const race = { n, laps, tick: RACE_COUNT, bot: Array.from({ length: n }, (_, i) => +(i >= humans)), auto: new Uint8Array(n), cars: new Float64Array(n * CAR_N), place: Array.from({ length: n }, (_, i) => i) };
  const score = scoreMake(race); let mask = null;
  const step = (events = [], ticks = 1) => { race.tick += ticks; for (const [i, m] of score.step(events)) if (i === 0) mask = m; race.cars.fill(0); };
  const kill = (owner, victim) => { race.onWreck(owner, victim); step([EV_WRECK, victim, 0]); };
  const lap = (v, place) => { race.place[0] = place; step([EV_LAP, 0, v]); }, finish = (place) => { race.place[0] = place; step([EV_FINISH, 0, race.tick]); };
  plan({ race, step, kill, lap, finish, hurt: () => { race.cars[C_KNOCK] = 5; step(); } });
  return mask;
}
const names = (mask) => mask === null ? 'none' : AWARDS.filter((_, i) => mask >> i & 1).map((a) => a[0]).join() || 'empty';
const is = (plan, want, name, opts) => { const got = names(run(plan, opts)); check(got === want, name, got); };
const dull = (r) => { r.hurt(); r.lap(2, 3); r.lap(3, 3); }; // two laps that earn nothing
const dead = (r) => r.step([EV_WRECK, 0, 0]);

check(AWARDS.map((a) => a[1]).join() === '400,800,1500,1000,800,400,700,400' && pointsOf(255) === 6000 && pointsOf(0) === 0, 'rewards are those of achievment.xml');
is((r) => { dead(r); dull(r); r.finish(3); }, 'empty', 'a plain finish earns nothing');
is((r) => { dull(r); r.finish(3); }, 'survival', 'no wreck and no fall');
is((r) => { r.race.onFall(0); dull(r); r.finish(3); }, 'empty', 'a fall takes survival');
is((r) => { r.lap(2, 3); r.hurt(); dead(r); r.lap(3, 3); r.finish(3); }, 'bulletProf', 'a first lap without damage');
is((r) => { r.race.onFall(0); r.lap(2, 3); r.lap(3, 3); r.finish(3); }, 'empty', 'a fall ends the clean first lap');
is((r) => { r.race.cars[C_KNOCK] = 1; r.lap(2, 3); r.lap(3, 3); r.finish(3); }, 'survival', 'damage on the tick of the line counts for the lap behind');
is((r) => { r.hurt(); dead(r); r.lap(2, 0); r.lap(3, 0); r.finish(0); }, 'megaRacer', 'first at every line');
is((r) => { r.hurt(); dead(r); r.lap(2, 0); r.lap(3, 1); r.finish(0); }, 'empty', 'second at one line is no megaRacer');
is((r) => { r.hurt(); dead(r); r.lap(2, 7); r.lap(3, 7); r.finish(0); }, 'breakRacer', 'last to first on the last lap');
is((r) => { r.hurt(); dead(r); r.lap(2, 7); r.lap(3, 6); r.finish(0); }, 'empty', 'seventh to first is not enough');
is((r) => { r.kill(0, 2); dead(r); dull(r); r.finish(3); }, 'firstBlood', 'the first wreck of the race');
is((r) => { r.kill(3, 2); r.kill(0, 4); dead(r); dull(r); r.finish(3); }, 'empty', 'a bot may take the first wreck');
is((r) => { r.kill(3, 2); r.kill(0, 4); r.step([], KILL_GAP - 2); r.kill(0, 5); dead(r); dull(r); r.finish(3); }, 'doubleKill', 'two wrecks 239 ticks apart');
is((r) => { r.kill(3, 2); r.kill(0, 4); r.step([], KILL_GAP - 1); r.kill(0, 5); dead(r); dull(r); r.finish(3); }, 'empty', 'two wrecks 240 ticks apart, as in rrr3d');
for (const v of [1, 2]) is((r) => { r.step([EV_FINISH, v, r.race.tick]); r.kill(0, v); dead(r); dull(r); r.finish(3); }, 'empty', (v === 1 ? 'a person' : 'a bot') + ' past the finish is no prey');
is((r) => { r.race.onWreck(0, 2); r.step([EV_WRECK, 2, 0, EV_FINISH, 2, r.race.tick]); dead(r); dull(r); r.finish(3); }, 'firstBlood', 'a wreck on the tick of the finish counts');
is((r) => { r.hurt(); dead(r); r.lap(2, 7); r.race.auto[0] = 1; r.lap(3, 7); r.race.auto[0] = 0; r.finish(0); }, 'empty', 'last at the last lap on autopilot is no breakaway');
is((r) => { r.kill(3, 2); for (const v of [4, 5, 6]) r.kill(0, v); dead(r); dull(r); r.finish(3); }, 'doubleKill,tripleKill', 'three in a row pay both, as in rrr3d');
is((r) => { r.kill(3, 2); for (const v of [4, 5, 6, 4, 5]) { r.kill(0, v); r.step([], KILL_GAP); } dead(r); dull(r); r.finish(3); }, 'devastator', 'five wrecks in a race');
is((r) => { r.kill(3, 2); r.race.onWreck(0, 4); r.step(); r.step([EV_WRECK, 4, 0]); dead(r); dull(r); r.finish(3); }, 'empty', 'a car saved by a repair on the same step is no wreck');
is((r) => { r.race.onWreck(3, 4); r.race.onWreck(0, 4); r.step([EV_WRECK, 4, 0]); dead(r); dull(r); r.finish(3); }, 'firstBlood', 'the last of two hits takes the wreck');
is((r) => { r.kill(3, 2); for (let k = 0; k < 5; k++) r.kill(0, 1); dead(r); dull(r); r.finish(3); }, 'empty', 'one person counts once a race');
is((r) => { r.race.auto[1] = 1; r.kill(0, 1); dead(r); dull(r); r.finish(3); }, 'empty', 'a car on autopilot is no prey');
is((r) => { r.race.auto[0] = 1; r.kill(0, 2); r.lap(2, 0); r.race.auto[0] = 0; dead(r); r.lap(3, 0); r.finish(0); }, 'empty', 'nothing is earned on autopilot');
for (const [ticks, want] of [[AUTO_MAX, 'empty'], [AUTO_MAX + 1, 'none']]) is((r) => { dead(r); r.race.auto[0] = 1; for (let i = 0; i < ticks; i++) r.step(); r.race.auto[0] = 0; dull(r); r.finish(3); }, want, `${ticks} ticks of autopilot`);
is((r) => { dead(r); dull(r); r.race.auto[0] = 1; r.finish(3); }, 'none', 'the autopilot crosses the line for nobody');
is((r) => { dull(r); r.finish(3); r.kill(0, 2); r.finish(3); }, 'survival', 'nothing is added after the own finish');
// whole simulated race: reported wrecks match the real ones
{
  const track = S.trackMake(977, 0), n = 8, race = S.raceMake({ track, seed: 7, cars: n, laps: 3, level: 2, desc: S.rivalCars(0, n, 7).map((type) => ({ type })), bots: Array(n).fill(1), grid: [...Array(n).keys()], money: false });
  const b = new Uint8Array(n), s = new Int8Array(n), k = [0, 0]; let told = 0, wrecks = 0, stray = 0, by = new Set();
  race.onWreck = (owner, victim) => { by.add(victim); if (owner === victim || owner < 0) stray++; };
  for (let t = 0; t < 14000; t++) {
    for (let i = 0; i < n; i++) { S.botKeys(race, i, k); b[i] = k[0]; s[i] = k[1]; }
    const prev = race.cars.slice(); by.clear(); S.raceStep(race, b, s);
    S.raceEvents(race, prev, -1, (kind, i) => { if (kind === EV_WRECK) { wrecks++; if (by.has(i)) told++; } });
  }
  check(told > 5 && told <= wrecks && !stray, 'the simulation names the owner of a wreck', `${told} of ${wrecks}`);
}
console.log(bad ? bad + ' FAILED' : 'score: all passed'); process.exit(bad ? 1 : 0);
