// Environment themes: sky, sun, ground, skyline, moving background traffic and
// trackside sprites. Themes are parameter presets so new worlds are cheap to add.

import * as THREE from 'three';
import { Track } from '../sim/track';
import { Assets } from './assets';
import { GROUND_Y } from './trackMesh';
import { makeLabel, makeSprite } from './placeholders';
import { P } from './palette';
import { toon, outlineMaterial, addDetail } from './materials';
import { registerGlow } from './lighting';
import { LightState } from './timeOfDay';
import { buildLandmarks, Rain } from './landmarks';

export interface Theme {
  skyTop: number; skyHorizon: number; skyBottom: number;
  fog: number; fogNear: number; fogFar: number;
  sunTop: number; sunBottom: number;
  grid: number;
  buildings: number; buildingTint: number[];
  hemiSky: number; hemiGround: number;
  ads: string[];
  underwater?: boolean;
  bloom?: { strength: number; threshold: number };
  /** daytime look: no stars, plain sun, painted clouds, lit ground */
  daylight?: boolean;
  groundBase?: string;
  hemiIntensity?: number;
  /** city levels: which landmark set to build */
  city?: string;
  /** scales building heights */
  heightScale?: number;
  /** words for the vertical neon signs on buildings */
  signWords?: string[];
  signCount?: number;
  /** share of buildings placed inside the track's footprint (0..1) */
  innerShare?: number;
}

export const THEMES: Record<string, Theme> = {
  sf: {
    skyTop: 0x86b6d6, skyHorizon: 0xf8dcc8, skyBottom: 0x9ccbc6,
    fog: 0xe8e4dc, fogNear: 260, fogFar: 2200,
    sunTop: 0xfff4d6, sunBottom: 0xf9c29c,
    grid: 0x9cc0d0, groundBase: '#5f8fa6',
    buildings: 240, buildingTint: [0xf2ead8, 0xe8d6c0, 0xd8e2e6, 0xf0e0d8, 0xcfd8cc, 0xf6efe2],
    hemiSky: 0xfff4e6, hemiGround: 0x8fb4c0, hemiIntensity: 1.35,
    ads: ['BAY 49', 'FOG CITY', 'SOURDOUGH', 'CABLE CAR', 'GOLDEN HR'],
    bloom: { strength: 0.12, threshold: 0.96 },
    daylight: true, city: 'sf', heightScale: 0.8, innerShare: 0.2,
    signWords: ['HOTEL', 'DINER', 'BAY', 'FOG', 'TACOS', 'BOOKS', 'BAR'], signCount: 14,
  },
  tokyo: {
    skyTop: 0x1a1030, skyHorizon: 0x6a3a6a, skyBottom: 0x221830,
    fog: 0x3a2a48, fogNear: 220, fogFar: 1700,
    sunTop: 0xfff4d6, sunBottom: 0xf9c29c,
    grid: 0x6a6a80, groundBase: '#2c2c36',
    buildings: 520, buildingTint: [0xc8ccd6, 0xd8d0c8, 0xb8c4cc, 0xe0dcd4, 0xa8b0bc, 0xd0c4c8],
    hemiSky: 0xc0b8ff, hemiGround: 0x3a2a48, hemiIntensity: 1.2,
    ads: ['ネオ 2099', 'ZAP', 'カラオケ', 'RAMEN 24H', 'ハイパー', 'GAME CTR'],
    bloom: { strength: 0.22, threshold: 0.9 },
    daylight: true, city: 'tokyo', heightScale: 1.25, innerShare: 0.4,
    signWords: ['ネオン', 'ホテル', 'カラオケ', 'ラーメン', 'バイク', 'ゲーム', 'スシ', 'カフェ', '居酒屋', 'パチ', 'ボルト', 'カイゼン'], signCount: 110,
  },
  london: {
    skyTop: 0x8a98a8, skyHorizon: 0xc8ccd0, skyBottom: 0x9aa4aa,
    fog: 0xa4aab0, fogNear: 160, fogFar: 1500,
    sunTop: 0xfff4d6, sunBottom: 0xf9c29c,
    grid: 0x7a8486, groundBase: '#56605e',
    buildings: 360, buildingTint: [0xa8553e, 0xc9b98e, 0x8e8a84, 0xb86a4c, 0xd8d0c0, 0x9aa4a8],
    hemiSky: 0xe0e6ec, hemiGround: 0x56605e, hemiIntensity: 1.4,
    ads: ['TEA 4 TWO', 'MIND THE GAP', 'FISH+CHIPS', 'RAINPROOF', 'TOWER FM'],
    bloom: { strength: 0.14, threshold: 0.94 },
    daylight: true, city: 'london', heightScale: 0.75, innerShare: 0.3,
    signWords: ['PUB', 'TEA', 'HOTEL', 'GIN', 'BOOKS', 'CAFE', 'KEBAB', 'TUBE'], signCount: 22,
  },
  rio: {
    skyTop: 0x6fb0e0, skyHorizon: 0xffd8a8, skyBottom: 0x8fd0d8,
    fog: 0xf8dcc0, fogNear: 400, fogFar: 3400,
    sunTop: 0xfff4d6, sunBottom: 0xf9c29c,
    grid: 0x9fe0e4, groundBase: '#3aa3b4',
    buildings: 260, buildingTint: [0xf6efe2, 0xf2d6b8, 0xe8f0f2, 0xf8e2c8, 0xd6ece4, 0xf4c8b0],
    hemiSky: 0xfff0dc, hemiGround: 0x7fc6c8, hemiIntensity: 1.4,
    ads: ['PRAIA 40', 'AÇAÍ', 'SAMBA FM', 'SOL & MAR', 'COCO'],
    bloom: { strength: 0.12, threshold: 0.95 },
    daylight: true, city: 'rio', heightScale: 0.85, innerShare: 0.25,
    signWords: ['HOTEL', 'BAR', 'AÇAÍ', 'SAMBA', 'PRAIA', 'SUCOS'], signCount: 16,
  },
  coastal: {
    skyTop: 0x86b6d6, skyHorizon: 0xf8dcc8, skyBottom: 0x9ccbc6,
    fog: 0xf4dccf, fogNear: 450, fogFar: 3200,
    sunTop: 0xfff4d6, sunBottom: 0xf9c29c,
    grid: 0xd8efea, groundBase: '#8fc6c1',
    buildings: 300, buildingTint: [0xf6d3c8, 0xf9e3c6, 0xd6e8de, 0xdbe6f0, 0xf4efe6, 0xf2c4b4],
    hemiSky: 0xfff4e6, hemiGround: 0x9cc9c4, hemiIntensity: 1.4,
    ads: ['SURF CLUB', 'TIDE 99', 'SALT + SUN', 'LAGOON FM', 'DUNE RADIO'],
    bloom: { strength: 0.12, threshold: 0.96 },
    daylight: true,
  },
  lagoon: {
    skyTop: 0xbfe9ec, skyHorizon: 0x8fd0d2, skyBottom: 0x6fb3b6,
    fog: 0x96cfcd, fogNear: 70, fogFar: 750,
    sunTop: 0xffffff, sunBottom: 0xbfe9ec,
    grid: 0xf6ead2, groundBase: '#e6d3b0',
    buildings: 170, buildingTint: [0xf2b8a8, 0xf6d7a8, 0xbfe0d0, 0xd9c4e6, 0xf6d3c8],
    hemiSky: 0xeafcff, hemiGround: 0xe6d3b0, hemiIntensity: 1.6,
    ads: ['LAGOON RUN', 'REEF 7', 'CORAL CO', 'SHELL FM'],
    underwater: true,
    bloom: { strength: 0.12, threshold: 0.96 },
    daylight: true,
  },
  cyberpunk: {
    skyTop: 0x05020f, skyHorizon: 0x5a1466, skyBottom: 0x12051c,
    fog: 0x2a0b38, fogNear: 180, fogFar: 1500,
    sunTop: 0xffe05a, sunBottom: 0xff2bd6,
    grid: 0xff2bd6,
    buildings: 380, buildingTint: [0x2a2340, 0x1d2238, 0x2d1a33, 0x16202a],
    hemiSky: 0x8f6bff, hemiGround: 0x2a0b38,
    ads: ['ZAP COLA', 'NEO 2099', 'RIPLINE', 'CHROME+', 'GHOST NET', 'SYNTH-ICE'],
  },
  underwater: {
    skyTop: 0x000a14, skyHorizon: 0x06384a, skyBottom: 0x000c12,
    fog: 0x021d28, fogNear: 50, fogFar: 650,
    sunTop: 0x8ffff0, sunBottom: 0x2b8fff,
    grid: 0x2bffd0,
    buildings: 220, buildingTint: [0x0a1c24, 0x0d2630, 0x08161c],
    hemiSky: 0x3fb8d8, hemiGround: 0x01141c,
    ads: ['ABYSS LINE', 'TRENCH 9', 'KELP CO', 'DEEP NET'],
    underwater: true,
    bloom: { strength: 0.3, threshold: 0.9 },
  },
  alien: {
    skyTop: 0x0b0418, skyHorizon: 0xff7a3a, skyBottom: 0x2a0d08,
    fog: 0x6a2a1a, fogNear: 200, fogFar: 1800,
    sunTop: 0xfff3c4, sunBottom: 0xff3a2b,
    grid: 0xffb02b,
    buildings: 160, buildingTint: [0x3a1a12, 0x2a1410, 0x4a2418],
    hemiSky: 0xffb07a, hemiGround: 0x2a0d08,
    ads: ['XENO-7', 'HIGHWAY 0', 'ORBITAL', 'DUST'],
  },
};

interface Mover { obj: THREE.Object3D; center: THREE.Vector3; radius: number; speed: number; phase: number; height: number }

export class Environment {
  readonly group = new THREE.Group();
  private movers: Mover[] = [];
  private traffic: { points: THREE.Points; lanes: { a: THREE.Vector3; b: THREE.Vector3 }[]; t: Float32Array } | null = null;
  private ads: THREE.Mesh[] = [];
  private sky!: THREE.Mesh;
  private stars: THREE.Points | null = null;
  private sunBody: THREE.Mesh | null = null;
  private moonBody: THREE.Mesh | null = null;
  private clouds: THREE.Sprite[] = [];
  private scene: THREE.Scene;
  private center = new THREE.Vector3();
  private fogBase = { near: 0, far: 0 };
  /** unlit sprites (signs, kelp, fish, ships) that should dim at night */
  private dimSprites: THREE.SpriteMaterial[] = [];
  private bubbles: { points: THREE.Points; pos: Float32Array; speed: Float32Array } | null = null;
  private shafts: THREE.Mesh[] = [];
  private lastTime = 0;
  private blinkers: THREE.Points | null = null;
  readonly theme: Theme;

  private exclude: { x: number; z: number; r: number }[] = [];
  private spinners: ((time: number) => void)[] = [];
  private rain: Rain | null = null;

  constructor(scene: THREE.Scene, track: Track, assets: Assets, themeName: string, weather?: 'rain') {
    // the coastal palette swaps each environment for its pastel counterpart
    const coastalMap: Record<string, string> = { cyberpunk: 'coastal', underwater: 'lagoon' };
    if (P.id === 'coastal' && coastalMap[themeName]) themeName = coastalMap[themeName];
    const theme = THEMES[themeName] ?? THEMES.cyberpunk;
    this.theme = theme;
    this.scene = scene;
    scene.fog = new THREE.Fog(theme.fog, theme.fogNear, theme.fogFar);
    this.fogBase = { near: theme.fogNear, far: theme.fogFar };
    scene.background = new THREE.Color(theme.skyBottom);

    // bounds of the track footprint
    const box = new THREE.Box3();
    const trackPts: THREE.Vector2[] = [];
    for (let s = 0; s < track.length; s += 8) {
      const p = track.frame(s).pos;
      box.expandByPoint(new THREE.Vector3(p.x, p.y, p.z));
      trackPts.push(new THREE.Vector2(p.x, p.z));
    }
    const center = box.getCenter(new THREE.Vector3());
    this.center.copy(center);
    const size = box.getSize(new THREE.Vector3());
    const extent = Math.max(size.x, size.z) / 2;

    // derby: keep the arena floor (and a ring round it) clear of buildings
    if (track.def.arena) this.exclude.push({ x: center.x, z: center.z, r: track.halfWidth * 1.7 });
    this.buildSky(theme, center);
    this.buildGround(theme, center);
    if (theme.city) {
      buildLandmarks(theme.city, { group: this.group, track, center, extent, trackPts, exclude: this.exclude, spinners: this.spinners });
    }
    this.buildCity(theme, assets, center, extent, trackPts);
    if (weather === 'rain') this.rain = new Rain(this.group);
    this.buildMovers(assets, center, extent);
    if (!track.tunnel) this.buildTrackside(track, assets);
    if (theme.underwater) this.buildUnderwater(assets, center, extent, trackPts);
    if (!theme.underwater) this.buildClouds(assets, center, extent);
    // (lights live in LightRig; this class only builds the world and tints it)
    scene.add(this.group);
    const cloudMats = new Set(this.clouds.map((c) => c.material));
    this.group.traverse((o) => {
      const sp = o as THREE.Sprite;
      if (sp.isSprite && !cloudMats.has(sp.material)) this.dimSprites.push(sp.material);
    });
  }

  private buildSky(t: Theme, c: THREE.Vector3) {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color(t.skyTop) }, horizon: { value: new THREE.Color(t.skyHorizon) }, bottom: { value: new THREE.Color(t.skyBottom) },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; varying vec3 vDir;
        void main(){ float y = vDir.y; vec3 col = y > 0.0 ? mix(horizon, top, pow(y, 0.45)) : mix(horizon, bottom, pow(-y, 0.3));
        gl_FragColor = vec4(col, 1.0); }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(4000, 24, 12), mat);
    this.sky.position.copy(c);
    this.sky.renderOrder = -10;
    this.group.add(this.sky);

    if (t.underwater) return;
    // stars (fade in at night)
    const starGeo = new THREE.BufferGeometry();
    const sp: number[] = [];
    for (let i = 0; i < 900; i++) {
      const u = Math.random() * Math.PI * 2, v = Math.random() * 0.9 + 0.08;
      sp.push(Math.cos(u) * Math.cos(v * Math.PI / 2) * 3500, Math.sin(v * Math.PI / 2) * 3500, Math.sin(u) * Math.cos(v * Math.PI / 2) * 3500);
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    this.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0 }));
    this.stars.position.copy(c);
    this.group.add(this.stars);

    // the sun: a soft disc (pastel) or the striped retro sun (neon)
    const sunMat = t.daylight
      ? new THREE.MeshBasicMaterial({ color: new THREE.Color(t.sunTop), fog: false, transparent: true, opacity: 0.95, depthWrite: false })
      : new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, fog: false,
        uniforms: { a: { value: new THREE.Color(t.sunTop) }, b: { value: new THREE.Color(t.sunBottom) } },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 a; uniform vec3 b; varying vec2 vUv;
          void main(){ vec2 p = vUv*2.0-1.0; float r = length(p); if (r > 1.0) discard;
            float y = vUv.y;
            if (y < 0.5 && fract(y * 12.0) < (0.5 - y) * 1.1) discard;
            gl_FragColor = vec4(mix(b, a, y) * 1.6, 1.0); }`,
      });
    this.sunBody = new THREE.Mesh(t.daylight ? new THREE.CircleGeometry(200, 32) : new THREE.PlaneGeometry(700, 700), sunMat);
    this.sunBody.renderOrder = -9;
    this.group.add(this.sunBody);
    this.moonBody = new THREE.Mesh(new THREE.CircleGeometry(90, 24), new THREE.MeshBasicMaterial({ color: 0xe8eeff, fog: false, transparent: true, opacity: 0, depthWrite: false }));
    this.moonBody.renderOrder = -9;
    this.group.add(this.moonBody);
  }

  private buildGround(t: Theme, c: THREE.Vector3) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d')!;
    g.fillStyle = t.groundBase ?? '#07030c'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#' + t.grid.toString(16).padStart(6, '0');
    if (t.daylight) {
      // gentle wave bands rather than a hard grid
      g.globalAlpha = 0.5; g.fillRect(0, 0, 64, 2); g.fillRect(0, 32, 64, 1); g.globalAlpha = 0.25; g.fillRect(0, 0, 1, 64); g.globalAlpha = 1;
    } else {
      g.fillRect(0, 0, 64, 2); g.fillRect(0, 0, 2, 64);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(120, 120);
    tex.anisotropy = 4;
    tex.colorSpace = THREE.SRGBColorSpace;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000),
      registerGlow(toon({ map: tex, emissiveMap: tex, emissive: 0xffffff, roughness: t.daylight ? 0.6 : 1 }),
        t.daylight ? 0.1 : 0.25, t.daylight ? 0.04 : 0.7));
    ground.receiveShadow = true;
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(c.x, GROUND_Y, c.z);
    this.group.add(ground);
  }

  private buildCity(t: Theme, assets: Assets, c: THREE.Vector3, extent: number, trackPts: THREE.Vector2[]) {
    const winTex = assets.texture('texture.skyline');
    const classes = [40, 80, 130, 190, 260];
    const placed: { x: number; z: number; w: number; h: number; d: number; cls: number }[] = [];
    const tooClose = (x: number, z: number, r: number) => trackPts.some((p) => (p.x - x) ** 2 + (p.y - z) ** 2 < r * r)
      || this.exclude.some((e) => (e.x - x) ** 2 + (e.z - z) ** 2 < (e.r + r * 0.5) ** 2);
    const inner = t.innerShare ?? 0.3, hs = t.heightScale ?? 1;
    for (let tries = 0; placed.length < t.buildings && tries < t.buildings * 6; tries++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = Math.random() < inner ? Math.random() * extent : extent + 40 + Math.random() * 900;
      const x = c.x + Math.cos(ang) * dist, z = c.z + Math.sin(ang) * dist;
      const w = 18 + Math.random() * 40, d = 18 + Math.random() * 40;
      if (tooClose(x, z, Math.max(w, d) * 0.75 + 30)) continue;
      const near = dist < extent + 200;
      const cls = Math.min(classes.length - 1, Math.floor(Math.random() * classes.length * (near ? 0.7 : 1)));
      placed.push({ x, z, w, d, h: classes[cls] * hs * (0.8 + Math.random() * 0.4), cls });
    }
    classes.forEach((ch, ci) => {
      const list = placed.filter((p) => p.cls === ci);
      if (!list.length) return;
      const tex = winTex.clone(); tex.repeat.set(2, ch / 24); tex.needsUpdate = true;
      const glow = assets.texture('texture.skyline.glow').clone(); glow.repeat.set(2, ch / 24); glow.needsUpdate = true;
      const mat = registerGlow(toon({ map: tex, emissiveMap: glow, emissive: 0xffffff, roughness: 0.8, metalness: t.daylight ? 0 : 0.2 }), 0.03, 1.5);
      addDetail(mat, 'detail_plaster', 14, 0.28, 400);
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, list.length);
      const m = new THREE.Matrix4(), col = new THREE.Color();
      list.forEach((b, i) => {
        m.compose(new THREE.Vector3(b.x, GROUND_Y + b.h / 2, b.z), new THREE.Quaternion(), new THREE.Vector3(b.w, b.h, b.d));
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, col.setHex(t.buildingTint[i % t.buildingTint.length]).multiplyScalar(t.daylight ? 1 : t.underwater ? 1.6 : 3));
      });
      mesh.castShadow = true; mesh.receiveShadow = true;
      this.group.add(mesh);
      // ink outline (shares the building instance transforms)
      const ol = new THREE.InstancedMesh(mesh.geometry, outlineMaterial(0.012, 0x1a1420), list.length);
      ol.instanceMatrix = mesh.instanceMatrix;
      this.group.add(ol);
    });

    // setbacks, rooftop antennas with blinking aircraft lights
    const talls = placed.filter((b) => b.h > 70);
    if (talls.length) {
      const topMat = registerGlow(toon({ map: winTex, emissiveMap: assets.texture('texture.skyline.glow'), emissive: 0xffffff }), 0.03, 1.4);
      const tops = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), topMat, talls.length);
      const antMat = toon({ color: P.id === 'coastal' ? 0x9aa6ae : 0x2a2838 });
      const ants = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.4, 0.6, 1, 5), antMat, talls.length);
      const m = new THREE.Matrix4(), col = new THREE.Color(), q = new THREE.Quaternion();
      const lights: number[] = [];
      talls.forEach((b, i) => {
        const th = b.h * (0.12 + Math.random() * 0.18), sw = 0.55 + Math.random() * 0.2;
        const top = GROUND_Y + b.h;
        m.compose(new THREE.Vector3(b.x, top + th / 2, b.z), q, new THREE.Vector3(b.w * sw, th, b.d * sw));
        tops.setMatrixAt(i, m);
        tops.setColorAt(i, col.setHex(t.buildingTint[(i + 2) % t.buildingTint.length]).multiplyScalar(t.daylight ? 1 : 3));
        const ah = Math.random() < 0.6 ? 12 + Math.random() * 30 : 0.01;
        m.compose(new THREE.Vector3(b.x, top + th + ah / 2, b.z), q, new THREE.Vector3(1, ah, 1));
        ants.setMatrixAt(i, m);
        if (ah > 1) lights.push(b.x, top + th + ah + 0.5, b.z);
      });
      tops.castShadow = true;
      const tol = new THREE.InstancedMesh(tops.geometry, outlineMaterial(0.012, 0x1a1420), talls.length);
      tol.instanceMatrix = tops.instanceMatrix;
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.Float32BufferAttribute(lights, 3));
      this.blinkers = new THREE.Points(lg, new THREE.PointsMaterial({ color: 0xff3030, size: 5, sizeAttenuation: false, fog: false, transparent: true }));
      this.group.add(tops, tol, ants, this.blinkers);
    }

    // vertical neon signs on the buildings closest to the track
    const signWords = t.signWords ?? ['ネオン', 'ホテル', 'カラオケ', 'ラーメン', 'バイク', 'ゲーム', 'RIP', 'ZAP', 'ボルト', 'カイゼン'];
    const signCols = P.id === 'coastal' ? ['#f29a88', '#7fc6bb', '#f3c96a', '#d98fae'] : ['#ff2bd6', '#2bf0ff', '#ffcf2b', '#7dff6b'];
    const near = placed.filter((b) => b.h > 40).map((b) => ({ b, dist: Math.min(...trackPts.map((p) => Math.hypot(p.x - b.x, p.y - b.z))) }))
      .sort((a, b) => a.dist - b.dist).slice(0, t.signCount ?? 40);
    near.forEach(({ b }, i) => {
      const word = signWords[i % signWords.length];
      const tex = verticalSign(word, signCols[i % signCols.length]);
      const sh = Math.min(b.h * 0.5, 10 + word.length * 7);
      const sign = new THREE.Mesh(new THREE.BoxGeometry(5, sh, 0.6), registerGlow(toon({ map: tex, emissiveMap: tex, emissive: 0xffffff }), 0.45, 1.9));
      // stick it on the face of the building nearest the track
      const p = trackPts.reduce((a, q) => (Math.hypot(q.x - b.x, q.y - b.z) < Math.hypot(a.x - b.x, a.y - b.z) ? q : a));
      const dx = p.x - b.x, dz = p.y - b.z;
      const horiz = Math.abs(dx) / b.w > Math.abs(dz) / b.d;
      const ox = horiz ? Math.sign(dx) * (b.w / 2 + 0.4) : (Math.random() - 0.5) * b.w * 0.5;
      const oz = horiz ? (Math.random() - 0.5) * b.d * 0.5 : Math.sign(dz) * (b.d / 2 + 0.4);
      sign.position.set(b.x + ox, GROUND_Y + b.h * (0.45 + Math.random() * 0.35), b.z + oz);
      sign.rotation.y = horiz ? Math.PI / 2 : 0;
      this.group.add(sign);
    });
    // holo ads on some of the closer tall buildings
    const tall = placed.filter((p) => p.cls >= 2).sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z)).slice(0, 14);
    const adColors = P.adColors;
    tall.forEach((b, i) => {
      const tex = makeLabel(t.ads[i % t.ads.length], adColors[i % adColors.length], t.daylight ? 'rgba(251,243,230,0.92)' : 'rgba(10,0,20,0.85)');
      const ad = new THREE.Mesh(new THREE.PlaneGeometry(b.w * 1.4, b.w * 0.27),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, fog: false }));
      ad.position.set(b.x, GROUND_Y + b.h + 8 + b.w * 0.15, b.z);
      ad.lookAt(c.x, ad.position.y, c.z);
      this.ads.push(ad);
      this.group.add(ad);
    });
  }

  private buildMovers(assets: Assets, c: THREE.Vector3, extent: number) {
    const ship = assets.texture('sprite.bg.ship');
    const blimp = assets.texture('sprite.bg.blimp');
    for (let i = 0; i < 14; i++) {
      const isBlimp = i < 3 && !this.theme.city;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: isBlimp ? blimp : ship, fog: false }));
      const s = isBlimp ? 70 : 18 + Math.random() * 14;
      sp.scale.set(s * (isBlimp ? 2.6 : 3), s, 1);
      this.group.add(sp);
      this.movers.push({
        obj: sp, center: c.clone(), radius: extent + 100 + Math.random() * 700,
        speed: (isBlimp ? 0.01 : 0.04 + Math.random() * 0.06) * (Math.random() < 0.5 ? -1 : 1),
        phase: Math.random() * Math.PI * 2, height: isBlimp ? 180 + Math.random() * 100 : 60 + Math.random() * 200,
      });
    }
    // flying-car traffic lanes (streams of lights)
    const lanes: { a: THREE.Vector3; b: THREE.Vector3 }[] = [];
    for (let i = 0; i < 6; i++) {
      const ang = Math.random() * Math.PI;
      const r = extent + 600;
      const y = 40 + Math.random() * 160;
      lanes.push({
        a: new THREE.Vector3(c.x + Math.cos(ang) * r, y, c.z + Math.sin(ang) * r),
        b: new THREE.Vector3(c.x - Math.cos(ang) * r, y + (Math.random() - 0.5) * 60, c.z - Math.sin(ang) * r),
      });
    }
    const per = 40;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(lanes.length * per * 3), 3));
    const colors = new Float32Array(lanes.length * per * 3);
    for (let i = 0; i < lanes.length * per; i++) {
      const c2 = new THREE.Color(Math.random() < 0.5 ? 0xff3355 : 0xfff3c4);
      colors.set([c2.r * 3, c2.g * 3, c2.b * 3], i * 3);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 3, vertexColors: true, sizeAttenuation: false, fog: false }));
    const t = new Float32Array(lanes.length * per);
    for (let i = 0; i < t.length; i++) t[i] = Math.random();
    this.traffic = { points: pts, lanes, t };
    this.group.add(pts);
  }

  private buildTrackside(track: Track, assets: Assets) {
    const ids = ['sprite.trackside.sign1', 'sprite.trackside.pylon', 'sprite.trackside.palm', 'sprite.trackside.sign2', 'sprite.trackside.pylon', 'sprite.trackside.sign3'];
    const sizes: Record<string, [number, number]> = {
      'sprite.trackside.sign1': [8, 4], 'sprite.trackside.sign2': [8, 4], 'sprite.trackside.sign3': [8, 4],
      'sprite.trackside.pylon': [2.2, 6.6], 'sprite.trackside.palm': [7, 10.5],
    };
    let k = 0;
    for (let s = 12; s < track.length; s += 26) {
      if (track.featureAt(s)) continue;
      const f = track.frame(s);
      if (f.up.y < 0.85) continue;
      const id = ids[k % ids.length];
      const side = k % 2 === 0 ? 1 : -1;
      k++;
      const [w, h] = sizes[id];
      // city levels: trackside boards carry that city's own (fictional) ads
      const cityAd = this.theme.city && id.includes('.sign') && !assets.isFile(id);
      const map = cityAd ? makeLabel(this.theme.ads[k % this.theme.ads.length], P.adColors[k % P.adColors.length], 'rgba(251,243,230,0.92)') : assets.texture(id);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map }));
      sp.scale.set(w, h, 1);
      const p = track.worldPoint(s, side * (track.halfWidth + 3 + w * 0.3), h / 2 + 0.2);
      sp.position.set(p.x, p.y, p.z);
      this.group.add(sp);
    }
  }

  private buildClouds(assets: Assets, c: THREE.Vector3, extent: number) {
    // a few different generated cloud banks (or your own cloud.png everywhere)
    const tex = assets.isFile('sprite.bg.cloud') ? [assets.texture('sprite.bg.cloud')] : [0, 1, 2, 3].map(() => makeSprite('sprite:cloud'));
    for (let i = 0; i < 28; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex[i % tex.length], fog: false, transparent: true, opacity: 0.95 }));
      this.clouds.push(sp);
      const w = 300 + Math.random() * 500;
      sp.scale.set(w, w * 0.45, 1);
      this.group.add(sp);
      this.movers.push({
        obj: sp, center: c.clone(), radius: extent + 500 + Math.random() * 1500,
        speed: (0.002 + Math.random() * 0.004) * (Math.random() < 0.5 ? -1 : 1),
        phase: Math.random() * Math.PI * 2, height: 180 + Math.random() * 520,
      });
    }
  }

  private buildUnderwater(assets: Assets, c: THREE.Vector3, extent: number, trackPts: THREE.Vector2[]) {
    // fish schools and a whale cruising around the tunnel
    const fish = assets.texture('sprite.bg.fish');
    for (let i = 0; i < 18; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: fish, fog: true }));
      const s = 8 + Math.random() * 10;
      sp.scale.set(s, s, 1);
      this.group.add(sp);
      this.movers.push({
        obj: sp, center: c.clone(), radius: extent + 40 + Math.random() * 300,
        speed: (0.05 + Math.random() * 0.08) * (Math.random() < 0.5 ? -1 : 1),
        phase: Math.random() * Math.PI * 2, height: -40 + Math.random() * 110,
      });
    }
    const whale = new THREE.Sprite(new THREE.SpriteMaterial({ map: assets.texture('sprite.bg.whale'), fog: false }));
    whale.scale.set(160, 60, 1);
    this.group.add(whale);
    this.movers.push({ obj: whale, center: c.clone(), radius: extent + 250, speed: 0.012, phase: 0, height: 130 });

    // kelp forest on the seafloor near the track
    const kelp = assets.texture('sprite.trackside.kelp');
    for (let i = 0; i < 220; i++) {
      const p = trackPts[Math.floor(Math.random() * trackPts.length)];
      const ang = Math.random() * Math.PI * 2, r = 25 + Math.random() * 120;
      const h = 20 + Math.random() * 35;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: kelp }));
      sp.scale.set(h * 0.28, h, 1);
      sp.position.set(p.x + Math.cos(ang) * r, GROUND_Y + h / 2, p.y + Math.sin(ang) * r);
      this.group.add(sp);
    }

    // light shafts from the surface
    const cv = document.createElement('canvas'); cv.width = 8; cv.height = 64;
    const g = cv.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, 'rgba(170,255,255,0.55)'); grad.addColorStop(1, 'rgba(170,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 8, 64);
    const shaftTex = new THREE.CanvasTexture(cv);
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(14 + Math.random() * 18, 520),
        new THREE.MeshBasicMaterial({ map: shaftTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide, opacity: 0.5 }));
      const ang = Math.random() * Math.PI * 2, r = extent * (0.6 + Math.random() * 0.8);
      m.position.set(c.x + Math.cos(ang) * r, 200, c.z + Math.sin(ang) * r);
      m.rotation.z = (Math.random() - 0.5) * 0.4;
      this.shafts.push(m);
      this.group.add(m);
    }

    // bubbles drifting up around the camera
    const N = 500;
    const pos = new Float32Array(N * 3), speed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos.set([(Math.random() - 0.5) * 120, (Math.random() - 0.5) * 80, (Math.random() - 0.5) * 120], i * 3);
      speed[i] = 2 + Math.random() * 5;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xbffaff, size: 0.35, transparent: true, opacity: 0.7, depthWrite: false }));
    points.frustumCulled = false;
    this.bubbles = { points, pos, speed };
    this.group.add(points);
  }

  /** Tint the whole world for a time of day (called every frame). */
  applyLight(L: LightState, camPos: THREE.Vector3) {
    const sky = this.sky.material as THREE.ShaderMaterial;
    sky.uniforms.top.value.setHex(L.skyTop);
    sky.uniforms.horizon.value.setHex(L.skyHorizon);
    sky.uniforms.bottom.value.setHex(L.skyBottom);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.setHex(L.fog);
    // a little hazier at dawn/dusk and at night
    const haze = 1 - 0.35 * Math.max(L.night, 1 - Math.min(1, Math.abs(L.sunDir.y) / 0.25));
    fog.near = this.fogBase.near * haze; fog.far = this.fogBase.far * haze;
    (this.scene.background as THREE.Color).setHex(L.skyBottom);
    if (this.stars) (this.stars.material as THREE.PointsMaterial).opacity = L.stars;
    const c = camPos;
    if (this.sunBody) {
      const d = L.sunDir;
      this.sunBody.position.set(c.x + d.x * 2600, c.y + d.y * 2600, c.z + d.z * 2600);
      this.sunBody.lookAt(c);
      this.sunBody.visible = d.y > -0.08;
      const m = this.sunBody.material as THREE.MeshBasicMaterial | THREE.ShaderMaterial;
      if ('color' in m && m instanceof THREE.MeshBasicMaterial) m.color.setHex(L.sunColor).lerp(new THREE.Color(0xffffff), 0.35);
      else if (m instanceof THREE.ShaderMaterial) { m.uniforms.a.value.setHex(0xffe05a); m.uniforms.b.value.setHex(L.sunColor); }
    }
    if (this.moonBody) {
      const d = L.sunDir;
      this.moonBody.position.set(c.x - d.x * 2600, c.y + Math.max(0.2, -d.y) * 2600, c.z - d.z * 2600);
      this.moonBody.lookAt(c);
      (this.moonBody.material as THREE.MeshBasicMaterial).opacity = L.night * 0.9;
    }
    for (const cl of this.clouds) (cl.material as THREE.SpriteMaterial).color.setHex(L.cloud);
    const dim = 1 - 0.62 * L.night;
    for (const m of this.dimSprites) m.color.setScalar(dim);
    for (const m of this.shafts) (m.material as THREE.MeshBasicMaterial).color.setScalar(1 - L.night * 0.9);
  }

  update(time: number, camPos: THREE.Vector3) {
    const dt = Math.min(0.1, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    this.sky.position.copy(camPos);
    for (const f of this.spinners) f(time);
    this.rain?.update(dt, camPos);
    if (this.bubbles) {
      const { points, pos, speed } = this.bubbles;
      points.position.copy(camPos);
      for (let i = 0; i < speed.length; i++) {
        pos[i * 3 + 1] += speed[i] * dt;
        pos[i * 3] += Math.sin(time * 2 + i) * 0.3 * dt;
        if (pos[i * 3 + 1] > 40) {
          pos[i * 3 + 1] = -40;
          pos[i * 3] = (Math.random() - 0.5) * 120; pos[i * 3 + 2] = (Math.random() - 0.5) * 120;
        }
      }
      points.geometry.attributes.position.needsUpdate = true;
    }
    for (const [i, m] of this.shafts.entries()) {
      m.lookAt(camPos.x, m.position.y, camPos.z);
      (m.material as THREE.MeshBasicMaterial).opacity = 0.16 + Math.sin(time * 0.7 + i) * 0.07;
    }
    for (const m of this.movers) {
      const a = m.phase + time * m.speed;
      m.obj.position.set(m.center.x + Math.cos(a) * m.radius, m.height + Math.sin(time * 0.3 + m.phase) * 6, m.center.z + Math.sin(a) * m.radius);
    }
    if (this.traffic) {
      const { points, lanes, t } = this.traffic;
      const pos = points.geometry.getAttribute('position') as THREE.BufferAttribute;
      const per = t.length / lanes.length;
      for (let i = 0; i < t.length; i++) {
        const lane = lanes[Math.floor(i / per)];
        t[i] = (t[i] + 0.0009 * (i % 2 ? 1 : 1.4)) % 1;
        const u = i % 2 ? t[i] : 1 - t[i];
        pos.setXYZ(i, lane.a.x + (lane.b.x - lane.a.x) * u, lane.a.y + (lane.b.y - lane.a.y) * u, lane.a.z + (lane.b.z - lane.a.z) * u);
      }
      pos.needsUpdate = true;
    }
    if (this.blinkers) (this.blinkers.material as THREE.PointsMaterial).opacity = Math.sin(time * 3) > 0.2 ? 1 : 0.15;
    // flicker the ads
    this.ads.forEach((ad, i) => {
      const mtl = ad.material as THREE.MeshBasicMaterial;
      mtl.opacity = Math.sin(time * 7 + i * 13) > 0.97 ? 0.3 : 1;
    });
  }
}

/** Tall vertical neon sign with stacked characters. */
function verticalSign(word: string, color: string): THREE.CanvasTexture {
  const chars = [...word];
  const w = 96, h = Math.max(160, chars.length * 92 + 40);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = P.id === 'coastal' ? '#22323e' : '#0c0814'; g.fillRect(0, 0, w, h);
  g.strokeStyle = color; g.lineWidth = 5; g.strokeRect(6, 6, w - 12, h - 12);
  g.font = 'bold 70px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = color; g.shadowBlur = 14; g.fillStyle = '#fffaf0';
  chars.forEach((ch, i) => g.fillText(ch, w / 2, 66 + i * 92));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
