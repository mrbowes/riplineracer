// Builds the 3D road ribbon, walls, supports, pillars, start arch and hazard
// markers from the simulation's Track.

import * as THREE from 'three';
import { Track, MEDIAN_D, MEDIAN_HALF } from '../sim/track';
import { ARENA_MARGIN } from '../sim/arenaWorld';
import { Assets } from './assets';
import { makeLabel, srng } from './placeholders';
import { P } from './palette';
import { toon, addDetail } from './materials';
import { registerGlow } from './lighting';

const ROAD_STEP = 2;      // meters between cross-sections
const WALL_H = 1.3;
const TEX_LEN = 14;       // meters of road per texture repeat
const GROUND_Y = -60;

export function buildTrackMesh(track: Track, assets: Assets): THREE.Group {
  if (track.tunnel) return buildTunnelMesh(track, assets);
  const group = new THREE.Group();
  const hw = track.halfWidth;
  const L = track.length;
  const n = Math.ceil(L / ROAD_STEP);
  const arena = !!track.def.arena;

  // ---------- road ribbon (+ wall strips), skipping gaps ----------
  const road: number[] = [], roadUv: number[] = [], roadIdx: number[] = [];
  const wall: number[] = [], wallUv: number[] = [], wallIdx: number[] = [];
  // per wall quad: [side 0|1, panel, first index into wallIdx] so broken panels can be cut out
  const wallQuads: { side: 0 | 1; panel: number; at: number }[] = [];
  const PANEL = 4;
  const skirt: number[] = [], skirtIdx: number[] = [];
  // Each cross-section has 4 road verts (left edge, median-left, median-right, right edge)
  // so the two halves can differ on a route fork (a ramp/gap on one side only).
  let prevL = false, prevR = false;
  const md = MEDIAN_D;
  for (let i = 0; i <= n; i++) {
    const s = Math.min(i * ROAD_STEP, L);
    const sq = s === L ? L - 0.01 : s;
    const gL = track.groundAt(sq, md - 1), gR = track.groundAt(sq, md + 1);
    const vL = gL !== null, vR = gR !== null;
    const f = track.frame(s);
    const liftL = gL ?? 0, liftR = gR ?? 0;
    const P = (d: number, h: number) => [
      f.pos.x + f.right.x * d + f.up.x * h,
      f.pos.y + f.right.y * d + f.up.y * h,
      f.pos.z + f.right.z * d + f.up.z * h,
    ];
    const v = s / TEX_LEN;
    const um = (md + hw) / (2 * hw);
    const base = road.length / 3;
    road.push(...P(-hw, liftL), ...P(md, liftL), ...P(md, liftR), ...P(hw, liftR));
    if (arena) { const k = (2 * hw) / 28; roadUv.push(0, v, um * k, v, um * k, v, k, v); }
    else roadUv.push(0, v, um, v, um, v, 1, v);
    const wb = wall.length / 3;
    // left wall: bottom, top ; right wall: bottom, top
    wall.push(...P(-hw, liftL), ...P(-hw - 0.15, liftL + WALL_H), ...P(hw, liftR), ...P(hw + 0.15, liftR + WALL_H));
    wallUv.push(s / 4, 1, s / 4, 0, s / 4, 1, s / 4, 0);
    const sb = skirt.length / 3;
    skirt.push(...P(-hw, liftL), ...P(-hw, -0.8), ...P(hw, liftR), ...P(hw, -0.8));
    const onFloor = !arena || (s > ARENA_MARGIN - 1 && s < L - ARENA_MARGIN + 1 + ROAD_STEP);
    if (i > 0 && onFloor) {
      const a = base - 4;
      const panel = Math.floor((s - ROAD_STEP / 2) / PANEL);
      const wa = wb - 4, sa = sb - 4;
      if (vL && prevL) {
        roadIdx.push(a, base, a + 1, a + 1, base, base + 1);
        wallQuads.push({ side: 0, panel, at: wallIdx.length });
        wallIdx.push(wa, wb, wa + 1, wa + 1, wb, wb + 1);
        skirtIdx.push(sa, sa + 1, sb, sa + 1, sb + 1, sb);
      }
      if (vR && prevR) {
        roadIdx.push(a + 2, base + 2, a + 3, a + 3, base + 2, base + 3);
        wallQuads.push({ side: 1, panel, at: wallIdx.length });
        wallIdx.push(wa + 2, wa + 3, wb + 2, wa + 3, wb + 3, wb + 2);
        skirtIdx.push(sa + 2, sb + 2, sa + 3, sa + 3, sb + 2, sb + 3);
      }
    }
    prevL = vL; prevR = vR;
  }

  const roadTex = assets.texture('texture.road');
  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(road, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUv, 2));
  roadGeo.setIndex(roadIdx);
  roadGeo.computeVertexNormals();
  const roadMat = toon({
    map: roadTex, emissiveMap: assets.texture('texture.road.glow'), emissive: 0xffffff, emissiveIntensity: 0,
    roughness: P.id === 'coastal' ? 0.9 : 0.75, metalness: P.id === 'coastal' ? 0 : 0.25, side: THREE.DoubleSide,
  });
  registerGlow(roadMat, 0.05, 1.3);
  addDetail(roadMat, 'detail_asphalt_a', 3, 0.22);
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  const wallTex = assets.texture('texture.wall');
  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wall, 3));
  wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2));
  wallGeo.setIndex(wallIdx);
  wallGeo.computeVertexNormals();
  const wallCol = new Float32Array(wall.length).fill(1);
  wallGeo.setAttribute('color', new THREE.BufferAttribute(wallCol, 3));
  const wallMat = toon({
    map: wallTex, emissiveMap: assets.texture('texture.wall.glow'), emissive: 0xffffff, emissiveIntensity: 0,
    transparent: true, opacity: P.wall.opacity, side: THREE.DoubleSide, depthWrite: false,
  });
  registerGlow(wallMat, 0.1, 1.6);
  addDetail(wallMat, 'detail_concrete_wall', 6, 0.3);
  wallMat.vertexColors = true;
  const wallMesh = new THREE.Mesh(wallGeo, wallMat);
  const fullIdx = Uint32Array.from(wallIdx);
  /** Re-cut the barrier from the sim's per-panel HP: gone panels vanish, damaged ones scorch. */
  const setWalls = (hp: [Float32Array, Float32Array], maxHP: number) => {
    const out: number[] = [];
    wallCol.fill(1);
    for (const q of wallQuads) {
      const arr = hp[q.side];
      const h = arr[q.panel % arr.length];
      if (h <= 0) continue;
      const tri = fullIdx.subarray(q.at, q.at + 6);
      for (const k of tri) out.push(k);
      if (h < maxHP) {
        const c = 0.2 + 0.6 * (h / maxHP); // darker + redder the closer it is to breaking
        for (const k of tri) { wallCol[k * 3] = Math.min(wallCol[k * 3], 0.5 + 0.5 * c); wallCol[k * 3 + 1] = Math.min(wallCol[k * 3 + 1], c); wallCol[k * 3 + 2] = Math.min(wallCol[k * 3 + 2], c * 0.9); }
      }
    }
    wallGeo.setIndex(out);
    (wallGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  };
  group.userData.setWalls = setWalls;
  wallMesh.receiveShadow = true;
  group.add(wallMesh);

  const skirtGeo = new THREE.BufferGeometry();
  skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirt, 3));
  skirtGeo.setIndex(skirtIdx);
  skirtGeo.computeVertexNormals();
  group.add(new THREE.Mesh(skirtGeo, toon({ color: P.skirt, roughness: 0.9, side: THREE.DoubleSide })));

  // ---------- supports under the highway ----------
  const supportMat = addDetail(toon({ color: P.support, roughness: 0.8, metalness: 0.3 }), 'detail_concrete_wall', 7, 0.35);
  const supportGlow = registerGlow(toon({ color: P.supportGlow, emissive: P.supportGlow }), 0.2, 1.8);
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
    col.castShadow = true; col.receiveShadow = true;
    group.add(col);
    const band = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.4, 3.1), supportGlow);
    band.position.set(f.pos.x, top - 3, f.pos.z);
    group.add(band);
  }

  // ---------- pillars (ripline anchors) ----------
  const pillarTex = assets.texture('texture.pillar');
  const pillarViews: { whole: THREE.Group; stump: THREE.Object3D }[] = [];
  const blockMat = addDetail(toon({ map: wallTex, color: 0xffffff }), 'detail_concrete_wall', 5, 0.3);
  const blockStripe = registerGlow(toon({ color: P.hazard, emissive: P.hazard }), 0.5, 2.2);
  for (const p of track.pillars) {
    if (p.block) {
      // low concrete block with hazard stripes: jump it or weave round it
      const pg = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(p.radius * 1.8, p.height, p.radius * 1.8), blockMat);
      body.position.y = p.height / 2; body.castShadow = true; body.receiveShadow = true; pg.add(body);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(p.radius * 1.84, 0.16, p.radius * 1.84), blockStripe);
      stripe.position.y = p.height * 0.7; pg.add(stripe);
      placeOnTrack(pg, track, p.s, p.d, track.groundAt(p.s, p.d) ?? 0);
      group.add(pg);
      const sg = new THREE.Group(); placeOnTrack(sg, track, p.s, p.d, 0); sg.visible = false; group.add(sg);
      pillarViews.push({ whole: pg, stump: sg });
      continue;
    }
    const pg = new THREE.Group();
    const geo = new THREE.CylinderGeometry(p.radius, p.radius * 1.15, p.height, 8, 1);
    const tex = pillarTex.clone(); tex.repeat.set(2, p.height / 6); tex.needsUpdate = true;
    const body = new THREE.Mesh(geo, registerGlow(toon({
      map: tex, emissiveMap: glowTex(assets, p.height / 6), emissive: 0xffffff, roughness: 0.6, metalness: P.id === 'coastal' ? 0 : 0.5,
    }), 0.05, 1.2));
    body.castShadow = true; body.receiveShadow = true;
    body.position.y = p.height / 2;
    pg.add(body);
    const ringMat = registerGlow(toon({ color: P.pillar.ring, emissive: P.pillar.ring }), 0.3, 2.4);
    for (const y of [1.2, p.height - 0.6]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(p.radius + 0.15, 0.12, 4, 12), ringMat);
      ring.rotation.x = Math.PI / 2; ring.position.y = y; pg.add(ring);
    }
    const cap = new THREE.Mesh(new THREE.OctahedronGeometry(p.radius * 0.7), ringMat);
    cap.position.y = p.height + 0.6; pg.add(cap);
    placeOnTrack(pg, track, p.s, p.d, 0);
    group.add(pg);
    // what's left once it's smashed: a jagged stump
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(p.radius * 0.8, p.radius * 1.15, 1.6, 7, 1), toon({ color: P.support, roughness: 0.9 }));
    stump.position.y = 0.8;
    const sg = new THREE.Group(); sg.add(stump); placeOnTrack(sg, track, p.s, p.d, 0);
    sg.visible = false; group.add(sg);
    pillarViews.push({ whole: pg, stump: sg });
  }
  group.userData.setPillars = (hp: Float32Array) => {
    pillarViews.forEach((v, i) => { const up = hp[i] > 0; v.whole.visible = up; v.stump.visible = !up; });
  };

  if (arena) { addArena(group, track, wallTex); return group; }
  // ---------- street lamps (light up at night) ----------
  addStreetLamps(group, track);
  // ---------- overhead sign gantries ----------
  addGantries(group, track);
  addForks(group, track, wallTex);

  // ---------- start / finish arch ----------
  {
    const arch = new THREE.Group();
    const postMat = toon({ color: P.archPost, metalness: 0.3, roughness: 0.5 });
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(1.2, 11, 1.2), postMat);
      post.castShadow = true;
      post.position.set(side * (hw + 1.5), 5.5, 0); arch.add(post);
    }
    const bannerTex = makeLabel('RIPLINE  RACER', P.banner.fg, P.banner.bg);
    const banner = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 4, 2.4, 0.6),
      registerGlow(toon({ map: bannerTex, emissiveMap: bannerTex, emissive: 0xffffff }), 0.4, 1.4));
    banner.position.y = 10; banner.castShadow = true; arch.add(banner);
    // checker line on the road
    const c = document.createElement('canvas');
    c.width = 16; c.height = 2;
    const cg = c.getContext('2d')!;
    for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) { cg.fillStyle = (x + y) % 2 ? P.checker[0] : P.checker[1]; cg.fillRect(x, y, 1, 1); }
    const ct = new THREE.CanvasTexture(c); ct.magFilter = THREE.NearestFilter; ct.colorSpace = THREE.SRGBColorSpace;
    const line = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, 2), new THREE.MeshBasicMaterial({ map: ct }));
    line.rotation.x = -Math.PI / 2; line.position.y = 0.03; arch.add(line);
    placeOnTrack(arch, track, 0, 0, 0);
    group.add(arch);
  }

  // ---------- hazard markers: gap edges, loop warning, ramp chevrons ----------
  const glowK = P.id === 'coastal' ? 0.5 : 1;
  const hazardMat = registerGlow(toon({ color: P.hazard, emissive: P.hazard }), 0.8 * glowK, 2.5);
  const chevronMat = registerGlow(toon({ color: P.chevron, emissive: P.chevron }), 0.6 * glowK, 2);
  for (const ft of track.features) {
    // one-lane hazards (route forks) only span their half of the road
    const span = ft.lane ? hw - MEDIAN_HALF : hw * 2;
    const mid = ft.lane ? MEDIAN_D + ft.lane * (hw + MEDIAN_HALF) / 2 : 0;
    if (ft.type === 'gap') {
      for (const s of [ft.s0 + 0.3, ft.s1 - 0.3]) {
        const edge = new THREE.Mesh(new THREE.BoxGeometry(span, 0.3, 0.6), hazardMat);
        placeOnTrack(edge, track, s, mid, -0.1);
        group.add(edge);
      }
    }
    if (ft.type === 'ramp') {
      for (let s = ft.s0 + 4; s < ft.s1; s += 8) {
        for (const d of ft.lane ? [mid - span * 0.3, mid + span * 0.3] : [-hw * 0.5, 0, hw * 0.5]) {
          const chev = new THREE.Mesh(new THREE.ConeGeometry(1.2, 1.8, 3), chevronMat);
          chev.rotation.x = -Math.PI / 2; chev.scale.y = 0.3;
          const holder = new THREE.Group(); holder.add(chev);
          placeOnTrack(holder, track, s, d, (track.groundAt(s, d) ?? 0) + 0.05);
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

// ====================================================================== tunnel
const RING_SEGS = 28;

/** Glass tube with glowing ribs, columns, a start gate and seafloor supports. */
function buildTunnelMesh(track: Track, assets: Assets): THREE.Group {
  const group = new THREE.Group();
  const L = track.length;
  const n = Math.ceil(L / ROAD_STEP);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const s = Math.min(i * ROAD_STEP, L);
    const f = track.frame(s);
    const R = track.radiusAt(s);
    for (let k = 0; k <= RING_SEGS; k++) {
      const a = (k / RING_SEGS) * Math.PI * 2;
      const c = Math.cos(a) * R, sn = Math.sin(a) * R;
      pos.push(f.pos.x + f.right.x * c + f.up.x * sn, f.pos.y + f.right.y * c + f.up.y * sn, f.pos.z + f.right.z * c + f.up.z * sn);
      uv.push(k / RING_SEGS, s / TEX_LEN);
    }
    if (i > 0) {
      const a0 = (i - 1) * (RING_SEGS + 1), a1 = i * (RING_SEGS + 1);
      for (let k = 0; k < RING_SEGS; k++) idx.push(a0 + k, a1 + k, a0 + k + 1, a0 + k + 1, a1 + k, a1 + k + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const tex = assets.texture('texture.tunnel');
  const glass = new THREE.Mesh(geo, toon({
    map: tex, emissiveMap: tex, emissive: 0xffffff,
    transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.2, metalness: 0.1,
  }));
  registerGlow(glass.material as THREE.MeshToonMaterial, P.id === 'coastal' ? 0.45 : 0.8, 0.25);
  glass.renderOrder = 2;
  group.add(glass);

  // glowing ribs every 16m (alternating colors), instanced
  const ribGeo = new THREE.TorusGeometry(1, 0.014, 4, RING_SEGS);
  const ribs: { s: number; color: number }[] = [];
  for (let s = 0, k = 0; s < L; s += 16, k++) ribs.push({ s, color: k % 4 === 0 ? P.tunnel.ribs[0] : P.tunnel.ribs[1] });
  const ribMesh = new THREE.InstancedMesh(ribGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), ribs.length);
  const m = new THREE.Matrix4(), col = new THREE.Color();
  ribs.forEach((r, i) => {
    const f = track.frame(r.s);
    const R = track.radiusAt(r.s);
    m.makeBasis(
      new THREE.Vector3(f.right.x, f.right.y, f.right.z).multiplyScalar(R),
      new THREE.Vector3(f.up.x, f.up.y, f.up.z).multiplyScalar(R),
      new THREE.Vector3(-f.tan.x, -f.tan.y, -f.tan.z).multiplyScalar(R),
    );
    m.setPosition(f.pos.x, f.pos.y, f.pos.z);
    ribMesh.setMatrixAt(i, m);
    ribMesh.setColorAt(i, col.setHex(r.color).multiplyScalar(P.id === 'coastal' ? 1.1 : 2));
  });
  group.add(ribMesh);

  // columns: floor to ceiling ripline anchors
  const pillarTex = assets.texture('texture.pillar');
  const ringMat = registerGlow(toon({ color: P.pillar.ring, emissive: P.pillar.ring }), 0.3, 2.4);
  for (const p of track.pillars) {
    const R = track.radiusAt(p.s);
    const half = Math.sqrt(Math.max(1, R * R - p.d * p.d));
    const pg = new THREE.Group();
    const t = pillarTex.clone(); t.repeat.set(2, (half * 2) / 6); t.needsUpdate = true;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(p.radius, p.radius, half * 2, 8),
      registerGlow(toon({ map: t, emissiveMap: glowTex(assets, (half * 2) / 6), emissive: 0xffffff, roughness: 0.6, metalness: P.id === 'coastal' ? 0 : 0.5 }), 0.05, 1.2));
    body.castShadow = true; body.receiveShadow = true;
    body.position.y = half;
    pg.add(body);
    for (const y of [1, half, half * 2 - 1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(p.radius + 0.15, 0.12, 4, 12), ringMat);
      ring.rotation.x = Math.PI / 2; ring.position.y = y; pg.add(ring);
    }
    placeOnTrack(pg, track, p.s, p.d, -half);
    group.add(pg);
  }

  // start / finish gate
  {
    const f0 = new THREE.Group();
    const R = track.radiusAt(0);
    const gate = new THREE.Mesh(new THREE.TorusGeometry(R + 0.6, 0.7, 6, 32), toon({ color: P.tunnel.gate, metalness: 0.3, roughness: 0.5 }));
    const glowRing = new THREE.Mesh(new THREE.TorusGeometry(R + 0.2, 0.18, 4, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(P.tunnel.gateGlow).multiplyScalar(P.id === 'coastal' ? 1.1 : 2) }));
    f0.add(gate, glowRing);
    const banner = makeLabel(P.id === 'coastal' ? 'LAGOON  RUN' : 'ABYSS  RUN', P.banner.fg, P.banner.bg);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(12, 2), new THREE.MeshBasicMaterial({ map: banner, side: THREE.DoubleSide }));
    sign.position.y = R + 2.5; f0.add(sign);
    placeOnTrack(f0, track, 0, 0, 0);
    group.add(f0);
  }

  // supports down to the seafloor
  const supportMat = toon({ color: P.tunnel.support, roughness: 0.8, metalness: 0.3 });
  const supportGlow = registerGlow(toon({ color: P.tunnel.supportGlow, emissive: P.tunnel.supportGlow }), 0.2, 1.8);
  for (let s = 20; s < L; s += 60) {
    if (track.featureAt(s)) continue;
    const f = track.frame(s);
    if (f.up.y < 0.9) continue;
    const top = f.pos.y - track.radiusAt(s);
    const h = top - GROUND_Y;
    if (h <= 2) continue;
    const col2 = new THREE.Mesh(new THREE.BoxGeometry(2.2, h, 2.2), supportMat);
    col2.position.set(f.pos.x, GROUND_Y + h / 2, f.pos.z);
    const band = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.4, 2.3), supportGlow);
    band.position.set(f.pos.x, top - 2, f.pos.z);
    group.add(col2, band);
  }
  return group;
}

const SIGN_TEXT = ['RIPLINE ハイウェイ', 'ネオ・シティ', 'EXIT 7 →', 'カイゼン', 'ZERO-G', 'スピード 300', 'SPARK 99', 'ボルト ⚡', 'LAP ↑'];
/** overhead gantry text per city (all fictional) */
const CITY_SIGNS: Record<string, string[]> = {
  sf: ['BAY RUN →', 'EMBARCADERO', 'EXIT 4B ↗', 'HILL CLIMB', 'FOG ZONE', 'BRIDGE ↑', 'LAP ↑'],
  tokyo: SIGN_TEXT.concat(['首都 ネオン', '出口 ↗', 'シブヤ 2km']),
  london: ['RIVERSIDE →', 'MIND THE JUMP', 'WET ROAD', 'EXIT A4 ↗', 'BRIDGE ↑', 'LAP ↑', 'SLOW? NEVER'],
  rio: ['SERRA →', 'PRAIA ↘', 'SAÍDA 3 ↗', 'SUBIDA', 'MORRO ↑', 'LAP ↑', 'VAMOS!'],
};

/** A glowing neon sign board (canvas). */
export function neonBoard(text: string, color: string, w = 512, h = 112): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = P.id === 'coastal' ? '#22323e' : '#0c0814'; g.fillRect(0, 0, w, h);
  g.strokeStyle = color; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16);
  g.font = `bold ${Math.round(h * 0.5)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = color; g.shadowBlur = 16; g.fillStyle = '#fffaf0';
  g.fillText(text, w / 2, h / 2 + 2);
  g.shadowBlur = 0; g.fillStyle = color; g.globalAlpha = 0.5; g.fillText(text, w / 2, h / 2 + 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** Instanced street lamps along both sides of the road. */
function addStreetLamps(group: THREE.Group, track: Track) {
  const spots: { s: number; side: number }[] = [];
  let k = 0;
  for (let s = 16; s < track.length; s += 34, k++) {
    if (track.featureAt(s) || track.featureAt(s + 6)) continue;
    if (track.frame(s).up.y < 0.85) continue;
    spots.push({ s, side: k % 2 ? 1 : -1 });
  }
  const n = spots.length;
  const poleMat = toon({ color: P.id === 'coastal' ? 0x9aa6ae : 0x2a2838 });
  const headMat = registerGlow(toon({ color: 0xfff0d0, emissive: 0xffd9a0 }), 0.15, 3.2);
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.15, 8, 6), poleMat, n);
  const arm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.12, 2.8), poleMat, n);
  const head = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.16, 0.9), headMat, n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  spots.forEach(({ s, side }, i) => {
    const f = track.frame(s);
    const base = track.worldPoint(s, side * (track.halfWidth + 0.9), 0);
    const R = new THREE.Vector3(f.right.x, f.right.y, f.right.z), U = new THREE.Vector3(f.up.x, f.up.y, f.up.z), T = new THREE.Vector3(f.tan.x, f.tan.y, f.tan.z);
    // arm points across the road: local Z = -side * right
    const z = R.clone().multiplyScalar(-side);
    const x = U.clone().cross(z).normalize();
    q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, U, z));
    const at = (up: number, inward: number) => new THREE.Vector3(base.x, base.y, base.z).addScaledVector(U, up).addScaledVector(R, -side * inward);
    m.compose(at(4, 0), q, one); pole.setMatrixAt(i, m);
    m.compose(at(8, 1.3), q, one); arm.setMatrixAt(i, m);
    m.compose(at(7.85, 2.5), q, one); head.setMatrixAt(i, m);
    void T;
  });
  pole.castShadow = true; arm.castShadow = true;
  group.add(pole, arm, head);
}

/** Overhead sign gantries spanning the road, with glowing boards. */
function addGantries(group: THREE.Group, track: Track) {
  const hw = track.halfWidth;
  const postMat = toon({ color: P.id === 'coastal' ? 0x8f9aa2 : 0x24202e });
  const colors = P.id === 'coastal' ? ['#f29a88', '#7fc6bb', '#f3c96a'] : ['#ff2bd6', '#2bf0ff', '#ffcf2b'];
  let k = 0;
  for (let s = 220; s < track.length - 60; s += 460, k++) {
    if (track.featureAt(s) || track.featureAt(s + 20) || track.frame(s).up.y < 0.9) continue;
    const g = new THREE.Group();
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.6, 10, 0.6), postMat);
      post.position.set(side * (hw + 1.4), 5, 0); post.castShadow = true; g.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 3.4, 0.7, 0.7), postMat);
    beam.position.y = 9.6; beam.castShadow = true; g.add(beam);
    const boards = 2 + (k % 2);
    for (let i = 0; i < boards; i++) {
      const list = CITY_SIGNS[track.def.environment] ?? SIGN_TEXT;
      const text = list[(k * 3 + i) % list.length];
      const tex = neonBoard(text, colors[(k + i) % colors.length]);
      const bw = (hw * 2 - 4) / boards;
      const board = new THREE.Mesh(new THREE.BoxGeometry(bw - 1, bw * 0.22, 0.3),
        registerGlow(toon({ map: tex, emissiveMap: tex, emissive: 0xffffff }), 0.55, 1.6));
      board.position.set(-hw + 2 + bw * (i + 0.5), 8.4, 0);
      board.castShadow = true;
      g.add(board);
    }
    placeOnTrack(g, track, s, 0, 0);
    group.add(g);
  }
}

/** A strip of road surface between two lateral offsets, following the track. */
function laneRibbon(track: Track, s0: number, s1: number, dA: number, dB: number, lift: number, mat: THREE.Material, vScale: number) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const n = Math.max(1, Math.ceil((s1 - s0) / 2));
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n;
    const mid = (dA + dB) / 2;
    const g = track.groundAt(s, mid) ?? 0;
    for (const d of [dA, dB]) { const w = track.worldPoint(s, d, g + lift); pos.push(w.x, w.y, w.z); }
    uv.push(0, (s - s0) / vScale, 1, (s - s0) / vScale);
    if (i > 0) { const b = i * 2; idx.push(b - 2, b, b - 1, b - 1, b, b + 1); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat); m.receiveShadow = true;
  return m;
}

function stripeTex(draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, w = 64, h = 64) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** Route forks: the median wall, boost pads, rough lane and the signs that tell you which is which. */
function addForks(group: THREE.Group, track: Track, wallTex: THREE.Texture) {
  const hw = track.halfWidth;
  const coastal = P.id === 'coastal';
  const medianMat = addDetail(toon({ map: wallTex, color: 0xffffff, side: THREE.DoubleSide }), 'detail_concrete_wall', 5, 0.3);
  const capMat = registerGlow(toon({ color: P.hazard, emissive: P.hazard }), 0.6, 2.4);
  const padTex = stripeTex((g, w, h) => {
    g.fillStyle = coastal ? '#4fb3c8' : '#0a2a3a'; g.fillRect(0, 0, w, h);
    g.fillStyle = coastal ? '#e9fbff' : '#2bf0ff';
    g.beginPath(); g.moveTo(w * 0.15, h * 0.85); g.lineTo(w * 0.5, h * 0.35); g.lineTo(w * 0.85, h * 0.85);
    g.lineTo(w * 0.85, h * 0.6); g.lineTo(w * 0.5, h * 0.1); g.lineTo(w * 0.15, h * 0.6); g.closePath(); g.fill();
  });
  const padMat = registerGlow(toon({ map: padTex, emissiveMap: padTex, emissive: 0xffffff, transparent: true, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide }), 0.3, 1.6);
  const roughTex = stripeTex((g, w, h) => {
    g.fillStyle = coastal ? '#b9a79a' : '#1c1a22'; g.fillRect(0, 0, w, h);
    const r = srng(7);
    for (let i = 0; i < 160; i++) { g.fillStyle = r() < 0.5 ? (coastal ? '#a08f84' : '#2a2732') : (coastal ? '#cdbcb0' : '#14121a'); g.fillRect(r() * w, r() * h, 2 + r() * 4, 2 + r() * 3); }
    g.fillStyle = coastal ? 'rgba(242,154,136,.55)' : 'rgba(255,90,60,.45)';
    for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 4); // rumble strips
  });
  const roughMat = toon({ map: roughTex, polygonOffset: true, polygonOffsetFactor: -1, side: THREE.DoubleSide });

  for (const z of track.zones) {
    if (z.type === 'boost' || z.type === 'rough') {
      const lane = z.lane ?? 1;
      const dA = lane > 0 ? MEDIAN_D + MEDIAN_HALF + 0.6 : -hw + 0.6;
      const dB = lane > 0 ? hw - 0.6 : MEDIAN_D - MEDIAN_HALF - 0.6;
      group.add(laneRibbon(track, z.s0, z.s1, dA, dB, 0.03, z.type === 'boost' ? padMat : roughMat, z.type === 'boost' ? 4 : 8));
      continue;
    }
    // median: a low wall down the middle, tall enough to cover the ramp side
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    const n = Math.max(1, Math.ceil((z.s1 - z.s0) / 1));
    for (let i = 0; i <= n; i++) {
      const s = z.s0 + ((z.s1 - z.s0) * i) / n;
      const gl = track.groundAt(s, MEDIAN_D - 1), gr = track.groundAt(s, MEDIAN_D + 1);
      const top = Math.max(gl ?? 0, gr ?? 0) + WALL_H;
      const bot = Math.min(gl ?? -0.8, gr ?? -0.8, 0) - 0.05;
      for (const [d, h] of [[-MEDIAN_HALF, bot], [-MEDIAN_HALF, top], [MEDIAN_HALF, top], [MEDIAN_HALF, bot]] as const) {
        const w = track.worldPoint(s, MEDIAN_D + d, h); pos.push(w.x, w.y, w.z);
      }
      const u = s / 4;
      uv.push(u, 1, u, 0, u, 0.05, u, 1);
      if (i > 0) {
        const b = i * 4, a = b - 4;
        idx.push(a, b, a + 1, a + 1, b, b + 1);         // left face
        idx.push(a + 1, b + 1, a + 2, a + 2, b + 1, b + 2); // top
        idx.push(a + 2, b + 2, a + 3, a + 3, b + 2, b + 3); // right face
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, medianMat); mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh);
    // striped nose + glowing cap at the split
    const nose = new THREE.Mesh(new THREE.CylinderGeometry(MEDIAN_HALF + 0.15, MEDIAN_HALF + 0.3, WALL_H + 0.4, 10), capMat);
    nose.position.y = (WALL_H + 0.4) / 2;
    const ng = new THREE.Group(); ng.add(nose); placeOnTrack(ng, track, z.s0, MEDIAN_D, 0); group.add(ng);

    // sign gantry: which way is which
    const risky = z.risky ?? 1;
    const g = new THREE.Group();
    const postMat = toon({ color: coastal ? 0x8f9aa2 : 0x24202e });
    for (const side of [-1, 0, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 8.4, 0.5), postMat);
      post.position.set(side * (side ? hw + 1.2 : 0) + MEDIAN_D * (side ? 0 : 1), 4.2, 0); post.castShadow = true; g.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 3, 0.6, 0.6), postMat); beam.position.y = 8.2; g.add(beam);
    for (const side of [-1, 1] as const) {
      const isRisky = side === risky;
      const tex = neonBoard(isRisky ? '⚡ JUMP · FAST' : 'SAFE · SLOW', isRisky ? (coastal ? '#f29a88' : '#ff2b6a') : (coastal ? '#7fc6bb' : '#2bf0a0'));
      const bw = hw - 2;
      const board = new THREE.Mesh(new THREE.BoxGeometry(bw, bw * 0.22, 0.3), registerGlow(toon({ map: tex, emissiveMap: tex, emissive: 0xffffff }), 0.55, 1.6));
      board.position.set(MEDIAN_D + side * (hw / 2 + 0.2), 7.1, 0); g.add(board);
    }
    placeOnTrack(g, track, Math.max(0, z.s0 - 25), 0, 0);
    group.add(g);
  }
}

/** Derby arena extras: solid end walls, floor markings, corner light towers. */
function addArena(group: THREE.Group, track: Track, wallTex: THREE.Texture) {
  const hw = track.halfWidth, L = track.length;
  const s0 = ARENA_MARGIN, s1 = L - ARENA_MARGIN;
  const coastal = P.id === 'coastal';
  const endMat = addDetail(toon({ map: wallTex, color: 0xffffff }), 'detail_concrete_wall', 5, 0.3);
  const stripe = registerGlow(toon({ color: P.hazard, emissive: P.hazard }), 0.5, 2.2);
  for (const s of [s0, s1]) {
    const g = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 1.2, 2.6, 1.2), endMat);
    wall.position.y = 1.3; wall.castShadow = true; wall.receiveShadow = true; g.add(wall);
    const st = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 1.3, 0.25, 1.3), stripe); st.position.y = 2.0; g.add(st);
    placeOnTrack(g, track, s, 0, 0);
    group.add(g);
  }
  // painted floor: centre circle, rings and a border
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  const ink = coastal ? 'rgba(242,154,136,0.75)' : 'rgba(255,43,214,0.7)';
  const ink2 = coastal ? 'rgba(127,198,187,0.8)' : 'rgba(43,240,255,0.7)';
  g.strokeStyle = ink; g.lineWidth = 10;
  for (const r of [120, 300, 470]) { g.beginPath(); g.arc(512, 512, r, 0, Math.PI * 2); g.stroke(); }
  g.strokeStyle = ink2; g.lineWidth = 6;
  g.beginPath(); g.moveTo(512, 20); g.lineTo(512, 1004); g.moveTo(20, 512); g.lineTo(1004, 512); g.stroke();
  g.fillStyle = ink; g.font = 'bold 120px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('DERBY', 512, 512);
  // hazard border
  for (let i = 0; i < 64; i++) { g.fillStyle = i % 2 ? '#f3c96a' : '#2a2a30'; g.fillRect(i * 16, 0, 16, 14); g.fillRect(i * 16, 1010, 16, 14); g.fillRect(0, i * 16, 14, 16); g.fillRect(1010, i * 16, 14, 16); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, s1 - s0), new THREE.MeshBasicMaterial({ map: tex, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }));
  const fg = new THREE.Group(); floor.rotation.x = -Math.PI / 2; floor.position.y = 0.04; fg.add(floor);
  placeOnTrack(fg, track, (s0 + s1) / 2, 0, 0);
  group.add(fg);
  // floodlight towers on the corners
  const poleMat = toon({ color: coastal ? 0x9aa6ae : 0x2a2838 });
  const lampMat = registerGlow(toon({ color: 0xfff0d0, emissive: 0xffe2b0 }), 0.3, 3.2);
  for (const s of [s0 - 4, s1 + 4]) for (const side of [-1, 1]) {
    const tg = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 26, 6), poleMat); pole.position.y = 13; pole.castShadow = true; tg.add(pole);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(5, 2.4, 1.2), lampMat); lamp.position.y = 26; tg.add(lamp);
    placeOnTrack(tg, track, s, side * (hw + 4), 0);
    tg.lookAt(track.worldPoint((s0 + s1) / 2, 0, 26).x, tg.position.y, track.worldPoint((s0 + s1) / 2, 0, 26).z);
    group.add(tg);
  }
}

function glowTex(assets: Assets, repeatY: number) {
  const t = assets.texture('texture.pillar.glow').clone();
  t.repeat.set(2, repeatY); t.needsUpdate = true;
  return t;
}

export { GROUND_Y };
