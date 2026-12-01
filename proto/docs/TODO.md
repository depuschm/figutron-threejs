# TODO — Figutron Proto

## 🔴 Must-fix before next milestone

- [x] Fix nonlethal hit detection (P-01)
- [x] Confirm and test win/end-of-run state (P-03)
- [x] Fix GLB loading (P-04, P-05)

## 🟡 Gameplay

- [x] Player health / damage — 5 HP, contact damage, 1.5s iframes, SYSTEM FAILURE + REBOOT
- [x] Enemy contact behavior — enemies close to 0.55u
- [ ] Wave / round system — new wave after room cleared
- [ ] Weapon cooldown / fire rate limit
- [ ] Projectile visual feedback — muzzle flash, impact particle
- [ ] Arena boundary feedback — visible border or bounce
- [x] Enemy variety — spore mushroom (kites, fires rings)
- [x] Integrate map-gen.mjs into game: room rendering, door transitions, minimap (2026-10-01)
- [x] Cave-mite and mushroom models generated (2026-11-30, `generate_creatures.py`)
- [x] Playtested live: doors, combat room, shooting, damage HUD, minimap (2026-11-30)
- [x] Rewrote stale `visual-atmosphere` test to match the cave look (2026-11-30)
- [x] Playtested boss room and end screen
- [x] Spare/kill rewards, spore enemy, rock obstacles (fun pass v1)
- [x] Real boss with attack patterns/phases (Hollow Queen)
- [x] Passive item pool (5 items)
- [ ] More items (piercing, ricochet, orbiting shield) and synergies
- [ ] Gamepad and keyboard-only aim
- [ ] Daily/seed display
- [ ] Unity port plan
- [ ] Boss room: real boss enemy instead of 5 scaled-up contacts
- [ ] More item types (currently only the +2 integrity repair orb)

## 🟡 UI / UX

- [ ] End-of-run summary screen (killed vs. spared, Pacifist bonus)
- [ ] Pause menu (Escape)
- [ ] Player blink during invincibility window
- [ ] Swept projectile collision (P-07)
- [ ] Sound effects and background music
- [x] Minimap overlay (fog of war, current room glow)

## 🟢 Polish

- [x] Animated room-entry transition (300ms fade)
- [x] Hit-flash on enemy (white 120ms + knockback); player flashes red on damage
- [ ] Screenshake on lethal kill
- [ ] Enemy death animation
- [ ] Mobile / touch controls

## 🔵 Tech Debt

- [ ] Extract constants to `config.mjs`
- [ ] Asset manifest / preloader with loading screen
- [ ] Fix P-08 (wall GLB half-buried)
- [ ] Fix P-09 (HUD crowding on small viewports)
- [ ] Port to Unity once mechanics are stable

- [x] Snap-on parts, followers, factions + reputation (v3)
- [ ] XP / scrap / permanent upgrades
- [ ] Destructible props (scrap heaps)
- [ ] Frost-Mite (kites, ice pebbles; spare -> Sentry follower)
- [ ] Frozen Surface and Mother Spaceship biomes; Alien Slime / Mining Droid and Mother AI bosses
