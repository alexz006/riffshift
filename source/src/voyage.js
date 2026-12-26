// ?fly scene: a flight between two planets in three shots
const voyage = (() => {
const KIND = {hull:0, glass:1, nozzle:2, red:3, green:4, strobe:5, window:6, bare:7, neon:8};
function shipModel() {
  const tris = [], jets = [], strips = [];
  const paint = (hex, rough=.42, metal=.15, kind='hull') => {
    const c = [16,8,0].map(s => (((hex>>s)&255)/255)**2.2);
    return [...c, rough, metal, KIND[kind]];
  };
  const plate=paint(0x5a5f68,.36,.45), grey=paint(0x484d56,.40,.5), dark=paint(0x23262d,.44,.5), trim=paint(0x16191f,.5,.45),
    steel=paint(0x8b8f96,.3,1,'bare'), black=paint(0x0b0d10,.7,.2,'bare'), glass=paint(0x05080d,.05,0,'glass'),
    hot=paint(0x2a2523,.6,.6,'nozzle'), burnt=paint(0x50545c,.34,1,'bare'), neon=paint(0x6fb8ff,.4,0,'neon');
  const tri = (a,b,c,m) => tris.push([a,b,c,m]);
  function grid(rows, mats, flip) {
    for (let i=1;i<rows.length;i++) for (let j=1;j<rows[i].length;j++) {
      const a=rows[i-1][j-1], b=rows[i-1][j], c=rows[i][j], d=rows[i][j-1], m=mats[i-1];
      if (flip) { tri(a,c,b,m); tri(a,d,c,m); } else { tri(a,b,c,m); tri(a,c,d,m); }
    }
  }
  function refine(sec, step) {
    const n=sec.length, out=[], mats=[];
    const slope=k => {
      const d=[]; for (let i=0;i<n-1;i++) d.push((sec[i+1][k]-sec[i][k])/((sec[i+1][0]-sec[i][0])||1e-6));
      return sec.map((_,i)=> i===0?d[0]:i===n-1?d[n-2]:d[i-1]*d[i]<=0?0:2*d[i-1]*d[i]/(d[i-1]+d[i]));
    };
    const m=[1,2,3].map(slope);
    for (let i=0;i<n-1;i++) {
      const h=sec[i+1][0]-sec[i][0], cnt=Math.max(1,Math.ceil(Math.abs(h)/step));
      for (let s=0;s<cnt;s++) {
        const t=s/cnt, t2=t*t, t3=t2*t;
        out.push([sec[i][0]+h*t, ...[1,2,3].map((k,q)=>(2*t3-3*t2+1)*sec[i][k]+(t3-2*t2+t)*h*m[q][i]+(3*t2-2*t3)*sec[i+1][k]+(t3-t2)*h*m[q][i+1])]);
        mats.push(sec[i][4]);
      }
    }
    out.push(sec[n-1].slice(0,4)); return [out,mats];
  }
  function loft(sec, {z=0,y=0,count=56,power=2,step=5,inside=false,capA=null,capB=null}={}) {
    const [rows,mats]=refine(sec,step);
    const wide=Math.max(12,...rows.map(r=>(r[2]+r[3])/2));
    const g=rows.map(([x,cy,ry,rz])=>Array.from({length:count+1},(_,j)=>{
      const a=2*Math.PI*(j%count)/count, c=Math.cos(a), s=Math.sin(a), e=2/power;
      return [x, y+cy+ry*Math.sign(c)*Math.abs(c)**e, z+rz*Math.sign(s)*Math.abs(s)**e, x, (j/count)*Math.PI*2*wide];
    }));
    grid(g,mats,inside);
    const cap=(r,row,m,f)=>{ const c=[r[0],y+r[1],z,0,0]; for(let j=1;j<=count;j++) f?tri(c,row[j],row[j-1],m):tri(c,row[j-1],row[j],m); };
    if (capA) cap(rows[0],g[0],capA,false);
    if (capB) cap(rows.at(-1),g.at(-1),capB,true);
  }
  function box(x,y,z,w,h,d,m,slant=0) {
    const p=(i,j,k)=>[x+(i-.5)*w+(j?slant:0),y+(j-.5)*h,z+(k-.5)*d,x+i*w,z+k*d+j*h];
    const q=(a,b,c,e)=>{tri(a,b,c,m);tri(a,c,e,m);};
    q(p(0,1,0),p(0,1,1),p(1,1,1),p(1,1,0)); q(p(0,0,0),p(1,0,0),p(1,0,1),p(0,0,1));
    q(p(0,0,1),p(1,0,1),p(1,1,1),p(0,1,1)); q(p(0,0,0),p(0,1,0),p(1,1,0),p(1,0,0));
    q(p(1,0,0),p(1,1,0),p(1,1,1),p(1,0,1)); q(p(0,0,0),p(0,0,1),p(0,1,1),p(0,1,0));
  }
  const V=(p,u,v)=>[p[0],p[1],p[2],u,v];
  function face(a,b,c,m,q) {
    const u=[0,1,2].map(i=>b[i]-a[i]), v=[0,1,2].map(i=>c[i]-a[i]);
    const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const d=[0,1,2].reduce((k,i)=>k+n[i]*((a[i]+b[i]+c[i])/3-q[i]),0);
    d<0?tri(a,c,b,m):tri(a,b,c,m);
  }
  const quad=(a,b,c,d,m,q)=>{ face(a,b,c,m,q); face(a,c,d,m,q); };
  function skin(sec, mats, {s=1,closed=false,capA,capB}={}) {
    const mid=r=>{ const y=r[1].reduce((k,p)=>k+p[0],0)/r[1].length, z=closed?r[1].reduce((k,p)=>k+p[1],0)/r[1].length:0; return [r[0],y,z*s]; };
    const line=r=>{ let w=0; const l=closed?[...r[1],r[1][0]]:r[1]; return l.map((p,i)=>{ if(i) w+=Math.hypot(p[0]-l[i-1][0],p[1]-l[i-1][1]); return [r[0],p[0],p[1]*s,r[0],w+s*200]; }); };
    for (let i=1;i<sec.length;i++) {
      const A=line(sec[i-1]), B=line(sec[i]), a=mid(sec[i-1]), b=mid(sec[i]), q=[0,1,2].map(k=>(a[k]+b[k])/2);
      for (let j=1;j<A.length;j++) quad(A[j-1],A[j],B[j],B[j-1],mats[(j-1)%mats.length],q);
    }
    for (const [r,m,d] of [[sec[0],capA,-1],[sec.at(-1),capB,1]]) if (m) {
      const l=line(r).map(p=>V(p,p[1],p[2])), c=mid(r), dir=Math.sign(r[0]-sec[Math.floor(sec.length/2)][0]), q=[c[0]-dir*50,c[1],c[2]];
      for (let j=1;j<l.length;j++) face(V(c,c[1],c[2]),l[j-1],l[j],m,q);
    }
  }
  function patch(sec, j, s, x0, x1, u0, u1, h, m, side=trim) {
    const at=(x,u)=>{ let i=1; while(i<sec.length-1&&x<sec[i][0]) i++; const A=sec[i-1],B=sec[i],t=(x-A[0])/(B[0]-A[0]);
      const e=k=>[0,1].map(n=>A[1][k][n]+(B[1][k][n]-A[1][k][n])*t), a=e(j), b=e(j+1); return [x,a[0]+(b[0]-a[0])*u,(a[1]+(b[1]-a[1])*u)*s]; };
    const xs=[x0,...sec.map(r=>r[0]).filter(x=>x<Math.max(x0,x1)-.01&&x>Math.min(x0,x1)+.01),x1], rows=xs.map(x=>{
      const t=(x-x0)/(x1-x0), a=at(x,u0[0]+(u1[0]-u0[0])*t), b=at(x,u0[1]+(u1[1]-u0[1])*t);
      let n=[0,-(b[2]-a[2]),b[1]-a[1]]; const l=Math.hypot(...n); n=n.map(v=>v/l); const c=[(a[1]+b[1])/2+12,(a[2]+b[2])/2]; if (n[1]*c[0]+n[2]*c[1]<0) n=n.map(v=>-v);
      const up=(p,k)=>p.map((v,i)=>v+n[i]*k), w=Math.hypot(a[1]-b[1],a[2]-b[2]);
      return [V(up(a,-.6),x,0),V(up(a,h),x,0),V(up(b,h),x,w),V(up(b,-.6),x,w)]; });
    for (let i=1;i<rows.length;i++) { const A=rows[i-1],B=rows[i], q=[0,1,2].map(k=>(A[0][k]+A[3][k]+B[0][k]+B[3][k])/4-(k?(A[1][k]-A[0][k])*2:0));
      quad(A[1],A[2],B[2],B[1],m,q); quad(A[0],A[1],B[1],B[0],side,q); quad(A[2],A[3],B[3],B[2],side,q); }
    for (const [r,o] of [[rows[0],rows.at(-1)],[rows.at(-1),rows[0]]]) quad(r[0],r[1],r[2],r[3],side,o[0]);
    if (m===neon&&s>0) for (let i=1;i<rows.length;i++) strips.push([rows[i-1],rows[i]].map(r=>[0,1,2].map(k=>(r[1][k]+r[2][k])/2)));
  }
  function slab(pts, s, top, low, bevel, m, edge) {
    const n=pts.length, area=pts.reduce((k,p,i)=>k+p[0]*pts[(i+1)%n][1]-p[1]*pts[(i+1)%n][0],0), g=Math.sign(area);
    const off=pts.map((p,i)=>{ const a=pts[(i+n-1)%n], b=pts[(i+1)%n], N=(u,v)=>{const l=Math.hypot(v[0]-u[0],v[1]-u[1]);return [-(v[1]-u[1])/l*g,(v[0]-u[0])/l*g];};
      const e=N(a,p), f=N(p,b), k=bevel/Math.max(.35,1+e[0]*f[0]+e[1]*f[1]); return [p[0]+(e[0]+f[0])*k,p[1]+(e[1]+f[1])*k]; });
    const ears=[], idx=pts.map((_,i)=>i), cr=(a,b,c)=>((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))*g;
    for (let guard=0;idx.length>2&&guard<200;guard++) for (let i=0;i<idx.length;i++) {
      const [a,b,c]=[idx.at(i-1),idx[i],idx[(i+1)%idx.length]], [A,B,C]=[off[a],off[b],off[c]];
      if (cr(A,B,C)<=0||idx.some(k=>k!==a&&k!==b&&k!==c&&cr(A,B,off[k])>=0&&cr(B,C,off[k])>=0&&cr(C,A,off[k])>=0)) continue;
      ears.push([a,b,c]); idx.splice(i,1); break; }
    const P=(p,y)=>[p[0],y,p[1]*s,p[0],p[1]+300*s];
    for (const [f,d] of [[top,1],[low,-1]]) {
      for (const e of ears) { const t=e.map(i=>P(off[i],f(off[i][1]))); face(...t,m,[t[0][0],t[0][1]-d*90,t[0][2]]); }
      for (let i=0;i<n;i++) { const j=(i+1)%n, Y=p=>(top(p[1])+low(p[1]))/2, a=P(pts[i],Y(pts[i])), b=P(pts[j],Y(pts[j])), c=P(off[j],f(off[j][1])), e=P(off[i],f(off[i][1]));
        const q=[(a[0]+b[0])/2,a[1]-d*30,(a[2]+b[2])/2]; quad(a,b,c,e,edge,q); }
    }
  }
  function bar(a, b, r, m) {
    const d=[0,1,2].map(i=>b[i]-a[i]), l=Math.hypot(...d), k=Math.abs(d[1])>l*.8?[1,0,0]:[0,1,0];
    const X=(p,q)=>[p[1]*q[2]-p[2]*q[1],p[2]*q[0]-p[0]*q[2],p[0]*q[1]-p[1]*q[0]], u0=X(d,k), lu=Math.hypot(...u0), u=u0.map(v=>v/lu*r), w=X(d,u).map(v=>v/l);
    const ring=p=>[[1,1],[1,-1],[-1,-1],[-1,1]].map(([i,j],n)=>V(p.map((v,q)=>v+u[q]*i+w[q]*j),0,n*r)), A=ring(a), B=ring(b), q=[0,1,2].map(i=>(a[i]+b[i])/2);
    for (let i=0;i<4;i++) quad(A[i],A[(i+1)%4],B[(i+1)%4],B[i],m,q); quad(...A,m,q); quad(...B,m,q);
  }

  let seed=11; const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
  const lift=x=>Math.max(0,x-8)/172*9.5;
  const S=(x,yt,zt,ys,zs,yc,zc,yb,zb)=>[x,[[yt,0],[yt,zt],[ys,zs],[yc,zc],[yb,zb],[yb,0]].map(([y,z])=>[y+lift(x),z])];
  const body=[S(180,-9,4.5,-10,7,-12,8.2,-14,7),S(173,-5.5,6.5,-7,10.5,-11.5,12.5,-15,10.5),S(105,8,9.5,4,17,-7,22.5,-16.2,18.5),S(42,18,13,12,25,-5,35,-16.6,30),
    S(8,23,15,17,30,-3,42,-16,36.5),S(-40,25,16,20,33,-2,46,-16.5,40),S(-108,22,16,17,33,-3,46,-16.5,40),S(-124,14,14,10,28,-5,40,-14,36)];
  for (const s of [-1,1]) {
    skin(body,[plate,plate,grey,dark,dark],{s,capA:trim,capB:black});
    patch(body,2,s,171,44,[.70,.86],[.80,.90],.35,neon); patch(body,2,s,44,20,[.80,.90],[.34,.44],.35,neon);
    patch(body,2,s,20,-6,[.34,.44],[.22,.32],.35,neon); patch(body,2,s,-6,-24,[.22,.32],[.02,.12],.35,neon);
    patch(body,2,s,-34,-104,[.10,.19],[.10,.19],.4,neon);
    patch(body,3,s,96,66,[.26,.33],[.26,.33],.4,neon); patch(body,3,s,90,62,[.50,.56],[.50,.56],.4,neon);
    patch(body,1,s,166,112,[.15,.85],[.15,.85],.5,plate); patch(body,1,s,106,60,[.2,.8],[.25,.8],.6,grey); patch(body,1,s,4,-30,[.15,.85],[.15,.85],.8,plate);
    patch(body,1,s,-36,-70,[.12,.8],[.12,.8],.7,grey); patch(body,1,s,-74,-104,[.12,.8],[.12,.8],.8,plate); patch(body,2,s,98,70,[.12,.5],[.12,.5],.5,plate);
    patch(body,2,s,64,48,[.12,.42],[.12,.42],.5,dark); patch(body,0,s,160,124,[0,.62],[0,.62],.5,grey); patch(body,1,s,54,46,[.3,.7],[.3,.7],.7,black);
    for (let i=0;i<3;i++) patch(body,0,s,110-i*6,107-i*6,[.25,.8],[.25,.8],.5,black);
    for (let i=0;i<9;i++) { const x=130-i*17-rnd()*8; patch(body,3,s,x,x-5-rnd()*8,[.62,.8],[.62,.8],.7,rnd()<.4?trim:grey); }
    const pod=[[12,[[7,30],[7,40],[-3,47],[-14,43],[-14,30]]],[-26,[[15,31],[16,51],[-3,65],[-18.5,57],[-18.5,30]]],[-112,[[16,28],[17,54],[-4,72],[-20,62],[-20,28]]],[-127,[[14,26],[15,54],[-4,69],[-19,60],[-19,26]]]];
    skin(pod,[plate,grey,dark,dark,dark],{s,closed:true,capA:trim});
    const rim=k=>pod[3][1].map(([y,z])=>[-2+(y+2)*k,43+(z-43)*k]);
    const bay=[[-127,pod[3][1]],[-127.5,rim(.90)],[-116,rim(.84)]];
    for (let i=1;i<3;i++) for (let j=0;j<5;j++) { const P=(r,j)=>[r[0],r[1][j%5][0],r[1][j%5][1]*s,r[0],j*9], a=P(bay[i-1],j), b=P(bay[i-1],j+1), c=P(bay[i],j+1), d=P(bay[i],j);
      const o=i===1?[-100,-2,43*s]:[0,1,2].map(k=>(a[k]+b[k])/2+((a[k]+b[k])/2-[-120,-2,43*s][k])*3); quad(a,b,c,d,i===1?trim:black,o); }
    for (let j=0;j<5;j++) { const r=rim(.84), P=j=>[-116,r[j%5][0],r[j%5][1]*s,j*9,0]; face([-116,-2,43*s,0,0],P(j),P(j+1),black,[0,-2,43*s]); }
    patch(pod,0,s,-30,-62,[.18,.86],[.18,.86],.8,plate); patch(pod,0,s,-66,-108,[.18,.86],[.18,.86],.9,grey); patch(pod,1,s,-34,-104,[.16,.34],[.16,.34],.6,black);
    patch(pod,1,s,-40,-72,[.45,.9],[.45,.9],.7,plate); patch(pod,1,s,-78,-106,[.45,.9],[.45,.9],.7,dark);
    for (let i=0;i<5;i++) patch(pod,0,s,-72-i*6,-75-i*6,[.32,.72],[.32,.72],1.8,black);
    const mid=z=>-7-.13*(z-30), th=z=>Math.max(1.6,6.4-.036*z), top=z=>mid(z)+th(z), low=z=>mid(z)-th(z)*.8;
    slab([[56,24],[-6,59],[-24,66],[-64,126],[-108,135],[-119,78],[-121,36],[30,20]],s,top,low,4.6,grey,trim);
    const over=(pts,h,m,e=trim)=>slab(pts,s,z=>top(z)+h,z=>top(z)-.6,.5,m,e);
    over([[-40,74],[-70,118],[-84,121],[-84,74]],.8,plate); over([[-88,74],[-88,121],[-103,125],[-111,79]],.8,dark); 
    over([[-91,84],[-91,112],[-94,113],[-97,84]],1.3,black);
    over([[-32.5,71.5],[-64,118.5],[-67.5,118.5],[-36,71.5]],1.9,neon,neon); if (s>0) strips.push([[-34,top(71)+2,71],[-66,top(118)+2,118]]);
    slab([[-62,125],[-60,130],[-109,139],[-113,133]],s,z=>mid(z)+3.2,z=>mid(z)-3.2,1,trim,trim);
    box(-86,mid(135),s*135.2,10,1.6,1.6,paint(s<0?0xff2010:0x10ff50,.4,0,s<0?'red':'green'));
    const z=43*s, y=-2, r=14.2;
    loft([[-142,0,r,r,burnt],[-134,0,r*1.10,r*1.10,burnt],[-124,0,r*1.24,r*1.24,dark],[-117,0,r*1.27,r*1.27,dark]],{y,z,step:2,count:60});
    loft([[-142,0,r,r,burnt],[-141.6,0,r*.94,r*.94,hot],[-135,0,r*.82,r*.82,hot],[-129.2,0,r*.62,r*.62,hot]],{y,z,step:2,count:60,inside:true,capB:hot});
    for (let i=0;i<18;i++) { const a=i*Math.PI/9, c=Math.cos(a), q=Math.sin(a); bar([-141,y+c*r*1.02,z+q*r*1.02],[-120,y+c*r*1.27,z+q*r*1.27],.75,i%3?trim:steel); }
    for (let i=0;i<18;i++) { const a=(i+.5)*Math.PI/9, c=Math.cos(a), q=Math.sin(a); bar([-138,y+c*r*1.06,z+q*r*1.06],[-129,y+c*r*1.18,z+q*r*1.18],.42,neon); }
    jets.push([-142,y,z,r*.92]);
    for (let i=0;i<14;i++) box(-20-rnd()*90,-20-rnd()*.6,s*(44+rnd()*10),5+rnd()*11,1.6,3+rnd()*5,rnd()<.4?burnt:trim);
  }
  { const hull=x=>lift(x)+(x>42?18-(x-42)*10/63:x>8?23-(x-8)*5/34:25-(x+40)*2/48), q=[45,5,0], n=(x,y,z)=>[x,y,z,x,z];
    for (const s of [-1,1]) {
      const F=n(90,hull(90)+.2,4.6*s), B1=n(63,hull(63)-.3,12*s), B2=n(36,hull(36)-.7,14.4*s), T=n(2,hull(2)-.2,13.4*s), R1=n(60,24.2,6.4*s), R2=n(40,27.4,7*s), R3=n(24,28.6,7.2*s), o=p=>n(p[0],p[1],0);
      quad(F,o(F),o(R1),R1,glass,q); quad(R1,o(R1),o(R2),R2,glass,q); quad(R2,o(R2),o(R3),R3,glass,q);
      face(F,B1,R1,glass,q); quad(R1,B1,B2,R2,glass,q); quad(R2,B2,T,R3,glass,q);
      for (const [a,b] of [[F,R1],[F,B1],[B1,R1],[B1,B2],[B2,R2],[B2,T],[T,R3],[R1,R2],[R2,R3],[F,o(F)],[R1,o(R1)],[R3,o(R3)]]) bar(a.slice(0,3),b.slice(0,3),.42,grey);
    } }
  { const P=(x,y,w,h)=>[x,[[y+h,0],[y+h,w],[y,w+6],[y-4,w+6],[y-4,0]]], spine=[P(24,20.8,7.2,7.8),P(4,23.2,7.4,5.4),P(-20,24,7.6,4.3),P(-50,24.4,8,3.1),P(-84,22.9,8.6,3.2),P(-104,21.6,8.8,2.8),P(-119,14,8.5,2)];
    for (const s of [-1,1]) { skin(spine,[plate,grey,dark],{s,capA:dark,capB:trim});
      patch(spine,0,s,8,-14,[.18,.8],[.18,.8],.6,grey); patch(spine,0,s,-20,-48,[.3,.85],[.3,.85],.6,dark); patch(spine,0,s,-52,-70,[0,.85],[0,.85],.6,plate); patch(spine,1,s,-4,-60,[.3,.6],[.3,.6],.4,black);
      patch(spine,0,s,-74,-101,[0,.95],[0,.95],.3,black);
      for (const k of [.15,.5]) patch(spine,0,s,-106,-117,[k,k+.2],[k,k+.2],.6,neon); }
    for (let i=0;i<4;i++) { const z=(i-1.5)*4.2, arc=[0,1,2,3,4,5,6].map(k=>[-76-k*3.8,25.8+2.2*Math.sin(Math.PI*k/6)-k*.3,z]); for (let k=1;k<arc.length;k++) bar(arc[k-1],arc[k],1.05,i%2?steel:trim); } }
  for (const z of [-9,0,9]) box(-124.4,1,z,1.2,11,2.6,neon); strips.push([[-125,1,0],[-125,1,9]]);
  for (const s of [-1,1]) {
    for (const [x0,x1,u0,u1,m] of [[52,18,.12,.5,grey],[52,18,.55,.92,dark],[12,-34,.10,.55,dark],[12,-34,.6,.92,grey],[-40,-100,.10,.48,grey],[-40,-70,.54,.92,dark],[-76,-100,.54,.92,trim]]) patch(body,4,s,x0,x1,[u0,u1],[u0,u1],.7,m);
    patch(body,4,s,-46,-94,[.75,.78],[.75,.78],1.1,neon);
  }
  const near=new Map(), key=p=>Math.round(p[0]*20)+','+Math.round(p[1]*20)+','+Math.round(p[2]*20), faces=[];
  for (const [a,b,c,m] of tris) {
    const u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]], v=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
    const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]], l=Math.hypot(...n);
    if (l<1e-5) continue;
    const f={p:[a,b,c],m,n,l}; faces.push(f);
    for (const p of f.p) { const k=key(p); (near.get(k)??near.set(k,[]).get(k)).push(f); }
  }
  const out=new Float32Array(faces.length*42); let o=0;
  for (const f of faces) for (const p of f.p) {
    let x=0,y=0,z=0;
    for (const g of near.get(key(p))) if (g.n[0]*f.n[0]+g.n[1]*f.n[1]+g.n[2]*f.n[2]>.97*g.l*f.l) { x+=g.n[0];y+=g.n[1];z+=g.n[2]; }
    const l=Math.hypot(x,y,z)||1;
    out.set([p[0],p[1],p[2],x/l,y/l,z/l,p[3],p[4],...f.m],o); o+=14;
  }
  return {data:out,count:o/14,jets,strips};
}
const WGSL_COMMON = /*wgsl*/`
struct Planet {
  c: vec4f,
  ramp: array<vec4f,5>,
  atm: vec4f,
  ext: vec4f,
  cloud: vec4f,
  glow: vec4f,
  avg: vec4f,
}
struct Frame {
  right: vec4f, up: vec4f, fwd: vec4f,
  cam: vec4f,
  sun: vec4f,
  misc: vec4f,
  vp: mat4x4f, ship: mat4x4f, shadow: mat4x4f,
  jets: array<vec4f,3>,
  planet: array<Planet,2>,
}
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var noiseT: texture_3d<f32>;
@group(0) @binding(2) var rep: sampler;
const PI=3.14159265;
fn hash3(p: vec3f) -> vec3f { var q=fract(p*vec3f(.1031,.1030,.0973)); q+=dot(q,q.yxz+33.33); return fract((q.xxy+q.yxx)*q.zyx); }
fn hash1(p: vec3f) -> f32 { return hash3(p).x; }
fn nz(p: vec3f) -> vec4f { return textureSampleLevel(noiseT,rep,p/16.0,0); }
fn fbm(p: vec3f, n: i32) -> f32 { var a=.5; var s=0.0; var q=p; for(var i=0;i<n;i++){ s+=a*nz(q).x; q=q*2.03+vec3f(3.7,1.9,5.3); a*=.5; } return s; }
fn hitSphere(o: vec3f, d: vec3f, r: f32) -> vec2f {
  let b=dot(o,d); let q=o-b*d; let h=r*r-dot(q,q);
  if (h<0.0) { return vec2f(1e9,-1e9); } let s=sqrt(h); return vec2f(-b-s,-b+s);
}
fn chap(h: f32, mu: f32, H: f32) -> f32 {
  let X=(1.0+max(h,0.0))/H; let c=sqrt(X*1.5708);
  let e=exp(-max(h,0.0)/H);
  if (mu>=0.0) { return e*c/((c-1.0)*mu+1.0); }
  let s=sqrt(max(0.0,1.0-mu*mu));
  return 2.0*c*exp(clamp(X-X*s-max(h,0.0)/H,-50.0,30.0))-e*c/((c-1.0)*-mu+1.0);
}
fn sunThrough(P: Planet, p: vec3f) -> vec3f {
  let r=length(p); return exp(-P.ext.rgb*min(chap(r-1.0,dot(p/r,F.sun.xyz),P.atm.w),200.0));
}
fn spin(p: vec3f, a: f32) -> vec3f { let c=cos(a); let s=sin(a); let q=vec3f(p.x*c+p.z*s,p.y,p.z*c-p.x*s); return vec3f(q.x,q.y*.92-q.z*.392,q.z*.92+q.y*.392); }
fn unspin(v: vec3f, a: f32) -> vec3f { let q=vec3f(v.x,v.y*.92+v.z*.392,v.z*.92-v.y*.392); let c=cos(a); let s=sin(a); return vec3f(q.x*c-q.z*s,q.y,q.z*c+q.x*s); }
fn sky(d: vec3f, px: f32) -> vec3f {
  let pole=normalize(vec3f(.34,.80,-.50)); let lat=dot(d,pole);
  let w=fbm(d*2.6+7.0,4);
  let band=exp(-pow((lat+w*.16)*3.7,2.0));
  let lane=smoothstep(-.10,.34,fbm(d*5.2+vec3f(1.0,9.0,4.0),6)+.24-abs(lat+w*.12)*1.7);
  let grain=.55+1.2*max(0.0,fbm(d*13.0,5)+.22);
  let core=pow(max(0.0,dot(d,normalize(vec3f(.55,-.05,.82)))),3.0);
  var c=band*grain*mix(vec3f(.036,.044,.068),vec3f(.15,.115,.085),core)*(1.0-.86*lane);
  let neb=smoothstep(.02,.42,fbm(d*3.1+vec3f(20.0,3.0,11.0),6)+.1)*exp(-pow(lat*2.3,2.0));
  c+=neb*mix(vec3f(.013,.004,.010),vec3f(.003,.009,.015),smoothstep(-.3,.3,w))*.9;
  let a=abs(d); var uv: vec2f; var face: f32;
  if (a.x>a.y&&a.x>a.z) { uv=d.yz/a.x; face=select(0.0,1.0,d.x>0.0); }
  else if (a.y>a.z) { uv=d.xz/a.y; face=select(2.0,3.0,d.y>0.0); }
  else { uv=d.xy/a.z; face=select(4.0,5.0,d.z>0.0); }
  for (var i=0;i<4;i++) {
    let s=array<f32,4>(26.0,70.0,150.0,300.0)[i];
    let cell=floor(uv*s); let h=hash3(vec3f(cell+400.0,face*17.0+f32(i)*31.0+3.0));
    let k=hash3(vec3f(cell.yx+91.0,face*7.0+f32(i)*13.0+50.0));
    if (k.x>.16+.62*band*f32(i)/3.0) { continue; }
    let off=(uv*s-cell-(.15+.7*h.xy))/s; let r=length(off);
    let w0=max(px*.75,.00042); let mag=pow(k.y,7.0)*array<f32,4>(3.6,1.3,.55,.26)[i]+array<f32,4>(.10,.05,.03,.02)[i];
    let tint=mix(vec3f(1.0,.72,.48),vec3f(.66,.80,1.0),smoothstep(.1,.75,h.z));
    c+=tint*mag*exp(-r*r/(w0*w0))*min(1.0,pow(.0009/w0,2.0)*2.0+.25);
  }
  return c;
}`;

const WGSL_NOISE = /*wgsl*/`
@group(0) @binding(0) var out: texture_storage_3d<rgba16float,write>;
fn g(c: vec3i) -> vec3f { let q=vec3u((c+vec3i(16))%vec3i(16)); var h=(q.x*73856093u)^(q.y*19349663u)^(q.z*83492791u);
  h=(h^(h>>13u))*1274126177u; h=h^(h>>16u); let a=f32(h&1023u)/1023.0*2.0-1.0; let b=f32((h>>10u)&1023u)/1023.0*6.28318; let r=sqrt(1.0-a*a); return vec3f(r*cos(b),r*sin(b),a); }
fn n(p: vec3f) -> vec4f {
  let i=vec3i(floor(p)); let f=fract(p); let u=f*f*f*(f*(f*6.0-15.0)+10.0); let du=30.0*f*f*(f*(f-2.0)+1.0);
  let ga=g(i); let gb=g(i+vec3i(1,0,0)); let gc=g(i+vec3i(0,1,0)); let gd=g(i+vec3i(1,1,0));
  let ge=g(i+vec3i(0,0,1)); let gf=g(i+vec3i(1,0,1)); let gg=g(i+vec3i(0,1,1)); let gh=g(i+vec3i(1,1,1));
  let va=dot(ga,f); let vb=dot(gb,f-vec3f(1,0,0)); let vc=dot(gc,f-vec3f(0,1,0)); let vd=dot(gd,f-vec3f(1,1,0));
  let ve=dot(ge,f-vec3f(0,0,1)); let vf=dot(gf,f-vec3f(1,0,1)); let vg=dot(gg,f-vec3f(0,1,1)); let vh=dot(gh,f-vec3f(1,1,1));
  let v=va+u.x*(vb-va)+u.y*(vc-va)+u.z*(ve-va)+u.x*u.y*(va-vb-vc+vd)+u.y*u.z*(va-vc-ve+vg)+u.z*u.x*(va-vb-ve+vf)+(-va+vb+vc-vd+ve-vf-vg+vh)*u.x*u.y*u.z;
  let d=ga+u.x*(gb-ga)+u.y*(gc-ga)+u.z*(ge-ga)+u.x*u.y*(ga-gb-gc+gd)+u.y*u.z*(ga-gc-ge+gg)+u.z*u.x*(ga-gb-ge+gf)+(-ga+gb+gc-gd+ge-gf-gg+gh)*u.x*u.y*u.z
    +du*(vec3f(vb,vc,ve)-va+u.yzx*vec3f(va-vb-vc+vd,va-vc-ve+vg,va-vb-ve+vf)+u.zxy*vec3f(va-vb-ve+vf,va-vb-vc+vd,va-vc-ve+vg)+u.yzx*u.zxy*(-va+vb+vc-vd+ve-vf-vg+vh));
  return vec4f(v,d);
}
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) id: vec3u) { textureStore(out,id,n((vec3f(id)+.5)/8.0)); }`;

const WGSL_SKY = WGSL_COMMON + /*wgsl*/`
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let q=vec2f(f32((i<<1u)&2u),f32(i&2u)); var o: V; o.p=vec4f(q*2.0-1.0,1.0,1.0); o.uv=q*2.0-1.0; return o; }
fn ramp(P: Planet, t: f32) -> vec4f { let x=clamp(t,0.0,.9999)*4.0; let i=i32(x); return mix(P.ramp[i],P.ramp[min(i+1,4)],smoothstep(0.0,1.0,fract(x))); }
struct Relief { h: f32, g: vec3f }
fn relief(q: vec3f, foot: f32, gain: f32) -> Relief {
  var a=.5; var f=1.0; var r: Relief;
  for (var i=0;i<13;i++) {
    let see=1.0-smoothstep(.16,.5,f*foot); if (see<=0.0) { break; }
    let v=nz(q*f+f32(i)*vec3f(3.7,1.9,5.3)); r.h+=a*see*v.x; r.g+=a*f*see*v.yzw; f*=2.07; a*=gain;
  }
  return r;
}
fn craters(p: vec3f, foot: f32) -> Relief {
  var r: Relief;
  for (var s=0;s<4;s++) {
    let f=array<f32,4>(3.2,7.5,18.0,43.0)[s]; if (foot*f>.12) { break; }
    let q=p*f+f32(s)*11.3; let b=floor(q-.5);
    for (var k=0;k<8;k++) {
      let c=b+vec3f(f32(k&1),f32((k>>1)&1),f32(k>>2)); let h=hash3(c+71.0); if (h.z>.48) { continue; }
      let e=q-(c+.5+(h-.5)*vec3f(.5,.5,.5)); let R=.18+.3*h.x*h.y; let d=length(e)/R; if (d>1.6) { continue; }
      let rim=exp(-pow((d-1.0)*5.0,2.0)); let bowl=-(1.0-smoothstep(.0,1.0,d));
      let slope=-10.0*(d-1.0)*5.0*rim*.35+select(0.0,6.0*d*(1.0-d),d<1.0)*.8;
      r.h+=(rim*.35+bowl*.8)*.22/f32(s+1); r.g+=slope*e/max(length(e),1e-4)/R*.05*f*R;
    }
  }
  return r;
}
fn cloudAt(q: vec3f, foot: f32, cover: f32) -> f32 {
  let w=vec3f(nz(q*1.7+4.0).x,nz(q*1.7+9.0).x,nz(q*1.7+14.0).x);
  let r=relief(q*vec3f(2.2,3.6,2.2)+w*1.5,foot*3.0,.56);
  return smoothstep(.34-cover*.8,.34-cover*.8+.36,r.h+.12*nz(q*vec3f(1.1,5.0,1.1)).x);
}
fn ground(P: Planet, p: vec3f, dist: f32, d: vec3f) -> vec3f {
  let kind=i32(P.glow.w); let n=normalize(p); let q0=spin(n,P.c.w); let L=F.sun.xyz; let V=-d;
  let foot=dist*F.cam.w*mix(1.0,2.2,1.0-max(0.0,dot(n,V))); let q=q0*2.1+f32(kind)*4.7;
  let warp=vec3f(nz(q*.8).x,nz(q*.8+5.0).x,nz(q*.8+10.0).x);
  var R=relief(q+warp*.9,foot*2.1,.51); var h=R.h; var g=R.g*2.1; var glow=vec3f(0);
  let c1=nz(q*1.3+warp*1.4+2.0); let c2=nz(q*3.4+warp*2.2+8.0); let c3=nz(q*9.5+warp*3.0+1.0); let c4=nz(q*31.0+warp*4.0); let patchy=smoothstep(-.12,.3,nz(q*.9+21.0).x);
  var crack=0.0;
  if (kind!=4&&kind!=1&&kind!=2) {
    let k1=relief(q*.75+warp*1.2+31.0,foot*2.1,.56).h; let k2=relief(q*2.3+warp*.8+47.0,foot*5.0,.56).h; let mask=smoothstep(-.05,.32,nz(q*1.1+21.0).x+.4*warp.z);
    crack=max(pow(1.0-min(1.0,abs(k1)*17.0),2.0)*(.25+.75*patchy),.75*pow(1.0-min(1.0,abs(k2)*13.0),2.0)*mask);
  }
  var t=.5+h*1.25; var rough=.85; var wet=0.0;
  switch kind {
    case 0: { let k=craters(q0,foot); h+=k.h; g+=k.g; t=.46+h*1.2+.09*sin(h*42.0+c1.x*6.0)*(1.0-smoothstep(.0008,.004,foot))-.07*crack*smoothstep(-.1,.25,c2.x); g+=c1.yzw*sign(c1.x)*.45*crack; }
    case 1: { wet=1.0-smoothstep(-.07,-.035,h); t=mix(.36+h*1.0+c3.x*.18,.07+.10*smoothstep(-.4,-.05,h),wet); let shore=exp(-pow((h+.045)*46.0,2.0)); t=mix(t,.74,shore*.55); g*=1.0-wet; glow=P.glow.rgb*shore*.012; }
    case 2: { let b=q0.y*7.0+h*2.4+warp.x*2.0; t=.36+.24*sin(b)+.13*sin(b*2.7+c1.x*3.0)+h*.55; g*=.22; let st=smoothstep(.30,.5,nz(q0*3.0+vec3f(0,F.fwd.w*.02,0)).x)*step(.965,hash1(floor(vec3f(F.fwd.w*7.0,q0.x*3.0,q0.z*3.0)))); glow=P.glow.rgb*st*.5; }
    case 3: { let dune=sin(q0.y*150.0+c2.x*16.0+c1.x*22.0); let far=1.0-smoothstep(.001,.006,foot); t=.55+h*.95+.05*dune*far-.42*crack; g+=c1.yzw*sign(c1.x)*.9*crack; }
    case 4: { var line=0.0; var bend=vec3f(0);
      for (var i=0;i<16;i++) { let a=hash3(vec3f(f32(i)*3.1,8.0,f32(i)*1.7)); let ax=normalize(hash3(vec3f(f32(i),2.0,9.0))-.5); let e=dot(q0,ax)-(a.x-.5)*1.1+c1.x*.05+c3.x*.012+c4.x*.004;
        let w=mix(.0035,.013,a.y*a.y); let l=exp(-pow(e/max(w,foot*1.2),2.0))*min(1.0,w/(foot*1.2))*smoothstep(-.15,.2,nz(q0*1.6+f32(i)*2.3).x); line=max(line,l*(.45+.55*a.z)); bend+=ax*sign(e)*l*.6; }
      let crackI=line; t=.74+h*.85-.62*crackI-.30*smoothstep(.0,.4,warp.y+h*.5); rough=.38; wet=.35*(1.0-smoothstep(-.25,.02,h)); t-=.34*wet; g=g*.75+bend; }
    default: { let lava=1.0-smoothstep(-.30,-.20,h); let vein=max(lava,crack*smoothstep(.30,-.12,h)); t=.17+h*.42+c4.x*.05; g*=1.15; let heat=.55+.45*c3.x*2.0; glow=P.glow.rgb*pow(vein,1.6)*max(heat,.12)*(.7+.6*c4.x); }
  }
  let base=ramp(P,t); var alb=base.rgb*(1.0+.35*c4.x+.2*c3.x);
  g-=dot(g,q0)*q0; let N=normalize(n-unspin(g,P.c.w)*P.cloud.w);
  var cover=0.0; var shade=0.0;
  if (P.ext.w>0.0) { cover=cloudAt(q0,foot,P.ext.w); let side=normalize(L-dot(L,n)*n+1e-5); shade=cloudAt(spin(normalize(n+side*.008),P.c.w),foot*1.5,P.ext.w); }
  let mu=dot(n,L); let sunC=sunThrough(P,p*1.0005)*F.sun.w; let day=smoothstep(-.02,.06,mu);
  let nl=max(0.0,dot(N,L))*day;
  let H=normalize(L+V); let r2=mix(rough,.16,wet); let a2=pow(r2,4.0); let nh=max(0.0,dot(normalize(mix(N,n,wet)),H));
  let D=a2/(PI*pow(nh*nh*(a2-1.0)+1.0,2.0)); let fr=.03+.97*pow(1.0-max(0.0,dot(H,V)),5.0);
  let skyL=P.atm.rgb*F.sun.w*(.35+.65*max(mu,0.0))*smoothstep(-.18,.25,mu)*1.6;
  var c=alb*(sunC*nl*(1.0-.75*shade)/PI*2.4+skyL*.32)+sunC*nl*min(D*fr*.25,6.0)*(1.0-shade)*select(.25,1.0,wet>.1)+glow;
  let lum=max(0.0,mu*.94+.06)*day;
  let puff=P.cloud.rgb*(sunC*lum*(.72+.5*(cover-shade))/PI*2.6+skyL*.4);
  c=mix(c,puff,cover*.93);
  if (kind==4||kind==1) {
    let lat=abs(q0.y); let cur=exp(-pow((lat-.80-c1.x*.12)*22.0,2.0))*(.4+.6*smoothstep(-.3,.5,c3.x)); c+=vec3f(.05,.55,.28)*cur*(1.0-smoothstep(-.25,.05,mu))*.12; }
  return c;
}
fn planetLight(P: Planet, d: vec3f, bg: vec3f, hit: ptr<function,bool>) -> vec3f {
  let o=-P.c.xyz; let top=P.atm.w*9.0; let shell=hitSphere(o,d,1.0+top); var c=bg;
  let s=hitSphere(o,d,1.0); let solid=s.x>0.0&&s.x<1e8; if (solid) { *hit=true; }
  let mid=-dot(o,d); let near=length(o+d*max(mid,0.0)); let edge=select(0.0,1.0,mid>0.0)*clamp((1.0-near)/max(mid*F.cam.w,1e-7)*.7+.5,0.0,1.0);
  if (edge>0.0) { let td=select(mid,s.x,solid); c=mix(c,ground(P,o+d*td,td,d),edge); }
  if (P.avg.w>0.0) { c=ringLight(P,o,d,c,solid,s.x); }
  if (shell.y<=0.0||shell.x>1e8) { return c; }
  let t0=max(0.0,shell.x); let t1=select(shell.y,s.x,solid); let len=t1-t0; if (len<=0.0) { return c; }
  let mu=dot(d,F.sun.xyz); let phase=.75*(1.0+mu*mu)*.75+.25*(1.0-.5776)/pow(1.5776-1.52*mu,1.5)*1.6;
  var od=0.0; var L=vec3f(0); var last=t0; let N=16;
  for (var i=0;i<N;i++) {
    let u=(f32(i)+1.0)/f32(N); var t: f32;
    if (solid) { t=t1-len*(1.0-u)*(1.0-u); } else { let m=clamp(mid,t0,t1); let k=2.0*u-1.0; t=select(m-(m-t0)*k*k,m+(t1-m)*k*k,k>0.0); }
    let dt=t-last; let p=o+d*(last+dt*.5); last=t; let h=length(p)-1.0;
    let rho=exp(-max(h,0.0)/P.atm.w)*dt/P.atm.w;
    let tr=exp(-P.ext.rgb*(od+rho*.5)); od+=rho;
    L+=tr*rho*(sunThrough(P,p)*phase+.03*smoothstep(-.2,.2,dot(normalize(p),F.sun.xyz)));
  }
  return c*exp(-P.ext.rgb*od)+L*P.atm.rgb*F.sun.w*.30;
}
fn ringLight(P: Planet, o: vec3f, d: vec3f, c: vec3f, solid: bool, ts: f32) -> vec3f {
  let n=normalize(vec3f(.30,.86,.40)); let t=-dot(o,n)/dot(d,n); if (t<=0.0||(solid&&t>ts)) { return c; }
  let p=o+d*t; let r=length(p); if (r<1.32||r>2.25) { return c; }
  let foot=t*F.cam.w/max(.05,abs(dot(d,n))); var a=.55+.9*nz(vec3f(r*9.0,.3,.7)).x+.5*nz(vec3f(r*42.0,2.3,.7)).x*(1.0-smoothstep(.004,.02,foot))+.35*nz(vec3f(r*170.0,5.1,.7)).x*(1.0-smoothstep(.001,.005,foot));
  a*=smoothstep(1.32,1.40,r)*(1.0-smoothstep(2.12,2.25,r))*(1.0-.9*exp(-pow((r-1.88)*42.0,2.0)));
  let sh=hitSphere(p,F.sun.xyz,1.0); let lit=select(1.0,.02,sh.y>0.0&&sh.x<1e8);
  let fwd=.5+1.1*pow(max(0.0,dot(d,F.sun.xyz)),4.0); a=clamp(a,0.0,1.0)*.85;
  return mix(c,mix(P.avg.rgb,vec3f(.75,.72,.80),.45)*F.sun.w*.30*lit*fwd,a);
}
@fragment fn fs(v: V) -> @location(0) vec4f {
  let d=normalize(F.fwd.xyz+v.uv.x*F.right.w*F.right.xyz+v.uv.y*F.up.w*F.up.xyz);
  var c=sky(d,F.cam.w); let cs=dot(d,F.sun.xyz); let ang=acos(clamp(cs,-1.0,1.0));
  c+=vec3f(1.0,.94,.84)*F.sun.w*(60.0*(1.0-smoothstep(.0085,.0098,ang))+.05*exp(-ang*24.0)+.35*exp(-ang*110.0));
  var hit=false; let a=length(F.planet[0].c.xyz); let b=length(F.planet[1].c.xyz);
  if (a>b) { if (a<60.0) { c=planetLight(F.planet[0],d,c,&hit); } if (b<60.0) { c=planetLight(F.planet[1],d,c,&hit); } }
  else { if (b<60.0) { c=planetLight(F.planet[1],d,c,&hit); } if (a<60.0) { c=planetLight(F.planet[0],d,c,&hit); } }
  return vec4f(min(c,vec3f(90)),1);
}`;

const WGSL_SHIP = WGSL_COMMON + /*wgsl*/`
@group(0) @binding(3) var shT: texture_depth_2d;
@group(0) @binding(4) var shS: sampler_comparison;
@group(0) @binding(5) var decal: texture_2d<f32>;
struct V { @builtin(position) p: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) col: vec3f, @location(4) @interpolate(flat) mat: vec3f, @location(5) o: vec3f, @location(6) on: vec3f }
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) col: vec3f, @location(4) mat: vec3f) -> V {
  var o: V; let w=F.ship*vec4f(p,1); o.p=F.vp*w; o.w=w.xyz; o.n=(F.ship*vec4f(n,0)).xyz; o.uv=uv; o.col=col; o.mat=mat; o.o=p; o.on=n; return o; }
@vertex fn vsShadow(@location(0) p: vec3f) -> @builtin(position) vec4f { return F.shadow*(F.ship*vec4f(p,1)); }
fn shadowAt(w: vec3f, n: vec3f) -> f32 {
  let q=F.shadow*vec4f(w+n*.7,1); let uv=q.xy*vec2f(.5,-.5)+.5; var s=0.0;
  for (var x=-1;x<=1;x++) { for (var y=-1;y<=1;y++) { s+=textureSampleCompareLevel(shT,shS,uv+vec2f(f32(x),f32(y))*1.1/2048.0,q.z-.0012); } } return s/9.0; }
fn around(d: vec3f, r: f32) -> vec3f {
  let lat=dot(d,normalize(vec3f(.34,.80,-.50))); var c=vec3f(.010,.013,.021)*(1.0+2.6*exp(-lat*lat*9.0));
  for (var i=0;i<2;i++) { let P=F.planet[i]; let L=length(P.c.xyz); if (L>40.0) { continue; }
    let m=P.c.xyz/L; let ca=sqrt(max(0.0,1.0-1.0/(L*L))); let cs=dot(d,m); let k=smoothstep(ca-.02-r*.75,ca+.02+r*.35,cs);
    let s=hitSphere(-P.c.xyz,d,1.0); var p=normalize(-P.c.xyz+d*max(0.0,dot(P.c.xyz,d))); if (s.x>0.0&&s.x<1e8) { p=normalize(-P.c.xyz+d*s.x); }
    let mu=dot(p,F.sun.xyz); let rim=exp(-pow((cs-ca)*30.0/(1.0+r*8.0),2.0));
    c=mix(c,(P.avg.rgb*max(0.0,mu*.9+.08)*.62+P.atm.rgb*rim*1.4*smoothstep(-.2,.3,mu))*F.sun.w+P.glow.rgb*.02,k*(.9)); }
  return c; }
fn seg(p: vec3f, a: vec3f, b: vec3f) -> f32 { let d=b-a; let q=p-a-d*clamp(dot(p-a,d)/dot(d,d),0.0,1.0); return dot(q,q); }
fn lamps(v: vec3f) -> f32 { let p=vec3f(v.xy,abs(v.z)); var s=0.0; s+=LAMPS; return s; }
fn hsh(p: vec2f) -> f32 { return hash1(vec3f(p+137.0,5.0)); }
@fragment fn fs(v: V) -> @location(0) vec4f {
  let V0=normalize(F.cam.xyz-v.w); var n=normalize(v.n); if (dot(n,V0)<0.0) { n=normalize(n-1.02*dot(n,V0)*V0); }
  var alb=v.col; var rough=v.mat.x; let metal=v.mat.y; let kind=i32(v.mat.z+.5); let fw=max(fwidth(v.uv),vec2f(1e-4));
  let T=F.fwd.w; let thrust=F.misc.x; var emit=vec3f(0); var ao=1.0;
  let blot=fbm(v.o*.16+3.0,4); let streak=fbm(v.o*vec3f(.035,.5,.5)+8.0,4);
  if (kind==0) {
    for (var i=0;i<2;i++) {
      let size=array<vec2f,2>(vec2f(61.0,27.0),vec2f(19.0,11.0))[i]; var q=v.uv/size; let row=floor(q.y); q.x+=hsh(vec2f(row,f32(i)*9.0))*3.0;
      let id=vec2f(floor(q.x),row); let r=hsh(id+f32(i)*40.0); let on=select(step(.78,hsh(floor(id/2.0)+7.0)),1.0,i==0);
      let f=min(fract(q),1.0-fract(q))*size; let w=array<f32,2>(.17,.09)[i]; let px=fw*.8;
      let line=max(1.0-smoothstep(w,w+px.x,f.x),1.0-smoothstep(w,w+px.y,f.y))*min(1.0,w/max(px.x,px.y)*1.7+.03);
      alb*=1.0+(r-.5)*array<f32,2>(.16,.16)[i]*on; rough+=(r-.5)*.20*on; alb*=1.0-line*.72*on; ao*=1.0-line*.4*on;
      let b=abs(fract(v.uv/size.y*2.2)-.5); if (i==0) { let riv=length((f-vec2f(1.1,1.1))*vec2f(1.0,1.0)); alb*=1.0-.35*(1.0-smoothstep(.22,.22+px.x,riv))*step(px.x,.35); }
    }
    alb*=1.0-.42*smoothstep(.02,.45,streak)-.22*smoothstep(.0,.4,blot); rough+=.22*blot;
    let soot=smoothstep(-104.0,-130.0,v.o.x)*.6; alb=mix(alb,vec3f(.018,.016,.015),soot*(.55+.5*streak));
    if (v.on.y>.8&&abs(v.o.z)>86.0&&abs(v.o.z)<95.0&&v.o.x>-83.0&&v.o.x<-47.0) {
      var u=(v.o.x+83.0)/36.0; if (v.o.z<0.0) { u=1.0-u; } let k=textureSampleLevel(decal,rep,vec2f(u,(abs(v.o.z)-86.6)/7.8),0.0).a*step(86.6,abs(v.o.z))*step(abs(v.o.z),94.4); alb=mix(alb,vec3f(.50,.56,.64),k*.85*(1.0-.6*smoothstep(.1,.4,blot))); }
  }
  if (kind==7) { rough+=.25*blot; alb*=1.0+.5*blot; let heat=smoothstep(-122.0,-140.0,v.o.x); alb=mix(alb,alb*vec3f(.75,.8,1.25),heat*.6); emit+=vec3f(.06,.30,1.0)*pow(heat,2.0)*thrust*.5; }
  if (kind==2) { let depth=clamp((v.o.x+142.0)/12.8,0.0,1.0); emit+=mix(vec3f(.05,.28,1.1),vec3f(.75,2.0,4.4),pow(depth,1.2))*thrust*(.25+1.5*pow(depth,2.5))*(.86+.14*sin(v.o.x*2.0))*(1.0+.05*sin(T*47.0+v.o.z)); alb*=.5; }
  if (kind==8) { emit=vec3f(.75,2.1,5.2)*(.94+.06*sin(T*3.0+v.o.x*.03)); alb*=.2; }
  if (kind==3) { emit=vec3f(5.0,.10,.05); } if (kind==4) { emit=vec3f(.05,4.2,.5); }
  if (kind==5) { emit=vec3f(16.0)*exp(-pow((fract(T*.83)-.1)*26.0,2.0)); } if (kind==6) { emit=vec3f(2.3,1.55,.75)*(.55+.6*hsh(floor(v.o.xz*.3))); }
  rough=clamp(rough,.05,1.0); let f0=mix(vec3f(.04),alb,metal); let diff=alb*(1.0-metal); let nv=max(.02,dot(n,V0));
  var sun=vec3f(1.0,.95,.87)*F.sun.w; for (var i=0;i<2;i++) { let P=F.planet[i]; if (dot(P.c.xyz,P.c.xyz)<900.0) { sun*=sunThrough(P,-P.c.xyz); } }
  let L=F.sun.xyz; let nl=max(0.0,dot(n,L)); let H=normalize(L+V0); let a=rough*rough; let a2=a*a; let nh=max(0.0,dot(n,H));
  let D=a2/(PI*pow(nh*nh*(a2-1.0)+1.0,2.0)); let k=a*.5; let G=.25/((nl*(1.0-k)+k)*(nv*(1.0-k)+k)); let Fr=f0+(1.0-f0)*pow(1.0-max(0.0,dot(H,V0)),5.0);
  let sh=shadowAt(v.w,normalize(v.n)); var c=(diff/PI*2.0+min(D*G*Fr,vec3f(30.0)))*nl*sh*sun;
  let hemi=around(n,1.0); let R=reflect(-V0,n); let Fe=f0+(max(vec3f(1.0-rough),f0)-f0)*pow(1.0-nv,5.0);
  let cave=.55+.45*smoothstep(-.6,.5,dot(v.on,normalize(vec3f(v.o.x*.0,v.o.y,v.o.z*.25)+1e-3)));
  c+=(diff*hemi*1.15+around(R,rough)*Fe*(1.0-.4*rough))*ao*cave;
  for (var i=0;i<3;i++) { let j=(F.ship*vec4f(F.jets[i].xyz-vec3f(20.0,0,0),1)).xyz-v.w; let r2=dot(j,j); c+=diff*vec3f(.35,.55,1.0)*max(0.0,dot(n,j/sqrt(r2)))*thrust*1400.0/(r2+500.0); }
  if (kind!=8) { c+=(diff+f0*.35+.004)*vec3f(.10,.42,1.5)*lamps(v.o); }
  if (kind==1) { c+=vec3f(.02,.05,.06)*pow(1.0-nv,2.0)+vec3f(.016,.024,.034)*(.35+.65*smoothstep(-.2,.9,R.y))*sh*2.0; }
  return vec4f(min(c+emit,vec3f(40)),1);
}
struct J { @builtin(position) p: vec4f, @location(0) o: vec3f, @location(1) @interpolate(flat) id: u32 }
const PL=230.0;
@vertex fn vsJet(@builtin(vertex_index) i: u32, @builtin(instance_index) id: u32) -> J {
  const c=array<u32,36>(0,2,1,1,2,3,4,5,6,5,7,6,0,1,4,1,5,4,2,6,3,3,6,7,0,4,2,2,4,6,1,3,5,3,7,5);
  let k=c[i]; let j=F.jets[id]; let s=vec3f(f32(k&1u),f32((k>>1u)&1u)*2.0-1.0,f32(k>>2u)*2.0-1.0);
  var o: J; o.o=j.xyz+vec3f(6.0-s.x*(PL+6.0),s.y*j.w*2.3,s.z*j.w*2.3); o.p=F.vp*(F.ship*vec4f(o.o,1)); o.id=id; return o; }
@fragment fn fsJet(v: J) -> @location(0) vec4f {
  let j=F.jets[v.id]; let cam=(transpose(F.ship)*vec4f(F.cam.xyz-F.ship[3].xyz,0)).xyz; let d=normalize(v.o-cam);
  let lo=j.xyz-vec3f(PL,j.w*2.3,j.w*2.3); let hi=j.xyz+vec3f(6.0,j.w*2.3,j.w*2.3); let a=(lo-cam)/d; let b=(hi-cam)/d;
  let t0=max(0.0,max(max(min(a.x,b.x),min(a.y,b.y)),min(a.z,b.z))); let t1=min(min(max(a.x,b.x),max(a.y,b.y)),max(a.z,b.z));
  if (t1<=t0) { discard; } var c=vec3f(0); let N=26; let dt=(t1-t0)/f32(N); let jit=hash1(vec3f(v.p.xy,fract(F.fwd.w)*60.0)); let T=F.fwd.w; let th=F.misc.x;
  for (var i=0;i<N;i++) { let p=cam+d*(t0+(f32(i)+jit)*dt)-j.xyz; let x=max(0.0,-p.x)/PL; if (p.x>2.0) { continue; }
    let r=length(p.yz)/j.w; let flick=1.0+.10*sin(T*61.0+f32(v.id)*2.0)+.35*nz(vec3f(p.x*.05+T*17.0,p.yz*.07)).x;
    let len=mix(.12,1.0,th); let ax=x/len; let fall=exp(-ax*4.2)*smoothstep(1.0,.75,ax);
    let w=.62+.55*x; let sheath=exp(-pow(r/w,2.0)*2.2); let cw=.40*(1.0-.55*min(ax*1.5,1.0)); 
    let dia=pow(.5+.5*cos(ax*46.0-.6),4.0)*exp(-ax*5.0); let core=exp(-pow(r/(cw*(.8+.5*dia)),2.0));
    c+=(vec3f(.10,.24,.95)*sheath*fall*.55+vec3f(.55,.80,1.25)*core*exp(-ax*6.5)*(.40+1.5*dia)*smoothstep(0.0,.10,ax))*flick; }
  return vec4f(min(c*dt*.075*th,vec3f(14)),0);
}
struct G { @builtin(position) p: vec4f, @location(0) uv: vec2f, @location(1) a: f32 }
@vertex fn vsDust(@builtin(vertex_index) i: u32, @builtin(instance_index) id: u32) -> G {
  let h=hash3(vec3f(f32(id),f32(id%97u),7.0)); let S=vec3f(1500.0,900.0,1500.0);
  var p=(fract(h-vec3f(F.misc.z,0,0)-F.cam.xyz/S)-.5)*S; var o: G; let w=F.cam.xyz+p;
  let A=F.vp*vec4f(w,1); let B=F.vp*vec4f(w-vec3f(F.misc.y,0,0),1); if (A.w<8.0||B.w<8.0) { o.p=vec4f(0,0,-2,1); return o; }
  let asp=F.right.w/F.up.w; let a=A.xy/A.w*vec2f(asp,1); let b=B.xy/B.w*vec2f(asp,1); var e=b-a; let l=length(e); let px=F.cam.w/F.up.w; e=select(vec2f(1,0),e/l,l>1e-6);
  let wd=max(px*1.1,.55/A.w/F.up.w); let s=f32(i&1u); let k=f32((i>>1u)&1u); let u=select(k,1.0-k,false);
  let q=mix(a-e*wd,b+e*wd,s)+vec2f(-e.y,e.x)*wd*(u*2.0-1.0); o.p=vec4f(q/vec2f(asp,1)*A.w,A.z,A.w); o.uv=vec2f(s*2.0-1.0,u*2.0-1.0);
  o.a=smoothstep(8.0,90.0,A.w)*(1.0-smoothstep(350.0,740.0,length(p)))*min(1.0,5.0*wd/(l+wd))*(.2+.8*h.z*h.z); return o; }
@fragment fn fsDust(v: G) -> @location(0) vec4f { let f=(1.0-pow(abs(v.uv.x),4.0))*exp(-v.uv.y*v.uv.y*3.0)*v.a; return vec4f(vec3f(.62,.70,.85)*f*.42,0); }`;

const WGSL_POST = /*wgsl*/`
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let q=vec2f(f32((i<<1u)&2u),f32(i&2u)); var o: V; o.p=vec4f(q*2.0-1.0,0,1); o.uv=vec2f(q.x,1.0-q.y); return o; }
@group(0) @binding(0) var a: texture_2d<f32>; @group(0) @binding(1) var s: sampler; @group(0) @binding(2) var b: texture_2d<f32>; @group(0) @binding(3) var<uniform> U: vec4f;
fn A(uv: vec2f) -> vec3f { return textureSampleLevel(a,s,uv,0).rgb; }
@fragment fn down(v: V) -> @location(0) vec4f { let t=1.0/vec2f(textureDimensions(a)); let u=v.uv; var c=A(u)*.125;
  c+=(A(u+t*vec2f(-1,-1))+A(u+t*vec2f(1,-1))+A(u+t*vec2f(-1,1))+A(u+t*vec2f(1,1)))*.125;
  c+=(A(u+t*vec2f(-2,0))+A(u+t*vec2f(2,0))+A(u+t*vec2f(0,2))+A(u+t*vec2f(0,-2)))*.0625;
  c+=(A(u+t*vec2f(-2,-2))+A(u+t*vec2f(2,-2))+A(u+t*vec2f(-2,2))+A(u+t*vec2f(2,2)))*.03125; return vec4f(c,1); }
@fragment fn up(v: V) -> @location(0) vec4f { let t=1.0/vec2f(textureDimensions(a)); let u=v.uv; var c=A(u)*.25;
  c+=(A(u+t*vec2f(1,0))+A(u-t*vec2f(1,0))+A(u+t*vec2f(0,1))+A(u-t*vec2f(0,1)))*.125; c+=(A(u+t)+A(u-t)+A(u+t*vec2f(1,-1))+A(u+t*vec2f(-1,1)))*.0625; return vec4f(c*.85,1); }
@fragment fn final_(v: V) -> @location(0) vec4f {
  var c=A(v.uv)*.93+textureSampleLevel(b,s,v.uv,0).rgb*.032; let q=v.uv-.5; c*=1.0-dot(q,q)*.62; c*=U.y;
  let m=mat3x3f(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777); let k=mat3x3f(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
  c=m*c; c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); c=clamp(k*c,vec3f(0),vec3f(1));
  c=select(1.055*pow(c,vec3f(1.0/2.4))-.055,c*12.92,c<vec3f(.0031308));
  let g=fract(sin(dot(floor(v.p.xy)+fract(U.z)*61.0,vec2f(12.9898,78.233)))*43758.5453)-.5; return vec4f(c*U.x+g*.016,1); }`;
const LEN=15.5, CUT=[5.4,10.2];
const hex=h=>[16,8,0].map(s=>(((h>>s)&255)/255)**2.2);
const WORLDS=[
  {key:'cinder',kind:0,ramp:[0x35201b,0x6b3a28,0x9c6040,0xbf9068,0xd9c0a0],scat:[.115,.066,.036],ext:[.10,.115,.15],H:.0065,cover:.10,cloud:[.80,.62,.46],bump:.17,glow:[0,0,0]},
  {key:'verdigris',kind:1,ramp:[0x04161a,0x17402c,0x4c6a2c,0x8f9a45,0xc6d67a],scat:[.045,.105,.070],ext:[.07,.115,.12],H:.0062,cover:.34,cloud:[.80,.90,.76],bump:.13,glow:[.3,2.4,.25]},
  {key:'ashfall',kind:2,ramp:[0x17132f,0x342a5e,0x5a4f92,0x8d8dc6,0xcbbfdc],scat:[.060,.062,.150],ext:[.08,.08,.15],H:.0085,cover:.22,cloud:[.70,.68,.86],bump:.05,glow:[2,2.2,4],ring:1},
  {key:'ochre',kind:3,ramp:[0x47211a,0x8d5328,0xbd8740,0xdcb673,0xf1e0b8],scat:[.110,.082,.045],ext:[.10,.115,.14],H:.0066,cover:.06,cloud:[.90,.82,.66],bump:.13,glow:[0,0,0]},
  {key:'brine',kind:4,ramp:[0x0b2740,0x235a78,0x6b9fb4,0xadc6d2,0xdbe5ea],scat:[.040,.090,.175],ext:[.045,.095,.18],H:.0062,cover:.24,cloud:[.95,.97,1],bump:.10,glow:[0,0,0]},
  {key:'umbra',kind:5,ramp:[0x0b080b,0x261a1b,0x4a3230,0x75524a,0xa8877a],scat:[.090,.040,.028],ext:[.10,.10,.12],H:.0070,cover:.14,cloud:[.30,.25,.25],bump:.17,glow:[7,1.15,.10]},
];
const ease=t=>t*t*(3-2*t), step=(a,b,x)=>ease(clamp((x-a)/(b-a),0,1));
const add=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i]), mul=(a,k)=>a.map(v=>v*k), dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]], norm=a=>mul(a,1/Math.hypot(...a)), lerp=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
const mat=(A,B)=>{const o=Array(16).fill(0);for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)o[c*4+r]+=A[k*4+r]*B[c*4+k];return o;};
const FAR=[0,-900,0];
function shot(t) {
  if (t<CUT[0]) {
    const u=t/CUT[0], go=u**2.2;
    const eye=lerp(lerp([170,-6,205],[-250,62,190],step(0,.62,u)),[-560,150,96],step(.42,1,u));
    const look=lerp([30,4,0],[mix(60,520,go),mix(0,26,go),0],step(.25,1,u));
    return {eye,look,roll:mix(.10,-.03,ease(u)),fov:mix(40,46,u),sun:norm([.80,.15,.46]),
      from:[mix(.012,-.018,u),-(1.047+.022*u),0],to:FAR,spin:.6+.010*t,
      ship:{p:[170*go,16*go,-8*Math.sin(u*3)],yaw:0,pitch:.02+.13*step(.35,1,u),bank:mix(-.26,.05,step(0,.8,u))},
      thrust:mix(.34,1,step(.30,.62,u)),speed:mix(10,30,go),expo:1.0,cap:[0,1-step(.62,.8,u)]};
  }
  if (t<CUT[1]) {
    const u=(t-CUT[0])/(CUT[1]-CUT[0]), a=mix(-.56,.80,u*.75+.25*ease(u)), r=mix(292,400,u);
    const eye=[Math.cos(a)*r,mix(-24,92,ease(u)),Math.sin(a)*r];
    return {eye,look:[mix(26,-26,u),2,0],roll:mix(-.10,.06,u),fov:42,sun:norm([.42,.50,.66]),
      from:mul(norm([-1,-.13,-.10]),mix(3.7,5.4,u)),to:FAR,spin:.75,
      ship:{p:[0,2.4*Math.sin(t*1.1),0],yaw:0,pitch:.012*Math.sin(t*.9),bank:.10*Math.sin(t*.8+.4)},
      thrust:.92,speed:54,expo:1.12,cap:[0,0]};
  }
  const u=(t-CUT[1])/(LEN-CUT[1]), e=ease(u);
  const eye=[mix(-330,-440,u),mix(74,104,u),mix(150,60,u)];
  return {eye,look:lerp([110,14,-10],[300,26,-34],e),roll:mix(.12,-.05,e),fov:mix(40,44,u),sun:norm([-.18,.44,.88]),
    from:FAR,to:mul(norm([1,mix(-.06,-.24,e),-.24]),mix(3.4,1.42,u**1.5)),spin:2.1+.004*t,
    ship:{p:[mix(0,760,u**2.3),mix(0,-34,u**2),mix(0,-120,u**2.2)],yaw:.16*e,pitch:-.03-.10*e,bank:.34*Math.sin(Math.PI*u)},
    thrust:mix(.95,.42,step(.1,.5,u)),speed:mix(46,16,u),expo:1.0,cap:[1,step(.22,.4,u)]};
}
async function make(canvas,from,to) {
  const ctx=canvas.getContext('webgpu'), format=navigator.gpu.getPreferredCanvasFormat(), HDR='rgba16float';
  ctx.configure({device,format,alphaMode:'opaque'});
  const title=document.createElement('div');
  title.style.cssText='position:absolute;left:62px;bottom:34px;transition:opacity .5s;pointer-events:none';
  title.innerHTML='<div class="k"></div><div class="h" style="font-size:84px"></div>';
  canvas.after(title);
  const U=GPUBufferUsage, X=GPUTextureUsage, mod=code=>device.createShaderModule({code});
  const noise=device.createTexture({size:[128,128,128],dimension:'3d',format:HDR,usage:X.STORAGE_BINDING|X.TEXTURE_BINDING});
  { const p=await device.createComputePipelineAsync({layout:'auto',compute:{module:mod(WGSL_NOISE),entryPoint:'main'}}), e=device.createCommandEncoder(), c=e.beginComputePass();
    c.setPipeline(p); c.setBindGroup(0,device.createBindGroup({layout:p.getBindGroupLayout(0),entries:[{binding:0,resource:noise.createView()}]})); c.dispatchWorkgroups(32,32,32); c.end(); Q.submit([e.finish()]); }
  const model=shipModel(), vb=device.createBuffer({size:model.data.byteLength,usage:U.VERTEX|U.COPY_DST}); Q.writeBuffer(vb,0,model.data);
  const dc=document.createElement('canvas'); dc.width=1024; dc.height=220; const d2=dc.getContext('2d');
  await Promise.race([document.fonts.load('600 200px Teko').catch(()=>{}),new Promise(r=>setTimeout(r,1500))]);
  d2.font='600 236px Teko,Impact,sans-serif'; d2.textAlign='center'; d2.textBaseline='middle'; d2.fillText('RIFFSHIFT',512,126,980);
  const decal=device.createTexture({size:[1024,220],format:'rgba8unorm',usage:X.TEXTURE_BINDING|X.COPY_DST|X.RENDER_ATTACHMENT}); Q.copyExternalImageToTexture({source:dc},{texture:decal},[1024,220]);

  const FS=4*4*6+16*4*3+16*3+2*44*4, data=new Float32Array(FS/4), ub=device.createBuffer({size:FS,usage:U.UNIFORM|U.COPY_DST});
  const rep=device.createSampler({magFilter:'linear',minFilter:'linear',addressModeU:'repeat',addressModeV:'repeat',addressModeW:'repeat'}), lin=device.createSampler({magFilter:'linear',minFilter:'linear'});
  const shadow=device.createTexture({size:[2048,2048],format:'depth32float',usage:X.RENDER_ATTACHMENT|X.TEXTURE_BINDING}), VF=GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT;
  const base=[{binding:0,visibility:VF,buffer:{}},{binding:1,visibility:VF,texture:{viewDimension:'3d'}},{binding:2,visibility:VF,sampler:{}}];
  const bgl=device.createBindGroupLayout({entries:base}), bgl2=device.createBindGroupLayout({entries:[...base,{binding:3,visibility:VF,texture:{sampleType:'depth'}},{binding:4,visibility:VF,sampler:{type:'comparison'}},{binding:5,visibility:VF,texture:{}}]});
  const ents=[{binding:0,resource:{buffer:ub}},{binding:1,resource:noise.createView()},{binding:2,resource:rep}];
  const g1=device.createBindGroup({layout:bgl,entries:ents}), g2=device.createBindGroup({layout:bgl2,entries:[...ents,{binding:3,resource:shadow.createView()},{binding:4,resource:device.createSampler({compare:'less',magFilter:'linear',minFilter:'linear'})},{binding:5,resource:decal.createView()}]});
  const L1=device.createPipelineLayout({bindGroupLayouts:[bgl]}), L2=device.createPipelineLayout({bindGroupLayouts:[bgl2]}), mSky=mod(WGSL_SKY), mShip=mod(WGSL_SHIP.replace('LAMPS',model.strips.map(l=>`16.0/(seg(p,${l.map(p=>`vec3f(${p.map(v=>v.toFixed(2))})`)})+7.0)`).join('+'))), mPost=mod(WGSL_POST);
  const vbuf=[{arrayStride:56,attributes:[[0,'float32x3',0],[1,'float32x3',12],[2,'float32x2',24],[3,'float32x3',32],[4,'float32x3',44]].map(([shaderLocation,format,offset])=>({shaderLocation,format,offset}))}];
  const ds=(w,c)=>({format:'depth32float',depthWriteEnabled:w,depthCompare:c}), ms={count:4}, one={srcFactor:'one',dstFactor:'one'}, glow={color:one,alpha:one};
  const pipe=o=>device.createRenderPipelineAsync(o);
  const [pSky,pShip,pShadow,pJet,pDust]=await Promise.all([
    pipe({layout:L1,vertex:{module:mSky,entryPoint:'vs'},fragment:{module:mSky,entryPoint:'fs',targets:[{format:HDR}]},depthStencil:ds(false,'always'),multisample:ms}),
    pipe({layout:L2,vertex:{module:mShip,entryPoint:'vs',buffers:vbuf},fragment:{module:mShip,entryPoint:'fs',targets:[{format:HDR}]},depthStencil:ds(true,'less'),multisample:ms}),
    pipe({layout:L1,vertex:{module:mShip,entryPoint:'vsShadow',buffers:vbuf},depthStencil:{...ds(true,'less'),depthBias:2,depthBiasSlopeScale:2}}),
    pipe({layout:L1,vertex:{module:mShip,entryPoint:'vsJet'},fragment:{module:mShip,entryPoint:'fsJet',targets:[{format:HDR,blend:glow}]},primitive:{cullMode:'back',frontFace:'cw'},depthStencil:ds(false,'less'),multisample:ms}),
    pipe({layout:L1,vertex:{module:mShip,entryPoint:'vsDust'},fragment:{module:mShip,entryPoint:'fsDust',targets:[{format:HDR,blend:glow}]},primitive:{topology:'triangle-strip'},depthStencil:ds(false,'less'),multisample:ms})]);
  const post=(entryPoint,format,blend)=>pipe({layout:'auto',vertex:{module:mPost,entryPoint:'vs'},fragment:{module:mPost,entryPoint,targets:[{format,blend}]}});
  const [pDown,pUp,pEnd]=await Promise.all([post('down',HDR),post('up',HDR,glow),post('final_',format)]);
  const ub2=device.createBuffer({size:16,usage:U.UNIFORM|U.COPY_DST});

  let T={}, quality=1;
  function targets() {
    const box=canvas.parentElement.getBoundingClientRect(), scale=box.width/1280;
    Object.assign(canvas.style,{left:-box.left/scale+'px',top:-box.top/scale+'px',width:innerWidth/scale+'px',height:innerHeight/scale+'px'});
    const cap=Math.min(devicePixelRatio,1.5)*quality, k=Math.min(cap,Math.sqrt(3.7e6/(innerWidth*innerHeight)));
    const w=Math.max(64,Math.round(innerWidth*k)), h=Math.max(64,Math.round(innerHeight*k)); if (T.w===w&&T.h===h) return;
    for (const x of T.all||[]) x.destroy(); canvas.width=w; canvas.height=h; const all=[];
    const tex=(w,h,format,usage,sampleCount=1)=>{const x=device.createTexture({size:[w,h],format,usage,sampleCount});all.push(x);return x.createView();}, RT=X.RENDER_ATTACHMENT, TB=RT|X.TEXTURE_BINDING;
    const hdr=tex(w,h,HDR,TB), mips=[]; for (let i=1;i<=7;i++) mips.push(tex(Math.max(2,w>>i),Math.max(2,h>>i),HDR,TB));
    const bg=(p,a,b)=>device.createBindGroup({layout:p.getBindGroupLayout(0),entries:[{binding:0,resource:a},{binding:1,resource:lin},...(b?[{binding:2,resource:b},{binding:3,resource:{buffer:ub2}}]:[])]});
    T={w,h,all,color:tex(w,h,HDR,RT,4),depth:tex(w,h,'depth32float',RT,4),hdr,mips,down:mips.map((_,i)=>bg(pDown,i?mips[i-1]:hdr)),up:mips.slice(1).map(m=>bg(pUp,m)),end:bg(pEnd,hdr,mips[0])};
  }

  const worlds=[from,to].map(i=>WORLDS.find(w=>w.key===PLANETS[i].key));
  let last=0, slow=0, seen=0;
  function draw(t) {
    const now=performance.now(), dt=now-last; last=now;
    if (dt<200) { slow+=dt; if (++seen===45) { if (slow/45>24&&quality>.5) quality*=.85; seen=slow=0; } }
    targets(); const s=shot(t), asp=T.w/T.h, ty=Math.max(Math.tan(s.fov*Math.PI/360),.52/asp), tx=ty*asp;
    const f=norm(sub(s.look,s.eye)); let r=norm(cross(f,[0,1,0])), up=cross(r,f); { const c=Math.cos(s.roll), q=Math.sin(s.roll); [r,up]=[add(mul(r,c),mul(up,q)),sub(mul(up,c),mul(r,q))]; }
    const n=4, z=9000, view=[r[0],up[0],-f[0],0,r[1],up[1],-f[1],0,r[2],up[2],-f[2],0,-dot(r,s.eye),-dot(up,s.eye),dot(f,s.eye),1];
    const vp=mat([1/tx,0,0,0,0,1/ty,0,0,0,0,z/(n-z),-1,0,0,n*z/(n-z),0],view);
    const {p,yaw,pitch,bank}=s.ship, cy=Math.cos(yaw), sy=Math.sin(yaw), cp=Math.cos(pitch), sp=Math.sin(pitch), nose=[cp*cy,sp,-cp*sy], side0=norm(cross(nose,[0,1,0])), top0=cross(side0,nose);
    const side=add(mul(side0,Math.cos(bank)),mul(top0,-Math.sin(bank))), top=cross(side,nose), ship=[...nose,0,...top,0,...side,0,...p,1];
    const L=s.sun, sr=norm(cross(L,[0,1,0])), su=cross(sr,L), S=215, o=add(p,mul(L,400)), sh=mat([1/S,0,0,0,0,1/S,0,0,0,0,-1/800,0,0,0,0,1],[sr[0],su[0],L[0],0,sr[1],su[1],L[1],0,sr[2],su[2],L[2],0,-dot(sr,o),-dot(su,o),-dot(L,o),1]);
    const sunP=5.2; let k=0; const put=(...v)=>{data.set(v,k);k+=v.length;};
    put(...r,tx,...up,ty,...f,t,...s.eye,2*ty/T.h,...L,sunP,s.thrust,s.speed,travel(t)/1500,s.expo,...vp,...ship,...sh);
    for (let i=0;i<3;i++) put(...(model.jets[i]||[1e6,0,0,1]));
    [s.from,s.to].forEach((c,q)=>{ const w=worlds[q], rgb=w.ramp.map(hex); put(...c,s.spin+q);
      for (const c of rgb) put(...c,1); put(...w.scat,w.H,...w.ext,w.cover,...w.cloud,w.bump,...w.glow,w.kind,...lerp(rgb[2],rgb[3],.4),w.ring||0); });
    Q.writeBuffer(ub,0,data);
    const cutFade=Math.min(...CUT.map(c=>step(0,.16,Math.abs(t-c)))), fade=step(0,.7,t)*(1-step(LEN-.9,LEN-.05,t))*(.15+.85*cutFade);
    Q.writeBuffer(ub2,0,new Float32Array([fade,s.expo,(t*24|0)*.137,0]));
    const e=device.createCommandEncoder(); let c=e.beginRenderPass({colorAttachments:[],depthStencilAttachment:{view:shadow.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'}});
    c.setPipeline(pShadow); c.setBindGroup(0,g1); c.setVertexBuffer(0,vb); c.draw(model.count); c.end();
    c=e.beginRenderPass({colorAttachments:[{view:T.color,resolveTarget:T.hdr,loadOp:'clear',storeOp:'discard',clearValue:[0,0,0,1]}],depthStencilAttachment:{view:T.depth,depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'discard'}});
    c.setBindGroup(0,g1); c.setPipeline(pSky); c.draw(3); c.setPipeline(pShip); c.setBindGroup(0,g2); c.setVertexBuffer(0,vb); c.draw(model.count);
    c.setBindGroup(0,g1); c.setPipeline(pJet); c.draw(36,model.jets.length); c.setPipeline(pDust); c.draw(4,420); c.end();
    const quad=(view,p,g,loadOp='clear')=>{const c=e.beginRenderPass({colorAttachments:[{view,loadOp,storeOp:'store'}]});c.setPipeline(p);c.setBindGroup(0,g);c.draw(3);c.end();};
    T.mips.forEach((m,i)=>quad(m,pDown,T.down[i])); for (let i=T.up.length-1;i>=0;i--) quad(T.mips[i],pUp,T.up[i],'load');
    quad(ctx.getCurrentTexture().createView(),pEnd,T.end); Q.submit([e.finish()]);
    const [q,a]=s.cap; title.style.opacity=a>.5?1:0;
    if (a>0) { title.children[0].textContent=q?'ARRIVAL':'DEPARTURE'; title.children[1].textContent=PLANETS[q?to:from].name; }
  }
  const path=[0]; for (let i=1;i<=1550;i++) path.push(path[i-1]+shot(Math.min(LEN,i/100)).speed*.26); const travel=t=>path[clamp(Math.round(t*100),0,1550)];
  draw.close=()=>{
    ctx.unconfigure();
    for (const x of [vb,ub,ub2,noise,decal,shadow,...T.all||[]]) x.destroy();
  };
  return draw;
}
return {seconds:LEN,make};
})();
