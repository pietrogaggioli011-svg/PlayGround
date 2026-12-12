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
    controls: [
      ['W A S D', 'Muoviti / vola'], ['Spazio', 'Decolla / sali'], ['C', 'Scendi / atterra'],
      ['Shift', 'Dash (tocco) · Boost (tieni)'], ['Click sx', 'Repulsori / combo corpo a corpo'],
      ['Click dx', 'Tieni: raggio caricato'], ['Q', 'Micro-missili'], ['E', 'Unibeam'], ['F', 'Finisher su nemico stordito'],
    ],
    hint: 'Spazio per decollare · Click sinistro per sparare',
  },

  hulk: {
    id: 'hulk',
    name: 'Hulk',
    tagline: 'Forza bruta, super salti e onde d\'urto',
    energyName: 'Rabbia',
    maxHealth: 560,
    maxEnergy: 100,
    energyRegen: 8,
    healthRegen: 14,
    healthRegenDelay: 5,
    radius: 0.95,
    height: 2.9,
    scale: 1.42,
    ground: { speed: 8.5, sprint: 15, accel: 9, turn: 10, airControl: 1.6 },
    jump: { speed: 13, superMin: 0.18, superMax: 0.9, superUp: [20, 30], superForward: [14, 30] },
    dodge: { impulse: 19, dur: 0.32, cost: 0, cooldown: 0.55, iframes: 0.34 },
    guard: { reduction: 0.75, energyPerDmg: 0.35, parryWindow: 0.2, counterWindow: 1.3 },
    landing: { hardSpeed: 17, radius: 8.5, damage: 55, recovery: 0.45 },
    melee: { range: 3.7, damage: [22, 24, 30, 58], knock: [5, 5, 9, 17], launch: [1.5, 1.5, 2, 9] },
    heavy: { min: 0.15, max: 1.0, damage: [45, 150], radius: [4, 9] },
    clap: { cooldown: 6, energy: 22, range: 20, arc: 0.55, damage: 42, knock: 24 },
    rage: { cooldown: 18, energy: 40, duration: 9, damageMul: 1.5, defenseMul: 0.5, speedMul: 1.12 },
    rampage: { damage: 26, knock: 16 },
    finisher: { range: 7.5, hpThreshold: 0.32, damage: 999 },
    camera: { dist: 8.2, height: 2.55, combo: 6.6 },
    controls: [
      ['W A S D', 'Muoviti'], ['Spazio', 'Salto · tieni e rilascia: super salto'], ['Shift', 'Schivata (tocco) · Carica furiosa (tieni)'],
      ['Click sx', 'Combo di pugni · in aria: schianto o combo aerea'], ['Click dx', 'Tieni: pugno devastante'], ['R', 'Parata (tocco al momento giusto: contrattacco)'],
      ['Q', 'Battito di mani (onda d\'urto)'], ['E', 'Rabbia'], ['F', 'Finisher su nemico stordito'],
    ],
    hint: 'Tieni Spazio per il super salto · Click sinistro per colpire',
  },

  thor: {
    id: 'thor',
    name: 'Thor',
    tagline: 'Martello, fulmini e volo',
    energyName: 'Potere',
    maxHealth: 400,
    maxEnergy: 100,
    energyRegen: 12,
    healthRegen: 11,
    healthRegenDelay: 5,
    radius: 0.55,
    height: 2.0,
    scale: 1.06,
    ground: { speed: 8, sprint: 12.5, accel: 11, turn: 13, airControl: 2.4 },
    jump: { speed: 14 },
    flight: { speed: 25, boost: 48, accel: 2.4, boostAccel: 1.6, hoverAccel: 3, vertical: 14, boostDrain: 14 },
    dodge: { impulse: 24, dur: 0.24, cost: 0, cooldown: 0.42, iframes: 0.3 },
    guard: { reduction: 0.8, energyPerDmg: 0.3, parryWindow: 0.2, counterWindow: 1.3 },
    landing: { hardSpeed: 15, radius: 7, damage: 45, recovery: 0.4 },
    melee: { range: 3.3, damage: [18, 20, 24, 46], knock: [4, 4.5, 6, 15], launch: [1.5, 1.5, 9, 6] },
    hammer: { speed: 46, range: 38, damage: 34, radius: 1.3, returnSpeed: 52, cooldown: 0.5 },
    chain: { cooldown: 6, energy: 24, damage: 46, jumps: 5, jumpRange: 14, range: 32 },
    storm: { cooldown: 14, energy: 50, damage: 130, radius: 10, bolts: 9 },
    finisher: { range: 7.5, hpThreshold: 0.32, damage: 999 },
    camera: { dist: 6.6, height: 1.75, combo: 5.2 },
    controls: [
      ['W A S D', 'Muoviti / vola'], ['Spazio', 'Salto · in aria: vola col martello'], ['C', 'Scendi / atterra'],
      ['Shift', 'Scatto (tocco) · Boost in volo (tieni)'], ['Click sx', 'Combo col martello · in aria: schianto o combo aerea'],
      ['Click dx', 'Lancia il martello (ritorna)'], ['R', 'Parata (tocco al momento giusto: contrattacco)'],
      ['Q', 'Catena di fulmini'], ['E', 'Tempesta divina'], ['F', 'Finisher su nemico stordito'],
    ],
    hint: 'Spazio due volte per volare · Click destro per lanciare il martello',
  },

  captain: {
    id: 'captain',
    name: 'Captain America',
    tagline: 'Agilità, acrobazie e scudo',
    energyName: 'Resistenza',
    maxHealth: 330,
    maxEnergy: 100,
    energyRegen: 20,
    healthRegen: 12,
    healthRegenDelay: 4.5,
    radius: 0.5,
    height: 1.9,
    scale: 1,
    ground: { speed: 9, sprint: 14, accel: 14, turn: 16, airControl: 3.2 },
    jump: { speed: 12.5, double: 11.5 },
    dodge: { impulse: 17, dur: 0.38, cost: 0, cooldown: 0.32, iframes: 0.4 },
    guard: { reduction: 0.9, energyPerDmg: 0.25, parryWindow: 0.24, counterWindow: 1.4 },
    landing: { hardSpeed: 19, radius: 0, damage: 0, recovery: 0.25 },
    melee: { range: 3.0, damage: [14, 15, 19, 34], knock: [3, 3.5, 7, 14], launch: [1.5, 1.5, 2, 8] },
    shield: { speed: 44, damage: 30, bounces: 4, bounceRange: 18, radius: 0.9, cooldown: 0.4, range: 40 },
    charge: { cooldown: 5, energy: 22, distance: 15, speed: 30, damage: 36, knock: 18 },
    slam: { cooldown: 9, energy: 32, damage: 64, radius: 7.5 },
    finisher: { range: 7.5, hpThreshold: 0.32, damage: 999 },
    camera: { dist: 6.2, height: 1.65, combo: 4.9 },
    controls: [
      ['W A S D', 'Muoviti'], ['Spazio', 'Salto · doppio salto acrobatico'], ['Shift', 'Capriola (tocco) · Corsa (tieni)'],
      ['Click sx', 'Combo pugni e calci · in aria: picchiata o combo aerea'], ['Click dx', 'Lancia lo scudo (rimbalza e ritorna)'],
      ['R', 'Scudo: para (al momento giusto respinge i colpi)'], ['Q', 'Carica con lo scudo'], ['E', 'Schianto dello scudo'],
      ['F', 'Finisher su nemico stordito'],
    ],
    hint: 'R al momento giusto respinge i colpi · Click destro per lanciare lo scudo',
  },
};

export const HERO_ORDER = ['ironman', 'hulk', 'thor', 'captain'];

export const COMMON_CONTROLS = [['Mouse', 'Telecamera e mira'], ['Tab / T', 'Aggancia bersaglio'], ['Esc / P', 'Pausa']];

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
  // Boss finale (originale): signore della guerra alieno in tre fasi
  warlord: {
    name: 'Kragor', title: 'Signore del Vuoto', hp: 3200, speed: 5.2, radius: 1.9, height: 5.8, mass: 12, poise: 320, score: 5000,
    scale: 1.9,
    phases: [0.66, 0.33], // soglie di vita per le fasi 2 e 3
    sweep: { damage: 26, range: 7.4, arc: 1.25, windup: 0.8, recover: 0.75 },
    slam: { damage: 34, radius: 9.5, windup: 1.05, recover: 1.1 },
    leap: { damage: 38, radius: 7.5, windup: 0.75, recover: 1.0 },
    wave: { damage: 18, speed: 30, windup: 0.7, recover: 0.6 },
    orbs: { damage: 11, count: 5, speed: 21, windup: 0.95, recover: 0.6 },
    laser: { damage: 14, tick: 0.2, length: 48, sweep: 1.9, windup: 1.1, duration: 1.8, recover: 0.8 },
    meteor: { damage: 30, radius: 3.8, count: 6, interval: 7.5, warn: 1.4 },
    minions: { grunt: 3, gunner: 2, drone: 2 },
    shieldMax: 28,
    stunTime: 3.2,
    kneelTime: 12,
    enrage: { speed: 1.3, tempo: 0.75 },
  },
};

export const WAVES = [
  { title: 'Prima ondata', spawns: { grunt: 6, gunner: 2 } },
  { title: 'Rinforzi dal cielo', spawns: { grunt: 6, gunner: 3, drone: 4 } },
  { title: 'Arriva un Bruto', spawns: { grunt: 8, gunner: 3, drone: 4, brute: 1 } },
  { title: 'Assalto totale', spawns: { grunt: 9, gunner: 4, drone: 6, brute: 2 } },
  { title: 'Il Signore del Vuoto', boss: 'warlord' },
];

// Arena del boss: raggio della barriera e distanza a cui inizia lo scontro
export const BOSS_ARENA = { radius: 31, trigger: 24, wallHeight: 34 };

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
  // Rango di stile: cresce con colpi vari, cala col tempo e quando l'eroe viene colpito
  STYLE_DECAY: 18, // punti al secondo
  STYLE_HIT_PENALTY: 0.45, // frazione persa quando l'eroe subisce danni
  STYLE_RANKS: [
    { rank: 'D', min: 0, label: 'Deciso', mul: 1, color: '#9fb4c8' },
    { rank: 'C', min: 120, label: 'Coraggioso', mul: 1.15, color: '#7fd8ff' },
    { rank: 'B', min: 300, label: 'Brutale', mul: 1.3, color: '#7dff9a' },
    { rank: 'A', min: 560, label: 'Atomico', mul: 1.55, color: '#ffd166' },
    { rank: 'S', min: 900, label: 'Supereroico', mul: 1.9, color: '#ff5d73' },
  ],
  STYLE_MAX: 1200,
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
