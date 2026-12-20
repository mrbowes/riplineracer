// Playable levels: a track, the city it's set in, and how its races tend to look.

import { TrackDef } from '../sim/track';
import neonLoop from './tracks/neon-loop.json';
import sfBay from './tracks/sf-bay.json';
import tokyo from './tracks/tokyo-shuto.json';
import london from './tracks/london-river.json';
import rio from './tracks/rio-serra.json';

/** Relative chance of each part of the day: dawn, morning, noon, afternoon, golden hour, dusk, night. */
export type TodWeights = [number, number, number, number, number, number, number];

export interface LevelInfo {
  id: string;
  name: string;
  /** short line under the name on the level picker */
  place: string;
  track: TrackDef;
  /** environment theme id (see render/environment.ts) */
  env: string;
  tod: TodWeights;
  weather?: 'rain';
  /** 1-4: rough difficulty / size */
  tier: number;
}

export const LEVELS: LevelInfo[] = [
  { id: 'loop', name: 'Neon Loop', place: 'Test track', track: neonLoop as TrackDef, env: 'cyberpunk', tod: [3, 1, 1, 1, 3, 2, 1.2], tier: 0 },
  { id: 'sf', name: 'Bay Run', place: 'San Francisco', track: sfBay as TrackDef, env: 'sf', tod: [3, 3, 1, 1, 2.5, 1, 0.6], tier: 1 },
  { id: 'tokyo', name: 'Shuto Neon', place: 'Tokyo', track: tokyo as TrackDef, env: 'tokyo', tod: [0.4, 0.3, 0.3, 0.3, 0.6, 2, 7], tier: 2 },
  { id: 'london', name: 'Riverside Circuit', place: 'London', track: london as TrackDef, env: 'london', tod: [1, 2, 2, 2, 1, 2, 2], weather: 'rain', tier: 3 },
  { id: 'rio', name: 'Serra Sprint', place: 'Rio de Janeiro', track: rio as TrackDef, env: 'rio', tod: [1, 1, 1, 2, 6, 2, 1], tier: 4 },
];

export const levelById = (id: string | null | undefined) => LEVELS.find((l) => l.id === id) ?? LEVELS[0];
