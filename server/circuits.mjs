// Custom circuits are CPU-heavy. Keep the simulation and socket loop responsive.
import { Worker, parentPort, workerData } from 'node:worker_threads';
import { trackMake } from './sim.mjs';

if (workerData === 'circuit-builder') {
  parentPort.on('message', ({key, seed, planet, len, wid}) => {
    try { parentPort.postMessage({key, track:trackMake(seed, planet, 1, {len, wid})}); }
    catch (error) { parentPort.postMessage({key, error:error.message}); }
  });
}

export function circuitCache(maxPending, timeout) {
  const cache = new Map(), pending = new Map();
  let worker, active, timer;
  function finish(error, track) {
    clearTimeout(timer);
    const { key, resolve, reject } = active;
    pending.delete(key);
    active = null;
    if (error) reject(error);
    else {
      if (cache.size >= 32) cache.delete(cache.keys().next().value);
      cache.set(key, track);
      resolve(track);
    }
    run();
  }
  function failed(error) {
    worker?.terminate();
    worker = null;
    if (active) finish(error);
  }
  function launch() {
    const w = new Worker(new URL(import.meta.url), { workerData: 'circuit-builder' });
    w.on('message', ({key, track, error}) => {
      if (worker === w && active?.key === key) finish(error && new Error(error), track);
    });
    w.on('error', error => { if (worker === w) failed(error); });
    w.on('exit', () => { if (worker === w) failed(new Error('Circuit worker stopped')); });
    return w;
  }
  function run() {
    if (active || !pending.size) return;
    active = pending.values().next().value;
    try {
      worker ??= launch();
      worker.postMessage(active.request);
      timer = setTimeout(() => failed(new Error('Circuit generation timed out')), timeout);
    } catch (error) { failed(error); }
  }
  async function get({planet, seed}, {len, wid}) {
    const key = [planet, seed, len, wid].join(':');
    if (cache.has(key)) {
      const track = cache.get(key);
      cache.delete(key);
      cache.set(key, track);
      return track;
    }
    if (pending.has(key)) return pending.get(key).promise;
    if (pending.size >= maxPending) throw new Error('Circuit queue full');
    const job = Promise.withResolvers();
    pending.set(key, { ...job, key, request: {key, planet, seed, len, wid} });
    run();
    return job.promise;
  }
  function close() {
    clearTimeout(timer);
    worker?.terminate();
    worker = active = null;
    for (const job of pending.values()) job.reject(new Error('Server closed'));
    pending.clear();
    cache.clear();
  }
  return { get, close, get size() { return cache.size; } };
}
