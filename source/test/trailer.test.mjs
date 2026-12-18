// Verify the edit against the actual game simulation, including weapon slots.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as S from '../../server/sim.mjs';

const source = ['replay','trailer'].map(name =>
  readFileSync(new URL('../src/'+name+'.js', import.meta.url), 'utf8')).join('\n');
const { TRAILER_REELS, trailerFilm, trailerCamera } = runInNewContext(
  source+'\n({TRAILER_REELS,trailerFilm,trailerCamera})', {...S, setTimeout, carSit(){}});
for (const [index,reel] of TRAILER_REELS.entries()) {
  const film = await trailerFilm(reel), r = film.race, camera = {yaw:0};
  let last = 0;
  for (const [j,[begin,offset,rate,slot,view]] of reel.shots.entries()) {
    const end = reel.shots[j+1]?.[0] ?? TRAILER_REELS[index+1]?.start ?? 56;
    let air = 0, boom = false;
    for (let frame=0; frame<Math.round((end-begin)*30); frame++) {
      const tick = S.RACE_COUNT+(offset+frame/30*rate)*S.SIM_HZ;
      assert(tick>last && tick<film.clip.end);
      last=tick;
      film.sample(tick,rate/30,!frame);
      const eye = trailerCamera(r,slot,view,frame/30/(end-begin),1/30,!frame,camera);
      assert(Object.values(eye).every(Number.isFinite));
      if (view==='jump' && (r.cars[slot*S.CAR_N+S.C_FLAGS]&1)) {
        assert(eye.ez-eye.tz>S.TRACK_WALL,'jump camera clears the barrier on landing');
      }
      if (!(r.cars[slot*S.CAR_N+S.C_FLAGS]&1)) air++;
      if (view==='rocket'||view==='trap') {
        const age = view==='rocket' ? r.shots[S.S_T] : r.mines[S.M_T];
        if (!frame) assert(age>0);
        boom ||= age<0;
      }
    }
    if (view==='jump') assert(air>30);
    if (view==='rocket'||view==='trap') assert(boom);
    if (view==='finish') assert(r.cars[slot*S.CAR_N+S.C_FIN]>0);
  }
  console.log('PASS',reel.planet,reel.shots.length,'shots');
}
