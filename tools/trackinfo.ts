// Usage: npx vite-node tools/trackinfo.ts src/content/tracks/<file>.json
import { readFileSync } from 'fs';
import { Track, TrackDef } from '../src/sim/track';
const def = JSON.parse(readFileSync(process.argv[2], 'utf8')) as TrackDef;
const t = new Track(def);
let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
for (let s = 0; s < t.length; s += 5) { const p = t.frame(s).pos; minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
console.log(JSON.stringify({ id: def.id, length: Math.round(t.length), closure: +t.closureError.toFixed(1), heading: +t.headingError.toFixed(2), y: [Math.round(minY), Math.round(maxY)], x: [Math.round(minX), Math.round(maxX)], z: [Math.round(minZ), Math.round(maxZ)], features: t.features.length, zones: t.zones.length, pillars: t.pillars.length }));
// overlaps: non-neighbouring stretches that come too close at a similar height
const pts: { s: number; x: number; y: number; z: number }[] = [];
for (let s = 0; s < t.length; s += 4) { const p = t.frame(s).pos; pts.push({ s, ...p }); }
const clash: string[] = [];
for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
  const a = pts[i], b = pts[j];
  const ds = Math.min(b.s - a.s, t.length - (b.s - a.s));
  if (ds < 120) continue;
  if (Math.abs(a.y - b.y) > 10) continue;
  if (Math.hypot(a.x - b.x, a.z - b.z) < def.halfWidth * 2 + 6) { clash.push(`${Math.round(a.s)}~${Math.round(b.s)}`); j += 10; }
}
console.log('clashes:', clash.slice(0, 12).join(' ') || 'none');
console.log('pieces:', def.pieces.map((p, i) => `${i}:${p.type}${'angle' in p ? p.angle : ''}@${Math.round(t.pieceStarts[i])}`).join(' '));
