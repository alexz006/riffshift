import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../src/quality.js', import.meta.url), 'utf8');
async function load(data, search = '', phone = false, hash = '#offscreen') {
  const localStorage = { getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); } };
  const result = await runInNewContext(`(async () => {
    ${source}
    return { g: gfxActive, UP, FSR, save: gfxSave, reset: gfxRecover, frameDue, frameLimit,
      pick: gfxPick, reload: gfxReload, scale: gfxResolution, fsr: gfxFSR, fpsCap, gfxFps, dynFrame, frameSeen,
      settings: [SH_N, SH_SPAN, AA_MODE, MSAA, BLOOM_LV, TERR_N, UP, FX_SMOKE, FX_ASH, FX_VENTS, FX_RIBS, FX_CAPS, FX_TEETH, FX_RIME] };
  })()`, { localStorage, URLSearchParams, location: { search, hash }, matchMedia: () => ({ matches: phone }) });
  return result;
}
const presets = [
  [4096,150,'msaa',4,5,512,1,2,238,1,2,2,2,2],
  [2048,110,'smaa',1,4,320,.95,1,94,1,1,1,1,1],
  [0,0,'fxaa',1,0,192,.9,0,0,0,0,0,0,0]
];
for (const lv of [0,1,2]) {
  const data = { scrapLv: String(lv) };
  const base = await load(data);
  assert.deepEqual([...base.settings], presets[lv]);
  const other = 2 - lv;
  const custom = { ...base.g, aa: other, shadows: other, glow: other, effects: other, terrain: other, scale: 65, distance: 180, up: 1 };
  base.save(custom);
  const next = await load(data);
  assert.deepEqual({ ...next.g }, custom);
  assert.deepEqual([...next.settings], presets[other].map((v,i) => i === 6 ? .65 : v));
  assert.equal(next.FSR, true);
  assert.deepEqual([...(await load({ ...data }, '?lv=' + lv)).settings], presets[lv]);
  data.scrapBoot = '1';
  assert.deepEqual({ ...(await load(data)).g }, custom);
  // Interrupted rendering.
  data.scrapBoot = 'render';
  const safe = await load(data);
  assert.deepEqual([...safe.settings], presets[Math.min(2, lv + 1)]);
  assert.equal(safe.g.distance, 100);
  assert.equal(safe.FSR, false);
}
assert.equal((await load({ scrapLv: '1', scrapUp: '1' })).UP, .8);
assert.deepEqual([...(await load({ scrapLv: '2', scrapGfx: '{"lv":2,"scale":5,"aa":-1}' })).settings], presets[2]);
console.log('Graphics presets, overrides and recovery passed');

const startup = readFileSync(new URL('../src/gpu.js', import.meta.url), 'utf8').split('// ?debug:')[0];
async function startGPU(steps) {
  const dom = { w: { hidden: true }, gpuRetry: { hidden: true }, s: {} };
  const prefs = {}, requests = [], waits = [];
  let reloads = 0;
  const gpu = steps && { requestAdapter: async opts => {
    requests.push(opts?.powerPreference);
    const step = steps[requests.length-1];
    if (!step) return null;
    return { features: new Set(['timestamp-query']), requestDevice: async ({ requiredFeatures }) => {
      if (step === 'reject') throw Error('Device unavailable');
      return { features: new Set(requiredFeatures) };
    } };
  } };
  const result = runInNewContext(`(async () => { ${startup} return hasTS; })()`, {
    navigator: { gpu }, document: { getElementById: id => dom[id] }, isSecureContext: true,
    setInterval() {}, clearInterval() {}, setTimeout(fn, ms) { waits.push(ms); fn(); },
    keep(k, v) { prefs[k] = v; }, location: { reload() { reloads++; } }, console: { warn() {} }
  });
  if (steps?.includes('ok')) {
    const hasTS = await result;
    assert.equal(prefs.scrapBoot, 'render');
    assert.equal(dom.gpuRetry.hidden, true);
    return { hasTS, requests, waits };
  }
  await assert.rejects(result, /WebGPU/);
  assert.equal(prefs.scrapBoot, undefined);
  assert.equal(dom.gpuRetry.hidden, false);
  assert.equal(reloads, 0);
  dom.gpuRetry.onclick();
  assert.equal(reloads, 1);
  return { requests, waits };
}
assert.deepEqual(await startGPU(['ok']), { hasTS:true, requests:['high-performance'], waits:[] });
assert.deepEqual(await startGPU([null, 'ok']), { hasTS:true, requests:['high-performance', undefined], waits:[350] });
assert.equal((await startGPU(['reject', 'ok'])).hasTS, false);
assert.deepEqual((await startGPU([])).waits, [350, 1200]);
assert.deepEqual((await startGPU(null)).requests, []);
console.log('WebGPU startup passed');
for (const hz of [60, 90, 120, 144, 165, 240]) {
  const { frameDue, frameLimit } = await load({});
  for (const rate of [30, 60, 120, 0]) {
    frameLimit(rate);
    let frames = 0;
    for (let i = 0; i < hz * 5; i++) if (frameDue(100 + i * 1000 / hz)) frames++;
    assert.ok(Math.abs(frames - 5 * Math.min(hz, rate || hz)) <= 1, [hz,rate,frames]);
    assert.ok(frameDue(30000));
    if (rate) assert.ok(!frameDue(30001));
  }
}
console.log('Frame pacing passed');
const data = {};
const live = await load(data);
Object.assign(live.pick, { scale: 70, up: 1, distance: 200, glow: 0 });
assert.equal(live.reload(), false);
assert.equal(live.fsr(live.pick), true);
assert.equal(live.fsr({ ...live.pick, scale: 100 }), false);
for (const key of ['aa','shadows','terrain','effects']) {
  live.pick[key] = 0;
  assert.equal(live.reload(), true);
  live.pick[key] = live.g[key];
}
live.frameLimit(30);
live.save(live.pick);
const forced = await load(data, '?up=.8&fsr=0');
assert.equal(forced.scale(live.pick), .8);
assert.equal(forced.fsr(live.pick), false);
assert.equal(forced.fpsCap, 30);
console.log('Live graphics settings and URL overrides passed');
// A frame rate that was not chosen comes from the preset.
for (const [lv, rate] of [[0, 0], [1, 60], [2, 60]]) assert.equal((await load({ scrapLv: String(lv) })).fpsCap, rate);
assert.equal((await load({ scrapLv: '2' }, '', true)).fpsCap, 30);
assert.equal((await load({ scrapLv: '1' }, '', true)).fpsCap, 60);
assert.equal((await load({ scrapLv: '1', scrapFPS: '120' })).fpsCap, 120);
assert.equal((await load({ scrapLv: '1', scrapFPS: '0' })).fpsCap, 0);
{
  const kept = { scrapLv: '0' }, q = await load(kept);
  q.frameLimit(q.gfxFps(1), false);
  assert.equal(kept.scrapFPS, '');
  assert.equal((await load({ ...kept, scrapLv: '1' })).fpsCap, 60);
}
console.log('Preset frame rates passed');
// Automatic resolution: seconds of frames of one length, the last new scale or 0.
const run = (q, ms, seconds) => { let out = 0; for (let i = 0; i < seconds * Math.ceil(1000 / ms); i++) out = q.dynFrame(ms) || out; return out; };
{
  const kept = { scrapLv: '0', scrapUp: '1' }, q = await load(kept, '', false, '');
  assert.equal(q.UP, 1);
  assert.equal(run(q, 16.6, 10), 0);
  assert.equal(run(q, 25, 1), 0);
  assert.equal(run(q, 16.6, 1), 0);
  assert.equal(run(q, 25, 2), .8);
  assert.equal(kept.scrapDyn, '0.8');
  assert.equal(q.fsr(q.g), true);
  assert.equal(run(q, 16.6, 3), 0);
  assert.equal(run(q, 16.6, 1), .85);
  assert.equal(run(q, 25, 2), .65);
  assert.equal(run(q, 16.6, 7), 0);
  assert.equal(run(q, 16.6, 1), .7);
  assert.equal(run(q, 300, 3), 0);
  kept.scrapBoot = '0';
  const next = await load(kept, '', false, '');
  assert.equal(next.UP, .7);
  kept.scrapBoot = '0';
  assert.equal((await load(kept)).UP, 1);
  kept.scrapBoot = '0';
  assert.equal((await load(kept, '?lv=0', false, '')).UP, 1);
  assert.equal(next.FSR, true);
  // A fixed resolution and the URL override stay as they are.
  const fixed = await load({ scrapLv: '0', scrapGfx: JSON.stringify({ ...q.g, scale: 80 }) }, '', false, '');
  assert.equal(fixed.UP, .8);
  assert.equal(run(fixed, 40, 5), 0);
  assert.equal(run(await load({ scrapLv: '0' }, '?up=0.6', false, ''), 40, 5), 0);
  // The goal is the chosen rate, or the measured screen rate on Display.
  assert.equal(run(await load({ scrapLv: '0' }, '?w=640', false, ''), 40, 5), 0);
  assert.equal(run(await load({ scrapLv: '0' }), 40, 5), 0);
  const slow = await load({ scrapLv: '2' }, '', true, '');
  assert.equal(slow.UP, .9);
  assert.equal(run(slow, 33.3, 5), .95);
  assert.equal(run(slow, 45, 2), .8);
  // Slow frames from the start are not taken for a slow screen.
  const late = await load({ scrapLv: '1' }, '', false, '');
  for (let i = 0; i < 121; i++) late.frameSeen(1000 + i * 42);
  assert.equal(run(late, 42, 2), .65);
  const fast = await load({ scrapLv: '0' }, '', false, '');
  for (let i = 0; i < 61; i++) fast.frameSeen(1000 + i * 1000 / 144);
  assert.equal(run(fast, 7, 5), 0);
  assert.equal(run(fast, 10, 2), .8);
}
console.log('Automatic resolution passed');
