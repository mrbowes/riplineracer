// Rear-view mirror: the scene seen from the rider's eye looking back, rendered
// small into a texture and drawn (flipped like a real mirror) at the top of the screen.

import * as THREE from 'three';

export type MirrorMode = 'first' | 'always' | 'off';

export class RearMirror {
  readonly camera = new THREE.PerspectiveCamera(42, 3.4, 0.3, 1200);
  private rt: THREE.WebGLRenderTarget;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private frame: HTMLElement;
  private tick = 0;
  visible = false;

  constructor(private container: HTMLElement) {
    this.rt = new THREE.WebGLRenderTarget(640, 188, { type: THREE.HalfFloatType, samples: 2 });
    const tex = this.rt.texture;
    tex.wrapS = THREE.RepeatWrapping; tex.repeat.x = -1; tex.offset.x = 1; // mirror image
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: tex, depthTest: false, depthWrite: false }));
    this.quadScene.add(quad);
    this.frame = document.createElement('div');
    this.frame.id = 'mirror-frame';
    this.frame.className = 'hidden';
    container.appendChild(this.frame);
  }

  /** Screen rectangle in CSS pixels (top-centre, under the race clock). */
  private rect() {
    const W = this.container.clientWidth || window.innerWidth;
    const H = this.container.clientHeight || window.innerHeight;
    const w = Math.round(Math.min(W * 0.34, 440, H * 0.9));
    const h = Math.round(w / 3.4);
    const top = document.body.classList.contains('touch') ? 40 : 58;
    return { x: Math.round((W - w) / 2), y: top, w, h, H };
  }

  /** Place the mirror camera: at `eye`, looking opposite `fwd`. */
  aim(eye: THREE.Vector3, fwd: THREE.Vector3, up: THREE.Vector3) {
    this.camera.position.copy(eye);
    this.camera.up.copy(up);
    this.camera.lookAt(eye.x - fwd.x * 10 + up.x * 0.6, eye.y - fwd.y * 10 + up.y * 0.6, eye.z - fwd.z * 10 + up.z * 0.6);
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    this.frame.classList.toggle('hidden', !this.visible);
    if (!this.visible) return;
    const r = this.rect();
    Object.assign(this.frame.style, { left: `${r.x - 3}px`, top: `${r.y - 3}px`, width: `${r.w}px`, height: `${r.h}px` });
    // refresh the reflection every other frame (it's small; halves the cost)
    if ((this.tick++ & 1) === 0) {
      renderer.setRenderTarget(this.rt);
      renderer.render(scene, this.camera);
      renderer.setRenderTarget(null);
    }
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setScissorTest(true);
    renderer.setScissor(r.x, r.H - r.y - r.h, r.w, r.h);
    renderer.setViewport(r.x, r.H - r.y - r.h, r.w, r.h);
    renderer.render(this.quadScene, this.quadCam);
    renderer.setScissorTest(false);
    const size = renderer.getSize(new THREE.Vector2());
    renderer.setViewport(0, 0, size.x, size.y);
    renderer.autoClear = autoClear;
  }

  dispose() { this.rt.dispose(); this.frame.remove(); }
}
