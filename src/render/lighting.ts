// The light rig: one directional light (sun by day, moon by night) with a
// shadow box that follows the camera, a sky/ground fill light, and a registry
// of glowing materials whose brightness rises as it gets dark.

import * as THREE from 'three';
import { LightState } from './timeOfDay';
import { P } from './palette';

interface GlowEntry { mat: THREE.Material & { emissiveIntensity?: number; opacity?: number }; day: number; night: number; prop: 'emissiveIntensity' | 'opacity' }
const glowMats: GlowEntry[] = [];

/** Register a material whose emissive intensity goes from `day` to `night` as it gets dark. */
export function registerGlow<M extends THREE.MeshStandardMaterial | THREE.MeshToonMaterial>(mat: M, day: number, night: number): M {
  // neon keeps its lines lit even in daylight
  if (P.id === 'neon') day = Math.max(day, night * 0.45);
  glowMats.push({ mat, day, night, prop: 'emissiveIntensity' });
  mat.emissiveIntensity = day;
  return mat;
}

/** Same, for unlit materials (fade their opacity instead). */
export function registerGlowOpacity(mat: THREE.Material, day: number, night: number) {
  glowMats.push({ mat: mat as GlowEntry['mat'], day, night, prop: 'opacity' });
}

export function clearGlowRegistry() { glowMats.length = 0; }

const SHADOW_BOX = 70;

export class LightRig {
  readonly sun = new THREE.DirectionalLight(0xffffff, 1.5);
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1.2);
  private tmp = new THREE.Vector3();

  constructor(scene: THREE.Scene, readonly shadows: boolean, shadowRes = 2048) {
    if (shadows) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(shadowRes, shadowRes);
      const c = this.sun.shadow.camera;
      c.left = -SHADOW_BOX; c.right = SHADOW_BOX; c.top = SHADOW_BOX; c.bottom = -SHADOW_BOX;
      c.near = 1; c.far = 600;
      this.sun.shadow.bias = -0.0006;
      this.sun.shadow.normalBias = 0.6;
    }
    scene.add(this.sun, this.sun.target, this.hemi);
  }

  update(state: LightState, focus: THREE.Vector3) {
    // below the horizon the "sun" light becomes moonlight from the opposite sky
    const d = state.sunDir;
    const moon = d.y < -0.02;
    const dir = this.tmp.set(moon ? -d.x : d.x, moon ? Math.max(0.35, -d.y) : Math.max(0.04, d.y), moon ? -d.z : d.z).normalize();
    this.sun.position.copy(focus).addScaledVector(dir, 300);
    this.sun.target.position.copy(focus);
    this.sun.target.updateMatrixWorld();
    this.sun.color.setHex(state.sunColor);
    // fade the light through sunrise/sunset so it never pops
    const horizonFade = moon ? 1 : Math.min(1, (d.y + 0.02) / 0.12);
    this.sun.intensity = state.sunIntensity * Math.max(0.15, horizonFade);
    this.hemi.color.setHex(state.hemiSky);
    this.hemi.groundColor.setHex(state.hemiGround);
    this.hemi.intensity = state.hemiIntensity;

    for (const g of glowMats) {
      const v = g.day + (g.night - g.day) * state.glow;
      if (g.prop === 'emissiveIntensity') g.mat.emissiveIntensity = v;
      else g.mat.opacity = v;
    }
  }
}
