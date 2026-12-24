# Ripline Racer

A futuristic racebike battle game: 2-hour drop-in races, ripline swings and clotheslines, roguelite upgrades every lap. Built with TypeScript + Three.js, runs in the browser.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # simulation tests
npm run build      # production build in dist/
```

## Controls

| Action | Keyboard / mouse | Gamepad |
|---|---|---|
| Throttle / brake | W / S (or ↑ / ↓) | RT / LT |
| Steer | A / D (or ← / →) | Left stick |
| Boost (limited, recharges) | Hold Shift | Y |
| Power turn (drift) | Hold right mouse or F | B |
| Jump | Space | A |
| Ripline, aimed | Point with the mouse, hold left click | Aim with right stick, hold X |
| Ripline, auto-aim left / right | Hold Q / E | LB / RB |
| Pick an upgrade after a lap | 1 / 2 / 3 | D-pad ← ↑ → |
| Cycle leaderboards | Tab | |
| Mute | M | |
| Pause menu / leave race | Esc | Start (A resume, B back) |
| Cycle camera (Close / Chase / High / Far / Sky) | C, or Camera in the pause menu | Back / View |

### Time of day

Every race starts at a random hour, and dawn, golden hour and dusk come up more often. Everyone in the same race window gets the same hour. The clock runs 6× faster than real time, so a 2-hour race covers 12 hours of light:

- **The sun:** it rises in the east, passes overhead at noon and sets in the west, with real shadows (long at dawn and dusk, short at noon).
- **The sky:** sky, fog, clouds and light color shift through the day.
- **After dark:** windows, lane lights and signs glow, and the moon and stars come out. Underwater, the lagoon darkens and the sunken city lights up.

The current local time shows next to the race timer.

**Testing:** the pause menu has **Race Tools**:
- a time-of-day slider
- clock speed (paused / normal / 10× / 100×)
- **New Race · Random Time**

Also `[` / `]` nudge the clock ±1 hour, and `?time=18.5` starts every race at that hour.

### Settings

**Turn assist** (default 60%) sets how much the bike follows a bend by itself. At 100% it steers itself all the way around and you only steer to change lanes. Lower it and you steer more of the corner yourself, so you don't over-rotate into the inside wall. At 0% the bike holds a straight line in the world until you steer it.

Open **⚙** on the start screen, or **SETTINGS** in the pause menu (Esc / II). Your choices are saved in the browser.

- **Sensitivity:** steering (X) and climb/dive (Y). Both default to 75% and apply to keyboard, gamepad and tilt.
- **Keyboard steering response:** how fast a held key reaches full turn.
- **Ripline button:** hold to stay latched (default), or toggle (click to latch, click again to let go). Applies to mouse, Q/E and gamepad.
- **Climb/dive direction:** normal or inverted.
- **Phone:** tilt or arrow-button steering, invert tilt, and auto-gas.
- **Display:** camera view, speed lines on/off, shadows (auto/on/off), and color palette: **Coastal Pastel** (default) or **Neon Night**.
- **Reset defaults** puts everything back.

### On a phone

Open the site on your phone and hold it sideways. When you tap **DROP IN**, the browser asks for motion access: allow it.

- **Steer:** turn the phone like a steering wheel. The angle you're holding it at when you drop in counts as "straight".
- **Gas:** automatic. Hold **BRAKE** to slow down.
- **Buttons:** Q LINE and E LINE (hold to ripline), BOOST, DRIFT, and JUMP.
- **Pause (II):** opens the menu, with SET LEVEL (re-centers tilt) and SETTINGS.
- **Full screen:** in Safari, use Share → *Add to Home Screen* to play without the browser bar.
- **Upgrades:** tap a card to pick it. Tap the leaderboard to switch boards.

## Flight mode (underwater tunnel)

Pick **FLY** on the start screen (or open `?mode=fly`). You ride a hoverbike through *Abyss Run*, a glass tube winding through a sunken city. The track has a vertical loop, a narrow squeeze, and columns to swing around.

- **Movement:** you can steer up and down as well as left and right. Thrust is automatic.
  - **Keyboard:** W / S climb and dive, A / D steer, Space air-brakes.
  - **Gamepad:** the left stick does both.
  - **Phone:** tilt the phone back to climb, point it down to dive.
  - **Flip it:** "PITCH" in the pause menu reverses the direction (flight-sim style).
- **Ripline:** lines work in 3D. Columns run floor to ceiling, and wall lines hit the tube wall in the direction you're pointing. A connected line hurts anyone who flies within about 1.8 m of it, so fly around it.
- **Same rules:** laps, scoring, boost, loot and upgrades all work as in bike mode.

## How it plays

- **Ripline:** Point with the mouse and hold **left click** to fire a line at whatever is under the crosshair: a wall, a pillar or a rider. The crosshair turns teal (pink for riders) and shows the distance when a shot will land. The shot travels through the real curved track, so on a turn you can aim ahead at the far wall and whip around the corner. Aimed wall lines reel in a little, pulling you along. Let go of the button to release.
  - **Q / E** still auto-aim to the left or right (pillar first, otherwise the wall). On phone and gamepad, that's the ripline.
  - **Speed:** If you latch a pillar from far away, the line reels in and you swing faster around it. Releasing while you're pointed down-track gives you an extra boost ("WHIP!").
  - **Battle:** While your line is connected, it acts as a barrier. Anyone except you who drives through it takes heavy damage and slows down. Jump to clear enemy lines.
  - The line snaps after 4 seconds. After you release it, there's a 2-second cooldown.
- **Scoring:** You earn points for laps, for damage you deal, for takedowns, and for knocking riders off the track (into the gap, or off the loop when they're too slow). Points stay **at risk** until you finish a lap, which **banks** them.
- **Clean laps:** Each consecutive lap without getting hit raises your lap-points multiplier by 10%, up to 2×.
- **Bounty:** Every lap you survive raises your bounty. Whoever wrecks you collects it.
- **Death:** You lose your unbanked points and half your perks, then respawn just ahead.
- **Upgrades:** After each lap, pick 1 of 3 cards: handling, speed, acceleration, defense, health, or ripline perks. They last until you die or the race ends.
- **Boost:** Hold Shift for a burst of speed (+30% top speed, much faster acceleration). The tank holds 2.5 seconds of boost and refills in about 7 seconds once you let go. You need at least 20% in the tank to start a new boost.
- **Cities:** Pick a level on the start screen. The levels are San Francisco, Tokyo, London and Rio, each bigger and more complex than the last, plus the original test loop. Each city has its own landmarks and its own typical time of day: Tokyo is usually raced at night, Rio at golden hour, and London in the rain.
- **Route forks:** Signs show where the road splits around a median. **⚡ JUMP · FAST** has boost pads and a ramp over a gap; it's quicker, but come in slow or get knocked about and you're in the gap. **SAFE · SLOW** is solid but rough tarmac, with low blocks to weave around or jump.
- **Destruction:** Slam into a barrier hard enough and it cracks (it darkens as it weakens). A second hard hit, or a rider wrecking against it, blows the panel out. Riders who go through the gap fall off the highway, which counts as a knock-off for whoever pushed them. Broken barriers can't hold a ripline. Pillars can be smashed the same way. Wreckage is left on the road as chunks: clipping one slows you a little and scratches the bike at speed, and the chunk gets kicked aside. Crews rebuild each broken piece 5 to 10 minutes later, so gaps last several laps.
- **Loot:** Drive through the crystals on the track. Yellow gives a speed boost; green repairs your bike.
- **Credits:** You keep 10% of your banked points as persistent credits, saved in the browser. They're for cosmetics later.
- **Leaderboards:** Press Tab to switch between total score, best lap, and points per minute. The last two give late joiners something to compete for.

## First person

Press **C** until you reach **FIRST PERSON**, or pick it under **Settings → Camera**. The camera sits in the rider's helmet, looking over the cowl and rolling with your lean (toned down a little for comfort). The big front cowl is swapped for a slim cockpit: an instrument pod with speed and boost bars, clip-on handlebars that turn with your steering, and your gloved hands and forearms. The ripline aims at the crosshair as usual.

A **rear-view mirror** sits at the top of the screen in first person. Under **Settings → Rear-view mirror** you can show it always, only in first person, or never.

## Bike details

- **Tyres:** Grit kicks up behind the rear wheel, more when leaning or sliding. Tyre smoke and dark skid marks (which fade after about 20 s) appear when you slide, power-turn or brake hard.
- **Sparks:** They fly when you lean far enough to scrape, grind along a wall, or land hard.
- **Rain:** The back wheel throws up spray.
- **Exhaust:** Lazy puffs at idle. A pop of flame on every upshift and when you lift off at speed. A flame plume and smoke trail while boosting.
- **Body language:** The bike leans into bends (more the faster you go), dips its nose under braking, squats on landings, and the suspension chatters a little at speed.
- **Surfaces:** The road, barriers and buildings carry faint photo-scanned grain (CC0, see `CREDITS.md`) under the toon colours.

## Sound

Sound effects are real recordings, all public domain (CC0) from Freesound, credited in `CREDITS.md`.
- **Motor:** three engine loops (idle tick-over, riding growl, a turbine whine up top) blend into each other. Their pitch follows a simulated 6-speed gearbox, so the revs drop on each upshift, rise in the air, and fall when you let off.
- **Loops:** separate loops for boost, wind at speed, grinding along a wall, and a buzzing hot tether.
- **One-shots:** crashes, impacts, wall breaks, ripline fire and latch, whooshes, landings, tyre squeal, the boost kick and pickups. Each plays a random take at a slightly different pitch, so repeats don't sound canned.

## Soundscapes

Each level has its own ambient soundscape. It's generated live in the browser, so there are no audio files to load, and it starts on your first click, tap or key press.

| Level | Mood |
|---|---|
| Coast Loop | Warm major-7th pads, glassy bells, gentle surf |
| San Francisco | Airy Lydian fog, wind, distant foghorns across the bay |
| Tokyo | Night city hum, passing traffic, flickering neon buzz, plucked minor-scale notes through a long echo |
| London | Grey Dorian drone, steady rain with droplets, a far-off tower bell |
| Rio | Golden-hour pentatonic, soft marimba, rolling surf |
| Derby | Low tense drone, and a heartbeat that quickens as the zone closes and riders drop |

Pads darken and the reverb gets wetter as night falls. Set the volume under **Settings → Music / soundscape volume** (0 turns it off), or press M to mute all sound. To use a real track instead, add `audio.music.<level>` files (see `docs/ASSETS.md`).

## Destruction derby

Pick **DERBY** on the start screen to drop into the arena.
- **Setup:** Every rider is in one walled square with one life each. The arena grows with the number of riders: 8 by default, up to about 50.
- **The zone:** After a 3-second countdown, a glowing red ring closes in over four stages. Outside the ring you lose health, faster each stage.
- **Ramming:** The rider who drives into the other deals most of the damage. Hitting someone side-on hurts them far more than it hurts you.
- **Ripline:** Lines, clotheslines and tethers all work here.
- **Walls:** The side barriers can be smashed. Riders who go through a gap fall off the roof.
- **Winning:** Last rider standing wins. If the final two go down together, the one who went down last takes it. A new round starts a few seconds later.
- **Not added yet:** The arena starts empty, so obstacles and enemies can come later. `src/sim/arenaWorld.ts` holds the rules, and the `derby` block in `config.ts` has the tuning.

## URL options (for testing)

| Param | Effect |
|---|---|
| `?bikeAnchors=1` | Lets you ripline other riders (tether them; they can cut the line by jumping) |
| `?bots=12` | Number of AI riders |
| `?raceMinutes=5` | Shorter race window, to test race end and reset |
| `?level=sf` | Pick a level: `loop`, `sf`, `tokyo`, `london`, `rio` (the start screen does this too) |
| `?mode=derby` | Destruction derby (add `&bots=49` for a 50-rider arena) |
| `?mode=fly` | Flight mode (underwater tunnel) |
| `?palette=neon` / `?palette=coastal` | Try a color palette without changing your saved setting |
| `?env=underwater` / `?env=alien` | Preview the other environment palettes |
| `?pixel=0.5` | Render scale (default: full resolution, capped at 1.5× on high-DPI screens; `0.5` gives the old chunky look) |
| `?bloom=0` | Turns off glow (faster on weak GPUs) |
| `?time=7` | Start races at 7:00 (any hour 0–24) |
| `?shadows=0` / `?shadows=1` | Force real-time shadows off / on |
| `?field=0` | Don't seed the bots with a fake "race in progress" history |
| `?autopilot=1` | An AI drives your bike (for demos and screenshots) |

## Project layout

```
src/
  sim/        game rules: no rendering, seeded RNG, fixed 60 Hz tick (server-ready)
    config.ts   ALL gameplay tunables (speeds, damage, cooldowns, scoring)
    track.ts    track builder: pieces -> (s, d, h) track space
    world.ts    physics, ripline, combat, laps, scoring, loot
    flyWorld.ts flight mode: same rules, in a tube (3D lines, tube walls)
    bots.ts     AI riders (they produce the same inputs a human does)
    upgrades.ts roguelite upgrade cards
  render/     three.js: track mesh, environments, bikes, camera, effects
    assets.ts   loads art by ID from public/assets/manifest.json
    placeholders.ts  built-in generated art used when a file is missing
  game/       main loop, input, profile/save
  ui/         HUD + screens
  audio/      synth audio + file-based SFX
  content/tracks/  level files (JSON)
public/assets/     your art goes here (see docs/ASSETS.md)
docs/              design notes, asset guide, level format
```

More docs:

- [docs/DESIGN.md](docs/DESIGN.md): game design and the decisions made so far
- [docs/ASSETS.md](docs/ASSETS.md): how to swap in your own art and audio
- [docs/LEVELS.md](docs/LEVELS.md): the track file format
