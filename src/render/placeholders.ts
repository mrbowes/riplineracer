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

const PX = (tex: THREE.Texture) => {
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapNearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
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
      const [c, g] = canvas(64, 64);
      g.fillStyle = P.road.base; g.fillRect(0, 0, 64, 64);
      // subtle panel grid
      g.fillStyle = P.road.panel;
      for (let i = 0; i < 64; i += 16) { g.fillRect(i, 0, 1, 64); g.fillRect(0, i, 64, 1); }
      // speckle
      for (let i = 0; i < 90; i++) { g.fillStyle = Math.random() < 0.5 ? P.road.speck[0] : P.road.speck[1]; g.fillRect((Math.random() * 64) | 0, (Math.random() * 64) | 0, 1, 1); }
      // edge lines
      g.fillStyle = P.road.edge; g.fillRect(0, 0, 2, 64); g.fillRect(62, 0, 2, 64);
      // dashed lane lines
      g.fillStyle = P.road.lane;
      g.fillRect(21, 0, 1, 28); g.fillRect(42, 0, 1, 28);
      return PX(new THREE.CanvasTexture(c));
    }
    case 'tex:wall': {
      const [c, g] = canvas(32, 16);
      g.fillStyle = P.wall.base; g.fillRect(0, 0, 32, 16);
      g.fillStyle = P.wall.top; g.fillRect(0, 0, 32, 2);
      g.fillStyle = P.wall.slats;
      for (let x = 0; x < 32; x += 8) g.fillRect(x, 4, 4, 10);
      g.fillStyle = P.wall.top; g.fillRect(0, 14, 32, 1);
      return PX(new THREE.CanvasTexture(c));
    }
    case 'tex:pillar': {
      const [c, g] = canvas(16, 64);
      g.fillStyle = P.pillar.base; g.fillRect(0, 0, 16, 64);
      g.fillStyle = P.pillar.shade; g.fillRect(0, 0, 4, 64);
      // lighthouse-style bands
      for (let y = 0; y < 64; y += 16) { g.fillStyle = P.pillar.band; g.fillRect(0, y, 16, 6); }
      for (let y = 10; y < 64; y += 16) { g.fillStyle = P.pillar.dot; g.fillRect(6, y, 4, 2); }
      return PX(new THREE.CanvasTexture(c));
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
      const [c, g] = canvas(64, 64);
      g.fillStyle = '#000'; g.fillRect(0, 0, 64, 64);
      g.fillStyle = P.id === 'coastal' ? '#9fe8ff' : P.road.edge; g.fillRect(0, 0, 2, 64); g.fillRect(62, 0, 2, 64);
      g.fillStyle = P.id === 'coastal' ? '#ffb0a0' : P.road.lane; g.fillRect(21, 0, 1, 28); g.fillRect(42, 0, 1, 28);
      return PX(new THREE.CanvasTexture(c));
    }
    case 'tex:wall:glow': {
      const [c, g] = canvas(32, 16);
      g.fillStyle = '#000'; g.fillRect(0, 0, 32, 16);
      g.fillStyle = P.wall.top; g.fillRect(0, 0, 32, 2); g.fillRect(0, 14, 32, 1);
      return PX(new THREE.CanvasTexture(c));
    }
    case 'tex:pillar:glow': {
      const [c, g] = canvas(16, 64);
      g.fillStyle = '#000'; g.fillRect(0, 0, 16, 64);
      for (let y = 0; y < 64; y += 16) { g.fillStyle = P.pillar.band; g.fillRect(0, y + 2, 16, 2); }
      for (let y = 10; y < 64; y += 16) { g.fillStyle = '#fff6d0'; g.fillRect(6, y, 4, 2); }
      return PX(new THREE.CanvasTexture(c));
    }
    case 'tex:windows:glow': {
      // lit windows on the same 4px grid as the facade texture
      const [c, g] = canvas(32, 64);
      g.fillStyle = '#000'; g.fillRect(0, 0, 32, 64);
      const cols = P.id === 'coastal' ? ['#ffd88a', '#ffe9b0', '#ffc07a', '#bfe8ff'] : ['#ffcf6b', '#6bf3ff', '#ff6bd9', '#a98bff'];
      for (let y = 2; y < 64; y += 4) for (let x = 2; x < 32; x += 4) {
        if (Math.random() < 0.4) { g.fillStyle = cols[(Math.random() * cols.length) | 0]; g.fillRect(x, y, 2, 2); }
      }
      return PX(new THREE.CanvasTexture(c));
    }
    case 'tex:windows': {
      const [c, g] = canvas(32, 64);
      if (P.id === 'coastal') {
        // sunlit pastel facades with pale windows and balcony stripes
        g.fillStyle = '#f7efe4'; g.fillRect(0, 0, 32, 64);
        for (let y = 2; y < 64; y += 4) for (let x = 2; x < 32; x += 4) {
          g.fillStyle = Math.random() < 0.5 ? '#bcd6e3' : '#d7e6ec'; g.fillRect(x, y, 2, 2);
        }
        g.fillStyle = '#e8dccb'; for (let y = 0; y < 64; y += 8) g.fillRect(0, y, 32, 1);
      } else {
        g.fillStyle = '#07050d'; g.fillRect(0, 0, 32, 64);
        const cols = ['#ffcf6b', '#6bf3ff', '#ff6bd9', '#a98bff'];
        for (let y = 2; y < 64; y += 4) for (let x = 2; x < 32; x += 4) {
          if (Math.random() < 0.35) { g.fillStyle = cols[(Math.random() * cols.length) | 0]; g.fillRect(x, y, 2, 2); }
        }
      }
      return PX(new THREE.CanvasTexture(c));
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
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.4, flatShading: true, ...opts });
  m.name = name;
  return m;
};

function wheel(radius: number, name: string, glow: THREE.Material, tireMat: THREE.Material, hubMat: THREE.Material) {
  const g = new THREE.Group(); g.name = name;
  const tire = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.8, radius * 0.22, 6, 16), tireMat);
  tire.rotation.y = Math.PI / 2;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.62, radius * 0.05, 4, 16), glow);
  ring.rotation.y = Math.PI / 2;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, 0.22, 8), hubMat);
  hub.rotation.z = Math.PI / 2;
  g.add(tire, ring, hub);
  // spokes so the spin reads
  for (let i = 0; i < 3; i++) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.04, radius * 1.2, 0.05), hubMat);
    sp.rotation.x = (i * Math.PI) / 3;
    g.add(sp);
  }
  return g;
}

/** A raked cyberpunk chopper. 'starter' is the beat-up first bike. */
export function makeBike(style: string): THREE.Group {
  const starter = style !== 'bike:cruiser';
  const root = new THREE.Group();
  const paint = mat('paint', starter ? 0xb08a6a : 0x333344, { metalness: starter ? 0.2 : 0.7, roughness: starter ? 0.8 : 0.3 });
  const glow = mat('glow', 0x19e6ff, { emissive: 0x19e6ff, emissiveIntensity: starter ? 1.2 : 2.5 });
  const chrome = mat('chrome', starter ? 0x6d6a66 : 0xd6dbe6, { metalness: 0.9, roughness: starter ? 0.6 : 0.15 });
  const dark = mat('dark', 0x121018, { roughness: 0.9, metalness: 0.1 });
  const light = mat('headlight', 0xffffff, { emissive: 0xfff3c4, emissiveIntensity: 3 });
  const tail = mat('taillight', 0xff2040, { emissive: 0xff2040, emissiveIntensity: 3 });

  const fr = starter ? 0.4 : 0.46, rr = starter ? 0.44 : 0.52;
  const wf = wheel(fr, 'wheel_front', glow, dark, chrome); wf.position.set(0, fr, -1.55);
  const wr = wheel(rr, 'wheel_rear', glow, dark, chrome); wr.position.set(0, rr, 0.95);
  root.add(wf, wr);

  // frame spine + tank + tail
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 1.5), paint); body.position.set(0, 0.72, -0.05); root.add(body);
  const tank = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.7), paint); tank.position.set(0, 0.95, -0.45); tank.rotation.x = 0.12; root.add(tank);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.04, 0.6), glow); stripe.position.set(0, 0.98, -0.45); stripe.rotation.x = 0.12; root.add(stripe);
  const fender = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.8), paint); fender.position.set(0, rr * 2 + 0.05, 0.85); fender.rotation.x = -0.25; root.add(fender);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.55), dark); seat.position.set(0, 0.88, 0.2); root.add(seat);
  // engine
  const eng = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.38, 0.5), chrome); eng.position.set(0, 0.5, -0.25); root.add(eng);
  for (const side of [-1, 1]) {
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.42, 6), chrome);
    cyl.position.set(side * 0.16, 0.78, -0.25); cyl.rotation.z = side * 0.5; root.add(cyl);
    // exhausts
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.3, 6), chrome);
    ex.rotation.x = Math.PI / 2 - 0.08; ex.position.set(side * 0.25, 0.42, 0.55); root.add(ex);
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 6), glow);
    tip.rotation.x = Math.PI / 2; tip.position.set(side * 0.25, 0.45, 1.2); root.add(tip);
    // raked fork
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.15, 5), chrome);
    fork.position.set(side * 0.1, 0.95, -1.28); fork.rotation.x = -0.62; root.add(fork);
    // ape-hanger bars
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 4), chrome);
    bar.position.set(side * 0.22, 1.42, -0.92); bar.rotation.z = side * 0.35; root.add(bar);
  }
  const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.36, 4), chrome);
  cross.rotation.z = Math.PI / 2; cross.position.set(0, 1.2, -0.95); root.add(cross);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 4), light); head.position.set(0, 1.08, -1.15); root.add(head);
  const tl = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.04), tail); tl.position.set(0, rr * 2 + 0.05, 1.25); root.add(tl);
  // under-glow strip
  const under = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 1.6), glow); under.position.set(0, 0.36, -0.2); root.add(under);

  if (starter) {
    // rust patches & a mismatched panel
    const patch = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.12, 0.2), mat('rust', 0x6b3a22, { roughness: 1, metalness: 0 }));
    patch.position.set(0, 0.92, -0.25); root.add(patch);
  }
  const mount = new THREE.Object3D(); mount.name = 'rider_mount'; mount.position.set(0, 0.9, 0.15); root.add(mount);
  return root;
}

/** Rider: starts in a plain white tee. Materials: "jacket", "helmet", "pants". */
export function makeRider(): THREE.Group {
  const root = new THREE.Group();
  const shirt = mat('jacket', 0xf2f2f2, { roughness: 0.9, metalness: 0 });
  const skin = mat('skin', 0xc99a7a, { roughness: 0.9, metalness: 0 });
  const pants = mat('pants', 0x2d3f66, { roughness: 0.9, metalness: 0 });
  const helmet = mat('helmet', 0x202028, { roughness: 0.3, metalness: 0.5 });
  const visor = mat('visor', 0x19e6ff, { emissive: 0x19e6ff, emissiveIntensity: 1.5 });
  const boots = mat('boots', 0x15121a, { roughness: 0.8 });

  // torso leaning forward toward the bars
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.55, 0.25), shirt);
  torso.position.set(0, 0.32, -0.08); torso.rotation.x = -0.35; root.add(torso);
  const helm = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), helmet); helm.position.set(0, 0.72, -0.26); root.add(helm);
  const vis = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.06), visor); vis.position.set(0, 0.73, -0.42); root.add(vis);
  for (const side of [-1, 1]) {
    // arms reaching up to ape-hangers
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.36, 0.1), skin);
    upper.position.set(side * 0.27, 0.42, -0.34); upper.rotation.x = -1.0; upper.rotation.z = side * 0.25; root.add(upper);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.14, 0.13), shirt);
    sleeve.position.set(side * 0.24, 0.52, -0.2); root.add(sleeve);
    const fore = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.32, 0.09), skin);
    fore.position.set(side * 0.33, 0.55, -0.62); fore.rotation.x = -0.2; root.add(fore);
    // legs
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.45), pants);
    thigh.position.set(side * 0.2, 0.02, -0.25); root.add(thigh);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.42, 0.13), pants);
    shin.position.set(side * 0.24, -0.18, -0.5); shin.rotation.x = 0.5; root.add(shin);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.1, 0.24), boots);
    boot.position.set(side * 0.25, -0.38, -0.62); root.add(boot);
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
