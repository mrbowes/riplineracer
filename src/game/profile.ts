// Persistent player profile (local for now; moves server-side with multiplayer).
// Cosmetic unlocks (bike colors, jackets, helmets) will hang off this.

export interface Profile {
  name: string;
  credits: number;
  unlocked: string[];
  equipped: { bikeColor?: string; jacket?: string; helmet?: string };
}

const KEY = 'riplineracer.profile.v1';

export function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { name: '', credits: 0, unlocked: [], equipped: {}, ...JSON.parse(raw) };
  } catch { /* storage unavailable */ }
  return { name: '', credits: 0, unlocked: [], equipped: {} };
}

export function saveProfile(p: Profile) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* ignore */ }
}
