// Mondo di collisione semplificato: scatole allineate agli assi (edifici, marciapiedi, ostacoli)
// in una griglia spaziale. Gestisce altezza del suolo (tetti), spinta fuori dai muri e raycast.
import { clamp } from '../core/MathUtils.js';

const STEP_HEIGHT = 0.55;

export class CollisionWorld {
  constructor(cell = 25) {
    this.cell = cell;
    this.boxes = [];
    this.grid = new Map();
    this.stamp = 0;
    this.tmp = [];
  }

  key(i, j) { return (i + 512) * 4096 + (j + 512); }

  addBox(minX, maxX, minZ, maxZ, maxY, tag = 'building', minY = 0) {
    const box = { id: this.boxes.length, minX, maxX, minZ, maxZ, minY, maxY, tag, mark: 0, alive: true };
    this.boxes.push(box);
    this.insert(box);
    return box;
  }

  insert(box) {
    const c = this.cell;
    for (let i = Math.floor(box.minX / c); i <= Math.floor(box.maxX / c); i++) {
      for (let j = Math.floor(box.minZ / c); j <= Math.floor(box.maxZ / c); j++) {
        const k = this.key(i, j);
        if (!this.grid.has(k)) this.grid.set(k, []);
        this.grid.get(k).push(box);
      }
    }
  }

  remove(box) {
    const c = this.cell;
    for (let i = Math.floor(box.minX / c); i <= Math.floor(box.maxX / c); i++) {
      for (let j = Math.floor(box.minZ / c); j <= Math.floor(box.maxZ / c); j++) {
        const list = this.grid.get(this.key(i, j));
        if (!list) continue;
        const idx = list.indexOf(box);
        if (idx >= 0) list.splice(idx, 1);
      }
    }
  }

  // Sposta una scatola dinamica (auto sbalzate dalle esplosioni).
  moveBox(box, minX, maxX, minZ, maxZ, maxY = box.maxY) {
    this.remove(box);
    Object.assign(box, { minX, maxX, minZ, maxZ, maxY });
    this.insert(box);
  }

  // Scatole vicine a un rettangolo (senza duplicati).
  query(minX, maxX, minZ, maxZ) {
    const out = this.tmp;
    out.length = 0;
    const mark = ++this.stamp;
    const c = this.cell;
    for (let i = Math.floor(minX / c); i <= Math.floor(maxX / c); i++) {
      for (let j = Math.floor(minZ / c); j <= Math.floor(maxZ / c); j++) {
        const list = this.grid.get(this.key(i, j));
        if (!list) continue;
        for (const b of list) {
          if (b.mark === mark || !b.alive) continue;
          b.mark = mark;
          out.push(b);
        }
      }
    }
    return out;
  }

  // Altezza del suolo sotto un punto: 0 per la strada, tetti e marciapiedi se ci si trova sopra.
  groundHeight(x, z, y, r = 0.25) {
    let h = 0;
    const list = this.query(x - r, x + r, z - r, z + r);
    for (const b of list) {
      if (x >= b.minX - r * 0.5 && x <= b.maxX + r * 0.5 && z >= b.minZ - r * 0.5 && z <= b.maxZ + r * 0.5) {
        if (b.maxY <= y + STEP_HEIGHT && b.maxY > h) h = b.maxY;
      }
    }
    return h;
  }

  // Spinge un cilindro (raggio r, altezza height, piedi in pos.y) fuori dalle scatole. Restituisce la normale dell'urto più forte.
  resolveCircle(pos, r, height, outNormal) {
    let hit = false;
    let best = 0;
    const list = this.query(pos.x - r, pos.x + r, pos.z - r, pos.z + r);
    for (const b of list) {
      if (pos.y >= b.maxY - STEP_HEIGHT || pos.y + height <= b.minY) continue;
      const cx = clamp(pos.x, b.minX, b.maxX);
      const cz = clamp(pos.z, b.minZ, b.maxZ);
      let dx = pos.x - cx;
      let dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      let push;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        dx /= d; dz /= d;
        push = r - d;
      } else {
        const pl = pos.x - b.minX; const pr = b.maxX - pos.x; const pb = pos.z - b.minZ; const pf = b.maxZ - pos.z;
        const m = Math.min(pl, pr, pb, pf);
        dx = 0; dz = 0;
        if (m === pl) dx = -1; else if (m === pr) dx = 1; else if (m === pb) dz = -1; else dz = 1;
        push = m + r;
      }
      pos.x += dx * push;
      pos.z += dz * push;
      hit = true;
      if (push > best && outNormal) { best = push; outNormal.set(dx, 0, dz); }
    }
    return hit;
  }

  pointInside(x, y, z) {
    const list = this.query(x, x, z, z);
    for (const b of list) {
      if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ && y < b.maxY && y > b.minY) return b;
    }
    return null;
  }

  // Raycast contro scatole e piano stradale. Restituisce { dist, box, normal } o null.
  raycast(ox, oy, oz, dx, dy, dz, maxDist, out = {}) {
    let bestT = maxDist;
    let bestBox = null;
    let nx = 0; let ny = 0; let nz = 0;
    if (dy < -1e-6) {
      const t = -oy / dy;
      if (t >= 0 && t < bestT) { bestT = t; nx = 0; ny = 1; nz = 0; bestBox = 'ground'; }
    }
    const ex = ox + dx * maxDist;
    const ez = oz + dz * maxDist;
    const list = this.query(Math.min(ox, ex), Math.max(ox, ex), Math.min(oz, ez), Math.max(oz, ez));
    for (const b of list) {
      let tmin = 0;
      let tmax = bestT;
      let axis = -1;
      let sign = 0;
      // slab X
      if (Math.abs(dx) < 1e-9) { if (ox < b.minX || ox > b.maxX) continue; } else {
        let t1 = (b.minX - ox) / dx; let t2 = (b.maxX - ox) / dx; let s = -1;
        if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
        if (t1 > tmin) { tmin = t1; axis = 0; sign = s; }
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) continue;
      }
      if (Math.abs(dy) < 1e-9) { if (oy < b.minY || oy > b.maxY) continue; } else {
        let t1 = (b.minY - oy) / dy; let t2 = (b.maxY - oy) / dy; let s = -1;
        if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
        if (t1 > tmin) { tmin = t1; axis = 1; sign = s; }
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) continue;
      }
      if (Math.abs(dz) < 1e-9) { if (oz < b.minZ || oz > b.maxZ) continue; } else {
        let t1 = (b.minZ - oz) / dz; let t2 = (b.maxZ - oz) / dz; let s = -1;
        if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
        if (t1 > tmin) { tmin = t1; axis = 2; sign = s; }
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) continue;
      }
      if (axis >= 0 && tmin < bestT) {
        bestT = tmin;
        bestBox = b;
        nx = axis === 0 ? sign : 0; ny = axis === 1 ? sign : 0; nz = axis === 2 ? sign : 0;
      }
    }
    if (!bestBox) return null;
    out.dist = bestT; out.box = bestBox; out.nx = nx; out.ny = ny; out.nz = nz;
    out.x = ox + dx * bestT; out.y = oy + dy * bestT; out.z = oz + dz * bestT;
    return out;
  }
}
