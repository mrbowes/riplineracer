import { describe, expect, it } from 'vitest';
import trackDef from '../src/content/tracks/neon-loop.json';
import { Track, TrackDef } from '../src/sim/track';
import { World } from '../src/sim/world';
import { BotBrain } from '../src/sim/bots';
import { InputState, emptyInput } from '../src/sim/types';
import { computeStats } from '../src/sim/upgrades';
import { CONFIG } from '../src/sim/config';

const track = new Track(trackDef as TrackDef);
const DT = 1 / 60;

const run = (w: World, seconds: number, inputs: (t: number) => Map<number, InputState>) => {
  for (let i = 0; i < seconds * 60; i++) w.step(DT, inputs(i * DT));
};

describe('track', () => {
  it('builds a closed loop with features', () => {
    expect(track.length).toBeGreaterThan(1500);
    expect(track.headingError).toBeLessThan(1);
    const types = track.features.map((f) => f.type);
    expect(types).toContain('ramp');
    expect(types).toContain('gap');
    expect(types).toContain('loop');
    expect(track.pillars.length).toBeGreaterThan(5);
    // the loop goes upside down
    const loop = track.features.find((f) => f.type === 'loop')!;
    expect(track.upYAt((loop.s0 + loop.s1) / 2)).toBeLessThan(-0.9);
    // frames are orthonormal everywhere
    for (let s = 0; s < track.length; s += 37) {
      const f = track.frame(s);
      expect(Math.abs(f.tan.x * f.up.x + f.tan.y * f.up.y + f.tan.z * f.up.z)).toBeLessThan(1e-6);
    }
  });
});

describe('world', () => {
  it('bots race laps without blowing up', () => {
    const w = new World(track, { seed: 7 });
    const brains = new Map<number, BotBrain>();
    for (let i = 0; i < 8; i++) {
      const b = w.addBike('bot' + i, true, 0xffffff, 5 + i * 4, -8 + i * 2);
      brains.set(b.id, new BotBrain(100 + i));
    }
    const events: string[] = [];
    for (let i = 0; i < 60 * 180; i++) {
      const inputs = new Map<number, InputState>();
      for (const b of w.bikes) inputs.set(b.id, brains.get(b.id)!.think(w, b, DT));
      w.step(DT, inputs);
      for (const e of w.drainEvents()) events.push(e.type);
    }
    for (const b of w.bikes) {
      expect(Number.isFinite(b.s) && Number.isFinite(b.d) && Number.isFinite(b.h)).toBe(true);
    }
    const totalLaps = w.bikes.reduce((a, b) => a + b.laps, 0);
    const count = (t: string) => events.filter((e) => e === t).length;
    console.log('3 min bot race:', {
      totalLaps,
      laps: w.bikes.map((b) => b.laps),
      best: w.bikes.map((b) => b.bestLap.toFixed(1)),
      scores: w.bikes.map((b) => b.scoreBanked),
      wrecks: count('wrecked'), attaches: count('ripAttach'), releases: count('ripRelease'),
      lineHits: w.bikes.length, launches: count('launch'), pickups: count('pickup'),
    });
    expect(totalLaps).toBeGreaterThan(20);
    expect(count('ripAttach')).toBeGreaterThan(5);
  });

  it('a full-throttle rider clears the jump and the loop', () => {
    const w = new World(track, { seed: 1 });
    const b = w.addBike('p', false, 0, 10, 0);
    const brain = new BotBrain(5, { aggression: 0, swinginess: 0, precision: 1, laneBias: 0 });
    run(w, 70, () => new Map([[b.id, brain.think(w, b, DT)]]));
    expect(b.deaths).toBe(0);
    expect(b.laps).toBeGreaterThanOrEqual(2);
  });

  it('crawling into the gap falls and wrecks', () => {
    const w = new World(track, { seed: 1 });
    const gap = track.features.find((f) => f.type === 'gap')!;
    const b = w.addBike('p', false, 0, gap.s0 - 5, 0);
    b.vs = 8; b.invulnTimer = 0;
    run(w, 4, () => new Map([[b.id, { ...emptyInput(), throttle: 0.2 }]]));
    expect(b.deaths).toBe(1);
  });

  it('swinging on a pillar with a long line builds speed', () => {
    const w = new World(track, { seed: 1 });
    const p = track.pillars[2];
    expect(p.d).toBeLessThan(0);
    const b = w.addBike('p', false, 0, p.s - 4, p.d + 16);
    b.vs = 60; b.invulnTimer = 0;
    const r = w.findAnchor(b, -1);
    expect(r?.anchor.kind).toBe('pillar');
    let peak = 0;
    for (let i = 0; i < 60; i++) {
      w.step(DT, new Map([[b.id, { ...emptyInput(), throttle: 1, ripLeft: true }]]));
      peak = Math.max(peak, Math.hypot(b.vs, b.vd));
    }
    expect(peak).toBeGreaterThan(70);
  });

  it('a connected line damages a rider who drives through it, not its owner', () => {
    CONFIG.ripline.barriersEnabled = true;
    const w = new World(track, { seed: 1 });
    const s0 = 40;
    const owner = w.addBike('owner', false, 0, s0, -10);
    const victim = w.addBike('victim', false, 0, s0 - 30, 0);
    owner.invulnTimer = victim.invulnTimer = 0;
    owner.vs = 30; victim.vs = 75;
    let ownerHp = owner.health;
    let hit = false;
    for (let i = 0; i < 120; i++) {
      w.step(DT, new Map([
        [owner.id, { ...emptyInput(), throttle: 0.3, ripRight: true }],
        [victim.id, { ...emptyInput(), throttle: 1 }],
      ]));
      for (const e of w.drainEvents()) if (e.type === 'damage' && e.cause === 'line' && e.victim === victim.id) hit = true;
      if (hit) break;
    }
    expect(hit).toBe(true);
    expect(owner.health).toBe(ownerHp);
    expect(owner.scoreUnbanked).toBeGreaterThan(0);
    CONFIG.ripline.barriersEnabled = false;
  });

  it('lines do no damage when barriers are disabled', () => {
    const w = new World(track, { seed: 1 });
    const owner = w.addBike('owner', false, 0, 40, -10);
    const victim = w.addBike('victim', false, 0, 10, 0);
    owner.invulnTimer = victim.invulnTimer = 0;
    owner.vs = 30; victim.vs = 75;
    for (let i = 0; i < 120; i++) {
      w.step(DT, new Map([
        [owner.id, { ...emptyInput(), throttle: 0.3, ripRight: true }],
        [victim.id, { ...emptyInput(), throttle: 1 }],
      ]));
      for (const e of w.drainEvents()) expect(e.type === 'damage' && e.cause === 'line').toBe(false);
    }
  });

  it('banks score on lap and offers 3 upgrades', () => {
    const w = new World(track, { seed: 1 });
    const b = w.addBike('p', false, 0, track.length - 3, 0);
    b.passedHalf = true; b.vs = 50; b.scoreUnbanked = 40;
    run(w, 0.2, () => new Map([[b.id, { ...emptyInput(), throttle: 1 }]]));
    expect(b.laps).toBe(1);
    expect(b.scoreBanked).toBe(40 + 110); // clean lap -> 1.1x of 100
    expect(b.offer?.choices.length).toBe(3);
    const pick = b.offer!.choices[0];
    w.step(DT, new Map([[b.id, { ...emptyInput(), pick: 1 }]]));
    expect(b.offer).toBeNull();
    expect(b.upgrades.includes(pick) || pick === 'nanorepair' || pick === 'slingshot').toBe(true);
  });

  it('dying loses unbanked points and half the perks', () => {
    const w = new World(track, { seed: 1 });
    const b = w.addBike('p', false, 0, 100, 0);
    b.invulnTimer = 0;
    b.upgrades = ['grip', 'overdrive', 'torque', 'plating'];
    b.stats = computeStats(b.upgrades);
    b.scoreUnbanked = 200; b.scoreBanked = 500;
    w.damage(b, 999, null, 'wall');
    expect(b.state).toBe('dead');
    expect(b.scoreUnbanked).toBe(0);
    expect(b.scoreBanked).toBe(500);
    expect(b.upgrades.length).toBe(2);
  });

  it('ripline can tether another bike when enabled', () => {
    const w = new World(track, { seed: 1, allowBikeAnchors: true });
    const a = w.addBike('a', false, 0, 40, -6);
    const t = w.addBike('t', false, 0, 60, 4);
    a.vs = t.vs = 40;
    const found = w.findAnchor(a, 1);
    expect(found?.anchor.kind).toBe('bike');
    for (let i = 0; i < 30; i++) w.step(DT, new Map([[a.id, { ...emptyInput(), ripRight: true }]]));
    expect(a.rip.phase).toBe('attached');
    // target cuts it by jumping
    w.step(DT, new Map([[a.id, { ...emptyInput(), ripRight: true }], [t.id, { ...emptyInput(), jump: true }]]));
    expect(a.rip.phase).toBe('cooldown');
  });
});
