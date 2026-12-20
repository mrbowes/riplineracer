import { describe, expect, it } from 'vitest';
import trackDef from '../src/content/tracks/neon-loop.json';
import { Track, TrackDef } from '../src/sim/track';
import { World } from '../src/sim/world';
import { BotBrain } from '../src/sim/bots';
import { InputState, emptyInput } from '../src/sim/types';
import { computeStats } from '../src/sim/upgrades';
import { CONFIG } from '../src/sim/config';
import { LEVELS } from '../src/content/levels';
import { ArenaWorld, makeArenaTrack } from '../src/sim/arenaWorld';
import { DerbyBrain } from '../src/sim/bots';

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
    // test track with one pillar (the main track currently has none)
    const def = JSON.parse(JSON.stringify(trackDef)) as TrackDef;
    (def.pieces[0] as { pillars?: unknown }).pillars = [{ at: 0.6, d: -6 }];
    const ptrack = new Track(def);
    const w = new World(ptrack, { seed: 1 });
    const p = ptrack.pillars[0];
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

describe('boost', () => {
  it('drains while held, speeds you up, then recharges', () => {
    const w = new World(track, { seed: 1 });
    const a = w.addBike('a', false, 0, 10, -5);
    const b = w.addBike('b', false, 0, 10, 5);
    a.vs = b.vs = 60; a.invulnTimer = b.invulnTimer = 0;
    for (let i = 0; i < 90; i++) {
      w.step(DT, new Map([[a.id, { ...emptyInput(), throttle: 1, boost: true }], [b.id, { ...emptyInput(), throttle: 1 }]]));
    }
    expect(a.vs).toBeGreaterThan(b.vs + 5);
    expect(a.boostTank).toBeLessThan(0.5);
    // hold until empty: boosting stops
    for (let i = 0; i < 120; i++) w.step(DT, new Map([[a.id, { ...emptyInput(), throttle: 1, boost: true }]]));
    expect(a.boostTank).toBeLessThan(CONFIG.boost.minToStart);
    expect(a.boosting).toBe(false);
    // release and wait: refills
    for (let i = 0; i < 60 * 8; i++) w.step(DT, new Map([[a.id, { ...emptyInput(), throttle: 1 }]]));
    expect(a.boostTank).toBe(1);
  });
});

describe('flight (underwater tunnel)', () => {
  it('bots fly laps through the tube without escaping it', async () => {
    const { FlyWorld } = await import('../src/sim/flyWorld');
    const def = (await import('../src/content/tracks/abyss-run.json')).default as TrackDef;
    const t = new Track(def);
    expect(t.tunnel).toBe(true);
    expect(t.closureError).toBeLessThan(5);
    const w = new FlyWorld(t, { seed: 3 });
    const brains = new Map<number, BotBrain>();
    for (let i = 0; i < 8; i++) {
      const b = w.addBike('bot' + i, true, 0xffffff, 5 + i * 4, -6 + i * 1.5);
      brains.set(b.id, new BotBrain(200 + i));
    }
    let maxR = 0, wrecks = 0, attaches = 0;
    for (let i = 0; i < 60 * 180; i++) {
      const inputs = new Map<number, InputState>();
      for (const b of w.bikes) inputs.set(b.id, brains.get(b.id)!.think(w, b, DT));
      w.step(DT, inputs);
      for (const b of w.bikes) if (b.state === 'racing') maxR = Math.max(maxR, Math.hypot(b.d, b.h) - t.radiusAt(b.s));
      for (const e of w.drainEvents()) { if (e.type === 'wrecked') wrecks++; if (e.type === 'ripAttach') attaches++; }
    }
    const laps = w.bikes.map((b) => b.laps);
    console.log('fly 3 min:', { laps, best: w.bikes.map((b) => b.bestLap.toFixed(1)), wrecks, attaches, maxOutside: maxR.toFixed(2) });
    expect(laps.reduce((a, b) => a + b, 0)).toBeGreaterThan(20);
    expect(maxR).toBeLessThan(0.01);
    for (const b of w.bikes) expect(Number.isFinite(b.h)).toBe(true);
  });

  it('pitch input climbs, and lines hit riders in 3D', async () => {
    const { FlyWorld } = await import('../src/sim/flyWorld');
    const def = (await import('../src/content/tracks/abyss-run.json')).default as TrackDef;
    const w = new FlyWorld(new Track(def), { seed: 1 });
    const a = w.addBike('a', false, 0, 20, 0);
    a.vs = 60; a.invulnTimer = 0;
    for (let i = 0; i < 40; i++) w.step(DT, new Map([[a.id, { ...emptyInput(), throttle: 1, pitch: 1 }]]));
    expect(a.h).toBeGreaterThan(3);
    // a wall anchor in flight has a height
    const found = (w as unknown as { findWallAnchor(b: unknown, s: number): { anchor: { h?: number } } | null }).findWallAnchor(a, 1);
    expect(found?.anchor.h).toBeDefined();
  });
});

describe('mouse-aimed ripline', () => {
  const aim = (_w: World, _b: { s: number }, x: { yaw: number; pitch: number }) => ({ ...emptyInput(), throttle: 1, aimFire: true, aimYaw: x.yaw, aimPitch: x.pitch });

  it('shooting straight ahead on a curve hits the outside wall (real 3D geometry)', () => {
    const w = new World(track, { seed: 1 });
    // first turn starts after the 160m straight; sit at its start
    const b = w.addBike('p', false, 0, 175, 0);
    b.vs = 50;
    const hit = w.raycast(w.ripOrigin(b), w.aimDirection(b.s, 0, 0.02), 65, b.s, b.id, true);
    expect(hit?.kind).toBe('wall');
    expect(hit!.d).toBeLessThan(0); // right turn -> straight ahead runs into the LEFT (outside) wall
    for (let i = 0; i < 30; i++) w.step(DT, new Map([[b.id, aim(w, b, { yaw: 0, pitch: 0.02 })]]));
    expect(b.rip.phase).toBe('attached');
    expect(b.rip.aimed).toBe(true);
    // releasing the mouse lets go
    w.step(DT, new Map([[b.id, { ...emptyInput(), throttle: 1 }]]));
    expect(b.rip.phase).toBe('cooldown');
  });

  it('aiming down at the road is a miss', () => {
    const w = new World(track, { seed: 1 });
    const b = w.addBike('p', false, 0, 20, 0);
    w.step(DT, new Map([[b.id, aim(w, b, { yaw: 0, pitch: -0.3 })]]));
    expect(b.rip.phase).toBe('cooldown');
  });

  it('an aimed shot latches onto a rider', () => {
    const w = new World(track, { seed: 1 });
    const a = w.addBike('a', false, 0, 20, -4);
    const t = w.addBike('t', false, 0, 45, 4);
    const yaw = Math.atan2(t.d - a.d, t.s - a.s);
    const hit = w.raycast(w.ripOrigin(a), w.aimDirection(a.s, yaw, -0.005), 65, a.s, a.id, true);
    expect(hit?.kind).toBe('bike');
    for (let i = 0; i < 20; i++) w.step(DT, new Map([[a.id, aim(w, a, { yaw, pitch: -0.005 })]]));
    expect(a.rip.anchor?.kind).toBe('bike');
  });

  it('works in the flight tube too', async () => {
    const { FlyWorld } = await import('../src/sim/flyWorld');
    const def = (await import('../src/content/tracks/abyss-run.json')).default as TrackDef;
    const w = new FlyWorld(new Track(def), { seed: 1 });
    const b = w.addBike('p', false, 0, 20, 0);
    const hit = w.raycast(w.ripOrigin(b), w.aimDirection(b.s, 0.4, 0.4), 65, b.s, b.id, true);
    expect(hit?.kind).toBe('wall');
    expect(hit!.h).toBeGreaterThan(3);
  });
});

describe('tether damage', () => {
  it('ramps: a full 4s hold does ~50 damage, early seconds hurt less', () => {
    const w = new World(track, { seed: 1 });
    const a = w.addBike('a', false, 0, 20, -4);
    const t = w.addBike('t', false, 0, 40, 4);
    a.invulnTimer = t.invulnTimer = 0;
    a.vs = t.vs = 40;
    const yaw = Math.atan2(t.d - a.d, t.s - a.s);
    const hp0 = t.health;
    let hp1 = 0;
    for (let i = 0; i < 60 * 4.3; i++) {
      // keep the target moving alongside so the line stays connected
      w.step(DT, new Map([[a.id, { ...emptyInput(), throttle: 1, aimFire: true, aimYaw: yaw, aimPitch: -0.005 }], [t.id, { ...emptyInput(), throttle: 1 }]]));
      if (i === 60) hp1 = t.health;
    }
    const firstSecond = hp0 - hp1;
    const total = hp0 - t.health;
    expect(firstSecond).toBeLessThan(6);
    expect(total).toBeGreaterThan(40);
    expect(total).toBeLessThan(60);
  });
});

describe('destruction', () => {
  const hw = track.halfWidth;
  it('ramming a wall panel breaks it, leaves debris, and you can go over the edge', () => {
    const w = new World(track, { seed: 3 });
    const b = w.addBike('a', false, 0, 60, hw - 2);
    b.invulnTimer = 0; b.vs = 20;
    let broke = false, fell = false;
    for (let i = 0; i < 60 * 3 && !fell; i++) {
      if (b.state === 'racing' && b.grounded) b.vd = 30; // keep slamming sideways
      b.health = 100;
      w.step(DT, new Map([[b.id, { ...emptyInput(), throttle: 1 }]]));
      if (w.events.some((e) => e.type === 'wallBreak')) broke = true;
      if (b.state === 'falling') fell = true;
    }
    expect(broke).toBe(true);
    expect(fell).toBe(true);
    expect(w.debris.length).toBeGreaterThan(0);
    expect(Array.from(w.wallHP[1]).some((hp) => hp <= 0)).toBe(true);
  });

  it('broken walls are rebuilt within 5-10 minutes', () => {
    const w = new World(track, { seed: 4 });
    (w as any).hitWall(-1, 10, 1000, 0);
    expect(w.wallHP[0][10]).toBe(0);
    expect(w.wallStanding(-1, 10.5 * CONFIG.destruction.wallPanel)).toBe(false);
    run(w, 290, () => new Map());
    expect(w.wallHP[0][10]).toBe(0);
    run(w, 320, () => new Map());
    expect(w.wallHP[0][10]).toBe(CONFIG.destruction.wallHP);
  });

  it('debris is a light obstacle: slows you a bit and gets kicked away', () => {
    const w = new World(track, { seed: 5 });
    const b = w.addBike('a', false, 0, 40, 0);
    b.invulnTimer = 0; b.vs = 40;
    w.debris.push({ id: 1, s: 52, d: 0, vs: 0, vd: 0, r: 0.6, spin: 0 });
    const hp0 = b.health;
    let minV = 99;
    for (let i = 0; i < 40; i++) { w.step(DT, new Map([[b.id, { ...emptyInput() }]])); minV = Math.min(minV, b.vs); }
    expect(w.debris[0]?.vs ?? 0).not.toBe(0);
    expect(b.state).toBe('racing');
    expect(hp0 - b.health).toBeLessThan(10);
    expect(minV).toBeGreaterThan(30);
  });

  it('a pillar can be smashed and stops being an anchor', () => {
    const w = new World(track, { seed: 6 });
    if (!track.pillars.length) return; // this track has none
    (w as any).hitPillar(0, 1e4, 0);
    expect(w.pillarHP[0]).toBe(0);
    expect(w.anchorPos({ kind: 'pillar', index: 0 })).toBeNull();
  });
});

describe('route forks', () => {
  const med = track.zones.find((z) => z.type === 'median')!;
  const risky = med.risky!;
  const drive = (d: number, seconds: number, speed = 45) => {
    const w = new World(track, { seed: 9 });
    const b = w.addBike('a', false, 0, med.s0 - 20, d);
    b.invulnTimer = 999; b.vs = speed; b.heading = 0;
    let maxV = 0, fell = false;
    for (let i = 0; i < seconds * 60; i++) {
      w.step(DT, new Map([[b.id, { ...emptyInput(), throttle: 1 }]]));
      maxV = Math.max(maxV, b.vs);
      if (b.state === 'falling') fell = true;
    }
    return { b, maxV, fell, w };
  };
  it('the track has a fork with a median, pads, rough lane, lane-only ramp+gap and blocks', () => {
    expect(med).toBeTruthy();
    expect(track.features.some((f) => f.type === 'gap' && f.lane === risky)).toBe(true);
    expect(track.zones.some((z) => z.type === 'rough' && z.lane === -risky)).toBe(true);
    expect(track.pillars.some((p) => p.block)).toBe(true);
    const gap = track.features.find((f) => f.type === 'gap' && f.lane === risky)!;
    const mid = (gap.s0 + gap.s1) / 2;
    expect(track.groundAt(mid, risky * 5)).toBeNull();
    expect(track.groundAt(mid, -risky * 5)).toBe(0);
  });
  it('the median keeps you on your side', () => {
    const w = new World(track, { seed: 2 });
    const b = w.addBike('a', false, 0, med.s0 + 40, -risky * 3);
    b.invulnTimer = 999; b.vs = 30;
    for (let i = 0; i < 90; i++) { b.vd = risky * 10; w.step(DT, new Map([[b.id, { ...emptyInput(), throttle: 1 }]])); }
    expect(Math.sign(b.d)).toBe(-risky);
  });
  it('risky route at speed clears the jump and is faster than the safe route', () => {
    const fast = drive(risky * 6, 9);
    const safe = drive(-risky * 6, 9);
    expect(fast.fell).toBe(false);
    expect(safe.fell).toBe(false);
    expect(fast.maxV).toBeGreaterThan(CONFIG.bike.topSpeed * 1.1);
    const dist = (r: typeof fast) => (r.b.s - (med.s0 - 20) + track.length) % track.length + r.b.laps * track.length;
    expect(dist(fast)).toBeGreaterThan(dist(safe) + 20);
  });
  it('too slow on the risky route = into the gap', () => {
    const ramp = track.features.find((f) => f.type === 'ramp' && f.lane === risky)!;
    const w = new World(track, { seed: 9 });
    const b = w.addBike('a', false, 0, ramp.s0 - 5, risky * 6);
    b.invulnTimer = 999; b.vs = 18;
    let fell = false;
    for (let i = 0; i < 6 * 60; i++) { w.step(DT, new Map([[b.id, { ...emptyInput(), throttle: 0.15 }]])); if (b.state === 'falling') fell = true; }
    expect(fell).toBe(true);
  });
});

describe('levels', () => {
  for (const lv of LEVELS) {
    it(`${lv.name}: closes cleanly and bots can race it`, () => {
      const tr = new Track(lv.track);
      expect(tr.closureError).toBeLessThan(40); // (the test loop was hand-built; the city tracks close to ~0)
      expect(tr.headingError).toBeLessThan(1);
      const w = new World(tr, { seed: 3 });
      const brains = new Map<number, BotBrain>();
      for (let i = 0; i < 8; i++) {
        const b = w.addBike('bot' + i, true, 0, 5 + i * 4, -8 + i * 2);
        brains.set(b.id, new BotBrain(200 + i));
      }
      const ev: Record<string, number> = {};
      for (let i = 0; i < 60 * 150; i++) {
        const inputs = new Map<number, InputState>();
        for (const b of w.bikes) inputs.set(b.id, brains.get(b.id)!.think(w, b, DT));
        w.step(DT, inputs);
        for (const e of w.drainEvents()) ev[e.type] = (ev[e.type] ?? 0) + 1;
      }
      for (const b of w.bikes) expect(Number.isFinite(b.s) && Number.isFinite(b.d) && Number.isFinite(b.h)).toBe(true);
      const laps = w.bikes.reduce((a, b) => a + b.laps, 0);
      console.log(lv.id, Math.round(tr.length) + 'm', { laps, wrecks: ev.wrecked ?? 0, breaks: ev.wallBreak ?? 0 });
      // everyone gets round at least once in 2.5 minutes, and most riders don't wreck every lap
      expect(laps).toBeGreaterThanOrEqual(8);
      expect(ev.wrecked ?? 0).toBeLessThan(laps * 1.5);
    });
  }
});

describe('derby', () => {
  const round = (riders: number, seed: number) => {
    const tr = new Track(makeArenaTrack(riders));
    const w = new ArenaWorld(tr, { seed });
    const brains = new Map<number, DerbyBrain>();
    for (let i = 0; i < riders; i++) { const b = w.addBike('b' + i, true, 0); brains.set(b.id, new DerbyBrain(seed * 31 + i)); }
    w.startRound();
    const causes: Record<string, number> = {};
    let t = 0, overAt = -1;
    for (; t < 400 && overAt < 0; t += DT) {
      const inputs = new Map<number, InputState>();
      for (const b of w.bikes) inputs.set(b.id, brains.get(b.id)!.think(w, b, DT));
      w.step(DT, inputs);
      for (const e of w.drainEvents()) {
        if (e.type === 'wrecked') causes[e.cause] = (causes[e.cause] ?? 0) + 1;
        if (e.type === 'derbyOver') overAt = t;
      }
    }
    return { w, overAt, causes };
  };
  it('8 riders: nobody moves in the countdown, then it ends with one winner', () => {
    const tr = new Track(makeArenaTrack(8));
    expect(tr.length).toBeGreaterThan(tr.halfWidth * 2);
    const { w, overAt, causes } = round(8, 7);
    console.log('derby 8:', { overAt: overAt.toFixed(0), causes, kills: w.bikes.map((b) => b.kills) });
    expect(overAt).toBeGreaterThan(10);
    expect(overAt).toBeLessThan(260);
    expect(w.winner).not.toBeNull();
    expect(w.alive).toBe(1);
    expect(w.outOrder.length).toBe(7);
  });
  it('scales to 50 riders', () => {
    const { w, overAt } = round(50, 8);
    console.log('derby 50:', { overAt: overAt.toFixed(0), half: w.track.halfWidth });
    expect(overAt).toBeGreaterThan(10);
    expect(w.alive).toBeLessThanOrEqual(1);
  });
  it('the zone hurts', () => {
    const tr = new Track(makeArenaTrack(8));
    const w = new ArenaWorld(tr, { seed: 1 });
    const a = w.addBike('a', false, 0), b = w.addBike('b', false, 0);
    w.startRound();
    w.step(CONFIG.derby.countdown + DT, new Map());
    w.zone.r = 5;
    const hp = a.health;
    for (let i = 0; i < 60; i++) w.step(DT, new Map());
    expect(a.health).toBeLessThan(hp);
    expect(b.state).toBe('racing');
  });
});

describe('turn assist', () => {
  // first turn of the test loop starts at s=160; enter it centred at speed, hands off
  const drift = (assist: number) => {
    const w = new World(track, { seed: 1 });
    const b = w.addBike('p', false, 0, 150, 0);
    b.invulnTimer = 999; b.vs = 40;
    let maxOut = 0;
    for (let i = 0; i < 90; i++) {
      w.step(DT, new Map([[b.id, { ...emptyInput(), throttle: 0.6, turnAssist: assist }]]));
      maxOut = Math.max(maxOut, -b.d * Math.sign(track.curvatureAt(b.s) || 1));
    }
    return maxOut;
  };
  it('less assist = the bike runs wide unless you steer', () => {
    const full = drift(1), some = drift(0.6), none = drift(0);
    expect(full).toBeLessThan(some);
    expect(some).toBeLessThan(none);
    expect(full).toBeLessThan(4);
  });
});

