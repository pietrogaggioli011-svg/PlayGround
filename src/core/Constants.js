// Tutti i numeri di bilanciamento, configurazione e colori del gioco.
// Nessun "numero magico" nella logica: si modifica qui.

export const WORLD = {
  BLOCK: 36, // lato di un isolato (m)
  ROAD: 14, // larghezza strada (m)
  GRID: 3, // isolati da -GRID a +GRID su ogni asse
  BOUNDS: 205, // limite orizzontale area giocabile
  CEILING: 230, // quota massima di volo
  GRAVITY: 32,
  PLAZA: { i: 0, j: 0 },
  BOSS_ARENA: { i: 0, j: -3 },
  TOWER: { i: 1, j: -3 },
  SEED: 1337,
};
WORLD.CELL = WORLD.BLOCK + WORLD.ROAD;

export const CAMERA = {
  FOV: 68,
  FOV_BOOST: 84,
  FOV_ZOOM: 52,
  NEAR: 0.1,
  FAR: 2600,
  DIST_GROUND: 6.4,
  DIST_AIR: 9.5,
  DIST_BOOST: 11.5,
  DIST_COMBO: 4.9,
  DIST_SPECIAL: 4.2,
  PIVOT_HEIGHT: 1.65,
  SHOULDER: 0.6,
  SENSITIVITY: 0.0022,
  PITCH_MIN: -0.75,
  PITCH_MAX: 1.25,
  FOLLOW_LAMBDA: 14,
  FOLLOW_LAMBDA_AIR: 9,
  SHAKE_OFFSET: 0.5,
  SHAKE_ROLL: 0.045,
  SHAKE_DECAY: 1.7,
  LOCK_YAW_LAMBDA: 4,
};

export const HEROES = {
  ironman: {
    id: 'ironman',
    name: 'Iron Man',
    tagline: 'Volo libero, repulsori e missili',
    maxHealth: 320,
    maxEnergy: 100,
    energyRegen: 15,
    healthRegen: 10,
    healthRegenDelay: 5,
    radius: 0.55,
    height: 1.95,
    ground: { speed: 7.5, sprint: 11, accel: 38, turn: 14 },
    flight: {
      speed: 24,
      boost: 54,
      accel: 2.6, // accelerazione progressiva (lambda)
      boostAccel: 1.5,
      brakeAccel: 7.5,
      hoverAccel: 3.2,
      vertical: 15,
      throttleRamp: 0.9, // secondi per arrivare a piena spinta
      boostDrain: 16,
      skimAltitude: 1.5,
      skimMinSpeed: 13,
    },
    takeoffImpulse: 15,
    dash: { impulse: 36, cost: 14, cooldown: 0.42, iframes: 0.38 },
    landing: { hardSpeed: 13, radius: 7.5, damage: 45, recovery: 0.55 },
    repulsor: { damage: 11, interval: 0.15, speed: 150, knock: 3.5, comboEvery: 4, bigDamage: 30, bigKnock: 11 },
    melee: { range: 3.0, damage: [14, 16, 34], knock: [3, 3.5, 14] },
    charge: { min: 0.22, max: 1.2, damage: [32, 120], radius: 1.3, blast: [3.2, 7.5], energy: 18 },
    missiles: { count: 6, damage: 36, radius: 4.2, cooldown: 7, energy: 28, speed: 40 },
    unibeam: { duration: 2.2, dps: 170, radius: 1.7, cooldown: 13, energy: 50, range: 140 },
    finisher: { range: 7.5, hpThreshold: 0.32, damage: 999 },
  },
};

export const ENEMIES = {
  grunt: {
    name: 'Predone', hp: 60, speed: 6.6, damage: 14, range: 2.3, windup: 0.5, recover: 0.55, cooldown: 1.3,
    radius: 0.55, height: 1.9, mass: 1, poise: 20, score: 100,
  },
  gunner: {
    name: 'Tiratore', hp: 45, speed: 5.4, damage: 9, rangeMin: 12, rangeMax: 24, fireInterval: 2.1, windup: 0.55,
    projectileSpeed: 34, radius: 0.5, height: 1.85, mass: 0.9, poise: 15, score: 120,
  },
  drone: {
    name: 'Drone', hp: 34, speed: 11, damage: 8, altitude: [6, 15], orbit: 15, fireInterval: 1.9, windup: 0.45,
    projectileSpeed: 38, radius: 0.75, height: 0.9, mass: 0.6, poise: 10, score: 130,
  },
  brute: {
    name: 'Bruto', hp: 340, speed: 3.9, damage: 32, range: 4.2, slamRadius: 6, windup: 1.0, recover: 1.0, cooldown: 2.6,
    chargeSpeed: 17, radius: 1.2, height: 3.3, mass: 4, poise: 90, score: 500,
  },
};

export const WAVES = [
  { title: 'Prima ondata', spawns: { grunt: 6, gunner: 2 } },
  { title: 'Rinforzi dal cielo', spawns: { grunt: 6, gunner: 3, drone: 4 } },
  { title: 'Arriva un Bruto', spawns: { grunt: 8, gunner: 3, drone: 4, brute: 1 } },
  { title: 'Assalto totale', spawns: { grunt: 9, gunner: 4, drone: 6, brute: 2 } },
];

export const COMBAT = {
  COMBO_TIMEOUT: 2.6,
  HITSTOP_LIGHT: 0.035,
  HITSTOP_HEAVY: 0.085,
  PERFECT_DODGE_WINDOW: 0.18,
  PERFECT_DODGE_SLOW: 0.35,
  PERFECT_DODGE_TIME: 0.6,
  LOCK_RANGE: 70,
  AIM_ASSIST_ANGLE: 0.12, // radianti
  STAGGER_TIME: 0.45,
  KNOCKDOWN_TIME: 1.1,
};

export const QUALITY = {
  low: {
    label: 'Bassa', pixelRatio: 0.75, shadows: false, shadowMapSize: 1024, bloom: false, msaa: 0,
    maxParticles: 1400, maxDebris: 90, distantBuildings: 140, enemyShadows: false, maxEnemies: 14, smokeColumns: 3,
  },
  medium: {
    label: 'Media', pixelRatio: 1, shadows: true, shadowMapSize: 2048, bloom: true, msaa: 2,
    maxParticles: 3200, maxDebris: 180, distantBuildings: 280, enemyShadows: false, maxEnemies: 22, smokeColumns: 6,
  },
  high: {
    label: 'Alta', pixelRatio: 1.5, shadows: true, shadowMapSize: 4096, bloom: true, msaa: 4,
    maxParticles: 6000, maxDebris: 300, distantBuildings: 420, enemyShadows: true, maxEnemies: 30, smokeColumns: 9,
  },
};

export const BLOOM = { strength: 0.75, radius: 0.55, threshold: 0.92 };

export const DAY_NIGHT = {
  DAY_LENGTH: 480, // secondi reali per 24 ore di gioco
  START_HOUR: 17.4,
};

export const AUDIO = {
  MASTER: 0.8,
  MUSIC: 0.42,
  SFX: 0.9,
  AMBIENT: 0.45,
  // File audio esterni opzionali: se presenti in public/audio sostituiscono il suono sintetizzato.
  // File audio esterni opzionali (in public/audio/). Se elencati qui sostituiscono la sintesi:
  // es. { music: 'audio/music.mp3', explosion: 'audio/explosion.mp3', repulsor: 'audio/repulsor.mp3', punch: 'audio/punch.mp3' }
  FILES: {},
};

export const COLORS = {
  repulsor: 0x8fdcff,
  repulsorCore: 0xffffff,
  thruster: 0x9fd8ff,
  thrusterHot: 0xffb46b,
  missileFlame: 0xffa040,
  explosion: 0xff8a3a,
  alienEnergy: 0x7dff6a,
  alienPlasma: 0xb36bff,
  enemyTelegraph: 0xff3b3b,
  portal: 0x9a5cff,
};
