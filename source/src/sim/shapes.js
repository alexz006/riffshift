// Ordered corners, closed implicitly. Coordinates are proportions, not metres.
// Three open layouts, two mixed and a technical finale in each stage pool.
const SHAPE_ROWS = [
  [ // Open rings
    '0,0 12,0 12,8 0,8',
    '0,0 8,0 8,3 13,3 13,9 0,9',
    '0,3 3,0 12,0 12,5 9,8 0,8',
    '0,0 13,0 13,6 9,6 9,9 4,9 4,6 0,6',
    '0,0 13,0 13,7 6,7 6,9 0,9',
    '0,2 5,2 5,0 13,0 13,6 10,6 10,9 0,9',
  ],
  [ // Steps. On the two half-turns the first span is the diameter.
    '0,0 12,0 12,4 8,4 8,9 0,9',
    '0,0 14,0 14,8 3,8 0,5',
    '0,0 0,3 10,3 10,8 15,8 15,0',
    '0,0 14,0 14,8 9,8 9,6 5,6 5,8 0,8',
    '0,0 9,0 9,2 14,2 14,8 5,8 5,6 0,6',
    '0,0 0,3 9,3 9,6 4,6 4,10 15,10 15,0',
  ],
  [ // Crossovers
    '0,0 7,0 7,9 14,9 14,4 0,4',
    '0,0 11,0 11,10 15,10 15,3 0,3',
    '0,0 4,0 4,10 15,10 15,6 0,6',
    '0,0 8,0 8,9 12,9 15,6 15,3 0,3',
    '0,3 3,0 7,0 7,10 12,10 15,7 15,5 0,5',
    '0,0 9,0 9,10 15,10 15,6 12,6 12,3 0,3',
  ],
  [ // Island circuits
    '0,0 15,0 15,8 10,8 10,5 0,5',
    '0,0 11,0 15,4 15,9 0,9 0,6 4,6 4,3 0,3',
    '0,0 15,0 15,8 0,8 0,5 5,5 5,3 0,3',
    '-4,0 6,0 6,10 15,10 15,5 0,5 0,3 -4,3',
    '0,0 15,0 15,4 11,4 11,9 4,9 4,6 0,6',
    '0,0 9,0 9,11 15,11 15,4 3,4 3,7 -4,7 -4,3 0,3',
  ],
  [ // Elevated loops
    '0,0 10,0 10,9 16,9 16,5 0,5',
    '0,0 16,0 16,11 5,11 5,4 10,4 10,7 0,7',
    ['0,0 6,0 6,10 13,10 13,-5 18,-5 18,5 0,5', [0,0]],
    ['0,0 6,0 6,13 -5,13 -5,9 12,9 12,5 0,5', [1,0]],
    '0,0 6,0 6,10 16,10 16,3 11,3 11,7 0,7',
    '0,0 5,0 5,11 11,11 11,4 16,4 16,8 0,8',
  ],
  [ // Flyovers
    '0,0 12,0 12,11 5,11 5,4 18,4 18,8 0,8',
    '0,0 6,0 6,10 12,10 12,5 18,5 18,14 9,14 9,3 0,3',
    '0,0 7,0 7,12 0,12 0,8 16,8 16,-4 11,-4 11,4 0,4',
    '0,0 13,0 13,8 5,8 5,4 18,4 18,12 9,12 9,6 0,6',
    '0,0 6,0 6,11 14,11 14,4 18,4 18,8 0,8',
    '0,0 6,0 6,12 0,12 0,8 18,8 18,3 12,3 12,5 0,5',
  ],
].map(row => row.map(entry => Array.isArray(entry) ? shapePlan(...entry) : shapePlan(entry)));

function shapePlan(text, launch = null) {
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
  for (const e of edges) {
    if (e.dx && e.dy) continue; // short diagonal bevels
    const d = e.dx ? 0 : 1;
    const cuts = e.cuts.map(t => axes[d].indexOf(round(d ? e.y+t*e.dy : e.x+t*e.dx))).sort((a,b) => a-b);
    for (let i=1; i<cuts.length; i++) {
      const lo = cuts[i-1], hi = cuts[i];
      spans.push({d,lo,hi, junctions: +(i>1) + +(i<cuts.length-1)});
      for (let k=lo; k<hi; k++) cost[d][k]++;
    }
  }
  return {axes, corners, cost, spans, nx, launch, diagonal:edges.some(e => e.dx && e.dy)};
}

const shapeIndex = seed => (Math.imul(seed, 0x9e3779b1) >>> 13) % 6;

// Keep the same outline on short laps. After the first attempts trade
// some corner radius for landing space and leave the straights intact.
function shapeStyle(stage, index) {
  const fast = index < 3, crossover = stage === 2;
  const coaster = stage === 1 ? [0,0,1,0,0,-1][index] : 0;
  const waves = stage === 1 ? [0,1,0,0,-1,0][index] : 0;
  const classicBends = stage === 1 && !coaster;
  const triple = stage === 5 && index === 3;
  return {
    coaster, waves, classicBends,
    attempts: triple ? 32 : [10,24,10,16,10,18][stage],
    radius: 26 + 2*stage + (fast ? 8 : index < 5 ? 3 : 0),
    compactRadius: triple ? 25 : [26,27,28,31,30,31][stage],
    wind: crossover ? +(index === 1 || index === 2) : fast ? .30 : .12,
    offsets: crossover ? index : 0,
    sweep: stage === 1 ? !!coaster : index === 3 || index === 5 || (crossover && index === 4),
  };
}

const COASTER_RADIUS = 44;

function shapeGrid(plan, radius, target, run, random, coaster = 0) {
  const {axes, corners, cost, spans, nx} = plan;
  const minStep = ceil(radius / .46) + 2;
  const steps = cost.map(row => row.map(() => minStep));
  for (const {d,lo,hi,junctions} of spans) {
    if (junctions && hi === lo+1) steps[d][lo] = max(steps[d][lo], junctions === 2 ? 80 : 65);
  }
  const weights = steps.map((row,d) => row.map((_,k) =>
    (axes[d][k+1]-axes[d][k]) * (.65 + .7*random())));
  // Keep the diameter independent of lap length. Stretch the tangents instead.
  if (coaster) {
    steps[1][0] = 2 * COASTER_RADIUS;
    weights[1][0] = 0;
  }
  // Arcs shorten the polygon. Stay just below target before resampling
  // so that no curve shrinks below the minimum radius.
  const perimeter = target + (plan.diagonal ? .18 : .39) * radius * corners.length;
  const length = (intervals = steps) => {
    let l = 0, a = corners[corners.length-1];
    for (const b of corners) {
      const dist = [0,0];
      for (let d=0; d<2; d++) for (let k=min(a[d],b[d]); k<max(a[d],b[d]); k++) dist[d] += intervals[d][k];
      l += hypot(dist[0],dist[1]); a = b;
    }
    return l;
  };
  if (length() > perimeter) return null;
  // A clover can have four arms sharing an outer coordinate. Pull out
  // just one hairpin for a long jump rather than stretching every arm.
  let arm, extension = 0;
  // On offset loops, stretch an outer straight instead of the central return.
  if (run && plan.launch) {
    const [axis, interval] = plan.launch;
    steps[axis][interval] = max(steps[axis][interval], run + 38);
  } else if (run && nx >= 2 && random() < (run >= 300 ? .27 : .48)) {
    const arms = [];
    corners.forEach((a,i) => {
      const j = (i+1)%corners.length, b = corners[j];
      for (let d=0; d<2; d++) {
        if (a[d] !== b[d]) continue;
        if (!a[d] || a[d] === steps[d].length)
          arms.push({i,j,d,sign:a[d] ? 1 : -1});
      }
    });
    if (arms.length) {
      arm = arms[floor(random()*arms.length)];
      extension = run + 36 - minStep;
    }
  }
  if (run && !arm && !plan.launch) {
    let best = Infinity, chosen;
    for (const {d,lo,hi,junctions} of spans) {
      if (coaster && d === 1) continue; // launch on a tangent, never widen the return
      let need = run + 38 * junctions, at = lo;
      for (let k=lo; k<hi; k++) {
        need -= steps[d][k];
        if (cost[d][k] < cost[d][at]) at = k;
      }
      const price = max(0,need) * cost[d][at] * (.75+.5*random());
      if (price < best) { best = price; chosen = {d,at,need}; }
    }
    steps[chosen.d][chosen.at] += max(0,chosen.need);
  }
  const left = perimeter - length() - 2*extension;
  if (left < 0) return null;
  // A long launch can flatten an entire knot. Spend spare metres on the
  // shorter axis first, favouring the least expensive parallel runs.
  if (nx && run >= 300) {
    const size = steps.map((row,d) => row.reduce((a,b) => a+b) + (arm?.d === d ? extension : 0));
    const d = size[0] < size[1] ? 0 : 1;
    const ratio = size[1-d] / size[d];
    if (ratio > 1.25) {
      const row = weights[d], cheap = min(...cost[d]);
      for (let k=0;k<row.length;k++) row[k] *= (cost[d][k] === cheap ? 3 : 1) * ratio * ratio;
    }
  }
  const total = length(weights);
  const coords = steps.map((row,d) => {
    const v = [0];
    row.forEach((s,k) => v.push(v[k] + s + weights[d][k] * left / total));
    return v.map(t => t-v[row.length]/2);
  });
  const angle = random()*TAU, c = cos(angle), s = sin(angle), mirror = random()<.5 ? -1 : 1;
  const first = floor(random()*corners.length), dir = random()<.5 ? -1 : 1;
  const vx = [], vy = [];
  for (let i=0; i<corners.length; i++) {
    const j = (first + dir*i + corners.length) % corners.length;
    const [a,b] = corners[j];
    const shift = arm && (j === arm.i || j === arm.j) ? arm.sign * extension : 0;
    const x = (coords[0][a] + (arm?.d === 0 ? shift : 0))*mirror;
    const y = coords[1][b] + (arm?.d === 1 ? shift : 0);
    vx.push(x*c-y*s); vy.push(y*c+x*s);
  }
  return {vx,vy,nx};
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
