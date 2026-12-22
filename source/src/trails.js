// Keep the history with the race, including off-camera drivers. The GPU only
// needs the nearby strips. Keep 16 texels per metre and an even map size
// so the grid stays aligned when the coverage changes (64 m at 100%).
const trailHistory = new WeakMap();
const trailTexture = distance => {
  const size = 2 * Math.round(512 * distance / 100);
  return tex(size, size, 'rgba16float', TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT);
};
let trailTex = trailTexture(gfxActive.distance), trailMap = trailTex.createView();
const trailStride = 12, trailData = new Float32Array(32768 * trailStride);
const trailBuffer = device.createBuffer({size: trailData.byteLength, usage: BU.VERTEX | BU.COPY_DST});
const sprayData = new Float32Array(8192 * trailStride);
const sprayBuffer = device.createBuffer({size:sprayData.byteLength,usage:BU.VERTEX | BU.COPY_DST});
const trailLayout = [{arrayStride: 48, stepMode: 'instance', attributes: [0,1,2].map(i =>
  ({shaderLocation:i, offset:16*i, format:'float32x4'}))}];
const trailBlend = {color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},
  alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}};
async function trailPipeline(layout) {
  const module = mod(PRINT_WGSL,'tread prints');
  return RP({label:'tread prints', layout, vertex:{module,entryPoint:'vs',buffers:trailLayout},
    fragment:{module,entryPoint:'fs',targets:[{format:'rgba16float',blend:trailBlend}]},
    primitive:{topology:'triangle-strip'}});
}

function looseHeaps(tr) {
  const heaps=[], T=tr.items;
  if (PLANETS[tr.planet].pool) return heaps;
  for (let a=0;a<T.length;a+=ITEM_N) if (T[a]===IT_SLOW) {
    const index=a/ITEM_N, angle=index*2.4;
    for (const [x,y,r] of SLOW_HEAP) heaps.push({index,r, cx:T[a+IT_X], cy:T[a+IT_X+1],
      ox:x*cos(angle)-y*sin(angle),oy:x*sin(angle)+y*cos(angle),z:T[a+IT_X+2]});
  }
  return heaps;
}
// Update cached footprints once per drawn tick, including the soft fringe.
function driftStep(h, r, cars) {
  const T = r.track.items, online = net?.p?.race === r;
  const confirmed = online ? net.p.confirmedItems : r.items;
  for (const b of h.heaps) {
    const scale = r.heapContacts ? DRIFT_SPREAD * heapScale(r.items[b.index]) : 1;
    b.x = b.cx + b.ox * scale; b.y = b.cy + b.oy * scale; b.radius = b.r * scale;
  }
  if (!r.heapContacts || !confirmed) return;
  if (!h.wear || r.tick - h.tick > 15) { h.wear = confirmed.slice(); return; }
  let number = -1;
  for (let k = 0; k < confirmed.length; k++) {
    const a = k * ITEM_N, delta = confirmed[k] - h.wear[k];
    if (T[a] !== IT_SLOW) continue;
    number++;
    if (delta <= 0) continue;
    h.wear[k] = confirmed[k];
    const tile = T[a + IT_TILE], speed = clamp(delta / 2.3, 5, 40);
    // Prefer a car in contact. Destruction clears all contacts, so
    // use the closest moving car for that final spray and recorded clips.
    let fx = r.track.dx[tile], fy = r.track.dy[tile], best = Infinity;
    const stride = r.heapContacts.length / r.n;
    for (let i = 0; i < r.n; i++) {
      const o = i * CAR_N, vx = cars[o+C_VX], vy = cars[o+C_VY], v = hypot(vx,vy);
      if (v < .1 || cars[o+C_DEAD]) continue;
      const dist = hypot(cars[o+C_PX]-T[a+IT_X],cars[o+C_PY]-T[a+IT_X+1],cars[o+C_PZ]-T[a+IT_X+2]);
      const touching = r.heapContacts[i*stride+number];
      const score = dist + (touching ? 0 : 10);
      if (dist < 9 && score < best) { best = score; fx = vx/v; fy = vy/v; }
    }
    const count = round(5 + speed * .55);
    for (let j = 0; j < count; j++) {
      const side = 2 * (j+.5) / count - 1;
      h.puffs.push({x:T[a+IT_X], y:T[a+IT_X+1], z:T[a+IT_X+2]+.12,
        vx:speed*fx, vy:speed*fy, side,
        across:0,s:0,hw:0,surface:-2,tick:r.tick,seed:(++h.serial*.618034)%1});
    }
  }
}
// A heap slows the car on the very tick of contact. Keep the incoming
// velocity and fire one fan of spray as the nose enters the joined mounds.
function heapImpact(h,r,C,i,fx,fy,lx,ly) {
  const o=i*CAR_N, d=r.desc[i], front=h.front[i];
  const x=C[o+C_PX]+d.out[0]*fx, y=C[o+C_PY]+d.out[0]*fy;
  const z=C[o+C_PZ]-d.restZ;
  const vx=C[o+C_VX], vy=C[o+C_VY];
  const speed=max(vx*fx+vy*fy,front.vx*fx+front.vy*fy);
  front.vx=vx; front.vy=vy;
  let heap=-1, lo=d.hy, hi=-d.hy;
  if (!C[o+C_DEAD] && (C[o+C_FLAGS]&1)) for (const b of h.heaps) {
    if (!b.radius || abs(z-b.z)>.8) continue;
    const dx=b.x-x, dy=b.y-y, along=dx*fx+dy*fy;
    if (abs(along)>b.radius) continue;
    const side=dx*lx+dy*ly, radius=sqrt(b.radius*b.radius-along*along);
    if (abs(side)>d.hy+radius) continue;
    lo=min(lo,max(-d.hy,side-radius)); hi=max(hi,min(d.hy,side+radius));
    heap=b.index;
  }
  if (heap>=0 && heap!==front.heap && speed>9) {
    const count=round(8+12*sstep(9,34,speed));
    for (let k=0;k<count;k++) {
      const side=2*(k+.5)/count-1, offset=mix(lo,hi,(side+1)*.5);
      h.puffs.push({x:x+lx*offset,y:y+ly*offset,z,vx:speed*fx,vy:speed*fy,side,
        across:0,s:0,hw:0,surface:-2,tick:r.tick,seed:(++h.serial*.618034)%1});
    }
  }
  front.heap=heap;
}
function sprayContact(h,r,x,y,z,tile,vx,vy,side,onDeck) {
  const tr=r.track;
  if (vx*vx+vy*vy<4) return;
  for (let k=0;k<3;k++) {
    const along=(x-tr.px[tile])*tr.dx[tile]+(y-tr.py[tile])*tr.dy[tile];
    if (along>=0 && along<=tr.dl[tile]) break;
    tile=(tile+(along<0?-1:1)+tr.n)%tr.n;
  }
  const c=trackCoord(tr,tile,x,y), s=tr.sd[tile]+c*tr.dl[tile];
  const hw=mix(tr.w[tile],tr.w[(tile+1)%tr.n],c), across=-trackSide(tr,tile,x,y);
  let surface=0;
  for (const cross of tr.cross) if (cross.kind===2) for (const at of [cross.a,cross.b]) {
    const d=abs(tile+c-at);
    surface=max(surface,1-sstep(2.5,5,min(d,tr.n-d)));
  }
  for (const b of h.heaps) if (b.radius && abs(z-b.z)<.8 && (x-b.x)**2+(y-b.y)**2<b.radius*b.radius) {
    surface=-1; break;
  }
  const contact={x,y,z,vx,vy,side,across,s,hw,surface:onDeck ? -1 : surface,tick:r.tick,seed:(++h.serial*.618034)%1};
  h.puffs.push(contact);
  return contact;
}
// Mirror h21 and fbm in wgsl.js at the audible tyre contacts.
// Keep float precision in the hash: small rounding differences change the drifts.
function depositHash(x,y) {
  const f=Math.fround;
  let a=f(x*f(.1031)), b=f(y*f(.1031));
  a-=floor(a); b-=floor(b);
  const c=f(33.33), d=f(f(f(a*f(b+c))+f(b*f(a+c)))+f(a*f(a+c)));
  const v=f(f(f(a+d)+f(b+d))*f(a+d));
  return v-floor(v);
}
function depositNoise(x,y) {
  const u=floor(x),v=floor(y),s=sstep(0,1,x-u),t=sstep(0,1,y-v);
  return mix(mix(depositHash(u,v),depositHash(u+1,v),s),mix(depositHash(u,v+1),depositHash(u+1,v+1),s),t);
}
function depositFbm(x,y) {
  let n=0;
  for(let i=0,a=.5;i<4;i++,a*=.5) {
    n+=a*depositNoise(x,y);
    x=x*2.03+17.1; y=y*2.03+9.2;
  }
  return n;
}
// Same coverage as deposit() for tyre spray, independent of camera distance.
function tyreDeposit(style,{x,y,hw,across:a,s,surface}) {
  if(surface<0) return 1;
  if(style===1 || style===2) {
    const edge=sstep(hw*.55,hw,abs(a)+depositFbm(x*.15,y*.15)*3-1.5);
    const drift=style===2 ? sstep(.56,.74,depositFbm((x*.9+y*.43)*.05+60,(y*.9-x*.43)*.5+60)) : 0;
    return max(edge,.8*drift)*(1-surface);
  }
  if(style===3) {
    const zone=sstep(.56,.68,depositFbm(s*.022,3+sign(a)*5));
    const edge=sstep(hw-3.2,hw-.4,abs(a)+(depositFbm(s*.3+21,a*.25+21)-.5)*2.6);
    return sstep(.5,.6,edge*zone+(depositNoise(x*3.3,y*3.3)-.5)*.12)*(1-surface);
  }
  if(style!==4 && style!==5) return 0;
  const wear=exp(-(((abs(a)-hw*.34)/(hw*.2))**2))*(.45+.55*depositFbm(a*.6,s*.04));
  const grain=depositNoise(x*5,y*5)-.5;
  if(style===4) {
    const ash=depositFbm(a*.42+3,s*.055)+grain*.12+sstep(hw-3.4,hw-.4,abs(a))*.3-wear*.3;
    return max(sstep(.56,.74,ash)*(1-surface*.5),sstep(.62,.8,depositNoise(a*3,s*.12))*.35*(1-wear));
  }
  const sand=depositFbm(a*.3+3,s*.055)*.65+depositNoise(x*.13+7,y*.13+7)*.35
    +sstep(hw-3.6,hw-.3,abs(a))*.5-wear*.3;
  const speck=sstep(.62,.8,depositNoise(x*23,y*23)+(sand-.36)*3.2)*sstep(.2,.36,sand);
  const drift=sstep(.6,.82,depositNoise(a*.2+s*.06,s*.8))*.32*(1-wear);
  return max(sstep(.36,.5,sand+grain*.1)*(1-surface*.5),speck*.8,drift);
}
function looseUnder(r,i) {
  if(!AC) return 0;
  const h=trailHistory.get(r);
  if(!h) return 0;
  let amount=0;
  for(let w=2;w<4;w++) {
    const tyre=h.last[4*i+w], p=tyre.contact;
    if(tyre.valid && p) amount+=.5*(p.cover ??= tyreDeposit(PLANETS[r.track.planet].road,p));
  }
  return amount;
}
function trailStep(r, C) {
  const tr = r.track;
  let h = trailHistory.get(r);
  if (!h || r.tick < h.tick) {
    h = {tick:-1, cells:new Map(), last:Array.from({length:4*r.n},()=>({valid:false,run:0})), lap:0,
      heaps:looseHeaps(tr), front:Array.from({length:r.n},()=>({heap:-1,vx:0,vy:0})), puffs:[], serial:0};
    trailHistory.set(r,h);
  }
  if (r.tick === h.tick) return h;
  if (h.heaps.length) driftStep(h,r,C);
  h.tick = r.tick;
  let expired=0;
  while (expired<h.puffs.length && (r.tick-h.puffs[expired].tick)*SIM_DT>.86) expired++;
  if (expired) h.puffs.splice(0,expired);
  if (r.tick <= RACE_COUNT) return h;
  // Age the shared tracks by the local lap, even if a bot is far ahead.
  const viewer = r === race && me >= 0 && me < r.n ? me : 0;
  h.lap=max(h.lap,raceProgressMetres(r,viewer)/tr.len);
  for (let i=0;i<r.n;i++) {
    const o = i*CAR_N, d = r.desc[i], tile = C[o+C_TILE];
    const belt = d.type === 3;
    const qx=C[o+C_QX], qy=C[o+C_QY], qz=C[o+C_QZ], qw=C[o+C_QW];
    const fx=1-2*(qy*qy+qz*qz), fy=2*(qx*qy+qw*qz), lx=2*(qx*qy-qw*qz), ly=1-2*(qx*qx+qz*qz);
    if (h.heaps.length && !r.heapContacts) heapImpact(h,r,C,i,fx,fy,lx,ly);
    for (let w=0;w<4;w++) {
      const prev=h.last[4*i+w];
      if (tile<0 || C[o+C_DEAD] || !(C[o+C_FLAGS]&1) || C[o+C_SUSP+w]>=d.travel) {
        prev.valid=false; continue;
      }
      const bx=d.wx[w]*d.modelScale, by=belt ? sign(d.wy[w])*1.12 : wheelY(d,w);
      const x=C[o+C_PX]+bx*fx+by*lx, y=C[o+C_PY]+bx*fy+by*ly;
      if (!prev.valid) prev.contact=null;
      const len=prev.valid ? hypot(x-prev.x,y-prev.y) : 0;
      if (prev.valid && len<.46) continue;
      let z=roadDrawnZ(tr,tile,x,y), onDeck=false;
      // Sample each tyre separately where the deck rises above the road.
      if (tr.isl[tile] && (roadStyle(tr.planet)===2 || roadStyle(tr.planet)===5) &&
          trackRay(tr,x,y,z+2,0,0,-1,3,tile)) {
        const lift=2-TR_HIT[0];
        if (lift>.1) { z+=lift; onDeck=lift>TRACK_WALL-.1; }
      }
      if (abs(z-(C[o+C_PZ]-d.restZ))>.8) { prev.valid=false; continue; }
      if (len>0 && len<5 && abs(z-prev.z)<1.5) {
        const slide=abs(fx*(y-prev.y)-fy*(x-prev.x))/len;
        if (w<2 && slide<.3) { prev.x=x; prev.y=y; prev.z=z; continue; }
        if (w>1) prev.contact=sprayContact(h,r,x,y,z,tile,C[o+C_VX],C[o+C_VY],sign(by),onDeck);
        // Hover drives stir the surface without stamping a tyre pattern.
        if (d.type!==4 && d.type!==7) {
          const key=floor(x/16)*65536+floor(y/16);
          let cell=h.cells.get(key);
          if (!cell) { cell=[]; h.cells.set(key,cell); }
          prev.run+=len;
          const tyre=belt ? .21 : d.tyreW*d.modelScale*kitOf(d.type).rearWidth, width=mix(tyre,max(tyre*1.2,.24),slide);
          cell.push({ax:prev.x,ay:prev.y,az:prev.z,x,y,z,width,run:prev.run,belt,slide,lap:h.lap});
          if (cell.length>4096) cell.splice(0,512);
        }
      }
      prev.x=x; prev.y=y; prev.z=z; prev.valid=true;
    }
  }
  return h;
}
function drawTrails(e, cam, race, C) {
  const h=trailStep(race,C);
  let k=0;
  // Match printUV in the shader. The last row of VP gives the view direction.
  const far=trailTex.width/1024, x=cam.ex+16*far*mVP[3], y=cam.ey+16*far*mVP[7], reach=38*far;
  for (let u=floor((x-reach)/16);u<=floor((x+reach)/16);u++) for (let v=floor((y-reach)/16);v<=floor((y+reach)/16);v++) {
    const cell=h.cells.get(u*65536+v);
    if (!cell) continue;
    let gone=0;
    while (gone<cell.length && h.lap-cell[gone].lap>1.3) gone++;
    if (gone) cell.splice(0,gone);
    for (const t of cell) {
      if (abs(t.x-x)>reach || abs(t.y-y)>reach || k>=trailData.length) continue;
      const age=h.lap-t.lap;
      trailData[k++]=t.ax; trailData[k++]=t.ay; trailData[k++]=t.az; trailData[k++]=t.width;
      trailData[k++]=t.x; trailData[k++]=t.y; trailData[k++]=t.z; trailData[k++]=t.run;
      trailData[k++]=+t.belt; trailData[k++]=1-sstep(.72,1.3,age); trailData[k++]=t.slide; k++;
    }
  }
  const p=e.beginRenderPass({colorAttachments:[{view:trailMap,loadOp:'clear',clearValue:[0,0,0,0],storeOp:'store'}]});
  if (k) {
    Q.writeBuffer(trailBuffer,0,trailData,0,k);
    p.setPipeline(pPrint); p.setBindGroup(0,shadowBG); p.setVertexBuffer(0,trailBuffer);
    p.draw(4,k/trailStride);
  }
  p.end();
  let m=0;
  for (const a of h.puffs) {
    if (max(abs(cam.ex-a.x), abs(cam.ey-a.y))>.96*gfxActive.distance || m>=sprayData.length) continue;
    sprayData[m++]=a.x; sprayData[m++]=a.y; sprayData[m++]=a.z; sprayData[m++]=(race.tick-a.tick)*SIM_DT;
    sprayData[m++]=a.vx; sprayData[m++]=a.vy; sprayData[m++]=a.side; sprayData[m++]=a.seed;
    sprayData[m++]=a.across; sprayData[m++]=a.s; sprayData[m++]=a.hw; sprayData[m++]=a.surface;
  }
  if (m) Q.writeBuffer(sprayBuffer,0,sprayData,0,m);
  return m/trailStride;
}
