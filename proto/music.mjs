// Procedural score for Figutron. All timing is in beats until a pattern is scheduled.
const SCORES = {
  fungal: {
    bpm: 86, chords: [[50, 53, 57], [55, 59, 62], [48, 52, 55], [52, 55, 59]],
    plucks: [0, 1.5, 2.5, 3.5], kicks: [0, 2], hats: [1.5, 3.5],
  },
  crystal: {
    bpm: 94, chords: [[53, 57, 60], [55, 59, 62], [52, 55, 59], [53, 57, 60]],
    plucks: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], kicks: [0, 2], hats: [0.5, 1.5, 2.5, 3.5],
  },
  bone: {
    bpm: 84, chords: [[40, 43, 47], [41, 45, 48], [40, 43, 47], [38, 41, 45]],
    plucks: [0, 2], kicks: [0], hats: [1.5, 3.5],
  },
  ember: {
    bpm: 106, chords: [[45, 48, 52], [40, 44, 47], [41, 45, 48], [40, 44, 47]],
    plucks: [0, 0.5, 1.5, 2, 2.5, 3.5], kicks: [0, 2], hats: [0.5, 1.5, 2.5, 3.5],
  },
  boss: {
    bpm: 110, chords: [[48, 51, 55], [44, 48, 51], [43, 47, 50], [41, 44, 48]],
    plucks: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], kicks: [0, 1, 2, 3], hats: [0.5, 1.5, 2.5, 3.5],
  },
};

function hash(value) {
  let h = 2166136261;
  for (const char of String(value)) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
  return h >>> 0;
}

function randomFor(biome, bar, seed) {
  let n = hash(`${biome}:${bar}:${seed}`);
  return () => {
    n = (n + 0x6D2B79F5) | 0;
    let t = Math.imul(n ^ (n >>> 15), n | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Pure: relative time and duration in beats; type identifies one monophonic voice.
export function buildPattern(biomeId, bar, seed) {
  const score = SCORES[biomeId];
  if (!score) throw new RangeError(`Unknown music biome: ${biomeId}`);
  if (!Number.isSafeInteger(bar) || bar < 0) throw new RangeError('bar must be a non-negative integer');
  const random = randomFor(biomeId, bar, seed);
  const chord = score.chords[bar % score.chords.length];
  const events = chord.map((midi, i) => ({ time: 0, midi, dur: 3.85, type: `pad${i}`, gain: 0.045 }));
  score.plucks.forEach((time, i) => {
    const note = chord[(i + Math.floor(random() * 3)) % 3];
    const octave = biomeId === 'bone' ? 24 : (random() < 0.22 ? 24 : 12);
    events.push({ time, midi: note + octave, dur: biomeId === 'bone' ? 0.8 : 0.38,
      type: 'pluck', gain: biomeId === 'crystal' ? 0.065 : 0.052 });
  });
  score.kicks.forEach(time => events.push({ time, midi: 36, dur: 0.3, type: 'kick', gain: biomeId === 'boss' ? 0.13 : 0.085 }));
  score.hats.forEach(time => events.push({ time, midi: 42, dur: 0.13, type: 'hat', gain: 0.026 }));
  if (biomeId === 'boss') {
    [0, 1, 2, 3].forEach(time => events.push({ time, midi: chord[0] - 12, dur: 0.78, type: 'bass', gain: 0.09 }));
    if (bar % 8 === 7) events.push({ time: 0, midi: 48, dur: 3.85, type: 'riser', gain: 0.035 });
  }
  return events.sort((a, b) => a.time - b.time || a.type.localeCompare(b.type));
}

let ctx = null;
let destination = null;
let output = null;
let current = null;
let timer = null;
let noiseBuffer = null;
const sources = new Set();
const retireTimers = new Set();
const layers = new Set();
let state = { biome: 'fungal', intensity: 0.25, muted: false };

function ramp(param, value, at, seconds) {
  if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(at);
  else {
    param.cancelScheduledValues(at);
    param.setValueAtTime(param.value, at);
  }
  param.linearRampToValueAtTime(value, at + seconds);
}

function newLayer(biome) {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 0.5;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  filter.connect(gain).connect(output);
  const buses = {};
  for (const name of ['pad', 'pluck', 'perc', 'bass', 'riser']) {
    buses[name] = ctx.createGain();
    buses[name].gain.value = 0;
    buses[name].connect(filter);
  }
  const layer = { biome, filter, gain, buses, bar: 0, barTime: ctx.currentTime + 0.035,
    cursor: 0, pattern: buildPattern(biome, 0, 'figutron') };
  layers.add(layer);
  return layer;
}

function applyMix(layer) {
  const t = ctx.currentTime;
  const x = state.intensity;
  ramp(layer.gain.gain, 1, t, 0.65);
  ramp(layer.filter.frequency, (layer.biome === 'boss' ? 820 : 500) + x * 3400, t, 0.4);
  ramp(layer.buses.pad.gain, 0.65 + x * 0.35, t, 0.35);
  ramp(layer.buses.pluck.gain, Math.min(1, Math.max(0, (x - 0.12) / 0.38)), t, 0.35);
  ramp(layer.buses.perc.gain, Math.min(1, Math.max(0, (x - 0.4) / 0.25)), t, 0.35);
  ramp(layer.buses.bass.gain, layer.biome === 'boss' ? 0.8 + x * 0.2 : 0, t, 0.35);
  ramp(layer.buses.riser.gain, layer.biome === 'boss' ? x : 0, t, 0.35);
}

function track(source, nodes, layer) {
  const entry = { source, nodes, layer };
  sources.add(entry);
  source.onended = () => {
    sources.delete(entry);
    for (const node of nodes) node.disconnect();
  };
  return entry;
}

function releaseLayer(layer) {
  for (const entry of [...sources]) {
    if (entry.layer !== layer) continue;
    entry.source.onended = null;
    try { entry.source.stop(); } catch { /* already ended */ }
    for (const node of entry.nodes) node.disconnect();
    sources.delete(entry);
  }
  for (const bus of Object.values(layer.buses)) bus.disconnect();
  layer.filter.disconnect();
  layer.gain.disconnect();
  layers.delete(layer);
}

function playEvent(event, layer, when, beatSeconds) {
  if (sources.size >= 48) return;
  const seconds = event.dur * beatSeconds;
  const end = when + seconds;
  const group = event.type.startsWith('pad') ? 'pad' : event.type === 'pluck' ? 'pluck'
    : event.type === 'bass' ? 'bass' : event.type === 'riser' ? 'riser' : 'perc';
  const bus = layer.buses[group];
  // Skip silent layers instead of creating inaudible oscillators.
  if ((group === 'perc' && state.intensity <= 0.4) ||
      (group === 'pluck' && state.intensity <= 0.12)) return;
  const envelope = ctx.createGain();
  envelope.gain.setValueAtTime(0.0001, when);
  envelope.connect(bus);
  let source;
  const nodes = [envelope];
  if (event.type === 'hat') {
    source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = 4800;
    source.connect(highpass).connect(envelope);
    nodes.push(source, highpass);
  } else {
    source = ctx.createOscillator();
    source.type = event.type === 'kick' || event.type === 'bass' ? 'sine'
      : event.type === 'pluck' ? (layer.biome === 'crystal' ? 'sine' : 'triangle')
        : event.type === 'riser' ? 'sawtooth' : 'triangle';
    const freq = 440 * 2 ** ((event.midi - 69) / 12);
    source.frequency.setValueAtTime(event.type === 'kick' ? 145 : freq, when);
    if (event.type === 'kick') source.frequency.exponentialRampToValueAtTime(45, end);
    if (event.type === 'riser') source.frequency.exponentialRampToValueAtTime(freq * 4, end);
    source.connect(envelope);
    nodes.push(source);
  }
  const attack = event.type.startsWith('pad') ? Math.min(0.28, seconds * 0.3)
    : event.type === 'riser' ? seconds * 0.8 : 0.008;
  envelope.gain.linearRampToValueAtTime(event.gain, when + attack);
  if (event.type === 'riser') envelope.gain.setValueAtTime(event.gain, end - 0.06);
  envelope.gain.exponentialRampToValueAtTime(0.0001, end);
  track(source, nodes, layer);
  source.start(when);
  source.stop(end + 0.015);
}

function tick() {
  if (!ctx || !current) return;
  const layer = current;
  const beatSeconds = 60 / SCORES[layer.biome].bpm;
  const horizon = ctx.currentTime + 0.15;
  // Background tabs may suspend timers for minutes; skip expired bars in O(1).
  if (layer.barTime + 4 * beatSeconds < ctx.currentTime) {
    const skipped = Math.floor((ctx.currentTime - layer.barTime) / (4 * beatSeconds));
    layer.bar += skipped;
    layer.barTime += skipped * 4 * beatSeconds;
    layer.pattern = buildPattern(layer.biome, layer.bar, 'figutron');
    layer.cursor = 0;
  }
  while (layer.barTime + layer.pattern[layer.cursor].time * beatSeconds < horizon) {
    const event = layer.pattern[layer.cursor++];
    const when = layer.barTime + event.time * beatSeconds;
    if (!state.muted && when >= ctx.currentTime - 0.03) playEvent(event, layer, Math.max(when, ctx.currentTime), beatSeconds);
    if (layer.cursor === layer.pattern.length) {
      layer.bar++;
      layer.barTime += 4 * beatSeconds;
      layer.pattern = buildPattern(layer.biome, layer.bar, 'figutron');
      layer.cursor = 0;
    }
  }
  timer = setTimeout(tick, 25);
}

export function initMusic(audioContext, masterGain) {
  if (!audioContext || !masterGain || typeof audioContext.createGain !== 'function' ||
      typeof masterGain.connect !== 'function') throw new TypeError('initMusic needs an AudioContext and destination AudioNode');
  if (ctx === audioContext && destination === masterGain) return;
  stopMusic();
  ctx = audioContext;
  destination = masterGain;
  output = ctx.createGain();
  output.gain.value = state.muted ? 0 : 1;
  output.connect(destination);
  noiseBuffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.15), ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  current = newLayer(state.biome);
  applyMix(current);
  tick();
}

export function setMusicState(next) {
  if (!next || typeof next !== 'object') throw new TypeError('setMusicState needs a state object');
  if (next.biome !== undefined && !SCORES[next.biome]) throw new RangeError(`Unknown music biome: ${next.biome}`);
  if (next.intensity !== undefined && !Number.isFinite(next.intensity)) throw new RangeError('intensity must be finite');
  if (next.muted !== undefined && typeof next.muted !== 'boolean') throw new TypeError('muted must be boolean');
  state = { biome: next.biome ?? state.biome,
    intensity: next.intensity === undefined ? state.intensity : Math.max(0, Math.min(1, next.intensity)),
    muted: next.muted ?? state.muted };
  if (!ctx) return;
  const now = ctx.currentTime;
  ramp(output.gain, state.muted ? 0 : 1, now, 0.08);
  if (current.biome !== state.biome) {
    const retired = current;
    ramp(retired.gain.gain, 0, now, 0.65);
    current = newLayer(state.biome);
    applyMix(current);
    const id = setTimeout(() => { retireTimers.delete(id); releaseLayer(retired); }, 750);
    retireTimers.add(id);
  } else applyMix(current);
}

export function stopMusic() {
  if (timer !== null) clearTimeout(timer);
  timer = null;
  for (const id of retireTimers) clearTimeout(id);
  retireTimers.clear();
  if (ctx) {
    for (const layer of [...layers]) releaseLayer(layer);
    if (output) output.disconnect();
  }
  current = null;
  output = null;
  noiseBuffer = null;
  destination = null;
  ctx = null;
}
