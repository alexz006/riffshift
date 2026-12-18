// Local axes: +X nose, +Y up, +Z starboard. Both nozzle meshes and
// their exhaust use the same exit rings.
function flightModel() {
  const mesh = [], jets = [];
  const white = 0xc3cfde, gold = 0xffaa18, steel = 0x536681, black = 0x1b2539;
  const point = (p, color, light) => [...p, (color >> 16)*light, (color >> 8 & 255)*light, (color & 255)*light];
  function quad(a,b,c,d) { mesh.push([a,b,c], [a,c,d]); }
  // Loft closed elliptical sections along the fuselage or a vertical strut.
  function loft(origin, vertical, sections, count = 24) {
    const [x,y,z] = origin;
    const pos = (a,b,w) => vertical ? [x+b,y+a,z+w] : [x+a,y+b,z+w];
    let last;
    for (const [a,b,r,w,color] of sections) {
      const row = [];
      for (let i=0; i<count; i++) {
        const angle = 2*PI*i/count, h = Math.cos(angle), s = Math.sin(angle);
        const light = vertical ? .68+.32*s-.23*h : .72+.43*h+.18*s+.24*max(0,h*.74+s*.67)**18;
        row.push(point(pos(a,b+r*h,w*s),color,light));
        if (last) last[i]=point(last[i].slice(0,3),color,light);
      }
      for (let i=0; i<count; i++) {
        const j=(i+1)%count;
        if (last) quad(last[i],last[j],row[j],row[i]);
        else mesh.push([point(pos(a,b,0),color,.62),row[i],row[j]]);
      }
      last=row;
    }
    for (let i=1;i<count-1;i++) mesh.push([last[0],last[i],last[i+1]]);
  }
  // Swept panels with separate top, underside and leading edge.
  function panel(a,b,c,d,offset,color) {
    const p=[a,b,c,d], q=p.map(v=>v.map((n,i)=>n+offset[i]));
    quad(...p.map(v=>point(v,color,.55)));
    quad(...q.map(v=>point(v,color,1.08)));
    for (let i=0;i<4;i++) {
      const j=(i+1)%4;
      quad(...[p[i],p[j],q[j],q[i]].map(v=>point(v,color,.73)));
    }
  }
  loft([0,0,0],false,[
    [-130,0,13,16,steel],[-129,0,16,18,black],[-128,0,18,20,gold],[-126,0,22,26,black],[-119,0,30,34,steel],[-112,0,31,35,black],
    [-87,0,37,43,steel],[-82,0,38,44,black],[-65,0,40,45,gold],
    [-60,0,40,45,black],[10,0,39,43,white],[13,0,39,43,steel],
    [77,-3,31,34,white],[119,-6,23,26,white],[124,-6,22,25,steel],
    [155,-9,12,16,gold],[179,-12,4,6,black]]);
  loft([0,0,0],false,[[-44,26,11,18,steel],[-12,31,23,27,white],
    [-5,32,24,28,black],[34,33,25,29,0x0878a6],[39,33,24,29,black],
    [66,29,21,26,0x1397bf],[94,20,13,20,0x085783],[105,16,9,16,black]]);
  for (const side of [-1,1]) {
    const z=side*69;
    const wing=(u,v,color)=>{
      const edge=(f,back)=>[mix(back?-115:48,back?-149:-100,f),-5+8*f,side*mix(18,161,f)];
      panel(edge(u,false),edge(u,true),edge(v,true),edge(v,false),[0,7,0],color);
    };
    wing(0,.68,white); wing(.68,.72,black); wing(.72,.81,gold); wing(.81,.94,white); wing(.94,1,black);
    panel([-149,3,side*159],[-101,3,side*159],[-132,26,side*166],[-153,26,side*166],[0,0,side*4],gold);
    const fin=(u,v,color)=>{
      const edge=(f,back)=>[mix(back?-115:-48,back?-146:-120,f),18+74*f,z+side*22*f];
      panel(edge(u,true),edge(u,false),edge(v,false),edge(v,true),[0,0,side*5],color);
    };
    fin(0,.62,white); fin(.62,.72,black); fin(.72,.93,gold); fin(.93,1,steel);
    loft([0,0,z],false,[[-127,0,23,23,black],[-119,0,27,27,steel],[-116,0,28,28,black],
      [-103,0,30,30,gold],[-98,0,31,31,black],[-43,0,31,31,white],[-39,0,31,31,steel],
      [-31,0,31,31,black],[4,0,26,26,white],[19,0,22,22,gold],[24,0,21,21,steel],[27,0,17,17,black]]);
    for (let a=-87;a<-57;a+=8)
      panel([a,1,z+side*31],[a+4,1,z+side*31],[a+8,15,z+side*27],[a+4,15,z+side*27],[0,0,side*1.5],black);
    // Recessed engine bells. The first section is the mouth.
    for (const down of [false,true]) {
      const exit=down ? [-51,-44,z] : [-150,0,z], r=down?13:21;
      loft(exit,down,[[0,0,r,r,black],[3,0,r+1,r+1,steel],[6,0,r,r,black],
        [13,0,r-2,r-2,steel],[16,0,r,r,black],[26,0,r+2,r+2,steel]],16);
      if (!down) jets.push({exit,r});
    }
  }
  return {mesh,jets};
}

// Draw the hull and the two depth-tested exhaust plumes in one multisampled pass.
const flightShader = `
struct View {
  pose: vec4f, // screen centre, scale, yaw
  angles: vec4f, // pitch, bank, thrust, time
}
@group(0) @binding(0) var<uniform> view: View;
struct V {
  @builtin(position) pos: vec4f,
  @location(0) color: vec3f,
  @location(1) jet: vec3f,
}
fn rotate(p: vec2f, a: f32) -> vec2f {
  return p*cos(a) + vec2f(-p.y,p.x)*sin(a);
}
fn project(p: vec3f) -> vec3f {
  let bank = rotate(p.yz,view.angles.y);
  let pitch = rotate(vec2f(p.x,bank.x),view.angles.x);
  let yaw = rotate(vec2f(pitch.x,bank.y),view.pose.w);
  let k = 1100.0/(1100.0-yaw.y);
  return vec3f(view.pose.xy + vec2f(yaw.x,yaw.y*.24-pitch.y)*view.pose.z*k,yaw.y*k);
}
@vertex fn vs(@location(0) p: vec3f, @location(1) attr: vec3f, @location(2) radius: f32) -> V {
  var out: V;
  var q = project(p);
  out.color = attr/255.0;
  out.jet = vec3f(0);
  if (radius>0.0) {
    let dir = vec3f(-1,0,0);
    let len = max(.01,260.0*view.angles.z*(1.0+.022*sin(21.0*view.angles.w+p.z)));
    let end = project(p+dir*len);
    let axis = normalize(end.xy-q.xy);
    let r = radius*view.pose.z*(1.0+q.z/1100.0);
    let offset = vec2f(-axis.y,axis.x)*attr.y*r;
    q = mix(q,end,attr.x) + vec3f(offset,radius*.45);
    out.jet = vec3f(attr.xy,1);
  }
  out.pos = vec4f(q.x/640.0-1.0,1.0-q.y/360.0,.5-q.z/900.0,1.0);
  return out;
}
@fragment fn fs(v: V) -> @location(0) vec4f {
  if (v.jet.z==0.0) { return vec4f(v.color,1); }
  let f=v.jet.x;
  let d=v.jet.y*v.jet.y;
  let power=(1.0-f)*min(1.0,view.angles.z*5.0);
  let core=exp(-d*2.7/(1.0-.86*f))*power;
  let halo=exp(-d*.95)*power;
  let alpha=min(1.0,core*2.0+halo*.65);
  return vec4f(min(vec3f(alpha),vec3f(1.33*core*core,1.39*core+.165*halo,1.67*halo)),alpha);
}`;

let flightPipeline;
function flightRenderer(canvas) {
  const target=canvas.getContext('webgpu'), format=navigator.gpu.getPreferredCanvasFormat();
  target.configure({device,format,alphaMode:'premultiplied'});
  if (!flightPipeline) {
    const module=mod(flightShader,'Flight'), blend={srcFactor:'one',dstFactor:'one-minus-src-alpha'};
    flightPipeline=device.createRenderPipeline({
      label:'Flight', layout:'auto',
      vertex:{module,entryPoint:'vs',buffers:[{arrayStride:28,attributes:[
        {shaderLocation:0,offset:0,format:'float32x3'},
        {shaderLocation:1,offset:12,format:'float32x3'},
        {shaderLocation:2,offset:24,format:'float32'}]}]},
      fragment:{module,entryPoint:'fs',targets:[{format,blend:{color:blend,alpha:blend}}]},
      depthStencil:{format:'depth24plus',depthWriteEnabled:true,depthCompare:'less'},
      multisample:{count:4}
    });
  }
  const attachment=fmt=>tex(canvas.width,canvas.height,fmt,TU.RENDER_ATTACHMENT,{samples:4});
  const color=attachment(format), depth=attachment('depth24plus'), uniform=ubuf(32,'Flight view');
  const group=device.createBindGroup({layout:flightPipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:uniform}}]});
  function upload() {
    const {mesh,jets}=flightModel(), vertices=[];
    for (const tri of mesh) for (const p of tri) vertices.push(...p,0);
    for (const {exit,r} of jets) for (const i of [0,1,2,2,1,3])
      vertices.push(...exit,i&1,i<2?-2.5:2.5,0,r);
    return {buffer:vbuf(new Float32Array(vertices)),count:vertices.length/7};
  }
  const model=upload();
  const draw=(x,y,scale,yaw,pitch,bank,thrust,t)=>{
    Q.writeBuffer(uniform,0,new Float32Array([x,y,scale,yaw,pitch,bank,thrust,t]));
    const encoder=device.createCommandEncoder();
    const pass=encoder.beginRenderPass({
      colorAttachments:[{view:color.createView(),resolveTarget:target.getCurrentTexture().createView(),
        clearValue:[0,0,0,0],loadOp:'clear',storeOp:'discard'}],
      depthStencilAttachment:{view:depth.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'discard'}
    });
    pass.setPipeline(flightPipeline); pass.setBindGroup(0,group);
    pass.setVertexBuffer(0,model.buffer); pass.draw(model.count); pass.end();
    Q.submit([encoder.finish()]);
  };
  draw.close=()=>{
    target.unconfigure();
    for (const resource of [model.buffer,color,depth,uniform]) resource.destroy();
  };
  return draw;
}

const FLIGHT_SECONDS=10.8;

// Render the nebula once per trip. All motion is tied to elapsed time.
function flightScene(canvas, ship, from, to) {
  const c=canvas.getContext('2d'), sky=document.createElement('canvas');

  const overlay=canvas.nextElementSibling;
  // Keep the large close-ups separate from the small menu canvases.
  const worlds = new Map([from,to].map(k => [k, planetGlobe(PLANETS[k],384)]));
  const stars=Array.from({length:700},(_,j)=>{
    const d=hash2(j,7);
    return {start:hash2(j,4),y:hash2(j,5)*720,d,speed:.28+d*d*1.95,trail:d**5*66};
  });
  sky.width=480; sky.height=270;
  const sc=sky.getContext('2d'), img=sc.createImageData(480,270);
  for (let i=0;i<480*270;i++) {
    const x=i%480/60, y=floor(i/480)/60, n=landF(x,y);
    const dust=landF(x*4,y*4)*sstep(1.7,0,abs(y+x*.46-2.7-n*2.7));
    img.data.set([3+10*n+98*dust,5+15*n+35*dust,18+35*n+145*dust,255],i*4);
  }
  sc.putImageData(img,0,0);
  const oval=(x,y,w,h,color)=>{
    c.fillStyle=color; c.beginPath(); c.ellipse(x,y,w,h,0,0,2*PI); c.fill();
  };
  function glow(x,y,r,color) {
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color); g.addColorStop(1,color+'00'); oval(x,y,r,r,g);
  }
  function world(k,x,y,r) {
    if (x+r*1.5<0 || x-r*1.5>1280) return;
    const globe=worlds.get(k);
    glow(x,y,r*1.4,PLANETS[k].col[0]);
    const ring=(end)=>{
      if (PLANETS[k].key!=='ashfall') return;
      c.beginPath(); c.ellipse(x,y,r*1.38,r*.23,-.44,0,end); c.strokeStyle='#c9beffbb'; c.lineWidth=r*.09; c.stroke();
    };
    ring(2*PI);
    c.save();
    c.beginPath(); c.arc(x,y,r,0,2*PI); c.clip();
    // Let the circular clip define the limb, clear of the texture's last texels.
    const size=r*(1+4/globe.width);
    c.imageSmoothingQuality='high';
    c.drawImage(globe,x-size,y-size,2*size,2*size);
    c.restore();
    ring(PI);
  }
  return (t,preflight=false)=>{
    const f=clamp(t/FLIGHT_SECONDS,0,1);
    c.drawImage(sky,-f*240,0,1520,720);
    const stretch=Math.sin(PI*f), travel=f-Math.sin(2*PI*f)/(2*PI);
    for (const {start,y,d,speed,trail} of stars) {
      // Wrap only once the entire trail has left the viewport.
      const x=((start-travel*speed*3+7)%1)*1400-90;
      c.fillStyle=d>.88?'#fff5d8':'#a2c6ec99';
      c.fillRect(x,y,1+d+trail*stretch*stretch,.6+1.4*d);
    }
    world(from,360-1640*f,485,415-320*f);
    world(to,1520-600*f,223,56+445*f**3);
    ship(280+665*f,418-101*f+38*Math.sin(2*PI*f),.62+.72*stretch,-.72+.55*f,.18,.38+.24*Math.sin(2*PI*f),1,t);
    const label=1-sstep(.12,.23,f)+sstep(.76,.87,f);
    if (label>0) {
      c.save(); c.globalAlpha=label; c.translate(62,67); c.shadowColor='#080a20'; c.shadowBlur=10;
      c.fillStyle='#ffcf39'; c.font='600 17px Rubik'; c.fillText(f<.5?'DEPARTURE':'ARRIVAL',0,0);
      c.fillStyle='#fff'; c.font='700 68px Teko'; c.fillText(PLANETS[f<.5?from:to].name.toUpperCase(),0,65); c.restore();
    }
    const fade=max(preflight?0:1-sstep(0,.35,t),sstep(FLIGHT_SECONDS-.4,FLIGHT_SECONDS,t));
    overlay.style.opacity=1-fade;
    c.fillStyle='rgba(3,5,16,'+fade+')'; c.fillRect(0,0,1280,720);
  };
}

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
      const f=clamp(t/FLIGHT_SECONDS,0,1), speed=Math.sin(PI*f)**2;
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
  let frame, sound, ship;
  try {
    // Keep the campaign click's user activation, before preparing the scene.
    sound=flightAudio();
    const backdrop=stage.querySelector('canvas'), overlay=document.createElement('canvas');
    const density=clamp(backdrop.getBoundingClientRect().width*devicePixelRatio/1280,1,1.5);
    overlay.width=round(1280*density); overlay.height=round(720*density);
    overlay.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
    backdrop.after(overlay);
    ship=flightRenderer(overlay);
    const draw=flightScene(backdrop,ship,from,to);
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
          if (t>=FLIGHT_SECONDS) resolve(); else frame=requestAnimationFrame(animate);
        } catch (e) { reject(e); }
      }
      start();
    });
  } finally {
    inputs.abort();
    cancelAnimationFrame(frame);
    skip.disabled=true;
    sound?.stop();
    ship?.close();
  }
}
