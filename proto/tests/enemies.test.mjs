import test from 'node:test';
import assert from 'node:assert/strict';
import { ENEMY_DEFS, pickEnemyKinds, updateGlowbat, updateBrute, applyBruteDamage, disposeEnemyEffects } from '../enemies.mjs';

function mock(kind, x = 0, z = 0) {
  return {
    root: { position: { x, z }, scale: { value: 1, setScalar(value) { this.value = value; } } },
    model: { visible: true },
    state: { scale: 1 }, speed: ENEMY_DEFS[kind].speed, bobPhase: 0, knockback: null,
  };
}

function context(x = 0, z = 0) {
  const calls = { damage: 0, telegraph: 0, shake: 0, hit: 0, burst: 0 };
  return {
    calls, elapsed: 0, delta: 0.1, player: { position: { x, z } },
    roomEnteredAt: -10, ROOM_ENTRY_GRACE: 1,
    clamp: (n, lo, hi) => Math.max(lo, Math.min(hi, n)),
    damagePlayer: () => calls.damage++, addShake: () => calls.shake++,
    burst: () => calls.burst++, sfx: { telegraph: () => calls.telegraph++, hit: () => calls.hit++ },
  };
}

function step(fn, e, ctx, duration, dt = 0.05) {
  for (let t = 0; t < duration - 1e-7; t += dt) {
    ctx.delta = dt;
    ctx.elapsed += dt;
    fn(e, ctx);
  }
}

test('only normal rooms spawn; depth gates and 6-enemy cap; mites always', () => {
  assert.deepEqual(pickEnemyKinds({ type: 'Boss', depth: 9 }), []);
  assert.deepEqual(pickEnemyKinds({ type: 'Normal', depth: 0 }, () => 0), ['mite', 'mite']);
  for (const depth of [1, 2, 3, 4, 9]) {
    const kinds = pickEnemyKinds({ type: 'Normal', depth }, () => 0);
    assert.equal(kinds.length, Math.min(6, 2 + depth));
    assert.ok(kinds.includes('mite'));
    assert.equal(kinds.includes('spore'), depth >= 1);
    assert.equal(kinds.includes('glowbat'), depth >= 2);
    assert.equal(kinds.includes('brute'), depth >= 3);
  }
});

test('seeded rolls are deterministic; brute max one, spore and bat max two', () => {
  const sequence = [0.99, 0.6, 0.8, 0.92, 0.15];
  const rng = () => { let i = 0; return () => sequence[i++ % sequence.length]; };
  assert.deepEqual(pickEnemyKinds({ type: 'Normal', depth: 6 }, rng()),
    pickEnemyKinds({ type: 'Normal', depth: 6 }, rng()));
  for (const value of [0, 0.9, 0.999999]) {
    const result = pickEnemyKinds({ type: 'Normal', depth: 20 }, () => value);
    assert.equal(result.filter(k => k === 'brute').length, 1);
    assert.ok(result.filter(k => k === 'glowbat').length <= 2);
    assert.ok(result.filter(k => k === 'spore').length <= 2);
  }
});

test('bat orbits, warns for half a second, locks dash and recovers without repeated hits', () => {
  const e = mock('glowbat', -4, 0), ctx = context(0, 0);
  step(updateGlowbat, e, ctx, 2.65);
  assert.equal(e.state.bat.phase, 'windup');
  assert.equal(ctx.calls.telegraph, 1);
  assert.equal(ctx.calls.damage, 0);
  const pre = { ...e.root.position };
  step(updateGlowbat, e, ctx, 0.3);
  assert.deepEqual(e.root.position, pre);
  assert.ok(e.root.scale.value !== 1);
  step(updateGlowbat, e, ctx, 0.25);
  assert.equal(e.state.bat.phase, 'dash');
  const locked = { ...e.state.bat.heading };
  ctx.player.position.x = 1;
  step(updateGlowbat, e, ctx, 0.7);
  assert.deepEqual(e.state.bat.heading, locked);
  assert.equal(ctx.calls.damage, 0); // player dodged the original line
  step(updateGlowbat, e, ctx, 0.4);
  assert.equal(e.state.bat.phase, 'orbit');
  assert.equal(e.model.visible, true);
  assert.equal(e.root.scale.value, 1);
});

test('bat dash segment hits once even when crossing the player in a single frame', () => {
  const e = mock('glowbat', -1, 0), ctx = context();
  e.state.bat = { phase: 'dash', heading: { x: 1, z: 0 }, until: 10, hit: false };
  ctx.delta = 0.3; ctx.elapsed = 0.3;
  updateGlowbat(e, ctx);
  assert.equal(ctx.calls.damage, 1);
  ctx.elapsed = 0.6;
  updateGlowbat(e, ctx);
  assert.equal(ctx.calls.damage, 1);
});

test('brute advances slowly, telegraphs stationary slam, hits in radius once and cools down', () => {
  const e = mock('brute', -5, 0), ctx = context();
  step(updateBrute, e, ctx, 2);
  assert.ok(e.root.position.x > -5 && e.root.position.x < -4);
  e.root.position.x = -3.1;
  step(updateBrute, e, ctx, 0.1);
  assert.equal(e.state.brute.phase, 'windup');
  assert.equal(ctx.calls.telegraph, 1);
  assert.equal(ctx.calls.damage, 0);
  const stationary = { ...e.root.position };
  ctx.player.position.x = -0.6; // 2.5 units away: inside slam circle
  step(updateBrute, e, ctx, 0.5);
  assert.deepEqual(e.root.position, stationary);
  assert.equal(ctx.calls.damage, 0);
  step(updateBrute, e, ctx, 0.25);
  assert.equal(ctx.calls.damage, 1);
  assert.equal(ctx.calls.shake, 1);
  assert.equal(ctx.calls.hit, 1);
  step(updateBrute, e, ctx, 1);
  assert.equal(ctx.calls.damage, 1);
});

test('brute misses outside radius and suppresses attacks during room entry grace', () => {
  const e = mock('brute', 0, 0), ctx = context(2, 0);
  ctx.roomEnteredAt = 0;
  step(updateBrute, e, ctx, 0.9);
  assert.equal(ctx.calls.telegraph, 0);
  step(updateBrute, e, ctx, 0.2);
  assert.equal(ctx.calls.telegraph, 1);
  ctx.player.position.x = 4;
  step(updateBrute, e, ctx, 0.75);
  assert.equal(ctx.calls.damage, 0);
});

test('ring is world-space and disposes geometry/material once', () => {
  class RingGeometry { dispose() { this.disposed = true; } }
  class MeshBasicMaterial { constructor(options) { Object.assign(this, options); } dispose() { this.disposed = true; } }
  class Mesh { constructor(geometry, material) { this.geometry = geometry; this.material = material; this.rotation = {}; this.position = { set(x, y, z) { this.x = x; this.y = y; this.z = z; } }; } }
  const tracked = new Set();
  const ctx = context(2, 0);
  ctx.THREE = { RingGeometry, MeshBasicMaterial, Mesh, DoubleSide: 2 };
  ctx.scene = { add: ring => tracked.add(ring), remove: ring => tracked.delete(ring) };
  const e = mock('brute');
  updateBrute(e, ctx);
  const ring = e.slamRing;
  assert.equal(tracked.has(ring), true);
  assert.equal(ring.position.y, 0.045);
  disposeEnemyEffects(e, ctx.scene);
  disposeEnemyEffects(e, ctx.scene);
  assert.equal(tracked.size, 0);
  assert.equal(ring.geometry.disposed, true);
  assert.equal(ring.material.disposed, true);
});

test('brute armor takes three ordinary lethal hits, persists partial hp, and honors heavy damage', () => {
  const e = mock('brute'); e.hp = ENEMY_DEFS.brute.hp;
  assert.equal(applyBruteDamage(e, 1), false);
  assert.equal(e.state.hp, 2);
  assert.equal(applyBruteDamage(e, 1), false);
  assert.equal(e.state.hp, 1);
  assert.equal(applyBruteDamage(e, 1), true);
  assert.equal(e.state.hp, 0);
  e.hp = ENEMY_DEFS.brute.hp;
  assert.equal(applyBruteDamage(e, 2), false);
  assert.equal(applyBruteDamage(e, 2), true);
  assert.equal(e.hp, 0);
});
