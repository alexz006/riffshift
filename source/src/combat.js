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
const combatBuffers=[], EAR_NEAR=30, EAR_MIN=.25;
let combatBus,combatTake=0;
function combatStart(){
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
// Listener: the point the camera looks at and its right-hand direction.
let earX=0,earY=0,earRx=0,earRy=0;
function combatEar(eye){
  const fx=eye.tx-eye.ex, fy=eye.ty-eye.ey, l=Math.hypot(fx,fy)||1;
  earX=eye.tx;earY=eye.ty;earRx=fy/l;earRy=-fx/l;
}
// Output node and level of a place.
function earOut(x,y){
  if(x===undefined)return [combatBus,1];
  const dx=x-earX, dy=y-earY, d=Math.max(EAR_NEAR,Math.hypot(dx,dy));
  const pan=AC.createStereoPanner();
  pan.pan.value=.9*clamp((dx*earRx+dy*earRy)/d,-1,1);
  pan.connect(combatBus);
  return [pan,Math.max(EAR_MIN,Math.sqrt(EAR_NEAR/d))];
}
function combatPlay(row,x,y){
  const out=AC && optSound && earOut(x,y);
  if(!out)return;
  const src=AC.createBufferSource(), gain=AC.createGain();
  const take=row===0?combatTake++%4:0;
  src.buffer=combatBuffers[take?5+take:row];
  gain.gain.value=combatGains[row]*out[1];
  src.connect(gain).connect(out[0]);
  src.start();
}
function combatShot(desc,mount,x,y){
  const extra=mount && desc.extras?.[mount-1];
  const gun=extra?EXTRA_GUNS[extra.id]:desc.gun;
  combatPlay(gun.look===1?2:gun.every<=.1?0:1,x,y);
}
