// POST /me: open a profile, take or make its code. Device key in an HttpOnly cookie.
import { createHash } from 'node:crypto';
import { CODE_LEN } from './db.mjs';
import { TABLE, tableOf } from './table.mjs';

export const COOKIE = '__Host-rider', BODY = 1024, BODY_MS = 5000;
const CLAIM = new RegExp(`^[A-HJ-NP-Z2-9]{${CODE_LEN}}$`);
export function keyOf(req) {
  for (const part of String(req.headers.cookie || '').split(';')) { const i = part.indexOf('='); if (i > 0 && part.slice(0, i).trim() === COOKIE) return part.slice(i + 1).trim(); }
  return '';
}
// public tag of a device, made from its key
const tagOf = (key) => createHash('sha256').update('tag' + key).digest('hex').slice(0, 16);
const read = (req) => new Promise((ok, no) => {
  let text = ''; const timer = setTimeout(() => no(new Error('slow')), BODY_MS); req.setEncoding('utf8');
  req.on('data', (d) => { text += d; if (text.length > BODY) no(new Error('long')); });
  req.on('end', () => { clearTimeout(timer); ok(text); }); req.on('error', no); req.on('close', () => { clearTimeout(timer); no(new Error('closed')); });
});

// db: the players' book, net: the race service, origins: allowed Origin values (null: any)
export function meServe(db, net, origins) {
  return async (req, res) => {
    const say = (status, body, key) => {
      if (res.destroyed) return;
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...(key ? { 'Set-Cookie': `${COOKIE}=${key}; Path=/; Max-Age=34560000; Secure; HttpOnly; SameSite=Strict` } : {}), ...(status === 413 ? { Connection: 'close' } : {}) });
      res.end(JSON.stringify(body));
    };
    const page = (me, key, more) => ({ earned: me.earned, coded: !!me.coded, nick: me.nick, tag: tagOf(key), ...more });
    if (req.method !== 'POST') return say(405, { err: 'method' });
    if ((origins && !origins.includes(req.headers.origin)) || req.headers['x-rider'] !== '1' || !/^application\/json\b/.test(req.headers['content-type'] || '')) return say(403, { err: 'origin' });
    let m; try { m = JSON.parse(await read(req)); } catch { return say(413, { err: 'body' }); }
    if (!m || typeof m !== 'object' || !['open', 'new', 'claim', 'code', 'top'].includes(m.op)) return say(400, { err: 'op' });
    let me = null, hold = false;
    try {
      const key = keyOf(req); if (m.op === 'top') return say(200, tableOf(await db.top(key, TABLE))); // makes no profile
      me = await db.enter(key);
      if (m.op === 'open' || m.op === 'new') {
        if (me) return say(200, page(me, key), key);
        if (key && m.op === 'open') return say(401, { err: 'out' }); // signed out: return no profile
        const made = await db.create(); return say(200, page(made.me, made.key), made.key);
      }
      if (m.op === 'code' && !me) return say(401, { err: 'out' });
      if (me && (m.tag !== tagOf(key) || (m.op === 'code' && me.coded && m.coded !== true))) return say(409, page(me, key, { err: 'moved' })); // the page shows an older state
      if (me && net.busy(me.device)) return say(409, { err: 'busy' });
      if (me) net.hold(me.device, hold = true);
      if (m.op === 'code') { const r = await db.code(me); if (!r) return say(401, { err: 'out' }); net.signOut(r.gone); return say(200, page(me, key, { coded: true, code: r.code })); }
      const code = typeof m.code === 'string' ? m.code.toUpperCase().replace(/[\s-]/g, '') : '', r = CLAIM.test(code) ? await db.claim(code, me, m.lose) : null;
      if (!r) return say(404, { err: 'code' });
      if (r.ask) return say(409, page(r.me, key, { err: 'lose' })); // points would be lost: ask the player
      net.signOut(r.gone); say(200, page(r.me, r.key || key), r.key);
    } catch (e) { console.error('profile:', e.message); say(503, { err: 'base' }); }
    finally { if (hold) net.hold(me.device, false); }
  };
}
