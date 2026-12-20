// Campaign replay recorder: node test/replay.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { performance } from 'node:perf_hooks';
import * as S from '../../server/sim.mjs';

const source = readFileSync(new URL('../src/replay.js', import.meta.url), 'utf8');
const R = runInNewContext(source + '\n({ replayStart, replayTick, replayTake, replayRest, replayBeats, replayPlayer, on: () => replayRec })', { ...S, Math, Float32Array, Uint8Array, Int32Array, simTime:0, sceneDraw(){}, combatEar(){}, carSit(){} });
const { CAR_N, RACE_COUNT } = S;
// A campaign-like race with the autopilot for the player. after: steps driven past the finish.
function drive(p, seed, { skill = 2, quit = 0, after = 130, place = -1 } = {}) {
  const track = S.trackMake(seed, p, p & 1), types = S.CAR_TYPES.map((c, i) => i).filter((i) => S.carOn(i, p) && S.CAR_TYPES[i].id !== 'mustang');
  const desc = Array.from({ length: 6 }, (_, i) => ({ type: types[(i + seed) % types.length], driver: i ? i + 3 : 0 })), setup = { desc, paint: [0, 1, 2, 3, 4, 5] };
  const r = S.raceMake({ track, cars: 6, laps: 2, seed, level: skill, desc, bots: [0, 1, 1, 1, 1, 1], grid: [5, 0, 1, 2, 3, 4], money: true }), B = new Uint8Array(6), T = new Int8Array(6), o = [0, 0], prev = r.cars.slice();
  let ms = 0, top = 0, booms = [], clips = [], line = null, left = after; R.replayStart(r, setup);
  while (r.tick < 60 * 500 && !(quit && r.tick >= quit) && (r.cars[S.C_FIN] < 0 || left-- > 0)) {
    // A mine left behind can wreck an opponent during the recorded tail.
    if (r.cars[S.C_FIN] >= 0 && r.tick === r.cars[S.C_FIN] + 1) r.onWreck(0, 1);
    prev.set(r.cars); for (let i = 0; i < 6; i++) { S.botKeys(r, i, o); B[i] = o[0]; T[i] = o[1]; }
    S.raceStep(r, B, T); if (R.on()) { const a = performance.now(); R.replayTick(prev); const d = performance.now() - a; ms += d; top = Math.max(top, d); }
    if (r.tick >= RACE_COUNT) S.raceEvents(r, prev, -1, (e, i) => { if (e === S.EV_SHOT_BOOM || e === S.EV_MINE_BOOM) booms.push([r.tick, e, i].join()); });
    if (r.cars[S.C_FIN] === r.tick) { line = r.cars.slice(); if (place >= 0) r.place[0] = place; R.replayTake(p, p & 1, 7, (c) => clips.push(c)); }
  }
  return { r, track, ms: ms / r.tick, top, booms, clips, line };
}
const kinds = {}; let saved = 0;
for (let p = 0; p < S.PLANETS.length; p++) for (const seed of [11, 4242]) {
  const { r, track, ms, top, booms, clips, line } = drive(p, seed + p, { place: (p + seed) % 3 }), fin = r.cars[S.C_FIN], [first, clip] = clips;
  assert.equal(R.on(), null); assert.equal(clips.length, 2); saved++; kinds[clip.event] = (kinds[clip.event] || 0) + 1;
  const n = clip.ticks.length, w = clip.cars.length / n / 6, at = clip.ticks.indexOf(fin);
  assert.equal(w, clip.fields.car.reduce((a, f) => a + f[1], 0));
  // 18 s before the line, the crossing step itself, 2 s after it; the first clip ends at the line.
  for (const c of clips) { assert.equal(c.fin, fin); assert(fin - c.start <= 1080 && fin - c.start > 1077); }
  assert.equal(first.end, fin); assert.equal(clip.end, fin + 120); assert(at > 0); assert(R.replayBeats(clip, first) && !R.replayBeats(first, clip));
  for (let i = 0; i < 6; i++) for (let k = 0; k < 7; k++) assert.equal(clip.cars[at * 6 * w + i * w + k], Math.fround(line[i * CAR_N + k]));
  assert(clip.events.some((e) => e[0] === fin && e[1] === S.EV_FINISH && e[2] === 0));
  for (let k = 1; k < n; k++) assert(clip.ticks[k] > clip.ticks[k - 1] && clip.ticks[k] - clip.ticks[k - 1] <= 3);
  assert(clip.moment >= clip.start && clip.moment <= fin);
  assert.equal(clip.score, first.score);
  assert.equal(clip.moment, first.moment);
  // Every blast of the window is in the list, at its own step.
  const want = booms.filter((b) => +b.split(',')[0] > clip.start && +b.split(',')[0] <= clip.end);
  assert.deepEqual([...clip.events].filter((e) => e[1] === S.EV_SHOT_BOOM || e[1] === S.EV_MINE_BOOM).map((e) => e.slice(0, 3).join()), want);
  const copy = structuredClone(clip); assert.equal(copy.track.hash, track.hash); assert.deepEqual(copy.types, [...clip.desc].map((d) => S.CAR_TYPES[d.type].id));
  const player=R.replayPlayer(clip), views=new Set();
  let seconds=0, tripod, lineFrames=0;
  do {
    const active=player.frame(1/30,true), e=player.eye;
    seconds+=1/30;
    views.add(player.view());
    if (player.view() === 'line') {
      tripod ??= { ...e };
      assert.deepEqual({ ...e }, tripod);
      lineFrames++;
    }
    assert(Object.values(e).every(Number.isFinite));
    assert(e.fov>.2 && e.fov<1.4);
    assert(Math.hypot(e.ex-e.tx,e.ey-e.ty)>2);
    if(!active) break;
  } while(seconds<24);
  assert(seconds>20.3 && seconds<22);
  assert(lineFrames > 30);
  assert(views.size>=5 && views.has('orbit'));
  assert.equal(player.race.cars[S.C_FIN],fin);
  // Eight-second run-in from an older save, without a post-finish tail.
  const short = R.replayPlayer({ ...first, start: fin - 8 * S.SIM_HZ });
  let playing = true;
  for (let i = 0; playing && i < 330; i++) playing = short.frame(1/30, true);
  assert(!playing);
  assert.equal(short.time(), 9);
  assert.equal(short.view(), 'line');
  console.log(`planet ${p + 1}: place ${clip.place}, ${clip.event} vs ${clip.rival}, score ${clip.score.toFixed(1)}, blasts ${want.length}; recording ${ms.toFixed(4)} ms a step, longest ${top.toFixed(1)}`);
}
console.log('PASS Clips hold 18 s before the finish, the crossing and 2 s after it', JSON.stringify(kinds));
{ // Leaving right after the line still gives the whole clip.
  const { r, clips } = drive(0, 11, { after: 0, place: 0 }); assert.equal(clips.length, 1); R.replayRest(); assert.equal(clips.length, 2); assert.equal(clips[1].end, r.cars[S.C_FIN] + 120); assert.equal(R.on(), null); R.replayRest();
  const b = drive(0, 11, { after: 5, place: 0 }); R.replayStart({}, null); assert.equal(b.clips.length, 2); console.log('PASS Leaving early completes the clip');
}
// Nothing is kept from a race given up, a race outside the campaign, or a place below the podium.
const none = () => assert.fail('kept');
drive(0, 5, { quit: 60 * 40 }); R.replayTake(0, 0, 7, none); assert.equal(R.on(), null);
assert.equal(drive(0, 11, { place: 3 }).clips.length, 0);
R.replayStart({}, null); assert.equal(R.on(), null); R.replayTake(0, 0, 7, none);
console.log('PASS Nothing is kept from races given up or outside the campaign');
const beats = (a, b) => R.replayBeats({ start: 0, end: 600, ...a }, b && { start: 0, end: 600, ...b });
assert(beats({ place: 2, score: 0 }, null)); assert(beats({ place: 1, score: 1 }, { place: 2, score: 20 })); assert(!beats({ place: 3, score: 20 }, { place: 2, score: 1 })); assert(beats({ place: 1, score: 6 }, { place: 1, score: 5 })); assert(!beats({ place: 1, score: 5 }, { place: 1, score: 5 }));
console.log('PASS The place decides first, then the score, an equal clip stays');
