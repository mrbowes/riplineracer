// Time of day: one clock (0-24h) drives the sun path, sky, fog, light colors,
// how much the city glows, and bloom. Keyframes are blended smoothly, wrapping
// at midnight. Surface and underwater worlds have their own keyframes.

export type WorldKind = 'surface' | 'underwater';

export interface LightState {
  hour: number;
  /** unit vector toward the sun (world space). y < 0 = below the horizon */
  sunDir: { x: number; y: number; z: number };
  /** 0 = sun well up, 1 = full night */
  night: number;
  skyTop: number; skyHorizon: number; skyBottom: number;
  fog: number;
  sunColor: number; sunIntensity: number;
  hemiSky: number; hemiGround: number; hemiIntensity: number;
  exposure: number;
  cloud: number;
  /** 0..1: how much windows / lane lights / signs glow */
  glow: number;
  stars: number;
}

interface Key {
  h: number;
  top: string; horizon: string; bottom: string; fog: string;
  sun: string; sunI: number;
  hemiSky: string; hemiGround: string; hemiI: number;
  exposure: number; cloud: string; glow: number; stars: number;
}

// hours are in-game local time
const SURFACE: Key[] = [
  { h: 0,    top: '#050a1c', horizon: '#1c2546', bottom: '#0a1020', fog: '#161c34', sun: '#9fb4ff', sunI: 0.35, hemiSky: '#3a4a7a', hemiGround: '#0a0f1a', hemiI: 0.5,  exposure: 1.0,  cloud: '#3a4064', glow: 1,    stars: 1 },
  { h: 5.3,  top: '#141c44', horizon: '#9a7098', bottom: '#222a48', fog: '#55506e', sun: '#ff9a7a', sunI: 0.3,  hemiSky: '#7a6a9a', hemiGround: '#22223a', hemiI: 0.65, exposure: 1.0,  cloud: '#b0809c', glow: 0.85, stars: 0.4 },
  { h: 6.6,  top: '#6f8fc8', horizon: '#ffb89a', bottom: '#a0aabf', fog: '#eabfae', sun: '#ffae80', sunI: 1.1,  hemiSky: '#ffd2bc', hemiGround: '#8a98ac', hemiI: 0.95, exposure: 1.0,  cloud: '#ffc4b4', glow: 0.3,  stars: 0 },
  { h: 8.5,  top: '#86b6d6', horizon: '#f8dcc8', bottom: '#9ccbc6', fog: '#f2dccf', sun: '#ffeedd', sunI: 1.5,  hemiSky: '#fff4e6', hemiGround: '#9cc9c4', hemiI: 1.3,  exposure: 1.0,  cloud: '#fbf3ea', glow: 0,    stars: 0 },
  { h: 12,   top: '#5c9ed9', horizon: '#d2e8f4', bottom: '#9ccbc6', fog: '#e4eef3', sun: '#ffffff', sunI: 2.0,  hemiSky: '#eef6ff', hemiGround: '#a8c8c0', hemiI: 1.45, exposure: 0.95, cloud: '#ffffff', glow: 0,    stars: 0 },
  { h: 15.5, top: '#74a9d6', horizon: '#f2e2cf', bottom: '#9cc6c2', fog: '#efe0d2', sun: '#fff0d8', sunI: 1.65, hemiSky: '#fff2e2', hemiGround: '#a2c2bc', hemiI: 1.35, exposure: 1.0,  cloud: '#fff6ec', glow: 0,    stars: 0 },
  { h: 18.0, top: '#6a88c4', horizon: '#ffae74', bottom: '#c4988a', fog: '#f4bc96', sun: '#ff9c58', sunI: 1.35, hemiSky: '#ffc49a', hemiGround: '#8a7888', hemiI: 1.0,  exposure: 1.02, cloud: '#ffac8a', glow: 0.15, stars: 0 },
  { h: 19.3, top: '#2a3070', horizon: '#d47a96', bottom: '#40304e', fog: '#7a5a80', sun: '#ff7060', sunI: 0.45, hemiSky: '#8a6aa8', hemiGround: '#2a2040', hemiI: 0.7,  exposure: 1.0,  cloud: '#b07090', glow: 0.75, stars: 0.2 },
  { h: 20.8, top: '#08102a', horizon: '#283058', bottom: '#0e1428', fog: '#1c2240', sun: '#9fb4ff', sunI: 0.35, hemiSky: '#40508a', hemiGround: '#0c1220', hemiI: 0.5,  exposure: 1.0,  cloud: '#40466e', glow: 1,    stars: 1 },
];

const UNDERWATER: Key[] = [
  { h: 0,    top: '#02101c', horizon: '#05263c', bottom: '#010a12', fog: '#04192b', sun: '#6fa0ff', sunI: 0.3,  hemiSky: '#2a6080', hemiGround: '#01080e', hemiI: 0.5,  exposure: 1.0,  cloud: '#000000', glow: 1,    stars: 0 },
  { h: 6.4,  top: '#3a7a98', horizon: '#3e7c8c', bottom: '#1c4458', fog: '#2e6a7c', sun: '#ffc8a0', sunI: 0.7,  hemiSky: '#7ab8c8', hemiGround: '#1c3440', hemiI: 0.8,  exposure: 1.0,  cloud: '#000000', glow: 0.45, stars: 0 },
  { h: 9,    top: '#a6dde6', horizon: '#80c4cc', bottom: '#5ea6ae', fog: '#84c2c4', sun: '#fff4e0', sunI: 1.35, hemiSky: '#dff8ff', hemiGround: '#d8c6a6', hemiI: 1.4,  exposure: 1.0,  cloud: '#000000', glow: 0.05, stars: 0 },
  { h: 12,   top: '#c2ecf0', horizon: '#92d2d4', bottom: '#70b4b8', fog: '#98d0ce', sun: '#ffffff', sunI: 1.7,  hemiSky: '#eefcff', hemiGround: '#e6d3b0', hemiI: 1.6,  exposure: 0.95, cloud: '#000000', glow: 0,    stars: 0 },
  { h: 17.6, top: '#6aa2b0', horizon: '#8aa898', bottom: '#4a7a80', fog: '#7a9e94', sun: '#ffb070', sunI: 1.0,  hemiSky: '#e0c8a0', hemiGround: '#3a5a60', hemiI: 1.0,  exposure: 1.0,  cloud: '#000000', glow: 0.2,  stars: 0 },
  { h: 19.4, top: '#0e3050', horizon: '#18465e', bottom: '#082030', fog: '#0f3448', sun: '#ff8a70', sunI: 0.4,  hemiSky: '#3a6a8a', hemiGround: '#04141c', hemiI: 0.6,  exposure: 1.0,  cloud: '#000000', glow: 0.8,  stars: 0 },
  { h: 21,   top: '#03121e', horizon: '#06283e', bottom: '#020c14', fog: '#051c2e', sun: '#6fa0ff', sunI: 0.3,  hemiSky: '#2a6080', hemiGround: '#01080e', hemiI: 0.5,  exposure: 1.0,  cloud: '#000000', glow: 1,    stars: 0 },
];

const hex = (s: string) => parseInt(s.slice(1), 16);
const mixC = (a: number, b: number, t: number) => {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return (Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);

const MAX_ELEVATION = (68 * Math.PI) / 180;

/**
 * Sun direction for an hour: rises in the east (+x) at 6:00, peaks to the south
 * at noon, sets in the west (-x) at 18:00, below the horizon at night.
 */
export function sunDirection(hour: number) {
  const th = (Math.PI * (hour - 6)) / 12;
  const x = Math.cos(th), up = Math.sin(th);
  const y = up * Math.sin(MAX_ELEVATION), z = -up * Math.cos(MAX_ELEVATION);
  const l = Math.hypot(x, y, z) || 1;
  return { x: x / l, y: y / l, z: z / l };
}

export function lightAt(hour: number, kind: WorldKind): LightState {
  hour = ((hour % 24) + 24) % 24;
  const keys = kind === 'underwater' ? UNDERWATER : SURFACE;
  // find the surrounding keyframes (wrapping past midnight)
  let i = keys.length - 1;
  for (let k = 0; k < keys.length; k++) if (keys[k].h <= hour) i = k;
  const a = keys[i], b = keys[(i + 1) % keys.length];
  const span = ((b.h - a.h) + 24) % 24 || 24;
  const t = smooth((((hour - a.h) + 24) % 24) / span);
  const sun = sunDirection(hour);
  return {
    hour,
    sunDir: sun,
    night: Math.max(0, Math.min(1, (0.08 - sun.y) / 0.22)),
    skyTop: mixC(hex(a.top), hex(b.top), t),
    skyHorizon: mixC(hex(a.horizon), hex(b.horizon), t),
    skyBottom: mixC(hex(a.bottom), hex(b.bottom), t),
    fog: mixC(hex(a.fog), hex(b.fog), t),
    sunColor: mixC(hex(a.sun), hex(b.sun), t),
    sunIntensity: mix(a.sunI, b.sunI, t),
    hemiSky: mixC(hex(a.hemiSky), hex(b.hemiSky), t),
    hemiGround: mixC(hex(a.hemiGround), hex(b.hemiGround), t),
    hemiIntensity: mix(a.hemiI, b.hemiI, t),
    exposure: mix(a.exposure, b.exposure, t),
    cloud: mixC(hex(a.cloud), hex(b.cloud), t),
    glow: mix(a.glow, b.glow, t),
    stars: mix(a.stars, b.stars, t),
  };
}

/**
 * Weighted random starting hour: dawn, golden hour and dusk come up more often
 * than flat midday or deep night. `r1`, `r2` are 0..1 random numbers.
 */
export function pickStartHour(r1: number, r2: number, weights?: number[]): number {
  const bands: [number, number, number][] = [
    // [from, to, weight]
    [5.5, 8.5, 3],    // dawn
    [8.5, 11, 1],     // morning
    [11, 14, 1],      // noon
    [14, 17, 1],      // afternoon
    [17, 19.2, 3],    // golden hour
    [19.2, 20.6, 2],  // dusk / blue hour
    [20.6, 29, 1.2],  // night (wraps past midnight to 5am)
  ];
  if (weights) bands.forEach((b, i) => { b[2] = weights[i] ?? b[2]; });
  const total = bands.reduce((s, b) => s + b[2], 0);
  let pick = r1 * total;
  for (const [from, to, w] of bands) {
    if (pick < w) return (from + (to - from) * r2) % 24;
    pick -= w;
  }
  return 8;
}

export const fmtHour = (h: number) => {
  h = ((h % 24) + 24) % 24;
  const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
};

/** Weather overlay on a time-of-day light: rain = overcast, flat light, greyer sky. */
export function applyWeather(L: LightState, weather?: 'rain'): LightState {
  if (weather !== 'rain') return L;
  const grey = (c: number, k: number, to = 0x8a9098) => mixC(c, darken(to, 1 - L.night * 0.8), k);
  return {
    ...L,
    skyTop: grey(L.skyTop, 0.75), skyHorizon: grey(L.skyHorizon, 0.7, 0xa4a8ae), skyBottom: grey(L.skyBottom, 0.6),
    fog: grey(L.fog, 0.65, 0x9aa0a6), cloud: grey(L.cloud, 0.8, 0x7c838c),
    sunIntensity: L.sunIntensity * 0.35, hemiIntensity: L.hemiIntensity * 1.15,
    stars: 0, exposure: L.exposure * 0.95,
  };
}

function darken(c: number, k: number) {
  const r = ((c >> 16) & 255) * k, g = ((c >> 8) & 255) * k, b = (c & 255) * k;
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
}

