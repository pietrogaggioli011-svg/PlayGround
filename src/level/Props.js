// Oggetti distruttibili della città: auto (esplodono, volano e bruciano).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EventBus, Events } from '../core/EventBus.js';
import { GeoBuilder } from './GeoBuilder.js';
import { seededRandom, rand } from '../core/MathUtils.js';

const PAINTS = [0x8f1d1d, 0x1d3f8f, 0xd8d8d8, 0x1a1a1c, 0x5c6066, 0x2f5f3a, 0x7a5a2a, 0xb8b2a6];
const TYPES = {
  sedan: { body: [1.85, 0.7, 4.3], bodyY: 0.58, cabin: [1.62, 0.6, 2.2], cabinY: 1.2, cabinZ: -0.2, wheel: 0.36, wz: 1.35 },
  suv: { body: [1.95, 0.95, 4.6], bodyY: 0.75, cabin: [1.8, 0.72, 2.8], cabinY: 1.55, cabinZ: -0.35, wheel: 0.42, wz: 1.5 },
  van: { body: [2.0, 1.9, 5.0], bodyY: 1.2, cabin: [1.9, 0.7, 1.0], cabinY: 1.5, cabinZ: 2.05, wheel: 0.4, wz: 1.6 },
};

function buildTypeGeometry(t, taxi) {
  const paint = new GeoBuilder();
  const glass = new GeoBuilder();
  const wheels = new GeoBuilder();
  const lights = new GeoBuilder();
  const M = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
  paint.addGeometry(new RoundedBoxGeometry(t.body[0], t.body[1], t.body[2], 2, 0.18), M(0, t.bodyY, 0));
  glass.addGeometry(new RoundedBoxGeometry(t.cabin[0], t.cabin[1], t.cabin[2], 2, 0.16), M(0, t.cabinY, t.cabinZ));
  paint.addGeometry(new RoundedBoxGeometry(t.cabin[0] * 0.98, 0.1, t.cabin[2] * 0.9, 1, 0.04), M(0, t.cabinY + t.cabin[1] / 2, t.cabinZ));
  if (taxi) paint.addGeometry(new THREE.BoxGeometry(0.7, 0.22, 0.3), M(0, t.cabinY + t.cabin[1] / 2 + 0.16, t.cabinZ));
  const wg = new THREE.CylinderGeometry(t.wheel, t.wheel, 0.28, 14).rotateZ(Math.PI / 2);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) wheels.addGeometry(wg, M(sx * (t.body[0] / 2 - 0.08), t.wheel, sz * t.wz));
  const front = t.body[2] / 2;
  for (const sx of [-1, 1]) {
    lights.addGeometry(new THREE.BoxGeometry(0.36, 0.14, 0.05), M(sx * (t.body[0] / 2 - 0.32), t.bodyY + 0.1, front));
  }
  const tail = new GeoBuilder();
  for (const sx of [-1, 1]) tail.addGeometry(new THREE.BoxGeometry(0.34, 0.14, 0.05), M(sx * (t.body[0] / 2 - 0.3), t.bodyY + 0.12, -front));
  return { paint: paint.build(), glass: glass.build(), wheels: wheels.build(), lights: lights.build(), tail: tail.build() };
}

export class PropSystem {
  constructor(game) {
    this.game = game;
    this.cars = [];
    this.rnd = seededRandom(4242);
    this.geos = {};
    for (const k of Object.keys(TYPES)) {
      this.geos[k] = buildTypeGeometry(TYPES[k], false);
      if (k === 'sedan') this.geos.taxi = buildTypeGeometry(TYPES[k], true);
    }
    this.mats = {
      paints: PAINTS.map((c) => new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.6, roughness: 0.35, clearcoat: 0.9, clearcoatRoughness: 0.12 })),
      taxi: new THREE.MeshPhysicalMaterial({ color: 0xf2b705, metalness: 0.4, roughness: 0.4, clearcoat: 0.8 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x0d141c, metalness: 0.8, roughness: 0.08 }),
      wheels: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.8 }),
      lights: new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xfff2d6, emissiveIntensity: 0.6 }),
      tail: new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff2010, emissiveIntensity: 0.8 }),
      burnt: new THREE.MeshStandardMaterial({ color: 0x141210, roughness: 0.95, metalness: 0.2 }),
    };
    this.spawnCars(game.city.carSpots);
  }

  spawnCars(spots) {
    const max = 46;
    const chosen = spots.filter(() => this.rnd() < 0.75).slice(0, max);
    for (const s of chosen) {
      const r = this.rnd();
      const type = r < 0.22 ? 'taxi' : r < 0.6 ? 'sedan' : r < 0.85 ? 'suv' : 'van';
      const geo = this.geos[type];
      const paint = type === 'taxi' ? this.mats.taxi : this.mats.paints[Math.floor(this.rnd() * PAINTS.length)];
      const g = new THREE.Group();
      const body = new THREE.Mesh(geo.paint, paint);
      const glass = new THREE.Mesh(geo.glass, this.mats.glass);
      const wheels = new THREE.Mesh(geo.wheels, this.mats.wheels);
      const lights = new THREE.Mesh(geo.lights, this.mats.lights);
      const tail = new THREE.Mesh(geo.tail, this.mats.tail);
      body.castShadow = true; glass.castShadow = true;
      g.add(body, glass, wheels, lights, tail);
      // le auto abbandonate non sono perfettamente allineate
      const heading = s.heading + (this.rnd() - 0.5) * 0.12;
      g.position.set(s.x, 0, s.z);
      g.rotation.y = heading;
      this.game.scene.add(g);
      const t = TYPES[type === 'taxi' ? 'sedan' : type];
      const along = Math.abs(Math.sin(s.heading)) > 0.5; // lunghezza lungo X
      const hx = along ? t.body[2] / 2 : t.body[0] / 2;
      const hz = along ? t.body[0] / 2 : t.body[2] / 2;
      const top = t.bodyY + t.body[1] / 2 + (type === 'van' ? 0 : t.cabin[1]);
      const box = this.game.collision.addBox(s.x - hx, s.x + hx, s.z - hz, s.z + hz, top, 'car');
      const car = { group: g, body, glass, lights, tail, box, hx, hz, top, hp: 45, alive: true, airborne: false, vel: new THREE.Vector3(), spin: new THREE.Vector3(), type, wobble: 0 };
      box.prop = car;
      this.cars.push(car);
    }
  }

  // Colpo diretto (proiettile o pugno) su una scatola-auto.
  damageBox(box, damage, point) {
    const car = box?.prop;
    if (!car || !car.alive) return;
    this.damageCar(car, damage, point);
  }

  damageCar(car, damage, point) {
    car.hp -= damage;
    car.wobble = 0.25;
    if (point) this.game.vfx.sparks(point, [3, 2.6, 1.6], 8);
    if (car.hp <= 0) this.explodeCar(car);
  }

  damageRadius(center, radius, damage) {
    for (const car of this.cars) {
      if (!car.alive) continue;
      const p = car.group.position;
      const dx = p.x - center.x; const dz = p.z - center.z;
      const d = Math.hypot(dx, dz) - 1.5;
      if (d < radius && Math.abs(center.y - 1) < radius + 2) this.damageCar(car, damage * (d < radius * 0.5 ? 1 : 0.5), null);
    }
  }

  explodeCar(car) {
    const g = this.game;
    car.alive = false;
    car.airborne = true;
    car.body.material = this.mats.burnt;
    car.lights.visible = false;
    car.tail.visible = false;
    car.vel.set(rand(-3, 3), rand(8, 11), rand(-3, 3));
    car.spin.set(rand(-2.5, 2.5), rand(-1.5, 1.5), rand(-2.5, 2.5));
    car.box.alive = false;
    const pos = car.group.position.clone();
    pos.y = 1;
    g.vfx.explosion(pos, 1.2, { floor: 0 });
    g.vfx.spawnDebris(pos, 10, { speed: [6, 14], colors: [0x1b1b1b, 0x333333, 0x5a5a5a] });
    EventBus.emit(Events.EXPLOSION, { pos, size: 1.2 });
    EventBus.emit(Events.PROP_DESTROYED, { type: 'car', pos });
    // esplosione ambientale: danneggia i nemici vicini e le altre auto (reazione a catena)
    setTimeout(() => {
      g.combat?.damageRadius(pos, 7, { damage: 55, knockForce: 14, launch: 9, source: 'world', type: 'explosion', breaksLamps: true });
      if (g.hero && g.hero.pos.distanceTo(pos) < 4) g.hero.takeDamage(12, { from: pos });
    }, 0);
    g.combat?.addScore(150);
  }

  update(dt) {
    for (const car of this.cars) {
      const grp = car.group;
      if (car.wobble > 0) {
        car.wobble -= dt;
        grp.rotation.z = Math.sin(car.wobble * 60) * car.wobble * 0.25;
      }
      if (!car.airborne) continue;
      car.vel.y -= 26 * dt;
      grp.position.addScaledVector(car.vel, dt);
      grp.rotation.x += car.spin.x * dt;
      grp.rotation.y += car.spin.y * dt;
      grp.rotation.z += car.spin.z * dt;
      if (grp.position.y <= 0 && car.vel.y < 0) {
        grp.position.y = 0;
        if (Math.abs(car.vel.y) > 4) {
          car.vel.y *= -0.3;
          car.vel.x *= 0.5; car.vel.z *= 0.5;
          car.spin.multiplyScalar(0.4);
          this.game.vfx.dustPuff(grp.position.clone().setY(0.4), 8);
          EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.15 * this.game.vfx.proximity(grp.position, 40) });
        } else {
          car.airborne = false;
          // si appoggia: ruote in giù oppure ribaltata
          const flip = Math.abs(Math.cos(grp.rotation.x) * Math.cos(grp.rotation.z)) < 0.3;
          grp.rotation.x = flip ? Math.PI : 0;
          grp.rotation.z = 0;
          if (flip) grp.position.y = car.top * 0.9;
          const p = grp.position;
          const along = Math.abs(Math.sin(grp.rotation.y)) > 0.5;
          const hx = along ? car.hz : car.hx;
          const hz = along ? car.hx : car.hz;
          this.game.collision.moveBox(car.box, p.x - Math.max(hx, hz) * 0.8, p.x + Math.max(hx, hz) * 0.8, p.z - Math.max(hx, hz) * 0.8, p.z + Math.max(hx, hz) * 0.8, 1.2);
          car.box.alive = true;
          this.game.vfx.addEmitter(new THREE.Vector3(p.x, 0.8, p.z), { life: 30, scale: 1 });
        }
      }
    }
  }

  reset() {
    for (const car of this.cars) car.group.removeFromParent();
    for (const car of this.cars) car.box.alive = false;
    this.cars.length = 0;
    this.spawnCars(this.game.city.carSpots);
  }
}
