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

// ---- Items ----
export const BASE_STATS = { cooldown: FIRE_COOLDOWN, shots: 1, damage: 1, speedMult: 1, pierce: 0, dashCdMult: 1 };

export const ITEMS = {
  repair:  { id: 'repair',  name: 'REPAIR KIT',   tag: 'mercy',   desc: '+2 integrity now' },
  boots:   { id: 'boots',   name: 'ION BOOTS',    tag: 'mercy',   desc: '+20% move speed' },
  rapid:   { id: 'rapid',   name: 'RAPID COIL',   tag: 'neutral', desc: 'Fire 35% faster' },
  spread:  { id: 'spread',  name: 'SPREAD CORE',  tag: 'wrath',   desc: '+2 shots in a fan' },
  heavy:   { id: 'heavy',   name: 'HEAVY ROUNDS', tag: 'wrath',   desc: '+1 damage (bosses hurt more)' },
  pierce:  { id: 'pierce',  name: 'PHASE LANCE',  tag: 'wrath',   desc: 'Shots pierce 1 more enemy' },
  glide:   { id: 'glide',   name: 'GLIDE DRIVE',  tag: 'mercy',   desc: 'Dash recharges 35% faster' },
};

// Returns a new stats object; 'repair' is handled by the caller (instant heal).
export function applyItem(stats, id) {
  const s = { ...stats };
  if (id === 'boots') s.speedMult = +(s.speedMult * 1.2).toFixed(3);
  if (id === 'rapid') s.cooldown = +(s.cooldown * 0.65).toFixed(4);
  if (id === 'spread') s.shots += 2;
  if (id === 'heavy') s.damage += 1;
  if (id === 'pierce') s.pierce += 1;
  if (id === 'glide') s.dashCdMult = +(s.dashCdMult * 0.65).toFixed(3);
  return s;
}

// Directions for N shots fanned around a base direction (radians between shots).
export function fanDirections(dir, shots, spread = 0.2) {
  if (shots <= 1) return [{ x: dir.x, z: dir.z }];
  const base = Math.atan2(dir.z, dir.x);
  return Array.from({ length: shots }, (_, i) => {
    const a = base + (i - (shots - 1) / 2) * spread;
    return { x: Math.cos(a), z: Math.sin(a) };
  });
}

// Pick two distinct items, deterministic for a given random function.
export function pickItemChoices(random = Math.random) {
  const ids = Object.keys(ITEMS);
  const a = ids.splice(Math.floor(random() * ids.length), 1)[0];
  const b = ids.splice(Math.floor(random() * ids.length), 1)[0];
  return [a, b];
}

// ---- Boss ----
export const BOSS_MAX_HP = 30;

export function bossPhase(hp, maxHp = BOSS_MAX_HP) {
  const f = hp / maxHp;
  return f > 0.6 ? 1 : f > 0.3 ? 2 : 3;
}

// ---- Dash ----
export const DASH_COOLDOWN = 1.1;
export const DASH_SECONDS = 0.16;
export const DASH_DISTANCE = 3.2;
export const DASH_IFRAMES = 0.28;

// Returns dash state {startedAt, until, nextDashAt} or null if still cooling down.
export function tryDash(now, nextDashAt, cdMult = 1) {
  if (now < nextDashAt) return null;
  return { until: now + DASH_SECONDS, nextDashAt: now + DASH_COOLDOWN * cdMult, iframesUntil: now + DASH_IFRAMES };
}

// Fraction (0..1) of the cooldown that has recharged.
export function dashReadiness(now, nextDashAt) {
  return Math.max(0, Math.min(1, 1 - (nextDashAt - now) / DASH_COOLDOWN));
}

// Combo multiplier grows with consecutive resolves inside the window, capped.
export const COMBO_WINDOW = 3.5;
export function nextCombo(combo, now, lastAt) {
  const c = now - lastAt <= COMBO_WINDOW ? combo + 1 : 1;
  return { combo: c, lastAt: now };
}
export function comboLabel(c) {
  if (c >= 12) return 'UNSTOPPABLE';
  if (c >= 8) return 'RAMPAGE';
  if (c >= 5) return 'ON FIRE';
  if (c >= 3) return 'COMBO';
  return '';
}

// ---- Followers (spared enemies can join you) ----
export const MAX_FOLLOWERS = 3;
export const FOLLOWER_CHANCE = 0.45;
export const FOLLOWER_FIRE_INTERVAL = 1.1;
export const FOLLOWER_RANGE = 7;

export function followerFromSpare(random = Math.random, current = 0, chance = FOLLOWER_CHANCE, max = MAX_FOLLOWERS) {
  return current < max && random() < chance;
}

// Orbit slot position around the player for follower i of n at time t.
export function orbitSlot(i, n, t, radius = 1.7, speed = 1.4) {
  const a = (i / Math.max(1, n)) * Math.PI * 2 + t * speed;
  return { x: Math.cos(a) * radius, z: Math.sin(a) * radius };
}

// ---- Factions & reputation ----
export const FACTION_OF = Object.freeze({
  mite: 'alien', spore: 'alien', glowbat: 'alien', brute: 'alien', cryoblob: 'alien', boss: 'alien',
  peeper: 'robot',
});

export function newReputation() { return { alien: 0, robot: 0 }; }

// Kill = -1, spare = +1 for that faction. Clamped to [-6, 6].
export function adjustReputation(rep, kind, outcome) {
  const f = FACTION_OF[kind];
  if (!f) return rep;
  const delta = outcome === 'killed' ? -1 : outcome === 'spared' ? 1 : 0;
  return { ...rep, [f]: Math.max(-6, Math.min(6, rep[f] + delta)) };
}

// Hostile factions are faster and drop less; friendly ones are calmer and drop more.
export function aggressionMultiplier(rep, kind) {
  const f = FACTION_OF[kind];
  if (!f) return 1;
  const r = rep[f];
  return +(1 - r * 0.04).toFixed(3); // -6 -> 1.24x, +6 -> 0.76x
}

export function dropChanceFor(rep, kind, base = DROP_CHANCE) {
  const f = FACTION_OF[kind];
  if (!f) return base;
  return Math.max(0.1, Math.min(0.9, base + rep[f] * 0.05));
}

export function standingLabel(value) {
  if (value <= -4) return 'HOSTILE';
  if (value <= -1) return 'WARY';
  if (value >= 4) return 'ALLIED';
  if (value >= 1) return 'FRIENDLY';
  return 'NEUTRAL';
}
