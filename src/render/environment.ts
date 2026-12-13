// Environment themes: sky, sun, ground, skyline, moving background traffic and
// trackside sprites. Themes are parameter presets so new worlds are cheap to add.

import * as THREE from 'three';
import { Track } from '../sim/track';
import { Assets } from './assets';
import { GROUND_Y } from './trackMesh';
import { makeLabel } from './placeholders';

export interface Theme {
  skyTop: number; skyHorizon: number; skyBottom: number;
  fog: number; fogNear: number; fogFar: number;
  sunTop: number; sunBottom: number;
  grid: number;
  buildings: number; buildingTint: number[];
  hemiSky: number; hemiGround: number;
  ads: string[];
}

export const THEMES: Record<string, Theme> = {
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
    skyTop: 0x001018, skyHorizon: 0x0a5a6a, skyBottom: 0x00141c,
    fog: 0x053b48, fogNear: 80, fogFar: 900,
    sunTop: 0x8ffff0, sunBottom: 0x2b8fff,
    grid: 0x2bffd0,
    buildings: 220, buildingTint: [0x0c2a33, 0x123840, 0x0a2028],
    hemiSky: 0x5fe8ff, hemiGround: 0x022028,
    ads: ['ABYSS LINE', 'TRENCH 9', 'KELP CO', 'DEEP NET'],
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

  constructor(scene: THREE.Scene, track: Track, assets: Assets, themeName: string) {
    const theme = THEMES[themeName] ?? THEMES.cyberpunk;
    scene.fog = new THREE.Fog(theme.fog, theme.fogNear, theme.fogFar);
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
    const size = box.getSize(new THREE.Vector3());
    const extent = Math.max(size.x, size.z) / 2;

    this.buildSky(theme, center);
    this.buildGround(theme, center);
    this.buildCity(theme, assets, center, extent, trackPts);
    this.buildMovers(assets, center, extent);
    this.buildTrackside(track, assets);

    const hemi = new THREE.HemisphereLight(theme.hemiSky, theme.hemiGround, 1.1);
    const sun = new THREE.DirectionalLight(theme.sunBottom, 0.7);
    sun.position.set(center.x - 800, 300, center.z - 1400);
    this.group.add(hemi, sun);
    scene.add(this.group);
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

    // stars
    const starGeo = new THREE.BufferGeometry();
    const sp: number[] = [];
    for (let i = 0; i < 900; i++) {
      const u = Math.random() * Math.PI * 2, v = Math.random() * 0.9 + 0.08;
      sp.push(Math.cos(u) * Math.cos(v * Math.PI / 2) * 3500, Math.sin(v * Math.PI / 2) * 3500, Math.sin(u) * Math.cos(v * Math.PI / 2) * 3500);
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, fog: false }));
    stars.position.copy(c);
    this.group.add(stars);

    // striped retro sun
    const sunMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: { a: { value: new THREE.Color(t.sunTop) }, b: { value: new THREE.Color(t.sunBottom) } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 a; uniform vec3 b; varying vec2 vUv;
        void main(){ vec2 p = vUv*2.0-1.0; float r = length(p); if (r > 1.0) discard;
          float y = vUv.y;
          if (y < 0.5 && fract(y * 12.0) < (0.5 - y) * 1.1) discard;
          gl_FragColor = vec4(mix(b, a, y) * 1.6, 1.0); }`,
    });
    const sun = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), sunMat);
    sun.position.set(c.x - 1100, 160, c.z - 2600);
    sun.lookAt(c.x, 160, c.z);
    sun.renderOrder = -9;
    this.group.add(sun);
  }

  private buildGround(t: Theme, c: THREE.Vector3) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d')!;
    g.fillStyle = '#07030c'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#' + t.grid.toString(16).padStart(6, '0');
    g.fillRect(0, 0, 64, 2); g.fillRect(0, 0, 2, 64);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(120, 120);
    tex.anisotropy = 4;
    tex.colorSpace = THREE.SRGBColorSpace;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000),
      new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.7, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(c.x, GROUND_Y, c.z);
    this.group.add(ground);
  }

  private buildCity(t: Theme, assets: Assets, c: THREE.Vector3, extent: number, trackPts: THREE.Vector2[]) {
    const winTex = assets.texture('texture.skyline');
    const classes = [40, 80, 130, 190, 260];
    const placed: { x: number; z: number; w: number; h: number; d: number; cls: number }[] = [];
    const tooClose = (x: number, z: number, r: number) => trackPts.some((p) => (p.x - x) ** 2 + (p.y - z) ** 2 < r * r);
    for (let tries = 0; placed.length < t.buildings && tries < t.buildings * 6; tries++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = Math.random() < 0.3 ? Math.random() * extent : extent + 40 + Math.random() * 900;
      const x = c.x + Math.cos(ang) * dist, z = c.z + Math.sin(ang) * dist;
      const w = 18 + Math.random() * 40, d = 18 + Math.random() * 40;
      if (tooClose(x, z, Math.max(w, d) * 0.75 + 30)) continue;
      const near = dist < extent + 200;
      const cls = Math.min(classes.length - 1, Math.floor(Math.random() * classes.length * (near ? 0.7 : 1)));
      placed.push({ x, z, w, d, h: classes[cls] * (0.8 + Math.random() * 0.4), cls });
    }
    classes.forEach((ch, ci) => {
      const list = placed.filter((p) => p.cls === ci);
      if (!list.length) return;
      const tex = winTex.clone(); tex.repeat.set(2, ch / 24); tex.needsUpdate = true;
      const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 1.1, roughness: 0.8, metalness: 0.2 });
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, list.length);
      const m = new THREE.Matrix4(), col = new THREE.Color();
      list.forEach((b, i) => {
        m.compose(new THREE.Vector3(b.x, GROUND_Y + b.h / 2, b.z), new THREE.Quaternion(), new THREE.Vector3(b.w, b.h, b.d));
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, col.setHex(t.buildingTint[i % t.buildingTint.length]).multiplyScalar(3));
      });
      this.group.add(mesh);
    });
    // holo ads on some of the closer tall buildings
    const tall = placed.filter((p) => p.cls >= 2).sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z)).slice(0, 14);
    const adColors = ['#6bf3ff', '#ff6bd9', '#ffcf6b', '#9dff6b'];
    tall.forEach((b, i) => {
      const tex = makeLabel(t.ads[i % t.ads.length], adColors[i % adColors.length], 'rgba(10,0,20,0.85)');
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
      const isBlimp = i < 3;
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
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: assets.texture(id) }));
      sp.scale.set(w, h, 1);
      const p = track.worldPoint(s, side * (track.halfWidth + 3 + w * 0.3), h / 2 + 0.2);
      sp.position.set(p.x, p.y, p.z);
      this.group.add(sp);
    }
  }

  update(time: number, camPos: THREE.Vector3) {
    this.sky.position.copy(camPos);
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
    // flicker the ads
    this.ads.forEach((ad, i) => {
      const mtl = ad.material as THREE.MeshBasicMaterial;
      mtl.opacity = Math.sin(time * 7 + i * 13) > 0.97 ? 0.3 : 1;
    });
  }
}
