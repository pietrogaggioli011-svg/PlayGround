// Texture generate proceduralmente su canvas: nessun file esterno richiesto.
import * as THREE from 'three';
import { seededRandom } from '../core/MathUtils.js';

let maxAniso = 4;
export function setMaxAnisotropy(v) { maxAniso = Math.min(8, v || 4); }

const cache = new Map();
function cached(key, fn) {
  if (!cache.has(key)) cache.set(key, fn());
  return cache.get(key);
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function tex(c, { srgb = true, repeat = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// Grana: tante piccole macchie chiare/scure per dare materia alle superfici.
function grain(ctx, w, h, rnd, amount, size = 2, alpha = 0.08) {
  for (let i = 0; i < amount; i++) {
    const v = rnd() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${alpha * rnd()})`;
    const s = size * (0.5 + rnd());
    ctx.fillRect(rnd() * w, rnd() * h, s, s);
  }
}

function blotches(ctx, w, h, rnd, count, color, maxR, alpha) {
  for (let i = 0; i < count; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const r = maxR * (0.3 + rnd() * 0.7);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${color},${alpha * rnd()})`);
    g.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

const WINDOW_WARM = ['#ffd79a', '#ffcf86', '#ffe2b0', '#fff1d0', '#cfe2ff', '#bfe0ff'];

// Facciate: tile di 4 colonne x 8 piani (12m x 28m). Restituisce colore, luci notturne e rugosità.
export const FACADE_TILE = { w: 12, h: 28, cols: 4, floors: 8 };
export function facadeTextures(variant) {
  return cached(`facade-${variant}`, () => {
    const W = 512;
    const H = 1024;
    const cw = W / FACADE_TILE.cols;
    const ch = H / FACADE_TILE.floors;
    const rnd = seededRandom(variant.length * 977 + 13);
    const [cMap, m] = canvas(W, H);
    const [cEm, e] = canvas(W, H);
    const [cRo, r] = canvas(W, H);
    e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
    r.fillStyle = 'rgb(225,225,225)'; r.fillRect(0, 0, W, H);

    const styles = {
      office: { wall: '#8e8a82', glassA: '#253241', glassB: '#4a6074', inset: [16, 20, 16, 26], band: 'rgba(0,0,0,0.16)', lit: 0.34 },
      brick: { wall: '#7b3d2c', glassA: '#1d232b', glassB: '#3a4654', inset: [30, 26, 30, 34], band: 'rgba(230,220,200,0.55)', lit: 0.38 },
      glass: { wall: '#7f8c96', glassA: '#17324a', glassB: '#3a6688', inset: [4, 4, 4, 22], band: 'rgba(10,20,30,0.75)', lit: 0.28 },
      modern: { wall: '#3b3e44', glassA: '#1b2633', glassB: '#3c5368', inset: [0, 30, 0, 40], band: 'rgba(255,255,255,0.05)', lit: 0.3 },
      stone: { wall: '#b8ab92', glassA: '#222a33', glassB: '#455463', inset: [26, 24, 26, 30], band: 'rgba(90,70,50,0.25)', lit: 0.36 },
    };
    const s = styles[variant] || styles.office;
    m.fillStyle = s.wall;
    m.fillRect(0, 0, W, H);

    if (variant === 'brick') {
      // Mattoni con fughe
      for (let y = 0; y < H; y += 10) {
        const off = (y / 10) % 2 ? 0 : 12;
        for (let x = -24; x < W; x += 24) {
          const k = 0.85 + rnd() * 0.3;
          m.fillStyle = `rgb(${Math.floor(123 * k)},${Math.floor(62 * k)},${Math.floor(44 * k)})`;
          m.fillRect(x + off + 1, y + 1, 22, 8);
        }
      }
    } else {
      grain(m, W, H, rnd, 9000, 3, 0.09);
      blotches(m, W, H, rnd, 40, '0,0,0', 90, 0.12);
    }

    // Lesene verticali e solai
    for (let f = 0; f < FACADE_TILE.floors; f++) {
      const y = f * ch;
      m.fillStyle = s.band;
      m.fillRect(0, y + ch - 14, W, 14);
      if (variant === 'stone' || variant === 'brick') {
        m.fillStyle = 'rgba(235,225,205,0.5)';
        m.fillRect(0, y + ch - 16, W, 3);
      }
    }

    for (let f = 0; f < FACADE_TILE.floors; f++) {
      for (let c = 0; c < FACADE_TILE.cols; c++) {
        const [l, t, rr, b] = s.inset;
        const x0 = c * cw + l;
        const y0 = f * ch + t;
        const w = cw - l - rr;
        const h = ch - t - b;
        if (variant === 'modern') {
          // Finestre a nastro continuo
          const g = m.createLinearGradient(0, y0, 0, y0 + h);
          g.addColorStop(0, s.glassB); g.addColorStop(1, s.glassA);
          m.fillStyle = g; m.fillRect(c * cw, y0, cw, h);
          m.fillStyle = 'rgba(200,210,220,0.25)'; m.fillRect(c * cw, y0, 3, h);
        } else {
          const g = m.createLinearGradient(x0, y0, x0 + w * 0.6, y0 + h);
          const k = rnd();
          g.addColorStop(0, k > 0.7 ? s.glassB : s.glassA);
          g.addColorStop(1, s.glassA);
          m.fillStyle = g;
          m.fillRect(x0, y0, w, h);
          // riflesso del cielo
          m.fillStyle = `rgba(190,215,240,${0.06 + rnd() * 0.12})`;
          m.beginPath(); m.moveTo(x0, y0 + h * 0.7); m.lineTo(x0 + w * 0.7, y0); m.lineTo(x0 + w, y0); m.lineTo(x0, y0 + h); m.fill();
          // telai
          m.strokeStyle = variant === 'glass' ? 'rgba(170,185,195,0.9)' : 'rgba(225,225,220,0.85)';
          m.lineWidth = variant === 'glass' ? 2 : 4;
          m.strokeRect(x0, y0, w, h);
          if (variant !== 'glass') {
            m.lineWidth = 3;
            m.beginPath(); m.moveTo(x0 + w / 2, y0); m.lineTo(x0 + w / 2, y0 + h); m.stroke();
          }
        }
        // rugosità: vetro lucido
        r.fillStyle = 'rgb(40,40,40)';
        if (variant === 'modern') r.fillRect(c * cw, y0, cw, h); else r.fillRect(x0, y0, w, h);
        // luci notturne
        if (rnd() < s.lit) {
          const col = WINDOW_WARM[Math.floor(rnd() * WINDOW_WARM.length)];
          const lx = variant === 'modern' ? c * cw : x0;
          const lw = variant === 'modern' ? cw : w;
          const g2 = e.createLinearGradient(0, y0, 0, y0 + h);
          g2.addColorStop(0, col);
          g2.addColorStop(1, rnd() > 0.5 ? col : '#6b5030');
          e.globalAlpha = 0.55 + rnd() * 0.45;
          e.fillStyle = g2;
          e.fillRect(lx + 2, y0 + 2, lw - 4, h - 4);
          e.globalAlpha = 1;
          if (rnd() > 0.6) { e.fillStyle = 'rgba(0,0,0,0.6)'; e.fillRect(lx + 2, y0 + 2, lw - 4, h * (0.2 + rnd() * 0.4)); }
        }
      }
    }
    return { map: tex(cMap), emissiveMap: tex(cEm), roughnessMap: tex(cRo, { srgb: false }) };
  });
}

// Piano terra: vetrine e insegne astratte (tile 24m x 4.5m).
export const STORE_TILE = { w: 24, h: 4.5 };
export function storefrontTextures() {
  return cached('store', () => {
    const W = 1024;
    const H = 192;
    const rnd = seededRandom(91);
    const [cMap, m] = canvas(W, H);
    const [cEm, e] = canvas(W, H);
    e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
    m.fillStyle = '#2a2b2e'; m.fillRect(0, 0, W, H);
    grain(m, W, H, rnd, 3000, 2, 0.1);
    const shops = 4;
    const sw = W / shops;
    const awnings = ['#9b1d20', '#1f5f3a', '#1d3f7a', '#7a5a1d', '#5a1d6b', '#a3471c'];
    const neon = ['#ff4f6d', '#4fd1ff', '#ffd04f', '#7dff8a', '#ff8a3d', '#c77dff'];
    for (let i = 0; i < shops; i++) {
      const x = i * sw;
      // pilastri
      m.fillStyle = '#5b5750'; m.fillRect(x, 0, 14, H); m.fillRect(x + sw - 14, 0, 14, H);
      // insegna
      const sc = neon[Math.floor(rnd() * neon.length)];
      m.fillStyle = '#18181b'; m.fillRect(x + 18, 8, sw - 36, 34);
      for (let k = 0; k < 5 + Math.floor(rnd() * 4); k++) {
        m.fillStyle = sc; m.fillRect(x + 30 + k * 22, 16, 14 + rnd() * 6, 18);
        e.fillStyle = sc; e.fillRect(x + 30 + k * 22, 16, 14 + rnd() * 6, 18);
      }
      // tenda
      const aw = awnings[Math.floor(rnd() * awnings.length)];
      for (let k = 0; k < sw - 36; k += 16) {
        m.fillStyle = (k / 16) % 2 ? aw : '#e8e2d4';
        m.fillRect(x + 18 + k, 46, 16, 18);
      }
      // vetrina
      const gx = x + 22;
      const gw = sw - 44;
      const g = m.createLinearGradient(0, 68, 0, H - 10);
      g.addColorStop(0, '#3b4a57'); g.addColorStop(1, '#151a20');
      m.fillStyle = g; m.fillRect(gx, 68, gw, H - 78);
      m.strokeStyle = '#8c8c8c'; m.lineWidth = 3; m.strokeRect(gx, 68, gw, H - 78);
      // porta
      m.fillStyle = '#101214'; m.fillRect(gx + gw * 0.62, 78, gw * 0.24, H - 88);
      // interno illuminato di notte
      const ig = e.createLinearGradient(0, 68, 0, H);
      ig.addColorStop(0, rnd() > 0.5 ? '#ffe0a8' : '#d8ecff'); ig.addColorStop(1, '#4a3a20');
      e.globalAlpha = 0.85; e.fillStyle = ig; e.fillRect(gx + 4, 72, gw * 0.58, H - 86); e.globalAlpha = 1;
    }
    return { map: tex(cMap), emissiveMap: tex(cEm) };
  });
}

export function roofTexture() {
  return cached('roof', () => {
    const [c, m] = canvas(256, 256);
    const rnd = seededRandom(7);
    m.fillStyle = '#55524d'; m.fillRect(0, 0, 256, 256);
    grain(m, 256, 256, rnd, 6000, 2, 0.14);
    blotches(m, 256, 256, rnd, 18, '20,20,20', 60, 0.25);
    m.strokeStyle = 'rgba(0,0,0,0.25)';
    for (let i = 0; i <= 256; i += 64) { m.beginPath(); m.moveTo(i, 0); m.lineTo(i, 256); m.moveTo(0, i); m.lineTo(256, i); m.stroke(); }
    return tex(c);
  });
}

export function asphaltTexture() {
  return cached('asphalt', () => {
    const S = 512;
    const [c, m] = canvas(S, S);
    const rnd = seededRandom(3);
    m.fillStyle = '#2e2f33'; m.fillRect(0, 0, S, S);
    grain(m, S, S, rnd, 26000, 2, 0.16);
    blotches(m, S, S, rnd, 30, '0,0,0', 110, 0.22);
    blotches(m, S, S, rnd, 12, '90,90,95', 70, 0.12);
    // crepe
    m.strokeStyle = 'rgba(10,10,10,0.55)';
    m.lineWidth = 1.5;
    for (let i = 0; i < 9; i++) {
      let x = rnd() * S; let y = rnd() * S;
      m.beginPath(); m.moveTo(x, y);
      for (let k = 0; k < 10; k++) { x += (rnd() - 0.5) * 40; y += (rnd() - 0.5) * 40; m.lineTo(x, y); }
      m.stroke();
    }
    return tex(c);
  });
}

// Segnaletica stradale: U = larghezza (14m), V = lunghezza (tile 12m).
export function roadMarkingTexture() {
  return cached('marking', () => {
    const [c, m] = canvas(256, 256);
    m.clearRect(0, 0, 256, 256);
    const px = (meters) => (meters / 14) * 256;
    m.fillStyle = 'rgba(235,190,60,0.95)';
    m.fillRect(px(6.85), 0, px(0.12), 256);
    m.fillRect(px(7.03), 0, px(0.12), 256);
    m.fillStyle = 'rgba(240,240,235,0.9)';
    m.fillRect(px(0.6), 0, px(0.14), 256);
    m.fillRect(px(13.26), 0, px(0.14), 256);
    for (const lane of [3.6, 10.4]) m.fillRect(px(lane), 0, px(0.13), 256 * 0.3);
    return tex(c);
  });
}

export function crosswalkTexture() {
  return cached('crosswalk', () => {
    const [c, m] = canvas(256, 64);
    m.clearRect(0, 0, 256, 64);
    m.fillStyle = 'rgba(240,240,235,0.9)';
    for (let x = 6; x < 256; x += 22) m.fillRect(x, 4, 12, 56);
    return tex(c, { repeat: false });
  });
}

export function sidewalkTexture() {
  return cached('sidewalk', () => {
    const S = 256;
    const [c, m] = canvas(S, S);
    const rnd = seededRandom(11);
    m.fillStyle = '#8f8d87'; m.fillRect(0, 0, S, S);
    grain(m, S, S, rnd, 7000, 2, 0.12);
    blotches(m, S, S, rnd, 10, '40,40,40', 50, 0.18);
    m.strokeStyle = 'rgba(40,40,40,0.5)'; m.lineWidth = 2;
    for (let i = 0; i <= S; i += 64) { m.beginPath(); m.moveTo(i, 0); m.lineTo(i, S); m.moveTo(0, i); m.lineTo(S, i); m.stroke(); }
    return tex(c);
  });
}

export function plazaTexture() {
  return cached('plaza', () => {
    const S = 512;
    const [c, m] = canvas(S, S);
    const rnd = seededRandom(17);
    m.fillStyle = '#9b958a'; m.fillRect(0, 0, S, S);
    const b = 32;
    for (let y = 0; y < S; y += b / 2) {
      for (let x = (y / (b / 2)) % 2 ? 0 : -b / 2; x < S; x += b) {
        const k = 0.82 + rnd() * 0.3;
        m.fillStyle = `rgb(${Math.floor(160 * k)},${Math.floor(152 * k)},${Math.floor(140 * k)})`;
        m.fillRect(x + 1, y + 1, b - 2, b / 2 - 2);
      }
    }
    grain(m, S, S, rnd, 8000, 2, 0.1);
    return tex(c);
  });
}

export function crackTexture() {
  return cached('crack', () => {
    const S = 256;
    const [c, m] = canvas(S, S);
    const rnd = seededRandom(23);
    const g = m.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(10,8,6,0.85)'); g.addColorStop(0.35, 'rgba(20,16,12,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    m.fillStyle = g; m.fillRect(0, 0, S, S);
    m.strokeStyle = 'rgba(5,4,3,0.95)';
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + rnd() * 0.3;
      let x = S / 2; let y = S / 2;
      m.lineWidth = 3.5;
      m.beginPath(); m.moveTo(x, y);
      const len = S * (0.28 + rnd() * 0.2);
      for (let d = 0; d < len; d += 10) {
        x += Math.cos(a + (rnd() - 0.5) * 0.9) * 10;
        y += Math.sin(a + (rnd() - 0.5) * 0.9) * 10;
        m.lineTo(x, y);
        m.lineWidth = Math.max(0.8, 3.5 * (1 - d / len));
      }
      m.stroke();
    }
    return tex(c, { repeat: false });
  });
}

export function lightPoolTexture() {
  return cached('lightpool', () => {
    const [c, m] = canvas(128, 128);
    const g = m.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,214,150,0.9)'); g.addColorStop(0.5, 'rgba(255,190,120,0.35)'); g.addColorStop(1, 'rgba(255,170,100,0)');
    m.fillStyle = g; m.fillRect(0, 0, 128, 128);
    return tex(c, { repeat: false });
  });
}

// Atlante particelle: sinistra bagliore morbido, destra sbuffo di fumo.
export function particleAtlas() {
  return cached('particles', () => {
    const [c, m] = canvas(256, 128);
    const g = m.createRadialGradient(64, 64, 0, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.18)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    m.fillStyle = g; m.fillRect(0, 0, 128, 128);
    const rnd = seededRandom(5);
    for (let i = 0; i < 26; i++) {
      const a = rnd() * Math.PI * 2;
      const d = rnd() * 18;
      const x = 192 + Math.cos(a) * d;
      const y = 64 + Math.sin(a) * d;
      const r = 14 + rnd() * 26;
      const sg = m.createRadialGradient(x, y, 0, x, y, r);
      sg.addColorStop(0, `rgba(255,255,255,${0.22 + rnd() * 0.2})`); sg.addColorStop(1, 'rgba(255,255,255,0)');
      m.fillStyle = sg; m.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // maschera circolare: i bordi della cella del fumo devono essere trasparenti (niente quadrati)
    m.globalCompositeOperation = 'destination-in';
    const mask = m.createRadialGradient(192, 64, 0, 192, 64, 62);
    mask.addColorStop(0, 'rgba(0,0,0,1)'); mask.addColorStop(0.55, 'rgba(0,0,0,1)'); mask.addColorStop(1, 'rgba(0,0,0,0)');
    m.fillStyle = mask; m.fillRect(128, 0, 128, 128);
    m.globalCompositeOperation = 'source-over';
    const t = tex(c, { repeat: false });
    return t;
  });
}

// Finestrine minuscole per lo skyline lontano.
export function distantFacadeTexture() {
  return cached('distant', () => {
    const [c, m] = canvas(128, 256);
    const [ce, e] = canvas(128, 256);
    const rnd = seededRandom(29);
    m.fillStyle = '#3a3f48'; m.fillRect(0, 0, 128, 256);
    e.fillStyle = '#000'; e.fillRect(0, 0, 128, 256);
    for (let y = 2; y < 256; y += 6) {
      for (let x = 2; x < 128; x += 6) {
        m.fillStyle = 'rgba(20,28,38,0.9)'; m.fillRect(x, y, 4, 3);
        if (rnd() < 0.3) { e.fillStyle = rnd() > 0.3 ? '#ffd28a' : '#cfe3ff'; e.fillRect(x, y, 4, 3); }
      }
    }
    return { map: tex(c), emissiveMap: tex(ce) };
  });
}
