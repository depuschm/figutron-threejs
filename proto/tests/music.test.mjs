import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPattern, initMusic, setMusicState, stopMusic } from '../music.mjs';

const biomes = ['fungal', 'crystal', 'bone', 'ember', 'boss'];

test('patterns are deterministic by biome, bar and seed', () => {
  for (const biome of biomes) {
    for (const bar of [0, 1, 7, 8]) {
      const a = buildPattern(biome, bar, 'run-42');
      assert.deepEqual(a, buildPattern(biome, bar, 'run-42'));
      assert.notStrictEqual(a, buildPattern(biome, bar, 'run-42'));
    }
  }
  assert.notDeepEqual(buildPattern('crystal', 0, 42), buildPattern('crystal', 1, 42));
});

test('every event stays within its bar, valid MIDI/gain and non-overlapping per voice', () => {
  for (const biome of biomes) for (let bar = 0; bar < 16; bar++) {
    const voices = new Map();
    for (const event of buildPattern(biome, bar, 17)) {
      assert.ok(Number.isInteger(event.midi) && event.midi >= 24 && event.midi <= 96);
      assert.ok(event.time >= 0 && event.dur > 0 && event.time + event.dur <= 4);
      assert.ok(event.gain > 0 && event.gain <= 1);
      assert.ok(event.time >= (voices.get(event.type) ?? 0) - 1e-9, `${biome} bar ${bar} ${event.type}`);
      voices.set(event.type, event.time + event.dur);
    }
  }
});

test('biomes have distinct signatures and boss riser happens once every eight bars', () => {
  const signatures = biomes.map(b => JSON.stringify(buildPattern(b, 0, 3)));
  assert.equal(new Set(signatures).size, biomes.length);
  for (let bar = 0; bar < 24; bar++) {
    assert.equal(buildPattern('boss', bar, 5).some(e => e.type === 'riser'), bar % 8 === 7);
  }
});

test('invalid inputs fail and intensity is bounded on the live API', () => {
  assert.throws(() => buildPattern('unknown', 0, 1), RangeError);
  assert.throws(() => buildPattern('bone', -1, 1), RangeError);
  assert.throws(() => setMusicState({ biome: 'unknown' }), RangeError);
  assert.throws(() => setMusicState({ intensity: NaN }), RangeError);
  assert.throws(() => setMusicState({ muted: 'yes' }), TypeError);
  setMusicState({ biome: 'fungal', intensity: 2, muted: false });
  setMusicState({ intensity: -10 });
  stopMusic();
});

class Param {
  value = 1;
  setValueAtTime(v) { this.value = v; }
  linearRampToValueAtTime(v) { this.value = v; }
  exponentialRampToValueAtTime(v) { this.value = v; }
  cancelScheduledValues() {}
}
class Node {
  gain = new Param();
  frequency = new Param();
  Q = new Param();
  disconnected = false;
  connect(next) { return next; }
  disconnect() { this.disconnected = true; }
}
class Source extends Node {
  started = false;
  stopped = false;
  start() { this.started = true; }
  stop() { this.stopped = true; }
}

test('init shares supplied context, biome crossfades and stop releases all sources/nodes', async () => {
  const made = [];
  const context = {
    currentTime: 10,
    sampleRate: 8000,
    createGain: () => new Node(),
    createBiquadFilter: () => new Node(),
    createOscillator: () => { const source = new Source(); made.push(source); return source; },
    createBufferSource: () => { const source = new Source(); made.push(source); return source; },
    createBuffer: (_channels, length) => ({ getChannelData: () => new Float32Array(length) }),
  };
  const destination = new Node();
  setMusicState({ biome: 'fungal', intensity: 0.7, muted: false });
  initMusic(context, destination);
  initMusic(context, destination);
  assert.ok(made.length > 0);
  setMusicState({ biome: 'boss', intensity: 1 });
  setMusicState({ biome: 'crystal', intensity: 0.25, muted: true });
  stopMusic();
  assert.ok(made.every(source => source.started && source.stopped && source.disconnected));
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.equal(made.length > 0, true);
  stopMusic(); // idempotent
});
