/* ELEMENTAL WARS — shared move library (EW.moves)
   Owner: core. Generic moves (grab, throw, counter), helpers for moveset authors, a default kit used when a
   character file has not registered its own kit yet, and a generic ultimate sequence.
   See docs/MOVES_GUIDE.md for the move schema. */
(function () {
  'use strict';
  const EW = window.EW = window.EW || {};
  const C = () => EW.combat;

  // ---------------------------------------------------------------- helpers for authors
  const H = {
    /** sphere hitbox in front of the fighter (fighter-local: x = left, y = up, z = forward) */
    front(damage, opts = {}) { return Object.assign({ offset: [0, 1.25, 0.85], radius: 0.5, damage }, opts); },
    /** hitbox following a joint (handR, handL, footR, footL, head…) */
    bone(bone, damage, opts = {}) { return Object.assign({ bone, offset: [0, -0.08, 0], radius: 0.32, damage }, opts); },
    /** capsule along a weapon blade (rig.weapons.R/L) */
    blade(damage, opts = {}) { return Object.assign({ shape: 'blade', weapon: 'R', radius: 0.24, damage }, opts); },
    /** wide arc / area around the fighter */
    around(damage, radius = 2.2, opts = {}) { return Object.assign({ offset: [0, 1.0, 0.2], radius, damage }, opts); },
    el: f => EW.ELEMENTS[f.element] || EW.ELEMENTS.neutral,
  };

  // ---------------------------------------------------------------- generic moves
  const generic = {
    grab: { name: 'Presa', type: 'grab', anim: 'grab', frames: [6, 3, 24], tracking: 0.8, sfx: 'none', voice: 'effort',
      ai: { range: [0, 1.5], use: ['grab'] } },
    throw: { name: 'Proiezione', hit: { damage: 95, knock: [7.5, 6.5] } },
    counter: { name: 'Contrattacco', type: 'counter', anim: 'counter_strike', frames: [4, 4, 16], tracking: 1,
      motion: [{ from: 0, to: 5, dist: 0.8 }],
      hits: [{ offset: [0, 1.2, 0.95], radius: 0.65, damage: 70, strength: 'heavy', knock: [6, 7], launch: true, juggle: 0 }],
      onStart(f) { C().fx('cast', f.point(0, 1.2, 0.6), f.element, 1); } },
  };

  // ---------------------------------------------------------------- default kit (element-flavoured)
  function defaultKit(def) {
    const el = def.element;
    const W = def.id === 'ignis' || def.id === 'frost' || def.id === 'umbra' ? 'blade' : def.id === 'magnus' || def.id === 'terra' ? 'blunt' : def.id === 'venom' || def.id === 'dracon' ? 'claw' : def.id === 'lumen' || def.id === 'chronos' || def.id === 'aqua' ? 'staff' : 'fist';
    const projVariant = { fire: 'orb', ice: 'shard', thunder: 'bolt', earth: 'rock', water: 'orb', wind: 'blade', shadow: 'blade', light: 'lance', magma: 'rock', venom: 'flask', time: 'orb', dragon: 'orb' }[el] || 'orb';
    const moves = {
      l1: { name: 'Colpo rapido', type: 'light', anim: 'jab', frames: [6, 3, 11], next: 'l2', motion: [{ from: 0, to: 6, dist: 0.35 }], trail: 'handR',
        hits: [H.front(32, { knock: [2.2, 0], level: 'high' })], ai: { range: [0, 1.7], use: ['poke', 'combo'] } },
      l2: { name: 'Diretto', type: 'light', anim: 'cross', frames: [6, 3, 12], next: 'l3', motion: [{ from: 0, to: 6, dist: 0.4 }], trail: 'handL',
        hits: [H.front(34, { knock: [2.4, 0] })], ai: { range: [0, 1.8], use: ['combo'] } },
      l3: { name: 'Calcio rotante', type: 'light', anim: 'roundhouse', frames: [8, 3, 15], next: 'l4', motion: [{ from: 0, to: 8, dist: 0.5 }], trail: 'footR',
        hits: [H.front(40, { knock: [3, 0], radius: 0.6 })], ai: { range: [0, 2], use: ['combo'] } },
      l4: { name: 'Calcio finale', type: 'light', anim: 'spin_kick', frames: [11, 4, 21], motion: [{ from: 0, to: 11, dist: 0.7 }], trail: 'footR',
        hits: [H.front(55, { knock: [8.5, 2.5], radius: 0.7, strength: 'heavy', knockdown: true })], cancel: { on: 'hit', into: ['special', 'ultimate'] },
        ai: { range: [0, 2.1], use: ['combo', 'ender'] } },
      h: { name: 'Calcio laterale', type: 'heavy', anim: 'side_kick', frames: [14, 4, 22], motion: [{ from: 4, to: 14, dist: 0.9 }], trail: 'footR',
        hits: [H.front(78, { knock: [7, 0], radius: 0.6, offset: [0, 1.05, 1.1], wallSplat: true })], ai: { range: [0.5, 2.4], use: ['poke', 'punish'] } },
      launcher: { name: 'Montante', type: 'heavy', anim: 'uppercut', frames: [11, 4, 22], jumpCancel: true, motion: [{ from: 0, to: 11, dist: 0.5 }], trail: 'handR',
        hits: [H.front(60, { knock: [1.2, 11.5], launch: true, juggle: 1, strength: 'heavy', offset: [0, 1.3, 0.8] })], ai: { range: [0, 1.8], use: ['launcher', 'combo'] } },
      dashAttack: { name: 'Calcio volante', type: 'heavy', anim: 'flying_kick', frames: [9, 5, 18], motion: [{ from: 0, to: 14, dist: 2.8 }], trail: 'footR',
        hits: [H.front(55, { knock: [6, 2], radius: 0.6 })], ai: { range: [2.5, 5], use: ['gapclose'] } },
      al1: { name: 'Calcio aereo', type: 'air', air: true, anim: 'air_kick', frames: [5, 3, 12], next: 'al2', gravity: 0.35, motion: [{ from: 0, y: 2.6 }], trail: 'footR',
        hits: [H.front(30, { knock: [1.5, 3.2], offset: [0, 1.0, 0.85] })], ai: { range: [0, 2], use: ['air'] } },
      al2: { name: 'Fendente aereo', type: 'air', air: true, anim: 'air_slash', frames: [6, 3, 13], next: 'al3', gravity: 0.35, motion: [{ from: 0, y: 2.6 }], trail: 'handR',
        hits: [H.front(32, { knock: [1.8, 3.4], offset: [0, 1.1, 0.85] })], ai: { range: [0, 2], use: ['air'] } },
      al3: { name: 'Schianto aereo', type: 'air', air: true, anim: 'air_spike', frames: [9, 4, 16], gravity: 0.6, landing: 8,
        hits: [H.front(52, { knock: [3, -10], strength: 'heavy', groundBounce: true, offset: [0, 0.9, 0.8] })], ai: { range: [0, 2], use: ['air', 'ender'] } },
      ah: { name: 'Picchiata', type: 'air', air: true, anim: 'dive', frames: [10, 12, 14], gravity: 1.6, landing: 10, motion: [{ from: 6, to: 20, dist: 3 }, { from: 9, y: -14 }], trail: 'footR',
        hits: [H.front(70, { knock: [5, -6], strength: 'heavy', groundBounce: true, offset: [0, 0.6, 0.6], radius: 0.7 })],
        onLand(f) { C().fx('shockwave', f.pos, { element: f.element, radius: 3, dur: 0.4 }); C().fx('dust', f.pos, { amount: 1.5 }); C().shake(0.2); },
        ai: { range: [0, 4], use: ['air'] } },
      s1: { name: 'Sfera ' + EW.ELEMENTS[el].name, type: 'special', anim: 'cast_forward', frames: [13, 2, 22], cost: { energy: 20 },
        onTick(f, t) { if (t === 13) { C().fx('cast', f.jointPos('handR'), f.element, 1); C().projectile(f, { pos: f.point(0, 1.3, 0.9), speed: 20, radius: 0.45, visual: { element: f.element, variant: projVariant, size: 1 }, hit: { damage: 70, strength: 'medium', knock: [5, 1], element: f.element } }); } },
        ai: { range: [3, 12], use: ['projectile', 'zone'] } },
      s2: { name: 'Eruzione ' + EW.ELEMENTS[el].name, type: 'special', anim: 'cast_up', frames: [12, 8, 24], cost: { energy: 25 }, invuln: [0, 6],
        onTick(f, t) { if (t === 12) { C().fx('pillar', f.point(0, 0, 1.6), { element: f.element, radius: 1.6, height: 7, dur: 0.6 }); C().sfx('element', f.element, 'explosion', { pos: f.pos }); C().shake(0.25); } },
        hits: [{ offset: [0, 1.2, 1.6], radius: 1.4, damage: 80, strength: 'heavy', knock: [2, 12], launch: true, element: el }],
        ai: { range: [0, 2.8], use: ['antiair', 'launcher', 'reversal'] } },
      def: { name: 'Esplosione ' + EW.ELEMENTS[el].name, type: 'defensive', anim: 'cast_spread', frames: [7, 4, 22], cost: { energy: 25 }, invuln: [0, 11],
        onTick(f, t) { if (t === 7) { C().fx('explosion', f.point(0, 1, 0), { element: f.element, radius: 2.6, strength: 1 }); C().fx('shockwave', f.pos, { element: f.element, radius: 4, dur: 0.4 }); C().sfx('element', f.element, 'explosion', { pos: f.pos }); C().shake(0.25); } },
        hits: [H.around(45, 2.4, { knock: [9, 3], strength: 'heavy', launch: true, juggle: 2 })],
        ai: { range: [0, 2.4], use: ['reversal', 'escape'] } },
      grab: generic.grab,
      counter: generic.counter,
      ult: { name: def.ultimate.name, type: 'ultimate', range: 14, damage: 330, sequence: null },
    };
    return { moves, weapon: W, moveList: moveListFrom(moves), generic: true };
  }

  /** Build a UI move list from a moves table */
  const INPUTS = { l1: 'J', l2: 'J J', l3: 'J J J', l4: 'J J J J', h: 'K', hf: 'Corsa + K', launcher: 'J, J, K', dashAttack: 'Scatto + J', al1: 'In aria: J', al2: 'In aria: J J', al3: 'In aria: J J J', ah: 'In aria: K', s1: 'L', s2: 'I', as1: 'In aria: L', as2: 'In aria: I', def: 'O', grab: 'U (o E + J)', counter: 'Dopo parata perfetta: J/K', ult: 'F (barra piena)' };
  const DESC = { l1: 'Attacco leggero rapido', h: 'Colpo pesante che spinge via', launcher: 'Lancia in aria: salta per continuare la combo', grab: 'Ignora la parata; spezzabile premendo Presa', counter: 'Colpo garantito dopo una parata perfetta', ult: 'Attacco cinematografico' };
  function moveListFrom(moves) {
    const out = [];
    for (const k of ['l1', 'l2', 'l3', 'l4', 'h', 'hf', 'launcher', 'dashAttack', 'al1', 'ah', 's1', 's2', 'as1', 'as2', 'def', 'grab', 'counter', 'ult']) {
      const m = moves[k]; if (!m) continue;
      out.push({ key: k, name: m.name || k, input: INPUTS[k] || k, desc: m.desc || DESC[k] || '' });
    }
    return out;
  }

  // ---------------------------------------------------------------- generic ultimate (fallback cinematic)
  function genericUltimate(seq) {
    const u = seq.user, t = seq.target, el = u.element;
    const CB = C();
    seq.anim(0, u, 'ult_pose', { loop: true, fade: 0.1 });
    seq.shot(0, 1.2, { pos: [s => s.p(u, -1.2, 1.4, 3.2), s => s.p(u, 1.4, 1.8, 3.6)], look: s => s.p(u, 0, 1.4, 0), fov: [38, 44] });
    seq.at(0.1, s => { s.track(CB.fx('aura', u.rig.root, el, { intensity: 2 })); CB.sfx('ultimate', u.id, 'charge', { pos: u.pos }); });
    seq.shot(1.2, 2.6, { pos: [s => s.p(t, 6, 3, 6), s => s.p(t, 4, 6, 7)], look: s => s.p(t, 0, 1.5, 0), fov: [50, 56] });
    seq.at(1.25, s => { CB.fx('decal', t.pos, { type: 'glyph', radius: 3.5, dur: 3, element: el }); CB.sfx('ultimate', u.id, 'release', { pos: t.pos }); });
    seq.at(1.6, s => { CB.fx('pillar', t.pos, { element: el, radius: 2.2, height: 18, dur: 1.2 }); CB.post('flash', EW.ELEMENTS[el].glow, 0.5, 0.2); CB.shake(0.6); });
    seq.move(1.6, 2.4, t, s => s.v(t.pos.x, t.pos.y + 3.5, t.pos.z), 'outCubic');
    seq.hit(1.7, { damage: 110 }); seq.hit(2.0, { damage: 100 });
    seq.at(2.45, s => { CB.fx('explosion', t.point(0, 1, 0), { element: el, radius: 5, strength: 2 }); CB.post('shockwave', t.point(0, 1, 0), { strength: 0.8, dur: 0.8 }); CB.sfx('ultimate', u.id, 'impact', { pos: t.pos }); CB.shake(1); });
    seq.hit(2.45, { damage: 120 });
    seq.shot(2.6, 3.4, { pos: [s => s.p(u, 3, 2.5, -4), s => s.p(u, 4, 3.5, -6)], look: s => s.mid(1), fov: [52, 58] });
    seq.end(3.4);
  }

  EW.moves = { H, generic, defaultKit, moveListFrom, genericUltimate, INPUTS };
})();
