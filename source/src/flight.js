function flightAudio() {
  if (!optSound || !optVol.all || !optVol.fx) return;
  audioStart();
  if (!AC) return;
  if (AC.state==='suspended') AC.resume().catch(()=>{});
  const noise=AC.createBufferSource(), turbine=AC.createOscillator(), hum=AC.createGain();
  const filter=AC.createBiquadFilter(), volume=AC.createGain();
  noise.buffer=aNoise; noise.loop=true;
  filter.Q.value=.55;
  turbine.type='triangle'; hum.gain.value=.18;
  volume.gain.value=0;
  noise.connect(filter).connect(volume);
  turbine.connect(hum).connect(volume);
  volume.connect(aFxB);
  noise.start(); turbine.start();
  return {
    update(t) {
      const f=clamp(t/voyage.seconds,0,1), speed=Math.sin(PI*f)**2;
      const power=(.53+.22*speed)*(1-sstep(.8,1,f));
      const now=AC.currentTime;
      volume.gain.setTargetAtTime(power*.74,now,.05);
      filter.frequency.setTargetAtTime(190+power*980+speed*420,now,.08);
      turbine.frequency.setTargetAtTime(48+power*83+speed*74,now,.08);
    },
    stop() {
      volume.gain.setTargetAtTime(0,AC.currentTime,.018);
      noise.stop(AC.currentTime+.12); turbine.stop(AC.currentTime+.12);
    }
  };
}

async function campaignFlight(from,to) {
  const stage=$('cg');
  campScr=stage.dataset.screen='flight';
  stage.innerHTML='<canvas width="1280" height="720" style="position:absolute;inset:0;box-shadow:0 0 0 100vmax #030510;pointer-events:auto"></canvas>'+
    cBtn('skip','Skip','a',false,'position:absolute;right:40px;bottom:26px;min-width:125px');
  const skip=stage.querySelector('button');
  const inputs=new AbortController();
  let frame, sound, draw;
  try {
    // Keep the campaign click's user activation, before preparing the scene.
    sound=flightAudio();
    const backdrop=stage.querySelector('canvas');
    draw=await voyage.make(backdrop,from,to);
    await new Promise((resolve,reject)=>{
      skip.onclick=()=>resolve();
      let previous=performance.now(), t=0, waiting=false;
      function start() {
        if (sound && AC.state!=='running' && AC.state!=='closed') {
          if (waiting) return;
          waiting=true;
          draw(0,true);
          const hint=document.createElement('div');
          hint.className='h';
          hint.style.cssText='position:absolute;bottom:32px;left:50%;transform:translateX(-50%);font-size:30px;pointer-events:none';
          hint.textContent='Tap, click or press Space to begin';
          // Avoid flashing the prompt while a permitted context starts up.
          const timer=setTimeout(()=>stage.appendChild(hint),180);
          const options={signal:inputs.signal};
          AC.addEventListener('statechange',start,options);
          backdrop.addEventListener('click',audioStart,options);
          backdrop.addEventListener('touchend',audioStart,options);
          window.addEventListener('keydown',e=>{
            if (e.code==='Space' && !e.repeat) { e.preventDefault(); audioStart(); }
          },options);
          inputs.signal.addEventListener('abort',()=>{ clearTimeout(timer); hint.remove(); },{once:true});
          return;
        }
        inputs.abort();
        previous=performance.now();
        animate(previous);
      }
      function animate(now) {
        try {
          // A delayed frame or restored tab must not jump over a whole shot.
          t+=clamp(now-previous,0,50)/1000;
          previous=now;
          draw(t,waiting);
          sound?.update(t);
          if (t>=voyage.seconds) resolve(); else frame=requestAnimationFrame(animate);
        } catch (e) { reject(e); }
      }
      start();
    });
  } finally {
    inputs.abort();
    cancelAnimationFrame(frame);
    skip.disabled=true;
    sound?.stop();
    draw?.close();
  }
}
