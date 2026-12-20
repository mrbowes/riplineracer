import type { BikeStats, UpgradeId } from './upgrades';

/** What a player (human, bot or network peer) wants to do this tick. */
export interface InputState {
  steer: number;        // -1 (left) .. 1 (right)
  throttle: number;     // 0..1
  brake: number;        // 0..1
  jump: boolean;
  powerTurn: boolean;
  boost: boolean;       // held
  ripLeft: boolean;     // held
  ripRight: boolean;    // held
  /** 1-3 to choose an upgrade card, 0 = none */
  pick: number;
  /** Flight only: -1 (dive) .. 1 (climb) */
  pitch: number;
  /** Mouse-aimed ripline: held to fire/stay latched */
  aimFire: boolean;
  /** Aim direction relative to the track at the rider: yaw (+ = right of track direction), pitch (+ = up) */
  aimYaw: number;
  aimPitch: number;
  /**
   * How much the bike follows the road's curve on its own (0..1). 1 = fully
   * (keep the stick centred and you go round the bend); 0 = none (you steer the
   * whole curve yourself). Unset = CONFIG.bike.turnAssist.
   */
  turnAssist?: number;
}

export const emptyInput = (): InputState => ({
  steer: 0, throttle: 0, brake: 0, jump: false, powerTurn: false, boost: false, ripLeft: false, ripRight: false, pick: 0, pitch: 0, aimFire: false, aimYaw: 0, aimPitch: 0,
});

/** Something a ripline can latch onto. Bike anchors are how player-tethering works. */
export type Anchor =
  | { kind: 'pillar'; index: number }
  | { kind: 'wall'; s: number; d: number; h?: number }
  | { kind: 'bike'; id: number };

export type RipPhase = 'ready' | 'flying' | 'attached' | 'cooldown';

export interface RiplineState {
  phase: RipPhase;
  side: -1 | 1;
  /** fired with the mouse (held with aimFire) rather than Q/E */
  aimed: boolean;
  /** seconds a rider has been held on this line (tether damage ramps with it) */
  tetherTime: number;
  tetherAcc: number;
  anchor: Anchor | null;
  /** projectile flight */
  flightTime: number;
  flightDuration: number;
  ropeLen: number;
  targetLen: number;
  attachTime: number;
  swept: number;
  /** unit direction anchor->rider last tick (to measure how far you've swung) */
  lastDir: [number, number, number];
  cooldown: number;
  cooldownMax: number;
  /** victims recently hit by this line -> sim time, to avoid multi-hits */
  hitVictims: Map<number, number>;
  /** anchor position last tick (for moving-line barrier checks) */
  prevAnchorS: number;
  prevAnchorD: number;
}

export type BikeState = 'racing' | 'falling' | 'dead';

export interface UpgradeOffer { choices: UpgradeId[]; expires: number }

export interface Bike {
  id: number;
  name: string;
  isBot: boolean;
  color: number;

  // track-space kinematics
  s: number; d: number; h: number;
  vs: number; vd: number; vh: number;
  heading: number;          // radians relative to track direction (+ = right)
  pitch: number;            // flight only: radians nose-up
  grounded: boolean;
  prevS: number; prevD: number;
  /** on a boost pad last tick */
  onPad?: boolean;

  state: BikeState;
  health: number;
  upgrades: UpgradeId[];
  stats: BikeStats;
  rip: RiplineState;

  respawnTimer: number;
  invulnTimer: number;
  fallTimer: number;
  boostTimer: number;      // loot speed boost
  boostTank: number;       // 0..1 shift-boost meter
  boosting: boolean;       // shift boost firing this tick
  boostRecharge: number;   // delay before the tank refills
  regenTimer: number;
  regenRate: number;

  // laps & scoring
  laps: number;
  lapStartTime: number;
  lastLapTime: number;
  bestLap: number;
  passedHalf: boolean;
  scoreBanked: number;
  scoreUnbanked: number;
  creditsEarned: number;
  cleanStreak: number;
  hitThisLap: boolean;
  lapsSinceDeath: number;
  kills: number;
  deaths: number;
  joinTime: number;
  lastAttacker: { id: number; time: number } | null;

  offer: UpgradeOffer | null;
  prevInput: InputState;
  /** last applied steer, for visuals */
  steerVisual: number;
  powerTurning: boolean;
}

export type GameEvent =
  | { type: 'damage'; victim: number; attacker: number | null; amount: number; cause: DamageCause }
  | { type: 'wrecked'; victim: number; killer: number | null; cause: DamageCause | 'fell'; points: number }
  | { type: 'lap'; bike: number; lapTime: number; points: number; clean: boolean; multiplier: number; best: boolean }
  | { type: 'ripFire'; bike: number }
  | { type: 'ripAttach'; bike: number; anchor: Anchor }
  | { type: 'ripRelease'; bike: number; boost: number }
  | { type: 'ripSnap'; bike: number }
  | { type: 'ripMiss'; bike: number }
  | { type: 'pickup'; bike: number; kind: LootKind }
  | { type: 'upgrade'; bike: number; upgrade: string }
  | { type: 'jump'; bike: number }
  | { type: 'launch'; bike: number }
  | { type: 'land'; bike: number; impact: number }
  | { type: 'respawn'; bike: number }
  | { type: 'wallHit'; side: -1 | 1; panel: number; hp: number }
  | { type: 'wallBreak'; side: -1 | 1; panel: number; s: number; by: number }
  | { type: 'pillarHit'; index: number; hp: number }
  | { type: 'pillarBreak'; index: number; by: number }
  | { type: 'repair'; what: 'wall' | 'pillar' }
  | { type: 'boostPad'; bike: number }
  | { type: 'derbyStart' }
  | { type: 'zoneStage'; stage: number; shrinking: boolean }
  | { type: 'derbyOver'; winner: number | null };

/** Result of a ripline raycast through the real (curved) track. */
export interface RayHit {
  anchor: Anchor;
  kind: 'pillar' | 'wall' | 'bike';
  /** track-space hit point */
  s: number; d: number; h: number;
  /** distance from the ray origin */
  dist: number;
}

export type DamageCause = 'wall' | 'pillar' | 'bike' | 'line' | 'tether' | 'debris' | 'zone';
export type LootKind = 'speed' | 'health';

/** A chunk of broken wall/pillar lying on the road: a light obstacle. */
export interface Debris { id: number; s: number; d: number; vs: number; vd: number; r: number; spin: number; cool?: number }

export interface Loot { id: number; s: number; d: number; h: number; kind: LootKind; active: boolean; respawnAt: number }
