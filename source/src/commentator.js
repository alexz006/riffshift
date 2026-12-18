// Local race commentary, independent of the simulation RNG and wall clock.
const voiceNames = 'cyberfalcon blake jack ivan shredder viper katrina tarkin ragehorn rift kenny olrik grinder maddock slade gorbo frostbone'.split(' ');
// priority, chance, cooldown (seconds), variants. * prefixes the driver's name.
const voiceRules = {
  start: [3, 1, 0, 'start_1 start_2'], last: [4, 1, 0, 'last_lap'],
  lead: [2, 1, 20, '*lead_1'], gap: [1, 1, 30, '*dominate *gap'], drop: [1, .7, 20, '*drop'],
  wrong: [3, 1, 8, '*wrong'], lost: [3, 1, 15, '*lost'], critical: [2, 1, 15, '*critical'],
  mine: [2, .8, 12, '*mine'], ouch: [1, .3, 12, 'ouch'], spin: [1, .6, 12, 'spin'],
  pad: [1, 1, 15, '*pad'], pickup: [1, .3, 15, '*pickup'], jump: [1, .5, 15, '*jump wow'],
  fire: [1, .25, 20, '*fire']
};
const voicePlaces = ['win', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'];
for (const key of [...voicePlaces, 'last']) voiceRules['finish_' + key] = [5, 1, 0, '*' + key];
const voiceBank = new Map(), voiceLoading = new Set(), voiceLast = {};
let voiceBus, voiceRace, voiceDuck = 1;
let voicePack;
async function voiceBytes(key) {
  if (location.protocol !== 'file:') {
    const res = await fetch(ver(key + '.mp3'));
    return res.ok ? res.arrayBuffer() : null;
  }
  voicePack ??= new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = ver('voice.js');
    script.onload = () => resolve(self.SCRAP_VOICE);
    script.onerror = () => { console.warn('Missing voice.js'); resolve(null); };
    document.head.appendChild(script);
  });
  const data = (await voicePack)?.[key];
  return data ? Uint8Array.from(atob(data), c => c.charCodeAt(0)).buffer : null;
}
async function voiceLoad(key) {
  if (!AC || voiceBank.has(key) || voiceLoading.has(key)) return;
  voiceLoading.add(key);
  try {
    const bytes = await voiceBytes(key);
    if (!bytes) return;
    const buffer = await AC.decodeAudioData(bytes);
    // Trim encoder padding, keep a short margin for quiet consonants.
    const x = buffer.getChannelData(0), rate = buffer.sampleRate;
    let a = 0, b = x.length;
    while (a < b && abs(x[a]) < .004) a++;
    // Keep quiet final consonants in "sixth" and "seventh".
    while (b > a && abs(x[b - 1]) < .001) b--;
    if (b > a) {
      const offset = max(0, a / rate - .014);
      voiceBank.set(key, { buffer, offset, length: min(buffer.duration, b / rate + .025) - offset });
    }
  } catch { /* Missing or undecodable clip: leave this variant out. */ }
  finally { voiceLoading.delete(key); }
}

function voicePrepare(r) {
  if (!AC || !optSound || !optVol.all || !optVol.voice) return;
  if (!voiceBus) { voiceBus = AC.createGain(); voiceBus.connect(aMaster); }
  voiceBus.gain.value = optVol.voice;
  for (const rule of Object.values(voiceRules)) for (const key of rule[3].split(' ')) voiceLoad('lines/' + key.replace('*', ''));
  for (const d of r.desc) voiceLoad('names/' + voiceNames[d.driver]);
}

function voiceNew(r, me = 0) {
  voiceRace?.stop();
  voiceRace = null;
  if (!r) return;
  voicePrepare(r);
  const C = r.cars, o = me * CAR_N, cooldown = {}, events = new Map();
  let active, pending, ended = -Infinity, finished = false, started = false, pausedAt = null;
  let leader = -1, leadSince = -1, gapTicks = 0, gapSaid = false, lastTicks = 0, wrongTicks = 0;
  let low = false, air = 0, fired = -Infinity;
  const padTick = new Int32Array(r.n).fill(-2);
  r.onCue = (kind, i) => {
    if (finished || (i !== me && kind !== 'pad')) return;
    if (kind === 'pad') {
      const first = padTick[i] < r.tick - 1;
      padTick[i] = r.tick;
      if (!first || events.has(kind)) return;
    }
    if (kind === 'fire') {
      const idle = r.tick - fired;
      fired = r.tick;
      if (idle < 2 * SIM_HZ) return;
    }
    events.set(kind, i);
  };

  function stop(fade = 0) {
    if (!active) return;
    const t = AC.currentTime;
    active.gain.gain.setValueAtTime(1, t);
    active.gain.gain.linearRampToValueAtTime(0, t + fade);
    for (const node of active.nodes) node.stop(t + fade);
    active = null;
  }
  function schedule(parts, elapsed = 0, delay = 0) {
    const gain = AC.createGain(), nodes = [];
    gain.connect(voiceBus);
    let at = AC.currentTime + delay - elapsed;
    const begin = at;
    for (const part of parts) {
      const skip = max(0, AC.currentTime - at);
      if (part.buffer && skip < part.length) {
        const node = AC.createBufferSource();
        node.buffer = part.buffer;
        node.connect(gain);
        node.start(at + skip, part.offset + skip, part.length - skip);
        nodes.push(node);
      }
      at += part.length + (part.gap ?? .05);
    }
    active = { parts, nodes, gain, begin, end: at - (parts.at(-1).gap ?? .05) };
  }
  function pause(on) {
    if (on && active) {
      pausedAt = { parts: active.parts, elapsed: AC.currentTime - active.begin };
      stop();
    } else if (!on && pausedAt) {
      schedule(pausedAt.parts, pausedAt.elapsed);
      pausedAt = null;
    }
  }
  function play(q, delay = 0) {
    const id = r.desc[q.i].driver, name = voiceBank.get('names/' + voiceNames[id]);
    const choices = voiceRules[q.kind][3].split(' ').filter(k =>
      (k[0] !== '*' || q.i === me || name) && !(k === '*jump' && id === 6) && voiceBank.has('lines/' + k.replace('*', '')));
    if (!choices.length) return;
    if (choices.length > 1 && choices.includes(voiceLast[q.kind])) choices.splice(choices.indexOf(voiceLast[q.kind]), 1);
    const key = choices[Math.floor(Math.random() * choices.length)], line = voiceBank.get('lines/' + key.replace('*', ''));
    if (q.kind === 'start') {
      delay = (RACE_COUNT - r.tick) * SIM_DT - line.length;
      if (delay < 0) return;
      started = true;
    }
    schedule(q.i !== me && key[0] === '*' ? [name, line] : [line], 0, delay);
    voiceLast[q.kind] = key;
    cooldown[q.kind] = r.tick + voiceRules[q.kind][2] * SIM_HZ;
  }

  // Both result screens use the standings at the player's finish tick.
  const reveals = [];
  function announceResults() {
    const parts = [];
    let at = .08;
    const places = [0, 1, 2];
    if (r.place[me] >= 3 && r.place[me] < r.n - 1) places.push(r.place[me]);
    if (r.n > 3) places.push(r.n - 1);
    for (const place of places) {
      const i = r.place.indexOf(place);
      if (i < 0) continue;
      const key = place >= 3 && place === r.n - 1 ? 'last' : voicePlaces[place];
      const name = voiceBank.get('names/' + voiceNames[r.desc[i].driver]);
      const line = voiceBank.get('lines/' + key);
      if (place < 3) reveals.push(at);
      if (name && line) {
        parts.push(name, { ...line, gap: .45 });
        at += name.length + .05 + line.length + .45;
      } else if (place < 3) {
        parts.push({ length: 1.5, gap: 0 });
        at += 1.5;
      }
    }
    if (parts.length) schedule(parts, 0, .08);
  }

  function tick(prev) {
    if (finished) return;
    if (active && AC.currentTime >= active.end) { active = null; ended = r.tick; }
    if (C[o + C_FIN] >= 0) {
      finished = true;
      stop(.08);
      pending = null;
      if (AC && optSound && optVol.all && optVol.voice && r.n > 1) announceResults();
      return;
    }
    if (!AC || !optSound || !optVol.all || !optVol.voice) { events.clear(); pending = null; return; }
    if (r.tick < RACE_COUNT) {
      if (!started) play({ kind: 'start', i: me });
      return;
    }
    let best;
    function offer(kind, i = me) {
      const priority = voiceRules[kind][0];
      if (cooldown[kind] > r.tick || (best && priority <= best.priority)) return;
      best = { kind, i, priority, until: r.tick + [0, 0, 1, 1.5, 2][priority] * SIM_HZ };
    }
    if (r.laps > 1 && C[o + C_LAPS] === r.laps && prev[o + C_LAPS] < r.laps) offer('last');
    wrongTicks = C[o + C_INV] && !C[o + C_DEAD] ? wrongTicks + 1 : 0;
    if (wrongTicks === SIM_HZ / 2) offer('wrong');
    if (wrongTicks === 5 * SIM_HZ) offer('lost');
    const life = C[o + C_LIFE] / r.life[me];
    if (life > .35) low = false;
    if (life > 0 && life <= .2 && !low) { low = true; offer('critical'); }
    if (C[o + C_DEAD] || C[o + C_FLAGS] & 1) air = 0;
    else if (prev[o + C_FLAGS] & 1) air = C[o + C_VZ] > 3 ? 1 : 0;
    else if (air && ++air === Math.round(.65 * SIM_HZ) && C[o + C_TILE] >= 0) offer('jump');
    for (const [kind, i] of events) if (!C[i * CAR_N + C_DEAD] || kind === 'mine') offer(kind, i);
    events.clear();

    const first = r.place.indexOf(0), racing = r.n > 1 && C[first * CAR_N + C_FIN] < 0;
    if (racing) {
      if (leader !== first) {
        leadSince = leader < 0 ? -1 : r.tick;
        leader = first; gapTicks = 0; gapSaid = false;
      }
      if (r.place[me] <= 1 && r.tick >= RACE_COUNT + 5 * SIM_HZ) {
        if (leadSince >= 0 && r.tick - leadSince === SIM_HZ) offer('lead', first);
        const gap = raceProgressMetres(r, first) - raceProgressMetres(r, r.place.indexOf(1));
        if (gap < 60) gapSaid = false;
        gapTicks = gap >= 120 ? gapTicks + 1 : 0;
        if (gapTicks >= 4 * SIM_HZ && !gapSaid) { offer('gap', first); gapSaid = true; }
      } else gapTicks = 0;
      lastTicks = r.place[me] === r.n - 1 ? lastTicks + 1 : 0;
      if (r.n >= 3 && lastTicks === 2 * SIM_HZ && r.tick >= RACE_COUNT + 5 * SIM_HZ) offer('drop');
    }
    if (pending && (pending.until < r.tick ||
      (pending.kind === 'lead' && (!racing || first !== pending.i || r.place[me] > 1)) ||
      (['wrong','lost'].includes(pending.kind) && !wrongTicks) ||
      (pending.kind === 'critical' && (life > .2 || !life)))) pending = null;
    // Play speed arrow lines at once or drop them, one shared cooldown for the field.
    if (best?.kind === 'pad') {
      if (!active && !pending) { play(best); return; }
      best = null;
    }
    if (best && best.priority === 1 && (active || r.tick - ended < 2 * SIM_HZ)) best = null;
    if (best && (!pending || best.priority > pending.priority) && Math.random() < voiceRules[best.kind][1]) pending = best;
    if (!pending || active || (pending.priority <= 2 && r.tick - ended < 2 * SIM_HZ)) return;
    play(pending);
    pending = null;
  }
  voiceRace = { tick, stop, pause, reveals, speaking: () => active && AC.currentTime >= active.begin && AC.currentTime < active.end };
}

function voiceFrame(dt) {
  const target = optSound && optVol.voice && voiceRace?.speaking() ? .562 : 1;
  if (target === voiceDuck) return;
  voiceDuck += clamp(target - voiceDuck, -dt * 10, dt * 1.46);
}
