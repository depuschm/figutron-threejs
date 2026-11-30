import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const game = readFileSync(new URL('../game.js', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

// Loose on purpose: guards the cave mood without pinning exact colors/values.
test('scene has a near-black background and fog', () => {
  assert.match(game, /scene\.background = new THREE\.Color\('#0[0-3][0-9a-f]{4}'\)/i);
  assert.match(game, /scene\.fog = new THREE\.Fog\(/);
});

test('player carries a teal point light and the floor is dark', () => {
  assert.match(game, /const playerLight = new THREE\.PointLight\('#54dfd1'/);
  assert.match(game, /player\.add\(playerLight\)/);
  assert.match(game, /MeshStandardMaterial\(\{ color: '#0[0-9a-f]{5}', roughness: 0\.\d+/i);
});

test('glowing mushrooms add their own point light', () => {
  assert.match(game, /function spawnMushroom\(/);
  assert.match(game, /const glow = new THREE\.PointLight\(color, intensity, radius\)/);
});

test('creature models are loaded with fallbacks', () => {
  assert.match(game, /\.\/assets\/cave-mite(-v\d+)?\.glb/);
  assert.match(game, /\.\/assets\/hollow-queen\.glb/);
  assert.match(game, /\.\/assets\/mushroom\.glb/);
});

test('vignette and grain overlays exist', () => {
  assert.match(styles, /\.vignette\s*\{[^}]*radial-gradient/s);
  assert.match(styles, /\.grain\s*\{[^}]*animation:\s*grain-shift/s);
  assert.match(styles, /@keyframes grain-shift/);
  assert.match(html, /class="vignette" aria-hidden="true"/);
  assert.match(html, /class="grain" aria-hidden="true"/);
});
