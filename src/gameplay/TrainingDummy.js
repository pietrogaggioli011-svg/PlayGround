// Bersaglio olografico di addestramento: implementa l'interfaccia dei nemici (alive, position,
// radius, height, hitHeights, aimPoint, takeHit, finisherReady). Usato nei test e per provare
// le abilità prima dell'arrivo dei nemici. Si crea con game.debug.spawnDummy(x, y, z).
import * as THREE from 'three';
import { EventBus, Events } from '../core/EventBus.js';

export class TrainingDummy {
  constructor(game, pos, hp = 400) {
    this.game = game;
    this.alive = true;
    this.position = pos.clone();
    this.home = pos.clone();
    this.vel = new THREE.Vector3();
    this.radius = 0.7;
    this.height = 2.1;
    this.hitHeights = [0.3, 0.75];
    this.hp = hp;
    this.maxHp = hp;
    this.hits = 0;
    this.damageTaken = 0;
    this.stun = 0;
    this.flash = 0;
    this.grabbed = false;
    this.peakY = 0;
    this.mat = new THREE.MeshStandardMaterial({ color: 0x0a1a24, emissive: 0x3ab8ff, emissiveIntensity: 1.2, transparent: true, opacity: 0.85, metalness: 0.3, roughness: 0.4 });
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.5, 1.0, 4, 12), this.mat);
    body.position.y = 1.05;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.05, 6, 32), this.mat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 1.1;
    g.add(body, ring);
    this.ring = ring;
    this.mesh = g;
    game.scene.add(g);
    game.combat.register(this);
  }

  aimPoint(out) { return out.set(this.position.x, this.position.y + 1.2, this.position.z); }

  takeHit(hit) {
    if (!this.alive) return null;
    const dmg = hit.damage || 0;
    this.hp -= dmg;
    this.hits++;
    this.damageTaken += dmg;
    this.flash = 0.12;
    if (hit.knock) this.vel.add(hit.knock);
    if (hit.stagger) this.stun = 0.45;
    if (this.hp <= 0) {
      this.alive = false;
      const p = this.aimPoint(new THREE.Vector3());
      this.game.vfx.explosion(p, 0.8, { floor: 0 });
      EventBus.emit(Events.EXPLOSION, { pos: p, size: 0.8 });
      EventBus.emit(Events.ENEMY_KILLED, { enemy: this });
      this.mesh.visible = false;
      return { killed: true, damage: dmg };
    }
    return { killed: false, damage: dmg };
  }

  finisherReady(threshold) { return this.alive && (this.hp / this.maxHp < threshold || this.stun > 0.3); }

  update(dt) {
    if (!this.alive) return;
    this.stun = Math.max(0, this.stun - dt);
    this.flash = Math.max(0, this.flash - dt);
    if (!this.grabbed) {
      this.vel.y -= 26 * dt;
      this.position.addScaledVector(this.vel, dt);
      if (this.position.y < 0) { this.position.y = 0; this.vel.y = 0; }
      this.peakY = Math.max(this.peakY, this.position.y);
      const fr = this.position.y <= 0.001 ? 9 : 1.5; // attrito al suolo, quasi nullo in aria
      this.vel.x *= Math.exp(-fr * dt);
      this.vel.z *= Math.exp(-fr * dt);
    }
    this.mesh.position.copy(this.position);
    this.ring.rotation.z += dt * 2;
    this.mat.emissive.setHex(this.flash > 0 ? 0xffffff : 0x3ab8ff);
    this.mat.emissiveIntensity = this.flash > 0 ? 3 : 1.2;
  }

  dispose() {
    this.alive = false;
    this.mesh.removeFromParent();
    this.game.combat.unregister(this);
  }
}

// Gestore minimale dei bersagli di prova (sistema aggiornato dal Game).
export class DummySystem {
  constructor(game) {
    this.game = game;
    this.list = [];
  }

  spawn(x, y, z, hp) {
    const d = new TrainingDummy(this.game, new THREE.Vector3(x, y, z), hp);
    this.list.push(d);
    return d;
  }

  update(dt) { for (const d of this.list) d.update(dt); }

  reset() {
    for (const d of this.list) d.dispose();
    this.list.length = 0;
  }
}
