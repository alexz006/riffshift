import {readFileSync,statSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import * as S from '../../server/sim.mjs';

const read = file => readFileSync(new URL(file,import.meta.url),'utf8');
const trim={gain:{},connect(dest){this.dest=dest}}, fx={};
const AC = {
  createGain:()=>trim,
  createDynamicsCompressor:()=>({threshold:{},knee:{},ratio:{},attack:{},release:{},connect(){}}),
  createBuffer:(channels,n,rate)=>{
    assert.equal(rate,44100);
    const data=Array.from({length:channels},()=>new Float32Array(n));
    return {getChannelData:i=>data[i]};
  }
};
const audio = runInNewContext(read('../src/combat.js')+
  '\ncombatStart();({combatBuffers,combatGains,combatShot,listen:fn=>combatPlay=fn})',
  {...S,AC,aFxB:fx});
assert.equal(trim.gain.value,.8);
assert.equal(trim.dest,fx);
const shotMount = runInNewContext(read('../src/replay.js')+';shotMount',{...S});
const lengths=[.108,.29,.45,.26,.45,.91,.118,.119,.195];
// Per-channel RMS before the effects bus. Include all four burst rounds.
const levels=[.258,.222,.204,.239,.201,.197,.206,.125,.073];
assert.equal(audio.combatBuffers.length,lengths.length);
assert.deepEqual([...audio.combatGains],[.7,.76,.76,.32,.82,.93]);
for(const [i,buffer] of audio.combatBuffers.entries()){
  for(const channel of [0,1]){
    const a=buffer.getChannelData(channel);
    assert(Math.abs(a.length-lengths[i]*44100)<1);
    assert(a.every(v=>Number.isFinite(v)&&Math.abs(v)<1));
    const rms=Math.sqrt(a.reduce((sum,v)=>sum+v*v,0)/a.length);
    assert(Math.abs(20*Math.log10(rms/levels[i]))<.5, 'Unexpected level for buffer '+i);
    assert(a.some(v=>Math.abs(v)>.2));
  }
}
console.log('PASS I1–I6 stereo buffers, burst cuts and levels');
let heard;
audio.listen(row=>heard=row);
const desc={gun:{every:.06},extras:[{id:1},{id:4}]};
const cars=new Float64Array(S.CAR_N*2), prev=cars.slice(), r={cars,desc:[{},desc]};
for(const [offset,want] of [[S.C_GUN,0],[S.C_EXTRA,2],[S.C_EXTRA+2,0]]){
  prev.fill(0); prev[S.CAR_N+offset]=1;
  audio.combatShot(desc,shotMount(r,prev,1));
  assert.equal(heard,want);
}
audio.combatShot({gun:{every:.2}},0);
assert.equal(heard,1);
audio.combatShot({gun:{every:1.1,look:1}},0);
assert.equal(heard,2);
console.log('PASS primary and extra weapons, including a nonzero driver slot');

const kitLevels=JSON.parse(read('../assets/sfx/levels.json'));
const main=read('../src/main.js');
const routes=main.slice(main.indexOf('const EV_TONES'),main.indexOf('function stepEvent('));
const calls=[];
const cues=runInNewContext(read('../src/combat.js')+'\n'+read('../src/replay.js')+'\n'+routes+
  '\n({shotKey,soundEvents,combatShot,combatPlay,combatContact,EV_CRASH,EV_HEAP,watchPads,EV_PAD,raceCue,'+
  'bank:b=>combatBank=b,mute:m=>optSound=!m})',
  {...S,AC,optSound:true,playCue:(...a)=>calls.push(a),audioKnock:(...a)=>calls.push(a)});
const guns=S.CAR_TYPES.flatMap((car,type)=>car.d.gun.n?[cues.shotKey({type},0)]:[]);
for(const id of S.EXTRA_GUNS.keys())guns.push(cues.shotKey({extras:[{id}]},1));
assert.equal(new Set(guns).size,19);
const keys=[...guns,'hit','mine','wreck','wall','crash','dirt','snow','nitro','pad'];
assert.deepEqual(Object.keys(kitLevels).sort(),[...keys].sort());
{
  const dir='../assets/sfx/standard/';
  const room=JSON.parse(read(dir+'room.json'));
  const impulse=readFileSync(new URL(dir+'room.wav',import.meta.url));
  assert.equal(impulse.toString('ascii',8,12),'WAVE');
  assert.equal(impulse.readUInt16LE(22),2);
  assert.equal(impulse.readUInt32LE(24),44100);
  assert.ok(room.level>0);
  assert.deepEqual(Object.keys(room.sends).sort(),[...keys].sort());
  const bank={room};
  for(const key of keys){
    const level=kitLevels[key];
    assert.ok(Number.isFinite(level)&&level>0);
    assert.ok(statSync(new URL(dir+key+'.mp3',import.meta.url)).size>500);
    const send=room.sends[key];
    if(key==='nitro'||key==='pad')assert.deepEqual([level,send],[1,0]);
    else assert.ok(send>0&&send<1);
    bank[key]={buffer:{key,duration:['monster-x','havex'].includes(key)?1:.2},level,send};
  }
  cues.bank(bank);
  for(const mute of [true,false]){
    cues.mute(mute);
    cues.raceCue(S.EV_NITRO);cues.raceCue(cues.EV_PAD);
    assert.deepEqual(calls.map(([buf])=>buf.key),mute?[]:['nitro','pad']);
    assert.ok(calls.every(([,level,x,y,rate,send])=>level===1&&x===undefined&&y===undefined&&rate===1&&send===0));
    calls.length=0;
  }
  const seed=20261207,track=S.trackMake(seed,0,1);
  const player={type:6,extras:[{id:0,n:4},{id:1,n:4},{id:4,n:4}]};
  const R=S.raceMake({track,cars:2,laps:3,seed,desc:[{type:4},player]});
  const input=new Uint8Array(2),steer=new Int8Array(2);
  for(let i=0;i<S.RACE_COUNT+10;i++)S.raceStep(R,input,steer);
  const before=R.cars.slice();input[1]=S.IN_FIRE;
  S.raceStep(R,input,steer);
  const events=[];
  cues.soundEvents(R,before,(e,i,v)=>{if(e===S.EV_SHOT)events.push([i,v])});
  assert.equal(events.length,1);
  const [[i,mount]]=events;assert.equal(i,1);
  assert.deepEqual([...mount],[0,1,2,3]);
  cues.combatShot(R.desc[i],mount,77,-3);
  assert.deepEqual(calls.map(c=>c[0].key),['pulser','rocket','turret']);
  assert.ok(calls.every(([,level,x,y])=>level>0&&x===77&&y===-3));
  assert.ok(calls.every(([buffer,,,,,send])=>send===bank[buffer.key].send));
  calls.length=0;
  cues.combatShot(R.desc[0],0);
  assert.equal(calls.pop()[0].key,'havex');
  cues.combatShot(R.desc[0],0);
  assert.notEqual(calls.pop()[4],1);
  cues.combatShot(R.desc[i],0);
  assert.equal(calls.length,0);
  cues.mute(true);cues.combatShot(R.desc[i],mount);cues.mute(false);
  assert.equal(calls.length,0);
  for(let b=3;b<=5;b++)cues.combatPlay(b,11,22);
  assert.deepEqual(calls.map(c=>c[0].key),['hit','mine','wreck']);
  assert.ok(calls.every(([buffer,,,,,send])=>send===bank[buffer.key].send));
  calls.length=0;
}
console.log('PASS weapon sounds');

{
  const requests=[];
  const context={
    optSound:false, combatBank:null, kept:()=> 'Titan', ver:path=>path+'?v=1', atob,
    document:{createElement:()=>({remove(){}}),head:{appendChild:tag=>requests.push(tag)}},
    AC:{decodeAudioData:async bytes=>new Uint8Array(bytes)[0]}, console:{warn(){}}
  };
  const load=runInNewContext(read('../src/soundbank.js')+'\nloadCombatKit',context);
  load();
  assert.equal(requests.length,0);
  context.optSound=true;
  const first=load();
  assert.equal(load(),first);
  requests[0].onerror();
  await first;
  assert.equal(context.combatBank,null);
  const retry=load();
  requests[1].bank={nitro:[1,'AQ==',0],room:[.7,'Ag==']};
  requests[1].onload();
  await retry;
  assert.equal(context.combatBank.nitro.buffer,1);
  assert.equal(context.combatBank.room.buffer,2);
  load();
  assert.deepEqual(requests.map(tag=>tag.src),['sfx/standard.js?v=1','sfx/standard.js?v=1']);
}
console.log('PASS sound loading');

for(const online of [false,true]){
  const seed=20261207,track=S.trackMake(seed,1,1);
  const item=track.items=new Float64Array(S.ITEM_N);
  item[0]=S.IT_PAD;item[S.IT_X]=10000;
  const r=S.raceMake({track,cars:2,laps:3,seed,desc:[{type:0},{type:0}]});
  const btn=new Uint8Array(2),steer=new Int8Array(2),o=S.CAR_N;
  for(let n=0;n<S.RACE_COUNT+10;n++)S.raceStep(r,btn,steer);
  const p=S.predMake(r,1),prev=r.cars.slice(),heard=[],recorded=[];
  const snapshot=new Uint32Array(S.raceQSize(r));
  let contacts=0;
  r.onCue=(kind,i)=>{if(kind==='pad'&&i===1)contacts++};
  cues.watchPads(r);
  btn[1]=S.IN_BOOST;
  for(let n=0;n<30;n++){
    prev.set(r.cars);
    if(n%10===0){
      item[0]=n===20?S.IT_BACK:S.IT_PAD;
      item.set(prev.subarray(o,o+3),S.IT_X);item[S.IT_TILE]=prev[o+S.C_TILE];
    }
    if(online){
      if(n===10)S.raceSaveQ(r,snapshot);
      if(n===11){
        const drivers=new Uint8Array(r.n*S.DRIVER_BYTES);
        new DataView(drivers.buffer).setUint32(S.DRIVER_BYTES,p.seq,true);
        assert.ok(S.predSnap(p,drivers,snapshot));
      }
      assert.ok(S.predStep(p,btn[1],0));
    }else S.raceStep(r,btn,steer);
    for(const list of [recorded,heard])cues.soundEvents(r,prev,(e,i)=>{
      if(e===S.EV_NITRO||e===cues.EV_PAD)list.push([n,e,i]);
    },1,online?p.seq:undefined);
  }
  assert.ok(contacts>2);
  assert.deepEqual(heard,[[0,S.EV_NITRO,1],[0,cues.EV_PAD,1],[10,cues.EV_PAD,1]]);
  assert.deepEqual(recorded,heard);
}
console.log('PASS nitro and arrows');

const tr={items:new Float64Array(S.ITEM_N),planet:4};
tr.items[0]=S.IT_SLOW;tr.items[S.IT_X]=17;tr.items[S.IT_X+1]=-5;
const R={n:2,tick:1,track:tr,desc:[{},{}],items:new Uint16Array(1),heapContacts:new Uint8Array(2),
  cars:new Float64Array(2*S.CAR_N),shots:[],mines:[]};
const contacts=()=>{
  const found=[];
  cues.soundEvents(R,R.cars,(e,i,v)=>{if(e===cues.EV_CRASH||e===cues.EV_HEAP)found.push([e,i,v])});
  return found;
};
assert.deepEqual(contacts(),[]);
R.tick++;R.items[0]=100;R.cars[S.C_HIT]=R.cars[S.CAR_N+S.C_HIT]=9;
for(let n=0;n<2;n++)assert.deepEqual(contacts(),[[cues.EV_CRASH,0,9],[cues.EV_HEAP,0,100]]);
cues.combatContact(R,cues.EV_HEAP,0,100);
assert.equal(calls[0][0].key,'snow');assert.deepEqual(calls[0].slice(2,5),[17,-5,1]);
assert.ok(calls.pop()[5]>0);
R.tick++;R.cars.fill(0);assert.deepEqual(contacts(),[]);
console.log('PASS contact sounds');

const pileup={...R,n:4,desc:[{},{},{},{}],cars:new Float64Array(4*S.CAR_N)};
for(let i=0;i<4;i++){
  pileup.cars[i*S.CAR_N]=i<2?80+i:i;
  pileup.cars[i*S.CAR_N+S.C_HIT]=i<2?6:9;
}
const crashes=[];
cues.soundEvents(pileup,pileup.cars,(e,i,v)=>{
  if(e===cues.EV_CRASH){crashes.push(i); cues.combatContact(pileup,e,i,v,3);}
},3);
assert.deepEqual(crashes,[0,3]);
assert.deepEqual(calls.splice(0),[[6,80,0,true,0],[9,undefined,undefined,true]]);
console.log('PASS simultaneous collisions');

const param=()=>({value:0,setTargetAtTime(v,t,lag){
  assert.ok(Number.isFinite(v)&&t>=0&&lag>0);
  this.value=v;this.lag=lag;
}});
const node=()=>({connect(to){return to},disconnect(){}});
const clock={
  currentTime:0,sampleRate:48000,
  createBuffer:(channels,n,sampleRate)=>{
    const data=new Float32Array(n);
    return {duration:n/sampleRate,sampleRate,getChannelData:()=>data};
  },
  createGain:()=>({...node(),gain:param()}),
  createStereoPanner:()=>({...node(),pan:param()}),
  createBiquadFilter:()=>({...node(),frequency:param(),Q:param()}),
  createConvolver:node,
  createBufferSource:()=>({...node(),playbackRate:param(),
    start(t,offset){this.offset=offset},stop(t){this.stopped=t}})
};
const file=read('../src/audio.js');
const space=runInNewContext(read('../src/combat.js')+'\n'+
  file.slice(file.indexOf('function playCue('),file.indexOf('function audioKnock('))+
  routes+'\ncombatBus=bus;({combatEar,playCue,combatTails,combatShot,farCue,shotSounds,stopCombatTails,setBank:b=>combatBank=b})',
  {...S,EV_PAD:cues.EV_PAD,AC:clock,optSound:true,bus:node(),setTimeout:fn=>fn()});
const eye={ex:0,ey:-10,ez:9,tx:0,ty:20,tz:0};
const world={cars:new Float64Array(2*S.CAR_N),shots:new Float64Array(S.SHOT_MAX*S.SHOT_N),desc:[]};
space.combatEar(eye,world,1);
const fixed=space.playCue({duration:2},1,0,0,1,0,0);
assert.equal(fixed.gain.gain.value,1);
for(const meters of [1,5,10,20,29,30,31,50,60,100,110,200,280,500,1000]){
  const prev=fixed.gain.gain.value,cutoff=fixed.filter.frequency.value;
  world.cars[S.CAR_N]=meters;
  space.combatEar(eye,world,1);
  assert.ok(fixed.gain.gain.value<prev&&fixed.filter.frequency.value<cutoff);
  assert.ok(fixed.pan.pan.value<0 && fixed.pan.pan.lag>0 && fixed.gain.gain.lag>0);
  if(meters===10)assert.ok(fixed.volume>.8 && fixed.volume<.9);
  if(meters===100)assert.ok(fixed.volume>.36 && fixed.cutoff>5000);
  if(meters===280)assert.ok(fixed.volume>.2 && fixed.cutoff>2800);
}
assert.ok(fixed.gain.gain.value<.1);
world.cars[S.CAR_N]=-20;
space.combatEar(eye,world,1);
const beside=fixed.gain.gain.value;
assert.ok(fixed.pan.pan.value>0);
space.combatEar({...eye,ey:50},world,1);
assert.equal(fixed.gain.gain.value,beside);
assert.ok(fixed.pan.pan.value<0);
world.cars[S.CAR_N]=0;world.cars[S.CAR_N+2]=20;
space.combatEar(eye,world,1);
assert.equal(fixed.gain.gain.value,beside);
assert.equal(fixed.pan.pan.value,0);
fixed.src.onended();
assert.equal(space.combatTails.size,0);
console.log('PASS distance and direction');

const stub=duration=>({buffer:clock.createBuffer(1,duration*48000,48000),level:1,send:.1});
space.setBank({nitro:{...stub(1.5),send:0},pad:{...stub(.86),send:0}});
world.cars.fill(0);world.cars[0]=-10;
space.combatEar(eye,world,1);
space.farCue(world,S.EV_NITRO,0,0);space.farCue(world,cues.EV_PAD,0,0);
const [nitro,pad]=space.combatTails;
world.cars[0]=40;
space.combatEar(eye,world,1);
assert.ok(nitro.side>0 && pad.side<0 && nitro.volume<pad.volume);
nitro.src.onended();pad.src.onended();
assert.equal(space.combatTails.size,0);
console.log('PASS rival nitro and arrows');

space.setBank({room:{level:.5,buffer:{}},flamer:stub(1.6),crusher:stub(4),'monster-x':stub(1)});
world.cars.fill(0);
world.desc=[{type:6,gun:S.CAR_TYPES[6].d.gun,extras:[{id:2},{id:5},{id:1}]},{type:4}];
const shots=world.shots,step=()=>space.combatEar(eye,world,1);
function put(i,kind,slot,x,y,age=2){
  const q=i*S.SHOT_N;
  shots.fill(0,q,q+S.SHOT_N);
  shots[q+S.S_KIND]=kind;shots[q+S.S_SLOT]=slot;shots[q+S.S_T]=age;
  shots[q]=x;shots[q+1]=y;shots[q+S.S_V]=60;
  return q;
}
const rocket=put(0,1,3,-18,2,86);
step();
const whoosh=space.shotSounds.get(rocket);
assert.ok(whoosh.src.loop && whoosh.side<0 && whoosh.pitch>whoosh.motion.rate);
const distant=whoosh.volume;
world.cars[S.CAR_N+S.C_VX]=60;
step();
assert.equal(whoosh.pitch,whoosh.motion.rate);
world.cars.fill(0);
shots[rocket]=0;step();
assert.ok(whoosh.volume>distant);
const closePass=whoosh.volume;
space.combatEar(eye,world,0);
assert.ok(closePass>1.9*whoosh.volume && closePass<=2*whoosh.volume);
shots[rocket]=60;step();
const farPass=whoosh.volume;
space.combatEar(eye,world,0);
assert.ok(farPass<1.15*whoosh.volume);
shots[rocket]=18;step();
assert.equal(space.shotSounds.get(rocket),whoosh);
assert.ok(whoosh.side>0 && whoosh.pitch<whoosh.motion.rate);
assert.ok(whoosh.src.playbackRate.lag>0);
shots[rocket+S.S_T]=-1;step();
assert.ok(whoosh.src.stopped>clock.currentTime);
assert.equal(space.shotSounds.size,0);
console.log('PASS rocket flyby');

const frost=put(0,4,0,-12,2),twin=put(1,4,0,-12,3);
shots[twin+S.S_HITS]=1;
const flame=put(2,0,1,-10,8),crusher=put(3,0,2,12,1);
shots[flame+S.S_V]=3;shots[crusher+S.S_V]=3;
step();
assert.equal(space.shotSounds.size,3);
const beam=space.shotSounds.get(frost),fire=space.shotSounds.get(flame);
assert.equal(beam.src.playbackRate.value,1);
assert.equal(beam.level,.77);
assert.equal(fire.level,.52);
assert.equal(beam.side,0);
assert.ok(fire.side<0 && space.shotSounds.get(crusher).side>0);
shots[flame]=10;step();
assert.equal(space.shotSounds.get(flame),fire);
assert.ok(fire.side>0);
shots[flame+S.S_T]=0;step();
assert.ok(fire.src.stopped>clock.currentTime);
space.stopCombatTails();
assert.equal(space.combatTails.size,0);
assert.equal(space.shotSounds.size,0);
shots[crusher+S.S_T]=122;step();
assert.equal(space.shotSounds.get(crusher).src.offset,2);
shots.fill(0);step();
assert.equal(space.combatTails.size,0);
console.log('PASS continuous weapons');

world.tick=100;step();
const late=put(0,4,0,9,2,11);
world.tick++;step();
const ray=space.shotSounds.get(late);
assert.equal(ray.src.offset,0);
shots[late+S.S_T]=8;step();
assert.equal(space.shotSounds.get(late),ray);
space.stopCombatTails();step();
assert.equal(space.shotSounds.get(late).src.offset,.1);
shots.fill(0);step();
put(0,4,0,9,2,17);step();
const delayed=space.shotSounds.get(late);
assert.equal(delayed.src.offset,0);
const full=delayed.volume;
shots[late+S.S_T]=60;step();
assert.ok(delayed.volume>0 && delayed.volume<full);
shots.fill(0);step();
assert.ok(delayed.src.stopped>clock.currentTime);
assert.equal(space.shotSounds.size,0);
put(0,4,0,9,2,11);
clock.currentTime+=.3;step();
assert.equal(space.shotSounds.size,0);
world.tick++;step();
assert.equal(space.shotSounds.get(late).src.offset,.15);
space.stopCombatTails();
console.log('PASS beams on a slow network');

for(let i=0;i<S.SHOT_MAX;i++)put(i,1,3,1+i*.7,0,70);
step();
assert.equal(space.shotSounds.size,10);
const old=space.shotSounds.get(0);
put(0,2,0,1,0);step();
assert.ok(old.src.stopped>0);
assert.notEqual(space.shotSounds.get(0),old);
clock.currentTime+=.3;step();
assert.equal(space.shotSounds.size,0);
world.tick=1;step();
assert.equal(space.shotSounds.size,10);
space.stopCombatTails();
assert.equal(space.combatTails.size,0);
console.log('PASS flight sound limit');

const netCues=[],netAudio=runInNewContext(
  main.slice(main.indexOf('function netEvent('),main.indexOf('function netEnd('))+
  main.slice(main.indexOf('const netSoon ='),main.indexOf('function netShift('))+
  '\n({netEvent,netSoon})',{...S,me:1,netOn:()=>true,race:world,stepEvent:(...a)=>netCues.push(a)});
netAudio.netSoon(S.EV_WRECK,0,0);
netAudio.netEvent(S.EV_WRECK,0,0);
netAudio.netEvent(S.EV_FINISH,0,6);
netAudio.netEvent(S.EV_LAP,0,7);
assert.deepEqual(netCues,[[S.EV_WRECK,0,0]]);
console.log('PASS remote wreck');
