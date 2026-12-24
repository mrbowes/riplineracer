// Built-in placeholder art. Every placeholder is generated in code so the game
// runs with zero art files; drop real files in public/assets to replace them.
//
// Model conventions (also used by real .glb files you supply):
//   * model faces -Z, +Y up, origin at ground level between the wheels, 1 unit = 1 m
//   * material named "paint"  -> tinted with the player's bike color
//   * material named "glow"   -> emissive accent, tinted with the player's color
//   * objects named "wheel_front" / "wheel_rear" -> spun around their local X axis
//   * object named "rider_mount" (optional) -> where the rider sits

import * as THREE from 'three';
import { P } from './palette';
import { toon } from './materials';

const PX = (tex: THREE.Texture) => {
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapNearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
};

/** Smooth, high-res surface texture (mipmapped, anisotropic). */
const HI = (tex: THREE.Texture) => {
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
};

/** Tiny seeded RNG so generated art is stable between loads. */
export const srng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')!] as const;
};

// ------------------------------------------------------------------ textures
export function makeTexture(name: string): THREE.Texture {
  switch (name) {
    case 'tex:road': {
      // asphalt with grain, patches, cracks, skid marks and crisp painted lines
      const S = 256, r = srng(7);
      const [c, g] = canvas(S, S);
      g.fillStyle = P.road.base; g.fillRect(0, 0, S, S);
      for (let i = 0; i < 9; i++) { g.globalAlpha = 0.35; g.fillStyle = P.road.panel; g.fillRect(r() * S, r() * S, 20 + r() * 60, 14 + r() * 40); }
      g.globalAlpha = 1;
      for (let i = 0; i < 3500; i++) { g.fillStyle = r() < 0.5 ? P.road.speck[0] : P.road.speck[1]; g.fillRect(r() * S, r() * S, 1 + (r() < 0.2 ? 1 : 0), 1); }
      g.strokeStyle = 'rgba(0,0,0,0.14)'; g.lineWidth = 1;
      for (let k = 0; k < 5; k++) {
        let x = 20 + r() * 216, y = r() * S; g.beginPath(); g.moveTo(x, y);
        for (let j = 0; j < 8; j++) { x += (r() - 0.5) * 14; y += 4 + r() * 8; g.lineTo(x, y); }
        g.stroke();
      }
      g.strokeStyle = 'rgba(20,10,10,0.1)'; g.lineWidth = 4;
      for (let k = 0; k < 2; k++) { const x = 60 + r() * 140; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 20, 80, x - 25, 170, x + 10, S); g.stroke(); }
      g.fillStyle = P.road.edge; g.fillRect(0, 0, 7, S); g.fillRect(S - 7, 0, 7, S);
      g.fillStyle = P.road.lane; g.fillRect(84, 0, 5, 110); g.fillRect(168, 0, 5, 110);
      return HI(new THREE.CanvasTexture(c));
    }
    case 'tex:wall': {
      // concrete jersey barrier: seams, grime, a color stripe and reflectors
      const r = srng(11);
      const [c, g] = canvas(128, 64);
      g.fillStyle = P.wall.base; g.fillRect(0, 0, 128, 64);
      for (let i = 0; i < 700; i++) { g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)'; g.fillRect(r() * 128, r() * 64, 2, 1); }
      const grad = g.createLinearGradient(0, 30, 0, 64); grad.addColorStop(0, 'rgba(0,0,0,0)'); grad.addColorStop(1, 'rgba(0,0,0,0.35)');
      g.fillStyle = grad; g.fillRect(0, 30, 128, 34);
      g.fillStyle = 'rgba(0,0,0,0.3)'; for (let x = 0; x < 128; x += 64) g.fillRect(x, 0, 2, 64);
      g.fillStyle = P.wall.top; g.fillRect(0, 2, 128, 7);
      g.fillStyle = P.wall.slats; g.fillRect(0, 12, 128, 3);
      g.fillStyle = '#ffd27a'; for (let x = 30; x < 128; x += 64) g.fillRect(x, 22, 5, 5);
      return HI(new THREE.CanvasTexture(c));
    }
    case 'tex:pillar': {
      const r = srng(5);
      const [c, g] = canvas(64, 256);
      g.fillStyle = P.pillar.base; g.fillRect(0, 0, 64, 256);
      g.fillStyle = P.pillar.shade; g.fillRect(0, 0, 14, 256);
      for (let i = 0; i < 500; i++) { g.fillStyle = 'rgba(0,0,0,0.07)'; g.fillRect(r() * 64, r() * 256, 2, 2); }
      for (let y = 0; y < 256; y += 64) { g.fillStyle = P.pillar.band; g.fillRect(0, y, 64, 22); g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, y + 20, 64, 2); }
      for (let y = 40; y < 256; y += 64) { g.fillStyle = P.pillar.dot; g.fillRect(26, y, 12, 6); }
      return HI(new THREE.CanvasTexture(c));
    }
    case 'tex:tunnel': {
      // u = around the tube (0.75 = floor), v = along it. Mostly see-through glass.
      const [c, g] = canvas(256, 64);
      g.clearRect(0, 0, 256, 64);
      g.fillStyle = P.tunnel.glass; g.fillRect(0, 0, 256, 64);
      g.fillStyle = P.tunnel.seams;
      for (let x = 0; x < 256; x += 16) g.fillRect(x, 0, 1, 64);     // panel seams
      g.fillRect(0, 0, 256, 1);
      g.fillStyle = P.tunnel.guide;
      g.fillRect(190, 0, 4, 30);                                     // dashed floor guide (u=0.75)
      g.fillStyle = P.tunnel.rails;
      g.fillRect(0, 0, 1, 64); g.fillRect(127, 0, 2, 64); g.fillRect(63, 0, 1, 64); // side + ceiling rails
      return PX(new THREE.CanvasTexture(c));
    }
    // ---- glow maps: black except the parts that light up at night ----
    case 'tex:road:glow': {
      const S = 256;
      const [c, g] = canvas(S, S);
      g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
      g.fillStyle = P.id === 'coastal' ? '#9fe8ff' : P.road.edge; g.fillRect(0, 0, 7, S); g.fillRect(S - 7, 0, 7, S);
      g.fillStyle = P.id === 'coastal' ? '#ffb0a0' : P.road.lane; g.fillRect(84, 0, 5, 110); g.fillRect(168, 0, 5, 110);
      return HI(new THREE.CanvasTexture(c));
    }
    case 'tex:wall:glow': {
      const [c, g] = canvas(128, 64);
      g.fillStyle = '#000'; g.fillRect(0, 0, 128, 64);
      g.fillStyle = P.wall.top; g.fillRect(0, 2, 128, 7);
      g.fillStyle = '#ffd27a'; for (let x = 30; x < 128; x += 64) g.fillRect(x, 22, 5, 5);
      return HI(new THREE.CanvasTexture(c));
    }
    case 'tex:pillar:glow': {
      const [c, g] = canvas(64, 256);
      g.fillStyle = '#000'; g.fillRect(0, 0, 64, 256);
      for (let y = 0; y < 256; y += 64) { g.fillStyle = P.pillar.band; g.fillRect(0, y + 8, 64, 5); }
      for (let y = 40; y < 256; y += 64) { g.fillStyle = '#fff6d0'; g.fillRect(26, y, 12, 6); }
      return HI(new THREE.CanvasTexture(c));
    }
    case 'tex:windows:glow': {
      // lit windows on the same grid as the facade (64x128, 8px floors)
      const r = srng(23);
      const [c, g] = canvas(64, 128);
      g.fillStyle = '#000'; g.fillRect(0, 0, 64, 128);
      const cols = P.id === 'coastal' ? ['#ffd88a', '#ffe9b0', '#ffc07a', '#bfe8ff'] : ['#ffcf6b', '#6bf3ff', '#ff6bd9', '#a98bff', '#ffe0a0'];
      for (let y = 2; y < 128; y += 8) for (let x = 3; x < 64; x += 6) {
        if (r() < 0.42) { g.fillStyle = cols[(r() * cols.length) | 0]; g.fillRect(x, y, 4, 5); }
      }
      return HI(new THREE.CanvasTexture(c));
    }
    case 'tex:windows': {
      // facade: floor bands, window grid with mullions, a few blinds drawn
      const r = srng(23);
      const [c, g] = canvas(64, 128);
      const day = P.id === 'coastal';
      g.fillStyle = day ? '#f2e8dc' : '#141024'; g.fillRect(0, 0, 64, 128);
      for (let y = 2; y < 128; y += 8) {
        g.fillStyle = day ? '#e0d4c4' : '#0a0814'; g.fillRect(0, y - 2, 64, 1);
        for (let x = 3; x < 64; x += 6) {
          const blind = r() < 0.25;
          g.fillStyle = day ? (blind ? '#e8dccb' : r() < 0.5 ? '#9cc0d4' : '#b6d2e0') : (blind ? '#2a2236' : r() < 0.5 ? '#1c2440' : '#242c4a');
          g.fillRect(x, y, 4, 5);
          g.fillStyle = day ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.08)'; g.fillRect(x, y, 1, 5);
        }
      }
      return HI(new THREE.CanvasTexture(c));
    }
  }
  const [c, g] = canvas(8, 8);
  g.fillStyle = '#ff00ff'; g.fillRect(0, 0, 8, 8); g.fillStyle = '#000'; g.fillRect(0, 0, 4, 4); g.fillRect(4, 4, 4, 4);
  return PX(new THREE.CanvasTexture(c));
}

// ------------------------------------------------------------------ sprites
export function makeSprite(name: string): THREE.Texture {
  const parts = name.split(':');
  const kind = parts[1];
  if (kind === 'sign') {
    const text = parts[2] ?? 'RIP';
    const [c, g] = canvas(64, 32);
    g.fillStyle = P.sign.bg; g.fillRect(2, 2, 60, 26);
    g.strokeStyle = P.sign.border; g.lineWidth = 2; g.strokeRect(3, 3, 58, 24);
    g.fillStyle = P.sign.text; g.font = 'bold 14px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 32, 16);
    g.fillStyle = P.sign.post; g.fillRect(30, 28, 4, 4);
    return PX(new THREE.CanvasTexture(c));
  }
  if (kind === 'pylon') {
    const [c, g] = canvas(16, 48);
    g.fillStyle = P.pylon.post; g.fillRect(6, 8, 4, 40);
    g.fillStyle = P.pylon.lamp; g.fillRect(4, 0, 8, 8);
    g.fillStyle = P.pylon.core; g.fillRect(6, 2, 4, 4);
    g.fillStyle = P.pylon.lamp; for (let y = 14; y < 48; y += 10) g.fillRect(5, y, 6, 2);
    return PX(new THREE.CanvasTexture(c));
  }
  if (kind === 'palm') {
    const [c, g] = canvas(32, 48);
    g.fillStyle = P.palm.trunk;
    for (let y = 16; y < 48; y += 3) g.fillRect(15, y, 2, 2);
    g.fillStyle = P.palm.fronds;
    const fronds = [[-12, 4], [12, 4], [-9, -4], [9, -4], [0, -8]];
    for (const [fx, fy] of fronds) for (let t = 0; t <= 1; t += 0.08) g.fillRect(16 + fx * t, 16 + fy * t + 6 * t * t, 2, 2);
    return PX(new THREE.CanvasTexture(c));
  }
  if (kind === 'ship') {
    const [c, g] = canvas(48, 16);
    g.fillStyle = P.ship.hull; g.fillRect(6, 6, 36, 6);
    g.fillStyle = P.ship.top; g.fillRect(14, 3, 18, 4);
    g.fillStyle = P.ship.window; g.fillRect(16, 4, 10, 2);
    g.fillStyle = P.ship.engine; g.fillRect(2, 7, 4, 4);
    g.fillStyle = '#fff'; g.fillRect(42, 8, 2, 2);
    return PX(new THREE.CanvasTexture(c));
  }
  if (kind === 'blimp') {
    const [c, g] = canvas(64, 24);
    g.fillStyle = P.blimp.body; g.beginPath(); g.ellipse(32, 12, 30, 10, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = P.blimp.panel; g.fillRect(14, 7, 36, 10);
    g.fillStyle = P.blimp.text; g.font = 'bold 9px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(P.id === 'coastal' ? 'SURF CLUB' : 'BUY CHROME', 32, 12);
    return PX(new THREE.CanvasTexture(c));
  }
  if (kind === 'cloud') {
    // soft blocky cloud bank, built from overlapping rectangles like a painted sky
    const [c, g] = canvas(96, 48);
    const cols = P.cloud;
    const blocks = 26;
    for (let i = 0; i < blocks; i++) {
      const w = 14 + Math.random() * 30, h = 6 + Math.random() * 14;
      const x = 4 + Math.random() * (92 - w), y = 10 + Math.random() * (34 - h) + (Math.abs(x + w / 2 - 48) / 48) * 8;
      g.globalAlpha = 0.85;
      g.fillStyle = cols[i % cols.length];
      g.fillRect(x | 0, y | 0, w | 0, h | 0);
    }
    g.globalAlpha = 1;
    return PX(new THREE.CanvasTexture(c));
  }
  if (kind === 'fish') {
    const [c, g] = canvas(32, 32);
    const cols = P.fish;
    for (let i = 0; i < 7; i++) {
      const x = 3 + (i * 11) % 24, y = 4 + (i * 7) % 24;
      g.fillStyle = cols[i % 3];
      g.fillRect(x, y, 5, 3); g.fillRect(x + 5, y - 1, 2, 5);
      g.fillStyle = '#334'; g.fillRect(x + 1, y + 1, 1, 1);
    }
    return PX(new THREE.CanvasTexture(c));
  }
  if (kind === 'whale') {
    const [c, g] = canvas(64, 24);
    g.fillStyle = '#1d4a66'; g.beginPath(); g.ellipse(28, 12, 24, 8, 0, 0, Math.PI * 2); g.fill();
    g.fillRect(48, 6, 8, 4); g.fillRect(48, 14, 8, 4);
    g.fillStyle = '#2e6f8e'; g.fillRect(10, 13, 30, 3);
    g.fillStyle = '#9ff'; g.fillRect(10, 9, 2, 2);
    for (let x = 14; x < 40; x += 6) { g.fillStyle = '#6bf3ff'; g.fillRect(x, 6, 2, 1); }
    return PX(new THREE.CanvasTexture(c));
  }
  if (kind === 'kelp') {
    const [c, g] = canvas(16, 64);
    for (let y = 0; y < 64; y++) {
      const x = 7 + Math.round(Math.sin(y / 6) * 3);
      g.fillStyle = y % 9 === 0 ? P.kelp.tip : P.kelp.stem; g.fillRect(x, y, 3, 1);
      if (y % 7 === 3) { g.fillStyle = P.kelp.leaf; g.fillRect(x + (y % 14 ? 3 : -3), y, 3, 2); }
    }
    return PX(new THREE.CanvasTexture(c));
  }
  if (kind === 'loot') {
    const [c, g] = canvas(16, 16);
    const col = parts[2] === 'health' ? P.loot.health : P.loot.speed;
    g.fillStyle = col;
    if (parts[2] === 'health') { g.fillRect(6, 2, 4, 12); g.fillRect(2, 6, 12, 4); }
    else { g.beginPath(); g.moveTo(9, 1); g.lineTo(3, 9); g.lineTo(8, 9); g.lineTo(6, 15); g.lineTo(13, 6); g.lineTo(8, 6); g.closePath(); g.fill(); }
    return PX(new THREE.CanvasTexture(c));
  }
  return makeTexture('missing');
}

/** Text label sprite (name tags, holo billboards). */
export function makeLabel(text: string, color = '#ffffff', bg = P.labelBg): THREE.Texture {
  const [c, g] = canvas(128, 24);
  g.font = 'bold 14px monospace';
  g.fillStyle = bg; g.fillRect(0, 0, 128, 24);
  g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 64, 12);
  return PX(new THREE.CanvasTexture(c));
}

// ------------------------------------------------------------------ models
const mat = (name: string, color: number, opts: THREE.MeshStandardMaterialParameters = {}) => {
  const m = toon({ color, ...opts });
  m.name = name;
  return m;
};

function wheel(radius: number, name: string, glow: THREE.Material, tireMat: THREE.Material, hubMat: THREE.Material) {
  const g = new THREE.Group(); g.name = name;
  // fat tire, dark disc rim, hubless glow ring
  const tire = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.74, radius * 0.3, 10, 28), tireMat);
  tire.rotation.y = Math.PI / 2;
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.52, radius * 0.52, radius * 0.5, 24), hubMat);
  rim.rotation.z = Math.PI / 2;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.56, radius * 0.045, 6, 28), glow);
  ring.rotation.y = Math.PI / 2;
  g.add(tire, rim);
  for (const side of [-1, 1]) {
    const r2 = ring.clone(); r2.position.x = side * radius * 0.26; g.add(r2);
  }
  // spokes/slots so the spin reads
  for (let i = 0; i < 3; i++) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.52, radius * 0.9, radius * 0.12), tireMat);
    sp.rotation.x = (i * Math.PI) / 3;
    g.add(sp);
  }
  return g;
}

/**
 * Futuristic full-fairing sport bike: long low body, big rounded front cowl with
 * a dark canopy, fat wheels with glowing hubless rims and a rounded tail pod.
 * 'starter' is the plain primer version.
 */
export function makeBike(style: string): THREE.Group {
  const starter = style !== 'bike:cruiser';
  const root = new THREE.Group();
  const paint = mat('paint', starter ? 0x8d8a84 : 0xd8302a);
  const glow = mat('glow', 0x19e6ff, { emissive: 0x19e6ff, emissiveIntensity: starter ? 1.3 : 2.2 });
  const dark = mat('dark', 0x1c1822);
  const metal = mat('chrome', starter ? 0x6d6a66 : 0xbfc4cc);
  const glass = mat('glass', 0x1a2438, { emissive: 0x0a1830, emissiveIntensity: 0.4 });
  const light = mat('headlight', 0xffffff, { emissive: 0xfff3d4, emissiveIntensity: 3 });
  const tail = mat('taillight', 0xff2030, { emissive: 0xff2030, emissiveIntensity: 3 });

  const fr = 0.46, rr = 0.5;
  const wf = wheel(fr, 'wheel_front', glow, dark, metal); wf.position.set(0, fr, -1.25);
  const wr = wheel(rr, 'wheel_rear', glow, dark, metal); wr.position.set(0, rr, 1.0);
  root.add(wf, wr);

  // main body (capsule along Z) + belly pan
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 1.25, 6, 14), paint);
  body.rotation.x = Math.PI / 2; body.scale.set(1.25, 1, 0.95); body.position.set(0, 0.72, 0.05);
  root.add(body);
  const belly = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 1.5), dark); belly.position.set(0, 0.46, 0.05); root.add(belly);
  // big rounded front cowl + canopy
  const cowl = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 14), paint);
  cowl.scale.set(0.95, 0.9, 1.55); cowl.position.set(0, 0.86, -0.78); cowl.name = 'cowl'; root.add(cowl);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), glass);
  canopy.scale.set(0.9, 0.75, 1.45); canopy.position.set(0, 1.02, -0.62); canopy.rotation.x = -0.18; root.add(canopy);
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.3), dark); nose.position.set(0, 0.68, -1.5); root.add(nose);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), light); head.scale.set(1.6, 0.8, 0.6); head.position.set(0, 0.86, -1.55); root.add(head);
  // front fender hugging the wheel
  const fender = new THREE.Mesh(new THREE.TorusGeometry(fr + 0.06, 0.07, 6, 16, Math.PI * 0.9), paint);
  fender.rotation.y = Math.PI / 2; fender.rotation.x = Math.PI * 0.08; fender.position.set(0, fr, -1.25); root.add(fender);
  // seat + rounded tail pod with a light bar
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 0.62), dark); seat.position.set(0, 1.02, 0.3); root.add(seat);
  const tailPod = new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 10), paint);
  tailPod.scale.set(1.05, 0.75, 1.3); tailPod.position.set(0, 0.95, 0.85); root.add(tailPod);
  const tl = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.06), tail); tl.name = 'taillight'; tl.position.set(0, 1.0, 1.36); root.add(tl);
  // side intakes, swingarm and glow stripes
  for (const side of [-1, 1]) {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.5), dark); intake.position.set(side * 0.39, 0.72, -0.55); root.add(intake);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.95), metal); arm.position.set(side * 0.27, 0.5, 0.62); arm.rotation.x = 0.06; root.add(arm);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.035, 1.5), glow); stripe.position.set(side * 0.38, 0.58, 0.0); root.add(stripe);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.34, 6), metal);
    bar.position.set(side * 0.26, 1.08, -0.42); bar.rotation.z = side * 1.2; root.add(bar);
  }
  // two-tone side panels: a darker lower fairing under the glow stripe
  const lower = mat('paint_dark', starter ? 0x5e5b57 : 0x2a1c24);
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.2, 1.15), lower);
    panel.position.set(side * 0.37, 0.6, 0.02);
    root.add(panel);
  }
  const mount = new THREE.Object3D(); mount.name = 'rider_mount'; mount.position.set(0, 1.02, 0.25); root.add(mount);
  return root;
}

/** Rider tucked low over the cowl. Starts in a plain white tee. Materials: "jacket", "helmet", "pants". */
export function makeRider(): THREE.Group {
  const root = new THREE.Group();
  const shirt = mat('jacket', 0xf2f2f2);
  const skin = mat('skin', 0xc99a7a);
  const pants = mat('pants', 0x2d3f66);
  const helmet = mat('helmet', 0x24222c);
  const visor = mat('visor', 0x7fe8ff, { emissive: 0x3fc8ff, emissiveIntensity: 1.2 });
  const boots = mat('boots', 0x15121a);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.26), shirt);
  torso.position.set(0, 0.22, -0.12); torso.rotation.x = -0.95; root.add(torso);
  const helm = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), helmet); helm.position.set(0, 0.47, -0.42); root.add(helm);
  const vis = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.08, 0.06), visor); vis.position.set(0, 0.47, -0.58); vis.rotation.x = 0.3; root.add(vis);
  for (const side of [-1, 1]) {
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.36, 0.11), shirt);
    upper.position.set(side * 0.27, 0.22, -0.42); upper.rotation.x = -1.3; root.add(upper);
    const fore = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.32, 0.09), skin);
    fore.position.set(side * 0.28, 0.12, -0.68); fore.rotation.x = -0.4; root.add(fore);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.46), pants);
    thigh.position.set(side * 0.22, -0.02, 0.0); thigh.rotation.x = 0.25; root.add(thigh);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.4, 0.13), pants);
    shin.position.set(side * 0.27, -0.12, 0.28); shin.rotation.x = -0.9; root.add(shin);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.1, 0.24), boots);
    boot.position.set(side * 0.28, -0.3, 0.42); root.add(boot);
  }
  return root;
}

/**
 * First-person cockpit: slim instrument pod, clip-on bars, and the rider's
 * forearms and gloved hands. Only shown in first person (replaces the big cowl).
 * `bars` turns with the steering; `speedBar` / `boostBar` scale with speed / boost.
 */
export function makeCockpit(sleeve: THREE.Material, skin: THREE.Material): THREE.Group {
  const root = new THREE.Group(); root.name = 'cockpit';
  const dark = toon({ color: 0x1c1a22 });
  const trim = toon({ color: 0x3a3644 });
  const glove = toon({ color: 0x17151c });
  const knuckle = toon({ color: 0x2a2732 });
  const screen = toon({ color: 0x0b1a22, emissive: 0x0b1a22 });
  const cyan = toon({ color: 0x7fe8ff, emissive: 0x3fd8ff, emissiveIntensity: 1.4 });
  const amber = toon({ color: 0xffc070, emissive: 0xff9a30, emissiveIntensity: 1.4 });
  // instrument pod
  const pod = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 0.16), dark); pod.position.set(0, 1.2, -0.92); pod.rotation.x = 0.5; root.add(pod);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.1), screen); face.position.set(0, 1.235, -0.9); face.rotation.x = -1.07; root.add(face);
  const speedBar = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.018), cyan); speedBar.name = 'speedBar';
  speedBar.geometry.translate(0.12, 0, 0); speedBar.position.set(-0.12, 1.244, -0.885); speedBar.rotation.x = -1.07; root.add(speedBar);
  const boostBar = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.01), amber); boostBar.name = 'boostBar';
  boostBar.geometry.translate(0.12, 0, 0); boostBar.position.set(-0.12, 1.236, -0.91); boostBar.rotation.x = -1.07; root.add(boostBar);
  // bars + hands (turn with the steering around the head stock)
  const bars = new THREE.Group(); bars.name = 'bars'; bars.position.set(0, 1.17, -0.84); root.add(bars);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.1, 8), trim); stem.position.set(0, 0.02, 0); bars.add(stem);
  for (const side of [-1, 1]) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.26, 6), trim);
    bar.rotation.z = Math.PI / 2; bar.rotation.y = side * 0.25; bar.position.set(side * 0.15, 0.04, 0.03); bars.add(bar);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 8), dark);
    grip.rotation.z = Math.PI / 2; grip.position.set(side * 0.28, 0.05, 0.07); bars.add(grip);
    // gloved hand wrapped round the grip
    const hand = new THREE.Group(); hand.position.set(side * 0.28, 0.06, 0.07); bars.add(hand);
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.055, 0.085), glove); palm.position.set(0, 0.02, 0.005); hand.add(palm);
    const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.035, 0.05), knuckle); fingers.position.set(0, 0.0, -0.045); fingers.rotation.x = 0.6; hand.add(fingers);
    const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, 0.06), glove); thumb.position.set(-side * 0.055, 0.03, -0.02); thumb.rotation.y = side * 0.5; hand.add(thumb);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.045, 0.06, 8), glove); cuff.rotation.x = Math.PI / 2 - 0.5; cuff.position.set(0, 0.04, 0.07); hand.add(cuff);
    // forearm running back toward the rider (out of frame)
    // forearm dropping back and down toward the rider's elbows (leaves the frame at the bottom corners)
    const arm = new THREE.Group(); arm.position.set(0, 0.05, 0.08); arm.rotation.set(-1.05, side * 0.35, 0); hand.add(arm);
    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.03, 0.3, 8), skin); fore.position.y = -0.15; arm.add(fore);
    const sleeveM = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.046, 0.16, 8), sleeve); sleeveM.position.y = -0.36; arm.add(sleeveM);
  }
  return root;
}

/** Underwater hoverbike: same conventions as bikes (faces -Z, paint/glow materials, rider_mount). */
export function makeShip(style: string): THREE.Group {
  const starter = style !== 'ship:cruiser';
  const root = new THREE.Group();
  const paint = mat('paint', starter ? 0xb08a6a : 0x333344, { metalness: starter ? 0.2 : 0.7, roughness: starter ? 0.8 : 0.3 });
  const glow = mat('glow', 0x19e6ff, { emissive: 0x19e6ff, emissiveIntensity: starter ? 1.4 : 2.5 });
  const chrome = mat('chrome', starter ? 0x6d6a66 : 0xd6dbe6, { metalness: 0.9, roughness: starter ? 0.6 : 0.15 });
  const dark = mat('dark', 0x121018, { roughness: 0.9, metalness: 0.1 });
  const light = mat('headlight', 0xffffff, { emissive: 0xfff3c4, emissiveIntensity: 3 });

  const hull = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.38, 2.2), paint); hull.position.set(0, 0.75, 0); root.add(hull);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.0, 6), paint); nose.rotation.x = -Math.PI / 2; nose.position.set(0, 0.75, -1.55); root.add(nose);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.57, 0.05, 1.8), glow); stripe.position.set(0, 0.95, 0); root.add(stripe);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, 0.6), dark); seat.position.set(0, 0.98, 0.25); root.add(seat);
  for (const side of [-1, 1]) {
    // jet pontoons with glowing intake rings
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 1.9, 8), chrome);
    pod.rotation.x = Math.PI / 2; pod.position.set(side * 0.62, 0.55, 0.1); root.add(pod);
    const intake = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.05, 4, 12), glow);
    intake.position.set(side * 0.62, 0.55, -0.85); root.add(intake);
    const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 8), glow);
    jet.rotation.x = Math.PI / 2; jet.position.set(side * 0.62, 0.55, 1.07); root.add(jet);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.6), paint);
    fin.position.set(side * 0.62, 0.95, 0.85); fin.rotation.z = side * 0.4; root.add(fin);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 4), chrome);
    bar.position.set(side * 0.22, 1.3, -0.7); bar.rotation.z = side * 0.35; root.add(bar);
  }
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 4), light); head.position.set(0, 0.8, -2.0); root.add(head);
  const under = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 2.0), glow); under.position.set(0, 0.54, 0); root.add(under);
  const mount = new THREE.Object3D(); mount.name = 'rider_mount'; mount.position.set(0, 1.0, 0.2); root.add(mount);
  return root;
}

export function makeModel(name: string): THREE.Object3D {
  if (name.startsWith('ship:')) return makeShip(name);
  if (name.startsWith('bike:')) return makeBike(name);
  if (name.startsWith('rider:')) return makeRider();
  return new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat('missing', 0xff00ff));
}
