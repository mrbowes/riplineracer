// The derby's safe-zone wall: a glowing translucent cylinder that shrinks.

import * as THREE from 'three';
import type { ArenaWorld } from '../sim/arenaWorld';

export class ZoneView {
  private mesh: THREE.Mesh;
  private ring: THREE.Mesh;
  private mat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene) {
    const c = document.createElement('canvas'); c.width = 8; c.height = 128;
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, 'rgba(255,80,90,0)'); grad.addColorStop(0.7, 'rgba(255,80,90,0.35)'); grad.addColorStop(1, 'rgba(255,120,110,0.85)');
    g.fillStyle = grad; g.fillRect(0, 0, 8, 128);
    for (let y = 8; y < 128; y += 16) { g.fillStyle = 'rgba(255,200,190,0.25)'; g.fillRect(0, y, 8, 2); }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping; tex.repeat.set(40, 1);
    this.mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.mesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 96, 1, true), this.mat);
    this.mesh.renderOrder = 5;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.985, 1, 96), new THREE.MeshBasicMaterial({ color: 0xff6a6a, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    this.ring.rotation.x = -Math.PI / 2;
    scene.add(this.mesh, this.ring);
  }

  update(w: ArenaWorld, time: number) {
    const z = w.zone;
    const p = w.track.worldPoint(z.s, z.d, 0);
    const H = 34;
    this.mesh.scale.set(z.r, H, z.r);
    this.mesh.position.set(p.x, p.y + H / 2 - 0.5, p.z);
    this.ring.scale.set(z.r, z.r, 1);
    this.ring.position.set(p.x, p.y + 0.08, p.z);
    const pulse = w.zoneShrinking ? 0.75 + 0.25 * Math.sin(time * 8) : 0.6;
    this.mat.opacity = pulse;
    (this.mat.map as THREE.Texture).offset.y = (time * 0.3) % 1;
    const visible = w.phase !== 'countdown' || z.r < w.track.halfWidth * 1.4;
    this.mesh.visible = this.ring.visible = visible;
  }

  dispose() { this.mesh.removeFromParent(); this.ring.removeFromParent(); }
}
