// Rendering: sun shadow map, HDR scene, glow, tone mapping
const SUN = (() => { const a = 24 * D2R, h = 205 * D2R; return [cos(a) * cos(h), cos(a) * sin(h), sin(a)]; })(); // direction to the sun
const SUN_COL = [9.2, 6.2, 3.9];
const INST_MAX = 2400, INST_F = 28; // per instance: matrix, tint, damage, part place
const frameF = new Float32Array(248), frameU = ubuf(frameF.byteLength, 'frame'), postF = new Float32Array(4), postU = ubuf(16, 'post');
const instF = new Float32Array(INST_MAX * INST_F), instB = device.createBuffer({ size: instF.byteLength, usage: BU.VERTEX | BU.COPY_DST });
const mVP = new Float32Array(16), mV = new Float32Array(16), mP = new Float32Array(16), mIVP = new Float32Array(16), mSun = new Float32Array(16), mTmp = new Float32Array(16);

const frameBGL = device.createBindGroupLayout({ entries: [
  { binding: 0, visibility: SS.VERTEX | SS.FRAGMENT, buffer: {} },
  { binding: 1, visibility: SS.FRAGMENT, texture: { sampleType: 'depth' } },
  { binding: 2, visibility: SS.FRAGMENT, sampler: { type: 'comparison' } },
  { binding: 3, visibility: SS.FRAGMENT, texture: {} }, { binding: 4, visibility: SS.FRAGMENT, sampler: {} },
  { binding: 5, visibility: SS.FRAGMENT, texture: {} }, { binding: 6, visibility: SS.FRAGMENT, sampler: {} },
  { binding: 7, visibility: SS.FRAGMENT, texture: {} },
  { binding: 8, visibility: SS.FRAGMENT, texture: { viewDimension: '2d-array' } }, { binding: 9, visibility: SS.FRAGMENT, sampler: {} }] });
const shadowBGL = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: SS.VERTEX, buffer: {} }] });
const frameLay = device.createPipelineLayout({ bindGroupLayouts: [frameBGL] }), shadowLay = device.createPipelineLayout({ bindGroupLayouts: [shadowBGL] });
const tSun = tex(max(SH_N, 1), max(SH_N, 1), DEPTH, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING), sunV = tSun.createView();
// Painted horizon panorama, loaded in three sizes from sky<planet>.js, x.js, a.js + b.js
// Road style per planet, ?road=N overrides
const ROAD_Q = typeof devRoadPick === 'function' ? devRoadPick() : null, roadStyle = (p) => ROAD_Q !== null ? +ROAD_Q | 0 : PLANETS[p].road | 0;
const PANO = { mojave: [0.1744, 0.6013, 0.314, 0.157, 0.072, 28, 2.2, 0.218, 0.094, 0.037, 0.0013, 0.7184], cinder: [0.4366, 0.7854, 0.332, 0.18, 0.097, 28, 2.2, 0.143, 0.059, 0.031, 0.0013, 0.592], brine: [0.4437, 0.7854, 0.214, 0.287, 0.297, 28, 2.2, 0.124, 0.19, 0.197, 0.0013, 0.59], brine2: [0.4394, 0.7854, 0.394, 0.453, 0.449, 28, 2.2, 0.109, 0.15, 0.151, 0.0013, 0.5], verdigris: [0.3647, 0.7854, 0.282, 0.296, 0.197, 28, 2.2, 0.112, 0.147, 0.09, 0.0013, 0.605], verdigris2: [0.35, 0.7854, 0.201, 0.205, 0.135, 28, 2.2, 0.107, 0.134, 0.082, 0.0013, 0.51], cinder2: [0.3706, 0.7854, 0.233, 0.115, 0.068, 28, 2.2, 0.093, 0.031, 0.016, 0.0013, 0.5], ashfall: [0.4114, 0.7854, 0.014, 0.02, 0.046, 28, 2.2, 0.003, 0.006, 0.014, 0.0013, 0.575], ashfall2: [0.3664, 0.7854, 0.017, 0.022, 0.052, 28, 2.2, 0.004, 0.007, 0.015, 0.0013, 0.5], mojave2: [0.1714, 0.6872, 0.359, 0.154, 0.064, 28, 2.2, 0.232, 0.089, 0.034, 0.0013, 0.7566], umbra: [0.1394, 0.7854, 0.07, 0.013, 0.007, 28, 2.2, 0.101, 0.012, 0.005, 0.0013, 0.505], umbra2: [0.2338, 0.7854, 0.101, 0.025, 0.018, 28, 2.2, 0.081, 0.011, 0.006, 0.0013, 0.56] }, panos = {};
// PANO: horizon params from tools/backdrop/pack.py, PANO_DEEP: deep mist colours, PANO_MIST: mist fade start under the lowest road and span, m
const PANO_MIST = { umbra: [10, 55], umbra2: [10, 55], verdigris: [8, 60], verdigris2: [8, 60] };
const PANO_DEEP = { umbra: [.144,.017,.007], umbra2: [.115,.016,.009], brine: [0.56, 0.63, 0.64], brine2: [0.58, 0.63, 0.63], verdigris: [0.56, 0.63, 0.53], verdigris2: [0.56, 0.63, 0.53], ashfall: [0.06, 0.06, 0.13], ashfall2: [0.06, 0.06, 0.13] }; // 4th: mist density
let skyRound = -1; // campaign round picks the horizon, -1: by seed
const PV = (p, roundIndex = skyRound) => { const S = PLANETS[p].skies || [], q = +QS.get('sky'); return S.length ? S[q >= 1 && q <= S.length ? q - 1 : roundIndex >= 0 ? roundIndex % S.length : sceneTr ? (Math.imul(sceneTr.seed | 0, 0x9E3779B1) >>> 16) % S.length : 0] : ''; }; // current horizon name, '' for none
// Ground beside the track or open air under it, by seed, apart from the picture.
const landed = (tr) => {
  const { key, skies = [] } = PLANETS[tr.planet], q = QS.get('land');
  if (key === 'ochre' || key === 'umbra') return true;
  if (!PANO[PV(tr.planet)]) return false;
  if (q) return q === '1';
  return skyRound >= 0 || QS.has('sky') ? PV(tr.planet) === skies[0] : !(Math.imul(tr.seed ^ 0x5BD1E995, 0x85EBCA6B) >>> 16 & 1);
};
const PANO_X = 900, PANO_AB = 2000; // canvas widths for the 2nd and 3rd size
const sPano = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'clamp-to-edge' }), sPanoC = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' }), tNoPano = tex(1, 1, 'rgba8unorm', TU.TEXTURE_BINDING);
const PANO_MIPS = 6;
const sRock = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy: 8 });
let rockTex = tex(1, 1, 'rgba8unorm-srgb', TU.TEXTURE_BINDING, { d: 2 }), rockReady = '', rockWant = '', rockBusy = false;
const frameBGOf = (c, c2) => device.createBindGroup({ layout: frameBGL, entries: [{ binding: 0, resource: { buffer: frameU } }, { binding: 1, resource: sunV }, { binding: 2, resource: sShadow },
  { binding: 3, resource: c }, { binding: 4, resource: sPano }, { binding: 5, resource: c2 }, { binding: 6, resource: sPanoC }, { binding: 7, resource: trailMap },
  { binding: 8, resource: rockTex.createView({ dimension: '2d-array' }) }, { binding: 9, resource: sRock }] });
let frameBG0 = frameBGOf(tNoPano.createView(), tNoPano.createView()), frameBG = frameBG0, panoOn = -1; // frameBG0: no panorama
async function resizeTrails(distance) {
  device.pushErrorScope('out-of-memory');
  const next = trailTexture(distance);
  const error = await device.popErrorScope();
  if (error) { next.destroy(); throw error; }
  const old = trailTex;
  trailTex = next;
  trailMap = next.createView();
  rebindFrames();
  old.destroy();
}
// All cached panorama groups also sample the shared print map and rock photo.
function rebindFrames() {
  const active = frameBG;
  frameBG0 = frameBGOf(tNoPano.createView(), tNoPano.createView());
  frameBG = frameBG0;
  for (const P of Object.values(panos)) {
    if (!P.bg) continue;
    const current = P.bg === active;
    P.bg = frameBGOf(P.ts[0].createView(), P.ts[P.ts.length - 1].createView());
    if (current) frameBG = P.bg;
  }
}
async function skyBitmap(name, o) {
  await new Promise((ok, no) => { const s = document.createElement('script'); s.src = ver('sky/' + name + '.js'); s.onload = ok; s.onerror = () => no(name + '.js is not there'); document.head.append(s); });
  const bmp = await createImageBitmap(await (await fetch(self.SKY[name])).blob(), { colorSpaceConversion: 'none', ...o }); delete self.SKY[name];
  return bmp;
}
// Surface photos of a planet: colour ratio in rgb, height in alpha
const ROCK_PHOTOS = { ochre: ['sky_sandstone1', 'sky_sandstone2', 'sky_sand'], brine: ['sky_ice1', 'sky_ice2'], cinder: ['sky_basalt1', 'sky_basalt2'], verdigris: ['sky_copper1', 'sky_copper2'], ashfall: ['sky_bone1', 'sky_bone2'], umbra: ['sky_clinker1', 'sky_clinker2', 'sky_scree'] };
async function rockLoad(key) {
  rockWant = key;
  if (rockReady === key || rockBusy || gfxActive.terrain !== 0) return;
  rockBusy = true;
  let next;
  try {
    const maps = await Promise.all(ROCK_PHOTOS[key].map((name) => skyBitmap(name, { premultiplyAlpha: 'none' })));
    const size = maps[0].width, mips = Math.log2(size) + 1;
    next = tex(size, size, 'rgba8unorm-srgb', TU.TEXTURE_BINDING | TU.COPY_DST | TU.RENDER_ATTACHMENT, { d: maps.length, mips });
    const e = device.createCommandEncoder();
    maps.forEach((bmp, z) => {
      const view = (l) => next.createView({ dimension: '2d', baseArrayLayer: z, arrayLayerCount: 1, baseMipLevel: l, mipLevelCount: 1 });
      Q.copyExternalImageToTexture({ source: bmp }, { texture: next, origin: [0, 0, z] }, [size, size]);
      for (let l = 1; l < mips; l++) { const p = e.beginRenderPass({ colorAttachments: [{ view: view(l), loadOp: 'clear', storeOp: 'store' }] }); p.setPipeline(pHalf); p.setBindGroup(0, postBG(pHalf, view(l - 1))); p.draw(3); p.end(); }
      bmp.close();
    });
    Q.submit([e.finish()]);
    const old = rockTex; rockTex = next; next = null; rebindFrames(); rockReady = key;
    setTimeout(() => old.destroy(), 500);
  } catch (e) { if (next) next.destroy(); console.warn('no rock photo: ' + e); }
  finally { rockBusy = false; if (rockWant !== key) rockLoad(rockWant); }
}
function panoSet(p, preloadRound) {
  const preload = preloadRound !== undefined;
  if (!preload) panoOn = -1;
  if (!preload && ROCK_PHOTOS[PLANETS[p].key]) rockLoad(PLANETS[p].key);
  const pv = PV(p, preloadRound); if (!PANO[pv]) return;
  const P = panos[pv] ??= { n: 0, split: 0, ts: [] }, use = () => { if (P.bg && sceneTr && sceneTr.planet === p && PV(p) === pv) { frameBG = P.bg; panoOn = p; } };
  // free the planet's other panoramas, on a phone and in the finale all the others
  if (!preload) for (const o of touchOn || endingOn || trailerFrame ? Object.keys(panos) : PLANETS[p].skies) if (o !== pv && panos[o] && !panos[o].busy) { const ts = panos[o].ts; if (frameBG === panos[o].bg) frameBG = frameBG0; delete panos[o]; setTimeout(() => { for (const x of ts) x.destroy(); }, 500); }
  // n: size held 1..3, split: two halves, ts: textures
  const get = async (name) => {
    const bmp = await skyBitmap(name);
    const t = tex(bmp.width, bmp.height, 'rgba8unorm-srgb', TU.TEXTURE_BINDING | TU.COPY_DST | TU.RENDER_ATTACHMENT, { mips: PANO_MIPS });
    Q.copyExternalImageToTexture({ source: bmp }, { texture: t }, [bmp.width, bmp.height]);
    // smaller copies for ground seen at a low angle
    const e = device.createCommandEncoder(), view = (l) => t.createView({ baseMipLevel: l, mipLevelCount: 1 });
    for (let l = 1; l < PANO_MIPS; l++) { const p = e.beginRenderPass({ colorAttachments: [{ view: view(l), loadOp: 'clear', storeOp: 'store' }] }); p.setPipeline(pHalf); p.setBindGroup(0, postBG(pHalf, view(l - 1))); p.draw(3); p.end(); }
    Q.submit([e.finish()]);
    bmp.close(); return t;
  };
  const put = (ts, n) => { const old = P.ts, oldBg = P.bg; P.ts = ts; P.n = n; P.split = ts.length - 1; P.bg = frameBGOf(ts[0].createView(), ts[ts.length - 1].createView()); use(); if (oldBg && frameBG === oldBg) frameBG = frameBG0; setTimeout(() => { for (const t of old) t.destroy(); }, 500); };
  use(); if (P.busy) return;
  P.busy = (async () => {
    if (P.n < 1) put([await get('sky_' + pv)], 1);
    if (P.n < 3 && canvas.width >= PANO_AB && device.limits.maxTextureDimension2D >= 8192) {
      let a; try { a = await get('sky_' + pv + 'a'); put([a, await get('sky_' + pv + 'b')], 3); } catch (e) { if (a) a.destroy(); console.warn('smaller horizon: ' + e); }
    }
    if (P.n < 2 && canvas.width >= PANO_X) put([await get('sky_' + pv + 'x')], 2);
  })().catch((e) => { console.warn('no painted horizon: ' + e); }).finally(() => { P.busy = null; });
}
const pPrint = await trailPipeline(shadowLay);
const shadowBG = device.createBindGroup({ layout: shadowBGL, entries: [{ binding: 0, resource: { buffer: frameU } }] });

const VB_MESH = [
  { arrayStride: 36, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }, { shaderLocation: 2, offset: 24, format: 'unorm8x4' }, { shaderLocation: 3, offset: 28, format: 'float32x2' }] },
  { arrayStride: 112, stepMode: 'instance', attributes: [4, 5, 6, 7, 8, 9, 10].map((l, k) => ({ shaderLocation: l, offset: k * 16, format: 'float32x4' })) }];
const VB_PLAIN = [{ arrayStride: 44, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }, { shaderLocation: 2, offset: 24, format: 'float32x3' }, { shaderLocation: 3, offset: 36, format: 'float32x2' }] }];
const VB_GROUND = [{ arrayStride: 24, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }] }];
const scenePipe = (label, code, buffers, o = {}) => { const m = mod(code, label); return RP({ label, layout: frameLay, vertex: { module: m, entryPoint: 'vs', buffers }, fragment: { module: m, entryPoint: 'fs', targets: [{ format: HDR, blend: o.blend ? { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } } : undefined }] },
  primitive: { topology: 'triangle-list', cullMode: o.cull || 'none' }, depthStencil: { format: DEPTH, depthWriteEnabled: !o.sky && (!o.blend || !!o.writeDepth), depthCompare: o.sky ? 'less-equal' : 'less' }, multisample: { count: MSAA } }); };
const shadowPipe = (label, entry, buffers) => RP({ label, layout: shadowLay, vertex: { module: mod(SHADOW_WGSL, label), entryPoint: entry, buffers },
  primitive: { topology: 'triangle-list', cullMode: 'none' }, depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'less', depthBias: 2, depthBiasSlopeScale: 2.5 } });
const postPipe = (label, code, format, blend) => { const m = mod(code, label); return RP({ label, layout: 'auto', vertex: { module: m, entryPoint: 'vs' }, fragment: { module: m, entryPoint: 'fs', targets: [{ format, blend }] } }); };
const ADD = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
await say('Compiling shaders', 0.55, 2500);
const [pSky, pGround, pRoad, pWall, pMesh, pDrift, pShMesh, pShPlain, pShGround, pBloom0, pBloomD, pBloomU, pComp, pHalf] = await Promise.all([
  scenePipe('sky', SKY_WGSL, [], { sky: 1 }), scenePipe('ground', TERRAIN_WGSL, VB_GROUND), scenePipe('road', ROAD_WGSL, VB_PLAIN), scenePipe('walls', WALL_WGSL, VB_PLAIN), scenePipe('cars', MESH_WGSL, VB_MESH, { cull: 'back' }),
  scenePipe('drift edges', MESH_WGSL, VB_MESH, { cull: 'back', blend: true, writeDepth: true }),
  SH_N ? shadowPipe('shadow of cars', 'vsMesh', VB_MESH) : null, SH_N ? shadowPipe('shadow of walls', 'vsPlain', [{ arrayStride: 44, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }]) : null,
  SH_N ? shadowPipe('shadow of terrain', 'vsPlain', VB_GROUND) : null,
  postPipe('glow first', BLOOM_FIRST, HDR), postPipe('glow down', BLOOM_DOWN, HDR), postPipe('glow up', BLOOM_UP, HDR, ADD), postPipe('tone', COMPOSITE_WGSL, FMT), postPipe('half size', HALF_WGSL, 'rgba8unorm-srgb')]);

// ---- render targets, rebuilt on resize
const aaPipes = AA_MODE === 'fxaa' ? [await postPipe('FXAA', FXAA_WGSL, FMT)] :
  AA_MODE === 'smaa' ? await Promise.all([
    postPipe('SMAA edges', SMAA_EDGES, 'rg8unorm'),
    postPipe('SMAA weights', SMAA_WEIGHTS, 'rgba8unorm'),
    postPipe('SMAA neighborhood', SMAA_BLEND, FMT)
  ]) : [];
const aaTables = [];
if (AA_MODE === 'smaa') {
  await new Promise((ok, fail) => {
    const script = document.createElement('script');
    script.src = ver('smaa.js'); script.onload = ok;
    script.onerror = () => fail(new Error('Cannot load smaa.js'));
    document.head.append(script);
  });
  for (const [w, h, fmt, channels] of [[80, 80, 'rg8unorm', 2], [66, 33, 'r8unorm', 1]]) {
    const table = tex(w, h, fmt, TU.COPY_DST | TU.TEXTURE_BINDING);
    const data = Uint8Array.from(atob(self.SMAA_LUT[aaTables.length]), c => c.charCodeAt(0));
    Q.writeTexture({ texture: table }, data, { bytesPerRow: w * channels }, [w, h]);
    aaTables.push(table.createView());
  }
  delete self.SMAA_LUT;
}
const aaTargets = [], aaGroups = [];
let upPipes = [], fsrCache, fsrLoad = null; const upTargets = [], upGroups = [];
// One shared load. A failed one may be tried again.
const loadFSR = () => fsrLoad ??= fsrBuild().catch((err) => { fsrLoad = null; throw err; });
async function fsrBuild() {
  if (!self.UPSCALE) await new Promise((ok, fail) => {
    const script = document.createElement('script');
    script.src = ver('upscale.js'); script.onload = ok;
    script.onerror = () => fail(new Error('Cannot load upscale.js'));
    document.head.append(script);
  });
  const sharp = min(2, max(0, +(QS.get('sharp') ?? .2) || 0)).toFixed(2);
  fsrCache = await Promise.all([postPipe('EASU', POST_VS + self.UPSCALE.easu, FMT), postPipe('RCAS', POST_VS + self.UPSCALE.rcas.replace('SHARP', sharp), FMT)]);
  return fsrCache;
}
if (FSR) upPipes = await loadFSR();
async function sceneGraphics(g) {
  // Keep the current frame resources active until the optional shaders are ready.
  if (gfxFSR(g)) await loadFSR();
  if (g.distance !== gfxActive.distance) await resizeTrails(g.distance);
  // Automatic resolution may have moved during the load.
  const scale = gfxResolution(g), fsr = gfxFSR(g) && !!fsrCache, bloom = gfxBloom(g);
  const resize = scale !== UP || fsr !== FSR || bloom !== BLOOM_LV;
  upPipes = fsr ? fsrCache : []; UP = scale; FSR = fsr; BLOOM_LV = bloom;
  Object.assign(gfxActive, g); LV = g.lv;
  if (resize) sceneSize(true);
}
// Automatic resolution step. FSR follows the Upscaling choice.
let fsrRetry = 0;
// GPU time of a frame in ms for the statistics line: an empty pass at each end of the frame takes a timestamp
let statOn = false, gpuMs = 0, gpuQ = null;
function gpuMark(e, end) {
  if (!statOn || !hasTS) return;
  gpuQ ||= { set: device.createQuerySet({ type: 'timestamp', count: 2 }), buf: device.createBuffer({ size: 16, usage: BU.QUERY_RESOLVE | BU.COPY_SRC }), read: device.createBuffer({ size: 16, usage: BU.COPY_DST | BU.MAP_READ }), view: device.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: TU.RENDER_ATTACHMENT }).createView(), busy: false, sent: false };
  e.beginRenderPass({ colorAttachments: [{ view: gpuQ.view, loadOp: 'load', storeOp: 'discard' }], timestampWrites: { querySet: gpuQ.set, [end ? 'endOfPassWriteIndex' : 'beginningOfPassWriteIndex']: end } }).end();
  if (!end) return;
  e.resolveQuerySet(gpuQ.set, 0, 2, gpuQ.buf, 0);
  if (!gpuQ.busy) { e.copyBufferToBuffer(gpuQ.buf, 0, gpuQ.read, 0, 16); gpuQ.sent = true; }
}
function gpuRead() {
  const q = gpuQ; if (!q?.sent) return;
  q.sent = false; q.busy = true;
  q.read.mapAsync(GPUMapMode.READ).then(() => { const a = new BigInt64Array(q.read.getMappedRange()); gpuMs = Number(a[1] - a[0]) / 1e6; q.read.unmap(); q.busy = false; }, () => { q.busy = false; });
}
function sceneScale(scale) {
  const fsr = gfxFSR(gfxActive);
  UP = scale; FSR = fsr && !!fsrCache; upPipes = FSR ? fsrCache : [];
  if (fsr && !fsrCache && performance.now() >= fsrRetry) {
    fsrRetry = Infinity;
    loadFSR().then(() => { if (gfxFSR(gfxActive) && !FSR) sceneScale(gfxResolution(gfxActive)); }, () => { fsrRetry = performance.now() + 30000; setTimeout(() => { if (gfxFSR(gfxActive) && !FSR) sceneScale(UP); }, 30100); });
  }
  sceneSize(true);
}
let smokeBG = null; const smokeBGL = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: SS.FRAGMENT, texture: { sampleType: 'depth', multisampled: MSAA > 1 } }] }); // frame depth for smoke
let tSmoke = null, smokeV = null, smokeUpBG = null; const smokeUpBGL = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: SS.FRAGMENT, texture: { sampleType: 'depth', multisampled: MSAA > 1 } }, { binding: 1, visibility: SS.FRAGMENT, texture: { sampleType: 'float' } }] }); // smoke is drawn at half size
let W = 0, Hh = 0, tMS = null, tHDR = null, tDepth = null, glow = [], compBG = null;
const tBlack = tex(1, 1, HDR, TU.TEXTURE_BINDING);
const postBG = (pipe, view) => device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: view }, { binding: 1, resource: sLin }] });
function sceneSize(force = false) {
  const dpr = min(devicePixelRatio || 1, 2) * UP, qw = QS.get('w'), qh = QS.get('h');
  const w = max(16, qw ? round(+qw * UP) : round(canvas.clientWidth * dpr)), h = max(16, qh ? round(+qh * UP) : round(canvas.clientHeight * dpr));
  if (!force && w === W && h === Hh) return;
  W = w; Hh = h; const ow = FSR ? round(w / UP) : w, oh = FSR ? round(h / UP) : h; canvas.width = ow; canvas.height = oh; if (sceneTr) panoSet(sceneTr.planet);  for (const t of [tMS, tHDR, tDepth, tSmoke, tOff, ...glow.map((g) => g.t)]) if (t) t.destroy();
  tHDR = tex(w, h, HDR, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING);
  for (const target of aaTargets) target.destroy();
  aaTargets.length = aaGroups.length = 0;
  // Tone-mapped color, then (SMAA only) edges and directional weights.
  aaPipes.forEach((pipe, k) => {
    aaTargets.push(tex(w, h, [FMT, 'rg8unorm', 'rgba8unorm'][k], TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING));
    const color = aaTargets[0].createView();
    const inputs = k === 1 ? [aaTargets[1].createView(), sLin, ...aaTables] :
      k === 2 ? [color, sLin, aaTargets[2].createView()] : [color, sLin];
    aaGroups.push(device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: inputs.map((resource, binding) => ({ binding, resource })) }));
  });
  for (const target of upTargets) target.destroy();
  upTargets.length = upGroups.length = 0;
  upPipes.forEach((pipe, k) => {
    upTargets.push(tex(k ? ow : w, k ? oh : h, FMT, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING));
    upGroups.push(device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: upTargets[k].createView() }] }));
  });
  tMS = MSAA > 1 ? tex(w, h, HDR, TU.RENDER_ATTACHMENT, { samples: MSAA }) : null;
  tDepth = tex(w, h, DEPTH, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING, { samples: MSAA });
  smokeBG = device.createBindGroup({ layout: smokeBGL, entries: [{ binding: 0, resource: tDepth.createView() }] });
  tSmoke = tex((w + 1) >> 1, (h + 1) >> 1, HDR, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING); smokeV = tSmoke.createView();
  smokeUpBG = device.createBindGroup({ layout: smokeUpBGL, entries: [{ binding: 0, resource: tDepth.createView() }, { binding: 1, resource: smokeV }] });
  if (OFF) tOff = tex(ow, oh, FMT, TU.RENDER_ATTACHMENT | TU.COPY_SRC);
  glow = [];
  for (let k = 0; k < BLOOM_LV; k++) { const t = tex(max(1, w >> (k + 1)), max(1, h >> (k + 1)), HDR, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING), v = t.createView(); glow.push({ t, v, down: null, up: null }); }
  const hdrV = tHDR.createView();
  glow.forEach((g, k) => { g.down = postBG(k ? pBloomD : pBloom0, k ? glow[k - 1].v : hdrV); g.up = postBG(pBloomU, g.v); });
  compBG = device.createBindGroup({ layout: pComp.getBindGroupLayout(0), entries: [{ binding: 0, resource: hdrV }, { binding: 1, resource: sLin }, { binding: 2, resource: glow.length ? glow[0].v : tBlack.createView() }, { binding: 3, resource: { buffer: postU } }] });
}

// ---- static meshes and the current track's
const CAR_DROP = 0.035; // cars drawn this much lower than they ride
const carKit = [], kitOf = (type) => carKit[type] || (carKit[type] = carParts(carDesc({ type }))); // car type meshes, built lazily
kitOf(0);
// smoke: own pass over the finished frame, reads its depth
const pSmoke = await (() => { const m = mod(SMOKE_WGSL.replace('DEPTH_T', MSAA > 1 ? 'texture_depth_multisampled_2d' : 'texture_depth_2d'), 'smoke');
  return RP({ label: 'smoke', layout: device.createPipelineLayout({ bindGroupLayouts: [frameBGL, smokeBGL] }), vertex: { module: m, entryPoint: 'vs', buffers: VB_PLAIN },
    fragment: { module: m, entryPoint: 'fs', targets: [{ format: HDR, blend: { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } } }] }, primitive: { topology: 'triangle-list', cullMode: 'none' } }); })();
const pSmokeUp = await (() => { const m = mod(SMOKE_UP_WGSL.replace('DEPTH_T', MSAA > 1 ? 'texture_depth_multisampled_2d' : 'texture_depth_2d'), 'smoke up');
  return RP({ label: 'smoke up', layout: device.createPipelineLayout({ bindGroupLayouts: [frameBGL, smokeUpBGL] }), vertex: { module: m, entryPoint: 'vs' },
    fragment: { module: m, entryPoint: 'fs', targets: [{ format: HDR, blend: { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } } }] }, primitive: { topology: 'triangle-list' } }); })();
const pSpray = await (() => {
  const module = mod(SPRAY_WGSL.replace('DEPTH_T', MSAA > 1 ? 'texture_depth_multisampled_2d' : 'texture_depth_2d'), 'spray');
  return RP({label:'spray', layout:device.createPipelineLayout({bindGroupLayouts:[frameBGL,smokeBGL]}),
    vertex:{module,entryPoint:'vs',buffers:trailLayout}, fragment:{module,entryPoint:'fs',targets:[{format:HDR,blend:trailBlend}]},
    primitive:{topology:'triangle-strip'}});
})();
const gGate1 = mPack(gateMesh1(TRACK_HW)); // road style 1 gate
const gGate4 = mPack(gateMesh4(TRACK_HW)), gLamp4 = mPack(lampMesh4()); // style 4: arch with hanging spikes, five lit ends
const gGate6 = mPack(gateMesh6(TRACK_HW)), gLamp6 = mPack(lampMesh6());
const gGate5 = mPack(gateMesh5()), gLamp5 = mPack(lampMesh5()); // style 5: segmented ring and light channels
const gGate3 = mPack(gateMesh3(TRACK_HW)), gLamp3 = mPack(lampMesh3()); // style 3: bronze arch, bell lamps
const gGate2 = mPack(gateMesh2(TRACK_HW)); // style 2: ice gate
const gGate = mPack(gateMesh(TRACK_HW)), gLamp = mPack(lampMesh()), gLamp1 = mPack(lampMesh1()), gLamp2 = mPack(lampMesh2()), gMine = mPack(mineMesh()), gMine2 = mPack(ballMineMesh()), gMine3 = mPack(spikesMesh()), gBall = mPack(ballMesh()), gShot = [mPack(rocketMesh()), mPack(orbMesh())], gOil = PLANETS.map(P => mPack(puddleMesh(PUDDLES[P.key]))), gSlow = PLANETS.map(P => mPack(P.key === 'cinder' ? driftMesh(true,true) : P.key === 'ochre' ? driftMesh(true) : P.pool ? puddleMesh(PUDDLES[P.pool]) : P.key === 'brine' ? driftMesh() : slowMesh(P.heap))), gItem = [null, fixMesh(), ammoMesh(), boostMesh(), null, null, moneyMesh(), shellMesh()].map((m) => m && mPack(m));
const pAsh = FX_ASH ? await (() => { const m = mod(ASH_WGSL.replace('DEPTH_T', MSAA > 1 ? 'texture_depth_multisampled_2d' : 'texture_depth_2d'), 'ash');
  return RP({ label: 'ash', layout: device.createPipelineLayout({ bindGroupLayouts: [frameBGL, smokeBGL] }), vertex: { module: m, entryPoint: 'vs', buffers: VB_PLAIN },
    fragment: { module: m, entryPoint: 'fs', targets: [{ format: HDR, blend: { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } } }] }, primitive: { topology: 'triangle-list', cullMode: 'none' } }); })() : null;
const pBar = await (() => { const m = mod(BAR_WGSL, 'bars');
  return RP({ label: 'bars', layout: device.createPipelineLayout({ bindGroupLayouts: [] }), vertex: { module: m, entryPoint: 'vs', buffers: [{ arrayStride: 40, stepMode: 'instance', attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x4' }, { shaderLocation: 1, offset: 16, format: 'float32x4' }, { shaderLocation: 2, offset: 32, format: 'float32x2' }] }] },
    fragment: { module: m, entryPoint: 'fs', targets: [{ format: HDR, blend: { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } } }] },
    primitive: { topology: 'triangle-strip', cullMode: 'none' }, depthStencil: { format: DEPTH, depthWriteEnabled: false, depthCompare: 'less' }, multisample: { count: MSAA } }); })();
const pSign = await (() => { const m = mod(SIGN_WGSL.replace('DEPTH_T', MSAA > 1 ? 'texture_depth_multisampled_2d' : 'texture_depth_2d').replaceAll('SAMPLES', MSAA), 'arrow signs');
  return RP({ label: 'arrow signs', layout: device.createPipelineLayout({ bindGroupLayouts: [frameBGL, smokeBGL] }), vertex: { module: m, entryPoint: 'vs', buffers: [{ arrayStride: 16, stepMode: 'instance', attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x4' }] }] },
    fragment: { module: m, entryPoint: 'fs', targets: [{ format: HDR, blend: { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } } }] }, primitive: { topology: 'triangle-list' } }); })();
const signData = new Float32Array(8 * 4), signBuffer = device.createBuffer({ size: signData.byteLength, usage: BU.VERTEX | BU.COPY_DST });
const barData = new Float32Array(8 * 10), barBuffer = device.createBuffer({ size: barData.byteLength, usage: BU.VERTEX | BU.COPY_DST });
const gAsh = FX_ASH ? ashMesh(FX_ASH * 8) : null, gAshC = gAsh && { vb: gAsh.vb, ib: gAsh.ib, n: FX_ASH * 6 }, gAshH = gAsh && { vb: gAsh.vb, ib: gAsh.ib, n: (FX_ASH >> 1) * 6 }, gAshF = gAsh && { vb: gAsh.vb, ib: gAsh.ib, n: round(FX_ASH * 1.5) * 6 }; // wind-borne particles: gAsh all (snow), gAshC first FX_ASH, gAshH half (motes)
let gSmoke = null, gRoad = null, gWall = null, gGround = null, sceneTr = null;
const gateM = new Float32Array(16);
const meshDrop = (list) => { for (const g of list) if (g) { g.vb.destroy(); g.ib.destroy(); } };
// Is a box in view of the matrix at m in frameF
function boxSeen(B, m) {
  const M = frameF; let left = 0, right = 0, low = 0, high = 0, behind = 0;
  for (let e = 0; e < 8; e++) {
    const x = B[e & 1 ? 3 : 0], y = B[e & 2 ? 4 : 1], z = B[e & 4 ? 5 : 2];
    const X = M[m] * x + M[m + 4] * y + M[m + 8] * z + M[m + 12], Y = M[m + 1] * x + M[m + 5] * y + M[m + 9] * z + M[m + 13], W = M[m + 3] * x + M[m + 7] * y + M[m + 11] * z + M[m + 15];
    if (X < -W) left++; if (X > W) right++; if (Y < -W) low++; if (Y > W) high++; if (W <= 0) behind++;
  }
  return left < 8 && right < 8 && low < 8 && high < 8 && behind < 8;
}
const nearFirst = (a, b) => a[8] - b[8];
// Draw the squares of a mesh that are in view, nearest first for the camera
function drawParts(p, g, sun) {
  p.setVertexBuffer(0, g.vb); p.setIndexBuffer(g.ib, 'uint32');
  const seen = g.parts.filter(B => boxSeen(B, sun ? 32 : 0));
  if (!sun) {
    const x = frameF[48], y = frameF[49];
    for (const B of seen) B[8] = hypot(max(B[0] - x, 0, x - B[3]), max(B[1] - y, 0, y - B[4]));
    seen.sort(nearFirst);
  }
  for (const B of seen) p.drawIndexed(B[7], 1, B[6]);
}
// Build a track mesh by mesh, swap them in at the end.
function* sceneParts(tr) {
  const made = [], style = roadStyle(tr.planet); let done = false;
  try {
    sceneTr = tr; panoSet(tr.planet);
    const road = roadMesh(tr); made.push(road); yield;
    const wall = wallMesh(tr, groundSink(tr) + 1.6, style, PLANETS[tr.planet].key === 'brine' && landed(tr) ? mojaveOnce(tr).H : null); made.push(wall); yield;
    const smoke = style && style !== 5 && FX_SMOKE ? smokeMesh(tr, wall, PANO_MIST[PV(tr.planet)] ? (tr.lo ??= Math.min(...tr.pz)) - PANO_MIST[PV(tr.planet)][0] : null) : null;
    const ground = landed(tr) ? groundMesh(tr, true) : null;
    meshDrop([gRoad, gWall, gGround, gGround?.mist, gSmoke]); gGround = ground; gRoad = road; gWall = wall; gSmoke = smoke; done = true;
  } finally { if (!done) meshDrop(made); }
  const a = atan2(tr.dy[0], tr.dx[0]) / 2; mat4Pose(gateM, 0, tr.px[0], tr.py[0], tr.pz[0], 0, 0, sin(a), cos(a));
}
function sceneTrack(tr) { for (const _ of sceneParts(tr)); }
const PAINTS = [[0.75, 0.05, 0.03], [0.03, 0.16, 0.75], [0.10, 0.50, 0.05], [0.85, 0.58, 0.03], [0.9, 0.3, 0.03], [0.78, 0.05, 0.42], [0.6, 0.6, 0.6], [0.035, 0.035, 0.04]];
const paintOf = (race, i) => PAINTS[(race.paint ? race.paint[i] : i) % PAINTS.length];

// ---- one frame. cam: { ex, ey, ez, tx, ty, tz, fov }, cars: race array, lamps: start light state
const WHEEL_TOP = -0.08; // max wheel height past its travel
function wheelY(d, w) {
  const y = d.wy[w] * d.modelScale;
  // Stallion sidewalls sit just outside the flares, wider at the rear.
  return CAR_TYPES[d.type].id === 'mustang' ? y + sign(y) * (w < 2 ? .065 : .079) : y;
}
function wheelHeight(d, travel) {
  const z = d.wz - max(travel, WHEEL_TOP);
  // Keep the truck's tyre and moving hub under the flares at full bump.
  const centre = z + (d.modelScale - 1) * d.wheelR;
  return CAR_TYPES[d.type].id === 'monstertruck' ? min(centre, (d.wheelR + .28) * d.modelScale - d.restZ) : centre;
}
// Road height as drawn near tile i
function roadDrawnZ(tr, i, x, y) {
  const n = tr.n, q = tr.quad; let c = 0;
  for (let e = 0; e < 6; e++) { c = ((x - tr.px[i]) * tr.dx[i] + (y - tr.py[i]) * tr.dy[i]) / tr.dl[i]; if (c < 0) i = (i + n - 1) % n; else if (c > 1) i = (i + 1) % n; else break; }
  c = clamp(c, 0, 1); const o = i * 12, p = ((i + 1) % n) * 12;
  const lx = mix(q[o], q[p], c), ly = mix(q[o + 1], q[p + 1], c), lz = mix(q[o + 2], q[p + 2], c), rx = mix(q[o + 3], q[p + 3], c), ry = mix(q[o + 4], q[p + 4], c), rz = mix(q[o + 5], q[p + 5], c);
  const wx = rx - lx, wy = ry - ly, t = clamp(((x - lx) * wx + (y - ly) * wy) / (wx * wx + wy * wy || 1), 0, 1);
  return mix(lz, rz, t);
}
// height and normal for a flat thing of half size r on the drawn road
const roadLieOut = [0, 0, 0, 1];
function roadLie(tr, i, x, y, r) {
  const dx = tr.dx[i], dy = tr.dy[i], zc = roadDrawnZ(tr, i, x, y), zf = roadDrawnZ(tr, i, x + dx * r, y + dy * r), zb = roadDrawnZ(tr, i, x - dx * r, y - dy * r), zl = roadDrawnZ(tr, i, x - dy * r, y + dx * r), zr = roadDrawnZ(tr, i, x + dy * r, y - dx * r);
  const ga = (zf - zb) / (2 * r), gs = (zl - zr) / (2 * r), nx = -ga * dx + gs * dy, ny = -ga * dy - gs * dx, l = hypot(nx, ny, 1);
  roadLieOut[0] = max(zc, (zf + zb) / 2, (zl + zr) / 2) + 0.01; roadLieOut[1] = nx / l; roadLieOut[2] = ny / l; roadLieOut[3] = 1 / l; return roadLieOut;
}
const rigM = new Float32Array(16), rigT = new Float32Array(16);
const beltLast = new Float32Array(64), beltAt = new Float32Array(64); let beltRace = null; const fanAng = new Float32Array(32); let fanTime = 0; const sway = new Float32Array(96); let swayTime = 0, swayRace = null; // tracked-car belts: last wheel angle and belt travel per side
const wheelQ = new Float32Array(4), poseM = new Float32Array(16), locM = new Float32Array(16);
// zero an instance's damage fields
const instPlain = (k) => { instF.fill(0, k * INST_F + 20, k * INST_F + 28); };
// Workshop effects on the blast mesh. Local X runs along the shot,
// tint.g = 5 + workshop ID, tint.b = position along the trail.
const FROST_VISUAL = 32; // separate from workshop IDs, see workshopSurface
function extraVisual(k, S, q, id, time, x=S[q], y=S[q+1], z=S[q+2], vx=S[q+S_V], vy=S[q+S_V+1], vz=S[q+S_V+2]) {
  const speed = hypot(vx,vy,vz) || 1, flat = hypot(vx,vy) || 1;
  const fx = vx/speed, fy = vy/speed, fz = vz/speed, lx = -vy/flat, ly = vx/flat;
  const seed = q / SHOT_N * .73, clock = time + seed, travelled = S[q+S_T] * SIM_DT * speed;
  function bead(along, half, radius, phase, side = 0, up = 0) {
    if (k >= INST_MAX - 1) return;
    const o = k++ * INST_F;
    instF.fill(0, o, o + INST_F);
    instF[o] = fx*half; instF[o+1] = fy*half; instF[o+2] = fz*half;
    instF[o+4] = lx*radius; instF[o+5] = ly*radius;
    instF[o+8] = -fz*ly*radius; instF[o+9] = fz*lx*radius; instF[o+10] = flat/speed*radius;
    instF[o+12] = x + fx*along + lx*side - fz*ly*up;
    instF[o+13] = y + fy*along + ly*side + fz*lx*up;
    instF[o+14] = z + fz*along + flat/speed*up; instF[o+15] = 1;
    instF[o+16] = seed; instF[o+17] = 5+id; instF[o+18] = phase; instF[o+19] = radius/half;
  }
  if (id === FROST_VISUAL) { // frost filament and pulses
    bead(speed*.5,speed*.5,FROST_RADIUS,0);
    for(let i=0;i<8;i++) bead(((i+time*6)%8)/8*speed,.32,.067,i/8);
  } else if (id === 8) { // Hyper Blaster
    bead(.35,1.15,.18,0);
    for (const sign of [-1,1]) bead(-.53,1.4,.065,-1,0,sign*.24);
  } else if (id === 9) { // Resonator
    bead(0,1,.14,0);
    for (let i=0; i<10; i++) {
      const t=i/10, a=clock*EXTRA_GUNS[id].spin - t*4, radius=.32*(1-t);
      const side=radius*cos(a), up=radius*sin(a);
      bead(.35-2.25*t,.27,.11-.07*t,t,side,up);
      bead(.35-2.25*t,.27,.11-.07*t,t,-side,-up);
    }
  } else if (id === 2) { // expanding flame, hot inner jet and drifting embers
    for (let i=0; i<20; i++) {
      const t = (i + clock*18 % 1)/20, a = 21*t - clock*13;
      bead(t*speed, .65+.42*t, .16+.63*t, t, .19*t*sin(a), .28*t*t+.13*t*cos(a));
      if (i%2) bead(t*speed, .14, .035, .02, t*sin(i*7+clock*5), t*cos(i*7+clock*5)+.2);
    }
  } else if (id === 5) { // rotating, counter-wound teeth
    for (let i=0; i<24; i++) {
      const t = i/24, a = t*TAU*2 + time*TAU*2;
      bead(t*speed, .16, .085, t, .24*cos(a), .24*sin(a));
      bead(t*speed, .12, .05, t, -.24*cos(a), -.24*sin(a));
    }
  } else {
    if (id === 0) bead(-.24,.57,.145,0);
    if (id === 3) bead(0,.63,.24,0);
    if (id === 4) bead(0,.23,.17,0);
    if (id === 6) bead(0,.27,.27,0);
    if (id === 7) bead(0,.39,.18,0);
    const length = id === 4 ? 1.6 : id === 7 ? 3.6 : 2.8;
    const offset = id === 1 || id === 3 ? .39 : 0, span = min(length,travelled-offset);
    if (span > .02) bead(-offset-span*.5,span*.5,id === 6 ? .105 : .057,-1);
    if (id === 7 || id === 3) for (let i=1; i<=18; i++) {
      const t = i/19, dist = t*length + offset;
      if (dist > travelled) break;
      const a = 11*t-clock*12, swirl = (id === 7 ? .19 : .125)*(1-t);
      const rad = .062*(1-t*.8);
      bead(-dist,.19,rad,t,swirl*cos(a),swirl*sin(a));
      bead(-dist,.19,rad,t,-swirl*cos(a),-swirl*sin(a));
    }
  }
  return k;
}

// Soft particles use the same instance layout and depth pass as road spray.
const pPlume = await (() => {
  const module = mod(PLUME_WGSL.replace('DEPTH_T', MSAA > 1 ? 'texture_depth_multisampled_2d' : 'texture_depth_2d'), 'plume');
  return RP({label:'plume', layout:device.createPipelineLayout({bindGroupLayouts:[frameBGL,smokeBGL]}),
    vertex:{module,entryPoint:'vs',buffers:trailLayout}, fragment:{module,entryPoint:'fs',targets:[{format:HDR,blend:trailBlend}]},
    primitive:{topology:'triangle-strip'}});
})();
const plumeData = new Float32Array(16384 * trailStride);
const plumeBuffer = device.createBuffer({size:plumeData.byteLength,usage:BU.VERTEX | BU.COPY_DST});
let plumeCount = 0;
function plume(x,y,z,r,opacity,heat,seed,age,dx=0,dy=0,dz=0,kind=0) {
  if (opacity<=.003 || r<=0 || plumeCount*trailStride>=plumeData.length) return;
  let p=plumeCount++*trailStride;
  plumeData[p++]=x; plumeData[p++]=y; plumeData[p++]=z; plumeData[p++]=r;
  plumeData[p++]=opacity; plumeData[p++]=heat; plumeData[p++]=seed; plumeData[p++]=age;
  plumeData[p++]=dx; plumeData[p++]=dy; plumeData[p++]=dz; plumeData[p]=kind;
}
const RED_ARMOUR = .3;
const damageTrails = new WeakMap();
function damageSmoke(r, cars, cam) {
  const now=r.tick, duration=.85*SIM_HZ;
  let h=damageTrails.get(r);
  if (!h || now<h.tick || now-h.tick>=duration) {
    h={tick:now-1,last:[],clouds:[]};
    damageTrails.set(r,h);
  }
  if (now>h.tick) {
    let count=0;
    for (const c of h.clouds) if (now-c.tick<duration) h.clouds[count++]=c;
    h.clouds.length=count;
    for (let i=0;i<r.n;i++) {
      const o=i*CAR_N, life=cars[o+C_LIFE]/r.life[i];
      if (!(life>0 && life<RED_ARMOUR) || cars[o+C_DEAD]>0) { h.last[i]=null; continue; }
      // Attach the source to the rear shoulder, leaving the centre of the chase view clear.
      const d=r.desc[i], m=i*INST_F, strength=1-life/RED_ARMOUR;
      const point=k=>instF[m+12+k]-.68*d.hx*instF[m+k]+.62*d.hy*instF[m+4+k]+.72*d.z1*instF[m+8+k];
      const x=point(0), y=point(1), z=point(2), p=h.last[i];
      const dt=now-h.tick, speed=hypot(cars[o+C_VX],cars[o+C_VY]);
      const follow=p && hypot(x-p.x,y-p.y,z-p.z)<2+dt*SIM_DT*(speed+15);
      // Space puffs by distance at speed and by time when stopped.
      const rate=(7+20*strength+min(speed,70)*.55)*SIM_DT;
      let phase=follow ? p.phase+dt*rate : 1;
      while (phase>=1) {
        phase--;
        const tick=now-phase/rate, f=phase/(dt*rate);
        h.clouds.push({tick,strength,seed:.5+.5*sin(tick*9.7+i*47),
          x:follow?mix(x,p.x,f):x,y:follow?mix(y,p.y,f):y,z:follow?mix(z,p.z,f):z});
      }
      h.last[i]={x,y,z,phase};
    }
    h.tick=now;
  }
  for (const c of h.clouds) {
    const far=max(abs(c.x-cam.ex), abs(c.y-cam.ey))/(1.3*gfxActive.distance);
    if (far>1) continue;
    const a=(now-c.tick)/duration, s=c.seed, w=a*(.35+.5*s), k=c.strength;
    plume(c.x+w*cos(31*s),c.y+w*sin(31*s),c.z+a*(1.8+s),
      (.36+.26*k+a*(.6+.5*k))*(.85+.3*s),(.2+.42*k)*(1-a)**2*(1-sstep(.7,1,far)),-1,s,a);
  }
}
// Keep exhaust in world space after impact. A shot slot can be reused
// while the previous exhaust is still fading, so also match launch ticks.
const exhaustHistory=new WeakMap();
function rocketSmoke(r,cam) {
  const S=r.shots, now=r.tick, duration=24;
  let h=exhaustHistory.get(r);
  if (!h || now<h.tick) {
    h={tick:-1,last:[],clouds:[]};
    exhaustHistory.set(r,h);
  }
  if (now>h.tick) {
    let count=0;
    for (const c of h.clouds) if (now-c.tick<duration) h.clouds[count++]=c;
    h.clouds.length=count;
    for (let m=0;m<SHOT_MAX;m++) {
      const q=m*SHOT_N, t=S[q+S_T];
      if (!(t>0 && S[q+S_KIND]===1)) { h.last[m]=null; continue; }
      const vx=S[q+S_V],vy=S[q+S_V+1],vz=S[q+S_V+2], speed=hypot(vx,vy,vz)||1;
      const back=(S[q+S_SLOT] ? .48 : .83)/speed;
      const x=S[q]-vx*back,y=S[q+1]-vy*back,z=S[q+2]-vz*back;
      let p=h.last[m];
      if (!p || p.start!==now-t || now-h.tick>=duration ||
          hypot(x-p.x,y-p.y,z-p.z)>2+speed*(now-h.tick)*SIM_DT*1.5) {
        const dt=min(duration,t-1)*SIM_DT;
        p={x:x-vx*dt,y:y-vy*dt,z:z-vz*dt,tick:now-dt*SIM_HZ};
      }
      const steps=max(1,ceil((now-p.tick)*3));
      for (let j=1;j<=steps;j++) {
        const f=j/steps,tick=p.tick+(now-p.tick)*f;
        h.clouds.push({x:p.x+(x-p.x)*f,y:p.y+(y-p.y)*f,z:p.z+(z-p.z)*f,
          tick,seed:.5+.5*sin(tick*5.2+m*71)});
      }
      h.last[m]={x,y,z,tick:now,start:now-t};
    }
    h.tick=now;
  }
  for (const c of h.clouds) {
    const far=max(abs(c.x-cam.ex), abs(c.y-cam.ey))/(1.1*gfxActive.distance);
    if (far>1) continue;
    const a=(now-c.tick)/duration, s=c.seed, w=a*.18;
    plume(c.x+w*cos(17*s),c.y+w*sin(17*s),c.z+a*(.42+.24*s),
      (.26+.86*a)*(.85+.3*s),.85*(1-a)**2*(1-sstep(.7,1,far)),max(0,1-a*10),s,a,0,0,0,3);
  }
}
function wreckFire(x,y,z,t,id) {
  // Fixed seeds keep the lobes and ballistic arcs continuous in slow motion.
  const hash=j=>(Math.imul((id+1)*7919+j,0x9e3779b1)>>>8)/16777216;
  const reach=1-exp(-t*7);
  for (let j=0;j<14;j++) {
    const a=TAU*(j+hash(j)*.7)/14, d=reach*(3.6+hash(j*17));
    plume(x+d*cos(a),y+d*sin(a),z+.22+t,.45+1.7*t,.49-t*.8,.34-t,hash(j),t);
  }
  for (let j=0;j<13;j++) {
    const h=hash(j*13), age=t-h*.18, a=TAU*hash(j*7);
    if (age<=0) continue;
    const d=(1-exp(-age*5))*(.5+2.25*hash(j*23)), life=1.3+.5*h;
    const r=(1-exp(-age*9))*(1.3+h)+age*.6;
    plume(x+d*cos(a),y+d*sin(a),z+.55+age*(2.1+2.7*h),r,
      .96*min(1,(life-age)*1.5),max(0,1.14-age*(1.35+.85*h)),h,age);
  }
  plume(x,y,z+.9+t*2,.9+reach*2.7,1-t*1.45,1.55-t*2,id*.13,t);
  plume(x,y,z+.85,2+reach*5,1-t*5,1,0,t,0,0,0,1);
  blastSparks(x,y,z,t,hash,54,1);
}
function compactFire(x,y,z,age,size,duration,id) {
  const small=size<1, impact=size<.6, t=age/duration;
  if (t>=1) return;
  const hash=j=>(Math.imul((id+1)*7919+j,0x9e3779b1)>>>8)/16777216;
  const reach=1-exp(-t*14), count=small ? 6 : 10;
  const cooling=impact ? t*.6 : t;
  // The lobes cool to soot before the mine or projectile slot expires.
  for (let j=0;j<count;j++) {
    const h=hash(j*13), a=TAU*(j+.65*h)/count;
    const d=size*reach*(.65+1.17*hash(j*7));
    const r=size*(.24+reach*(.68+.54*h)+.34*t);
    plume(x+d*cos(a),y+d*sin(a),z+size*(.19+t*(.85+1.38*h)),r,
      .93*min(1,(1-t)**2*2.7),max(0,1.14-cooling*(2.5+1.2*h)),h,t*1.6);
  }
  plume(x,y,z+size*(.32+t),size*(.54+reach*1.67),1-cooling*2.65,1.49-cooling*3.4,hash(31),t);
  plume(x,y,z+.38*size,size*(1.55+reach*2.8),1-t*7,1,0,t,0,0,0,1);
  blastSparks(x,y,z,t*1.55,hash,impact ? 7 : small ? 12 : 24,size*.52);
}
function blastSparks(x,y,z,t,hash,count,scale) {
  for (let j=1;j<=count;j++) {
    const h=hash(j*19), a=TAU*hash(j), speed=5+hash(j*37)*14;
    const vx=speed*cos(a),vy=speed*sin(a),vz=3+h*13;
    const ht=.55+t*(vz-12*t), fade=min(1,(.54+h*.85-t)*4,ht*3);
    if (fade<=0) continue;
    const len=scale*(.012+.019*hash(j*31));
    plume(x+vx*t*scale,y+vy*t*scale,z+ht*scale,(.024+.045*hash(j*53))*sqrt(scale),fade,1,h,t,vx*len,vy*len,(vz-24*t)*len,2);
  }
}
// Visual only. Count ground travel once per simulation tick, even when
// several frames are drawn at the same tick (pause, slow motion).
const treadTravel = new WeakMap(), TREAD_DISTANCE = 120;
function treadDistances(race, cars) {
  const tick = max(0, race.tick - RACE_COUNT);
  let state = treadTravel.get(race);
  if (!state || tick < state.tick) {
    state = { tick, metres: new Float32Array(race.n) };
    treadTravel.set(race, state);
    // Replays and spectators can enter a race already in progress.
    if (tick) for (let i = 0; i < race.n; i++) {
      const o = i * CAR_N, lap = cars[o + C_LAPS];
      if (lap > 0) state.metres[i] = lap > 1 ? TREAD_DISTANCE : race.track.sd[max(0, cars[o + C_TILE])];
    }
  }
  if (tick > state.tick) {
    const dt = (tick - state.tick) * SIM_DT;
    for (let i = 0; i < race.n; i++) {
      const o = i * CAR_N;
      if (state.metres[i] >= TREAD_DISTANCE || !(cars[o + C_FLAGS] & 1) || cars[o + C_DEAD]) continue;
      const speed = hypot(cars[o + C_VX], cars[o + C_VY]);
      if (speed > .25) state.metres[i] += speed * dt;
    }
    state.tick = tick;
  }
  return state.metres;
}
// Fills signData with the signs over the road arrows, far ones first.
function arrowSigns(tr, race, cars, cam) {
  const T = tr.items, list = [], q = me * CAR_N;
  for (let a = 0; a < T.length; a += ITEM_N) {
    if ((T[a] !== IT_PAD && T[a] !== IT_BACK) || race.items?.[a / ITEM_N] > 0) continue;
    const [x, y, z] = [0, 1, 2].map((i) => T[a + IT_X + i] + T[a + IT_NX + i] * 2.7), k = T[a + IT_TILE], dx = x - cam.ex, dy = y - cam.ey, far = hypot(dx, dy);
    const ahead = clamp(((tr.dx[k] * dx + tr.dy[k] * dy) / (far || 1) + .1) * 3, 0, 1);
    const near = clamp((tr.dx[k] * (x - cars[q + C_PX]) + tr.dy[k] * (y - cars[q + C_PY]) - race.desc[me].hx) / 10, 0, 1);
    const see = ahead * near * near * (3 - 2 * near);
    if (see > 0 && far < 115) list.push([far, x, y, z, T[a] === IT_BACK ? -see : see]);
  }
  list.sort((a, b) => b[0] - a[0]);
  const shown = list.slice(-8); shown.forEach((v, i) => signData.set(v.slice(1), i * 4));
  return shown.length;
}
function sceneDraw(cam, race, cars, lamps, time, showBars) {
  sceneSize();
  const tr = sceneTr, n = race.n;
  const travel = treadDistances(race, cars);
  mat4Persp(mP, cam.fov, W / Hh, 0.5, 4000); mat4Look(mV, cam.ex, cam.ey, cam.ez, cam.tx, cam.ty, cam.tz); mat4Mul(mVP, mP, mV); mat4Inv(mIVP, mVP);
  // sun view: square around the camera target, snapped to texels
  if (SH_N) {
    mat4Look(mV, SUN[0] * 300, SUN[1] * 300, SUN[2] * 300, 0, 0, 0);
    const span = SH_SPAN * gfxActive.distance / 100, tx = span / SH_N, fx = cam.tx + (cam.tx - cam.ex) * 0.12, fy = cam.ty + (cam.ty - cam.ey) * 0.12, fz = cam.tz;
    const sx = round((mV[0] * fx + mV[4] * fy + mV[8] * fz) / tx) * tx, sy = round((mV[1] * fx + mV[5] * fy + mV[9] * fz) / tx) * tx, sz = mV[2] * fx + mV[6] * fy + mV[10] * fz;
    mV[12] -= sx; mV[13] -= sy; mV[14] -= sz;
    mat4Ortho(mP, span / 2, span / 2, 50, 650); mat4Mul(mSun, mP, mV);
  }
  frameF.set(mVP, 0); frameF.set(mIVP, 16); frameF.set(mSun, 32);
  frameF.set([cam.ex, cam.ey, cam.ez, time, SUN[0], SUN[1], SUN[2], SH_N && !cam.shotsOnly ? 1 : 0, SUN_COL[0], SUN_COL[1], SUN_COL[2], 1 / max(SH_N, 1), 0.00055, 1, 0.7, lamps,
    tr.len, 0, 0, tr.hw], 48);
  { const PL = PLANETS[tr.planet]; frameF.set(PL.sun, 56); frameF.set(tr.marks, 68); frameF.set(PL.hor, 76); frameF.set(PL.zen, 80); frameF.set(PL.soil, 84); frameF[87] = PL.key === 'ochre' ? 1 : 0; frameF[100] = roadStyle(tr.planet); frameF[103] = PL.night || 0; { const P = PANO[panoOn === tr.planet ? PV(panoOn) : -1]; frameF.set(P ? [P[11], P[0], P[1], panos[PV(panoOn)].split, P[2], P[3], P[4], P[5], ...(PANO_DEEP[PV(panoOn)] || [P[7], P[8], P[9]]).slice(0, 3), (PANO_DEEP[PV(panoOn)] || [])[3] ?? P[10]] : [0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0], 88); if (P) frameF[60] *= P[6]; if (P && PLANETS[tr.planet].dust) frameF[60] = PLANETS[tr.planet].dust; const M = P && PANO_MIST[PV(panoOn)]; frameF[101] = M ? (tr.lo ??= Math.min(...tr.pz)) - M[0] : 0; frameF[102] = M ? M[1] : 0; } } // planet light, sky, land, jump paint
  // Paint pads in road coordinates. The mesh runs from left (-1) to right (+1).
  for (let a = 0, T = tr.items; a < T.length; a += ITEM_N) {
    if (T[a] !== IT_PAD && T[a] !== IT_BACK || race.items?.[a / ITEM_N] > 0) continue;
    if (frameF[65] >= 8) break;
    const k = T[a + IT_TILE], side = T[a + IT_SIDE];
    frameF.set([T[a + IT_SD], -side, T[a] === IT_BACK ? -1 : 1, 1 - tr.kap[k] * side], 104 + 4 * frameF[65]++);
  }
  frameF[136] = gfxActive.distance / 100;
  frameF[137] = panoOn === tr.planet && (PV(panoOn) === 'mojave2' || gGround && PLANETS[tr.planet].key === 'verdigris') ? 1 : 0;
  frameF[138] = trailTex.width / 1024;
  frameF[139] = rockReady !== PLANETS[tr.planet].key ? 0 : rockReady === 'brine' ? -1 : 1;
  // Paint windblown grains into the road itself, including on banked bends.
  frameF.fill(0,236);
  const hasDrifts = loosePlanet(tr);
  if (hasDrifts) {
    for (let k=0, at=236; k < (race.items?.length || 0) && at < frameF.length; k++) {
      const a = k*ITEM_N;
      if (tr.items[a] !== IT_SLOW || race.items[k] === 255) continue;
      frameF.set(tr.items.subarray(a+IT_X,a+IT_X+3),at);
      frameF[at+3] = heapScale(race.items[k]); at += 4;
    }
  }
  Q.writeBuffer(frameU, 0, frameF);
  postF[0] = 0.62; postF[1] = BLOOM_LV ? 0.35 : 0; postF[2] = time % 64; Q.writeBuffer(postU, 0, postF);
  // instances: bodies, 4 wheels per car, gate, 5 lamps
  let k = 0;
  const gone = (o) => cars[o + C_DEAD] > 0 && cars[o + C_LIFE] <= 0; // wreck: only its blast is drawn
  for (let i = 0; i < n; i++, k++) {
    const o = i * CAR_N; mat4Pose(instF, k * INST_F, cars[o + C_PX], cars[o + C_PY], cars[o + C_PZ] - CAR_DROP, cars[o + C_QX], cars[o + C_QY], cars[o + C_QZ], cars[o + C_QW]);
    const p = paintOf(race, i), d = race.desc[i]; instF.set(p, k * INST_F + 16);
    instF[k * INST_F + 19] = (race.brakes ? race.brakes[i] : 0) + 2 * Math.round(15 * min(1, cars[o + C_JET] / 0.5)); // brake lamps 0/1 + 2 x booster flame in 15ths
    for (let w = 0; w < 4; w++) instF[k * INST_F + 20 + w] = cars[o + C_WEAR + w];
    instF[k * INST_F + 24] = instF[k * INST_F + 25] = instF[k * INST_F + 26] = 0; instF[k * INST_F + 27] = 1;
    if (d.type === 4) instF[k * INST_F + 27] += sstep(0, TREAD_DISTANCE, travel[i]);
    if (gone(o)) instF.fill(0, k * INST_F, k * INST_F + 16);
  }
  for (let i = 0; i < n; i++) {
    const o = i * CAR_N, d = race.desc[i]; mat4Pose(poseM, 0, cars[o + C_PX], cars[o + C_PY], cars[o + C_PZ] - CAR_DROP, cars[o + C_QX], cars[o + C_QY], cars[o + C_QZ], cars[o + C_QW]);
    const buildup = sstep(0, TREAD_DISTANCE, travel[i]);
    for (let w = 0; w < 4; w++, k++) {
      // Scale the mount about the contact plane, keep the suspension displacement.
      const scale = d.modelScale, width = w < 2 ? 1 : kitOf(d.type).rearWidth;
      const st = (d.steer[w] ? cars[o + C_STEER] : 0) + (d.wy[w] < 0 ? PI : 0), roll = cars[o + C_ROLL + w] * (d.wy[w] < 0 ? -1 : 1);
      const cs = cos(st), ss = sin(st), cr = cos(roll), sr = sin(roll);
      locM.set([cs * cr, ss * cr, -sr, 0, -ss * width, cs * width, 0, 0, cs * sr, ss * sr, cr, 0, d.wx[w] * scale, wheelY(d, w), wheelHeight(d, cars[o + C_SUSP + w]), 1]);
      mat4Mul(mTmp, poseM, locM); instF.set(mTmp, k * INST_F);
      // Wheel tint packs radius, half width, part tag and road buildup.
      instF[k * INST_F + 16] = d.wheelR * scale; instF[k * INST_F + 17] = d.tyreW * scale;
      instF[k * INST_F + 18] = -1; instF[k * INST_F + 19] = buildup; instPlain(k);
      if (gone(o)) instF.fill(0, k * INST_F, k * INST_F + 16);
    }
  }
  // Uprights follow wheel travel independently of steering.
  const iGuard = k;
  for (let side = 0; side < 2; side++) for (let i = 0; i < n; i++) {
    const o = i * CAR_N, d = race.desc[i], p = paintOf(race, i); mat4Pose(poseM, 0, cars[o + C_PX], cars[o + C_PY], cars[o + C_PZ] - CAR_DROP, cars[o + C_QX], cars[o + C_QY], cars[o + C_QZ], cars[o + C_QW]);
    for (let w = side; w < 4; w += 2, k++) {
      locM.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, d.wx[w] * d.modelScale, d.wy[w] * d.modelScale, wheelHeight(d, cars[o + C_SUSP + w]), 1]);
      mat4Mul(mTmp, poseM, locM); instF.set(mTmp, k * INST_F); instF.set(p, k * INST_F + 16); instF[k * INST_F + 19] = 0;
      for (let q = 0; q < 4; q++) instF[k * INST_F + 20 + q] = cars[o + C_WEAR + q];
      instF[k * INST_F + 24] = locM[12]; instF[k * INST_F + 25] = locM[13]; instF[k * INST_F + 26] = locM[14]; instF[k * INST_F + 27] = 1;
      if (gone(o)) instF.fill(0, k * INST_F, k * INST_F + 16);
    }
  }
  // tracked car: undamaged units and belt links moved by wheel roll
  const iRig = [], iBelt = []; let nt = 0; const ease = swayRace === race ? 1 - exp(-20 * clamp(time - swayTime, 0, .1)) : 1; swayTime = time; swayRace = race;
  for (let i = 0; i < n; i++) {
    const kit = kitOf(race.desc[i].type); if (!kit.rig) continue;
    const o = i * CAR_N, d = race.desc[i], B = kit.belt, sp = B.per / B.n, L = B.loop.length;
    const buildup = sstep(0, TREAD_DISTANCE, travel[i]);
    iRig[i] = k; instF.copyWithin(k * INST_F, i * INST_F, (i + 1) * INST_F); instPlain(k); k++;
    iBelt[i] = k;
    if (gone(o)) { instF.fill(0, k * INST_F, (k + 2 * B.n) * INST_F); k += 2 * B.n; continue; }
    mat4Pose(poseM, 0, cars[o + C_PX], cars[o + C_PY], cars[o + C_PZ] - CAR_DROP, cars[o + C_QX], cars[o + C_QY], cars[o + C_QZ], cars[o + C_QW]);
    { // units and belts sit on the plane through the four wheels
      let a = 0, sx = 0, sxx = 0, sy = 0, syy = 0, xm = 0; for (let w = 0; w < 4; w++) xm += d.wx[w] / 4;
      for (let w = 0; w < 4; w++) { const dv = (d.wz - max(cars[o + C_SUSP + w], WHEEL_TOP)) - (d.wheelR - d.restZ), x = d.wx[w] - xm, y = d.wy[w]; a += dv / 4; sx += dv * x; sxx += x * x; sy += dv * y; syy += y * y; }
      const bx = sx / sxx, by = sy / syy; rigT.set([1, 0, bx, 0, 0, 1, by, 0, 0, 0, 1, 0, 0, 0, a - bx * xm, 1]); mat4Mul(rigM, poseM, rigT);
      const q = (i & 31) * 3, to = [-1.5 * a, -3 * bx, 0], lim = [.05, .05, .07]; for (let j = 0; j < 3; j++) sway[q + j] += (clamp(to[j], -lim[j], lim[j]) - sway[q + j]) * ease;
      rigT.set([1, 0, sway[q + 1], 0, 0, 1, sway[q + 2], 0, 0, 0, 1, 0, 0, 0, sway[q] - sway[q + 1] * xm, 1]); mat4Mul(mTmp, poseM, rigT); instF.set(mTmp, i * INST_F);
      poseM.set(rigM); instF.set(rigM, iRig[i] * INST_F); }
    if (nt < 8) { const M = rigM, z = B.z + CAR_DROP, fl = hypot(M[0], M[1], M[2]), fx = M[0] / fl, fy = M[1] / fl, fz = M[2] / fl, ux = fy * M[6] - fz * M[5], uy = fz * M[4] - fx * M[6], uz = fx * M[5] - fy * M[4], ul = hypot(ux, uy, uz);
      // the footprint reaches the line where the belt hides the ground from the camera
      const ex = cam.ex - M[12], ey = cam.ey - M[13], ez = cam.ez - M[14], cx = (ex * fx + ey * fy + ez * fz) / fl, cy = (ex * M[4] + ey * M[5] + ez * M[6]) / fl / fl, cz = (ex * ux + ey * uy + ez * uz) / ul / fl - z, near = (d) => max(0, min(1, (d / (hypot(d, cy) || 1) - .3) / .4)); let a = B.x0, b = B.x1;
      for (const [px, h] of B.rise) { if (h >= cz) continue; const at = cx + (px - cx) * cz / (cz - h); if (px < B.x0 && px >= cx) a = min(a, at); else if (px > B.x1 && px <= cx) b = max(b, at); }
      a = B.x0 + (a - B.x0) * near(B.x0 - cx); b = B.x1 + (b - B.x1) * near(cx - B.x1); const x = (a + b) / 2;
      frameF.set([M[0] * x + M[8] * z + M[12], M[1] * x + M[9] * z + M[13], M[2] * x + M[10] * z + M[14], (b - a) / 2, fx, fy, fz, B.y, ux / ul, uy / ul, uz / ul, .208], 140 + 12 * nt++); }
    for (const s of [1, -1]) {
      let w = 0; for (let q = 0; q < 4; q++) if (d.wy[q] * s > 0) w = q;
      // accumulate wheel angle steps
      const key = i * 2 + (s > 0 ? 0 : 1), r = cars[o + C_ROLL + w]; if (beltRace !== race) { beltRace = race; beltLast.fill(NaN); beltAt.fill(0); }
      let dr = r - beltLast[key]; if (dr !== dr) dr = 0; if (dr > PI) dr -= TAU; else if (dr < -PI) dr += TAU; beltLast[key] = r; beltAt[key] = (beltAt[key] - dr * d.wheelR * B.dir) % B.per;
      const ph = ((beltAt[key] % sp) + sp) % sp;
      for (let j = 0, e = 0, at = 0; j < B.n; j++, k++) {
        const want = j * sp + ph; while (e < L - 1 && at + B.len[e] < want) { at += B.len[e]; e++; }
        const a = B.loop[e], b = B.loop[(e + 1) % L], t = (want - at) / B.len[e], tx = (b[0] - a[0]) / B.len[e] * B.out, tz = (b[1] - a[1]) / B.len[e] * B.out;
        locM.set([tx, 0, tz, 0, 0, 1, 0, 0, -tz, 0, tx, 0, a[0] + (b[0] - a[0]) * t, s * B.y, a[1] + (b[1] - a[1]) * t, 1]);
        mat4Mul(mTmp, poseM, locM); instF.set(mTmp, k * INST_F); instF[k * INST_F + 16] = instF[k * INST_F + 17] = 1;
        instF[k * INST_F + 18] = -2; instF[k * INST_F + 19] = buildup; instPlain(k);
      }
    }
  }
  frameF[66] = nt; Q.writeBuffer(frameU, 0, frameF);
  // Havex fans, counter-rotating with engine speed
  const iFan = [], fdt = clamp(time - fanTime, 0, 0.1); fanTime = time;
  for (let i = 0; i < n; i++) {
    const kit = kitOf(race.desc[i].type); if (!kit.fan) continue;
    const o = i * CAR_N, d = race.desc[i]; iFan[i] = k;
    if (gone(o)) { instF.fill(0, k * INST_F, (k + 2) * INST_F); k += 2; continue; }
    fanAng[i & 31] = (fanAng[i & 31] + fdt * min(21, 7 * cars[o + C_RPM] / d.idleRPM)) % TAU;
    mat4Pose(poseM, 0, cars[o + C_PX], cars[o + C_PY], cars[o + C_PZ] - CAR_DROP, cars[o + C_QX], cars[o + C_QY], cars[o + C_QZ], cars[o + C_QW]);
    for (let f = 0; f < 2; f++, k++) {
      const a = fanAng[i & 31] * (f ? -1 : 1) + f * 0.3, c = cos(a), sn = sin(a), p = kit.fanAt[f];
      locM.set([1, 0, 0, 0, 0, c, sn, 0, 0, -sn, c, 0, p[0], p[1], p[2], 1]);
      mat4Mul(mTmp, poseM, locM); instF.set(mTmp, k * INST_F); instF[k * INST_F + 16] = instF[k * INST_F + 17] = instF[k * INST_F + 18] = 1; instF[k * INST_F + 19] = 2 * Math.round(15 * min(1, cars[o + C_JET] / 0.5)); instPlain(k); // booster lights the blades
    }
  }
  const iGate = k; instF.set(gateM, k * INST_F); instF.set([0.86, 0.36, 0.05, 0], k * INST_F + 16); instPlain(k); k++;
  const iLamp = k;
  for (let l = 0; l < 5; l++, k++) {
    const green = lamps >= 6, on = green || l < lamps;
    if (roadStyle(sceneTr.planet) === 5) {
      const t = l * PI / 5, c = cos(t), s = sin(t);
      locM.set([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
      mat4Mul(mTmp, gateM, locM); instF.set(mTmp, k * INST_F);
      instF.set(green ? [.025, 1, .14, .82] : on ? [1, .025, .008, .85] : [.045, .84, .89, lamps ? .019 : .105], k * INST_F + 16);
      instPlain(k);
      continue;
    }
    locM.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -0.78, (l - 2) * 1.2, roadStyle(sceneTr.planet) === 4 ? GATE4_TIP[l] - 0.25 : 6.85, 1]); mat4Mul(mTmp, gateM, locM); instF.set(mTmp, k * INST_F);
    instF.set(green ? [0.1, 1, 0.25, roadStyle(sceneTr.planet) === 4 ? 0.3 : 1] : roadStyle(sceneTr.planet) === 2 ? [1, 0.07, 0.1, on ? 1 : 0.04] : roadStyle(sceneTr.planet) === 4 ? [1, 0.07, 0.04, on ? 0.3 : 0.012] : roadStyle(sceneTr.planet) === 6 ? [1, .012, .002, on ? .76 : .006] : roadStyle(sceneTr.planet) === 3 ? [1, 0.5, 0.1, on ? 1 : 0.008] : roadStyle(sceneTr.planet) ? [1, 0.2, 0.03, on ? 1 : 0.03] : [1, 0.06, 0.02, on ? 1 : 0.02], k * INST_F + 16); /* style 1 lamp colours */ instPlain(k);
  }
  // mines on the road with blinking lamps: dishes, Havex balls, spikes
  const iMine = k, M = race.mines; let iMine2 = k, iMine3 = k;
  for (let ball = 0; ball < 3; ball++) { if (ball === 1) iMine2 = k; if (ball === 2) iMine3 = k; for (let m = 0; m < MINE_MAX; m++) {
    const q = m * MINE_N, t = M[q + M_T]; if (t <= 0 || (M[q + M_K] === 0 ? 0 : M[q + M_K] === 4 ? 2 : 1) !== ball) continue;
    // lie on the drawn road
    const f = roadLie(race.track, clamp(M[q + M_H] | 0, 0, race.track.n - 1), M[q + M_X], M[q + M_X + 1], 0.5), mz = max(M[q + M_X + 2], f[0]), nx = f[1], ny = f[2], nz = f[3], l = hypot(-ny, nx, 1 + nz) || 1;
    mat4Pose(instF, k * INST_F, M[q + M_X], M[q + M_X + 1], mz, -ny / l, nx / l, 0, (1 + nz) / l);
    const armed = t >= MINE_ARM, on = armed ? (time * 3.2 + m * 0.37) % 1 < 0.4 : true;
    if (M[q + M_K] === 3) for (let e = 0; e < 11; e++) instF[k * INST_F + e] *= 0.6;
    instF.set([1, armed ? 0.05 : 0.5, 0.02, on ? 3 : 0.03], k * INST_F + 16); instPlain(k); k++;
  } }
  // road items: oil pools, spinning bonuses
  const iItem = [k, k, k, k, k, k, k, k, k];
  { const T = race.track.items, S = race.items || [];
    for (let kind = 0; kind < 8; kind++) {
      iItem[kind] = k;
      if (kind === 4) continue; // pads are part of the road
      const want = kind >= 6 ? IT_MONEY + kind - 6 : kind === 5 ? IT_SLOW : kind ? IT_FIX + kind - 1 : IT_OIL, flat = kind === 0 || kind === 5;
      for (let e = 0; e < S.length; e++) {
        const a = e * ITEM_N; if (T[a] !== want || itemGone(tr, want, S[e])) continue;
        const size = want === IT_SLOW ? heapScale(S[e]) : 1;
        const tl = T[a + IT_TILE]; let nx = T[a + IT_NX], ny = T[a + IT_NX + 1], nz = T[a + IT_NX + 2], pz = T[a + IT_X + 2];
        if (flat) { const f = roadLie(race.track, tl, T[a + IT_X], T[a + IT_X + 1], 1.2 * size); pz = max(pz, f[0]); nx = f[1]; ny = f[2]; nz = f[3]; } // on the drawn road
        const l = hypot(-ny, nx, 1 + nz) || 1, ax = -ny / l, ay = nx / l, aw = (1 + nz) / l;
        const sp = kind && kind !== 5 ? time * 1.7 + e : e * 2.4, cs = cos(sp / 2), sn = sin(sp / 2), up = flat ? 0 : 0.8 + 0.08 * sin(time * 2.2 + e);
        mat4Pose(instF, k * INST_F, T[a + IT_X] + nx * up, T[a + IT_X + 1] + ny * up, pz + nz * up, ax * cs + ay * sn, ay * cs - ax * sn, aw * sn, aw * cs);
        if (size < 1) for (let j = 0; j < 12; j++) instF[k * INST_F + j] *= size;
        const P = PLANETS[race.track.planet], puddle = kind === 0 ? PUDDLES[P.key] : kind === 5 && P.pool ? PUDDLES[P.pool] : null;
        instF.set(puddle ? [...puddle[1].map(c => c*puddle[2]), puddle[3]] : [1, 1, 1, 0], k * INST_F + 16); instPlain(k); k++;
      }
    }
    iItem[8] = k; }
  // solid shots: rockets, blue balls
  const iShot = [k, k, k];
  for (let kind = 1; kind <= 2; kind++) { const S = race.shots; for (let m = 0; m < SHOT_MAX; m++) { const q = m * SHOT_N; if (!(S[q + S_T] > 0) || S[q + S_KIND] !== kind) continue;
      if (S[q + S_SLOT] && race.desc[S[q + S_OWN]].extras[S[q + S_SLOT]-1].id !== 1) continue;
      let fx = S[q + S_V], fy = S[q + S_V + 1], fz = S[q + S_V + 2]; const fl = hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl; let lx = -fy, ly = fx; const ll = hypot(lx, ly) || 1; lx /= ll; ly /= ll;
      const o = k * INST_F; instF.fill(0, o, o + INST_F); instF[o] = fx; instF[o + 1] = fy; instF[o + 2] = fz; instF[o + 4] = lx; instF[o + 5] = ly; instF[o + 8] = -fz * ly; instF[o + 9] = fz * lx; instF[o + 10] = fx * ly - fy * lx;
      instF[o + 12] = S[q + S_X]; instF[o + 13] = S[q + S_X + 1]; instF[o + 14] = S[q + S_X + 2]; instF[o + 15] = 1;
      if (S[q + S_SLOT]) instF[o + 19] = -1;
      instF[o + 16] = instF[o + 17] = instF[o + 18] = 1; k++; }
    iShot[kind] = k; }
  plumeCount = 0;
  // mine and wreck blasts
  const iBall = k;
  for (let m=0;m<MINE_MAX;m++) {
    const q=m*MINE_N, t=M[q+M_T];
    if (t>=0) continue;
    const small=M[q+M_K]===3;
    compactFire(M[q+M_X],M[q+M_X+1],M[q+M_X+2],(-t-.5)*SIM_DT,small ? .6 : 1,small ? .72 : 1,m+race.tick+t);
  }
  { const S = race.shots, glow = (x, y, z, r, lv, id, hue = 0) => { if (k >= INST_MAX - 1) return; const o = k * INST_F; instF.fill(0, o, o + INST_F); instF[o] = instF[o + 5] = instF[o + 10] = r; instF[o + 12] = x; instF[o + 13] = y; instF[o + 14] = z; instF[o + 15] = 1; instF[o + 16] = (id % 17) / 17; instF[o + 17] = hue; instF[o + 19] = lv; k++; };
    for(let i=0;i<n;i++){
      const o=i*CAR_N;
      if(!cars[o+C_FROST] || gone(o)) continue;
      for(let j=0;j<12;j++){
        const a=j*TAU/12+time*3;
        glow(cars[o+C_PX]+1.6*cos(a),cars[o+C_PY]+1.6*sin(a),cars[o+C_PZ]+.65+.32*sin(a*3+time*5),.09,min(1,cars[o+C_FROST]/12),j,2);
      }
    }
    // shot: ball with fading tail, small blast at its end
    for (let m = 0; m < SHOT_MAX; m++) { const q = m * SHOT_N, t = S[q + S_T]; if (t > 0 && S[q + S_SLOT]) {
        const id = race.desc[S[q + S_OWN]].extras[S[q + S_SLOT]-1].id;
        k = extraVisual(k, S, q, id, time);
      } else if (t > 0 && S[q + S_KIND] === 1) { // rocket flame and smoke trail
        const vl = hypot(S[q + S_V], S[q + S_V + 1], S[q + S_V + 2]) || 1, ux = S[q + S_V] / vl, uy = S[q + S_V + 1] / vl, uz = S[q + S_V + 2] / vl, x = S[q + S_X], y = S[q + S_X + 1], z = S[q + S_X + 2];
        // Nozzle flame. The wake is rendered with the soft particles.
        const fl = 0.85 + 0.15 * sin(time * 47 + m);
        glow(x - ux * 0.46, y - uy * 0.46, z - uz * 0.46, 0.085, 0.95, m, 3); glow(x - ux * 0.62, y - uy * 0.62, z - uz * 0.62, 0.07 * fl, 0.9, m); glow(x - ux * 0.8, y - uy * 0.8, z - uz * 0.8, 0.05 * fl, 0.8, m + 3); glow(x - ux * 0.96, y - uy * 0.96, z - uz * 0.96, 0.032 * fl, 0.7, m + 5);
      }
      else if (t > 0 && S[q + S_KIND] === 4) {
        const i=S[q+S_OWN], o=i*CAR_N, a=race.desc[i].gun.at[S[q+S_HITS]];
        cbBasis(cars,o);
        const x=cars[o+C_PX]+cb00*a[0]+cb01*a[1]+cb02*a[2];
        const y=cars[o+C_PY]+cb10*a[0]+cb11*a[1]+cb12*a[2];
        const z=cars[o+C_PZ]+cb20*a[0]+cb21*a[1]+cb22*a[2]-CAR_DROP;
        const length=hypot(S[q+S_V],S[q+S_V+1],S[q+S_V+2]);
        const f=length*cos(FROST_PITCH), h=length*sin(FROST_PITCH);
        const vx=cb00*f-cb02*h, vy=cb10*f-cb12*h, vz=cb20*f-cb22*h;
        k=extraVisual(k,S,q,FROST_VISUAL,time,x,y,z,vx,vy,vz);
        glow(x,y,z,.065,.75,m,2);
        if(S[q+S_TARGET]>=0) glow(x+vx,y+vy,z+vz,.24,1,m,2);
      }
      else if (t > 0 && S[q + S_KIND] === 3) {
        const vx=S[q+S_V], vy=S[q+S_V+1], vz=S[q+S_V+2], length=hypot(vx,vy)||1;
        const speed=hypot(length,vz), fx=vx/length, fy=vy/length;
        const i=S[q+S_OWN], o=i*CAR_N, launch=t<6 && !gone(o);
        let ex=0, ey=0, ez=0;
        if(launch){
          const d=race.desc[i], x=DEVIL_TIP[0]*d.modelScale, z=DEVIL_TIP[2]*d.modelScale-d.restZ;
          cbBasis(cars,o);
          ex=cars[o+C_PX]+cb00*x+cb02*z;
          ey=cars[o+C_PY]+cb10*x+cb12*z;
          ez=cars[o+C_PZ]+cb20*x+cb22*z-CAR_DROP;
          glow(ex,ey,ez,.137,1-t/6,m,2);
        }
        for(let band=0;band<3;band++){
          const dx=(band-1)*1.25/speed, f=launch?clamp((t+1-band)/4,0,1):1;
          const x=mix(ex,S[q+S_X]-vx*dx,f), y=mix(ey,S[q+S_X+1]-vy*dx,f);
          const h=mix(ez,S[q+S_X+2]-vz*dx,f*f*f), scale=.1+.9*f*f;
          const radius=(.68-.065*band)*scale, size=(.119-.018*band)*sqrt(scale);
          // Circle in the plane normal to the pulse.
          for(let j=0;j<20;j++){
            const a=j*TAU/20, side=cos(a)*radius, up=sin(a)*radius/speed;
            glow(x-fy*side-fx*vz*up,y+fx*side-fy*vz*up,h+length*up,size,.7-.15*band,j,2);
          }
        }
      }
      else if (t > 0 && S[q + S_KIND] === 0) {
        const d = race.desc[S[q + S_OWN]];
        // Grow the trail ahead of Mantix's roof.
        const roof = d.type === 5, step = roof ? .32 / max(1, hypot(S[q + S_V], S[q + S_V + 1], S[q + S_V + 2])) : .012;
        for (let e = 0; e < (roof ? min(t,4) : 4); e++) glow(S[q + S_X] - S[q + S_V] * e * step, S[q + S_X + 1] - S[q + S_V + 1] * e * step, S[q + S_X + 2] - S[q + S_V + 2] * e * step, 0.2 - e * 0.04, 1 - e * 0.22, m, d.gun.col || 0); }
      else if (t<0) {
        // Keep the flash centred on the hit, including airborne targets.
        compactFire(S[q+S_X],S[q+S_X+1],S[q+S_X+2]-.16,(-t-1)*SIM_DT,.45,SHOT_GONE*SIM_DT,500+m);
      }
    }
  }
  for (let i = 0; i < n; i++) { const o = i * CAR_N; if (gone(o)) wreckFire(cars[o + C_PX], cars[o + C_PY], cars[o + C_PZ], RACE_RESTORE - cars[o + C_DEAD], i); }
  const nMine = iMine2 - iMine, nMine2 = iMine3 - iMine2, nMine3 = iItem[0] - iMine3, nBall = k - iBall;
  Q.writeBuffer(instB, 0, instF, 0, k * INST_F);
  const e = device.createCommandEncoder(); gpuMark(e, 0);
  if (!cam.shotsOnly) rocketSmoke(race,cam);
  if (!cam.shotsOnly && !cam.thumbnail) damageSmoke(race,cars,cam);
  if (plumeCount) Q.writeBuffer(plumeBuffer,0,plumeData,0,plumeCount*trailStride);
  const sprayCount = drawTrails(e,cam,race,cars);
  const softDrifts = hasDrifts && iItem[6] > iItem[5];
  const drawMeshes = (p, lights) => {
    p.setVertexBuffer(1, instB);
    const part = (g, count, first) => { p.setVertexBuffer(0, g.vb); p.setIndexBuffer(g.ib, 'uint32'); p.drawIndexed(g.n, count, 0, 0, first); };
    if (!cam.shotsOnly) drawWorldMeshes(p, part, lights && softDrifts);
    for (let q = 0; q < 2; q++) if (iShot[q + 1] > iShot[q]) part(gShot[q], iShot[q + 1] - iShot[q], iShot[q]);
    if (nBall && lights) part(gBall, nBall, iBall); // lights cast no shadow
  };
  const drawWorldMeshes = (p, part, deferDrifts) => {
    for (let i = 0; i < n; i++) {
      const kit = kitOf(race.desc[i].type); part(kit.body, 1, i);
      if (kit.wheel) part(kit.wheel, 4, n + i * 4);
      if (kit.guard) { for (let s = 0; s < 2; s++) part(kit.guard[s], 2, iGuard + s * n * 2 + i * 2); }
      if (kit.fan) part(kit.fan, 2, iFan[i]);
      if (kit.rig) { part(kit.rig, 1, iRig[i]); part(kit.link, 2 * kit.belt.n, iBelt[i]); }
    }
    // The preview camera may sit behind a starting gate pillar.
    if (!cam.thumbnail) { const g = [gGate, gGate1, gGate2, gGate3, gGate4, gGate5, gGate6][roadStyle(sceneTr.planet)] || gGate; p.setVertexBuffer(0, g.vb); p.setIndexBuffer(g.ib, 'uint32'); p.drawIndexed(g.n, 1, 0, 0, iGate); }
    if (!cam.thumbnail) { const g = [gLamp, gLamp1, gLamp2, gLamp3, gLamp4, gLamp5, gLamp6][roadStyle(sceneTr.planet)] || gLamp; p.setVertexBuffer(0, g.vb); p.setIndexBuffer(g.ib, 'uint32'); p.drawIndexed(g.n, 5, 0, 0, iLamp); }
    if (nMine) { p.setVertexBuffer(0, gMine.vb); p.setIndexBuffer(gMine.ib, 'uint32'); p.drawIndexed(gMine.n, nMine, 0, 0, iMine); }
    if (nMine2) { p.setVertexBuffer(0, gMine2.vb); p.setIndexBuffer(gMine2.ib, 'uint32'); p.drawIndexed(gMine2.n, nMine2, 0, 0, iMine2); }
    if (nMine3) { p.setVertexBuffer(0, gMine3.vb); p.setIndexBuffer(gMine3.ib, 'uint32'); p.drawIndexed(gMine3.n, nMine3, 0, 0, iMine3); }
    { const pl = clamp(race.track.planet | 0, 0, PLANETS.length - 1); for (let q = 1; q < 8; q++) if (!(q === 5 && (deferDrifts || PLANETS[pl].pool)) && iItem[q + 1] > iItem[q]) part(q === 5 ? gSlow[pl] : gItem[q], iItem[q + 1] - iItem[q], iItem[q]); }
  };
  const drawPlain = (p, g) => { p.setVertexBuffer(0, g.vb); p.setIndexBuffer(g.ib, 'uint32'); p.drawIndexed(g.n); };
  if (SH_N && !cam.shotsOnly) {
    const p = e.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: sunV, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    p.setBindGroup(0, shadowBG);
    p.setPipeline(pShMesh); drawMeshes(p);
    p.setPipeline(pShPlain); drawParts(p, gWall, true); drawParts(p, gRoad, true); // road casts shadow too
    if (gGround?.basin) { p.setPipeline(pShGround); drawParts(p, gGround, true); }
    p.end();
  }
  {
    const hdrV = tHDR.createView();
    const signs = cam.shotsOnly ? 0 : arrowSigns(tr, race, cars, cam);
    if (signs) device.queue.writeBuffer(signBuffer, 0, signData, 0, signs * 4);
    const p = e.beginRenderPass({ colorAttachments: [tMS ? { view: tMS.createView(), resolveTarget: hdrV, loadOp: 'clear', storeOp: 'discard', clearValue: [0, 0, 0, 1] } : { view: hdrV, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
      depthStencilAttachment: { view: tDepth.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: gSmoke || gGround?.mist || gAsh || plumeCount || sprayCount || signs ? 'store' : 'discard' } });
    p.setBindGroup(0, frameBG);
    // small near things first, then large surfaces, then sky
    p.setPipeline(pMesh); drawMeshes(p, true);
    if (!cam.shotsOnly) {
      // Photo stone is costly: draw it last, where the ground already hides its buried part
      const wallsLast = frameF[139] !== 0;
      if (!wallsLast) { p.setPipeline(pWall); drawParts(p, gWall); }
      p.setPipeline(pRoad); drawParts(p, gRoad);
      if (gGround || !PANO[PV(sceneTr.planet)]) { gGround ??= groundMesh(sceneTr); p.setPipeline(pGround); drawParts(p, gGround); }
      if (wallsLast) { p.setPipeline(pWall); drawParts(p, gWall); }
      p.setPipeline(pSky); p.draw(3);
      // The road colour underneath includes the actual scatter, tyre marks and shadows.
      if (softDrifts) {
        p.setPipeline(pDrift); p.setVertexBuffer(1, instB);
        const g = gSlow[tr.planet];
        p.setVertexBuffer(0,g.vb); p.setIndexBuffer(g.ib,'uint32');
        p.drawIndexed(g.n, iItem[6]-iItem[5], 0, 0, iItem[5]);
      }
      // Puddles blend their shore into the road.
      for (const q of [0,5]) if (iItem[q+1] > iItem[q] && (!q || PLANETS[tr.planet].pool)) {
        const g = q ? gSlow[tr.planet] : gOil[tr.planet];
        p.setPipeline(pDrift); p.setVertexBuffer(1, instB);
        p.setVertexBuffer(0,g.vb); p.setIndexBuffer(g.ib,'uint32');
        p.drawIndexed(g.n, iItem[q+1]-iItem[q], 0, 0, iItem[q]);
      }
      const bars = showBars ? hudBars(race, cars, barData) : 0;
      if (bars) { device.queue.writeBuffer(barBuffer, 0, barData, 0, bars * 10); p.setPipeline(pBar); p.setVertexBuffer(0, barBuffer); p.draw(4, bars); }
    }
    p.end();
    { const sm = gSmoke && QS.get('smoke') !== '0', ash = gAsh && roadStyle(sceneTr.planet);
      if (!cam.shotsOnly && (sm || gGround?.mist || ash || plumeCount || sprayCount || signs)) {
        const soft = sm || gGround?.mist;
        if (soft) {
          const s = e.beginRenderPass({ colorAttachments: [{ view: smokeV, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
          s.setViewport(0, 0, W / 2, Hh / 2, 0, 1); s.setBindGroup(0, frameBG); s.setBindGroup(1, smokeBG); s.setPipeline(pSmoke);
          if (gGround?.mist) drawPlain(s, gGround.mist);
          if (sm) drawPlain(s, gSmoke);
          s.end();
        }
        const s = e.beginRenderPass({ colorAttachments: [{ view: hdrV, loadOp: 'load', storeOp: 'store' }] }); s.setBindGroup(0, frameBG);
        if (soft) { s.setPipeline(pSmokeUp); s.setBindGroup(1, smokeUpBG); s.draw(3); }
        s.setBindGroup(1, smokeBG);
        if (ash) { s.setPipeline(pAsh); drawPlain(s, ash === 3 ? gAshH : ash === 2 ? gAsh : ash === 6 ? gAshF : gAshC); }
        if (sprayCount) { s.setPipeline(pSpray); s.setVertexBuffer(0,sprayBuffer); s.draw(4,sprayCount); }
        if (plumeCount) { s.setPipeline(pPlume); s.setVertexBuffer(0,plumeBuffer); s.draw(4,plumeCount); }
        if (signs) { s.setPipeline(pSign); s.setVertexBuffer(0, signBuffer); s.draw(6, signs); }
        s.end(); } } // translucent, drawn last
  }
  const post = (pipe, bgr, view, load) => { const p = e.beginRenderPass({ colorAttachments: [{ view, loadOp: load ? 'load' : 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] }); p.setPipeline(pipe); p.setBindGroup(0, bgr); p.draw(3); p.end(); };
  glow.forEach((g, i) => post(i ? pBloomD : pBloom0, g.down, g.v));
  for (let i = glow.length - 1; i > 0; i--) post(pBloomU, glow[i].up, glow[i - 1].v, true);
  const output = OFF ? tOff.createView() : ctx.getCurrentTexture().createView();
  const scene = upTargets[0]?.createView() ?? output;
  post(pComp, compBG, aaTargets[0]?.createView() ?? scene);
  aaPipes.forEach((pipe, k) => post(pipe, aaGroups[k], aaTargets[k + 1]?.createView() ?? scene));
  upPipes.forEach((pipe, k) => post(pipe, upGroups[k], upTargets[k + 1]?.createView() ?? output));
  gpuMark(e, 1); Q.submit([e.finish()]); gpuRead();
}
