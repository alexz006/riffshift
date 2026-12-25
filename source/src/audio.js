// Synthesized sound: engine, tyres, knocks, start tones (built on first input)
let AC = null, aMaster, aEngB, aFxB, aEng = null, aSkid, aSnow, aNoise; // aEngB, aFxB: engine and effects volumes
// Exhaust loop: pulse pattern for rhythm, resonances for tone.
// Pitch multipliers from idle to redline. The last two drives also follow road speed.
const engineDefaults = {
  marauder: { cycles: 12, beats:[1,.62,.85,.56,1,.54,.73,.68], tone:86, pitch:3.85, cutoff:1080, air: .29, lag:.065 },
  dirtdevil:{ cycles: 11, beats:[1,.65,.82,.52], swing:.29, tone:92, pitch:3.85, cutoff:1280, air:.31, lag:.055, gain:10**(.6/20) },
  mustang: { cycles: 10, beats:[1,.62,.72,.95,.58,.86,.97,.55], swing:.075, tone:82, pitch:3.72, cutoff:1260, air:.32, lag:.068 },
  monstertruck: { cycles: 9, beats:[1,.57,.79,.69,.98,.46,.88,.62], swing:.13, tone:73, pitch:2.86, cutoff:960, air:.36, lag:.091 },
  manticora: { cycles: 14, beats:[1,.62,.94,.71,.83], swing:.12, tone:118, pitch:4.15, cutoff:1260, air:.3, lag:.056 },
  airblade: { cycles: 16, beats:[1,.81,.9,1,.8,.93], tone:155, pitch:4.4, cutoff:1360, air:.32, lag:.058 },
  guseniza: { cycles: 7, beats:[1,.58,.73,.92,.56,.67], swing:.05, tone:61, pitch:2.55, cutoff:980, air:.27, lag:.115, gain:10**(1.3/20) },
  devildriver: { cycles: 17, beats:[], tone:85, pitch:2.27, cutoff:1130, air:.55, lag:.124 },
  xCar: { cycles: 13, beats:[1,.8,.69,.95,.73,.85], swing:.04, tone:127, pitch:3.85, cutoff:1330, air:.4, lag:.062 },
  podushka: { cycles: 13, beats:[], tone:78, pitch:2.6, cutoff:940, air:.64, lag:.155 }
};
// Second exhaust bank (or rotor pair) mixed into the normalized engine loop.
const engineVoices = {
  ...engineDefaults,
  marauder: {cycles:9, beats:[1,.45,.8,.53,1,.28,.69,.45], swing:.17, tone:135, pitch:3.85*.86, cutoff:1080*1.13, air:.29*1.16, lag:.065, layer:135*.84, blend:.64},
  dirtdevil: {...engineDefaults.dirtdevil, beats:[1,.49,.93,.36], swing:.22, tone:92*.88, pitch:3.85*.91, cutoff:1280*.85, air:.31*.92, layer:115*1.04, blend:.42},
  airblade: {cycles:13, beats:[1,.77,.94,.75,.93,.8], swing:.17, tone:172, pitch:4.4*.86, cutoff:1360*1.13, air:.32*1.16, lag:.058, rotor:true, blend:.64},
  monstertruck: {...engineDefaults.monstertruck, beats:[1,.39,.82,.59,1,.32,.71,.62], swing:.09, tone:73*.88, pitch:2.86*.91, cutoff:960*.85, air:.36*.92, layer:84*1.04, blend:.42},
  mustang: {...engineDefaults.mustang, beats:[1,.48,.66,.97,.45,.93,.68,.51], swing:.09, tone:82*.88, pitch:3.72*.91, cutoff:1260*.85, air:.32*.92, layer:107*1.04, blend:.42}
};
function engineLayer(buf,p) {
  const x=buf.getChannelData(0), rpm=p.cycles, {rotor:air,blend,layer:frequency}=p;
  // A second bank of exhaust pulses, or two beating fans. All tails wrap
  // around the same two-second loop as the in-game motor.
  const bank=new Float32Array(x.length),count=2*rpm*p.beats.length;
  if(!air)for(let j=0;j<count;j++){
    const start=round((j+.04*sin(j*2.7)+(j%2?p.swing:0))*x.length/count);
    const level=p.beats[j%p.beats.length];
    for(let i=0;i<1800;i++){
      const t=i/buf.sampleRate,a=TAU*t*frequency;
      const pulse=sin(a+.72*sin(.53*a))*exp(-60*t)+.35*sin(2.61*a)*exp(-125*t)+.19*sin(6.37*a)*exp(-250*t);
      bank[(start+i+x.length)%x.length]+=pulse*level;
    }
  }
  let power=0,mean=0;
  for(let i=0;i<x.length;i++){
    const t=TAU*i/buf.sampleRate,a=t*rpm;
    const voice=air?.55*sin(a*5+.38*sin(2*t))+.34*sin(a*6+t)+.2*sin(a*10+2*t):
      bank[i]+.28*sin(a*3+.26*sin(t*4))+.13*sin(6*a);
    x[i]=(1-blend)*x[i]+blend*Math.tanh(voice*1.6);
    mean+=x[i];power+=x[i]*x[i];
  }
  mean/=x.length;
  const scale=.43/sqrt(power/x.length-mean*mean);
  for(let i=0;i<x.length;i++)x[i]=(x[i]-mean)*scale;
}
function engineLoop(id, p) {
  // Two-second loop with whole cycles and wrapped pulse tails.
  const rate = 24000, buf = AC.createBuffer(1, rate*2, rate), data = buf.getChannelData(0);
  let seed = 227;
  const noise = () => { seed = (Math.imul(seed,1664525)+1013904223) >>> 0; return seed / 2147483648 - 1; };
  const count = 2*p.cycles*p.beats.length;
  for (let j=0; j<count; j++) {
    const start = round((j + .045*noise() + (j%2 ? (p.swing ?? .08) : 0)) * data.length/count);
    const level = p.beats[j%p.beats.length]*(1+.12*noise());
    const tone = p.tone*(1+.045*noise());
    for (let k=0; k<rate*.055; k++) {
      const t = k/rate, a = TAU*tone*t;
      const body = sin(a)*exp(-t*91) + .43*sin(2.42*a)*exp(-t*156);
      const pop = (.34*sin(4.7*a)+.19*noise())*exp(-t*340);
      let pulse = body+pop;
      if (id === 'dirtdevil') {
        // Paired exhaust beats with a short, raspy second resonance.
        pulse = sin(a+.83*(1-exp(-t*230)))*exp(-t*77)
          + .48*sin(1.74*a)*exp(-t*115) + .55*pop;
      } else if (id === 'mustang') {
        pulse = sin(a+.24*sin(2*a))*exp(-t*71) + .42*sin(1.86*a)*exp(-t*97) + .56*pop;
      } else if (id === 'monstertruck') {
        pulse = sin(a+.38*sin(a))*exp(-t*61) + .36*sin(1.53*a)*exp(-t*84) + .22*pop;
      } else if (id === 'guseniza') {
        // Low compression thump followed by a brief metallic knock.
        pulse = sin(a+.65*(1-exp(-t*260)))*exp(-t*58)
          + .32*sin(2.15*a)*exp(-t*96) + .36*sin(7.2*a)*exp(-t*245) + .28*pop;
      }
      data[(start+k+data.length)%data.length] += level*pulse;
    }
  }
  let mean=0, energy=0;
  for (let i=0; i<data.length; i++) {
    const t = TAU*i/rate, a = p.cycles*t;
    let v = data[i];
    if (id === 'devildriver') {
      v = .42*sin(4*a+.24*sin(3*t)) + .23*sin(6*a+t) + .18*sin(8*a) + .08*sin(13*a+.5*t);
    } else if (id === 'podushka') {
      // Two slightly detuned fans with a slow beating overtone.
      v = .45*sin(5*a+.16*sin(2*t)) + .24*sin(5*a+1.5*t) + .17*sin(10*a) + .09*sin(15*a+2*t);
    } else {
      if (id === 'guseniza') v += .23*sin(6*a+.19*sin(2*t)) + .1*sin(9*a);
      else if (id === 'dirtdevil') v += .19*sin(4*a+.24*sin(3*t));
      else v += .2*sin(a*p.beats.length/2 + .12*sin(t*3));
      if (id === 'airblade') v = .58*v + .28*sin(6*a) + .11*sin(9*a+t) + .07*sin(12*a+t);
      if (id === 'xCar') v = .74*v + .22*sin(5*a+.18*sin(2*t)) + .11*sin(10*a+t);
    }
    data[i] = Math.tanh(v*1.65);
    mean += data[i]; energy += data[i]*data[i];
  }
  mean /= data.length;
  const scale = .43/sqrt(energy/data.length-mean*mean);
  for (let i=0; i<data.length; i++) data[i] = (data[i]-mean)*scale;
  if(p.blend) engineLayer(buf,p);
  return buf;
}
function engineSelect(id) {
  const e = aEng, p = engineVoices[id];
  if (e.id === id) return p;
  if (e.motor) { e.motor.stop(); e.motor.disconnect(); }
  const motor = AC.createBufferSource();
  motor.buffer = p.buffer ??= engineLoop(id,p);
  motor.loop = true; motor.connect(e.f); motor.start();
  e.id = id; e.motor = motor;
  return p;
}
function audioStart() {
  if (AC || !optSound) { if (AC && AC.state !== 'running') AC.resume().catch(() => {}); return; }
  try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  aMaster = AC.createGain(); aMaster.gain.value = optVol.all * 0.6; aEngB = AC.createGain(); aEngB.gain.value = optVol.engine; aEngB.connect(aMaster); aFxB = AC.createGain(); aFxB.gain.value = optVol.fx; aFxB.connect(aMaster);
  const comp = AC.createDynamicsCompressor(); aMaster.connect(comp); comp.connect(AC.destination);
  combatStart();
  // 2 s noise buffer
  aNoise = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate); { const d = aNoise.getChannelData(0); let s = 12345; for (let i = 0; i < d.length; i++) { s = (Math.imul(s, 1103515245) + 12345) | 0; d[i] = (s >>> 8) / 8388608 - 1; } }
  const g = AC.createGain(), f = AC.createBiquadFilter();
  g.gain.value = 0; f.type = 'lowpass'; f.Q.value = .3;
  f.connect(g); g.connect(aEngB);
  // Air intake and track chatter share a filtered noise stream.
  const air = AC.createBufferSource(), band = AC.createBiquadFilter(), breath = AC.createGain();
  air.buffer = aNoise; air.loop = true; band.type = 'bandpass'; band.Q.value = .85;
  breath.gain.value = 0; air.connect(band); band.connect(breath); breath.connect(g); air.start();
  const tread = AC.createOscillator(), depth = AC.createGain();
  // Short track clacks driven by road speed.
  tread.setPeriodicWave(AC.createPeriodicWave(new Float32Array([0,1,.62,.45,.29,.21,.17,.12,.08]),new Float32Array(9)));
  depth.gain.value = 0; tread.connect(depth); depth.connect(breath.gain); tread.start();
  aEng = { g, f, band, breath, tread, depth };
  // S2: low tyre friction with a softer tread resonance.
  const sn = AC.createBufferSource(), cut = AC.createBiquadFilter(), out = AC.createGain();
  sn.buffer = aNoise; sn.loop = true;
  cut.type = 'lowpass'; cut.frequency.value = 760 * 1.48; cut.Q.value = -3;
  cut.connect(out); out.gain.value = 0; out.connect(aFxB);
  function tyreBand(hz, width, level) {
    const filter = AC.createBiquadFilter(), mix = AC.createGain();
    filter.type = 'bandpass'; filter.frequency.value = hz; filter.Q.value = width;
    mix.gain.value = level; sn.connect(filter).connect(mix).connect(cut);
    return filter.frequency;
  }
  aSkid = { gain: out.gain, body: tyreBand(335, 1.05, .176), rub: tyreBand(760, 2.3, .092) };
  sn.start();
}
// SN1: soft powder with small, overlapping bursts of compressed snow.
function snowVoice() {
  const air=.86,body=.22,grain=.06,density=58,span=.077,crisp=.32;
  const hz=24000,buf=AC.createBuffer(1,hz*4,hz),data=buf.getChannelData(0);
  let seed=5849;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  let mid=0,bass=0,top=0,sub=0,swirl=0;
  for(let i=0;i<data.length;i++){
    const n=2*rand()-1;
    top+=.73*(n-top);mid+=.26*(top-mid);bass+=.085*(mid-bass);sub+=.026*(bass-sub);
    swirl+=.002*(n-swirl);
    data[i]=air*((mid-bass)+crisp*.35*(top-mid))*(.76+swirl*4)+body*.46*(bass-sub);
  }
  for(let at=0;at<data.length;at+=Math.round((.23+1.54*rand())*hz/density)){
    const len=Math.round(hz*span*(.42+rand())),level=.35+.95*rand();
    const tone=(.042+.13*crisp)*(.65+.7*rand());
    let a=0,b=0,c=0,d=0;
    for(let k=0;k<len&&at+k<data.length;k++){
      const u=k/len,n=2*rand()-1;
      a+=.68*(n-a);b+=.28*(a-b);c+=tone*(b-c);d+=.025*(c-d);
      const pressure=Math.min(1,u*7)*(1-u)**1.5;
      const crack=Math.min(1,k/6)*(1-u)**5;
      data[at+k]+=level*(body*3.6*(c-d)*pressure+grain*1.9*(a-b)*crack);
    }
  }
  const scale=.062/Math.sqrt(data.reduce((s,x)=>s+x*x,0)/data.length);
  for(let i=0;i<data.length;i++)data[i]=Math.tanh(data[i]*scale);
  const src=AC.createBufferSource(), out=AC.createGain();
  src.buffer=buf; src.loop=true; out.gain.value=0;
  src.connect(out).connect(aFxB); src.start();
  return {gain:out.gain,rate:src.playbackRate};
}
// Schedule the stop on the audio clock.
function audioCarStop() {
  if (!aEng?.active) return;
  aEng.active = false;
  const t = AC.currentTime;
  for (const gain of [aEng.g.gain, aSkid.gain, aSnow?.gain]) {
    if (!gain) continue;
    const level = gain.value;
    gain.cancelScheduledValues(t);
    gain.setValueAtTime(level, t);
    gain.linearRampToValueAtTime(0, t + .012);
  }
}
// per frame: rpm 0..1, throttle 0..1, speed m/s, slip, grounded
function audioFrame(rev, thr, speed, slip, ground, on, id, cover=0, isSnow=false) {
  if (!AC) return;
  if (!on) return audioCarStop();
  if (!aEng.active) {
    for (const gain of [aEng.g.gain, aSkid.gain]) gain.cancelScheduledValues(AC.currentTime);
    aSnow?.gain.cancelScheduledValues(AC.currentTime);
    aEng.active = true;
  }
  const p = engineSelect(id), t = AC.currentTime, road = clamp(speed/48,0,1);
  const rpm = clamp((rev - 1/7)*7/6,0,1);
  const load = id === 'podushka' || id === 'devildriver' ? .35*rpm+.65*road : rpm;
  const target = (param, value, lag) => param.setTargetAtTime(value,t,lag);
  target(aEng.motor.playbackRate, 1 + (p.pitch-1)*load + thr*.08, p.lag);
  target(aEng.f.frequency, 295 + p.cutoff*(.54*thr+.68*load), .065);
  target(aEng.band.frequency, 250 + p.cutoff*(.32+.6*load), .09);
  target(aEng.breath.gain, p.air*(.26+.54*thr+.42*load), .07);
  target(aEng.tread.frequency, 4+road*46, .055);
  target(aEng.depth.gain, id === 'guseniza' && ground ? .72*min(1,road*2.4) : 0, .06);
  target(aEng.g.gain, (.2 + thr*.19 + load*.105) * (p.gain ?? 1), .07);
  const crunch = ground && isSnow ? cover * sstep(2,14,speed) : 0;
  if (crunch && !aSnow) aSnow=snowVoice();
  if (aSnow) {
    target(aSnow.rate,.72+.45*road,.075);
    target(aSnow.gain,.62*crunch,crunch ? .025 : .035);
  }
  const sk = ground && id !== 'devildriver' ? clamp((slip - 0.25) * 1.6, 0, 1) * clamp(speed / 12, 0, 1) : 0;
  const flex = .62 * Math.sin(37 * t) + .38 * Math.sin(61 * t + .6);
  target(aSkid.body, 335 * (.88 + .12 * sk), .07);
  target(aSkid.rub, 760 * (.89 + .11 * sk + .035 * flex), .028);
  target(aSkid.gain, sk * (1 - .85 * cover) * (1 + .13 * flex), .055);
}
// knock at speed m/s
// M3 and L6 share the combat compressor and Effects volume.
function mineCue(rate){
  const src=uiWave('car',rate),n=round(rate*.089);
  return Float32Array.from({length:n},(_,j)=>{
    const p=j*1.22,k=Math.floor(p);
    return (src[k]+(src[k+1]-src[k])*(p-k))*min(1,(n-j-1)/300);
  });
}
function wallSound(rate){
  const n=Math.round(rate*.41),x=new Float32Array(n);
  let seed=341+23*11+853*5;
  const noise=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2147483648-1);
  function hit(at,amp,f,d,rough=0){
    const from=Math.round(at*rate);
    for(let i=from;i<Math.min(n,from+rate*d*6);i++){
      const t=(i-from)/rate,a=TAU*f*t;
      x[i]+=amp*Math.min(1,t*1500)*Math.exp(-t/d)*(Math.sin(a+rough*Math.sin(2.31*a))+.21*Math.sin(a*1.78));
    }
  }
  function rush(at,amp,lo,hi,rise,d){
    const from=Math.round(at*rate),a=1-Math.exp(-TAU*lo/rate),b=1-Math.exp(-TAU*hi/rate);
    let lp=0,hp=0;
    for(let i=from;i<Math.min(n,from+rate*(rise+6*d));i++){
      const t=(i-from)/rate,w=noise();lp+=a*(w-lp);hp+=b*(w-hp);
      x[i]+=amp*(hp-lp)/Math.sqrt(b)*Math.min(1,t/rise)*Math.exp(-Math.max(0,t-rise)/d);
    }
  }
  rush(0,1.22,120,3500,.001,.036);
  hit(.001,1,128,.041,.65);
  for(let j=0;j<3;j++)rush(.027+j*.021,.7-j*.062,430,4800,.003,.018);
  let peak=0;
  for(let i=0;i<n;i++){
    x[i]*=Math.min(1,i/32,(n-i-1)/(rate*.035));
    peak=Math.max(peak,Math.abs(x[i]));
  }
  return [.007,.012].map(t=>{
    const d=Math.round(t*rate);
    return Float32Array.from(x,(v,i)=>.85*Math.tanh((v+.09*(x[i-d]||0))*1.65/peak));
  });
}

let knockBuffer, mineBuffer;
const knockUntil=[0,0];
function cueBuffer(channels){
  const buffer=AC.createBuffer(channels.length,channels[0].length,44100);
  channels.forEach((data,i)=>buffer.copyToChannel(data,i));
  return buffer;
}
function playCue(buffer,level,x,y,rate=1,send=0,z,motion){
  const src=AC.createBufferSource(), gain=AC.createGain();
  const sound={src,gain,level,x,y,z,motion};
  src.buffer=buffer;
  src.loop=!!motion?.loop;
  src.playbackRate.value=rate;
  if(x===undefined){
    gain.gain.value=level;
    src.connect(gain).connect(combatBus);
  }else{
    sound.pan=AC.createStereoPanner();
    sound.filter=AC.createBiquadFilter();
    sound.filter.type='lowpass';
    sound.filter.Q.value=-3;
    if(motion)gain.gain.value=0;
    else positionCue(sound,true);
    src.connect(sound.filter).connect(gain).connect(sound.pan).connect(combatBus);
  }
  if(send){
    combatRoom??=makeCombatRoom(combatBank.room);
    sendToRoom(gain,combatRoom,send*(x===undefined?1:.78));
  }
  combatTails.add(sound);
  src.onended=()=>combatTails.delete(sound);
  src.start(AC.currentTime,motion?.offset??0);
  return sound;
}
function audioKnock(v,x,y,crash=false,z) {
  const far=x===undefined?0:1;
  if (!AC || !optSound || v < 1.5 || AC.currentTime < knockUntil[far]) return;
  // One contact may report a knock on several consecutive simulation steps.
  knockUntil[far]=AC.currentTime+.075;
  const scale=clamp(v/22,.08,1);
  const cue=combatBank?.[crash?'crash':'wall'];
  if(cue)playCue(cue.buffer,cue.level*scale,x,y,1,cue.send,z);
  else playCue(knockBuffer ??= cueBuffer(wallSound(44100)), .19*scale,x,y,1,0,z);
}
function audioMine(x,y,z){
  if(AC && optSound) playCue(mineBuffer ??= cueBuffer([mineCue(44100)]), .78,x,y,1,0,z);
}
// blast: falling thump and noise burst
function audioBoom(lv) {
  if (!AC) return;
  const t = AC.currentTime, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(), o = AC.createOscillator(), og = AC.createGain();
  s.buffer = aNoise; s.playbackRate.value = 0.4; f.type = 'lowpass'; f.frequency.setValueAtTime(2600, t); f.frequency.exponentialRampToValueAtTime(110, t + 0.55);
  g.gain.setValueAtTime(min(1.2, lv), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.7 + lv * 0.3); s.connect(f); f.connect(g); g.connect(aFxB); s.start(t, 0.3, 1.4);
  o.type = 'sine'; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.4); og.gain.setValueAtTime(min(1.2, lv), t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
  o.connect(og); og.connect(aFxB); o.start(t); o.stop(t + 0.6);
}
function audioTone(hz, len) {
  if (!AC) return;
  const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime; o.type = 'square'; o.frequency.value = hz;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g); g.connect(aFxB); o.start(t); o.stop(t + len + 0.02);
}
// Menu sounds. choice: one short tone, selected: five rising notes, car: two bell notes out of noise.
const UI_LEN = { choice: 0.13, selected: 0.26, car: 0.15 };
function uiWave(name, rate) {
  const out = new Float32Array(ceil(UI_LEN[name] * rate)), low = TAU * 0.94; let a = 0, m = 0, s = 7;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate; let v = 0;
    if (name === 'choice') {
      a += low * 788 / rate; const e = 0.17 * min(1, t / 0.004) * (0.94 * exp(-max(0, t - 0.005) / 0.0118) + 0.06 * exp(-t / 0.03));
      v = e * (sin(a) + 0.02 * sin(3 * a) + 0.01 * sin(5 * a)) + 0.02 * sin(TAU * 165 * t) * exp(-t / 0.006);
    } else if (name === 'selected') {
      const k = t < 0.02 ? 0 : t < 0.051 ? 1 : t < 0.084 ? 2 : t < 0.118 ? 3 : 4; a += low * [526, 789, 1325.5, 1985.5, 2104][k] / rate;
      v = [0.13, 0.148, 0.14, 0.127, 0.126][k] * min(1, t / 0.002) * exp(-max(0, t - 0.154) / 0.0125) * (sin(a) + 0.5 * sin(3 * a) + 0.13 * sin(4 * a) + 0.41 * sin(5 * a) + 0.33 * sin(9 * a));
    } else {
      // carrier to modulator 8:3, second note an octave lower
      const two = t >= 0.047, u = two ? t - 0.047 : t, f = two ? 2809 : 5618; s = (Math.imul(s, 1103515245) + 12345) | 0;
      const noise = (s >>> 8) / 8388608 - 1, rough = 1 - sstep(two ? 0.014 : 0.022, two ? 0.024 : 0.034, u), deep = two ? 1.5 * exp(-max(0, u - 0.022) / 0.0085) : 1.1;
      m += low * f * 3 / 8 / rate; a += low * f / rate;
      const bell = sin(a + (deep + rough * 5) * sin(m) + rough * 2.2 * noise), e = two ? 0.165 * exp(-max(0, u - 0.025) / 0.075) : 0.135;
      v = e * min(1, t / 0.004) * (1 - sstep(0.112, 0.12, t)) * (bell * (1 - 0.35 * rough) + rough * noise * 0.75);
    }
    out[i] = v;
  }
  return out;
}
const uiBuf = {};
function uiSound(name) {
  if (!optSound) return; audioStart(); if (!AC) return;
  if (!uiBuf[name]) { const w = uiWave(name, AC.sampleRate); uiBuf[name] = AC.createBuffer(1, w.length, AC.sampleRate); uiBuf[name].getChannelData(0).set(w); }
  const n = AC.createBufferSource(), g = AC.createGain(); n.buffer = uiBuf[name]; g.gain.value = 1.1; n.connect(g); g.connect(aFxB); n.start();
}
// apply optVol, optSound
function volSet() {
  if (voiceBus) voiceBus.gain.setTargetAtTime(optVol.voice, AC.currentTime, .02);
  musicSettings();
  if (AC) { const t = AC.currentTime; aMaster.gain.setTargetAtTime(optSound ? optVol.all * 0.6 : 0, t, 0.05); aEngB.gain.setTargetAtTime(optVol.engine, t, 0.05); aFxB.gain.setTargetAtTime(optVol.fx, t, 0.05); }
}
const audioMute = () => volSet();
// Music through HTMLAudioElement.
const MUSIC_FADE = .5;
let music = null, musicLast = -1, musicGoes = () => false, musicErr = '', musicWant = false, musicTry = 0;
let musicTimer = 0, musicIn = 0, musicOut = null;
// iOS: one player for all songs, opened by a tap, its volume set by a gain node
let musicBox = null, musicGain = null, musicVol = 0, musicShut = false; // musicShut: the browser waits for a tap
function musicReady() {
  if (!IOS || musicBox || !AC) return;
  try {
    const box = new Audio(), gain = AC.createGain(); gain.gain.value = 0;
    AC.createMediaElementSource(box).connect(gain); gain.connect(AC.destination); box.load(); musicBox = box; musicGain = gain;
  } catch (e) { console.warn('music: ' + e.message); }
}
function musicTap() { if (musicShut && music && musicWant && !musicOut && musicEnabled() && musicGoes()) musicStart(); }
const musicLoud = (v) => { musicVol = v; if (musicBox) musicGain.gain.value = v; else music.volume = v; };
const musicEnabled = () => optSound && optVol.all > 0 && optVol.music > 0;

function musicRelease() {
  clearInterval(musicTimer);
  musicTimer = 0;
  musicOut = null;
  musicShut = false;
  if (!music) return;
  music.onended = music.onerror = null;
  music.pause();
  music.removeAttribute('src');
  music.load(); // abort any pending download
  music = null;
}

function musicUpdate() {
  if (!music) return;
  const t = music.currentTime;
  const tail = Number.isFinite(music.duration) ? (music.duration - t) / MUSIC_FADE : 1;
  const envelope = clamp(min(1, (t - musicIn) / MUSIC_FADE, tail), 0, 1);
  let volume = clamp(optVol.all * optVol.music * voiceDuck * envelope, 0, 1);
  if (musicOut) {
    // Time a manual stop in real time.
    const left = 1 - (performance.now() - musicOut.start) / (1000 * MUSIC_FADE);
    volume = min(volume, musicOut.volume * max(0, left));
    if (left <= 0) {
      clearInterval(musicTimer);
      musicTimer = 0;
      musicOut = null;
      musicLoud(0);
      music.pause();
      if (musicWant) musicNext();
      return;
    }
  }
  musicLoud(volume);
}

function musicSettings() {
  if (!musicEnabled()) musicRelease();
  else if (music) musicUpdate();
  else if (musicWant && musicGoes()) musicNext();
}

function musicStart() {
  const song = music;
  // Keep the current level after a pause during the fade.
  const ceiling = optVol.all * optVol.music * voiceDuck;
  musicIn = song.currentTime - MUSIC_FADE * clamp(musicVol / ceiling, 0, 1);
  musicOut = null;
  musicShut = false;
  if (!musicTimer) musicTimer = setInterval(musicUpdate, 16);
  song.play()?.catch(e => {
    if (song !== music || e.name === 'AbortError') return;
    if (e.name === 'NotAllowedError') musicShut = true; else song.onerror(e);
  });
}

function musicNext() {
  musicRelease();
  if (!musicWant || !musicEnabled() || !MUSIC.length) return;
  let k; do k = Math.floor(Math.random() * MUSIC.length); while (MUSIC.length > 1 && k === musicLast);
  musicLast = k;
  musicReady();
  const song = music = musicBox || new Audio();
  musicLoud(0);
  song.onended = () => {
    if (musicWant && (musicOut || musicGoes())) { musicTry = 0; musicNext(); }
    else musicRelease();
  };
  song.onerror = e => {
    musicErr = e.message || 'cannot load ' + song.src;
    console.warn('music: ' + musicErr);
    musicRelease();
    if (musicWant && ++musicTry < 3 && MUSIC.length > 1) musicNext();
  };
  musicErr = '';
  song.src = MUSIC[k];
  musicStart();
}

function musicStop() {
  musicWant = false;
  if (!music || music.paused || musicOut) return;
  musicOut = { start: performance.now(), volume: musicVol };
}

function musicPlay(goes) {
  musicGoes = goes;
  musicTry = 0;
  // Replace the old song after its fade-out.
  musicStop();
  musicWant = true;
  if (!musicOut) musicNext();
}

function musicOn() {
  musicWant = true;
  if (!musicEnabled() || !musicGoes()) return;
  if (!music || music.ended || music.error) { musicTry = 0; musicNext(); }
  else musicStart();
}
