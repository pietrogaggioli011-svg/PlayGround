// Laboratorio tecnologico del menu principale: armatura su piattaforma, ologrammi, luci volumetriche
// finte, pulviscolo, camera in orbita lenta e sequenza di vestizione/decollo per le transizioni.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ArmorModel } from '../armor/ArmorModel.js';
import { getHaloTexture } from '../armor/Thruster.js';
import { audio } from '../core/Audio.js';
import { save } from '../core/Save.js';
import { clamp, damp, lerp, rand } from '../core/MathUtil.js';

function gridTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512);
  g.strokeStyle = 'rgba(90,200,255,0.55)'; g.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke(); }
  g.strokeStyle = 'rgba(90,200,255,0.2)'; g.lineWidth = 1;
  for (let i = 0; i <= 512; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(12, 12);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function holoTexture(kind) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 320;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(20,80,120,0.25)'; g.fillRect(0, 0, 512, 320);
  g.strokeStyle = 'rgba(127,233,255,0.9)'; g.lineWidth = 2; g.strokeRect(4, 4, 504, 312);
  g.fillStyle = 'rgba(190,245,255,0.95)';
  g.font = '600 26px Rajdhani, sans-serif';
  if (kind === 0) {
    g.fillText('DIAGNOSTICA ARMATURA', 20, 42);
    g.font = '500 20px Rajdhani, sans-serif';
    const rows = ['REATTORE ARC ......... 98.7%', 'PROPULSORI ........... ONLINE', 'REPULSORI ............ ONLINE', 'MICRO-MISSILI ........ ARMATI', 'INTEGRITÀ LEGA ....... 100%', 'IA DI BORDO .......... A.U.R.A.'];
    rows.forEach((r, i) => g.fillText(r, 24, 84 + i * 36));
  } else if (kind === 1) {
    g.fillText('ANALISI SPETTRO ENERGIA', 20, 42);
    g.beginPath();
    for (let x = 0; x < 470; x += 4) g.lineTo(20 + x, 200 - Math.abs(Math.sin(x * 0.05) * 70 + Math.sin(x * 0.17) * 30) * (0.5 + Math.random() * 0.5));
    g.stroke();
    for (let i = 0; i < 24; i++) { const h = rand(10, 70); g.fillRect(20 + i * 19, 300 - h, 12, h); }
  } else {
    g.fillText('SCHEMA Mk-VII', 20, 42);
    g.lineWidth = 2;
    g.beginPath(); g.arc(256, 150, 38, 0, Math.PI * 2); g.stroke();
    g.strokeRect(206, 192, 100, 90);
    g.beginPath(); g.arc(256, 225, 14, 0, Math.PI * 2); g.stroke();
    g.strokeRect(160, 196, 40, 100); g.strokeRect(312, 196, 40, 100);
    for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(320 + i * 20, 70); g.lineTo(380, 150); g.stroke(); }
    g.font = '500 18px Rajdhani, sans-serif';
    g.fillText('LEGA TITANIO-ORO', 360, 120); g.fillText('PESO 189 kg', 360, 146);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class LabScene {
  constructor(renderer) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020407);
    this.scene.fog = new THREE.Fog(0x020407, 14, 45);
    this.camera = new THREE.PerspectiveCamera(34, innerWidth / innerHeight, 0.05, 100);
    const pm = new THREE.PMREMGenerator(renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    this.scene.environmentIntensity = 0.55;
    this.t = 0;
    this.view = 'main';
    this.orbit = 0.4;
    this.userYaw = 0; this.userZoom = 0;
    this.camPos = new THREE.Vector3(3, 1.6, 6);
    this.camLook = new THREE.Vector3(0, 1.2, 0);
    this.sequence = null;
    this._build();
    this.armor = new ArmorModel(save.data.scheme);
    this.armor.root.position.set(0, 1.25, 0);
    this.armor.setPose('standby', 100);
    this.armor.setFaceplate(true);
    this.armor.setEyes(false);
    this.armor.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.scene.add(this.armor.root);
    this.diagPoses = ['standby', 'idle', 'hover', 'heroic', 'brake', 'land'];
    this.diagPose = 0;
    this.thrTest = 0;
  }

  _build() {
    const S = this.scene;
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x0a0d11, metalness: 0.7, roughness: 0.22, emissiveMap: gridTexture(), emissive: new THREE.Color(0.07, 0.15, 0.22) });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64), floorMat);
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
    S.add(floor);
    const metal = new THREE.MeshStandardMaterial({ color: 0x3a4048, metalness: 0.9, roughness: 0.3 });
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 2.4, 3.4) });
    this.glowMat = glow;
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.3, 0.22, 64), metal);
    plat.position.y = 0.11; plat.receiveShadow = true; plat.castShadow = true;
    S.add(plat);
    const pr = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.03, 8, 96), glow);
    pr.rotation.x = Math.PI / 2; pr.position.y = 0.23; S.add(pr);
    const pr2 = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.015, 8, 96), glow);
    pr2.rotation.x = Math.PI / 2; pr2.position.y = 0.23; S.add(pr2);
    // Anelli di scansione olografica.
    this.scanRings = [];
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.TorusGeometry(1.0 + i * 0.15, 0.006, 6, 96), new THREE.MeshBasicMaterial({ color: 0x7fe9ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.rotation.x = Math.PI / 2;
      S.add(m); this.scanRings.push(m);
    }
    // Parete curva con strisce luminose.
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 12, 64, 1, true, Math.PI * 0.6, Math.PI * 0.8), new THREE.MeshStandardMaterial({ color: 0x0b0f14, metalness: 0.6, roughness: 0.5, side: THREE.BackSide }));
    wall.position.y = 6; S.add(wall);
    for (let i = 0; i < 22; i++) {
      const a = Math.PI * 0.62 + (i / 21) * Math.PI * 0.76;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 7, 0.05), i % 4 === 0 ? glow : new THREE.MeshBasicMaterial({ color: new THREE.Color(0.06, 0.16, 0.22) }));
      strip.position.set(Math.sin(a) * 13.8, 4.5, Math.cos(a) * 13.8);
      S.add(strip);
    }
    // Bracci robotici di assemblaggio.
    this.arms = [];
    for (const sx of [1, -1]) {
      const base = new THREE.Group(); base.position.set(3.2 * sx, 0, -1.4); S.add(base);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 2.6, 16), metal); col.position.y = 1.3; base.add(col);
      const j1 = new THREE.Group(); j1.position.y = 2.6; base.add(j1);
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 1.6), metal); seg.position.z = 0.8; j1.add(seg);
      const j2 = new THREE.Group(); j2.position.z = 1.6; j1.add(j2);
      const seg2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 1.0), metal); seg2.position.z = 0.5; j2.add(seg2);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), glow); tip.position.z = 1.02; j2.add(tip);
      base.rotation.y = sx > 0 ? -0.9 : 0.9;
      this.arms.push({ base, j1, j2, sx });
    }
    // Pannelli olografici.
    this.holos = [];
    [[-3.4, 2.6, -2.2, 0.5, 0], [3.6, 2.9, -2.6, -0.5, 1], [-2.6, 1.2, 1.4, 0.9, 2]].forEach(([x, y, z, ry, k]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.25), new THREE.MeshBasicMaterial({ map: holoTexture(k), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.rotation.y = ry;
      S.add(m); this.holos.push(m);
    });
    // Luci.
    const key = new THREE.SpotLight(0xfff1e0, 260, 30, 0.42, 0.5, 2);
    key.position.set(2.5, 8, 4); key.target.position.set(0, 1.2, 0);
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0002;
    S.add(key, key.target);
    const rimB = new THREE.PointLight(0x4fb6ff, 40, 12, 2); rimB.position.set(-3, 3, -3); S.add(rimB);
    const rimR = new THREE.PointLight(0xff4030, 26, 12, 2); rimR.position.set(3.5, 2.2, -2.5); S.add(rimR);
    const up = new THREE.PointLight(0x7fd8ff, 10, 5, 2); up.position.set(0, 0.4, 1.2); S.add(up);
    S.add(new THREE.HemisphereLight(0x223344, 0x050505, 0.4));
    this.keyLight = key;
    // Cono di luce finto (volumetrico).
    const cone = new THREE.Mesh(new THREE.ConeGeometry(2.6, 8, 48, 1, true), new THREE.MeshBasicMaterial({ color: 0x9fcfff, transparent: true, opacity: 0.018, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    cone.position.set(0, 4.6, 0); S.add(cone);
    // Pulviscolo.
    const n = 600, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) pos.set([rand(-4, 4), rand(0, 7), rand(-4, 4)], i * 3);
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ map: getHaloTexture(), size: 0.04, color: 0xbfe6ff, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
    S.add(this.dust);
  }

  setView(view) { this.view = view; if (view !== 'custom') { this.userYaw = 0; this.userZoom = 0; } }
  setScheme(id) { this.armor.setScheme(id); }

  toggleFace() { this.armor.setFaceplate(this.armor.faceTarget < 0.5); audio.play('servo'); }
  cyclePose() { this.diagPose = (this.diagPose + 1) % this.diagPoses.length; this.armor.setPose(this.diagPoses[this.diagPose], 5); }
  testThrusters() { this.thrTest = 2.5; audio.play('takeoff'); }
  testPods() { this.armor.setPods(true); audio.play('servo'); setTimeout(() => this.armor.setPods(false), 1800); }

  /** Vestizione e decollo: maschera chiusa, occhi accesi, propulsori, sollevamento. */
  /** Vestizione cinematografica: maschera che si chiude di scatto, risveglio, accovacciata, decollo. */
  suitUp(onDone) {
    this.sequence = { t: 0, onDone, fired: {} };
    this.armor.anim.clips = [];
    this.armor.setFaceplate(false, 14);
    audio.play('servo');
  }

  update(dt, input) {
    this.t += dt;
    const A = this.armor;
    // Animazioni d'ambiente.
    this.scanRings.forEach((r, i) => {
      const y = 0.3 + ((this.t * 0.35 + i / 3) % 1) * 2.0;
      r.position.y = y;
      r.material.opacity = 0.35 * Math.sin(((this.t * 0.35 + i / 3) % 1) * Math.PI);
      r.scale.setScalar(0.6 + 0.4 * Math.sin(y * 1.3 + 0.5));
    });
    this.holos.forEach((h, i) => { h.material.opacity = 0.65 + Math.sin(this.t * 2 + i) * 0.1 + (Math.random() < 0.02 ? -0.4 : 0); h.position.y += Math.sin(this.t + i) * 0.0008; });
    this.arms.forEach((a, i) => { a.j1.rotation.x = 0.4 + Math.sin(this.t * 0.5 + i) * 0.15; a.j2.rotation.x = 0.6 + Math.sin(this.t * 0.7 + i * 2) * 0.2; });
    this.dust.rotation.y += dt * 0.02;
    this.glowMat.color.setRGB(0.4, 1.6, 2.3).multiplyScalar(0.85 + Math.sin(this.t * 1.5) * 0.15);

    // Test propulsori in diagnostica.
    if (this.thrTest > 0) {
      this.thrTest -= dt;
      const k = Math.min(1, this.thrTest, 2.5 - this.thrTest);
      A.setThrust({ hands: k, feet: k, back: k, boost: k > 0.8 ? 1 : 0 });
      A.setFlaps(k > 0.5);
      A.root.position.y = 1.25 + k * 0.15 + A.anim.rootY;
    } else if (!this.sequence) {
      A.setThrust({ hands: 0, feet: 0, back: 0, boost: 0 });
      A.setFlaps(false);
      A.root.position.y = damp(A.root.position.y, 1.25, 4, dt) + A.anim.rootY;
      // In attesa, ogni tanto l'armatura si guarda attorno.
      this.idleT = (this.idleT || 0) + dt;
      if (this.idleT > 9 && this.view === 'main') { this.idleT = 0; A.play('lookAround'); }
    }

    // Sequenza di decollo.
    let lift = 0;
    if (this.sequence) {
      const s = this.sequence;
      s.t += dt;
      // 0.0  maschera che si chiude di scatto
      // 0.35 occhi che si accendono con un lampo, risveglio (testa su, spalle indietro, pugni)
      // 1.1  accovacciata mentre i propulsori si caricano
      // 1.5  slancio verticale, la camera segue dal basso
      if (s.t > 0.32 && !s.fired.eyes) { s.fired.eyes = true; A.setEyes(true); A.muzzleFlash(); audio.play('powerup'); A.setPose('idle', 4); A.play('awake'); }
      if (s.t > 1.1 && !s.fired.crouch) { s.fired.crouch = true; A.play('crouch', { hold: true }); audio.play('spool'); }
      if (s.t > 1.1) {
        const k = clamp((s.t - 1.1) / 0.4, 0, 1);
        A.setThrust({ hands: k * 0.6, feet: 0.3 + k * 0.8, back: 0, boost: s.t > 2.1 ? 1 : 0 });
      }
      if (s.t > 1.5 && !s.fired.launch) { s.fired.launch = true; A.stopClip('crouch', 0.05); A.play('launch'); A.setPose('hover', 3); audio.play('takeoff'); }
      if (s.t > 1.5) { lift = (s.t - 1.5) * (s.t - 1.5) * 4.5; }
      A.root.position.y = 1.25 + lift + A.anim.rootY;
      if (s.t > 2.45 && !s.fired.done) { s.fired.done = true; s.onDone?.(); }
    } else A.setPose(this.view === 'custom' && this.diagPose ? this.diagPoses[this.diagPose] : 'standby', 3);
    A.update(dt, this.t);

    // Camera.
    if (this.view === 'custom' && input) {
      if (input.dragging) this.userYaw += input.dragDX * 0.01;
      this.userZoom = clamp(this.userZoom + input.wheel * 0.4, -1.5, 2);
      this.userYaw += (input.padAxis?.(2) || 0) * dt * 2;
    }
    this.orbit += dt * (this.view === 'custom' ? 0.02 : 0.06);
    let target, look;
    if (this.view === 'custom') {
      // L'armatura resta nella metà sinistra: il pannello occupa la destra.
      const a = this.userYaw + 0.25, r = 4.6 + this.userZoom;
      const side = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)).multiplyScalar(1.05);
      target = new THREE.Vector3(Math.sin(a) * r, 1.45, Math.cos(a) * r).add(side);
      look = new THREE.Vector3(0, 1.12, 0).add(side);
    } else if (this.view === 'settings' || this.view === 'missions') {
      target = new THREE.Vector3(Math.sin(this.orbit) * 7.5, 2.4, Math.cos(this.orbit) * 7.5);
      look = new THREE.Vector3(0, 1.6, 0);
    } else {
      const a = Math.sin(this.orbit * 0.6) * 0.45 - 0.35;
      target = new THREE.Vector3(Math.sin(a) * 5.4 - 1.2, 1.7 + Math.sin(this.t * 0.3) * 0.1, Math.cos(a) * 5.4);
      look = new THREE.Vector3(-1.05, 1.3, 0);
    }
    if (this.sequence) {
      const st = this.sequence.t;
      if (st < 1.0) { target = new THREE.Vector3(0.35, 2.05, 1.35); look = new THREE.Vector3(0, 2.05, 0); }       // primo piano sul volto
      else { target = new THREE.Vector3(0.9, 0.55, 3.6); look = new THREE.Vector3(0, 1.6 + lift * 0.9, 0); }     // inquadratura dal basso
    }
    this.camPos.lerp(target, 1 - Math.exp(-2.2 * dt));
    this.camLook.lerp(look, 1 - Math.exp(-3 * dt));
    this.camera.position.copy(this.camPos);
    if (this.sequence && this.sequence.t > 1.2) this.camera.position.add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), 0).multiplyScalar(0.015 * Math.min(1, this.sequence.t - 1.2)));
    this.camera.lookAt(this.camLook);
  }
}
