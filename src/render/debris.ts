// Broken chunks of barrier/pillar lying on the road. One instanced mesh, refreshed every frame.

import * as THREE from 'three';
import { World } from '../sim/world';
import { CONFIG } from '../sim/config';
import { toon } from './materials';
import { P } from './palette';

export class DebrisView {
  private mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private basis = new THREE.Matrix4();
  private rot = new THREE.Matrix4();
  private scl = new THREE.Matrix4();
  private x = new THREE.Vector3(); private y = new THREE.Vector3(); private z = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    const geo = new THREE.DodecahedronGeometry(1, 0);
    geo.scale(1, 0.55, 0.8);
    this.mesh = new THREE.InstancedMesh(geo, toon({ color: P.id === 'coastal' ? 0x9a948c : 0x5a5f6c }), CONFIG.destruction.debrisMax);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  update(world: World) {
    const tr = world.track;
    let n = 0;
    for (const p of world.debris) {
      const g = tr.groundAt(p.s);
      if (g === null) continue;
      const f = tr.frame(p.s);
      const w = tr.worldPoint(p.s, p.d, g + p.r * 0.45);
      this.x.set(f.tan.x, f.tan.y, f.tan.z);
      this.y.set(f.up.x, f.up.y, f.up.z);
      this.z.set(f.right.x, f.right.y, f.right.z);
      this.basis.makeBasis(this.x, this.y, this.z).setPosition(w.x, w.y, w.z);
      this.rot.makeRotationY(p.spin + p.s * 0.3);
      this.scl.makeScale(p.r, p.r, p.r);
      this.m.copy(this.basis).multiply(this.rot).multiply(this.scl);
      this.mesh.setMatrixAt(n++, this.m);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() { this.mesh.removeFromParent(); }
}
