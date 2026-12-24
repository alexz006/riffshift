// Off-road respawn on touch, wall knock turn: node test/ground.test.mjs
import * as S from '../../server/sim.mjs';
let bad = 0; const check = (name, ok, note = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (note !== '' ? '  ' + note : '')); if (!ok) bad++; };
const btn = new Uint8Array(8), steer = new Int8Array(8);
for (const seed of [20261207, 7, 1234]) {
  const tr = S.trackMake(seed);
  // Ignore stale manual reset commands while retaining stuck-bot recovery.
  {
    const race = S.raceMake({ track: tr, cars: 2, bots: [0, 1], seed });
    for (let i = 0; i < S.RACE_COUNT + 1; i++) S.raceStep(race, btn, steer);
    S.raceStep(race, [S.IN_RESET, S.IN_RESET], steer);
    check('reset is reserved for stuck bots', race.cars[S.C_DEAD] === 0 && race.cars[S.CAR_N + S.C_DEAD] > 0);
  }
  // ---- thrown over each wall at several places
  let deepest = 1e9, slowest = 0, back = 0, n = 0;
  for (const t of [10, 60, 110, 170, 230]) for (const side of [-1, 1]) {
    const race = S.raceMake({ track: tr, cars: 1, laps: 3, seed }), C = race.cars;
    for (let i = 0; i < S.RACE_COUNT + 5; i++) S.raceStep(race, btn, steer);
    const k = t % tr.n, ox = -tr.dy[k] * side, oy = tr.dx[k] * side; // across the road, outwards
    C[S.C_PX] = tr.px[k] + ox * (tr.hw + 6); C[S.C_PY] = tr.py[k] + oy * (tr.hw + 6); C[S.C_PZ] = tr.pz[k] + 4;
    C[S.C_VX] = ox * 25 + tr.dx[k] * 20; C[S.C_VY] = oy * 25 + tr.dy[k] * 20; C[S.C_VZ] = 3; C[S.C_LAST] = k; C[S.C_TILE] = -1;
    let steps = 0, low = 1e9;
    for (; steps < 600; steps++) {
      S.raceStep(race, btn, steer);
      if (C[S.C_TILE] >= 0) break;
      low = Math.min(low, C[S.C_PZ] - S.trackGround(tr, C[S.C_PX], C[S.C_PY]));
    }
    n++; if (C[S.C_TILE] >= 0) back++; slowest = Math.max(slowest, steps); deepest = Math.min(deepest, low);
  }
  check(`seed ${seed}: every car thrown off comes back`, back === n, `${back} of ${n}, the slowest after ${(slowest / 60).toFixed(2)} s`);
  check(`seed ${seed}: none sinks into the land`, deepest > -0.2, `lowest centre ${deepest.toFixed(2)} m above it`);
  // ---- left wall at 45 deg, 14 m/s: nose turn in that step
  { const race = S.raceMake({ track: tr, cars: 1, laps: 3, seed, springBorders: 0 }), C = race.cars;
    for (let i = 0; i < S.RACE_COUNT + 60; i++) S.raceStep(race, btn, steer);
    const k = C[S.C_TILE], a = Math.atan2(tr.dy[k], tr.dx[k]) + Math.PI / 4, yaw = () => { const x = C[S.C_QX], y = C[S.C_QY], z = C[S.C_QZ], w = C[S.C_QW]; return Math.atan2(2 * (x * y + w * z), 1 - 2 * (y * y + z * z)); };
    C[S.C_QX] = 0; C[S.C_QY] = 0; C[S.C_QZ] = Math.sin(a / 2); C[S.C_QW] = Math.cos(a / 2); C[S.C_VX] = Math.cos(a) * 14.1; C[S.C_VY] = Math.sin(a) * 14.1;
    let turned = 0, hit = false;
    for (let i = 0; i < 120 && !hit; i++) { const y0 = yaw(); S.raceStep(race, btn, steer); if (C[S.C_FLAGS] & 8) { hit = true; let d = yaw() - y0; d = Math.atan2(Math.sin(d), Math.cos(d)); turned = d * 180 / Math.PI; } }
    check(`seed ${seed}: a knock turns the nose from the wall by about 3 degrees`, hit && turned < -1.5 && turned > -4.5, `${turned.toFixed(2)} deg`); }
}
// The low Infernox barrier only catches chassis below its top.
{
  const track = S.trackMake(2442, 5, 1, S.TRACK_DEFAULT);
  const yaw = Math.atan2(track.dy[0], track.dx[0]);
  check('Infernox wall height', Math.abs(S.trackWallHeight(track)-1.1/3)<1e-8);
  S.CAR_TYPES.forEach(({name}, type) => {
    for (const side of [-1,1]) {
      const race = S.raceMake({track, cars:1, desc:[{type}]}), C = race.cars;
      const hit = lift => {
        S.carPlace(race, 0, 0, .5, side*(track.w[0]-race.desc[0].out[0]+.1));
        S.carSetEuler(C, 0, 0, 0, yaw + side*Math.PI/2);
        C[S.C_PZ] += lift;
        S.cbBasis(C, 0);
        return S.carWalls(race, 0, 0, false, 0);
      };
      const d = race.desc[0], below = d.restZ + d.z0 <= S.trackWallHeight(track);
      check(name+' Infernox wall '+side, hit(0) === below && !hit(.45));
    }
  });
  // Follow the full exit: the nose drops below rail height several steps
  // after crossing it. Only the normal fall recovery should return the car.
  for (const side of [-1,1]) {
    const drive = (type, speed) => {
      const race = S.raceMake({track, cars:1, desc:[{type}]}), C = race.cars;
      race.tick = S.RACE_COUNT + 180;
      const angle = yaw + side*Math.PI/4;
      S.carPlace(race, 0, 0, .5, side*(track.w[0]-4));
      S.carSetEuler(C, 0, 0, 0, angle);
      C[S.C_VX] = speed*Math.cos(angle);
      C[S.C_VY] = speed*Math.sin(angle);
      let fell = false;
      race.onFall = () => { fell = true; };
      for (let j=0; j<90 && !fell; j++) {
        S.raceStep(race, btn, steer);
        if (C[S.C_FLAGS]&8) return 'wall';
      }
      return fell ? 'fall' : 'timeout';
    };
    check('Monster X clears low rail at speed '+side, drive(6,35)==='fall');
    check('Monster X catches low rail at walking speed '+side, drive(6,5)==='wall');
    check('Aeroblade hits low rail at speed '+side, drive(2,35)==='wall');
  }
}
// A floor higher than the rail: the rail holds the tyres at a low speed into it, at a high one they mount it and the car goes over.
{
  // Use a level straight so a single fixed rail height applies to every contact.
  const track = S.trackMake(977, 5, 1, S.TRACK_DEFAULT), at = 343, top = track.pz[at] + S.trackWallHeight(track);
  check('rail test uses a level straight', track.pz.slice(at-2,at+12).every((z,i) =>
    Math.abs(z-track.pz[at]) < .05 && Math.abs(track.kap[at-2+i]) < .0001));
  const cross = (type, speed, deg, side, gas) => {
    const race = S.raceMake({track, cars:1, desc:[{type}]}), C = race.cars, d = race.desc[0];
    const angle = Math.atan2(track.dy[at], track.dx[at]) + side*deg*Math.PI/180;
    race.tick = S.RACE_COUNT + 180;
    S.carPlace(race, 0, at, .5, side*(track.w[at]-5));
    S.carSetEuler(C, 0, 0, 0, angle);
    C[S.C_VX] = speed*Math.cos(angle); C[S.C_VY] = speed*Math.sin(angle);
    let fell = false, jump = 0, sink = 0, hits = 0, tyre = 0;
    race.onFall = () => { fell = true; };
    for (let j=0; j<300 && !fell; j++) {
      const x0 = C[S.C_PX], y0 = C[S.C_PY], v0 = Math.hypot(C[S.C_VX], C[S.C_VY]);
      S.carStep(race, 0, gas ? S.IN_ACCEL : 0, 0); S.raceProgress(race, 0);
      if (fell) break;
      jump = Math.max(jump, Math.hypot(C[S.C_PX]-x0, C[S.C_PY]-y0) - v0/S.SIM_HZ);
      if (C[S.C_FLAGS]&8) hits++;
      const x = C[S.C_QX], y = C[S.C_QY], z = C[S.C_QZ], w = C[S.C_QW];
      for (let k=0; k<4; k++) {
        const bx = d.wx[k], by = d.wy[k], bz = d.wz - C[S.C_SUSP+k] - d.wheelR;
        const px = C[S.C_PX] + (1-2*(y*y+z*z))*bx + 2*(x*y-z*w)*by + 2*(x*z+y*w)*bz, py = C[S.C_PY] + 2*(x*y+z*w)*bx + (1-2*(x*x+z*z))*by + 2*(y*z-x*w)*bz;
        const over = side*S.trackSide(track, at, px, py) - track.w[at];
        if (over > .3 && over < .8) tyre = Math.max(tyre, top - (C[S.C_PZ] + 2*(x*z-y*w)*bx + 2*(y*z+x*w)*by + (1-2*(x*x+y*y))*bz));
      }
      for (let a=-4; a<=4; a++) for (let b=-4; b<=4; b++) {
        const bx = a/4*d.hx, by = b/4*d.hy, bz = d.z0;
        const px = C[S.C_PX] + (1-2*(y*y+z*z))*bx + 2*(x*y-z*w)*by + 2*(x*z+y*w)*bz, py = C[S.C_PY] + 2*(x*y+z*w)*bx + (1-2*(x*x+z*z))*by + 2*(y*z-x*w)*bz;
        const over = side*S.trackSide(track, at, px, py) - track.w[at];
        if (over > 0 && over < .25 && C[S.C_TILE] >= 0) sink = Math.max(sink, top - (C[S.C_PZ] + 2*(x*z-y*w)*bx + 2*(y*z+x*w)*by + (1-2*(x*x+y*y))*bz));
      }
    }
    return {fell, jump, sink, hits, tyre};
  };
  let bad = [], kept = [];
  for (const side of [-1,1]) for (const gas of [0,1]) for (const speed of [20,30,40]) for (const deg of [10,20,30,45,70]) {
    const r = cross(6, speed, deg, side, gas), into = speed*Math.sin(deg*Math.PI/180);
    if (into > 6 && into < 9) continue;
    if (into < 6 ? r.fell || r.jump > .15 : !r.fell || r.jump > .05 || r.sink > .15 || r.hits) bad.push(speed+'/'+deg+'/'+side+'/'+gas+' jump '+r.jump.toFixed(2)+' sink '+r.sink.toFixed(2)+' hits '+r.hits+(r.fell?'':' stays'));
    for (const type of [0,2,3]) if (cross(type, speed, deg, side, gas).fell) kept.push(S.CAR_TYPES[type].name+' '+speed+'/'+deg);
  }
  check('Monster X is held by the low rail below 6 m/s into it and goes over above 9 m/s, no pull back', !bad.length, bad.slice(0,4).join('; '));
  check('low cars stay behind the low rail', !kept.length, kept.slice(0,4).join('; '));
  const slow = cross(6, 5, 90, 1, 0);
  check('Monster X is held head-on at 5 m/s', !slow.fell && slow.hits > 0 && slow.jump < .15, 'jump '+slow.jump.toFixed(2)+' hits '+slow.hits);
  const deep = [[12,90],[20,30],[30,20],[40,15]].map(([speed, deg]) => Math.max(cross(6, speed, deg, 1, 0).tyre, cross(6, speed, deg, -1, 0).tyre));
  check('Monster X tyres roll on the top of the low rail', Math.max(...deep) < .15, deep.map(v => v.toFixed(2)).join(' '));
}
// Approach the same edge on the road and in flight. Once outside, the
// falling chassis passes below the rail before reaching the ground.
for (let planet=0; planet<S.PLANETS.length; planet++) {
  const track = S.trackMake(2442, planet, 1, S.TRACK_DEFAULT);
  for (const side of [-1,1]) {
    const drive = lift => {
      const race = S.raceMake({track, cars:1, desc:[{type:2}]}), C = race.cars;
      race.tick = S.RACE_COUNT + 180;
      const angle = Math.atan2(track.dy[0],track.dx[0]) + side*Math.PI/2;
      S.carPlace(race, 0, 0, .5, side*(track.w[0]-3));
      S.carSetEuler(C, 0, 0, 0, angle);
      C[S.C_PZ] += lift;
      C[S.C_VX] = 20*Math.cos(angle);
      C[S.C_VY] = 20*Math.sin(angle);
      let fell = false;
      race.onFall = () => { fell = true; };
      for (let j=0; j<120 && !fell; j++) {
        S.raceStep(race, btn, steer);
        if (C[S.C_FLAGS]&8) return 'wall';
      }
      return fell ? 'fall' : 'timeout';
    };
    const label = S.PLANETS[planet].name+' side '+side;
    check(label+' blocks ground impact', drive(0)==='wall');
    check(label+' allows fall after clearance', drive(S.trackWallHeight(track)+.65)==='fall');
  }
}
// Start with the nose flush against either wall on a flat straight.
{
  const track = S.trackMake(20261207), yaw = Math.atan2(track.dy[0], track.dx[0]);
  S.CAR_TYPES.forEach(({ name }, type) => {
    const advance = (side, angle, steer, throttle, seconds) => {
      const race = S.raceMake({ track, cars: 1, desc: [{ type }] }), C = race.cars;
      S.carPlace(race, 0, 0, .5, side * (track.w[0] - race.desc[0].out[0]));
      S.carSetEuler(C, 0, 0, 0, yaw + side * angle * Math.PI / 180);
      const x = C[S.C_PX], y = C[S.C_PY];
      for (let t = 0; t < seconds * S.SIM_HZ; t++) {
        S.carStep(race, 0, throttle, side * steer);
        C[S.C_HINT] = S.trackFind(track, C[S.C_PX], C[S.C_PY], C[S.C_PZ], C[S.C_HINT]);
      }
      return (C[S.C_PX] - x) * track.dx[0] + (C[S.C_PY] - y) * track.dy[0];
    };
    for (const side of [-1, 1]) {
      check(name + ' slides along wall ' + side + ' under throttle',
        [60, 90].every(angle => advance(side, angle, 0, S.IN_ACCEL, 2) > 1.5));
      check(name + ' follows steering at wall ' + side,
        advance(side, 90, -127, S.IN_ACCEL, 1) > .3 && advance(side, 90, 127, S.IN_ACCEL, 1) < -.3);
      check(name + ' stays put without throttle at wall ' + side, Math.abs(advance(side, 90, 0, 0, 2)) < .1);
    }
  });
}
// Driveable island ends with rounded corners, approached from either direction.
{
  const track = S.trackMake(2442, 3), first = track.isl.findIndex(h => h > 0), last = track.isl.lastIndexOf(S.ISLE_HW);
  check('island has full width through both ends', first >= 0 && last > first &&
    track.isl[first] === S.ISLE_HW && track.isl[last] === S.ISLE_HW &&
    track.isl.slice(first, last + 1).every(h => h >= S.ISLE_HW) && Math.max(...track.isl) > 4);
  // The long sides are walls: a side hit stays outside and on the road.
  const mid = first + 6, axis = Math.atan2(track.dy[mid],track.dx[mid]);
  for (const turn of [Math.PI/2, Math.PI/4]) for (const speed of [8,40]) {
    const failed = [];
    for (let type=0; type<S.CAR_TYPES.length; type++) for (const side of [-1,1]) {
      const r = S.raceMake({track,cars:1,desc:[{type}]}), C = r.cars, yaw = axis - side*turn;
      S.carPlace(r,0,mid,.5,side*8.5);
      S.carSetEuler(C,0,0,0,yaw);
      C[S.C_VX] = speed*Math.cos(yaw); C[S.C_VY] = speed*Math.sin(yaw);
      const z = C[S.C_PZ]; let outside = true;
      for (let t=0;t<150;t++) {
        S.carStep(r,0,S.IN_ACCEL,0);
        S.raceProgress(r,0);
        const i = C[S.C_HINT];
        if (i <= first || i >= last-1) break;
        outside &&= side*S.trackSide(track,i,C[S.C_PX],C[S.C_PY]) > Math.max(track.isl[i],track.isl[i+1]) && C[S.C_PZ]-z < .15;
      }
      if (!outside) failed.push(S.CAR_TYPES[type].name+' '+side);
    }
    check('island side stops the car '+[turn.toFixed(2),speed], !failed.length, failed.join(', '));
  }
  // One side on the deck and one on the road: the floor rests on the deck's edge.
  {
    const failed = [], dx = track.mx[first], dy = track.my[first];
    for (let type=0; type<S.CAR_TYPES.length; type++) for (const side of [-2.5,-1.8,1.8,2.5]) {
      const r = S.raceMake({track,cars:1,desc:[{type}]}), C = r.cars, d = r.desc[0];
      S.carPlace(r,0,first-1,.5,side);
      S.carSetEuler(C,0,0,0,Math.atan2(dy,dx));
      C[S.C_PX] = track.px[first]-dx*3-dy*side; C[S.C_PY] = track.py[first]-dy*3+dx*side;
      C[S.C_VX] = dx*12; C[S.C_VY] = dy*12;
      let held = 0, longest = 0;
      for (let t=0;t<240;t++) {
        S.carStep(r,0,0,0);
        S.raceProgress(r,0);
        const x=C[S.C_QX], y=C[S.C_QY], z=C[S.C_QZ], w=C[S.C_QW];
        const fx=[1-2*(y*y+z*z),2*(x*y+z*w),2*(x*z-y*w)], lx=[2*(x*y-z*w),1-2*(x*x+z*z),2*(y*z+x*w)], ux=[2*(x*z+y*w),2*(y*z-x*w),1-2*(x*x+y*y)];
        let deep = 0;
        for (let a=-4;a<=4;a++) for (let b=-4;b<=4;b++) {
          const p = [0,1,2].map(k => C[S.C_PX+k]+fx[k]*a/4*d.hx+lx[k]*b/4*d.hy+ux[k]*d.z0);
          if (S.trackRay(track,p[0],p[1],p[2]+3,0,0,-1,3,C[S.C_HINT])) deep = Math.max(deep,3-S.TR_HIT[0]);
        }
        held = deep > .35 ? held+1 : 0;
        longest = Math.max(longest,held);
      }
      if (longest > 60) failed.push(S.CAR_TYPES[type].name+' '+side+' '+longest);
    }
    check('island edge carries the floor', !failed.length, failed.join(', '));
  }
  // Leaving the deck over a side or an end keeps the nose down.
  for (const seed of [2442,42]) {
    const tr = S.trackMake(seed,3,1,S.TRACK_DEFAULT), at = tr.isl.findIndex(h => h > 0)+6, failed = [];
    for (let type=0; type<S.CAR_TYPES.length; type++) for (const side of [-1,1]) for (const speed of [12,40]) for (const turn of [0,.32,.6,1.3]) {
      const r = S.raceMake({track:tr,cars:1,desc:[{type}]}), C = r.cars, yaw = Math.atan2(tr.dy[at],tr.dx[at]) + side*turn;
      S.carPlace(r,0,at,.5,0);
      S.carSetEuler(C,0,0,0,yaw);
      C[S.C_VX] = speed*Math.cos(yaw); C[S.C_VY] = speed*Math.sin(yaw);
      let high = 0, held = 0, worst = 0;
      for (let t=0;t<150;t++) {
        S.carStep(r,0,S.IN_ACCEL,0);
        S.raceProgress(r,0);
        const pitch = Math.asin(2*(C[S.C_QW]*C[S.C_QY]-C[S.C_QX]*C[S.C_QZ]))*180/Math.PI;
        worst = Math.max(worst,pitch);
        held = pitch > 15 ? held+1 : 0;
        high = Math.max(high,held);
      }
      if (worst > 25 || high >= 30) failed.push([S.CAR_TYPES[type].name,side,speed,turn,worst.toFixed(1),high].join(' '));
    }
    check('island exit keeps the nose down '+seed, !failed.length, failed.slice(0,4).join(', '));
  }
  for (const dir of [1, -1]) {
    const i = dir > 0 ? first : last, dx = dir * track.mx[i], dy = dir * track.my[i];
    for (let type=0; type<S.CAR_TYPES.length; type++) {
      const r = S.raceMake({track,cars:1,desc:[{type}]}), C = r.cars;
      S.carPlace(r,0,i-dir,.5,0);
      S.carSetEuler(C,0,0,0,Math.atan2(dy,dx));
      C[S.C_PX] = track.px[i]-dx*3; C[S.C_PY] = track.py[i]-dy*3;
      C[S.C_VX] = dx*10; C[S.C_VY] = dy*10;
      let distance = -3, hit = false, above = false;
      for (let t=0; t<140 && !(above && C[S.C_FLAGS] & 1); t++) {
        S.carStep(r,0,S.IN_ACCEL,0);
        S.raceProgress(r,0);
        if (C[S.C_FLAGS] & 8) hit = true;
        distance = (C[S.C_PX]-track.px[i])*dx + (C[S.C_PY]-track.py[i])*dy;
        above ||= distance>=12 && C[S.C_PZ] > S.trackSheetZ(track,C[S.C_HINT],C[S.C_PX],C[S.C_PY])+S.TRACK_WALL;
      }
      check(S.CAR_TYPES[type].name + ' climbs island ' + dir,
        !hit && above && (C[S.C_FLAGS] & 1) && C[S.C_DEAD] === 0);
    }
    for (const side of [0, -1.8, 1.8, -2.5, 2.5, -3.5, 3.5, -5, 5]) {
      const race = S.raceMake({ track, cars: 1 }), C = race.cars;
      // One wheel on the rounded end at +/-2.5, diagonal entry over the ramp corner at +/-3.5.
      const diagonal = Math.abs(side) === 3.5, start = diagonal ? -1 : -3;
      const yaw = Math.atan2(dy, dx) - (diagonal ? Math.sign(side) * .28 : 0);
      S.carPlace(race, 0, i - dir, .5, side * dir);
      S.carSetEuler(C, 0, 0, 0, yaw);
      C[S.C_PX] = track.px[i] + dx * start - dy * side;
      C[S.C_PY] = track.py[i] + dy * start + dx * side;
      C[S.C_VX] = Math.cos(yaw) * 36; C[S.C_VY] = Math.sin(yaw) * 36;
      const height = () => C[S.C_PZ] - S.trackSheetZ(track, C[S.C_HINT], C[S.C_PX], C[S.C_PY]);
      const initial = height();
      let lift = 0, clean = true;
      for (let t = 0; t < 24; t++) {
        S.carStep(race, 0, S.IN_ACCEL, 0);
        S.raceProgress(race, 0);
        lift = Math.max(lift, height() - initial);
        if ((C[S.C_FLAGS] & 8) || C[S.C_KNOCK] || C[S.C_VX]*dx + C[S.C_VY]*dy < 30) clean = false;
      }
      if (Math.abs(side) > 4) check('clear lane beside island ' + [dir, side], clean && lift < .1);
      else check('climbs island without impact ' + [dir, side], clean && lift > .2);
    }
  }
}
{ // road height is the same from both tiles at a shared edge
  const tr = S.trackMake(1831773036, 4, 1, { len: -5, wid: 7 }), q = tr.quad; let worst = 0;
  for (let i = 0; i < tr.n; i++) for (const side of [-12.7, 0, 12.7]) {
    const j = (i + 1) % tr.n, o = j * 12; if ((tr.gap[i] | tr.gap[j]) & 4) continue;
    const ex = q[o] - q[o + 3], ey = q[o + 1] - q[o + 4], el = Math.hypot(ex, ey), x = (q[o] + q[o + 3]) / 2 + ex / el * side, y = (q[o + 1] + q[o + 4]) / 2 + ey / el * side;
    worst = Math.max(worst, Math.abs(S.trackSheetZ(tr, j, x, y) - S.trackSheetZ(tr, i, x, y)));
  }
  check('no height step at tile seams', worst < .001, worst.toFixed(4));
}
process.exit(bad ? 1 : 0);
