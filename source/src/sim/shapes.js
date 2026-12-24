// Four plans per group: perimeter, pocket, offset, special. Features by priority: j ramp, b broken bridge, g gap, d paired gaps, i island, h table.
// A signed 1-based edge marks the diameter of a rising (+) or falling (-) return.
const COASTER_RADIUS = 44;
const SHAPE_ROWS = [
  [ // KhemVII
    ['0,0 108,0 145,37 145,89 0,89', 'j'], // 1A1
    ['0,0 51,0 51,46 156,46 156,96 0,96', 'j'], // 1B1
    ['0,0 87,0 121,34 158,34 158,94 76,94 42,60 0,60', 'j'], // 1C1
    ['0,0 156,0 156,48 116,48 116,94 40,94 40,48 0,48', 'j'], // 1D1
    ['0,29 29,0 148,0 190,42 190,66 167,89 23,89 0,66', 'jj'], // 1A2
    ['0,0 165,0 165,94 106,94 106,51 57,51 0,94', 'j'], // 1B2
    ['0,0 60,0 111,51 167,51 167,108 55,108 0,53', 'j'], // 1C2
    ['0,38 43,38 77,4 120,4 120,38 161,38 161,99 0,99', 'j'], // 1D2
    ['0,0 152,0 152,40 81,111 35,111 0,76', 'j'], // 1A3
    ['0,0 50,0 50,38 118,38 118,0 167,0 167,97 0,97', 'jj'], // 1B3
    ['0,0 103,0 103,38 164,38 164,112 45,112 0,67', 'jj'], // 1C3
    ['0,0 182,0 182,35 140,35 140,99 69,99 39,69 39,42 0,42', 'jj'], // 1D3
  ],
  [ // Drakonix
    ['0,32 72,32 72,0 171,0 171,104 0,104', 'h'], // 2A1
    ['0,0 155,0 155,109 107,109 74,77 74,44 0,44', 'h', 7], // 2B1
    ['0,0 92,0 92,34 162,34 162,105 106,105 106,76 51,76 51,45 0,45', 'j'], // 2C1
    ['0,0 163,0 163,39 61,39 61,77 108,77 108,115 0,115', 'h', -2], // 2D1
    ['0,0 187,0 187,51 121,51 79,93 55,93 0,38', 'h'], // 2A2
    ['0,0 168,0 168,44 66,44 66,86 0,126', 'h', 2], // 2B2
    ['0,0 77,0 77,37 166,37 166,108 122,108 79,65 0,65', 'jh'], // 2C2
    ['0,0 185,0 185,104 136,104 136,43 92,43 92,94 0,94 0,62 46,62 46,31 0,31', 'h', -3], // 2D2
    ['0,0 113,0 158,45 158,104 70,104 70,70 0,70', 'hj'], // 2A3
    ['0,64 67,64 67,0 168,0 168,64 127,107 0,107', 'hj', 7], // 2B3
    ['0,0 166,0 166,50 121,50 121,108 47,108 47,79 0,79', 'h'], // 2C3
    ['0,0 170,0 170,42 89,42 89,78 124,113 124,146 42,146 0,104', 'h', -2], // 2D3
  ],
  [ // Fogmire
    ['0,32 85,32 85,0 172,0 172,73 85,73 85,105 0,105', 'bj'], // 3A1
    ['0,0 159,0 159,108 104,108 104,69 49,69 49,35 0,35', 'bj'], // 3B1
    ['0,0 94,0 94,108 136,108 170,74 170,45 0,45', 'gj'], // 3C1
    ['0,0 156,0 156,106 51,106 51,38 105,38 105,73 0,73', 'jj'], // 3D1
    ['0,65 47,65 47,31 97,31 97,0 172,0 172,115 0,115', 'bj'], // 3A2
    ['0,0 64,0 64,70 109,70 109,31 172,31 172,113 0,113', 'bj'], // 3B2
    ['0,0 60,0 60,125 178,125 178,76 129,76 129,41 0,41', 'gj'], // 3C2
    ['0,0 109,0 109,120 56,120 56,40 169,40 169,84 0,84', 'jj'], // 3D2
    ['0,0 125,0 125,35 180,35 180,78 136,78 103,111 0,111', 'bj'], // 3A3
    ['0,0 60,0 60,39 113,39 113,0 175,0 175,122 113,122 113,84 60,84 60,122 0,122', 'jb'], // 3B3
    ['0,0 128,0 128,114 180,114 180,56 59,56 0,78', 'jb'], // 3C3
    ['44,0 160,0 160,47 0,47 0,99 104,99 104,-38 44,-38', 'jb'], // 3D3
  ],
  [ // NeoMojara
    ['0,64 45,64 45,32 85,32 85,0 178,0 178,132 45,132 45,97 0,97', 'igj'], // 4A1
    ['0,0 115,0 115,36 166,36 166,111 0,111 0,74 65,74 65,38 0,38', 'gi'], // 4B1
    ['0,0 92,0 92,108 166,108 166,33 47,33 47,78 0,78', 'ig'], // 4C1
    ['0,0 106,0 106,112 56,112 56,73 166,73 166,39 0,39', 'ij'], // 4D1
    ['0,0 129,0 129,35 178,35 178,113 92,113 92,79 43,79 43,44 0,44', 'igj'], // 4A2
    ['0,0 184,0 184,117 135,117 135,42 94,42 94,82 44,82 0,38', 'gi'], // 4B2
    ['0,0 62,0 62,116 172,116 172,36 125,36 125,72 0,72', 'gi'], // 4C2
    ['0,0 107,0 107,117 46,117 46,53 170,53 170,92 212,92 212,157 0,157', 'igj'], // 4D2
    ['0,38 55,38 55,0 143,0 143,38 191,38 191,116 62,116 62,79 0,79', 'gi'], // 4A3
    ['0,0 173,0 173,45 58,45 58,86 134,86 134,127 0,127', 'igj'], // 4B3
    ['0,0 119,0 119,123 186,123 186,75 43,75 0,32', 'ig'], // 4C3
    ['0,0 80,0 80,102 180,102 180,66 130,66 130,0 170,0 170,32 0,32', 'ig'], // 4D3
  ],
  [ // NHX
    ['0,0 159,0 159,61 114,106 0,106 0,69 52,69 52,34 0,34', 'gj'], // 5A1
    ['0,0 51,0 51,69 112,69 112,0 173,0 173,109 0,109', 'g'], // 5B1
    ['0,0 66,0 66,112 122,112 122,34 177,34 177,74 0,74', 'gj'], // 5C1
    ['0,0 122,0 122,106 0,106 0,45 62,45 62,75 166,75 166,30 0,30', 'g'], // 5D1
    ['0,0 16,0 16,4 21,4 21,13 6,13 6,9 0,9', 'gj'], // 5A2
    ['0,0 21,0 21,5 12,5 8,9 8,14 17,14 17,19 5,19 0,14', 'gj'], // 5B2
    ['0,0 9,0 9,13 21,13 21,5 5,5 5,9 0,9', 'gj'], // 5C2
    ['0,0 8,0 8,14 19,14 19,9 4,9 4,5 23,5 23,18 0,18', 'gj'], // 5D2
    ['0,4 5,4 5,0 14,0 14,4 21,4 21,13 0,13', 'gh'], // 5A3
    ['0,0 5,0 5,9 9,9 9,0 22,0 22,15 17,15 17,6 13,6 13,15 0,15', 'jh'], // 5B3
    ['0,0 15,0 15,9 20,9 20,4 6,4 6,14 11,14 11,9 0,9', 'gj'], // 5C3
    ['0,0 14,0 14,15 4,15 4,5 20,5 20,10 9,10 9,19 0,19', 'j'], // 5D3
  ],
  [ // Infernox
    ['0,0 172,0 172,71 51,71 51,111 111,111 111,34 0,34', 'dj'], // 6A1
    ['0,0 173,0 173,102 105,102 105,37 0,37 0,78 57,78 57,-37 0,-37', 'gj'], // 6B1
    ['0,0 49,0 49,75 220,75 220,120 172,120 172,40 0,40', 'gj'], // 6C1
    ['0,0 127,0 127,84 45,84 45,47 178,47 178,127 85,127 85,25 0,25', 'd'], // 6D1
    ['0,0 17,0 17,4 22,4 22,14 7,14 7,4 12,4 12,9 0,9', 'dj'], // 6A2
    ['0,0 23,0 23,4 9,4 9,16 17,16 17,8 5,8 5,12 0,12', 'd'], // 6B2
    ['0,0 15,0 15,13 5,13 5,4 25,4 25,17 10,17 10,9 0,9', 'gj'], // 6C2
    ['0,0 16,0 16,14 4,14 4,5 24,5 24,10 9,10 9,18 0,18', 'dj'], // 6D2
    ['0,0 24,0 24,8 17,8 17,13 5,13 5,4 10,4 10,17 0,17', 'dj'], // 6A3
    ['0,0 6,0 6,10 18,10 18,5 12,5 12,15 23,15 23,0 28,0 28,20 0,20', 'gj'], // 6B3
    ['0,0 7,0 7,10 16,10 16,4 22,4 22,15 11,15 11,5 0,5', 'gj'], // 6C3
    ['0,5 9,5 9,14 25,14 25,9 4,9 4,0 20,0 20,5 14,5 14,18 0,18', 'gj'], // 6D3
  ],
].map((row, stage) => row.map((entry, index) => shapePlan(stage, index, ...entry)));

// Fold one inner step into its neighbouring straight on a route too short for a grid.
// Keep the number of crossings and the feature order.
const SHORT_SPECIALS = [
  null, null,
  [3, '0,0 111,0 111,90 184,90 184,42 48,42 0,90'],
  [7, '0,0 120,0 120,103 187,103 187,35 26,35 0,61'],
  [3, '0,0 122,0 122,106 0,106 0,75 166,75 166,30 0,30'],
  [7, '0,0 16,0 16,14 9,14 9,5 24,5 24,10 0,10'],
].map((entry,stage) => {
  if (!entry) return null;
  const [index,points] = entry;
  return {index,plan:shapePlan(stage,index,points,SHAPE_ROWS[stage][index].features)};
});

const shapeIndex = seed => (Math.imul(seed, 0x9e3779b1) >>> 13) % 12;

function shapePlan(stage, index, text, features, turn = 0) {
  const radius = [26,27,28,31,30,31][stage], family = index % 4;
  const hair = abs(turn)-1, coaster = sign(turn);
  const waves = stage === 1 && family === 0 ? (index === 4 ? -1 : 1) : 0;
  const bends = stage === 1 && family === 2;
  const points = text.split(' ').map(pair => pair.split(',').map(Number));
  const axes = [0, 1].map(d => [...new Set(points.map(p => p[d]))].sort((a,b) => a-b));
  const corners = points.map(p => p.map((x,d) => axes[d].indexOf(x)));
  const edges = points.map(([x,y], i) => {
    const [u,v] = points[(i+1) % points.length];
    return {x, y, dx:u-x, dy:v-y, cuts:[0,1]};
  });
  let nx = 0;
  for (const a of edges) for (const b of edges) {
    if (a === b) break;
    const det = a.dx*b.dy - a.dy*b.dx;
    if (!det) continue;
    const x = b.x-a.x, y = b.y-a.y;
    const t = (x*b.dy-y*b.dx)/det, u = (x*a.dy-y*a.dx)/det;
    if (t > 0 && t < 1 && u > 0 && u < 1) {
      nx++; a.cuts.push(t); b.cuts.push(u);
    }
  }
  // An interval can lengthen several parallel roads. Count each of them
  // when budgeting the run-up and landing between consecutive junctions.
  const spans = [], cost = axes.map(a => a.slice(1).map(() => 0));
  for (const [edge,e] of edges.entries()) {
    if (e.dx && e.dy) continue; // short diagonal bevels
    const d = e.dx ? 0 : 1;
    const cuts = e.cuts.map(t => axes[d].indexOf(round(d ? e.y+t*e.dy : e.x+t*e.dx))).sort((a,b) => a-b);
    for (let i=1; i<cuts.length; i++) {
      const lo = cuts[i-1], hi = cuts[i];
      const cutsLeft = i>1, cutsRight = i<cuts.length-1;
      spans.push({edge,d,lo,hi,cutsLeft,cutsRight});
      for (let k=lo; k<hi; k++) cost[d][k]++;
    }
  }
  // Minimum separation includes both walls. At a junction reserve seven
  // straight tiles on either side before a fillet can begin.
  const minimum = cost.map(row => row.map(() => 40));
  const sweep = spans.find(s => s.edge === hair);
  const n = corners.length;
  for (const s of spans) {
    const {edge,d,lo,hi,cutsLeft,cutsRight} = s;
    if (hi-lo !== 1) continue;
    const tangent = hair >= 0 && ((edge+1)%n === hair || (hair+1)%n === edge);
    minimum[d][lo] = edge === hair ? COASTER_RADIUS*2 :
      max(minimum[d][lo], cutsLeft && cutsRight ? 80 :
          cutsLeft || cutsRight ? radius+32 : tangent ? 98 : ceil(radius/.46)+2);
  }
  const jumps = [...features].filter(k => k !== 'h' && k !== 'i').map(k => ({j:0,b:4,g:3,d:3})[k]);
  return {axes,corners,cost,spans,nx,radius,minimum,hair,sweep,coaster,waves,bends,features,
    jumps, pair:features.includes('d'), table:features.includes('h'), islandFirst:features[0] === 'i'};
}

// Budget the arc length as well as the straights. Only spend extra metres
// on a launch if it fits without shortening a return or moving a junction.
function shapeGrid(plan, stage, target, run, random, tight) {
  const {axes,corners,cost,spans,nx,radius,minimum,sweep,hair} = plan;
  const n = corners.length, steps = minimum.map(row => row.slice());
  const weights = steps.map((row,d) => row.map((_,k) =>
    sweep && sweep.d === d && sweep.lo === k ? 0 :
    (axes[d][k+1]-axes[d][k]) * (.82 + .36*random())));
  if (run) {
    let pick, best = Infinity;
    for (const {d,lo,hi,cutsLeft,cutsRight} of spans) {
      // The short return is fixed. Spend the run budget along a tangent.
      if (sweep && d === sweep.d) continue;
      let need = run + (cutsLeft ? 56 : radius+9) + (cutsRight ? 56 : radius+9), at = lo;
      for (let k=lo; k<hi; k++) {
        need -= steps[d][k];
        if (cost[d][k] < cost[d][at]) at = k;
      }
      const price = max(0,need)*cost[d][at]*(.83+.34*random());
      if (price < best) { best = price; pick = {d,at,need}; }
    }
    if (pick) steps[pick.d][pick.at] += max(0,pick.need);
  }
  const nominal = [40,47,45,46,52,54][stage];
  const wanted = corners.map(() => tight ? radius : nominal*(.85+.30*random()));
  const pos = axes.map(a => a.map(() => 0)), radii = [], limit = [];
  const at = (i,d) => pos[d][corners[i][d]];
  function measure(scale) {
    for (let d=0; d<2; d++) for (let k=0; k<steps[d].length; k++)
      pos[d][k+1] = pos[d][k]+max(steps[d][k],weights[d][k]*scale);
    // Each end of a crossing road may use only its own part of the straight.
    for (let i=0;i<n;i++) limit[i] = Infinity;
    for (const {edge,d,lo,hi,cutsLeft,cutsRight} of spans) {
      if (cutsLeft === cutsRight) continue;
      const j = (edge+1)%n;
      const corner = (corners[edge][d] < corners[j][d]) === cutsLeft ? j : edge;
      limit[corner] = min(limit[corner],pos[d][hi]-pos[d][lo]-30);
    }
    let length = 0;
    for (let i=0; i<n; i++) {
      const prev = (i+n-1)%n, next = (i+1)%n;
      const ax = at(i,0)-at(prev,0), ay = at(i,1)-at(prev,1);
      const bx = at(next,0)-at(i,0), by = at(next,1)-at(i,1);
      const phi = atan2(abs(ax*by-ay*bx),ax*bx+ay*by), m = tan(phi/2);
      const a = hypot(ax,ay), b = hypot(bx,by);
      const r = hair >= 0 && (i === hair || i === (hair+1)%n)
        ? COASTER_RADIUS : min(wanted[i],min(.46*min(a,b),limit[i])/m);
      radii[i] = r;
      length += b+r*(phi-2*m);
    }
    return length;
  }
  let lo=0, hi=target/max(...weights[0]);
  if (measure(0) > target) return null;
  for (let j=0; j<14; j++) {
    const mid = (lo+hi)*.5;
    if (measure(mid) < target) lo=mid; else hi=mid;
  }
  measure(lo);
  if (radii.some(r => r < radius)) return null;
  const angle = random()*TAU, c = cos(angle), s = sin(angle), mirror = random()<.5 ? -1 : 1;
  const first = floor(random()*n), dir = random()<.5 ? -1 : 1;
  const vx = [], vy = [], rc = [];
  for (let i=0; i<n; i++) {
    const j = (first+dir*i+n)%n;
    const x = (at(j,0)-pos[0].at(-1)/2)*mirror, y = at(j,1)-pos[1].at(-1)/2;
    vx.push(x*c-y*s); vy.push(y*c+x*s); rc.push(radii[j]);
  }
  return {vx,vy,nx,rc};
}

// Measure the finished centreline in its smallest enclosing rectangle.
// A long diagonal chain of loops can otherwise look square.
function shapeAspect(t) {
  let best = Infinity, aspect = 1;
  for (let a=0; a<90; a++) {
    const c = cos(a*D2R), s = sin(a*D2R);
    let x0=Infinity, x1=-Infinity, y0=Infinity, y1=-Infinity;
    for (let i=0; i<t.n; i++) {
      const x = t.px[i]*c - t.py[i]*s, y = t.px[i]*s + t.py[i]*c;
      x0 = min(x0,x); x1 = max(x1,x); y0 = min(y0,y); y1 = max(y1,y);
    }
    const w=x1-x0, h=y1-y0;
    if (w*h < best) { best=w*h; aspect=max(w/h,h/w); }
  }
  return aspect;
}
