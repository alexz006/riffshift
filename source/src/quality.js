// Player options (localStorage) and detail-level constants
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const kept = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } };
const QS = new URLSearchParams(location.search);
// detail level: 0 High, 1 Medium, 2 Low
let LV = Math.min(2, Math.max(0, QS.has('lv') ? +QS.get('lv') : +kept('scrapLv', 2)));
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
// failed start: drop a level
if (kept('scrapBoot', '0') === '1' && LV < 2 && !QS.has('lv')) { LV++; keep('scrapLv', LV); }
keep('scrapBoot', '1');
keep('scrapLv', LV);
const SH_N = [4096, 2048, 0][LV];          // shadow map size, 0 off
const SH_SPAN = [150, 110, 0][LV];         // metres it covers
const AA_MODE = ['msaa', 'smaa', 'fxaa'][LV];
const MSAA = AA_MODE === 'msaa' ? 4 : 1;
const BLOOM_LV = [5, 4, 0][LV];            // glow levels, 0 off
const TERR_N = [512, 320, 192][LV];        // ground grid cells per side
const UP_AUTO = kept('scrapUp', '0') === '1';
const UP = QS.has('up') ? Math.min(1, Math.max(.4, +QS.get('up') || 1)) : (UP_AUTO ? [1, .8, .7] : [1, .95, .90])[LV]; // scene scale per axis
const FSR = (UP_AUTO || QS.has('up')) && UP < 1 && QS.get('fsr') !== '0';
const FPS_CAP = [0, 0, 0][LV];
const ANISO = [8, 4, 1][LV];
// costly road effects per level
const FX_SMOKE = [2, 1, 0][LV];            // road smoke: 2 full with vents, 1 thin, 0 none
const FX_ASH = QS.has('ash') ? +QS.get('ash') : [238, 94, 0][LV]; // wind-borne particle count
const FX_RIBS = QS.has('ribs') ? +QS.get('ribs') : [2, 1, 0][LV]; // copper barriers: 2 full, 1 sparse ribs, 0 painted
const FX_CAPS = QS.has('caps') ? +QS.get('caps') : [2, 1, 0][LV]; // Fogmire bone ribs: 2 every 0.8 m, 1 every 1.6 m, 0 none
const FX_TEETH = QS.has('teeth') ? +QS.get('teeth') : [2, 1, 0][LV]; // NeoMojara stone caps: 2 about every 2.5 m, 1 every 4.5 m, 0 none
const FX_VENTS = [1, 1, 0][LV];            // smoke vents on/off
const FX_RIME = QS.has('rime') ? +QS.get('rime') : [2, 1, 0][LV]; // barrier ice: 0 painted, 1 crust with icicles, 2 finer with sheets
// race options
let optBots = QS.has('bots') ? +QS.get('bots') | 0 : Math.min(7, Math.max(0, +kept('scrapBots', 3) | 0)), optLaps = +kept('scrapLaps', 3), optCam = +kept('scrapCam', 1), optSound = kept('scrapSound', '1') === '1';
let optSeed = QS.has('seed') ? +QS.get('seed') : +kept('scrapSeed', 20261207);
let optDriver = (+kept('scrapDriver', 0) | 0), optPaint = Math.min(7, Math.max(0, +kept('scrapPaint', 0) | 0));
const optVol = { all: 0.8, music: 0.8, engine: 0.4, fx: 0.8, voice: 0.8 }; try { Object.assign(optVol, JSON.parse(kept('scrapVol', '{}'))); } catch {}
