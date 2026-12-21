// Small-detail effects around each bike: grit and tyre smoke where the wheels meet
// the road (more when you lean, slide or power-turn), skid marks, sparks from a
// scraping footpeg or a wall grind, rain spray, exhaust puffs, gear-change and
// off-throttle pops, the boost plume, and landing dust. All procedural.

import * as THREE from 'three';
import { World } from '../sim/world';
import { CONFIG } from '../sim/config';
import { P } from './palette';
import type { BikeView } from './entities';

// ------------------------------------------------------------------ soft particles

/** A puff texture: a lumpy, soft-edged blob (generated, so no files). */
function puffTexture() {
  const S = 64, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!;
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 14; i++) {
    const x = S / 2 + (rnd() - 0.5) * S * 0.35, y = S / 2 + (rnd() - 0.5) * S * 0.35, r = S * (0.18 + rnd() * 0.17);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function sparkTexture() {
  const S = 32, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(c);
}

interface Spawn {
  pos: THREE.Vector3; vel: THREE.Vector3;
  life: number; size0: number; size1: number; alpha: number;
  color: THREE.Color; drag?: number; gravity?: number;
}

/** Point sprites with per-particle size and alpha that change over their life. */
class SoftParticles {
  readonly points: THREE.Points;
  private pos: Float32Array; private col: Float32Array; private size: Float32Array; private alpha: Float32Array;
  private vel: Float32Array; private life: Float32Array; private maxLife: Float32Array;
  private s0: Float32Array; private s1: Float32Array; private a0: Float32Array; private drag: Float32Array; private grav: Float32Array;
  private next = 0;
  private live = 0;

  constructor(scene: THREE.Scene, private max: number, map: THREE.Texture, additive: boolean) {
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max); this.alpha = new Float32Array(max);
    this.vel = new Float32Array(max * 3); this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.s0 = new Float32Array(max); this.s1 = new Float32Array(max); this.a0 = new Float32Array(max);
    this.drag = new Float32Array(max); this.grav = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('psize', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('palpha', new THREE.BufferAttribute(this.alpha, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, scale: { value: 600 }, fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 2000 } },
      vertexShader: `
        attribute float psize; attribute float palpha; attribute vec3 color;
        varying float vA; varying vec3 vC; varying float vDepth;
        uniform float scale;
        void main() {
          vA = palpha; vC = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vDepth = -mv.z;
          gl_PointSize = psize * scale / max(0.5, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D map; uniform vec3 fogColor; uniform float fogNear; uniform float fogFar;
        varying float vA; varying vec3 vC; varying float vDepth;
        void main() {
          vec4 t = texture2D(map, gl_PointCoord);
          float a = t.a * vA;
          if (a < 0.003) discard;
          float f = smoothstep(fogNear, fogFar, vDepth);
          gl_FragColor = vec4(mix(vC * t.rgb, fogColor, ${additive ? '0.0' : 'f'}), a * ${additive ? '(1.0 - f)' : '1.0'});
        }`,
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    for (let i = 0; i < max; i++) this.pos[i * 3 + 1] = -99999;
    scene.add(this.points);
  }

  setView(heightPx: number, fov: number, fog: THREE.Fog | null) {
    const u = (this.points.material as THREE.ShaderMaterial).uniforms;
    u.scale.value = heightPx / (2 * Math.tan((fov * Math.PI) / 360));
    if (fog) { u.fogColor.value.copy(fog.color); u.fogNear.value = fog.near; u.fogFar.value = fog.far; }
  }

  spawn(o: Spawn) {
    const k = this.next; this.next = (this.next + 1) % this.max;
    this.pos[k * 3] = o.pos.x; this.pos[k * 3 + 1] = o.pos.y; this.pos[k * 3 + 2] = o.pos.z;
    this.vel[k * 3] = o.vel.x; this.vel[k * 3 + 1] = o.vel.y; this.vel[k * 3 + 2] = o.vel.z;
    this.col[k * 3] = o.color.r; this.col[k * 3 + 1] = o.color.g; this.col[k * 3 + 2] = o.color.b;
    this.life[k] = this.maxLife[k] = o.life;
    this.s0[k] = o.size0; this.s1[k] = o.size1; this.a0[k] = o.alpha;
    this.drag[k] = o.drag ?? 0; this.grav[k] = o.gravity ?? 0;
    this.size[k] = o.size0; this.alpha[k] = o.alpha;
    this.live = Math.max(this.live, 1);
  }

  update(dt: number) {
    if (!this.live) return;
    let any = 0;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      any++;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.alpha[i] = 0; this.pos[i * 3 + 1] = -99999; continue; }
      const d = Math.exp(-this.drag[i] * dt);
      const j = i * 3;
      this.vel[j] *= d; this.vel[j + 1] = this.vel[j + 1] * d + this.grav[i] * dt; this.vel[j + 2] *= d;
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
      const u = 1 - this.life[i] / this.maxLife[i];
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * u;
      // quick fade-in, long fade-out
      this.alpha[i] = this.a0[i] * Math.min(1, u * 8) * (1 - u) * (1 - u * 0.3);
    }
    this.live = any;
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = true; a.color.needsUpdate = true; a.psize.needsUpdate = true; a.palpha.needsUpdate = true;
  }

  dispose() { this.points.removeFromParent(); this.points.geometry.dispose(); }
}

// ------------------------------------------------------------------ skid marks

/** Dark rubber streaks on the road; a ring buffer of quads that fade over ~20 s. */
class SkidMarks {
  private readonly N = 1600;
  private pos: Float32Array; private birth: Float32Array; private str: Float32Array;
  private next = 0;
  readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;

  constructor(scene: THREE.Scene, color: number) {
    this.pos = new Float32Array(this.N * 4 * 3);
    this.birth = new Float32Array(this.N * 4).fill(-1e6);
    this.str = new Float32Array(this.N * 4);
    const idx = new Uint32Array(this.N * 6);
    for (let i = 0; i < this.N; i++) { const a = i * 4; idx.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], i * 6); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('birth', new THREE.BufferAttribute(this.birth, 1));
    g.setAttribute('strength', new THREE.BufferAttribute(this.str, 1));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { now: { value: 0 }, color: { value: new THREE.Color(color) }, fade: { value: 22 } },
      vertexShader: `attribute float birth; attribute float strength; varying float vA; uniform float now; uniform float fade;
        void main() { vA = strength * clamp(1.0 - (now - birth) / fade, 0.0, 1.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 color; varying float vA; void main() { if (vA < 0.01) discard; gl_FragColor = vec4(color, vA); }`,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
  }

  /** A segment from a to b (on the road), `w` wide across `side`. */
  add(a: THREE.Vector3, b: THREE.Vector3, side: THREE.Vector3, w: number, strength: number, now: number) {
    const k = this.next; this.next = (this.next + 1) % this.N;
    const hw = w / 2, o = k * 12;
    this.pos.set([
      a.x - side.x * hw, a.y - side.y * hw, a.z - side.z * hw,
      a.x + side.x * hw, a.y + side.y * hw, a.z + side.z * hw,
      b.x - side.x * hw, b.y - side.y * hw, b.z - side.z * hw,
      b.x + side.x * hw, b.y + side.y * hw, b.z + side.z * hw,
    ], o);
    this.birth.fill(now, k * 4, k * 4 + 4);
    this.str.fill(strength, k * 4, k * 4 + 4);
    const at = this.mesh.geometry.attributes;
    at.position.needsUpdate = true; at.birth.needsUpdate = true; at.strength.needsUpdate = true;
  }

  update(now: number) { this.mat.uniforms.now.value = now; }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); }
}

// ------------------------------------------------------------------ per-bike driver

const GEARS = [0, 0.15, 0.3, 0.46, 0.63, 0.81, 1.0];

interface BikeState {
  acc: Record<string, number>;
  prevSpeed: number;
  accel: number;
  gear: number;
  lastRear: THREE.Vector3 | null;
  lastFront: THREE.Vector3 | null;
  popCooldown: number;
}

const V = () => new THREE.Vector3();

export class BikeFx {
  private soft: SoftParticles;
  private glow: SoftParticles;
  private skids: SkidMarks;
  private state = new Map<number, BikeState>();
  private t = { fwd: V(), up: V(), right: V(), vel: V(), rear: V(), front: V(), ex: V(), p: V(), v: V(), c: new THREE.Color() };
  private dust: THREE.Color;
  private smoke: THREE.Color;
  private spark = new THREE.Color(1.0, 0.62, 0.22);
  private sparkHot = new THREE.Color(1.0, 0.92, 0.6);
  private flame = new THREE.Color(1.0, 0.45, 0.12);

  constructor(scene: THREE.Scene, private weather?: 'rain') {
    this.soft = new SoftParticles(scene, 1800, puffTexture(), false);
    this.glow = new SoftParticles(scene, 900, sparkTexture(), true);
    const coastal = P.id === 'coastal';
    this.skids = new SkidMarks(scene, coastal ? 0x4a4048 : 0x08060a);
    this.dust = new THREE.Color(coastal ? 0xcdbfb2 : 0x8a8494);
    this.smoke = new THREE.Color(coastal ? 0xf2eeea : 0xd8d6e0);
  }

  setView(heightPx: number, fov: number, fog: THREE.Fog | null) {
    this.soft.setView(heightPx, fov, fog);
    this.glow.setView(heightPx, fov, fog);
  }

  dispose() { this.soft.dispose(); this.glow.dispose(); this.skids.dispose(); }

  /** How many to emit this frame for a continuous rate (keeps fractional leftovers). */
  private emit(st: BikeState, key: string, rate: number, dt: number) {
    const a = (st.acc[key] ?? 0) + rate * dt;
    const n = Math.floor(a); st.acc[key] = a - n; return n;
  }

  /** A hard landing: dust ring, sparks if it's a big one, and the suspension squash. */
  land(view: BikeView, impact: number) {
    if (impact < 5) return;
    view.squash(impact);
    const { up, right, fwd, p, v } = this.t;
    view.basis(fwd, up, right);
    const n = Math.min(26, Math.round(impact * 1.2));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      v.copy(right).multiplyScalar(Math.cos(a)).addScaledVector(fwd, Math.sin(a)).multiplyScalar(3 + Math.random() * 3).addScaledVector(up, 0.6 + Math.random());
      this.soft.spawn({ pos: p.copy(view.worldPos).addScaledVector(up, 0.15), vel: v.clone(), life: 0.9 + Math.random() * 0.5, size0: 0.4, size1: 1.8, alpha: 0.4, color: this.dust, drag: 2.5, gravity: 0.4 });
    }
    if (impact > 13) {
      for (let i = 0; i < 16; i++) {
        v.set(Math.random() - 0.5, Math.random() * 0.6, Math.random() - 0.5).multiplyScalar(14).addScaledVector(up, 2);
        this.glow.spawn({ pos: view.worldPos.clone(), vel: v.clone(), life: 0.25 + Math.random() * 0.3, size0: 0.12, size1: 0.04, alpha: 1, color: this.sparkHot, gravity: -18 });
      }
    }
  }

  update(world: World, views: Map<number, BikeView>, cam: THREE.Vector3, dt: number, now: number) {
    this.skids.update(now);
    const T = this.t;
    const hw = world.track.halfWidth;
    for (const b of world.bikes) {
      const view = views.get(b.id);
      if (!view) continue;
      let st = this.state.get(b.id);
      if (!st) { st = { acc: {}, prevSpeed: 0, accel: 0, gear: 1, lastRear: null, lastFront: null, popCooldown: 0 }; this.state.set(b.id, st); }
      const speed = Math.hypot(b.vs, b.vd);
      const rawA = (speed - st.prevSpeed) / Math.max(dt, 1e-3);
      st.accel += (rawA - st.accel) * Math.min(1, dt * 6);
      st.prevSpeed = speed;
      st.popCooldown -= dt;
      view.setAccel(st.accel);
      if (b.state !== 'racing' || world.mode === 'fly') { st.lastRear = st.lastFront = null; continue; }
      // only bother with nearby bikes
      if (view.worldPos.distanceToSquared(cam) > 130 * 130) { st.lastRear = st.lastFront = null; continue; }

      view.basis(T.fwd, T.up, T.right);
      T.vel.copy(view.worldVelDir).multiplyScalar(speed);
      view.contact('rear', T.rear); view.contact('front', T.front);
      const slip = Math.abs(T.vel.dot(T.right));
      const lean = view.leanAngle;
      const top = b.stats.topSpeed;
      const frac = speed / Math.max(1, top);

      if (b.grounded) {
        // ---- tyres ----
        const pt = b.powerTurning && speed > 14;
        const sliding = Math.max(0, Math.min(1, (slip - 3) / 9 + (pt ? 0.55 : 0) + (st.accel < -22 ? 0.4 : 0)));
        const load = 0.25 + Math.abs(lean) * 1.6 + sliding;
        // fine grit kicked up behind the rear wheel
        for (let i = this.emit(st, 'grit', speed * 0.9 * load, dt); i > 0; i--) {
          T.v.copy(T.up).multiplyScalar(1 + Math.random() * 2.5).addScaledVector(T.fwd, -1 - Math.random() * 3).addScaledVector(T.right, (Math.random() - 0.5) * 3 + (T.vel.dot(T.right) > 0 ? -1 : 1) * slip * 0.15);
          this.soft.spawn({ pos: T.p.copy(T.rear).addScaledVector(T.right, (Math.random() - 0.5) * 0.3), vel: T.v.clone(), life: 0.35 + Math.random() * 0.3, size0: 0.14, size1: 0.45, alpha: 0.3 + sliding * 0.2, color: this.dust, drag: 3, gravity: -6 });
        }
        // tyre smoke when sliding / power-turning / braking hard
        if (sliding > 0.05) {
          for (let i = this.emit(st, 'smoke', 55 * sliding, dt); i > 0; i--) {
            T.v.copy(T.up).multiplyScalar(0.8 + Math.random() * 1.2).addScaledVector(T.right, (Math.random() - 0.5) * 2).addScaledVector(T.vel, 0.12);
            this.soft.spawn({ pos: T.p.copy(T.rear).addScaledVector(T.up, 0.25), vel: T.v.clone(), life: 1.2 + Math.random() * 0.8, size0: 0.5, size1: 3.2, alpha: 0.32 * sliding + 0.08, color: this.smoke, drag: 1.6, gravity: 0.7 });
          }
          if (st.lastRear) this.skids.add(st.lastRear, T.rear, T.right, 0.32, 0.55 * sliding + 0.15, now);
          if (st.accel < -22 && st.lastFront) this.skids.add(st.lastFront, T.front, T.right, 0.26, 0.4, now);
        }
        st.lastRear ??= V(); st.lastFront ??= V();
        st.lastRear.copy(T.rear).addScaledVector(T.up, 0.03);
        st.lastFront.copy(T.front).addScaledVector(T.up, 0.03);

        // footpeg / fairing scraping the road when leant right over
        const scrape = Math.abs(lean) - 0.42;
        if (scrape > 0 && speed > 28) {
          const side = lean < 0 ? 1 : -1; // leaning right (negative z rotation) scrapes the right side
          for (let i = this.emit(st, 'peg', 180 * scrape, dt); i > 0; i--) this.sparkAt(T.p.copy(T.rear).addScaledVector(T.fwd, 0.6).addScaledVector(T.right, side * 0.45), T, speed, 0.6);
        }
        // grinding along a wall
        const lim = hw - CONFIG.physics.bikeRadius - 0.2;
        if (Math.abs(b.d) >= lim && speed > 8 && world.wallStanding(b.d, b.s)) {
          const side = Math.sign(b.d);
          for (let i = this.emit(st, 'wall', 70 * Math.min(1, speed / 30), dt); i > 0; i--) {
            this.sparkAt(T.p.copy(view.worldPos).addScaledVector(T.right, side * 0.9).addScaledVector(T.up, 0.5 + Math.random() * 0.5).addScaledVector(T.fwd, (Math.random() - 0.5) * 1.2), T, speed, 1);
          }
        }
        // rain: spray off the back wheel
        if (this.weather === 'rain' && speed > 8) {
          for (let i = this.emit(st, 'spray', speed * 1.6, dt); i > 0; i--) {
            T.v.copy(T.up).multiplyScalar(2 + Math.random() * 3).addScaledVector(T.fwd, -2 - Math.random() * 4).addScaledVector(T.right, (Math.random() - 0.5) * 3).addScaledVector(T.vel, 0.55);
            this.soft.spawn({ pos: T.p.copy(T.rear).addScaledVector(T.up, 0.3), vel: T.v.clone(), life: 0.45 + Math.random() * 0.3, size0: 0.3, size1: 1.5, alpha: 0.22, color: T.c.setRGB(0.85, 0.9, 0.96), drag: 2, gravity: -5 });
          }
        }
      } else {
        st.lastRear = st.lastFront = null;
      }

      // ---- exhaust ----
      view.exhaust(T.ex);
      const boosting = b.boostTimer > 0 || b.boosting;
      if (boosting) {
        for (let i = this.emit(st, 'plume', 110, dt); i > 0; i--) {
          T.v.copy(T.fwd).multiplyScalar(-8 - Math.random() * 6).addScaledVector(T.vel, 0.85).add(T.p.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(1.5));
          const hot = Math.random() < 0.5;
          this.glow.spawn({ pos: T.ex.clone(), vel: T.v.clone(), life: 0.16 + Math.random() * 0.14, size0: hot ? 0.55 : 0.4, size1: 0.08, alpha: 0.9, color: hot ? this.flame : T.c.set(view.color).multiplyScalar(1.4), drag: 2 });
        }
        for (let i = this.emit(st, 'bsmoke', 26, dt); i > 0; i--) {
          T.v.copy(T.fwd).multiplyScalar(-3).addScaledVector(T.vel, 0.7).addScaledVector(T.up, 0.6);
          this.soft.spawn({ pos: T.ex.clone().addScaledVector(T.fwd, -0.8), vel: T.v.clone(), life: 0.9, size0: 0.4, size1: 2.2, alpha: 0.18, color: this.smoke, drag: 1.8, gravity: 0.5 });
        }
      } else if (speed < 12) {
        // idling: lazy little puffs
        for (let i = this.emit(st, 'idle', 5, dt); i > 0; i--) {
          T.v.copy(T.fwd).multiplyScalar(-1.2).addScaledVector(T.up, 0.5).addScaledVector(T.vel, 0.9);
          this.soft.spawn({ pos: T.ex.clone(), vel: T.v.clone(), life: 1.1, size0: 0.15, size1: 0.9, alpha: 0.16, color: this.smoke, drag: 1.5, gravity: 0.5 });
        }
      }
      // gear changes and lifting off at speed: a pop of flame out of the pipe
      const tg = GEARS.length - 1;
      let gear = st.gear;
      while (gear < tg && frac > GEARS[gear] + 0.01) gear++;
      while (gear > 1 && frac < GEARS[gear - 1] - 0.03) gear--;
      const upshift = gear > st.gear;
      st.gear = gear;
      const liftOff = b.grounded && st.accel < -9 && speed > 30 && !boosting && Math.random() < dt * 2.2;
      if ((upshift && speed > 12) || (liftOff && st.popCooldown <= 0)) {
        st.popCooldown = 0.35;
        this.pop(T.ex, T, view.color, upshift ? 0.7 : 1);
      }
    }
    // forget bikes that left
    if (this.state.size > world.bikes.length + 8) for (const id of [...this.state.keys()]) if (!world.bike(id)) this.state.delete(id);
    this.soft.update(dt);
    this.glow.update(dt);
  }

  private sparkAt(at: THREE.Vector3, T: BikeFx['t'], speed: number, k: number) {
    T.v.copy(T.vel).multiplyScalar(0.55 + Math.random() * 0.3)
      .addScaledVector(T.up, 1.5 + Math.random() * 4 * k)
      .addScaledVector(T.right, (Math.random() - 0.5) * 5)
      .addScaledVector(T.fwd, (Math.random() - 0.5) * 3);
    this.glow.spawn({ pos: at.clone(), vel: T.v.clone(), life: 0.18 + Math.random() * 0.25, size0: 0.14, size1: 0.05, alpha: 1, color: Math.random() < 0.4 ? this.sparkHot : this.spark, gravity: -22 });
    void speed;
  }

  private pop(at: THREE.Vector3, T: BikeFx['t'], color: number, k: number) {
    for (let i = 0; i < 7 * k + 3; i++) {
      T.v.copy(T.fwd).multiplyScalar(-4 - Math.random() * 4).addScaledVector(T.vel, 0.9).add(new THREE.Vector3((Math.random() - 0.5) * 2, Math.random(), (Math.random() - 0.5) * 2));
      this.glow.spawn({ pos: at.clone(), vel: T.v.clone(), life: 0.08 + Math.random() * 0.1, size0: 0.5 * k + 0.2, size1: 0.1, alpha: 1, color: i % 3 ? this.flame : T.c.set(color).multiplyScalar(1.5), drag: 4 });
    }
    T.v.copy(T.fwd).multiplyScalar(-2).addScaledVector(T.vel, 0.8).addScaledVector(T.up, 0.5);
    this.soft.spawn({ pos: at.clone(), vel: T.v.clone(), life: 0.7, size0: 0.3, size1: 1.4, alpha: 0.2, color: this.smoke, drag: 2, gravity: 0.4 });
  }
}
