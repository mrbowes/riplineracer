// Shared "anime" look: cel (toon) shading with a few hard light bands, plus
// ink outlines drawn by pushing back-faces out along their normals.

import * as THREE from 'three';

let gradient: THREE.DataTexture | null = null;
/** 4-step light ramp: shadow, mid, lit, highlight. */
function gradientMap() {
  if (gradient) return gradient;
  const steps = new Uint8Array([70, 140, 205, 255]);
  const data = new Uint8Array(steps.length * 4);
  steps.forEach((v, i) => data.set([v, v, v, 255], i * 4));
  gradient = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
  gradient.minFilter = gradient.magFilter = THREE.NearestFilter;
  gradient.generateMipmaps = false;
  gradient.needsUpdate = true;
  return gradient;
}

export type ToonParams = THREE.MeshStandardMaterialParameters;

/** Cel-shaded material. Accepts standard-material params (roughness/metalness are ignored). */
export function toon(p: ToonParams = {}): THREE.MeshToonMaterial {
  const { roughness: _r, metalness: _m, flatShading: _f, envMap: _e, ...rest } = p;
  void _r; void _m; void _f; void _e;
  return new THREE.MeshToonMaterial({ ...(rest as THREE.MeshToonMaterialParameters), gradientMap: gradientMap() });
}

const outlineCache = new Map<string, THREE.MeshBasicMaterial>();
/** Ink outline material: back faces pushed out by `width` meters. Works with instancing. */
export function outlineMaterial(width = 0.04, color = 0x1a1420): THREE.MeshBasicMaterial {
  const key = `${width}:${color}`;
  const hit = outlineCache.get(key);
  if (hit) return hit;
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.outlineWidth = { value: width };
    shader.vertexShader = 'uniform float outlineWidth;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n  transformed += normalize(normal) * outlineWidth;',
    );
  };
  m.customProgramCacheKey = () => `outline-${width}`;
  outlineCache.set(key, m);
  return m;
}

/** Add ink outlines to every mesh under `root` (skips glowing/transparent bits). */
export function addOutlines(root: THREE.Object3D, width = 0.035, color = 0x1a1420) {
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.userData.noOutline) return;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    if ((mat as THREE.Material).transparent) return;
    if ((mat as THREE.MeshStandardMaterial).name === 'glow' || (mat as THREE.MeshStandardMaterial).name === 'headlight') return;
    meshes.push(m);
  });
  for (const m of meshes) {
    const o = new THREE.Mesh(m.geometry, outlineMaterial(width, color));
    o.userData.noOutline = true;
    o.castShadow = false;
    o.raycast = () => {};
    m.add(o);
  }
}
