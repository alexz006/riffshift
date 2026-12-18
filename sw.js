// Service worker: the page from the network, its versioned files (?v=hash) from the cache. The last whole copy opens offline.
const CACHE = 'riffshift', ROOT = new URL('./', self.registration.scope).href;
addEventListener('install', () => self.skipWaiting());
addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// Keep a file only if its bytes match the hash in its address.
async function store(cache, url, res) {
  const want = new URL(url).searchParams.get('v'), body = await res.clone().arrayBuffer();
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', body))].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (!hash.startsWith(want)) return false;
  await cache.put(url, res);
  return true;
}
// Part of a kept file, as audio players ask for it.
async function part(res, range) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(range || ''); if (!m || (!m[1] && !m[2])) return res;
  const b = await res.blob(), from = m[1] ? +m[1] : Math.max(0, b.size - m[2]), to = m[1] && m[2] ? Math.min(+m[2], b.size - 1) : b.size - 1;
  if (from > to) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + b.size } });
  return new Response(b.slice(from, to + 1), { status: 206, headers: { 'Content-Type': res.headers.get('Content-Type') || '', 'Content-Length': to - from + 1, 'Content-Range': `bytes ${from}-${to}/${b.size}`, 'Accept-Ranges': 'bytes' } });
}
const box = () => caches.open(CACHE).catch(() => null);
async function file(e) {
  const r = e.request, cache = await box(), kept = cache && await cache.match(r.url).catch(() => null), range = r.headers.get('Range');
  if (kept) return part(kept, range);
  const newer = () => self.clients.get(e.clientId).then((c) => c && c.postMessage({ newer: true }));
  // a player asks for a file from its start: stream it as it comes and keep the whole of it
  if (cache && range) {
    if (!/^bytes=0-$/.test(range)) return fetch(r);
    const whole = await fetch(r.url), size = +whole.headers.get('Content-Length');
    if (whole.status !== 200) return whole;
    e.waitUntil(store(cache, r.url, whole.clone()).then((same) => same || newer()).catch(() => 0));
    if (!size || whole.headers.get('Content-Encoding')) return whole;
    return new Response(whole.body, { status: 206, headers: { 'Content-Type': whole.headers.get('Content-Type') || '', 'Content-Length': size, 'Content-Range': `bytes 0-${size - 1}/${size}`, 'Accept-Ranges': 'bytes' } });
  }
  const res = await fetch(r);
  // other bytes than the address promises: the site has a newer build
  if (cache && res.status === 200 && !range) { const copy = res.clone(); e.waitUntil(store(cache, r.url, copy).then((same) => same || newer()).catch(() => 0)); }
  return res;
}
async function page(r) {
  const cache = await box(), kept = cache && await cache.match(ROOT).catch(() => null), net = fetch(r);
  if (!kept) return net;
  const wait = new URL(r.url).searchParams.has('fresh') ? 30000 : 6000;
  const res = await Promise.race([net.catch(() => null), new Promise((ok) => setTimeout(ok, wait, null))]);
  return res && res.status < 500 ? res : kept;
}
addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  if (r.mode === 'navigate') { if ([ROOT, ROOT + 'index.html'].includes(u.origin + u.pathname)) e.respondWith(page(r)); }
  else if (u.searchParams.has('v') && u.pathname !== new URL(ROOT).pathname) e.respondWith(file(e));
});

// build: the page's own mark; core: files it cannot do without; known: every file of this build.
async function keep({ build, core, known }) {
  const cache = await caches.open(CACHE), has = new Set((await cache.keys()).map((r) => r.url));
  const load = async (url) => {
    if (has.has(url)) return;
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok || !await store(cache, url, res)) throw new Error('not this build: ' + url);
    has.add(url);
  };
  const res = await fetch(ROOT, { cache: 'no-cache' });
  if (!res.ok) return {};
  if (!(await res.clone().text()).includes('name=build content=' + build)) return { newer: true };
  const live = new Set([ROOT, ...known]), heavy = new RegExp('^' + ROOT + '(sky|mp3)/');
  const clean = async (re) => { for (const url of has) if (!live.has(url) && re.test(url)) { await cache.delete(url); has.delete(url); } };
  const full = (e) => e.name === 'QuotaExceededError', base = async () => { for (const url of core) await load(url); };
  // no room: drop the old music and landscapes, keep the old page until the new one has all its core files
  await base().catch(async (e) => { if (!full(e)) throw e; await clean(heavy); await base(); });
  await cache.put(ROOT, res.clone()); await clean(/./);
  return { kept: true };
}
let job = Promise.resolve();
addEventListener('message', (e) => { if (e.data && e.data.build) e.waitUntil(job = job.then(() => keep(e.data)).catch(() => ({})).then((m) => e.source && e.source.postMessage({ ask: e.data.ask, kept: false, ...m }))); });
