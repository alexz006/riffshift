// The still and the display artwork share one 1280 x 720 coordinate system.
// Use the same versioned, file:// compatible bundles as the track panoramas.
async function endingPicture(key){
  const file = ver('sky/' + key + '.js');
  if(!self.SKY?.[key]){
    const script = document.createElement('script');
    try{
      await new Promise((ok,no)=>{
        script.onload=ok; script.onerror=()=>no(new Error(file));
        script.src=file; document.head.append(script);
      });
    }finally{ script.remove(); }
  }
  const image = new Image();
  image.src = self.SKY[key];
  await image.decode();
  return image;
}

function endingHall(layer,driver,reduced){
  const canvas=layer.querySelector('canvas'), g=canvas.getContext('2d');
  const resolution=Math.min(2,Math.max(1,layer.getBoundingClientRect().width*devicePixelRatio/1280));
  canvas.width=Math.round(1280*resolution); canvas.height=Math.round(720*resolution);
  g.scale(resolution,resolution);
  // The seven winners share a baseline in the strip. The foreground heads
  // occlude the boots at the edge of the stage, just as on the host's side.
  let cast;
  const slot=PILOTS.indexOf(driver);
  const width=ceremonyWidth();
  Promise.all([endingPicture('sky_ceremony'+width),endingPicture('sky_champions'+(width===1280?448:896))])
    .then(([hall,pilots])=>{
      if(!layer.isConnected) return;
      layer.style.backgroundImage='url("'+hall.src+'")';
      cast=pilots;
    }).catch(e=>console.warn('Ceremony backdrop unavailable',e));
  function champion(){
    if(!cast || slot<0) return;
    const h=[371,368,359,375,365,364,366][slot], w=h*4/7;
    const x=325, y=436;
    g.save();
    g.beginPath();
    g.moveTo(190,40);g.lineTo(450,40);g.lineTo(450,438);
    g.lineTo(408,438);g.quadraticCurveTo(400,430,405,409);
    g.quadraticCurveTo(391,415,391,440);g.lineTo(307,440);
    g.bezierCurveTo(318,406,249,389,226,440);
    g.lineTo(190,440);g.closePath();g.clip();
    const shade=(dx,dy,rx,ry,alpha)=>{
      g.save();g.translate(x+dx,y+dy);g.scale(rx,ry);
      const shadow=g.createRadialGradient(0,0,.2,0,0,1);
      shadow.addColorStop(0,'rgba(22,12,8,'+alpha+')');shadow.addColorStop(1,'#160c0800');
      g.fillStyle=shadow;g.fillRect(-1,-1,2,2);g.restore();
    };
    shade(-8,-9,109,11,.42);
    shade(-40,-2,31,6,.86);
    shade([41,35,34,41,26,34,39][slot],-11,37,6,.92);
    const cell=cast.naturalWidth/7;
    g.drawImage(cast,slot*cell,0,cell,cast.naturalHeight,x-w/2,y-h*.98,w,h);
    g.restore();
  }
  const gold='#ffd571', ice='#a5eaff';
  function title(text,y,size,color,width=302){
    g.font='italic 700 '+size+'px Teko, Impact, sans-serif';
    g.textAlign='center'; g.fillStyle=color;
    g.fillText(text.toUpperCase(),637,y,width);
  }
  function light(x,y,target,color){
    const beam=g.createLinearGradient(0,y,0,406);
    beam.addColorStop(0,color+'0b'); beam.addColorStop(1,color+'00');
    g.fillStyle=beam;
    for(let i=0;i<10;i++){
      const spread=48+i*14;
      g.beginPath();g.moveTo(x-8-i*3,y);g.lineTo(x+8+i*3,y);
      g.lineTo(target+spread,406);g.lineTo(target-spread,406);g.fill();
    }
  }
  const paper=Array.from({length:260},()=>({
    x:Math.random()*1340-30, start:Math.random()*4.6+.7,
    speed:135+Math.random()*140, turn:Math.random()*8+4,
    color:[gold,'#fff0c0','#dc4244',ice][Math.floor(Math.random()*4)]
  }));
  return (time,story,award)=>{
    g.clearRect(0,0,1280,720);
    champion();
    const t=reduced?0:time;
    g.globalCompositeOperation='screen';
    light(269,-20,316+136*Math.sin(.63*t),'#ffcc7c');
    light(1016,-20,923+116*Math.sin(.74*t+2),'#ffdc9b');
    g.globalCompositeOperation='source-over';
    if(story){
      const p=story.planet, globe=planetGlobes[p] ||= planetGlobe(PLANETS[p]);
      g.drawImage(globe,569,126,136,136);
      title(PLANETS[p].name,303,53,ice);
      const finish=['1st','2nd','3rd'][story.place-1];
      if(story.hasClip && finish) title(divisionName(story.division)+'   /   '+finish+' place',335,26,gold);
    }else{
      const metal=g.createLinearGradient(0,197,0,262);
      metal.addColorStop(0,'#fff6b8');metal.addColorStop(.52,'#ffcb48');metal.addColorStop(1,'#ed701f');
      title(award<0?'Interplanetary':'Galactic',184,33,ice);
      const name=award<0?'RIFFSHIFT':DRIVERS[driver].name;
      title(name,268,86,'#83301f');title(name,264,86,metal);
      title(award<0?'Championship':'Champion',312,43,'#fff9e6');
    }
    // Recycle each piece above the stage while the final screen stays open.
    if(!reduced && award>=.7) for(const bit of paper){
      const age=award-bit.start,y=(age*bit.speed)%960-10;
      if(age<0 || y>730) continue;
      g.save();g.translate(bit.x+42*Math.sin(age*3+bit.turn),y);
      g.rotate(age*bit.turn);g.fillStyle=bit.color;
      g.fillRect(-4,-5,7,12*Math.cos(age*bit.turn));g.restore();
    }
  };
}

function endingLine(s){
  const rival=DRIVERS[s.rival]?.name;
  if(!s.hasClip) return [
    'It all began on KhemVII.', 'Then came the wilds of Drakonix.', 'Through the haze of Fogmire!',
    'On to the sands of NeoMojara!', 'One last stop before the final planet.', 'And it all came down to Infernox.'
  ][s.planet];
  switch(s.event){
    case 'knockout': return rival ? rival+' never saw that hit coming!' : 'That hit took a rival out of the race!';
    case 'pass': return 'Watch that move into the top three!';
    case 'lead': return 'Watch the move that took the lead!';
    case 'jump': return 'Who needs a road when you can fly?';
    default: return [
      ['Across the line in first place!', 'Watch this winning finish!', 'First to the flag!'],
      ['Second place and a spot on the podium!', 'So close to the win!', 'Second across the line!'],
      ['Third place on the podium!', 'Watch this run to third!', 'Third across the line!']
    ][s.place-1]?.[s.planet%3] || 'Take another look at that finish!';
  }
}

// A loop of many short filtered handclaps. The envelope follows the ceremony,
// independently of the song and of the replay's engine sound.
function endingApplause(){
  if(!AC || !aFxB || !optSound || !optVol.fx) return;
  const source=AC.createBufferSource(), gain=AC.createGain(), rate=AC.sampleRate;
  const buf=AC.createBuffer(2,rate*3,rate);
  for(let ch=0;ch<2;ch++){
    const data=buf.getChannelData(ch);
    for(let i=0;i<520;i++){
      const at=floor(Math.random()*data.length), decay=rate*(.009+.023*Math.random());
      const level=.035+.17*Math.random()**5, tint=.15+.5*Math.random();
      let low=0;
      for(let j=0;j<decay*5;j++){
        low+=tint*(Math.random()*2-1-low);
        data[(at+j)%data.length]+=low*level*Math.exp(-j/decay);
      }
    }
  }
  source.buffer=buf; source.loop=true;
  gain.gain.value=0; source.connect(gain); gain.connect(aFxB);
  source.start();
  let last=0;
  return (level)=>{
    if(level===last) return;
    last=level;
    gain.gain.setTargetAtTime(level||0,AC.currentTime,.075);
    if(level==null) source.stop(AC.currentTime+.35);
  };
}

let endingTick = null, endingDispose = null;
function endingFrame(dt) { endingTick?.(dt); }
function endingClose() { endingDispose?.(); }

function endingShow(stage,show){
  endingClose();
  const replay=show.replay, reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root=document.createElement('div');
  root.style.cssText='position:absolute;pointer-events:auto;overflow:hidden';
  root.innerHTML='<div style="position:absolute;inset:0;overflow:hidden;background:#030414">'+
    '<div style="position:absolute;width:1280px;height:720px;transform-origin:0 0;background:linear-gradient(#151524,#030414);background-size:cover">'+
    '<canvas style="position:absolute;inset:0;width:100%;height:100%"></canvas></div></div>'+
    '<div class=h aria-live="polite" style="position:absolute;bottom:100px;left:5%;width:90%;text-align:center;font-size:43px;line-height:1.15;text-shadow:0 2px 6px #000,0 1px 14px #000"></div>'+
    '<div style="position:absolute;right:30px;bottom:20px;display:flex;flex-direction:row-reverse;gap:14px">'+
    cBtn('exit','Main Menu','',false,'min-width:155px')+
    cBtn('watch','Replay','a',true,'display:none;min-width:140px')+'</div>';
  stage.replaceChildren(root);
  return new Promise((resolve,reject)=>{
    const backdrop=root.firstElementChild, layer=backdrop.firstElementChild;
    let size;
    const fit=()=>{
      const box=stage.getBoundingClientRect(), k=box.width/1280;
      const w=innerWidth/k,h=innerHeight/k;
      Object.assign(root.style,{left:-box.left/k+'px',top:-box.top/k+'px',width:w+'px',height:h+'px'});
      // Keep both display panels and the marshal within the visible area.
      size=Math.max(w/1280,Math.min(h/720,w/824));
      Object.assign(layer.style,{transform:'scale('+size+')',
        left:(w-1280*size)/2+'px',top:(h-720*size)*.39+'px'});
    };
    fit();
    window.addEventListener('resize',fit);
    const applause=endingApplause();
    const menu=root.querySelector('[data-a="exit"]'), again=root.querySelector('[data-a="watch"]'), caption=root.querySelector('.h');
    // A direct preview or a gamepad can start the show without browser activation.
    const unlock=()=>{
      if(AC?.state==='suspended') audioStart();
      musicTap();
    };
    root.onclick=unlock;
    window.addEventListener('keydown',unlock);
    let index=-1, story=null, state='intro', time=0, elapsed=0, ready=null, zoom=0, redraw=0, closed=false;
    const finish=err=>{
      if(closed) return;
      closed=true; endingTick=endingDispose=null;
      window.removeEventListener('keydown',unlock);
      window.removeEventListener('resize',fit);
      root.onclick=null;
      root.remove(); applause?.(null);
      if(err) reject(err); else resolve();
    };
    endingDispose=menu.onclick=()=>finish();
    const draw=endingHall(layer,show.driver,reduced);
    again.onclick=()=>{
      if(closed || state!=='hold') return;
      if(again.classList.contains('cur')) navMark(menu);
      again.disabled=true; again.style.display='none';
      index=-1; story=null; state='intro'; time=elapsed=redraw=zoom=0; ready=null;
      caption.textContent='Give it up for '+DRIVERS[show.driver].name+'!';
    };
    caption.textContent='Give it up for '+DRIVERS[show.driver].name+'!';
    const next=()=>{
      story=show.stories[++index]; elapsed=0; ready=null;
      state=story?'story':'award';
      caption.textContent=story?endingLine(story):'Six planets. One champion!';
    };
    endingTick=dt=>{
      try{
        time+=dt; elapsed+=dt; redraw+=dt;
        if(state==='intro' && elapsed>=5) next();
        else if(state==='story'){
          // Give the browser a frame to present the line before rebuilding the road.
          if(ready===null && elapsed>.08){
            ready='loading';
            const id=index, set=ok=>{ if(!closed && id===index) ready=!!ok; };
            if(story.hasClip) replay.load(index).then(set,()=>set(false));
            else set(false);
          }
          if(elapsed>=3.5 && typeof ready==='boolean'){
            if(ready){ replay.start(); state='clip'; elapsed=0; caption.textContent=''; }
            else next();
          }
        }
        if(state==='clip'){
          zoom=Math.min(1,elapsed/(reduced ? .35 : 1.05));
          if(!replay.frame(dt)){
            replay.stop(); state='return'; elapsed=0;
          }
        }else if(state==='return'){
          zoom=Math.max(0,1-elapsed/(reduced ? .35 : 1.15));
          if(!zoom) next();
        }else if(state==='award'){
          if(elapsed>=9){
            state='hold';
            again.disabled=false; again.style.display='';
            if(menu.classList.contains('cur')) navMark(again);
          }
          if(elapsed>4.5 && elapsed-dt<=4.5) caption.textContent='The cup is yours, '+DRIVERS[show.driver].name+'!';
        }
        applause?.(state==='award' && elapsed>1 ? .75 : time<3 ? .49 : state==='clip' ? 0 : .075);
        // Crossfade the entire stage over the last rendered frame. The race
        // canvas stays at its native size and never gets a black cover.
        if(zoom===1 && backdrop.style.opacity==='0') return;
        const fade=zoom*zoom*(3-2*zoom);
        backdrop.style.opacity=String(1-fade);
        if(!reduced) layer.style.transform='scale('+size+') translate(637px,235px) scale('+(1+.14*fade)+') translate(-637px,-235px)';
        if(zoom===1 || (redraw<1/30 && elapsed>dt)) return;
        redraw%=1/30;
        draw(time,story,state==='award'||state==='hold'?elapsed:-1);
      }catch(e){finish(e);}
    };
    endingTick(0);
  });
}
