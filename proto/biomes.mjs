// Data-only palette definitions: no runtime Three.js dependency.
export const BIOMES = {
  fungal: {
    id: 'fungal', name: 'Fungal Grotto', background: '#030b0d', fog: { color: '#0a1d20', near: 8, far: 26 },
    ambient: { color: '#246355', intensity: 0.68 }, fill: { color: '#317c83', intensity: 0.48 },
    playerLightColor: '#54dfd1', floorColor: '#0e1918', wallColor: '#324c4b', doorColor: '#00ffcc',
    mushroomColors: ['#44ffcc', '#66aaff', '#88ffaa', '#b0ff74'],
    propWeights: { stalagmite: 3, 'crystal-cluster': 0, 'bone-pile': 0, 'pillar-ruin': 0, brazier: 0, mushroom: 9 },
    decorCount: [4, 6], enemyMix: { mite: 4, spore: 2 },
    music: { droneFreqs: [55, 55.7, 82.4], filterFreq: 260, dripChance: 0.8 },
    toastName: 'FUNGAL GROTTO', accent: '#44ffcc',
    surface: { floorRoughness: 0.9, floorMetalness: 0.1, wallRoughness: 0.85, wallMetalness: 0.1 },
  },
  crystal: {
    id: 'crystal', name: 'Glass Caverns', background: '#0b1027', fog: { color: '#1b2753', near: 10, far: 30 },
    ambient: { color: '#a2c8ff', intensity: 0.86 }, fill: { color: '#b7a4ff', intensity: 0.78 },
    playerLightColor: '#9ce9ff', floorColor: '#203452', wallColor: '#566b98', doorColor: '#b2a4ff',
    mushroomColors: ['#8feaff', '#c6b0ff', '#6ec4ff', '#b1edff'],
    propWeights: { stalagmite: 1, 'crystal-cluster': 12, 'bone-pile': 0, 'pillar-ruin': 0, brazier: 0, mushroom: 1 },
    decorCount: [5, 8], enemyMix: { mite: 3, spore: 3 },
    music: { droneFreqs: [73.4, 110, 147], filterFreq: 950, dripChance: 0.65 },
    toastName: 'GLASS CAVERNS', accent: '#a7dfff',
    surface: { floorRoughness: 0.32, floorMetalness: 0.3, wallRoughness: 0.24, wallMetalness: 0.32 },
  },
  bone: {
    id: 'bone', name: 'Ossuary', background: '#1c1610', fog: { color: '#352a1f', near: 7, far: 23 },
    ambient: { color: '#a69a80', intensity: 0.5 }, fill: { color: '#ffad62', intensity: 0.52 },
    playerLightColor: '#ffc275', floorColor: '#443a2e', wallColor: '#777165', doorColor: '#e5a65c',
    mushroomColors: ['#d0ba90', '#dcd3ba', '#ad977b', '#f4be79'],
    propWeights: { stalagmite: 0, 'crystal-cluster': 0, 'bone-pile': 10, 'pillar-ruin': 6, brazier: 3, mushroom: 0 },
    decorCount: [4, 7], enemyMix: { mite: 5, spore: 1 },
    music: { droneFreqs: [46.2, 69.3, 92.5], filterFreq: 360, dripChance: 0.22 },
    toastName: 'OSSUARY', accent: '#f1b568',
    surface: { floorRoughness: 0.96, floorMetalness: 0.02, wallRoughness: 0.94, wallMetalness: 0.02 },
  },
  ember: {
    id: 'ember', name: 'Ember Fault', background: '#160608', fog: { color: '#3a0d10', near: 5, far: 19 },
    ambient: { color: '#6b1f22', intensity: 0.32 }, fill: { color: '#ff572b', intensity: 0.55 },
    playerLightColor: '#ff683c', floorColor: '#321214', wallColor: '#58262a', doorColor: '#ff8135',
    mushroomColors: ['#ff793d', '#ffb349', '#ff4d45', '#e35a30'],
    propWeights: { stalagmite: 3, 'crystal-cluster': 0, 'bone-pile': 1, 'pillar-ruin': 2, brazier: 10, mushroom: 0 },
    decorCount: [5, 8], enemyMix: { mite: 2, spore: 5 },
    music: { droneFreqs: [41.2, 61.7, 82.4], filterFreq: 190, dripChance: 0.05 },
    toastName: 'EMBER FAULT', accent: '#ff7038',
    surface: { floorRoughness: 0.79, floorMetalness: 0.12, wallRoughness: 0.88, wallMetalness: 0.07 },
  },
};

const clamp01 = value => Math.min(1, Math.max(0, value));
const mixNumber = (a, b, t) => a + (b - a) * t;
function mixColor(a, b, t) {
  const channel = offset => Math.round(mixNumber(parseInt(a.slice(offset, offset + 2), 16), parseInt(b.slice(offset, offset + 2), 16), t))
    .toString(16).padStart(2, '0');
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}
function depthBiome(depth) {
  if (depth < 2) return BIOMES.fungal;
  if (depth === 2) return BIOMES.crystal;
  if (depth < 5) return BIOMES.bone;
  return BIOMES.ember;
}
function seededTint(room, mapSeed) {
  const key = `${String(mapSeed)}:${room.id}:${room.x},${room.y}`;
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  return 0.22 + ((hash >>> 0) % 12) / 100;
}

// Boss uses the previous depth's palette; visitation order cannot change its appearance.
export function biomeForRoom(room, mapSeed) {
  if (room.type !== 'Boss') return depthBiome(room.depth);
  const base = depthBiome(Math.max(0, room.depth - 1));
  const tint = seededTint(room, mapSeed);
  const shade = color => mixColor(mixColor(color, '#45305d', tint), '#080513', 0.24);
  return {
    ...base, id: 'boss', baseBiomeId: base.id, name: `${base.name} · Boss`,
    background: shade(base.background),
    fog: { ...base.fog, color: shade(base.fog.color), near: base.fog.near * 0.85, far: base.fog.far * 0.86 },
    ambient: { color: shade(base.ambient.color), intensity: base.ambient.intensity * 0.75 },
    fill: { color: shade(base.fill.color), intensity: base.fill.intensity * 0.8 },
    playerLightColor: shade(base.playerLightColor), floorColor: shade(base.floorColor),
    wallColor: shade(base.wallColor), doorColor: shade(base.doorColor),
    mushroomColors: base.mushroomColors.map(shade),
    propWeights: { ...base.propWeights }, decorCount: [...base.decorCount], enemyMix: { ...base.enemyMix },
    music: { ...base.music, droneFreqs: base.music.droneFreqs.map(freq => freq * 0.9), filterFreq: base.music.filterFreq * 0.8 },
    toastName: `BOSS · ${base.toastName}`, accent: shade(base.accent), surface: { ...base.surface },
  };
}

// Pure snapshot: compute from fixed endpoints each frame during a timed transition.
export function lerpBiome(a, b, t) {
  const alpha = clamp01(t);
  if (alpha === 0) return a;
  if (alpha === 1) return b;
  const numbers = (left, right) => Object.fromEntries(Object.keys(left).map(key => [key, mixNumber(left[key], right[key], alpha)]));
  return {
    id: alpha < 0.5 ? a.id : b.id, name: alpha < 0.5 ? a.name : b.name,
    background: mixColor(a.background, b.background, alpha),
    fog: { color: mixColor(a.fog.color, b.fog.color, alpha), near: mixNumber(a.fog.near, b.fog.near, alpha), far: mixNumber(a.fog.far, b.fog.far, alpha) },
    ambient: { color: mixColor(a.ambient.color, b.ambient.color, alpha), intensity: mixNumber(a.ambient.intensity, b.ambient.intensity, alpha) },
    fill: { color: mixColor(a.fill.color, b.fill.color, alpha), intensity: mixNumber(a.fill.intensity, b.fill.intensity, alpha) },
    playerLightColor: mixColor(a.playerLightColor, b.playerLightColor, alpha),
    floorColor: mixColor(a.floorColor, b.floorColor, alpha), wallColor: mixColor(a.wallColor, b.wallColor, alpha),
    doorColor: mixColor(a.doorColor, b.doorColor, alpha), accent: mixColor(a.accent, b.accent, alpha),
    mushroomColors: b.mushroomColors.map((color, i) => mixColor(a.mushroomColors[i] ?? a.mushroomColors.at(-1) ?? a.accent, color, alpha)),
    propWeights: numbers(a.propWeights, b.propWeights),
    decorCount: a.decorCount.map((count, i) => Math.round(mixNumber(count, b.decorCount[i], alpha))),
    enemyMix: numbers(a.enemyMix, b.enemyMix),
    music: { droneFreqs: b.music.droneFreqs.map((freq, i) => mixNumber(a.music.droneFreqs[i] ?? freq, freq, alpha)), filterFreq: mixNumber(a.music.filterFreq, b.music.filterFreq, alpha), dripChance: mixNumber(a.music.dripChance, b.music.dripChance, alpha) },
    toastName: alpha < 0.5 ? a.toastName : b.toastName,
    surface: numbers(a.surface, b.surface),
  };
}

// lerp blends from current scene state; use lerpBiome(start, end, elapsed/duration) for fixed-duration fades.
export function applyBiome(THREE, scene, { ambientLight, overheadFill, playerLight, floorMaterial, wallMaterial, doorMaterial }, biome, { lerp = 1 } = {}) {
  const t = clamp01(lerp);
  const color = (target, value) => target.lerp(new THREE.Color(value), t);
  if (!scene.background?.isColor) scene.background = new THREE.Color(biome.background);
  else color(scene.background, biome.background);
  if (!scene.fog || !scene.fog.isFog) scene.fog = new THREE.Fog(biome.fog.color, biome.fog.near, biome.fog.far);
  else {
    color(scene.fog.color, biome.fog.color);
    scene.fog.near = mixNumber(scene.fog.near, biome.fog.near, t);
    scene.fog.far = mixNumber(scene.fog.far, biome.fog.far, t);
  }
  color(ambientLight.color, biome.ambient.color);
  ambientLight.intensity = mixNumber(ambientLight.intensity, biome.ambient.intensity, t);
  color(overheadFill.color, biome.fill.color);
  overheadFill.intensity = mixNumber(overheadFill.intensity, biome.fill.intensity, t);
  color(playerLight.color, biome.playerLightColor);
  color(floorMaterial.color, biome.floorColor);
  color(wallMaterial.color, biome.wallColor);
  color(doorMaterial.color, biome.doorColor);
  if (doorMaterial.emissive) color(doorMaterial.emissive, biome.doorColor);
  for (const [material, prefix] of [[floorMaterial, 'floor'], [wallMaterial, 'wall']]) {
    material.roughness = mixNumber(material.roughness, biome.surface[`${prefix}Roughness`], t);
    material.metalness = mixNumber(material.metalness, biome.surface[`${prefix}Metalness`], t);
  }
}
