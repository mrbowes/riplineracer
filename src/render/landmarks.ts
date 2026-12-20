// City landmarks: stylized, original nods to each level's city (no real logos or
// exact replicas), plus weather. Built once per level by Environment.

import * as THREE from 'three';
import { Track } from '../sim/track';
import { GROUND_Y, placeOnTrack } from './trackMesh';
import { toon, outlineMaterial } from './materials';
import { registerGlow } from './lighting';

export interface LandmarkCtx {
  group: THREE.Group;
  track: Track;
  center: THREE.Vector3;
  extent: number;
  trackPts: THREE.Vector2[];
  /** areas buildings must stay out of */
  exclude: { x: number; z: number; r: number }[];
  /** things that animate (wheels, gondolas) */
  spinners: ((time: number) => void)[];
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Distance from (x, z) to the nearest track point. */
function trackDist(ctx: LandmarkCtx, x: number, z: number) {
  let best = Infinity;
  for (const p of ctx.trackPts) best = Math.min(best, Math.hypot(p.x - x, p.y - z));
  return best;
}

/** A spot roughly `dist` meters from the track, searching around the layout. */
function spotNear(ctx: LandmarkCtx, dist: number, seed: number, outside = true): THREE.Vector2 {
  let best = new THREE.Vector2(ctx.center.x, ctx.center.z), bestErr = Infinity;
  for (let i = 0; i < 48; i++) {
    const a = seed + (i / 48) * Math.PI * 2;
    for (const r of outside ? [ctx.extent + dist * 0.6, ctx.extent * 0.8, ctx.extent + dist] : [ctx.extent * 0.3, ctx.extent * 0.55]) {
      const x = ctx.center.x + Math.cos(a) * r, z = ctx.center.z + Math.sin(a) * r;
      const err = Math.abs(trackDist(ctx, x, z) - dist);
      if (err < bestErr) { bestErr = err; best = new THREE.Vector2(x, z); }
    }
    if (bestErr < 10) break;
  }
  return best;
}

/** Longest flat, straight, hazard-free stretch of track: [s0, s1]. */
export function longestStraight(track: Track): [number, number] {
  let best: [number, number] = [0, 0], start = -1;
  for (let s = 0; s <= track.length; s += 4) {
    const ok = s < track.length && Math.abs(track.curvatureAt(s)) < 0.0015 && Math.abs(track.slopeAt(s)) < 0.03
      && !track.featureAt(s) && !track.zoneAt(s, 'median') && track.frame(s).up.y > 0.97;
    if (ok && start < 0) start = s;
    if (!ok && start >= 0) { if (s - start > best[1] - best[0]) best = [start, s]; start = -1; }
  }
  return best;
}

function addOutlined(group: THREE.Group, mesh: THREE.Mesh, w = 0.04) {
  group.add(mesh);
  const ol = new THREE.Mesh(mesh.geometry, outlineMaterial(w, 0x1a1420));
  ol.position.copy(mesh.position); ol.rotation.copy(mesh.rotation); ol.scale.copy(mesh.scale);
  group.add(ol);
}

// ------------------------------------------------------------------ San Francisco
/** A long suspension bridge carrying the track over the bay, on the longest straight. */
function suspensionBridge(ctx: LandmarkCtx) {
  const tr = ctx.track, hw = tr.halfWidth;
  const [a, b] = longestStraight(tr);
  if (b - a < 200) return;
  const s0 = a + 10, s1 = b - 10, L = s1 - s0;
  const orange = toon({ color: 0xc4482e });
  const towerS = [s0 + L * 0.2, s0 + L * 0.8];
  const H = 80; // tower height above the deck
  for (const s of towerS) {
    const g = new THREE.Group();
    const roadY = tr.frame(s).pos.y;
    const legH = H + (roadY - GROUND_Y);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(3, legH, 4.5), orange);
      leg.position.set(side * (hw + 3), H - legH / 2, 0); leg.castShadow = true;
      addOutlined(g, leg);
    }
    for (const y of [H - 2, H * 0.62, H * 0.3]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 9, 3.2, 3.5), orange);
      beam.position.set(0, y, 0); addOutlined(g, beam);
    }
    placeOnTrack(g, tr, s, 0, 0);
    ctx.group.add(g);
  }
  // main cables + suspenders on both sides
  const cableMat = toon({ color: 0xb03c26 });
  const height = (s: number) => {
    const [t0, t1] = towerS;
    if (s <= t0) return 1.5 + (H - 1.5) * Math.pow((s - s0) / (t0 - s0), 1.6);
    if (s >= t1) return 1.5 + (H - 1.5) * Math.pow((s1 - s) / (s1 - t1), 1.6);
    const u = (s - t0) / (t1 - t0);
    return 6 + (H - 6) * (2 * u - 1) ** 2;
  };
  const susp: THREE.Matrix4[] = [];
  for (const side of [-1, 1]) {
    const pts: THREE.Vector3[] = [];
    for (let s = s0; s <= s1; s += 6) {
      const p = tr.worldPoint(s, side * (hw + 3), height(s));
      pts.push(V(p.x, p.y, p.z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    ctx.group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 3, 0.7, 6, false), cableMat));
    for (let s = s0 + 8; s < s1 - 4; s += 8) {
      const h = height(s);
      if (h < 4) continue;
      const top = tr.worldPoint(s, side * (hw + 3), h), bot = tr.worldPoint(s, side * (hw + 3), 1.4);
      const mid = V((top.x + bot.x) / 2, (top.y + bot.y) / 2, (top.z + bot.z) / 2);
      const m = new THREE.Matrix4().compose(mid, new THREE.Quaternion(), V(0.25, h - 1.4, 0.25));
      susp.push(m);
    }
  }
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), cableMat, susp.length);
  susp.forEach((m, i) => im.setMatrixAt(i, m));
  ctx.group.add(im);
  // keep buildings off the bridge approaches
  for (let s = s0; s <= s1; s += 40) { const p = tr.frame(s).pos; ctx.exclude.push({ x: p.x, z: p.z, r: 90 }); }
}

/** A tall, slender four-sided pyramid tower and a few rolling hills. */
function sfSkyline(ctx: LandmarkCtx) {
  const p = spotNear(ctx, 220, 2.2);
  const tower = new THREE.Mesh(new THREE.ConeGeometry(34, 260, 4, 1), toon({ color: 0xece6da }));
  tower.rotation.y = Math.PI / 4; tower.position.set(p.x, GROUND_Y + 130, p.y); tower.castShadow = true;
  addOutlined(ctx.group, tower, 0.6);
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.4, 40, 6), toon({ color: 0xd8d2c6 }));
  spire.position.set(p.x, GROUND_Y + 280, p.y); ctx.group.add(spire);
  ctx.exclude.push({ x: p.x, z: p.y, r: 60 });
  const hillMat = toon({ color: 0x9fb48a });
  for (let i = 0; i < 7; i++) {
    const q = spotNear(ctx, 500 + i * 90, i * 0.9 + 0.4);
    const r = 220 + (i % 3) * 90;
    const hill = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), hillMat);
    hill.scale.y = 0.35 + (i % 2) * 0.15; hill.position.set(q.x, GROUND_Y - 2, q.y); hill.receiveShadow = true;
    ctx.group.add(hill);
  }
}

// ------------------------------------------------------------------ Tokyo
/** Red and white lattice broadcast tower, plus a snow-capped volcano on the horizon. */
function latticeTower(ctx: LandmarkCtx) {
  const p = spotNear(ctx, 180, 0.6);
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
  const g = cv.getContext('2d')!;
  g.clearRect(0, 0, 64, 64); g.strokeStyle = '#fff'; g.lineWidth = 5;
  g.strokeRect(0, 0, 64, 64); g.beginPath(); g.moveTo(0, 0); g.lineTo(64, 64); g.moveTo(64, 0); g.lineTo(0, 64); g.stroke();
  const lattice = new THREE.CanvasTexture(cv); lattice.wrapS = lattice.wrapT = THREE.RepeatWrapping;
  const segs = 8, H = 300;
  for (let i = 0; i < segs; i++) {
    const y0 = (i / segs) * H, y1 = ((i + 1) / segs) * H;
    const r0 = 40 * Math.pow(1 - i / segs, 1.6) + 3, r1 = 40 * Math.pow(1 - (i + 1) / segs, 1.6) + 3;
    const tex = lattice.clone(); tex.repeat.set(6, 3); tex.needsUpdate = true;
    const mat = registerGlow(toon({ color: i % 2 ? 0xf2efe8 : 0xe0462e, map: tex, alphaTest: 0.5, side: THREE.DoubleSide, emissive: i % 2 ? 0xfff2d0 : 0xff6040 }), 0, 0.5);
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, y1 - y0, 4, 1, true), mat);
    seg.rotation.y = Math.PI / 4; seg.position.set(p.x, GROUND_Y + (y0 + y1) / 2, p.y);
    ctx.group.add(seg);
  }
  const deckMat = registerGlow(toon({ color: 0xf2efe8, emissive: 0xfff2c0 }), 0.05, 1.2);
  for (const [y, r] of [[H * 0.42, 16], [H * 0.7, 9]] as const) {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(r * 2, 10, r * 2), deckMat);
    deck.position.set(p.x, GROUND_Y + y, p.y); addOutlined(ctx.group, deck, 0.3);
  }
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.5, 60, 6), toon({ color: 0xe0462e }));
  ant.position.set(p.x, GROUND_Y + H + 30, p.y); ctx.group.add(ant);
  ctx.exclude.push({ x: p.x, z: p.y, r: 70 });

  // volcano on the horizon (no fog so it reads as a silhouette)
  const far = spotNear(ctx, 2600, 3.6);
  const mtn = new THREE.Mesh(new THREE.ConeGeometry(1500, 900, 48, 1, true), new THREE.MeshBasicMaterial({ color: 0x5d6b88, fog: false }));
  mtn.position.set(far.x, GROUND_Y + 450 - 120, far.y); ctx.group.add(mtn);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(420, 252, 48, 1, true), new THREE.MeshBasicMaterial({ color: 0xeef2f8, fog: false }));
  cap.position.set(far.x, GROUND_Y + 900 - 120 - 126, far.y); ctx.group.add(cap);
}

// ------------------------------------------------------------------ London
/** Big observation wheel by the river, slowly turning. */
function observationWheel(ctx: LandmarkCtx, near: THREE.Vector2) {
  const R = 58, cy = GROUND_Y + R + 12;
  const root = new THREE.Group(); root.position.set(near.x, cy, near.y);
  const wheel = new THREE.Group();
  const white = toon({ color: 0xf0f2f4 });
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(R, 1.1, 6, 96), white));
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(R - 4, 0.5, 4, 96), white));
  for (let i = 0; i < 16; i++) {
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, R * 2, 4), white);
    sp.rotation.z = (i / 16) * Math.PI; wheel.add(sp);
  }
  const podMat = registerGlow(toon({ color: 0xcfe3ee, emissive: 0xbfe8ff }), 0.1, 1.4);
  const pods = new THREE.InstancedMesh(new THREE.SphereGeometry(2.6, 10, 8), podMat, 32);
  const m = new THREE.Matrix4();
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    m.makeScale(1, 0.8, 1.6).setPosition(Math.cos(a) * (R + 2.5), Math.sin(a) * (R + 2.5), 0);
    pods.setMatrixAt(i, m);
  }
  wheel.add(pods);
  root.add(wheel);
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.4, R + 14, 6), white);
    leg.position.set(side * 10, -(R + 12) / 2, 6); leg.rotation.z = side * 0.17; root.add(leg);
  }
  root.lookAt(ctx.center.x, cy, ctx.center.z);
  ctx.group.add(root);
  ctx.spinners.push((t) => { wheel.rotation.z = t * 0.02; });
  ctx.exclude.push({ x: near.x, z: near.y, r: 80 });
}

function clockFace(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2b2a26'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#f4ecd0'; g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#2b2a26'; g.lineWidth = 3;
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.beginPath(); g.moveTo(64 + Math.cos(a) * 42, 64 + Math.sin(a) * 42); g.lineTo(64 + Math.cos(a) * 50, 64 + Math.sin(a) * 50); g.stroke(); }
  g.lineWidth = 5; g.beginPath(); g.moveTo(64, 64); g.lineTo(64, 30); g.moveTo(64, 64); g.lineTo(88, 70); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** A gothic clock tower beside a long, low riverside hall. */
function clockTower(ctx: LandmarkCtx, near: THREE.Vector2, angle: number) {
  const stone = toon({ color: 0xc9b98e });
  const g = new THREE.Group(); g.position.set(near.x, GROUND_Y, near.y); g.rotation.y = angle;
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(14, 96, 14), stone); shaft.position.y = 48; addOutlined(g, shaft, 0.15);
  const top = new THREE.Mesh(new THREE.BoxGeometry(17, 18, 17), stone); top.position.y = 105; addOutlined(g, top, 0.15);
  const faceMat = registerGlow(toon({ map: clockFace(), emissiveMap: clockFace(), emissive: 0xfff0c0 }), 0.05, 1.3);
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), faceMat);
    const a = (i / 4) * Math.PI * 2;
    f.position.set(Math.sin(a) * 8.6, 105, Math.cos(a) * 8.6); f.rotation.y = a; g.add(f);
  }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(11, 36, 4), toon({ color: 0x4d5a52 }));
  roof.position.y = 132; roof.rotation.y = Math.PI / 4; addOutlined(g, roof, 0.15);
  const hall = new THREE.Mesh(new THREE.BoxGeometry(220, 28, 34), stone); hall.position.set(130, 14, 0); addOutlined(g, hall, 0.2);
  for (let i = 0; i < 9; i++) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(5, 14, 5), stone); t.position.set(30 + i * 25, 35, 15); g.add(t);
    const t2 = t.clone(); t2.position.z = -15; g.add(t2);
  }
  const far = new THREE.Mesh(new THREE.BoxGeometry(22, 70, 22), stone); far.position.set(250, 35, 0); addOutlined(g, far, 0.15);
  ctx.group.add(g);
  const wp = new THREE.Vector3(130, 0, 0).applyAxisAngle(V(0, 1, 0), angle);
  ctx.exclude.push({ x: near.x, z: near.y, r: 40 }, { x: near.x + wp.x, z: near.y + wp.z, r: 140 });
}

/** The river passes under the track's big jump; wheel and tower stand on its banks. */
function london(ctx: LandmarkCtx) {
  const tr = ctx.track;
  const gap = tr.features.find((f) => f.type === 'gap' && !f.lane) ?? tr.features.find((f) => f.type === 'gap');
  const sMid = gap ? (gap.s0 + gap.s1) / 2 : 0;
  const f = tr.frame(sMid);
  const along = V(f.right.x, 0, f.right.z).normalize(); // river flows across the track
  const across = V(f.tan.x, 0, f.tan.z).normalize();
  const width = 90;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(width, 5000),
    registerGlow(toon({ color: 0x546f7c, emissive: 0x2a3d48 }), 0.2, 0.6));
  water.rotation.x = -Math.PI / 2;
  water.rotation.z = -Math.atan2(along.x, along.z);
  water.position.set(f.pos.x, GROUND_Y + 0.6, f.pos.z);
  ctx.group.add(water);
  for (let k = -2500; k <= 2500; k += 60) {
    const x = f.pos.x + along.x * k, z = f.pos.z + along.z * k;
    ctx.exclude.push({ x, z, r: width / 2 + 10 });
  }
  const bank = (k: number, side: number) => new THREE.Vector2(f.pos.x + along.x * k + across.x * side * (width / 2 + 70), f.pos.z + along.z * k + across.z * side * (width / 2 + 70));
  observationWheel(ctx, bank(260, 1));
  clockTower(ctx, bank(-320, -1), Math.atan2(along.x, along.z) + Math.PI / 2);
}

// ------------------------------------------------------------------ Rio
function rio(ctx: LandmarkCtx) {
  const granite = toon({ color: 0x6f7a6a });
  const green = toon({ color: 0x4f7d4a });
  // two rounded granite domes with a cable car between them
  const a = spotNear(ctx, 420, 1.2), b = spotNear(ctx, 700, 1.45);
  const domes: THREE.Vector3[] = [];
  for (const [p, r, h] of [[a, 70, 160], [b, 110, 260]] as const) {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), granite);
    dome.scale.y = h / r; dome.position.set(p.x, GROUND_Y + h * 0.35, p.y); dome.castShadow = true;
    addOutlined(ctx.group, dome, 0.6);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(r * 1.02, 24, 8, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38), green);
    cap.scale.y = h / r; cap.position.copy(dome.position); ctx.group.add(cap);
    domes.push(V(p.x, GROUND_Y + h * 1.32, p.y));
    ctx.exclude.push({ x: p.x, z: p.y, r: r + 30 });
  }
  const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(domes[0], domes[1]), 4, 0.4, 4), toon({ color: 0x333333 }));
  ctx.group.add(cable);
  const car = new THREE.Mesh(new THREE.BoxGeometry(6, 5, 6), registerGlow(toon({ color: 0xf2d24a, emissive: 0xffe070 }), 0.1, 1.2));
  ctx.group.add(car);
  ctx.spinners.push((t) => { const u = (Math.sin(t * 0.05) + 1) / 2; car.position.lerpVectors(domes[0], domes[1], u).y -= 5; });

  // the big peak with a statue standing on top, arms open
  const pk = spotNear(ctx, 900, 4.2);
  const peak = new THREE.Mesh(new THREE.ConeGeometry(340, 520, 9, 1), green);
  peak.position.set(pk.x, GROUND_Y + 260, pk.y); peak.castShadow = true; ctx.group.add(peak);
  const statueMat = registerGlow(toon({ color: 0xf4f1ea, emissive: 0xfff4dc }), 0, 0.9);
  const sg = new THREE.Group(); sg.position.set(pk.x, GROUND_Y + 520, pk.y);
  const base = new THREE.Mesh(new THREE.BoxGeometry(14, 10, 14), statueMat); base.position.y = 5; sg.add(base);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 6, 34, 8), statueMat); body.position.y = 27; sg.add(body);
  const arms = new THREE.Mesh(new THREE.BoxGeometry(34, 3.6, 3.6), statueMat); arms.position.y = 38; sg.add(arms);
  const head = new THREE.Mesh(new THREE.SphereGeometry(3, 10, 8), statueMat); head.position.y = 47; sg.add(head);
  sg.lookAt(ctx.center.x, sg.position.y, ctx.center.z);
  ctx.group.add(sg);
  ctx.exclude.push({ x: pk.x, z: pk.y, r: 360 });

  // hillside of small bright houses
  const hc = spotNear(ctx, 260, 5.4);
  const hill = new THREE.Mesh(new THREE.SphereGeometry(230, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), green);
  hill.scale.y = 0.55; hill.position.set(hc.x, GROUND_Y - 1, hc.y); ctx.group.add(hill);
  const cols = [0xf2a65a, 0xe45d5d, 0x58b4d1, 0xf4dd6a, 0x8ad07a, 0xf2f0ea, 0xd98fd0];
  const N = 420;
  const houses = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), toon({ color: 0xffffff }), N);
  const m = new THREE.Matrix4(), col = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const ang = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 215;
    const y = 0.55 * Math.sqrt(Math.max(0, 230 * 230 - r * r));
    const w = 5 + Math.random() * 6, h = 4 + Math.random() * 7;
    m.compose(V(hc.x + Math.cos(ang) * r, GROUND_Y + y + h / 2 - 1, hc.y + Math.sin(ang) * r), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.random() * 3), V(w, h, w * (0.8 + Math.random() * 0.4)));
    houses.setMatrixAt(i, m); houses.setColorAt(i, col.setHex(cols[i % cols.length]));
  }
  houses.castShadow = true;
  ctx.group.add(houses);
  ctx.exclude.push({ x: hc.x, z: hc.y, r: 240 });

  // beach along the longest straight
  const [s0, s1] = longestStraight(ctx.track);
  if (s1 - s0 > 120) {
    const sand = toon({ color: 0xf1dcae });
    for (let s = s0; s < s1; s += 30) {
      const f = ctx.track.frame(s);
      const off = ctx.track.halfWidth + 45;
      const p = V(f.pos.x + f.right.x * off, GROUND_Y + 0.4, f.pos.z + f.right.z * off);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(60, 1, 34), sand);
      strip.position.copy(p); strip.rotation.y = Math.atan2(f.tan.x, f.tan.z); ctx.group.add(strip);
      ctx.exclude.push({ x: p.x, z: p.z, r: 70 });
    }
  }
}

export function buildLandmarks(city: string, ctx: LandmarkCtx) {
  if (city === 'sf') { suspensionBridge(ctx); sfSkyline(ctx); }
  if (city === 'tokyo') latticeTower(ctx);
  if (city === 'london') london(ctx);
  if (city === 'rio') rio(ctx);
}

/** Streaks of rain falling around the camera. */
export class Rain {
  readonly lines: THREE.LineSegments;
  private pos: Float32Array;
  private readonly N = 1400;
  constructor(group: THREE.Group) {
    this.pos = new Float32Array(this.N * 6);
    for (let i = 0; i < this.N; i++) this.reset(i, Math.random() * 70 - 35);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xc8d6e4, transparent: true, opacity: 0.38, depthWrite: false, fog: false }));
    this.lines.frustumCulled = false;
    group.add(this.lines);
  }
  private reset(i: number, y: number) {
    const x = (Math.random() - 0.5) * 140, z = (Math.random() - 0.5) * 140;
    this.pos.set([x, y, z, x + 0.25, y + 2.2, z + 0.1], i * 6);
  }
  update(dt: number, cam: THREE.Vector3) {
    this.lines.position.copy(cam);
    const fall = 46 * dt;
    for (let i = 0; i < this.N; i++) {
      const o = i * 6;
      this.pos[o + 1] -= fall; this.pos[o + 4] -= fall;
      this.pos[o] -= fall * 0.1; this.pos[o + 3] -= fall * 0.1;
      if (this.pos[o + 1] < -35) this.reset(i, 35);
    }
    (this.lines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }
}
