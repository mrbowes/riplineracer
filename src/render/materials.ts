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

// ------------------------------------------------------------------ detail maps
// Photo-sourced grain (CC0, see CREDITS.md) multiplied very lightly over the flat
// toon colours, projected in world space so it works on any mesh (incl. instanced),
// and faded out with distance so it never shimmers.

const detailCache = new Map<string, { tex: THREE.Texture; ready: { value: number } }>();
function detailTexture(name: string) {
  let d = detailCache.get(name);
  if (!d) {
    const ready = { value: 0 };
    const tex = new THREE.TextureLoader().load(`./assets/textures/${name}.jpg`, () => { ready.value = 1; }, undefined, () => { ready.value = 0; });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = 8;
    d = { tex, ready };
    detailCache.set(name, d);
  }
  return d;
}

/**
 * Add subtle surface grain to a material.
 * @param name   file in assets/textures (detail_asphalt_a, detail_concrete_wall, detail_plaster)
 * @param metres size of one texture tile in world metres
 * @param strength 0..1 — how far the grain pushes the colour (keep it low: 0.15-0.35)
 */
export function addDetail<M extends THREE.Material>(mat: M, name: string, metres: number, strength: number, fadeFar = 160): M {
  const d = detailTexture(name);
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    prev?.call(mat, shader, r);
    shader.uniforms.detailMap = { value: d.tex };
    shader.uniforms.detailScale = { value: 1 / metres };
    shader.uniforms.detailStrength = { value: strength };
    shader.uniforms.detailReady = d.ready;
    shader.uniforms.detailFar = { value: fadeFar };
    shader.vertexShader = 'varying vec3 vDetailPos;\nvarying vec3 vDetailN;\nvarying float vDetailDist;\n' + shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec4 dW = vec4(transformed, 1.0);
      vec3 dN = objectNormal;
      #ifdef USE_INSTANCING
        dW = instanceMatrix * dW;
        dN = mat3(instanceMatrix) * dN;
      #endif
      dW = modelMatrix * dW;
      vDetailPos = dW.xyz;
      vDetailN = normalize(mat3(modelMatrix) * dN);
      vDetailDist = -mvPosition.z;`,
    );
    shader.fragmentShader = 'uniform sampler2D detailMap;\nuniform float detailScale;\nuniform float detailStrength;\nuniform float detailReady;\nuniform float detailFar;\nvarying vec3 vDetailPos;\nvarying vec3 vDetailN;\nvarying float vDetailDist;\n' + shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      {
        vec3 an = abs(vDetailN);
        vec2 duv = an.y > max(an.x, an.z) ? vDetailPos.xz : (an.x > an.z ? vDetailPos.zy : vDetailPos.xy);
        float g = texture2D(detailMap, duv * detailScale).r;
        float k = detailStrength * detailReady * (1.0 - smoothstep(detailFar * 0.35, detailFar, vDetailDist));
        diffuseColor.rgb *= 1.0 + (g - 0.5) * 2.0 * k;
      }`,
    );
  };
  const key = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => (key ? key() : '') + `|detail:${name}`;
  return mat;
}
