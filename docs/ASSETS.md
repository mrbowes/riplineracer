# Swapping in your own art and audio

The code never loads art by file path. It asks for an **asset ID**, such as `bike.starter` or `sprite.trackside.sign1`. [`public/assets/manifest.json`](../public/assets/manifest.json) maps each ID to a file.

When the game loads, it checks each ID:

- If the file exists at `path`, the game uses it.
- If it doesn't, the game uses the built-in generated placeholder named in `placeholder`.

So you can replace art one piece at a time: drop a file at the listed path and reload. Missing files show up as 404s in the browser console. That's expected and harmless.

To add a **new** asset, add an entry to the manifest. Then request it in code by ID with `assets.model(id)`, `assets.texture(id)` or `assets.audioUrl(id)`.

## Folders

```
public/assets/
  manifest.json
  models/bikes/         .glb bikes
  models/riders/        .glb rider bodies
  textures/environments/<env>/   tiling textures for road, walls, pillars, skyline
  sprites/trackside/    billboards beside the track (signs, pylons, holo palms)
  sprites/background/   things moving in the sky (ships, blimps)
  sprites/loot/         loot icons
  audio/                .ogg / .mp3 sound effects and music
```

## Specs

**Palettes:** every generated color comes from `src/render/palette.ts`. *Coastal Pastel* is the default; *Neon Night* is the original look. Pastel art reads best with soft, light colors and little glow.

**Style:** retro 16/32-bit. Use small textures with hard pixels; the game samples them with nearest-neighbour filtering. Bright emissive accents look great with the glow effect.

### Models (.glb / glTF binary)
- 1 unit = 1 meter. The model faces **-Z**, with **+Y** up. The origin is on the ground, between the wheels.
- Bike size: about 2.6 m long and 1.4 m tall.
- **Material names have meaning:**
  - `paint`: tinted with the rider's bike color (used for opponents and color unlocks)
  - `glow`: emissive accents (wheel rings, stripes, exhaust tips), tinted with the rider's color
- **Object names have meaning:**
  - `wheel_front`, `wheel_rear`: spun around their local X axis
  - `rider_mount` (optional): an empty object where the rider sits
- Flight mode uses `ship.starter` / `ship.cruiser` (`models/ships/`), with the same conventions minus the wheels.
- Rider models: materials named `jacket`, `helmet` and `pants` will be swapped by cosmetic unlocks.
- Keep the poly count modest. Up to 50 bikes may be on screen later.

### Textures
| ID | Suggested size | Notes |
|---|---|---|
| `texture.road` | 64×64 | Tiles every 14 m along the road. U runs across the full road width. Also used as the glow map, so dark = unlit. |
| `texture.wall` | 32×16 | Low side barrier. Tiles every 4 m. |
| `texture.pillar` | 16×64 | Wraps around the pillars. |
| `texture.skyline` | 32×64 | Building windows, tiled vertically. |
| `texture.tunnel` | 256×64, with transparency | Glass tube. U runs around the tube (0.75 = floor); V runs along it, tiling every 14 m. Keep it mostly see-through. |

### Sprites (PNG with transparency)
| ID | Suggested size | World size |
|---|---|---|
| `sprite.trackside.sign1..3` | 64×32 | 8 × 4 m |
| `sprite.trackside.pylon` | 16×48 | 2.2 × 6.6 m |
| `sprite.trackside.palm` | 32×48 | 7 × 10.5 m |
| `sprite.bg.ship` | 48×16 | flies around the city |
| `sprite.bg.blimp` | 64×24 | slow ad blimp |
| `sprite.loot.speed` / `sprite.loot.health` | 16×16 | loot icons |
| `sprite.bg.cloud` | 96×48 | painted cloud banks (Coastal palette) |
| `sprite.bg.fish` / `sprite.bg.whale` | 32×32 / 64×24 | underwater background life |
| `sprite.trackside.kelp` | 16×64 | kelp forest on the seafloor |

### Audio
- One-shot sound effects: `audio.sfx.rip_fire`, `rip_attach`, `hit`, `pickup`, `lap`, `wreck`, `jump`, `whip`. If a file is missing, a synthesized sound plays instead.
- `audio.music.<level>`: a looping track for one level. The level ids are `loop`, `sf`, `tokyo`, `london`, `rio`, `derby` and `abyss`. If there's no file, the level plays its generated soundscape (`src/audio/soundscape.ts`).
- `audio.music.race`: a fallback track used on any level that has no file of its own.
- The engine sound is synthesized from bike speed. A sample-based engine can come later.


## Sound effects

The recorded sounds live in `public/assets/audio/`. Every file is credited in `CREDITS.md`, and all of them are CC0.

- **One-shots** (`.mp3`): `audio.sfx.<id>`. A sound can have up to four takes, named `<id>`, `<id>_2`, `<id>_3` and `<id>_4`. Each time it plays, the game picks one at random and nudges the pitch slightly.
  - The ids are `rip_fire`, `rip_attach`, `hit`, `pickup`, `lap`, `wreck`, `jump`, `whip`, `smash`, `crack`, `land`, `boost`, `skid` and `boom`.
  - If an id has no file, it falls back to a synthesized sound.
- **Loops** (`.wav`, so they repeat seamlessly): `audio.loop.<id>`.
  - Motor: `engine_idle`, `engine_drive` and `engine_high`. These blend into each other, and their pitch follows a simulated 6-speed gearbox.
  - Others: `loop_boost`, `loop_wind`, `loop_scrape` (grinding along a wall) and `loop_tether` (a hot tether line).
- **Tools:** `tools/fs.py` searches Freesound and downloads CC0 previews. It needs a Freesound API key in `$FREESOUND_KEY`; never commit the key. `tools/prep.py` trims, loops and levels the downloads into these files.
