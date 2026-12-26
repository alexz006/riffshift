// Seconds on screen, seconds since green, playback rate, camera car, lens, optional projectile index.
// Each reel runs forward so cuts can reuse the previous interpolation buffers.
const TRAILER_REELS = [
  { planet:0, start:0, shots:[
    [0,-2.8,1,2,'wide'], [1.8,-1,1,0,'wheel'], [3,.2,1,3,'front'],
    [4.5,1.7,1,0,'chase'], [5.6,2.85,1,2,'trap'], [6.5,3.8,1,5,'side'],
    [7.6,5.95,1,0,'rush']
  ]},
  { planet:1, start:9, title:'FULL THROTTLE', shots:[
    [10,4,1,3,'sweep'], [12,7,1,2,'rush'], [13.85,11.5,1,1,'rocket',2],
    [15,26.65,1,0,'blast'], [16.6,34.05,1,3,'side']
  ]},
  { planet:2, start:18, title:'WEAPONS HOT', shots:[
    [19,.95,1,0,'chase'], [20.4,11.15,1,0,'rocket',3], [21.4,13.4,1,1,'front'],
    [23,15.6,1,4,'blast'], [24.7,30.75,1,3,'wide'], [26,32.85,1,1,'rush']
  ]},
  { planet:3, start:27, title:'NO BRAKES', shots:[
    [28,1.4,1,2,'front'], [29.6,3.45,1,1,'wide'], [31,4.85,1,2,'sweep'],
    [32.7,8,1,4,'blast'], [34.2,22.5,1,0,'side']
  ]},
  { planet:4, start:36, title:'TAKE FLIGHT', shots:[
    [37,2.8,1,2,'wide'], [39,5.15,1,0,'rush'],
    [40.2,6.35,.35,0,'jump'], [42.2,7.05,1,0,'front'], [43.5,9.3,1,5,'chase']
  ]},
  { planet:5, start:45, title:'FINAL LAP', shots:[
    [46,.94,1,3,'front'], [46.95,13.93,1,5,'rocket',4],
    [48.55,20.36,1,0,'blast'], [49.9,22.64,1,4,'caldera'],
    [51.6,32.7,1,5,'duel'], [53.2,47.02,1,3,'rush'], [54.85,48.67,1,3,'finish']
  ]}
];
function trailerRace(p) {
  const track=p===5 ? trackMake(803570359,5,1) : trackMake(901+p,p,p&1,{trailer:true});
  // The filmed races keep the rail heights they were staged with.
  if(p===1||p===2) track.trailerWallHeight=TRACK_WALL*(p===2?.5:1);
  const types=CAR_TYPES.map((_,i)=>i).filter(i=>carOn(i,p));
  const desc=Array.from({length:6},(_,i)=>({type:types[(i+p)%types.length],driver:i?i+3:0}));
  const r=raceMake({track,cars:6,laps:1,seed:77+p,level:2,desc,bots:[0,1,1,1,1,1],grid:[5,0,1,2,3,4],money:true});
  r.paint=Uint8Array.of(0,1,2,3,4,5);
  const prev=r.cars.slice(), keys=[0,0], B=new Uint8Array(6), T=new Int8Array(6);
  function step(){
    prev.set(r.cars);
    for(let i=0;i<6;i++){ botKeys(r,i,keys); B[i]=keys[0]; T[i]=keys[1]; }
    raceStep(r,B,T);
  }
  return {r,prev,step,desc};
}

// Generate compact footage in memory. Never touch the campaign recorder or save.
async function trailerFilm(reel) {
  const {r,prev,step,desc}=trailerRace(reel.planet);
  watchPads(r);
  const end=RACE_COUNT+Math.ceil((reel.shots.at(-1)[1]+3)*SIM_HZ);
  // Keep the exact impact tick for fast projectiles in close-up.
  const closeUp=new Uint8Array(end);
  for(const [j,[begin,offset,,,view]] of reel.shots.entries()){
    if(view!=='rocket') continue;
    const from=RACE_COUNT+Math.floor(offset*SIM_HZ);
    const until=reel.shots[j+1]?.[0];
    closeUp.fill(1,from,until==null ? end : from+Math.ceil((until-begin)*SIM_HZ));
  }
  const frames=[];
  for(let t=0;t<end;t++) if(closeUp[t] || t%REPLAY_EVERY===0) frames.push(t);
  frames.push(end);
  const ticks=Int32Array.from(frames), count=ticks.length;
  const width=r.n*replayWidth(REPLAY_CAR), cars=new Float32Array(count*width);
  const items=new Uint8Array(count*r.items.length), brakes=new Uint8Array(count*r.n);
  const mines=[], shots=[], events=[];
  for(let i=0;i<count;i++){
    while(r.tick<ticks[i]){
      step();
      soundEvents(r,prev,(e,slot,value)=>events.push([r.tick,e,slot,value,...soundPosition(r,e,slot)]));
    }
    for(let j=0,to=i*width;j<r.n;j++) to=replayPack(REPLAY_CAR,r.cars,j*CAR_N,cars,to);
    items.set(r.items,i*r.items.length);
    mines.push(replayLive(REPLAY_MINE,r.mines,MINE_N,M_T));
    shots.push(replayLive(REPLAY_SHOT,r.shots,SHOT_N,S_T));
    if(i%100===99) await new Promise(resolve=>setTimeout(resolve,0));
  }
  const best={start:0,fin:end,end,ticks,cars,items,brakes,mines,shots,events};
  return replayPlayer(replayClip({race:r,setup:{desc,paint:r.paint},best},reel.planet,reel.planet&1,0),true);
}

function trailerCamera(r,slot,view,u,dt,cut,state,projectile=0){
  const C=r.cars, o=slot*CAR_N, x=C[o],y=C[o+1],z=C[o+2];
  const yaw=atan2(C[o+C_VY],C[o+C_VX]), tr=r.track;
  const dir=hypot(C[o+C_VX],C[o+C_VY])<3 ? atan2(tr.dy[0],tr.dx[0]) : yaw;
  const turn=dir-state.yaw;
  if(cut||!C[o+C_DEAD]) state.yaw+=atan2(sin(turn),cos(turn))*(cut?1:1-exp(-dt*8));
  const c=cos(state.yaw),s=sin(state.yaw);
  let forward,side,h,lead,fov;
  switch(view){
    case 'trap': {
      // Hold the first mine in frame as the pack catches up.
      if(cut){
        const [tx,ty,tz]=r.mines;
        state.trap={ex:tx+4*c-5*s,ey:ty+4*s+5*c,ez:tz+1.6,tx,ty,tz:tz+.6,fov:.94};
      }
      return state.trap;
    }
    case 'rocket': {
      const q=projectile*SHOT_N, S=r.shots, tx=S[q+S_X],ty=S[q+S_X+1],tz=S[q+S_X+2];
      if(tr.planet===5){
        // This shot hits at age 121. Ease along the flight axis over the
        // final 12 ticks, keeping lateral offset fixed through the flash.
        if(cut){
          state.bearing=atan2(S[q+S_V+1],S[q+S_V]);
          state.travel=hypot(S[q+S_V],S[q+S_V+1])/SIM_HZ;
        }
        const age=S[q+S_T];
        if(age>0 || !state.hit){
          const a=state.bearing, brake=age>0 ? clamp((age-109)/12,0,1) : 1;
          const back=5+6*state.travel*brake*brake;
          state.rocket={ex:tx-back*cos(a)+1.6*sin(a),ey:ty-back*sin(a)-1.6*cos(a),
            ez:tz+1.3,tx,ty,tz,fov:.95};
          state.hit=age<0;
        }
        return state.rocket;
      }
      // Follow the projectile itself, then hold the impact through the flash.
      if(cut || S[q+S_T]>0){
        const a=atan2(S[q+S_V+1],S[q+S_V]);
        state.rocket={ex:tx-5*cos(a)+2*sin(a),ey:ty-5*sin(a)-2*cos(a),ez:tz+1.6,tx,ty,tz,fov:.95};
      }
      if(S[q+S_T]<0) Object.assign(state.rocket,{tx,ty,tz});
      return state.rocket;
    }
    case 'sweep': {
      // A descending helicopter pass, independent of steering corrections.
      if(cut) state.heading=state.yaw;
      const a=state.heading+1.2+1.3*u;
      return {ex:x+19*cos(a),ey:y+19*sin(a),ez:z+17-11*u,tx:x,ty:y,tz:z+.7,fov:.95};
    }
    case 'blast':
      // Pull back from the wreck without changing heading at the instant of impact.
      if(tr.planet===2){forward=12-3*u;side=-5;h=2+2*u;}
      else if(tr.planet===3){forward=5-9*u;side=12;h=6-3*u;}
      else {forward=-10-6*u;side=5;h=3+3*u;}
      lead=0;fov=.9;break;
    case 'caldera': forward=-15+6*u;side=-11+6*u;h=18-11*u;lead=1;fov=.89;break;
    case 'duel': forward=-3-6*u;side=15;h=6-2*sin(PI*u);lead=3;fov=.88;break;
    case 'wide': forward=-27+14*u;side=21-12*u;h=25-16*u;lead=6;fov=.93;break;
    case 'front': forward=13-5*u;side=5-7*u;h=3.4-1.6*u;lead=-1;fov=.76;break;
    case 'side': forward=5-11*u;side=-10;h=2+2*u;lead=0;fov=.76;break;
    case 'jump':
      // Outside the barrier the ray below the lens misses the deck.
      // Rise before touchdown so the near edge stays below the car.
      forward=-6+10*u;side=13;h=3.7-2*sin(PI*u);lead=1;fov=.75;break;
    case 'wheel': forward=-4.5;side=-3+u;h=.32;lead=.7;fov=.92;break;
    case 'mine': forward=-12;side=2;h=2.8;lead=-3;fov=.88;break;
    case 'rush': forward=-6;side=1.6-3*u;h=1.35;lead=3;fov=1.03+.23*u;break;
    case 'finish': {
      const dx=tr.dx[0],dy=tr.dy[0];
      return {ex:tr.px[0]+15*dx+6*dy,ey:tr.py[0]+15*dy-6*dx,ez:tr.pz[0]+1.6,
        tx:tr.px[0],ty:tr.py[0],tz:tr.pz[0]+1,fov:.74};
    }
    default: forward=-9;side=-2+3*u;h=4;lead=4;fov=.95;
  }
  if(C[o+C_DEAD] && view!=='blast'){h+=u*4;fov+=.2*u;}
  const ex=x+c*forward-s*side,ey=y+s*forward+c*side;
  let ez=z+h;
  if(trackRay(tr,ex,ey,z+6,0,0,-1,14,-1)) ez=max(ez,z+6-TR_HIT[0]+(abs(side)>7?2:.85));
  return {ex,ey,ez,tx:x+c*lead,ty:y+s*lead,tz:z+.48,fov};
}

let trailerFrame=null;
async function trailerOpen(){
  const stage=$('cg'), sky=skyRound, controls=new AbortController();
  campScr=stage.dataset.screen='trailer';
  $('cb').style.opacity=0;
  stage.innerHTML=`<div style="position:absolute;inset:0;display:grid;place-content:center;text-align:center;background:radial-gradient(ellipse at 75% 100%,#56170e,#100e15 58%,#040408);box-shadow:0 0 0 100vmax #040408">
    <div style="color:#ffb72b;letter-spacing:9px;font:700 22px Rubik"></div>
    <div style="font:700 160px/1 Teko;letter-spacing:-3px;color:#fff4db;text-shadow:0 6px #cc3418,0 13px #510f0e"></div>
    <div style="margin-top:32px;height:60px">${cBtn('play','Play trailer','a',true,'min-width:240px')}</div></div>
    ${cBtn('back','Menu','',false,'position:absolute;bottom:24px;right:36px;transition:opacity .25s')}`;
  const card=stage.firstElementChild, [caption,title]=card.children, [play,back]=stage.querySelectorAll('button');
  let active=true, running=false, time=0, reel=-1, last=null, event=0, reveal=0;
  let building=null, motion=null;
  const films=[], camera={yaw:0};
  function close(){
    if(!active)return;
    active=running=false; trailerFrame=null; controls.abort();
    building?.return(); motion?.cancel();
    musicStop(); audioCarStop(); stopCombatTails(); skyRound=sky; sceneTrack(track); camSnap=true;
    campShow('main');
  }
  const titlePose=u=>'skewX(-11deg) scale('+(.96+.09*u+.23*(1-min(1,u*7))**3)+')';
  function slate(text,sub,u){
    card.style.display='grid';
    title.textContent=text;caption.textContent=sub;
    title.style.transform=titlePose(u);
    title.style.fontSize=text.length>10?'132px':'176px';
  }
  function render(dt){
    if(!running)return;
    time+=dt;
    back.style.opacity=time<reveal?'1':'0';
    back.style.pointerEvents=time<reveal?'auto':'none';
    if(time>=60){ close();return; }
    if(time>=56){
      if(last){ audioCarStop(); stopCombatTails(); last=null; }
      slate('RIFFSHIFT','INTERPLANETARY COMBAT RACING',(time-56)/4);
      return;
    }
    const index=TRAILER_REELS.findLastIndex(r=>r.start<=time);
    const {shots,start,title:text}=TRAILER_REELS[index], film=films[index], r=film.race;
    if(index!==reel){
      reel=index; last=null; event=0; audioCarStop(); stopCombatTails();
      if(index){
        // Paint the card before any mesh work. Keep its zoom on the compositor.
        const duration=shots[0][0]-start;
        slate(text,PLANETS[r.track.planet].name.toUpperCase(),0);
        const frames=Array.from({length:9},(_,i)=>({offset:i/56,transform:titlePose(i/56)}));
        frames.push({offset:1,transform:titlePose(1)});
        motion=title.animate(frames,{duration:1000*duration,fill:'forwards'});
        motion.currentTime=1000*(time-start);
        skyRound=film.clip.division;
        building=sceneParts(r.track);
        return;
      }
    }
    if(building){
      // Step through road, walls and terrain under the card. Finish in time
      // for the first shot even if the frame rate is unusually low.
      while(!building.next().done) if(time<shots[0][0])return;
      building=null;
    }
    if(time<shots[0][0])return;
    if(!last){
      // Decode the next backdrop while the current race is on screen.
      const next=films[index+1];
      if(next) panoSet(next.clip.planet,next.clip.division);
    }
    motion?.cancel(); motion=null;
    card.style.display='none';
    const j=shots.findLastIndex(s=>s[0]<=time), shot=shots[j];
    const [begin,offset,rate,slot,view,projectile]=shot, cut=last!==shot;
    const until=shots[j+1]?.[0]??TRAILER_REELS[index+1]?.start??56;
    const tick=RACE_COUNT+(offset+(time-begin)*rate)*SIM_HZ;
    film.sample(tick,dt*rate,cut);
    const eye=trailerCamera(r,slot,view,(time-begin)/(until-begin),dt,cut,camera,projectile);
    last=shot;
    simTime+=dt*rate;
    combatEar(eye,r,slot);
    sceneDraw(eye,r,r.cars,tick<RACE_COUNT?floor(tick*6/RACE_COUNT):tick<RACE_COUNT+60?6:0,simTime);
    const events=film.clip.events;
    while(event<events.length && events[event][0]<=tick){
      const [when,e,i,v,x,y,z]=events[event++];
      if(when<tick-max(2,dt*rate*SIM_HZ))continue;
      if(e===EV_HEAP || e===EV_CRASH)combatContact(r,e,i,v,slot);
      else if(EV_BOOMS[e])combatPlay(EV_BOOMS[e],x,y,z);
      else if(i===slot && e===EV_SHOT)combatShot(r.desc[i],v);
      else if(i===slot && e===EV_KNOCK)audioKnock(v);
      else if(i===slot||e===EV_GO||e===EV_COUNT)raceCue(e);
      else farCue(r,e,i,v);
    }
    const o=slot*CAR_N,C=r.cars;
    audioFrame(C[o+C_RPM]/r.desc[slot].maxRPM,1,hypot(C[o+C_VX],C[o+C_VY]),C[o+C_SLIP],C[o+C_FLAGS]&1,!C[o+C_DEAD],film.clip.types[slot],looseUnder(r,slot), PLANETS[r.track.planet].road===2);
  }
  function start(){
    if(!active||running||play.disabled)return;
    audioStart();running=true;play.hidden=true;reveal=0;
    back.style.transition='none';back.style.opacity=0;
    requestAnimationFrame(()=>back.style.transition='opacity .25s');
    musicPlay(()=>running);
  }
  play.onclick=start;back.onclick=close;
  stage.addEventListener('click',e=>e.stopPropagation(),{signal:controls.signal});
  window.addEventListener('keydown',e=>{
    if(!['Escape','Space','Enter'].includes(e.code))return;
    e.stopImmediatePropagation();e.preventDefault();
    if(e.code==='Escape')close();else start();
  },{capture:true,signal:controls.signal});
  window.addEventListener('pointermove',()=>{reveal=time+1.6;},{signal:controls.signal});
  window.addEventListener('pointerdown',()=>{reveal=time+2.5;},{signal:controls.signal});
  trailerFrame=dt=>{
    try{render(dt);}catch(e){console.warn('Trailer stopped',e);close();}
  };
  try{
    slate('RIFFSHIFT','PREPARING THE TRAILER',.5);
    for(const reel of TRAILER_REELS){
      const film=await trailerFilm(reel);
      if(!active)return;
      films.push(film);
      for(const d of film.race.desc) kitOf(d.type);
    }
    skyRound=0;sceneTrack(films[0].race.track);
    slate('RIFFSHIFT','INTERPLANETARY COMBAT RACING',.5);
    play.disabled=false;
    if(!optSound||!optVol.all||AC?.state==='running')start();
  }catch(e){console.warn('Trailer unavailable',e);close();}
}
