// Owns the three.js scene and turns World state into pixels.

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { World } from '../sim/world';
import { Bike, GameEvent } from '../sim/types';
import { Assets } from './assets';
import { buildTrackMesh } from './trackMesh';
import { DebrisView } from './debris';
import { BikeFx } from './bikefx';
import { ZoneView } from './zone';
import { RearMirror, MirrorMode } from './mirror';
import { ArenaWorld } from '../sim/arenaWorld';
import { CONFIG } from '../sim/config';
import { Environment } from './environment';
import { BikeView, LootView, Particles, Pose } from './entities';
import { CameraRig } from './camera';
import { wrapDelta } from '../shared/math';
import { P } from './palette';
import { LightRig, clearGlowRegistry } from './lighting';
import { LightState, lightAt, applyWeather } from './timeOfDay';

export interface RenderOptions { pixelScale: number; environment?: string; bloom: boolean; shadows: boolean; weather?: 'rain' }

export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly rig: CameraRig;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private env: Environment;
  private trackGroup: THREE.Group;
  private bikes = new Map<number, BikeView>();
  private loot: LootView[] = [];
  private particles: Particles;
  private debris!: DebrisView;
  private fx: BikeFx | null = null;
  private zoneView: ZoneView | null = null;
  private mirror: RearMirror | null = null;
  mirrorMode: MirrorMode = 'first';
  private fpEye = new THREE.Vector3();
  private fpFwd = new THREE.Vector3();
  private fpUp = new THREE.Vector3();
  private seenDestruction = -1;
  private world!: World;
  focusId: number | null = null;
  private aimMarker: THREE.Sprite;
  private lights: LightRig;
  /** in-game hour of day (set by Game every frame) */
  hour = 9;
  light: LightState = lightAt(9, 'surface');
  localId: number | null = null;

  constructor(private container: HTMLElement, private assets: Assets, world: World, private opts: RenderOptions) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    // ACES muddies pastels; the neutral curve keeps them clean
    this.renderer.toneMapping = P.id === 'coastal' ? THREE.NeutralToneMapping : THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = P.exposure;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.id = 'game-canvas';
    if (opts.shadows) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
    }
    container.appendChild(this.renderer.domElement);

    this.rig = new CameraRig(1);
    this.scene.add(this.rig.camera);
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.rig.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.4, 0.8);
    this.bloom.enabled = opts.bloom;
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    clearGlowRegistry();
    this.lights = new LightRig(this.scene, opts.shadows);
    this.particles = new Particles(this.scene);
    // small ring showing exactly where an aimed ripline would latch
    const cv = document.createElement('canvas'); cv.width = cv.height = 32;
    const g = cv.getContext('2d')!;
    g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.beginPath(); g.arc(16, 16, 12, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#ffffff'; g.fillRect(15, 15, 2, 2);
    this.aimMarker = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, transparent: true }));
    this.aimMarker.scale.set(1.6, 1.6, 1);
    this.aimMarker.renderOrder = 10;
    this.aimMarker.visible = false;
    this.scene.add(this.aimMarker);
    this.trackGroup = buildTrackMesh(world.track, assets);
    this.scene.add(this.trackGroup);
    this.debris = new DebrisView(this.scene);
    this.env = new Environment(this.scene, world.track, assets, opts.environment ?? world.track.def.environment, opts.weather);
    this.bloom.threshold = P.id === 'coastal' ? 0.88 : 0.75;
    this.setWorld(world);

    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  setAimMarker(p: { x: number; y: number; z: number } | null, rider: boolean) {
    this.aimMarker.visible = !!p;
    if (!p) return;
    this.aimMarker.position.set(p.x, p.y, p.z);
    (this.aimMarker.material as THREE.SpriteMaterial).color.setHex(rider ? 0xff8f80 : 0x8ff0e6);
  }

  /** Swap in a fresh World (new race) without rebuilding the static scene. */
  setWorld(world: World) {
    this.world = world;
    this.fx?.dispose();
    this.fx = new BikeFx(this.scene, this.opts.weather);
    for (const v of this.bikes.values()) v.dispose();
    this.bikes.clear();
    for (const l of this.loot) this.scene.remove(l.group);
    this.loot = world.loot.map((l) => new LootView(this.scene, this.assets, l));
    this.rig.snap();
    this.seenDestruction = -1;
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const pr = this.opts.pixelScale;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.rig.camera.aspect = w / h;
    this.rig.camera.updateProjectionMatrix();
  }

  private anchorWorld = (b: Bike): THREE.Vector3 | null => {
    const a = b.rip.anchor;
    if (!a) return null;
    const tr = this.world.track;
    if (a.kind === 'pillar') { const p = tr.pillars[a.index]; const w = tr.worldPoint(p.s, p.d, tr.tunnel ? b.h + 0.9 : 1.2); return new THREE.Vector3(w.x, w.y, w.z); }
    if (a.kind === 'wall') { const w = tr.worldPoint(a.s, a.d, a.h ?? 1.1); return new THREE.Vector3(w.x, w.y, w.z); }
    const v = this.bikes.get(a.id);
    return v ? v.worldPos.clone().addScaledVector(v.worldUp, 1.0) : null;
  };

  handleEvents(events: GameEvent[]) {
    for (const e of events) {
      if (e.type === 'damage') {
        const v = this.bikes.get(e.victim);
        if (v) this.particles.burst(v.worldPos.clone().addScaledVector(v.worldUp, 0.8), e.cause === 'line' ? P.particles.line : e.cause === 'tether' ? 0xff3020 : P.particles.hit, Math.min(60, (e.cause === 'tether' ? 4 : 8) + e.amount), e.cause === 'tether' ? 6 : 9);
        if (e.victim === this.focusId) this.rig.shake(Math.min(1.2, e.amount / 30));
      } else if (e.type === 'wrecked') {
        const v = this.bikes.get(e.victim);
        if (v) {
          this.particles.burst(v.worldPos, P.particles.boom, 120, 22);
          this.particles.burst(v.worldPos, v.color, 60, 14);
        }
        if (e.victim === this.focusId) this.rig.shake(1.5);
      } else if (e.type === 'ripRelease' && e.bike === this.focusId && e.boost > 0.02) {
        this.rig.kick(e.boost * 90);
      } else if (e.type === 'pickup' && e.bike === this.focusId && e.kind === 'speed') {
        this.rig.kick(10);
      } else if (e.type === 'land') {
        const v = this.bikes.get(e.bike);
        if (v) this.fx?.land(v, e.impact);
        if (e.bike === this.focusId && e.impact > 12) this.rig.shake(Math.min(0.8, e.impact / 40));
      } else if (e.type === 'wallBreak' || e.type === 'wallHit') {
        const tr = this.world.track;
        const s = (e.panel + 0.5) * CONFIG.destruction.wallPanel;
        const g = tr.groundAt(s) ?? 0;
        const w = tr.worldPoint(s, e.side * tr.halfWidth, g + 0.7);
        const at = new THREE.Vector3(w.x, w.y, w.z);
        if (e.type === 'wallBreak') {
          this.particles.burst(at, P.particles.boom, 90, 14);
          this.particles.burst(at, 0xd8d0c4, 70, 9);
          const f = this.focusId !== null ? this.world.bike(this.focusId) : undefined;
          if (f && Math.abs(wrapDelta(f.s, s, tr.length)) < 30) this.rig.shake(0.9);
        } else {
          this.particles.burst(at, 0xd8d0c4, 24, 6);
        }
      } else if (e.type === 'pillarBreak' || e.type === 'pillarHit') {
        const tr = this.world.track, p = tr.pillars[e.index];
        if (p) {
          const w = tr.worldPoint(p.s, p.d, (tr.groundAt(p.s) ?? 0) + 2);
          const at = new THREE.Vector3(w.x, w.y, w.z);
          this.particles.burst(at, e.type === 'pillarBreak' ? P.particles.boom : 0xd8d0c4, e.type === 'pillarBreak' ? 160 : 30, e.type === 'pillarBreak' ? 18 : 7);
        }
      } else if (e.type === 'derbyStart') {
        this.rig.shake(0.6);
      } else if (e.type === 'ripAttach') {
        const b = this.world.bike(e.bike);
        const p = b && this.anchorWorld(b);
        if (p && b) this.particles.burst(p, b.color, 20, 6);
      }
    }
  }

  /** prev = poses before the last sim step; alpha blends toward the current state. */
  render(prev: Map<number, Pose>, alpha: number, dt: number, time: number, present = true) {
    const world = this.world;
    const live = new Set<number>();
    for (const b of world.bikes) {
      live.add(b.id);
      let view = this.bikes.get(b.id);
      if (!view) { view = new BikeView(this.scene, this.assets, b, b.id === this.localId, world.mode === 'fly', this.opts.shadows); this.bikes.set(b.id, view); }
      const p = prev.get(b.id);
      const pose: Pose = p
        ? {
          s: p.s + wrapDelta(p.s, b.s, world.track.length) * alpha,
          d: p.d + (b.d - p.d) * alpha,
          h: p.h + (b.h - p.h) * alpha,
          heading: p.heading + wrapDelta(p.heading, b.heading, Math.PI * 2) * alpha,
          pitch: (p.pitch ?? b.pitch) + (b.pitch - (p.pitch ?? b.pitch)) * alpha,
        }
        : { s: b.s, d: b.d, h: b.h, heading: b.heading, pitch: b.pitch };
      view.sunDir = this.light.sunDir;
      view.update(world, b, pose, dt, time, this.anchorWorld);
    }
    for (const [id, v] of this.bikes) if (!live.has(id)) { v.dispose(); this.bikes.delete(id); }
    for (const l of this.loot) l.update(world.track, time);
    if (world.destructionVersion !== this.seenDestruction) {
      this.seenDestruction = world.destructionVersion;
      this.trackGroup.userData.setWalls?.(world.wallHP, CONFIG.destruction.wallHP);
      this.trackGroup.userData.setPillars?.(world.pillarHP);
    }
    this.debris.update(world);
    if (world instanceof ArenaWorld) {
      this.zoneView ??= new ZoneView(this.scene);
      this.zoneView.update(world, time);
    }
    this.particles.update(dt);
    if (this.fx) {
      const h = this.renderer.domElement.height;
      this.fx.setView(h, this.rig.camera.fov, this.scene.fog instanceof THREE.Fog ? this.scene.fog : null);
      this.fx.update(world, this.bikes, this.rig.camera.position, dt, time);
    }

    const focus = this.focusId !== null ? world.bike(this.focusId) : undefined;
    const fv = focus && this.bikes.get(focus.id);
    const fpOn = this.rig.preset === 'first';
    for (const [id, v] of this.bikes) v.setFirstPerson(fpOn && id === this.focusId && focus?.state === 'racing');
    if (focus && fv) {
      if (fpOn) fv.eye(this.fpEye, this.fpFwd, this.fpUp);
      this.rig.update(dt, {
        pos: fv.worldPos, velDir: fv.worldVelDir, up: fv.worldUp,
        speed: Math.hypot(focus.vs, focus.vd), topSpeed: focus.stats.topSpeed,
        boosting: focus.boostTimer > 0 || focus.boosting, alive: focus.state === 'racing',
        ...(fpOn ? { eye: this.fpEye, eyeFwd: this.fpFwd, eyeUp: this.fpUp } : {}),
      });
    }
    // time of day: lights, sky, fog, glow, exposure, bloom
    const L = applyWeather(lightAt(this.hour, world.track.tunnel ? 'underwater' : 'surface'), this.opts.weather);
    this.light = L;
    const focusPos = fv ? fv.worldPos : this.rig.camera.position;
    this.lights.update(L, focusPos);
    this.env.applyLight(L, this.rig.camera.position);
    this.renderer.toneMappingExposure = P.exposure * L.exposure;
    this.bloom.strength = (P.id === 'coastal' ? 0.08 : 0.3) + L.glow * (P.id === 'coastal' ? (world.track.tunnel ? 0.15 : 0.4) : 0.6);
    this.env.update(time, this.rig.camera.position);
    if (present) {
      this.composer.render(dt);
      // rear-view mirror (first person by default)
      const want = this.mirrorMode === 'always' || (this.mirrorMode === 'first' && fpOn);
      if (want || this.mirror) {
        this.mirror ??= new RearMirror(this.container);
        this.mirror.visible = want && !!fv && focus?.state === 'racing';
        if (this.mirror.visible && fv) {
          if (!fpOn) fv.eye(this.fpEye, this.fpFwd, this.fpUp);
          this.mirror.aim(this.fpEye, this.fpFwd, this.fpUp);
        }
        this.mirror.render(this.renderer, this.scene);
      }
    }
  }
}
