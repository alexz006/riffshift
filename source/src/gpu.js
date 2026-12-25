// GPU device: loading bar, ?debug, device loss, pipeline helpers, matrices
const $ = (id) => document.getElementById(id);
const canvas = $('c'), body = document.body;
// loading bar: animate to `to` over `ms`, with the current compile step below
let loaded = 0, dead, loadNote = '', pipeOk = 0; const pipePend = new Set();
const loadShow = () => {
  const e = $('sd'); if (!body.classList.contains('l')) { clearInterval(loadIv); return; } if (!e || dead) return;
  const p = [...pipePend], what = p.length ? 'compiling ' + p.slice(0, 4).join(', ') + (p.length > 4 ? ' and ' + (p.length - 4) + ' more' : '') : loadNote;
  e.textContent = [what, pipeOk ? pipeOk + ' shaders ready' : ''].filter(Boolean).join('  ·  ');
};
const loadIv = setInterval(loadShow, 500);
const say = (m, to, ms, note = '') => {
  loadNote = note; loadShow();
  if (!dead) $('s').textContent = m;
  const a = $('b').animate({ transform: [`scaleX(${loaded})`, `scaleX(${to})`] }, { duration: ms, fill: 'forwards', easing: 'cubic-bezier(.3,.5,.5,1)' });
  loaded = to;
  // wait until the animation starts (timer for hidden tabs)
  return new Promise((r) => { a.ready.then(() => setTimeout(r)); setTimeout(r, document.hidden ? 0 : 1e3); });
};
const fail = (m) => { throw new Error(m, { cause: 1 }); }; // cause: show message as is
function gpuUnavailable(message, hint) {
  clearInterval(loadIv);
  $('w').textContent = hint;
  $('w').hidden = $('gpuRetry').hidden = false;
  $('gpuRetry').onclick = () => location.reload();
  fail(message);
}
async function openGPU() {
  if (!navigator.gpu) gpuUnavailable('WebGPU is unavailable.', isSecureContext
    ? 'Use a browser with WebGPU and enable graphics acceleration. Restart the browser and try again.'
    : 'Open the game over HTTPS or on localhost.');
  // A restarting browser GPU process can briefly return no adapter. Keep the
  // fast path, then let the browser choose any available adapter on retry.
  let timers = true;
  for (const delay of [0, 350, 1200]) {
    if (delay) {
      $('s').textContent = 'Retrying WebGPU…';
      await new Promise(resolve => setTimeout(resolve, delay));
    }
    try {
      const adapter = delay ? await navigator.gpu.requestAdapter() : await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) continue;
      const requiredFeatures = timers && adapter.features.has('timestamp-query') ? ['timestamp-query'] : [];
      const device = await adapter.requestDevice({ label: 'RIFFSHIFT', requiredFeatures });
      return { adapter, device };
    } catch (error) {
      // Reacquire the adapter and omit optional profiling features.
      timers = false;
      console.warn('WebGPU initialization failed', error);
    }
  }
  gpuUnavailable('Could not start WebGPU.', 'Enable graphics acceleration in your browser settings, then fully restart the browser. You can also try another browser.');
}
const { adapter, device } = await openGPU();
const hasTS = device.features.has('timestamp-query');
keep('scrapBoot', 'render');
// ?debug: show GPU info and first errors on the page
const DBG = /[?&#]debug/.test(location.href), dbgLog = [];
const dbg = (m) => {
  if (!DBG || dbgLog.length > 9) return;
  dbgLog.push(('' + m).slice(0, 1500));
  let d = $('dbg'); if (!d) { d = document.createElement('pre'); d.id = 'dbg'; d.style.cssText = 'position:fixed;left:0;top:0;right:0;max-height:70%;overflow:hidden;margin:0;padding:6px;z-index:99;font:10px/1.3 monospace;color:#fff;background:#0008;pointer-events:none;white-space:pre-wrap;word-break:break-all'; body.appendChild(d); }
  d.textContent = dbgLog.join('\n\n');
};
if (DBG) {
  const i = adapter.info || {};
  dbg('WebGPU debug · ' + [i.vendor, i.architecture, i.device, i.description].filter(Boolean).join(' / ') + '\n' + navigator.userAgent + '\ncanvas: ' + navigator.gpu.getPreferredCanvasFormat() + ', dpr ' + devicePixelRatio + ', ' + innerWidth + 'x' + innerHeight);
  addEventListener('error', (e) => dbg('JS: ' + e.message + ' @' + e.lineno + ':' + e.colno));
  addEventListener('unhandledrejection', (e) => dbg('Promise: ' + (e.reason && e.reason.message || e.reason)));
}
const gpuErrors = []; self.__gpuE = gpuErrors; // last shader compile message
device.addEventListener('uncapturederror', (e) => { if (gpuErrors.length < 20) gpuErrors.push(e.error.message); console.error('GPU: ' + e.error.message); dbg('GPU: ' + e.error.message); });
// log shader compile errors with line and text
{
  const mk = device.createShaderModule.bind(device);
  device.createShaderModule = (d) => {
    const m = mk(d);
    m.getCompilationInfo().then((ci) => { for (const g of ci.messages) if (g.type === 'error') { const s = 'WGSL' + (d.label ? ' (' + d.label + ')' : '') + ': ' + g.message + ' @' + g.lineNum + ': ' + d.code.split('\n')[g.lineNum - 1]; if (gpuErrors.length < 20) gpuErrors.push(s); console.error(s); dbg(s); } });
    return m;
  };
}
// device lost: reload a level lower, or report on Low
device.lost.then((l) => {
  if (l.reason === 'destroyed') return; // page closing
  const low = gfxPreset(2);
  if (!QS.has('lv') && Object.keys(low).some(k => gfxActive[k] !== low[k])) { gfxRecover(); location.reload(); return; }
  dead = body.className = 'l e'; $('s').textContent = 'The graphics device was lost. Reload the page to try again.';
});
const ctx = canvas.getContext('webgpu'), FMT = navigator.gpu.getPreferredCanvasFormat();
ctx.configure({ device, format: FMT, alphaMode: 'opaque' });
// #offscreen: draw into a texture, read back by dev.js
const OFF = location.hash.includes('offscreen'); let tOff = null;
const Q = device.queue, HDR = 'rgba16float', DEPTH = 'depth32float';
const TU = GPUTextureUsage, BU = GPUBufferUsage, SS = GPUShaderStage;

const mod = (code, label) => device.createShaderModule({ code, label });
const ubuf = (size, label) => device.createBuffer({ size, usage: BU.UNIFORM | BU.COPY_DST, label });
const vbuf = (data, usage = BU.VERTEX) => { const b = device.createBuffer({ size: (data.byteLength + 3) & ~3, usage: usage | BU.COPY_DST }); Q.writeBuffer(b, 0, data); return b; };
const tex = (w, h, format, usage, o = {}) => device.createTexture({ size: [w, h, o.d || 1], format, usage, mipLevelCount: o.mips || 1, sampleCount: o.samples || 1 });
// Build all pipelines asynchronously, await them together
const pipeTime = (d, p) => { pipePend.add(d.label); loadShow(); return p.then((r) => { pipePend.delete(d.label); pipeOk++; loadShow(); return r; }); };
const RP = (d) => pipeTime(d, device.createRenderPipelineAsync(d));
const sLin = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
const sShadow = device.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' });

// ---- 4x4 column-major matrices, z up, depth 0..1
const mat4Mul = (out, a, b) => {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    out[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3; out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3; out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
};
const mat4Persp = (out, fovy, asp, near, far) => { const f = 1 / tan(fovy / 2); out.fill(0); out[0] = f / asp; out[5] = f; out[10] = far / (near - far); out[11] = -1; out[14] = near * far / (near - far); return out; };
const mat4Ortho = (out, hw, hh, near, far) => { out.fill(0); out[0] = 1 / hw; out[5] = 1 / hh; out[10] = 1 / (near - far); out[14] = near / (near - far); out[15] = 1; return out; };
// look-at from `e` to `t`, up z or `up`
const mat4Look = (out, ex, ey, ez, tx, ty, tz, ux = 0, uy = 0, uz = 1) => {
  let fx = tx - ex, fy = ty - ey, fz = tz - ez; const fl = hypot(fx, fy, fz); fx /= fl; fy /= fl; fz /= fl;
  let sx = fy * uz - fz * uy, sy = fz * ux - fx * uz, sz = fx * uy - fy * ux; const sl = hypot(sx, sy, sz); sx /= sl; sy /= sl; sz /= sl;
  const vx = sy * fz - sz * fy, vy = sz * fx - sx * fz, vz = sx * fy - sy * fx;
  out[0] = sx; out[1] = vx; out[2] = -fx; out[3] = 0; out[4] = sy; out[5] = vy; out[6] = -fy; out[7] = 0; out[8] = sz; out[9] = vz; out[10] = -fz; out[11] = 0;
  out[12] = -(sx * ex + sy * ey + sz * ez); out[13] = -(vx * ex + vy * ey + vz * ez); out[14] = fx * ex + fy * ey + fz * ez; out[15] = 1;
  return out;
};
const mat4Inv = (out, m) => {
  const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3], a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7], a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11], a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  const det = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det; out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det; out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det; out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det; out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det; out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det; out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det; out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det; out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det; out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det; out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det; out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return out;
};
// matrix from position and quaternion into `out` at `o`
const mat4Pose = (out, o, x, y, z, qx, qy, qz, qw) => {
  out[o] = 1 - 2 * (qy * qy + qz * qz); out[o + 1] = 2 * (qx * qy + qw * qz); out[o + 2] = 2 * (qx * qz - qw * qy); out[o + 3] = 0;
  out[o + 4] = 2 * (qx * qy - qw * qz); out[o + 5] = 1 - 2 * (qx * qx + qz * qz); out[o + 6] = 2 * (qy * qz + qw * qx); out[o + 7] = 0;
  out[o + 8] = 2 * (qx * qz + qw * qy); out[o + 9] = 2 * (qy * qz - qw * qx); out[o + 10] = 1 - 2 * (qx * qx + qy * qy); out[o + 11] = 0;
  out[o + 12] = x; out[o + 13] = y; out[o + 14] = z; out[o + 15] = 1;
};
