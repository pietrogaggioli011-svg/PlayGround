// Azioni a fasi condivise da tutti gli eroi: ogni attacco è una sequenza di fasi
// (anticipazione -> impatto -> tenuta -> recupero) con posa, rigidità e callback.
// Un input accodato durante il recupero fa partire subito l'azione successiva (combo fluide).
import * as THREE from 'three';
import { clamp } from '../../core/MathUtils.js';

const v1 = new THREE.Vector3();

export const actionMethods = {
  startAction(def) {
    if (this.action) this.action.def.end?.call(this, this.action);
    this.action = { def, t: 0, i: 0, queued: false, data: {} };
    def.phases[0].enter?.call(this, this.action);
  },

  updateAction(dt, input) {
    const a = this.action;
    if (a.queued && a.def.next && a.def.cancelFrom !== undefined && a.i >= a.def.cancelFrom) {
      this.action = null;
      a.def.end?.call(this, a);
      a.def.next.call(this);
      return;
    }
    const ph = a.def.phases[a.i];
    a.t += dt;
    ph.update?.call(this, a, dt, input);
    if (this.action !== a) return; // l'aggiornamento ha avviato un'altra azione
    if (a.def.slow) this.attackSlow = true;
    if (a.def.melee) this.inCombo = true;
    if (a.t >= ph.dur) {
      a.t = 0;
      a.i++;
      if (a.i >= a.def.phases.length) {
        this.action = null;
        a.def.end?.call(this, a);
        if (a.queued && a.def.next) a.def.next.call(this);
        return;
      }
      a.def.phases[a.i].enter?.call(this, a);
    }
  },

  cancelAction() {
    const a = this.action;
    if (!a) return;
    this.action = null;
    a.def.end?.call(this, a);
  },

  // Avvicinamento "magnetico" al bersaglio durante l'anticipazione del colpo.
  lunge(dt, stop, maxSpeed = 22) {
    const t = this.lungeTarget;
    if (!t || !t.alive) return;
    v1.subVectors(t.position, this.pos);
    const dy = v1.y + t.height * 0.4 - 1;
    v1.y = 0;
    const dist = v1.length() - t.radius;
    this.yaw = Math.atan2(v1.x, v1.z);
    this.aimFacing = this.yaw;
    const flying = this.mode === 'flight';
    if (dist > stop) {
      v1.normalize();
      const sp = Math.min(maxSpeed, (dist - stop) * 14);
      this.vel.x = v1.x * sp;
      this.vel.z = v1.z * sp;
      if (flying) this.vel.y = clamp(dy * 8, -15, 15);
    } else {
      this.vel.x *= 0.5; this.vel.z *= 0.5;
      if (flying) this.vel.y *= 0.5;
    }
  },
};

export function installActions(Cls) {
  Object.assign(Cls.prototype, actionMethods);
}
