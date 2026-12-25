// Installing the game as an app, its offline copy and its updates.
const UA = navigator.userAgent, IOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), WIN = /Windows/.test(UA);
const APP = navigator.standalone === true || QS.has('app') || matchMedia('(display-mode: standalone)').matches;
const BUILD = document.querySelector('meta[name=build]').content;
let newBuild = false, buildAt = performance.now(), copyKept = true, copyAsk = 0;
if (QS.has('fresh')) history.replaceState(null, '', location.pathname + (QS.has('app') ? '?app' : ''));
const canInstall = () => !APP && location.protocol !== 'file:' && (WIN || IOS || !!self.installAsk);
const menuRedraw = () => { if (body.className === 'k' && campScr === 'main') campDraw(); };
self.onInstallAsk = (done) => { if (done) { if (mainSee === 'install') mainSee = 'credits'; } menuRedraw(); };
function installAsk() {
  const ask = self.installAsk; if (!ask) return;
  self.installAsk = null; ask.prompt().catch(() => { self.installAsk = ask; menuRedraw(); });
}
const STEP_IC = {
  dots: '<circle cx="5.5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="18.5" cy="12" r="1.9"/>',
  share: '<g class=ln><path d="M8.5 9.5H7a1.5 1.5 0 0 0-1.5 1.5v8A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5v-8A1.5 1.5 0 0 0 17 9.5h-1.5"/><path d="M12 14V3.5M8.5 7 12 3.5 15.5 7"/></g>',
  showMore: '<g class=ln><circle cx="12" cy="12" r="9.5"/><path d="m8 10.5 4 4 4-4"/></g>',
  add: '<g class=ln><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/></g>',
  tray: '<g class=ln><path d="M8 7.5H5.500a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2H16"/><path d="M12 3v10.500M8.500 10.500 12 14l3.500-3.500M8 16.500h8"/></g>',
  toggle: '<g class=ln><rect x="2.5" y="6.5" width="19" height="11" rx="5.5"/></g><circle cx="16" cy="12" r="3.6"/>',
};
function installPanel() {
  const step = (ic, t) => `<li><svg viewBox="0 0 24 24" aria-hidden="true">${STEP_IC[ic]}</svg><span>${t}</span></li>`;
  const safari = /Safari\//.test(UA) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|YaBrowser|GSA\/|DuckDuckGo|Brave/.test(UA);
  const fox = WIN && /Firefox\//.test(UA) && !self.installAsk;
  const row = (ic, t, d) => `<i>${icon(ic)}</i><span><b class=h>${t}</b><span class=d>${d}</span></span>`;
  return '<div class="p col inst"><div class=k>Install</div>' + (IOS ? '<ol>' +
    (safari ? step('dots', 'Tap the &bull;&bull;&bull; button') + step('share', 'Choose "Share"') : step('share', 'Tap "Share" in the address bar')) +
    step('showMore', 'Tap "Show More" or "More"') + step('add', 'Choose "Add to Home Screen"') + step('toggle', 'Leave "Open as Web App" on and tap "Add"') + '</ol>' :
    `<a class=opt href="https://wasd.fly/launcher/" target=_blank rel=noopener>${row('play', 'Play through the launcher', 'WASD Launcher keeps the game up to date')}</a>` +
    (fox ? '<ol>' + step('tray', 'Click the "Add tab to taskbar" icon in the address bar of Firefox') + '</ol><div class=d>Firefox installs the game from its address bar. A private window has no such icon.</div>' :
    `<button class=opt data-a=install:app${self.installAsk ? '' : ' disabled'}>${row('install', 'Install as an app', 'The game in its own window, from this browser. Also works offline')}</button>` +
    (self.installAsk ? '' : '<div class=d>This browser makes no offer to install the game as an app, or it is installed already. Chrome and Edge do.</div>'))) +
    `<div class=d>The game opens offline. Music and scenery are cached as you play.</div><div class=r>${cBtn('credits:back', 'Back')}</div></div>`;
}
function installAct(v) {
  if (v === 'app' || !(WIN || IOS)) installAsk(); else mainSee = 'install';
  campDraw();
}
function ceremonyWidth(){
  const width=max(screen.width,screen.height)*devicePixelRatio;
  return width<=1280?1280:width<=1920?1920:3840;
}
// Hand the worker the list of this build's files.
async function offlineKeep() {
  if (location.protocol === 'file:' || !isSecureContext || !navigator.serviceWorker || BUILD === 'dev') return;
  try {
    const ask = ++copyAsk; copyKept = false; await navigator.serviceWorker.register('sw.js'); const reg = await navigator.serviceWorker.ready;
    const url = (f) => new URL(ver(f), location.href).href, files = Object.keys(VER).filter((f) => f !== 'voice.js');
    const core = files.filter(f => !/^(sky|mp3)\//.test(f));
    reg.active.postMessage({ build: BUILD, core: core.map(url), more: [], known: files.map(url), ask });
  } catch (e) { console.warn('no offline copy: ' + e); }
}
const buildNew = () => { if (!newBuild) { newBuild = true; menuRedraw(); } };
if (isSecureContext && navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', ({ data }) => { if (data.newer) buildNew(); if (data.ask === copyAsk) copyKept = data.kept; });
addEventListener('online', () => { if (!copyKept) offlineKeep(); loadCombatKit(); });
// Look for a newer page, at most every ten minutes.
async function buildCheck() {
  if (BUILD === 'dev' || location.protocol === 'file:' || document.hidden || performance.now() - buildAt < 6e5) return;
  buildAt = performance.now(); if (!copyKept) offlineKeep();
  if (newBuild) return;
  try {
    const r = await fetch('./', { cache: 'no-cache' }), m = r.ok && /name=build content=(\w+)/.exec(await r.text());
    if (m && m[1] !== BUILD) buildNew();
  } catch {}
}
addEventListener('visibilitychange', buildCheck); setInterval(buildCheck, 60000);
