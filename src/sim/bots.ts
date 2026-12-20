// Simple AI racers. They produce the same InputState a human does, so they
// exercise exactly the same code paths (and can be swapped for network players).

import { CONFIG } from './config';
import { Bike, InputState, emptyInput } from './types';
import { World } from './world';
import { MEDIAN_D } from './track';
import type { ArenaWorld } from './arenaWorld';
import { Rng, clamp, projT, side2, wrapAngle, wrapDelta } from '../shared/math';

export interface BotPersonality {
  aggression: number;   // 0..1 chance-ish of clotheslining rivals
  swinginess: number;   // 0..1 chance of swinging around pillars
  precision: number;    // 0..1 steering accuracy
  laneBias: number;     // preferred lateral offset
}

export class BotBrain {
  readonly p: BotPersonality;
  private rng: Rng;
  private targetLane: number;
  private laneTimer = 0;
  private targetHeight = 0;
  private plan: 'none' | 'swing' | 'clothesline' | 'tether' = 'none';
  private tetherTarget = -1;
  private planSide: -1 | 1 = 1;
  private planTime = 0;
  private consideredPillar = -1;
  private jumpCooldown = 0;
  /** which side of the upcoming/current fork we committed to */
  private fork: { s0: number; side: -1 | 1 } | null = null;

  constructor(seed: number, p?: Partial<BotPersonality>) {
    this.rng = new Rng(seed);
    this.p = {
      aggression: p?.aggression ?? this.rng.range(0.1, 0.8),
      swinginess: p?.swinginess ?? this.rng.range(0.3, 0.9),
      precision: p?.precision ?? this.rng.range(0.6, 1),
      laneBias: p?.laneBias ?? this.rng.range(-6, 6),
    };
    this.targetLane = this.p.laneBias;
  }

  think(w: World, b: Bike, dt: number): InputState {
    const inp = emptyInput();
    if (b.state !== 'racing') return inp;
    const tr = w.track, L = tr.length, hw = tr.halfWidth;
    const speed = Math.hypot(b.vs, b.vd);
    this.jumpCooldown -= dt;

    // upgrade picks
    if (b.offer && w.time > b.offer.expires - CONFIG.upgrades.offerTimeout + 1.5) {
      inp.pick = 1 + Math.floor(this.rng.next() * b.offer.choices.length);
    }

    // being reeled in? jump to cut the line after a (skill-based) reaction time
    for (const o of w.bikes) {
      const or = o.rip;
      if (or.phase === 'attached' && or.anchor?.kind === 'bike' && or.anchor.id === b.id && or.tetherTime > 0.5 + (1 - this.p.precision) * 2.5) {
        inp.jump = !b.prevInput.jump; // tap
      }
    }

    // --- lane choice: wander a little, dodge pillars ahead ---
    this.laneTimer -= dt;
    if (this.laneTimer <= 0) {
      this.laneTimer = this.rng.range(2, 5);
      this.targetLane = clamp(this.p.laneBias + this.rng.range(-5, 5), -hw + 3, hw - 3);
      this.targetHeight = this.rng.range(-hw * 0.6, hw * 0.6);
    }
    // don't hug the outside of curves
    const k = tr.curvatureAt(b.s + speed * 0.5);
    const edge = (w.mode === 'fly' ? tr.radiusAt(b.s + speed * 0.6) - 3 : hw - 2.5);
    let forkRange: [number, number] | null = null;
    let lane = clamp(this.targetLane + Math.sign(k) * Math.min(4, Math.abs(k) * 300), -edge, edge);
    // route forks: commit to a side well before the median and stay there
    if (tr.zones.length && w.mode !== 'fly') {
      let z = tr.zoneAt(b.s, 'median');
      if (!z) for (let look = 20; look <= 140 && !z; look += 20) z = tr.zoneAt(b.s + look, 'median');
      if (z) {
        if (!this.fork || this.fork.s0 !== z.s0) {
          const inside = tr.zoneAt(b.s, 'median') === z;
          const daring = 0.25 + 0.5 * this.p.aggression + 0.25 * this.p.precision;
          const side = inside ? (Math.sign(b.d - MEDIAN_D) || 1) as -1 | 1 : (this.rng.next() < daring ? z.risky! : -z.risky!) as -1 | 1;
          this.fork = { s0: z.s0, side };
        }
        const side = this.fork.side;
        const lo = side > 0 ? MEDIAN_D + 2.5 : -hw + 2.5, hi = side > 0 ? hw - 2.5 : MEDIAN_D - 2.5;
        if (lane < lo || lane > hi) lane = side > 0 ? MEDIAN_D + hw * 0.45 : MEDIAN_D - hw * 0.45;
        forkRange = [lo, hi];
      }
    }
    // keep away from broken-wall gaps
    if (w.destructible && w.mode !== 'fly') {
      for (const side of [-1, 1]) {
        for (const look of [0, speed * 0.5, speed]) {
          if (!w.wallStanding(side, b.s + look)) { lane = side < 0 ? Math.max(lane, -hw + 4.5) : Math.min(lane, hw - 4.5); break; }
        }
      }
    }
    // dodge columns ahead: pick the clear lane closest to where we want to be
    const ahead = tr.pillars.filter((p, i) => {
      if (w.pillarHP[i] <= 0) return false;
      const a = wrapDelta(b.s, p.s, L);
      return a > -2 && a < 25 + speed * 1.1;
    });
    if (ahead.some((p) => Math.abs(p.d - lane) < p.radius + 3.5)) {
      let bestLane = lane, bestCost = Infinity;
      const [cLo, cHi] = forkRange ?? [-edge, edge];
      for (let c = cLo; c <= cHi + 1e-6; c += 1) {
        if (ahead.some((p) => Math.abs(p.d - c) < p.radius + 3.5)) continue;
        const cost = Math.abs(c - lane) + Math.abs(c - b.d) * 0.5;
        if (cost < bestCost) { bestCost = cost; bestLane = c; }
      }
      lane = bestLane;
    }

    // flight: keep the chosen (lane, height) inside the tube, which can narrow
    let th = this.targetHeight;
    if (w.mode === 'fly') {
      const rad = tr.radiusAt(b.s + speed * 0.6) - 3;
      // keep the lane (it dodges columns); give up height first
      lane = clamp(lane, -rad, rad);
      const hMax = Math.sqrt(Math.max(0, rad * rad - lane * lane));
      th = clamp(th, -hMax, hMax);
    }
    const look = 20 + speed * 0.45;
    const want = Math.atan2(lane - b.d, look);
    const err = wrapAngle(want - b.heading);
    const noise = (1 - this.p.precision) * (this.rng.next() - 0.5) * 0.6;
    inp.steer = clamp(err * 3 + noise, -1, 1);

    if (w.mode === 'fly') {
      const wantPitch = Math.atan2(th - b.h, look);
      inp.pitch = clamp((wantPitch - b.pitch) * 3, -1, 1);
    }
    inp.throttle = 1;
    // boost on straights when the tank is healthy
    const curveAhead = Math.max(Math.abs(tr.curvatureAt(b.s + 40)), Math.abs(tr.curvatureAt(b.s + 90)));
    if (b.grounded && curveAhead < 0.002 && Math.abs(err) < 0.15 && (b.boosting || b.boostTank > 0.7)) inp.boost = true;
    if (Math.abs(err) > 0.6) inp.powerTurn = true;

    // --- ripline plans ---
    const r = b.rip;
    // no line tricks on a fork or with a jump/gap coming up: keep it straight
    let busyRoad = false;
    for (let look = 0; look <= 90 && !busyRoad; look += 15) {
      const ft = tr.featureAt(b.s + look, b.d);
      if ((ft && ft.type !== 'loop') || tr.zoneAt(b.s + look, 'median')) busyRoad = true;
    }
    if (busyRoad && this.plan !== 'none') { this.plan = 'none'; }
    if (this.plan === 'none' && r.phase === 'ready' && !busyRoad) {
      // swing around an upcoming pillar
      tr.pillars.forEach((p, i) => {
        if (this.plan !== 'none' || i === this.consideredPillar || w.pillarHP[i] <= 0) return;
        const ahead = wrapDelta(b.s, p.s, L);
        const lat = p.d - b.d;
        if (ahead > 10 && ahead < 30 && Math.abs(lat) > 3 && Math.abs(lat) < 12) {
          this.consideredPillar = i;
          if (this.rng.next() < this.p.swinginess) {
            this.plan = 'swing'; this.planSide = lat > 0 ? 1 : -1; this.planTime = 0;
          }
        }
      });
      // clothesline a rival right behind us
      if (this.plan === 'none' && this.rng.next() < this.p.aggression * dt * (w.mode === 'fly' ? 0.25 : 0.8)) {
        const rival = w.bikes.find((o) => {
          if (o === b || o.state !== 'racing') return false;
          const behind = wrapDelta(o.s, b.s, L);
          return behind > 12 && behind < 45;
        });
        if (rival) {
          this.plan = 'clothesline'; this.planTime = 0;
          this.planSide = b.d > 0 ? -1 : 1; // line across the open side of the track
        }
      }
    }
    // aggressive bots sometimes shoot a line straight at a nearby rider
    if (this.plan === 'none' && r.phase === 'ready' && !busyRoad && CONFIG.ripline.aimHitsRiders && this.rng.next() < this.p.aggression * dt * 0.12) {
      const target = w.bikes.find((o) => {
        if (o === b || o.state !== 'racing') return false;
        const ahead = wrapDelta(b.s, o.s, L);
        return ahead > 8 && ahead < 40 && Math.abs(o.d - b.d) < 14;
      });
      if (target) { this.plan = 'tether'; this.planTime = 0; this.tetherTarget = target.id; }
    }
    if (this.plan === 'tether') {
      this.planTime += dt;
      const t = w.bike(this.tetherTarget);
      if (!t || t.state !== 'racing' || this.planTime > 3.2 || (this.planTime > 0.2 && r.phase !== 'flying' && r.phase !== 'attached')) {
        this.plan = 'none';
      } else {
        inp.aimFire = true;
        inp.aimYaw = Math.atan2(t.d - b.d, wrapDelta(b.s, t.s, L));
        inp.aimPitch = 0;
      }
      return inp;
    }
    if (this.plan !== 'none') {
      this.planTime += dt;
      const hold = this.planSide < 0 ? 'ripLeft' : 'ripRight';
      let keep = true;
      if (this.plan === 'swing') {
        if (r.phase === 'attached') {
          const fly = w.mode === 'fly';
          const aligned = Math.abs(wrapAngle(Math.atan2(b.vd, b.vs))) < (fly ? 0.35 : 0.22);
          if ((r.swept > (fly ? 1.0 : 1.3) && aligned) || this.planTime > (fly ? 1.6 : 2.6)) keep = false;
        } else if (r.phase !== 'flying' && this.planTime > 0.1) keep = false;
      } else {
        if (this.planTime > (w.mode === 'fly' ? 0.8 : 1.4) || (r.phase !== 'flying' && r.phase !== 'attached' && this.planTime > 0.1)) keep = false;
        // let go before the line yanks us into the wall
        const edge = w.mode === 'fly' ? Math.hypot(b.d, b.h) > tr.radiusAt(b.s) - 4 : Math.abs(b.d) > hw - 5;
        if (r.phase === 'attached' && r.anchor?.kind === 'wall' && edge) keep = false;
      }
      if (keep) inp[hold] = true;
      else this.plan = 'none';
    }

    // --- jump over enemy lines across our path ---
    if (b.grounded && this.jumpCooldown <= 0) {
      for (const o of w.bikes) {
        if (o === b || o.rip.phase !== 'attached' || !o.rip.anchor) continue;
        const ap = w.anchorPos(o.rip.anchor);
        if (!ap) continue;
        const P = (s: number) => wrapDelta(b.s, s, L);
        const ax = P(o.s), bx = P(ap.s);
        const fx = b.vs * 0.35, fy = b.d + b.vd * 0.35;
        const s1 = side2(ax, o.d, bx, ap.d, 0, b.d), s2 = side2(ax, o.d, bx, ap.d, fx, fy);
        const t = projT(ax, o.d, bx, ap.d, fx, fy);
        if (Math.sign(s1) !== Math.sign(s2) && t > -0.1 && t < 1.1 && this.rng.next() < 0.85) {
          inp.jump = true; this.jumpCooldown = 1; break;
        }
      }
    }
    return inp;
  }
}

export const BOT_NAMES = [
  'VOLTA', 'NEON JACKAL', 'RUST HALO', 'KAI-9', 'MIRAGE', 'SPOKE', 'HEX', 'CINDER',
  'STATIC', 'ORBIT', 'NOVA RASH', 'GHOSTWIRE', 'TORQUE', 'BLITZ', 'VANTA',
];
export const BOT_COLORS = [0xff2bd6, 0x2bf0ff, 0xffb02b, 0x7dff2b, 0xb42bff, 0xff4b2b, 0x2b6bff, 0xfff02b];

/**
 * Derby AI: stay inside the zone, pick a victim, line up and ram it, boost into the
 * hit, throw the odd tether, and jump to cut lines on itself.
 */
export class DerbyBrain {
  private rng: Rng;
  private target = -1;
  private retarget = 0;
  private jumpCooldown = 0;
  private lineTime = 0;
  readonly aggression: number;
  readonly skill: number;

  constructor(seed: number) {
    this.rng = new Rng(seed);
    this.aggression = this.rng.range(0.3, 1);
    this.skill = this.rng.range(0.5, 1);
  }

  think(w: ArenaWorld, b: Bike, dt: number): InputState {
    const inp = emptyInput();
    if (b.state !== 'racing' || w.phase !== 'fight') return inp;
    const hw = w.track.halfWidth;
    const speed = Math.hypot(b.vs, b.vd);
    this.jumpCooldown -= dt;
    this.retarget -= dt;

    // cut a line someone has on us
    for (const o of w.bikes) {
      const r = o.rip;
      if (r.phase === 'attached' && r.anchor?.kind === 'bike' && r.anchor.id === b.id && r.tetherTime > 0.4 + (1 - this.skill) * 1.5 && this.jumpCooldown <= 0) {
        inp.jump = true; this.jumpCooldown = 1;
      }
    }

    // choose a victim: close, weak, and in front of us
    let t = w.bike(this.target);
    if (!t || t.state !== 'racing' || this.retarget <= 0) {
      this.retarget = this.rng.range(2, 5);
      let best: Bike | undefined, bestScore = Infinity;
      for (const o of w.bikes) {
        if (o === b || o.state !== 'racing') continue;
        const dist = Math.hypot(o.s - b.s, o.d - b.d);
        const ang = Math.abs(w.headingTo(b, o.s, o.d));
        const score = dist + ang * 12 + (o.health / o.stats.maxHealth) * 20 * this.aggression + this.rng.range(0, 10);
        if (score < bestScore) { bestScore = score; best = o; }
      }
      t = best; this.target = best?.id ?? -1;
    }

    // where to go: the target's predicted spot, unless the zone or a wall says otherwise
    let goalS = w.zone.s, goalD = w.zone.d;
    if (t) {
      const lead = Math.min(1.2, Math.hypot(t.s - b.s, t.d - b.d) / Math.max(10, speed));
      goalS = t.s + t.vs * lead * 0.8; goalD = t.d + t.vd * lead * 0.8;
    }
    const zoneDist = Math.hypot(b.s - w.zone.s, b.d - w.zone.d);
    const goalZoneDist = Math.hypot(goalS - w.zone.s, goalD - w.zone.d);
    if (zoneDist > w.zone.r - 6 || goalZoneDist > w.zone.r - 4) { goalS = w.zone.s; goalD = w.zone.d; }
    // stay off the walls (and out of any gap we broke)
    const margin = 10;
    goalS = Math.min(w.s1 - margin, Math.max(w.s0 + margin, goalS));
    goalD = Math.min(hw - margin, Math.max(-hw + margin, goalD));
    const nearEdge = Math.abs(b.d) > hw - 8 || b.s < w.s0 + 8 || b.s > w.s1 - 8;
    if (nearEdge) { goalS = (w.s0 + w.s1) / 2; goalD = 0; }

    const err = w.headingTo(b, goalS, goalD);
    inp.steer = clamp(err * (2 + this.skill), -1, 1);
    inp.throttle = 1;
    if (Math.abs(err) > 1.2) {
      inp.powerTurn = true;
      if (speed > 25) { inp.throttle = 0; inp.brake = 0.6; }
    }
    const dist = t ? Math.hypot(t.s - b.s, t.d - b.d) : 999;
    if (t && Math.abs(err) < 0.18 && dist < 45 && dist > 6 && b.boostTank > 0.35 && !nearEdge) inp.boost = true;

    // the odd tether on a nearby victim
    const r = b.rip;
    if (this.lineTime > 0) {
      this.lineTime -= dt;
      if (t && (r.phase === 'flying' || r.phase === 'attached' || this.lineTime > 2.5)) {
        inp.aimFire = true;
        inp.aimYaw = Math.atan2(t.d - b.d, t.s - b.s);
        inp.aimPitch = 0;
      }
    } else if (t && r.phase === 'ready' && dist > 10 && dist < 38 && this.rng.next() < this.aggression * dt * 0.25) {
      this.lineTime = 2.6 + this.skill;
    }
    return inp;
  }
}
