// Flight mode: the same race rules as World, but riders fly through a tube.
// Track space is the same (s along the tube), with (d, h) now a full 2D
// cross-section around the tube's centerline. Columns ("pillars") run floor to
// ceiling, the tube wall is the boundary, and ripline lines are 3D.

import { CONFIG } from './config';
import { World } from './world';
import { Anchor, Bike, InputState, Loot } from './types';
import { clamp, lerp, mod, wrapAngle, wrapDelta } from '../shared/math';

export class FlyWorld extends World {
  override readonly mode = 'fly' as const;

  // ------------------------------------------------------------ movement
  protected override drive(b: Bike, input: InputState, dt: number) {
    const C = CONFIG, F = C.fly, st = b.stats;
    this.updateBoost(b, input, dt);
    const speed = Math.hypot(b.vs, b.vd, b.vh);
    const lootBoost = b.boostTimer > 0;
    const top = st.topSpeed * (lootBoost ? C.loot.speedBoostMult : 1) * (b.boosting ? C.boost.topSpeedMult : 1);
    const attached = b.rip.phase === 'attached';
    b.powerTurning = input.powerTurn && !attached;
    b.grounded = false;

    if (attached && speed > 1) {
      b.heading = Math.atan2(b.vd, b.vs);
      b.pitch = Math.atan2(b.vh, Math.hypot(b.vs, b.vd));
    } else {
      const rate = lerp(C.bike.steerLow, C.bike.steerHigh, clamp(speed / C.bike.topSpeed, 0, 1))
        * st.steerMult * (b.powerTurning ? C.bike.powerTurnSteerMult : 1);
      b.heading = wrapAngle(b.heading + input.steer * rate * dt);
      b.pitch += input.pitch * F.pitchRate * st.steerMult * dt;
      if (Math.abs(input.pitch) < 0.05) b.pitch *= Math.exp(-F.autoLevel * dt); // drift back to level
      b.pitch = clamp(b.pitch, -F.maxPitch, F.maxPitch);
    }
    b.steerVisual = lerp(b.steerVisual, attached ? 0 : input.steer * (b.powerTurning ? 1.4 : 1), 1 - Math.exp(-10 * dt));

    // forward vector in track space (s, d, h)
    const cp = Math.cos(b.pitch);
    const fx = cp * Math.cos(b.heading), fy = cp * Math.sin(b.heading), fz = Math.sin(b.pitch);
    let vf = b.vs * fx + b.vd * fy + b.vh * fz;
    let px = b.vs - fx * vf, py = b.vd - fy * vf, pz = b.vh - fz * vf; // sideways slip

    if (vf > top) vf -= (vf - top) * C.bike.overspeedBleed * dt;
    const throttle = b.boosting ? 1 : input.throttle;
    if (throttle > 0 && vf < top) {
      const accel = st.accel * (lootBoost ? 1.5 : 1) * (b.boosting ? C.boost.accelMult : 1);
      vf += accel * throttle * (1 - Math.max(0, vf) / top) * dt;
    }
    if (input.brake > 0) vf = Math.max(0, vf - C.bike.brake * input.brake * dt);
    if (throttle === 0 && input.brake === 0) vf -= Math.sign(vf) * Math.min(Math.abs(vf), C.bike.coastDrag * dt);
    if (b.powerTurning && vf > 20) vf -= C.bike.powerTurnDrag * dt;

    const grip = attached ? 0 : b.powerTurning ? C.bike.powerTurnGrip : st.grip * F.gripMult;
    const keep = Math.exp(-grip * dt);
    px *= keep; py *= keep; pz *= keep;

    b.vs = fx * vf + px;
    b.vd = fy * vf + py;
    b.vh = fz * vf + pz;

    // the tube bends; a little of that pushes you toward the outside wall
    const k = this.track.curvatureAt(b.s);
    b.vd -= k * b.vs * Math.abs(b.vs) * C.physics.curvePush * F.curvePushMult * dt;

    b.s += b.vs * dt;
    b.d += b.vd * dt;
    b.h += b.vh * dt;
  }

  /** No gravity, ramps or ground underwater. Space is the air-brake (handled as brake input). */
  protected override vertical(_b: Bike, _input: InputState, _dt: number) {}

  // ------------------------------------------------------------ tube wall
  protected override collideWalls(b: Bike) {
    const C = CONFIG;
    const lim = this.track.radiusAt(b.s) - C.fly.shipRadius;
    const r = Math.hypot(b.d, b.h);
    if (r <= lim) return;
    const nx = b.d / r, ny = b.h / r;
    b.d = nx * lim; b.h = ny * lim;
    const impact = b.vd * nx + b.vh * ny;
    if (impact > 0) {
      b.vd -= nx * impact * 1.25; b.vh -= ny * impact * 1.25;
      b.vs *= 0.97;
      const dmg = Math.max(0, impact - C.combat.wallDamageThreshold) * C.combat.wallDamageK;
      if (dmg > 0) this.damage(b, dmg, null, 'wall');
    }
  }

  // ------------------------------------------------------------ ripline
  /** Fire toward one side (and along your pitch); hit the tube wall. */
  protected override findWallAnchor(b: Bike, side: -1 | 1): { anchor: Anchor; s: number; d: number; dist: number } | null {
    const R = CONFIG.ripline, L = this.track.length, range = b.stats.ripRange;
    const a = b.heading + side * R.wallRayAngle;
    const cp = Math.cos(b.pitch * 0.6);
    const dx = cp * Math.cos(a), dy = cp * Math.sin(a), dz = Math.sin(b.pitch * 0.6);
    const rad = this.track.radiusAt(b.s + 15);
    // solve |(d + t dy, h + t dz)| = rad for t > 0
    const A = dy * dy + dz * dz, B = 2 * (b.d * dy + b.h * dz), Cc = b.d * b.d + b.h * b.h - rad * rad;
    if (A < 1e-6) return null;
    const disc = B * B - 4 * A * Cc;
    if (disc < 0) return null;
    const t = (-B + Math.sqrt(disc)) / (2 * A);
    if (t < 1 || t > range) return null;
    const s = mod(b.s + dx * t, L), d = b.d + dy * t, h = b.h + dz * t;
    return { anchor: { kind: 'wall', s, d, h }, s, d, dist: t };
  }

  /** Lines are 3D: anyone flying within reach of a connected line gets hit. */
  protected override checkBarriers() {
    const R = CONFIG.ripline, F = CONFIG.fly, L = this.track.length;
    for (const o of this.bikes) {
      const r = o.rip;
      if (r.phase !== 'attached' || !r.anchor || o.state !== 'racing') continue;
      const ap = this.anchorPos(r.anchor);
      if (!ap) continue;
      for (const v of this.bikes) {
        if (v === o || v.state !== 'racing' || v.invulnTimer > 0) continue;
        if (r.anchor.kind === 'bike' && r.anchor.id === v.id) continue;
        const last = r.hitVictims.get(v.id);
        if (last !== undefined && this.time - last < 0.6) continue;
        const ax = wrapDelta(v.s, o.s, L), ay = o.d, az = o.h;
        const bx = wrapDelta(v.s, ap.s, L), by = ap.d, bz = ap.h ?? o.h;
        if (Math.min(Math.abs(ax), Math.abs(bx)) > R.range * 2) continue;
        const dist = Math.min(
          segDist(ax, ay, az, bx, by, bz, 0, v.d, v.h),
          segDist(ax, ay, az, bx, by, bz, wrapDelta(v.s, v.prevS, L), v.prevD, v.h - v.vh / CONFIG.tickRate),
        );
        if (dist > F.lineHitRadius) continue;
        const relSpeed = Math.hypot(v.vs - o.vs, v.vd - o.vd, v.vh - o.vh);
        const dmg = (R.barrierBaseDamage + R.barrierSpeedDamage * relSpeed) * o.stats.barrierDamageMult;
        r.hitVictims.set(v.id, this.time);
        v.vs *= R.barrierSpeedKeep; v.vd *= R.barrierSpeedKeep; v.vh *= R.barrierSpeedKeep;
        this.damage(v, dmg, o.id, 'line');
      }
    }
  }

  // ------------------------------------------------------------ loot & respawn
  protected override placeLoot(l: Loot) {
    super.placeLoot(l);
    const rad = this.track.radiusAt(l.s) - 3;
    const a = this.rng.range(0, Math.PI * 2), r = Math.sqrt(this.rng.next()) * rad;
    l.d = Math.cos(a) * r; l.h = Math.sin(a) * r;
  }

  protected override respawn(b: Bike) {
    super.respawn(b);
    b.h = 0; b.vh = 0; b.pitch = 0;
  }
}

/** Distance from point P to segment AB in 3D. */
function segDist(ax: number, ay: number, az: number, bx: number, by: number, bz: number, px: number, py: number, pz: number) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const l2 = abx * abx + aby * aby + abz * abz || 1;
  const t = clamp(((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / l2, 0, 1);
  return Math.hypot(ax + abx * t - px, ay + aby * t - py, az + abz * t - pz);
}
