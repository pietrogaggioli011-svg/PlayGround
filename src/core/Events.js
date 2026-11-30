// Piccolo bus di eventi: le meccaniche emettono eventi discreti, feedback e UI li ascoltano.
export class Emitter {
  constructor() { this._l = new Map(); }
  on(name, fn) {
    if (!this._l.has(name)) this._l.set(name, new Set());
    this._l.get(name).add(fn);
    return () => this._l.get(name)?.delete(fn);
  }
  emit(name, data) {
    const set = this._l.get(name);
    if (set) for (const fn of [...set]) fn(data);
  }
  clear() { this._l.clear(); }
}
export const bus = new Emitter();
