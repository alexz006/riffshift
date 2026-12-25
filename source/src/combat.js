// Nine octave bands, from low rumble to the sharp edge of a shot.
// Each envelope point gives time (ms), amplitude and spectral balance.
function combatWave(row,n,rate){
  const crack=[6.5,5,4,4.3,3.6,3.3,2.9,1.6,.88];
  const blast=[5,10,3,5,5.4,3.3,2.4,.93,.33];
  const thump=[13,23,4,4.5,2.4,2.3,1.3,.42,.14];
  const jet=[10,4.5,6.4,6,5,3.5,2.1,.5,0];
  const hit=[11,7,7,5.6,4.7,3,2.1,.35,.17];
  const body=[14.5,17,8.5,2.6,2.7,2.1,.86,.32,.08];
  const boom=[18,20,4,4.3,3.2,2.3,1.6,.6,.26];
  const tail=[18,9,8,5.7,4,2.9,1.6,.56,.24];
  const roar=[6,4.4,4.7,6,5.1,3.5,2.5,.53,.21];
  const rumble=[8,6,6,7,5.8,3.8,1.8,.26,.06];
  const envelopes=[
    [[0,0],[1,.48],[42,.2],[86,.09],[110,.055],[112,.29],[148,.14],[155,.23],[196,.11],[230,.05],[233,.2],[273,.088],[345,.02],[348,.152],[390,.062],[451,.019],[540,0]],
    [[0,0],[1,.4,blast],[33,.31,blast],[59,.34,thump],[95,.29,thump],[117,.14,thump],[156,.08,tail],[204,.032,tail],[290,0]],
    [[0,0],[1,.43],[32,.26],[64,.29,body],[95,.22,jet],[150,.19,jet],[225,.13,jet],[330,.061,jet],[450,0]],
    [[0,0],[5,.28,hit],[24,.32,hit],[53,.45,body],[82,.33,body],[123,.12,body],[171,.046,body],[260,0]],
    [[0,0],[2,.25,blast],[42,.35,blast],[74,.34,boom],[110,.3,boom],[149,.16,tail],[212,.07,tail],[340,.031,tail],[450,0]],
    [[0,0],[4,.45,roar],[28,.51,roar],[106,.33,roar],[193,.22,rumble],[303,.122,rumble],[450,.059,rumble],[670,.022,rumble],[850,.01,rumble],[910,0]]
  ];
  const points=envelopes[row], mix=new Float32Array(n);
  let seed=[25,116,95,39,15,2][row];
  for(const [band,hz] of [60,115,220,450,900,1800,3600,7200,14400].entries()){
    // Two cascaded bandpasses. Warm up before the attack to avoid a thin onset.
    const w=2*Math.PI*hz/rate, a=.45*Math.sin(w);
    const b=a/(1+a), c=2*Math.cos(w)/(1+a), d=(1-a)/(1+a);
    let x1=0,x2=0,y1=0,y2=0,z1=0,z2=0,level=0,slope=0,end=0,point=0;
    for(let i=-1500;i<n;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const x=seed/2147483648-1;
      const y=b*(x-x2)+c*y1-d*y2, z=b*(y-y2)+c*z1-d*z2;
      x2=x1;x1=x;y2=y1;y1=y;z2=z1;z1=z;
      if(i<0)continue;
      if(i===end){
        const [ms,amp,profile=crack]=points[++point];
        end=Math.round(ms*rate/1000);
        slope=(amp*profile[band]-level)/(end-i);
      }
      mix[i]+=level*z;
      level+=slope;
    }
  }
  // Irregular pressure pulses as the vehicle explosion dies away.
  if(row===5){
    let pressure=0;
    for(let i=0;i<n;i++){
      if(i%317===0){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        pressure=seed/2147483648-1;
      }
      mix[i]*=.97+.31*pressure*Math.sin(Math.PI*(i%317)/317);
    }
  }
  for(let i=0;i<n;i++)mix[i]=Math.max(-1,Math.min(1,mix[i]));
  return mix;
}

const combatGains=[.7,.76,.76,.32,.82,.93];
const combatBuffers=[];
let combatBus,combatTake=0,combatBank=null,combatRoom=null;
const combatTails=new Set();
// The mono source retains its position. All reflections share a stereo return.
function makeCombatRoom({buffer,level}){
  const input=AC.createConvolver(),output=AC.createGain();
  input.normalize=false;
  input.buffer=buffer;
  // decodeAudioData resamples the 44.1 kHz impulse to the device rate.
  output.gain.value=level*44100/AC.sampleRate;
  input.connect(output).connect(combatBus);
  return {input,output};
}
function sendToRoom(gain,room,amount){
  const tap=AC.createGain();
  tap.gain.value=amount;
  gain.connect(tap).connect(room.input);
}
function stopCombatRoom(room){
  if(!room)return;
  room.output.gain.setTargetAtTime(0,AC.currentTime,.005);
  setTimeout(()=>{room.input.disconnect();room.output.disconnect()},50);
}
function releaseCue(s){
  if(!combatTails.delete(s))return;
  s.gain.gain.setTargetAtTime(0,AC.currentTime,.006);
  s.src.stop(AC.currentTime+.04);
}
function stopCombatTails(){
  stopCombatRoom(combatRoom);
  combatRoom=null;
  for(const s of combatTails)releaseCue(s);
  shotSounds.clear();
  lastShotTick=-1;
}
function combatStart(){
  if(typeof loadCombatKit==='function')loadCombatKit();
  combatBus=AC.createDynamicsCompressor();
  combatBus.threshold.value=-12;combatBus.knee.value=6;combatBus.ratio.value=8;
  combatBus.attack.value=.002;combatBus.release.value=.13;
  // Trim after compression to keep the relative levels of I1 to I6 intact.
  const trim=AC.createGain();
  trim.gain.value=.8;
  combatBus.connect(trim);
  trim.connect(aFxB);
  const rate=44100;
  for(const [row,duration] of [.54,.29,.45,.26,.45,.91].entries()){
    const n=Math.round(duration*rate), mono=combatWave(row,n,rate);
    const buffer=AC.createBuffer(2,n,rate);
    for(let channel=0;channel<2;channel++){
      const out=buffer.getChannelData(channel), d=Math.round((channel?.021:.013)*rate);
      for(let i=0;i<n;i++)out[i]=.86*Math.tanh((mono[i]+.035*(mono[i-d]||0))*1.55);
    }
    combatBuffers.push(buffer);
  }
  // I1 contains four rounds. Split at the quiet gaps and fade the cuts so
  // a tap gives one shot and holding fire follows the gun cooldown.
  const burst=combatBuffers[0], cuts=[0,.108,.226,.345,.54].map(t=>Math.round(t*rate));
  for(let j=0;j<4;j++){
    const n=cuts[j+1]-cuts[j], buffer=AC.createBuffer(2,n,rate);
    for(let channel=0;channel<2;channel++){
      const out=buffer.getChannelData(channel), src=burst.getChannelData(channel);
      for(let i=0;i<n;i++)out[i]=src[cuts[j]+i]*Math.min(1,i/32,(n-i-1)/180);
    }
    if(j===0)combatBuffers[0]=buffer;
    else combatBuffers.push(buffer);
  }
}
// Listen at the driver's car. Look-ahead, camera height and zoom must not
// move the listener. Only the screen's right axis follows the camera.
const ear={x:0,y:0,z:0,rx:1,ry:0,vx:0,vy:0,vz:0};
function combatEar(eye,r,player=0,cars=r?.cars){
  const fx=eye.tx-eye.ex, fy=eye.ty-eye.ey, l=Math.hypot(fx,fy);
  if(l>1e-5){ear.rx=fy/l;ear.ry=-fx/l;}
  const o=player*CAR_N;
  ear.x=cars?.[o+C_PX]??eye.tx;
  ear.y=cars?.[o+C_PY]??eye.ty;
  ear.z=cars?.[o+C_PZ]??eye.tz??0;
  ear.vx=cars?.[o+C_VX]??0;
  ear.vy=cars?.[o+C_VY]??0;
  ear.vz=cars?.[o+C_VZ]??0;
  if(!AC||!optSound)return;
  for(const s of combatTails)if(s.pan&&!s.motion){
    if(s.driver!==undefined && cars){
      const q=s.driver*CAR_N;
      s.x=cars[q+C_PX];s.y=cars[q+C_PY];s.z=cars[q+C_PZ];
    }
    positionCue(s);
  }
  if(combatBank && !globalThis.document?.hidden)followShots(r,player);
}
// Soften the falloff across the racing pack. The linear term makes the
// first few metres audible, the quadratic term gives 1/d at long range.
function distanceGain(d2){
  return 1/Math.sqrt(1+Math.sqrt(d2)/22+d2/(85*85));
}
function positionCue(s,initial=false){
  const dx=s.x-ear.x,dy=s.y-ear.y,dz=(s.z??ear.z)-ear.z;
  const d2=dx*dx+dy*dy+dz*dz;
  const volume=s.level*distanceGain(d2);
  const pan=.94*(dx*ear.rx+dy*ear.ry)/Math.sqrt(d2+16);
  const high=Math.min(21000,AC.sampleRate*.49);
  const cutoff=2800+(high-2800)/(1+d2/(48*48));
  const t=AC.currentTime;
  if(initial){
    if(s.motion?.fade)s.gain.gain.setTargetAtTime(volume,t,.018);
    else s.gain.gain.value=volume;
    s.pan.pan.value=pan;
    s.filter.frequency.value=cutoff;
  }else{
    if(volume!==s.volume)s.gain.gain.setTargetAtTime(volume,t,.022);
    if(pan!==s.side)s.pan.pan.setTargetAtTime(pan,t,.016);
    if(cutoff!==s.cutoff)s.filter.frequency.setTargetAtTime(cutoff,t,.028);
  }
  s.volume=volume;s.side=pan;s.cutoff=cutoff;
}
const combatEffects=['hit','mine','wreck'];
function combatPlay(row,x,y,z){
  if(!AC || !optSound)return;
  const cue=combatBank?.[combatEffects[row-3]];
  if(cue)return playCue(cue.buffer,cue.level,x,y,1,cue.send,z);
  const take=row===0?combatTake++%4:0;
  playCue(combatBuffers[take?5+take:row],combatGains[row],x,y,1,0,z);
}
function combatBoost(e,x,y,z,driver){
  if(!AC || !optSound)return;
  const nitro=e===EV_NITRO, cue=combatBank?.[nitro?'nitro':'pad'];
  if(!cue){
    if(nitro && x===undefined)audioTone(95,.5);
    return;
  }
  const sound=playCue(cue.buffer,cue.level,x,y,1,cue.send,z);
  // Nitro travels with its car. The arrows stay at the point of contact.
  if(nitro && driver!==undefined)sound.driver=driver;
}
const shotPitch=[1,.977,1.023,.989,1.014,.969,1.007,.985,1.02];
function shotKey(desc,mount){
  const gun=mount ? EXTRA_GUNS[desc.extras?.[mount-1]?.id] : CAR_TYPES[desc.type];
  return gun?.name.toLowerCase().replaceAll(' ','-');
}
function combatShot(desc,mount,x,y,z){
  if(Array.isArray(mount)){
    // Keep the main gun audible when up to three secondary weapons fire with it.
    for(const slot of mount)playShot(desc,slot,x,y,z,slot ? .52 : .77);
  }else playShot(desc,mount,x,y,z,1);
}
function playShot(desc,mount,x,y,z,scale){
  const key=shotKey(desc,mount),cue=combatBank?.[key];
  const gun=mount ? EXTRA_GUNS[desc.extras?.[mount-1]?.id] : desc.gun;
  if(cue){
    if(!AC || !optSound)return;
    // The active shot owns the entire beam sound, including its initial attack.
    if(gun?.reach)return;
    const pitch=shotPitch[(cue.take??0)%shotPitch.length];
    cue.take=(cue.take??0)+1;
    return playCue(cue.buffer,cue.level*scale,x,y,pitch,cue.send,z);
  }
  if(gun)combatPlay(gun.look===1?2:gun.every<=.1?0:1,x,y,z);
}

// The muzzle cue stays at launch. A separate, quiet air sound travels with
// the projectile, even when it passes the listener seconds after launch.
const shotSounds=new Map(), airLoops=new WeakMap();
function flightLoop(buffer){
  if(airLoops.has(buffer))return airLoops.get(buffer);
  // Keep the steady part of the kit's flame recording, removing the attack
  // and low rumble. Overlap the two ends so the loop wraps without a click.
  const rate=buffer.sampleRate,start=Math.round(.28*rate),length=Math.round(.82*rate),fade=Math.round(.11*rate);
  const loop=AC.createBuffer(1,length,rate),out=loop.getChannelData(0);
  const take=buffer.getChannelData(0).slice(start,start+length+fade);
  const k=1-Math.exp(-2*Math.PI*320/rate);
  let low=0,power=0;
  for(let i=0;i<take.length;i++){
    low+=k*(take[i]-low);
    take[i]-=low;
  }
  for(let i=0;i<length;i++){
    const w=i<fade ? .5+.5*Math.cos(Math.PI*i/fade) : 0;
    out[i]=w ? take[i]*(1-w)+take[i+length]*w : take[i];
    power+=out[i]*out[i];
  }
  const gain=.12/Math.sqrt(power/length+1e-8);
  for(let i=0;i<length;i++)out[i]*=gain;
  airLoops.set(buffer,loop);
  return loop;
}

// A shot starts at age 1 and is advanced once on the firing tick.
const beamTime=age=>Math.max(0,age-2)*SIM_DT;
const shotGrace=.25;
// The sim keeps one slot per barrel. The two frost rays share a single cue.
function beamCue(r,q,motion,live){
  const S=r.shots,{owner,slot,age}=motion;
  const cue=combatBank[shotKey(r.desc[owner],slot)];
  if(!cue)return;
  let level=cue.level;
  for(let p=0;p<S.length;p+=SHOT_N){
    if(S[p+S_OWN]===owner && S[p+S_T]===age && S[p+S_SLOT]!==slot){
      level*=slot ? .52 : .77;
      break;
    }
  }
  // A new remote beam first appears after prediction has advanced its age.
  // Keep the attack on a live arrival, but seek on pause/resume or a cut.
  const elapsed=beamTime(age);
  motion.offset=live && elapsed<=shotGrace ? 0 : elapsed;
  if(elapsed>0 && !motion.offset)motion.lateLevel=level;
  if(motion.offset>=cue.buffer.duration)return;
  motion.fade=motion.offset>0;
  return playCue(cue.buffer,level,S[q],S[q+1],1,cue.send,S[q+2],motion);
}
function moveBeam(s,S,q){
  if(s.motion.lateLevel){
    // Soften the shortened tail before the beam vanishes from the sim.
    const left=s.src.buffer.duration-beamTime(s.motion.age);
    s.level=s.motion.lateLevel*clamp(left/.08,0,1);
  }
  // Find the closest point on the live stream. The simulation also updates
  // its length when an obstacle intercepts a frost ray.
  const x=S[q],y=S[q+1],z=S[q+2],u=S[q+S_V],v=S[q+S_V+1],w=S[q+S_V+2];
  const t=clamp(((ear.x-x)*u+(ear.y-y)*v+(ear.z-z)*w)/(u*u+v*v+w*w||1),0,1);
  s.x=x+t*u;s.y=y+t*v;s.z=z+t*w;
}
function moveFlight(s,S,q,level,initial){
  s.level=level;s.x=S[q];s.y=S[q+1];s.z=S[q+2];
  const dx=s.x-ear.x,dy=s.y-ear.y,dz=s.z-ear.z;
  // Positive radial speed means receding. Use velocities rather than frame
  // deltas, so a camera cut or network position correction cannot spike pitch.
  const radial=((S[q+S_V]-ear.vx)*dx+(S[q+S_V+1]-ear.vy)*dy+(S[q+S_V+2]-ear.vz)*dz)/
    Math.sqrt(dx*dx+dy*dy+dz*dz+4);
  const pitch=s.motion.rate*343/(343+clamp(radial,-92,128));
  if(initial)s.src.playbackRate.value=pitch;
  else if(pitch!==s.pitch)s.src.playbackRate.setTargetAtTime(pitch,AC.currentTime,.018);
  s.pitch=pitch;
}
function followShot(r,q,level,live){
  const S=r.shots,owner=S[q+S_OWN],slot=S[q+S_SLOT],kind=S[q+S_KIND],age=S[q+S_T];
  let s=shotSounds.get(q);
  if(s){
    const m=s.motion;
    // A snapshot can rewind an active beam a few ticks without firing again.
    const reused=m.loop ? age+1<m.age : (m.age-age)*SIM_DT>shotGrace;
    if(m.owner!==owner || m.slot!==slot || m.kind!==kind || reused){
      releaseCue(s);shotSounds.delete(q);s=null;
    }
  }
  const initial=!s;
  if(initial){
    const motion={owner,slot,kind,age};
    if(level){
      const loop=flightLoop(combatBank.flamer.buffer);
      motion.loop=motion.fade=true;
      motion.rate=kind===1 ? .91 : kind===2 ? 1.35 : kind===3 ? 1.08 : 1.87;
      // Stagger the loop phases of simultaneous barrels.
      motion.offset=(q/SHOT_N*.381966*loop.duration+age*SIM_DT*motion.rate)%loop.duration;
      s=playCue(loop,level,S[q],S[q+1],motion.rate,0,S[q+2],motion);
    }else s=beamCue(r,q,motion,live);
    if(!s)return;
    shotSounds.set(q,s);
  }
  s.motion.seen=true;s.motion.age=age;
  if(level)moveFlight(s,S,q,level,initial);
  else moveBeam(s,S,q);
  positionCue(s,initial);
}
// Reserve voices for all active weapons. Rank passing projectiles separately
// to keep the work bounded in an eight-car volley. Fade voices at both ends.
const flightSlots=[],flightLevels=[],flightScores=[];
let lastShotTick=-1,lastShotTime=0;
function followShots(r,player){
  const live=lastShotTick>=0 && AC.currentTime-lastShotTime<=shotGrace;
  if(r && lastShotTick!==r.tick){
    lastShotTick=r.tick;lastShotTime=AC.currentTime;
  }
  // Prediction can stall while waiting for a network snapshot. Do not leave
  // an exhaust loop running at the last known position during a reconnect.
  if(!r || AC.currentTime-lastShotTime>shotGrace){
    for(const s of shotSounds.values())releaseCue(s);
    shotSounds.clear();
    if(!r)lastShotTick=-1;
    return;
  }
  const S=r.shots;
  for(const s of shotSounds.values())s.motion.seen=false;
  flightSlots.length=0;
  for(let q=0;q<S.length;q+=SHOT_N){
    if(S[q+S_T]<=0)continue;
    const kind=S[q+S_KIND],slot=S[q+S_SLOT],desc=r.desc[S[q+S_OWN]];
    if(kind===4 || (slot && EXTRA_GUNS[desc.extras[slot-1].id].reach)){
      if(kind!==4 || !S[q+S_HITS])followShot(r,q,0,live);
      continue;
    }
    const d2=(S[q]-ear.x)**2+(S[q+1]-ear.y)**2+(S[q+2]-ear.z)**2;
    // The turbulence is local to the projectile. Cull only below -78 dB
    // RMS before the compressor. A small bias prevents rapid voice swapping.
    const proximity=1/(1+d2/(22*22));
    let level=(kind===1 ? .34 : kind ? .17 : .105)*proximity;
    // Up to +6 dB for nearby incoming rockets, without boosting our own salvo.
    if(kind===1 && S[q+S_OWN]!==player)level*=1+proximity;
    const loudness=level*distanceGain(d2);
    if(loudness<.001)continue;
    const slotIndex=q/SHOT_N;
    flightLevels[slotIndex]=level;
    flightScores[slotIndex]=loudness*(shotSounds.has(q) ? 1.15 : 1);
    flightSlots.push(slotIndex);
  }
  const limit=10;
  if(flightSlots.length>limit){
    flightSlots.sort((a,b)=>flightScores[b]-flightScores[a]);
    flightSlots.length=limit;
  }
  for(const i of flightSlots)followShot(r,i*SHOT_N,flightLevels[i]);
  for(const [q,s] of shotSounds)if(!s.motion.seen){
    releaseCue(s);shotSounds.delete(q);
  }
}
function combatContact(r,e,i,v,player=0){
  if(!AC || !optSound)return;
  if(e===EV_CRASH){
    if(i===player)return audioKnock(v,undefined,undefined,true);
    const o=i*CAR_N;
    audioKnock(v,r.cars[o],r.cars[o+1],true,r.cars[o+2]);
    return;
  }
  const cue=combatBank?.[PLANETS[r.track.planet].road===2?'snow':'dirt'];
  if(!cue)return;
  const a=i*ITEM_N+IT_X;
  playCue(cue.buffer,cue.level*clamp(v/64,.2,1),r.track.items[a],r.track.items[a+1],1,cue.send,r.track.items[a+2]);
}
