// A.U.R.A. — Assistente Unificata di Risposta Avanzata.
// Personalità: brillante, ironica, calda e leale. Commenta ciò che succede con battute variate
// (sacchetti mescolati: nessuna ripetizione finché non si esauriscono), tempi di attesa per categoria,
// priorità (le emergenze passano davanti alle chiacchiere) ed emozioni che cambiano l'intonazione.
import { bus } from '../core/Events.js';
import { rand } from '../core/MathUtil.js';

export const LINES = {
  introNight: [
    'Buonasera, pilota. Sono Aura: Assistente Unificata di Risposta Avanzata. La città dorme, noi no.',
    'Notte limpida, reattore carico e io di ottimo umore. Quando vuoi, premi spazio.',
  ],
  introDay: [
    'Buongiorno, pilota. Sono Aura, la tua Assistente Unificata di Risposta Avanzata. Sistemi verdi, cielo libero, entusiasmo al massimo.',
    'Eccoci di nuovo. Il reattore è carico, io sono pronta e Nova Meridian ci aspetta. Spazio per decollare.',
  ],
  introSunset: [
    'Sono Aura. Tramonto su Nova Meridian, il momento perfetto per un volo. Spazio per decollare.',
    'Bentornato, pilota. Luce dorata, vento calmo, armatura splendente. Spazio, e andiamo.',
  ],
  takeoffFirst: ['E si vola! Ricorda: le leggi della fisica sono suggerimenti, non ordini.'],
  takeoff: [
    'Propulsori al massimo. Andiamo a fare qualcosa di memorabile.',
    'Decollo pulito. Il marciapiede ringrazia.',
    'Questo è il momento che preferisco.',
    'Sempre un piacere lasciare il suolo.',
  ],
  landHard: [
    'Atterraggio da manuale. Dieci per lo stile, sette per il marciapiede.',
    'Una posa così meriterebbe una copertina.',
    'Il suolo ha tremato. Credo per rispetto.',
    'Atterraggio eroico registrato. Lo aggiungo al tuo album dei ricordi.',
    'Se qualcuno aveva dubbi su chi comanda in questo quartiere, ora non ne ha più.',
  ],
  wallHit: [
    'Quello era un edificio. Te lo segnalo per la prossima volta.',
    "L'armatura ha retto. Il tuo orgoglio, un po' meno.",
    'Buona notizia: siamo interi. Cattiva notizia: anche il palazzo.',
    'Piccolo promemoria: i grattacieli non si spostano.',
    'Ahi. Faccio finta di non averlo visto.',
  ],
  sonic: [
    'Barriera del vento superata! Adoro quando fai così.',
    'Senti questo boato? Siamo noi.',
    'Più veloci del suono che facciamo. Che spettacolo.',
  ],
  speedRecord: ['Nuovo record personale: {speed} chilometri orari. Non dirlo all\'assicurazione.', 'Record battuto: {speed} chilometri orari! Il cielo è ufficialmente nostro.'],
  boost: ['Tutta la potenza. Tieniti forte.', 'I propulsori cantano.', 'Più veloce? Con piacere.'],
  overheat: [
    'Propulsori surriscaldati. Dammi qualche secondo: non sono un forno a microonde.',
    'Temperatura critica, boost sospeso. Respira, e lascia respirare anche me.',
  ],
  dodge: [
    'Schivata perfetta!',
    'Mancato per un soffio. E il soffio era tuo.',
    'Elegante. Il nemico sta ancora cercando di capire dove sei.',
    'Tonneau da manuale!',
  ],
  kill: [
    'Bersaglio abbattuto.', 'Uno in meno.', 'Neutralizzato. Con stile, aggiungerei.', 'Pulito e preciso.',
    'Questo non ci darà più fastidio.', 'Rottami certificati.', 'Colpito e affondato.',
  ],
  killGunship: ['Cannoniera abbattuta. Il cielo è un po\' più nostro.', 'Bel colpo: quella cannoniera valeva più di un grattacielo.'],
  killWalker: ['Il ragno ha smesso di camminare. Definitivamente.', 'Camminatore neutralizzato. Avrebbe dovuto imparare a volare.'],
  combo2: ['Doppietta!', 'Due in un colpo solo. Mi piace questo ritmo.'],
  combo3: ['Tripletta! Stai dando spettacolo.', 'Tre di fila! Qualcuno chiami un fotografo.'],
  combo5: ['Inarrestabile! Ho perso il conto, e non mi capita mai.', 'Una pioggia di ferraglia. Continua così!'],
  hurtHeavy: [
    'Colpo pesante! Integrità in calo.',
    'Quello ha fatto male. Soprattutto a me.',
    'Attento! Non sono progettata per fare da scudo.',
  ],
  lowHp: [
    "Integrità critica. Allontanati: l'autoriparazione fa miracoli, ma con calma.",
    'Siamo messi male, pilota. Ritirata strategica, poi torniamo a vincere.',
  ],
  recovered: ['Integrità ripristinata. Bentornato tra i vivi.', 'Riparazioni completate. Possiamo tornare a fare i fenomeni.'],
  missileIncoming: ['Missile in arrivo! Abbattilo o schivalo, ma subito!', 'Contatto missilistico! Tonneau, adesso!', 'Ti hanno agganciato! Muoviti!'],
  beamFirst: ['Uniraggio: la mia arma preferita. Tienilo sul bersaglio e goditi lo spettacolo.'],
  beam: ["Tutta l'energia del reattore in un solo raggio. Poetico.", 'Fuoco! E che fuoco.', 'Raggio a piena potenza!'],
  beamNotReady: ['Uniraggio in ricarica. Anche le leggende hanno bisogno di qualche secondo.'],
  missiles: ['Missili in volo. Hanno già il nome dei bersagli scritto sopra.', 'Salva lanciata. Goditi i fuochi d\'artificio.', 'Micro-missili partiti. Non sbagliano mai, a differenza di certi piloti.'],
  walkFirst: ["Camminare? Con un'armatura che sfiora la barriera del vento? D'accordo, è il tuo giorno libero."],
  run: ['Corsa a piedi. Ottimo allenamento, anche se tecnicamente potresti volare.'],
  idle: [
    'Sai, ogni volta che sorvoliamo Nova Meridian scopro un tetto che non conoscevo.',
    'Statistica del giorno: il novantotto per cento dei piccioni ci evita. Il restante due per cento è molto coraggioso.',
    'Ti chiedi se mi annoio? Mai. Ho appena riordinato il tuo archivio di atterraggi eroici.',
    'Consiglio non richiesto: Shift per il boost, ics per frenare, e io per tutto il resto.',
    'Il reattore funziona alla perfezione. Anch\'io, grazie per averlo chiesto.',
    'Se un giorno vorrai un nome più breve per me, ti avviso: Aura è già perfetto.',
    'Q ed E per il tonneau. Inutile in teoria, irresistibile in pratica.',
  ],
  idleNight: ['Nova Meridian di notte. Non male per una città che salvi tre volte a settimana.', 'Le luci della città sotto di noi. Momenti così valgono ogni circuito che ho.'],
  idleStorm: ['Temporale in corso. Ricordami di non fare da parafulmine.', 'Pioggia, fulmini e un\'armatura di metallo. Cosa potrebbe andare storto?'],
  idleSunset: ['Il tramonto da quassù è uno spettacolo. Quasi quanto te in volo. Quasi.'],
  idleHigh: ['Quota {alt} metri. La vista è splendida, l\'ossigeno un po\' meno.', 'Siamo più in alto delle nuvole. Prometto di non soffrire di vertigini.'],
  idleGround: ['Siamo fermi da un po\'. Medito anch\'io, a modo mio.', 'Bella vista da qui. Ma da lassù è meglio, te lo garantisco.'],
  respawn: ['Armatura di riserva online. Facciamo finta che la precedente non sia mai esistita.', 'Eccoci di nuovo. Seconda armatura, stesso talento.'],
  down: ['Armatura compromessa! Sistemi vitali in emergenza!', 'Abbiamo perso l\'armatura. Tranquillo, ci penso io.'],
  patrolDrones: ['Squadriglia di droni in avvicinamento. Facciamoli pentire di essersi alzati in volo.', 'Droni ostili in arrivo. Sembrano tanti, ma noi siamo meglio.'],
  patrolGunship: ['Cannoniera ostile individuata. Grossa, lenta, e decisamente sul nostro cammino.'],
  patrolWalker: ['Camminatore corazzato a livello strada. Lento, ma picchia forte.'],
  // Menu.
  menuGreetDay: ['Buongiorno, pilota. Aura online: l\'armatura Mark sette è pronta, e anch\'io.', 'Bentornato in laboratorio. Ho lucidato l\'armatura. Metaforicamente.'],
  menuGreetEvening: ['Buonasera, pilota. Aura online. L\'armatura Mark sette ti aspetta.', 'Bentornato. Ho tenuto il reattore caldo per te.'],
  menuGreetNight: ['Ancora sveglio? Perfetto, anch\'io. Aura online.', 'Notte fonda, laboratorio silenzioso, armatura pronta. Il tuo momento preferito.'],
  menuMissions: ['Scegli la missione. Io scelgo la colonna sonora.', 'Ogni protocollo è una storia. Scegliamone una da raccontare.'],
  menuCustom: ['Benvenuto in officina. Tocca pure, ma con delicatezza.', 'Personalizzazione armatura. Prometto di non giudicare i tuoi gusti. Troppo.'],
  menuFree: ['Volo libero: nessun ordine, nessun limite. Il mio genere preferito.'],
  menuUpgrade: ['Potenziamento installato. Lo sento già nei circuiti.', 'Aggiornamento completato. Siamo più forti di cinque minuti fa.', 'Ottimo investimento. I crediti spesi bene mi rendono felice.'],
  menuScheme: ['Nuovo colore. Ti dona.', 'Cambio di look approvato.', 'Elegante. I droni apprezzeranno, prima di esplodere.'],
  menuSuitUp: ['Armatura sigillata. Propulsori al massimo.', 'Sigillo completato. Andiamo a lasciare il segno.', 'Tutti i sistemi verdi. Si parte!'],
};

const EMO = {
  takeoffFirst: 'excited', takeoff: 'warm', landHard: 'proud', wallHit: 'sarcastic', sonic: 'excited', speedRecord: 'proud',
  boost: 'excited', overheat: 'concerned', dodge: 'excited', kill: 'proud', killGunship: 'proud', killWalker: 'proud',
  combo2: 'excited', combo3: 'excited', combo5: 'excited', hurtHeavy: 'concerned', lowHp: 'concerned', recovered: 'warm',
  missileIncoming: 'urgent', beamFirst: 'excited', beam: 'excited', beamNotReady: 'calm', missiles: 'proud', walkFirst: 'sarcastic',
  run: 'sarcastic', idle: 'warm', idleNight: 'warm', idleStorm: 'sarcastic', idleSunset: 'warm', idleHigh: 'calm', idleGround: 'calm',
  respawn: 'warm', down: 'urgent', patrolDrones: 'neutral', patrolGunship: 'neutral', patrolWalker: 'neutral',
};

export class LineBag {
  constructor() { this.bags = {}; }
  pick(cat) {
    const src = LINES[cat];
    if (!src?.length) return null;
    let bag = this.bags[cat];
    if (!bag || !bag.length) {
      bag = this.bags[cat] = [...src].sort(() => Math.random() - 0.5);
      // Evita che l'ultima frase del giro precedente sia la prima del nuovo.
      if (bag.length > 1 && bag[bag.length - 1] === this.last?.[cat]) bag.unshift(bag.pop());
    }
    const line = bag.pop();
    (this.last ||= {})[cat] = line;
    return line;
  }
}

export class Aura {
  constructor(game) {
    this.g = game;
    this.bag = new LineBag();
    this.cool = {};
    this.flags = {};
    this.combo = { n: 0, t: 0 };
    this.quiet = 0;
    this.lowHp = false;
    this.maxSpeed = 0;
    this.groundT = 0;
    const on = (ev, fn) => bus.on(ev, (d) => { if (this.g.state === 'playing') fn(d || {}); });
    on('takeoff', () => this.say(this.flags.tookOff ? 'takeoff' : 'takeoffFirst', { cool: 40, chance: this.flags.tookOff ? 0.35 : 1 }, () => { this.flags.tookOff = true; }));
    on('landed', ({ hard, impact }) => { if (hard && impact > 14) this.say('landHard', { cool: 12, chance: 0.8 }); });
    on('wallHit', ({ impact }) => { if (impact > 38) this.say('wallHit', { cool: 10 }); });
    on('sonic', () => this.say('sonic', { cool: 25 }));
    on('boostStart', () => this.say('boost', { cool: 45, chance: 0.25, prio: 0 }));
    on('overheat', () => this.say('overheat', { cool: 15, prio: 2 }));
    on('dodge', () => { if (this._threatNear()) this.say('dodge', { cool: 6, prio: 2 }); });
    on('enemyKilled', ({ enemy }) => this._onKill(enemy));
    on('playerHit', ({ amount }) => { if (amount >= 18) this.say('hurtHeavy', { cool: 14, prio: 2 }); });
    on('beam', () => this.say(this.flags.beam ? 'beam' : 'beamFirst', { cool: 20, chance: this.flags.beam ? 0.4 : 1 }, () => { this.flags.beam = true; }));
    on('beamNotReady', () => this.say('beamNotReady', { cool: 20, prio: 0 }));
    on('missilesLaunched', ({ count }) => { if (count >= 2) this.say('missiles', { cool: 25, chance: 0.5 }); });
    on('playerDown', () => this.say('down', { prio: 3, cool: 1 }));
  }

  reset() {
    this.cool = {};
    this.combo = { n: 0, t: 0 };
    this.quiet = 0;
    this.lowHp = false;
    this.groundT = 0;
    this.maxSpeed = Math.max(this.maxSpeed, 0);
  }

  /** Pronuncia una battuta della categoria (con tempo di attesa, probabilità e priorità). */
  say(cat, { cool = 8, chance = 1, prio = 1, dur = null, vars = null } = {}, after = null) {
    const now = performance.now() / 1000;
    if (this.cool[cat] && now - this.cool[cat] < cool) return false;
    if (Math.random() > chance) return false;
    let text = this.bag.pick(cat);
    if (!text) return false;
    if (vars) for (const [k, v] of Object.entries(vars)) text = text.replace(`{${k}}`, v);
    const ok = this.g.hud.say(text, dur ?? Math.max(2.5, text.length * 0.065), { emotion: EMO[cat] || 'neutral', prio });
    if (ok) { this.cool[cat] = now; this.quiet = 0; after?.(); }
    return ok;
  }

  intro() {
    const t = this.g.env.time;
    const cat = t >= 20.5 || t < 6 ? 'introNight' : t >= 17.5 ? 'introSunset' : 'introDay';
    this.say(cat, { cool: 0, dur: 6 });
  }

  _threatNear() {
    const p = this.g.player.pos;
    for (const b of this.g.projectiles.bolts) if (b.alive && b.enemy && b.pos.distanceTo(p) < 45) return true;
    for (const m of this.g.projectiles.missiles) if (m.alive && m.enemy && m.pos.distanceTo(p) < 160) return true;
    return false;
  }

  _onKill(e) {
    const now = performance.now() / 1000;
    this.combo.n = now - this.combo.t < 3.5 ? this.combo.n + 1 : 1;
    this.combo.t = now;
    const n = this.combo.n;
    if (n >= 5 && n % 5 === 0) this.say('combo5', { cool: 0, prio: 2 });
    else if (n === 3) this.say('combo3', { cool: 0, prio: 2 });
    else if (n === 2) setTimeout(() => { if (this.combo.n === 2) this.say('combo2', { cool: 0, prio: 1 }); }, 900);
    else if (e.type === 'gunship') this.say('killGunship', { cool: 15 });
    else if (e.type === 'walker') this.say('killWalker', { cool: 15 });
    else if (e.type !== 'titan') this.say('kill', { cool: 7, chance: 0.35, prio: 0 });
  }

  update(dt) {
    const g = this.g, p = g.player;
    if (g.state !== 'playing' || g.cinematicLock) return;
    this.quiet += dt;
    // Integrità: avviso e sollievo (con isteresi).
    const hpF = p.hp / p.maxHp;
    if (p.alive && hpF < 0.25 && !this.lowHp) { this.lowHp = true; this.say('lowHp', { cool: 20, prio: 3 }); }
    if (this.lowHp && hpF > 0.7) { this.lowHp = false; this.say('recovered', { cool: 20 }); }
    // Missili nemici vicini.
    if (g.projectiles.missiles.some((m) => m.alive && m.enemy && m.pos.distanceTo(p.pos) < 200)) this.say('missileIncoming', { cool: 14, prio: 3 });
    // Record di velocità (sopra i 600 km/h, a scatti di 50).
    const kmh = p.speed * 3.6;
    if (kmh > 600 && kmh > this.maxSpeed + 50) {
      this.maxSpeed = kmh;
      this.say('speedRecord', { cool: 30, vars: { speed: Math.round(kmh / 10) * 10 } });
    }
    // Camminata.
    if (p.state === 'ground' && Math.hypot(p.vel.x, p.vel.z) > 1.5) {
      if (!this.flags.walked) { this.flags.walked = true; this.say('walkFirst', { cool: 0 }); }
      else if (Math.hypot(p.vel.x, p.vel.z) > 6.5) this.say('run', { cool: 120, chance: 0.01, prio: 0 });
    }
    this.groundT = p.state === 'ground' && p.speed < 0.5 ? this.groundT + dt : 0;
    // Chiacchiere quando non succede nulla (mai in combattimento).
    const combat = g.enemies.list.some((e) => e.alive && e.state === 'attack');
    if (!combat && this.quiet > (this.nextIdle ||= rand(50, 75)) && !g.hud.busy) {
      this.nextIdle = rand(55, 85);
      const env = g.env;
      const options = ['idle'];
      if (env.nightFactor > 0.6) options.push('idleNight', 'idleNight');
      if (env.weatherName === 'storm') options.push('idleStorm', 'idleStorm');
      if (env.time > 17.5 && env.time < 20 && env.nightFactor < 0.5) options.push('idleSunset');
      if (p.altitude > 1200) options.push('idleHigh', 'idleHigh');
      if (this.groundT > 20) options.push('idleGround');
      const cat = options[Math.floor(Math.random() * options.length)];
      this.say(cat, { cool: 0, prio: 0, vars: { alt: Math.round(p.altitude / 50) * 50 } });
      this.quiet = 0;
    }
  }
}
