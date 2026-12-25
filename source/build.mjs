// Bundle src/*.js into ../index.html and the sim into ../server/sim.mjs
// npm run build | build:readable | build:dev (../dev.html with dev.js) | build:sim
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync, existsSync, unlinkSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// sim files, shared by page and Node
const SIM = ['sim/smath.js', 'sim/terrain.js', 'sim/shapes.js', 'sim/track.js', 'sim/basin.js', 'sim/car.js', 'sim/shop.js', 'sim/difficulty.js', 'sim/race.js', 'sim/pilot.js', 'sim/state.js', 'sim/events.js', 'sim/awards.js', 'sim/predict.js'];
const FILES = ['quality.js', ...SIM, 'gpu.js', 'wgsl.js', 'meshes.js', 'trails.js', 'scene.js', 'keys.js', 'input.js', 'net.js', 'audio.js', 'combat.js', 'soundbank.js', 'commentator.js', 'icons.js', 'hud.js', 'install.js', 'touch.js', 'campaign.js', 'voyage.js', 'flight.js', 'replay.js', 'trailer.js', 'ending.js', 'rider.js', 'netmenu.js', 'menunav.js', 'main.js']; // concatenation order matters
const EARLY = ['fit.js']; // early script: menu size
const dev = process.argv.includes('--dev'), readable = dev || process.argv.includes('--readable'), simOnly = process.argv.includes('--sim');
const out = dev ? 'dev.html' : 'index.html';
if (dev) FILES.push('dev.js');
const simHash = (text) => "const SIM_HASH = '" + createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex').slice(0, 16) + "';";
const read = (list) => list.map((f) => readFileSync(path.join(here, 'src', f), 'utf8')).join('\n');

// sim module exporting every top-level name
{
  // the hash names the simulation text, whatever the line ends
  const text = read(SIM), src = text + '\n' + simHash(text), names = new Set();
  for (const m of src.matchAll(/^(?:const|let|function)\s+(\{[^}]*\}|[A-Za-z_$][\w$]*(?:\s*=[^,;\n]*?,\s*[A-Za-z_$][\w$]*(?=\s*=))*)/gm)) {
    if (m[1][0] === '{') for (const k of m[1].slice(1, -1).split(',')) names.add(k.trim());
    else names.add(m[1].split(/[\s=]/)[0]);
  }
  // several names per statement
  for (const m of src.matchAll(/^const\s+([^\n]*);?$/gm)) for (const k of m[1].matchAll(/(?:^|,\s*)([A-Z][A-Z0-9_]*)\s*=/g)) names.add(k[1]);
  mkdirSync(path.join(here, '..', 'server'), { recursive: true });
  writeFileSync(path.join(here, '..', 'server', 'sim.mjs'), '// built by source/build.mjs from source/src/sim: do not edit\n' + src + '\nexport { ' + [...names].filter(Boolean).join(', ') + ' };\n');
  if (simOnly) { console.log('server/sim.mjs: ' + names.size + ' names'); process.exit(0); }
}

const { transformSync } = await import('esbuild');
// Embed the voice MP3s as base64 in a classic script.
const clips = {};
for (const folder of ['names', 'lines']) {
  const dir = path.join(here, '..', folder);
  if (!existsSync(dir)) continue;
  for (const file of readdirSync(dir).sort()) {
    if (/^\w+\.mp3$/.test(file)) clips[folder + '/' + file.slice(0, -4)] = readFileSync(path.join(dir, file), 'base64');
  }
}
writeFileSync(path.join(here, '..', 'voice.js'), 'self.SCRAP_VOICE=' + JSON.stringify(clips) + ';\n');
// Package the Standard effects and stereo reflections for the game.
const sfx = path.join(here, 'assets', 'sfx');
const levels = JSON.parse(readFileSync(path.join(sfx, 'levels.json'), 'utf8'));
const dir = path.join(sfx, 'standard');
const room = JSON.parse(readFileSync(path.join(dir, 'room.json'), 'utf8'));
if (!(room.level > 0)) throw new Error('Missing reflection level');
const bank = {};
for (const [cue, level] of Object.entries(levels)) {
  if (!Number.isFinite(level) || level <= 0) throw new Error('Invalid level for ' + cue);
  const send = room.sends[cue]; // Zero keeps dry effects out of the reflection bus.
  if (!Number.isFinite(send) || send < 0) throw new Error('Invalid reflection level for ' + cue);
  bank[cue] = [level, readFileSync(path.join(dir, cue + '.mp3'), 'base64'), send];
}
bank.room = [room.level, readFileSync(path.join(dir, 'room.wav'), 'base64')];
const bankFile = 'sfx/standard.js', bankPrefix = 'document.currentScript.bank=';
mkdirSync(path.join(here, '..', 'sfx'), { recursive: true });
writeFileSync(path.join(here, '..', bankFile), bankPrefix + JSON.stringify(bank) + ';\n');
// An incremental build must not publish banks left over from older builds.
for (const name of ['arcade', 'plasma', 'titan']) {
  const file = path.join(here, '..', 'sfx', name + '.js');
  if (existsSync(file) && readFileSync(file, 'utf8').startsWith(bankPrefix)) unlinkSync(file);
}
// write each sky panorama as a data-URL script
for (const f of readdirSync(path.join(here, 'assets')).filter((n) => /^sky_\w+\.webp$/.test(n)).map((n) => n.slice(0, -5))) mkdirSync(path.join(here, '..', 'sky'), { recursive: true }), writeFileSync(path.join(here, '..', 'sky', f + '.js'), `(self.SKY=self.SKY||{}).${f}='data:image/webp;base64,${readFileSync(path.join(here, 'assets', f + '.webp')).toString('base64')}';`);
copyFileSync(path.join(here, 'assets', 'faces.webp'), path.join(here, '..', 'faces.webp')); for (const f of ['teko.woff2', 'rubik.woff2']) copyFileSync(path.join(here, 'assets', f), path.join(here, '..', f)); // copy faces and fonts
// Files the page loads, each with a hash of its bytes: the address changes with the content.
const VER = {}, up = (f) => path.join(here, '..', f), listed = (dir, re) => (existsSync(up(dir)) ? readdirSync(up(dir)).filter((f) => re.test(f)).sort().map((f) => dir + '/' + f) : []);
const skies = readdirSync(path.join(here, 'assets')).filter((n) => /^sky_\w+\.webp$/.test(n)).sort().map((n) => 'sky/' + n.slice(0, -5) + '.js'), songs = listed('mp3', /\.(mp3|ogg|m4a)$/i);
for (const f of ['faces.webp', 'loading.webp', 'teko.woff2', 'rubik.woff2', 'smaa.js', 'upscale.js', 'voice.js', bankFile, ...listed('lines', /^\w+\.mp3$/), ...listed('names', /^\w+\.mp3$/), ...skies, ...songs]) {
  const bytes = readFileSync(up(f)); VER[f] = createHash('sha256').update(bytes).digest('hex').slice(0, 10);
}
let js = simHash(read(SIM)) + '\n' + read(FILES), early = read(EARLY);
js = `const VER = ${JSON.stringify(VER)};\nconst ver = (f) => VER[f] ? encodeURI(f) + '?v=' + VER[f] : f;\nconst MUSIC = ${JSON.stringify(songs)}.map(ver);\n` + js;
const tpl = readFileSync(path.join(here, 'template.html'), 'utf8').replace(/url\(([\w.]+)\)/g, (all, f) => VER[f] ? `url(${f}?v=${VER[f]})` : all);
// wrap in one async function, show startup errors
const wrap = (body) => `(async()=>{${body}\n})().catch(e=>{console.error(e);document.body.className='l e';const s=document.getElementById('s');s.textContent=(e.cause?'':'Failed to start: ')+e.message;setTimeout(()=>{const w=(self.__gpuE||[]).find(x=>x.startsWith('WGSL'));if(w)s.textContent+=' — '+w.slice(0,400)},800)});`;

let html;
if (readable) {
  html = tpl.replace('/*EARLY*/', () => early).replace('/*SCRIPT*/', () => wrap(js));
} else {
  // minify WGSL in tagged template literals
  const minWgsl = (s) => s.replace(/\/\*[^]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ').replace(/\s+/g, ' ').replace(/ ?([{}()[\],;:=<>*&|^!%@.]) ?/g, '$1').trim();
  const minTpl = (body) => { const parts = []; const m = body.replace(/\$\{[^}]*\}/g, (x) => `__P${parts.push(x) - 1}__`); return minWgsl(m).replace(/__P(\d+)__/g, (_, i) => parts[+i]); };
  const min = (s) => transformSync(s, { minify: true, target: 'es2022', legalComments: 'none' }).code.trim();
  js = js.replace(/\/\*wgsl\*\/`([^`]*)`/g, (_, w) => '`' + minTpl(w) + '`');
  const code = min(wrap(js));
  const css = (_, s) => '<style>' + transformSync(s, { loader: 'css', minify: true }).code.trim();
  html = tpl.replace(/<style>([^]*?)(?=<\/style>)/, css).replace(/>\s+</g, '><').replace(/<script>\s+/g, '<script>').replace(/\s+<\/script>/g, '</script>').replace('/*EARLY*/', () => min(early)).replace('/*SCRIPT*/', () => code);
}
// the build's mark: changes with the page or any of its files
html = html.replace('/*BUILD*/', dev ? 'dev' : createHash('sha256').update(html).digest('hex').slice(0, 12));
writeFileSync(path.join(here, '..', out), html);
const gz = gzipSync(Buffer.from(html), { level: 9 }).length;
console.log(`${out}: ${(html.length / 1024).toFixed(1)} kB${readable ? ' (readable)' : ''}, ${(gz / 1024).toFixed(1)} kB gzipped`);
