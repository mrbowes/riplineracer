// Roguelite in-race upgrades: after each lap you're offered 3 and pick 1.
// "stack" upgrades last for the race (some are lost on death); "instant" ones fire once.

import { CONFIG } from './config';

export type UpgradeId =
  | 'grip' | 'overdrive' | 'torque' | 'plating' | 'chassis'
  | 'nanorepair' | 'slingshot' | 'quickreel' | 'longline' | 'whiplash' | 'razorline';

export type UpgradeCategory = 'handling' | 'speed' | 'acceleration' | 'defense' | 'health' | 'ripline';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  category: UpgradeCategory;
  description: string;
  kind: 'stack' | 'instant';
  maxStacks: number;
}

export const UPGRADES: Record<UpgradeId, UpgradeDef> = {
  grip:       { id: 'grip', name: 'Mag Tires', category: 'handling', description: '+15% steering, +20% grip', kind: 'stack', maxStacks: 5 },
  overdrive:  { id: 'overdrive', name: 'Overdrive', category: 'speed', description: '+6% top speed', kind: 'stack', maxStacks: 6 },
  torque:     { id: 'torque', name: 'Torque Coil', category: 'acceleration', description: '+15% acceleration', kind: 'stack', maxStacks: 5 },
  plating:    { id: 'plating', name: 'Plated Frame', category: 'defense', description: '-12% damage taken', kind: 'stack', maxStacks: 5 },
  chassis:    { id: 'chassis', name: 'Heavy Chassis', category: 'health', description: '+20 max health', kind: 'stack', maxStacks: 5 },
  nanorepair: { id: 'nanorepair', name: 'Nano Repair', category: 'health', description: 'Recover 50% health over 5s', kind: 'instant', maxStacks: 99 },
  slingshot:  { id: 'slingshot', name: 'Slingshot', category: 'speed', description: 'Instant +40% speed burst', kind: 'instant', maxStacks: 99 },
  quickreel:  { id: 'quickreel', name: 'Quick Reel', category: 'ripline', description: '-20% ripline cooldown', kind: 'stack', maxStacks: 3 },
  longline:   { id: 'longline', name: 'Long Line', category: 'ripline', description: '+20% ripline range', kind: 'stack', maxStacks: 3 },
  whiplash:   { id: 'whiplash', name: 'Whiplash', category: 'ripline', description: '+35% release boost', kind: 'stack', maxStacks: 4 },
  razorline:  { id: 'razorline', name: 'Razor Line', category: 'ripline', description: '+25% line barrier damage', kind: 'stack', maxStacks: 4 },
};

export const UPGRADE_IDS = Object.keys(UPGRADES) as UpgradeId[];

export interface BikeStats {
  topSpeed: number;
  accel: number;
  steerMult: number;
  grip: number;
  damageMult: number;
  maxHealth: number;
  ripCooldown: number;
  ripRange: number;
  releaseBoost: number;
  barrierDamageMult: number;
}

export function countStacks(upgrades: readonly UpgradeId[], id: UpgradeId) {
  let n = 0;
  for (const u of upgrades) if (u === id) n++;
  return n;
}

export function computeStats(upgrades: readonly UpgradeId[]): BikeStats {
  const n = (id: UpgradeId) => countStacks(upgrades, id);
  const b = CONFIG.bike, r = CONFIG.ripline;
  return {
    topSpeed: b.topSpeed * (1 + 0.06 * n('overdrive')),
    accel: b.accel * (1 + 0.15 * n('torque')),
    steerMult: 1 + 0.15 * n('grip'),
    grip: b.grip * (1 + 0.2 * n('grip')),
    damageMult: Math.pow(0.88, n('plating')),
    maxHealth: b.maxHealth + 20 * n('chassis'),
    ripCooldown: r.cooldown * Math.pow(0.8, n('quickreel')),
    ripRange: r.range * (1 + 0.2 * n('longline')),
    releaseBoost: r.releaseBoost * (1 + 0.35 * n('whiplash')),
    barrierDamageMult: 1 + 0.25 * n('razorline'),
  };
}

/** Pick `count` distinct upgrades that haven't hit their stack cap. */
export function rollOffer(upgrades: readonly UpgradeId[], rand: () => number, count = CONFIG.upgrades.choices): UpgradeId[] {
  const pool = UPGRADE_IDS.filter((id) => countStacks(upgrades, id) < UPGRADES[id].maxStacks);
  const out: UpgradeId[] = [];
  while (out.length < count && pool.length) {
    const i = Math.floor(rand() * pool.length);
    out.push(pool.splice(i, 1)[0]);
  }
  return out;
}
