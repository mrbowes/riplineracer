// All gameplay tunables in one place. Units: meters, seconds, m/s.
// Tweak freely while playtesting; nothing else should hard-code these numbers.

export const CONFIG = {
  tickRate: 60,

  race: {
    durationMinutes: 120,
    /** Race windows line up with even UTC hours, so everyone shares one clock. */
    alignToWallClock: true,
    botCount: 7,
    /** in-game hours that pass per real hour (6 = a 2-hour race spans 12 hours of daylight/night) */
    timeSpeed: 6,
  },

  physics: {
    gravity: 30,             // arcade-heavy gravity for snappy jumps
    bikeRadius: 1.0,
    jumpSpeed: 12,           // vertical speed from Space (peak ~2.4m)
    airSteer: 0.35,
    curvePush: 0.12,         // fraction of real centripetal force that pushes you outward on curves
    loopMinSpeed: 32,        // below this at the top of a loop you fall off
    fallTime: 1.2,           // seconds of falling before you count as wrecked
  },

  bike: {
    topSpeed: 80,
    accel: 26,
    brake: 45,
    coastDrag: 6,
    overspeedBleed: 0.5,     // how fast speeds above top speed decay (per second, fraction of excess)
    turnAssist: 1,           // default auto-follow of curves (bots); players set their own in Settings
    steerLow: 2.4,           // rad/s at low speed
    steerHigh: 1.35,         // rad/s at top speed
    grip: 7,
    powerTurnGrip: 2.2,
    powerTurnSteerMult: 1.9,
    powerTurnDrag: 10,
    maxHealth: 100,
  },

  ripline: {
    range: 65,
    cooldown: 2.0,           // seconds after release before you can fire again
    missCooldown: 0.6,
    projectileSpeed: 450,
    maxAttachTime: 4.0,      // line snaps after this long
    reelSpeed: 25,           // m/s the line reels in toward swing radius (pillars & bikes)
    pillarSwingRadius: 9,
    bikeTetherRadiusFactor: 0.8,
    maxSwingSpeedMult: 1.7,  // swing can push you to 1.7x top speed
    releaseBoost: 0.18,      // up to +18% speed for a perfectly timed release after a half circle
    coneMin: 0.14,           // auto-target cone, radians off your heading (per side)
    coneMax: 2.45,
    preferredAngle: 0.75,
    wallRayAngle: 0.9,       // wall anchors are found along a ray ~50 degrees off heading
    barrierHeight: 1.6,      // jump higher than this to clear a line
    barrierBaseDamage: 35,
    barrierSpeedDamage: 0.25,
    barrierSpeedKeep: 0.45,
    /**
     * Tethering a rider hurts them, ramping up the longer you hold:
     * damage/sec = tetherDamageRamp * secondsHeld. 6.25 -> a full 4s hold = 50 damage.
     */
    tetherDamageRamp: 6.25,
    /** Mouse-aimed shots: walls reel in to this fraction of the hit distance (min 10m) */
    aimWallReel: 0.8,
    /** Mouse-aimed shots can latch onto riders even when allowBikeAnchors is off */
    aimHitsRiders: true,
    /** Aim assist: how close the aim ray must pass to a rider / pillar edge (m) */
    aimRiderRadius: 2.4,
    aimPillarMargin: 0.6,
    /** Ripline-to-player for Q/E auto-aim. Off by default; enable with ?bikeAnchors=1 */
    allowBikeAnchors: false,
  },

  combat: {
    wallDamageK: 0.8,
    wallDamageThreshold: 5,  // lateral impact speed below this is a free scrape
    pillarDamageK: 0.75,
    bikeCollisionK: 0.6,
    bikeCollisionThreshold: 3,
    respawnDelay: 2.0,
    invulnTime: 2.0,
    attackerCreditWindow: 5, // seconds a hit counts toward a kill/knock-off credit
  },

  scoring: {
    lapPoints: 100,
    cleanStep: 0.1,          // +10% lap points per consecutive clean lap
    cleanMax: 2.0,
    damagePointsPerHp: 1,
    killPoints: 50,
    knockOffPoints: 75,
    bountyPerLap: 25,        // bounty grows with laps survived
    bountyMax: 500,
    creditsRate: 0.1,        // persistent credits earned per banked point
    /** What you lose on death besides unbanked points: 'none' | 'half' | 'all' perks */
    deathPerkLoss: 'half' as 'none' | 'half' | 'all',
  },

  /** Destruction derby: last rider standing in a shrinking arena. */
  derby: {
    riders: 8,
    countdown: 3.5,
    /** arena half-size grows with the number of riders */
    baseHalf: 52, halfPerSqrtRider: 10,
    /** zone stages: [hold seconds, shrink seconds, radius as a fraction of the start] */
    stages: [[18, 22, 0.72], [14, 22, 0.48], [12, 20, 0.3], [10, 18, 0.16]] as [number, number, number][],
    minRadius: 14,
    zoneDps: [5, 8, 12, 16, 22],
    ramK: 0.5,             // ram damage per m/s of closing speed (you take less when you're the one ramming)
    ramThreshold: 6,
    endWallDamageK: 1.6,
    resultsSeconds: 7,
  },

  /** Route-fork surfaces. */
  zones: {
    boostPadTop: 1.3,     // pads can push you to 130% of top speed
    boostPadAccel: 45,    // m/s² while on a pad
    roughTop: 0.78,       // rough tarmac caps you at 78% of top speed
    roughDrag: 18,        // m/s² of braking above that cap
  },

  /** Destructible walls & pillars (road tracks). */
  destruction: {
    wallPanel: 4,           // meters per wall panel
    wallHP: 70,
    wallHitCap: 0.75,       // one hit takes at most this fraction (so ≥2 hard hits)
    wrecksBreakWall: 999,   // a rider wrecking against the barrier blows the panel out
    wallDamageK: 2.0,       // panel damage per m/s of sideways impact
    wallMinImpact: 6,       // gentler scrapes don't hurt the wall
    pillarHP: 180,
    pillarDamageK: 2.2,
    repairMin: 300,         // seconds before a damaged/broken piece is rebuilt
    repairMax: 600,
    fallMargin: 1.5,        // how far past a broken wall before you go over the edge
    debrisPerPanel: 3,
    debrisPerPillar: 6,
    debrisMax: 260,
    debrisSlow: 0.93,       // speed kept when you clip a chunk
    debrisDamage: 3,
    debrisFriction: 2.5,
  },

  /** Shift boost: limited tank that recharges. */
  boost: {
    capacity: 2.5,          // seconds of boost when full
    rechargeTime: 7,        // seconds to refill from empty
    rechargeDelay: 0.8,     // wait after you stop boosting before it refills
    minToStart: 0.2,        // need this fraction of the tank to (re)start a boost
    topSpeedMult: 1.3,
    accelMult: 2.4,
  },

  /** Flight mode (underwater tunnel). Uses bike stats for speed/accel. */
  fly: {
    pitchRate: 1.7,         // rad/s nose up/down
    maxPitch: 1.0,          // ~57 degrees
    autoLevel: 1.2,         // how fast the nose drifts back to level with no input
    shipRadius: 1.2,
    gripMult: 0.85,         // a touch floatier than the bike
    curvePushMult: 0.6,
    lineHitRadius: 1.8,     // lines are thick energy cables underwater
    pillarSwingRadius: 6.5, // tighter swings than the bike: the tube is ~32m across
  },

  loot: {
    count: 10,
    respawnSeconds: 8,
    pickupRadius: 2.6,
    speedBoostDuration: 3,
    speedBoostMult: 1.25,
    speedBoostKick: 12,
    healthAmount: 35,
  },

  upgrades: {
    offerTimeout: 10,
    choices: 3,
  },
};

export type GameConfig = typeof CONFIG;
