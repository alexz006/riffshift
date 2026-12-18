// Race server as a service, settings from the environment (README.md)
import { createServer } from 'node:http';
import { createNet } from './net.mjs';
import { openBook } from './book.mjs';
import { meServe } from './me.mjs';
import { SIM_HASH } from './sim.mjs';

const E = process.env, started = Date.now();
let turn = { turns: 0, p50: 0, p99: 0, max: 0, late: 0 }, stopping = false; const asks = new Set(); // answers of /me under way
// GET /status: rooms, races and the length of a turn over the last five seconds
const origins = E.ORIGINS ? E.ORIGINS.split(',') : null, db = await openBook(E.DB || 'riders.db', (e) => { console.error('players\' book:', e.message); stop(); }); // book lost: end the races and restart
const server = createServer((req, res) => {
  if (req.url === '/me') {
    if (stopping) { res.writeHead(503, { 'Content-Type': 'application/json', Connection: 'close' }); res.end('{"err":"restart"}'); return; }
    const told = new Promise((ok) => res.once('close', ok)); asks.add(told); told.then(() => asks.delete(told)); me(req, res); return;
  }
  if (req.method !== 'GET' || req.url !== '/status') { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ sim: SIM_HASH, up: Math.round((Date.now() - started) / 1000), stopping, ...net.stats(), turn, rss: Math.round(process.memoryUsage().rss / 1e6) }));
});
const net = createNet({
  db, server, proxy: E.PROXY === '1', origins, races: +E.RACES || undefined,
  rtc: E.RTC === '1' ? { ip: E.RTC_IP || undefined, ...(E.RTC_PORT ? { portRangeBegin: +E.RTC_PORT, portRangeEnd: +E.RTC_PORT, enableIceUdpMux: true } : {}) } : null
});
const me = meServe(db, net, origins);
setInterval(() => { turn = net.load(); }, 5000).unref();
// daily: copy the players' book, remove empty profiles
const daily = async () => { try { await db.copy(); await db.sweep(); } catch (e) { console.error('daily copy:', e.message); } };
daily(); setInterval(daily, 86400000).unref();
const port = await net.listen(+E.PORT || 8790, E.HOST || '127.0.0.1');
console.log(`race server on ${E.HOST || '127.0.0.1'}:${port}, sim ${SIM_HASH}`);
// On stop: end the races, then write pending profile changes and earned points.
async function stop() {
  if (stopping) return; stopping = true; console.log('stopping'); setTimeout(() => process.exit(1), 10000).unref();
  await Promise.race([Promise.all([net.stop(), ...asks]), new Promise((ok) => setTimeout(ok, 5000))]);
  try { await db.close(); } catch {} process.exit(0);
}
process.on('SIGTERM', stop); process.on('SIGINT', stop);
