// Funzioni matematiche condivise. Lo smoothing usa 1 - exp(-rate*dt): stesso feeling a qualsiasi framerate.
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));
export const dampFactor = (rate, dt) => 1 - Math.exp(-rate * dt);
export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const smoothstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
export const TAU = Math.PI * 2;

export function wrapAngle(a) {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
}
export function dampAngle(a, b, rate, dt) {
  return a + wrapAngle(b - a) * dampFactor(rate, dt);
}

// PRNG deterministico (mulberry32) per la generazione procedurale della città.
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Molla del secondo ordine (frequenza f, smorzamento z, risposta r): segue un valore con
// inerzia e leggero overshoot, stabile a qualsiasi dt. Usata per assetto del corpo e camera.
export class Spring {
  constructor(v = 0) { this.y = v; this.yd = 0; this.xp = v; }
  reset(v) { this.y = v; this.yd = 0; this.xp = v; }
  update(x, dt, f = 2, z = 0.8, r = 0) {
    if (dt <= 0) return this.y;
    const w = 2 * Math.PI * f, k1 = z / (Math.PI * f), k2 = 1 / (w * w), k3 = (r * z) / w;
    const k2s = Math.max(k2, (dt * dt) / 2 + (dt * k1) / 2, dt * k1);
    const xd = (x - this.xp) / dt;
    this.xp = x;
    this.y += dt * this.yd;
    this.yd += (dt * (x + k3 * xd - this.y - k1 * this.yd)) / k2s;
    return this.y;
  }
}

// Distanza punto-segmento al quadrato (per collisioni continue dei proiettili).
export function segmentPointDist2(ax, ay, az, bx, by, bz, px, py, pz) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const len2 = abx * abx + aby * aby + abz * abz || 1e-9;
  const t = clamp((apx * abx + apy * aby + apz * abz) / len2, 0, 1);
  const dx = ax + abx * t - px, dy = ay + aby * t - py, dz = az + abz * t - pz;
  return dx * dx + dy * dy + dz * dz;
}
