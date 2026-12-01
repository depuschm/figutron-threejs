# Figutron — Game Design Document

## 1. Vision
**Figutron** is a robot-evolution rogue-lite inspired by *The Binding of Isaac: Rebirth* and *Brotato*. You play as a unique robot landing on a hostile alien planet, navigating procedural caves while evolving your physical form based on your actions.

## 2. Core Mechanics
### Evolution & "Snap-on" System
Unlike traditional rogue-lites where items are just stats, items in Figutron physically attach to your robot (like action figure parts).
- **Visual Silhouette:** Your body shape changes (e.g., getting bulkier, taller, or sprouting extra limbs).

### Moral Alignment: Spare vs. Neutralize
Inspired by *Undertale*, every encounter offers a choice:
- "Neutralize (Lethal):" Standard combat. Grants XP and Scrap metal. High XP leads to permanent stat upgrades.
- "Spare (Non-Lethal):" Pacify enemies. Spared enemies can become **Followers** or **Modular Upgrades** that snap onto Figutron, providing passive buffs and utility.

## 3. Story & Setting
- **The Landing:** A colonization mission goes wrong. Robot pods are scattered across a frozen alien world.
- **The Protagonist:** A "malfunctioning" unit that has gained independence from the Mother AI's hive mind.
- **Biomes:** Starts in the **Dark Caverns** (high contrast, glowing tech), moving toward the **Frozen Surface**, and eventually returning to the **Mother Spaceship**.

## 4. Factions
- **The Aliens:** Native inhabitants defending their home.
- **The Robots:** Your former "Brothers" sent to colonize. They view you as a defective unit to be recycled.
- **Aggression System:** Killing one faction makes them more aggressive in later rooms, while sparing them might unlock unique items or routes.

## Fun pass v1 (2026-11-30)
- **Spare vs. kill matters.** Spared enemies can drop a green *Mercy* orb (+1 integrity). Killed enemies can drop a red *Overdrive* orb (5s speed boost). 50% drop chance, orbs expire after 9s.
- **Endings.** Clearing the boss room shows an end screen. Ending depends on the ratio: Ghost (no fights), Pacifist (0 kills), Warden (more spares), Hunter (more kills), Executioner (0 spares).
- **Enemy variety.** *Cave-mite* chases. *Spore* (mushroom) keeps 4.5-7 units away, pulses, and fires an 8-shot spore ring every ~3.2s.
- **Rooms.** Rock obstacles block the player, enemies and spore shots. Positions are seeded per room so they stay stable on re-entry.
- **Balance.** 1s grace on room entry, softer enemy speed scaling per depth.


## Fun pass v2 (2026-12-01)
- **Controls:** mouse aim with reticle + aim line, hold LMB/Space to fire (cooldown), Shift/RMB dash (1.1s cooldown, 0.28s i-frames), Q lethal/non-lethal, M mute, Esc pause.
- **Combo:** consecutive kills/spares within 3.5s build a combo (COMBO / ON FIRE / RAMPAGE / UNSTOPPABLE).
- **Boss: The Hollow Queen.** 30 HP, 3 phases: spore rings; +summoned mites; +telegraphed charge and denser rings. Boss death clears spores and resolves minions.
- **Enemies by depth:** mite (all), spore (depth 1+), glowbat dash (depth 2+), brute slam, 3 HP (depth 3+, max 1 per room).
- **Items (item rooms, pick 1 of 2):** Repair Kit, Ion Boots, Rapid Coil, Spread Core, Heavy Rounds.
- **Biomes by depth:** Fungal Grotto, Glass Caverns, Ossuary, Ember Fault, each with palette, lights, props, music.
- **Audio:** synthesized SFX, cave ambience, adaptive procedural music per biome and combat intensity.
- **Presentation:** title screen, pause menu, how-to-play, end screen with ratio-based endings.
- **Tooling:** art/audio modules were built by parallel sub-agents and integrated here; generators are committed (`proto/generate_*.py`).


## Fun pass v3: GDD alignment (2026-12-01)
- **Snap-on parts:** every item physically attaches to the robot (pods, shoulder plates, coil rings, thrusters, lance, fins, cross) and grows the silhouette.
- **Followers:** a spared enemy has a 45% chance to become an orbiting drone that shoots (max 3, persists across rooms).
- **Factions:** Aliens (mite, spore, glowbat, brute, Cryo-Blob) and Robots (Rusty Peeper). Killing a faction makes it faster and drops less; sparing calms it and drops more. Standing: Hostile/Wary/Neutral/Friendly/Allied.
- **Bestiary enemies:** *Cryo-Blob* hops toward you and leaves slowing frost; *Rusty Peeper* orbits and pings to speed up nearby enemies.
- **Still not built:** XP/scrap/permanent upgrades, destructible props, Frozen Surface / Mother Spaceship biomes, Alien Slime / Mining Droid and Mother AI bosses, Frost-Mite.
