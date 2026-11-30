// Tiny WebAudio synth: no asset files. Call unlockAudio() on first user input.
let ctx = null;
let master = null;
let muted = false;
let ambientStarted = false;

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  startAmbient();
  return { ctx, master };
}

export function isMuted() { return muted; }

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

function tone({ freq = 440, to = null, dur = 0.15, type = 'sine', gain = 0.2, delay = 0 }) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise({ dur = 0.2, gain = 0.2, freq = 1200, delay = 0 }) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

export const sfx = {
  shoot: (lethal) => tone({ freq: lethal ? 520 : 760, to: lethal ? 180 : 420, dur: 0.1, type: lethal ? 'sawtooth' : 'triangle', gain: 0.07 }),
  hit: () => { noise({ dur: 0.09, gain: 0.18, freq: 1800 }); tone({ freq: 220, to: 90, dur: 0.1, type: 'square', gain: 0.08 }); },
  kill: () => { noise({ dur: 0.28, gain: 0.25, freq: 700 }); tone({ freq: 300, to: 60, dur: 0.25, type: 'sawtooth', gain: 0.12 }); },
  spare: () => { tone({ freq: 660, dur: 0.12, type: 'sine', gain: 0.12 }); tone({ freq: 990, dur: 0.18, type: 'sine', gain: 0.1, delay: 0.09 }); },
  hurt: () => { noise({ dur: 0.3, gain: 0.3, freq: 300 }); tone({ freq: 160, to: 50, dur: 0.3, type: 'sawtooth', gain: 0.18 }); },
  pickup: () => { [523, 659, 784].forEach((f, i) => tone({ freq: f, dur: 0.12, type: 'triangle', gain: 0.12, delay: i * 0.07 })); },
  item: () => { [392, 523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, dur: 0.18, type: 'triangle', gain: 0.12, delay: i * 0.07 })); },
  door: () => { noise({ dur: 0.35, gain: 0.12, freq: 400 }); tone({ freq: 90, to: 180, dur: 0.35, type: 'sine', gain: 0.15 }); },
  clear: () => { [392, 494, 587].forEach((f, i) => tone({ freq: f, dur: 0.22, type: 'sine', gain: 0.12, delay: i * 0.1 })); },
  dash: () => { noise({ dur: 0.18, gain: 0.14, freq: 2400 }); tone({ freq: 300, to: 900, dur: 0.14, type: 'sine', gain: 0.07 }); },
  spore: () => tone({ freq: 180, to: 120, dur: 0.22, type: 'sine', gain: 0.1 }),
  telegraph: () => tone({ freq: 140, to: 420, dur: 0.7, type: 'sawtooth', gain: 0.1 }),
  boss: () => { tone({ freq: 70, to: 40, dur: 0.9, type: 'sawtooth', gain: 0.25 }); noise({ dur: 0.6, gain: 0.2, freq: 200 }); },
  win: () => { [262, 330, 392, 523, 659].forEach((f, i) => tone({ freq: f, dur: 0.5, type: 'triangle', gain: 0.13, delay: i * 0.14 })); },
  lose: () => { [330, 262, 196, 147].forEach((f, i) => tone({ freq: f, dur: 0.45, type: 'sawtooth', gain: 0.1, delay: i * 0.18 })); },
};

function startAmbient() {
  if (!ctx || ambientStarted) return;
  ambientStarted = true;
  // low cave drone: two detuned oscillators + slow LFO on a lowpass
  const g = ctx.createGain();
  g.gain.value = 0.05;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 260;
  const lfo = ctx.createOscillator();
  const lfoG = ctx.createGain();
  lfo.frequency.value = 0.07;
  lfoG.gain.value = 120;
  lfo.connect(lfoG).connect(f.frequency);
  [55, 55.7, 82.4].forEach(fr => {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = fr;
    o.connect(f);
    o.start();
  });
  f.connect(g).connect(master);
  lfo.start();
  // sparse water-drip plinks
  const drip = () => {
    if (!muted) tone({ freq: 1200 + Math.random() * 900, to: 700, dur: 0.12, type: 'sine', gain: 0.025 });
    setTimeout(drip, 2500 + Math.random() * 5000);
  };
  setTimeout(drip, 3000);
}
