// Accumula quad e scatole in un'unica BufferGeometry: pochi draw call per tutta la città.
import * as THREE from 'three';

export class GeoBuilder {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.idx = []; }

  get vertexCount() { return this.pos.length / 3; }

  // p0..p3 in senso antiorario visti dal lato della normale.
  quad(p0, p1, p2, p3, n, uvs) {
    const base = this.vertexCount;
    for (const p of [p0, p1, p2, p3]) this.pos.push(p[0], p[1], p[2]);
    for (let i = 0; i < 4; i++) this.nor.push(n[0], n[1], n[2]);
    for (const t of uvs) this.uv.push(t[0], t[1]);
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  // Pareta verticale da (x0,z0) a (x1,z1), altezza y0..y1; UV in metri / tile.
  wall(x0, z0, x1, z1, y0, y1, tileW, tileH, uOff = 0, vOff = 0) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const nx = -(z1 - z0) / len;
    const nz = (x1 - x0) / len;
    const u0 = uOff;
    const u1 = uOff + len / tileW;
    const v0 = vOff + y0 / tileH;
    const v1 = vOff + y1 / tileH;
    this.quad([x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], [nx, 0, nz], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  }

  // Lato superiore orizzontale.
  top(x0, z0, x1, z1, y, tile) {
    this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0],
      [[x0 / tile, z1 / tile], [x1 / tile, z1 / tile], [x1 / tile, z0 / tile], [x0 / tile, z0 / tile]]);
  }

  // Scatola chiusa (4 lati + sopra) con UV planari in metri.
  box(x0, y0, z0, x1, y1, z1, tile = 4, bottom = false) {
    this.wall(x0, z1, x1, z1, y0, y1, tile, tile);
    this.wall(x1, z1, x1, z0, y0, y1, tile, tile);
    this.wall(x1, z0, x0, z0, y0, y1, tile, tile);
    this.wall(x0, z0, x0, z1, y0, y1, tile, tile);
    this.top(x0, z0, x1, z1, y1, tile);
    if (bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }

  // Aggiunge una geometria three.js esistente trasformata da una matrice.
  addGeometry(geo, matrix) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(matrix);
    const p = g.attributes.position.array;
    const n = g.attributes.normal.array;
    const t = g.attributes.uv ? g.attributes.uv.array : null;
    const base = this.vertexCount;
    const count = p.length / 3;
    for (let i = 0; i < p.length; i++) this.pos.push(p[i]);
    for (let i = 0; i < n.length; i++) this.nor.push(n[i]);
    for (let i = 0; i < count; i++) this.uv.push(t ? t[i * 2] : 0, t ? t[i * 2 + 1] : 0);
    for (let i = 0; i < count; i++) this.idx.push(base + i);
    g.dispose();
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}
