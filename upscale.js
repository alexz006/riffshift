/* EASU and RCAS fragment passes, adapted from @pmndrs/upscaler and AMD FidelityFX Super Resolution 1 (ffx_fsr1.h).
Copyright (c) 2026 Dennis Smolek
Copyright (c) 2021-2023 Advanced Micro Devices, Inc. All rights reserved.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE. */
self.UPSCALE = {
  easu: `
fn px(p: vec2i) -> vec3f { return textureLoad(T, clamp(p, vec2i(0), vec2i(textureDimensions(T)) - 1), 0).rgb; }
fn luma(c: vec3f) -> f32 { return .5 * c.r + c.g + .5 * c.b; }
fn edge(w: f32, a: f32, b: f32, c: f32, d: f32, e: f32) -> vec3f {
  let dir = vec2f(d - b, e - a);
  let top = max(vec2f(max(abs(d - c), abs(c - b)), max(abs(e - c), abs(c - a))), vec2f(1e-5));
  let len = clamp(abs(dir) / top, vec2f(0.), vec2f(1.));
  return vec3f(dir, dot(len, len)) * w;
}
fn tap(off: vec2f, dir: vec2f, len: vec2f, lob: f32, clp: f32, c: vec3f) -> vec4f {
  let v = vec2f(dot(off, dir), dot(off, vec2f(-dir.y, dir.x))) * len;
  let d2 = min(dot(v, v), clp);
  let b = .4 * d2 - 1.; let a = lob * d2 - 1.;
  let w = (1.5625 * b * b - .5625) * a * a;
  return vec4f(c * w, w);
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let at = i.uv * vec2f(textureDimensions(T)) - .5; let ip = vec2i(floor(at)); let p = fract(at);
  let b = px(ip + vec2i(0, -1)); let c = px(ip + vec2i(1, -1));
  let e = px(ip + vec2i(-1, 0)); let f = px(ip); let g = px(ip + vec2i(1, 0)); let h = px(ip + vec2i(2, 0));
  let q = px(ip + vec2i(-1, 1)); let j = px(ip + vec2i(0, 1)); let k = px(ip + vec2i(1, 1)); let l = px(ip + vec2i(2, 1));
  let n = px(ip + vec2i(0, 2)); let o = px(ip + vec2i(1, 2));
  let lf = luma(f); let lg = luma(g); let lj = luma(j); let lk = luma(k);
  let s = edge((1. - p.x) * (1. - p.y), luma(b), luma(e), lf, lg, lj) + edge(p.x * (1. - p.y), luma(c), lf, lg, luma(h), lk)
    + edge((1. - p.x) * p.y, lf, luma(q), lj, lk, luma(n)) + edge(p.x * p.y, lg, lj, lk, luma(l), luma(o));
  let r = dot(s.xy, s.xy);
  let dir = select(s.xy * inverseSqrt(max(r, 1e-12)), vec2f(1., 0.), r < 1. / 32768.);
  let len = s.z * s.z * .25;
  let stretch = 1. / max(abs(dir.x), abs(dir.y));
  let len2 = vec2f(1. + (stretch - 1.) * len, 1. - .5 * len);
  let lob = .5 - .29 * len; let clp = 1. / lob;
  let t = tap(vec2f(0., -1.) - p, dir, len2, lob, clp, b) + tap(vec2f(1., -1.) - p, dir, len2, lob, clp, c)
    + tap(vec2f(-1., 0.) - p, dir, len2, lob, clp, e) + tap(-p, dir, len2, lob, clp, f)
    + tap(vec2f(1., 0.) - p, dir, len2, lob, clp, g) + tap(vec2f(2., 0.) - p, dir, len2, lob, clp, h)
    + tap(vec2f(-1., 1.) - p, dir, len2, lob, clp, q) + tap(vec2f(0., 1.) - p, dir, len2, lob, clp, j)
    + tap(vec2f(1., 1.) - p, dir, len2, lob, clp, k) + tap(vec2f(2., 1.) - p, dir, len2, lob, clp, l)
    + tap(vec2f(0., 2.) - p, dir, len2, lob, clp, n) + tap(vec2f(1., 2.) - p, dir, len2, lob, clp, o);
  return vec4f(clamp(t.rgb / t.w, min(min(f, g), min(j, k)), max(max(f, g), max(j, k))), 1.);
}`,
  rcas: `
fn px(p: vec2i) -> vec3f { return textureLoad(T, clamp(p, vec2i(0), vec2i(textureDimensions(T)) - 1), 0).rgb; }
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy); let e = px(p);
  let b = px(p + vec2i(0, -1)); let d = px(p + vec2i(-1, 0)); let f = px(p + vec2i(1, 0)); let h = px(p + vec2i(0, 1));
  let lo = min(min(b, d), min(f, h)); let hi = max(max(b, d), max(f, h));
  let lobes = max(-min(lo, e) / max(4. * hi, vec3f(1e-5)), (1. - max(hi, e)) / min(4. * lo - 4., vec3f(-1e-5)));
  let lobe = max(-.1875, min(max(lobes.r, max(lobes.g, lobes.b)), 0.)) * exp2(-SHARP);
  return vec4f((lobe * (b + d + f + h) + e) / (4. * lobe + 1.), 1.);
}`
};
