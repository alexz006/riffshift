// Shaders. In WGSL strings: no quotes in line comments.
// Per-frame uniforms and the sun shadow map.
const FRAME_WGSL = /*wgsl*/`
struct Frame {
  vp: mat4x4f, ivp: mat4x4f, sunVP: mat4x4f,
  eye: vec4f,     /* camera, w: seconds */
  sun: vec4f,     /* sun direction, w: 1 with shadow map */
  sunCol: vec4f,  /* sun light, w: shadow texel */
  fog: vec4f,     /* haze density per m, exposure, glow, start lights (0..5 red, 6 green) */
  trk: vec4f,     /* lap length, pad count, tracked car count, road half width */
  jmp: array<vec4f, 2>, /* four jumps: rise start and lip, m from start */
  hor: vec4f, zen: vec4f, /* sky at horizon and zenith */
  soil: vec4f,    /* land tint; w: NeoMojara basin */
  pano: vec4f,    /* panorama: horizon v (0 none), left edge turns, half height tan, 1 if two halves */
  pfog: vec4f,    /* abyss mist top colour, depth of its top under the road */
  pdeep: vec4f,   /* deep mist colour, max density per m */
  sty: vec4f,     /* x road style; y height where things under the road start to fade, z fade span m (0 off); w 1 at night */
  pads: array<vec4f, 8>,
  detail: vec4f,  /* x: detail distance, y: second NeoMojara sky, z: print map scale, w: 1 with the sandstone photo */
  tread: array<vec4f, 24>, /* per tracked car: belt centre and half length, forward and belt offset, up and belt half width */
  drifts: array<vec4f, 3>, /* centre and remaining scale */
};
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var shT: texture_depth_2d;
@group(0) @binding(2) var shS: sampler_comparison;
@group(0) @binding(3) var paT: texture_2d<f32>;
@group(0) @binding(4) var paS: sampler;
@group(0) @binding(5) var paT2: texture_2d<f32>;
@group(0) @binding(6) var paC: sampler;
@group(0) @binding(7) var prints: texture_2d<f32>;
@group(0) @binding(8) var rockT: texture_2d_array<f32>;
@group(0) @binding(9) var rockS: sampler;
fn printUV(p: vec2f) -> vec2f {
  // Bias the map into view and snap to whole texels so old prints stay still.
  let ahead = vec2f(F.vp[0].w,F.vp[1].w);
  let k = F.detail.z;
  let centre = round((F.eye.xy + 16.*k*ahead)*16.)/16.;
  return (p - centre) / (64.*k) + .5;
}
fn imprint(p: vec3f) -> f32 {
  let uv = printUV(p.xy);
  let edge = max(abs(uv.x-.5),abs(uv.y-.5));
  if (edge >= .5) { return 0.; }
  // Premultiplied height keeps the prints off a bridge above the contact.
  let m = textureSampleLevel(prints,paC,uv,0.);
  let dz = abs(p.z - m.g / max(.001,m.a));
  return m.r * (1.-smoothstep(.42,.85,dz)) * (1.-smoothstep(.2,.495,edge));
}
const PI = 3.14159265;
/* road arrows and their signs: forward, back */
const AHEAD = vec3f(.004, .25, .035); const BACK = vec3f(1.1, .035, .02);
/* share of a pixel past an edge, less one half. z: distance, u, v: its change per pixel */
fn edgeSide(z: f32, u: f32, v: f32) -> f32 {
  let a = max(max(u, v), .00001); let b = max(min(u, v), .0001 * a);
  let q = max((a + b) * .5 - abs(z), 0.); let r = min(q, b);
  return sign(z) * (.5 - r * (q - .5 * r) / (a * b));
}
/* share of the pixel covered by a line of half width w at distance d along g */
fn lineCover(d: f32, w: f32, g: vec2f, dx: vec2f, dy: vec2f) -> f32 {
  let u = abs(dot(g, dx)); let v = abs(dot(g, dy));
  return saturate(edgeSide(w + d, u, v) + edgeSide(w - d, u, v));
}
fn h21(p: vec2f) -> f32 { var q = fract(vec3f(p.x, p.y, p.x) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn vnoise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2f(1., 0.)), u.x), mix(h21(i + vec2f(0., 1.)), h21(i + vec2f(1., 1.)), u.x), u.y);
}
fn fbm(p: vec2f) -> f32 { var s = 0.; var a = .5; var q = p; for (var i = 0; i < 4; i++) { s += a * vnoise(q); q = q * 2.03 + vec2f(17.1, 9.2); a *= .5; } return s; }
/* sky gradient with sun glow */
fn skyBase(d: vec3f) -> vec3f {
  let h = max(d.z, 0.);
  let zen = F.zen.rgb; let hor = F.hor.rgb;
  var c = mix(hor, zen, pow(h, .42));
  let s = max(dot(d, F.sun.xyz), 0.);
  c += F.sunCol.rgb * (pow(s, 6.) * .05 + pow(s, 40.) * .12);
  return c;
}
/* ice tint */
fn iceTone(c: vec3f) -> vec3f { return mix(vec3f(dot(c, vec3f(.3, .59, .11))), c, .5) * vec3f(1.12, 1.11, 1.06); }
/* 3D noise */
fn n3(p: vec3f) -> f32 { let i = floor(p.z); let f = fract(p.z); return mix(vnoise(p.xy + i * 37.3), vnoise(p.xy + (i + 1.) * 37.3), f * f * (3. - 2. * f)); }
/* Abyss mist along a view ray to far m. rgb: in-scatter, a: transmittance. */
fn mist(d: vec3f, far: f32, soft: f32) -> vec4f {
  let z0 = -F.pfog.w;
  if (F.eye.z > z0 && d.z >= 0.) { return vec4f(0., 0., 0., 1.); }
  var acc = vec3f(0.); var T = 1.; var t = 0.; var dt = 20.;
  for (var i = 0; i < 10; i++) {
    let st = min(dt, far - t); if (st <= 0.) { break; }
    let p = F.eye.xyz + d * (t + st * .5); let h = z0 - p.z;
    if (h > 0.) {
      var rho = F.pdeep.w * smoothstep(0., 380., h);
      if (soft > 0.) { rho *= .8 + .4 * n3(p * vec3f(.003, .003, .007) + vec3f(F.eye.w * .006, 0., F.eye.w * .002)); }
      let a = 1. - exp(-rho * st);
      acc += T * a * mix(F.pfog.rgb, F.pdeep.rgb, smoothstep(40., 520., h)); T *= 1. - a;
    }
    t += st; dt *= 1.45;
  }
  return vec4f(acc, T);
}
/* panorama UV on an infinite cylinder */
fn panoUV(d: vec3f) -> vec2f { return vec2f(atan2(d.y, d.x) / (2. * PI) - F.pano.y, F.pano.x - d.z / max(length(d.xy), 1e-4) / (2. * F.pano.z)); }
/* panorama colour from one texture or two halves */
fn panoTexL(b: vec2f, lod: f32) -> vec3f {
  let v = clamp(b.y, .002, .998);
  if (F.pano.w < .5) { return textureSampleLevel(paT, paS, vec2f(b.x, v), lod).rgb; }
  let u = fract(b.x) * 2.;
  if (u < 1.) { return textureSampleLevel(paT, paC, vec2f(u, v), lod).rgb; }
  return textureSampleLevel(paT2, paC, vec2f(u - 1., v), lod).rgb;
}
fn panoTex(b: vec2f) -> vec3f { return panoTexL(b, 0.); }
/* Distant dust fronts anchored to the plumes in each panorama. Only sky pixels
   receive dust, so the entire valley and its ridgelines occlude it. */
fn desertFront(c: vec3f, uv: vec2f) -> vec3f {
  let u = fract(uv.x);
  let h = (F.pano.x - uv.y) * (2. * F.pano.z);
  if (h < -.055 || h > .34) { return c; }
  /* azimuth in turns, half width, height, wind shear */
  var front = vec4f(.871,.049,.245,.36);
  if (F.detail.y > .5) {
    front = select(vec4f(.151,.046,.16,-.45),vec4f(.302,.061,.215,.48),u > .22);
  } else if (u < .55) {
    front = vec4f(.247,.043,.19,.52);
  } else if (u < .83) {
    front = vec4f(.786,.043,.17,-.37);
  }
  let y = h / front.z;
  let x = (u - front.x) / front.y - front.w * y;
  if (abs(x) >= 1. || y > 1.35) { return c; }
  let t = F.eye.w;
  let q = vec2f(x * 2.4 + front.x * 91., y * 1.65);
  let wind = vec2f(sign(front.w) * .085,.065) * t;
  let billow = fbm(q - wind);
  let curl = fbm(q * 3.1 + vec2f(billow * 2.5, -billow) - wind * 1.8);
  let rim = .74 - x*x + (billow - .46) * 1.25 + (curl - .46) * .48 - y;
  let veil = (1. - smoothstep(.56,1.,abs(x))) * smoothstep(-.055,.035,h) * (1. - smoothstep(.85,1.35,y));
  let density = smoothstep(-.23,.38,rim) * veil * (.36 + .52 * curl);
  let light = smoothstep(.02,.94,y + .85 * (curl - billow));
  let dust = mix(vec3f(.34,.14,.046),vec3f(1.05,.64,.29),light);
  return mix(c,dust,density);
}
/* Low mist on the panorama where the verdigris land ends */
fn landMist(c: vec3f, d: vec3f) -> vec3f {
  let l = max(length(d.xy), 1e-4); let h = d.z / l - (10.5 - F.eye.z) / 450.;
  if (h > .03) { return c; }
  let a = d.xy / l; let t = F.eye.w * .012;
  let puff = .55 * vnoise(a * 16. + t) + .45 * vnoise(a * 43. + vec2f(-t * 2., t));
  let s = .5 + .5 * dot(a, F.sun.xy) / length(F.sun.xy);
  let air = mix(vec3f(.46,.52,.36), vec3f(.96,1.,.74), s * s * s);
  return mix(c, air, .9 * (1. - smoothstep(-.006, .007 + .016 * puff, h)));
}
fn skyPano(d: vec3f) -> vec3f {
  var b = panoUV(d);
  var c = panoTex(b);
  { let l = dot(c, vec3f(.3, .6, .1)); c *= 1.1 + 1.3 * l * l * l * l; } /* brighten highlights */
  c = mix(skyBase(d), c, smoothstep(-.23562 / F.pano.z, 0., b.y));
  if (F.soil.w > .5) { return desertFront(c,b); }
  if (F.sty.x == 3. && F.detail.y > .5) { c = landMist(c, d); }
  let m = mist(d, 1700., 1.);
  return m.rgb + m.a * c;
}
fn sky(d: vec3f) -> vec3f {
  if (F.pano.x > 0.) { return skyPano(d); }
  var c = skyBase(d);
  let s = max(dot(d, F.sun.xyz), 0.);
  c += F.sunCol.rgb * smoothstep(.99988, .99995, s) * 12.;
  /* high cloud */
  if (d.z > .02) { let p = d.xy / (d.z + .12) * 1.6; let k = smoothstep(.52, .85, fbm(p + vec2f(F.eye.w * .004, 0.))) * smoothstep(.02, .2, d.z); c = mix(c, F.hor.rgb * vec3f(1.143, 1.2, 1.455) + F.sunCol.rgb * pow(s, 3.) * .1, k * .55); }
  /* mountain ridge by azimuth */
  let az = atan2(d.y, d.x) * 2.5;
  let ridge = .018 + .05 * vnoise(vec2f(az * 2.3, 7.)) + .045 * smoothstep(.5, .62, vnoise(vec2f(az * 1.1, 3.))) + .012 * vnoise(vec2f(az * 9., 1.));
  let rock = mix(vec3f(.30, .13, .09), vec3f(.95, .55, .32), .45 + .25 * smoothstep(0., .1, d.z)) * F.soil.rgb;
  c = mix(c, rock, smoothstep(0., .003, ridge - d.z));
  if (d.z < 0.) { c = mix(vec3f(.52, .27, .16) * F.soil.rgb, c, exp(d.z * 30.)); }
  return c;
}
/* NeoMojara: sand in the air low over the canyon floor. */
fn canyonHaze(c: vec3f, d: vec3f, dist: f32) -> vec3f {
  let mid = F.eye.xyz + d * (.5 * dist);
  let dust = (1. - smoothstep(0., 13., mid.z)) * vnoise(mid.xy * .022 + vec2f(F.eye.w * .13, 0.));
  let air = mix(F.pfog.rgb, vec3f(.76,.44,.2), dust * .6);
  return mix(c, air, 1. - exp(-max(0., dist - 16.) * F.fog.x * (.55 + dust)));
}
fn haze(c: vec3f, wp: vec3f) -> vec3f {
  let v = wp - F.eye.xyz; let l = length(v);
  if (F.pano.x > 0. && F.soil.w > .5) { return canyonHaze(c, v / l, l); }
  var f = skyBase(v / l * vec3f(1., 1., .25)); let k = exp(-l * F.fog.x);
  /* panorama haze and abyss mist */
  if (F.pano.x > 0.) { let m = mist(v / l, l, 0.); var cc = mix(F.pfog.rgb, c, k); if (F.sty.z > 0.) { cc = mix(cc, mix(F.pfog.rgb, F.pdeep.rgb, .45), .93 * smoothstep(0., F.sty.z, F.sty.y - wp.z)); } return m.rgb + m.a * cc; }
  return mix(f, c, k);
}
fn treadEdge(p: vec2f, q: vec2f, h: vec2f) -> f32 {
  let iq = 1. / select(q, vec2f(1e-4), abs(q) < vec2f(1e-4)); let g = vec2f(q.x - q.y, q.x + q.y); let ig = 1. / select(g, vec2f(1e-4), abs(g) < vec2f(1e-4)); let k = h.x - h.y;
  var t = array<f32, 8>(0., 1., -p.x * iq.x, -p.y * iq.y, (k - p.x + p.y) * ig.x, (k - p.x - p.y) * ig.y, -(k + p.x + p.y) * ig.y, -(k + p.x - p.y) * ig.x);
  var e = 9.;
  for (var j = 0; j < 8; j++) { let a = abs(p + q * clamp(t[j], 0., 1.)) - h; e = min(e, max(a.x, a.y)); }
  return e;
}
fn treadShade(wp: vec3f) -> f32 {
  var s = 1.; let v = vec3f(F.sun.xy * (.55 / max(F.sun.z, .2)), 0.);
  for (var i = 0; i < i32(F.trk.z); i++) {
    let c = F.tread[i * 3]; let f = F.tread[i * 3 + 1]; let u = F.tread[i * 3 + 2]; let d = wp - c.xyz;
    if (dot(d, d) > 12.) { continue; }
    let w = cross(u.xyz, f.xyz); let p = vec2f(dot(d, f.xyz), dot(d, w)); let q = vec2f(dot(v, f.xyz), dot(v, w)); let h = vec2f(c.w, u.w);
    let e = min(treadEdge(p - vec2f(0., f.w), q, h), treadEdge(p + vec2f(0., f.w), q, h));
    s = min(s, max(smoothstep(0., .04, e), smoothstep(.06, .14, abs(dot(d, u.xyz) + .03))));
  }
  return s;
}
fn shadow(wp: vec3f, n: vec3f) -> f32 {
  if (F.sun.w < .5) { return 1.; }
  let t = treadShade(wp);
  let p = F.sunVP * vec4f(wp + n * .08, 1.);
  let uv = p.xy * vec2f(.5, -.5) + .5;
  let e = max(abs(p.x), abs(p.y));
  if (p.z <= 0. || p.z >= 1.) { return t; }
  var s = 0.;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { s += textureSampleCompareLevel(shT, shS, uv + vec2f(f32(x), f32(y)) * F.sunCol.w * 1.2, p.z - .0002); } }
  return min(t, mix(s / 9., 1., smoothstep(select(.9, .55, F.soil.w > .5), 1., e)));
}
/* shadow on the road and the ground: the depth of each tap follows the plane of the surface */
fn groundShadow(wp: vec3f, n: vec3f) -> f32 {
  if (F.sun.w < .5) { return 1.; }
  let t = treadShade(wp);
  let p = F.sunVP * vec4f(wp, 1.);
  if (p.z <= 0. || p.z >= 1.) { return t; }
  let uv = p.xy * vec2f(.5, -.5) + .5; let e = max(abs(p.x), abs(p.y));
  let m = transpose(mat3x3f(F.sunVP[0].xyz, F.sunVP[1].xyz, F.sunVP[2].xyz)); let a = cross(m[1], n); let b = cross(n, m[0]); let det = dot(m[0], a);
  let lo = .15 * length(m[0]) * length(m[1]); let g = vec2f(dot(m[2], a), -dot(m[2], b)) * 2. / select(-max(-det, lo), max(det, lo), det >= 0.);
  var s = 0.;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let o = vec2f(f32(x), f32(y)) * F.sunCol.w * 1.2; s += textureSampleCompareLevel(shT, shS, uv + o, p.z + dot(g, o) - .00003); } }
  return min(t, mix(s / 9., 1., smoothstep(select(.9, .55, F.soil.w > .5), 1., e)));
}
/* surface lighting: sun with shadow, sky and ground ambient, sky reflection */
fn lit(alb: vec3f, n: vec3f, v: vec3f, rough: f32, metal: f32, sh: f32, ao: f32) -> vec3f {
  return surfaceLight(alb,n,v,rough,metal,sh,ao,false);
}
fn surfaceLight(alb: vec3f, n: vec3f, v: vec3f, rough: f32, metal: f32, sh: f32, ao: f32, tread: bool) -> vec3f {
  let l = F.sun.xyz; let h = normalize(l + v);
  let nl = max(dot(n, l), 0.); let nv = max(dot(n, v), .001); let nh = max(dot(n, h), 0.); let vh = max(dot(v, h), 0.);
  let f0 = mix(vec3f(.04), alb, metal);
  let a = rough * rough; let a2 = a * a; let dd = nh * nh * (a2 - 1.) + 1.; let D = a2 / (PI * dd * dd);
  let k = (rough + 1.) * (rough + 1.) / 8.; let G = nl / (nl * (1. - k) + k) * nv / (nv * (1. - k) + k);
  let fr = f0 + (1. - f0) * pow(1. - vh, 5.);
  let dif = alb * (1. - metal) / PI;
  /* clamp sun specular */
  let spec = min(D * G * fr / (4. * nl * nv + .0001), vec3f(1.5));
  var c = (dif + select(spec,vec3f(0.),tread)) * F.sunCol.rgb * nl * sh;
  let amb = mix(mix(vec3f(.36, .19, .12), vec3f(.30, .36, .52), n.z * .5 + .5) * .55, mix(vec3f(.03, .025, .06), vec3f(.06, .08, .18), n.z * .5 + .5), F.sty.w);
  c += alb * (1. - metal) * amb * ao;
  let r = reflect(-v, n);
  let env = mix(skyBase(vec3f(r.xy, abs(r.z))), amb * 1.6, rough);
  let fe = f0 + (max(vec3f(1. - rough), f0) - f0) * pow(1. - nv, 5.);
  // Broad fill on the ribs, without the bright sky strip at grazing angles.
  let fill = amb * 1.6 + F.sunCol.rgb * (.018 + .022 * nl);
  let indirect = select(env * fe, mix(env,fill,metal) * f0,tread);
  c += indirect * ao * mix(.55, 1., sh);
  return c;
}
`;

// ---- sky: full-screen triangle at the far plane
const SKY_WGSL = FRAME_WGSL + /*wgsl*/`
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO { let p = vec2f(f32(i32(i) / 2) * 4. - 1., f32(i32(i) % 2) * 4. - 1.); return VO(vec4f(p, 1., 1.), p); }
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let a = F.ivp * vec4f(i.uv, .5, 1.); let b = F.ivp * vec4f(i.uv, 1., 1.);
  return vec4f(sky(normalize(b.xyz / b.w - a.xyz / a.w)), 1.);
}`;

// Wind over the same sand on the road and in the surrounding basin.
const OCHRE_SAND_WGSL = /*wgsl*/`
fn ochreGrain(p: vec2f, fine: f32) -> f32 {
  return mix(.5, vnoise(p * 9.) * .5 + vnoise(p * 31.) * .5, fine);
}
fn ochrePhase(p: vec2f) -> f32 {
  return (p.x * .8 + p.y * .6 + 3.4 * vnoise(p * .17) + 1.2 * vnoise(p * .6 + 9.)) * 6.5;
}
fn ochreRipples(p: vec2f, pm: f32) -> vec2f {
  let phase = ochrePhase(p);
  let strength = (1. - smoothstep(.03, .14, pm)) * smoothstep(.2, .65, vnoise(p * .23 + 3.));
  return vec2f(sin(phase), cos(phase)) * strength;
}
fn ochreSand(p: vec2f, grain: f32, ripple: f32) -> vec3f {
  let tint = vnoise(p * 2.3 + 4.) * .6 + vnoise(p * .37) * .4;
  return mix(vec3f(.42, .18, .07), vec3f(.56, .26, .105), tint) * (.85 + .3 * grain) * (1. + .1 * ripple);
}
/* sand photo: colour ratio and slope */
fn sandPhoto(p: vec2f, dx: vec2f, dy: vec2f, footprint: f32) -> array<vec3f, 2> {
  let k = 1./6.5; let q = p + 1.3*vec2f(vnoise(p*.11), vnoise(p*.11+19.));
  let a = textureSampleGrad(rockT, rockS, q*k, 2, dx*k, dy*k);
  let r = mat2x2f(.223,-.169,.169,.223)*k;
  let b = textureSampleGrad(rockT, rockS, r*q, 2, r*dx, r*dy).rgb;
  let tone = a.rgb*2.5*mix(vec3f(1.), b*2.5, .7);
  let fade = 1.-smoothstep(.04,.3,mix(sqrt(abs(dx.x*dy.y-dx.y*dy.x)),footprint,.32)/F.detail.x);
  if (fade <= .01) { return array<vec3f, 2>(tone, vec3f(0.)); }
  let e = max(.03, footprint);
  let h = vec2f(textureSampleGrad(rockT, rockS, (q+vec2f(e,0.))*k, 2, dx*k, dy*k).a, textureSampleGrad(rockT, rockS, (q+vec2f(0.,e))*k, 2, dx*k, dy*k).a) - a.a;
  return array<vec3f, 2>(tone, vec3f(h/e*.04*fade, 0.));
}
/* wind ripples: gentle windward side, steep lee, crests that fork and die out. xy: slope, z: height */
fn rippleTrain(p: vec2f, k: vec2f, dx: vec2f, dy: vec2f) -> vec3f {
  let t = fract(dot(p,k)); let lee = t > .7;
  let s = select(t/.7, (1.-t)/.3, lee);
  let span = max(abs(dot(dx,k)), abs(dot(dy,k)));
  let fade = 1. - smoothstep(.12,.42,span);
  return vec3f(k * 6.*s*(1.-s) * select(1./.7, -1./.3, lee), s*s*(3.-2.*s) - .5) * fade;
}
fn windRipples(p: vec2f, dx: vec2f, dy: vec2f) -> vec3f {
  let cover = smoothstep(.16,.5,vnoise(p*.075+3.)) * mix(.2,1.15,smoothstep(.22,.68,vnoise(p*.42+21.)));
  let q = p + 2.2*vec2f(vnoise(p*.13), vnoise(p*.13+37.)) + .55*vec2f(vnoise(p*.55+11.), vnoise(p*.55+53.)) + .12*vec2f(vnoise(p*1.9+5.), vnoise(p*1.9+71.));
  /* neighbouring patches have their own wind direction and spacing */
  let g = q/4.6; let id = floor(g); let u = g-id;
  var sum = vec3f(0.); var total = 0.;
  for (var i = 0; i < 4; i++) {
    let o = vec2f(f32(i&1), f32(i>>1)); let c = id+o;
    let near = max(0., 1.-length((u-o)*vec2f(1.,1.)+.34*(vec2f(h21(c+3.1),h21(c+57.7))-.5)));
    if (near <= 0.) { continue; }
    let w = near*near*near;
    let turn = .64 + 1.5*(vnoise(c*.31+13.)-.5) + .75*(h21(c+19.3)-.5);
    let k = vec2f(cos(turn),sin(turn)) / mix(.46,.86,h21(c+91.7));
    let train = rippleTrain(q+17.*vec2f(h21(c+7.7),h21(c+29.1)), k, dx, dy);
    sum += w*mix(.45,1.15,h21(c+133.))*vec3f(train.xy/dot(k,k)*length(k), train.z); total += w;
  }
  sum /= max(total,1e-5);
  let far = max(length(dx),length(dy));
  let large = rippleTrain(q*.8+3., vec2f(.31,.17), dx, dy) * (1. - smoothstep(.06,.24,far));
  return sum*vec3f(.052,.052,1.)*cover + large*vec3f(.05,.05,.35)*(.3+.7*cover);
}
/* photo sand with wind ripples: colour and slope */
fn windSand(p: vec2f, dx: vec2f, dy: vec2f) -> array<vec3f, 2> {
  let s = sandPhoto(p, dx, dy, max(length(dx),length(dy))); let w = windRipples(p, dx, dy);
  return array<vec3f, 2>(vec3f(.49,.22,.0875) * s[0] * (1. + .13*w.z) * (1. + .14*(fbm(p*.012)-.5)), s[1] + vec3f(w.xy,0.));
}
`;

// ---- terrain
const SNOW_GLINT_WGSL = /*wgsl*/`
const snowGlints = ${gfxActive.effects < 2};
const snowGlintsAll = ${gfxActive.effects === 0};
/* Sun glints on snow crystals: round in pixels, cells follow the pixel footprint. */
fn snowGlint(p: vec2f, dx: vec2f, dy: vec2f, footprint: f32, n: vec3f, h: vec3f) -> f32 {
  let det = dx.x*dy.y - dx.y*dy.x;
  if (abs(det) < 1e-9) { return 0.; }
  let level = max(0.,log2(footprint*3.5/.05)); let base = floor(level); var sum = 0.;
  for (var k = 0; k < 2; k++) {
    let lv = base + f32(k); let cell = .05*exp2(lv);
    let q = p/cell + lv*17.3; let id = floor(q);
    let r = vec2f(h21(id+3.7),h21(id+91.3)); let t = vec2f(h21(id+47.9),h21(id+153.1)); let size = h21(id+211.7);
    let w = (q - id - .25 - .5*r)*cell;
    let px = vec2f(w.x*dy.y-w.y*dy.x,w.y*dx.x-w.x*dx.y)/det;
    let radius = .5 + .3*size;
    let g = h.xy/.028 + t*9.; let bin = floor(g); let off = g - bin - .5;
    let lit = step(.95,h21(id + bin*vec2f(37.,59.) + 5.3));
    let shine = lit * exp(-14.*dot(off,off)) * (.35 + .65*size) * (.15 + .85*pow(max(dot(n,h),0.),16.));
    sum += exp(-dot(px,px)/(radius*radius)) * shine * select(1.-fract(level),fract(level),k == 1);
  }
  return sum;
}
/* Sparks on a surface of any slope: wx, wy are the screen derivatives of wp. */
fn snowSpark(wp: vec3f, wx: vec3f, wy: vec3f, gn: vec3f, n: vec3f, v: vec3f) -> f32 {
  let a = abs(gn); var p = wp.xy; var dx = wx.xy; var dy = wy.xy;
  if (a.z < .6) { if (a.x > a.y) { p = wp.yz; dx = wx.yz; dy = wy.yz; } else { p = wp.xz; dx = wx.xz; dy = wy.xz; } }
  return (1. + .9*pow(1.-max(dot(n,v),0.),2.)) * snowGlint(p,dx,dy,max(length(wx),length(wy)),n,normalize(F.sun.xyz+v));
}
`;
const ROCK_PHOTO_WGSL = /*wgsl*/`
fn rockTap(w: vec3f, b: vec3f, dx: vec3f, dy: vec3f, k: vec2f, j: i32) -> vec4f {
  var x = vec4f(0.); var y = vec4f(0.); var z = vec4f(0.);
  if (b.x > 0.) { x = textureSampleGrad(rockT, rockS, w.yz*k, j, dx.yz*k, dy.yz*k); }
  if (b.y > 0.) { y = textureSampleGrad(rockT, rockS, w.xz*k+vec2f(.37,0.), j, dx.xz*k, dy.xz*k); }
  if (b.z > 0.) { z = textureSampleGrad(rockT, rockS, w.xy*k, j, dx.xy*k, dy.xy*k); }
  var m = b * (.35 + vec3f(x.a,y.a,z.a)); m /= m.x+m.y+m.z;
  return x*m.x + y*m.y + z*m.z;
}
fn rockBlend(n: vec3f) -> vec3f { var b = max(pow(abs(n), vec3f(3.)) - .03, vec3f(0.)); return b/(b.x+b.y+b.z); }
/* sandstone photo: colour ratio and height in m */
fn rockPhoto(p: vec3f, b: vec3f, dx: vec3f, dy: vec3f) -> vec4f {
  let w = p + vec3f(0.,0.,.9)*(vnoise(p.xy*.07)-.5);
  let patchy = smoothstep(.44,.6,n3(p*vec3f(.16,.16,.23)+7.));
  var c = vec4f(0.);
  if (patchy < 1.) { c += (1.-patchy)*rockTap(w, b, dx, dy, vec2f(1./8.6,-1./6.4), 0); }
  if (patchy > 0.) { c += patchy*rockTap(w, b, dx, dy, vec2f(1./5.6,-1./5.9), 1); }
  let m = rockTap(w*.27+vec3f(3.1,5.7,1.3), b, dx*.27, dy*.27, vec2f(1./8.6,-1./6.4), 0);
  return vec4f(c.rgb*2.5*mix(vec3f(1.), m.rgb*2.5, .55), c.a*.3+m.a*.4);
}
struct Rock { col: vec3f, n: vec3f };
fn rockRelief(p: vec3f, b: vec3f, dx: vec3f, dy: vec3f, n: vec3f, amount: f32) -> Rock {
  let ph = rockPhoto(p, b, dx, dy);
  let dh = vec2f(rockPhoto(p + dx, b, dx, dy).a, rockPhoto(p + dy, b, dx, dy).a) - ph.a;
  let ax = cross(dy,n); let ay = cross(n,dx);
  let det = dot(dx,ax);
  let slope = (dh.x * ax + dh.y * ay) * sign(det) / max(abs(det), .0000001);
  let fade = amount * (1. - smoothstep(.06,.7,sqrt(length(cross(dx,dy))) / F.detail.x));
  let col = pow(ph.rgb, vec3f(1.35)) * mix(.45, 1.12, smoothstep(.12,.48,ph.a));
  return Rock(col, normalize(n - slope * fade / max(1.,length(slope))));
}
/* the same stone for barriers: one layer, relief from its fine grain only */
fn rockFace(p: vec3f, b: vec3f, dx: vec3f, dy: vec3f, n: vec3f, amount: f32) -> Rock {
  return rockLayer(p, b, dx, dy, n, amount, select(0, 1, n3(p*vec3f(.07,.07,.1)+7.) > .52));
}
/* both photos with a soft change between them */
fn basaltFace(p: vec3f, b: vec3f, dx: vec3f, dy: vec3f, n: vec3f, amount: f32) -> Rock {
  let t = smoothstep(.44, .6, n3(p*vec3f(.07,.07,.1)+7.) + .12*(n3(p*.9)-.5));
  var r = Rock(vec3f(0.), vec3f(0.));
  if (t < 1.) { let a = rockLayer(p, b, dx, dy, n, amount, 0); r.col += (1.-t)*a.col; r.n += (1.-t)*a.n; }
  if (t > 0.) { let a = rockLayer(p, b, dx, dy, n, amount, 1); r.col += t*a.col; r.n += t*a.n; }
  return Rock(r.col, normalize(r.n));
}
/* scree photo, shifted and turned from patch to patch */
fn screeTap(p: vec2f, dx: vec2f, dy: vec2f, id: f32) -> vec4f {
  let a = id*2.4; let r = mat2x2f(cos(a),sin(a),-sin(a),cos(a)); let k = vec2f(1./8.,-1./5.4);
  return textureSampleGrad(rockT, rockS, (r*p)*k+fract(id*vec2f(.37,.71)), 2, (r*dx)*k, (r*dy)*k);
}
/* colour, height, height change per pixel */
struct Scree { c: vec4f, dh: vec2f };
fn scree(p: vec2f, dx: vec2f, dy: vec2f, near: bool) -> Scree {
  let v = vnoise(p*.13)*9.; let id = floor(v); var m = smoothstep(.3,.7,fract(v));
  var s = Scree(vec4f(0.),vec2f(0.));
  for (var j = 0; j < 2; j++) {
    let w = select(1.-m,m,j == 1); if (w <= .01) { continue; }
    let q = id+f32(j); let t = screeTap(p,dx,dy,q); s.c += w*t;
    if (near) { s.dh += w*(vec2f(screeTap(p+dx,dx,dy,q).a,screeTap(p+dy,dx,dy,q).a)-t.a); }
  }
  return s;
}
/* fine gravel with boulder patches */
fn screeGround(wp: vec3f, dx: vec3f, dy: vec3f, n: vec3f, patchy: f32) -> Rock {
  let fade = 1.-smoothstep(.06,.7,sqrt(length(cross(dx,dy)))/F.detail.x);
  let g = scree(wp.xy*2.7+31., dx.xy*2.7, dy.xy*2.7, fade > .01);
  var c = g.c; var dh = g.dh*.05;
  if (patchy > .3) {
    let b = scree(wp.xy, dx.xy, dy.xy, fade > .01); let m = smoothstep(.42,.6,patchy+.3*(b.c.a-.5));
    c = mix(c,b.c,m); dh = mix(dh,b.dh*.15,m);
  }
  let ax = cross(dy,n); let ay = cross(n,dx); let det = dot(dx,ax);
  let slope = (dh.x*ax+dh.y*ay)*sign(det)/max(abs(det),.0000001);
  return Rock(pow(c.rgb*2.5,vec3f(1.25))*mix(.5,1.15,smoothstep(.15,.6,c.a)), normalize(n-slope*fade/max(1.,length(slope))));
}
/* bare copper (0) and copper under patina (1) */
fn copperFace(p: vec3f, b: vec3f, dx: vec3f, dy: vec3f, n: vec3f, amount: f32) -> Rock {
  let t = smoothstep(.42, .6, n3(p*vec3f(.1,.1,.07)+7.) + .16*(n3(p*.9)-.5));
  var r = Rock(vec3f(0.), vec3f(0.));
  if (t < 1.) { let a = rockLayer(p, b, dx, dy, n, amount, 0); r.col += (1.-t)*a.col*vec3f(.17,.088,.05); r.n += (1.-t)*a.n; }
  if (t > 0.) { let a = rockLayer(p, b, dx, dy, n, amount, 1); r.col += t*a.col*vec3f(.125,.15,.105); r.n += t*a.n; }
  return Rock(r.col, normalize(r.n));
}
/* bone photo, shifted and turned from patch to patch */
fn bonePatch(p: vec3f, b: vec3f, dx: vec3f, dy: vec3f, id: f32) -> vec4f {
  let o = fract(sin(id*vec3f(12.99,78.23,37.72))*437.58)*17.; let k = vec2f(1./5.6,-1./5.9);
  if (fract(id*.5) < .25) { return rockTap(p+o, b, dx, dy, k, 1); }
  return rockTap(p.yxz+o, b.yxz, dx.yxz, dy.yxz, -k, 1);
}
fn boneGrain(r: Rock, p: vec3f, b: vec3f, dx: vec3f, dy: vec3f, amount: f32) -> Rock {
  let fade = 1. - smoothstep(.12,.9,sqrt(length(cross(dx,dy))) / F.detail.x);
  if (fade <= .01) { return r; }
  let v = n3(p*.19)*11.; let id = floor(v); let m = smoothstep(.25,.75,fract(v));
  var a = vec4f(0.); var dh = vec2f(0.);
  for (var j = 0; j < 2; j++) {
    let w = select(1.-m,m,j == 1); if (w <= .01) { continue; }
    let h = bonePatch(p, b, dx, dy, id+f32(j)); a += w*h;
    dh += w*(vec2f(bonePatch(p+dx, b, dx, dy, id+f32(j)).a, bonePatch(p+dy, b, dx, dy, id+f32(j)).a) - h.a)*.34;
  }
  let ax = cross(dy,r.n); let ay = cross(r.n,dx); let det = dot(dx,ax);
  let slope = (dh.x*ax + dh.y*ay) * sign(det) / max(abs(det), .0000001);
  let tone = dot(a.rgb,vec3f(.3,.5,.2))*2.5;
  return Rock(r.col*mix(1.,pow(tone,1.4)*mix(.6,1.2,smoothstep(.3,.8,a.a)),fade*.8), normalize(r.n - slope*fade*amount/max(1.,length(slope))));
}/* leathery hide (0) and pitted bone (1) */
fn boneFace(p: vec3f, b: vec3f, dx: vec3f, dy: vec3f, n: vec3f, amount: f32) -> Rock {
  let t = smoothstep(.42, .6, n3(p*vec3f(.09,.09,.07)+7.) + .16*(n3(p*.9)-.5));
  var r = Rock(vec3f(0.), vec3f(0.));
  if (t < 1.) { let a = rockLayer(p, b, dx, dy, n, amount, 0); r.col += (1.-t)*a.col*vec3f(.05,.055,.095); r.n += (1.-t)*a.n; }
  if (t > 0.) { let a = rockLayer(p, b, dx, dy, n, amount, 1); r.col += t*a.col*vec3f(.078,.075,.112); r.n += t*a.n; }
  return Rock(r.col, normalize(r.n));
}
fn rockLayer(p: vec3f, b: vec3f, dx: vec3f, dy: vec3f, n: vec3f, amount: f32, j: i32) -> Rock {
  let k = select(vec2f(1./8.6,-1./6.4), vec2f(1./5.6,-1./5.9), j == 1);
  let a = rockTap(p, b, dx, dy, k, j);
  let m = rockTap(p*.27+vec3f(3.1,5.7,1.3), b, dx*.27, dy*.27, vec2f(1./8.6,-1./6.4), 0);
  let height = a.a*.3+m.a*.4;
  let col = pow(a.rgb*2.5*mix(vec3f(1.), m.rgb*2.5, .55), vec3f(1.35)) * mix(.45, 1.12, smoothstep(.12,.48,height));
  let fade = amount * (1. - smoothstep(.06,.4,sqrt(length(cross(dx,dy))) / F.detail.x));
  if (fade <= .01) { return Rock(col, n); }
  let dh = (vec2f(rockTap(p+dx, b, dx, dy, k, j).a, rockTap(p+dy, b, dx, dy, k, j).a) - a.a) * .3;
  let ax = cross(dy,n); let ay = cross(n,dx); let det = dot(dx,ax);
  let slope = (dh.x*ax + dh.y*ay) * sign(det) / max(abs(det), .0000001);
  return Rock(col, normalize(n - slope * fade / max(1.,length(slope))));
}
/* ice photos: clear pale ice (0) and cracked milky ice (1) */
fn iceTap(p: vec3f, b: vec3f, dx: vec3f, dy: vec3f, milk: f32) -> vec4f {
  var c = vec4f(0.);
  if (milk < 1.) { let a = rockTap(p, b, dx, dy, vec2f(1./5.2,-1./7.4), 0); c += (1.-milk)*vec4f(pow(a.rgb*2.5,vec3f(1.3))*vec3f(.235,.325,.325),a.a); }
  if (milk > 0.) { let a = rockTap(p, b, dx, dy, vec2f(1./6.8,-1./10.4), 1); c += milk*vec4f(mix(vec3f(1.),a.rgb*2.5,.8)*vec3f(.29,.36,.36),a.a); }
  return c;
}
/* ground ice in noise-shaped patches, each with its own piece of a photo */
fn icePatch(p: vec3f, b: vec3f, dx: vec3f, dy: vec3f, id: f32) -> vec4f {
  let r = vec3f(h21(vec2f(id,3.7)),h21(vec2f(id,17.3)),h21(vec2f(id,41.9)));
  let m = vec3f(select(-1.,1.,r.x>.5),select(-1.,1.,r.y>.5),1.);
  return iceTap(p*m + r*43., b, dx*m, dy*m, select(0.,1.,r.z>.5));
}
fn iceGround(p: vec3f, b: vec3f, dx: vec3f, dy: vec3f) -> vec4f {
  let t = n3(p*vec3f(.1,.1,.14)+31.)*11.; let id = floor(t); let f = smoothstep(.3,.7,t-id);
  var c = vec4f(0.);
  if (f < 1.) { c += (1.-f)*icePatch(p, b, dx, dy, id); }
  if (f > 0.) { c += f*icePatch(p, b, dx, dy, id+1.); }
  return c;
}
fn iceMilk(p: vec3f) -> f32 { return smoothstep(.36,.6,n3(p*vec3f(.13,.13,.08)+3.)); }
fn iceFace(p: vec3f, b: vec3f, dx: vec3f, dy: vec3f, n: vec3f, milk: f32, amount: f32) -> Rock {
  let a = iceTap(p, b, dx, dy, milk);
  let col = a.rgb * mix(.62,1.14,smoothstep(.2,.75,a.a));
  let fade = amount * (1. - smoothstep(.04,.4,sqrt(length(cross(dx,dy))) / F.detail.x));
  if (fade <= .01) { return Rock(col, n); }
  let dh = (vec2f(iceTap(p+dx, b, dx, dy, milk).a, iceTap(p+dy, b, dx, dy, milk).a) - a.a) * .2;
  let ax = cross(dy,n); let ay = cross(n,dx); let det = dot(dx,ax);
  let slope = (dh.x*ax + dh.y*ay) * sign(det) / max(abs(det), .0000001);
  return Rock(col, normalize(n - slope * fade / max(1.,length(slope))));
}
/* long ice faces: soft patches, each with its own piece of the photo */
fn iceWall(p: vec3f, dx: vec3f, dy: vec3f, n: vec3f, scale: f32, milk: f32) -> Rock {
  let t = n3(p*vec3f(.1,.1,.14)+31.)*11.; let id = floor(t); let f = smoothstep(.2,.8,t-id);
  let b = rockBlend(n);
  var col = vec3f(0.); var nn = vec3f(0.);
  for (var k = 0.; k < 2.; k += 1.) {
    let w = mix(1.-f, f, k); if (w <= 0.) { continue; }
    let j = id+k; let cut = vec3f(h21(vec2f(j,3.7)),h21(vec2f(j,17.3)),h21(vec2f(j,41.9)))*43.;
    let q = iceFace(p*scale+cut, b, dx*scale, dy*scale, n, milk, 1.);
    col += w*q.col; nn += w*q.n;
  }
  return Rock(col, normalize(nn));
}
`;
const CINDER_GROUND_WGSL = /*wgsl*/`
const basinDetail = ${2 - gfxActive.terrain};
/* Value noise with its gradient. */
fn noiseGrad(p: vec2f) -> vec3f {
  let i = floor(p); let f = p - i; let u = f*f*(3.-2.*f); let du = 6.*f*(1.-f);
  let a = h21(i); let b = h21(i+vec2f(1.,0.)); let c = h21(i+vec2f(0.,1.)); let d = h21(i+vec2f(1.,1.));
  let k = a-b-c+d;
  return vec3f(a+(b-a)*u.x+(c-a)*u.y+k*u.x*u.y,du*(vec2f(b-a,c-a)+k*u.yx));
}
/* p shifted by noise of frequency k up to amp / 2, with its change per pixel */
fn warped(p: vec2f, k: f32, amp: f32, dx: vec2f, dy: vec2f) -> mat3x2f {
  let a = noiseGrad(p * k); let b = noiseGrad(p * k + 9.); let m = k * amp;
  return mat3x2f(p + (vec2f(a.x, b.x) - .5) * amp, dx + m * vec2f(dot(a.yz, dx), dot(b.yz, dx)), dy + m * vec2f(dot(a.yz, dy), dot(b.yz, dy)));
}
struct CinderSurface { col: vec3f, normal: vec3f };
const cinderAsh = vec3f(.25,.15,.097);
/* loose angular stones: shade, cover, slope */
fn pebbles(p: vec2f, keep: f32) -> vec4f {
  let c = floor(p); var best = 9.; var to = vec2f(0.); var id = vec2f(0.);
  for (var y = -1.; y < 2.; y += 1.) { for (var x = -1.; x < 2.; x += 1.) {
    let q = c+vec2f(x,y); let d = q+.2+.6*vec2f(h21(q),h21(q+31.7))-p; let l = dot(d,d);
    if (l < best) { best = l; to = d; id = q; }
  } }
  let r = .13+.25*h21(id+7.3); let turn = 6.28*h21(id+5.9); var k = 0.; var side = vec2f(0.);
  for (var j = 0; j < 3; j++) {
    let a = turn+f32(j)*(.8+.5*h21(id+11.)); let axis = vec2f(cos(a),sin(a));
    let d = dot(to,axis)/(r*(.7+.6*h21(id+f32(j)*3.7)));
    if (abs(d) > k) { k = abs(d); side = axis*sign(d); }
  }
  return vec4f(.7+.9*h21(id+3.1),(1.-smoothstep(.85,1.,k))*step(h21(id+17.),keep),side*smoothstep(.35,.6,k));
}
/* distance to the border of large broken plates */
fn plateEdge(p: vec2f) -> f32 {
  let c = floor(p); var a = 9.; var b = 9.;
  for (var y = -1.; y < 2.; y += 1.) { for (var x = -1.; x < 2.; x += 1.) {
    let q = c+vec2f(x,y); let d = length(q+vec2f(h21(q),h21(q+31.7))-p);
    if (d < a) { b = a; a = d; } else { b = min(b,d); }
  } }
  return b-a;
}
fn cinderGround(wp: vec3f, base: vec3f, footprint: f32, stone: bool) -> CinderSurface {
  let p = wp.xy;
  var n = base;
  let q = wp * vec3f(.39,.39,.19);
  let mass = n3(q*.25);
  var seam = n3(q + mass*1.6);
  var grit = 0.;
  var scale = 1.6;
  for (var k = 0; k < 2+basinDetail; k++) {
    let keep = 1.-smoothstep(.26,.88,footprint*scale);
    if (keep <= 0.) { break; }
    let chip = n3(wp*scale+mass*2.)-.5;
    grit += keep*chip;
    seam += keep*chip*.28/scale;
    scale *= 2.45;
  }
  // Gravel collects in streaks between the exposed shelves. Filter the
  // colour and the normal together as each scale falls below a pixel.
  var gravel = vec3f(0.);
  if (!stone) {
    let scatter = smoothstep(.34,.67,vnoise(p*.27)+.2*(mass-.5));
    var freq = 1.8;
    for (var j = 0; j <= basinDetail; j++) {
      let keep = 1.-smoothstep(.14,.68,footprint*freq);
      if (keep <= 0.) { break; }
      let chip = noiseGrad(p*freq+mass*2.);
      let weight = keep*scatter*smoothstep(.48,.71,chip.x);
      gravel += weight*vec3f(.28,-chip.yz*.52);
      freq *= 2.8;
    }
  }
  let crack = (1.-smoothstep(.004,.035+.12*footprint,abs(seam-.44))) * (1.-smoothstep(.04,.44,footprint));
  let fracture = smoothstep(.34,.75,seam+.21*grit);
  let rock = mix(vec3f(.029,.020,.023),vec3f(.135,.059,.034),fracture);
  let ash = smoothstep(.64,.98,n.z)*smoothstep(.24,.76,mass+.38*(seam-.5))*select(1.,.34,stone);
  let soil = mix(rock,cinderAsh,ash)*(1.+.50*grit-.3*crack-min(.56,gravel.x));
  n = normalize(n+vec3f(gravel.yz+vec2f(grit*.24,fracture*.28-.14),0.));
  return CinderSurface(soil,n);
}
`;

const INFERNOX_LAVA_Z = -6.5;
const TERRAIN_WGSL = FRAME_WGSL + OCHRE_SAND_WGSL + SNOW_GLINT_WGSL + ROCK_PHOTO_WGSL + CINDER_GROUND_WGSL + /*wgsl*/`
struct VO { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) @interpolate(flat) stone: u32, @location(3) channel: f32, @location(4) shore: f32 };
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f, @builtin(vertex_index) id: u32) -> VO {
  /* groundMesh appends outcrops after the regular terrain grid. */
  let stone = id >= ${(BASIN_N + 1) ** 2}u;
  // Only vertices on the level channel bed contribute, never a cliff crossing its elevation.
  let pool = !stone && n.z < 0.;
  let channel = select(0.,1.,!stone && p.z == ${INFERNOX_LAVA_Z});
  let scale = select(1.,length(n),!stone && (F.sty.x == 6. || F.sty.x == 1.));
  let material = select(select(0u,1u,stone),2u,stone && F.sty.x == 6. && dot(n,n)>4.) + select(0u,u32(length(n)*.5+.25),stone && F.sty.x == 4.);
  return VO(F.vp * vec4f(p, 1.), p, select(n,vec3f(n.xy,-n.z),pool)/scale,material,select(channel,-1.,pool),max(0.,2.-scale)*48.);
}
// Smooth snow relief and its slope on a triangular lattice. The gradient
// stays continuous across cells without flat rows along the texture axes.
fn snowGrain(p: vec2f) -> vec3f {
  let cell = floor(p+dot(p,vec2f(.3660254)));
  let x = p-cell+dot(cell,vec2f(.21132487));
  let mid = select(vec2f(0.,1.),vec2f(1.,0.),x.x>x.y);
  var sum = vec3f(0.);
  for (var j = 0; j < 3; j++) {
    let c = select(vec2f(f32(j)*.5),mid,j==1);
    let d = x-c+f32(j)*.21132487;
    let g = vec2f(h21(cell+c),h21(cell+c+17.))-.5;
    let w = max(0.,.5-dot(d,d));
    let value = dot(g,d);
    sum += w*w*w*vec3f(w*value,w*g-8.*value*d);
  }
  return sum*54.;
}
/* Wind-packed snow crust: x height around zero, yz slope. */
fn snowCrust(p: vec2f, footprint: f32) -> vec3f {
  var m = mat2x2f(.084,-.056,.056,.084); var cell = 3.7; var sum = vec3f(0.);
  let packed = .6 + .55*smoothstep(.3,.68,vnoise(p*.071+5.));
  for (var k = 0; k < 5 + basinDetail; k++) {
    let keep = 1. - smoothstep(.22,.75,footprint/cell);
    if (keep <= 0.) { break; }
    let d = snowGrain(m*p + f32(k)*7.3); let e = 2.*d.x; let r = sqrt(e*e+.03);
    let lump = select(d,vec3f(r-.39,2.*e/r*d.yz),k > 0 && k < 5);
    let size = keep * select(.14,.22,k == 0) * select(1.,packed,k > 0 && k < 5);
    sum += size * vec3f(lump.x,(lump.yz*m)*cell);
    m = mat2x2f(1.68,1.26,-1.26,1.68)*m; cell /= 2.1;
  }
  return sum;
}
/* Nearest pit of the honeycomb: offset from its centre, seed. */
fn combPit(p: vec3f) -> vec4f {
  let c = floor(p); var best = vec4f(0.); var d = 9.;
  for (var k = 0; k < 27; k++) {
    let g = c + vec3f(f32(k%3),f32((k/3)%3),f32(k/9)) - 1.;
    let s = vec3f(h21(g.xy+g.z*17.3),h21(g.yz+g.x*13.7+5.),h21(g.zx+g.y*19.1+11.));
    let o = p - g - .2 - .6*s; let q = dot(o,o);
    if (q < d) { d = q; best = vec4f(o,s.x); }
  }
  return best;
}
/* World-space bedding, mineral tint and shallow relief, continuous across faces. */
fn sandstone(w: vec3f, footprint: f32) -> vec4f {
  let wear = n3(w * .65);
  let chips = (n3(w * 3.7) - .5) * (1. - smoothstep(.06,.48,footprint));
  let h = w.z + dot(w.xy, vec2f(.052,-.026)) + .23 * wear + .06 * chips;
  let bed = mix(vnoise(vec2f(h * 1.65, 5.2)), .5, smoothstep(.16,.88,footprint));
  let fine = 1. - smoothstep(.015,.19,footprint);
  let flakes = (n3(vec3f(w.xy * 2.4, h * 14.)) - .5) * fine;
  let grit = (n3(w * 27.) - .5) * (1. - smoothstep(.005,.08,footprint));
  let fissure = n3(w * vec3f(1.13,1.13,.27) + .3 * wear + .14 * chips);
  let joint = abs(fissure - .48 + .034 * flakes);
  let split = (1. - smoothstep(.002,.041 + footprint * .1,joint)) * smoothstep(.3,.72,wear + .25 * chips) * (1. - smoothstep(.05,.25,footprint));
  let seam = (1. - smoothstep(.012,.085,abs(bed - .36 + .05 * flakes))) * smoothstep(.24,.68,wear) * fine;
  let shade = .91 + chips * .38 + flakes * .44 + grit * .42 - .5 * split - .48 * seam + .19 * fissure;
  let color = mix(vec3f(.105,.029,.016), vec3f(.365,.137,.064), .56 * bed + .44 * wear);
  let relief = .12 * wear + .055 * bed + .05 * chips + .021 * flakes + .006 * grit - .034 * split - .021 * seam;
  return vec4f(color * .76 * max(.18,shade), relief);
}
// Tetrahedral noise and its slope in world space. Keep the same continuous
// surface across the shoulders, sloping ground and vertical basalt faces.
fn basaltGrain(p: vec3f) -> vec4f {
  let cell = floor(p+dot(p,vec3f(1./3.)));
  let x = p-cell+dot(cell,vec3f(1./6.));
  let rank = step(x.yzx,x);
  let other = 1.-rank.zxy;
  let corners = array<vec3f,4>(vec3f(0.),min(rank,other),max(rank,other),vec3f(1.));
  var sum = vec4f(0.);
  for (var j = 0; j < 4; j++) {
    let c = corners[j];
    let d = x-c+f32(j)/6.;
    let key = cell+c;
    let q = key.xy+key.z*vec2f(31.,73.);
    let g = vec3f(h21(q),h21(q+17.),h21(q+43.))-.5;
    let w = max(0.,.5-dot(d,d));
    let value = dot(g,d);
    sum += w*w*w*vec4f(w*value,w*g-8.*value*d);
  }
  return sum*65.;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  var n = normalize(i.n); let v = normalize(F.eye.xyz - i.wp); let dist = distance(F.eye.xyz, i.wp);
  let p = i.wp.xy;
  if (F.sty.x == 6.) {
    let dx = dpdx(i.wp); let dy = dpdy(i.wp);
    let span = mix(sqrt(length(cross(dx,dy))),max(length(dx),length(dy)),.32)/F.detail.x;
    let face = normalize(cross(dy,dx));
    let cliff = select(1.-smoothstep(.48,.92,n.z),1.,i.stone != 0u);
    n = normalize(mix(n,face*sign(dot(face,n)),.18+.59*cliff));
    let mass = n3(i.wp*.088);
    let joint = n3(i.wp*vec3f(.71,.71,.12)+mass*1.6);
    var scale = .68;
    var grit = 0.;
    for (var k = 0; k < 2+basinDetail; k++) {
      let keep = 1.-smoothstep(.16,.76,span*scale);
      if (keep <= 0.) { break; }
      grit += keep*(n3(i.wp*scale+joint*1.6)-.5);
      scale *= 2.67;
    }
    let level = i.wp.z - (${INFERNOX_LAVA_Z});
    let pool = max(0.,-i.channel);
    let lava = max(smoothstep(.61,.97,i.channel+.085*grit)*(1.-smoothstep(.03,1.1,abs(level))),
      smoothstep(.76,.98,pool+.04*grit))*(1.-smoothstep(.12,.79,i.shore+.12*grit));
    let t = F.eye.w;
    // Only the shoreline needs both materials. Skip basalt and shadow taps under opaque lava.
    var c = vec3f(0.);
    if (lava < 1.) {
      let rock = mix(vec3f(.013,.008,.01),vec3f(.097,.029,.015),mass);
      let photo = basinDetail == 2 && F.detail.w > .5;
      var slope = vec3f(0.);
      var shards = 0.;
      var freq = .46;
      let fracture = n3(i.wp*.42+vec3f(mass,joint,mass-joint));
      let warp = vec3f(mass,fracture,mass-fracture)*.68;
      for (var k = 0; k < select(2+basinDetail,0,photo); k++) {
        let weight = 1.-smoothstep(.09,.43,span*freq);
        if (weight <= 0.) { break; }
        let grain = basaltGrain(i.wp*freq+warp+f32(k)*13.7);
        let e = grain.x;
        let ridge = sqrt(e*e+.002);
        shards += weight*(ridge-.14);
        slope += weight*grain.yzw*(e/ridge);
        freq *= 2.37;
      }
      let relief = 1.-smoothstep(.22,1.35,span);
      var split = (1.-smoothstep(.01,.1,abs(fracture+.21*shards-.48)))*relief;
      var alb = rock*clamp(.8+.34*fracture-.32*split+relief*(.44*grit+shards),.17,1.86);
      if (i.stone == 2u && !photo) {
        // Broken bedding and long vertical joints in the dark plateau walls.
        let bed = n3(i.wp*vec3f(.13,.13,1.23)+mass+.12*grit);
        let seam = abs(joint-.49+.046*grit);
        let crack = 1.-smoothstep(.012,.065+span*.14,seam);
        let ledge = 1.-smoothstep(.025,.092,abs(bed-.47));
        let wall = (1.-smoothstep(.45,.94,n.z))*(1.-smoothstep(.12,.85,span));
        alb *= vec3f(.54,.43,.49)*clamp(1.+wall*(.66*(bed-.5)-.63*crack-.38*ledge),.22,1.4);
        n = normalize(n+wall*(.28*(bed-.5)*vec3f(0.,0.,1.)+.12*slope));
      }
      n = normalize(n-.085*(slope-n*dot(n,slope))*relief);
      if (photo) {
        /* cliff and scree photos of the landscape */
        let up = n; var ground = Rock(vec3f(0.),n); var face = ground;
        if (cliff < 1.) { ground = screeGround(i.wp, dx, dy, up, n3(i.wp*.12+3.)); ground.col *= mix(vec3f(.05,.029,.027),vec3f(.088,.043,.033),mass); }
        if (cliff > 0.) { face = basaltFace(i.wp*.62, rockBlend(up), dx*.62, dy*.62, up, .9); face.col *= mix(vec3f(.034,.019,.018),vec3f(.074,.033,.024),mass); }
        alb = mix(ground.col,face.col,cliff)*(.9+.5*grit);
        n = normalize(mix(ground.n,face.n,cliff)); split = 0.;
      }
      var light = lit(alb,n,v,.79,.06,groundShadow(i.wp,n),1.);
      if (i.stone == 2u) {
        light *= vec3f(.64,.48,.42)*clamp(.84+shards*.64+.64*grit-.42*split,.28,1.62);
      }
      let heat = max(0.,i.shore*(1.+.32*(mass-.5)+.19*(fracture-.5)));
      c = light;
      if (heat < 12.) {
        let decay = exp(-heat*.41);
        let bank = decay*(1.-smoothstep(7.,12.,heat));
        var pulse = .91; // Mean brightness when the pulse is disabled on Low.
        if (basinDetail > 0) { pulse = .91+.09*sin(t*1.52+mass*8.+joint*1.6); }
        var edge = decay*decay*decay;
        if (basinDetail == 2) { edge = exp(-heat*1.16); }
        let bounce = mix(vec3f(.31,.031,.004),vec3f(.74,.129,.009),edge);
        c += bounce*bank*pulse*(.46+.54*cliff)*clamp(.65+.65*fracture+.21*shards+.19*grit-.23*split,.3,1.42);
      }
    }
    if (lava > 0.) {
      // Slow shear and convection inside the fixed shoreline.
      var drift = vec2f(0.);
      if (basinDetail > 0) {
        let eddy = p*.16+vec2f(-.083,.062)*t;
        drift.x = vnoise(eddy)-.5;
        if (basinDetail == 2) { drift.y = vnoise(eddy.yx+17.3)-.5; }
        else { drift.y = -drift.x*.6; }
      }
      let flow = p*vec2f(.28,.39)+t*vec2f(.118,.054)+drift*1.28;
      /* mean lava colour over the pixel, taps along its long side */
      let k = vec2f(.28,.39); let fx = dx.xy*k; let fy = dy.xy*k; let lx = length(fx); let ly = length(fy);
      let long = select(fy,fx,lx > ly); let taps = clamp(ceil(max(lx,ly)/max(min(lx,ly),.03)),1.,${[6, 3, 1][gfxActive.terrain]}.);
      let foot = max(min(lx,ly),max(lx,ly)/taps);
      let chips = .15*grit*(1.-smoothstep(.03,.12,max(length(dx),length(dy))));
      var fire = vec3f(0.);
      for (var a = 0.; a < taps; a += 1.) {
        var q = flow+mass*2.+long*((a+.5)/taps-.5); var crust = chips; var amp = .5; var freq = 1.;
        for (var o = 0; o < 4; o++) {
          let keep = select(0.,1.-smoothstep(.3,.9,foot*freq),o < 2+basinDetail);
          crust += amp*.5; if (keep > 0.) { crust += amp*keep*(vnoise(q)-.5); }
          q = q*2.03+vec2f(17.1,9.2); amp *= .5; freq *= 2.03;
        }
        fire += mix(vec3f(.29,.012,.001),vec3f(3.9,.61,.025),smoothstep(.34,.69,crust))
          + vec3f(1.7,.86,.12)*smoothstep(.63,.91,crust);
      }
      fire /= taps;
      c = mix(c,fire,lava);
    }
    let smoke = smoothstep(60.,460.,dist)*.75;
    return vec4f(mix(haze(c,i.wp),F.pfog.rgb,smoke),1.);
  }
  if (F.sty.x == 4.) {
    let shell = i.stone != 0u; let photo = basinDetail == 2 && F.detail.w > .5;
    let dx = dpdx(i.wp); let dy = dpdy(i.wp);
    let span = mix(sqrt(length(cross(dx,dy))),max(length(dx),length(dy)),.32)/F.detail.x;
    let mass = n3(i.wp*.089);
    let vein = n3(i.wp*vec3f(.42,.42,.29)+mass*2.7);
    let folds = i.wp.z*3.1+mass*6.+vein*1.6;
    let band = sin(folds)*(1.-smoothstep(.55,2.6,fwidth(folds)));
    let plane = select(p,vec2f(p.x+p.y*.71,i.wp.z),shell && abs(n.z)<.72);
    var grit = 0.; var slope = vec2f(0.);
    var freq = 1.15;
    for (var k = 0; k < select(2+basinDetail,1,photo); k++) {
      let keep = 1.-smoothstep(.19,.7,span*freq);
      if (keep <= 0.) { break; }
      let chip = noiseGrad(plane*freq+vein*1.7);
      grit += keep*(chip.x-.5);
      slope += keep*chip.yz;
      freq *= 2.45;
    }
    let pores = smoothstep(.62,.85,vein+.21*grit)*(1.-smoothstep(.35,1.3,span));
    let ash = smoothstep(.53,.98,n.z)*smoothstep(.2,.82,mass+.28*grit);
    let skin = mix(vec3f(.014,.012,.029),vec3f(.068,.032,.084),mass);
    var alb = mix(skin,vec3f(.094,.093,.142),ash)*max(.18,1.+grit*.43+.12*band-.73*pores);
    var rough = mix(.48,.84,ash);
    if (photo && !shell) {
      let b = rockBlend(n);
      let ph = boneGrain(boneFace(i.wp*.7, b, dx*.7, dy*.7, n, .8), i.wp*3.1, b, dx*3.1, dy*3.1, .6);
      let far = rockTap(i.wp.yxz*.17+vec3f(3.1,5.7,1.3), b.yxz, dx.yxz*.17, dy.yxz*.17, vec2f(1./8.6,-1./6.4), 0).rgb*2.5;
      let plum = smoothstep(.4,.62,mass+.25*(vein-.5));
      alb = ph.col*mix(vec3f(1.),far,.6)*mix(vec3f(.62),vec3f(1.2,1.16,1.22),ash)*mix(vec3f(1.),vec3f(1.3,.76,1.05),plum); n = ph.n; rough = mix(.5,.74,ash);
    } else if (photo) {
      let ph = boneFace(i.wp*1.3, rockBlend(n), dx*1.3, dy*1.3, n, .7);
      let plum = smoothstep(.35,.85,n.z+.5*(vein-.5))*smoothstep(.3,.55,mass);
      alb = ph.col*mix(vec3f(1.),vec3f(1.5,.72,1.05),plum); n = ph.n; rough = .42;
    } else { n = normalize(n+vec3f(slope*.105,band*.075)); }
    var inner = vec3f(0.); var open = select(1.,smoothstep(.2,.8,length(i.n)),i.stone == 1u); let hollow = .12+.88*open;
    if (i.stone > 1u) {
      let flat = normalize(i.n); let scale = 1.35/(.7+.6*f32(i.stone-1u));
      let pit = combPit(i.wp*scale); let o = pit.xyz - flat*dot(pit.xyz,flat);
      let size = .43; let off = length(pit.xyz); let aa = span*scale*.8+.02;
      let near = 1.-smoothstep(.25,.9,span*scale);
      let hole = (1.-smoothstep(size-.05-aa,size-.02+aa,off))*near;
      let rim = smoothstep(size-.1,size,off)*(1.-smoothstep(size,size+.16,off))*near;
      let back = o - (v-flat*dot(v,flat))*.34/max(dot(v,flat),.35);
      let core = exp(-dot(back,back)*9.)*step(.62,pit.w);
      n = normalize(n + normalize(o+flat*.001)*(rim*.75 - hole*1.1));
      inner = vec3f(.2,.035,.42)*hole*(core+.04);
      alb *= mix(1.,.16,hole)*(1.+.35*rim); open = 1.-.8*hole; rough = mix(rough,.8,hole);
    }
    let sh = groundShadow(i.wp,n);
    let light = lit(alb,n,v,rough,.08,sh,open)*select(1.,hollow,i.stone == 1u) + inner;
    let edge = open*pow(1.-clamp(dot(n,v),0.,1.),3.);
    let c = light + vec3f(.016,.022,.053)*edge*(.4+.6*sh);
    let low = smoothstep(2.,21.,-i.wp.z);
    let fog = smoothstep(48.,380.,dist)*.76;
    return vec4f(mix(haze(c,i.wp),mix(F.pfog.rgb,F.pdeep.rgb,low*.68),max(fog,low*.83)),1.);
  }
  if (F.sty.x == 3.) {
    let stack = i.stone != 0u;
    let dx = dpdx(i.wp); let dy = dpdy(i.wp);
    let area = sqrt(length(cross(dx,dy)));
    let span = mix(area,max(length(dx),length(dy)),select(.34,0.,stack)) / F.detail.x;
    let q = i.wp*select(vec3f(.15,.15,.22),vec3f(.85,.85,.23),stack);
    let mottle = n3(q*.35);
    let veins = n3(q+mottle*3.);
    var grit = 0.;
    var scale = .68;
    for (var k = 0; k < 2+basinDetail; k++) {
      let keep = 1.-smoothstep(.2,.8,span*scale);
      if (keep <= 0.) { break; }
      grit += keep*(n3(i.wp*scale+veins*2.)-.5);
      scale *= 2.67;
    }
    let stain = smoothstep(.39,.66,mottle*.55+veins*.45+grit*.17);
    let bronze = mix(vec3f(.062,.029,.017),vec3f(.27,.115,.045),veins);
    let oxide = mix(vec3f(.016,.054,.042),vec3f(.055,.185,.126),mottle);
    let wet = smoothstep(1.,5.,-i.wp.z+mottle*2.)*smoothstep(.75,.99,n.z);
    let flakes = noiseGrad(p*1.35+veins*1.6);
    let crust = smoothstep(.47,.81,flakes.x+.24*grit)*(1.-smoothstep(.15,.55,span));
    var alb = mix(bronze,oxide,stain)*max(.28,1.+.64*grit);
    var rough = .54+.32*stain;
    var sheen = 0.; var metal = select(0.,.48*(1.-stain),stack);
    if (!stack) {
      // Fractured crust, with fine relief filtered before shading.
      var slope = vec2f(0.);
      let relief = 1.-smoothstep(.18,1.35,span);
      var chips = 0.;
      var uv = p*.42+veins;
      var freq = .42;
      var axis = mat2x2f(1.,0.,0.,1.);
      let turn = mat2x2f(.8,.6,-.6,.8);
      for (var k = 0; k < 3+basinDetail; k++) {
        let weight = 1.-smoothstep(.16,.68,span*freq);
        if (weight <= 0.) { break; }
        let layer = noiseGrad(uv);
        let e = layer.x-.5;
        let ridge = sqrt(e*e+.004);
        chips += weight*(ridge-.19);
        slope += (layer.yz*axis)*(weight*e/ridge);
        axis = turn*axis; uv = turn*uv*2.35+13.; freq *= 2.35;
      }
      let bed = i.wp.z+2.7*veins+.48*grit;
      let ledge = .5+.5*sin(bed*4.2+mottle*7.);
      let seam = smoothstep(.73,.98,ledge)*(1.-smoothstep(.08,.38,span));
      let rock = mix(bronze*.58,oxide,stain)*(.91+.42*seam);
      let growth = smoothstep(.29,.69,mottle*.64+veins*.36+.19*grit-.27*chips);
      let moss = mix(vec3f(.079,.055,.028),vec3f(.19,.235,.072),growth);
      let exposed = smoothstep(.08,.38,1.-n.z+.21*chips+.14*grit);
      let soil = mix(moss,rock,max(exposed,.7*crust));
      let depth = abs(i.wp.z+4.5);
      sheen = (1.-smoothstep(.006,.22,depth))*smoothstep(.95,.999,n.z);
      let shore = (1.-smoothstep(.04,.44,depth+.14*grit))*(1.-sheen);
      alb = mix(soil,oxide*.69,wet*.73)*clamp(.97+(.36*grit-.53*chips)*relief,.28,1.55);
      alb = mix(alb,vec3f(.19,.24,.135),shore*.64);
      alb = mix(alb,vec3f(.018,.069,.056),sheen);
      n = normalize(mix(n+vec3f(.16*slope*relief,0.),vec3f(0.,0.,1.),sheen));
      rough = mix(.9-.35*wet,.29,sheen);
    } else if (basinDetail == 2 && F.detail.w > .5) {
      let ph = copperFace(i.wp*1.9, rockBlend(n), dx*1.9, dy*1.9, n, .42);
      alb = ph.col; n = ph.n; metal = .4*(1.-smoothstep(.6,1.,alb.g/max(alb.r,.001))); rough = .84-.6*metal;
    } else {
      n = normalize(n+vec3f(vec2f(.28*grit,.25*(veins-.5))-flakes.yz*crust*.37,0.));
    }
    let sh = groundShadow(i.wp,n);
    let c = lit(alb,n,v,rough,metal,sh,1.)
      + F.pfog.rgb*sheen*(.09+.57*pow(1.-clamp(dot(n,v),0.,1.),5.));
    let fog = smoothstep(45.,395.,dist)*(.03+.14*smoothstep(-3.,9.,-i.wp.z));
    let sunward = .5-.5*dot(v.xy,F.sun.xy)/max(length(v.xy)*length(F.sun.xy),1e-4);
    let air = F.pfog.rgb*mix(vec3f(.9),vec3f(1.9,1.8,1.75),sunward*sunward*sunward);
    return vec4f(mix(haze(c,i.wp),air,fog),1.);
  }
  if (F.sty.x == 1.) {
    let dx = dpdx(i.wp); let dy = dpdy(i.wp);
    let footprint = max(length(dx),length(dy)) / F.detail.x;
    let face = normalize(cross(dy,dx));
    let stone = i.stone != 0u;
    n = normalize(mix(n,face*sign(dot(face,n)),select(.26,.86,stone)));
    var steep = 0.;
    if (basinDetail == 2 && F.detail.w > .5) { steep = select(1.-smoothstep(.6,.84,n.z),1.,stone); }
    var soil = vec3f(0.); var relief = vec3f(0.);
    var ember = vec3f(0.);
    if (basinDetail == 2 && F.detail.w > .5) {
      /* basalt photo, on the ground in outcrops through drifted ash */
      let near = 1.-smoothstep(.02,.14,footprint);
      let swell = noiseGrad(p*.21+4.); let fine = noiseGrad(p*2.7);
      var bare = steep;
      if (!stone) { bare = max(steep,smoothstep(.5,.66,.62*vnoise(p*.052+3.)+.38*swell.x+.9*(1.-n.z)+.05*(fine.x-.5))); }
      soil = cinderAsh*(.8+.3*swell.x+.2*(fine.x-.5)*near);
      relief = normalize(n-vec3f(swell.yz*.05+fine.yz*.05*near,0.));
      if (bare > 0.) {
        let ph = rockRelief(i.wp, rockBlend(n), dx, dy, n, 1.);
        let grain = 1.+.7*(n3(i.wp*7.)-.5)*near;
        /* ash stays in the hollows of the stone */
        let low = 1.-smoothstep(.25,.8,dot(ph.col,vec3f(.33)));
        let ash = select(low*.75*(1.-steep),smoothstep(.72,.98,n.z)*smoothstep(.3,.7,n3(i.wp*.6))*.6,stone);
        soil = mix(soil,mix(ph.col*grain*vec3f(.092,.05,.035),cinderAsh,ash),bare); relief = mix(relief,ph.n,bare);
      }
      if (!stone) {
        /* scree at the foot of stones and barriers */
        let scree = (1.-smoothstep(.5,7.,i.shore+5.*(vnoise(p*.45)-.5)))*.95+.12*smoothstep(.55,.8,vnoise(p*.16+9.));
        let clearly = 1.-smoothstep(.05,.3,footprint);
        if (scree > .02) {
          soil *= 1.-.35*scree;
          if (clearly > 0.) {
            for (var k = 0; k < 2; k++) {
              let f = select(1.15,3.1,k == 1); let g = pebbles(p*f+f32(k)*5.3,scree*.8);
              let on = g.y*clearly;
              soil = mix(soil,vec3f(.085,.05,.037)*g.x,on); relief = mix(relief,normalize(n-vec3f(g.zw*.75,0.)),on);
            }
          }
        }
        /* embers in the cracks of remote plates */
        let wild = smoothstep(20.,32.,i.shore)*smoothstep(.56,.68,vnoise(p*.024+21.));
        if (wild > 0.) {
          let e = plateEdge(p*.13+.3*(vec2f(swell.x,vnoise(p*.4+8.))-.5));
          let w = .02+footprint*.13; let line = (1.-smoothstep(w*.4,w,e))*.02/w;
          soil *= 1.-.7*wild*(1.-smoothstep(.02,.16,e));
          ember = wild*(line*vec3f(3.2,.52,.045)*(.35+1.2*swell.x)+.11*exp(-e*18.)*vec3f(1.,.15,.015));
        }
      }
    } else { let ground = cinderGround(i.wp,n,footprint,stone); soil = ground.col; relief = ground.normal; }
    n = normalize(relief);
    let ao = mix(.62,1.,smoothstep(-6.,1.,i.wp.z));
    let c = lit(soil,n,v,.83,0.,groundShadow(i.wp,n),ao)+ember;
    let air = smoothstep(80.,490.,dist)*.72;
    return vec4f(mix(haze(c,i.wp),F.pfog.rgb,air),1.);
  }
  if (F.sty.x == 2.) {
    let wx = dpdx(i.wp); let wy = dpdy(i.wp);
    let face = normalize(cross(wy, wx));
    let crystal = i.stone != 0u; let photo = basinDetail == 2 && F.detail.w < -.5;
    if (crystal) { n = face * sign(dot(face,n)); }
    let footprint = max(length(dpdx(i.wp)),length(dpdy(i.wp)));
    let grain = 1. - smoothstep(.025,.25,footprint);
    let frost = n3(i.wp * vec3f(.28,.28,.13));
    let bend = vec2f(vnoise(p*.047),vnoise(p*.053+23.))-.5;
    let field = p+8.*bend;
    let drift = .72*fbm(field*.077 + frost*.18)+.28*vnoise(field*.153+13.)+.02;
    let powder = mix(.47,fbm(field*.48+drift*2.),1.-smoothstep(.15,.85,footprint));
    var crust = vec3f(0.);
    if (n.z > .55) { crust = snowCrust(p,footprint); }
    let snow = smoothstep(.55,.93,n.z) * smoothstep(.31,.43,drift + .23*(powder-.5) + .16*crust.x + select(0.,.13,crystal));
    let fleck = (vnoise(p*9.) + vnoise(p*31.) - 1.) * grain;
    let plane = select(p,vec2f(p.x+p.y,i.wp.z),crystal);
    let seam = abs(vnoise(plane*.22 + frost*.15) - .5);
    let width = .004 + .14*footprint;
    let vein = (1.-smoothstep(0.,width,seam)) * (.004/width);
    var ice = mix(vec3f(.075,.17,.22),vec3f(.27,.42,.46),frost) + vec3f(.38,.47,.49)*vein;
    if (photo) {
      if (crystal && snow < .996) {
        let ph = iceFace(i.wp, rockBlend(n), wx, wy, n, iceMilk(i.wp), 1.);
        ice = ph.col; n = normalize(mix(ph.n, n, snow));
      } else if (snow < .97) {
        let a = iceGround(i.wp, rockBlend(n), wx, wy);
        ice = mix(vec3f(.27,.34,.34),a.rgb,.75) * mix(.8,1.1,smoothstep(.2,.75,a.a)) * vec3f(.72,.9,.95);
      }
    } else if (crystal) {
      let slab = vec2f(dot(p,vec2f(.83,.56)),i.wp.z);
      let rime = fbm(slab*vec2f(.63,.39) + frost);
      let streak = fbm(slab*vec2f(3.2,.27) + .42*rime);
      let fissure = 1.-smoothstep(.005,.045,abs(rime+.15*streak-.51));
      let milk = smoothstep(.34,.74,rime*.74+streak*.26+.17*n.z);
      ice = mix(ice*vec3f(.72,1.,.92),vec3f(.65,.73,.75),milk);
      ice *= 1. + (.34*streak-.17-.29*fissure) * (1.-smoothstep(.15,.8,footprint));
    }
    let hollow = clamp(1. + .8*crust.x,.66,1.12);
    let alb = mix(ice,vec3f(.7,.76,.81) * (.81 + .18*drift + .18*powder + .26*fleck) * hollow,snow);
    let sh = groundShadow(i.wp,n);
    n = normalize(n - vec3f(crust.yz,0.) * snow);
    var c = lit(alb,n,v,mix(.26,.94,snow),0.,sh,1.);
    c += ice * (.26 + .42*pow(max(0.,1.-abs(dot(n,v))),3.)) * (1.-snow);
    if (crystal) { c += ice * (.36 + .42*frost) * select(1.,.55,photo) * (1.-snow); }
    if (snowGlints) {
      let dx = dpdx(p); let dy = dpdy(p); let fade = 1. - smoothstep(70.,170.,dist/F.detail.x);
      let sunlit = max(snow,select(0.,(.45 + .4*frost)*smoothstep(.8,.97,dot(n,normalize(F.sun.xyz+v))),crystal && snowGlintsAll))*sh*sh*fade * smoothstep(.08,.3,dot(n,F.sun.xyz));
      if (sunlit > .01) {
        var g = 0.;
        if (crystal && snowGlintsAll && snow < .5) { g = snowSpark(i.wp,wx,wy,n,n,v); } else { g = (1. + .9*pow(1.-max(dot(n,v),0.),2.)) * snowGlint(p,dx,dy,footprint,n,normalize(F.sun.xyz+v)); }
        c += F.sunCol.rgb * 16. * sunlit * g;
      }
    }
    c *= .38 + .62*smoothstep(-18.,-3.,i.wp.z);
    let air = .52 * smoothstep(90.,460.,dist);
    return vec4f(mix(haze(c,i.wp),F.pfog.rgb,air),1.);
  }
  /* sand flat, rock steep */
  let big = fbm(p * .012); let fine = fbm(p * .35);
  let near = 1. - smoothstep(40., 160., dist / F.detail.x);
  let photo = basinDetail == 2 && F.detail.w > .5;
  /* near sand ripples */
  var rp = vec2f(0.); var rip = 0.;
  if (!photo) {
    rp = p * mat2x2f(.8, -.6, .6, .8) + vec2f(fbm(p * .05) * 9., 0.);
    rip = sin(rp.x * 3.1) * near * .09;
  }
  if (!photo && F.soil.w > .5) {
    let phase = rp.x * 10. + 4. * vnoise(p * .45);
    let fade = (1. - smoothstep(1., 3., fwidth(phase))) * (1. - smoothstep(8., 42., dist / F.detail.x));
    rip = sin(phase) * fade * .035;
  }
  let steep = 1. - smoothstep(.62, .80, n.z);
  if (F.soil.w > .5) {
    let face = normalize(cross(dpdy(i.wp), dpdx(i.wp)));
    n = normalize(mix(n, face * sign(dot(face,n)), steep * .62));
  }
  if (!photo) { n = normalize(n + vec3f(.8, -.6, 0.) * rip * (1. - steep) + vec3f(vnoise(p * 2.1) - .5, vnoise(p * 2.1 + 31.) - .5, 0.) * .22 * near); }
  let sand = mix(vec3f(.52, .25, .13), vec3f(.70, .40, .21), big) * (.86 + .28 * fine);
  var band = .5;
  if (!photo) { band = mix(.5, .5 + .5 * sin(i.wp.z * .9 + fbm(p * .03) * 9.), 1. - smoothstep(150., 500., dist / F.detail.x)); }
  let rock = mix(vec3f(.27, .12, .085), vec3f(.48, .22, .13), band) * (.75 + .5 * fine);
  var alb = mix(sand, rock, steep) * F.soil.rgb;
  var rough = .95;
  if (F.soil.w > .5) {
    let footprint = max(length(dpdx(p)), length(dpdy(p)));
    var base = vec3f(0.);
    if (photo) {
      let s = windSand(p, dpdx(p), dpdy(p));
      base = s[0];
      n = normalize(n - s[1] * (1. - steep));
    } else {
      let wave = ochreRipples(p, footprint);
      base = ochreSand(p, ochreGrain(p, 1. - smoothstep(.05, .22, footprint)), wave.x);
      n = normalize(n + vec3f(.8,.6,0.) * wave.y * .2 * (1. - steep));
    }
    alb = mix(base * select(1. + .14 * (big - .5), 1., photo), rock * F.soil.rgb, steep);
    rough = .92;
  }
  /* scattered stones */
  if (!photo) { let st = smoothstep(.84, .9, vnoise(p * 3.3)) * near; alb = mix(alb, vec3f(.24, .13, .09), st * .5); }
  if (basinDetail > 0 && F.soil.w > .5) {
    /* Vary the sediment seams in world space, including on vertical cuts. */
    let q = vec2f(dot(p, vec2f(.71,.64)), i.wp.z);
    var erosion = 0.;
    if (!photo) {
      erosion = fbm(q * vec2f(.48, .17) + big * 4.);
      let seam = q.y + big * 4. + erosion * .9;
      let bed = .5 + .5 * sin(seam * 2.8 + sin(seam * .65));
      let ledge = smoothstep(.65,.94,bed) * (1. - smoothstep(85.,250.,dist / F.detail.x));
      let stone = mix(vec3f(.32,.115,.058), vec3f(.68,.35,.19), erosion + ledge * .24);
      alb = mix(alb, stone, steep * .78);
      alb *= 1. + (erosion - .5) * .46 * steep;
    }
    if (!photo) {
      let phase = rp.x * 19. + fine * 5.;
      let ripple = sin(phase) * (1. - smoothstep(1., 3., fwidth(phase))) * (1. - smoothstep(5.,24.,dist / F.detail.x));
      n = normalize(n + vec3f(.8,-.6,0.) * ripple * .025 * (1. - steep));
    }
    if (basinDetail == 2 && !photo) {
      let grain = vnoise(q * vec2f(3.1, 8.) + erosion * 6.);
      let cracks = 1. - smoothstep(.015,.085,abs(vnoise(q * vec2f(1.3,.46) + grain * .11) - .48));
      let close = 1. - smoothstep(20.,76.,dist / F.detail.x);
      alb *= 1. + close * mix((vnoise(p * 6.) - .5) * .18, (grain - .5) * .34 - cracks * .23, steep);
      n = normalize(n + vec3f(0.,0.,(grain - .5) * .33 * steep * close));
    }
  }
  if (basinDetail > 0 && F.soil.w > .5) {
    let dx = dpdx(i.wp); let dy = dpdy(i.wp);
    if (i.stone == 1u) {
      /* Area is less sensitive to grazing angles than the longest pixel axis. */
      let footprint = sqrt(length(cross(dx,dy))) / F.detail.x;
      let base = normalize(i.n);
      let face = normalize(cross(dy,dx));
      n = normalize(mix(base, face * sign(dot(face,base)), select(.54,.2,photo)));
      if (photo) {
        let ph = rockRelief(i.wp, rockBlend(base), dx, dy, n, 1.);
        n = ph.n;
        let col = vec3f(.205,.073,.037) * ph.col;
        let light = lit(col, n, v, .93, 0., groundShadow(i.wp,n), 1.);
        return vec4f(haze(light + col * vec3f(.24,.17,.12), i.wp), 1.);
      }
      let mat = sandstone(i.wp, footprint);
      let relief = 1. - smoothstep(.035,.56,footprint);
      if (basinDetail == 2 && relief > 0.) {
        let dh = vec2f(sandstone(i.wp + dx, footprint).a, sandstone(i.wp + dy, footprint).a) - mat.a;
        let a = cross(dy,n); let b = cross(n,dx);
        let det = dot(dx,a);
        let slope = (dh.x * a + dh.y * b) * sign(det) / max(abs(det), .0000001);
        n = normalize(n - slope * relief / max(1.,length(slope)));
      }
      let light = lit(mat.rgb, n, v, .91, 0., groundShadow(i.wp,n), 1.);
      return vec4f(haze(light + mat.rgb * vec3f(.24,.17,.12), i.wp), 1.);
    }
    if (photo && steep > .02) {
      let ph = rockRelief(i.wp, rockBlend(normalize(i.n)), dx, dy, n, steep);
      alb = mix(alb, vec3f(.313,.132,.074) * ph.col, steep);
      n = ph.n;
    }
  }
  let sh = groundShadow(i.wp, n);
  var c = lit(alb, n, v, mix(rough, .8, steep), 0., sh, 1.);
  if (F.soil.w > .5 && F.pano.x > 0.) {
    let strata = .5 + .5 * sin(i.wp.z * 5. + big * 14. + fine * 1.4);
    c *= mix(vec3f(1.), vec3f(.66,.53,.58) * select(.8 + .26 * strata, .93, basinDetail == 2 && F.detail.w > .5), steep);
    c *= .38 + .62 * smoothstep(-16., -2., i.wp.z);
    if (basinDetail > 0) { c += alb * vec3f(.19,.135,.11) * steep; }
  }
  return vec4f(haze(c, i.wp), 1.);
}`;

// Rasterize short strips in world space, independently of road tessellation.
const PRINT_WGSL = FRAME_WGSL + /*wgsl*/`
struct Strip { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) data: vec3f, @location(2) slide: f32 };
@vertex fn vs(@builtin(vertex_index) id: u32, @location(0) a: vec4f, @location(1) b: vec4f, @location(2) info: vec4f) -> Strip {
  let t = f32(id >> 1u);
  let side = f32(id & 1u)*2.-1.;
  let axis = b.xy-a.xy;
  let len = max(.001,length(axis));
  let p = mix(a.xyz,b.xyz,t);
  let xy = p.xy + (vec2f(-axis.y,axis.x)*a.w*side + axis*(t-.5)*.064)/len;
  let clip = (printUV(xy)-.5)*vec2f(2.,-2.);
  return Strip(vec4f(clip,0.,1.),vec2f(side,b.w+(t-1.)*len),vec3f(info.xy,p.z),info.z);
}
@fragment fn fs(i: Strip) -> @location(0) vec4f {
  let x = abs(i.uv.x);
  let belt = i.data.x > .5;
  let phase = i.uv.y * select(4.5,6.,belt) + select(x*.52,0.,belt);
  let lug = smoothstep(.1,.32,abs(fract(phase)-.5));
  let groove = select(smoothstep(.04,.18,x),1.,belt);
  let ink = (.24 + .62*mix(lug*groove,1.,smoothstep(.2,.6,i.slide)) + .14*smoothstep(.68,.86,x)) * (1.-smoothstep(.79,1.,x));
  return vec4f(1.,i.data.z,0.,ink*i.data.y);
}`;

// The road and the airborne spray sample the same deposits.
const LOOSE_WGSL = /*wgsl*/`
fn shoulderDust(p: vec2f,x: f32,hw: f32) -> f32 {
  return smoothstep(hw * .55, hw, abs(x) + fbm(p * .15) * 3. - 1.5);
}
fn snowWind(p: vec2f) -> vec2f {
  return vec2f(p.x * .9 + p.y * .43, p.y * .9 - p.x * .43);
}
fn snowCover(p: vec2f,x: f32,hw: f32) -> f32 {
  let wq = snowWind(p);
  let drift = smoothstep(.56, .74, fbm(vec2f(wq.x * .05, wq.y * .5) + 60.));

  return max(shoulderDust(p,x,hw),drift*.8);
}
fn greenHeap(p: vec2f,x: f32,s: f32,hw: f32) -> f32 {
  let zone = smoothstep(.56, .68, fbm(vec2f(s * .022, 3. + sign(x) * 5.)));
  return smoothstep(.5, .6, smoothstep(hw - 3.2, hw - .4, abs(x) + (fbm(vec2f(s * .3, x * .25) + 21.) - .5) * 2.6) * zone + (vnoise(p * 3.3) - .5) * .12);
}
fn roadWear(x: f32,s: f32,hw: f32) -> f32 {
  return exp(-pow((abs(x) - hw * .34) / (hw * .2), 2.)) * (.45 + .55 * fbm(vec2f(x * .6, s * .04)));
}
fn sandCover(p: vec2f,x: f32,s: f32,hw: f32,wear: f32,fine: f32,pm: f32,crossing: f32,depositDepth: f32) -> vec3f {
  let eg = smoothstep(hw - 3.6, hw - .3, abs(x));
  /* sand: tongues from the edges, thin drifts across */
  let base = fbm(vec2f(x * .3 + 3., s * .055)) * .65 + vnoise(p * .13 + 7.) * .35 + eg * .5 - wear * .3;
  let sf = select(base,max(base,depositDepth),depositDepth > 0.);
  let tongue = smoothstep(.36, .5, sf + (vnoise(p * 5.) - .5) * .1 * fine) * (1. - crossing * .5);
  /* scattered grains round the sand's edge, thin streaks across */
  let speck = smoothstep(.62, .8, vnoise(p * 23.) + (sf - .36) * 3.2) * smoothstep(.2, .36, sf) * (1. - smoothstep(.02, .08, pm));
  let drift = max(smoothstep(.6, .82, vnoise(vec2f(x * .2 + s * .06, s * .8))) * .32 * (1. - wear) * fine, speck * .8);
  return vec3f(sf,tongue,drift);
}
fn ashCover(p: vec2f,x: f32,s: f32,hw: f32,wear: f32,fine: f32,crossing: f32) -> vec2f {
  let eg = smoothstep(hw - 3.4, hw - .4, abs(x));
  let ash = smoothstep(.56, .74, fbm(vec2f(x * .42 + 3., s * .055)) + (vnoise(p * 5.) - .5) * .12 * fine + eg * .3 - wear * .3) * (1. - crossing * .5);
  let streak = smoothstep(.62, .8, vnoise(vec2f(x * 3., s * .12))) * .35 * (1. - wear) * fine;
  return vec2f(ash,streak);
}`;

// ---- road
const COPPER_WGSL = /*wgsl*/`
fn colh(p: vec2f) -> vec2f { return fract(sin(vec2f(dot(p, vec2f(127.1, 311.7)), dot(p, vec2f(269.5, 183.3)))) * 43758.5453) * .76 + .12; }
struct Plates { alb: vec3f, rough: f32, metal: f32, joint: f32, grain: f32, fine: f32, tilt: vec3f };
/* riveted bronze plates with patina: the copper road and the underside of its bridges */
fn platesVerdi(x: f32, s: f32, hw: f32, p: vec2f, plain: f32, px: f32, ps: f32, qx: vec2f, qy: vec2f) -> Plates {
  let row = floor(x / 2.3 + .5); let u = s / 3.6 + row * .5; let pid = vec2f(floor(u), row);
  let fu = (fract(u) - .5) * 3.6; let fx = x - row * 2.3;
  let ed = min(1.8 - abs(fu), 1.15 - abs(fx));
  let rr = colh(pid + 3.1); let r1 = rr.x; let r2 = rr.y;
  /* fade fine detail by pixel footprint */
  let fine = 1. - smoothstep(.05, .22, min(px, ps));
  let grain = mix(.5, vnoise(p * 11.) * .5 + vnoise(p * 37.) * .5, fine);
  /* plate seams */
  let joint = max(lineCover(1.8 - abs(fu), .024, vec2f(0., 1.), qx, qy), lineCover(1.15 - abs(fx), .024, vec2f(1., 0.), qx, qy));
  let rv = min(length(vec2f(abs(abs(fu) - 1.58), abs(abs(fx) - .93))), min(length(vec2f(abs(abs(fu) - .53), abs(abs(fx) - .93))), length(vec2f(abs(abs(fu) - 1.58), abs(fx)))));
  let rivet = (1. - smoothstep(.05, .065 + max(px, ps), rv)) * fine;
  /* patina */
  let pat = smoothstep(.6, .67, fbm(p * .3 + 11.) + (vnoise(p * 2.7) - .5) * .11 + (vnoise(p * 8.) - .5) * .07 + (1. - smoothstep(0., .45, ed)) * .26 + (r2 - .5) * .2);
  let wear = exp(-pow((abs(x) - hw * .34) / (hw * .2), 2.)) * (.45 + .55 * fbm(vec2f(x * .6, s * .04)));
  let pa = clamp(pat * (1. - wear * .85), 0., 1.) * (1. - plain * .6);
  var alb = mix(vec3f(.085, .05, .032), vec3f(.23, .135, .07), r1) * (.72 + .56 * grain);
  alb = mix(alb, vec3f(.40, .225, .105), wear * .45);
  alb = mix(alb, mix(vec3f(.05, .17, .14), vec3f(.16, .34, .27), vnoise(p * 2.6 + 3.)) * (.78 + .44 * grain), pa * .9);
  var rough = mix(mix(.55, .7, r2) - wear * .1, .92, pa); var metal = .3 * (1. - pa);
  alb *= 1. - .78 * joint; alb = mix(alb, vec3f(.34, .19, .09) * (.8 + .4 * grain), rivet * (1. - joint) * (1. - pa * .5));
  /* green streaks off seams */
  alb = mix(alb, vec3f(.16, .36, .28), smoothstep(.55, .9, vnoise(vec2f(x * 7., s * .35))) * (1. - smoothstep(.0, .6, 1.8 - abs(fu) + step(0., -fu) * 9.)) * .35 * (1. - wear));
  let tilt = vec3f(r1 - .5, r2 - .5, 0.) * .05 * fine + vec3f(fu / 1.8, fx / 1.15, 0.) * .03 * fine * (1. - smoothstep(.0, .35, ed)) + vec3f(vnoise(p * 14.) - .5, vnoise(p * 14. + 13.) - .5, 0.) * (.05 + .12 * pa) * fine;
  return Plates(alb, rough, metal, joint, grain, fine, tilt);
}
`;
const ROAD_WGSL = FRAME_WGSL + COPPER_WGSL + LOOSE_WGSL + OCHRE_SAND_WGSL + SNOW_GLINT_WGSL + CINDER_GROUND_WGSL + /*wgsl*/`
struct VO { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) uvk: vec3f, @location(3) wm: vec2f };
/* uvk: across -1..1, m from start, curvature. wm: half width, 1 at crossings */
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) uvk: vec3f, @location(3) wm: vec2f) -> VO { return VO(F.vp * vec4f(p, 1.), p, n, uvk, wm); }
fn band(x: f32, w: f32, px: f32) -> f32 { return 1. - smoothstep(w - px, w + px, abs(x)); }
/* coverage of a small shape at q = 0. sharp: up close, r: half sizes, area: share of the r box. y: 1 below a pixel */
fn spotCover(q: vec2f, r: vec2f, area: f32, sharp: f32, dx: vec2f, dy: vec2f) -> vec2f {
  let k = smoothstep(.5, 1.5, max(max(abs(dx.x), abs(dy.x)) / r.x, max(abs(dx.y), abs(dy.y)) / r.y));
  if (k <= 0.) { return vec2f(sharp, 0.); }
  return vec2f(mix(sharp, area * lineCover(q.x, r.x, vec2f(1., 0.), dx, dy) * lineCover(q.y, r.y, vec2f(0., 1.), dx, dy), k), k);
}
fn discCover(q: vec2f, r: f32, dx: vec2f, dy: vec2f) -> vec2f {
  let l = length(q);
  return spotCover(q, vec2f(r), .785, lineCover(l, r, q / max(l, .0001), dx, dy), dx, dy);
}
/* centre stud: a diamond .17 by .55 */
fn studCover(q: vec2f, dx: vec2f, dy: vec2f) -> vec2f {
  let g = vec2f(select(-1., 1., q.x > 0.) / .17, select(-1., 1., q.y > 0.) / .55); let k = length(g);
  return spotCover(q, vec2f(.17, .55), .5, lineCover(dot(q, g) / k, 1. / k, g / k, dx, dy), dx, dy);
}
/* direction from the last nearest seam or crack found */
var<private> seamDir: vec2f;
/* Voronoi basalt columns. x: edge distance, yz: cell id */
fn cols(p: vec2f) -> vec3f {
  let ip = floor(p); let fp = fract(p);
  var md = 8.; var mr = vec2f(0.); var mg = vec2f(0.);
  for (var j = -1; j <= 1; j++) { for (var k = -1; k <= 1; k++) {
    let g = vec2f(f32(k), f32(j)); let r = g + colh(ip + g) - fp; let d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  } }
  var bd = 8.;
  for (var j = -2; j <= 2; j++) { for (var k = -2; k <= 2; k++) {
    let g = mg + vec2f(f32(k), f32(j)); let r = g + colh(ip + g) - fp; let e = r - mr;
    if (dot(e, e) > .0001) { let u = normalize(e); let d = dot(.5 * (mr + r), u); if (d < bd) { bd = d; seamDir = u; } }
  } }
  return vec3f(bd, ip + mg);
}
/* style 1 road: basalt columns, ember studs, fang kerbs, lit start line */
fn roadCinder(i: VO) -> vec4f {
  var n = normalize(i.n); let v = normalize(F.eye.xyz - i.wp); let dist = distance(F.eye.xyz, i.wp);
  let hw = i.wm.x; let x = i.uvk.x * hw; let s = i.uvk.y; let len = F.trk.x;
  let px = max(fwidth(x), .002); let ps = max(fwidth(s), .002);
  let p = i.wp.xy;
  let hx = cols(vec2f(x, s) / 1.25);
  let rr = colh(hx.yz + 5.3); let r1 = rr.x; let r2 = rr.y;
  let grain = vnoise(p * 9.) * .5 + vnoise(p * 31.) * .5;
  let qx = dpdx(vec2f(x, s)); let qy = dpdy(vec2f(x, s));
  let joint = lineCover(hx.x * 1.25, .026, seamDir, qx, qy);
  var alb = mix(vec3f(.030, .026, .031), vec3f(.066, .046, .040), r1) * (.72 + .56 * grain);
  let crust = smoothstep(.5, .78, fbm(p * .22 + 7.)); alb = mix(alb, vec3f(.15, .068, .034) * (.7 + .6 * grain), crust * .55);
  var rough = mix(.5, .72, r2) + crust * .2;
  alb *= 1. - .3 * exp(-pow(abs(x) / (hw * .42), 2.) * 2.) * (.6 + .4 * fbm(vec2f(x * .5, s * .03)));
  alb *= 1. - .8 * joint; alb *= .9 + .2 * smoothstep(0., .18, hx.x);
  let dust = shoulderDust(p,x,hw) * (1. - i.wm.y);
  alb = mix(alb, vec3f(.30, .17, .10) * (.8 + .4 * grain), dust * .5); rough = mix(rough, .95, dust * .8);
  alb *= 1. - .76 * dust * imprint(i.wp);
  var glow = joint * smoothstep(.66, .8, fbm(p * .045 + 31.)) * (1. - dust) * .8;
  /* centre studs every 6 m */
  let ds = (fract(s / 6.) - .5) * 6.; let gem = abs(x) / .17 + abs(ds) / .55;
  let sc = studCover(vec2f(x, ds), qx, qy); let stud = sc.x * (1. - i.wm.y);
  alb = mix(alb, vec3f(.3, .12, .03), stud);
  glow = mix(glow, mix(1.5 - .9 * smoothstep(.2, 1., gem), 1., sc.y), stud) + exp(-gem * gem * .22) * .16 * (1. - stud) * (1. - i.wm.y);
  let kb = smoothstep(.006, .012, abs(i.uvk.z)) * step(0., -i.uvk.z * x);
  let kerb = kb * smoothstep(hw - 1.5 - px, hw - 1.5 + px, abs(x)) * (1. - smoothstep(hw - .12 - px, hw - .12 + px, abs(x)));
  let ku = (abs(x) - (hw - 1.5)) / 1.38; let fe = ku - (.12 + abs(fract(s / 1.7) - .5) * 1.5);   /* kerb fangs */
  let fang = smoothstep(-.05, .05, fe);
  alb = mix(alb, mix(vec3f(.022, .019, .024), vec3f(.14, .058, .03) * (.65 + .7 * grain), fang), kerb * .92);
  glow = mix(glow, (1. - smoothstep(0., .1, abs(fe))) * 1.15 + fang * .05, kerb);
  let sl = min(s, len - s);
  /* start line: half the columns lit */
  let cm = (hx.yz + .5) * 1.25; let csl = min(abs(cm.y), abs(len - cm.y));
  let chk = step(csl, 1.7) * step(abs(cm.x), hw - .9) * step(sl, 4.);
  let lit1 = chk * step(.5, colh(hx.yz + 11.7).x) * (1. - joint);
  alb = mix(alb, vec3f(.016, .014, .018), chk * .7); glow *= 1. - chk;
  let pale = lit1 * (.75 + .25 * smoothstep(0., .25, hx.x));
  var arrow = 0.; var lip = 0.; var ramp = 0.;
  for (var k = 0; k < 4; k++) {
    let j = F.jmp[k / 2]; let hs = select(j.x, j.z, k % 2 == 1); let hl = select(j.y, j.w, k % 2 == 1);
    let ar = fract((s - hs) / 5. + abs(x) / (hw * 1.1));
    /* jump ramp with arrow ribs and lip seam */
    let on = step(hs, s) * step(s, hl);
    ramp = max(ramp, on * step(abs(x), hw - .9));
    arrow = max(arrow, on * (1. - smoothstep(.03, .07 + ps * .2, abs(ar - .5))) * step(abs(x), hw - 1.2));
    lip = max(lip, band(s - hl, .22, ps));
  }
  alb = mix(alb, vec3f(.014, .012, .017) * (.8 + .4 * grain), ramp * .85 * (1. - joint * .5)); rough = mix(rough, .22, ramp * .8);
  glow = glow * (1. - ramp * .7) + max(arrow * 1.3, lip * 2.2);
  let near = 1. - smoothstep(25., 90., dist / F.detail.x);
  n = normalize(n + vec3f(r1 - .5, r2 - .5, 0.) * .035 * near + vec3f(vnoise(p * 14.) - .5, vnoise(p * 14. + 13.) - .5, 0.) * .1 * near);
  let footprint = max(length(dpdx(i.wp)),length(dpdy(i.wp))) / F.detail.x;
  let spill = driftFringe(i.wp,false);
  if (spill > 0.) {
    let grit = ochreGrain(p,1.-smoothstep(.018,.064,max(px,ps)));
    let wind = vec2f(dot(p,vec2f(.8,.6)),dot(p,vec2f(-.6,.8)));
    let streak = fbm(wind*vec2f(.72,3.8));
    let scatter = (streak-.5)*.62 + (grit-.5)*.74;
    let cover = smoothstep(.02,.61,spill+scatter*(1.-smoothstep(.24,.63,spill))) * smoothstep(0.,.12,spill);
    let earth = cinderGround(i.wp,normalize(i.n),footprint,false);
    n = normalize(mix(n,earth.normal,cover));
    alb = mix(alb,earth.col*(1.-.77*imprint(i.wp)),cover);
    rough = mix(rough,.83,cover);
    glow *= 1.-cover;
  }
  let sh = groundShadow(i.wp, n);
  var c = lit(alb, n, v, rough, 0., sh, 1.) + vec3f(1., .34, .05) * glow * (.88 + .12 * sin(F.eye.w * 1.3 + s * .2)) + vec3f(1., .6, .24) * pale * .5;
  return vec4f(haze(c, i.wp), 1.);
}
/* distance to the nearest ice crack, m, one crack per cs cell */
fn icecr(p: vec2f, cs: f32, sd: f32) -> f32 {
  let q = p / cs; let ip = floor(q); var md = 9.;
  for (var j = -1; j <= 1; j++) { for (var k = -1; k <= 1; k++) {
    let g = ip + vec2f(f32(k), f32(j)); let h = colh(g + sd); let h2 = colh(g + sd + 17.3);
    let a = h2.x * 3.14159; let dir = vec2f(cos(a), sin(a)); let e = q - (g + h);
    let L = .35 + 1.1 * h2.y; let c = e - dir * clamp(dot(e, dir), -L, L); let l = length(c); if (l < md) { md = l; seamDir = c / max(l, .0001); }
  } }
  return md * cs;
}
// Feed the local deposit into the same coverage and lighting as the road.
fn driftFringe(wp: vec3f, snow: bool) -> f32 {
  var spill = 0.;
  for (var k = 0; k < 3; k++) {
    let d = F.drifts[k];
    let delta = wp - d.xyz;
    if (dot(delta.xy,delta.xy) >= 25.*d.w*d.w || abs(delta.z) >= 1.4) { continue; }
    let local = delta.xy/d.w;
    if (snow) {
      let q = snowWind(local);
      let wind = snowWind(wp.xy);
      let drift = fbm(wind*vec2f(.42,1.9)+60.);
      let edge = length(vec2f(q.x*.81,q.y)) + (.48-drift)*2.1;
      spill = max(spill,1.-smoothstep(1.38,2.88,edge));
    } else {
      let tail = max(0.,dot(local,vec2f(.8,.6)));
      let wind = vec2f(dot(wp.xy,vec2f(.8,.6)),dot(wp.xy,vec2f(-.6,.8)));
      let cinder = F.sty.x == 1.;
      let edge = length(local)-select(.14,.28,cinder)*tail + (.48-fbm(wind*vec2f(.6,1.65)))*select(1.45,2.4,cinder);
      spill = max(spill,.65*(1.-smoothstep(1.57,3.67,edge)));
    }
  }
  return spill;
}
/* style 2 road: ice sheet with cracks, frost, snow drifts, crystal studs and kerbs */
// Only the chevrons and lip are painted. Loose material covers their light.
fn jumpPaint(s: f32, x: f32, hw: f32, ps: f32) -> vec2f {
  var arrow = 0.; var lip = 0.;
  for (var k = 0; k < 4; k++) {
    let j = F.jmp[k / 2]; let hs = select(j.x, j.z, k % 2 == 1); let hl = select(j.y, j.w, k % 2 == 1);
    let ar = fract((s - hs) / 5. + abs(x) / (hw * 1.1));
    let on = step(hs, s) * step(s, hl);
    arrow = max(arrow, on * (1. - smoothstep(.03, .07 + ps * .2, abs(ar - .5))) * step(abs(x), hw - 1.2));
    lip = max(lip, band(s - hl, .22, ps));
  }
  return vec2f(arrow,lip);
}
fn roadBrine(i: VO) -> vec4f {
  var n = normalize(i.n); let v = normalize(F.eye.xyz - i.wp); let dist = distance(F.eye.xyz, i.wp);
  let hw = i.wm.x; let x = i.uvk.x * hw; let s = i.uvk.y; let len = F.trk.x;
  let px = max(fwidth(x), .002); let ps = max(fwidth(s), .002); let pw = max(px, ps);
  let p = i.wp.xy;
  let grain = vnoise(p * 9.) * .5 + vnoise(p * 31.) * .5;
  let far = smoothstep(40., 120., dist / F.detail.x);
  /* clear and milky ice */
  let deep = smoothstep(.3, .52, fbm(p * .07 + 19.));
  var alb = mix(vec3f(.25, .32, .36), vec3f(.06, .14, .2), deep) * (.88 + .24 * grain);
  /* big and fine cracks */
  let wj = warped(p, 1.3, .12, dpdx(p), dpdy(p)); let pj = wj[0];
  let d1 = icecr(pj, 7., 3.); let crackBig = lineCover(d1, .024, seamDir, wj[1], wj[2]);
  let d2 = icecr(pj, 2.6, 41.); let c2 = lineCover(d2, .009, seamDir, wj[1], wj[2]);
  let d3 = icecr(pj, 4.3, 77.); let crackFine = max(c2, lineCover(d3, .009, seamDir, wj[1], wj[2]));
  let big = crackBig * (1. - far * .6);
  let fine = crackFine * (1. - smoothstep(25., 70., dist / F.detail.x)) * .6;
  /* pale band under cracks */
  let under = (1. - smoothstep(0., .4, d1)) * (.25 + deep * .3);
  alb = mix(alb, vec3f(.34, .44, .5), under);
  alb = mix(alb, vec3f(.62, .7, .74), max(big, fine));
  let frost = smoothstep(.5, .76, fbm(p * .25 + 7.)); alb = mix(alb, vec3f(.44, .5, .54) * (.85 + .3 * grain), frost * .55);
  var rough = mix(.08, .22, deep * 0. + grain * .5) + frost * .5 + max(big, fine) * .5;
  alb *= 1. - .15 * exp(-pow(abs(x) / (hw * .42), 2.) * 2.) * (.6 + .4 * fbm(vec2f(x * .5, s * .03)));
  let paint = jumpPaint(s,x,hw,ps);
  // Reveal the blue ice beneath compacted snow, retaining the local cracks.
  let iceBelow = mix(alb, vec3f(.065,.17,.24), .56);
  let spill = driftFringe(i.wp,true);
  let dust = max(spill, snowCover(p,x,hw) * (1. - i.wm.y));
  alb = mix(alb, vec3f(.7, .76, .81) * (.9 + .2 * grain), dust * .85); rough = mix(rough, .95, dust);
  alb = mix(alb, iceBelow, dust * (1. - spill) * imprint(i.wp));
  var glow = big * smoothstep(.6, .76, fbm(p * .045 + 31.)) * (1. - dust) * .7;
  let ds = (fract(s / 6.) - .5) * 6.; let gem = abs(x) / .17 + abs(ds) / .55;
  let sc = studCover(vec2f(x, ds), dpdx(vec2f(x, s)), dpdy(vec2f(x, s))); let stud = sc.x * (1. - i.wm.y) * (1. - spill);
  alb = mix(alb, vec3f(.04, .16, .24), stud);
  glow = mix(glow, mix(1.5 - .9 * smoothstep(.2, 1., gem), 1., sc.y), stud) + exp(-gem * gem * .22) * .12 * (1. - stud) * (1. - i.wm.y);
  let kb = smoothstep(.006, .012, abs(i.uvk.z)) * step(0., -i.uvk.z * x);
  let kerb = kb * smoothstep(hw - 1.5 - px, hw - 1.5 + px, abs(x)) * (1. - smoothstep(hw - .12 - px, hw - .12 + px, abs(x)));
  let ku = (abs(x) - (hw - 1.5)) / 1.38; let fe = ku - (.12 + abs(fract(s / 1.7) - .5) * 1.5);
  let fang = smoothstep(-.05, .05, fe);
  alb = mix(alb, mix(vec3f(.04, .1, .15), vec3f(.7, .76, .81) * (.8 + .4 * grain), fang), kerb * .92);
  rough = mix(rough, mix(.1, .8, fang), kerb);
  glow = mix(glow, (1. - smoothstep(0., .1, abs(fe))) * 1.1 + fang * .03, kerb);
  /* start line: dark ice band, every other crystal lit */
  let sl = min(s, len - s);
  let chk = (1. - smoothstep(1.5 - ps, 1.5 + ps, sl)) * step(abs(x), hw - .7);
  let gx = x / 1.05; let g2 = abs(fract(gx) - .5) * 2. / .62 + abs(sl - .75) / .62;
  let cry = (1. - smoothstep(1. - 4. * pw, 1. + 4. * pw, g2)) * chk;
  let odd = step(.5, fract(floor(gx) * .5));
  alb = mix(alb, vec3f(.03, .08, .12), chk * .9); rough = mix(rough, .08, chk); glow *= 1. - chk;
  alb = mix(alb, vec3f(.3, .42, .48), cry * (1. - odd));
  let pale = cry * odd * (1.3 - .7 * smoothstep(.1, 1., g2));
  glow += max(paint.x * 1.3, paint.y * 2.2) * (1. - dust);
  let near = 1. - smoothstep(25., 90., dist / F.detail.x);
  n = normalize(n + vec3f(vnoise(p * 14.) - .5, vnoise(p * 14. + 13.) - .5, 0.) * (.015 + .1 * max(frost, dust)) * near);
  let sh = groundShadow(i.wp, n);
  var c = lit(iceTone(alb), n, v, rough, 0., sh, 1.) + vec3f(.1, .7, 1.) * glow * (.88 + .12 * sin(F.eye.w * 1.3 + s * .2)) + vec3f(.55, .9, 1.) * pale * .9;
  if (snowGlints) {
    let sunlit = max(dust, frost * .6) * (1. - imprint(i.wp)) * (1. - max(max(max(paint.x,paint.y) * (1.-dust), chk), max(kerb, stud))) * sh*sh * (1. - smoothstep(70.,170.,dist/F.detail.x)) * smoothstep(.08,.3,dot(n,F.sun.xyz));
    let qx = dpdx(p); let qy = dpdy(p); let footprint = max(length(dpdx(i.wp)),length(dpdy(i.wp)));
    if (sunlit > .01) { c += F.sunCol.rgb * 16. * (1. + .9*pow(1.-max(dot(n,v),0.),2.)) * sunlit * snowGlint(p,qx,qy,footprint,n,normalize(F.sun.xyz+v)); }
  }
  return vec4f(haze(c, i.wp), 1.);
}
/* style 3 road: riveted bronze plates, patina, worn wheel tracks, lens studs, scale kerbs */
fn roadVerdi(i: VO) -> vec4f {
  var n = normalize(i.n); let v = normalize(F.eye.xyz - i.wp); let dist = distance(F.eye.xyz, i.wp);
  let hw = i.wm.x; let x = i.uvk.x * hw; let s = i.uvk.y; let len = F.trk.x;
  let px = max(fwidth(x), .002); let ps = max(fwidth(s), .002); let pm = max(px, ps); let p = i.wp.xy;
  let row = floor(x / 2.3 + .5); let pid = vec2f(floor(s / 3.6 + row * .5), row);
  let qx = dpdx(vec2f(x, s)); let qy = dpdy(vec2f(x, s));
  let pl = platesVerdi(x, s, hw, p, i.wm.y, px, ps, qx, qy);
  var alb = pl.alb; var rough = pl.rough; var metal = pl.metal; let joint = pl.joint; let grain = pl.grain;
  /* patina heaps by barriers */
  let heap = greenHeap(p,x,s,hw) * (1. - i.wm.y);

  alb = mix(alb, mix(vec3f(.08, .15, .11), vec3f(.19, .12, .065), vnoise(p * 1.9 + 4.)) * (.55 + .9 * grain), heap * .9); rough = mix(rough, .97, heap); metal *= 1. - heap;
  alb *= 1. - .78 * heap * imprint(i.wp);
  var glow = joint * smoothstep(.7, .82, fbm(p * .05 + 31.)) * .5;
  /* centre lenses every 6 m */
  let ds = (fract(s / 6.) - .5) * 6.; let gd = length(vec2f(x, ds));
  let lc = discCover(vec2f(x, ds), .15, qx, qy); let lens = lc.x * (1. - i.wm.y); let ring = max(0., discCover(vec2f(x, ds), .22, qx, qy).x - lc.x) / max(1. - lc.x, .001) * (1. - i.wm.y);
  alb = mix(alb, vec3f(.36, .2, .09), ring); alb = mix(alb, vec3f(.05, .2, .13), lens);
  glow = mix(glow, mix(1.4 - .8 * smoothstep(0., .15, gd), .84, lc.y), lens) + exp(-gd * gd * 5.) * .14 * (1. - lens) * (1. - i.wm.y);
  let kb = smoothstep(.006, .012, abs(i.uvk.z)) * step(0., -i.uvk.z * x);
  let kerb = kb * smoothstep(hw - 1.5 - px, hw - 1.5 + px, abs(x)) * (1. - smoothstep(hw - .12 - px, hw - .12 + px, abs(x)));
  /* bend kerb: three rows of scales with lit rims */
  let ku = clamp((abs(x) - (hw - 1.5)) / 1.38, 0., 1.) * 3.; let sri = floor(ku); let srv = fract(ku);
  let su = s / .7 + sri * .5; let sf = fract(su) - .5;
  let sdr = .5 - length(vec2f(sf, min(srv - .5, 0.)));
  let scl = smoothstep(-.04, .04, sdr); let stone = h21(vec2f(floor(su), sri + 40.));
  let srw = .06 + pm * 1.5; let srim = (1. - smoothstep(0., srw, abs(sdr))) * min(1., .09 / srw);
  alb = mix(alb, mix(vec3f(.03, .05, .045), mix(vec3f(.07, .22, .17), vec3f(.19, .42, .32), stone) * (.7 + .6 * grain) * (.55 + .45 * smoothstep(0., .45, sdr)), scl), kerb * .94);
  rough = mix(rough, .75, kerb); metal *= 1. - kerb;
  glow = mix(glow, srim * (.55 + .6 * stone), kerb);
  let sl = min(s, len - s);
  let cms = (pid.x + .5 - row * .5) * 3.6; let csl = min(abs(cms), abs(len - cms));
  let chk = step(csl, 1.9) * step(abs(row * 2.3), hw - 1.4) * step(sl, 5.);
  let lit1 = chk * step(.5, colh(pid + 11.7).x) * (1. - joint);
  alb = mix(alb, mix(vec3f(.045, .03, .022), vec3f(.62, .36, .16), lit1), chk * .85); rough = mix(rough, mix(.7, .22, lit1), chk); metal = mix(metal, .7 * lit1, chk); glow *= 1. - chk;
  var arrow = 0.; var lip = 0.; var ramp = 0.;
  for (var k = 0; k < 4; k++) {
    let j = F.jmp[k / 2]; let hs = select(j.x, j.z, k % 2 == 1); let hl = select(j.y, j.w, k % 2 == 1);
    let ar = fract((s - hs) / 5. + abs(x) / (hw * 1.1));
    let on = step(hs, s) * step(s, hl);
    ramp = max(ramp, on * step(abs(x), hw - .9));
    arrow = max(arrow, on * (1. - smoothstep(.03, .07 + ps * .2, abs(ar - .5))) * step(abs(x), hw - 1.2));
    lip = max(lip, band(s - hl, .22, ps));
  }
  /* jump ramp */
  alb = mix(alb, vec3f(.52, .28, .12) * (.85 + .3 * grain), ramp * .85 * (1. - joint * .5)); rough = mix(rough, .26, ramp * .8); metal = mix(metal, .7, ramp * .8);
  glow = glow * (1. - ramp * .7) + max(arrow * 1.2, lip * 2.);
  /* plate tilt and dish, patina bumps */
  n = normalize(n + pl.tilt);
  let sh = groundShadow(i.wp, n);
  var c = lit(alb, n, v, rough, metal, sh, 1.) + vec3f(.2, 1., .62) * glow * (.88 + .12 * sin(F.eye.w * 1.3 + s * .2)) + vec3f(1., .75, .45) * lit1 * .12;
  return vec4f(haze(c, i.wp), 1.);
}
/* style 4 road: dark glass shards, ash in seams and drifts, pore kerbs */
fn roadOchre(i: VO) -> vec4f {
  var n = normalize(i.n); let v = normalize(F.eye.xyz - i.wp);
  let hw = i.wm.x; let x = i.uvk.x * hw; let s = i.uvk.y; let len = F.trk.x;
  let px = max(fwidth(x), .002); let ps = max(fwidth(s), .002); let pm = max(px, ps); let p = i.wp.xy;
  let fine = 1. - smoothstep(.05, .22, min(px, ps));
  let grain = ochreGrain(p, fine);
  /* fused slabs: cells closed round the lap */
  let nc = max(1., floor(len / 4.4)); let g = vec2f(x / 4.4, s / (len / nc)); let gi = floor(g); let gf = g - gi;
  var d1 = 9.; var cid = vec2f(0.); var own = vec2f(0.); var cen: array<vec2f, 9>;
  for (var a = -1; a <= 1; a++) { for (var b = -1; b <= 1; b++) {
    let o = vec2f(f32(a), f32(b)); let id = vec2f(gi.x + o.x, gi.y + o.y - nc * floor((gi.y + o.y) / nc));
    let c = o + colh(id + 5.7) - gf; let d = dot(c, c); let lt = d < d1; cen[(a + 1) * 3 + b + 1] = c;
    cid = select(cid, id, lt); own = select(own, c, lt); d1 = min(d1, d); } }
  /* nearest side of the cell, m */
  let size = vec2f(4.4, len / nc); let qx = dpdx(vec2f(x, s)); let qy = dpdy(vec2f(x, s)); var ed = 9.;
  for (var a = 0; a < 9; a++) {
    let e = cen[a] - own; if (dot(e, e) < .0001) { continue; }
    let u = e / size; let l = length(u); let d = dot(.5 * (cen[a] + own), e) / l;
    if (d < ed) { ed = d; seamDir = u / l; }
  }
  let rr = colh(cid + 3.1); let r1 = rr.x; let r2 = rr.y;
  let joint = lineCover(ed, .04, seamDir, qx, qy);
  let wear = roadWear(x,s,hw);
  let paint = jumpPaint(s,x,hw,ps);
  let sand = sandCover(p,x,s,hw,wear,fine,pm,i.wm.y,driftFringe(i.wp,false));
  let sf = sand.x; let tongue = sand.y; let drift = sand.z;

  /* ripples across the wind */
  let phase = ochrePhase(p);
  let reach = max(1. - smoothstep(.03, .14, pm), 1. - smoothstep(22., 55., distance(F.eye.xyz, i.wp) / F.detail.x)) * (1. - smoothstep(1.2, 3., fwidth(phase)));
  let wave = vec2f(sin(phase), cos(phase)) * reach * smoothstep(.2, .65, vnoise(p * .23 + 3.));
  var alb = mix(vec3f(.085, .04, .026), vec3f(.15, .075, .045), r1) * (.8 + .4 * grain);
  alb *= 1. + .2 * sin(sqrt(d1) * 30. + r2 * 20.) * fine * smoothstep(.3, .7, r2);
  alb = mix(alb, vec3f(.17, .09, .055), wear * .4);
  var rough = mix(.3, .5, r2) + wear * .15;
  let cover = max(max(joint, tongue * .94), drift);
  let photo = basinDetail == 2 && F.detail.w > .5;
  var sandc = vec3f(0.); var bump = vec3f(.8, .6, 0.) * wave.y * .2;
  let dx = dpdx(p); let dy = dpdy(p);
  if (photo) { if (cover > .004) { let g = windSand(p, dx, dy); sandc = g[0]; bump = -g[1]; } }
  else { sandc = ochreSand(p, grain, wave.x * tongue); }
  /* shade under the sand's rim */
  alb *= 1. - .3 * smoothstep(.26, .36, sf) * (1. - tongue);
  alb = mix(alb, sandc, cover); rough = mix(rough, .92, cover);
  alb *= 1. - .78 * max(tongue,drift) * imprint(i.wp);
  /* centre lights every 6 m */
  let ds = (fract(s / 6.) - .5) * 6.; let gd = length(vec2f(x, ds));
  let lc = discCover(vec2f(x, ds), .13, qx, qy); let lens = lc.x * (1. - i.wm.y) * (1. - tongue);
  alb = mix(alb, vec3f(.12, .05, .01), lens);
  var glow = lens * mix(1.3 - .7 * smoothstep(0., .13, gd), .81, lc.y) + exp(-gd * gd * 5.) * .12 * (1. - lens) * (1. - i.wm.y);
  /* bend kerb: pale stone teeth pointing in */
  let kb = smoothstep(.006, .012, abs(i.uvk.z)) * step(0., -i.uvk.z * x);
  let kerb = kb * smoothstep(hw - 1.5 - px, hw - 1.5 + px, abs(x)) * (1. - smoothstep(hw - .12 - px, hw - .12 + px, abs(x)));
  let ku = clamp((abs(x) - (hw - 1.5)) / 1.38, 0., 1.); let kt = abs(fract(s / 1.3) - .5) * 2.; let kw = max(px / 1.38, ps / .65) * 1.2;
  let tooth = smoothstep(-kw, kw, ku - kt - .06);
  alb = mix(alb, mix(vec3f(.045, .022, .015), mix(vec3f(.46, .31, .2), vec3f(.6, .43, .28), vnoise(p * 1.7)) * (.8 + .4 * grain), tooth), kerb * .95);
  rough = mix(rough, mix(.35, .8, tooth), kerb); glow *= 1. - kerb;
  /* start chequer */
  let sl = min(s, len - s); let chk = step(sl, 4.8) * step(abs(x), hw - 1.4);
  let cq = floor(vec2f(x / 1.2 + 64., sl / 1.2)); let lit1 = step(.5, fract((cq.x + cq.y + step(s, len * .5)) * .5 + .25));
  alb = mix(alb, mix(vec3f(.04, .02, .014), vec3f(.55, .4, .27) * (.85 + .3 * grain), lit1), chk * .9); rough = mix(rough, mix(.2, .85, lit1), chk); glow *= 1. - chk;
  glow += max(paint.x * 1.2, paint.y * 2.) * (1. - cover);
  let flat = (1. - cover) * (1. - kerb);
  n = normalize(n + vec3f(r1 - .5, r2 - .5, 0.) * .06 * fine * flat + vec3f(vnoise(p * 12.) - .5, vnoise(p * 12. + 13.) - .5, 0.) * .14 * (1. - flat) * fine * select(1., 1. - tongue, photo) + bump * tongue);
  let sh = groundShadow(i.wp, n);
  var c = lit(alb, n, v, rough, 0., sh, 1.) + vec3f(1., .48, .1) * glow * (.88 + .12 * sin(F.eye.w * 1.3 + s * .2));
  return vec4f(haze(c, i.wp), 1.);
}
fn ashNeon(s: f32) -> vec3f { return mix(vec3f(.04, .55, 1.), vec3f(.55, .1, 1.), .5 + .5 * sin(s / F.trk.x * 18.85)); }
fn roadAsh(i: VO) -> vec4f {
  var n = normalize(i.n); let v = normalize(F.eye.xyz - i.wp);
  let hw = i.wm.x; let x = i.uvk.x * hw; let s = i.uvk.y; let len = F.trk.x;
  let px = max(fwidth(x), .002); let ps = max(fwidth(s), .002); let pm = max(px, ps); let p = i.wp.xy;
  let fine = 1. - smoothstep(.05, .22, min(px, ps));
  let grain = mix(.5, vnoise(p * 9.) * .5 + vnoise(p * 31.) * .5, fine);
  /* shards: cells closed round the lap */
  let nc = max(1., floor(len / 3.1)); let g = vec2f(x / 3.1, s / (len / nc)); let gi = floor(g); let gf = g - gi;
  var d1 = 9.; var cid = vec2f(0.); var own = vec2f(0.); var cen: array<vec2f, 9>;
  for (var a = -1; a <= 1; a++) { for (var b = -1; b <= 1; b++) {
    let o = vec2f(f32(a), f32(b)); let id = vec2f(gi.x + o.x, gi.y + o.y - nc * floor((gi.y + o.y) / nc));
    let c = o + colh(id + 7.3) - gf; let d = dot(c, c); let lt = d < d1; cen[(a + 1) * 3 + b + 1] = c;
    cid = select(cid, id, lt); own = select(own, c, lt); d1 = min(d1, d); } }
  /* nearest side of the cell, m */
  let size = vec2f(3.1, len / nc); let qx = dpdx(vec2f(x, s)); let qy = dpdy(vec2f(x, s)); var ed = 9.;
  for (var a = 0; a < 9; a++) {
    let e = cen[a] - own; if (dot(e, e) < .0001) { continue; }
    let u = e / size; let l = length(u); let d = dot(.5 * (cen[a] + own), e) / l;
    if (d < ed) { ed = d; seamDir = u / l; }
  }
  let rr = colh(cid + 3.1); let r1 = rr.x; let r2 = rr.y;
  let joint = lineCover(ed, .028, seamDir, qx, qy);
  let wear = roadWear(x,s,hw);
  let ashLayer = ashCover(p,x,s,hw,wear,fine,i.wm.y);
  let ash = ashLayer.x; let streak = ashLayer.y;

  var alb = mix(vec3f(.02, .022, .036), vec3f(.05, .055, .085), r1) * (.8 + .4 * grain);
  alb *= 1. + .25 * sin(sqrt(d1) * 38. + r2 * 20.) * fine * smoothstep(.2, .6, r2);
  alb = mix(alb, vec3f(.07, .075, .11), wear * .4);
  var rough = mix(.42, .58, r2) + wear * .12;
  let cover = max(max(joint, ash * .92), streak);
  alb = mix(alb, mix(vec3f(.07, .08, .12), vec3f(.12, .13, .19), vnoise(p * 2.3 + 4.)) * (.85 + .3 * grain) * (1. + .9 * joint), cover); rough = mix(rough, .7, cover);
  alb *= 1. - .82 * max(ash,streak) * imprint(i.wp);
  /* centre lights every 6 m */
  let ds = (fract(s / 6.) - .5) * 6.; let gd = length(vec2f(x, ds));
  let lc = discCover(vec2f(x, ds), .13, qx, qy); let lens = lc.x * (1. - i.wm.y);
  alb = mix(alb, vec3f(.1, .05, .14), lens);
  var glow = lens * mix(1.3 - .7 * smoothstep(0., .13, gd), .81, lc.y) + exp(-gd * gd * 5.) * .12 * (1. - lens) * (1. - i.wm.y);
  let kb = smoothstep(.006, .012, abs(i.uvk.z)) * step(0., -i.uvk.z * x);
  let kerb = kb * smoothstep(hw - 1.5 - px, hw - 1.5 + px, abs(x)) * (1. - smoothstep(hw - .12 - px, hw - .12 + px, abs(x)));
  /* bend kerb: purple horn strip, three rows of pores, some lit */
  let ku = clamp((abs(x) - (hw - 1.5)) / 1.38, 0., 1.) * 3.; let kq = vec2f(s / .46 + floor(ku) * .5, ku); let kh = colh(floor(kq) + 40.);
  let kd = length((fract(kq) - .5 - (kh - .5) * .25) * .46); let prad = .09 + .09 * kh.x; let kw = pm * 1.2;
  let pore = 1. - smoothstep(prad - kw, prad + kw, kd);
  alb = mix(alb, mix(mix(vec3f(.08, .05, .1), vec3f(.14, .09, .17), vnoise(p * 1.7)) * (.8 + .4 * grain), vec3f(.03, .02, .04), pore), kerb * .95);
  rough = mix(rough, .45, kerb); glow = mix(glow, pore * step(.6, kh.y) * (1.2 - .7 * kd / prad), kerb);
  /* start chequer */
  let sl = min(s, len - s); let chk = step(sl, 4.8) * step(abs(x), hw - 1.4);
  let cq = floor(vec2f(x / 1.2 + 64., sl / 1.2)); let lit1 = step(.5, fract((cq.x + cq.y + step(s, len * .5)) * .5 + .25));
  alb = mix(alb, mix(vec3f(.02, .015, .03), vec3f(.4, .42, .55), lit1), chk * .9); rough = mix(rough, mix(.14, .9, lit1), chk); glow *= 1. - chk;
  var arrow = 0.; var lip = 0.; var ramp = 0.;
  for (var k = 0; k < 4; k++) {
    let j = F.jmp[k / 2]; let hs = select(j.x, j.z, k % 2 == 1); let hl = select(j.y, j.w, k % 2 == 1);
    let ar = fract((s - hs) / 5. + abs(x) / (hw * 1.1));
    let on = step(hs, s) * step(s, hl);
    ramp = max(ramp, on * step(abs(x), hw - .9));
    arrow = max(arrow, on * (1. - smoothstep(.03, .07 + ps * .2, abs(ar - .5))) * step(abs(x), hw - 1.2));
    lip = max(lip, band(s - hl, .22, ps));
  }
  /* jump ramp: frosted glass */
  alb = mix(alb, vec3f(.3, .24, .36) * (.85 + .3 * grain), ramp * .8); rough = mix(rough, .5, ramp * .8);
  glow = glow * (1. - ramp * .7) + max(arrow * 1.2, lip * 2.);
  let flat = (1. - cover) * (1. - kerb);
  n = normalize(n + vec3f(r1 - .5, r2 - .5, 0.) * .07 * fine * flat + vec3f(vnoise(p * 12.) - .5, vnoise(p * 12. + 13.) - .5, 0.) * .12 * (1. - flat) * fine);
  let sh = groundShadow(i.wp, n);
  var c = lit(alb, n, v, rough, 0., sh, 1.) + vec3f(.8, .42, 1.) * glow * (.88 + .12 * sin(F.eye.w * 1.3 + s * .2));
  /* neon line in the corner under the barrier */
  let nd = hw - .07 - abs(x); let nw = max(.035, px * .75);
  c += ashNeon(s) * ((1. - smoothstep(nw * .5, nw, abs(nd))) * min(1., .035 / nw) * 1.9 + exp(-max(nd, 0.) * 3.2) * .3) * (1. - i.wm.y);
  return vec4f(haze(c, i.wp), 1.);
}
/* Infernox: chamfered furnace tiles with cinders trapped in the expansion joints. */
fn roadForge(i: VO) -> vec4f {
  let hw = i.wm.x; let x = i.uvk.x * hw; let s = i.uvk.y;
  let p = i.wp.xy; let v = normalize(F.eye.xyz-i.wp);
  let ps = max(.002,fwidth(s)); let px = max(.002,fwidth(x));
  let cell = vec2f(x,s)/vec2f(2.,2.8);
  let id = floor(cell); let seed = colh(id+7.).x;
  let uv = (fract(cell)-.5)*vec2f(2.,2.8);
  let q = vec2f(1.,1.4)-abs(uv);
  let d = min(min(q.x,q.y),(q.x+q.y-.15)*.707);
  let aa = clamp(fwidth(d),.004,.15);
  let fine = 1.-smoothstep(.06,.32,max(px,ps));
  let slag = vnoise(p*1.6)*.6+vnoise(p*6.)*.4;
  let grit = mix(.5,vnoise(p*42.),fine);
  let cx = dpdx(vec2f(x,s)); let cy = dpdy(vec2f(x,s)); let corner = (q.x+q.y-.15)*.707 < min(q.x,q.y);
  let side = select(select(vec2f(0.,1.),vec2f(1.,0.),q.x<q.y),sign(uv)*.707,corner);
  let groove = select(lineCover(d,.022,side,cx,cy),saturate(.5+edgeSide(.022-d,abs(dot(side,cx)),abs(dot(side,cy)))),corner);
  let thin = smoothstep(.01,.04,max(abs(dot(side,cx)),abs(dot(side,cy))));
  let rim = mix((1.-smoothstep(.022,.082,d))*(1.-groove),max(0.,select(lineCover(d,.052,side,cx,cy),1.,corner && d < 0.)-groove),thin);
  let edge = max(0.,hw-abs(x)); // MSAA can extrapolate beyond a thin triangle at a drop
  let wear = smoothstep(.3,.85,slag)*(.5+.5*cos(x*2.85));
  var alb = mix(vec3f(.062,.047,.05),vec3f(.24,.177,.14),.32*seed+.5*slag+.18*grit);
  alb *= (1.+.38*rim-.83*groove)*(1.-.28*wear);
  let bolt = 1.-smoothstep(.032-aa,.051+aa,length(q-.19));
  alb *= 1.-.61*bolt*fine;
  let n = normalize(i.n+vec3f(sign(uv)*rim*.28+vec2f(grit-.5,slag-.5)*.084,0.));
  let heat = smoothstep(.53,.84,slag+.09*sin(s*.7+F.eye.w*.9));
  let roadside = 1.-i.wm.y;
  var glow = vec3f(1.,.064,.006)*(groove*heat*.44+exp(-edge*3.)*.52*roadside);
  let curb = (1.-smoothstep(.38,.48,edge))*roadside;
  alb *= 1.-.68*curb;
  let dash = mix(lineCover((fract(s/3.-.18)-.5)*3.,.96,vec2f(0.,1.),cx,cy),.64,smoothstep(.7,1.5,ps));
  glow += vec3f(1.,.22,.025)*lineCover(edge-.34,.041,vec2f(1.,0.),cx,cy)*dash*roadside;
  let start = min(s,F.trk.x-s);
  let check = step(start,.84)*step(.55,edge);
  alb = mix(alb,vec3f(.025)+vec3f(.68,.53,.39)*step(.5,fract((floor(x/.84)+floor(start/.42))*.5)),check*.9);
  glow += vec3f(1.,.18,.016)*band(start-.9,.042,ps);
  for(var k=0;k<4;k++) {
    let j=F.jmp[k/2]; let a=select(j.x,j.z,k%2==1); let b=select(j.y,j.w,k%2==1);
    let ramp=step(a,s)*step(s,b)*step(1.,edge);
    let arrow=abs(fract((s-a)/5.+abs(x)/(hw*1.1))-.5);
    glow+=vec3f(1.,.49,.065)*(ramp*(1.-smoothstep(.035,.075+ps*.2,arrow))*1.6+band(s-b,.16,ps)*1.3);
  }
  let c=lit(alb,n,v,.72+.18*slag-.11*wear,.22,groundShadow(i.wp,n),1.)*.72+glow;
  return vec4f(haze(c,i.wp),1.);
}
fn roadBase(i: VO) -> vec4f {
  if (F.sty.x > 5.5) { return roadForge(i); }
  if (F.sty.x > 4.5) { return roadOchre(i); }
  if (F.sty.x > 3.5) { return roadAsh(i); }
  if (F.sty.x > 2.5) { return roadVerdi(i); }
  if (F.sty.x > 1.5) { return roadBrine(i); }
  if (F.sty.x > .5) { return roadCinder(i); }
  var n = normalize(i.n); let v = normalize(F.eye.xyz - i.wp); let dist = distance(F.eye.xyz, i.wp);
  let hw = i.wm.x; let x = i.uvk.x * hw; let s = i.uvk.y; let len = F.trk.x;
  let px = max(fwidth(x), .002); let ps = max(fwidth(s), .002);
  let p = i.wp.xy;
  /* asphalt: grain, patches, tyre band */
  let grain = vnoise(p * 9.) * .5 + vnoise(p * 31.) * .5;
  var alb = vec3f(.052, .05, .05) * (.72 + .5 * grain) + vec3f(.012, .008, .005) * fbm(p * .2);
  let mend = smoothstep(.62, .66, fbm(p * .09 + 40.)); alb = mix(alb, alb * .72, mend);
  alb *= 1. - .3 * exp(-pow(abs(x) / (hw * .42), 2.) * 2.) * (.6 + .4 * fbm(vec2f(x * .5, s * .03)));
  var rough = .82 - .04 * mend;
  /* edge sand */
  let dust = smoothstep(hw * .55, hw, abs(x) + fbm(p * .15) * 3. - 1.5) * (1. - i.wm.y);
  alb = mix(alb, vec3f(.42, .22, .12) * F.soil.rgb * (.8 + .4 * grain), dust * .55); rough = mix(rough, .95, dust);
  /* worn lane paint */
  let wear = smoothstep(.25, .75, grain + fbm(p * .6) * .5 - .2);
  var paint = band(abs(x) - (hw - .45), .11, px);
  let dash = step(fract(s / 9.), .36);
  paint = max(paint, (band(x, .08, px) + band(abs(x) - hw * .5, .08, px)) * dash) * (1. - i.wm.y);
  var pc = vec3f(.60, .58, .53);
  /* red-white bend kerbs */
  let kb = smoothstep(.006, .012, abs(i.uvk.z)) * step(0., -i.uvk.z * x) ;
  let kerb = kb * smoothstep(hw - 1.5 - px, hw - 1.5 + px, abs(x)) * (1. - smoothstep(hw - .12 - px, hw - .12 + px, abs(x)));
  let kc = mix(vec3f(.70, .06, .04), vec3f(.80, .78, .74), step(.5, fract(s / 3.)));
  /* start line checks and grid marks */
  let sl = min(s, len - s);
  let chk = (1. - smoothstep(1.2 - ps, 1.2 + ps, sl)) * step(abs(x), hw - .7);
  let cc = mix(vec3f(.04), vec3f(.62), step(.5, fract(floor(x / .6) * .5 + floor((sl + 3.) / .6) * .5)));
  /* jump arrows and lip */
  var arrow = 0.; var lip = 0.;
  for (var k = 0; k < 4; k++) {
    let j = F.jmp[k / 2]; let hs = select(j.x, j.z, k % 2 == 1); let hl = select(j.y, j.w, k % 2 == 1);
    let ar = fract((s - hs) / 5. + abs(x) / (hw * 1.1));
    arrow = max(arrow, step(hs, s) * step(s, hl) * step(.5, ar) * step(abs(x), hw - 1.2));
    lip = max(lip, band(s - hl, .35, ps));
  }
  alb = mix(alb, pc, paint * (.35 + .5 * wear));
  alb = mix(alb, kc, kerb * (.6 + .4 * wear));
  alb = mix(alb, cc, chk * (.6 + .35 * wear));
  alb = mix(alb, vec3f(.86, .58, .05), max(arrow * .5, lip) * (.5 + .4 * wear));
  rough = mix(rough, .55, max(paint, max(kerb, chk)) * .8);
  /* surface bumps */
  let near = 1. - smoothstep(25., 90., dist / F.detail.x);
  n = normalize(n + vec3f(vnoise(p * 14.) - .5, vnoise(p * 14. + 13.) - .5, 0.) * .16 * near);
  let sh = groundShadow(i.wp, n);
  var c = lit(alb, n, v, rough, 0., sh, 1.);
  return vec4f(haze(c, i.wp), 1.);
}

/* Fraction of a pixel covered by a stripe, including subpixel widths. */
fn stripe(d: f32, halfWidth: f32, pixel: f32) -> f32 {
  let r = pixel * .5;
  return max(0., min(d + r, halfWidth) - max(d - r, -halfWidth)) / pixel;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let base = roadBase(i);
  let x = i.uvk.x * i.wm.x;
  let px = max(.002, fwidth(x));
  let ps = max(.002, fwidth(i.uvk.y));
  for (var k = 0; k < i32(F.trk.y); k++) {
    let pad = F.pads[k];
    let ds = i.uvk.y - pad.x;
    let u = (ds - round(ds / F.trk.x) * F.trk.x) * pad.z * pad.w;
    let w = ps * pad.w;
    if (abs(u) > 2.5 + w * .5) { continue; }
    let y = abs(x - pad.y);
    let plate = stripe(u, 2.5, w) * stripe(y, 1.5, px);
    if (plate <= 0.) { continue; }
    let d = u + .76 * y - .475;
    let p = w + .76 * px;
    let ink = stripe(y, 1.25, px) * (stripe(d + 1.35, .275, p) + stripe(d, .275, p) + stripe(d - 1.35, .275, p));
    let dark = vec3f(.02, .022, .025) * (1. - .7 * F.sty.w);
    let glow = select(BACK, AHEAD, pad.z > 0.);
    return vec4f(mix(base.rgb, haze(dark, i.wp), plate) + (haze(glow, i.wp) - haze(dark, i.wp)) * min(ink, plate), 1.);
  }
  return base;
}`;

// ---- walls
const WALL_WGSL = FRAME_WGSL + COPPER_WGSL + OCHRE_SAND_WGSL + SNOW_GLINT_WGSL + ROCK_PHOTO_WGSL + /*wgsl*/`
struct VO { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) uvk: vec3f, @location(3) wm: vec2f };
/* uvk: height, m from start, curvature (> 0 outside). wm: x face kind (1 outer), y 1 on a lamp */
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) uvk: vec3f, @location(3) wm: vec2f) -> VO { return VO(F.vp * vec4f(p, 1.), p, n, uvk, wm); }
/* style 1 wall: black glass shards, ember seam and cracks */
fn wallCinder(i: VO) -> vec4f {
  let wx = dpdx(i.wp); let wy = dpdy(i.wp);
  if (i.wm.y > .5) { return vec4f(haze(vec3f(1., .5, .14) * 5., i.wp), 1.); }   /* lamp */
  var n = normalize(i.n); let v = normalize(F.eye.xyz - i.wp);
  let h = i.uvk.x; let s = i.uvk.y;
  let up = step(0., h); let dist = distance(F.eye.xyz, i.wp);
  /* facets above road level, columns below */
  let fc = select(h / 6.5 + vnoise(vec2f(s * .9, 2.)) * 3., s / 1.1 + h * .45, h >= 0.); let fi = floor(fc); let fr = fract(fc);
  let r1 = vnoise(vec2f(fi * 3.7, 1.3 + s * step(h, 0.))); let r2 = vnoise(vec2f(fi * 5.1, 8.9));
  let g = mix(vnoise(i.wp.xy * 2.1 + i.wp.z * 3.3) * .5 + vnoise(i.wp.xy * 9. + i.wp.z * 14.) * .5, .5, smoothstep(30., 110., dist / F.detail.x));
  n = normalize(n + vec3f(r1 - .5, r2 - .5, (r1 - r2) * .5) * .5 * up);
  var alb = mix(vec3f(.026, .022, .030), vec3f(.075, .045, .036), mix(.4, r1, mix(.35, 1., up))) * (.7 + .6 * g);
  alb *= 1. - .6 * (1. - smoothstep(0., .04 + .002 * dist * (1. - up), min(fr, 1. - fr))) * mix(1. - smoothstep(60., 160., dist / F.detail.x), 1., up);
  alb = mix(alb, vec3f(.30, .17, .10), (1. - smoothstep(0., .35, h)) * .6 * up);
  var rough = mix(.2, .45, r2);
  if (${gfxActive.terrain === 0} && F.detail.w > .5) {
    /* basalt photo, ash along the inner foot */
    let flat = normalize(i.n); let ph = basaltFace(i.wp * 1.7, rockBlend(flat), wx * 1.7, wy * 1.7, flat, .8);
    alb = mix(ph.col * vec3f(.074, .043, .032) * (.6 + .8 * g), vec3f(.2, .1, .056) * (.45 + .55 * ph.col), smoothstep(.3, 0., h + .3 * (vnoise(vec2f(s * .7, 3.)) - .5)) * .6 * up * (1. - step(.5, i.wm.x)));
    n = ph.n; rough = .8;
  }
  let seam = (1. - smoothstep(.02, .05, abs(h - .42))) * up * (1. - step(.5, i.wm.x));
  let bend = smoothstep(.006, .012, i.uvk.z);
  var glow = seam * mix(1.4, 2.6 * step(.5, fract(s / 2. + h * .8)), bend);
  /* glowing 3D cracks */
  glow += (1. - smoothstep(0., .035, abs(n3(i.wp * vec3f(.55, .55, .3)) - .5))) * smoothstep(.6, .74, n3(i.wp * vec3f(.07, .07, .035) + 9.)) * mix(.75, .3, smoothstep(0., -60., h));
  /* dark matt underside */
  let und = step(i.n.z, -.9); alb *= mix(1., .3, und);
  let sh = shadow(i.wp, n);
  var c = lit(alb, n, v, mix(rough, 1., und), 0., sh, mix(.55, 1., smoothstep(0., .6, h)) * mix(1., .3, und)) + mix(vec3f(1., .34, .05), vec3f(1., .12, .03), bend) * glow;
  return vec4f(haze(c, i.wp), 1.);
}
/* Face kind 9 covers only the driveable top of an island. */
fn islandTop(i: VO, footprint: f32, dx: vec2f, dy: vec2f) -> vec4f {
  let p = i.wp.xy;
  let grain = ochreGrain(p, 1. - smoothstep(.025,.12,footprint));
  let mark = imprint(i.wp);
  var alb = ochreSand(p, grain, ochreRipples(p, footprint).x) * (1. - .78 * mark);
  if (F.sty.x == 2.) {
    let snow = vec3f(.6,.64,.68) * (.8 + .2 * grain + .2 * vnoise(p * .61));
    alb = mix(snow, vec3f(.065,.17,.24), mark);
  }
  var n = normalize(i.n);
  if (${gfxActive.terrain === 0} && F.detail.w > .5) {
    let g = windSand(p, dx, dy);
    alb = g[0] * (1. - .78 * mark); n = normalize(n - g[1]);
  }
  let c = lit(alb,n,normalize(F.eye.xyz-i.wp),.94,0.,groundShadow(i.wp,n),1.);
  return vec4f(haze(c,i.wp),1.);
}
/* style 2 wall: ice blocks with breaks, snow, frozen runs, light seam */
fn wallBrine(i: VO) -> vec4f {
  let wpx = dpdx(i.wp); let wpy = dpdy(i.wp);
  let footprint = max(length(dpdx(i.wp.xy)), length(dpdy(i.wp.xy)));
  let distant = smoothstep(28.,55.,distance(F.eye.xyz,i.wp));
  let lamps = wallLamps(i.uvk.y,i.uvk.x-.39,1.6,vec2f(.78,.23));
  let band = 1.-smoothstep(.105,.125,abs(i.uvk.x-.39));
  let pixel = fwidth(i.uvk.yx);
  if (abs(i.wm.x - 9.) < .25) { return islandTop(i,footprint,wpx.xy,wpy.xy); }
  if (i.wm.y > .5) { return vec4f(haze(vec3f(.25, .8, 1.) * 5., i.wp), 1.); }
  let gn = normalize(i.n); var n = gn; let v = normalize(F.eye.xyz - i.wp);
  let h = i.uvk.x; let s = i.uvk.y;
  let up = step(0., h); let dist = distance(F.eye.xyz, i.wp);
  let fc = s / 2.3 + h * .3; let fi = floor(fc); let fr = fract(fc);
  let r1 = vnoise(vec2f(fi * 3.7, 1.3)); let r2 = vnoise(vec2f(fi * 5.1, 8.9));
  let g = mix(vnoise(i.wp.xy * 2.1 + i.wp.z * 3.3) * .5 + vnoise(i.wp.xy * 9. + i.wp.z * 14.) * .5, .5, smoothstep(30., 110., dist / F.detail.x));
  n = normalize(n + vec3f(r1 - .5, r2 - .5, (r1 - r2) * .5) * .3 * up);
  let clear = smoothstep(.35, .68, n3(i.wp * vec3f(.3, .3, .16) + 4.));
  var alb = mix(vec3f(.5, .62, .67), vec3f(.2, .38, .46), clear) * (.86 + .28 * g);
  /* white breaks, large and near small */
  let b1 = 1. - smoothstep(.004, .012 + dist * .0003, abs(n3(i.wp * vec3f(.42, .42, .2) + 12.) - .5));
  let b2 = (1. - smoothstep(.004, .02, abs(n3(i.wp * vec3f(1.5, 1.5, .7) + 31.) - .5))) * (1. - smoothstep(20., 70., dist / F.detail.x)) * .5;
  alb = mix(alb, vec3f(.78, .86, .9), max(b1, b2));
  /* frozen run streaks */
  let run = smoothstep(.42, .72, vnoise(vec2f(s * 2.4 + i.wp.x * .7, h * .14 + 3.))) * max(1. - up, min(i.wm.x, 1.));
  alb = mix(alb, vec3f(.7, .78, .82), run * .45);
  /* block joints */
  alb *= 1. - .3 * (1. - smoothstep(0., .03, min(fr, 1. - fr))) * up * step(i.wm.x, .5);
  /* snow on tops and at the foot */
  let cap = smoothstep(.35, .8, gn.z); alb = mix(alb, vec3f(.62, .66, .7) * (.9 + .2 * g), cap * .9);
  alb = mix(alb, vec3f(.6, .64, .68), (1. - smoothstep(0., .3, h)) * .7 * up * (1. - step(.5, i.wm.x)));
  // Keep the straight cyan line and light fixed violet inserts on bends.
  let bend = smoothstep(.006, .012, i.uvk.z);
  let rail = up * (1. - step(.5, i.wm.x));
  let glow = (1. - step(2.5, i.wm.x)) * b1 * smoothstep(.6, .74, n3(i.wp * vec3f(.07, .07, .035) + 9.)) * mix(.15, .08, smoothstep(0., -60., h));
  /* rime on outer faces (wm.x 1) */
  let rm = step(.5, i.wm.x) * step(i.wm.x, 1.5);
  let lq = i.wp * vec3f(2.4, 2.4, 1.1); let l1 = n3(lq); let l2 = n3(lq * 2.7 + 5.); let lump = l1 * .65 + l2 * .35;
  let rcol = mix(vec3f(.42, .54, .62), vec3f(.8, .84, .87), smoothstep(.25, .62, lump));
  alb = mix(alb, rcol, rm);
  n = normalize(mix(n, gn + (vec3f(n3(lq + vec3f(.37, 0., 0.)), n3(lq + vec3f(0., .37, 0.)), n3(lq + vec3f(0., 0., .37))) - l1) * 2.2 * (1. - smoothstep(40., 120., dist / F.detail.x)), rm));
  /* pier crystal with flat breaks (wm.x 2) */
  let cx = step(1.5, i.wm.x) * step(i.wm.x, 2.5);
  let pa = dot(i.wp, vec3f(.22, .13, .97)) / 9. + s * .37; let pb = dot(i.wp, vec3f(-.5, .42, .76)) / 14. + s * .11; let pc = dot(i.wp, vec3f(.6, -.3, .2)) / 4.;
  let ta = fract(sin(floor(pa) * 91.7) * 43758.5); let tb = fract(sin(floor(pb) * 37.3) * 43758.5);
  let wl = .012 + dist * .00035;
  let la = 1. - smoothstep(0., wl, min(fract(pa), 1. - fract(pa)) * 9.); let lb = 1. - smoothstep(0., wl, min(fract(pb), 1. - fract(pb)) * 14.);
  let lc = (1. - smoothstep(0., wl, min(fract(pc), 1. - fract(pc)) * 4.)) * step(.62, n3(i.wp * .08 + 3.));
  var calb = mix(vec3f(.5, .64, .67), vec3f(.26, .46, .52), smoothstep(.3, .8, ta * .6 + tb * .4)) * (.9 + .2 * g);
  calb = mix(calb, vec3f(.7, .78, .8), smoothstep(.45, .8, n3(i.wp * vec3f(.25, .25, .09) + 17.)) * .6);
  calb = mix(calb, vec3f(.85, .92, .94), max(max(la, lb), lc) * .8);
  alb = mix(alb, calb, cx);
  n = normalize(mix(n, gn, cx));
  /* shaped ice crust (wm.x 3) */
  let rg = step(2.5, i.wm.x);
  let wq = i.wp * vec3f(3.1, 3.1, .45); let k1 = n3(wq); let k2 = n3(i.wp * vec3f(8.5, 8.5, 1.7) + 7.); let body = k1 * .6 + k2 * .4;
  let gfade = 1. - smoothstep(35., 110., dist / F.detail.x);
  var gcol = mix(vec3f(.62, .71, .75), vec3f(.85, .88, .9), smoothstep(.2, .6, body)) * (.93 + .14 * g);
  /* layer lines */
  gcol *= 1. - .1 * smoothstep(.75, .95, vnoise(vec2f(h * 9. + vnoise(vec2f(s * .7, h)) * 2., s * .08))) * (1. - cap);
  gcol = mix(gcol, vec3f(.87, .9, .93), cap);
  alb = mix(alb, gcol, rg);
  n = normalize(mix(n, gn + ((vec3f(n3(wq + vec3f(.3, 0., 0.)), n3(wq + vec3f(0., .3, 0.)), n3(wq + vec3f(0., 0., .3))) - k1) * 1.3 + (k2 - .5) * vec3f(.25, .25, 0.)) * gfade, rg));
  let und = step(gn.z, -.9) * (1. - rg);
  /* road underside: ice with rime, lit through */
  let uf = n3(vec3f(i.wp.xy * .09, 3.)); let ur = smoothstep(.45, .7, n3(vec3f(i.wp.xy * .55, 7.)));
  alb = mix(alb, mix(mix(vec3f(.3, .42, .46), vec3f(.5, .58, .6), uf), vec3f(.8, .84, .86), ur * .8) + max(b1, b2) * .25, und);
  let sh = shadow(i.wp, n);
  let rough0 = mix(mix(mix(mix(mix(.07, .2, r2), .1 + ta * .12, cx), .88, rm) + max(b1, b2) * .4 + run * .25, .9, cap), mix(.35, .9, ur), und);
  var rough = mix(rough0, mix(mix(.3, .8, smoothstep(.25, .55, body)), .92, cap), rg);
  /* photo ice (High), the snow crust (wm.x 3) and icicles (1.4) keep their paint */
  var icy = 0.; var ice = vec3f(0.);
  if (${gfxActive.terrain === 0} && F.detail.w < -.5) {
    icy = select(1. - smoothstep(2.78, 2.98, i.wm.x), 0., i.wm.x > 1.2 && i.wm.x < 1.5) * (1. - smoothstep(.8, .95, gn.z)) * (1. - und);
    if (icy > .01) {
      let ph = iceWall(i.wp, wpx, wpy, gn, 1.3, .3 * iceMilk(i.wp));
      ice = ph.col; alb = mix(alb, ice, icy); n = normalize(mix(n, ph.n, icy)); rough = mix(rough, .26, icy);
    }
  }
  var c = lit(mix(iceTone(alb), alb, icy), n, v, rough, 0., sh, mix(.65, 1., smoothstep(-1.2, .6, h + rg * .6)) * mix(1., .4, und)) + und * F.sunCol.rgb * vec3f(.45, .66, .66) * .2 * (1.2 - uf) * (1. - ur * .5) + mix(vec3f(.1, .7, 1.), vec3f(.32, .03, 1.) * 1.5, bend) * glow * (1. - icy);
  /* light through the ice */
  c += ice * vec3f(.95, 1.04, 1.1) * (.58 + .42 * pow(max(0., 1. - abs(dot(n, v))), 3.)) * icy;
  c += alb * vec3f(.52, .66, .63) * F.sunCol.rgb * mix(mix(.06, .1, cx), .1, rg) * (1. - und) * (1. - cap) * (1. - icy);
  if (snowGlintsAll) {
    let foot = (1. - smoothstep(0., .3, h)) * .7 * up * (1. - step(.5, i.wm.x));
    let snowy = max(max(cap, foot), max(rm * smoothstep(.25, .62, lump) * .6, rg * smoothstep(.2, .6, body) * .6)) * (1. - und) * (1. - rail * band);
    let sunlit = snowy * sh*sh * (1. - smoothstep(70.,170.,dist/F.detail.x)) * smoothstep(.08,.3,dot(gn,F.sun.xyz));
    if (sunlit > .01) { c += F.sunCol.rgb * 16. * sunlit * snowSpark(i.wp,wpx,wpy,gn,n,v); }
  }
  let guide = mix(c,vec3f(.024,1.06,1.94),.83*mix(band,lamps.z,distant));
  var marker = c;
  if (rail*bend > 0.) {
    // Recessed, chamfered ice socket. Only the emitter varies with time.
    let p = vec2f((fract(s/1.6)-.5)*1.6,h-.39);
    let q = abs(p);
    let d = max(max(q.x-.39,q.y-.115),(q.x+q.y-.427)*.7071);
    let aa = clamp(.5*max(pixel.y,min(pixel.x,.06)),.004,.04);
    let socket = 1.-smoothstep(.049-aa,.049+aa,d);
    let glass = 1.-smoothstep(-aa,aa,d);
    let bevel = mix(vec3f(.048,.105,.19),vec3f(.49,.81,1.),smoothstep(-.08,.08,-p.y+.025*p.x));
    let rim = mix(bevel,vec3f(.035,.044,.14),1.-smoothstep(.016-aa,.016+aa,d));
    let lens = vec3f(.095,.038,.31) + vec3f(.18,.16,.34)*smoothstep(.04,.115,p.y);
    let core = 1.-smoothstep(-.072-aa,-.045+aa,d);
    let power = lamps.y;
    let emission = vec3f(.63,.024,3.4)*(.12+power) + vec3f(1.65,.91,2.1)*core*(.09+power);
    let spill = vec3f(.19,.035,.68)*power*(1.-smoothstep(.04,.24,d));
    let detail = mix(mix(c+spill,rim,socket),lens+emission,glass);
    // Keep distinct lenses down to a few pixels. Average only unresolved gaps.
    let px = max(pixel,vec2f(.001));
    let halfSize = max(vec2f(.39,.115),min(vec2f(.46,.19),px*vec2f(1.,1.35)));
    let coverage = clamp((halfSize-q)/px+.5,vec2f(0.),min(vec2f(1.),2.*halfSize/px));
    let width = mix(coverage.x,2.*halfSize.x/1.6,smoothstep(.35,.95,px.x));
    let filtered = mix(c,vec3f(.12,.023,.55)+vec3f(.82,.09,4.6)*power,width*coverage.y);
    marker = mix(detail,filtered,smoothstep(35.,62.,dist));
  }
  c = mix(c,mix(guide,marker,bend),rail);
  return vec4f(haze(c, i.wp), 1.);
}
/* style 3 wall: bronze plates and pipes, patina, lenses */
/* underside of the copper bridges: the road's plates in the shade */
fn soffitVerdi(i: VO, px: vec2f, qx: vec2f, qy: vec2f) -> vec4f {
  let pl = platesVerdi(i.uvk.x, i.uvk.y, 12.7, i.wp.xy, 0., px.x, px.y, qx, qy);
  let n = normalize(normalize(i.n) + pl.tilt);
  let c = lit(pl.alb, n, normalize(F.eye.xyz - i.wp), pl.rough, pl.metal, shadow(i.wp, n), 1.) + pl.alb * vec3f(.24, .37, .46);
  return vec4f(haze(c, i.wp), 1.);
}
fn wallVerdi(i: VO) -> vec4f {
  let suv = max(fwidth(i.uvk.xy), vec2f(.002)); let sx = dpdx(i.uvk.xy); let sy = dpdy(i.uvk.xy);
  let s = i.uvk.y; let h = i.uvk.x; let tm = F.eye.w;
  let fw = max(length(fwidth(i.wp)), .002); /* before any branch */
  let wx = dpdx(i.wp); let wy = dpdy(i.wp); let photo = F.detail.w > .5;
  if (i.uvk.z < -.5) { return soffitVerdi(i, suv, sx, sy); }
  if (i.wm.y > .5) {
    /* lamp: green lens, or gold chasing bead on bends */
    let run = .25 + .75 * step(.62, fract(s / 9. - tm * 1.6));
    let nv = max(dot(normalize(i.n), normalize(F.eye.xyz - i.wp)), 0.);
    return vec4f(haze(select(vec3f(.3, 1., .68) * 4.5, mix(vec3f(1., .5, .12), vec3f(1., .85, .5), nv * nv) * (1.5 + 4.5 * nv) * run, i.wm.y > 1.5), i.wp), 1.);
  }
  var n = normalize(i.n); let v = normalize(F.eye.xyz - i.wp); let w = i.wp;
  let fine = 1. - smoothstep(.03, .14, fw);
  /* sc: modelled parts, flt: flat plates */
  let sc = step(3.5, i.wm.x); let flt = 1. - sc; let up = step(0., h);
  let g = mix(.5, n3(w * 5.) * .5 + n3(w * 17.) * .5, fine);
  /* plates: 2.4 m above road, staggered .9 m strakes below */
  let row = floor(h / .9) * (1. - up); let pl = mix(3., 2.4, up); let pu = s / pl + row * .5; let pf = (.5 - abs(fract(pu) - .5)) * pl;
  let fh = fract(h / .9); let ed = mix(min(pf, min(fh, 1. - fh) * .9), pf, up);
  let r1 = h21(vec2f(floor(pu), row + 3.)); let r2 = h21(vec2f(floor(pu) + 7., row));
  let jw = .02 + fw; let joint = (1. - smoothstep(jw * .4, jw, ed)) * min(1., .04 / jw) * flt;
  let rvd = length(vec2f(ed - .09, (fract(mix(s, h, up) / .3) - .5) * .3));
  let rivet = (1. - smoothstep(.03, .045 + fw, rvd)) * fine * flt;
  /* patina runs, under seams and at the foot */
  let run = n3(w * vec3f(1.6, 1.6, .2)) * .55 + n3(w * vec3f(.4, .4, .3) + 7.) * .45;
  var pat = smoothstep(.46, .7, run + smoothstep(.35, 1., fh) * .2 * (1. - up) * flt + (1. - smoothstep(0., .45, h)) * .14 * up * flt + sc * .05);
  var alb = mix(vec3f(.105, .062, .038), vec3f(.2, .115, .06), mix(r1, n3(w * .7 + 5.), sc)) * (.72 + .56 * g);
  alb = mix(alb, mix(vec3f(.05, .17, .14), vec3f(.15, .32, .25), mix(r2, n3(w * 2.1 + 3.), sc)) * (.76 + .48 * g), pat * .9);
  if (photo) {
    let flat = n; let ph = copperFace(w * 1.7 + vec3f(0., 0., r1 * 5. * flt), rockBlend(flat), wx * 1.7, wy * 1.7, flat, .24);
    alb = ph.col * (.85 + .3 * r1); n = ph.n; pat = smoothstep(.75, 1.1, alb.g / max(alb.r, .001));
  }
  alb *= 1. - .8 * joint; alb = mix(alb, vec3f(.3, .17, .08), rivet * (1. - pat * .5));
  if (!photo) { alb *= 1. - .8 * smoothstep(.8, .84, n3(w * vec3f(1.3, 1.3, .9) + 21.)) * fine; }
  /* inner side lenses every 1.2 m, chasing gold on bends */
  let inner = up * flt * (1. - step(.5, i.wm.x));
  let pd = length(vec2f((fract(s / 1.2) - .5) * 1.2, h - .62));
  let lens = (1. - smoothstep(.11 - fw, .11 + fw, pd)) * inner; let ringp = (1. - smoothstep(.16 - fw, .16 + fw, pd)) * inner * (1. - lens);
  alb = mix(alb, vec3f(.34, .19, .09), ringp); alb = mix(alb, vec3f(.03, .1, .07), lens);
  let bend = smoothstep(.006, .012, i.uvk.z);
  let chase = .25 + .75 * step(.62, fract(floor(s / 1.2) * 1.2 / 9. - tm * 1.6));
  let glowc = mix(vec3f(.2, 1., .62) * .3, vec3f(1., .72, .25) * 2.4 * chase, bend) * lens * (1. - .5 * smoothstep(0., .11, pd));
  let k0 = n3(w * 3.1);
  n = normalize(n + vec3f(r1 - .5, r2 - .5, 0.) * .06 * flt * fine + vec3f(n3(w * 3.1 + vec3f(.31, 0., 0.)) - k0, n3(w * 3.1 + vec3f(0., .31, 0.)) - k0, n3(w * 3.1 + vec3f(0., 0., .31)) - k0) * .9 * sc * fine);
  let sh = shadow(i.wp, n);
  let rough = mix(mix(.4, .58, r2), .9, pat);
  var c = lit(alb, n, v, rough, .5 * (1. - pat), sh, mix(.6, 1., max(smoothstep(0., .6, h), sc * .5))) + glowc;
  return vec4f(haze(c, i.wp), 1.);
}
/* style 4 wall: pumice with pores, ash on top, glass necks, lit pores on bends */
fn lampCoverage(delta: vec2f, size: vec2f, pixel: vec2f) -> vec2f {
  // Keep a soft vertical profile when a thin lamp falls between pixel rows.
  let radius = sqrt(.25*size*size + pixel*pixel*vec2f(.36,.88));
  return (1.-smoothstep(.42*radius,1.58*radius,delta)) * (.5*size/radius);
}
fn lampPulse(s: f32) -> f32 {
  let phase = fract(s/9. - F.eye.w*1.6 - .31);
  return 1.-smoothstep(.105,.275,abs(phase-.5));
}
// Fixed lamp apertures. A grazing view can span many metres along the wall.
fn wallLamps(s: f32, h: f32, pitch: f32, size: vec2f) -> vec3f {
  let pixel = max(vec2f(.035),fwidth(vec2f(s,h)));
  let cell = s / pitch;
  let cover = lampCoverage(abs(vec2f((fract(cell)-.5)*pitch,h)),size,pixel);
  let far = smoothstep(.25,.72,pixel.x/pitch);
  let area = mix(cover.x,size.x/pitch,far)*cover.y;
  // Only intensity changes. Blend unresolved sequences to their mean output.
  return vec3f(area,mix(lampPulse(floor(cell)*pitch),.38,far),cover.y);
}
fn wallOchre(i: VO) -> vec4f {
  let s = i.uvk.y; let h = i.uvk.x; let w = i.wp;
  let fw = max(length(fwidth(i.wp)), .002); let wx = dpdx(i.wp); let wy = dpdy(i.wp);
  let photo = ${gfxActive.terrain === 0} && F.detail.w > .5; let flat = normalize(i.n);
  let q = w.xy - flat.xy*h; let qx = dpdx(q); let qy = dpdy(q);
  let lamps = wallLamps(s,h-.62,1.6,vec2f(.44,.07));
  let distant = smoothstep(42.,75.,distance(F.eye.xyz,w));
  // Map the raised trapezoid (2) to its backing face (3) for the distant filter.
  let raised = i.wm.y > 1.5 && i.wm.y < 2.5;
  let uv = select(i.uvk.zx,vec2f(.5+(i.uvk.z-.5)*(.44-.04*h),.5+.24*h),raised);
  let lamp = lampCoverage(abs(uv-vec2f(.5,.62)),vec2f(.42,.24),fwidth(uv));
  if (abs(i.wm.x - 9.) < .25) { return islandTop(i,fw,wx.xy,wy.xy); }
  var n = normalize(i.n); let v = normalize(F.eye.xyz - i.wp);
  let nv = max(dot(n, v), 0.);
  let bend = smoothstep(.006, .012, i.uvk.z);
  if (i.wm.y > .5 && i.wm.y < 1.5) { return vec4f(haze(vec3f(1., .45, .1) * 4., i.wp), 1.); }
  /* strip parts: 0 inner wall and top, 1 outer face; modelled: 4 piers, 5 sandstone caps */
  let pier = step(3.5, i.wm.x) * (1. - step(4.5, i.wm.x)); let tooth = step(4.5, i.wm.x);
  let und = step(i.n.z, -.9) * (1. - pier) * (1. - tooth);
  let outer = step(.5, i.wm.x) * (1. - step(1.5, i.wm.x)); let inner = (1. - step(.5, i.wm.x)) * (1. - und);
  let fine = 1. - smoothstep(.03, .14, fw);
  let g = n3(w * 5.) * .5 + n3(w * 17.) * .5;
  var alb = mix(vec3f(.17, .072, .036), vec3f(.33, .15, .07), n3(w * .45 + 5.)) * (.75 + .5 * g);
  /* stacked slabs on the outer face and piers: seams at uneven heights */
  let side = 1. - smoothstep(.5, .9, abs(n.z)); let slab = max(outer, pier);
  let strata = w.z * 28. + g * 1.8;
  alb *= 1. + tooth * side * (.12 * sin(strata) + .05 * sin(strata * 2.3)) * fine;
  let zz = w.z / .62 + (n3(vec3f(w.xy * .12, 3.)) - .5) * 1.6;
  let seam = (1. - smoothstep(.015, .06, abs(fract(zz) - .5))) * side * slab * (1. - smoothstep(.05, .3, fw)) * smoothstep(.25, .6, n3(vec3f(w.xy * .3, floor(zz + .5) * 3.7)));
  /* upright cracks */
  let cu = n3(vec3f(w.xy * 1.4, w.z * .16) + 9.); let crack = (1. - smoothstep(0., .035, abs(cu - .5))) * side * fine;
  alb *= (1. - .5 * seam) * (1. - .55 * crack);
  alb *= 1. - slab * (.2 - .4 * fract(sin(floor(zz + .5) * 12.9898) * 43758.5453));
  n = normalize(n + vec3f(0., 0., (fract(zz) - .5) * 4. * seam));
  /* sand on tops and ledges */
  var sand = smoothstep(.5, .85, n.z + (g - .5) * .5);
  let sandc = mix(vec3f(.42, .18, .07), vec3f(.56, .26, .105), n3(w * 2.3 + 4.)) * (.85 + .3 * g);
  alb = mix(alb, sandc, sand * .9);
  var glaze = vec3f(0.);
  if (photo) {
    /* sand banked at both feet, thin drifts on the caps. uvk.z: ground height on the outer face */
    let side = select(0., 40., outer > .5);
    let bank = .09 + .46*smoothstep(.25,.65,vnoise(vec2f(s*.17+side,3.))) + .14*(vnoise(vec2f(s*.8,7.+side))-.5) + .07*(vnoise(vec2f(s*5.,h*5.+side))-.5) + .05*(vnoise(vec2f(s*19.,h*19.))-.5);
    let foot = select(h, h-i.uvk.z, outer > .5); let banked = max(inner, outer*step(i.uvk.z,-.05)) * (1. - smoothstep(.5,.8,flat.z));
    let dusty = smoothstep(.6,.9,flat.z) * smoothstep(.4,.62,vnoise(w.xy*.9+5.)*.7+vnoise(w.xy*4.3)*.3) * .85;
    sand = max(banked * (1. - smoothstep(bank-.05,bank+.03,foot)), dusty);
    if (sand < .996) {
      let ph = rockFace(w*2.2, rockBlend(flat), wx*2.2, wy*2.2, flat, .6);
      alb = vec3f(.205,.073,.037) * ph.col; n = ph.n; glaze = alb * vec3f(.24,.17,.12);
    }
    if (sand > .004) {
      let ws = windSand(q, qx, qy);
      alb = mix(alb, ws[0], sand); glaze *= 1. - sand;
      n = normalize(mix(n, normalize(vec3f(flat.xy*.3, 1.) - ws[1]*.6), sand));
    }
  }
  /* Warm iron-rich sandstone shows through the sand on sunlit barriers. */
  let sh = shadow(i.wp, n);
  let sunlit = smoothstep(.05,.7,dot(n,F.sun.xyz)) * sh;
  let stone = max(inner, tooth) * (1. - .58 * sand);
  if (!photo) { alb *= mix(vec3f(1.), vec3f(.72,.48,.47), stone * (.24 + .76 * sunlit)); }
  /* inner face slits every 1.6 m, chasing on bends */
  let sx = (fract(s / 1.6) - .5) * 1.6;
  let aperture = (1. - smoothstep(.22 - fw, .22 + fw, abs(sx))) * (1. - smoothstep(.035 - fw * .5, .035 + fw * .5, abs(h - .62)));
  let slit = mix(aperture,lamps.x,distant) * inner * step(.3, h) * (1. - sand);
  alb = mix(alb, vec3f(.03, .012, .006), slit);
  let pulse = step(.62, fract(floor(s / 1.6) * 1.6 / 9. - F.eye.w * 1.6));
  let chase = .25 + .75 * mix(pulse,lamps.y,distant);
  let glowc = vec3f(1., .42, .08) * slit * mix(.35, 2.6 * chase, bend);
  alb *= mix(1., .4, und);
  var c = lit(alb, n, v, mix(.82, .95, sand), 0., sh, mix(1., .45, max(select(seam, 0., photo), und))) + glowc + glaze * (1. - und);
  if (i.wm.y > 1.5) {
    if (raised && distant >= 1.) { discard; }
    let run = .3 + .7*mix(step(.62,fract(s/9. - F.eye.w*1.6)),lampPulse(s),distant);
    let amber = vec3f(1.,.4,.07)*(1.5 + 3.5*nv)*run;
    c = mix(c,amber,mix(select(0.,1.,raised),lamp.x*lamp.y,distant));
  }
  return vec4f(haze(c, i.wp), 1.);
}
fn ashNeon(s: f32) -> vec3f { return mix(vec3f(.04, .55, 1.), vec3f(.55, .1, 1.), .5 + .5 * sin(s / F.trk.x * 18.85)); }
fn wallAsh(i: VO) -> vec4f {
  let s = i.uvk.y; let h = i.uvk.x; let tm = F.eye.w; let w = i.wp; let wx = dpdx(w); let wy = dpdy(w);
  let fw = max(length(fwidth(i.wp)), .002);
  var n = normalize(i.n); let v = normalize(F.eye.xyz - i.wp);
  var tg = cross(vec3f(0., 0., 1.), n); tg = tg / max(length(tg), .001);
  let sg = sign(dot(dpdx(w), tg) * dpdx(s) + dot(dpdy(w), tg) * dpdy(s) + 1e-9);
  if (i.wm.y > .5) {
    let run = .25 + .75 * step(.62, fract(s / 9. - tm * 1.6));
    let nv = max(dot(n, v), 0.);
    return vec4f(haze(select(vec3f(.75, .42, 1.) * 4., mix(vec3f(1., .1, .25), vec3f(1., .6, .7), nv * nv) * (1.5 + 4.5 * nv) * run, i.wm.y > 1.5), i.wp), 1.);
  }
  let sc = step(3.5, i.wm.x); let und = step(i.n.z, -.9) * (1. - sc);
  /* strip parts: 0 inner wall, 1 recess behind the ribs, 2 the roll on top; modelled: bones (paint 60), glass (50), piers */
  let roll = step(1.5, i.wm.x) * (1. - sc); let outer = step(.5, i.wm.x) * (1. - sc) * (1. - roll); let inner = (1. - step(.5, i.wm.x)) * (1. - und);
  let glass = step(40., h) * (1. - smoothstep(50., 55., h)) * sc; let bone = step(55., h) * sc;
  let cap = max(roll, glass);
  /* ribs: along the lap on the walls, round the axis on piers, knots along each rib */
  let per = mix(mix(.42, .8, outer), .9, sc);
  let ru = mix(s / per, atan2(i.n.y, i.n.x) * (20. / 6.2832), sc); let rid = floor(ru); let d = (fract(ru) - .5) * 2.;
  let rk = (1. - smoothstep(.5, .95, abs(n.z))) * (1. - smoothstep(.12, .45, fw / per)) * (1. - cap) * (1. - bone);
  let gap = smoothstep(.7, .96, abs(d)) * rk;
  let hz = w.z / 1.9 + fract(sin(rid * 12.9898) * 43758.5453); let knot = (1. - smoothstep(.03, .1, abs(fract(hz) - .5))) * rk;
  /* rungs across the recess */
  let rg = (fract(w.z / .22) - .5) * 2.; let rung = outer * (1. - smoothstep(.04, .2, fw));
  n = normalize(n + tg * mix(sg, 1., sc) * d * .9 * rk + vec3f(0., 0., (fract(hz) - .5) * 5. * knot + rg * .8 * rung));
  /* lumps on the roll, grain on bones */
  let fine = 1. - smoothstep(.03, .14, fw);
  let photo = ${gfxActive.terrain === 0} && F.detail.w > .5; let flat = normalize(i.n);
  let k0 = n3(w * 1.6); let k1 = n3(w * 7.);
  n = normalize(n + (vec3f(n3(w * 1.6 + vec3f(.4, 0., 0.)) - k0, n3(w * 1.6 + vec3f(0., .4, 0.)) - k0, n3(w * 1.6 + vec3f(0., 0., .4)) - k0) * 1.6 * cap
    + vec3f(n3(w * 7. + vec3f(.2, 0., 0.)) - k1, n3(w * 7. + vec3f(0., .2, 0.)) - k1, n3(w * 7. + vec3f(0., 0., .2)) - k1) * .5 * fine * max(cap, bone)));
  let g = n3(w * 5.) * .5 + n3(w * 17.) * .5;
  var alb = mix(vec3f(.045, .05, .08), vec3f(.085, .095, .15), n3(w * .6 + 5.)) * (.75 + .5 * g) * (1. - .85 * gap) * (1. + .5 * knot);
  alb *= 1. - outer * (.55 + .25 * smoothstep(.5, 1., abs(rg)));
  alb = mix(alb, vec3f(.09, .06, .11) * (.8 + .4 * g), max(cap * .55 * n3(w * .3 + 2.), glass));
  alb *= 1. + .25 * bone;
  if (photo) {
    let b = rockBlend(flat); var ph = boneFace(w * 2.3, b, wx * 2.3, wy * 2.3, flat, .7);
    if (cap > .5) { ph = boneGrain(ph, w * 6., b, wx * 6., wy * 6., .6); }
    alb = ph.col * (1. - .85 * gap) * (1. + .5 * knot) * (1. - outer * (.35 + .25 * smoothstep(.5, 1., abs(rg)))) * mix(vec3f(1.), vec3f(1.45, .75, 1.05), max(cap * .8 * n3(w * .3 + 2.), glass));
    n = normalize(n + (ph.n - flat) * 1.2);
  }
  /* inner side lenses every 1.2 m: dim embers, chasing light on bends */
  let pd = length(vec2f((fract(s / 1.2) - .5) * 1.2, h - ${.6 * wallScale(4)}));
  let lens = (1. - smoothstep(.13 - fw, .13 + fw, pd)) * inner * step(0., h);
  alb = mix(alb, vec3f(.02, .01, .02), lens);
  let bend = smoothstep(.006, .012, i.uvk.z);
  let chase = .25 + .75 * step(.62, fract(floor(s / 1.2) * 1.2 / 9. - tm * 1.6));
  let glowc = vec3f(1., .1, .22) * lens * (1. - .6 * smoothstep(0., .13, pd)) * mix(.3, 2.6 * chase, bend);
  alb *= mix(1., .35, und);
  let sh = shadow(i.wp, n);
  let rough = mix(mix(.4, .24, max(cap, bone)), .9, und);
  var c = lit(alb, n, v, rough, 0., sh, mix(1., .35, max(gap, und)) * (1. - outer * .5)) + glowc;
  let nd = h - .06; let nw = max(.035, fw * .75);
  c += ashNeon(s) * ((1. - smoothstep(nw * .5, nw, abs(nd))) * min(1., .035 / nw) * 1.9 + exp(-max(nd, 0.) * 4.5) * .34) * inner * step(0., h);
  return vec4f(haze(c, i.wp), 1.);
}
/* pixel share of a line with soft sides from half width a to b */
fn softLine(d: f32, a: f32, b: f32, dx: f32, dy: f32) -> f32 {
  let g = vec2f(1.,0.); let u = vec2f(dx,0.); let v = vec2f(dy,0.);
  return (lineCover(d,mix(a,b,.2),g,u,v)+lineCover(d,mix(a,b,.5),g,u,v)+lineCover(d,mix(a,b,.8),g,u,v))/3.;
}
/* Segmented clinker armour with a recessed molten core. */
fn wallForge(i: VO) -> vec4f {
  var n=normalize(i.n); let v=normalize(F.eye.xyz-i.wp);
  let wx=dpdx(i.wp); let wy=dpdy(i.wp);
  let h=i.uvk.x; let s=i.uvk.y;
  let sx=dpdx(vec2f(s,h)); let sy=dpdy(vec2f(s,h));
  let p=i.wp; let t=F.eye.w;
  let px=max(length(wx),length(wy));
  let rock=mix(.5,n3(p*2.2),1.-smoothstep(.15,.45,px))*.62+mix(.5,n3(p*9.),1.-smoothstep(.035,.11,px))*.38;
  let fire=vec3f(1.,.047+.135*rock,.004);
  let crack=n3(p*vec3f(.96,.96,1.52))-.51;
  let fade=1.-smoothstep(24.,105.,distance(F.eye.xyz,p)/F.detail.x);
  let vein=softLine(crack,.008,.045,dpdx(crack),dpdy(crack))*smoothstep(.37,.68,rock)*fade;
  let bend=smoothstep(.006,.012,i.uvk.z);
  let panel=abs(fract(s/2.4)-.5)*2.4;
  let joint=mix(smoothstep(.96,1.16,panel+.16*abs(h-.64)),.14,smoothstep(.12,.5,max(abs(sx.x),abs(sy.x))));
  let core=h-.29+.095*(rock-.5)+.095*joint; let seam=abs(core);
  let slot=softLine(core,.035,.092,dpdx(core),dpdy(core));
  let pulse=.89+.11*sin(t*1.65+s*.61);
  var alb=vec3f(.077,.055,.058)*(.38+rock)*(1.-joint*.79);
  var glow=fire*(slot*(.39+rock)*pulse*(1.+.35*smoothstep(.03,.12,px))+exp(-seam*7.)*.24+vein*(.13+joint)*smoothstep(.24,.66,rock));
  /* road glow on the foot of the wall, far away only */
  glow+=fire*exp(-max(h,0.)*7.)*.12*smoothstep(.05,.16,px);
  let order=(s+abs(h-.74)*.83)/1.2; let chevron=(fract(order)-.5)*1.2/1.3;
  let arrow=lineCover(chevron,.088,vec2f(1.,select(-.83,.83,h > .74))/1.3,sx,sy)*lineCover(h-.74,.251,vec2f(0.,1.),sx,sy);
  /* arrows light up in turn along the bend */
  let run=max(abs(sx.x),abs(sy.x)); let merged=smoothstep(.6,1.2,run);
  let chase=.045+.955*mix(mix(lampPulse(floor(order)*1.2),lampPulse(s),merged),.38,smoothstep(3.,7.,run));
  glow+=vec3f(1.,.51,.055)*bend*max(arrow,.27*merged*step(abs(h-.74),.251))*3.3*chase*(1.+2.2*smoothstep(.03,.16,px));
  if(i.wm.x>3.5 && i.wm.x<4.5) {
    let rib=abs(fract(atan2(n.y,n.x)*3.81972)-.5);
    let channel=1.-smoothstep(.024,.067,rib);
    alb=vec3f(.074,.05,.046)*(.6+rock)*(.5+rib);
    glow=fire*(channel*.56*step(h,-3.)*(.44+.56*fade)+vein*.09+exp(-abs(h+6.)*4.));
  } else if(h<-.06) {
    glow=fire*(vein*.32+exp(-abs(h+1.66)*10.)*.45);
  }
  if (${gfxActive.terrain === 0} && F.detail.w > .5 && i.wm.x < 5.5) {
    /* cliff photos with dark joints */
    let ph = basaltFace(p*2.8, rockBlend(n), wx*2.8, wy*2.8, n, .8);
    alb = ph.col*vec3f(.056,.03,.026)*(.7+.6*rock)*(1.-joint*.88); n = ph.n;
  }
  if(i.wm.x > 5.5) {
    alb=select(vec3f(.046,.037,.04),vec3f(.34,.116,.048),abs(i.wm.x-7.)<.5)*(.7+rock*.55);
    glow=fire*select(.012,1.35*pulse,i.wm.x>7.5);
  }
  if(i.wm.y>.5) { glow=vec3f(1.,.32,.028)*3.; }
  let c=lit(alb,n,v,.64,.26,shadow(p,n),.82)+glow;
  return vec4f(haze(c,p),1.);
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  if (F.sty.x > 5.5) { return wallForge(i); }
  if (F.sty.x > 4.5) { return wallOchre(i); }
  if (F.sty.x > 3.5) { return wallAsh(i); }
  if (F.sty.x > 2.5) { return wallVerdi(i); }
  if (F.sty.x > 1.5) { return wallBrine(i); }
  if (F.sty.x > .5) { return wallCinder(i); }
  let n = normalize(i.n); let v = normalize(F.eye.xyz - i.wp);
  let h = i.uvk.x; let s = i.uvk.y;
  let g = vnoise(vec2f(s * 3., h * 9.)) * .5 + vnoise(vec2f(s * 14., h * 40.)) * .5;
  var alb = vec3f(.46, .44, .42) * (.7 + .45 * g);
  /* joints every 4 m, grime, streaks */
  alb *= 1. - .55 * (1. - smoothstep(.485, .5, abs(fract(s / 4.) - .5)));
  alb = mix(alb, vec3f(.20, .11, .07) * F.soil.rgb, (1. - smoothstep(0., .5, h)) * .75);
  alb *= 1. - .3 * smoothstep(.55, .9, vnoise(vec2f(s * 2.2, 1.))) * smoothstep(1.1, .4, h);
  /* painted band: red-white on bends, else amber */
  let bandH = smoothstep(.62, .66, h) * (1. - smoothstep(.98, 1.02, h)) * step(.2, n.z * -1. + 1.);
  let bend = smoothstep(.006, .012, i.uvk.z);
  let stripe = step(.5, fract(s / 2. + h * .8));
  let bc = mix(vec3f(.55, .30, .04), mix(vec3f(.74, .06, .04), vec3f(.82, .80, .76), stripe), bend);
  alb = mix(alb, bc * (.75 + .3 * g), bandH * (.55 + .4 * smoothstep(.3, .6, g)));
  let sh = shadow(i.wp, n);
  var c = lit(alb, n, v, .8, 0., sh, mix(.55, 1., smoothstep(0., .6, h)));
  return vec4f(haze(c, i.wp), 1.);
}`;

const PLUME_WGSL = FRAME_WGSL + /*wgsl*/`
@group(1) @binding(0) var dpT: DEPTH_T;
struct Cloud { @builtin(position) pos: vec4f, @location(0) uv: vec2f,
  @location(1) wp: vec3f, @location(2) params: vec4f, @location(3) @interpolate(flat) kind: f32 };
@vertex fn vs(@builtin(vertex_index) id: u32, @location(0) centre: vec4f,
  @location(1) params: vec4f, @location(2) axis: vec4f) -> Cloud {
  let uv=vec2f(f32(id&1u),f32(id>>1u))*2.-1.;
  let view=vec3f(F.vp[0].w,F.vp[1].w,F.vp[2].w);
  let right=normalize(vec3f(F.vp[0].x,F.vp[1].x,F.vp[2].x));
  var offset=centre.w*(right*uv.x+cross(right,view)*uv.y);
  if (axis.w==2.) {
    let side=normalize(cross(view,axis.xyz)+.0001*right);
    offset=axis.xyz*uv.x+centre.w*side*uv.y;
  }
  let wp=centre.xyz+offset;
  return Cloud(F.vp*vec4f(wp,1.),uv,wp,params,axis.w);
}
@fragment fn fs(i: Cloud) -> @location(0) vec4f {
  let rr=dot(i.uv,i.uv);
  if (rr>=1.) { discard; }
  let zb=textureLoad(dpT,vec2i(i.pos.xy),0);
  let depth=F.ivp*vec4f(i.pos.xy/vec2f(textureDimensions(dpT))*vec2f(2.,-2.)+vec2f(-1.,1.),zb,1.);
  let d=distance(i.wp,F.eye.xyz);
  let gap=distance(depth.xyz/depth.w,F.eye.xyz)-d;
  let alpha=i.params.x*smoothstep(0.,.32,gap)*smoothstep(.45,2.2,d);
  if (alpha<=.001) { discard; }
  if (i.kind==2.) { return vec4f(14.,2.8+.9*i.uv.x,.12,alpha*(1.-rr)); }
  if (i.kind==1.) { return vec4f(12.,4.,.7,alpha*pow(1.-sqrt(rr),2.)); }
  let q=i.uv*2.6+vec2f(67.*i.params.z,-2.1*i.params.w);
  let n=fbm(q+1.3*vnoise(q*1.4));
  let density=1.-sqrt(rr)+.96*(n-.49);
  let hot=smoothstep(.35,1.23,i.params.y+.88*(n-.48)+.22*density);
  let soot=select(vec3f(.047,.043,.045),vec3f(.46,.48,.51),i.kind==3.)*(.45+n*1.45+i.uv.y*.27);
  let flame=vec3f(9.*hot*hot,2.65*pow(hot,4.),.48*pow(hot,8.));
  let a=alpha*smoothstep(.04,.54,density)*(1.-smoothstep(.6,1.,rr));
  return vec4f(haze(soot+flame,i.wp),a);
}`;

// Spray is emitted at the original contact, even as the vehicle moves away.
const SPRAY_WGSL = FRAME_WGSL + LOOSE_WGSL + /*wgsl*/`
@group(1) @binding(0) var dpT: DEPTH_T;
struct Puff { @builtin(position) pos: vec4f, @location(0) uv: vec2f,
  @location(1) wp: vec3f, @location(2) tint: vec4f, @location(3) seed: f32 };
fn deposit(p: vec2f, road: vec4f) -> f32 {
  let x=road.x; let s=road.y; let hw=road.z; let crossFade=max(0.,road.w);
  if (road.w < 0.) { return 1.; }
  if (F.sty.x == 1.) { return shoulderDust(p,x,hw)*(1.-crossFade); }
  if (F.sty.x == 2.) { return snowCover(p,x,hw)*(1.-crossFade); }
  if (F.sty.x == 3.) { return greenHeap(p,x,s,hw)*(1.-crossFade); }
  if (F.sty.x == 4.) {
    let c=ashCover(p,x,s,hw,roadWear(x,s,hw),1.,crossFade);
    return max(c.x,c.y);
  }
  if (F.sty.x == 5.) {
    let c=sandCover(p,x,s,hw,roadWear(x,s,hw),1.,0.,crossFade,0.);
    return max(c.y,c.z);
  }
  return 0.;
}
@vertex fn vs(@builtin(vertex_index) id: u32, @location(0) start: vec4f,
  @location(1) motion: vec4f, @location(2) road: vec4f) -> Puff {
  let uv=vec2f(f32(id&1u),f32(id>>1u))*2.-1.;
  let t=start.w; let seed=motion.w;
  let speed=length(motion.xy);
  let f=motion.xy/max(.01,speed);
  let lateral=vec2f(-f.y,f.x);
  let force=smoothstep(1.,32.,speed);
  let amount=smoothstep(.12,.85,deposit(start.xy,road));
  let visibility=1.-smoothstep(68.,96.,distance(start.xyz,F.eye.xyz)/F.detail.x);
  let opacity=visibility*amount*(.22+.42*force)*smoothstep(0.,.045,t)*(1.-smoothstep(.07,.86,t));
  if (opacity < .005) { return Puff(vec4f(2.,2.,2.,1.),uv,start.xyz,vec4f(0.),seed); }
  let spread=motion.z*(.5+1.9*seed)+sin(seed*41.)*.6;
  var xy=start.xy+t*(spread*lateral-f*(.7+force*2.7));
  var z=start.z+.07+t*(.8+1.5*seed+force)-t*t*1.1;
  var rad=(.2+t*(1.3+seed))*(.72+.48*force);
  if (road.w < -1.5) {
    // The impact pushes material forward and out, then gravity pulls it down.
    let flight=t*(1.-.55*t);
    xy=start.xy+flight*(f*(3.+force*6.+seed*3.)+lateral*(motion.z*(4.+4.*force)+sin(seed*41.)));
    z=start.z+.08+t*(1.8+2.6*force+2.2*seed)-4.9*t*t;
    rad=(.28+t*(1.35+seed))*(.76+.55*force);
  }
  let centre=vec3f(xy,z);
  let view=normalize(centre-F.eye.xyz);
  let right=normalize(vec3f(view.y,-view.x,.00001));
  let wp=centre+rad*(right*uv.x+cross(right,view)*uv.y);
  let colors=array<vec3f,7>(vec3f(.3),vec3f(.53,.27,.12),vec3f(1.25,1.43,1.6),
    vec3f(.19,.21,.115),vec3f(.13,.135,.21),vec3f(1.12,.54,.19),vec3f(.28,.18,.1));
  return Puff(F.vp*vec4f(wp,1.),uv,wp,vec4f(colors[clamp(i32(F.sty.x),0,6)],opacity),seed);
}
@fragment fn fs(i: Puff) -> @location(0) vec4f {
  let rr=dot(i.uv,i.uv);
  if (rr>=1.) { discard; }
  let zb=textureLoad(dpT,vec2i(i.pos.xy),0);
  let depth=F.ivp*vec4f(i.pos.xy/vec2f(textureDimensions(dpT))*vec2f(2.,-2.)+vec2f(-1.,1.),zb,1.);
  let d=distance(i.wp,F.eye.xyz);
  let gap=distance(depth.xyz/depth.w,F.eye.xyz)-d;
  if (gap<=0.) { discard; }
  let q=i.wp*2.9+vec3f(i.seed*13.,0.,-F.eye.w*1.3);
  let cloud=.7*n3(q)+.3*n3(q*3.4);
  let a=i.tint.a*(1.-rr)*(1.-rr)*smoothstep(.18,.73,cloud)*smoothstep(0.,.28,gap)*smoothstep(.8,2.4,d);
  return vec4f(haze(i.tint.rgb*(.65+.65*cloud),i.wp),a);
}`;

// ---- smoke: soft billboard puffs, each lit by its nearest lamp
/* half-size smoke over the full frame, four neighbours weighted by depth */
const SMOKE_UP_WGSL = FRAME_WGSL + /*wgsl*/`
@group(1) @binding(0) var dpT: DEPTH_T;
@group(1) @binding(1) var smokeT: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i32(i) / 2) * 4. - 1., f32(i32(i) % 2) * 4. - 1., 0., 1.); }
fn far(q: vec2i, dim: vec2f) -> f32 {
  let z = textureLoad(dpT, clamp(q, vec2i(0), vec2i(dim) - 1), 0);
  let c = vec2f((f32(q.x) + .5) / dim.x * 2. - 1., 1. - (f32(q.y) + .5) / dim.y * 2.);
  return 1. / max(1e-6, F.ivp[0].w * c.x + F.ivp[1].w * c.y + F.ivp[2].w * z + F.ivp[3].w);
}
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let dim = vec2f(textureDimensions(dpT)); let top = vec2i(textureDimensions(smokeT)) - 1;
  let h = pos.xy * .5 - .5; let b = vec2i(floor(h)); let f = fract(h);
  let a0 = textureLoad(smokeT, clamp(b, vec2i(0), top), 0); let a1 = textureLoad(smokeT, clamp(b + vec2i(1, 0), vec2i(0), top), 0);
  let a2 = textureLoad(smokeT, clamp(b + vec2i(0, 1), vec2i(0), top), 0); let a3 = textureLoad(smokeT, clamp(b + vec2i(1, 1), vec2i(0), top), 0);
  if (a0.a + a1.a + a2.a + a3.a == 0.) { discard; }
  let z = far(vec2i(pos.xy), dim); var w = vec4f((1. - f.x) * (1. - f.y), f.x * (1. - f.y), (1. - f.x) * f.y, f.x * f.y);
  let q = 2 * b + 1;
  let d = abs(vec4f(far(q, dim), far(q + vec2i(2, 0), dim), far(q + vec2i(0, 2), dim), far(q + vec2i(2, 2), dim)) - z) / z;
  w = (w + .001) / (.02 + d); w = w / dot(w, vec4f(1.));
  return a0 * w.x + a1 * w.y + a2 * w.z + a3 * w.w;
}`;
const SMOKE_WGSL = FRAME_WGSL + /*wgsl*/`
// Effects controls lake and lava vapour independently of the terrain mesh.
const mistRange = ${[330,330,170][gfxActive.effects]}.;
const mistFine = ${gfxActive.effects !== 2};
/* scene depth for soft fade */
@group(1) @binding(0) var dpT: DEPTH_T;
struct VO { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) lamp: vec3f, @location(2) uv: vec2f, @location(3) sd: vec2f, @location(4) r: f32 };
/* p: puff centre, n: lamp position, uvk: corner -1..1 and radius, wm: puff id */
@vertex fn vs(@location(0) p0: vec3f, @location(1) n: vec3f, @location(2) uvk: vec3f, @location(3) wm0: vec2f) -> VO {
  var p = p0; var wm = wm0; var grow = 1.;
  // Lake volumes carry minus their height, below the pier range [-2,-1].
  if (wm0.y < -2.) {
    // Cull only after the centre-based fade reaches zero.
    let pos = select(F.vp*vec4f(p0,1.),vec4f(2.,2.,2.,1.),distance(n,F.eye.xyz)>mistRange);
    return VO(pos,p0,n,uvk.xy,wm,uvk.z);
  }
  if (wm0.y > 1.5) {
    /* vent puff: rises along the vent axis, sways, grows, fades, loops */
    let ph = fract(wm0.y - 2. + F.eye.w * .17); let ax = normalize(p0 - n); let sw = wm0.x * 2.4 + F.eye.w * .9;
    p = p0 + ax * (ph * 2.6) + vec3f(sin(sw) * .5, cos(sw * .8) * .5, 0.) * ph + vec3f(0., 0., ph * (1.4 + ph * 7.5));
    grow = .55 + 3.6 * ph; wm.y = smoothstep(0., .1, ph) * (1. - ph) * (1. - ph) * 4.5;
    if (F.sty.x == 6.) {
      p = p0 + vec3f((2. + sin(sw))*ph, (.9 + cos(sw * .8))*ph, 1.5 + ph * 3.5) * ph;
      grow = .26 + ph * 2.5;
      wm.y = smoothstep(0., .045, ph) * (1. - ph) * (1. - ph) * 3.2;
    }
  }
  if (wm0.y < 0.) {
    /* pier mist on the pier's own clock, 10 to 45 s (-1 - phase) */
    let ph = -wm0.y - 1.; let t = F.eye.w;
    let k = (.5 + .5 * sin(t * (.14 + .49 * fract(ph * 7.31)) + ph * 6.283)) * .6 + (.5 + .5 * sin(t * (.14 + .3 * fract(ph * 3.7)) + ph * 11.)) * .4;
    wm.y = 1.4 * smoothstep(.3, .7, k + (fract(wm0.x * .618) - .5) * .25);
  }
  let f = normalize(p - F.eye.xyz); var r = cross(f, vec3f(0., 0., 1.)); r = r / max(length(r), 1e-4); let u = cross(r, f);
  /* grow with distance, up to 2.5x */
  let range = distance(p, F.eye.xyz);
  let rad = uvk.z * grow * (1. + 1.5 * smoothstep(50., 420., range));
  // Skip fully faded exhaust billboards, nearest edge included.
  if (F.sty.x == 6. && wm0.y > 1.5 && range - rad > 150.) {
    return VO(vec4f(2.,2.,2.,1.), p, n, uvk.xy, wm, -rad);
  }
  let w = p + (r * uvk.x + u * uvk.y) * rad;
  /* negative radius marks a vent puff */
  return VO(F.vp * vec4f(w, 1.), w, n, uvk.xy, wm, select(rad, -rad, wm0.y > 1.5));
}
@fragment fn fs(i: VO, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let lake = i.sd.y < -2.;
  let rr = dot(i.uv, i.uv); if (rr > 1. || (lake && front)) { discard; }
  let dist = distance(F.eye.xyz, i.wp); let t = F.eye.w;
  /* gap to the solid scene behind */
  let at = i.pos.xy * 2.; let zb = textureLoad(dpT, min(vec2i(at), vec2i(textureDimensions(dpT)) - 1), 0); var gap = 1e5;
  if (zb < 1.) { let dim = vec2f(textureDimensions(dpT)); let w4 = F.ivp * vec4f(at.x / dim.x * 2. - 1., 1. - at.y / dim.y * 2., zb, 1.); gap = distance(w4.xyz / w4.w, F.eye.xyz) - dist; }
  if (lake) {
    // Clip the ray to the water column and the first visible surface.
    let ray = (i.wp-F.eye.xyz)/dist;
    let offset = F.eye.xyz-i.lamp;
    let inv = 1./select(ray,vec3f(.000001),abs(ray)<vec3f(.000001));
    let lo = (vec3f(-i.r,-i.r,0.)-offset)*inv;
    let hi = (vec3f(i.r,i.r,-i.sd.y)-offset)*inv;
    let entry = min(lo,hi);
    let start = max(0.,max(entry.x,max(entry.y,entry.z)));
    let end = dist+min(0.,gap);
    if (end <= start) { discard; }
    let volcanic = F.sty.x == 6.;
    let steps = select(${[9,5,4][gfxActive.effects]},${[13,7,5][gfxActive.effects]},volcanic);
    let stride = (end-start)/f32(steps);
    // At grazing angles a step can cross several fine noise cells.
    let fine = 1.-smoothstep(1.15,3.8,stride);
    var density = 0.;
    for (var k = 0; k < steps; k++) {
      let wp = F.eye.xyz+ray*(start+(f32(k)+.5)*stride);
      let xy = (wp.xy-i.lamp.xy)/i.r;
      let h = (wp.z-i.lamp.z)/(-i.sd.y);
      let edge = max(0.,1.-dot(xy,xy));
      let envelope = edge*edge*(1.-smoothstep(.06,.98,h));
      // Keep the sample positions fixed, but skip empty corners and the clear cap.
      if (envelope == 0.) { continue; }
      let q = (wp-vec3f(.23,.075,.68)*t)*vec3f(.205,.205,.31);
      if (volcanic) {
        // Tilt both noise grids away from the horizontal and soften the
        // lower boundary where the ground falls away under the vapour.
        let u = (q-dot(q,vec3f(2./3.)))*.88;
        var detail = .5;
        if (mistFine && fine > 0.) { detail = n3(u.yzx*2.13+vec3f(.04*t,7.,0.)); }
        let billow = n3(u)+.36*mix(.5,detail,fine);
        density += envelope*smoothstep(0.,.19,h)*smoothstep(.52,1.02,billow-.12*h);
      } else {
        // Retain the mean contribution of the second noise layer on Low.
        var detail = .5;
        if (mistFine) { detail = n3(q*2.13+vec3f(.04*t,7.,0.)); }
        let billow = n3(q)+.36*detail;
        density += envelope*smoothstep(.54,1.05,billow-.12*h);
      }
    }
    let fade = 1.-smoothstep(75.,mistRange,distance(i.lamp,F.eye.xyz));
    let extinction = mix(.038,.085,abs(ray.z));
    let tint = select(F.pdeep.rgb,vec3f(.94,.92,.89),volcanic);
    return vec4f(tint,fade*(1.-exp(-density*stride*extinction*select(1.,.51,volcanic))));
  }
  if (gap <= 0.) { discard; }
  let q = i.wp * vec3f(.13, .13, .18) + vec3f(t * .04, t * .027, -t * .06) + fract(i.sd.x * .618) * 37.;   /* per-puff noise offset */
  /* three rotated noise layers */
  let q0 = vec3f(q.x * .8 - q.y * .6, q.x * .6 + q.y * .8, q.z) * .55 + 7.;
  let q2 = vec3f(q.x * .71 + q.z * .71, q.y * .87 - q.x * .35 + q.z * .35, q.z * .71 - q.x * .5 - q.y * .5) * 2.3 + 4.;
  let d = n3(q0) * .4 + n3(q) * .35 + n3(q2) * .25;
  /* less contrast far off */
  let fo = smoothstep(60., 320., dist);
  var a = pow(1. - rr, 3.) * smoothstep(mix(.22, .02, fo), mix(.78, .98, fo), d) * smoothstep(0., abs(i.r) * .6, gap) * i.sd.y;
  let forgeSteam = F.sty.x == 6. && i.r < 0.;
  a *= mix(.13, .27, smoothstep(25., 240., dist)) * select(smoothstep(3., 14., dist),smoothstep(.6, 4., dist),forgeSteam);
  let dl = distance(i.wp, i.lamp); let L = 1. / (1. + dl * dl / 16.);
  /* mist colour plus lamp light */
  let c = mix(F.pfog.rgb * vec3f(1.5, 1.7, 1.75), F.pfog.rgb * vec3f(2.3, 2.75, 2.85), smoothstep(.32, .72, d)) + select(select(select(select(vec3f(1., .46, .12), vec3f(.2, .7, 1.), F.sty.x > 1.5), vec3f(.25, 1., .6), F.sty.x > 2.5), vec3f(.4, .2, .5), F.sty.x > 3.5), vec3f(1., .5, .15), F.sty.x > 4.5) * L * 1.2;
  if (forgeSteam) {
    let steam = mix(vec3f(.43,.39,.39), vec3f(1.1,1.08,1.04), smoothstep(.25,.7,d));
    let wisps = n3(i.wp * 2.7 - vec3f(.22,.14,.81) * t);
    return vec4f(haze(steam, i.wp), min(.45, a * (1. + 2. * wisps)) * (1. - smoothstep(65.,150.,dist)));
  }
  /* style 2 vent steam: white, thicker */
  let vs2 = step(i.r, 0.) * step(1.5, F.sty.x) * step(F.sty.x, 2.5);
  let c2 = mix(c, mix(vec3f(.42, .52, .6), vec3f(1.05, 1.08, 1.1), smoothstep(.3, .7, d)) + vec3f(.2, .7, 1.) * L * .6, vs2);
  return vec4f(haze(c2, i.wp), min(a * (1. + L * 1.2) * mix(1., 3., vs2), 1.));
}`;

// ---- wind particles (ash, embers, snow) in a box wrapped around the camera
const BAR_WGSL = /*wgsl*/`
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f, @location(1) a: vec4f };
@vertex fn vs(@builtin(vertex_index) v: u32, @location(0) c: vec4f, @location(1) s: vec4f, @location(2) b: vec2f) -> V {
  let q = vec2f(f32(v & 1u), f32(v >> 1u)) * 2. - 1.;
  var o: V; o.p = vec4f(c.xy + q * s.xy, c.z, 1.); o.uv = q; o.a = vec4f(s.z, c.w, b); return o;
}
@fragment fn fs(i: V) -> @location(0) vec4f {
  let pixel = fwidth(i.uv); let edge = vec2f(1.) - i.a.zw; let p = i.uv - pixel * .5; let q = i.uv + pixel * .5;
  let span = clamp((min(q, edge) - max(p, -edge)) / pixel, vec2f(0.), vec2f(1.));
  let fill = clamp((min(q.x, mix(-edge.x, edge.x, i.a.x)) - max(p.x, -edge.x)) / pixel.x, 0., 1.) * span.y;
  let alpha = 1. - .31 * (span.x * span.y - fill);
  return vec4f(mix(vec3f(.009, .007, .013), vec3f(1.25, .33, .14), fill / alpha), alpha * i.a.y);
}`;
// Signs over the road arrows: three chevrons facing the camera, up for forward, down for back.
const SIGN_WGSL = FRAME_WGSL + /*wgsl*/`
@group(1) @binding(0) var dpT: DEPTH_T;
struct V { @builtin(position) p: vec4f, @location(0) q: vec2f, @location(1) @interpolate(flat) k: vec2f, @location(2) wp: vec3f };
@vertex fn vs(@builtin(vertex_index) v: u32, @location(0) c: vec4f) -> V {
  let q = vec2f(f32((0x1Au >> v) & 1u), f32((0x34u >> v) & 1u)) * 2. - 1.;
  let to = c.xyz - F.eye.xyz; let l = length(to); let side = normalize(vec3f(to.y, -to.x, 0.));
  let size = clamp(l / 42., 1., 2.1); let m = q * vec2f(1.25, 1.45);
  let p = c.xyz + (side * m.x + vec3f(0., 0., m.y + (1. - 1. / size) * 1.1)) * size;
  var o: V; o.p = F.vp * vec4f(p, 1.); o.q = vec2f(m.x, m.y * sign(c.w)); o.wp = p;
  o.k = vec2f(c.w, abs(c.w) * (1. - smoothstep(75., 115., l))); return o;
}
fn cover(d: f32, px: f32) -> f32 { return saturate(.5 - d / px); }
@fragment fn fs(i: V) -> @location(0) vec4f {
  let px = max(length(fwidth(i.q)) * .7, .004);
  var body = 0.; var rim = 0.; var shade = 0.; var lit = 0.;
  for (var j = 0; j < 3; j++) {
    let y = i.q.y - f32(j) * .72 + .92 + .62 * abs(i.q.x) - .4;
    let d = max(abs(y) * .85 - .17, abs(i.q.x) - .95);
    let on = .3 + .7 * smoothstep(.15, .42, .5 - abs(fract(F.eye.w * 1.4 - f32(j) * .25) - .5));
    let b = cover(d, px); body = max(body, b); lit = max(lit, b * on);
    rim = max(rim, cover(d - .07, px)); shade = max(shade, 1. - smoothstep(0., .22, d - .03));
  }
  let ahead = i.k.x > 0.;
  let paint = select(BACK, AHEAD, ahead) * (lit / max(body, .001));
  let c = mix(vec3f(.003), haze(paint, i.wp), body);
  var seen = 0.;
  for (var k = 0; k < SAMPLES; k++) { seen += step(i.p.z, textureLoad(dpT, vec2i(i.p.xy), k)) / f32(SAMPLES); }
  return vec4f(c, max(rim * .88, shade * .5) * i.k.y * seen);
}`;
const ASH_WGSL = FRAME_WGSL + /*wgsl*/`
@group(1) @binding(0) var dpT: DEPTH_T;
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) k: vec3f, @location(2) dist: f32 };
/* p: box position 0..1, n: wind share, size m, ember 1 or ash 0, uvk: corner and id */
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) uvk: vec3f, @location(3) wm: vec2f) -> VO {
  let cold = abs(F.sty.x - 2.) <= .5; /* style 2: falling snow, smaller box */
  let B = select(vec3f(70., 70., 40.), vec3f(52., 52., 30.), cold); let t = F.eye.w; let id = uvk.z;
  /* wind drift with sway */
  let dusty = F.sty.x == 5.; /* style 5: dust on a fast level wind */
  var w = p * B + vec3f(select(5.5, 16., dusty), select(2.6, 6.5, dusty), select(select(select(.5 + n.z * 1.1, -1.6 - n.z * .5, cold), -.8 - n.z * .5, F.sty.x > 3.5), -.15 - n.z * .2, dusty)) * (t * n.x) + vec3f(sin(t * .7 + id), cos(t * .53 + id * 1.7), sin(t * .9 + id * 2.3)) * .6;
  if (F.sty.x == 6.) { w.z += t*n.x*3.1; }
  let l = (fract((w - F.eye.xyz) / B) - .5); let c = F.eye.xyz + l * B;
  let dist = distance(c, F.eye.xyz); let f = (c - F.eye.xyz) / max(dist, 1e-3);
  var r = cross(f, vec3f(0., 0., 1.)); r = r / max(length(r), 1e-4); let u = cross(r, f);
  /* spin angle, min size about 1.5 px */
  let an = id * 2.4 + t * (1.5 + fract(id * .37) * 3.) * (1. - n.z); let cs = cos(an); let sn = sin(an);
  let o = uvk.xy;
  /* larger snow flakes */
  let sz = n.y * select(1., mix(4.2, 1.1, n.z), cold);
  let rad = max(sz, dist * .0011);
  /* fade at box edges and near the camera */
  let edge = max(abs(l.x), max(abs(l.y), abs(l.z)));
  let a = smoothstep(.5, .4, edge) * smoothstep(2.5, 9., dist) * min(1., sz / rad);
  /* flicker */
  let glow = mix(.55 + .45 * sin(an * 2.), .6 + .4 * sin(t * (5. + fract(id * .71) * 6.) + id), n.z);
  return VO(F.vp * vec4f(c + (r * o.x + u * o.y) * rad, 1.), uvk.xy, vec3f(n.z + select(0., 2., cold), a, glow), dist);
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let rr = dot(i.uv, i.uv);
  let zb = textureLoad(dpT, vec2i(i.pos.xy), 0);
  if (zb < 1.) { let dim = vec2f(textureDimensions(dpT)); let w4 = F.ivp * vec4f(i.pos.x / dim.x * 2. - 1., 1. - i.pos.y / dim.y * 2., zb, 1.); if (distance(w4.xyz / w4.w, F.eye.xyz) < i.dist) { discard; } }
  if (i.k.x > 1.5) {
    /* snow flake or glinting ice dust */
    if (rr > 1.) { discard; } let h = pow(1. - rr, 2.); let ice = step(2.5, i.k.x);
    return vec4f(mix(vec3f(.85, .9, .95), vec3f(.75, .92, 1.) * (1.2 + 3. * pow(i.k.z, 4.)), ice), h * i.k.y * mix(.7, .85, ice));
  }
  if (i.k.x > .5) {
    /* ember */
    if (rr > 1.) { discard; } let h = pow(1. - rr, 2.);
    /* style 3: green mote */
    /* style 4: falling ash flake */
    if (F.sty.x == 6.) { return vec4f(vec3f(3.,.46,.025), h*h*i.k.y*.8); }
    if (F.sty.x > 4.5) { return vec4f(vec3f(.8, .5, .26), h * i.k.y * .4); }
    if (F.sty.x > 3.5) { return vec4f(vec3f(.56, .52, .6), h * i.k.y * .55); }
    if (F.sty.x > 2.5) { return vec4f(mix(vec3f(.15, 1., .5), vec3f(.75, 1., .8), h) * (1. + 1.4 * i.k.z), h * h * i.k.y * .4); }
    return vec4f(mix(vec3f(1., .3, .04), vec3f(1., .75, .35), h) * (4. + 7. * i.k.z), h * i.k.y);
  }
  /* ash */
  if (rr > 1.) { discard; } let s = 1. - rr;
  return vec4f(select(mix(vec3f(.1, .07, .06), vec3f(.6, .45, .34), i.k.z), mix(vec3f(.5, .28, .13), vec3f(.85, .55, .3), i.k.z), F.sty.x > 4.5), i.k.y * .5 * s * s);
}`;

// ---- meshes: cars, wheels, gate. Vertex: colour, alpha = material. Instance: matrix, tint, wear, origin.
const MESH_IO = /*wgsl*/`
struct VI { @location(0) p: vec3f, @location(1) n: vec3f, @location(2) c: vec4f, @location(3) uv: vec2f,
  @location(4) m0: vec4f, @location(5) m1: vec4f, @location(6) m2: vec4f, @location(7) m3: vec4f, @location(8) tint: vec4f,
  @location(9) wear: vec4f, @location(10) org: vec4f /* w: damageable + skirt buildup */ };
`;
const BLOB_LIST = OIL_BLOBS.map(b => 'vec3f('+b.join()+')').join();
const MESH_WGSL = FRAME_WGSL + MESH_IO + OCHRE_SAND_WGSL + SNOW_GLINT_WGSL + ROCK_PHOTO_WGSL + CINDER_GROUND_WGSL + /*wgsl*/`
/* Puddle outline: distance in from the shore and its direction */
const BLOBS = array<vec3f, ${OIL_BLOBS.length}>(${BLOB_LIST});
fn shoreline(p: vec2f) -> vec3f {
  var d = -9.; var g = vec2f(0.);
  for (var i = 0; i < ${OIL_BLOBS.length}; i++) {
    let q = p - BLOBS[i].xy; let l = max(length(q), .0001); let e = BLOBS[i].z - l;
    let h = clamp(.5 + (e - d) / .6, 0., 1.);
    d = mix(d, e, h) + .3 * h * (1. - h); g = mix(g, -q / l, h);
  }
  return vec3f(d, g);
}
/* Edges of random plates: distance to the nearest one, its direction, plate id */
fn plates(p: vec2f) -> vec4f {
  let c = floor(p); var a = 9.; var own = vec2f(0.); var id = 0.; var cen: array<vec2f, 9>;
  for (var y = 0; y < 3; y++) { for (var x = 0; x < 3; x++) {
    let k = c + vec2f(f32(x), f32(y)) - 1.; let r = k + .1 + .8 * vec2f(h21(k), h21(k + 57.)) - p; let d = dot(r, r); cen[y * 3 + x] = r;
    if (d < a) { a = d; own = r; id = h21(k + 23.); }
  } }
  var e = vec3f(9., 1., 0.);
  for (var k = 0; k < 9; k++) {
    let q = cen[k] - own; if (dot(q, q) < .0001) { continue; }
    let g = normalize(q); let d = dot(.5 * (cen[k] + own), g); if (d < e.x) { e = vec3f(d, g); }
  }
  return vec4f(e, id);
}
/* glow.a 0: liquid with a sky mirror, 1: cracked ice level with the road */
fn puddle(wp: vec3f, base: vec3f, body: vec3f, glow: vec4f, lp: vec2f, lx: vec2f, ly: vec2f, v: vec3f, dx: vec3f, dy: vec3f) -> vec4f {
  let s = shoreline(lp); var ex = dot(s.yz, lx); var ey = dot(s.yz, ly);
  let sh = shadow(wp, base); let sun = F.sunCol.rgb;
  if (glow.a > .5) {
    let ng = noiseGrad(wp.xy * 3.1); let e = s.x + (ng.x - .5) * .16;
    ex += .496 * dot(ng.yz, dx.xy); ey += .496 * dot(ng.yz, dy.xy);
    let cover = saturate(.5 + edgeSide(e, abs(ex), abs(ey)));
    if (cover <= .002) { return vec4f(0.); }
    let m = warped(wp.xy, 2.1, .16, dx.xy, dy.xy); let c = plates(m[0] * .62);
    let rim = 1. - saturate(.5 + edgeSide(e - .02, abs(ex), abs(ey))) / cover;
    let white = max(lineCover(c.x / .62, .009, c.yz, m[1], m[2]), rim);
    let alb = mix(body * (.85 + .3 * c.w), vec3f(.72,.8,.84), white);
    let r = reflect(-v, base);
    let mirror = sky(vec3f(r.xy, abs(r.z))) * .1 * pow(1. - max(dot(base, v), 0.), 4.) * (1. - white);
    return vec4f(lit(alb, base, v, mix(.7, .9, white), 0., sh, 1.) + mirror, cover);
  }
  let cover = saturate(.5 + edgeSide(s.x, abs(ex), abs(ey)));
  if (cover <= .002) { return vec4f(0.); }
  /* raised bank along the shore, flat once it is narrower than a pixel */
  let ax = cross(dy, base); let ay = cross(base, dx); let det = dot(dx, ax);
  let inward = (ex * ax + ey * ay) * sign(det) / max(abs(det), .0000001);
  let across = max(abs(ex), abs(ey)); let tilt = .75 * (1. - smoothstep(.02, .08, across));
  let n = normalize(base - inward / max(1., length(inward)) * tilt * (1. - smoothstep(0., .13, s.x)));
  let turn = 8. * tilt * across * f32(s.x < .13);
  let nv = max(dot(n, v), 0.);
  let amb = mix(vec3f(.26, .28, .34), vec3f(.05, .06, .13), F.sty.w);
  let rim = 1. - saturate(.5 + edgeSide(s.x - .018, abs(ex), abs(ey))) / cover;
  /* lava: dim inside, hot along the shore, a clear mirror of the sky */
  let lava = F.sty.x == 6. && glow.g > 0.;
  let inner = select(.2 + .3 * pow(1. - nv, 3.), .03 + .3 * exp(-max(s.x, 0.) * 9.) + .13 * smoothstep(.04, .2, across), lava);
  var c = body * select(1., .35, lava) * (amb + sun * max(dot(n, F.sun.xyz), 0.) * sh / PI) + glow.rgb * mix(inner, 1.1, rim);
  let r = reflect(-v, select(n, base, lava));
  c += sky(vec3f(r.xy, abs(r.z))) * select(.03 + select(.15, .6, glow.g > 0.) * pow(1. - nv, 4.), .7 + .5 * pow(1. - nv, 3.), lava);
  /* highlights widen and dim by the turn of the normal over a pixel */
  let p = 1. / (.0011 + turn * turn / 12.);
  c += min(sun * pow(max(dot(n, normalize(F.sun.xyz + v)), 0.), p) * 3. * sh * sqrt(p / 900.), vec3f(8.));
  let soft = .01 + .2 * turn;
  c += (glow.rgb + .5) * 1.4 * f32(glow.g > 0.) * .01 / soft * smoothstep(.975 - soft, .975 + soft, dot(n, normalize(vec3f(.36,.28,.89) + v)));
  return vec4f(c, cover);
}
struct VO { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) c: vec4f, @location(3) uv: vec2f, @location(4) tint: vec4f, @location(5) lp: vec3f,
  @location(6) q: vec3f, @location(7) wear: vec4f, @location(8) @interpolate(flat) shaftId: f32 };
/* damage per side (front, rear, left, right) at a point, and its max */
fn sides(q: vec3f, w: vec4f) -> vec4f { return w * vec4f(smoothstep(.1, 1.5, q.x), smoothstep(-.1, -1.5, q.x), smoothstep(.2, .78, q.y), smoothstep(-.2, -.78, q.y)); }
fn hurt(q: vec3f, w: vec4f) -> f32 { let s = sides(q, w); return max(max(s.x, s.y), max(s.z, s.w)); }
/* Animated surface textures for workshop effects and frost. */
fn workshopSurface(p: vec3f, tint: vec4f, nv: f32) -> vec3f {
  let id = i32(round(tint.g)) - 5;
  let t = F.eye.w + tint.r;
  let tail = tint.b;
  let rim = pow(1. - saturate(nv), 2.);
  let a = atan2(p.z, p.y + .00001);
  let u = p.x;
  if (id == 32) { /* frost */
    let pulse = .5 + .5*cos(30.*u - 28.*t + 3.*a);
    return vec3f(.09,.48,1.)*(1.6+pulse+rim) + vec3f(.53,.87,1.)*pow(nv,3.);
  }
  if (id == 2) { /* rolling flame fronts */
    let field = n3(p * 2.4 + vec3f(-5.*t, tail*11., t)) * .7 +
                n3(p * 5. + vec3f(-9.*t, t, tail*23.)) * .3;
    let heat = field + .34*nv - .65*tail;
    if (heat < .12) { discard; }
    let fire = mix(vec3f(.98,.039,.004),vec3f(1.,.51,.018),smoothstep(.15,.55,heat));
    return mix(fire,vec3f(1.,.89,.51),smoothstep(.59,.91,heat)) * (.95 + 3.2*heat);
  }
  if (id == 5) { /* steel and electrical arcs */
    let tooth = smoothstep(.5,.8,cos(a*3. + t*18. + tail*30.));
    return mix(vec3f(.09,.13,.22)*(.6+nv),vec3f(.13,.62,1.)*3.,tooth) + rim*vec3f(.6,1.,1.);
  }
  var col = vec3f(.025,1.,.35);
  switch id {
    case 1: { col = vec3f(1.,.18,.018); }
    case 3: { col = vec3f(.01,.7,1.); }
    case 4: { col = vec3f(1.,.53,.042); }
    case 6: { col = vec3f(1.,.062,.018); }
    case 7: { col = vec3f(.55,.056,1.); }
    case 8: { col = vec3f(.04,.93,1.); }
    case 9: { col = vec3f(1.,.12,.48); }
    default: {}
  }
  if (tail < 0.) {
    return (col + .25*nv) * (.44 + 2.3*smoothstep(-1.,1.,u));
  }
  if (tail > 0.) {
    return (col + .22*nv*nv) * (1.24-tail) * (1.65 + .45*cos(24.*tail-19.*t));
  }
  if (id == 6) { /* molten seams through a ceramic crust */
    let stone = n3(p*3.+vec3f(0.,t*1.6,t*.4)) + .16*n3(p*11.);
    let crack = 1.-smoothstep(.015,.09,abs(stone-.55));
    return vec3f(.12,.046,.036)*nv + col*(.13 + crack*4. + rim*2.) + vec3f(1.,.6,.1)*pow(crack,5.);
  }
  if (id == 3) { /* segmented cyan shell */
    let rib = smoothstep(.42,.52,abs(fract(u*3.5)-.5));
    let seam = smoothstep(.83,.94,cos(a*6. + t*7.));
    return vec3f(.045,.1,.18)*(.6 + nv) + col*(max(rib,seam)*3. + rim + smoothstep(.72,.86,abs(u))*3.);
  }
  let lines = smoothstep(.45,.95,cos(3.*a + u*9. - t*18.));
  let band = smoothstep(.66,.93,cos(13.*u - t*20.));
  return col*(1.1 + 1.8*rim + 1.5*select(lines,band,id == 4)) + vec3f(.85)*pow(nv,4.);
}
/* crumple noise */
fn crumple(q: vec3f) -> f32 { return vnoise(q.xy * 2.6 + q.z * 1.9 + 3.) * .7 + vnoise(q.yx * 7.3 + q.z * 5.1) * .3; }
@vertex fn vs(i: VI) -> VO {
  let m = mat4x4f(i.m0, i.m1, i.m2, i.m3);
  /* dents: push damaged sides inward by position */
  let q = i.p + i.org.xyz; var p = i.p;
  if (i.org.w > .5 && i.uv.y < 8.) { /* v 9: rigid */ let s = sides(q, i.wear); let k = (.25 + .75 * crumple(q)) * .2; p += vec3f((s.y - s.x) * k, (s.w - s.z) * k * .75, 0.); }
  let w = m * vec4f(p, 1.);
  var cp = F.vp * w;
  /* glass on a dented panel: depth pulled slightly towards the eye */
  if (i.org.w > .5 && abs(i.c.a - 2.) < .5) { let d = hurt(q, i.wear); if (d > 0.) { let nb = F.vp * vec4f(w.xyz + normalize(F.eye.xyz - w.xyz) * (.03 + .2 * d), 1.); cp.z = nb.z / nb.w * cp.w; } }
  var normal = i.n;
  if (i.tint.g >= 5. && round(i.c.a * 255.) == 9.) { normal.x *= i.tint.a * i.tint.a; }
  var tint = i.tint;
  if (round(i.c.a * 255.) == 27.) { tint.a = max(0., i.org.w - 1.); }
  return VO(cp, w.xyz, (m * vec4f(normal, 0.)).xyz, i.c, i.uv, tint, i.p, q, i.wear * min(i.org.w, 1.), i.uv.x);
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  var n = normalize(i.n); let v = normalize(F.eye.xyz - i.wp);
  let mat = i32(round(i.c.a * 255.));
  var alb = i.c.rgb; var rough = .6; var metal = 0.; var emit = vec3f(0.); var coat = 0.; var ao = 1.;
  /* Projected pixel span on the surface. */
  let wpx = dpdx(i.wp); let wpy = dpdy(i.wp); var snowy = 0.;
  let span = max(length(wpx), length(wpy));
  let lpx = dpdx(i.lp.xy); let lpy = dpdy(i.lp.xy);
  let fineFade = smoothstep(.003, .018, span);
  let dn = fwidth(n);
  let variance = min(.12, .15 * dot(dn, dn));
  /* buckle the normal where damaged */
  let dmg = hurt(i.q, i.wear);
  { let h = crumple(i.q * 1.2) * dmg; let px = dpdx(i.wp); let py = dpdy(i.wp);
    let g = px * dpdx(h) / max(dot(px, px), 1e-9) + py * dpdy(h) / max(dot(py, py), 1e-9);
    n = normalize(n - clamp(g, vec3f(-9.), vec3f(9.)) * .06 * f32(mat != 5 && mat != 7 && mat != 2 && mat != 9 && mat != 10 && mat != 13 && mat != 14)); }
  if (mat == 9 && i.tint.g > 4.5) {
    return vec4f(haze(workshopSurface(i.lp, i.tint, max(dot(n,v),0.)), i.wp), 1.);
  }
  if (mat == 32) {
    let w = puddle(i.wp, normalize(i.n), i.c.rgb, i.tint, i.lp.xy, lpx, lpy, v, wpx, wpy);
    if (w.a <= 0.) { discard; }
    return vec4f(haze(w.rgb, i.wp), w.a);
  }
  /* underside occlusion */
  ao = mix(.35, 1., smoothstep(-.1, .45, i.lp.z + n.z * .3));
  if (mat == 0 || mat == 8) {
    /* metallic paint with clear coat, sill dirt */
    let fl = h21(floor(i.lp.xy * 260.) + floor(i.lp.z * 260.));
    alb = i.tint.rgb * (1. + .28 * (fl - .5) * (1. - smoothstep(.001, .004, span))); rough = .5; metal = .3; coat = 1.;
    /* twin stripes */
    alb = mix(alb, vec3f(.80, .78, .72), (1. - smoothstep(.045, .055, abs(abs(i.lp.y) - .12))) * smoothstep(.3, .6, n.z) * f32(mat == 0));
    let dirt = smoothstep(.55, .0, i.lp.z) * (.35 + .65 * fbm(i.lp.xy * 5. + i.lp.z * 3.));
    alb = mix(alb, vec3f(.34, .19, .11), dirt * .6); rough = mix(rough, .9, dirt * .8); coat *= 1. - dirt * .8; metal *= 1. - dirt * .7;
    if (dmg > 0.) {
      /* scratches by damage */
      let sn = max(vnoise(vec2f(i.q.x * 2.3 + i.q.z * 1.4, (i.q.y * .6 + i.q.z) * 170.)), vnoise(vec2f(i.q.x * .9 - i.q.z * .7 + 9., (i.q.y * .5 - i.q.z * .9) * 110.)) * .96);
      let thr = .985 - dmg * .34 * (.35 + 1.3 * fbm(i.q.xy * 1.9 + i.q.z * 1.3 + 20.));
      let scr = smoothstep(thr, thr + .025, sn);
      /* scraped patches: primer rim, bare metal */
      let pt = fbm(i.q.xy * 3.3 + i.q.z * 2.7 + 5.); let edge = dmg * .5 - .05;
      let prim = max(smoothstep(edge + .06, edge + .02, pt), scr); let bare = max(smoothstep(edge + .01, edge - .03, pt), scr * smoothstep(.35, .8, dmg));
      alb = mix(alb, vec3f(.40, .38, .34), prim); rough = mix(rough, .75, prim); coat *= 1. - prim; metal *= 1. - prim;
      alb = mix(alb, vec3f(.40, .39, .38) * (.75 + .5 * vnoise(i.q.xz * 60.)), bare); metal = mix(metal, .9, bare); rough = mix(rough, .52 + .2 * vnoise(i.q.xy * 23.), bare);
      /* soot */
      let soot = smoothstep(.55, 1., dmg) * fbm(i.q.xy * 6. + 11.) * .7; alb *= 1. - soot; rough = mix(rough, .9, soot);
    }
  } else if (mat == 1 || mat == 25 || mat == 27) { rough = .62; }
  else if (mat == 31) {
    /* gate stone */
    rough = .62;
    if (basinDetail == 2 && F.detail.w > .5) {
      let flat = normalize(i.n); let ph = basaltFace(i.wp * 1.7, rockBlend(flat), wpx * 1.7, wpy * 1.7, flat, .8);
      alb = ph.col * select(vec3f(.074, .043, .032) * (.85 + 3. * i.c.r), vec3f(.082,.044,.036) * (.6 + 9. * i.c.r), F.sty.x == 6.); n = ph.n; rough = .8;
    }
  }
  else if (mat == 2) { alb = vec3f(.015, .02, .03); rough = .06; coat = 1.; }
  else if (mat == 10) { alb = mix(vec3f(.03, .035, .04), vec3f(.2, .23, .26), smoothstep(.2, .95, n.z)); rough = .04; coat = 1.; } /* glass bubble */
  else if (mat == 3 || mat == 19 || mat == 24) { /* bare metal / satin track steel */
    rough = mix(select(.32, .47, mat != 3), select(.49, .68, mat != 3), fineFade);
    metal = 1.; alb *= 1. + .3 * (vnoise(i.lp.xy * 40.) - .5) * (1. - fineFade);
  }
  else if (mat == 4) { emit = i.c.rgb * 4.5 * (1. - smoothstep(.55, .85, dmg)); alb = vec3f(.05); rough = .2; } /* lamp, dark when smashed */
  else if (mat == 5) {
    /* tyre: uv.x around, uv.y across tread (outside 0..1: sidewall) */
    alb = vec3f(.022); rough = .88; ao = 1.;
    if (i.uv.y >= 0. && i.uv.y <= 1.) {
      let blk = step(.22, abs(fract(i.uv.x * 26. + abs(i.uv.y - .5) * 2.2) - .5)) * step(.06, abs(i.uv.y - .5));
      alb *= .55 + .6 * blk; ao = .6 + .4 * blk;
    } else { alb *= 1. + .5 * step(.8, fract(i.uv.x * 3.)) * step(abs(abs(i.uv.y - .5) - .82), .06); }
    alb = mix(alb, vec3f(.20, .11, .07), .12 * fbm(i.uv * vec2f(40., 4.)));
  } else if (mat == 22) { /* Havex fan rings: only the low bit signals braking */
    let braking = (u32(round(i.tint.a)) & 1u) != 0u;
    emit = select(vec3f(0.), vec3f(1., .04, .02) * 5.5, braking);
    alb = select(vec3f(.03), vec3f(.08, 0., 0.), braking); rough = .25;
  } else if (mat == 6 || mat == 21) {
    let running = select(.5, 1.65, mat == 21);
    emit = vec3f(1., .04, .02) * (running + 5. * (i.tint.a - 2. * floor(i.tint.a * .5 + .01)));
    alb = vec3f(.08, 0., 0.); rough = .25;
  }
  else if (mat == 26) { /* Doom Driver: flux lines wrap around each lift pod. */
    let a = i.uv.x * 6.2831853;
    let x = abs(i.lp.x);
    let phase = x * 5. - F.eye.w * 2.8;
    let wave = .5 + .5 * sin(phase + .75 * sin(a * 2.));
    let grid = cos(vec2f(68. * x + 1.4 * cos(2. * a), 20. * a + .36 * sin(phase)));
    let lines = smoothstep(.72, .99, max(grid.x, grid.y)) * (1. - smoothstep(.008,.04,span));
    let core = pow(max(0., dot(n,v)), 4.) * (.16 + 1.25 * wave);
    let boost = floor(i.tint.a * .5 + .01) / 15.;
    let field = vec3f(.002,.013,.21) + vec3f(.01,.08,1.1) * core + vec3f(.06,.68,1.3) * core * core;
    return vec4f(haze((field + vec3f(.009,.058,.17) * lines) * (1. + boost), i.wp), 1.);
  }
  else if (mat == 11 || mat == 20) { /* booster nozzle, with a lit recess on Battle Tread */
    let idle = select(.12, 1.65, mat == 20);
    emit = i.c.rgb * idle + (i.c.rgb / max(max(i.c.r, max(i.c.g, i.c.b)), .01)) * 9. * floor(i.tint.a * .5 + .01) / 15.;
    alb = vec3f(.03); rough = .3;
  }
  else if (mat == 12) {
    /* booster flame */
    let g = floor(i.tint.a * .5 + .01) / 15.; let t = i.uv.x;
    let f = fbm(i.lp.yz * 9. + vec2f(i.lp.x * 5. + F.eye.w * 14., F.eye.w * 3.));
    if (g <= 0. || t * (.3 + .7 * g) < f * .5) { discard; }
    emit = mix(i.c.rgb, vec3f(max(i.c.r, max(i.c.g, i.c.b))), t * t * t * .45) * (.6 + 2.2 * t) * g; alb = vec3f(0.); rough = 1.;
  }
  else if (mat == 13 && basinDetail == 2 && F.detail.w < -.5) {
    /* gate crystal from the ice photo, snow on top */
    let w = i.wp; let cap = smoothstep(.5, .85, n.z) * smoothstep(.35, .6, n3(w * 1.3 + 9.) + n.z * .4);
    let frost = n3(w * vec3f(.28, .28, .13)); let q = w + vec3f(7.3, 3.1, 5.7) * i.shaftId;
    let ph = iceWall(q, wpx, wpy, n, 1., iceMilk(q)); let ice = ph.col;
    n = normalize(mix(ph.n, n, cap));
    alb = mix(ice, iceTone(vec3f(.87, .9, .93)), cap); rough = mix(.26, .92, cap); ao = 1.;
    emit = ice * (.46 + .23 * frost + .42 * pow(max(0., 1. - abs(dot(n, v))), 3.)) * (1. - cap);
    snowy = max(cap, (.45 + .4 * frost) * smoothstep(.8, .97, dot(n, normalize(F.sun.xyz + v))));
  }
  else if (mat == 13) {
    /* ice crystal: uv.x id, uv.y -1..1 across a face. Refracted interior, clouds, breaks, frost, snow */
    // Interpolation noise in the crystal ID would change the panel hash per pixel.
    let w = i.wp; let sid = i.shaftId; let ed = abs(i.uv.y);
    let d = distance(F.eye.xyz, w); let rd = refract(-v, n, .76);
    let o = w + vec3f(sid * 7.3, sid * 3.1, sid * 5.7);
    let p1 = o + rd * .5; let p2 = o + rd * 1.6;
    let cloud = smoothstep(.48, .82, n3(p1 * vec3f(.55, .55, .3)) * .55 + n3(p2 * vec3f(.3, .3, .17) + 9.) * .45);
    let dense = smoothstep(.56, .76, n3(p2 * .15 + 21.));
    let pk = o + rd * .35 + (vec3f(n3(o * .45), n3(o * .45 + 5.), n3(o * .45 + 9.)) - .5) * .7;
    let n1 = normalize(vec3f(sin(sid * 1.7) * .5, cos(sid * 2.3) * .5, 1.)); let n2 = normalize(vec3f(cos(sid * 3.1), sin(sid * 1.9), .7)); let n4 = normalize(vec3f(sin(sid * 4.7), cos(sid * 5.3), .12));
    let pa = dot(pk, n1) / 3.3; let pb = dot(pk, n2) / 4.6; let pc = dot(pk, n4) / 2.6; let wl = .05 + d * .0008;
    let ma = smoothstep(.42, .58, n3(o * .2 + 31.)); let mb = smoothstep(.45, .6, n3(o * .17 + 11.)); let mc = smoothstep(.52, .64, n3(o * .24 + 23.));
    let la = (1. - smoothstep(0., wl, min(fract(pa), 1. - fract(pa)) * 3.3)) * ma; let lb = (1. - smoothstep(0., wl, min(fract(pb), 1. - fract(pb)) * 4.6)) * mb;
    let lc = (1. - smoothstep(0., wl, min(fract(pc), 1. - fract(pc)) * 2.6)) * mc;
    /* shade beside breaks */
    let shade = max(smoothstep(.22, 0., fract(pa)) * ma, smoothstep(.18, 0., fract(pb)) * mb) * .3;
    let crack = max(max(la, lb), lc);
    let frost = smoothstep(.88, .99, ed);
    let cap = smoothstep(.5, .85, n.z) * smoothstep(.35, .6, n3(w * 1.3 + 9.) + n.z * .4);
    /* inner depth colour where clear */
    let inner = mix(vec3f(.27, .38, .39), vec3f(.44, .54, .54), n3(p2 * .22 + 5.));
    let clear = (1. - cloud * .8) * (1. - dense * .45) * (1. - crack * .8) * (1. - shade) * (1. - frost * .8) * (1. - cap);
    var body = mix(vec3f(.4, .5, .51), vec3f(.66, .73, .73), cloud);
    body = mix(body, vec3f(.3, .52, .5), dense * .5);
    body *= 1. - max(crack * .75, shade * 1.3);
    alb = mix(mix(body, inner, clear * .75), vec3f(.84, .88, .9), frost * .5);
    alb = mix(iceTone(alb), iceTone(vec3f(.87, .9, .93)), cap);
    /* face folds, creases and grain */
    let fd = 1. - smoothstep(25., 80., d / F.detail.x);
    let hq = o * .75 + vec3f(n3(o * .3 + 3.), n3(o * .3 + 7.), 0.) * 1.6; let h0 = n3(hq);
    let crease = smoothstep(.8, .98, 1. - abs(h0 * 2. - 1.));
    let hg = vec3f(n3(hq + vec3f(.2, 0., 0.)), n3(hq + vec3f(0., .2, 0.)), n3(hq + vec3f(0., 0., .2))) - h0;
    let gq = w * 34.; let g0 = n3(gq);
    let gg = vec3f(n3(gq + vec3f(.5, 0., 0.)), n3(gq + vec3f(0., .5, 0.)), n3(gq + vec3f(0., 0., .5))) - g0;
    n = normalize(n + (hg * .5 + gg * .2 * fd) * (1. - cap));
    /* tone panels and streaks */
    let q1 = vec3f(dot(o, n2) * .42, dot(o, n4) * .5, o.z * .13 + dot(o.xy, n1.xy) * .2); let q2 = vec3f(dot(o, n4) * 1.3 + 3.7, dot(o, n2) * .9, o.z * .5 + dot(o.xy, n2.xy) * .6);
    let t1 = fract(sin(dot(floor(q1), vec3f(127.1, 311.7, 74.7)) + sid) * 43758.5453); let t2 = fract(sin(dot(floor(q2), vec3f(269.5, 183.3, 41.9)) + sid) * 43758.5453);
    let streak = n3(vec3f(o.xy * 2.6, o.z * .12));
    alb *= mix(1., (.66 + .5 * t1 + .2 * (t2 - .5)) * (.92 + .16 * streak) * (.93 + .14 * g0 * fd), 1. - cap);
    alb = mix(alb, iceTone(vec3f(.9, .93, .93)), crease * .18 * (1. - cap));
    /* desaturate */
    alb = mix(alb, vec3f(dot(alb, vec3f(.3, .59, .11))) * .84, .5 * (1. - cap));
    snowy = max(cap, .45 + .4 * frost); rough = mix(.55 + cloud * .15 + frost * .2, .92, cap); coat = .08 * (1. - cap) * (1. - frost * .6); ao = 1.;
    /* scattered light inside */
    emit = mix(inner, vec3f(.4), .45) * vec3f(.8, .95, 1.) * .05 * F.sunCol.rgb * (1. - cap) * (.7 + .6 * t1);
  }
  else if (mat == 14) {
    /* rime, snow, icicles */
    let w = i.wp; let wq = w * vec3f(3.1, 3.1, .6); let k1 = n3(wq);
    alb = mix(vec3f(.62, .7, .72), i.c.rgb, smoothstep(.2, .6, k1 * .6 + n3(w * 8.) * .4));
    n = normalize(n + (vec3f(n3(wq + vec3f(.3, 0., 0.)), n3(wq + vec3f(0., .3, 0.)), n3(wq + vec3f(0., 0., .3))) - k1) * 1.6);
    rough = mix(.3, .9, smoothstep(.3, .6, k1)); ao = 1.; snowy = .5 + .5 * smoothstep(.3, .6, k1);
    alb = iceTone(alb); emit = alb * vec3f(.52, .66, .63) * F.sunCol.rgb * .08;
  }
  else if (mat == 15) {
    /* bronze with patina runs and dark pits */
    let w = i.wp; let g = n3(w * 6.) * .5 + n3(w * 19.) * .5;
    let run = n3(w * vec3f(1.7, 1.7, .22)) * .55 + n3(w * vec3f(.45, .45, .35) + 7.) * .45;
    let pat = smoothstep(.45, .68, run + .04);
    alb = mix(i.c.rgb * (.7 + .6 * g), mix(vec3f(.05, .17, .14), vec3f(.16, .34, .27), n3(w * 2.3 + 3.)) * (.76 + .48 * g), pat * .9);
    alb *= 1. - .8 * smoothstep(.8, .84, n3(w * vec3f(1.3, 1.3, .9) + 21.));
    let k0 = n3(w * 3.1);
    n = normalize(n + vec3f(n3(w * 3.1 + vec3f(.31, 0., 0.)) - k0, n3(w * 3.1 + vec3f(0., .31, 0.)) - k0, n3(w * 3.1 + vec3f(0., 0., .31)) - k0) * .8);
    rough = mix(.42, .9, pat); metal = .55 * (1. - pat);
    if (basinDetail == 2 && F.detail.w > .5) {
      let flat = normalize(i.n); let ph = copperFace(w * 1.7, rockBlend(flat), wpx * 1.7, wpy * 1.7, flat, .24);
      alb = ph.col * (.8 + 1.2 * i.c.r); n = ph.n; metal = .4 * (1. - smoothstep(.6, 1., alb.g / max(alb.r, .001))); rough = .84 - .6 * metal;
    }
  }
  else if (mat == 16) {
    /* slate horn: ribbed stumps; red vertex colour: smooth bone; dark: plum wet cap */
    let w = i.wp; let mx = max(i.c.r, max(i.c.g, i.c.b)); let gl = 1. - smoothstep(.06, .2, mx); let bone = step(.5, i.c.r);
    let g = n3(w * 5.) * .5 + n3(w * 17.) * .5;
    var tg = cross(vec3f(0., 0., 1.), n); tg = tg / max(length(tg), .001);
    let d = (fract(atan2(n.y, n.x) * (14. / 6.2832)) - .5) * 2.; let rk = (1. - smoothstep(.5, .95, abs(n.z))) * (1. - gl) * (1. - bone);
    let gap = smoothstep(.7, .96, abs(d)) * rk;
    let k0 = n3(w * 1.6); let k1 = n3(w * 7.);
    n = normalize(n + tg * d * .9 * rk + vec3f(n3(w * 1.6 + vec3f(.4, 0., 0.)) - k0, n3(w * 1.6 + vec3f(0., .4, 0.)) - k0, n3(w * 1.6 + vec3f(0., 0., .4)) - k0) * (1.6 * gl + 1.2 * bone)
      + vec3f(n3(w * 7. + vec3f(.2, 0., 0.)) - k1, n3(w * 7. + vec3f(0., .2, 0.)) - k1, n3(w * 7. + vec3f(0., 0., .2)) - k1) * .5 * max(gl, bone));
    alb = mix(vec3f(.045, .05, .08), vec3f(.085, .095, .15), n3(w * .6 + 5.)) * (.75 + .5 * g) * (1. - .85 * gap) * (1. + .25 * bone);
    alb = mix(alb, vec3f(.09, .06, .11) * (.8 + .4 * g), gl * (.45 + .55 * n3(w * .3 + 2.))); rough = mix(mix(.4, .24, gl), mix(.72, .3, smoothstep(.5, .8, n3(w * 1.3 + 4.)) * smoothstep(.1, .7, n.z)), bone); alb = alb * mix(1., .5 + .55 * n3(w * 2.3 + 9.), bone);
    if (bone > .5 && basinDetail == 2 && F.detail.w > .5) {
      let flat = normalize(i.n); let ph = boneFace(w * 1.9, rockBlend(flat), wpx * 1.9, wpy * 1.9, flat, .7);
      alb = ph.col * 1.15; n = ph.n; rough = .45;
    }
    /* vertebrae (colour g, b: the spine's tangent): grooves between, a hollow sunk in each side */
    let sv = fract(i.uv.y); let onb = step(.5, i.uv.y) * bone; let grv = (1. - smoothstep(.0, .09, min(sv, 1. - sv))) * onb;
    let ex = (fract(i.uv.x * 2. + .5) - .5) * .5 / .1; let ey = (sv - .5) / .21; let q = ex * ex + ey * ey; let hol = (1. - smoothstep(.25, 1., q)) * onb;
    let sT = vec3f(0., i.c.g * 2. - 1., i.c.b * 2. - 1.); let sU = cross(sT, n);
    n = normalize(n - (sU * ex + sT * ey) * 1.5 * hol * smoothstep(.0, .5, q) + sT * select(1., -1., sv < .5) * grv * .9);
    alb = alb * (1. - .6 * grv) * (1. - .45 * hol * (1. - smoothstep(.0, .8, q))); rough = mix(rough, .8, grv);
  }
  else if (mat == 18) {
    /* Dust-stained ceramic and dark alloy on the NeoMojara ring. */
    let uv = vec2f(i.lp.y + i.lp.x * .61, i.lp.z + i.lp.x * .83);
    let stain = vnoise(uv * vec2f(5., 1.4)) * .6 + vnoise(uv * 22.) * .4;
    let grain = vnoise(uv * 85.);
    let ceramic = smoothstep(.23, .36, alb.r);
    let dust = smoothstep(.12, .95, n.z) * (.13 + stain * .24);
    alb = mix(alb, vec3f(.36, .23, .13), dust) * (.5 + .79 * stain + .22 * grain);
    alb *= 1. - .42 * smoothstep(.68, .84, stain);
    metal = .58 * (1. - ceramic);
    rough = .43 + .19 * stain + .13 * ceramic;
    // Warm bounce from the dust below, strongest on exposed ceramic panels.
    let rim = smoothstep(1.02, 1.54, abs(i.lp.x));
    emit = alb * vec3f(.59, .46, .32) * (.16 + .58 * rim + .26 * ceramic) * (1. - .75 * max(dot(n, F.sun.xyz), 0.));
    ao = .86;
  }
  else if (mat == 17) { alb = i.c.rgb; rough = .07; coat = 1.; emit = i.c.rgb * .5; } /* glossy shot ball */
  else if (mat == 7) { emit = i.tint.rgb * i.tint.a * 10.; alb = vec3f(.03) + i.tint.rgb * .05; rough = .3; }
  else if (mat == 9) {
    /* blast fire, tint.a = heat 1..0 */
    let heat = i.tint.a; let nv = max(dot(n, v), 0.);
    let f = fbm(i.lp.xy * 3. + vec2f(F.eye.w * 1.3, i.tint.r * 9.)) * .5 + fbm(i.lp.yz * 3. + vec2f(7. + i.tint.r * 5., F.eye.w * -1.1)) * .5;
    let left = f * (.3 + nv) - (1. - heat) * .8;
    if (left < 0.) { discard; }
    emit = mix(vec3f(.9, .1, .01), vec3f(1., .7, .3), smoothstep(0., .28, left)) * (.25 + 2.2 * smoothstep(0., .3, left) + 6. * heat * heat);
    alb = vec3f(0.); rough = 1.;
    /* tint.g: 0 fire, 1 green, 2 blue, 3 red, 4 smoke */
    if (i.tint.g > 3.5) { emit = vec3f(0.); alb = vec3f(.3); }
    else if (i.tint.g > .5) { let pc = select(select(vec3f(1., .05, .03), vec3f(.08, .3, 1.), i.tint.g < 2.5), vec3f(.08, 1., .15), i.tint.g < 1.5);
      emit = mix(pc, vec3f(1.), smoothstep(.25, .7, left) * .45) * (.25 + 2.2 * smoothstep(0., .3, left) + 6. * heat * heat); }
  }
  if (i.tint.a < -.99) { /* workshop rocket: copper chevrons on graphite */
    let mark = step(.58,fract(i.lp.x*8. + abs(i.lp.y)*2.));
    alb = mix(vec3f(.09,.105,.15),vec3f(.95,.28,.022),mark);
    emit += vec3f(1.,.17,.01)*smoothstep(.26,.32,abs(i.lp.x))*2.;
  }
  // Local coordinates keep deposits attached to the rotating tyre or belt shoe.
  if (mat == 29) {
    // Match the layered frost and sunlit crowns on the NHX barriers.
    let wq = i.wp * vec3f(3.1,3.1,.45);
    let k1 = n3(wq);
    let k2 = n3(i.wp * vec3f(8.5,8.5,1.7) + 7.);
    let body = smoothstep(.2,.6,k1*.6+k2*.4);
    let fade = (1.-smoothstep(35.,110.,distance(F.eye.xyz,i.wp)/F.detail.x)) * (1.-smoothstep(.03,.13,span));
    let cap = smoothstep(.76,.98,n.z);
    let frost = mix(vec3f(.62,.71,.75),vec3f(.85,.88,.90),body);
    alb = iceTone(mix(frost,vec3f(.87,.9,.93),cap)*(.93+.14*k2));
    let perturb = vec3f(n3(wq+vec3f(.3,0.,0.)),n3(wq+vec3f(0.,.3,0.)),n3(wq+vec3f(0.,0.,.3))) - k1;
    n = normalize(n + (perturb * 1.3 + (k2-.5)*vec3f(.25,.25,0.))*fade);
    rough = mix(.76,.92,cap);
    snowy = max(cap,.6*body);
    emit = alb * vec3f(.52,.66,.63) * F.sunCol.rgb * .08 * (1.-cap);
  }
  let cinderHeap = mat == 30 && F.sty.x == 1.;
  if (cinderHeap) {
    let earth = cinderGround(i.wp,normalize(i.n),span/F.detail.x,false);
    alb = earth.col;
    n = earth.normal;
  } else if (mat == 30 && basinDetail == 2 && F.detail.w > .5 && F.soil.w > .5) {
    let g = windSand(i.wp.xy, wpx.xy, wpy.xy);
    alb = g[0] * mix(vec3f(1.), vec3f(1.06,1.09,1.12), smoothstep(.1,.5,i.lp.z));
    n = normalize(normalize(i.n) - g[1]);
  } else if (mat == 30) {
    let p = i.wp.xy;
    let wind = vec2f(.8,.6);
    let q = vec2f(dot(p,wind),dot(p,vec2f(-wind.y,wind.x)));
    let fine = 1.-smoothstep(.005,.021,span);
    let near = 1.-smoothstep(.018,.064,span);
    let crest = smoothstep(.1,.5,i.lp.z);
    let dune = vnoise(q*vec2f(2.4,1.7));
    let grain = ochreGrain(p,near);
    let crystals = (vnoise(p*94.)-.5)*fine;
    // The lee face is smooth. Short irregular ripples survive in sheltered pockets.
    let shelter = smoothstep(.4,.8,dune)*near*smoothstep(.58,.84,n.z);
    let phi = q.x*43. + 6.*dune + vnoise(q*6.)*1.7;
    let colour = ochreSand(p,grain,0.);
    let minerals = (grain-.5)*.37 + crystals*.46 + (dune-.5)*.13;
    alb = colour * (1.+minerals+.043*sin(phi)*shelter) * mix(vec3f(1.),vec3f(1.19,1.29,1.4),crest);
    let grit = vec2f(grain-.5, vnoise(p*26.+3.)-.5)*near;
    n = normalize(n + vec3f(.105*grit + wind*.043*cos(phi)*shelter,0.));
    let foot = 1.-smoothstep(.02,.2,i.lp.z);
    alb = mix(alb,colour,foot);
    // Warm bounce from sunlit sand softens the transition into the lee.
    emit = alb * F.sunCol.rgb * vec3f(.028,.021,.012) * (1.-foot) * (1.-smoothstep(.0,.47,dot(n,F.sun.xyz)));
    let baseGrain = vec2f(vnoise(p*12.)-.5,vnoise(p*12.+13.)-.5);
    n = normalize(mix(n,normalize(i.n)+vec3f(baseGrain*.14,0.),foot));
  }
  if (mat == 28 || mat == 29 || mat == 30) {
    let pressed = select(alb*.23,alb*.9,F.sty.x == 2.);
    alb = mix(alb,pressed,imprint(i.wp)); rough = select(.92,.83,cinderHeap);
  }
  var contact = 0.;
  if (mat == 27 && i.tint.a > 0.) {
    let rim = .13 + .135 * vnoise(i.lp.xy * 4.) + .045 * (n3(i.lp * 28.) - .5);
    let bottom = 1. - smoothstep(.015,.21,i.uv.x);
    contact = (1. - smoothstep(rim - .085, rim + .012, i.uv.x)) * (.38 + .94 * bottom);
  } else if (i.tint.b < -.5 && i.tint.b > -1.5 && (mat == 1 || mat == 5)) {
    let radius = length(i.lp.xz) / i.tint.r;
    let shoulder = abs(i.lp.y) / i.tint.g;
    contact = smoothstep(.86,.975,radius) * (1. - smoothstep(.72,.99,shoulder));
  } else if (i.tint.b < -1.5 && (mat == 24 || mat == 25)) {
    contact = smoothstep(.001,.014,i.lp.z) * (1. - smoothstep(.15,.202,abs(i.lp.y)));
  }
  if (contact > 0. && i.tint.a > 0.) {
    // Basalt dust, snow, verdigris, ash, desert sand and furnace slag.
    let dust = array<vec3f,7>(vec3f(.22,.19,.16), vec3f(.36,.14,.065), vec3f(.82,.92,1.),
      vec3f(.15,.31,.19), vec3f(.29,.28,.39), vec3f(.65,.34,.125), vec3f(.35,.19,.13));
    let p = i.lp + vec3f(.37,.13,.71);
    let clumps = mix(n3(p*15.),.5,smoothstep(.012,.065,span));
    let grain = mix(n3(p*74.),.5,fineFade);
    let density = .07 + .42 * smoothstep(.28,.78,clumps*.7 + grain*.3);
    let sediment = select(0., .18 * (1. - smoothstep(0.,.16,i.uv.x)), mat == 27);
    let cover = contact * i.tint.a * (density + sediment);
    alb = mix(alb,dust[clamp(i32(F.sty.x),0,6)],cover);
    if (F.sty.x == 2.) { emit += vec3f(.09,.12,.15) * cover; }
    rough = mix(rough,.94,cover); metal *= 1. - cover;
  }
  let sh = shadow(i.wp, n);
  if (mat == 24 || mat == 25) { /* Original tread materials without sun or grazing glints. */
    let base = surfaceLight(alb,n,v,rough,metal,sh,ao,true);
    // Merge subpixel bars and pads into one tread tone.
    let fade = (1. - smoothstep(.08,.35,abs(dot(n,v)))) * fineFade;
    let mean = vec3f(.028,.03,.033) * mix(1.,.2,F.sty.w);
    return vec4f(haze(mix(base + emit,mean,fade),i.wp),1.);
  }
  if (mat == 23) { /* Matte track hardware and rear tabs: diffuse light only. */
    let ambient = mix(vec3f(.15,.16,.19),vec3f(.035,.04,.07),F.sty.w);
    let diffuse = F.sunCol.rgb * (max(dot(n,F.sun.xyz),0.) * sh / PI);
    return vec4f(haze(alb * (ambient + diffuse) * .46,i.wp),1.);
  }
  if (mat == 0 || mat == 8 || mat == 2 || mat == 10 || mat == 3 || mat == 19) {
    rough = sqrt(sqrt(min(1., rough * rough * rough * rough + variance)));
    coat *= 1. / (1. + 70. * variance);
  }
  var c = lit(alb, n, v, rough, metal, sh, ao) + emit;
  if (snowGlintsAll && F.sty.x == 2. && snowy > .01) {
    let sunlit = snowy * sh*sh * (1. - smoothstep(70.,170.,distance(F.eye.xyz,i.wp)/F.detail.x)) * smoothstep(.08,.3,dot(n,F.sun.xyz));
    if (sunlit > .01) { c += F.sunCol.rgb * 16. * sunlit * snowSpark(i.wp,wpx,wpy,normalize(i.n),n,v); }
  }
  if (coat > 0.) {
    /* clear coat reflection */
    let nv = max(dot(n, v), 0.); let f = (.04 + .96 * pow(1. - nv, 5.)) * coat * .6;
    let r = reflect(-v, n); let h = normalize(F.sun.xyz + v);
    c += skyBase(vec3f(r.xy, abs(r.z))) * f * ao + F.sunCol.rgb * pow(max(dot(n, h), 0.), 500.) * .9 * sh * coat;
  }
  // Feather the skirt in unscaled model space so the transition shrinks with wear.
  if (mat == 29 || mat == 30) {
    var coverage = smoothstep(.018,.145,i.lp.z);
    if (F.sty.x == 1.) {
      let grains = ochreGrain(i.wp.xy,1.-smoothstep(.018,.08,span));
      coverage = smoothstep(.004,.116,i.lp.z + (grains-.5)*.046);
    }
    if (coverage == 0.) { discard; }
    return vec4f(haze(c,i.wp),coverage);
  }
  return vec4f(haze(c, i.wp), 1.);
}`;

// ---- shadow map
const SHADOW_WGSL = /*wgsl*/`
struct Frame { vp: mat4x4f, ivp: mat4x4f, sunVP: mat4x4f, eye: vec4f, sun: vec4f, sunCol: vec4f, fog: vec4f, trk: vec4f };
@group(0) @binding(0) var<uniform> F: Frame;
` + MESH_IO + /*wgsl*/`
@vertex fn vsMesh(i: VI) -> @builtin(position) vec4f { if (i32(round(i.c.a * 255.)) == 12) { return vec4f(2., 2., 2., 1.); } /* no flame shadow */ return F.sunVP * (mat4x4f(i.m0, i.m1, i.m2, i.m3) * vec4f(i.p, 1.)); }
@vertex fn vsPlain(@location(0) p: vec3f) -> @builtin(position) vec4f { return F.sunVP * vec4f(p, 1.); }`;

// ---- post: bloom down/up chain and tone mapping
const POST_VS = /*wgsl*/`
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO { let p = vec2f(f32(i32(i) / 2) * 4. - 1., f32(i32(i) % 2) * 4. - 1.); return VO(vec4f(p, 0., 1.), p * vec2f(.5, -.5) + .5); }
@group(0) @binding(0) var T: texture_2d<f32>;
@group(0) @binding(1) var S: sampler;
`;
const BLOOM_DOWN = POST_VS + /*wgsl*/`
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let t = 1. / vec2f(textureDimensions(T));
  var c = textureSampleLevel(T, S, i.uv, 0.).rgb * 4.;
  c += textureSampleLevel(T, S, i.uv + t * vec2f(-1., -1.), 0.).rgb + textureSampleLevel(T, S, i.uv + t * vec2f(1., -1.), 0.).rgb + textureSampleLevel(T, S, i.uv + t * vec2f(-1., 1.), 0.).rgb + textureSampleLevel(T, S, i.uv + t * vec2f(1., 1.), 0.).rgb;
  return vec4f(c / 8., 1.);
}`;
// half-size copy
const HALF_WGSL = POST_VS + /*wgsl*/`
@fragment fn fs(i: VO) -> @location(0) vec4f { return textureSampleLevel(T, S, i.uv, 0.); }`;
// first downsample with bright-pass
const BLOOM_FIRST = POST_VS + /*wgsl*/`
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let t = 1. / vec2f(textureDimensions(T));
  var c = vec3f(0.);
  for (var k = 0; k < 4; k++) { let o = vec2f(f32(k % 2) * 2. - 1., f32(k / 2) * 2. - 1.) * t; let s = min(textureSampleLevel(T, S, i.uv + o, 0.).rgb, vec3f(40.)); let l = max(s.r, max(s.g, s.b)); c += s * smoothstep(1.3, 3.5, l); }
  return vec4f(c / 4., 1.);
}`;
const BLOOM_UP = POST_VS + /*wgsl*/`
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let t = 1. / vec2f(textureDimensions(T));
  var c = vec3f(0.);
  c += textureSampleLevel(T, S, i.uv + t * vec2f(-1., 0.), 0.).rgb * 2. + textureSampleLevel(T, S, i.uv + t * vec2f(1., 0.), 0.).rgb * 2. + textureSampleLevel(T, S, i.uv + t * vec2f(0., -1.), 0.).rgb * 2. + textureSampleLevel(T, S, i.uv + t * vec2f(0., 1.), 0.).rgb * 2.;
  c += textureSampleLevel(T, S, i.uv + t * vec2f(-1., -1.), 0.).rgb + textureSampleLevel(T, S, i.uv + t * vec2f(1., -1.), 0.).rgb + textureSampleLevel(T, S, i.uv + t * vec2f(-1., 1.), 0.).rgb + textureSampleLevel(T, S, i.uv + t * vec2f(1., 1.), 0.).rgb;
  return vec4f(c / 12., 1.);
}`;
const COMPOSITE_WGSL = POST_VS + /*wgsl*/`
@group(0) @binding(2) var B: texture_2d<f32>;
@group(0) @binding(3) var<uniform> P: vec4f; /* exposure, bloom, seconds, - */
fn aces(x: vec3f) -> vec3f { return clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), vec3f(0.), vec3f(1.)); }
@fragment fn fs(i: VO) -> @location(0) vec4f {
  var c = textureSampleLevel(T, S, i.uv, 0.).rgb + textureSampleLevel(B, S, i.uv, 0.).rgb * P.y;
  let q = i.uv - .5; c *= 1. - dot(q, q) * .55;
  c = aces(c * P.x);
  c = pow(c, vec3f(1. / 2.2));
  /* dither */
  let g = fract(sin(dot(i.pos.xy + P.z, vec2f(12.9898, 78.233))) * 43758.5453);
  return vec4f(c + (g - .5) / 255., 1.);
}`;

// Post AA on the tone-mapped scene, HUD and menus at native resolution.
const FXAA_WGSL = POST_VS + /*wgsl*/`
fn rgb(p: vec2f) -> vec3f { return textureSampleLevel(T,S,p,0.).rgb; }
fn lum(c: vec3f) -> f32 { return dot(c,vec3f(.299,.587,.114)); }
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let d = 1. / vec2f(textureDimensions(T)); let p = i.uv;
  let c = rgb(p); let m = lum(c);
  let nw = lum(rgb(p - d)); let se = lum(rgb(p + d));
  let ne = lum(rgb(p + vec2f(d.x,-d.y))); let sw = lum(rgb(p + vec2f(-d.x,d.y)));
  let lo = min(m,min(min(nw,ne),min(sw,se)));
  let hi = max(m,max(max(nw,ne),max(sw,se)));
  if (hi - lo < max(.03125, hi * .125)) { return vec4f(c,1.); }
  let dir = vec2f(sw + se - nw - ne, nw + sw - ne - se);
  let bias = max((nw + ne + sw + se) * .03125, .0078125);
  let span = clamp(dir / (min(abs(dir.x),abs(dir.y)) + bias),vec2f(-8.),vec2f(8.)) * d;
  let a = .5 * (rgb(p - span / 6.) + rgb(p + span / 6.));
  let b = .5 * a + .25 * (rgb(p - span * .5) + rgb(p + span * .5));
  return vec4f(select(b,a,lum(b) < lo || lum(b) > hi),1.);
}`;

// SMAA 1x Medium (Jimenez et al., v2.8; see smaa.js for sources and licenses).
const SMAA_EDGES = POST_VS + /*wgsl*/`
fn rgb(p: vec2f) -> vec3f { return textureSampleLevel(T,S,p,0.).rgb; }
fn delta(a: vec3f,b: vec3f) -> f32 { let c = abs(a - b); return max(c.r,max(c.g,c.b)); }
@fragment fn fs(i: VO) -> @location(0) vec2f {
  let d = 1. / vec2f(textureDimensions(T)); let p = i.uv;
  let x = vec2f(d.x,0.); let y = vec2f(0.,d.y);
  let c = rgb(p); let l = rgb(p - x); let t = rgb(p - y);
  let e = vec2f(delta(c,l),delta(c,t));
  if (max(e.x,e.y) < .1) { return vec2f(0.); }
  let nearMax = max(max(e.x,e.y),max(delta(c,rgb(p + x)),delta(c,rgb(p + y))));
  let localMax = max(nearMax,max(delta(l,rgb(p - 2. * x)),delta(t,rgb(p - 2. * y))));
  return step(vec2f(max(.1,.5 * localMax)),e);
}`;
const SMAA_WEIGHTS = POST_VS + /*wgsl*/`
@group(0) @binding(2) var areaTex: texture_2d<f32>;
@group(0) @binding(3) var searchTex: texture_2d<f32>;
fn edges(p: vec2f, vertical: bool) -> vec2f {
  let e = textureSampleLevel(T,S,p,0.).rg;
  return select(e,e.gr,vertical);
}
/* Probe two edges at a time, take the exact end from the last probe's bits. */
fn walk(p: vec2f, axis: vec2f, vertical: bool, side: f32) -> f32 {
  var offset = select(-.25,1.25,side > 0.);
  var e = vec2f(0.,1.);
  for (var k = 0; k < 8; k++) {
    e = edges(p + offset * axis,vertical);
    offset += 2. * side;
    if (e.y <= .8281 || e.x > 0.) { break; }
  }
  let uv = vec2f(.5 * e.x + select(0.,.5,side > 0.),e.y);
  let pos = min(vec2i(uv * vec2f(66.,33.)),vec2i(65,32));
  let extra = round(textureLoad(searchTex,pos,0).r * 255.);
  return offset + side * (extra - 3.25);
}
fn weights(p: vec2f, axis: vec2f, across: vec2f, vertical: bool) -> vec2f {
  let start = p - .125 * across;
  let a = walk(start,axis,vertical,-1.);
  let b = walk(start,axis,vertical,1.);
  let q = p - .25 * across;
  let crossEdges = vec2f(edges(q + a * axis,vertical).x,edges(q + (b + 1.) * axis,vertical).x);
  let coord = 16. * round(4. * crossEdges) + sqrt(abs(vec2f(a,b)));
  return textureSampleLevel(areaTex,S,(coord + .5) / 80.,0.).rg;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let d = 1. / vec2f(textureDimensions(T));
  let x = vec2f(d.x,0.); let y = vec2f(0.,d.y);
  let e = edges(i.uv,false);
  var ns = vec2f(0.); var we = vec2f(0.);
  if (e.y > .5) { ns = weights(i.uv,x,y,false); }
  if (e.x > .5) { we = weights(i.uv,y,x,true); }
  return vec4f(ns,we);
}`;
const SMAA_BLEND = POST_VS + /*wgsl*/`
@group(0) @binding(2) var blendTex: texture_2d<f32>;
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let d = 1. / vec2f(textureDimensions(T)); let p = i.uv;
  let a = textureSampleLevel(blendTex,S,p,0.);
  let right = textureSampleLevel(blendTex,S,p + vec2f(d.x,0.),0.).a;
  let down = textureSampleLevel(blendTex,S,p + vec2f(0.,d.y),0.).g;
  let x = select(-a.b,right,right > a.b); let y = select(-a.r,down,down > a.r);
  let shift = select(vec2f(0.,y),vec2f(x,0.),abs(x) > abs(y));
  return textureSampleLevel(T,S,p + shift * d,0.);
}`;
