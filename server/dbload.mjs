// Players' book timing beside a game-like loop: node dbload.mjs <folder> [turns]
// Eight finishes a turn, with and without copies. Exit 1: loop stall over the catch-up limit, or a failed write.
import { openBook } from './book.mjs';
import { LIMITS } from './net.mjs';
import { SIM_HZ } from './sim.mjs';
import { rmSync, mkdtempSync } from 'node:fs';
import path from 'node:path';

const dir = mkdtempSync(path.join(process.argv[2] || '.', 'dbload-')), turns = +process.argv[3] || 2000, most = LIMITS.catchUp * 1000 / SIM_HZ; let slow = false;
const at = (l, p) => l.sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * p))].toFixed(2);
const db = await openBook(path.join(dir, 'riders.db')), ids = []; for (let i = 0; i < 2000; i++) ids.push((await db.create()).me.id);
const run = async (busy) => {
  const post = [], wait = [], gap = [], jobs = []; let copies = 0, on = true, sum = 0;
  const copying = busy ? (async () => { while (on) { await db.copy('load-' + copies); copies++; } })() : null;
  let last = performance.now();
  for (let i = 0; i < turns; i++) {
    const t0 = performance.now();
    for (let j = 0; j < 8; j++) jobs.push(db.add(ids[(i * 8 + j) * 7919 % ids.length], 1).then(() => { sum++; wait.push(performance.now() - t0); }));
    post.push(performance.now() - t0); await new Promise((r) => setTimeout(r, 4)); const t = performance.now(); gap.push(t - last); last = t;
  }
  await Promise.all(jobs); on = false; await copying;
  const bad = +at(post, 0.99) > 4 || +at(gap, 1) > most || sum !== turns * 8; slow ||= bad;
  console.log(`${busy ? 'with copies (' + copies + ')' : 'alone'}: turn p50 ${at(gap, 0.5)} p99 ${at(gap, 0.99)} max ${at(gap, 1)} ms of ${most.toFixed(0)}, 8 calls p99 ${at(post, 0.99)} ms, a write is told after p50 ${at(wait, 0.5)} p99 ${at(wait, 0.99)} max ${at(wait, 1)} ms: ${bad ? 'TOO SLOW' : 'fits'}`);
};
try { await run(false); await run(true); } finally { await db.close(); rmSync(dir, { recursive: true, force: true }); }
process.exit(slow ? 1 : 0);
