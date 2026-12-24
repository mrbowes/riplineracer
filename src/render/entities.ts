// Visuals for bikes, riplines, loot and particles.

import * as THREE from 'three';
import { Track } from '../sim/track';
import { World } from '../sim/world';
import { Bike, Loot } from '../sim/types';
import { Assets, tintBike } from './assets';
import { makeLabel, makeCockpit } from './placeholders';
import { addOutlines, toon } from './materials';
import { P, hexNum } from './palette';

export interface Pose { s: number; d: number; h: number; heading: number; pitch?: number }

const _m = new THREE.Matrix4();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** World transform for a track-space pose. Returns forward/up/right in world space. */
export function poseToWorld(track: Track, p: Pose, out: THREE.Object3D) {
  const f = track.frame(p.s);
  const c = Math.cos(p.heading), sn = Math.sin(p.heading);
  const fwd = new THREE.Vector3(f.tan.x * c + f.right.x * sn, f.tan.y * c + f.right.y * sn, f.tan.z * c + f.right.z * sn);
  const up = new THREE.Vector3(f.up.x, f.up.y, f.up.z);
  const right = new THREE.Vector3().crossVectors(fwd, up).normalize();
  const w = track.worldPoint(p.s, p.d, p.h);
  out.position.set(w.x, w.y, w.z);
  _m.makeBasis(_x.copy(right), _y.copy(up), _z.copy(fwd).negate());
  out.quaternion.setFromRotationMatrix(_m);
  return { fwd, up, right };
}

export class BikeView {
  readonly root = new THREE.Group();
  private lean = new THREE.Group();
  private model: THREE.Object3D;
  private wheels: THREE.Object3D[] = [];
  private flame: THREE.Mesh;
  private tag: THREE.Sprite | null = null;
  private tagText = '';
  private shadow: THREE.Mesh;
  private rope: THREE.Mesh;
  private ropeGlow: THREE.Mesh;
  private fall: { start: THREE.Vector3; vel: THREE.Vector3; t: number; spin: THREE.Vector3 } | null = null;
  readonly color: number;
  readonly worldPos = new THREE.Vector3();
  readonly worldFwd = new THREE.Vector3(0, 0, -1);
  readonly worldUp = new THREE.Vector3(0, 1, 0);
  readonly worldVelDir = new THREE.Vector3(0, 0, -1);
  private tmpV = new THREE.Vector3();

  private flying: boolean;
  private taillight: THREE.Object3D | null = null;
  private trail: LightTrail;

  /** direction toward the sun (blob shadows lean away from it when real shadows are off) */
  sunDir = { x: 0, y: 1, z: 0 };
  private realShadows: boolean;
  // body language
  private accel = 0;
  private squashV = 0;
  private squashX = 0;
  private suspension = new THREE.Group();

  private fpHidden: THREE.Object3D[] | null = null;
  private fp = false;
  /** First person: hide the rider, the canopy glass and the name tag so they don't block the view. */
  setFirstPerson(on: boolean) {
    if (on === this.fp) return;
    this.fp = on;
    if (!this.fpHidden) {
      this.fpHidden = [];
      const rider = this.model.getObjectByName('rider_mount');
      if (rider) this.fpHidden.push(rider);
      const cowl = this.model.getObjectByName('cowl');
      if (cowl) this.fpHidden.push(cowl);
      this.model.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && !m.userData.noOutline && (m.material as THREE.Material).name === 'glass') this.fpHidden!.push(m);
      });
    }
    for (const o of this.fpHidden) o.visible = !on;
    if (this.tag) this.tag.visible = !on;
    if (on && !this.cockpit) {
      // sleeves/skin come from the rider so outfit cosmetics carry over
      let sleeve: THREE.Material = toon({ color: 0xf2f2f2 }), skin: THREE.Material = toon({ color: 0xc99a7a });
      this.model.traverse((o) => {
        const m = o as THREE.Mesh; const mt = m.isMesh ? (m.material as THREE.Material) : null;
        if (mt?.name === 'jacket') sleeve = mt; if (mt?.name === 'skin') skin = mt;
      });
      this.cockpit = makeCockpit(sleeve, skin);
      addOutlines(this.cockpit, 0.006);
      this.model.add(this.cockpit);
    }
    if (this.cockpit) this.cockpit.visible = on;
  }
  private cockpit: THREE.Group | null = null;
  /** first-person extras: bars turn with the steering, the dash shows speed and boost */
  private updateCockpit(b: Bike, speed: number) {
    if (!this.cockpit || !this.fp) return;
    const bars = this.cockpit.getObjectByName('bars');
    if (bars) bars.rotation.y += (-b.steerVisual * 0.22 - bars.rotation.y) * 0.3;
    const sb = this.cockpit.getObjectByName('speedBar'), bb = this.cockpit.getObjectByName('boostBar');
    if (sb) sb.scale.x = Math.max(0.02, Math.min(1, speed / Math.max(1, b.stats.topSpeed * 1.3)));
    if (bb) bb.scale.x = Math.max(0.02, b.boostTank);
  }
  /** rider's eye (world), and the bike's forward / up including lean (roll scaled for comfort) */
  eye(pos: THREE.Vector3, fwd: THREE.Vector3, up: THREE.Vector3, roll = 0.6) {
    pos.set(0, 1.52, -0.22);
    this.model.localToWorld(pos);
    const q = this.model.getWorldQuaternion(new THREE.Quaternion());
    fwd.set(0, 0, -1).applyQuaternion(q);
    up.set(0, 1, 0).applyQuaternion(q).lerp(this.worldUp, 1 - roll).normalize();
  }

  /** current lean (radians, + = leaning left) */
  get leanAngle() { return this.lean.rotation.z; }
  setAccel(a: number) { this.accel = a; }
  /** landing: compress the suspension (spring-damped back out in update) */
  squash(impact: number) { this.squashV -= Math.min(4, impact * 0.18); }
  /** world-space forward / up / right of the bike (not leaned) */
  basis(fwd: THREE.Vector3, up: THREE.Vector3, right: THREE.Vector3) {
    fwd.copy(this.worldFwd); up.copy(this.worldUp); right.crossVectors(fwd, up).normalize();
  }
  /** where a wheel touches the road, in world space */
  contact(which: 'front' | 'rear', out: THREE.Vector3) {
    out.set(0, 0.02, which === 'front' ? -1.25 : 1.0);
    return this.root.localToWorld(out);
  }
  /** the exhaust outlet, in world space (follows the lean) */
  exhaust(out: THREE.Vector3) {
    out.set(0, 0.45, 1.55);
    return this.model.localToWorld(out);
  }

  constructor(private scene: THREE.Scene, assets: Assets, bike: Bike, isLocal: boolean, flying = false, realShadows = false) {
    this.realShadows = realShadows;
    this.color = bike.color;
    this.flying = flying;
    const bikeId = flying ? (isLocal ? 'ship.starter' : 'ship.cruiser') : (isLocal ? 'bike.starter' : 'bike.cruiser');
    this.model = assets.model(bikeId);
    tintBike(this.model, isLocal ? { glow: bike.color } : { paint: bike.color, glow: bike.color });
    const rider = assets.model('rider.base');
    const mount = this.model.getObjectByName('rider_mount');
    if (mount) mount.add(rider); else { rider.position.set(0, 0.9, 0.15); this.model.add(rider); }
    this.model.traverse((o) => { if (o.name === 'wheel_front' || o.name === 'wheel_rear') this.wheels.push(o); });

    const flameMat = new THREE.MeshBasicMaterial({ color: bike.color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    this.flame = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1, 6), flameMat);
    this.flame.rotation.x = Math.PI / 2;
    this.flame.position.set(0, 0.45, 1.6);
    this.model.add(this.flame);

    if (realShadows) this.model.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
    addOutlines(this.model, 0.03);
    this.taillight = this.model.getObjectByName('taillight') ?? null;
    this.trail = new LightTrail(scene, bike.color);
    this.suspension.add(this.model);
    this.lean.add(this.suspension);
    this.root.add(this.lean);

    if (!isLocal) {
      this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true }));
      this.tag.scale.set(4, 0.75, 1);
      this.tag.position.set(0, 3, 0);
      this.root.add(this.tag);
    }

    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(1.3, 12), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false }));
    scene.add(this.shadow);

    const ropeGeo = new THREE.CylinderGeometry(0.06, 0.06, 1, 5, 1, true).translate(0, 0.5, 0);
    this.rope = new THREE.Mesh(ropeGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(bike.color).multiplyScalar(2.5) }));
    const glowGeo = new THREE.CylinderGeometry(0.22, 0.22, 1, 5, 1, true).translate(0, 0.5, 0);
    this.ropeGlow = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ color: bike.color, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.rope.visible = this.ropeGlow.visible = false;
    scene.add(this.rope, this.ropeGlow);
    scene.add(this.root);
  }

  dispose() {
    this.trail.dispose();
    this.scene.remove(this.root, this.shadow, this.rope, this.ropeGlow);
  }

  update(world: World, b: Bike, pose: Pose, dt: number, time: number, anchorWorld: (b: Bike) => THREE.Vector3 | null) {
    const track = world.track;
    const speed = Math.hypot(b.vs, b.vd);

    if (b.state === 'falling') {
      if (!this.fall) {
        this.fall = {
          start: this.root.position.clone(),
          vel: this.worldFwd.clone().multiplyScalar(speed * 0.8),
          t: 0,
          spin: new THREE.Vector3(Math.random() * 4 - 2, Math.random() * 4 - 2, Math.random() * 6 - 3),
        };
      }
      const f = this.fall;
      f.t += dt;
      this.root.position.copy(f.start).addScaledVector(f.vel, f.t).addScaledVector(UP, -15 * f.t * f.t);
      this.root.rotation.x += f.spin.x * dt; this.root.rotation.y += f.spin.y * dt; this.root.rotation.z += f.spin.z * dt;
      this.root.visible = true;
      this.shadow.visible = false;
      this.rope.visible = this.ropeGlow.visible = false;
      this.worldPos.copy(this.root.position);
      this.trail.reset();
      return;
    }
    this.fall = null;
    if (b.state === 'dead') {
      this.trail.reset();
      this.root.visible = false; this.shadow.visible = false;
      this.rope.visible = this.ropeGlow.visible = false;
      return;
    }

    this.root.visible = true;
    const basis = poseToWorld(track, pose, this.root);
    this.worldPos.copy(this.root.position);
    this.worldFwd.copy(basis.fwd);
    this.worldUp.copy(basis.up);
    const fr = track.frame(pose.s);
    const vz = this.flying ? b.vh : 0;
    this.worldVelDir.set(
      fr.tan.x * b.vs + fr.right.x * b.vd + fr.up.x * vz,
      fr.tan.y * b.vs + fr.right.y * b.vd + fr.up.y * vz,
      fr.tan.z * b.vs + fr.right.z * b.vd + fr.up.z * vz,
    );
    if (this.worldVelDir.lengthSq() < 1e-6) this.worldVelDir.copy(basis.fwd);
    this.worldVelDir.normalize();

    // lean into turns: more the faster you go, plus whatever the bend itself asks for
    const fast = Math.min(1, speed / 50);
    const bendLean = this.flying ? 0 : Math.atan((b.vs * b.vs * track.curvatureAt(pose.s)) / 28);
    let leanAmt = -b.steerVisual * (0.22 + 0.4 * fast) - bendLean * 0.8;
    if (b.powerTurning && speed > 12) leanAmt *= 1.25;
    if (b.rip.phase === 'attached') leanAmt = -b.rip.side * 0.6;
    leanAmt = Math.max(-0.75, Math.min(0.75, leanAmt));
    this.lean.rotation.z += (leanAmt - this.lean.rotation.z) * Math.min(1, dt * 8);
    // nose dips under braking, lifts a touch under hard acceleration; pitches with vertical speed in the air
    const pitchAccel = Math.max(-0.07, Math.min(0.05, this.accel * 0.0025));
    const targetPitch = this.flying ? (pose.pitch ?? b.pitch) : b.grounded ? pitchAccel : Math.max(-0.4, Math.min(0.4, b.vh * 0.02));
    this.lean.rotation.x += (targetPitch - this.lean.rotation.x) * Math.min(1, dt * (b.grounded ? 6 : 10));
    this.lean.position.y = Math.abs(Math.sin(this.lean.rotation.z)) * -0.1;
    // suspension: spring-damper after landings, a little chatter at speed
    this.squashV += (-this.squashX * 90 - this.squashV * 11) * dt;
    this.squashX += this.squashV * dt;
    const chatter = b.grounded && speed > 20 ? Math.sin(time * 37 + this.color) * 0.006 * fast : 0;
    this.suspension.position.y = Math.max(-0.25, this.squashX * 0.12) + chatter;
    this.updateCockpit(b, speed);

    for (const w of this.wheels) w.rotation.x -= (speed / 0.45) * dt;
    const boosting = b.boostTimer > 0 || b.boosting;
    const fl = boosting ? 1.7 + Math.random() * 0.6 : 0.4 + Math.random() * 0.3 + speed / 160;
    this.flame.scale.set(boosting ? 1.25 : 1, fl, boosting ? 1.25 : 1);
    this.flame.position.z = 1.3 + fl / 2;

    this.model.visible = b.invulnTimer > 0 ? Math.floor(time * 16) % 2 === 0 : true;

    // taillight light trail
    if (this.taillight) {
      this.root.updateMatrixWorld(true);
      this.taillight.getWorldPosition(this.tmpV);
      this.trail.push(this.tmpV, basis.up, speed);
    }

    // shadow on the surface
    const ground = this.flying || this.realShadows ? null : track.groundAt(pose.s);
    this.shadow.visible = ground !== null;
    if (ground !== null) {
      const sp = track.worldPoint(pose.s, pose.d, ground + 0.06);
      // lean the blob away from a low sun
      const lean = Math.min(1.8, Math.max(0, 0.9 / Math.max(0.25, this.sunDir.y) - 0.9));
      sp.x -= this.sunDir.x * lean; sp.z -= this.sunDir.z * lean;
      this.shadow.position.set(sp.x, sp.y, sp.z);
      this.shadow.lookAt(sp.x + fr.up.x, sp.y + fr.up.y, sp.z + fr.up.z);
      const hAbove = Math.max(0, pose.h - ground);
      const sc = 1 / (1 + hAbove * 0.15);
      this.shadow.scale.setScalar(sc);
      (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.5 * sc;
    }

    // name tag
    if (this.tag) {
      const bounty = world.bounty(b);
      const text = bounty > 0 ? `${b.name}  $${bounty}` : b.name;
      if (text !== this.tagText) {
        this.tagText = text;
        const mat = this.tag.material as THREE.SpriteMaterial;
        mat.map?.dispose();
        mat.map = makeLabel(text, P.id === 'coastal' ? '#4f6f82' : '#' + new THREE.Color(b.color).getHexString(), P.id === 'coastal' ? 'rgba(251,243,230,0.8)' : 'rgba(10,4,20,0.55)');
        mat.needsUpdate = true;
      }
    }

    // ripline
    const r = b.rip;
    const anchor = (r.phase === 'flying' || r.phase === 'attached') ? anchorWorld(b) : null;
    if (anchor) {
      const start = this.root.position.clone().addScaledVector(basis.up, 1.0).addScaledVector(basis.right, r.side * 0.35);
      let end = anchor;
      if (r.phase === 'flying') end = start.clone().lerp(anchor, Math.min(1, r.flightTime / Math.max(1e-3, r.flightDuration)));
      const dir = end.clone().sub(start);
      const len = dir.length();
      dir.normalize();
      for (const m of [this.rope, this.ropeGlow]) {
        m.visible = true;
        m.position.copy(start);
        m.quaternion.setFromUnitVectors(UP, dir);
        m.scale.set(1, len, 1);
      }
      // tethering a rider: the line heats up from your color to red to white-hot
      const heat = r.anchor?.kind === 'bike' && r.phase === 'attached' ? Math.min(1, r.tetherTime / 4) : 0;
      const pulse = r.phase === 'attached' ? 0.25 + Math.sin(time * (30 + heat * 40)) * (0.08 + heat * 0.15) + heat * 0.4 : 0.15;
      (this.ropeGlow.material as THREE.MeshBasicMaterial).opacity = Math.min(0.95, pulse);
      const base = new THREE.Color(this.color);
      const hot = heat < 0.6 ? base.lerp(new THREE.Color(0xff3020), heat / 0.6) : new THREE.Color(0xff3020).lerp(new THREE.Color(0xfff0d0), (heat - 0.6) / 0.4);
      (this.ropeGlow.material as THREE.MeshBasicMaterial).color.copy(hot);
      (this.rope.material as THREE.MeshBasicMaterial).color.copy(hot).multiplyScalar(2.5);
      const thick = 1 + heat * 1.8 + (heat > 0 ? Math.sin(time * 50) * 0.2 * heat : 0);
      this.rope.scale.x = this.rope.scale.z = thick;
      this.ropeGlow.scale.x = this.ropeGlow.scale.z = thick;
    } else {
      this.rope.visible = this.ropeGlow.visible = false;
    }
  }
}

export class LootView {
  readonly group = new THREE.Group();
  private crystal: THREE.Mesh;
  private icon: THREE.Sprite;
  constructor(scene: THREE.Scene, assets: Assets, private loot: Loot) {
    this.crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.9), new THREE.MeshStandardMaterial({ emissiveIntensity: 2.2, transparent: true, opacity: 0.85 }));
    this.icon = new THREE.Sprite(new THREE.SpriteMaterial({ depthWrite: false }));
    this.icon.scale.set(1.2, 1.2, 1);
    this.group.add(this.crystal, this.icon);
    this.setKind(assets);
    scene.add(this.group);
  }
  private kind = '';
  private assets!: Assets;
  setKind(assets: Assets) {
    this.assets = assets;
    this.kind = this.loot.kind;
    const col = hexNum(this.loot.kind === 'health' ? P.loot.health : P.loot.speed);
    const m = this.crystal.material as THREE.MeshStandardMaterial;
    m.color.setHex(col); m.emissive.setHex(col);
    (this.icon.material as THREE.SpriteMaterial).map = assets.texture(this.loot.kind === 'health' ? 'sprite.loot.health' : 'sprite.loot.speed');
    (this.icon.material as THREE.SpriteMaterial).needsUpdate = true;
  }
  update(track: Track, time: number) {
    if (this.kind !== this.loot.kind) this.setKind(this.assets);
    this.group.visible = this.loot.active;
    if (!this.loot.active) return;
    const base = track.tunnel ? this.loot.h : 1.4;
    const p = track.worldPoint(this.loot.s, this.loot.d, base + Math.sin(time * 3 + this.loot.id) * 0.25);
    this.group.position.set(p.x, p.y, p.z);
    this.crystal.rotation.y = time * 2.5;
    this.crystal.rotation.x = time * 1.3;
  }
}

/** Cheap additive particles for sparks and wrecks. */
export class Particles {
  private max = 900;
  private pos = new Float32Array(this.max * 3);
  private col = new Float32Array(this.max * 3);
  private vel = new Float32Array(this.max * 3);
  private life = new Float32Array(this.max);
  private next = 0;
  readonly points: THREE.Points;
  constructor(scene: THREE.Scene) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    // round, soft-edged dots instead of squares
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const cg = c.getContext('2d')!;
    const gr = cg.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    cg.fillStyle = gr; cg.fillRect(0, 0, 32, 32);
    this.points = new THREE.Points(g, new THREE.PointsMaterial({
      size: 0.5, vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, map: new THREE.CanvasTexture(c),
    }));
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  burst(at: THREE.Vector3, color: number, count: number, speed: number, baseVel?: THREE.Vector3) {
    const c = new THREE.Color(color).multiplyScalar(2);
    for (let i = 0; i < count; i++) {
      const k = this.next; this.next = (this.next + 1) % this.max;
      this.pos.set([at.x, at.y, at.z], k * 3);
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.3 + Math.random()));
      if (baseVel) v.add(baseVel);
      this.vel.set([v.x, v.y, v.z], k * 3);
      this.col.set([c.r, c.g, c.b], k * 3);
      this.life[k] = 0.4 + Math.random() * 0.6;
    }
  }
  update(dt: number) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      this.vel[i * 3 + 1] -= 20 * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const fade = Math.max(0, Math.min(1, this.life[i] * 2));
      this.col[i * 3] *= 0.97 + 0.03 * fade; this.col[i * 3 + 1] *= 0.95; this.col[i * 3 + 2] *= 0.95;
      if (this.life[i] <= 0) { this.pos[i * 3 + 1] = -9999; }
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}

/**
 * Taillight streak: a ribbon through the last ~0.5s of taillight positions,
 * fading out along its length. Grows with speed, vanishes when slow.
 */
export class LightTrail {
  private N = 40;
  private pts: THREE.Vector3[] = [];
  private ups: THREE.Vector3[] = [];
  private mesh: THREE.Mesh;
  private pos: Float32Array;
  private col: Float32Array;
  private color: THREE.Color;

  constructor(private scene: THREE.Scene, bikeColor: number) {
    // mostly taillight red, with a hint of the rider's color
    this.color = new THREE.Color(0xff2a24).lerp(new THREE.Color(bikeColor), 0.25).multiplyScalar(1.6);
    this.pos = new Float32Array(this.N * 2 * 3);
    this.col = new Float32Array(this.N * 2 * 3);
    const idx: number[] = [];
    for (let i = 0; i < this.N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
    }));
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  reset() { this.pts.length = 0; this.ups.length = 0; this.mesh.visible = false; }
  dispose() { this.scene.remove(this.mesh); }

  push(p: THREE.Vector3, up: THREE.Vector3, speed: number) {
    this.pts.unshift(p.clone()); this.ups.unshift(up.clone());
    if (this.pts.length > this.N) { this.pts.pop(); this.ups.pop(); }
    const strength = Math.max(0, Math.min(1, (speed - 18) / 40));
    this.mesh.visible = strength > 0 && this.pts.length > 2;
    if (!this.mesh.visible) return;
    const n = this.pts.length;
    for (let i = 0; i < this.N; i++) {
      const k = Math.min(i, n - 1);
      const q = this.pts[k], u = this.ups[k];
      const t = i / (this.N - 1);
      const w = 0.09 * (1 - t * 0.6);
      this.pos.set([q.x + u.x * w, q.y + u.y * w, q.z + u.z * w, q.x - u.x * w, q.y - u.y * w, q.z - u.z * w], i * 6);
      const f = (1 - t) * (1 - t) * strength * (i < n ? 1 : 0);
      this.col.set([this.color.r * f, this.color.g * f, this.color.b * f, this.color.r * f, this.color.g * f, this.color.b * f], i * 6);
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.color.needsUpdate = true;
  }
}
