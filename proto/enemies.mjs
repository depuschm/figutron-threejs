// Drop-in Figutron enemy behaviors. Coordinates and collision tests use only x/z.
export const ENEMY_DEFS = Object.freeze({
  glowbat: Object.freeze({ speed: 2.8, scale: 1, hp: 1, spawnDepth: 2, weight: 2 }),
  brute: Object.freeze({ speed: 0.45, scale: 0.9, hp: 3, spawnDepth: 3, weight: 1 }),
});

const BAT_WINDUP = 0.5;
const BAT_DASH_SECONDS = 0.6;
const BAT_RECOVERY = 0.35;
const BAT_DASH_SPEED = 9;
const SLAM_RADIUS = 2.6;
const BRUTE_WINDUP = 0.7;
const BRUTE_COOLDOWN = 3.5;
const BOUNDS = 8.5;

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function direction(a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const length = Math.hypot(dx, dz);
  return length < 1e-6 ? { x: 0, z: 1 } : { x: dx / length, z: dz / length };
}

function move(position, vector, step, clamp) {
  position.x = clamp(position.x + vector.x * step, -BOUNDS, BOUNDS);
  position.z = clamp(position.z + vector.z * step, -BOUNDS, BOUNDS);
}

function segmentDistance(point, start, end) {
  const dx = end.x - start.x, dz = end.z - start.z;
  const lengthSquared = dx * dx + dz * dz;
  const t = lengthSquared ? Math.max(0, Math.min(1,
    ((point.x - start.x) * dx + (point.z - start.z) * dz) / lengthSquared)) : 0;
  return Math.hypot(point.x - start.x - t * dx, point.z - start.z - t * dz);
}

function setScale(root, value) {
  if (root.scale?.setScalar) root.scale.setScalar(value);
  else if (root.scale) root.scale.x = root.scale.y = root.scale.z = value;
}

function safeToHit(ctx) {
  return ctx.elapsed - ctx.roomEnteredAt >= ctx.ROOM_ENTRY_GRACE;
}

// Returns one kind for each normal-room spawn, retaining at least one mite.
// The first four slots introduce each unlocked kind; other slots are weighted.
export function pickEnemyKinds(room, rng = Math.random) {
  if (room.type !== 'Normal') return [];
  const depth = Math.max(0, room.depth);
  const count = Math.min(6, 2 + depth);
  const result = ['mite'];
  if (depth >= 1) result.push('spore');
  if (depth >= ENEMY_DEFS.glowbat.spawnDepth) result.push('glowbat');
  if (depth >= ENEMY_DEFS.brute.spawnDepth) result.push('brute');
  while (result.length < count) {
    const candidates = [
      ['mite', 4],
      ...(depth >= 1 && result.filter(kind => kind === 'spore').length < 2 ? [['spore', 2]] : []),
      ...(depth >= 2 && result.filter(kind => kind === 'glowbat').length < 2 ? [['glowbat', ENEMY_DEFS.glowbat.weight]] : []),
    ];
    let roll = rng() * candidates.reduce((sum, [, weight]) => sum + weight, 0);
    const chosen = candidates.find(([, weight]) => (roll -= weight) < 0);
    result.push(chosen ? chosen[0] : candidates.at(-1)[0]);
  }
  return result;
}

export function updateGlowbat(e, ctx) {
  const { elapsed, delta, clamp, player } = ctx;
  const pos = e.root.position;
  const scale = e.state.scale ?? ENEMY_DEFS.glowbat.scale;
  const bat = e.state.bat ??= {
    phase: 'orbit', orbitAngle: Math.atan2(pos.z - player.position.z, pos.x - player.position.x),
    orbitSign: (e.bobPhase ?? 0) % 4 < 2 ? 1 : -1,
    nextDashAt: elapsed + 2.5,
  };
  if (bat.phase === 'orbit') {
    e.model.visible = true;
    setScale(e.root, scale);
    bat.orbitAngle += bat.orbitSign * 1.15 * delta;
    const radius = 4 + Math.sin(elapsed * 2.8 + (e.bobPhase ?? 0)) * 0.85;
    const target = {
      x: player.position.x + Math.cos(bat.orbitAngle) * radius,
      z: player.position.z + Math.sin(bat.orbitAngle) * radius,
    };
    const dist = distance(pos, target);
    if (!e.knockback && dist > 0.01) move(pos, direction(pos, target), Math.min(dist, e.speed * delta), clamp);
    if (elapsed >= bat.nextDashAt && safeToHit(ctx)) {
      bat.phase = 'windup';
      bat.until = elapsed + BAT_WINDUP;
      bat.nextDashAt = elapsed + 2.5;
      ctx.sfx.telegraph();
    }
  } else if (bat.phase === 'windup') {
    // A quick cyan blink and growing silhouette make the aimable bat's dash legible.
    e.model.visible = Math.floor(elapsed * 16) % 2 === 0;
    setScale(e.root, scale * (1 + 0.22 * (1 - (bat.until - elapsed) / BAT_WINDUP)));
    if (elapsed >= bat.until) {
      bat.phase = 'dash';
      bat.until = elapsed + BAT_DASH_SECONDS;
      bat.heading = direction(pos, player.position); // Lock onto the player's current position.
      bat.hit = false;
      e.model.visible = true;
      setScale(e.root, scale);
      ctx.burst(pos, '#a7ffff', 5, 3);
    }
  } else if (bat.phase === 'dash') {
    const previous = { x: pos.x, z: pos.z };
    move(pos, bat.heading, BAT_DASH_SPEED * Math.min(delta, Math.max(0, bat.until - elapsed + delta)), clamp);
    if (!bat.hit && safeToHit(ctx) && segmentDistance(player.position, previous, pos) < 0.65) {
      bat.hit = true;
      ctx.damagePlayer();
    }
    if (elapsed >= bat.until) {
      bat.phase = 'recover';
      bat.until = elapsed + BAT_RECOVERY;
    }
  } else if (elapsed >= bat.until) {
    bat.phase = 'orbit';
    bat.orbitAngle = Math.atan2(pos.z - player.position.z, pos.x - player.position.x);
    e.model.visible = true;
    setScale(e.root, scale);
  }
}

function createSlamRing(e, ctx) {
  if (!ctx.THREE || !ctx.scene || e.slamRing) return;
  const geometry = new ctx.THREE.RingGeometry(SLAM_RADIUS - 0.09, SLAM_RADIUS, 64);
  const material = new ctx.THREE.MeshBasicMaterial({
    color: '#ff8632', side: ctx.THREE.DoubleSide, transparent: true, opacity: 0.55,
    depthWrite: false,
  });
  const ring = new ctx.THREE.Mesh(geometry, material);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(e.root.position.x, 0.045, e.root.position.z);
  ctx.scene.add(ring);
  e.slamRing = ring;
}

export function disposeEnemyEffects(e, scene) {
  if (!e.slamRing) return;
  scene.remove(e.slamRing);
  e.slamRing.geometry.dispose();
  e.slamRing.material.dispose();
  e.slamRing = null;
}

// Returns true only when the lethal damage has exhausted the brute's armor.
// Spare shots bypass armor in the host's resolveEnemyHit flow.
export function applyBruteDamage(e, damage) {
  e.hp = Math.max(0, e.hp - Math.max(0, damage));
  e.state.hp = e.hp;
  return e.hp === 0;
}

export function updateBrute(e, ctx) {
  const { elapsed, delta, player, clamp } = ctx;
  const pos = e.root.position;
  const scale = e.state.scale ?? ENEMY_DEFS.brute.scale;
  const brute = e.state.brute ??= { phase: 'approach', readyAt: elapsed };
  if (brute.phase === 'approach') {
    setScale(e.root, scale);
    if (!e.knockback && distance(pos, player.position) > 0.8) {
      move(pos, direction(pos, player.position), e.speed * delta, clamp);
    }
    if (distance(pos, player.position) <= 3.5 && elapsed >= brute.readyAt && safeToHit(ctx)) {
      brute.phase = 'windup';
      brute.until = elapsed + BRUTE_WINDUP;
      setScale(e.root, scale);
      createSlamRing(e, ctx);
      ctx.sfx.telegraph();
    }
  } else if (brute.phase === 'windup') {
    setScale(e.root, scale * (1 + 0.10 * Math.sin(elapsed * 36)));
    if (e.slamRing) {
      e.slamRing.position.x = pos.x;
      e.slamRing.position.z = pos.z;
      e.slamRing.material.opacity = 0.35 + 0.4 * (1 - Math.max(0, (brute.until - elapsed) / BRUTE_WINDUP));
    }
    if (elapsed >= brute.until) {
      brute.phase = 'approach';
      brute.readyAt = elapsed + BRUTE_COOLDOWN;
      setScale(e.root, scale);
      disposeEnemyEffects(e, ctx.scene);
      ctx.addShake(0.36, 0.3);
      ctx.burst(pos, '#ff8730', 15, 4, 0.45, 0.25);
      ctx.sfx.hit();
      if (safeToHit(ctx) && distance(pos, player.position) <= SLAM_RADIUS) ctx.damagePlayer();
    }
  }
}
