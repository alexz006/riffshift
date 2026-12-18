// Players' book in its own thread. Same functions as openDb, each returns a promise.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { openDb } from './db.mjs';

const OPS = ['enter', 'create', 'claim', 'code', 'add', 'nick', 'top', 'sweep', 'copy', 'close'];
// onLost: called once when the thread is gone
export function openBook(file, onLost = () => {}) {
  return new Promise((ok, no) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { book: file } }), calls = new Map(); let ids = 0, gone = null, closing = false, open = false;
    const ask = (op, args) => new Promise((yes, not) => { if (gone) return not(gone); calls.set(++ids, [yes, not]); w.postMessage({ id: ids, op, args }); });
    const lost = (e) => { if (gone) return; gone = e; for (const [, not] of calls.values()) not(e); calls.clear(); if (!open) no(e); else if (!closing) onLost(e); };
    w.on('message', (m) => {
      if (m.open) { open = true; return ok(Object.fromEntries(OPS.map((op) => [op, (...args) => { if (op === 'close') closing = true; return ask(op, args); }]))); }
      const c = calls.get(m.id); if (!c) return; calls.delete(m.id); m.err === undefined ? c[0](m.value) : c[1](new Error(m.err));
    });
    w.on('error', lost); w.on('exit', () => lost(new Error("the book's thread is gone")));
  });
}
if (!isMainThread && workerData && workerData.book) {
  const db = await openDb(workerData.book);
  // answers in call order, copies may end later
  parentPort.on('message', ({ id, op, args }) => {
    const say = (value) => { parentPort.postMessage({ id, value }); if (op === 'close') parentPort.close(); }, fail = (e) => parentPort.postMessage({ id, err: e.message });
    try { const r = db[op](...args); if (op === 'copy') r.then(say, fail); else say(r); } catch (e) { fail(e); }
  });
  parentPort.postMessage({ open: true });
}
