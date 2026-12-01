import * as THREE from 'three';

const SIZE = 512;
const CELL = 128;
const TILE = { dust: 0, bones: 1, cracks: 2, puddle: 3, moss: 4, fog: 5 };
const cache = new Map();

// The integer mixer and lattice noise wrap at the texture boundary, including negative coordinates.
function hash(x, y, seed) {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let x = Math.imul(t ^ (t >>> 15), t | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function noise(x, y, frequency, seed) {
  const fx = x * frequency / SIZE;
  const fy = y * frequency / SIZE;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const u = (fx - ix) ** 2 * (3 - 2 * (fx - ix));
  const v = (fy - iy) ** 2 * (3 - 2 * (fy - iy));
  const at = (a, b) => hash((a + frequency) % frequency, (b + frequency) % frequency, seed);
  const a = at(ix, iy) * (1 - u) + at(ix + 1, iy) * u;
  const b = at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u;
  return a * (1 - v) + b * v;
}

function stoneCanvas(seed, wall = false) {
  const color = document.createElement('canvas');
  color.width = color.height = SIZE;
  const ctx = color.getContext('2d');
  const img = ctx.createImageData(SIZE, SIZE);
  const height = wall ? null : document.createElement('canvas');
  if (height) height.width = height.height = SIZE;
  const hctx = height?.getContext('2d');
  const himg = hctx?.createImageData(SIZE, SIZE);
  const grid = wall ? 10 : 8;
  const scale = SIZE / grid;
  const centers = Array.from({ length: grid * grid }, (_, i) => {
    const gx = i % grid;
    const gy = Math.floor(i / grid);
    return {
      x: (gx + 0.5 + (hash(gx, gy, seed + 9) - 0.5) * 0.42) * scale,
      y: (gy + 0.5 + (hash(gx, gy, seed + 17) - 0.5) * 0.42) * scale,
      tone: hash(gx, gy, seed + 31),
      glow: hash(gx, gy, seed + 47) > 0.77,
    };
  });
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const gx = Math.floor(x / scale);
      const gy = Math.floor(y / scale);
      let nearest = Infinity;
      let second = Infinity;
      let stone = centers[0];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const cx = (gx + dx + grid) % grid;
          const cy = (gy + dy + grid) % grid;
          const c = centers[cy * grid + cx];
          const ox = c.x + Math.round((x - c.x) / SIZE) * SIZE;
          const oy = c.y + Math.round((y - c.y) / SIZE) * SIZE;
          const d = Math.hypot(x - ox, y - oy);
          if (d < nearest) { second = nearest; nearest = d; stone = c; }
          else if (d < second) second = d;
        }
      }
      const grain = noise(x, y, 32, seed + 113) * 0.45 + noise(x, y, 64, seed + 127) * 0.25 + noise(x, y, 16, seed + 131) * 0.3;
      const stratum = noise(x, y, 8, seed + 149);
      const moss = !wall && noise(x, y, 8, seed + 81) > 0.7 && noise(x, y, 16, seed + 87) > 0.47;
      const edge = second - nearest;
      const seam = edge < (wall ? 3.8 : 2.7);
      const glimmer = !wall && stone.glow && edge < 2 && grain > 0.39;
      let t = (stone.tone - 0.5) * (wall ? 18 : 12) + (grain - 0.5) * 23 + (stratum - 0.5) * 11;
      if (seam) t -= wall ? 17 : 14;
      const i = (y * SIZE + x) * 4;
      const base = wall ? [36, 52, 59] : [29, 40, 44];
      img.data[i] = Math.max(0, base[0] + t + (moss ? -7 : 0) + (glimmer ? 7 : 0));
      img.data[i + 1] = Math.max(0, base[1] + t + (moss ? 5 : 0) + (glimmer ? 30 : 0));
      img.data[i + 2] = Math.max(0, base[2] + t + (moss ? -5 : 0) + (glimmer ? 28 : 0));
      img.data[i + 3] = 255;
      if (himg) {
        const h = Math.max(0, 120 + (grain - 0.5) * 36 + (stratum - 0.5) * 22 - (seam ? 35 : 0));
        himg.data[i] = himg.data[i + 1] = himg.data[i + 2] = h;
        himg.data[i + 3] = 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  if (hctx) hctx.putImageData(himg, 0, 0);
  return { color, height };
}

function canvasTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function stoneTextures(seed, wall) {
  const key = wall ? 'wall' : 'floor';
  const previous = cache.get(key);
  if (previous && previous.seed !== (seed >>> 0)) {
    previous.map.dispose();
    previous.bumpMap?.dispose();
    cache.delete(key);
  }
  if (!cache.has(key)) {
    const canvases = stoneCanvas(seed >>> 0, wall);
    const map = canvasTexture(canvases.color);
    map.colorSpace = THREE.SRGBColorSpace;
    cache.set(key, { seed: seed >>> 0, map, bumpMap: canvases.height ? canvasTexture(canvases.height) : null });
  }
  return cache.get(key);
}

export function makeFloorMaterial(seed = 1) {
  const { map, bumpMap } = stoneTextures(seed, false);
  return new THREE.MeshStandardMaterial({ map, bumpMap, bumpScale: 0.11, roughness: 0.97, metalness: 0, emissiveMap: map, emissive: '#83969b', emissiveIntensity: 0.5 });
}

export function makeWallMaterial(seed = 1) {
  const { map } = stoneTextures(seed, true);
  return new THREE.MeshStandardMaterial({ map, roughness: 0.92, metalness: 0.03, emissiveMap: map, emissive: '#4a5e62', emissiveIntensity: 0.28 });
}

function effectsAtlas() {
  if (cache.has('effects')) return cache.get('effects');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const c = canvas.getContext('2d');
  const useTile = (index, draw) => {
    c.save();
    c.translate((index % 4) * CELL, Math.floor(index / 4) * CELL);
    draw();
    c.restore();
  };
  useTile(TILE.dust, () => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 60);
    g.addColorStop(0, 'rgba(230,255,251,1)');
    g.addColorStop(0.12, 'rgba(159,244,227,.85)');
    g.addColorStop(0.4, 'rgba(78,202,188,.20)');
    g.addColorStop(1, 'rgba(60,175,164,0)');
    c.fillStyle = g;
    c.fillRect(4, 4, 120, 120);
  });
  useTile(TILE.bones, () => {
    c.strokeStyle = 'rgba(169,192,185,.82)';
    c.fillStyle = 'rgba(168,189,182,.7)';
    c.lineCap = 'round';
    for (const [x, y, angle, length] of [[35, 45, -0.52, 54], [74, 76, 0.9, 36], [31, 97, 0.21, 24]]) {
      c.save(); c.translate(x, y); c.rotate(angle);
      c.lineWidth = 6; c.beginPath(); c.moveTo(-length / 2, 0); c.quadraticCurveTo(0, -4, length / 2, 0); c.stroke();
      for (const sign of [-1, 1]) {
        c.beginPath(); c.arc(sign * length / 2, -3, 4.2, 0, Math.PI * 2); c.fill();
        c.beginPath(); c.arc(sign * length / 2, 3, 4.2, 0, Math.PI * 2); c.fill();
      }
      c.restore();
    }
  });
  useTile(TILE.cracks, () => {
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(92,179,175,.56)';
    c.lineWidth = 2;
    for (const path of [
      [[5, 90], [31, 79], [46, 65], [66, 70], [85, 48], [121, 38]],
      [[46, 65], [34, 39], [21, 34]], [[85, 48], [98, 69], [112, 76]],
      [[66, 70], [70, 96], [86, 114]], [[31, 79], [22, 104]],
    ]) {
      c.beginPath(); c.moveTo(...path[0]);
      for (const p of path.slice(1)) c.lineTo(...p);
      c.stroke();
    }
  });
  useTile(TILE.puddle, () => {
    c.save(); c.translate(64, 65); c.scale(1, 0.57);
    const g = c.createRadialGradient(-12, -16, 3, 0, 0, 55);
    g.addColorStop(0, 'rgba(116,221,222,.49)');
    g.addColorStop(0.65, 'rgba(35,117,130,.32)');
    g.addColorStop(1, 'rgba(21,72,83,0)');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, 56, 0, Math.PI * 2); c.fill();
    c.restore();
    c.strokeStyle = 'rgba(174,246,238,.42)'; c.lineWidth = 1.8;
    for (const [x, y, length] of [[39, 60, 42], [61, 72, 25], [48, 80, 12]]) {
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + length, y - 4); c.stroke();
    }
  });
  useTile(TILE.moss, () => {
    const rng = mulberry32(4917);
    for (let i = 0; i < 260; i++) {
      const x = 64 + (rng() - 0.5) * 104;
      const y = 64 + (rng() - 0.5) * 98;
      const d = ((x - 64) / 54) ** 2 + ((y - 64) / 48) ** 2;
      if (d > 1 || rng() < d * 0.55) continue;
      c.fillStyle = `rgba(${35 + Math.floor(rng() * 28)},${95 + Math.floor(rng() * 40)},${75 + Math.floor(rng() * 33)},${0.12 + rng() * 0.34})`;
      c.beginPath(); c.ellipse(x, y, 2 + rng() * 6, 1 + rng() * 3, rng() * 6, 0, Math.PI * 2); c.fill();
    }
  });
  useTile(TILE.fog, () => {
    const image = c.createImageData(CELL, CELL);
    for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
      const n = (noise(x * 4, y * 4, 8, 944) * 0.65 + noise(x * 4, y * 4, 16, 921) * 0.35);
      const i = (y * CELL + x) * 4;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = 185;
      image.data[i + 3] = Math.max(0, (n - 0.28) * 100);
    }
    c.putImageData(image, CELL, CELL);
  });
  const texture = canvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter; // Prevent mip bleeding between atlas cells.
  texture.colorSpace = THREE.SRGBColorSpace;
  cache.set('effects', texture);
  return texture;
}

function decalGeometry(tile) {
  const geo = new THREE.PlaneGeometry(1, 1);
  const uv = geo.attributes.uv;
  const u0 = (tile % 4) * 0.25;
  const v0 = 1 - (Math.floor(tile / 4) + 1) * 0.25;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * 0.25, v0 + uv.getY(i) * 0.25);
  return geo;
}

export function createRoomDecals(three = THREE, rng = mulberry32(1), count = 18) {
  const group = new three.Group();
  const atlas = effectsAtlas();
  const material = new three.MeshBasicMaterial({ map: atlas, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: three.DoubleSide, color: 0xffffff });
  const geos = [TILE.bones, TILE.cracks, TILE.puddle, TILE.moss].map(decalGeometry);
  for (let i = 0; i < count; i++) {
    let x, z;
    let tries = 0;
    do {
      x = (rng() - 0.5) * 17;
      z = (rng() - 0.5) * 17;
      tries++;
    } while (Math.abs(x) < 1.5 && Math.abs(z) < 1.5 && tries < 200);
    if (Math.abs(x) < 1.5 && Math.abs(z) < 1.5) continue;
    const kind = Math.floor(rng() * geos.length);
    const decal = new three.Mesh(geos[kind], material);
    const size = (kind === 2 ? 2.1 : kind === 3 ? 1.6 : 1.25) * (0.72 + rng() * 0.58);
    decal.scale.set(size, size, 1);
    decal.rotation.set(-Math.PI / 2, 0, rng() * Math.PI * 2);
    decal.position.set(x, 0.017 + i * 0.0012, z);
    decal.renderOrder = 1 + i * 0.001;
    group.add(decal);
  }
  return group;
}

export function createDustMotes(three = THREE, { count = 90, bounds = 17, seed = 1 } = {}) {
  const n = Math.max(0, Math.min(120, Math.floor(count)));
  const rng = mulberry32(seed);
  const positions = new Float32Array(n * 3);
  const origins = new Float32Array(n * 3);
  const phases = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const j = i * 3;
    origins[j] = (rng() - 0.5) * bounds;
    origins[j + 1] = 0.3 + rng() * 2.2;
    origins[j + 2] = (rng() - 0.5) * bounds;
    phases[i] = rng() * Math.PI * 2;
    positions.set(origins.subarray(j, j + 3), j);
  }
  const geometry = new three.BufferGeometry();
  geometry.setAttribute('position', new three.BufferAttribute(positions, 3));
  const material = new three.ShaderMaterial({
    uniforms: { atlas: { value: effectsAtlas() } },
    vertexShader: `void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); gl_PointSize = clamp(85.0 / -p.z, 3.0, 11.0); gl_Position = projectionMatrix * p; }`,
    fragmentShader: `uniform sampler2D atlas; void main() { vec2 uv = vec2(gl_PointCoord.x * 0.25, 0.75 + (1.0 - gl_PointCoord.y) * 0.25); vec4 s = texture2D(atlas, uv); gl_FragColor = vec4(s.rgb * vec3(.50, 1.0, .87), s.a * .6); }`,
    transparent: true,
    depthWrite: false,
    blending: three.AdditiveBlending,
  });
  const points = new three.Points(geometry, material);
  points.frustumCulled = false;
  return {
    points,
    update(elapsed) {
      for (let i = 0; i < n; i++) {
        const j = i * 3;
        const t = elapsed * 0.31 + phases[i];
        positions[j] = origins[j] + Math.sin(t) * 0.24;
        positions[j + 1] = origins[j + 1] + Math.sin(t * 1.7) * 0.18;
        positions[j + 2] = origins[j + 2] + Math.cos(t * 0.8) * 0.25;
      }
      geometry.attributes.position.needsUpdate = true;
    },
  };
}

export function createFogLayer(three = THREE) {
  const geometry = new three.PlaneGeometry(18, 18);
  const material = new three.ShaderMaterial({
    uniforms: { atlas: { value: effectsAtlas() }, time: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D atlas; uniform float time; varying vec2 vUv;
      void main() {
        vec2 uv = fract(vUv * 1.7 + vec2(time * .009, time * .004));
        // keep the lookup 2% inside the atlas cell so wrapped coords never bleed into neighbours (moving seams)
        vec2 cuv = clamp(uv, .02, .98);
        vec4 a = texture2D(atlas, vec2(.25 + cuv.x * .25, .5 + cuv.y * .25));
        float edge = smoothstep(0.0, .24, vUv.x) * smoothstep(0.0, .24, vUv.y)
          * smoothstep(0.0, .24, 1.0-vUv.x) * smoothstep(0.0, .24, 1.0-vUv.y);
        gl_FragColor = vec4(.19, .43, .45, a.a * .11 * edge);
      }`,
    transparent: true,
    depthWrite: false,
    side: three.DoubleSide,
  });
  const mesh = new three.Mesh(geometry, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.055;
  mesh.renderOrder = 2;
  return { mesh, update(elapsed) { material.uniforms.time.value = elapsed; } };
}
