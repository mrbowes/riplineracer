// Chase camera + "sense of speed" effects: speed-scaled FOV, lag, shake and
// streaking speed lines.

import * as THREE from 'three';

/** Chase-camera presets, selectable in the pause menu (or C on keyboard). */
export const CAMERA_PRESETS = {
  close: { label: 'CLOSE', dist: 5.6, height: 1.9, lookUp: 1.0 },
  chase: { label: 'CHASE', dist: 7.2, height: 2.9, lookUp: 1.0 },
  high:  { label: 'HIGH', dist: 8.5, height: 4.3, lookUp: 0.6 },
  far:   { label: 'FAR', dist: 11, height: 4.2, lookUp: 0.8 },
  sky:   { label: 'SKY', dist: 12, height: 8, lookUp: 0 },
  first: { label: 'FIRST PERSON', dist: 0, height: 0, lookUp: 0 },
} as const;
export type CameraPreset = keyof typeof CAMERA_PRESETS;
export const CAMERA_ORDER = Object.keys(CAMERA_PRESETS) as CameraPreset[];

export interface CamTarget {
  pos: THREE.Vector3;
  velDir: THREE.Vector3;
  up: THREE.Vector3;
  speed: number;
  topSpeed: number;
  boosting: boolean;
  alive: boolean;
  /** first person: the rider's eye, and the bike's (leaned) forward / up */
  eye?: THREE.Vector3;
  eyeFwd?: THREE.Vector3;
  eyeUp?: THREE.Vector3;
}

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  private pos = new THREE.Vector3(0, 10, 20);
  private look = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private dir = new THREE.Vector3(0, 0, -1);
  private shakeAmt = 0;
  private fovKick = 0;
  private lines: THREE.LineSegments;
  private linePos: Float32Array;
  private seeds: Float32Array;
  private N = 70;
  private snapped = false;
  preset: CameraPreset = 'chase';
  speedLines = true;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(70, aspect, 0.3, 6000);
    this.linePos = new Float32Array(this.N * 6);
    this.seeds = new Float32Array(this.N * 3);
    for (let i = 0; i < this.N; i++) this.respawnLine(i, -Math.random() * 90);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.linePos, 3));
    this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({
      color: 0x8fd8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    }));
    this.lines.frustumCulled = false;
    this.camera.add(this.lines);
  }

  private respawnLine(i: number, z: number) {
    const a = Math.random() * Math.PI * 2;
    const r = 3 + Math.random() * 10;
    this.seeds[i * 3] = Math.cos(a) * r;
    this.seeds[i * 3 + 1] = Math.sin(a) * r * 0.6;
    this.seeds[i * 3 + 2] = z;
  }

  shake(amount: number) { this.shakeAmt = Math.min(1.5, this.shakeAmt + amount); }
  kick(amount: number) { this.fovKick = Math.min(14, this.fovKick + amount); }
  snap() { this.snapped = false; }

  update(dt: number, t: CamTarget) {
    const sp = t.speed;
    const ratio = sp / Math.max(1, t.topSpeed);
    const fp = this.preset === 'first' && t.eye && t.eyeFwd && t.eyeUp;
    this.camera.near = fp ? 0.08 : 0.3;
    if (fp && t.alive) {
      // helmet cam: sits at the rider's eye, looks where the bike points, rolls with the lean
      this.dir.lerp(t.eyeFwd!, 1 - Math.exp(-25 * dt)).normalize();
      this.up.lerp(t.eyeUp!, 1 - Math.exp(-12 * dt)).normalize();
      this.pos.copy(t.eye!);
      this.snapped = false;
      this.look.copy(this.pos).addScaledVector(this.dir, 20);
    } else if (t.alive) {
      // direction follows velocity, smoothed so swings feel dramatic, not jittery
      if (sp > 2) this.dir.lerp(t.velDir, 1 - Math.exp(-6 * dt)).normalize();
      this.up.lerp(t.up, 1 - Math.exp(-5 * dt)).normalize();
      const P = CAMERA_PRESETS[this.preset];
      const dist = P.dist + ratio * 1.8;
      const height = P.height + ratio * 0.3;
      const desired = t.pos.clone().addScaledVector(this.dir, -dist).addScaledVector(this.up, height);
      if (!this.snapped) { this.pos.copy(desired); this.snapped = true; }
      this.pos.lerp(desired, 1 - Math.exp(-18 * dt));
      this.look.copy(t.pos).addScaledVector(this.dir, 14).addScaledVector(this.up, P.lookUp);
    } else {
      this.look.lerp(t.pos, 1 - Math.exp(-4 * dt));
    }

    this.camera.position.copy(this.pos);
    if (this.shakeAmt > 0) {
      const k = fp ? 0.25 : 1; // shake is gentler in first person (it's right in your face)
      this.camera.position.x += (Math.random() - 0.5) * this.shakeAmt * k;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeAmt * k;
      this.shakeAmt = Math.max(0, this.shakeAmt - dt * 3);
    }
    this.camera.up.copy(this.up);
    this.camera.lookAt(this.look);

    this.fovKick = Math.max(0, this.fovKick - dt * 20);
    const fov = (fp ? 68 : 58) + Math.min(1.7, ratio) * (fp ? 20 : 24) + (t.boosting ? 8 : 0) + this.fovKick;
    this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-5 * dt));
    this.camera.updateProjectionMatrix();

    // speed lines in camera space
    const mat = this.lines.material as THREE.LineBasicMaterial;
    mat.opacity = this.speedLines ? Math.max(0, Math.min(0.3, (ratio - 0.7) * 0.9)) + (t.boosting ? 0.12 : 0) : 0;
    const move = sp * 1.6 * dt;
    const len = 0.3 + sp * 0.035;
    for (let i = 0; i < this.N; i++) {
      this.seeds[i * 3 + 2] += move;
      if (this.seeds[i * 3 + 2] > -1) this.respawnLine(i, -90 + Math.random() * 10);
      const x = this.seeds[i * 3], y = this.seeds[i * 3 + 1], z = this.seeds[i * 3 + 2];
      this.linePos.set([x, y, z, x, y, z - len], i * 6);
    }
    this.lines.geometry.attributes.position.needsUpdate = true;
  }
}
