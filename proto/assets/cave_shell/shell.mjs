// Static, visual-only cave dressing. Collision/door transitions remain game-owned.
const filenames = [
  'wall-segment', 'wall-corner', 'wall-door-post', 'rim-rocks',
  'floor-tile-a', 'floor-tile-b', 'floor-tile-c',
  'floor-hole', 'stalactite-a', 'stalactite-b',
];
const templatesByLoader = new WeakMap();

function hashSeed(input) {
  const text = String(input);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed) {
  return () => {
    let t = (seed += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function getTemplates(loader) {
  if (!templatesByLoader.has(loader)) {
    const loaded = Promise.all(filenames.map(async name => {
      const url = new URL(`./${name}.glb`, import.meta.url).href;
      const gltf = await loader.loadAsync(url);
      return [name, gltf.scene];
    })).then(entries => new Map(entries));
    templatesByLoader.set(loader, loaded);
    loaded.catch(() => templatesByLoader.delete(loader));
  }
  return templatesByLoader.get(loader);
}

export async function buildRoomShell({ THREE, loader, roomSeed, doors, size = 20 }) {
  if (!(size > 0) || !Number.isFinite(size)) throw new RangeError('size must be positive');
  const templates = await getTemplates(loader);
  const rng = mulberry32(hashSeed(roomSeed));
  const group = new THREE.Group();
  group.name = 'room-shell';
  const half = size / 2;
  const edge = half - 0.25;

  function add(name, parent, x, y, z, angle = 0) {
    const instance = templates.get(name).clone(true);
    instance.position.set(x, y, z);
    instance.rotation.y = angle;
    instance.traverse(child => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        // Thin emissive veins/runes lie almost flush with their host mesh: bias them toward the camera.
        const m = child.material;
        if (m && !Array.isArray(m) && m.emissive && m.emissive.getHex() !== 0) {
          child.material = m.clone();
          child.material.polygonOffset = true;
          child.material.polygonOffsetFactor = -2;
          child.material.polygonOffsetUnits = -2;
        }
      }
    });
    parent.add(instance);
    return instance;
  }

  // Build each wall in north-local coordinates; remove the central 1.8m for doors.
  const sides = { north: 0, east: -Math.PI / 2, south: Math.PI, west: Math.PI / 2 };
  for (const [side, angle] of Object.entries(sides)) {
    const pivot = new THREE.Group();
    pivot.rotation.y = angle;
    pivot.name = `shell-${side}`;
    group.add(pivot);
    const open = Boolean(doors?.[side]);
    const sectionLength = open ? (size - 1.8) / 8 : size / 10;
    const sectionCount = open ? 8 : 10;
    for (let i = 0; i < sectionCount; i++) {
      const center = open
        ? (i < 4 ? -half + (i + 0.5) * sectionLength : 0.9 + (i - 3.5) * sectionLength)
        : -half + (i + 0.5) * sectionLength;
      const segment = add('wall-segment', pivot, center, 0, -edge);
      segment.scale.x = sectionLength / 2;
    }
    if (open) {
      add('wall-door-post', pivot, -1.15, 0, -edge - 0.01);
      add('wall-door-post', pivot, 1.15, 0, -edge - 0.01);
    }
  }

  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      add('wall-corner', group, x * (half - 0.47), 0, z * (half - 0.47));
      add('rim-rocks', group, x * (half + 0.40), 0, z * (half + 0.40),
        (x === z ? 0 : Math.PI / 2) + (rng() - 0.5) * 0.35);
    }
  }

  // Deliberately sparse so the underlying 20x20 gameplay floor stays readable.
  const tileSites = [
    [-6.8, -4.5], [-3.7, -6.5], [3.6, -6.4], [6.9, -3.9],
    [-6.8, 1.9], [-3.9, 5.5], [3.8, 5.7], [6.7, 2.1],
  ];
  for (const [x, z] of tileSites) {
    const variant = 'abc'[Math.floor(rng() * 3)];
    const tile = add(`floor-tile-${variant}`, group,
      x * size / 20 + (rng() - 0.5) * 0.35, 0.02,
      z * size / 20 + (rng() - 0.5) * 0.35, Math.floor(rng() * 4) * Math.PI / 2);
    tile.scale.setScalar(size / 20);
  }
  add('floor-hole', group, -6.9 * size / 20, 0.03, -7.1 * size / 20);

  // Ceiling fragments sit along the north edge; hanging origin is y=4.
  for (const [i, x] of [-6.5, -0.9, 4.7].entries()) {
    add(i === 1 ? 'stalactite-b' : 'stalactite-a', group,
      x * size / 20 + (rng() - 0.5) * 0.45, 4 * size / 20,
      -(half - 0.75) + rng() * 0.25, rng() * Math.PI * 2);
  }
  return group;
}
