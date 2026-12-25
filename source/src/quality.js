// Player options (localStorage) and detail-level constants
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const kept = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } };
const QS = new URLSearchParams(location.search);
// detail level: 0 High, 1 Medium, 2 Low
const gfxLevel = (n) => Number.isInteger(n) && n >= 0 && n <= 2 ? n : 2;
let LV = gfxLevel(+(QS.has('lv') ? QS.get('lv') : kept('scrapLv', 2)));
// Choose the preset before starting WebGPU.
if (kept('scrapLv', null) === null && !QS.has('lv') && !location.hash.includes('offscreen')) {
  const picker = document.getElementById('q'), status = document.getElementById('s');
  status.textContent = 'Choose graphics quality';
  picker.hidden = false;
  LV = await new Promise(resolve => {
    for (const button of picker.querySelectorAll('button')) button.onclick = () => resolve(+button.dataset.lv);
  });
  picker.hidden = true;
  status.textContent = 'Loading';
  keep('scrapBoot', '0');
}
// Zero scale is automatic resolution. It starts at the preset's value.
const gfxPreset = (lv) => ({ lv, scale: 0, up: 0, aa: lv, shadows: lv, glow: lv, terrain: lv, distance: 100, effects: lv });
const gfxScale = (g) => g.scale || (g.up ? [100, 80, 70] : [100, 95, 90])[g.lv];
function gfxLoad(lv) {
  const g = gfxPreset(lv);
  if (QS.has('lv')) return g;
  g.up = +(kept('scrapUp', '0') === '1');
  let saved;
  try { saved = JSON.parse(kept('scrapGfx', 'null')); } catch {}
  if (saved?.lv !== lv) return g;
  for (const k of ['aa','shadows','glow','terrain','effects']) if ([0,1,2].includes(saved[k])) g[k] = saved[k];
  if (saved.scale >= 50 && saved.scale <= 100 && Number.isInteger(saved.scale / 5)) g.scale = +saved.scale;
  if (saved.distance >= 50 && saved.distance <= 200 && Number.isInteger(saved.distance / 10)) g.distance = +saved.distance;
  return g;
}
function gfxSave(g) {
  keep('scrapLv', g.lv); keep('scrapUp', g.up); keep('scrapGfx', JSON.stringify(g));
  keep('scrapBoot', '0');
}
function gfxRecover() { gfxSave(gfxPreset(Math.min(2, LV + 1))); }
// Only an interrupted renderer startup warrants lowering quality. Older builds
// set '1' before the browser even supplied a graphics device.
if (kept('scrapBoot', '0') === 'render' && !QS.has('lv')) { gfxRecover(); LV = Math.min(2, LV + 1); }
const gfxActive = gfxLoad(LV);
let gfxPick = { ...gfxActive };
const gfxChanged = () => Object.keys(gfxActive).some(k => gfxActive[k] !== gfxPick[k]);
if (!QS.has('lv')) keep('scrapLv', LV);
const SH_N = [4096, 2048, 0][gfxActive.shadows];
const SH_SPAN = [150, 110, 0][gfxActive.shadows];
const AA_MODE = ['msaa', 'smaa', 'fxaa'][gfxActive.aa];
const MSAA = AA_MODE === 'msaa' ? 4 : 1;
const gfxRestart = ['aa','shadows','terrain','effects'];
const gfxReload = () => gfxRestart.some(k => gfxActive[k] !== gfxPick[k]);
const gfxBloom = g => [5, 4, 0][g.glow];
let BLOOM_LV = gfxBloom(gfxActive);
const TERR_N = [512, 320, 192][gfxActive.terrain];
const dynOff = ['up','lv','w','h'].some(k => QS.has(k)) || location.hash.includes('offscreen');
let dynScale = dynOff ? 0 : +kept('scrapDyn', 0);
if (!(dynScale >= .5 && dynScale <= 1)) dynScale = 0;
const gfxResolution = g => QS.has('up') ? Math.min(1, Math.max(.4, +QS.get('up') || 1)) : g.scale ? g.scale / 100 : dynScale || gfxScale(g) / 100;
const gfxFSR = g => (!!g.up || QS.has('up')) && gfxResolution(g) < 1 && QS.get('fsr') !== '0';
let UP = gfxResolution(gfxActive), FSR = gfxFSR(gfxActive);
// A frame rate that the player did not choose follows the preset.
const frameRates = [30, 60, 120, 0], gfxPhone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const gfxFps = lv => [0, 60, gfxPhone ? 30 : 60][lv];
const fpsSaved = kept('scrapFPS', '');
let fpsCap = fpsSaved !== '' && frameRates.includes(+fpsSaved) ? +fpsSaved : gfxFps(LV), nextFrame = 0;
function frameLimit(rate, own = true) {
  fpsCap = rate; nextFrame = 0; keep('scrapFPS', own ? rate : '');
}
function frameDue(t) {
  if (!fpsCap) return true;
  const interval = 1000 / fpsCap;
  if (t + .5 < nextFrame) return false;
  // Carry fractional refresh intervals, but do not catch up after a long stall.
  if (!nextFrame || t - nextFrame >= interval) nextFrame = t;
  nextFrame += interval;
  return true;
}
// Screen refresh time in ms, from the quickest half second of frame callbacks. Slow frames give a time that is too long.
let hzMs = 0, hzT = 0, hzN = 0, hzLast = 0;
function frameSeen(t) {
  const d = t - hzLast; hzLast = t;
  if (d > 100) { hzT = hzN = 0; return; }
  hzT += d;
  if (++hzN < 30) return;
  const ms = hzT / hzN; hzT = hzN = 0;
  if (ms > 3 && (!hzMs || ms < hzMs)) hzMs = ms;
}
// Automatic resolution: once a second, returns a new scale when the frame rate asks for one.
let dynT = 0, dynN = 0, dynBad = 0, dynOk = 0, dynWait = 4, dynTry = 0;
function dynFrame(ms) {
  if (dynOff || gfxActive.scale || ms > 250) { dynT = dynN = dynBad = 0; return 0; }
  dynT += ms; dynN++;
  if (dynT < 1000) return 0;
  const frame = dynT / dynN, goal = Math.max(fpsCap ? 1000 / fpsCap : 0, Math.min(hzMs || 1000 / 60, 1000 / 60)), was = gfxResolution(gfxActive);
  dynT = dynN = 0;
  let scale = was;
  if (frame > goal * 1.06) {
    dynOk = 0;
    if (++dynBad > 1) {
      dynBad = 0;
      // A raise that did not hold doubles the wait before the next one.
      if (dynTry) dynWait = Math.min(dynWait * 2, 60);
      scale = Math.min(was - .05, was * Math.sqrt(Math.max(.5, .92 * goal / frame)));
    }
  } else {
    dynBad = 0; if (dynTry) dynTry--;
    if (was < 1 && ++dynOk >= dynWait) { dynOk = 0; dynTry = 3; scale = was + .05; }
  }
  scale = Math.min(1, Math.max(.5, Math.round(scale * 20) / 20));
  if (scale === was) return 0;
  dynScale = scale; keep('scrapDyn', scale);
  return scale;
}
const ANISO = [8, 4, 1][LV];
// costly road effects per level
const FX_SMOKE = [2, 1, 0][gfxActive.effects];            // road smoke: 2 full with vents, 1 thin, 0 none
const FX_ASH = QS.has('ash') ? +QS.get('ash') : [238, 94, 0][gfxActive.effects]; // wind-borne particle count
const FX_RIBS = QS.has('ribs') ? +QS.get('ribs') : [2, 1, 0][gfxActive.effects]; // copper barriers: 2 full, 1 sparse ribs, 0 painted
const FX_CAPS = QS.has('caps') ? +QS.get('caps') : [2, 1, 0][gfxActive.effects]; // Fogmire bone ribs: 2 every 0.8 m, 1 every 1.6 m, 0 none
const FX_TEETH = QS.has('teeth') ? +QS.get('teeth') : [2, 1, 0][gfxActive.effects]; // NeoMojara stone caps: 2 about every 2.5 m, 1 every 4.5 m, 0 none
const FX_VENTS = [1, 1, 0][gfxActive.effects];            // smoke vents on/off
const FX_RIME = QS.has('rime') ? +QS.get('rime') : [2, 1, 0][gfxActive.effects]; // barrier ice: 0 painted, 1 crust with icicles, 2 finer with sheets
// race options
let optBots = QS.has('bots') ? +QS.get('bots') | 0 : Math.min(7, Math.max(0, +kept('scrapBots', 3) | 0)), optLaps = +kept('scrapLaps', 3), optCam = +kept('scrapCam', 1), optSound = kept('scrapSound', '1') === '1', optFoes = kept('scrapFoes', '1') === '1';
const CAM_DEFAULT = { topH: 100, topTilt: 0, back: 100, backH: 100, drone: 100, droneH: 100 }, CAM_LIMITS = { topH: [50, 200], topTilt: [-15, 45], back: [0, 250], backH: [50, 300], drone: [0, 250], droneH: [20, 300] }, camSet = { ...CAM_DEFAULT };
try { const saved = JSON.parse(kept('scrapCamSet', '{}')); for (const k in CAM_DEFAULT) if (Number.isFinite(saved[k])) camSet[k] = Math.min(CAM_LIMITS[k][1], Math.max(CAM_LIMITS[k][0], saved[k])); } catch {}
let optSeed = QS.has('seed') ? +QS.get('seed') : +kept('scrapSeed', 20261207);
let optDriver = (+kept('scrapDriver', 0) | 0), optPaint = Math.min(7, Math.max(0, +kept('scrapPaint', 0) | 0));
const optVol = { all: 0.8, music: 0.8, engine: 0.4, fx: 0.8, voice: 0.8 }; try { Object.assign(optVol, JSON.parse(kept('scrapVol', '{}'))); } catch {}
