import {readFileSync} from 'node:fs';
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
