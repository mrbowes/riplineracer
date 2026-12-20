import { wrapDelta } from '../shared/math';
// Glue: fixed-timestep loop that feeds inputs into the World, then renders,
// updates the HUD and plays audio. Also handles joining, race resets and saves.

import { LevelInfo, levelById } from '../content/levels';
import abyssRun from '../content/tracks/abyss-run.json';
import { CONFIG } from '../sim/config';
import { Track, TrackDef } from '../sim/track';
import { World } from '../sim/world';
import { FlyWorld } from '../sim/flyWorld';
import { BotBrain, BOT_NAMES, DerbyBrain } from '../sim/bots';
import { ArenaWorld, makeArenaTrack } from '../sim/arenaWorld';
import { P } from '../render/palette';
import { Bike, GameEvent, InputState } from '../sim/types';
import { Assets } from '../render/assets';
import { GameRenderer } from '../render/renderer';
import { Pose } from '../render/entities';
import { Hud } from '../ui/hud';
import { Input } from './input';
import { AudioManager } from '../audio/audio';
import type { SoundscapeId } from '../audio/soundscape';
import { loadProfile, saveProfile, Profile } from './profile';
import { Rng } from '../shared/math';
import * as THREE from 'three';
import { RayHit } from '../sim/types';
import { CONFIG as CFG } from '../sim/config';
import { isTouchDevice } from './touch';
import { pickStartHour } from '../render/timeOfDay';

export type GameMode = 'drive' | 'fly' | 'derby';
type Brain = { think(w: World, b: Bike, dt: number): InputState };

export interface GameParams {
  mode: GameMode;
  bots: number;
  bikeAnchors: boolean;
  raceMinutes: number;
  pixelScale: number;
  bloom: boolean;
  environment?: string;
  simulatedField: boolean;
  autopilot: boolean;
  shadows: boolean;
  /** which level (?level=tokyo) */
  level: string;
  /** fixed starting hour for testing (?time=8) */
  startHour?: number;
}

export function readParams(): GameParams {
  const q = new URLSearchParams(location.search);
  const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
  return {
    mode: q.get('mode') === 'fly' ? 'fly' : q.get('mode') === 'derby' ? 'derby' : 'drive',
    bots: num('bots', CONFIG.race.botCount),
    bikeAnchors: q.get('bikeAnchors') === '1' || CONFIG.ripline.allowBikeAnchors,
    raceMinutes: num('raceMinutes', CONFIG.race.durationMinutes),
    // full resolution (capped on high-DPI screens to keep the frame rate up)
    pixelScale: num('pixel', Math.min(window.devicePixelRatio || 1, isTouchDevice() ? 1.25 : 1.5)),
    bloom: q.has('bloom') ? q.get('bloom') !== '0' : !isTouchDevice(),
    environment: q.get('env') ?? undefined,
    simulatedField: q.get('field') !== '0',
    autopilot: q.get('autopilot') === '1',
    shadows: q.has('shadows') ? q.get('shadows') !== '0' : !isTouchDevice(),
    startHour: q.has('time') ? Number(q.get('time')) : undefined,
    level: levelById(q.get('level')).id,
  };
}

const STEP = 1 / CONFIG.tickRate;

/** Show runtime errors on screen (once each) so a broken build is obvious, not a frozen screen. */
const seenErrors = new Set<string>();
export function reportError(e: unknown) {
  const msg = e instanceof Error ? `${e.message}\n${(e.stack ?? '').split('\n').slice(1, 4).join('\n')}` : String(e);
  if (seenErrors.has(msg)) return;
  seenErrors.add(msg);
  console.error(e);
  let box = document.getElementById('error-box');
  if (!box) {
    box = document.createElement('pre');
    box.id = 'error-box';
    box.title = 'Click to dismiss';
    box.style.cssText = 'position:fixed;left:8px;bottom:8px;max-width:70vw;z-index:99;background:rgba(0,0,0,0.85);color:#ff8f80;padding:8px 10px;font:12px monospace;white-space:pre-wrap;border:1px solid #ff8f80;cursor:pointer';
    box.addEventListener('click', () => box!.remove());
    document.body.appendChild(box);
  }
  box.textContent = `Something went wrong (please screenshot this for Claude):\n${[...seenErrors].join('\n---\n')}`;
}
window.addEventListener('error', (e) => reportError(e.error ?? e.message));
window.addEventListener('unhandledrejection', (e) => reportError(e.reason));

export class Game {
  readonly track: Track;
  world!: World;
  readonly renderer: GameRenderer;
  readonly hud = new Hud();
  readonly input: Input;
  readonly audio: AudioManager;
  private brains = new Map<number, Brain>();
  private prev = new Map<number, Pose>();
  private acc = 0;
  private last = 0;
  private time = 0;
  private profile: Profile;
  private creditsSeen = 0;
  private resultsTimer = 0;
  private autopilot: Brain | null = null;
  private seed = 1;
  playerId: number | null = null;
  readonly level: LevelInfo;
  private lastThrottle = 0;
  private lastPowerTurn = false;
  private wasSkidding = false;
  private wasBoosting = false;
  readonly derby: boolean;
  private derbyRiders: number;
  paused = false;
  /** current in-game hour (0-24) */
  hour = 9;
  /** testing: multiplies how fast the clock runs (0 = frozen) */
  timeMult = 1;
  /** Current mouse aim (track-relative angles) + what a shot would hit right now */
  aim: { yaw: number; pitch: number; preview: RayHit | null; active: boolean } = { yaw: 0, pitch: 0, preview: null, active: false };

  constructor(container: HTMLElement, assets: Assets, private params: GameParams) {
    this.level = levelById(params.level);
    this.derby = params.mode === 'derby';
    // derby: 8 riders by default (?bots=N sets the number of AI riders, up to ~50)
    this.derbyRiders = new URLSearchParams(location.search).has('bots') ? params.bots + 1 : CONFIG.derby.riders;
    this.track = new Track(this.derby
      ? makeArenaTrack(this.derbyRiders, params.environment ?? 'cyberpunk')
      : (params.mode === 'fly' ? abyssRun : this.level.track) as TrackDef);
    this.profile = loadProfile();
    this.newWorld(true);
    this.renderer = new GameRenderer(container, assets, this.world, {
      pixelScale: params.pixelScale, bloom: params.bloom, shadows: params.shadows,
      environment: params.environment ?? (params.mode === 'fly' || this.derby ? undefined : this.level.env),
      weather: params.mode === 'fly' || this.derby ? undefined : this.level.weather,
    });
    this.renderer.focusId = this.world.bikes[0]?.id ?? null;
    this.input = new Input(container);
    this.input.flyMode = params.mode === 'fly';
    this.input.onTab = () => this.hud.cycleBoard();
    this.input.onMute = () => this.audio.toggleMute();
    this.audio = new AudioManager(assets);
    this.audio.scapeId = params.mode === 'fly' ? 'abyss' : params.mode === 'derby' ? 'derby' : (levelById(params.level).id as SoundscapeId);
  }

  get profileName() { return this.profile.name; }

  private newWorld(joinInProgress: boolean, randomTime = false, withPlayer = false) {
    const dur = this.params.raceMinutes * 60;
    // everyone shares one race clock: races start on fixed wall-clock boundaries
    const elapsed = joinInProgress && CONFIG.race.alignToWallClock ? (Date.now() / 1000) % dur : 0;
    // start hour: weighted random, but the same for everyone in this race window
    const raceIndex = Math.floor(Date.now() / 1000 / dur);
    const tr = new Rng(randomTime ? (Math.random() * 1e9) | 0 : raceIndex * 7919 + 13 + this.level.tier * 101);
    const startHour = this.params.startHour ?? pickStartHour(tr.next(), tr.next(), this.params.mode !== 'drive' ? undefined : this.level.tod);
    this.hour = (startHour + (elapsed / 3600) * CONFIG.race.timeSpeed) % 24;
    const WorldClass = this.params.mode === 'fly' ? FlyWorld : this.derby ? ArenaWorld : World;
    this.world = new WorldClass(this.track, {
      seed: this.seed++, allowBikeAnchors: this.params.bikeAnchors, raceDuration: dur, raceElapsed: elapsed,
    });
    this.brains.clear();
    const rng = new Rng(Date.now() & 0xffff);
    const names = [...BOT_NAMES].sort(() => rng.next() - 0.5);
    if (this.world instanceof ArenaWorld) {
      // the arena always fills up to the rider count; the player takes one bot's place
      const n = this.derbyRiders - (withPlayer ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const b = this.world.addBike(names[i % names.length] + (i >= names.length ? ` ${Math.floor(i / names.length) + 1}` : ''), true, P.bots[i % P.bots.length]);
        this.brains.set(b.id, new DerbyBrain(1000 + i * 17 + this.seed));
      }
      this.world.startRound();
      this.playerId = null;
      this.prev.clear();
      return;
    }
    for (let i = 0; i < this.params.bots; i++) {
      const b = this.world.addBike(names[i % names.length], true, P.bots[i % P.bots.length],
        5 + (i % 4) * 7, -9 + (i % 4) * 6 + Math.floor(i / 4) * 3);
      b.s = this.track.safeS(b.s + Math.floor(i / 4) * 12);
      b.vs = 20;
      this.brains.set(b.id, new BotBrain(1000 + i * 17 + this.seed));
      // Prototype stand-in for a race already in progress: give bots a plausible
      // history so the leaderboards look like a real drop-in.
      if (this.params.simulatedField && elapsed > 60) {
        const mins = elapsed / 60;
        b.joinTime = -elapsed * rng.range(0.4, 1);
        const played = (0 - b.joinTime) / 60;
        b.scoreBanked = Math.round(played * rng.range(140, 230));
        b.laps = Math.floor(played * 2);
        b.bestLap = rng.range(26.5, 30);
        b.kills = Math.floor(mins * rng.range(0.05, 0.3));
      }
    }
    this.playerId = null;
    this.prev.clear();
  }

  join(name: string) {
    this.profile.name = name || this.profile.name || 'RIDER';
    saveProfile(this.profile);
    if (this.playerId !== null) return;
    if (this.world instanceof ArenaWorld) {
      // drop into a fresh round (replace one bot)
      this.newWorld(false, false, true);
      this.renderer.setWorld(this.world);
    }
    const b = this.world.addBike(this.profile.name.toUpperCase().slice(0, 12), false, P.player, 8, 0);
    this.playerId = b.id;
    if (this.world instanceof ArenaWorld) this.world.startRound();
    this.creditsSeen = 0;
    this.renderer.localId = b.id;
    this.renderer.focusId = b.id;
    this.renderer.rig.snap();
    this.hud.show(true);
    if (this.params.autopilot) this.autopilot = this.derby ? new DerbyBrain(42) as unknown as Brain : new BotBrain(42, { aggression: 0.6, swinginess: 0.9, precision: 1, laneBias: 0 });
    this.audio.start().catch(() => {});
  }

  /** Leave the race and go back to spectating. */
  leave() {
    if (this.playerId === null) return;
    this.world.removeBike(this.playerId);
    this.prev.delete(this.playerId);
    this.playerId = null;
    this.autopilot = null;
    this.renderer.localId = null;
    this.renderer.focusId = this.world.bikes.find((b) => b.state === 'racing')?.id ?? null;
    this.renderer.rig.snap();
    this.hud.show(false);
    this.audio.engine({ speed: 0, top: 1, boosting: false, active: false, throttle: 0, grounded: true, scrape: 0, tether: 0 });
  }

  start() {
    this.last = performance.now();
    const loop = (now: number) => {
      // schedule first, so one bad frame can never freeze the game
      requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      try {
        this.input.pollPad(dt);
        if (!this.paused) this.frame(dt);
      } catch (e) {
        reportError(e);
      }
    };
    requestAnimationFrame(loop);
  }

  /** Advance the simulation by `seconds` and render once (used by tests / screenshots). */
  advance(seconds: number, renderFrame = true) {
    const steps = Math.round(seconds / STEP);
    for (let i = 0; i < steps; i++) {
      this.tick();
      this.draw(STEP, renderFrame && i === steps - 1); // keep camera/particles in step
    }
  }

  private tick() {
    const w = this.world;
    for (const b of w.bikes) this.prev.set(b.id, { s: b.s, d: b.d, h: b.h, heading: b.heading, pitch: b.pitch });
    const inputs = new Map<number, InputState>();
    for (const b of w.bikes) {
      const brain = this.brains.get(b.id);
      if (brain) inputs.set(b.id, brain.think(w, b, STEP));
    }
    if (this.playerId !== null) {
      const me = w.bike(this.playerId);
      const human = this.input.read(STEP);
      if (me && !this.input.touchActive) {
        human.aimYaw = this.aim.yaw;
        human.aimPitch = this.aim.pitch;
      }
      if (me && this.autopilot) {
        const ai = this.autopilot.think(w, me, STEP);
        inputs.set(this.playerId, ai);
        this.lastThrottle = ai.throttle; this.lastPowerTurn = ai.powerTurn || ai.brake > 0.5;
      } else { inputs.set(this.playerId, human); this.lastThrottle = human.throttle; this.lastPowerTurn = human.powerTurn || human.brake > 0.5; }
    }
    w.step(STEP, inputs);
    this.time += STEP;
    this.hour = (this.hour + (STEP / 3600) * CONFIG.race.timeSpeed * this.timeMult + 24) % 24;
    if (this.playerId !== null) {
      const me = w.bike(this.playerId);
      this.input.syncRipline(!!me && (me.rip.phase === 'flying' || me.rip.phase === 'attached'));
    }
    const events = w.drainEvents();
    this.dispatch(events);

    if (w.raceOver) {
      if (this.resultsTimer <= 0) { this.resultsTimer = this.derby ? CONFIG.derby.resultsSeconds : 10; this.hud.showResults(w, this.resultsTimer); }
    }
  }

  private dispatch(events: GameEvent[]) {
    if (!events.length) return;
    const me = this.playerId;
    this.renderer.handleEvents(events);
    this.hud.handleEvents(this.world, events, me);
    for (const e of events) {
      const mine = 'bike' in e ? e.bike === me : false;
      switch (e.type) {
        case 'ripFire': if (mine) this.audio.play('rip_fire'); break;
        case 'ripAttach': if (mine) this.audio.play('rip_attach'); break;
        case 'ripRelease': if (mine && e.boost > 0.03) this.audio.play('whip'); break;
        case 'pickup': if (mine) this.audio.play('pickup'); break;
        case 'lap': if (mine) this.audio.play('lap'); break;
        case 'jump': case 'launch': if (mine) this.audio.play('jump', 0.7); break;
        case 'land': if (mine && e.impact > 3) this.audio.play('land', Math.min(1, 0.3 + e.impact / 20)); break;
        case 'boostPad': if (mine) this.audio.play('boost', 0.6, 1.15); break;
        case 'ripSnap': if (mine) this.audio.play('crack', 0.5, 1.4); break;
        case 'damage': if (e.victim === me || e.attacker === me) this.audio.play('hit', Math.min(1, e.amount / 30)); break;
        case 'wrecked': if (e.victim === me || e.killer === me) { this.audio.play('wreck', e.victim === me ? 1 : 0.7); this.audio.play('boom', e.victim === me ? 0.8 : 0.5); } break;
        case 'wallBreak': case 'pillarBreak': {
          const p = this.world.bike(me ?? -1);
          const s = e.type === 'wallBreak' ? e.s : this.world.track.pillars[e.index]?.s ?? 0;
          if (p) { const dist = Math.abs(wrapDelta(p.s, s, this.world.track.length)); if (dist < 60) this.audio.play('smash', 1 - dist / 70); }
          break;
        }
        case 'wallHit': { const p = this.world.bike(me ?? -1); if (p && Math.abs(wrapDelta(p.s, (e.panel + 0.5) * 4, this.world.track.length)) < 12) this.audio.play('crack', 0.6); break; }
      }
    }
    // persistent credits
    const b = me !== null ? this.world.bike(me) : undefined;
    if (b && b.creditsEarned !== this.creditsSeen) {
      this.profile.credits += b.creditsEarned - this.creditsSeen;
      this.creditsSeen = b.creditsEarned;
      saveProfile(this.profile);
    }
  }

  private frame(dt: number) {
    if (this.resultsTimer > 0) {
      this.resultsTimer -= dt;
      this.hud.showResults(this.world, this.resultsTimer);
      if (this.resultsTimer <= 0) this.nextRace();
    } else {
      this.acc += dt;
      while (this.acc >= STEP) { this.tick(); this.acc -= STEP; }
    }
    this.draw(dt);
  }

  /** Testing: throw away this race and start a fresh one with a new random time of day. */
  restartRace() {
    const wasPlaying = this.playerId !== null;
    this.resultsTimer = 0;
    this.newWorld(false, true);
    this.renderer.setWorld(this.world);
    this.renderer.focusId = this.world.bikes[0]?.id ?? null;
    this.hud.hideResults();
    if (wasPlaying) this.join(this.profile.name);
  }

  /** Testing: jump the clock to a given hour. */
  setHour(h: number) { this.hour = ((h % 24) + 24) % 24; }

  private nextRace() {
    const wasPlaying = this.playerId !== null;
    if (wasPlaying && this.derby) { this.playerId = null; this.hud.hideResults(); this.join(this.profile.name); return; }
    this.newWorld(false);
    this.renderer.setWorld(this.world);
    this.renderer.focusId = this.world.bikes[0]?.id ?? null;
    this.hud.hideResults();
    if (wasPlaying) this.join(this.profile.name);
  }

  /**
   * Turn the mouse position into a ripline aim: cast from the camera through the
   * cursor to find what's under it, then aim from the rider at that point.
   */
  private updateAim(id: number) {
    const w = this.world, me = w.bike(id);
    if (!me || me.state !== 'racing') { this.aim.active = false; this.aim.preview = null; return; }
    const cam = this.renderer.rig.camera;
    const m = this.input.mouse;
    const v = new THREE.Vector3(m.x, m.y, 0.5).unproject(cam).sub(cam.position).normalize();
    const camPos = { x: cam.position.x, y: cam.position.y, z: cam.position.z };
    const camDir = { x: v.x, y: v.y, z: v.z };
    const riders = CFG.ripline.aimHitsRiders || w.allowBikeAnchors;
    const range = me.stats.ripRange;
    const origin = w.ripOrigin(me);
    // what's under the cursor (from the camera's point of view)
    const under = w.raycast(camPos, camDir, range + 20, me.s, me.id, riders);
    let dir: THREE.Vector3;
    if (under) {
      const p = w.track.worldPoint(under.s, under.d, under.kind === 'bike' ? under.h + 0.8 : under.h);
      dir = new THREE.Vector3(p.x - origin.x, p.y - origin.y, p.z - origin.z).normalize();
    } else {
      // nothing under the cursor: aim where the camera ray would be ~range ahead
      const p = new THREE.Vector3(camPos.x, camPos.y, camPos.z).addScaledVector(v, range);
      dir = new THREE.Vector3(p.x - origin.x, p.y - origin.y, p.z - origin.z).normalize();
    }
    const f = w.track.frame(me.s);
    const t = dir.x * f.tan.x + dir.y * f.tan.y + dir.z * f.tan.z;
    const r = dir.x * f.right.x + dir.y * f.right.y + dir.z * f.right.z;
    const u = dir.x * f.up.x + dir.y * f.up.y + dir.z * f.up.z;
    this.aim.yaw = Math.atan2(r, t);
    this.aim.pitch = Math.asin(Math.max(-1, Math.min(1, u)));
    // what the shot would actually hit from the rider (shown on the crosshair)
    this.aim.preview = w.raycast(origin, { x: dir.x, y: dir.y, z: dir.z }, range, me.s, me.id, riders);
    this.aim.active = true;
  }

  private draw(dt: number, present = true) {
    const alpha = this.acc / STEP;
    // spectating: follow the leader until the player drops in (or, in the derby, once you're out)
    const out = this.derby && this.playerId !== null && this.world.bike(this.playerId)?.state === 'dead';
    if (out) {
      const f = this.world.bike(this.renderer.focusId ?? -1);
      if (!f || f.state === 'dead' || f.id === this.playerId) {
        const next = this.world.bikes.find((b) => b.state === 'racing');
        if (next) { this.renderer.focusId = next.id; }
      }
    } else if (this.playerId !== null && this.renderer.focusId !== this.playerId) {
      this.renderer.focusId = this.playerId;
    }
    if (this.playerId === null) {
      const lead = this.world.bikes.find((b) => b.state === 'racing');
      if (lead && this.renderer.focusId !== lead.id && !this.world.bike(this.renderer.focusId ?? -1)) this.renderer.focusId = lead.id;
    }
    this.renderer.hour = this.hour;
    this.renderer.render(this.prev, alpha, dt, this.time, present);
    const me = this.playerId !== null ? this.world.bike(this.playerId) : undefined;
    this.hud.update(this.world, me, this.profile.credits);
    this.hud.clock(this.hour);
    if (me && !this.input.touchActive) this.updateAim(me.id);
    this.hud.crosshair(this.world, me, this.aim, this.input.mouse, !this.input.touchActive);
    this.renderer.setAimMarker(this.aim.active && this.aim.preview && me ? this.world.track.worldPoint(this.aim.preview.s, this.aim.preview.d, this.aim.preview.kind === 'bike' ? this.aim.preview.h + 0.8 : this.aim.preview.h) : null, this.aim.preview?.kind === 'bike');
    if (me) {
      const speed = Math.hypot(me.vs, me.vd);
      const lim = this.world.track.halfWidth - CONFIG.physics.bikeRadius - 0.15;
      const grinding = me.grounded && me.state === 'racing' && Math.abs(me.d) >= lim && this.world.wallStanding(me.d, me.s);
      // tether heat: my line on someone, or someone's line on me
      let tether = me.rip.anchor?.kind === 'bike' && me.rip.phase === 'attached' ? me.rip.tetherTime : 0;
      for (const o of this.world.bikes) if (o.rip.phase === 'attached' && o.rip.anchor?.kind === 'bike' && o.rip.anchor.id === me.id) tether = Math.max(tether, o.rip.tetherTime);
      this.audio.engine({
        speed, top: me.stats.topSpeed, boosting: me.boostTimer > 0 || me.boosting, active: me.state === 'racing',
        throttle: this.lastThrottle, grounded: me.grounded,
        scrape: grinding ? Math.min(1, speed / 30) : 0, tether: tether > 0 ? Math.min(1, 0.3 + tether / 4) : 0,
      });
      // tyres squeal when you throw it into a power turn at speed
      const skidding = this.lastPowerTurn && me.grounded && speed > 22;
      if (skidding && !this.wasSkidding) this.audio.play('skid', 0.8);
      this.wasSkidding = skidding;
      if (me.boosting && !this.wasBoosting) this.audio.play('boost', 0.7);
      this.wasBoosting = me.boosting;
    }
    const w = this.world;
    const zoneK = w instanceof ArenaWorld && w.phase === 'fight' ? Math.min(1, (w.zoneStage + (w.zoneShrinking ? 0.5 : 0)) / 4 + (1 - w.alive / w.bikes.length) * 0.4) : 0;
    this.audio.mood(this.renderer.light.night, zoneK);
  }
}
