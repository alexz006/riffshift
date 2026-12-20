// Verify the edit against the actual game simulation, including weapon slots.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as S from '../../server/sim.mjs';

const source = ['replay','trailer'].map(name =>
  readFileSync(new URL('../src/'+name+'.js', import.meta.url), 'utf8')).join('\n');
const { TRAILER_REELS, trailerFilm, trailerCamera } = runInNewContext(
  source+'\n({TRAILER_REELS,trailerFilm,trailerCamera})', {...S, setTimeout, carSit(){}});
assert.deepEqual(Array.from(TRAILER_REELS, r => r.planet).sort(), S.PLANETS.map((_,i)=>i));
let slowShots = 0;
for (const [index,reel] of TRAILER_REELS.entries()) {
  const film = await trailerFilm(reel), r = film.race, camera = {yaw:0};
  let last = 0;
  for (const [j,[begin,offset,rate,slot,view,projectile=0]] of reel.shots.entries()) {
    const end = reel.shots[j+1]?.[0] ?? TRAILER_REELS[index+1]?.start ?? 56;
    let gap = false, boom = false, wreck = false;
    if (rate !== 1) {
      assert.equal(view,'jump');
      assert(rate > 0 && rate < 1);
      slowShots++;
    }
    for (let frame=0; frame<Math.round((end-begin)*30); frame++) {
      const tick = S.RACE_COUNT+(offset+frame/30*rate)*S.SIM_HZ;
      assert(tick>last && tick<film.clip.end);
      last=tick;
      const target = reel.planet===2 ? 2*S.CAR_N : 0;
      const life = r.cars[target+S.C_LIFE];
      film.sample(tick,rate/30,!frame);
      const eye = trailerCamera(r,slot,view,frame/30/(end-begin),1/30,!frame,camera,projectile);
      assert(Object.values(eye).every(Number.isFinite));
      const o = slot*S.CAR_N;
      if (view==='jump') {
        assert(!(r.cars[o+S.C_FLAGS]&1),'slow motion only in flight');
        gap ||= r.track.gap[r.cars[o+S.C_TILE]] === 7;
        assert(eye.ez-eye.tz>S.TRACK_WALL,'jump camera clears the barrier');
      }
      wreck ||= r.cars[o+S.C_DEAD]>0 && r.cars[o+S.C_LIFE]<=0;
      if (view==='rocket'||view==='trap') {
        const age = view==='rocket' ? r.shots[projectile*S.SHOT_N+S.S_T] : r.mines[S.M_T];
        if (!frame) assert(age>0);
        if (view==='rocket' && [1,2].includes(reel.planet) && !boom && age<0) {
          assert(r.cars[target+S.C_LIFE]<life,'the tracked projectile damages the target');
          assert(Math.hypot(eye.tx-r.cars[target],eye.ty-r.cars[target+1])<3,'impact stays on the car');
        }
        boom ||= age<0;
      }
    }
    if (view==='jump') assert(gap,'the jump crosses a gap in the road');
    if (view==='blast') assert(wreck,'the featured car explodes');
    if (view==='rocket'||view==='trap') assert(boom);
    if (view==='finish') assert(r.cars[slot*S.CAR_N+S.C_FIN]>0);
  }
  console.log('PASS',reel.planet,reel.shots.length,'shots');
}
assert.equal(slowShots,1);
