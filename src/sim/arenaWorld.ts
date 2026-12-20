// Destruction derby: everyone in one walled arena, one life each, a safe zone that
// shrinks in stages. Last rider standing wins. Same physics and ripline as racing.
//
// The arena is an open, straight "track": s runs along the floor and d across it,
// so the floor is a square of side 2 * halfWidth. Side walls are the normal
// (breakable) barriers; the two end walls are solid.

import { CONFIG } from './config';
import { Track, TrackDef } from './track';
import { World, WorldOptions } from './world';
import { Bike, DamageCause, InputState, Loot, emptyInput } from './types';
import { wrapAngle } from '../shared/math';

export type DerbyPhase = 'countdown' | 'fight' | 'over';

export const arenaHalf = (riders: number) =>
  Math.round(CONFIG.derby.baseHalf + CONFIG.derby.halfPerSqrtRider * Math.sqrt(Math.max(2, riders)));

/** A flat open strip whose middle is the arena floor; the ends run on a little so frames stay clean. */
export function makeArenaTrack(riders: number, environment = 'cyberpunk'): TrackDef {
  const hw = arenaHalf(riders);
  return {
    id: 'derby-arena', name: 'Derby Arena', environment, halfWidth: hw, open: true, arena: true,
    pieces: [{ type: 'straight', length: hw * 2 + 2 * ARENA_MARGIN }],
  };
}
/** floor starts this far along the strip */
export const ARENA_MARGIN = 20;

export class ArenaWorld extends World {
  phase: DerbyPhase = 'countdown';
  phaseTime = 0;
  winner: number | null = null;
  /** zone centre (track space) and radius */
  zone = { s: 0, d: 0, r: 0 };
  zoneStage = 0;
  zoneShrinking = false;
  /** order riders went out (first out first) */
  readonly outOrder: number[] = [];
  readonly s0: number;
  readonly s1: number;
  private zoneFrom = { s: 0, d: 0, r: 0 };
  private zoneTo = { s: 0, d: 0, r: 0 };
  private stageClock = 0;
  private startR: number;

  constructor(track: Track, opts: WorldOptions = {}) {
    super(track, { ...opts, raceDuration: 1e9, raceElapsed: 0 });
    this.s0 = ARENA_MARGIN;
    this.s1 = track.length - ARENA_MARGIN;
    this.startR = track.halfWidth * 1.45; // covers the whole floor
    this.zone = { s: (this.s0 + this.s1) / 2, d: 0, r: this.startR };
    this.zoneFrom = { ...this.zone }; this.zoneTo = { ...this.zone };
    this.loot.length = Math.min(this.loot.length, 6);
    for (const l of this.loot) this.placeLoot(l);
  }

  get raceOver() { return this.phase === 'over' && this.phaseTime > 2.5; }
  get raceRemaining() { return 0; }
  get alive() { return this.bikes.filter((b) => b.state === 'racing' || b.state === 'falling').length; }

  /** Put everyone on a ring facing the middle, full health, and start the countdown. */
  startRound() {
    const n = this.bikes.length;
    const cs = (this.s0 + this.s1) / 2, R = this.track.halfWidth * 0.62;
    this.bikes.forEach((b, i) => {
      const a = (i / n) * Math.PI * 2 + 0.3;
      b.s = cs + Math.cos(a) * R; b.d = Math.sin(a) * R;
      b.heading = Math.atan2(-b.d, cs - b.s);
      b.vs = b.vd = b.vh = 0; b.h = 0; b.grounded = true;
      b.state = 'racing'; b.health = b.stats.maxHealth; b.invulnTimer = 0;
      b.prevS = b.s; b.prevD = b.d;
    });
    this.phase = 'countdown'; this.phaseTime = 0; this.winner = null;
    this.outOrder.length = 0;
    this.zone = { s: cs, d: 0, r: this.startR };
    this.zoneStage = 0; this.zoneShrinking = false; this.stageClock = 0;
  }

  step(dt: number, inputs: Map<number, InputState>) {
    this.phaseTime += dt;
    if (this.phase === 'countdown') {
      // engines rev, nobody moves
      const frozen = new Map<number, InputState>();
      for (const b of this.bikes) frozen.set(b.id, emptyInput());
      super.step(dt, frozen);
      for (const b of this.bikes) { b.vs = b.vd = 0; b.invulnTimer = 0; }
      if (this.phaseTime >= CONFIG.derby.countdown) {
        this.phase = 'fight'; this.phaseTime = 0;
        this.events.push({ type: 'derbyStart' });
      }
      return;
    }
    if (this.phase === 'over') {
      // round's done: everyone coasts to a stop, nobody else gets hurt
      const idle = new Map<number, InputState>();
      for (const b of this.bikes) { idle.set(b.id, emptyInput()); b.invulnTimer = 1; }
      super.step(dt, idle);
      return;
    }
    super.step(dt, inputs);
    if (this.phase === 'fight') {
      this.updateZone(dt);
      const racing = this.bikes.filter((b) => b.state === 'racing');
      const falling = this.bikes.some((b) => b.state === 'falling');
      // wait for anyone mid-fall to land (or not) before calling it
      if (racing.length <= 1 && !falling && this.bikes.length > 1) {
        this.phase = 'over'; this.phaseTime = 0;
        // a double knock-out goes to whoever went down last
        this.winner = racing[0]?.id ?? this.outOrder[this.outOrder.length - 1] ?? null;
        if (this.winner !== null && !racing.length) this.outOrder.pop();
        this.events.push({ type: 'derbyOver', winner: this.winner });
      }
    }
  }

  private updateZone(dt: number) {
    const D = CONFIG.derby;
    this.stageClock += dt;
    const st = D.stages[this.zoneStage];
    if (st) {
      const [hold, shrink, frac] = st;
      if (!this.zoneShrinking && this.stageClock >= hold) {
        this.zoneShrinking = true; this.stageClock = 0;
        this.zoneFrom = { ...this.zone };
        const r = Math.max(D.minRadius, this.startR * frac);
        // the new circle sits somewhere inside the old one, and on the floor
        const slack = Math.max(0, this.zone.r - r) * 0.6;
        const a = this.rng.range(0, Math.PI * 2), k = this.rng.range(0, slack);
        const hw = this.track.halfWidth;
        const s = Math.min(this.s1 - r * 0.5, Math.max(this.s0 + r * 0.5, this.zone.s + Math.cos(a) * k));
        const d = Math.min(hw - r * 0.5, Math.max(-hw + r * 0.5, this.zone.d + Math.sin(a) * k));
        this.zoneTo = { s, d, r };
        this.events.push({ type: 'zoneStage', stage: this.zoneStage, shrinking: true });
      } else if (this.zoneShrinking) {
        const u = Math.min(1, this.stageClock / shrink);
        const e = u * u * (3 - 2 * u);
        this.zone = {
          s: this.zoneFrom.s + (this.zoneTo.s - this.zoneFrom.s) * e,
          d: this.zoneFrom.d + (this.zoneTo.d - this.zoneFrom.d) * e,
          r: this.zoneFrom.r + (this.zoneTo.r - this.zoneFrom.r) * e,
        };
        if (u >= 1) { this.zoneShrinking = false; this.stageClock = 0; this.zoneStage++; this.events.push({ type: 'zoneStage', stage: this.zoneStage, shrinking: false }); }
      }
    }
    // outside the zone hurts, more each stage
    const dps = D.zoneDps[Math.min(D.zoneDps.length - 1, this.zoneStage)];
    for (const b of this.bikes) {
      if (b.state !== 'racing') continue;
      if (Math.hypot(b.s - this.zone.s, b.d - this.zone.d) > this.zone.r) {
        const la = b.lastAttacker && this.time - b.lastAttacker.time < 4 ? b.lastAttacker.id : null;
        this.damage(b, dps * dt, la, 'zone');
      }
    }
  }

  /** Seconds until the zone next starts shrinking (0 while it's shrinking). */
  get zoneCountdown() {
    const st = CONFIG.derby.stages[this.zoneStage];
    if (!st || this.zoneShrinking || this.phase !== 'fight') return 0;
    return Math.max(0, st[0] - this.stageClock);
  }

  // ---- rules that differ from racing ----
  protected checkLap(_b: Bike) { /* no laps in the arena */ }
  protected respawn(b: Bike) { b.respawnTimer = 1e9; } // one life
  protected startFall(b: Bike) { if (this.phase !== 'over') super.startFall(b); }
  protected wreck(v: Bike, cause: DamageCause | 'fell') {
    super.wreck(v, cause);
    v.respawnTimer = 1e9;
    if (!this.outOrder.includes(v.id)) this.outOrder.push(v.id);
  }

  protected collideWalls(b: Bike) {
    super.collideWalls(b);
    // solid end walls
    const R = CONFIG.physics.bikeRadius;
    for (const [lim, sgn] of [[this.s0 + R, -1], [this.s1 - R, 1]] as const) {
      if ((sgn < 0 && b.s < lim) || (sgn > 0 && b.s > lim)) {
        b.s = lim;
        const impact = b.vs * sgn;
        if (impact > 0) {
          b.vs = -b.vs * 0.3; b.vd *= 0.95;
          const dmg = Math.max(0, impact - CONFIG.combat.wallDamageThreshold) * CONFIG.derby.endWallDamageK;
          if (dmg > 0) this.damage(b, dmg, b.lastAttacker && this.time - b.lastAttacker.time < 3 ? b.lastAttacker.id : null, 'wall');
        }
      }
    }
  }

  /** Ramming: whoever drives into the other deals the damage. */
  protected collideBikes() {
    const C = CONFIG, D = C.derby, R = C.physics.bikeRadius;
    const live = this.bikes.filter((b) => b.state === 'racing');
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const a = live[i], b = live[j];
        const dx = b.s - a.s, dy = b.d - a.d;
        const dist = Math.hypot(dx, dy);
        if (dist >= 2 * R || Math.abs(a.h - b.h) > 1.2) continue;
        const nx = dist > 1e-4 ? dx / dist : 1, ny = dist > 1e-4 ? dy / dist : 0;
        const push = (2 * R - dist) / 2;
        a.s -= nx * push; a.d -= ny * push; b.s += nx * push; b.d += ny * push;
        const aIn = a.vs * nx + a.vd * ny;       // a driving toward b
        const bIn = -(b.vs * nx + b.vd * ny);    // b driving toward a
        const rel = aIn + bIn;
        if (rel <= 0) continue;
        const imp = rel * 0.75;
        a.vs -= nx * imp; a.vd -= ny * imp;
        b.vs += nx * imp; b.vd += ny * imp;
        if (rel < D.ramThreshold || a.invulnTimer > 0 || b.invulnTimer > 0) continue;
        const k = (rel - D.ramThreshold) * D.ramK;
        const share = Math.max(0, aIn) / Math.max(1e-3, Math.max(0, aIn) + Math.max(0, bIn));
        // a hit side-on takes most of it; the rammer takes a little
        this.damage(b, k * (0.25 + 0.75 * share), a.id, 'bike');
        this.damage(a, k * (0.25 + 0.75 * (1 - share)), b.id, 'bike');
      }
    }
  }

  protected placeLoot(l: Loot) {
    if (this.s0 === undefined) { l.active = false; return; } // (called from the base constructor; placed properly below)
    const z = this.zone;
    const a = this.rng.range(0, Math.PI * 2), r = Math.sqrt(this.rng.next()) * Math.min(z.r, this.track.halfWidth) * 0.8;
    l.s = Math.min(this.s1 - 5, Math.max(this.s0 + 5, z.s + Math.cos(a) * r));
    l.d = Math.max(-this.track.halfWidth + 4, Math.min(this.track.halfWidth - 4, z.d + Math.sin(a) * r));
    l.h = 0;
    l.kind = this.rng.next() < 0.6 ? 'health' : 'speed';
    l.active = true;
  }

  /** Heading (track space) from a rider to a point. */
  headingTo(b: Bike, s: number, d: number) { return wrapAngle(Math.atan2(d - b.d, s - b.s) - b.heading); }
}
