export const ARENA_HALF_SIZE = 10;
export const PLAYER_BOUNDARY = ARENA_HALF_SIZE - 0.55;

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function normalizeDirection(direction) {
  const length = Math.hypot(direction.x, direction.z);
  if (length === 0) return { x: 0, z: 0 };
  return { x: direction.x / length, z: direction.z / length };
}

export function movePlayer(position, direction, deltaSeconds, speed) {
  const normalized = normalizeDirection(direction);
  const step = Math.max(0, deltaSeconds) * speed;
  return {
    x: clamp(position.x + normalized.x * step, -PLAYER_BOUNDARY, PLAYER_BOUNDARY),
    z: clamp(position.z + normalized.z * step, -PLAYER_BOUNDARY, PLAYER_BOUNDARY),
  };
}

export function resolveEnemyHit(enemy, mode) {
  if (enemy.status !== 'active') return enemy.status;
  enemy.status = mode === 'lethal' ? 'killed' : 'spared';
  return enemy.status;
}

export function planarDistance(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function applyContactDamage(state, now, invincibilitySeconds, damage = 1) {
  if (state.hp <= 0 || now < state.invulnerableUntil) {
    return { hp: state.hp, invulnerableUntil: state.invulnerableUntil, hit: false };
  }
  return {
    hp: Math.max(0, state.hp - damage),
    invulnerableUntil: now + invincibilitySeconds,
    hit: true,
  };
}

export function knockbackDistance(elapsed, duration, distance) {
  const t = clamp(elapsed / duration, 0, 1);
  return distance * (1 - (1 - t) * (1 - t));
}

export const DROP_CHANCE = 0.5;
export const OVERDRIVE_SECONDS = 5;
export const OVERDRIVE_SPEED_MULT = 1.4;

// A resolved enemy may drop a reward. Spared -> 'mercy' (heal), killed -> 'overdrive' (speed).
export function rollDrop(status, random = Math.random, chance = DROP_CHANCE) {
  if (status !== 'spared' && status !== 'killed') return null;
  if (random() >= chance) return null;
  return status === 'spared' ? 'mercy' : 'overdrive';
}

// Ending is decided by how the run was resolved.
export function endingFor(kills, spares) {
  const total = kills + spares;
  if (total === 0) return { id: 'ghost', title: 'GHOST PROTOCOL', blurb: 'You walked through without a fight.' };
  if (kills === 0) return { id: 'pacifist', title: 'PACIFIST', blurb: 'Every contact walked away. The cave remembers your mercy.' };
  if (spares === 0) return { id: 'executioner', title: 'EXECUTIONER', blurb: 'Nothing was left standing. The cave is silent.' };
  return spares >= kills
    ? { id: 'warden', title: 'WARDEN', blurb: 'You chose mercy more often than not.' }
    : { id: 'hunter', title: 'HUNTER', blurb: 'You cut down more than you spared.' };
}

export const FIRE_COOLDOWN = 0.22;

// Cooldown gate: returns the next allowed fire time, or null if still cooling down.
export function tryFire(now, nextFireAt, cooldown = FIRE_COOLDOWN) {
  return now >= nextFireAt ? now + cooldown : null;
}

// Unit direction on the ground plane from a source to an aim point; falls back to `fallback` if they coincide.
export function aimDirection(from, to, fallback = { x: 0, z: -1 }) {
  const dx = to.x - from.x, dz = to.z - from.z;
  const len = Math.hypot(dx, dz);
  return len < 1e-6 ? fallback : { x: dx / len, z: dz / len };
}
