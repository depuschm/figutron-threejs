import * as THREE from 'three';
import {
  makeFloorMaterial, makeWallMaterial, mulberry32,
  createDustMotes, createRoomDecals, createFogLayer,
} from './environment.mjs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  PLAYER_BOUNDARY,
  applyContactDamage,
  clamp,
  knockbackDistance,
  movePlayer,
  planarDistance,
  resolveEnemyHit,
  rollDrop,
  endingFor,
  OVERDRIVE_SECONDS,
  tryFire,
  aimDirection,
  BASE_STATS,
  ITEMS,
  applyItem,
  fanDirections,
  pickItemChoices,
  BOSS_MAX_HP,
  bossPhase,
  followerFromSpare,
  FACTION_OF,
  newReputation,
  adjustReputation,
  aggressionMultiplier,
  dropChanceFor,
  standingLabel,
  orbitSlot,
  FOLLOWER_FIRE_INTERVAL,
  FOLLOWER_RANGE,
  tryDash,
  dashReadiness,
  DASH_SECONDS,
  DASH_DISTANCE,
  nextCombo,
  comboLabel,
  OVERDRIVE_SPEED_MULT,
} from './game-rules.mjs';
import { generateMap } from './map-gen.mjs';
import { sfx, unlockAudio, toggleMute, isMuted as audioIsMuted } from './audio.mjs';
import { initMusic, setMusicState } from './music.mjs';
import { initMenu } from './menu.mjs';
import { buildRoomShell } from './assets/cave_shell/shell.mjs';
import { biomeForRoom, applyBiome, lerpBiome } from './biomes.mjs';
import { ENEMY_DEFS, pickEnemyKinds, updateGlowbat, updateBrute, applyBruteDamage, disposeEnemyEffects } from './enemies.mjs';

const ARENA_SIZE = 20;
const PLAYER_SPEED = 5.2;
const ENEMY_SPEED = 0.6;
const ENEMY_SCALING_PER_DEPTH = 0.08;
const ROOM_ENTRY_GRACE = 1.0;
const SPORE_FIRE_INTERVAL = 3.2;
const SPORE_COUNT_IN_RING = 8;
const SPORE_SPEED = 3.2;
const SPORE_LIFETIME = 4;
const SPORE_HIT_RANGE = 0.5;
const SPORE_KEEP_MIN = 4.5;
const SPORE_KEEP_MAX = 7;
const SPORE_MOVE_SPEED = 0.7;
const PROJECTILE_SPEED = 15;
const MAX_HP = 5;
const CONTACT_RANGE = 0.8;
const INVINCIBILITY_SECONDS = 1.5;
const ENEMY_STOP_DISTANCE = 0.55;
const HIT_FLASH_SECONDS = 0.12;
const DAMAGE_FLASH_SECONDS = 0.2;
const KNOCKBACK_DISTANCE = 1.5;
const KNOCKBACK_SECONDS = 0.15;
const SPARE_COLOR = '#64e8a2';
const WALL_HEIGHT = 1.5;
const WALL_THICKNESS = 0.4;
const DOOR_WIDTH = 1.8;
const DOOR_TRIGGER_RANGE = 0.8;
const DOOR_ENTRY_INSET = 8;
const PICKUP_RANGE = 0.9;
const PICKUP_HEAL = 2;
const MAX_ROOM_ENEMIES = 6;
const BOSS_ENEMY_COUNT = 5;
const FADE_OUT_MS = 300;
const FADE_IN_MS = 600;
const MUSHROOM_COLORS = ['#44ffcc', '#66aaff', '#ff88cc', '#88ffaa'];
const ROOM_LABELS = { Start: 'START ROOM', Normal: 'COMBAT', Item: 'ITEM ROOM', Boss: 'BOSS' };
const SIDES = {
  north: { dx: 0, dy: -1, opposite: 'south' },
  south: { dx: 0, dy: 1, opposite: 'north' },
  east: { dx: 1, dy: 0, opposite: 'west' },
  west: { dx: -1, dy: 0, opposite: 'east' },
};

const mount = document.querySelector('#game');
const modeButton = document.querySelector('#weapon-toggle');
const modeLabel = document.querySelector('#weapon-mode');
const modeHint = document.querySelector('#weapon-hint');
const remainingLabel = document.querySelector('#remaining-count');
const killLabel = document.querySelector('#kill-count');
const spareLabel = document.querySelector('#spare-count');
const toast = document.querySelector('#toast');
const hpCard = document.querySelector('#hp-card');
const hpBars = [...document.querySelectorAll('#hp-bars .hp-bar')];
const hpValue = document.querySelector('#hp-value');
const failureOverlay = document.querySelector('#system-failure');
const rebootButton = document.querySelector('#reboot-button');
const transitionOverlay = document.querySelector('#transition-overlay');
const minimap = document.querySelector('#minimap');
const minimapCtx = minimap.getContext('2d');
const roomTypeLabel = document.querySelector('#room-type');
const victoryOverlay = document.querySelector('#victory');
const DROP_LIFETIME = 9;
const DROP_RANGE = 0.8;
const DROP_KINDS = {
  mercy: { color: '#64e8a2', toast: 'MERCY · +1 INTEGRITY' },
  overdrive: { color: '#ff6578', toast: 'OVERDRIVE · SPEED BOOST' },
};
const drops = [];
const sporeShots = [];
const obstacles = [];
let playerStats = { ...BASE_STATS };
const ownedItems = [];
const roomItemChoices = new Map();
let pedestals = [];
const buildLabel = document.querySelector('#build');
const bossBar = document.querySelector('#boss-bar');
const bossFill = document.querySelector('#boss-fill');
const bossNameEl = document.querySelector('#boss-name');
const particles = [];
const particleGeo = new THREE.SphereGeometry(0.08, 6, 5);

function burst(position, color, count = 10, speed = 4, life = 0.45, y = 0.6) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const up = 1 + Math.random() * 2.5;
    const mesh = new THREE.Mesh(particleGeo, new THREE.MeshBasicMaterial({ color, transparent: true }));
    mesh.position.set(position.x, y, position.z);
    const sp = speed * (0.4 + Math.random() * 0.8);
    scene.add(mesh);
    particles.push({ mesh, vx: Math.cos(a) * sp, vy: up, vz: Math.sin(a) * sp, age: 0, life: life * (0.7 + Math.random() * 0.6) });
  }
}

function updateParticles(delta) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const q = particles[i];
    q.age += delta;
    q.vy -= 9 * delta;
    q.mesh.position.x += q.vx * delta;
    q.mesh.position.y = Math.max(0.05, q.mesh.position.y + q.vy * delta);
    q.mesh.position.z += q.vz * delta;
    const t = q.age / q.life;
    q.mesh.material.opacity = Math.max(0, 1 - t);
    q.mesh.scale.setScalar(Math.max(0.05, 1 - t * 0.6));
    if (t >= 1) {
      scene.remove(q.mesh);
      q.mesh.material.dispose();
      particles.splice(i, 1);
    }
  }
}
const OBSTACLE_RADIUS = 0.9;
const SPORE_TINT = '#c8ff4a';
const SPORE_CHARGE_TIME = 0.7;
let roomEnteredAt = 0;
let overdriveUntil = 0;
let won = false;

const map = generateMap(Date.now());
const roomsById = new Map(map.rooms.map(room => [room.id, room]));
let currentRoomId = map.rooms[0].id;
const visitedRooms = new Set();
const roomEnemyStates = new Map();
const roomDecor = new Map();
const collectedItems = new Set();
let roomGroup = null;
let doors = [];
let pickup = null;
let doorsUnlocked = false;
let transitioning = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#030608');
scene.fog = new THREE.Fog('#030608', 8, 26);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 4, 80);
camera.position.set(0, 15, 10);
camera.lookAt(0, 0, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
mount.appendChild(renderer.domElement);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const ambientLight = new THREE.AmbientLight('#1a2a3a', 0.55);
scene.add(ambientLight);

const overheadFill = new THREE.DirectionalLight('#2a3850', 0.4);
overheadFill.position.set(0, 20, 0);
overheadFill.castShadow = true;
// Cover the whole 20x20 room, 2048 map, and bias against shadow acne (the shimmer that crawls while moving).
overheadFill.shadow.mapSize.set(2048, 2048);
overheadFill.shadow.camera.left = -13;
overheadFill.shadow.camera.right = 13;
overheadFill.shadow.camera.top = 13;
overheadFill.shadow.camera.bottom = -13;
overheadFill.shadow.camera.near = 5;
overheadFill.shadow.camera.far = 40;
overheadFill.shadow.bias = -0.0004;
overheadFill.shadow.normalBias = 0.04;
overheadFill.shadow.radius = 3;
scene.add(overheadFill);

const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(ARENA_SIZE, ARENA_SIZE),
  makeFloorMaterial(874),
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);
const dustMotes = createDustMotes(THREE, { count: 90, bounds: 17, seed: 874 });
scene.add(dustMotes.points);
const groundFog = createFogLayer(THREE);
scene.add(groundFog.mesh);

const player = new THREE.Group();
player.position.set(0, 0, 0);
scene.add(player);

const playerLight = new THREE.PointLight('#54dfd1', 14, 20);
playerLight.position.set(0, 2, 0);
playerLight.castShadow = false;
player.add(playerLight);

function buildPlayerBot() {
  const bot = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: '#2b8f93', metalness: 0.55, roughness: 0.38, emissive: '#06302f', emissiveIntensity: 1 });
  const dark = new THREE.MeshStandardMaterial({ color: '#10262c', metalness: 0.6, roughness: 0.45, emissive: '#02090a', emissiveIntensity: 1 });
  const glow = new THREE.MeshStandardMaterial({ color: '#9ffff2', emissive: '#54dfd1', emissiveIntensity: 2.4, metalness: 0, roughness: 0.3 });
  const add = (geo, mat, x, y, z, parent = bot) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  // hover base + glow ring
  add(new THREE.CylinderGeometry(0.36, 0.28, 0.16, 20), dark, 0, 0.3, 0);
  const ring = add(new THREE.TorusGeometry(0.34, 0.03, 8, 28), glow, 0, 0.2, 0);
  ring.rotation.x = Math.PI / 2;
  ring.name = 'hoverRing';
  // body
  add(new THREE.CapsuleGeometry(0.27, 0.3, 6, 14), metal, 0, 0.7, 0);
  add(new THREE.BoxGeometry(0.26, 0.16, 0.06), glow, 0, 0.72, 0.265);          // chest light
  add(new THREE.BoxGeometry(0.62, 0.08, 0.5), dark, 0, 0.5, 0);                // belt
  // head
  const head = new THREE.Group();
  head.position.set(0, 1.12, 0);
  head.name = 'head';
  bot.add(head);
  add(new THREE.SphereGeometry(0.25, 18, 14), metal, 0, 0, 0, head);
  add(new THREE.BoxGeometry(0.38, 0.14, 0.12), dark, 0, 0.02, 0.18, head);      // visor plate
  add(new THREE.BoxGeometry(0.07, 0.07, 0.04), glow, -0.09, 0.02, 0.245, head); // eyes
  add(new THREE.BoxGeometry(0.07, 0.07, 0.04), glow, 0.09, 0.02, 0.245, head);
  add(new THREE.CylinderGeometry(0.015, 0.015, 0.25, 6), dark, 0.1, 0.34, -0.02, head); // antenna
  add(new THREE.SphereGeometry(0.045, 8, 8), glow, 0.1, 0.48, -0.02, head);
  // shoulders + gun arm pointing forward (+z = aim direction)
  add(new THREE.SphereGeometry(0.12, 10, 8), dark, -0.33, 0.88, 0);
  add(new THREE.SphereGeometry(0.12, 10, 8), dark, 0.33, 0.88, 0);
  const gun = new THREE.Group();
  gun.position.set(0.33, 0.78, 0.05);
  gun.name = 'gun';
  bot.add(gun);
  const barrel = add(new THREE.CylinderGeometry(0.06, 0.07, 0.5, 10), dark, 0, 0, 0.25, gun);
  barrel.rotation.x = Math.PI / 2;
  add(new THREE.SphereGeometry(0.06, 8, 8), glow, 0, 0, 0.52, gun);            // muzzle
  // small left arm
  add(new THREE.CapsuleGeometry(0.06, 0.2, 4, 8), metal, -0.36, 0.7, 0.02);
  bot.scale.setScalar(1.25);
  return bot;
}

const PART_BUILDERS = {
  spread(bot, mats) {
    [-1, 1].forEach(side => {
      const pod = new THREE.Group();
      pod.position.set(side * 0.52, 0.72, 0.08);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.42, 10), mats.dark);
      body.rotation.x = Math.PI / 2; body.position.z = 0.18; pod.add(body);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), mats.orange);
      tip.position.z = 0.4; pod.add(tip);
      pod.rotation.y = side * 0.18;
      bot.add(pod);
    });
  },
  heavy(bot, mats) {
    [-1, 1].forEach(side => {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.42), mats.metal);
      plate.position.set(side * 0.46, 0.98, 0); plate.rotation.z = side * -0.25; bot.add(plate);
      const rim = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.44), mats.orange);
      rim.position.set(side * 0.46, 1.09, 0); rim.rotation.z = side * -0.25; bot.add(rim);
    });
    const gun = bot.getObjectByName('gun'); if (gun) gun.scale.setScalar(1.3);
  },
  rapid(bot, mats) {
    const gun = bot.getObjectByName('gun'); if (!gun) return;
    [0.12, 0.26, 0.4].forEach(z => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.025, 6, 14), mats.glow);
      ring.position.z = z; gun.add(ring);
    });
  },
  boots(bot, mats) {
    [-1, 1].forEach(side => {
      const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.22, 10), mats.dark);
      noz.position.set(side * 0.22, 0.2, -0.22); bot.add(noz);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.3, 8), mats.glow);
      flame.position.set(side * 0.22, 0.04, -0.22); flame.rotation.x = Math.PI; flame.name = 'thrust'; bot.add(flame);
    });
  },
  pierce(bot, mats) {
    const gun = bot.getObjectByName('gun'); if (!gun) return;
    const lance = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.55, 8), mats.glow);
    lance.rotation.x = Math.PI / 2; lance.position.z = 0.78; gun.add(lance);
  },
  glide(bot, mats) {
    [-1, 1].forEach(side => {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.3), mats.glow);
      fin.position.set(side * 0.42, 0.95, -0.28); fin.rotation.set(0.2, side * 0.5, side * -0.35); bot.add(fin);
    });
  },
  repair(bot, mats) {
    const a = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.05), mats.green);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.05), mats.green);
    [a, b].forEach(m => { m.position.set(0, 0.78, -0.3); bot.add(m); });
  },
};
const partMats = {
  dark: new THREE.MeshStandardMaterial({ color: '#10262c', metalness: 0.6, roughness: 0.45 }),
  metal: new THREE.MeshStandardMaterial({ color: '#3aa7ab', metalness: 0.6, roughness: 0.35, emissive: '#06302f' }),
  glow: new THREE.MeshStandardMaterial({ color: '#9ffff2', emissive: '#54dfd1', emissiveIntensity: 2.4 }),
  orange: new THREE.MeshStandardMaterial({ color: '#ffb36b', emissive: '#ff7a2a', emissiveIntensity: 2 }),
  green: new THREE.MeshStandardMaterial({ color: '#8dffb8', emissive: '#44ff88', emissiveIntensity: 1.8 }),
};
const attachedParts = [];
function attachPart(id) {
  const build = PART_BUILDERS[id];
  if (!build) return;
  build(playerVisual.model, partMats);
  attachedParts.push(id);
  playerVisual.model.traverse(c => { if (c.isMesh) c.castShadow = true; });
  playerVisual.model.scale.setScalar(Math.min(1.5, 1.25 + attachedParts.length * 0.04));
  const snap = playerVisual.model.getObjectByName('hoverRing');
  burst(player.position, '#ffffff', 14, 4, 0.5, 0.9);
}

const playerFallback = buildPlayerBot();
player.add(playerFallback);
const playerVisual = { model: playerFallback, flash: null };
const playerAura = new THREE.Mesh(
  new THREE.RingGeometry(0.55, 0.7, 36),
  new THREE.MeshBasicMaterial({ color: '#54dfd1', transparent: true, opacity: 0.35, depthWrite: false }),
);
playerAura.rotation.x = -Math.PI / 2;
playerAura.position.y = 0.04;
player.add(playerAura);

// Cache-bust model files: GitHub Pages lets browsers keep .glb files for ~10 min, which hid model fixes.
const ASSET_VERSION = '20261201c';
THREE.DefaultLoadingManager.setURLModifier(url => (/\.glb($|\?)/.test(url) && !url.includes('?v=') ? `${url}?v=${ASSET_VERSION}` : url));

const loader = new GLTFLoader();
const shellLoader = new GLTFLoader();

function onAssetError(path) {
  return (error) => {
    console.error(`[Figutron] Failed to load ${path} — keeping fallback geometry.`, error);
  };
}

function prepareModel(model) {
  model.traverse(n => {
    if (!n.isMesh) return;
    n.castShadow = true;
    n.receiveShadow = true;
    n.material = Array.isArray(n.material) ? n.material.map(m => m.clone()) : n.material.clone();
  });
  model.position.set(0, 0, 0);
  const box = new THREE.Box3().setFromObject(model);
  model.position.y = -box.min.y;
  return model;
}

function forEachMaterial(root, fn) {
  root.traverse(n => {
    if (!n.isMesh) return;
    (Array.isArray(n.material) ? n.material : [n.material]).forEach(fn);
  });
}

let mushroomAsset;

function loadMushroomAsset() {
  if (!mushroomAsset) {
    mushroomAsset = new Promise(resolve => {
      loader.load('./assets/mushroom.glb', gltf => resolve(gltf.scene), undefined, (error) => {
        onAssetError('./assets/mushroom.glb')(error);
        resolve(null);
      });
    });
  }
  return mushroomAsset;
}

function spawnMushroom(group, x, z, color = '#44ffcc', intensity = 6, radius = 7) {
  loadMushroomAsset().then(template => {
    if (template) {
      const mush = template.clone();
      mush.position.set(x, 0, z);
      mush.scale.set(1.4, 1.4, 1.4);
      mush.traverse(n => { if (n.isMesh) n.receiveShadow = true; });
      group.add(mush);
      return;
    }
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.18, 0.7, 8),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.8 }),
    );
    m.position.set(x, 0.35, z);
    group.add(m);
  });
  const glow = new THREE.PointLight(color, intensity, radius);
  glow.position.set(x, 1.2, z);
  group.add(glow);
}

let bossAsset;
function loadBossAsset() {
  if (!bossAsset) {
    bossAsset = new Promise(resolve => {
      loader.load('./assets/hollow-queen.glb', gltf => resolve(gltf.scene), undefined, (error) => {
        onAssetError('./assets/hollow-queen.glb')(error);
        resolve(null);
      });
    });
  }
  return bossAsset;
}

function loadAssets() {
  loader.load('./assets/cave-mite-v2.glb', (gltf) => {
    enemyTemplate = gltf.scene;
    enemies.forEach(e => { if (e.kind === 'mite') applyEnemyModel(e, prepareModel(enemyTemplate.clone())); });
  }, undefined, onAssetError('./assets/cave-mite-v2.glb'));

  const bestiaryFiles = { cryoblob: 'cryo-blob', peeper: 'rusty-peeper' };
  for (const [kind, file] of Object.entries(bestiaryFiles)) {
    loader.load(`./assets/${file}.glb`, gltf => {
      extraEnemyTemplates[kind] = gltf.scene;
      enemies.forEach(e => { if (e.kind === kind && e.root.parent) applyEnemyModel(e, prepareModel(gltf.scene.clone())); });
    }, undefined, onAssetError(`./assets/${file}.glb`));
  }

  for (const kind of ['glowbat', 'brute']) {
    loader.load(`./assets/${kind}.glb`, gltf => {
      extraEnemyTemplates[kind] = gltf.scene;
      enemies.forEach(e => {
        if (e.kind === kind && e.root.parent) applyEnemyModel(e, prepareExtraEnemyModel(gltf.scene.clone()));
      });
    }, undefined, onAssetError(`./assets/${kind}.glb`));
  }
}

let enemyTemplate = null;
const extraEnemyTemplates = {};

function prepareExtraEnemyModel(model) {
  model.traverse(n => {
    if (!n.isMesh) return;
    n.castShadow = true;
    n.receiveShadow = true;
    n.material = Array.isArray(n.material) ? n.material.map(m => m.clone()) : n.material.clone();
  });
  model.position.set(0, 0, 0);
  return model;
}
let enemies = [];

function applyEnemyModel(e, model) {
  endFlash(e);
  e.root.remove(e.model);
  e.root.add(model);
  e.model = model;
  e.baseY = model.position.y + 0.1;
  if (e.status === 'spared') tintModel(model, SPARE_COLOR);
  else if (e.kind === 'spore') tintModel(model, SPORE_TINT);
  if (e.kind === 'boss') forEachMaterial(model, m => { if (m.emissive && m.emissive.getHex() === 0) { m.emissive.set('#2a1658'); m.emissiveIntensity = 1; } });
}

function bossIntro(e) {
  const card = document.querySelector('#boss-card');
  if (card) { card.classList.remove('show'); void card.offsetWidth; card.classList.add('show'); }
  sfx.boss();
  bossBar.classList.add('visible');
  bossNameEl.textContent = 'THE HOLLOW QUEEN';
  bossFill.style.width = '100%';
  bossFill.dataset.phase = '1';
}

function createEnemy(state, index) {
  const root = new THREE.Group();
  root.position.set(state.x, 0, state.z);
  root.scale.setScalar(state.scale);
  const fallbackMesh = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.5, 1),
    new THREE.MeshStandardMaterial(state.kind === 'spore' ? { color: '#44ffcc', emissive: '#0a3a30' } : { color: '#ff5544', emissive: '#330a0a' }),
  );
  fallbackMesh.position.y = 0.5;
  fallbackMesh.castShadow = true;
  root.add(fallbackMesh);
  roomGroup.add(root);
  const e = { root, model: fallbackMesh, baseY: fallbackMesh.position.y, status: state.status, speed: state.speed, bobPhase: index * 2.1, flash: null, knockback: null, removeAt: null, kind: state.kind || 'mite', nextShotAt: elapsed + 1.5 + index * 0.7, hp: state.hp ?? 1, phase: 1, nextSummonAt: elapsed + 6, charge: null, state };
  if (e.kind === 'boss') {
    bossIntro(e);
    loadBossAsset().then(t => { if (t && e.root.parent) applyEnemyModel(e, prepareModel(t.clone())); });
  }
  if (e.kind === 'spore') {
    loadMushroomAsset().then(t => { if (t && e.root.parent) applyEnemyModel(e, prepareModel(t.clone())); });
  } else if (e.kind === 'cryoblob' || e.kind === 'peeper') {
    if (extraEnemyTemplates[e.kind]) applyEnemyModel(e, prepareModel(extraEnemyTemplates[e.kind].clone()));
  } else if (extraEnemyTemplates[e.kind]) applyEnemyModel(e, prepareExtraEnemyModel(extraEnemyTemplates[e.kind].clone()));
  else if (e.kind === 'mite' && enemyTemplate) applyEnemyModel(e, prepareModel(enemyTemplate.clone()));
  else if (e.status === 'spared') tintModel(fallbackMesh, SPARE_COLOR);
  return e;
}

const wallMaterial = makeWallMaterial(874);
const doorMaterial = new THREE.MeshStandardMaterial({ color: '#00ffcc', emissive: '#00ffcc', emissiveIntensity: 1.6 });
const biomeScene = { ambientLight, overheadFill, playerLight, floorMaterial: floor.material, wallMaterial, doorMaterial };
let currentBiome = null;
let biomeFade = null;
let activeBiome = null;

function neighborOf(room, side) {
  const { dx, dy } = SIDES[side];
  const x = room.x + dx;
  const y = room.y + dy;
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return null;
  const id = map.grid[y][x];
  if (!id) return null;
  const linked = map.connections.some(({ from, to }) =>
    (from === room.id && to === id) || (from === id && to === room.id));
  return linked ? id : null;
}

// Each side is built as if it were the north wall, then rotated into place.
function buildSide(side, open) {
  const angle = { north: 0, east: -Math.PI / 2, south: Math.PI, west: Math.PI / 2 }[side];
  const pivot = new THREE.Group();
  pivot.rotation.y = angle;
  roomGroup.add(pivot);
  if (!open) return null;
  const strip = new THREE.Mesh(new THREE.BoxGeometry(DOOR_WIDTH, 0.04, 0.5), doorMaterial);
  strip.position.set(0, 0.02, -(ARENA_SIZE / 2 - 0.3));
  strip.visible = false;
  pivot.add(strip);
  const center = new THREE.Vector3(0, 0, -(ARENA_SIZE / 2 - 0.3)).applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
  return { strip, center };
}

function randomSpawnPoint(avoid, minDistance, room = null, taken = []) {
  const blocked = room ? obstaclePositionsFor(room) : [];
  for (let attempt = 0; attempt < 40; attempt++) {
    const x = (Math.random() * 2 - 1) * 7.5;
    const z = (Math.random() * 2 - 1) * 7.5;
    if (blocked.some(o => Math.hypot(x - o.x, z - o.z) < OBSTACLE_RADIUS + 0.8)) continue;
    if (taken.some(t => Math.hypot(x - t.x, z - t.z) < 1.8)) continue;
    if (!avoid || Math.hypot(x - avoid.x, z - avoid.z) >= minDistance) return { x, z };
  }
  return { x: -avoid.x * 0.6, z: -avoid.z * 0.6 };
}

function createRoomEnemyStates(room, entry) {
  const speed = ENEMY_SPEED * (1 + Math.min(room.depth, 5) * ENEMY_SCALING_PER_DEPTH);
  if (room.type === 'Boss') {
    return [{ x: 0, z: -4.5, status: 'active', kind: 'boss', speed: ENEMY_SPEED * 0.85, scale: 3, hp: BOSS_MAX_HP }];
  }
  if (room.type !== 'Normal') return [];
  const taken = [];
  const kinds = pickEnemyKinds(room, Math.random);
  if (room.depth >= 1 && kinds.length >= 3) {
    // replace one mite with a bestiary enemy so early rooms show the factions
    const mi = kinds.indexOf('mite');
    if (mi >= 0 && Math.random() < 0.8) kinds[mi] = Math.random() < 0.5 ? 'cryoblob' : 'peeper';
    const mj = kinds.lastIndexOf('mite');
    if (mj > mi && room.depth >= 2 && Math.random() < 0.5) kinds[mj] = kinds.includes('peeper') ? 'cryoblob' : 'peeper';
  }
  return kinds.map(kind => {
    const def = ENEMY_DEFS[kind];
    const pt = randomSpawnPoint(entry, 7, room, taken);
    taken.push(pt);
    return {
      ...pt, status: 'active', kind,
      speed: (def?.speed ?? (kind === 'spore' ? SPORE_MOVE_SPEED : kind === 'cryoblob' ? 0.9 : kind === 'peeper' ? 1.1 : speed)) * aggressionMultiplier(reputation, kind),
      scale: def?.scale ?? (kind === 'spore' ? 1.7 : kind === 'cryoblob' ? 1.1 : kind === 'peeper' ? 0.95 : 1),
      hp: def?.hp ?? 1,
    };
  });
}

function getRoomDecor(roomId, biome) {
  if (!roomDecor.has(roomId)) {
    const palette = biome ? biome.mushroomColors : MUSHROOM_COLORS;
    roomDecor.set(roomId, [0, 1, 2, 3].map(i => {
      const angle = (i + 0.2 + Math.random() * 0.6) * (Math.PI / 2);
      const radius = 5 + Math.random() * 2.5;
      return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, color: palette[Math.floor(Math.random() * palette.length)] };
    }));
  }
  return roomDecor.get(roomId);
}

function makeLabel(text, sub, color) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 160;
  const g = c.getContext('2d');
  g.textAlign = 'center';
  g.fillStyle = '#f1f5f8'; g.font = '600 46px sans-serif'; g.fillText(text, 256, 64);
  g.fillStyle = color; g.font = '30px monospace'; g.fillText(sub, 256, 116);
  const tex = new THREE.CanvasTexture(c);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.scale.set(4, 1.25, 1);
  sp.renderOrder = 20;
  return sp;
}

const TAG_COLORS = { mercy: '#64e8a2', wrath: '#ff6578', neutral: '#ffd84a' };

function createPedestals(roomId) {
  if (!roomItemChoices.has(roomId)) roomItemChoices.set(roomId, pickItemChoices());
  return roomItemChoices.get(roomId).map((id, i) => {
    const item = ITEMS[id];
    const color = TAG_COLORS[item.tag];
    const orb = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.38, 1),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.8, flatShading: true }),
    );
    orb.position.set(i === 0 ? -3 : 3, 0.8, 0);
    orb.add(new THREE.PointLight(color, 5, 6));
    const label = makeLabel(item.name, item.desc, color);
    label.position.set(0, 1.6, 0);
    orb.add(label);
    roomGroup.add(orb);
    return { id, mesh: orb };
  });
}

function checkPedestals() {
  if (!pedestals.length) return;
  pedestals.forEach((pd, i) => {
    pd.mesh.position.y = 0.8 + Math.sin(elapsed * 3 + i) * 0.12;
    pd.mesh.rotation.y += 0.03;
  });
  const taken = pedestals.find(pd => planarDistance(player.position, pd.mesh.position) < PICKUP_RANGE + 0.2);
  if (!taken) return;
  collectedItems.add(currentRoomId);
  roomGroup.remove(...pedestals.map(pd => pd.mesh));
  pedestals = [];
  const item = ITEMS[taken.id];
  if (taken.id === 'repair') { playerHp = Math.min(MAX_HP, playerHp + 2); updateHp(); }
  else playerStats = applyItem(playerStats, taken.id);
  ownedItems.push(taken.id);
  attachPart(taken.id);
  buildLabel.textContent = 'BUILD · ' + ownedItems.map(id => ITEMS[id].name).join(' · ');
  buildLabel.classList.add('visible');
  sfx.item();
  burst(player.position, TAG_COLORS[item.tag], 20, 5, 0.7, 1);
  addShake(0.15, 0.15);
  showToast(`${item.name} · ${item.desc.toUpperCase()}`);
}

function createPickup() {
  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(0.35, 20, 16),
    new THREE.MeshStandardMaterial({ color: '#ffd84a', emissive: '#ffcc00', emissiveIntensity: 2 }),
  );
  orb.position.set(0, 0.7, 0);
  const light = new THREE.PointLight('#ffcc33', 6, 7);
  orb.add(light);
  roomGroup.add(orb);
  return orb;
}

function entryPosition(entry) {
  if (!entry) return { x: 0, z: 0 };
  const { dx, dy } = SIDES[entry];
  return { x: dx * DOOR_ENTRY_INSET, z: dy * DOOR_ENTRY_INSET };
}

const propCache = new Map();
function loadProp(name) {
  if (!propCache.has(name)) {
    propCache.set(name, new Promise(resolve => {
      loader.load(`./assets/${name}.glb`, gltf => resolve(gltf.scene), undefined, (error) => {
        onAssetError(`./assets/${name}.glb`)(error);
        resolve(null);
      });
    }));
  }
  return propCache.get(name);
}

function seededRng(seed) {
  let t = seed >>> 0;
  return () => { t = (t + 0x6D2B79F5) >>> 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}

function roomSeed(room) { return (room.id.length * 9301 + room.depth * 49297 + Math.floor(room.x * 233 + room.y * 977)) >>> 0; }

function weightedPick(weights, rnd) {
  const entries = Object.entries(weights).filter(([k, w]) => w > 0 && k !== 'mushroom');
  if (!entries.length) return 'stalagmite';
  const total = entries.reduce((a, [, w]) => a + w, 0);
  let roll = rnd() * total;
  for (const [k, w] of entries) { roll -= w; if (roll < 0) return k; }
  return entries[entries.length - 1][0];
}

function buildDecorProps(room, biome) {
  const rnd = seededRng(roomSeed(room) + 77);
  const n = room.type === 'Boss' ? 6 : biome.decorCount[0] - 1 + Math.floor(rnd() * (biome.decorCount[1] - biome.decorCount[0] + 2));
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 7.2 + rnd() * 1.5;
    const x = clamp(Math.cos(a) * r, -8.8, 8.8);
    const z = clamp(Math.sin(a) * r, -8.8, 8.8);
    if (Math.hypot(x, z) < 6) continue;
    if (Math.abs(x) < 2.2 || Math.abs(z) < 2.2) continue; // keep door lanes clear
    const name = room.type === 'Boss' && i < 4 ? (i % 2 ? 'pillar-ruin' : 'brazier') : weightedPick(biome.propWeights, rnd);
    const yaw = rnd() * Math.PI * 2;
    const scale = 0.9 + rnd() * 0.35;
    const group = roomGroup;
    loadProp(name).then(t => {
      if (!t || group !== roomGroup) return;
      const m = prepareModel(t.clone());
      m.position.set(x, 0, z);
      m.rotation.y = yaw;
      m.scale.setScalar(scale);
      m.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
      group.add(m);
    });
  }
}

function obstaclePositionsFor(room) {
  if (room.type !== 'Normal' || room.depth < 1) return [];
  const rnd = (() => { let t = (room.id.length * 9301 + room.depth * 49297 + Math.floor(room.x * 233 + room.y * 977)) >>> 0; return () => { t = (t * 1664525 + 1013904223) >>> 0; return t / 4294967296; }; })();
  const n = 2 + Math.floor(rnd() * 3);
  return Array.from({ length: n }, () => {
    const a = rnd() * Math.PI * 2, r = 2.5 + rnd() * 4.5;
    return { x: Math.cos(a) * r, z: Math.sin(a) * r };
  });
}

function buildObstacles(room) {
  obstacles.length = 0;
  obstaclePositionsFor(room).forEach(p => {
    const holder = new THREE.Group();
    holder.position.set(p.x, 0, p.z);
    holder.rotation.y = Math.random() * Math.PI * 2;
    const fallback = new THREE.Mesh(
      new THREE.DodecahedronGeometry(OBSTACLE_RADIUS * 0.85, 0),
      new THREE.MeshStandardMaterial({ color: '#2a3238', roughness: 0.95, flatShading: true }),
    );
    fallback.position.y = 0.55;
    fallback.castShadow = true;
    fallback.receiveShadow = true;
    holder.add(fallback);
    roomGroup.add(holder);
    const group = roomGroup;
    loadProp(['rock-a', 'rock-b', 'rock-c'][Math.floor(Math.random() * 3)]).then(t => {
      if (!t || group !== roomGroup) return;
      const m = prepareModel(t.clone());
      m.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
      holder.remove(fallback);
      holder.add(m);
    });
    obstacles.push({ x: p.x, z: p.z });
  });
}

const sharedResources = new Set();
function markShared(...items) { items.forEach(i => i && sharedResources.add(i)); }

function disposeGroup(group) {
  group.traverse(o => {
    if (o.geometry && !sharedResources.has(o.geometry) && !o.userData.keepGeometry) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    mats.forEach(m => {
      if (sharedResources.has(m)) return;
      // textures from cached GLB templates and shared canvases stay alive; only free per-instance clones
      if (m.userData && m.userData.shared) return;
      m.dispose();
    });
  });
}

function loadRoom(roomId, entry = null) {
  enemies.forEach(e => disposeEnemyEffects(e, scene));
  if (roomGroup) { scene.remove(roomGroup); disposeGroup(roomGroup); }
  projectiles.forEach(p => { scene.remove(p.mesh); p.mesh.material.dispose(); });
  projectiles.length = 0;
  drops.length = 0;
  bossBar.classList.remove('visible');
  frostPatches.forEach(f => { scene.remove(f.mesh); f.mesh.material.dispose(); f.mesh.geometry.dispose(); });
  frostPatches.length = 0;
  pedestals = [];
  sporeShots.forEach(sh => scene.remove(sh.mesh));
  sporeShots.length = 0;
  roomEnteredAt = elapsed;
  roomGroup = new THREE.Group();
  roomGroup.add(createRoomDecals(THREE, mulberry32([...roomId].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261)), 24));
  scene.add(roomGroup);

  currentRoomId = roomId;
  visitedRooms.add(roomId);
  const room = roomsById.get(roomId);
  const biome = biomeForRoom(room, map.seed);
  activeBiome = biome;
  const fromBiome = currentBiome;
  currentBiome = biome;
  if (!fromBiome) applyBiome(THREE, scene, biomeScene, biome);
  else if (fromBiome !== biome) {
    biomeFade = { from: fromBiome, to: biome, start: performance.now() };
    applyBiome(THREE, scene, biomeScene, fromBiome);
    if (fromBiome.id !== biome.id) setTimeout(() => showToast(biome.toastName), 450);
  }
  const spawn = entryPosition(entry);
  player.position.set(spawn.x, 0, spawn.z);
  buildObstacles(room);
  buildDecorProps(room, biome);

  doors = [];
  const shellDoors = {};
  for (const side of Object.keys(SIDES)) {
    const target = neighborOf(room, side);
    shellDoors[side] = Boolean(target);
    const door = buildSide(side, Boolean(target));
    if (door) doors.push({ ...door, side, target });
  }
  const shellOwner = roomGroup;
  buildRoomShell({ THREE, loader: shellLoader, roomSeed: roomId, doors: shellDoors, size: ARENA_SIZE })
    .then(shell => { if (roomGroup === shellOwner) shellOwner.add(shell); })
    .catch(error => console.error('Cave shell load failed:', error));

  getRoomDecor(roomId, biome).forEach(({ x, z, color }) => spawnMushroom(roomGroup, x, z, color, 5, 7));

  if (!roomEnemyStates.has(roomId)) roomEnemyStates.set(roomId, createRoomEnemyStates(room, spawn));
  enemies = roomEnemyStates.get(roomId)
    .filter(state => state.status !== 'killed')
    .map((state, i) => createEnemy(state, i));

  pickup = null;
  if (room.type === 'Item' && !collectedItems.has(roomId)) pedestals = createPedestals(roomId);

  doorsUnlocked = false;
  if (!enemies.some(e => e.status === 'active')) unlockDoors();

  roomTypeLabel.textContent = ROOM_LABELS[room.type];
  roomTypeLabel.dataset.type = room.type.toLowerCase();
  camera.position.set(player.position.x, 12, player.position.z + 8);
  camera.lookAt(player.position);
  updateStats();
  renderMinimap();
}

function unlockDoors() {
  doorsUnlocked = true;
  doors.forEach(door => { door.strip.visible = true; });
}

function unlockGameAudio() {
  const graph = unlockAudio();
  if (graph) initMusic(graph.ctx, graph.master);
}

function pushMusicState() {
  const room = roomsById.get(currentRoomId);
  if (!room) return;
  const active = enemies.some(e => e.status === 'active');
  const id = room.type === 'Boss' ? 'boss' : (activeBiome ? activeBiome.id : 'fungal');
  setMusicState({ biome: id, intensity: !active ? 0.25 : room.type === 'Boss' ? 1 : 0.7 });
}

function transitionToRoom(roomId, entry) {
  transitioning = true;
  sfx.door();
  keys.clear();
  firing = false;
  transitionOverlay.classList.add('active');
  setTimeout(() => loadRoom(roomId, entry), FADE_OUT_MS);
  setTimeout(() => {
    transitionOverlay.classList.remove('active');
    transitioning = false;
  }, FADE_IN_MS);
}

function checkDoors() {
  if (!doorsUnlocked) return;
  const door = doors.find(d => planarDistance(player.position, d.center) < DOOR_TRIGGER_RANGE);
  if (door) transitionToRoom(door.target, SIDES[door.side].opposite);
}

function checkPickup() {
  if (!pickup) return;
  pickup.position.y = 0.7 + Math.sin(elapsed * 3) * 0.12;
  pickup.rotation.y += 0.03;
  if (planarDistance(player.position, pickup.position) > PICKUP_RANGE) return;
  roomGroup.remove(pickup);
  pickup = null;
  collectedItems.add(currentRoomId);
  playerHp = Math.min(MAX_HP, playerHp + PICKUP_HEAL);
  updateHp();
  showToast(`REPAIR ORB · +${PICKUP_HEAL} INTEGRITY`);
}

function dropFrost(x, z) {
  const patch = new THREE.Mesh(
    new THREE.CircleGeometry(1.0, 20),
    new THREE.MeshBasicMaterial({ color: '#9fe8ff', transparent: true, opacity: 0.38, depthWrite: false }),
  );
  patch.rotation.x = -Math.PI / 2;
  patch.position.set(x, 0.03, z);
  scene.add(patch);
  frostPatches.push({ mesh: patch, x, z, expiresAt: elapsed + 6 });
  if (frostPatches.length > 14) { const old = frostPatches.shift(); scene.remove(old.mesh); old.mesh.material.dispose(); old.mesh.geometry.dispose(); }
}

function updateFrost() {
  let onFrost = false;
  for (let i = frostPatches.length - 1; i >= 0; i--) {
    const f = frostPatches[i];
    const left = f.expiresAt - elapsed;
    f.mesh.material.opacity = Math.min(0.38, left * 0.2);
    if (planarDistance(player.position, f) < 1.0) onFrost = true;
    if (left <= 0) { scene.remove(f.mesh); f.mesh.material.dispose(); f.mesh.geometry.dispose(); frostPatches.splice(i, 1); }
  }
  if (onFrost) slowUntil = elapsed + 0.25;
}

function peeperPing(e) {
  burst(e.root.position, '#7fe9ff', 14, 5, 0.6, 0.9);
  sfx.spore();
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.3, 28), new THREE.MeshBasicMaterial({ color: '#7fe9ff', transparent: true, opacity: 0.8, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(e.root.position.x, 0.1, e.root.position.z);
  scene.add(ring);
  let t = 0;
  const grow = () => {
    t += 0.06;
    ring.scale.setScalar(1 + t * 14);
    ring.material.opacity = Math.max(0, 0.8 - t);
    if (t < 0.8) requestAnimationFrame(grow); else { scene.remove(ring); ring.material.dispose(); ring.geometry.dispose(); }
  };
  grow();
  enemies.forEach(o => {
    if (o !== e && o.status === 'active' && o.kind !== 'boss' && planarDistance(o.root.position, e.root.position) < 7) o.buffUntil = elapsed + 3;
  });
}

const sporeGeo = new THREE.SphereGeometry(0.16, 10, 8);
const sporeMat = new THREE.MeshStandardMaterial({ color: '#b8ff66', emissive: '#7acc22', emissiveIntensity: 2.2 });
markShared(sporeGeo, sporeMat, wallMaterial, doorMaterial, particleGeo);

function fireSporeRing(e, count = SPORE_COUNT_IN_RING, offset = Math.random() * Math.PI) {
  sfx.spore();
  for (let i = 0; i < count; i++) {
    const a = offset + (i / count) * Math.PI * 2;
    const mesh = new THREE.Mesh(sporeGeo, sporeMat);
    mesh.position.set(e.root.position.x, 0.6, e.root.position.z);
    scene.add(mesh);
    sporeShots.push({ mesh, dir: new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), age: 0 });
  }
}

function state0(e) { return e.state.scale || 1; }

function pushOutOfObstacles(pos, radius) {
  for (const o of obstacles) {
    const dx = pos.x - o.x, dz = pos.z - o.z;
    const dist = Math.hypot(dx, dz);
    const min = OBSTACLE_RADIUS + radius;
    if (dist < min) {
      const k = dist === 0 ? 1 : min / dist;
      pos.x = o.x + (dx || 1) * k;
      pos.z = o.z + dz * k;
    }
  }
}

function updateBoss(e, delta, d) {
  const phase = bossPhase(e.hp);
  if (phase !== e.phase) {
    e.phase = phase;
    bossFill.dataset.phase = String(phase);
    sfx.boss();
    showToast(phase === 2 ? 'PHASE 2 · THE SWARM WAKES' : 'PHASE 3 · FINAL FURY');
    addShake(0.5, 0.4);
    burst(e.root.position, '#c9a8ff', 24, 6, 0.7, 1.2);
  }
  const grace = elapsed - roomEnteredAt > ROOM_ENTRY_GRACE + 0.8;
  const toPlayer = new THREE.Vector3().subVectors(player.position, e.root.position).setY(0).normalize();
  if (e.charge) {
    const c = e.charge;
    if (elapsed < c.windupEnd) {
      e.root.scale.setScalar(3 * (1 + 0.12 * Math.sin(elapsed * 40)));
    } else if (elapsed < c.end) {
      e.root.position.addScaledVector(c.dir, 10 * delta);
      e.root.scale.setScalar(3);
    } else {
      e.charge = null;
      e.root.scale.setScalar(3);
    }
  } else if (d > 3.2 && !e.knockback) {
    e.root.position.addScaledVector(toPlayer, e.speed * (1 + (phase - 1) * 0.25) * delta);
  }
  e.root.position.x = clamp(e.root.position.x, -8.3, 8.3);
  e.root.position.z = clamp(e.root.position.z, -8.3, 8.3);

  if (!grace) return;
  const interval = [0, 3.6, 2.8, 2.2][phase];
  if (elapsed >= e.nextShotAt && !e.charge) {
    const count = 8 + phase * 2;
    fireSporeRing(e, count, phase === 3 ? elapsed * 0.9 : Math.random() * Math.PI);
    e.nextShotAt = elapsed + interval;
  }
  if (phase >= 2 && elapsed >= e.nextSummonAt) {
    const alive = enemies.filter(x => x.kind === 'mite' && x.status === 'active').length;
    if (alive < 3) {
      for (let k = 0; k < 2; k++) {
        const a = Math.random() * Math.PI * 2;
        const st = { x: clamp(e.root.position.x + Math.cos(a) * 2.5, -8, 8), z: clamp(e.root.position.z + Math.sin(a) * 2.5, -8, 8), status: 'active', kind: 'mite', speed: ENEMY_SPEED * 1.1, scale: 0.9, temp: true };
        enemies.push(createEnemy(st, enemies.length));
      }
      burst(e.root.position, '#c9a8ff', 12, 4);
      updateStats();
    }
    e.nextSummonAt = elapsed + (phase === 3 ? 7 : 9);
  }
  if (phase === 3 && !e.charge && elapsed >= (e.nextChargeAt ?? 0) && d > 3) {
    e.charge = { windupEnd: elapsed + 0.8, end: elapsed + 1.5, dir: toPlayer.clone() };
    e.nextChargeAt = elapsed + 6;
    sfx.telegraph();
    showToast('INCOMING');
  }
  if (e.charge && elapsed >= e.charge.windupEnd) { /* dash direction fixed at telegraph */ }
}

function updateSporeShots(delta) {
  for (let i = sporeShots.length - 1; i >= 0; i--) {
    const sh = sporeShots[i];
    sh.age += delta;
    sh.mesh.position.addScaledVector(sh.dir, SPORE_SPEED * delta);
    const hit = planarDistance(sh.mesh.position, player.position) < SPORE_HIT_RANGE;
    if (hit) damagePlayer();
    const blocked = obstacles.some(o => planarDistance(sh.mesh.position, o) < OBSTACLE_RADIUS * 0.8);
    const out = blocked || Math.abs(sh.mesh.position.x) > 10 || Math.abs(sh.mesh.position.z) > 10;
    if (hit || out || sh.age > SPORE_LIFETIME) {
      scene.remove(sh.mesh);
      sporeShots.splice(i, 1);
    }
  }
}

function spawnDrop(kind, position) {
  if (!kind) return;
  const { color } = DROP_KINDS[kind];
  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 14, 12),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 2.2 }),
  );
  orb.position.set(position.x, 0.55, position.z);
  orb.add(new THREE.PointLight(color, 3, 4));
  roomGroup.add(orb);
  drops.push({ kind, mesh: orb, expiresAt: elapsed + DROP_LIFETIME });
}

function checkDrops() {
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i];
    d.mesh.position.y = 0.55 + Math.sin(elapsed * 4 + i) * 0.08;
    const left = d.expiresAt - elapsed;
    d.mesh.visible = left > 2 || Math.floor(elapsed * 8) % 2 === 0;
    const collected = planarDistance(player.position, d.mesh.position) < DROP_RANGE;
    if (collected) {
      if (d.kind === 'mercy') {
        playerHp = Math.min(MAX_HP, playerHp + 1);
        updateHp();
      } else {
        overdriveUntil = elapsed + OVERDRIVE_SECONDS;
      }
      sfx.pickup();
      showToast(DROP_KINDS[d.kind].toast);
    }
    if (collected || left <= 0) {
      roomGroup.remove(d.mesh);
      drops.splice(i, 1);
    }
  }
}

function showVictory() {
  if (won) return;
  won = true;
  menu.setRunning(false);
  sfx.win();
  keys.clear();
  const ending = endingFor(kills, spares);
  victoryOverlay.querySelector('#victory-title').textContent = ending.title;
  victoryOverlay.querySelector('#victory-blurb').textContent = ending.blurb;
  victoryOverlay.querySelector('#victory-kills').textContent = String(kills).padStart(2, '0');
  victoryOverlay.querySelector('#victory-spares').textContent = String(spares).padStart(2, '0');
  victoryOverlay.querySelector('#victory-rooms').textContent = `${visitedRooms.size}/${map.rooms.length}`;
  victoryOverlay.dataset.ending = ending.id;
  victoryOverlay.classList.add('visible');
  victoryOverlay.setAttribute('aria-hidden', 'false');
  victoryOverlay.querySelector('button').focus();
}

function renderMinimap() {
  const ratio = window.devicePixelRatio || 1;
  const size = 160;
  if (minimap.width !== size * ratio) {
    minimap.width = size * ratio;
    minimap.height = size * ratio;
  }
  const ctx = minimapCtx;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, size, size);
  const cell = 14;
  const gap = 2;
  const offsetX = (size - (map.width * cell + (map.width - 1) * gap)) / 2;
  const offsetY = (size - (map.height * cell + (map.height - 1) * gap)) / 2;
  const centerOf = room => ({
    x: offsetX + room.x * (cell + gap) + cell / 2,
    y: offsetY + room.y * (cell + gap) + cell / 2,
  });

  ctx.strokeStyle = '#3d5566';
  ctx.lineWidth = 2;
  for (const { from, to } of map.connections) {
    if (!visitedRooms.has(from) || !visitedRooms.has(to)) continue;
    const a = centerOf(roomsById.get(from));
    const b = centerOf(roomsById.get(to));
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  const revealed = new Set();
  for (const { from, to } of map.connections) {
    if (visitedRooms.has(from) && !visitedRooms.has(to)) revealed.add(to);
    if (visitedRooms.has(to) && !visitedRooms.has(from)) revealed.add(from);
  }

  for (const room of map.rooms) {
    const { id } = room;
    const isVisited = visitedRooms.has(id);
    if (!isVisited && !revealed.has(id)) continue;

    const { x, y } = centerOf(room);
    const left = x - cell / 2;
    const top = y - cell / 2;
    if (!isVisited) {
      ctx.strokeStyle = '#223';
      ctx.lineWidth = 1;
      ctx.strokeRect(left + 0.5, top + 0.5, cell - 1, cell - 1);
      continue;
    }

    ctx.save();
    if (id === currentRoomId) {
      ctx.shadowColor = '#00ffcc';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#00ffcc';
    } else {
      ctx.fillStyle = '#1a2a3a';
    }
    ctx.fillRect(left, top, cell, cell);
    ctx.restore();
    ctx.strokeStyle = '#334';
    ctx.lineWidth = 1;
    ctx.strokeRect(left + 0.5, top + 0.5, cell - 1, cell - 1);
    const marker = { Boss: '#ff6578', Item: '#ffd84a' }[room.type];
    if (marker && id !== currentRoomId) {
      ctx.fillStyle = marker;
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

const projectiles = [];
const mouseNdc = new THREE.Vector2(0, 0);
const aimPoint = new THREE.Vector3(0, 0, -5);
const aimRaycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let hasMouseAim = false;
let firing = false;
let nextFireAt = 0;
let shakeUntil = 0;
let hitStopUntil = 0;
let slowMoUntil = 0;
function slowMo(seconds) { slowMoUntil = performance.now() + seconds * 1000; }
function hitStop(seconds) { hitStopUntil = Math.max(hitStopUntil, performance.now() + seconds * 1000); }
let shakeMag = 0;
const reticle = new THREE.Mesh(
  new THREE.RingGeometry(0.28, 0.36, 28),
  new THREE.MeshBasicMaterial({ color: '#54dfd1', transparent: true, opacity: 0.85, depthTest: false }),
);
reticle.rotation.x = -Math.PI / 2;
reticle.renderOrder = 10;
const reticleGroup = new THREE.Group();
reticleGroup.add(reticle);
[0, 1, 2, 3].forEach(i => {
  const tick = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthTest: false }));
  tick.rotation.x = -Math.PI / 2;
  tick.rotation.z = (i * Math.PI) / 2;
  tick.position.set(Math.sin((i * Math.PI) / 2) * 0.5, 0, -Math.cos((i * Math.PI) / 2) * 0.5);
  tick.renderOrder = 11;
  reticleGroup.add(tick);
});
const reticleDot = new THREE.Mesh(new THREE.CircleGeometry(0.05, 10), new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false }));
reticleDot.rotation.x = -Math.PI / 2;
reticleDot.renderOrder = 11;
reticleGroup.add(reticleDot);
scene.add(reticleGroup);

// aim line from the player to the reticle (faint guide)
const aimLineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]);
const aimLine = new THREE.Line(aimLineGeo, new THREE.LineBasicMaterial({ color: '#54dfd1', transparent: true, opacity: 0.18, depthTest: false }));
aimLine.renderOrder = 9;
scene.add(aimLine);
let reticlePulse = 0;

function animateDashRing() {
  const ready = dashReadiness(elapsed, nextDashAt);
  dashRing.material.opacity = ready >= 1 ? 0 : 0.55;
  dashRing.material.color.set(ready >= 1 ? '#ffffff' : '#54dfd1');
  dashRing.geometry.dispose();
  dashRing.geometry = new THREE.RingGeometry(0.78, 0.86, 36, 1, 0, Math.max(0.01, ready) * Math.PI * 2);
  if (ready >= 1 && !dashRing.userData.ready) { dashRing.userData.ready = true; burst(player.position, '#ffffff', 4, 2, 0.25, 0.4); }
  if (ready < 1) dashRing.userData.ready = false;
  if (combo > 0 && elapsed - comboAt > 3.5) {
    combo = 0;
    if (comboEl) comboEl.classList.remove('visible');
  }
}

function animatePlayerBot() {
  animateDashRing();
  const bot = playerVisual.model;
  const moving = keys.has('w') || keys.has('a') || keys.has('s') || keys.has('d') || keys.has('arrowup') || keys.has('arrowdown') || keys.has('arrowleft') || keys.has('arrowright');
  bot.position.y = 0.06 + Math.sin(elapsed * 4.2) * 0.04;
  const ring = bot.getObjectByName('hoverRing');
  if (ring) ring.scale.setScalar(1 + Math.sin(elapsed * 9) * (moving ? 0.14 : 0.05));
  const head = bot.getObjectByName('head');
  if (head) head.rotation.z = Math.sin(elapsed * 2.1) * 0.05;
  const gun = bot.getObjectByName('gun');
  if (gun) gun.position.z = 0.05 - Math.max(0, (nextFireAt - elapsed) / playerStats.cooldown) * 0.12;
}

function keyboardAimDir() {
  let dx = 0, dz = 0;
  if (aimKeys.has('i')) dz -= 1;
  if (aimKeys.has('k')) dz += 1;
  if (aimKeys.has('j')) dx -= 1;
  if (aimKeys.has('l')) dx += 1;
  return dx || dz ? { x: dx, z: dz } : null;
}

function updateAim() {
  const kd = keyboardAimDir();
  if (kd) {
    const len = Math.hypot(kd.x, kd.z);
    aimPoint.set(clamp(player.position.x + (kd.x / len) * 6, -9.5, 9.5), 0, clamp(player.position.z + (kd.z / len) * 6, -9.5, 9.5));
    shoot();
  } else {
    aimRaycaster.setFromCamera(mouseNdc, camera);
    const hit = aimRaycaster.ray.intersectPlane(groundPlane, aimPoint);
    if (hit) {
      aimPoint.x = clamp(aimPoint.x, -9.5, 9.5);
      aimPoint.z = clamp(aimPoint.z, -9.5, 9.5);
    }
  }
  reticleGroup.position.set(aimPoint.x, 0.06, aimPoint.z);
  reticlePulse = Math.max(0, reticlePulse - 0.06);
  reticleGroup.scale.setScalar(1 + reticlePulse * 0.5);
  reticleGroup.rotation.y += 0.01;
  const modeColor = weaponMode === 'lethal' ? '#ff6578' : '#54dfd1';
  reticle.material.color.set(modeColor);
  aimLine.material.color.set(modeColor);
  const pos = aimLine.geometry.attributes.position;
  pos.setXYZ(0, player.position.x, 0.12, player.position.z);
  pos.setXYZ(1, aimPoint.x, 0.12, aimPoint.z);
  pos.needsUpdate = true;
  aimLine.geometry.computeBoundingSphere();
}

function addShake(mag, seconds) {
  shakeMag = Math.max(shakeMag, mag);
  shakeUntil = Math.max(shakeUntil, elapsed + seconds);
}
const projGeo = new THREE.SphereGeometry(0.17, 10, 10);
markShared(projGeo);
const projMat = new THREE.MeshBasicMaterial({ color: '#ff4444' });

let weaponMode = 'lethal';
const keys = new Set();
let kills = 0;
let spares = 0;
let playerHp = MAX_HP;
let invulnerableUntil = 0;
let dashUntil = 0;
let nextDashAt = 0;
let dashDir = new THREE.Vector3(0, 0, -1);
let combo = 0;
let comboAt = -99;
const comboEl = document.querySelector('#combo');
let reputation = newReputation();
const repLabel = document.querySelector('#reputation');
const frostPatches = [];
let slowUntil = 0;

function refreshReputation() {
  if (!repLabel) return;
  repLabel.innerHTML = `<span class="rep-alien">ALIENS · ${standingLabel(reputation.alien)}</span><span class="rep-robot">ROBOTS · ${standingLabel(reputation.robot)}</span>`;
}
const followers = [];
const followerLabel = document.querySelector('#followers');

function addFollower(fromEnemy) {
  const color = fromEnemy.kind === 'spore' ? '#b8ff66' : fromEnemy.kind === 'glowbat' ? '#7fe9ff' : '#64e8a2';
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.8, flatShading: true }));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.025, 6, 20), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7 }));
  ring.rotation.x = Math.PI / 2;
  g.add(core, ring);
  g.add(new THREE.PointLight(color, 2, 4));
  g.position.set(fromEnemy.root.position.x, 0.9, fromEnemy.root.position.z);
  scene.add(g);
  followers.push({ mesh: g, core, ring, nextShotAt: elapsed + 0.8, color, kind: fromEnemy.kind });
  burst(fromEnemy.root.position, color, 18, 4.5, 0.7, 0.9);
  sfx.item();
  showToast('FOLLOWER JOINED · ' + fromEnemy.kind.toUpperCase());
  refreshFollowerLabel();
}

function refreshFollowerLabel() {
  if (followerLabel) {
    followerLabel.textContent = followers.length ? 'ALLIES · ' + '◆'.repeat(followers.length) : '';
    followerLabel.classList.toggle('visible', followers.length > 0);
  }
}

function updateFollowers(delta) {
  followers.forEach((f, i) => {
    const slot = orbitSlot(i, followers.length, elapsed, 1.7);
    const tx = player.position.x + slot.x, tz = player.position.z + slot.z;
    f.mesh.position.x += (tx - f.mesh.position.x) * Math.min(1, delta * 6);
    f.mesh.position.z += (tz - f.mesh.position.z) * Math.min(1, delta * 6);
    f.mesh.position.y = 0.9 + Math.sin(elapsed * 3 + i) * 0.1;
    f.core.rotation.y += delta * 3;
    f.ring.rotation.z += delta * 2;
    if (elapsed >= f.nextShotAt) {
      let target = null, best = FOLLOWER_RANGE;
      enemies.forEach(e => {
        if (e.status !== 'active') return;
        const d = planarDistance(f.mesh.position, e.root.position);
        if (d < best) { best = d; target = e; }
      });
      if (target) {
        const dir = aimDirection(f.mesh.position, target.root.position);
        const proj = new THREE.Mesh(projGeo, new THREE.MeshBasicMaterial({ color: f.color }));
        proj.scale.setScalar(0.7);
        proj.position.set(f.mesh.position.x, 0.5, f.mesh.position.z);
        scene.add(proj);
        projectiles.push({ mesh: proj, dir: new THREE.Vector3(dir.x, 0, dir.z), age: 0, damage: 1, mode: weaponMode, pierce: 0, hitSet: new Set(), ally: true });
        f.nextShotAt = elapsed + FOLLOWER_FIRE_INTERVAL;
      } else f.nextShotAt = elapsed + 0.3;
    }
  });
}
const hurtFlash = document.querySelector('#hurt-flash');
const aimKeys = new Set();
const dashRing = new THREE.Mesh(
  new THREE.RingGeometry(0.78, 0.86, 36, 1, 0, Math.PI * 2),
  new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.0, depthWrite: false }),
);
dashRing.rotation.x = -Math.PI / 2;
dashRing.position.y = 0.05;
player.add(dashRing);

function registerResolve() {
  const c = nextCombo(combo, elapsed, comboAt);
  combo = c.combo;
  comboAt = c.lastAt;
  const label = comboLabel(combo);
  if (comboEl) {
    comboEl.textContent = combo >= 2 ? `x${combo} ${label}` : '';
    comboEl.classList.toggle('visible', combo >= 2);
    comboEl.classList.remove('pop');
    void comboEl.offsetWidth;
    comboEl.classList.add('pop');
  }
}

function doDash() {
  if (gameOver || won || transitioning || menu.isOpen()) return;
  const d = tryDash(elapsed, nextDashAt, playerStats.dashCdMult);
  if (!d) return;
  nextDashAt = d.nextDashAt;
  dashUntil = d.until;
  invulnerableUntil = Math.max(invulnerableUntil, d.iframesUntil);
  let dx = 0, dz = 0;
  if (keys.has('w') || keys.has('arrowup')) dz -= 1;
  if (keys.has('s') || keys.has('arrowdown')) dz += 1;
  if (keys.has('a') || keys.has('arrowleft')) dx -= 1;
  if (keys.has('d') || keys.has('arrowright')) dx += 1;
  if (dx === 0 && dz === 0) {
    const a = aimDirection(player.position, aimPoint, { x: 0, z: -1 });
    dx = a.x; dz = a.z;
  }
  const len = Math.hypot(dx, dz) || 1;
  dashDir.set(dx / len, 0, dz / len);
  sfx.dash();
  addShake(0.1, 0.1);
  burst(player.position, '#8ff5ea', 8, 3, 0.35, 0.5);
}
let gameOver = false;
let elapsed = 0;
let frameId = 0;
const clock = new THREE.Clock();

function startFlash(target, color, duration) {
  if (!target.flash) {
    const saved = [];
    forEachMaterial(target.model, m => {
      if (m.emissive) saved.push({ material: m, color: m.emissive.clone(), intensity: m.emissiveIntensity });
    });
    target.flash = { saved, until: 0 };
  }
  target.flash.saved.forEach(({ material }) => {
    material.emissive.set(color);
    material.emissiveIntensity = 1;
  });
  target.flash.until = elapsed + duration;
}

function endFlash(target) {
  if (!target.flash) return;
  target.flash.saved.forEach(({ material, color, intensity }) => {
    material.emissive.copy(color);
    material.emissiveIntensity = intensity;
  });
  target.flash = null;
}

function updateFlash(target) {
  if (target.flash && elapsed >= target.flash.until) endFlash(target);
}

function tintModel(model, color) {
  forEachMaterial(model, m => { if (m.color) m.color.set(color); });
}

function startKnockback(e, impactPoint, fallbackDir) {
  if (e.kind === 'boss') return;
  const dir = new THREE.Vector3(e.root.position.x - impactPoint.x, 0, e.root.position.z - impactPoint.z);
  if (dir.lengthSq() < 1e-6) dir.set(fallbackDir.x, 0, fallbackDir.z);
  e.knockback = { dir: dir.normalize(), time: 0, travelled: 0 };
}

function updateKnockback(e, delta) {
  const kb = e.knockback;
  if (!kb) return;
  kb.time += delta;
  const total = knockbackDistance(kb.time, KNOCKBACK_SECONDS, KNOCKBACK_DISTANCE);
  e.root.position.addScaledVector(kb.dir, total - kb.travelled);
  e.root.position.x = clamp(e.root.position.x, -PLAYER_BOUNDARY, PLAYER_BOUNDARY);
  e.root.position.z = clamp(e.root.position.z, -PLAYER_BOUNDARY, PLAYER_BOUNDARY);
  kb.travelled = total;
  if (kb.time >= KNOCKBACK_SECONDS) e.knockback = null;
}

function updateHp() {
  document.body.classList.toggle('low-hp', playerHp > 0 && playerHp <= 1);
  hpBars.forEach((bar, i) => bar.classList.toggle('empty', i >= playerHp));
  hpValue.textContent = `${playerHp}/${MAX_HP}`;
  hpCard.classList.toggle('critical', playerHp > 0 && playerHp <= 1);
  hpCard.setAttribute('aria-label', `Integrity ${playerHp} of ${MAX_HP}`);
}

function checkContactDamage() {
  if (elapsed - roomEnteredAt < ROOM_ENTRY_GRACE) return;
  const touching = enemies.some(e =>
    e.status === 'active' && !['spore', 'glowbat', 'brute', 'peeper'].includes(e.kind) && planarDistance(player.position, e.root.position) < (e.kind === 'boss' ? CONTACT_RANGE * 2.2 : CONTACT_RANGE));
  if (!touching) return;
  damagePlayer();
}

function damagePlayer() {
  if (won || gameOver) return;
  const result = applyContactDamage({ hp: playerHp, invulnerableUntil }, elapsed, INVINCIBILITY_SECONDS);
  if (!result.hit) return;
  playerHp = result.hp;
  invulnerableUntil = result.invulnerableUntil;
  startFlash(playerVisual, '#ff0000', DAMAGE_FLASH_SECONDS);
  addShake(0.35, 0.25);
  sfx.hurt();
  if (hurtFlash) { hurtFlash.classList.remove('on'); void hurtFlash.offsetWidth; hurtFlash.classList.add('on'); }
  burst(player.position, '#ff4455', 12, 4.5, 0.5, 0.7);
  updateHp();
  if (playerHp <= 0) triggerGameOver();
}

function triggerGameOver() {
  gameOver = true;
  menu.setRunning(false);
  sfx.lose();
  keys.clear();
  cancelAnimationFrame(frameId);
  failureOverlay.classList.add('visible');
  failureOverlay.setAttribute('aria-hidden', 'false');
  rebootButton.focus();
}

function setWeaponMode(mode) {
  weaponMode = mode;
  modeLabel.textContent = mode.toUpperCase();
  modeButton.classList.toggle('lethal', mode === 'lethal');
  modeButton.classList.toggle('nonlethal', mode === 'nonlethal');
  modeButton.setAttribute('aria-label', `Weapon Mode: ${mode === 'lethal' ? 'Lethal' : 'Non-lethal'}. Toggle weapon mode`);
  modeHint.textContent = mode === 'nonlethal' ? 'Impact will spare the contact.' : 'Impact is terminal.';
  projMat.color.set(mode === 'lethal' ? '#ff4444' : '#54dfd1');
}

function toggleWeaponMode() {
  setWeaponMode(weaponMode === 'lethal' ? 'nonlethal' : 'lethal');
}

function shoot() {
  if (gameOver || won || transitioning) return;
  const next = tryFire(elapsed, nextFireAt, playerStats.cooldown);
  if (next === null) return;
  nextFireAt = next;
  const aim = aimDirection(player.position, aimPoint, { x: Math.sin(player.rotation.y), z: Math.cos(player.rotation.y) });
  fanDirections(aim, playerStats.shots).forEach((dirXZ, idx) => {
    const proj = new THREE.Mesh(projGeo, projMat.clone());
    proj.position.copy(player.position);
    proj.position.y = 0.5;
    const targetDir = new THREE.Vector3(dirXZ.x, 0, dirXZ.z);
    if (idx === 0) proj.add(new THREE.PointLight(weaponMode === 'lethal' ? '#ff4444' : '#54dfd1', 2.2, 3.5));
    scene.add(proj);
    projectiles.push({ mesh: proj, dir: targetDir, age: 0, damage: playerStats.damage, mode: weaponMode, pierce: playerStats.pierce, hitSet: new Set() });
  });
  sfx.shoot(weaponMode === 'lethal');
  reticlePulse = 1;
  burst({ x: player.position.x + aim.x * 0.6, z: player.position.z + aim.z * 0.6 }, weaponMode === 'lethal' ? '#ff8866' : '#8ff5ea', 3, 2.2, 0.18, 0.5);
}

function update(delta) {
  if (transitioning) return;
  const moveDir = { x: 0, z: 0 };
  if (keys.has('w') || keys.has('arrowup'))    moveDir.z -= 1;
  if (keys.has('s') || keys.has('arrowdown'))  moveDir.z += 1;
  if (keys.has('a') || keys.has('arrowleft'))  moveDir.x -= 1;
  if (keys.has('d') || keys.has('arrowright')) moveDir.x += 1;
  if (moveDir.x !== 0 || moveDir.z !== 0) {
    const moved = movePlayer(player.position, moveDir, delta, (elapsed < overdriveUntil ? PLAYER_SPEED * OVERDRIVE_SPEED_MULT : PLAYER_SPEED) * playerStats.speedMult * (elapsed < slowUntil ? 0.55 : 1));
    if (elapsed < dashUntil) {
      const step = (DASH_DISTANCE / DASH_SECONDS) * delta;
      moved.x += dashDir.x * step;
      moved.z += dashDir.z * step;
      moved.x = clamp(moved.x, -9.4, 9.4);
      moved.z = clamp(moved.z, -9.4, 9.4);
      if (Math.random() < 0.8) burst(player.position, '#54dfd1', 1, 1.2, 0.3, 0.55);
    }
    const resolved = { x: moved.x, z: moved.z };
    pushOutOfObstacles(resolved, 0.35);
    player.position.set(resolved.x, 0, resolved.z);
  }
  updateAim();
  const faceDir = aimDirection(player.position, aimPoint, null);
  if (faceDir) player.rotation.y = Math.atan2(faceDir.x, faceDir.z);
  if (firing) shoot();
  const camTarget = new THREE.Vector3(player.position.x, 12, player.position.z + 8);
  camera.position.lerp(camTarget, 0.1);
  if (elapsed < shakeUntil) {
    const k = shakeMag * ((shakeUntil - elapsed) / 0.25);
    camera.position.x += (Math.random() - 0.5) * k;
    camera.position.z += (Math.random() - 0.5) * k;
  } else shakeMag = 0;
  camera.lookAt(player.position);

  enemies.forEach(e => {
    if (!e.root.parent) return;
    updateFlash(e);
    updateKnockback(e, delta);
    if (e.removeAt !== null) {
      const left = Math.max(0, e.removeAt - elapsed) / KNOCKBACK_SECONDS;
      e.root.scale.setScalar(Math.max(0.05, left) * (e.state.scale || 1));
    }
    if (e.removeAt !== null && elapsed >= e.removeAt) {
      disposeEnemyEffects(e, scene);
      endFlash(e);
      roomGroup.remove(e.root);
      return;
    }
    if (e.status !== 'active') return;
    const arrive = clamp((elapsed - roomEnteredAt) / ROOM_ENTRY_GRACE, 0, 1);
    if (arrive < 1 && e.kind !== 'boss') {
      e.root.scale.setScalar(Math.max(0.05, arrive) * (e.state.scale || 1));
      if (!e.arrived && arrive > 0.05) { e.arrived = true; burst(e.root.position, e.kind === 'spore' ? '#b8ff66' : '#ffd88a', 6, 2.2, 0.4, 0.4); }
    }
    const d = player.position.distanceTo(e.root.position);
    if (e.kind === 'boss') {
      updateBoss(e, delta, d);
    } else if (e.kind === 'cryoblob') {
      if (!e.knockback) {
        const hop = Math.max(0, Math.sin(elapsed * 3.2 + e.bobPhase));
        const toP = new THREE.Vector3().subVectors(player.position, e.root.position).setY(0).normalize();
        e.root.position.addScaledVector(toP, e.speed * (0.25 + hop * 1.6) * delta);
        e.model.position.y = e.baseY + hop * 0.5;
        if (hop < 0.08 && elapsed - (e.lastFrostAt || 0) > 0.7 && elapsed - roomEnteredAt > ROOM_ENTRY_GRACE) {
          e.lastFrostAt = elapsed;
          dropFrost(e.root.position.x, e.root.position.z);
        }
      }
    } else if (e.kind === 'peeper') {
      if (!e.knockback) {
        const a = elapsed * 0.9 + e.bobPhase;
        const tx = player.position.x + Math.cos(a) * 4.8, tz = player.position.z + Math.sin(a) * 4.8;
        e.root.position.x += (clamp(tx, -8.4, 8.4) - e.root.position.x) * Math.min(1, delta * e.speed * 1.6);
        e.root.position.z += (clamp(tz, -8.4, 8.4) - e.root.position.z) * Math.min(1, delta * e.speed * 1.6);
        e.model.position.y = e.baseY + 0.7 + Math.sin(elapsed * 5 + e.bobPhase) * 0.08;
      }
      if (elapsed >= (e.nextPingAt ?? elapsed + 2 + e.bobPhase * 0.3) && elapsed - roomEnteredAt > ROOM_ENTRY_GRACE) {
        e.nextPingAt = elapsed + 3.2;
        peeperPing(e);
      } else if (e.nextPingAt === undefined) e.nextPingAt = elapsed + 2 + e.bobPhase * 0.3;
    } else if (e.kind === 'glowbat') {
      updateGlowbat(e, { player, delta, elapsed, clamp, damagePlayer, addShake, burst, sfx, THREE, scene, roomEnteredAt, ROOM_ENTRY_GRACE });
    } else if (e.kind === 'brute') {
      updateBrute(e, { player, delta, elapsed, clamp, damagePlayer, addShake, burst, sfx, THREE, scene, roomEnteredAt, ROOM_ENTRY_GRACE });
    } else if (e.kind === 'spore') {
      if (!e.knockback) {
        const toPlayer = new THREE.Vector3().subVectors(player.position, e.root.position).setY(0).normalize();
        if (d < SPORE_KEEP_MIN) e.root.position.addScaledVector(toPlayer, -e.speed * delta);
        else if (d > SPORE_KEEP_MAX) e.root.position.addScaledVector(toPlayer, e.speed * delta);
        e.root.position.x = clamp(e.root.position.x, -8.5, 8.5);
        e.root.position.z = clamp(e.root.position.z, -8.5, 8.5);
      }
      if (elapsed >= e.nextShotAt && elapsed - roomEnteredAt > ROOM_ENTRY_GRACE) {
        fireSporeRing(e);
        e.nextShotAt = elapsed + SPORE_FIRE_INTERVAL;
      }
    } else if (d > ENEMY_STOP_DISTANCE && !e.knockback) {
      const dir = new THREE.Vector3().subVectors(player.position, e.root.position).normalize();
      e.root.position.addScaledVector(dir, e.speed * (e.buffUntil > elapsed ? 1.6 : 1) * delta);
    }
    if (!(e.kind === 'glowbat' && e.state.bat?.phase === 'dash')) pushOutOfObstacles(e.root.position, 0.3);
    e.model.position.y = e.baseY + Math.sin(Date.now() * 0.005 + e.bobPhase) * 0.1;
    if (e.kind === 'spore') {
      const charge = clamp(1 - (e.nextShotAt - elapsed) / SPORE_CHARGE_TIME, 0, 1);
      e.root.scale.setScalar(state0(e) * (1 + charge * 0.22));
    }
  });

  updateFlash(playerVisual);
  animatePlayerBot();
  updateParticles(delta);
  updateFollowers(delta);
  updateFrost();
  const blinking = elapsed < invulnerableUntil && playerHp > 0;
  playerVisual.model.visible = !blinking || Math.floor(elapsed * 14) % 2 === 0;
  checkContactDamage();
  checkPickup();
  checkPedestals();
  checkDrops();

  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.age += delta;
    p.mesh.position.addScaledVector(p.dir, PROJECTILE_SPEED * delta);
    for (const e of enemies) {
      if (e.status !== 'active' || (p.hitSet && p.hitSet.has(e))) continue;
      const hitRadius = e.kind === 'boss' ? 1.9 : e.kind === 'brute' ? 0.85 : 0.7;
      if (planarDistance(p.mesh.position, e.root.position) < hitRadius) {
        if (e.kind === 'boss') {
          e.hp -= p.damage || 1;
          sfx.hit();
          bossFill.style.width = `${Math.max(0, (e.hp / BOSS_MAX_HP) * 100)}%`;
          startFlash(e, '#ffffff', HIT_FLASH_SECONDS);
          burst(p.mesh.position, '#c9a8ff', 5, 3, 0.3, 0.8);
          p.age = 100;
          if (e.hp > 0) break;
          bossFill.style.width = '0%';
          hitStop(0.25);
          slowMo(1.4);
          addShake(0.7, 0.5);
          enemies.forEach(x => {
            if (x !== e && x.status === 'active') {
              x.status = 'killed'; x.state.status = 'killed'; x.removeAt = elapsed + 0.2;
              kills++;
              burst(x.root.position, '#c9a8ff', 8, 4);
            }
          });
          sporeShots.forEach(sh => { burst(sh.mesh.position, '#b8ff66', 2, 2, 0.3, 0.6); scene.remove(sh.mesh); });
          sporeShots.length = 0;
          invulnerableUntil = Math.max(invulnerableUntil, elapsed + 3);
          burst(e.root.position, '#ffffff', 40, 8, 0.9, 1.5);
        }
        const shotMode = p.mode || weaponMode;
        if (e.kind === 'brute' && shotMode === 'lethal') {
          if (!applyBruteDamage(e, p.damage || 1)) {
            sfx.hit();
            startFlash(e, '#ffffff', HIT_FLASH_SECONDS);
            burst(p.mesh.position, '#ff8730', 6, 3, 0.3, 0.6);
            p.age = 100;
            break;
          }
        }
        const outcome = resolveEnemyHit(e, shotMode);
        disposeEnemyEffects(e, scene);
        e.model.visible = true;
        e.root.scale.setScalar(e.state.scale || 1);
        e.state.status = outcome;
        if (outcome === 'killed') {
          e.removeAt = elapsed + KNOCKBACK_SECONDS;
          kills++;
          registerResolve();
          hitStop(0.045);
          addShake(0.22, 0.2);
          sfx.kill();
        } else {
          tintModel(e.model, SPARE_COLOR);
          spares++;
          registerResolve();
          sfx.spare();
          if (followerFromSpare(Math.random, followers.length) && e.kind !== 'boss') addFollower(e);
        }
        burst(e.root.position, outcome === 'killed' ? '#ff6578' : SPARE_COLOR, outcome === 'killed' ? 16 : 10, outcome === 'killed' ? 5 : 3);
        reputation = adjustReputation(reputation, e.kind, outcome);
        refreshReputation();
        spawnDrop(rollDrop(outcome, Math.random, dropChanceFor(reputation, e.kind)), e.root.position);
        startFlash(e, '#ffffff', HIT_FLASH_SECONDS);
        startKnockback(e, p.mesh.position, p.dir);
        p.hitSet.add(e);
        updateStats();
        if (p.pierce > 0 && e.kind !== 'brute') { p.pierce--; continue; }
        p.age = 100;
        break;
      }
    }
    if (obstacles.some(o => planarDistance(p.mesh.position, o) < OBSTACLE_RADIUS * 0.8)) {
      burst(p.mesh.position, '#9fb3c4', 4, 2.5, 0.25, 0.5);
      p.age = 100;
    }
    if (p.age > 2) {
      scene.remove(p.mesh);
      p.mesh.material.dispose();
      projectiles.splice(i, 1);
    }
  }

  updateSporeShots(delta);
  checkDoors();
}

let toastTimer = 0;

function showToast(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 3500);
}

function updateStats() {
  const remaining = enemies.filter(e => e.status === 'active').length;
  remainingLabel.textContent = remaining.toString().padStart(2, '0');
  killLabel.textContent = kills.toString().padStart(2, '0');
  spareLabel.textContent = spares.toString().padStart(2, '0');
  pushMusicState();
  if (remaining === 0 && !doorsUnlocked) {
    unlockDoors();
    const isBoss = roomsById.get(currentRoomId).type === 'Boss';
    sfx.clear();
    showToast(isBoss ? 'SECTOR CLEARED · BOSS RESOLVED' : 'ROOM CLEAR · DOORS OPEN');
    if (isBoss) setTimeout(showVictory, 1800);
  }
}

function animate() {
  frameId = requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.1) * (performance.now() < slowMoUntil ? 0.3 : 1);
  if (menu.isOpen() || performance.now() < hitStopUntil) { renderer.render(scene, camera); return; }
  elapsed += delta;
  if (biomeFade) {
    const t = Math.min(1, (performance.now() - biomeFade.start) / 700);
    applyBiome(THREE, scene, biomeScene, lerpBiome(biomeFade.from, biomeFade.to, t));
    if (t === 1) biomeFade = null;
  }
  dustMotes.update(elapsed);
  groundFog.update(elapsed);
  update(delta);
  renderer.render(scene, camera);
}

window.addEventListener('keydown', e => {
  unlockGameAudio();
  const k = e.key.toLowerCase();
  if (e.key === 'Shift') { doDash(); return; }
  if (k === 'm') { const muted = toggleMute(); setMusicState({ muted }); showToast(muted ? 'SOUND OFF' : 'SOUND ON'); return; }
  if (gameOver || won) {
    if (e.key === ' ') e.preventDefault();
    if (k === 'r') window.location.reload();
    return;
  }
  keys.add(k);
  if ('ijkl'.includes(k) && k.length === 1) aimKeys.add(k);
  if (k === 'q' && !e.repeat) toggleWeaponMode();
  if (e.key === ' ') { e.preventDefault(); firing = true; shoot(); }
});
window.addEventListener('keyup', e => {
  keys.delete(e.key.toLowerCase());
  aimKeys.delete(e.key.toLowerCase());
  if (e.key === ' ') firing = false;
});
window.addEventListener('mousemove', e => {
  mouseNdc.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouseNdc.y = -(e.clientY / window.innerHeight) * 2 + 1;
  hasMouseAim = true;
});
mount.addEventListener('contextmenu', e => { e.preventDefault(); doDash(); });
mount.addEventListener('mousedown', e => {
  unlockGameAudio(); if (e.button === 0) { firing = true; shoot(); } });
window.addEventListener('mouseup', e => { if (e.button === 0) firing = false; });
window.addEventListener('blur', () => { firing = false; });
modeButton.addEventListener('click', () => {
  if (gameOver) return;
  toggleWeaponMode();
  modeButton.blur();
});
rebootButton.addEventListener('click', () => window.location.reload());

window.__figutronDebug = {
  scene, player, playerVisual, map, visitedRooms,
  get enemies() { return enemies; },
  get doors() { return doors; },
  get currentRoomId() { return currentRoomId; },
  get currentRoom() { return roomsById.get(currentRoomId); },
  get hp() { return playerHp; },
  get gameOver() { return gameOver; },
  get won() { return won; },
  get drops() { return drops; },
  get sporeShots() { return sporeShots; },
  get obstacles() { return obstacles; },
  get aimPoint() { return aimPoint; },
  get stats() { return playerStats; },
  get reputation() { return reputation; },
  get followers() { return followers; },
  addFollower,
  get attachedParts() { return attachedParts; },
  attachPart,
  get projectiles() { return projectiles; },
  get combo() { return combo; },
  doDash,
  get biome() { return activeBiome; },
  get pedestals() { return pedestals; },
  get ownedItems() { return ownedItems; },
  setAim: (x, z) => { aimPoint.set(x, 0, z); },
  showVictory,
  counts: () => ({ kills, spares }),
  loadRoom,
};

const menu = initMenu({
  onStart: () => { unlockGameAudio(); keys.clear(); firing = false; clock.getDelta(); },
  onResume: () => { keys.clear(); firing = false; clock.getDelta(); },
  onRestart: () => window.location.reload(),
  onToggleMute: () => toggleMute(),
  getBuildList: () => ownedItems.map(id => ITEMS[id].name),
  isMuted: () => audioIsMuted(),
});
menu.showTitle();
refreshReputation();

loadAssets();
loadRoom(currentRoomId);
updateHp();
animate();
