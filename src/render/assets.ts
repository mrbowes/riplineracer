// Asset library: everything is requested by ID (see public/assets/manifest.json).
// If the real file exists it's used; otherwise a generated placeholder is.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { makeModel, makeSprite, makeTexture } from './placeholders';

export interface AssetEntry {
  type: 'model' | 'texture' | 'sprite' | 'audio';
  path: string;
  placeholder: string;
  scale?: number;
}

const BASE = `${import.meta.env.BASE_URL}assets/`;

async function fileExists(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: 'HEAD' });
    if (!res.ok) return false;
    // dev servers often answer missing files with index.html
    const type = res.headers.get('content-type') ?? '';
    return !type.includes('text/html');
  } catch {
    return false;
  }
}

export class Assets {
  private entries: Record<string, AssetEntry> = {};
  private models = new Map<string, THREE.Object3D>();
  private textures = new Map<string, THREE.Texture>();
  private audio = new Map<string, string>();
  readonly report: { id: string; source: 'file' | 'placeholder' }[] = [];

  static async load(): Promise<Assets> {
    const a = new Assets();
    try {
      const res = await fetch(`${BASE}manifest.json`);
      a.entries = (await res.json()).assets ?? {};
    } catch (e) {
      console.warn('[assets] manifest missing, using placeholders only', e);
    }
    const gltf = new GLTFLoader();
    const texLoader = new THREE.TextureLoader();
    await Promise.all(Object.entries(a.entries).map(async ([id, e]) => {
      const url = BASE + e.path;
      const real = e.path ? await fileExists(url) : false;
      try {
        if (e.type === 'model' && real) {
          const g = await gltf.loadAsync(url);
          g.scene.scale.setScalar(e.scale ?? 1);
          a.models.set(id, g.scene);
        } else if ((e.type === 'texture' || e.type === 'sprite') && real) {
          const t = await texLoader.loadAsync(url);
          t.colorSpace = THREE.SRGBColorSpace;
          t.magFilter = THREE.NearestFilter;
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          a.textures.set(id, t);
        } else if (e.type === 'audio' && real) {
          a.audio.set(id, url);
        }
        a.report.push({ id, source: real ? 'file' : 'placeholder' });
      } catch (err) {
        console.warn(`[assets] failed to load ${id} from ${url}, using placeholder`, err);
        a.report.push({ id, source: 'placeholder' });
      }
    }));
    return a;
  }

  /** A fresh copy of a model (safe to recolor). */
  model(id: string): THREE.Object3D {
    const real = this.models.get(id);
    if (real) {
      const c = real.clone(true);
      c.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone();
      });
      return c;
    }
    return makeModel(this.entries[id]?.placeholder ?? id);
  }

  texture(id: string): THREE.Texture {
    let t = this.textures.get(id);
    if (!t) {
      const ph = this.entries[id]?.placeholder ?? id;
      t = this.entries[id]?.type === 'sprite' || ph.startsWith('sprite:') ? makeSprite(ph) : makeTexture(ph);
      this.textures.set(id, t);
    }
    return t;
  }

  /** True if the asset was loaded from a real file (not a placeholder). */
  isFile(id: string) { return this.report.some((r) => r.id === id && r.source === 'file'); }

  /** URL of a real audio file, or null to use the synth placeholder. */
  audioUrl(id: string): string | null {
    return this.audio.get(id) ?? null;
  }

  audioPlaceholder(id: string): string {
    return this.entries[id]?.placeholder ?? 'none';
  }
}

/** Tint "paint" (optional) and "glow" materials of a bike. */
export function tintBike(root: THREE.Object3D, colors: { paint?: number; glow: number }) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mt of mats as THREE.MeshStandardMaterial[]) {
      if (mt.name === 'glow') { mt.color.setHex(colors.glow); mt.emissive?.setHex(colors.glow); }
      if (mt.name === 'paint' && colors.paint !== undefined) mt.color.setHex(colors.paint);
    }
  });
}
