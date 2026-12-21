# Credits

## Sound

All recorded sound effects come from [Freesound](https://freesound.org) and are released under
**Creative Commons 0** (public domain): free to use, modify and ship, with no attribution required.
They're credited here anyway, with thanks to the recordists.

Files were trimmed, looped, levelled and re-encoded for the game (`public/assets/audio/`).
The music/soundscapes are generated live in the browser (`src/audio/soundscape.ts`) and use no recordings.

| Game sound | Source | By | License |
|---|---|---|---|
| `boom` | [Boom and Rattle](https://freesound.org/people/GammaGool/sounds/732089/) | GammaGool | CC0 |
| `boost` | [Nitro Activation](https://freesound.org/people/strexet/sounds/404333/) | strexet | CC0 |
| `crack` | [Concrete Hit 2](https://freesound.org/people/dslrguide/sounds/321478/) | dslrguide | CC0 |
| `crack_2` | [PieceofConcrete01.wav](https://freesound.org/people/kingsrow/sounds/194688/) | kingsrow | CC0 |
| `engine_drive` | [motorcycle dirt bike motocross onboard riding medium speed stereo.wav](https://freesound.org/people/kyles/sounds/450032/) | kyles | CC0 |
| `engine_high` | [Hover vehicle rev loop](https://freesound.org/people/MickBoere/sounds/348856/) | MickBoere | CC0 |
| `engine_idle` | [XSR700 tickover loop.wav](https://freesound.org/people/richwise/sounds/432304/) | richwise | CC0 |
| `hit` | [Heavy Metal Impact](https://freesound.org/people/magnuswaker/sounds/614062/) | magnuswaker | CC0 |
| `hit_2` | [snd_ImpactHeavyWall04.wav](https://freesound.org/people/dorian.mastin/sounds/381591/) | dorian.mastin | CC0 |
| `jump` | [whoosh_v2_02.wav](https://freesound.org/people/killerkipler/sounds/707501/) | killerkipler | CC0 |
| `land` | [Landing_Stone_2.wav](https://freesound.org/people/KieranKeegan/sounds/422754/) | KieranKeegan | CC0 |
| `land_2` | [Thud.ogg](https://freesound.org/people/egomassive/sounds/536766/) | egomassive | CC0 |
| `lap` | [Powerup 10.wav](https://freesound.org/people/LilMati/sounds/523654/) | LilMati | CC0 |
| `loop_boost` | [Rocket Boost Engine Loop.wav](https://freesound.org/people/qubodup/sounds/146770/) | qubodup | CC0 |
| `loop_scrape` | [S023_Metal_Rail_Scrape_Mono.wav](https://freesound.org/people/P%C3%B3l/sounds/385939/) | Pól | CC0 |
| `loop_tether` | [AC-buzz 02](https://freesound.org/people/unfa/sounds/222679/) | unfa | CC0 |
| `loop_wind` | [Windloop6sec.wav](https://freesound.org/people/MrLindstrom/sounds/135034/) | MrLindstrom | CC0 |
| `pickup` | [Powerup 07.wav](https://freesound.org/people/LilMati/sounds/523649/) | LilMati | CC0 |
| `pickup_2` | [Powerup 09.wav](https://freesound.org/people/LilMati/sounds/523655/) | LilMati | CC0 |
| `rip_attach` | [hook.wav](https://freesound.org/people/kfatehi/sounds/366248/) | kfatehi | CC0 |
| `rip_attach_2` | [small-metal-hit-07.wav](https://freesound.org/people/newagesoup/sounds/337868/) | newagesoup | CC0 |
| `rip_fire` | [grappling hook](https://freesound.org/people/16bitstudios/sounds/541975/) | 16bitstudios | CC0 |
| `rip_fire_2` | [Grappling hook/gun extending & retracting](https://freesound.org/people/randbsoundbites/sounds/792318/) | randbsoundbites | CC0 |
| `skid` | [tire_skid_02](https://freesound.org/people/loganzsound/sounds/774265/) | loganzsound | CC0 |
| `smash` | [Fall debris (crash)](https://freesound.org/people/xkeril/sounds/703248/) | xkeril | CC0 |
| `smash_2` | [Big falling debris (crash)](https://freesound.org/people/xkeril/sounds/703247/) | xkeril | CC0 |
| `whip` | [Clean fast Swoosh.aiff](https://freesound.org/people/Danjocross/sounds/507466/) | Danjocross | CC0 |
| `whip_2` | [whoosh_v2_01.wav](https://freesound.org/people/killerkipler/sounds/707500/) | killerkipler | CC0 |
| `wreck` | [S38-24 Big heavy car crash.wav](https://freesound.org/people/craigsmith/sounds/675902/) | craigsmith | CC0 |
| `wreck_2` | [S30-30 Heavy short car crash.wav](https://freesound.org/people/craigsmith/sounds/675259/) | craigsmith | CC0 |
| `wreck_3` | [S37-14 Two cars crash foley; good metallic bump.wav](https://freesound.org/people/craigsmith/sounds/675466/) | craigsmith | CC0 |

## Textures

The surface detail maps come from photo-scanned CC0 (public-domain) textures. Each one is turned to greyscale and high-pass filtered into fine grain, then multiplied very lightly over the game's flat toon colours (`addDetail` in `src/render/materials.ts`). They're stored in `public/assets/textures/`.

| Detail map | Used on | Source | By | License |
|---|---|---|---|---|
| `detail_asphalt_a` | road | [Asphalt 031](https://ambientcg.com/view?id=Asphalt031), ambientCG | Lennart Demes | CC0 |
| `detail_concrete_wall` | barriers, medians, blocks, supports | [Concrete Wall 008](https://polyhaven.com/a/concrete_wall_008), Poly Haven | Dario Barresi, Charlotte Baglioni | CC0 |
| `detail_plaster` | buildings | [Painted Plaster Wall](https://polyhaven.com/a/painted_plaster_wall), Poly Haven | Amal Kumar | CC0 |

Particle sprites (smoke puffs, sparks) and skid marks are generated in code.
