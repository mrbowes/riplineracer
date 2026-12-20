# Ripline Racer: design notes

## Pillars
1. An intense sense of speed.
2. A casual loop that's easy to hop in and out of.
3. Long-term progression: player looks, bike looks and performance.

## Decisions so far

| Topic | Decision |
|---|---|
| Currencies | **Score** resets each race and drives the leaderboard. **Credits** are persistent: 10% of banked score, spent on cosmetics. |
| Banking | Points earned mid-lap stay *at risk*. Finishing a lap banks them. You must finish at least one lap to score at all. |
| Death | You lose unbanked points and half your perks (configurable: `none` / `half` / `all`). No death spiral from losing everything. |
| Bounty | Grows by 25 for each lap you survive (cap 500). Your killer collects it. |
| Late joiners | Three leaderboards: total, best lap, points per minute. |
| Ripline griefing | One line per rider. Lines snap after 4 s. Lines are bright and pulsing. A rider tethered by another player can cut the line by jumping. |
| Slingshot | Reeling in from a long line conserves angular momentum, so you speed up. Releasing while aligned with the track adds up to 18% more. Release badly and you're thrown into a wall. |
| Clean racing | Each consecutive unhit lap adds +10% to lap points, up to 2×. |
| In-race upgrades | Roguelite: after each lap, choose 1 of 3. |
| Ripline to players | Built and tested, **off by default** (`?bikeAnchors=1`). |
| Race clock | Races start on even UTC hours, so everyone shares one clock. |

## Ripline rules (current)
- **Q/E fires to the left/right.** Auto-targeting prefers pillars (and riders, if enabled) in a cone on that side. If there's none, it hits the wall about 50° ahead.
- **Pillars:** the line reels in to a 9 m swing radius. Use them for slingshots.
- **Walls:** the line holds its length and doesn't reel. Use walls for clotheslines and corner whips. Let go before the line swings you into the wall.
- **Barrier:** while connected, anyone except the owner who crosses the line lower than 1.6 m takes 35 + 0.25 × relative speed in damage and loses 55% of their speed. The owner never takes damage from their own line.
- **Cooldown:** 2 s after release, 0.6 s after a miss.

## Feature status

Done:
- Track builder with loop, ramp, gap, banking and pillars
- Arcade physics, power turn and jump
- Ripline swing, clothesline barrier and tether-to-player (behind a flag)
- Health, damage, wrecks and respawn
- Laps, scoring, bounty, clean multiplier and banking
- Roguelite upgrades and loot
- Bots that swing, clothesline, jump enemy lines and dodge pillars
- Chase cam with speed effects: FOV, lag, shake and speed lines
- Retro low-res render with glow
- Cyberpunk environment with moving traffic and ads
- HUD, three leaderboards, results screen and 2-hour race reset
- Asset manifest with placeholders; synth audio

- Flight mode: underwater tube track, 3D ripline, phone pitch tilt

- Time of day, Phase 1: sun path, keyframed sky/fog/light, night glow, real shadows, race tools
- Tether damage ramp (a full 4 s hold ≈ 50 damage) with a heating-line effect
- Anime-style visual pass: cel shading, outlines, original fairing bikes, light trails, lamps, gantries, neon signs
- Route forks (risky jump + boost pads vs. rough safe lane), lane-aware hazards, jumpable blocks
- Four city levels with landmarks, per-city time-of-day weights, London rain, level picker
- Destruction derby: square rooftop arena sized to the rider count (8 → 50), one life, 4-stage shrinking zone with rising damage, asymmetric ram damage, derby bots (hunt, ram, boost, tether, cut lines, stay in zone), standings + results, auto next round
- Destruction: barrier panels (4 m, 70 HP, max 75% per hit, a wreck against it blows it out) and pillars (180 HP) break; gaps drop you off the track; debris chunks are light obstacles (−7% speed, 3 damage above 90 km/h); repair 5–10 min. State is one HP number per panel/pillar, so it's cheap to sync later.

Next up:
- Time of day, Phase 2: headlights, sun glare and water glints, richer underwater day/night
- Cosmetics shop (bike colors, jackets, helmets) that spends credits
- Multiplayer: authoritative server running `src/sim` (e.g. Colyseus), client prediction, rooms of up to 50
- More tracks from your level designs; full underwater and alien environments
- More loot types; sample-based engine audio; music

## Tuning
Every number lives in [`src/sim/config.ts`](../src/sim/config.ts). Change values there and reload; nothing else hard-codes gameplay values.
