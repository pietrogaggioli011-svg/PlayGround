// Campagna: tutorial di volo, difesa, inseguimento, salvataggio e boss. Ogni missione è una sequenza
// di passi con condizioni di completamento/fallimento, marker HUD, dialoghi e ricompense.
import * as THREE from 'three';
import { LAYOUT } from '../world/City.js';
import { getHaloTexture } from '../armor/Thruster.js';
import { audio } from '../core/Audio.js';
import { bus } from '../core/Events.js';
import { save } from '../core/Save.js';
import { rand, clamp } from '../core/MathUtil.js';

const roadX = (i) => -LAYOUT.half + i * LAYOUT.pitch + LAYOUT.road / 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------- Oggetti di scena delle missioni ----------
function makeRing(pos, next) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 2.2, 3), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const torus = new THREE.Mesh(new THREE.TorusGeometry(12, 0.45, 10, 64), mat);
  const inner = new THREE.Mesh(new THREE.TorusGeometry(10.5, 0.12, 6, 64), mat);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(12, 48), new THREE.MeshBasicMaterial({ color: 0x5fd0ff, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  g.add(torus, inner, disc);
  g.position.copy(pos);
  if (next) g.lookAt(next);
  g.userData = { mat, normal: new THREE.Vector3(0, 0, 1).applyQuaternion(g.quaternion) };
  return g;
}

function makeRelay() {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x6a7480, metalness: 0.9, roughness: 0.35 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1f2328, metalness: 0.7, roughness: 0.5 });
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2.6, 1.4) });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(26, 30, 4, 32), dark); base.position.y = 2; g.add(base);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.4, 44, 8), metal);
    leg.position.set(Math.cos(a) * 7, 24, Math.sin(a) * 7);
    leg.rotation.set(Math.sin(a) * 0.14, 0, -Math.cos(a) * 0.14);
    g.add(leg);
  }
  for (let k = 0; k < 6; k++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(6.5 - k * 0.5, 0.35, 6, 24), metal);
    ring.rotation.x = Math.PI / 2; ring.position.y = 8 + k * 6.5; g.add(ring);
  }
  const core = new THREE.Mesh(new THREE.SphereGeometry(3.2, 24, 16), glow); core.position.y = 30; g.add(core);
  const dish = new THREE.Mesh(new THREE.SphereGeometry(9, 32, 12, 0, Math.PI * 2, 0, 0.9), metal);
  dish.material = metal.clone(); dish.material.side = THREE.DoubleSide;
  dish.position.y = 48; dish.rotation.x = 0.5; g.add(dish);
  const shield = new THREE.Mesh(new THREE.SphereGeometry(16, 32, 20), new THREE.MeshBasicMaterial({ color: 0x5fffb0, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false }));
  shield.position.y = 30; g.add(shield);
  g.traverse((o) => { if (o.isMesh && o.material !== glow) o.castShadow = true; });
  g.userData = { core, glow, shield, dish };
  return g;
}

function makeCivilians(roof) {
  const g = new THREE.Group();
  const cols = [0x2f5d8a, 0x8a2f3c, 0xd6c28a, 0x3d7a4a];
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.9, 4, 8), new THREE.MeshStandardMaterial({ color: cols[i % 4], roughness: 0.8 }));
    body.position.y = 0.75;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshStandardMaterial({ color: 0xc89878, roughness: 0.7 }));
    head.position.y = 1.55;
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.55, 3, 6), body.material);
    arm.position.set(0.3, 1.5, 0); arm.rotation.z = -2.6;
    p.add(body, head, arm);
    p.position.set((i - 1) * 1.6, 0, rand(-1, 1));
    p.userData.arm = arm;
    g.add(p);
  }
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 160, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0x6dffa8, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 80;
  g.add(beam);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: getHaloTexture(), color: 0x6dffa8, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  halo.position.y = 3; halo.scale.setScalar(8);
  g.add(halo);
  g.position.set(roof.x, roof.y, roof.z);
  g.userData.beam = beam;
  return g;
}

function makePod() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.4, 2.4, 6, 12), new THREE.MeshStandardMaterial({ color: 0xd8dde2, metalness: 0.7, roughness: 0.3 }));
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.12, 6, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2.5, 1.2) }));
  stripe.rotation.x = Math.PI / 2;
  const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: getHaloTexture(), color: 0xffc070, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  flame.position.y = -2.6; flame.scale.setScalar(4);
  g.add(body, stripe, flame);
  return g;
}

// ---------- Definizioni ----------
export const MISSIONS = [
  {
    id: 'm1', tag: 'PROTOCOLLO 01', name: 'PRIMO VOLO', reward: 1500,
    desc: 'Calibrazione dell\'armatura: decollo, anelli olografici tra i grattacieli, boost, frenata e sistemi d\'arma.',
    setup(g, c) {
      const pad = g.city.towerPad;
      const xs = roadX(12), x0 = roadX(11), xw = roadX(10);
      const zr = (j) => -LAYOUT.half + j * LAYOUT.pitch + LAYOUT.road / 2;
      c.ringPos = [V(xs, 300, zr(6)), V(xs, 215, zr(7)), V(xs, 145, zr(8)), V(xs, 100, zr(9)), V(x0, 85, zr(9)), V(xw, 85, zr(9))];
      c.rings = c.ringPos.map((p, i) => { const r = makeRing(p, c.ringPos[i + 1] || p.clone().add(V(-50, 0, 0))); g.scene.add(r); c.objs.push(r); return r; });
      c.ringIndex = 0;
      c.pad = pad;
      g.introCinematic();
    },
    steps: [
      { text: 'Premi SPAZIO per il decollo verticale', start(g, c) { g.hud.say('Buonasera, pilota. Sono Aura, e oggi ti insegno a volare. Lezione numero uno: premi spazio. Al resto penso io.', 7, { emotion: 'warm' }); },
        update(g, c) { return g.player.pos.y > c.pad.y + 14; } },
      { text: 'Attraversa gli anelli olografici (W avanti, mouse per orientarti)', start(g, c) { g.hud.say('Decollo perfetto! Ora mouse per orientarti e W per avanzare. Attraversa gli anelli tra i grattacieli, senza abbracciare i palazzi.', 7, { emotion: 'excited' }); },
        update(g, c) {
          const r = c.rings[c.ringIndex];
          c.rings.forEach((ri, i) => { ri.userData.mat.color.setRGB(i === c.ringIndex ? 3 : 0.4, i === c.ringIndex ? 2.2 : 1.6, i === c.ringIndex ? 0.6 : 2.4); ri.visible = i >= c.ringIndex; });
          g.hud.objectiveMarkers = [{ pos: r.position, label: `ANELLO ${c.ringIndex + 1}/${c.rings.length}` }];
          const d = g.player.pos.clone().sub(r.position);
          if (d.length() < 13.5) {
            c.ringIndex++; audio.play('ring'); g.fx.ring(r.position.clone(), 20, 0.5, 0x9fe8ff, r.userData.normal);
            g.hud.toast(`ANELLO ${c.ringIndex}/${c.rings.length}`);
          }
          c.progress = c.ringIndex / c.rings.length;
          return c.ringIndex >= c.rings.length;
        } },
      { text: 'Tieni premuto SHIFT per il boost: supera 450 km/h', start(g) { g.hud.objectiveMarkers = []; g.hud.say('Anelli completati, e con stile. Ora la parte divertente: tieni Shift e fammi sentire i propulsori. Occhio alla temperatura.', 7, { emotion: 'excited' }); },
        update(g, c) { c.progress = clamp(g.player.speed * 3.6 / 450, 0, 1); return g.player.speed * 3.6 > 450; } },
      { text: 'Premi X per la frenata aerea fino a fermarti', start(g) { g.hud.say('Veloce, eh? Ora impariamo a fermarci: tieni ics, i propulsori invertono la spinta. Il tuo stomaco ringrazierà.', 6, { emotion: 'sarcastic' }); },
        update(g, c) { if (g.player.braking) c.braked = true; c.progress = c.braked ? clamp(1 - g.player.speed / 60, 0, 1) : 0; return c.braked && g.player.speed < 6; } },
      { text: 'Abbatti i 3 droni bersaglio con i repulsori (click sinistro)', start(g, c) {
          g.hud.say('Ho acceso tre droni di addestramento. Non hanno sentimenti, quindi non trattenerti: click sinistro per i repulsori.', 7);
          const f = g.rig.aimDir(V(0, 0, 0)); f.y = 0; f.normalize();
          const base = g.player.pos.clone().addScaledVector(f, 70);
          for (let i = 0; i < 3; i++) g.enemies.spawn('drone', base.clone().add(V(-f.z * (i - 1) * 18, 6 + i * 3, f.x * (i - 1) * 18)), { passive: true, tag: 'train', hpScale: 0.8 });
        },
        update(g, c) { const n = g.enemies.count(null, 'train'); c.progress = 1 - n / 3; return n === 0; } },
      { text: 'Tieni il tasto DESTRO per agganciare i bersagli, rilascia per i missili', start(g, c) {
          g.hud.say('Micro-missili: tieni premuto il tasto destro per agganciare più bersagli, poi rilascia. È come scrivere una lettera, ma esplosiva.', 7);
          const f = g.rig.aimDir(V(0, 0, 0)); f.y = 0; f.normalize();
          const base = g.player.pos.clone().addScaledVector(f, 140);
          for (let i = 0; i < 3; i++) g.enemies.spawn('drone', base.clone().add(V(-f.z * (i - 1) * 40, 15 + i * 8, f.x * (i - 1) * 40)), { passive: true, tag: 'train2', hpScale: 1.2 });
        },
        update(g, c) { const n = g.enemies.count(null, 'train2'); c.progress = 1 - n / 3; return n === 0; } },
      { text: 'Premi F per l\'uniraggio: distruggi il drone corazzato', start(g, c) {
          g.hud.say('Ultimo test, il mio preferito: l\'uniraggio dal reattore sul petto. Premi effe e goditi lo spettacolo.', 7, { emotion: 'excited' });
          const f = g.rig.aimDir(V(0, 0, 0)); f.y = 0; f.normalize();
          c.heavy = g.enemies.spawn('drone', g.player.pos.clone().addScaledVector(f, 90).add(V(0, 8, 0)), { passive: true, tag: 'train3', hpScale: 7, name: 'DRONE CORAZZATO' });
          g.weapons.beamCd = 0;
        },
        update(g, c) { c.progress = c.heavy.alive ? 1 - c.heavy.hp / c.heavy.maxHp : 1; return !c.heavy.alive; } },
      { text: 'Atterra sulla piattaforma della Torre Aegis', start(g, c) { g.hud.say('Calibrazione completata. Rientra alla torre e atterra sulla piattaforma. Possibilmente in piedi.', 6, { emotion: 'warm' }); },
        update(g, c) {
          g.hud.objectiveMarkers = [{ pos: c.pad.clone().add(V(0, 2, 0)), label: 'PIATTAFORMA' }];
          const d = Math.hypot(g.player.pos.x - c.pad.x, g.player.pos.z - c.pad.z);
          c.progress = clamp(1 - d / 1200, 0, 1);
          return g.player.state === 'ground' && d < 26 && g.player.pos.y > c.pad.y - 2;
        } },
    ],
  },
  {
    id: 'm2', tag: 'PROTOCOLLO 02', name: 'DIFESA DI NOVA MERIDIAN', reward: 3000,
    desc: 'Uno sciame robotico punta al relè orbitale del distretto ovest. Proteggilo per tre ondate.',
    setup(g, c) {
      const lc = g.city.lotCenter(...g.city.relayLot);
      c.relay = makeRelay();
      c.relay.position.set(lc.x, 0, lc.z);
      g.scene.add(c.relay); c.objs.push(c.relay);
      c.relayBox = g.city.addBox(lc.x - 8, 0, lc.z - 8, lc.x + 8, 50, lc.z + 8, 'relay');
      c.friend = { pos: V(lc.x, 30, lc.z), radius: 16, alive: true, hp: 2200, maxHp: 2200,
        damage(d) { this.hp -= d; c.relay.userData.shield.material.opacity = 0.3; if (this.hp <= 0) this.alive = false; } };
      g.projectiles.friendlies = [c.friend];
      c.wave = 0;
      g.hud.say('Il relè orbitale è sotto attacco. Se cade, la città resta senza comunicazioni e io senza i miei podcast. Boost, subito!', 7, { emotion: 'urgent' });
    },
    cleanup(g, c) { g.city.removeBox(c.relayBox); },
    fail(g, c) { return !c.friend.alive ? 'Relè orbitale distrutto' : null; },
    steps: [
      { text: 'Raggiungi il relè orbitale', update(g, c) {
          g.hud.objectiveMarkers = [{ pos: c.friend.pos, label: 'RELÈ', friendly: true, hp: c.friend.hp / c.friend.maxHp }];
          const d = g.player.pos.distanceTo(c.friend.pos);
          c.progress = clamp(1 - (d - 150) / 1500, 0, 1);
          return d < 260;
        } },
      ...[0, 1, 2].map((w) => ({
        text: `Ondata ${w + 1}/3 · difendi il relè`,
        start(g, c) {
          const center = c.friend.pos;
          const a = rand(0, Math.PI * 2);
          const from = center.clone().add(V(Math.cos(a) * 520, 120, Math.sin(a) * 520));
          const comp = [[8, 0, 0], [9, 1, 1], [10, 2, 2]][w];
          const list = g.enemies.spawnSquad(from, comp[0], 'drone', { target: c.friend });
          list.forEach((e, i) => { e.preferTarget = i % 2 === 0; });
          for (let i = 0; i < comp[1]; i++) { const e = g.enemies.spawn('gunship', from.clone().add(V(rand(-60, 60), 60, rand(-60, 60))), { target: c.friend }); e.preferTarget = true; }
          for (let i = 0; i < comp[2]; i++) {
            const e = g.enemies.spawn('walker', V(roadX(3 + i * 3), 0, center.z + (i ? 300 : -300)), { target: c.friend });
            e.preferTarget = true;
          }
          c.waveTotal = comp[0] + comp[1] + comp[2];
          g.hud.say(['Prima ondata: droni in arrivo. Facciamo le presentazioni.', 'Seconda ondata, con una cannoniera di supporto. Hanno portato gli amici.', 'Ultima ondata: camminatori corazzati a livello strada! Grandi, lenti e molto arrabbiati.'][w], 5, { emotion: 'urgent', prio: 2 });
          audio.play('warning');
        },
        update(g, c) {
          c.relay.userData.shield.material.opacity = Math.max(0.07, c.relay.userData.shield.material.opacity - 0.01);
          g.hud.objectiveMarkers = [{ pos: c.friend.pos, label: `RELÈ ${Math.round(c.friend.hp / c.friend.maxHp * 100)}%`, friendly: true, hp: c.friend.hp / c.friend.maxHp }];
          const n = g.enemies.list.filter((e) => e.alive).length;
          c.progress = 1 - n / c.waveTotal;
          return n === 0;
        },
      })),
    ],
  },
  {
    id: 'm3', tag: 'PROTOCOLLO 03', name: 'INSEGUIMENTO AEREO', reward: 3500,
    desc: 'Una cannoniera ha rubato un nucleo energetico. Inseguila tra i grattacieli e abbattila prima che fugga.',
    setup(g, c) {
      const path = [];
      const ids = [[12, 6], [16, 8], [18, 12], [15, 16], [10, 17], [5, 14], [4, 9], [7, 5], [11, 4]];
      ids.forEach(([i, j], k) => path.push(V(roadX(i), 150 + (k % 3) * 40, -LAYOUT.half + j * LAYOUT.pitch + LAYOUT.road / 2)));
      c.path = path;
      const p = g.city.towerPad;
      g.player.spawn(V(p.x, p.y + 40, p.z), 0);
      g.player.state = 'air';
      g.player.vel.set(0, 0, 25);
      g.rig.yaw = Math.PI; g.rig.snap(g.player.pos);
      c.target = g.enemies.spawn('gunship', path[0].clone().add(V(0, 20, 0)), { path, hpScale: 3.6, speedScale: 1.45, name: 'CORVO-X' });
      c.target.lockable = true;
      c.escort = g.enemies.spawnSquad(path[0].clone(), 4, 'drone', { path, speedScale: 1.6 });
      c.lost = 0;
      c.timeLimit = 180;
      g.hud.say('Eccola: la Corvo X ha il nostro nucleo a bordo. Ladri volanti: la mia categoria preferita da inseguire!', 6, { emotion: 'excited' });
    },
    fail(g, c) {
      if (g.mission.t > c.timeLimit) return 'La cannoniera è fuggita';
      return c.lost > 10 ? 'Segnale perso' : null;
    },
    steps: [
      { text: 'Insegui e abbatti la cannoniera CORVO-X', update(g, c, dt) {
          const t = c.target;
          if (!t.alive) return true;
          const d = g.player.pos.distanceTo(t.pos);
          c.lost = d > 1000 ? c.lost + dt : Math.max(0, c.lost - dt * 2);
          g.hud.warn('lost', `SEGNALE IN PERDITA ${Math.max(0, Math.ceil(10 - c.lost))} s`, c.lost > 0.5);
          c.progress = 1 - t.hp / t.maxHp;
          g.hud.setObjective(g.mission.def.tag, `Abbatti la CORVO-X · ${Math.round(d)} m · ${Math.max(0, Math.ceil(c.timeLimit - g.mission.t))} s`, c.progress);
          if (Math.random() < 0.01 && g.enemies.count('drone') < 3) g.enemies.spawnSquad(t.pos.clone().add(V(0, 30, 0)), 2, 'drone', { path: c.path, speedScale: 1.6 });
          return false;
        } },
      { text: 'Recupera il nucleo: torna alla Torre Aegis', start(g, c) { g.hud.warn('lost', '', false); g.hud.say('Presa! Il nucleo è al sicuro. Rientriamo alla torre, ti sei guadagnato un applauso. Lo faccio io: clap clap.', 6, { emotion: 'proud' }); c.lost = 0; c.timeLimit = 1e9; },
        update(g, c) {
          const pad = g.city.towerPad;
          g.hud.objectiveMarkers = [{ pos: pad.clone().add(V(0, 2, 0)), label: 'TORRE' }];
          return g.player.pos.distanceTo(pad) < 120;
        } },
    ],
  },
  {
    id: 'm4', tag: 'PROTOCOLLO 04', name: 'OPERAZIONE SOCCORSO', reward: 3500,
    desc: 'Incendi su cinque grattacieli. Raggiungi i civili sui tetti e attiva le capsule di evacuazione.',
    setup(g, c) {
      const roofs = g.city.roofs.filter((r) => r.y > 50 && r.y < 260 && Math.hypot(r.x, r.z) < 1100 && r.w > 16 && r.d > 16);
      roofs.sort(() => Math.random() - 0.5);
      c.sites = [];
      for (const r of roofs) {
        if (c.sites.length >= 5) break;
        if (c.sites.some((s) => Math.hypot(s.roof.x - r.x, s.roof.z - r.z) < 300)) continue;
        const civ = makeCivilians(r);
        g.scene.add(civ); c.objs.push(civ);
        c.sites.push({ roof: r, civ, progress: 0, done: false, pos: V(r.x, r.y + 2, r.z) });
      }
      c.pods = [];
      c.rescued = 0;
      c.timeLimit = 300;
      c.spawnT = 20;
      g.enemies.spawn('walker', V(roadX(9), 0, 0));
      g.enemies.spawn('walker', V(roadX(13), 0, 200));
      g.enemies.spawnSquad(V(0, 180, 0), 4, 'drone');
      g.hud.say('Cinque edifici in fiamme, civili sui tetti. Avvicinati e resta in volo stazionario sopra di loro: le capsule di evacuazione le chiamo io.', 7, { emotion: 'concerned' });
    },
    fail(g, c) { return g.mission.t > c.timeLimit ? 'Tempo scaduto' : null; },
    steps: [
      { text: 'Salva i civili sui tetti', update(g, c, dt) {
          const P = g.player;
          g.hud.objectiveMarkers = c.sites.filter((s) => !s.done).map((s) => ({ pos: s.pos, label: 'CIVILI', friendly: true, hp: s.progress }));
          for (const s of c.sites) {
            if (s.done) continue;
            g.fx.burning(V(s.roof.x + s.roof.w * 0.3, s.roof.y, s.roof.z - s.roof.d * 0.3), 1);
            s.civ.children.forEach((p) => { if (p.userData.arm) p.userData.arm.rotation.z = -2.6 + Math.sin(g.mission.t * 8 + p.position.x) * 0.4; });
            const dh = Math.hypot(P.pos.x - s.pos.x, P.pos.z - s.pos.z), dv = P.pos.y - s.pos.y;
            if (dh < 16 && dv > -2 && dv < 18 && P.speed < 18) {
              s.progress += dt / 2.5;
              if (s.progress >= 1) {
                s.done = true; c.rescued++;
                audio.play('rescue');
                g.hud.toast(`CIVILI IN SALVO ${c.rescued}/${c.sites.length}`);
                const pod = makePod(); pod.position.copy(s.pos).add(V(0, 3, 0));
                g.scene.add(pod); c.objs.push(pod);
                c.pods.push({ pod, t: 0 });
                s.civ.userData.beam.visible = false;
                setTimeout(() => s.civ.visible = false, 900);
                g.mission.earned += 250;
              }
            } else s.progress = Math.max(0, s.progress - dt * 0.5);
          }
          for (const p of c.pods) { p.t += dt; p.pod.position.y += dt * (10 + p.t * 25); if (p.t < 4) g.fx.fireTrail(p.pod.position.clone().add(V(0, -2.6, 0)), 1.5); else p.pod.visible = false; }
          c.spawnT -= dt;
          if (c.spawnT <= 0 && g.enemies.count('drone') < 6) { c.spawnT = 35; g.enemies.spawnSquad(P.pos.clone().add(V(rand(-300, 300), 120, rand(-300, 300))), 3, 'drone'); }
          c.progress = c.rescued / c.sites.length;
          g.hud.setObjective(g.mission.def.tag, `Civili salvati ${c.rescued}/${c.sites.length} · ${Math.max(0, Math.ceil(c.timeLimit - g.mission.t))} s`, c.progress);
          return c.rescued >= c.sites.length;
        } },
    ],
  },
  {
    id: 'm5', tag: 'PROTOCOLLO 05', name: 'TITAN', reward: 6000,
    desc: 'Un mech colossale è atterrato nella piazza centrale. Abbattilo: colpisci il nucleo sul petto per danni doppi.',
    setup(g, c) {
      const pc = g.city.plazaCenter;
      c.titan = g.enemies.spawn('titan', V(pc.x, 260, pc.z));
      c.titan.root.rotation.y = Math.PI;
      c.titan.yaw = Math.PI;
      c.dropping = true;
      c.dropT = 0;
      g.player.spawn(V(pc.x, 90, pc.z - 380), 0);
      g.player.state = 'air';
      g.rig.yaw = Math.PI; g.rig.pitch = -0.05; g.rig.snap(g.player.pos);
      g.cinematicLock = true;
      document.getElementById('letterbox').classList.add('on');
      const tp = () => c.titan.pos.clone().add(V(0, 16, 0));
      g.rig.playCinematic([
        { t: 0, pos: V(pc.x + 120, 30, pc.z - 160), look: () => tp(), fov: 50 },
        { t: 3.2, pos: V(pc.x + 70, 12, pc.z - 90), look: () => tp(), fov: 42 },
        { t: 5.5, pos: V(pc.x + 30, 20, pc.z - 70), look: () => c.titan.parts.head.getWorldPosition(V(0, 0, 0)), fov: 34 },
        { t: 7, pos: () => g.player.pos.clone().add(V(0.9, 1.1, -6.2)), look: () => g.player.pos.clone().add(V(0, 1.1, 30)), fov: 72 },
      ], () => {
        g.cinematicLock = false;
        document.getElementById('letterbox').classList.remove('on');
        g.rig.initialized = false;
        c.titan.active = true;
        c.titan.home.copy(c.titan.pos);
        g.hud.say('È il Titan. Grosso, brutto e con un punto debole luminoso proprio sul petto. Mira lì: danno doppio.', 6, { emotion: 'excited' });
      });
      g.hud.say('Rilevo un oggetto enorme in caduta sulla piazza centrale. Spero sia un meteorite. Non è un meteorite.', 6, { emotion: 'concerned' });
    },
    steps: [
      { text: 'Distruggi il TITAN', update(g, c, dt) {
          if (c.dropping) {
            c.dropT += dt;
            const y = Math.max(0, 260 - c.dropT * c.dropT * 30);
            c.titan.pos.y = y;
            if (Math.random() < 0.8) g.fx.fireTrail(c.titan.pos.clone().add(V(rand(-6, 6), 2, rand(-6, 6))), 4);
            if (y <= 0) {
              c.dropping = false;
              g.fx.explosion(c.titan.pos.clone().add(V(0, 1, 0)), 3, { debris: true });
              g.fx.dust(c.titan.pos.clone(), 5);
              g.fx.ring(c.titan.pos.clone().add(V(0, 0.5, 0)), 160, 1.2, 0xffd0a0, V(0, 1, 0));
              g.rig.addTrauma(1);
              audio.play('bossRoar');
            }
          }
          const t = c.titan;
          c.progress = 1 - Math.max(0, t.hp) / t.maxHp;
          if (t.active) g.hud.setObjective(g.mission.def.tag, `Distruggi il TITAN · fase ${t.phase}/3`, c.progress);
          return c.won;
        }, start(g, c) { c.unsub = bus.on('titanDestroyed', () => { c.won = true; }); c.unsubs.push(c.unsub); } },
    ],
  },
];

bus.on('bossPhase', () => {});

export class MissionRunner {
  constructor(game) {
    this.g = game;
    this.active = null;
  }

  start(id) {
    const def = MISSIONS.find((m) => m.id === id);
    const c = { objs: [], unsubs: [], progress: 0 };
    this.active = { def, c, step: -1, t: 0, earned: 0, damageTaken: 0, ended: false };
    const g = this.g;
    c.unsubs.push(bus.on('playerHit', ({ amount }) => { if (this.active) this.active.damageTaken += amount; }));
    c.unsubs.push(bus.on('bossPhase', ({ phase }) => g.hud.say(phase === 2 ? 'Il Titan chiama rinforzi e scalda i missili. Sta perdendo la calma: ottimo segno!' : 'Fase finale! Occhio al laser dalla testa. Un ultimo sforzo e lo mandiamo in pensione.', 5, { emotion: 'urgent', prio: 2 })));
    c.unsubs.push(bus.on('bossTelegraph', ({ kind }) => g.hud.toast(kind === 'laser' ? '⚠ RAGGIO IN CARICA' : '⚠ SALVA DI MISSILI')));
    def.setup(g, c);
    this._next();
    return this.active;
  }

  _next() {
    const a = this.active;
    a.step++;
    if (a.step >= a.def.steps.length) { this.complete(); return; }
    const s = a.def.steps[a.step];
    a.c.progress = 0;
    s.start?.(this.g, a.c);
    this.g.hud.setObjective(`${a.def.tag} · ${a.def.name}`, s.text, 0);
    if (a.step > 0) audio.play('objective');
  }

  update(dt) {
    const a = this.active;
    if (!a || a.ended) return;
    a.t += dt;
    const s = a.def.steps[a.step];
    const done = s.update(this.g, a.c, dt);
    if (!a.c.customObjective && a.def.id !== 'm3' && a.def.id !== 'm4' && !(a.def.id === 'm5')) this.g.hud.setObjective(`${a.def.tag} · ${a.def.name}`, s.text, a.c.progress);
    const reason = a.def.fail?.(this.g, a.c);
    if (reason) { this.fail(reason); return; }
    if (done) this._next();
  }

  complete() {
    const a = this.active;
    if (!a || a.ended) return;
    a.ended = true;
    const g = this.g;
    const timeBonus = Math.max(0, Math.round(1000 - a.t * 3));
    const total = a.def.reward + a.earned + timeBonus;
    save.addCredits(total);
    save.completeMission(a.def.id, a.t);
    audio.play('powerup');
    g.hud.say(['Missione compiuta! Sapevo che ce l\'avresti fatta. Va bene, lo speravo moltissimo.', 'Missione compiuta. Nova Meridian ti deve un favore. Io ne tengo il conto.', 'Fatto! Questa la racconteremo a lungo. Io soprattutto.'][Math.floor(Math.random() * 3)], 5, { emotion: 'proud', prio: 3 });
    setTimeout(() => g.onMissionEnd?.(true, { def: a.def, time: a.t, earned: a.earned, reward: a.def.reward, timeBonus, total, kills: g.enemies.kills, damage: Math.round(a.damageTaken), accuracy: g.weapons.shots ? Math.round((g.weapons.hits / g.weapons.shots) * 100) : 0 }), 2500);
  }

  fail(reason) {
    const a = this.active;
    if (!a || a.ended) return;
    a.ended = true;
    const g = this.g;
    audio.play('warning');
    g.hud.say(`Missione fallita: ${reason.toLowerCase()}. Respira: i migliori piloti cadono, poi si rialzano. Riproviamo?`, 5, { emotion: 'warm', prio: 3 });
    setTimeout(() => g.onMissionEnd?.(false, { def: a.def, reason, time: a.t, kills: g.enemies.kills }), 2200);
  }

  cleanup() {
    const a = this.active;
    if (!a) return;
    for (const o of a.c.objs) this.g.scene.remove(o);
    for (const u of a.c.unsubs) u();
    a.def.cleanup?.(this.g, a.c);
    this.g.hud.warn('lost', '', false);
    this.active = null;
  }
}
