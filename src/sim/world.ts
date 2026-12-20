// The authoritative game simulation. Pure TypeScript, no rendering, seeded RNG,
// fixed timestep: the same code can later run on a multiplayer server.

import { CONFIG } from './config';
import { Track, MEDIAN_D, MEDIAN_HALF } from './track';
import {
  Anchor, Bike, Debris, GameEvent, InputState, Loot, LootKind, RiplineState, DamageCause, RayHit, emptyInput,
} from './types';
import { UPGRADES, UpgradeId, computeStats, rollOffer } from './upgrades';
import { Rng, V3, clamp, lerp, mod, projT, side2, wrapAngle, wrapDelta } from '../shared/math';

export interface WorldOptions {
  seed?: number;
  allowBikeAnchors?: boolean;
  raceDuration?: number;  // seconds
  raceElapsed?: number;   // seconds already elapsed when the world starts (drop-in)
}

const newRip = (): RiplineState => ({
  phase: 'ready', side: 1, aimed: false, tetherTime: 0, tetherAcc: 0, anchor: null, flightTime: 0, flightDuration: 0, ropeLen: 0, targetLen: 0,
  attachTime: 0, swept: 0, lastDir: [1, 0, 0], cooldown: 0, cooldownMax: 1, hitVictims: new Map(),
  prevAnchorS: 0, prevAnchorD: 0,
});

export class World {
  readonly track: Track;
  readonly rng: Rng;
  readonly mode: 'drive' | 'fly' = 'drive';
  readonly bikes: Bike[] = [];
  readonly loot: Loot[] = [];
  // ---- destruction state (one number per wall panel / pillar: cheap to network) ----
  readonly destructible: boolean;
  readonly wallHP: [Float32Array, Float32Array];   // [left, right]
  readonly pillarHP: Float32Array;
  readonly debris: Debris[] = [];
  /** bumps whenever anything breaks/repairs/gets hit (renderer re-syncs) */
  destructionVersion = 0;
  private repairs: { kind: 'wall' | 'pillar'; side: number; i: number; at: number }[] = [];
  private nextDebrisId = 1;
  readonly events: GameEvent[] = [];
  allowBikeAnchors: boolean;
  time = 0;
  raceDuration: number;
  raceElapsed: number;
  protected nextId = 1;

  constructor(track: Track, opts: WorldOptions = {}) {
    this.track = track;
    this.rng = new Rng(opts.seed ?? 1234);
    this.allowBikeAnchors = opts.allowBikeAnchors ?? CONFIG.ripline.allowBikeAnchors;
    this.raceDuration = opts.raceDuration ?? CONFIG.race.durationMinutes * 60;
    this.raceElapsed = opts.raceElapsed ?? 0;
    this.destructible = !track.tunnel;
    const panels = Math.ceil(track.length / CONFIG.destruction.wallPanel);
    this.wallHP = [new Float32Array(panels).fill(CONFIG.destruction.wallHP), new Float32Array(panels).fill(CONFIG.destruction.wallHP)];
    this.pillarHP = new Float32Array(track.pillars.length).fill(CONFIG.destruction.pillarHP);
    for (let i = 0; i < CONFIG.loot.count; i++) {
      const l: Loot = { id: i, s: 0, d: 0, h: 0, kind: 'speed', active: false, respawnAt: 0 };
      this.placeLoot(l);
      this.loot.push(l);
    }
  }

  get raceRemaining() { return Math.max(0, this.raceDuration - this.raceElapsed); }
  get raceOver() { return this.raceElapsed >= this.raceDuration; }

  bike(id: number) { return this.bikes.find((b) => b.id === id); }

  addBike(name: string, isBot: boolean, color: number, s = 10, d = 0): Bike {
    const upgrades: UpgradeId[] = [];
    const stats = computeStats(upgrades);
    const b: Bike = {
      id: this.nextId++, name, isBot, color,
      s, d, h: 0, vs: 0, vd: 0, vh: 0, heading: 0, pitch: 0, grounded: true, prevS: s, prevD: d,
      state: 'racing', health: stats.maxHealth, upgrades, stats, rip: newRip(),
      respawnTimer: 0, invulnTimer: CONFIG.combat.invulnTime, fallTimer: 0, boostTimer: 0, boostTank: 1, boosting: false, boostRecharge: 0, regenTimer: 0, regenRate: 0,
      laps: 0, lapStartTime: this.time, lastLapTime: 0, bestLap: 0, passedHalf: false,
      scoreBanked: 0, scoreUnbanked: 0, creditsEarned: 0, cleanStreak: 0, hitThisLap: false, lapsSinceDeath: 0,
      kills: 0, deaths: 0, joinTime: this.time, lastAttacker: null,
      offer: null, prevInput: emptyInput(), steerVisual: 0, powerTurning: false,
    };
    this.bikes.push(b);
    return b;
  }

  removeBike(id: number) {
    const i = this.bikes.findIndex((b) => b.id === id);
    if (i >= 0) this.bikes.splice(i, 1);
    for (const o of this.bikes) if (o.rip.anchor?.kind === 'bike' && o.rip.anchor.id === id) this.releaseRip(o, false);
  }

  bounty(b: Bike) {
    return Math.min(CONFIG.scoring.bountyMax, CONFIG.scoring.bountyPerLap * b.lapsSinceDeath);
  }

  /** Strip-space position of an anchor, or null if it no longer exists. */
  /** h is only set when the anchor has a height that matters (flight mode). */
  anchorPos(a: Anchor): { s: number; d: number; h?: number } | null {
    if (a.kind === 'pillar') { const p = this.track.pillars[a.index]; return p && this.pillarHP[a.index] > 0 ? { s: p.s, d: p.d } : null; }
    if (a.kind === 'wall') return { s: a.s, d: a.d, h: a.h };
    const t = this.bike(a.id);
    if (!t || t.state !== 'racing') return null;
    return this.mode === 'fly' ? { s: t.s, d: t.d, h: t.h } : { s: t.s, d: t.d };
  }

  /** Vector from anchor to rider in track space (z = 0 for anchors without height). */
  protected ripDelta(b: Bike, ap: { s: number; d: number; h?: number }): [number, number, number] {
    return [wrapDelta(ap.s, b.s, this.track.length), b.d - ap.d, ap.h === undefined ? 0 : b.h - ap.h];
  }

  // ======================================================================
  step(dt: number, inputs: Map<number, InputState>) {
    this.time += dt;
    this.raceElapsed += dt;

    for (const b of this.bikes) {
      b.prevS = b.s; b.prevD = b.d;
      if (b.rip.anchor) {
        const ap = this.anchorPos(b.rip.anchor);
        if (ap) { b.rip.prevAnchorS = ap.s; b.rip.prevAnchorD = ap.d; }
      }
    }

    for (const b of this.bikes) {
      const input = inputs.get(b.id) ?? emptyInput();
      this.timers(b, dt);

      if (b.state === 'dead') {
        b.respawnTimer -= dt;
        if (b.respawnTimer <= 0) this.respawn(b);
        b.prevInput = input;
        continue;
      }
      if (b.state === 'falling') {
        b.fallTimer -= dt;
        if (b.fallTimer <= 0) this.wreck(b, 'fell');
        b.prevInput = input;
        continue;
      }

      this.handleOffer(b, input);
      this.handleRipInput(b, input);
      this.drive(b, input, dt);
      this.ripPhysics(b, dt);
      this.vertical(b, input, dt);
      this.collideWalls(b);
      this.collideMedian(b);
      this.surfaceZones(b, dt);
      this.collidePillars(b);
      this.checkLap(b);
      b.prevInput = input;
    }

    this.collideBikes();
    this.updateDebris(dt);
    this.updateRepairs();
    this.checkBarriers();
    this.updateLoot();
  }

  // ---------------------------------------------------------------- timers
  protected timers(b: Bike, dt: number) {
    b.invulnTimer = Math.max(0, b.invulnTimer - dt);
    b.boostTimer = Math.max(0, b.boostTimer - dt);
    if (b.regenTimer > 0) {
      b.regenTimer -= dt;
      b.health = Math.min(b.stats.maxHealth, b.health + b.regenRate * dt);
    }
    const r = b.rip;
    if (r.phase === 'cooldown') {
      r.cooldown -= dt;
      if (r.cooldown <= 0) { r.phase = 'ready'; r.cooldown = 0; }
    }
    if (b.offer && this.time > b.offer.expires) b.offer = null;
  }

  // ---------------------------------------------------------------- upgrades
  protected handleOffer(b: Bike, input: InputState) {
    if (!b.offer || input.pick < 1 || input.pick > b.offer.choices.length) return;
    const id = b.offer.choices[input.pick - 1];
    b.offer = null;
    this.applyUpgrade(b, id);
  }

  applyUpgrade(b: Bike, id: UpgradeId) {
    const def = UPGRADES[id];
    if (def.kind === 'stack') {
      const hpFrac = b.health / b.stats.maxHealth;
      b.upgrades.push(id);
      b.stats = computeStats(b.upgrades);
      if (id === 'chassis') b.health = hpFrac * b.stats.maxHealth + 20;
      b.health = Math.min(b.health, b.stats.maxHealth);
    } else if (id === 'nanorepair') {
      b.regenTimer = 5; b.regenRate = (b.stats.maxHealth * 0.5) / 5;
    } else if (id === 'slingshot') {
      b.vs *= 1.4; b.vd *= 1.4;
    }
    this.events.push({ type: 'upgrade', bike: b.id, upgrade: id });
  }

  // ---------------------------------------------------------------- driving
  /** Shift boost: drains while held, refills after a short delay. */
  protected updateBoost(b: Bike, input: InputState, dt: number) {
    const B = CONFIG.boost;
    const canStart = b.boosting || b.boostTank >= B.minToStart;
    b.boosting = input.boost && canStart && b.boostTank > 0;
    if (b.boosting) {
      b.boostTank = Math.max(0, b.boostTank - dt / B.capacity);
      b.boostRecharge = B.rechargeDelay;
    } else if (b.boostRecharge > 0) {
      b.boostRecharge -= dt;
    } else {
      b.boostTank = Math.min(1, b.boostTank + dt / B.rechargeTime);
    }
  }

  protected drive(b: Bike, input: InputState, dt: number) {
    const C = CONFIG, st = b.stats;
    const speed = Math.hypot(b.vs, b.vd);
    const B = C.boost;
    this.updateBoost(b, input, dt);
    const boosting = b.boostTimer > 0;
    const top = st.topSpeed * (boosting ? C.loot.speedBoostMult : 1) * (b.boosting ? B.topSpeedMult : 1);
    const attached = b.rip.phase === 'attached';
    // Track-space heading follows the road by itself. Turn assist < 1 takes some of
    // that away: the bike keeps going straight in the world unless you steer.
    const assist = clamp(input.turnAssist ?? C.bike.turnAssist, 0, 1);
    if (assist < 1 && this.mode !== 'fly') {
      const da = -(1 - assist) * this.track.curvatureAt(b.s) * b.vs * dt;
      if (da !== 0) {
        const c = Math.cos(da), s = Math.sin(da);
        const vs = b.vs * c - b.vd * s, vd = b.vs * s + b.vd * c;
        b.vs = vs; b.vd = vd;
        b.heading = wrapAngle(b.heading + da);
      }
    }
    b.powerTurning = input.powerTurn && b.grounded && !attached;

    if (attached && speed > 1) {
      b.heading = Math.atan2(b.vd, b.vs);
    } else {
      const rate = lerp(C.bike.steerLow, C.bike.steerHigh, clamp(speed / C.bike.topSpeed, 0, 1))
        * st.steerMult * (b.powerTurning ? C.bike.powerTurnSteerMult : 1) * (b.grounded ? 1 : C.physics.airSteer);
      b.heading = wrapAngle(b.heading + input.steer * rate * dt);
    }
    b.steerVisual = lerp(b.steerVisual, attached ? 0 : input.steer * (b.powerTurning ? 1.4 : 1), 1 - Math.exp(-10 * dt));

    const fx = Math.cos(b.heading), fy = Math.sin(b.heading);
    const rx = -fy, ry = fx;
    let vf = b.vs * fx + b.vd * fy;
    let vl = b.vs * rx + b.vd * ry;

    if (vf > top) vf -= (vf - top) * C.bike.overspeedBleed * dt * (b.grounded ? 1 : 0.3);

    if (b.grounded) {
      const throttle = b.boosting ? 1 : input.throttle;
      if (throttle > 0 && vf < top) {
        const accel = st.accel * (boosting ? 1.5 : 1) * (b.boosting ? B.accelMult : 1);
        vf += accel * throttle * (1 - Math.max(0, vf) / top) * dt;
      }
      if (input.brake > 0) vf = Math.max(-15, vf - C.bike.brake * input.brake * dt);
      if (input.throttle === 0 && input.brake === 0) vf -= Math.sign(vf) * Math.min(Math.abs(vf), C.bike.coastDrag * dt);
      if (b.powerTurning && vf > 20) vf -= C.bike.powerTurnDrag * dt;
      const grip = attached ? 0 : b.powerTurning ? C.bike.powerTurnGrip : st.grip;
      vl *= Math.exp(-grip * dt);
    }

    b.vs = fx * vf + rx * vl;
    b.vd = fy * vf + ry * vl;

    if (b.grounded) {
      // centrifugal push on curves & gravity along slopes
      const k = this.track.curvatureAt(b.s);
      b.vd -= k * b.vs * Math.abs(b.vs) * C.physics.curvePush * dt;
      b.vs -= C.physics.gravity * this.track.slopeAt(b.s) * dt;
    }

    b.s += b.vs * dt;
    b.d += b.vd * dt;
  }

  // ---------------------------------------------------------------- vertical / hazards
  protected vertical(b: Bike, input: InputState, dt: number) {
    const C = CONFIG, tr = this.track;
    const groundPrev = tr.groundAt(b.prevS, b.d);
    const ground = tr.groundAt(b.s, b.d);
    const speed = Math.hypot(b.vs, b.vd);

    if (b.grounded) {
      if (input.jump && !b.prevInput.jump) {
        b.grounded = false; b.vh = C.physics.jumpSpeed;
        this.events.push({ type: 'jump', bike: b.id });
      } else if (ground === null) {
        // drove off a ramp lip (or straight into the gap)
        const f = tr.featureAt(b.prevS, b.d);
        b.grounded = false;
        b.vh = f?.type === 'ramp' ? (f.launch ?? 0.28) * Math.max(0, b.vs) : 0;
        if (b.vh > 0) this.events.push({ type: 'launch', bike: b.id });
      } else if (groundPrev !== null && ground < groundPrev - 0.5) {
        const f = tr.featureAt(b.prevS, b.d);
        b.grounded = false;
        b.vh = f?.type === 'ramp' ? (f.launch ?? 0.28) * Math.max(0, b.vs) : 0;
        if (b.vh > 0) this.events.push({ type: 'launch', bike: b.id });
      } else {
        b.h = ground;
      }
      // loop: too slow while upside-down = fall off
      if (b.grounded && tr.upYAt(b.s) < -0.2 && speed < C.physics.loopMinSpeed) this.startFall(b);
    }

    if (!b.grounded && b.state === 'racing') {
      b.vh -= C.physics.gravity * dt;
      b.h += b.vh * dt;
      if (ground !== null && b.h <= ground) {
        const impact = -b.vh;
        b.h = ground; b.vh = 0; b.grounded = true;
        this.events.push({ type: 'land', bike: b.id, impact });
      } else if (ground === null && b.h < -1.5) {
        this.startFall(b);
      }
    }
  }

  protected startFall(b: Bike) {
    if (b.state !== 'racing') return;
    b.state = 'falling';
    b.fallTimer = CONFIG.physics.fallTime;
    this.releaseRip(b, false);
  }

  // ---------------------------------------------------------------- collisions
  /** Wall panel index at s (and whether that panel is still standing). */
  wallPanel(s: number) { return Math.floor(mod(s, this.track.length) / CONFIG.destruction.wallPanel) % this.wallHP[0].length; }
  wallStanding(side: number, s: number) { return !this.destructible || this.wallHP[side < 0 ? 0 : 1][this.wallPanel(s)] > 0; }

  protected collideWalls(b: Bike) {
    const C = CONFIG, D = C.destruction;
    const hw = this.track.halfWidth;
    const lim = hw - C.physics.bikeRadius;
    if (b.d <= lim && b.d >= -lim) return;
    const sgn = Math.sign(b.d) as -1 | 1;
    if (!this.wallStanding(sgn, b.s)) {
      // wall's gone: nothing between you and the drop
      if (Math.abs(b.d) > hw + D.fallMargin && b.grounded) this.startFall(b);
      return;
    }
    b.d = sgn * lim;
    const impact = b.vd * sgn;
    if (impact > 0) {
      b.vd = -b.vd * 0.25;
      b.vs *= 0.97;
      const dmg = Math.max(0, impact - C.combat.wallDamageThreshold) * C.combat.wallDamageK;
      if (dmg > 0) this.damage(b, dmg, null, 'wall');
      if (this.destructible && impact > D.wallMinImpact && b.h < 2) {
        this.hitWall(sgn, this.wallPanel(b.s), Math.min(D.wallHP * D.wallHitCap, impact * D.wallDamageK), b.lastAttacker?.id ?? b.id);
      }
    }
  }

  /** Fork medians: a low wall down the middle of the road. */
  protected collideMedian(b: Bike) {
    const tr = this.track;
    if (!tr.zones.length) return;
    const z = tr.zoneAt(b.s, 'median');
    if (!z) return;
    const C = CONFIG;
    const gl = tr.groundAt(b.s, MEDIAN_D - 1), gr = tr.groundAt(b.s, MEDIAN_D + 1);
    const top = Math.max(gl ?? 0, gr ?? 0) + 1.3;
    if (b.h > top) return;
    const min = MEDIAN_HALF + C.physics.bikeRadius;
    const rel = b.d - MEDIAN_D;
    if (Math.abs(rel) >= min) return;
    // stay on the side you came from
    const prevRel = b.prevD - MEDIAN_D;
    const side = Math.abs(prevRel) > 0.05 ? Math.sign(prevRel) : (Math.sign(rel) || 1);
    b.d = MEDIAN_D + side * min;
    // a line can't drag you through the median: it snaps
    if (b.rip.phase === 'attached') this.releaseRip(b, false);
    const impact = -b.vd * side;
    if (impact > 0) {
      b.vd = side * Math.abs(b.vd) * 0.25; // bounce away
      b.vs *= 0.97;
      const dmg = Math.max(0, impact - C.combat.wallDamageThreshold) * C.combat.wallDamageK;
      if (dmg > 0) this.damage(b, dmg, null, 'wall');
    }
  }

  /** Boost pads push you past top speed; rough tarmac drags you down. */
  protected surfaceZones(b: Bike, dt: number) {
    const tr = this.track;
    if (!tr.zones.length || !b.grounded) return;
    const Z = CONFIG.zones;
    if (tr.zoneAt(b.s, 'boost', b.d)) {
      const cap = b.stats.topSpeed * Z.boostPadTop;
      if (b.vs < cap) b.vs = Math.min(cap, b.vs + Z.boostPadAccel * dt);
      if (!b.onPad) this.events.push({ type: 'boostPad', bike: b.id });
      b.onPad = true;
    } else {
      b.onPad = false;
      if (tr.zoneAt(b.s, 'rough', b.d)) {
        const cap = b.stats.topSpeed * Z.roughTop;
        if (b.vs > cap) b.vs = Math.max(cap, b.vs - Z.roughDrag * dt);
      }
    }
  }

  protected hitWall(side: -1 | 1, panel: number, amount: number, by: number) {
    const D = CONFIG.destruction;
    const arr = this.wallHP[side < 0 ? 0 : 1];
    if (arr[panel] <= 0) return;
    const wasFull = arr[panel] >= D.wallHP;
    arr[panel] = Math.max(0, arr[panel] - amount);
    this.destructionVersion++;
    if (wasFull) this.scheduleRepair('wall', side, panel);
    if (arr[panel] <= 0) {
      const s = (panel + 0.5) * D.wallPanel;
      for (let k = 0; k < D.debrisPerPanel; k++) {
        this.spawnDebris(s + this.rng.range(-2, 2), side * (this.track.halfWidth - this.rng.range(0.6, 3.5)));
      }
      for (const o of this.bikes) {
        const an = o.rip.anchor;
        if (an?.kind === 'wall' && Math.sign(an.d) === side && this.wallPanel(an.s) === panel) this.releaseRip(o, false);
      }
      this.events.push({ type: 'wallBreak', side, panel, s, by });
    } else {
      this.events.push({ type: 'wallHit', side, panel, hp: arr[panel] });
    }
  }

  protected hitPillar(i: number, amount: number, by: number) {
    const D = CONFIG.destruction;
    if (this.pillarHP[i] <= 0) return;
    const wasFull = this.pillarHP[i] >= D.pillarHP;
    this.pillarHP[i] = Math.max(0, this.pillarHP[i] - amount);
    this.destructionVersion++;
    if (wasFull) this.scheduleRepair('pillar', 0, i);
    if (this.pillarHP[i] <= 0) {
      const p = this.track.pillars[i];
      for (let k = 0; k < D.debrisPerPillar; k++) {
        const a = this.rng.range(0, Math.PI * 2), r = p.radius + this.rng.range(0, 3);
        this.spawnDebris(p.s + Math.cos(a) * r, p.d + Math.sin(a) * r);
      }
      // anyone swinging on it is let go
      for (const o of this.bikes) if (o.rip.anchor?.kind === 'pillar' && o.rip.anchor.index === i) this.releaseRip(o, false);
      this.events.push({ type: 'pillarBreak', index: i, by });
    } else {
      this.events.push({ type: 'pillarHit', index: i, hp: this.pillarHP[i] });
    }
  }

  private scheduleRepair(kind: 'wall' | 'pillar', side: number, i: number) {
    const D = CONFIG.destruction;
    this.repairs.push({ kind, side, i, at: this.time + this.rng.range(D.repairMin, D.repairMax) });
  }

  private updateRepairs() {
    if (!this.repairs.length) return;
    const D = CONFIG.destruction;
    for (let k = this.repairs.length - 1; k >= 0; k--) {
      const r = this.repairs[k];
      if (this.time < r.at) continue;
      if (r.kind === 'wall') this.wallHP[r.side < 0 ? 0 : 1][r.i] = D.wallHP;
      else this.pillarHP[r.i] = D.pillarHP;
      this.repairs.splice(k, 1);
      this.destructionVersion++;
      this.events.push({ type: 'repair', what: r.kind });
    }
  }

  protected spawnDebris(s: number, d: number) {
    const D = CONFIG.destruction;
    const L = this.track.length;
    s = mod(s, L);
    if (this.track.groundAt(s, d) === null) return; // falls into a gap
    this.debris.push({ id: this.nextDebrisId++, s, d, vs: this.rng.range(-3, 3), vd: this.rng.range(-3, 3), r: this.rng.range(0.45, 1.0), spin: this.rng.range(0, Math.PI * 2) });
    if (this.debris.length > D.debrisMax) this.debris.shift();
  }

  /** Chunks slide to a stop; riders who clip them get slowed and scratched, and kick them along. */
  private updateDebris(dt: number) {
    if (!this.debris.length) return;
    const D = CONFIG.destruction, L = this.track.length, hw = this.track.halfWidth;
    for (const p of this.debris) {
      if (p.cool) p.cool = Math.max(0, p.cool - dt);
      if (p.vs !== 0 || p.vd !== 0) {
        p.s = mod(p.s + p.vs * dt, L); p.d += p.vd * dt;
        const k = Math.exp(-D.debrisFriction * dt);
        p.vs *= k; p.vd *= k;
        if (Math.abs(p.vs) + Math.abs(p.vd) < 0.05) { p.vs = 0; p.vd = 0; }
        if (Math.abs(p.d) > hw - p.r && this.wallStanding(p.d, p.s)) { p.d = Math.sign(p.d) * (hw - p.r); p.vd = -p.vd * 0.3; }
      }
    }
    for (const b of this.bikes) {
      if (b.state !== 'racing' || b.h > 1.2) continue;
      for (const p of this.debris) {
        if (p.cool) continue;
        const dx = wrapDelta(p.s, b.s, L);
        if (Math.abs(dx) > 2) continue;
        const dy = b.d - p.d;
        const dist = Math.hypot(dx, dy), min = p.r + CONFIG.physics.bikeRadius * 0.6;
        if (dist >= min) continue;
        const sp = Math.hypot(b.vs, b.vd);
        if (sp < 4) continue;
        // kick the chunk ahead/aside and lose a little speed
        const nx = dist > 1e-3 ? -dx / dist : 1, ny = dist > 1e-3 ? -dy / dist : 0;
        const side = Math.abs(ny) > 0.2 ? Math.sign(ny) : (this.rng.next() < 0.5 ? -1 : 1);
        p.vs = b.vs * 0.8 + nx * 4; p.vd = b.vd * 0.5 + side * 9;
        p.cool = 0.6;
        p.s = mod(p.s + nx * (min - dist), L); p.d += ny * (min - dist);
        b.vs *= D.debrisSlow; b.vd *= D.debrisSlow;
        if (sp > 25) this.damage(b, D.debrisDamage, null, 'debris');
      }
    }
    // chunks pushed off a broken edge fall away
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const p = this.debris[i];
      if (Math.abs(p.d) > hw + 1 || this.track.groundAt(p.s, p.d) === null) { this.debris.splice(i, 1); this.destructionVersion++; }
    }
  }

  protected collidePillars(b: Bike) {
    const C = CONFIG, L = this.track.length;
    for (let pi = 0; pi < this.track.pillars.length; pi++) {
      const p = this.track.pillars[pi];
      if (this.pillarHP[pi] <= 0) continue;
      const dx = wrapDelta(p.s, b.s, L);
      if (Math.abs(dx) > p.radius + 3) continue;
      const dy = b.d - p.d;
      const dist = Math.hypot(dx, dy);
      const min = p.radius + C.physics.bikeRadius;
      if (dist >= min || b.h > p.height) continue;
      const nx = dist > 1e-4 ? dx / dist : -1, ny = dist > 1e-4 ? dy / dist : 0;
      b.s += nx * (min - dist); b.d += ny * (min - dist);
      const vn = b.vs * nx + b.vd * ny;
      if (vn < 0) {
        b.vs -= nx * vn * 1.3; b.vd -= ny * vn * 1.3;
        b.vs *= 0.85; b.vd *= 0.85;
        const dmg = -vn * C.combat.pillarDamageK;
        if (dmg > 2) this.damage(b, dmg, null, 'pillar');
        if (this.destructible && -vn > C.destruction.wallMinImpact) this.hitPillar(pi, -vn * C.destruction.pillarDamageK, b.lastAttacker?.id ?? b.id);
      }
    }
  }

  protected collideBikes() {
    const C = CONFIG, L = this.track.length, R = C.physics.bikeRadius;
    const live = this.bikes.filter((b) => b.state === 'racing');
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const a = live[i], b = live[j];
        const dx = wrapDelta(a.s, b.s, L);
        if (Math.abs(dx) > 2 * R) continue;
        const dy = b.d - a.d;
        const dist = Math.hypot(dx, dy);
        if (dist >= 2 * R || Math.abs(a.h - b.h) > 1.2) continue;
        const nx = dist > 1e-4 ? dx / dist : 1, ny = dist > 1e-4 ? dy / dist : 0;
        const push = (2 * R - dist) / 2;
        a.s -= nx * push; a.d -= ny * push; b.s += nx * push; b.d += ny * push;
        const rel = (b.vs - a.vs) * nx + (b.vd - a.vd) * ny;
        if (rel < 0) {
          const imp = rel * 0.7;
          a.vs += nx * imp; a.vd += ny * imp;
          b.vs -= nx * imp; b.vd -= ny * imp;
          const dmg = Math.max(0, -rel - C.combat.bikeCollisionThreshold) * C.combat.bikeCollisionK;
          if (dmg > 0 && a.invulnTimer <= 0 && b.invulnTimer <= 0) {
            this.damage(a, dmg, b.id, 'bike');
            this.damage(b, dmg, a.id, 'bike');
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------- damage & death
  damage(v: Bike, amount: number, attackerId: number | null, cause: DamageCause) {
    if (v.state !== 'racing' || v.invulnTimer > 0) return;
    const dealt = Math.min(v.health, amount * v.stats.damageMult);
    v.health -= dealt;
    v.hitThisLap = true;
    if (attackerId !== null) {
      const a = this.bike(attackerId);
      if (a) a.scoreUnbanked += dealt * CONFIG.scoring.damagePointsPerHp;
      v.lastAttacker = { id: attackerId, time: this.time };
    }
    this.events.push({ type: 'damage', victim: v.id, attacker: attackerId, amount: dealt, cause });
    if (v.health <= 0) this.wreck(v, cause);
  }

  protected wreck(v: Bike, cause: DamageCause | 'fell') {
    const C = CONFIG;
    const la = v.lastAttacker;
    const killer = la && this.time - la.time <= C.combat.attackerCreditWindow ? this.bike(la.id) : undefined;
    let points = 0;
    if (killer && killer.id !== v.id) {
      points = (cause === 'fell' ? C.scoring.knockOffPoints : C.scoring.killPoints) + this.bounty(v);
      killer.scoreUnbanked += points;
      killer.kills++;
    }
    v.state = 'dead';
    v.respawnTimer = C.combat.respawnDelay;
    v.deaths++;
    v.scoreUnbanked = 0;
    v.lapsSinceDeath = 0;
    v.cleanStreak = 0;
    v.lastAttacker = null;
    v.regenTimer = 0;
    v.boostTimer = 0;
    v.boosting = false;
    // perk loss
    const mode = C.scoring.deathPerkLoss;
    if (mode === 'all') v.upgrades = [];
    else if (mode === 'half') {
      const lose = Math.ceil(v.upgrades.length / 2);
      for (let i = 0; i < lose; i++) v.upgrades.splice(Math.floor(this.rng.next() * v.upgrades.length), 1);
    }
    v.stats = computeStats(v.upgrades);
    this.releaseRip(v, false);
    for (const o of this.bikes) if (o.rip.anchor?.kind === 'bike' && o.rip.anchor.id === v.id) this.releaseRip(o, false);
    this.events.push({ type: 'wrecked', victim: v.id, killer: killer?.id ?? null, cause, points });
    // a bike blowing up against the barrier takes a chunk of it out
    if (this.destructible && cause !== 'fell' && Math.abs(v.d) > this.track.halfWidth - 3 && v.h < 2) {
      this.hitWall(Math.sign(v.d) as -1 | 1, this.wallPanel(v.s), C.destruction.wrecksBreakWall, killer?.id ?? v.id);
    }
  }

  protected respawn(b: Bike) {
    const tr = this.track;
    if (b.s + 10 >= tr.length && b.passedHalf) { this.completeLap(b); b.passedHalf = false; }
    b.s = tr.safeS(b.s + 10);
    const med = tr.zoneAt(b.s, 'median') ?? tr.zoneAt(b.s + 30, 'median');
    b.d = med ? -(med.risky ?? 1) * tr.halfWidth * 0.5 : 0;
    b.h = tr.groundAt(b.s, b.d) ?? 0; b.vh = 0; b.grounded = true;
    b.heading = 0; b.pitch = 0;
    b.vs = b.stats.topSpeed * 0.5; b.vd = 0;
    b.prevS = b.s; b.prevD = b.d;
    b.health = b.stats.maxHealth;
    b.invulnTimer = CONFIG.combat.invulnTime;
    b.state = 'racing';
    b.rip = newRip();
    b.boostTank = 1; b.boostRecharge = 0;
    this.events.push({ type: 'respawn', bike: b.id });
  }

  // ---------------------------------------------------------------- laps
  protected checkLap(b: Bike) {
    const L = this.track.length;
    if (b.s >= L) {
      b.s -= L; b.prevS -= L;
      if (b.passedHalf) this.completeLap(b);
      b.passedHalf = false;
    } else if (b.s < 0) {
      b.s += L; b.prevS += L;
      b.passedHalf = false; // reversing over the line doesn't count
    }
    if (b.s > L * 0.45 && b.s < L * 0.6) b.passedHalf = true;
  }

  protected completeLap(b: Bike) {
    const S = CONFIG.scoring;
    const lapTime = this.time - b.lapStartTime;
    b.lapStartTime = this.time;
    const clean = !b.hitThisLap;
    b.cleanStreak = clean ? b.cleanStreak + 1 : 0;
    const multiplier = Math.min(S.cleanMax, 1 + S.cleanStep * b.cleanStreak);
    const lapPts = Math.round(S.lapPoints * multiplier);
    const banked = Math.round(b.scoreUnbanked) + lapPts;
    b.scoreBanked += banked;
    b.creditsEarned += Math.floor(banked * S.creditsRate);
    b.scoreUnbanked = 0;
    b.laps++;
    b.lapsSinceDeath++;
    b.hitThisLap = false;
    b.lastLapTime = lapTime;
    const best = b.bestLap === 0 || lapTime < b.bestLap;
    if (best) b.bestLap = lapTime;
    b.offer = { choices: rollOffer(b.upgrades, () => this.rng.next()), expires: this.time + CONFIG.upgrades.offerTimeout };
    this.events.push({ type: 'lap', bike: b.id, lapTime, points: banked, clean, multiplier, best });
  }

  // ---------------------------------------------------------------- ripline
  protected handleRipInput(b: Bike, input: InputState) {
    const r = b.rip;
    const leftEdge = input.ripLeft && !b.prevInput.ripLeft;
    const rightEdge = input.ripRight && !b.prevInput.ripRight;
    const aimEdge = input.aimFire && !b.prevInput.aimFire;
    if (r.phase === 'ready' && aimEdge) {
      this.fireRipAimed(b, input.aimYaw, input.aimPitch);
      return;
    }
    if (r.phase === 'ready' && (leftEdge || rightEdge)) {
      this.fireRip(b, leftEdge ? -1 : 1);
      return;
    }
    if (r.phase === 'flying' || r.phase === 'attached') {
      const held = r.aimed ? input.aimFire : r.side < 0 ? input.ripLeft : input.ripRight;
      // tethered target can cut the line by jumping
      if (!held) this.releaseRip(b, true);
    }
    // being tethered by someone else? jump cuts it
    if (input.jump && !b.prevInput.jump && this.allowBikeAnchors) {
      for (const o of this.bikes) {
        if (o.rip.phase === 'attached' && o.rip.anchor?.kind === 'bike' && o.rip.anchor.id === b.id) {
          this.releaseRip(o, false);
          this.events.push({ type: 'ripSnap', bike: o.id });
        }
      }
    }
  }

  /** Choose the best anchor on one side: pillars/bikes in a cone first, else the wall. */
  findAnchor(b: Bike, side: -1 | 1): { anchor: Anchor; s: number; d: number; dist: number } | null {
    const R = CONFIG.ripline, L = this.track.length, range = b.stats.ripRange;
    let best: { anchor: Anchor; s: number; d: number; dist: number } | null = null;
    let bestScore = Infinity;
    const consider = (anchor: Anchor, s: number, d: number) => {
      const dx = wrapDelta(b.s, s, L), dy = d - b.d;
      const dist = Math.hypot(dx, dy);
      if (dist > range || dist < 2) return;
      const ang = wrapAngle(Math.atan2(dy, dx) - b.heading) * side;
      if (ang < R.coneMin || ang > R.coneMax) return;
      const score = Math.abs(ang - R.preferredAngle) + (dist / range) * 0.6;
      if (score < bestScore) { bestScore = score; best = { anchor, s, d, dist }; }
    };
    this.track.pillars.forEach((p, index) => { if (this.pillarHP[index] > 0 && !p.block) consider({ kind: 'pillar', index }, p.s, p.d); });
    if (this.allowBikeAnchors) {
      for (const o of this.bikes) if (o.id !== b.id && o.state === 'racing') consider({ kind: 'bike', id: o.id }, o.s, o.d);
    }
    if (best) return best;
    return this.findWallAnchor(b, side);
  }

  /** Where a line fired to one side hits the wall (road: side barrier). */
  protected findWallAnchor(b: Bike, side: -1 | 1): { anchor: Anchor; s: number; d: number; dist: number } | null {
    const R = CONFIG.ripline, L = this.track.length, range = b.stats.ripRange;
    const a = b.heading + side * R.wallRayAngle;
    const dirx = Math.cos(a), diry = Math.sin(a);
    if (diry * side > 0.05) {
      const wd = side * this.track.halfWidth;
      const t = (wd - b.d) / diry;
      if (t > 1 && t <= range) {
        const s = mod(b.s + dirx * t, L);
        if (!this.wallStanding(side, s)) return null;
        return { anchor: { kind: 'wall', s, d: wd }, s, d: wd, dist: t };
      }
    }
    return null;
  }

  // ---------------------------------------------------------------- aimed ripline
  /** World-space direction for an aim (yaw, pitch) relative to the track at s. */
  aimDirection(s: number, yaw: number, pitch: number): V3 {
    const f = this.track.frame(s);
    const cp = Math.cos(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw), sp = Math.sin(pitch);
    return {
      x: f.tan.x * cp * cy + f.right.x * cp * sy + f.up.x * sp,
      y: f.tan.y * cp * cy + f.right.y * cp * sy + f.up.y * sp,
      z: f.tan.z * cp * cy + f.right.z * cp * sy + f.up.z * sp,
    };
  }

  /** Where the line leaves the rider (a little above the seat). */
  ripOrigin(b: Bike): V3 { return this.track.worldPoint(b.s, b.d, b.h + 1.0); }

  /**
   * March a ray through the real, curved track and report the first thing a
   * ripline could latch onto: a pillar, a rider, or the wall. Hitting the road
   * surface (or running out of range) is a miss.
   */
  raycast(origin: V3, dir: V3, maxDist: number, sGuess: number, ignoreId: number, hitRiders: boolean): RayHit | null {
    const tr = this.track, L = tr.length, R = CONFIG.ripline;
    let s = sGuess;
    const step = 0.75;
    for (let t = 0; t <= maxDist; t += step) {
      const p = { x: origin.x + dir.x * t, y: origin.y + dir.y * t, z: origin.z + dir.z * t };
      const q = tr.project(p, s);
      s = q.s;
      if (Math.hypot(q.d, q.h) > tr.halfWidth + 30) return null; // ray has left the track area
      if (hitRiders) {
        for (const o of this.bikes) {
          if (o.id === ignoreId || o.state !== 'racing') continue;
          const ds = wrapDelta(q.s, o.s, L);
          if (Math.abs(ds) > 4) continue;
          if (Math.hypot(ds, o.d - q.d, o.h + 0.8 - q.h) < R.aimRiderRadius) {
            return { anchor: { kind: 'bike', id: o.id }, kind: 'bike', s: o.s, d: o.d, h: o.h, dist: t };
          }
        }
      }
      for (let i = 0; i < tr.pillars.length; i++) {
        const pl = tr.pillars[i];
        if (this.pillarHP[i] <= 0 || pl.block) continue;
        const ds = wrapDelta(pl.s, q.s, L);
        if (Math.abs(ds) > pl.radius + 2) continue;
        if (Math.hypot(ds, q.d - pl.d) < pl.radius + R.aimPillarMargin && (tr.tunnel || (q.h > -0.5 && q.h < pl.height))) {
          return { anchor: { kind: 'pillar', index: i }, kind: 'pillar', s: pl.s, d: pl.d, h: q.h, dist: t };
        }
      }
      if (tr.tunnel) {
        const rad = tr.radiusAt(q.s), r = Math.hypot(q.d, q.h);
        if (r >= rad) {
          const k = (rad - 0.05) / r;
          return { anchor: { kind: 'wall', s: q.s, d: q.d * k, h: q.h * k }, kind: 'wall', s: q.s, d: q.d * k, h: q.h * k, dist: t };
        }
      } else {
        if (Math.abs(q.d) >= tr.halfWidth && q.h < 12 && this.wallStanding(q.d, q.s)) {
          const d = Math.sign(q.d) * tr.halfWidth;
          return { anchor: { kind: 'wall', s: q.s, d }, kind: 'wall', s: q.s, d, h: q.h, dist: t };
        }
        const g = tr.groundAt(q.s, q.d);
        if (g !== null && q.h < g - 0.3) {
          // grazing the road right next to the wall (e.g. the high side of a banked turn) still grabs the wall
          if (Math.abs(q.d) > tr.halfWidth - 3 && this.wallStanding(q.d, q.s)) {
            const d = Math.sign(q.d) * tr.halfWidth;
            return { anchor: { kind: 'wall', s: q.s, d }, kind: 'wall', s: q.s, d, h: q.h, dist: t };
          }
          return null; // hit the road
        }
      }
    }
    return null;
  }

  protected fireRipAimed(b: Bike, yaw: number, pitch: number) {
    const r = b.rip, R = CONFIG.ripline;
    const dir = this.aimDirection(b.s, yaw, pitch);
    const hit = this.raycast(this.ripOrigin(b), dir, b.stats.ripRange, b.s, b.id, R.aimHitsRiders || this.allowBikeAnchors);
    r.aimed = true;
    r.side = wrapAngle(yaw - b.heading) < 0 ? -1 : 1;
    this.events.push({ type: 'ripFire', bike: b.id });
    if (!hit) { this.missRip(b); return; }
    r.phase = 'flying';
    r.anchor = hit.anchor;
    r.flightTime = 0;
    r.flightDuration = hit.dist / R.projectileSpeed;
    r.prevAnchorS = hit.s; r.prevAnchorD = hit.d;
  }

  protected fireRip(b: Bike, side: -1 | 1) {
    const r = b.rip;
    r.side = side;
    r.aimed = false;
    const found = this.findAnchor(b, side);
    this.events.push({ type: 'ripFire', bike: b.id });
    if (!found) {
      r.phase = 'cooldown'; r.cooldown = r.cooldownMax = CONFIG.ripline.missCooldown;
      this.events.push({ type: 'ripMiss', bike: b.id });
      return;
    }
    r.phase = 'flying';
    r.anchor = found.anchor;
    r.flightTime = 0;
    r.flightDuration = found.dist / CONFIG.ripline.projectileSpeed;
    r.prevAnchorS = found.s; r.prevAnchorD = found.d;
  }

  protected attachRip(b: Bike) {
    const r = b.rip, R = CONFIG.ripline;
    const ap = r.anchor && this.anchorPos(r.anchor);
    if (!r.anchor || !ap) { this.releaseRip(b, false); return; }
    const [dx, dy, dz] = this.ripDelta(b, ap);
    const dist = Math.hypot(dx, dy, dz);
    if (dist > b.stats.ripRange * 1.15) { this.missRip(b); return; }
    r.phase = 'attached';
    r.attachTime = this.time;
    r.ropeLen = dist;
    r.targetLen =
      r.anchor.kind === 'pillar' ? Math.min(dist, this.mode === 'fly' ? CONFIG.fly.pillarSwingRadius : R.pillarSwingRadius)
      : r.anchor.kind === 'bike' ? Math.max(6, dist * R.bikeTetherRadiusFactor)
      : r.aimed ? Math.min(dist, Math.max(10, dist * R.aimWallReel)) // aimed wall shots pull you in a little
      : dist; // Q/E wall lines don't reel: they're clotheslines / corner whips
    r.swept = 0;
    r.tetherTime = 0; r.tetherAcc = 0;
    r.lastDir = [dx / (dist || 1), dy / (dist || 1), dz / (dist || 1)];
    r.hitVictims.clear();
    r.prevAnchorS = ap.s; r.prevAnchorD = ap.d;
    this.events.push({ type: 'ripAttach', bike: b.id, anchor: r.anchor });
  }

  protected missRip(b: Bike) {
    const r = b.rip;
    r.phase = 'cooldown'; r.anchor = null;
    r.cooldown = r.cooldownMax = CONFIG.ripline.missCooldown;
    this.events.push({ type: 'ripMiss', bike: b.id });
  }

  releaseRip(b: Bike, voluntary: boolean) {
    const r = b.rip;
    if (r.phase !== 'flying' && r.phase !== 'attached') return;
    let boost = 0;
    if (r.phase === 'attached' && voluntary && b.state === 'racing') {
      // Release timing: reward a long swing released while pointing down-track.
      const velHeading = Math.atan2(b.vd, b.vs);
      const fly = this.mode === 'fly';
      const align = fly
        ? Math.max(0, b.vs / (Math.hypot(b.vs, b.vd, b.vh) || 1))
        : Math.max(0, Math.cos(velHeading));
      boost = b.stats.releaseBoost * clamp(r.swept / Math.PI, 0, 1) * align * align;
      b.vs *= 1 + boost; b.vd *= 1 + boost;
      if (fly) { b.vh *= 1 + boost; b.pitch = Math.atan2(b.vh, Math.hypot(b.vs, b.vd)); }
      b.heading = velHeading;
    }
    const wasFlying = r.phase === 'flying';
    r.phase = 'cooldown';
    r.anchor = null;
    r.cooldown = r.cooldownMax = wasFlying ? CONFIG.ripline.missCooldown : b.stats.ripCooldown;
    if (!wasFlying) this.events.push(voluntary ? { type: 'ripRelease', bike: b.id, boost } : { type: 'ripSnap', bike: b.id });
  }

  protected ripPhysics(b: Bike, dt: number) {
    const r = b.rip, R = CONFIG.ripline;
    if (r.phase === 'flying') {
      r.flightTime += dt;
      if (r.flightTime >= r.flightDuration) this.attachRip(b);
      return;
    }
    if (r.phase !== 'attached' || !r.anchor) return;
    const ap = this.anchorPos(r.anchor);
    if (!ap) { this.releaseRip(b, false); return; }
    if (this.time - r.attachTime > R.maxAttachTime) {
      this.releaseRip(b, false);
      return;
    }

    let [dx, dy, dz] = this.ripDelta(b, ap);
    let dist = Math.hypot(dx, dy, dz);
    if (dist < 1e-3) return;
    if (dist > b.stats.ripRange * 1.4) { this.releaseRip(b, false); return; }

    // Reel in toward the swing radius. Conserving angular momentum (r * v_t)
    // is what turns a long line into a speed boost.
    if (r.ropeLen > r.targetLen) {
      const newLen = Math.max(r.targetLen, r.ropeLen - R.reelSpeed * dt);
      if (dist >= newLen - 0.01) {
        const nx = dx / dist, ny = dy / dist, nz = dz / dist;
        const vr = b.vs * nx + b.vd * ny + b.vh * nz;
        const gain = r.ropeLen / newLen;
        b.vs = (b.vs - nx * vr) * gain + nx * vr;
        b.vd = (b.vd - ny * vr) * gain + ny * vr;
        b.vh = (b.vh - nz * vr) * gain + nz * vr;
      }
      r.ropeLen = newLen;
    }

    const tether = r.anchor.kind === 'bike' ? this.bike(r.anchor.id) : undefined;
    if (tether) {
      // the longer you hold a rider, the harder it bites (applied in small chunks)
      r.tetherTime += dt;
      r.tetherAcc += R.tetherDamageRamp * r.tetherTime * dt;
      if (r.tetherAcc >= 2.5) {
        const amt = r.tetherAcc; r.tetherAcc = 0;
        this.damage(tether, amt, b.id, 'tether');
        if (tether.state !== 'racing') { this.releaseRip(b, false); return; }
      }
    }
    if (dist > r.ropeLen) {
      const nx = dx / dist, ny = dy / dist, nz = dz / dist;
      const excess = dist - r.ropeLen;
      if (tether) {
        // both riders get pulled toward each other
        b.s -= nx * excess * 0.5; b.d -= ny * excess * 0.5; b.h -= nz * excess * 0.5;
        tether.s += nx * excess * 0.5; tether.d += ny * excess * 0.5; tether.h += nz * excess * 0.5;
        const rel = (b.vs - tether.vs) * nx + (b.vd - tether.vd) * ny + (b.vh - tether.vh) * nz;
        if (rel > 0) {
          b.vs -= nx * rel * 0.5; b.vd -= ny * rel * 0.5; b.vh -= nz * rel * 0.5;
          tether.vs += nx * rel * 0.5; tether.vd += ny * rel * 0.5; tether.vh += nz * rel * 0.5;
        }
      } else {
        b.s -= nx * excess; b.d -= ny * excess; b.h -= nz * excess;
        const vr = b.vs * nx + b.vd * ny + b.vh * nz;
        if (vr > 0) { b.vs -= nx * vr; b.vd -= ny * vr; b.vh -= nz * vr; }
      }
      [dx, dy, dz] = this.ripDelta(b, ap);
      dist = Math.hypot(dx, dy, dz) || 1;
    }

    const sp = Math.hypot(b.vs, b.vd, b.vh);
    const cap = b.stats.topSpeed * R.maxSwingSpeedMult;
    if (sp > cap) { b.vs *= cap / sp; b.vd *= cap / sp; b.vh *= cap / sp; }

    // how far around the anchor we've swung (angle between successive directions)
    const ux = dx / dist, uy = dy / dist, uz = dz / dist;
    const [lx, ly, lz] = r.lastDir;
    r.swept += Math.acos(clamp(ux * lx + uy * ly + uz * lz, -1, 1));
    r.lastDir = [ux, uy, uz];
  }

  /** A connected line is a barrier: anyone (except its owner) crossing it low gets hurt. */
  protected checkBarriers() {
    const R = CONFIG.ripline, L = this.track.length;
    for (const o of this.bikes) {
      const r = o.rip;
      if (r.phase !== 'attached' || !r.anchor || o.state !== 'racing') continue;
      const ap = this.anchorPos(r.anchor);
      if (!ap) continue;
      for (const v of this.bikes) {
        if (!r.anchor || r.phase !== 'attached') break; // line was cut mid-loop (e.g. its wall panel blew out)
        if (v === o || v.state !== 'racing' || v.invulnTimer > 0) continue;
        if (r.anchor.kind === 'bike' && r.anchor.id === v.id) continue;
        const last = r.hitVictims.get(v.id);
        if (last !== undefined && this.time - last < 0.6) continue;
        if (v.h - (this.track.groundAt(v.s, v.d) ?? 0) > R.barrierHeight) continue;
        // local coords relative to the victim's current s
        const ref = v.s;
        const P = (s: number) => wrapDelta(ref, s, L);
        if (Math.abs(P(o.s)) > R.range * 2 && Math.abs(P(ap.s)) > R.range * 2) continue;
        const sideNow = side2(P(o.s), o.d, P(ap.s), ap.d, 0, v.d);
        const sidePrev = side2(P(o.prevS), o.prevD, P(r.prevAnchorS), r.prevAnchorD, P(v.prevS), v.prevD);
        if (sideNow === 0 || Math.sign(sideNow) === Math.sign(sidePrev)) continue;
        const t = projT(P(o.s), o.d, P(ap.s), ap.d, 0, v.d);
        if (t < -0.02 || t > 1.02) continue;
        const relSpeed = Math.hypot(v.vs - o.vs, v.vd - o.vd);
        const dmg = (R.barrierBaseDamage + R.barrierSpeedDamage * relSpeed) * o.stats.barrierDamageMult;
        r.hitVictims.set(v.id, this.time);
        v.vs *= R.barrierSpeedKeep; v.vd *= R.barrierSpeedKeep;
        this.damage(v, dmg, o.id, 'line');
      }
    }
  }

  // ---------------------------------------------------------------- loot
  protected placeLoot(l: Loot) {
    const tr = this.track;
    for (let tries = 0; tries < 30; tries++) {
      const s = this.rng.range(30, tr.length - 10);
      if (tr.featureAt(s) || tr.featureAt(s + 20) || tr.featureAt(s - 20)) continue;
      const d = this.rng.range(-tr.halfWidth + 3, tr.halfWidth - 3);
      if (tr.pillars.some((p) => Math.abs(wrapDelta(p.s, s, tr.length)) < 8 && Math.abs(p.d - d) < 5)) continue;
      l.s = s; l.d = d; l.h = 0;
      break;
    }
    l.kind = this.rng.next() < 0.55 ? 'speed' : 'health';
    l.active = true;
  }

  protected updateLoot() {
    const C = CONFIG.loot, L = this.track.length;
    for (const l of this.loot) {
      if (!l.active) {
        if (this.time >= l.respawnAt) this.placeLoot(l);
        continue;
      }
      for (const b of this.bikes) {
        if (b.state !== 'racing' || Math.abs(b.h - l.h) > C.pickupRadius + 0.5) continue;
        if (Math.abs(wrapDelta(l.s, b.s, L)) > C.pickupRadius || Math.abs(l.d - b.d) > C.pickupRadius) continue;
        this.collect(b, l.kind);
        l.active = false;
        l.respawnAt = this.time + C.respawnSeconds;
        break;
      }
    }
  }

  protected collect(b: Bike, kind: LootKind) {
    const C = CONFIG.loot;
    if (kind === 'speed') {
      b.boostTimer = C.speedBoostDuration;
      const sp = Math.hypot(b.vs, b.vd) || 1;
      b.vs += (b.vs / sp) * C.speedBoostKick; b.vd += (b.vd / sp) * C.speedBoostKick;
    } else {
      b.health = Math.min(b.stats.maxHealth, b.health + C.healthAmount);
    }
    this.events.push({ type: 'pickup', bike: b.id, kind });
  }

  drainEvents(): GameEvent[] {
    return this.events.splice(0, this.events.length);
  }
}
