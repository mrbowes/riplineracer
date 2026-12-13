// Small, dependency-free math helpers shared by the simulation and renderer.
// The simulation must never import three.js so it can later run on a server.

export interface V2 { x: number; y: number }
export interface V3 { x: number; y: number; z: number }

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (t: number) => t * t * (3 - 2 * t);

/** Positive modulo. */
export const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Shortest signed distance from a to b on a loop of length n. */
export const wrapDelta = (a: number, b: number, n: number) => {
  let d = mod(b - a, n);
  if (d > n / 2) d -= n;
  return d;
};

/** Wrap an angle to [-PI, PI]. */
export const wrapAngle = (a: number) => {
  a = mod(a + Math.PI, Math.PI * 2);
  return a - Math.PI;
};

// ---------- Vec3 (plain objects, allocation-light) ----------
export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const v3copy = (a: V3): V3 => ({ x: a.x, y: a.y, z: a.z });
export const v3add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const v3sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const v3scale = (a: V3, s: number): V3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
export const v3dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
export const v3cross = (a: V3, b: V3): V3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
export const v3len = (a: V3) => Math.hypot(a.x, a.y, a.z);
export const v3norm = (a: V3): V3 => {
  const l = v3len(a) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};
export const v3lerp = (a: V3, b: V3, t: number): V3 => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
});

/** Rotate vector v around unit axis k by angle a (Rodrigues). */
export const v3rotate = (v: V3, k: V3, a: number): V3 => {
  const c = Math.cos(a), s = Math.sin(a);
  const kxv = v3cross(k, v);
  const kdv = v3dot(k, v);
  return {
    x: v.x * c + kxv.x * s + k.x * kdv * (1 - c),
    y: v.y * c + kxv.y * s + k.y * kdv * (1 - c),
    z: v.z * c + kxv.z * s + k.z * kdv * (1 - c),
  };
};

// ---------- 2D segment helpers ----------
/** Which side of line a->b point p is on (sign of cross product). */
export const side2 = (ax: number, ay: number, bx: number, by: number, px: number, py: number) =>
  (bx - ax) * (py - ay) - (by - ay) * (px - ax);

/** Parameter t of p projected onto segment a->b (unclamped). */
export const projT = (ax: number, ay: number, bx: number, by: number, px: number, py: number) => {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  return ((px - ax) * dx + (py - ay) * dy) / l2;
};

// ---------- Seeded RNG (deterministic sims, future netcode) ----------
export class Rng {
  private s: number;
  constructor(seed = 1) { this.s = seed >>> 0 || 1; }
  next(): number {
    // mulberry32
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  int(a: number, bInclusive: number) { return a + Math.floor(this.next() * (bInclusive - a + 1)); }
  pick<T>(arr: readonly T[]): T { return arr[Math.floor(this.next() * arr.length)]; }
}
