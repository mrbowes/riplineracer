# Track format

Tracks live in `src/content/tracks/*.json`. A track is a list of **pieces**, laid end to end like a slot-car set. The builder turns the pieces into a smooth 3D ribbon.

```json
{
  "id": "neon-loop",
  "name": "Neon Loop",
  "environment": "cyberpunk",
  "halfWidth": 14,
  "pieces": [
    { "type": "straight", "length": 160, "pillars": [{ "at": 0.8, "d": 6 }] },
    { "type": "turn", "angle": 90, "radius": 110, "bank": 12 },
    { "type": "ramp", "length": 40, "height": 3, "launch": 0.28 },
    { "type": "gap", "length": 45 },
    { "type": "loop", "radius": 26 }
  ]
}
```

| Piece | Fields | Notes |
|---|---|---|
| `straight` | `length`, `rise?`, `pillars?` | `rise` = meters gained (or lost if negative), eased in and out |
| `turn` | `angle` (deg, + = right), `radius`, `bank?` (deg), `rise?`, `pillars?` | |
| `loop` | `radius`, `sideShift?` | A full vertical loop. It shifts sideways so the road doesn't hit itself. Riders below `loopMinSpeed` at the top fall off. |
| `ramp` | `length`, `height?`, `launch?` | Launch speed upward = `launch` × your forward speed |
| `gap` | `length` | No road. Land past it or fall. |
| any piece | `tubeRadius?` | Tunnel tracks only: tube radius from here on |

**Tunnel (flight) tracks:** set `"tunnel": true`. `halfWidth` becomes the tube radius. Any piece can set `tubeRadius` to widen or narrow the tube from that piece on (the change eases in over about 40 m). Pillars become floor-to-ceiling columns. Ramps and gaps aren't used in tunnels. See `abyss-run.json`.

**Pillars** are ripline anchors and obstacles. Place them with `at` (0–1 along the piece) and `d` (meters from the center line, + = right). Optional: `radius`, `height`.

**Rules:**
- The first piece should be a straight. The start/finish line is at its beginning.
- The turn angles must add up to 360 (one full circle). Small position mismatches are closed automatically.
- `environment` picks a theme: `cyberpunk`, `underwater` or `alien`.

## How the game uses it

Everything in the simulation uses **track space**: `s` = distance along the track, `d` = sideways offset, `h` = height above the surface. That's what makes loops, banking and network sync simple. The renderer maps track space back to 3D.

If you send me level designs as sketches, I can convert them into piece lists.
