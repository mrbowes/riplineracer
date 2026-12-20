// Track = a closed ribbon built from "pieces" (like a slot-car set).
// Everything in the sim happens in track space: s (distance along the track),
// d (lateral offset, + = right), h (height above the surface). That makes loops,
// banking and networking simple; the renderer maps (s, d, h) back to 3D.

import {
  V3, v3, v3add, v3copy, v3cross, v3dot, v3len, v3norm, v3rotate, v3scale, v3sub,
  mod, smoothstep,
} from '../shared/math';

export interface PillarDef {
  /** 0..1 position along the piece */
  at: number;
  /** lateral offset in meters (+ right) */
  d: number;
  radius?: number;
  height?: number;
  /** low jersey block you can jump over (not a ripline anchor) */
  block?: boolean;
}

export type TrackPiece = (
  | { type: 'straight'; length: number; rise?: number; pillars?: PillarDef[] }
  | { type: 'turn'; angle: number; radius: number; bank?: number; rise?: number; pillars?: PillarDef[] }
  | { type: 'loop'; radius: number; sideShift?: number }
  | { type: 'ramp'; length: number; height?: number; launch?: number }
  | { type: 'gap'; length: number }
  /**
   * Route fork: a median splits the road. The risky side has a boost pad, a
   * ramp over a gap and another pad on landing; the safe side is solid but
   * rough (slower) with a few low blocks to weave through.
   */
  | { type: 'fork'; length: number; risky?: 'left' | 'right'; rise?: number; gap?: number; blocks?: boolean }
) & {
  /** Tunnel tracks: tube radius from this piece on (eases in over ~40m). */
  tubeRadius?: number;
};

export interface TrackDef {
  id: string;
  name: string;
  environment: string;
  halfWidth: number;
  /** Flight tracks: the ribbon is the centerline of a tube of radius halfWidth. */
  tunnel?: boolean;
  /** Not a loop (derby arena): no closing shear, ends don't wrap. */
  open?: boolean;
  /** Derby arena: the road is a square floor, walled on all four sides. */
  arena?: boolean;
  pieces: TrackPiece[];
}

export type FeatureType = 'ramp' | 'gap' | 'loop';
export interface Feature {
  type: FeatureType;
  s0: number;
  s1: number;
  launch?: number;
  height?: number;
  /** only one side of a fork median: -1 = left of it, +1 = right */
  lane?: -1 | 1;
}

/** Non-hazard stretches: route medians, boost pads, rough surface. */
export interface Zone {
  type: 'median' | 'boost' | 'rough';
  s0: number;
  s1: number;
  lane?: -1 | 1;
  /** median: which side is the risky route */
  risky?: -1 | 1;
}

export interface Pillar { s: number; d: number; radius: number; height: number; block?: boolean }

/** lateral position of fork medians */
export const MEDIAN_D = 0;
export const MEDIAN_HALF = 0.45;

export interface Frame { pos: V3; tan: V3; up: V3; right: V3 }

const BUILD_STEP = 0.5;

export class Track {
  readonly def: TrackDef;
  readonly length: number;
  readonly halfWidth: number;
  readonly n: number;
  readonly ds: number;
  readonly pos: Float64Array;
  readonly tan: Float64Array;
  readonly up: Float64Array;
  readonly right: Float64Array;
  readonly curv: Float64Array;
  readonly radius: Float64Array;
  readonly tunnel: boolean;
  readonly features: Feature[];
  readonly pillars: Pillar[];
  readonly zones: Zone[];
  /** where each piece of the def starts (for tools/debugging) */
  readonly pieceStarts: number[];
  /** Position error that was closed by shearing the track (for diagnostics). */
  readonly closureError: number;
  readonly headingError: number;

  constructor(def: TrackDef) {
    this.def = def;
    this.halfWidth = def.halfWidth;
    const built = build(def);
    this.length = built.length;
    this.n = built.n;
    this.ds = built.length / built.n;
    this.pos = built.pos;
    this.tan = built.tan;
    this.up = built.up;
    this.right = built.right;
    this.curv = built.curv;
    this.radius = built.radius;
    this.tunnel = !!def.tunnel;
    this.features = built.features;
    this.pillars = built.pillars;
    this.zones = built.zones;
    this.pieceStarts = built.pieceStarts;
    this.closureError = built.closureError;
    this.headingError = built.headingError;
  }

  private idx(s: number): [number, number, number] {
    const x = mod(s, this.length) / this.ds;
    const i0 = Math.floor(x) % this.n;
    const i1 = (i0 + 1) % this.n;
    return [i0, i1, x - Math.floor(x)];
  }

  private lerpArr(arr: Float64Array, s: number): V3 {
    const [a, b, t] = this.idx(s);
    return {
      x: arr[a * 3] + (arr[b * 3] - arr[a * 3]) * t,
      y: arr[a * 3 + 1] + (arr[b * 3 + 1] - arr[a * 3 + 1]) * t,
      z: arr[a * 3 + 2] + (arr[b * 3 + 2] - arr[a * 3 + 2]) * t,
    };
  }

  frame(s: number): Frame {
    const tan = v3norm(this.lerpArr(this.tan, s));
    let up = this.lerpArr(this.up, s);
    up = v3norm(v3sub(up, v3scale(tan, v3dot(up, tan))));
    return { pos: this.lerpArr(this.pos, s), tan, up, right: v3cross(tan, up) };
  }

  /** World position for track-space coordinates. */
  worldPoint(s: number, d: number, h: number): V3 {
    const f = this.frame(s);
    return {
      x: f.pos.x + f.right.x * d + f.up.x * h,
      y: f.pos.y + f.right.y * d + f.up.y * h,
      z: f.pos.z + f.right.z * d + f.up.z * h,
    };
  }

  /**
   * Track-space coordinates of a world point, searching near sGuess.
   * Good for points near the track (used by ripline raycasts).
   */
  project(p: V3, sGuess: number): { s: number; d: number; h: number } {
    let s = sGuess;
    let f = this.frame(s);
    // small steps so we slide along the nearby stretch instead of jumping to
    // another part of the track that happens to line up
    for (let i = 0; i < 8; i++) {
      const step = v3dot(v3sub(p, f.pos), f.tan);
      if (Math.abs(step) < 0.01) break;
      s = mod(s + Math.max(-8, Math.min(8, step)), this.length);
      f = this.frame(s);
    }
    const rel = v3sub(p, f.pos);
    return { s, d: v3dot(rel, f.right), h: v3dot(rel, f.up) };
  }

  curvatureAt(s: number) {
    const [a, b, t] = this.idx(s);
    return this.curv[a] + (this.curv[b] - this.curv[a]) * t;
  }

  /** Tunnel radius at s (equals halfWidth on road tracks). */
  radiusAt(s: number) {
    const [a, b, t] = this.idx(s);
    return this.radius[a] + (this.radius[b] - this.radius[a]) * t;
  }

  /** World-space Y of the tangent: >0 means uphill. */
  slopeAt(s: number) {
    const [a, b, t] = this.idx(s);
    return this.tan[a * 3 + 1] + (this.tan[b * 3 + 1] - this.tan[a * 3 + 1]) * t;
  }

  /** World-space Y of the surface normal: <0 means you're upside-down (top of a loop). */
  upYAt(s: number) {
    const [a, b, t] = this.idx(s);
    return this.up[a * 3 + 1] + (this.up[b * 3 + 1] - this.up[a * 3 + 1]) * t;
  }

  /** Hazard at s. With d, one-lane hazards only count on their own side of the median. */
  featureAt(s: number, d?: number): Feature | null {
    s = mod(s, this.length);
    for (const f of this.features) {
      if (s < f.s0 || s >= f.s1) continue;
      if (f.lane !== undefined && d !== undefined && Math.sign(d - MEDIAN_D || 1e-9) !== f.lane) continue;
      return f;
    }
    return null;
  }

  zoneAt(s: number, type: Zone['type'], d?: number): Zone | null {
    s = mod(s, this.length);
    for (const z of this.zones) {
      if (z.type !== type || s < z.s0 || s >= z.s1) continue;
      if (z.lane !== undefined && d !== undefined && Math.sign(d - MEDIAN_D || 1e-9) !== z.lane) continue;
      return z;
    }
    return null;
  }

  /** Surface height at (s, d) (ramps rise), or null over a gap. Without d, any lane's hazard counts. */
  groundAt(s: number, d?: number): number | null {
    const f = this.featureAt(s, d);
    if (!f) return 0;
    if (f.type === 'gap') return null;
    if (f.type === 'ramp') return (f.height ?? 3) * ((mod(s, this.length) - f.s0) / (f.s1 - f.s0));
    return 0;
  }

  /** Push s forward out of any hazard (used for respawning). */
  safeS(s: number): number {
    s = mod(s, this.length);
    for (let guard = 0; guard < 4; guard++) {
      const f = this.featureAt(s);
      if (!f) return s;
      s = mod(f.s1 + 15, this.length);
    }
    return s;
  }
}

function build(def: TrackDef) {
  const pts: V3[] = [];
  const ups: V3[] = [];
  const rolls: number[] = [];
  const Y = v3(0, 1, 0);

  let p = v3(0, 0, 0);
  let f = v3(0, 0, -1);
  let u = v3(0, 1, 0);
  const push = (roll: number) => { pts.push(v3copy(p)); ups.push(v3copy(u)); rolls.push(roll); };
  push(0);

  const ranges: { i0: number; i1: number; piece: TrackPiece }[] = [];

  for (const piece of def.pieces) {
    const i0 = pts.length - 1;
    switch (piece.type) {
      case 'straight':
      case 'fork':
      case 'ramp':
      case 'gap': {
        const L = piece.length;
        const rise = piece.type === 'straight' || piece.type === 'fork' ? piece.rise ?? 0 : 0;
        const n = Math.max(1, Math.ceil(L / BUILD_STEP));
        const base = v3copy(p);
        for (let k = 1; k <= n; k++) {
          const t = k / n;
          p = v3add(v3add(base, v3scale(f, L * t)), v3scale(Y, rise * smoothstep(t)));
          push(0);
        }
        break;
      }
      case 'turn': {
        const ang = (piece.angle * Math.PI) / 180;
        const arc = piece.radius * Math.abs(ang);
        const n = Math.max(1, Math.ceil(arc / BUILD_STEP));
        const dA = -ang / n; // positive angle = right turn
        const bank = ((piece.bank ?? 0) * Math.PI) / 180 * Math.sign(ang);
        const rise = piece.rise ?? 0;
        for (let k = 1; k <= n; k++) {
          const t = k / n, tp = (k - 1) / n;
          f = v3rotate(f, u, dA / 2);
          p = v3add(p, v3scale(f, arc / n));
          f = v3rotate(f, u, dA / 2);
          p.y += rise * (smoothstep(t) - smoothstep(tp));
          push(bank * Math.sin(Math.PI * t));
        }
        break;
      }
      case 'loop': {
        const circ = Math.PI * 2 * piece.radius;
        const n = Math.max(8, Math.ceil(circ / BUILD_STEP));
        const dA = (Math.PI * 2) / n;
        const shift = piece.sideShift ?? def.halfWidth * 2 + 8;
        const right = v3norm(v3cross(f, u));
        for (let k = 1; k <= n; k++) {
          f = v3rotate(f, right, dA / 2); u = v3rotate(u, right, dA / 2);
          p = v3add(p, v3add(v3scale(f, circ / n), v3scale(right, shift / n)));
          f = v3rotate(f, right, dA / 2); u = v3rotate(u, right, dA / 2);
          push(0);
        }
        // snap the frame back to exactly level to avoid drift
        f = v3norm(v3(f.x, 0, f.z)); u = v3(0, 1, 0);
        break;
      }
    }
    ranges.push({ i0, i1: pts.length - 1, piece });
  }

  // ---- close the loop: shear out any position error along the whole track ----
  const rawN = pts.length;
  const cum = new Float64Array(rawN);
  for (let i = 1; i < rawN; i++) cum[i] = cum[i - 1] + v3len(v3sub(pts[i], pts[i - 1]));
  // tube radius per raw sample (eases from the previous piece's radius)
  const rawRad = new Float64Array(rawN).fill(def.halfWidth);
  {
    let prev = def.halfWidth;
    for (const r of ranges) {
      const target = r.piece.tubeRadius ?? prev;
      for (let i = r.i0; i <= r.i1; i++) {
        const t = Math.min(1, (cum[i] - cum[r.i0]) / 40);
        rawRad[i] = prev + (target - prev) * t;
      }
      prev = target;
    }
  }
  const err = v3sub(pts[0], pts[rawN - 1]);
  const closureError = v3len(err);
  const headingError = Math.acos(Math.max(-1, Math.min(1, v3dot(v3norm(f), v3(0, 0, -1))))) * 180 / Math.PI;
  if (headingError > 1 && !def.open) console.warn(`[track ${def.id}] pieces don't turn a full circle (heading off by ${headingError.toFixed(1)} deg)`);
  if (!def.open) for (let i = 0; i < rawN; i++) pts[i] = v3add(pts[i], v3scale(err, cum[i] / cum[rawN - 1]));

  // recompute arc length after shear; last point == first point
  const sArr = new Float64Array(rawN);
  for (let i = 1; i < rawN; i++) sArr[i] = sArr[i - 1] + v3len(v3sub(pts[i], pts[i - 1]));
  const length = sArr[rawN - 1];

  // ---- resample uniformly (~1m) ----
  const n = Math.round(length);
  const ds = length / n;
  const pos = new Float64Array(n * 3);
  const upA = new Float64Array(n * 3);
  const rollA = new Float64Array(n);
  const radius = new Float64Array(n);
  let seg = 0;
  for (let j = 0; j < n; j++) {
    const s = j * ds;
    while (seg < rawN - 2 && sArr[seg + 1] < s) seg++;
    const t = (s - sArr[seg]) / (sArr[seg + 1] - sArr[seg] || 1);
    const a = pts[seg], b = pts[seg + 1];
    pos[j * 3] = a.x + (b.x - a.x) * t;
    pos[j * 3 + 1] = a.y + (b.y - a.y) * t;
    pos[j * 3 + 2] = a.z + (b.z - a.z) * t;
    const ua = ups[seg], ub = ups[seg + 1];
    upA[j * 3] = ua.x + (ub.x - ua.x) * t;
    upA[j * 3 + 1] = ua.y + (ub.y - ua.y) * t;
    upA[j * 3 + 2] = ua.z + (ub.z - ua.z) * t;
    rollA[j] = rolls[seg] + (rolls[seg + 1] - rolls[seg]) * t;
    radius[j] = rawRad[seg] + (rawRad[seg + 1] - rawRad[seg]) * t;
  }

  // ---- frames: tangent by central difference, up orthonormalized + bank roll ----
  const tan = new Float64Array(n * 3);
  const up = new Float64Array(n * 3);
  const right = new Float64Array(n * 3);
  const get = (arr: Float64Array, i: number): V3 => {
    i = def.open ? Math.max(0, Math.min(n - 1, i)) : ((i % n) + n) % n;
    return { x: arr[i * 3], y: arr[i * 3 + 1], z: arr[i * 3 + 2] };
  };
  const set = (arr: Float64Array, i: number, v: V3) => { arr[i * 3] = v.x; arr[i * 3 + 1] = v.y; arr[i * 3 + 2] = v.z; };
  for (let i = 0; i < n; i++) {
    const T = v3norm(v3sub(get(pos, i + 1), get(pos, i - 1)));
    let U = get(upA, i);
    U = v3norm(v3sub(U, v3scale(T, v3dot(U, T))));
    if (rollA[i] !== 0) U = v3norm(v3rotate(U, T, rollA[i]));
    set(tan, i, T); set(up, i, U); set(right, i, v3cross(T, U));
  }
  const curv = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const dT = v3scale(v3sub(get(tan, i + 1), get(tan, i - 1)), 1 / (2 * ds));
    curv[i] = v3dot(dT, get(right, i));
  }

  // ---- features & pillars ----
  const features: Feature[] = [];
  const pillars: Pillar[] = [];
  const zones: Zone[] = [];
  for (const r of ranges) {
    const s0 = sArr[r.i0], s1 = sArr[r.i1];
    const pc = r.piece;
    if (pc.type === 'ramp') features.push({ type: 'ramp', s0, s1, launch: pc.launch ?? 0.28, height: pc.height ?? 3 });
    if (pc.type === 'gap') features.push({ type: 'gap', s0, s1 });
    if (pc.type === 'loop') features.push({ type: 'loop', s0, s1 });
    if (pc.type === 'fork') {
      const risky: -1 | 1 = pc.risky === 'left' ? -1 : 1;
      const safe = -risky as -1 | 1;
      const gapLen = pc.gap ?? 22;
      zones.push({ type: 'median', s0: s0 + 12, s1: s1 - 12, risky });
      // risky: pad -> ramp -> gap -> landing pad
      const r0 = s0 + 55;
      zones.push({ type: 'boost', s0: s0 + 25, s1: s0 + 45, lane: risky });
      features.push({ type: 'ramp', s0: r0, s1: r0 + 28, launch: 0.3, height: 3.5, lane: risky });
      features.push({ type: 'gap', s0: r0 + 28, s1: r0 + 28 + gapLen, lane: risky });
      const land = r0 + 28 + gapLen + 18;
      if (land + 20 < s1 - 15) zones.push({ type: 'boost', s0: land, s1: land + 20, lane: risky });
      // safe: rough surface + a few low blocks to weave around
      zones.push({ type: 'rough', s0: s0 + 30, s1: s1 - 30, lane: safe });
      if (pc.blocks !== false) {
        const hw = def.halfWidth;
        const lanes = [0.3, 0.75, 0.45];
        for (let k = 0, s = s0 + 70; s < s1 - 50; s += 55, k++) {
          pillars.push({ s, d: safe * hw * lanes[k % lanes.length], radius: 1.3, height: 1.2, block: true });
        }
      }
    }
    if ((pc.type === 'straight' || pc.type === 'turn') && pc.pillars) {
      for (const pd of pc.pillars) {
        // in tunnels, columns run floor to ceiling
        pillars.push(pd.block
          ? { s: s0 + (s1 - s0) * pd.at, d: pd.d, radius: pd.radius ?? 1.3, height: pd.height ?? 1.2, block: true }
          : { s: s0 + (s1 - s0) * pd.at, d: pd.d, radius: pd.radius ?? 1.6, height: pd.height ?? (def.tunnel ? 999 : 14) });
      }
    }
  }
  features.sort((a, b) => a.s0 - b.s0);
  zones.sort((a, b) => a.s0 - b.s0);

  const pieceStarts = ranges.map((r) => sArr[r.i0]);
  return { length, n, pos, tan, up, right, curv, radius, features, pillars, zones, pieceStarts, closureError, headingError };
}
