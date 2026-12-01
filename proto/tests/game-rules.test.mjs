import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARENA_HALF_SIZE,
  PLAYER_BOUNDARY,
  applyContactDamage,
  knockbackDistance,
  movePlayer,
  normalizeDirection,
  planarDistance,
  resolveEnemyHit,
  rollDrop,
  endingFor,
  tryFire,
  aimDirection,
  BASE_STATS,
  applyItem,
  fanDirections,
  pickItemChoices,
  bossPhase,
  ITEMS,
  tryDash,
  dashReadiness,
  nextCombo,
  comboLabel,
  followerFromSpare,
  orbitSlot,
  newReputation,
  adjustReputation,
  aggressionMultiplier,
  dropChanceFor,
  standingLabel,
} from '../game-rules.mjs';

test('movement stays inside the arena boundary', () => {
  const atEdge = movePlayer({ x: PLAYER_BOUNDARY, z: -PLAYER_BOUNDARY }, { x: 1, z: -1 }, 1, 8);
  assert.equal(atEdge.x, PLAYER_BOUNDARY);
  assert.equal(atEdge.z, -PLAYER_BOUNDARY);
  assert.ok(Math.abs(atEdge.x) < ARENA_HALF_SIZE && Math.abs(atEdge.z) < ARENA_HALF_SIZE);
});

test('diagonal movement is normalized and zero direction is safe', () => {
  const diagonal = movePlayer({ x: 0, z: 0 }, { x: 1, z: 1 }, 1, 4);
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.z) - 4) < 1e-9);
  assert.deepEqual(normalizeDirection({ x: 0, z: 0 }), { x: 0, z: 0 });
  assert.deepEqual(movePlayer({ x: 2, z: 3 }, { x: 0, z: 0 }, 0.2, 4), { x: 2, z: 3 });
});

test('lethal shots kill and non-lethal shots spare; resolved contacts cannot change outcome', () => {
  const lethal = { status: 'active' };
  const spared = { status: 'active' };
  assert.equal(resolveEnemyHit(lethal, 'lethal'), 'killed');
  assert.equal(resolveEnemyHit(spared, 'nonlethal'), 'spared');
  assert.equal(resolveEnemyHit(spared, 'lethal'), 'spared');
});

test('contact damage removes 1 HP and starts an invincibility window', () => {
  const hit = applyContactDamage({ hp: 5, invulnerableUntil: 0 }, 2, 1.5);
  assert.deepEqual(hit, { hp: 4, invulnerableUntil: 3.5, hit: true });
});

test('no repeated contact damage during iframes, damage resumes once they end', () => {
  const during = applyContactDamage({ hp: 4, invulnerableUntil: 3.5 }, 3.49, 1.5);
  assert.deepEqual(during, { hp: 4, invulnerableUntil: 3.5, hit: false });
  const after = applyContactDamage({ hp: 4, invulnerableUntil: 3.5 }, 3.5, 1.5);
  assert.deepEqual(after, { hp: 3, invulnerableUntil: 5, hit: true });
});

test('HP never drops below zero and a dead player takes no further hits', () => {
  assert.equal(applyContactDamage({ hp: 1, invulnerableUntil: 0 }, 10, 1.5, 3).hp, 0);
  const dead = applyContactDamage({ hp: 0, invulnerableUntil: 0 }, 10, 1.5);
  assert.equal(dead.hit, false);
  assert.equal(dead.hp, 0);
});

test('five contacts spaced beyond the iframe window kill a full-HP player', () => {
  let state = { hp: 5, invulnerableUntil: 0 };
  let hits = 0;
  for (let t = 0; t <= 10; t += 0.1) {
    const next = applyContactDamage(state, t, 1.5);
    if (next.hit) hits++;
    state = next;
  }
  assert.equal(state.hp, 0);
  assert.equal(hits, 5);
});

test('planar distance ignores height', () => {
  assert.equal(planarDistance({ x: 0, y: 0, z: 0 }, { x: 3, y: 9, z: 4 }), 5);
});

test('knockback eases out and ends exactly at the full distance', () => {
  assert.equal(knockbackDistance(0, 0.15, 1.5), 0);
  assert.equal(knockbackDistance(0.15, 0.15, 1.5), 1.5);
  assert.equal(knockbackDistance(1, 0.15, 1.5), 1.5);
  const half = knockbackDistance(0.075, 0.15, 1.5);
  assert.ok(half > 0.75 && half < 1.5);
  assert.equal(knockbackDistance(-1, 0.15, 1.5), 0);
});

test('spared enemies can drop mercy, killed enemies can drop overdrive', () => {
  assert.equal(rollDrop('spared', () => 0), 'mercy');
  assert.equal(rollDrop('killed', () => 0), 'overdrive');
  assert.equal(rollDrop('spared', () => 0.99), null);
  assert.equal(rollDrop('active', () => 0), null);
});

test('endings depend on the spare/kill ratio', () => {
  assert.equal(endingFor(0, 0).id, 'ghost');
  assert.equal(endingFor(0, 5).id, 'pacifist');
  assert.equal(endingFor(5, 0).id, 'executioner');
  assert.equal(endingFor(2, 3).id, 'warden');
  assert.equal(endingFor(4, 1).id, 'hunter');
});

test('fire cooldown gates shots', () => {
  assert.equal(tryFire(1.0, 1.0, 0.2), 1.2);
  assert.equal(tryFire(1.1, 1.2, 0.2), null);
  assert.equal(tryFire(1.25, 1.2, 0.2), 1.45);
});

test('aim direction is a unit vector with a fallback', () => {
  const d = aimDirection({ x: 0, z: 0 }, { x: 3, z: 4 });
  assert.ok(Math.abs(d.x - 0.6) < 1e-9 && Math.abs(d.z - 0.8) < 1e-9);
  assert.deepEqual(aimDirection({ x: 1, z: 1 }, { x: 1, z: 1 }), { x: 0, z: -1 });
});

test('items modify stats without mutating the original', () => {
  const spread = applyItem(BASE_STATS, 'spread');
  assert.equal(spread.shots, 3);
  assert.equal(BASE_STATS.shots, 1);
  assert.ok(applyItem(BASE_STATS, 'rapid').cooldown < BASE_STATS.cooldown);
  assert.equal(applyItem(BASE_STATS, 'heavy').damage, 2);
  assert.ok(applyItem(BASE_STATS, 'boots').speedMult > 1);
});

test('fan directions are unit vectors centered on the aim', () => {
  const one = fanDirections({ x: 1, z: 0 }, 1);
  assert.deepEqual(one, [{ x: 1, z: 0 }]);
  const three = fanDirections({ x: 1, z: 0 }, 3, 0.3);
  assert.equal(three.length, 3);
  assert.ok(Math.abs(three[1].x - 1) < 1e-9 && Math.abs(three[1].z) < 1e-9);
  assert.ok(three[0].z < 0 && three[2].z > 0);
});

test('item choices are two distinct valid items', () => {
  for (let i = 0; i < 20; i++) {
    const [a, b] = pickItemChoices();
    assert.notEqual(a, b);
    assert.ok(ITEMS[a] && ITEMS[b]);
  }
});

test('boss phases escalate as hp drops', () => {
  assert.equal(bossPhase(30), 1);
  assert.equal(bossPhase(17), 2);
  assert.equal(bossPhase(5), 3);
});

test('dash has a cooldown and grants i-frames', () => {
  const d = tryDash(5, 0);
  assert.ok(d && d.iframesUntil > 5 && d.nextDashAt > d.until);
  assert.equal(tryDash(5.2, d.nextDashAt), null);
  assert.ok(tryDash(d.nextDashAt, d.nextDashAt));
  assert.equal(dashReadiness(10, 5), 1);
  assert.ok(dashReadiness(5.5, 6.1) < 1);
});

test('combo grows inside the window and resets outside it', () => {
  let c = nextCombo(0, 1, -99);
  assert.equal(c.combo, 1);
  c = nextCombo(c.combo, 2, c.lastAt);
  c = nextCombo(c.combo, 3, c.lastAt);
  assert.equal(c.combo, 3);
  assert.equal(nextCombo(c.combo, 20, c.lastAt).combo, 1);
  assert.equal(comboLabel(3), 'COMBO');
  assert.equal(comboLabel(12), 'UNSTOPPABLE');
  assert.equal(comboLabel(1), '');
});

test('pierce and glide items stack on stats', () => {
  const a = applyItem(applyItem(BASE_STATS, 'pierce'), 'pierce');
  assert.equal(a.pierce, 2);
  assert.ok(applyItem(BASE_STATS, 'glide').dashCdMult < 1);
  assert.ok(tryDash(5, 0, 0.5).nextDashAt - 5 < 1.1);
});

test('followers join on spare up to a cap', () => {
  assert.equal(followerFromSpare(() => 0, 0), true);
  assert.equal(followerFromSpare(() => 0, 3), false);
  assert.equal(followerFromSpare(() => 0.99, 0), false);
});

test('orbit slots are spaced evenly at the given radius', () => {
  const a = orbitSlot(0, 2, 0, 2), b = orbitSlot(1, 2, 0, 2);
  assert.ok(Math.abs(Math.hypot(a.x, a.z) - 2) < 1e-9);
  assert.ok(Math.abs(a.x + b.x) < 1e-9 && Math.abs(a.z + b.z) < 1e-9);
});

test('reputation tracks factions and clamps', () => {
  let r = newReputation();
  r = adjustReputation(r, 'mite', 'killed');
  r = adjustReputation(r, 'peeper', 'spared');
  assert.deepEqual(r, { alien: -1, robot: 1 });
  for (let i = 0; i < 20; i++) r = adjustReputation(r, 'spore', 'killed');
  assert.equal(r.alien, -6);
});

test('aggression and drops scale with standing', () => {
  const hostile = { alien: -6, robot: 0 }, friendly = { alien: 6, robot: 0 };
  assert.ok(aggressionMultiplier(hostile, 'mite') > 1);
  assert.ok(aggressionMultiplier(friendly, 'mite') < 1);
  assert.equal(aggressionMultiplier(hostile, 'peeper'), 1);
  assert.ok(dropChanceFor(friendly, 'mite') > dropChanceFor(hostile, 'mite'));
  assert.equal(standingLabel(-5), 'HOSTILE');
  assert.equal(standingLabel(5), 'ALLIED');
  assert.equal(standingLabel(0), 'NEUTRAL');
});
