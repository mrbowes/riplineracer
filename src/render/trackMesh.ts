// Builds the 3D road ribbon, walls, supports, pillars, start arch and hazard
// markers from the simulation's Track.

import * as THREE from 'three';
import { Track } from '../sim/track';
import { Assets } from './assets';
import { makeLabel } from './placeholders';

const ROAD_STEP = 2;      // meters between cross-sections
const WALL_H = 1.3;
const TEX_LEN = 14;       // meters of road per texture repeat
const GROUND_Y = -60;

export function buildTrackMesh(track: Track, assets: Assets): THREE.Group {
  const group = new THREE.Group();
  const hw = track.halfWidth;
  const L = track.length;
  const n = Math.ceil(L / ROAD_STEP);

  // ---------- road ribbon (+ wall strips), skipping gaps ----------
  const road: number[] = [], roadUv: number[] = [], roadIdx: number[] = [];
  const wall: number[] = [], wallUv: number[] = [], wallIdx: number[] = [];
  const skirt: number[] = [], skirtIdx: number[] = [];
  let prevValid = false;
  for (let i = 0; i <= n; i++) {
    const s = Math.min(i * ROAD_STEP, L);
    const g = track.groundAt(s === L ? L - 0.01 : s);
    const valid = g !== null;
    const f = track.frame(s);
    const lift = g ?? 0;
    const P = (d: number, h: number) => [
      f.pos.x + f.right.x * d + f.up.x * h,
      f.pos.y + f.right.y * d + f.up.y * h,
      f.pos.z + f.right.z * d + f.up.z * h,
    ];
    const v = s / TEX_LEN;
    const base = road.length / 3;
    road.push(...P(-hw, lift), ...P(hw, lift));
    roadUv.push(0, v, 1, v);
    const wb = wall.length / 3;
    // left wall: bottom, top ; right wall: bottom, top
    wall.push(...P(-hw, lift), ...P(-hw - 0.15, lift + WALL_H), ...P(hw, lift), ...P(hw + 0.15, lift + WALL_H));
    wallUv.push(s / 4, 1, s / 4, 0, s / 4, 1, s / 4, 0);
    const sb = skirt.length / 3;
    skirt.push(...P(-hw, lift), ...P(-hw, -0.8), ...P(hw, lift), ...P(hw, -0.8));
    if (i > 0 && valid && prevValid) {
      const a = base - 2, b = base - 1, c = base, d = base + 1;
      roadIdx.push(a, c, b, b, c, d);
      const wa = wb - 4;
      wallIdx.push(wa, wb, wa + 1, wa + 1, wb, wb + 1);
      wallIdx.push(wa + 2, wa + 3, wb + 2, wa + 3, wb + 3, wb + 2);
      const sa = sb - 4;
      skirtIdx.push(sa, sa + 1, sb, sa + 1, sb + 1, sb, sa + 2, sb + 2, sa + 3, sa + 3, sb + 2, sb + 3);
    }
    prevValid = valid;
  }

  const roadTex = assets.texture('texture.road');
  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(road, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUv, 2));
  roadGeo.setIndex(roadIdx);
  roadGeo.computeVertexNormals();
  const roadMat = new THREE.MeshStandardMaterial({
    map: roadTex, emissiveMap: roadTex, emissive: 0xffffff, emissiveIntensity: 0.45,
    roughness: 0.75, metalness: 0.25, side: THREE.DoubleSide,
  });
  group.add(new THREE.Mesh(roadGeo, roadMat));

  const wallTex = assets.texture('texture.wall');
  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wall, 3));
  wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2));
  wallGeo.setIndex(wallIdx);
  wallGeo.computeVertexNormals();
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex, emissiveMap: wallTex, emissive: 0xffffff, emissiveIntensity: 1.3,
    transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false,
  });
  group.add(new THREE.Mesh(wallGeo, wallMat));

  const skirtGeo = new THREE.BufferGeometry();
  skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirt, 3));
  skirtGeo.setIndex(skirtIdx);
  skirtGeo.computeVertexNormals();
  group.add(new THREE.Mesh(skirtGeo, new THREE.MeshStandardMaterial({ color: 0x0b0814, roughness: 0.9, side: THREE.DoubleSide })));

  // ---------- supports under the highway ----------
  const supportMat = new THREE.MeshStandardMaterial({ color: 0x1a1526, roughness: 0.8, metalness: 0.3 });
  const supportGlow = new THREE.MeshStandardMaterial({ color: 0xff2bd6, emissive: 0xff2bd6, emissiveIntensity: 1.5 });
  for (let s = 20; s < L; s += 45) {
    const ft = track.featureAt(s);
    if (ft && ft.type !== 'ramp') continue;
    const f = track.frame(s);
    if (f.up.y < 0.9) continue;
    const top = f.pos.y - 1;
    const h = top - GROUND_Y;
    if (h <= 2) continue;
    const col = new THREE.Mesh(new THREE.BoxGeometry(3, h, 3), supportMat);
    col.position.set(f.pos.x, GROUND_Y + h / 2, f.pos.z);
    group.add(col);
    const band = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.4, 3.1), supportGlow);
    band.position.set(f.pos.x, top - 3, f.pos.z);
    group.add(band);
  }

  // ---------- pillars (ripline anchors) ----------
  const pillarTex = assets.texture('texture.pillar');
  for (const p of track.pillars) {
    const pg = new THREE.Group();
    const geo = new THREE.CylinderGeometry(p.radius, p.radius * 1.15, p.height, 8, 1);
    const tex = pillarTex.clone(); tex.repeat.set(2, p.height / 6); tex.needsUpdate = true;
    const body = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.8, roughness: 0.6, metalness: 0.5,
    }));
    body.position.y = p.height / 2;
    pg.add(body);
    const ringMat = new THREE.MeshStandardMaterial({ color: 0xffb02b, emissive: 0xffb02b, emissiveIntensity: 2.2 });
    for (const y of [1.2, p.height - 0.6]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(p.radius + 0.15, 0.12, 4, 12), ringMat);
      ring.rotation.x = Math.PI / 2; ring.position.y = y; pg.add(ring);
    }
    const cap = new THREE.Mesh(new THREE.OctahedronGeometry(p.radius * 0.7), ringMat);
    cap.position.y = p.height + 0.6; pg.add(cap);
    placeOnTrack(pg, track, p.s, p.d, 0);
    group.add(pg);
  }

  // ---------- start / finish arch ----------
  {
    const arch = new THREE.Group();
    const postMat = new THREE.MeshStandardMaterial({ color: 0x221a33, metalness: 0.7, roughness: 0.3 });
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(1.2, 11, 1.2), postMat);
      post.position.set(side * (hw + 1.5), 5.5, 0); arch.add(post);
    }
    const bannerTex = makeLabel('RIPLINE  RACER', '#6bf3ff', '#12051c');
    const banner = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 4, 2.4, 0.6),
      new THREE.MeshStandardMaterial({ map: bannerTex, emissiveMap: bannerTex, emissive: 0xffffff, emissiveIntensity: 1.4 }));
    banner.position.y = 10; arch.add(banner);
    // checker line on the road
    const c = document.createElement('canvas');
    c.width = 16; c.height = 2;
    const cg = c.getContext('2d')!;
    for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) { cg.fillStyle = (x + y) % 2 ? '#ffffff' : '#111111'; cg.fillRect(x, y, 1, 1); }
    const ct = new THREE.CanvasTexture(c); ct.magFilter = THREE.NearestFilter; ct.colorSpace = THREE.SRGBColorSpace;
    const line = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, 2), new THREE.MeshBasicMaterial({ map: ct }));
    line.rotation.x = -Math.PI / 2; line.position.y = 0.03; arch.add(line);
    placeOnTrack(arch, track, 0, 0, 0);
    group.add(arch);
  }

  // ---------- hazard markers: gap edges, loop warning, ramp chevrons ----------
  const hazardMat = new THREE.MeshStandardMaterial({ color: 0xff2040, emissive: 0xff2040, emissiveIntensity: 2.5 });
  const chevronMat = new THREE.MeshStandardMaterial({ color: 0xffcf2b, emissive: 0xffcf2b, emissiveIntensity: 2 });
  for (const ft of track.features) {
    if (ft.type === 'gap') {
      for (const s of [ft.s0 + 0.3, ft.s1 - 0.3]) {
        const edge = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, 0.3, 0.6), hazardMat);
        placeOnTrack(edge, track, s, 0, -0.1);
        group.add(edge);
      }
    }
    if (ft.type === 'ramp') {
      for (let s = ft.s0 + 4; s < ft.s1; s += 8) {
        for (const d of [-hw * 0.5, 0, hw * 0.5]) {
          const chev = new THREE.Mesh(new THREE.ConeGeometry(1.2, 1.8, 3), chevronMat);
          chev.rotation.x = -Math.PI / 2; chev.scale.y = 0.3;
          const holder = new THREE.Group(); holder.add(chev);
          placeOnTrack(holder, track, s, d, (track.groundAt(s) ?? 0) + 0.05);
          chev.rotation.set(-Math.PI / 2, 0, 0);
          group.add(holder);
        }
      }
    }
  }
  return group;
}

/** Position + orient an object on the track at (s, d, h). Object's -Z faces down-track. */
export function placeOnTrack(obj: THREE.Object3D, track: Track, s: number, d: number, h: number) {
  const f = track.frame(s);
  const p = track.worldPoint(s, d, h);
  obj.position.set(p.x, p.y, p.z);
  const m = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(f.right.x, f.right.y, f.right.z),
    new THREE.Vector3(f.up.x, f.up.y, f.up.z),
    new THREE.Vector3(-f.tan.x, -f.tan.y, -f.tan.z),
  );
  obj.quaternion.setFromRotationMatrix(m);
}

export { GROUND_Y };
