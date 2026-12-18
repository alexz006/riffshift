// Local stand: the repo's files and the race server on one port. node stand.mjs [port] [rtt ms] [jitter ms]
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createNet } from './net.mjs';
import { openDb } from './db.mjs';
import { meServe } from './me.mjs';

const root = path.normalize(path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const TYPES = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
export async function startStand(port = 0, rtt = 0, jitter = 0, opts = {}) {
  const db = opts.db || await openDb(':memory:');
  const server = http.createServer(async (q, s) => {
    if (q.url === '/me') return me(q, s);
    const f = path.normalize(path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname.replace(/^\/$/, '/index.html'))));
    if (!f.startsWith(root + path.sep) || !TYPES[path.extname(f)] || f.includes('node_modules')) { s.writeHead(404).end(); return; }
    let body; try { body = await readFile(f); } catch { s.writeHead(404).end(); return; }
    s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)], 'Cache-Control': 'no-store' }).end(body);
  });
  const origins = [], net = createNet({ db, server, origins, rtc: true, addr: false, lag: rtt || jitter ? { up: rtt / 2, down: rtt / 2, jitter } : null, ...opts }), me = meServe(db, net, origins);
  const at = await net.listen(port); origins.push(`http://127.0.0.1:${at}`, `http://localhost:${at}`);
  return { net, db, port: at, url: `http://127.0.0.1:${at}` };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = await startStand(+process.argv[2] || 18990, +process.argv[3] || 0, +process.argv[4] || 0);
  console.log(`stand: ${s.url}/index.html, race server on the same port`);
}
