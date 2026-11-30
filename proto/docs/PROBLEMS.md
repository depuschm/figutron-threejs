# Known Problems — Figutron Proto

## 🔴 Critical

### [P-01] ✅ FIXED — Nonlethal hit detection unreliable
**Fix (2026-09-30):** hit test now uses `planarDistance()` (x-z only) from `game-rules.mjs`.

---

## 🟡 Medium

### [P-02] Dark splotch remains after enemy kill
**Symptom:** After a lethal kill, a black blob stays behind in the scene.  
**Suggested fix:** Traverse all children of `e.root` and dispose geometries/materials before removing.

### [P-03] ✅ FIXED (2026-11-30) — No win screen / run-end state
**Symptom:** Toast fires but no prominent end-of-run overlay.  
**Suggested fix:** Add a full mission-complete overlay similar to SYSTEM FAILURE.

---

## 🟢 Low / Polish

### [P-04] ✅ FIXED — Player model renders as dark box
**Fix (2026-09-30):** `prepareModel()` lifts every GLB so its bounding-box bottom sits at y = 0. All loaders log `console.error('[Figutron] Failed to load …')` on failure.

### [P-05] ✅ FIXED — Enemy model appears as plain sphere
**Fix (2026-09-30):** each enemy now tracks `e.model` + `e.baseY`, clones its own materials, and tints/flashes by traversing all meshes.

### [P-06] Projectile is hard to see
**Suggested fix:** Increase projectile sphere radius, add a point-light on the projectile, or add a muzzle-flash.

---

## Open (found 2026-09-30)

### [P-07] Projectile tunnelling at very low frame rates
**Symptom:** At < ~10 fps a projectile can skip over an enemy's 0.7 hit radius.  
**Suggested fix:** Swept hit test, or sub-step projectile movement.

### [P-08] Walls are half-buried and very tall
**Symptom:** `wall.glb` is scaled `(5, 5, 1)` at y = 0 while the model is centred on its origin.  
**Suggested fix:** Apply `prepareModel()` lift and revisit Y scale.

### [P-09] Small-viewport HUD crowding
**Symptom:** Below ~480 px viewport height the left column touches the controls footer.  
**Suggested fix:** Responsive HUD grid, or collapse the mission card on short screens.

---

## Incident log

### [P-10] ✅ FIXED (2026-11-30) — Live build crashed with `SyntaxError` at game.js:215
**Cause:** the GitHub integration truncates/corrupts large inline payloads (~15 KB+), so recommits of `game.js` introduced `endFlash<TAB>e);`.
**Fix:** push with git CLI instead of integration blobs; verify the live file with `node --check` and a browser load before calling anything done.

### [P-11] ✅ FIXED (2026-11-30) — `cave-mite.glb` / `mushroom.glb` returned 404
**Fix:** generated with `proto/generate_creatures.py` (trimesh, no Blender) and committed.

### [P-12] Cave-mite damage may be too harsh
**Symptom:** lost 3 of 5 HP in a few seconds in the first combat room. Needs a balance pass.

### QA pass 2026-12-01 (automated agent) — fixed
- Weapon mode snapshotted per projectile; Q ignores key repeat.
- Boss death clears hostile spores, counts minions as kills, grants 3s i-frames.
- Enemy spawns spaced 1.8+ apart.
- Rocks now block player shots too.
- Room GPU resources disposed on room change (shared materials whitelisted).
- Open: keyboard-only aiming; held movement cleared on room transition (by design).
