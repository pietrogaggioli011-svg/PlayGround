/* ELEMENTAL WARS — roster (EW.roster)
   Owner: core. Identity, stats and concept of the 12 elemental fighters.
   Movesets are registered by js/game/chars/<id>.js via EW.roster.registerMoves(id, kit).
   Visual models are built by js/game/rig.js from EW.looks[id] (owned by the rig module). */
(function () {
  'use strict';
  const EW = window.EW = window.EW || {};

  // stats: hp (base 1000), walk (m/s), power (damage mult), defense (damage taken mult, lower = tankier),
  //        weight (knockback/launch resistance 0.8..1.3), airJumps, ratings 1..5 for the UI.
  const LIST = [
    {
      id: 'ignis', name: 'IGNIS', title: 'Guerriero del Fuoco', element: 'fire', color: 0xff5a1f, color2: 0xffc23a,
      archetype: 'Assalto', weapon: 'Doppie spade infuocate', voice: 'male_fierce',
      bio: 'Spadaccino impetuoso nato tra le forge del vulcano. Ogni colpo accende braci che bruciano l\'avversario: più resta sotto pressione, più il fuoco divampa.',
      playstyle: 'Pressione ravvicinata con spade e pugni esplosivi; le combo applicano Ustione.',
      stats: { hp: 1000, walk: 3.9, run: 7.6, power: 1.05, defense: 1.0, weight: 1.0, airJumps: 1 },
      ratings: { power: 4, speed: 4, defense: 3, range: 3, difficulty: 2 },
      ultimate: { name: 'DRAGON APOCALYPSE', desc: 'Evoca un gigantesco drago di fuoco che attraversa l\'arena e incenerisce il nemico.' },
      ai: { style: 'rushdown', range: [1.2, 3.5], aggression: 0.8 },
    },
    {
      id: 'frost', name: 'FROST', title: 'Guerriera del Ghiaccio', element: 'ice', color: 0x7fd6ff, color2: 0xe6fbff,
      archetype: 'Controllo', weapon: 'Lame congelanti', voice: 'female_cold',
      bio: 'Duellante elegante dei ghiacciai eterni. Combatte a distanza con proiettili di ghiaccio e congela chi osa avvicinarsi troppo.',
      playstyle: 'Zoning con schegge di ghiaccio, barriere glaciali; i colpi accumulano Gelo fino al congelamento.',
      stats: { hp: 950, walk: 3.8, run: 7.2, power: 0.95, defense: 1.0, weight: 0.95, airJumps: 1 },
      ratings: { power: 3, speed: 3, defense: 3, range: 5, difficulty: 3 },
      ultimate: { name: 'ETERNAL WINTER', desc: 'Congela l\'intera arena e scatena una tempesta di ghiaccio.' },
      ai: { style: 'zoner', range: [4, 9], aggression: 0.45 },
    },
    {
      id: 'thunder', name: 'THUNDER', title: 'Maestro del Fulmine', element: 'thunder', color: 0xffe23a, color2: 0x9fd0ff,
      archetype: 'Velocità', weapon: 'Guanti tonanti', voice: 'male_sharp',
      bio: 'Il guerriero più rapido della valle. Si teletrasporta in un lampo e scarica raffiche di colpi prima che l\'avversario possa reagire.',
      playstyle: 'Attacchi rapidissimi, teletrasporto elettrico e catene di fulmini che rimbalzano.',
      stats: { hp: 920, walk: 4.3, run: 8.6, power: 0.92, defense: 1.05, weight: 0.9, airJumps: 1 },
      ratings: { power: 3, speed: 5, defense: 2, range: 3, difficulty: 4 },
      ultimate: { name: 'GOD OF THUNDER', desc: 'Un fulmine titanico si abbatte sul nemico in una sequenza cinematografica.' },
      ai: { style: 'rushdown', range: [1.0, 4], aggression: 0.85 },
    },
    {
      id: 'terra', name: 'TERRA', title: 'Guardiano della Terra', element: 'earth', color: 0xa8773f, color2: 0x6b8f3a,
      archetype: 'Lottatore', weapon: 'Pugni di roccia', voice: 'male_deep',
      bio: 'Colosso silenzioso che protegge le montagne. Lento ma inarrestabile: i suoi pugni di roccia spaccano la terra e nessuna guardia regge le sue prese.',
      playstyle: 'Super armatura, terremoti, scudi di pietra e prese devastanti.',
      stats: { hp: 1150, walk: 3.2, run: 6.3, power: 1.15, defense: 0.88, weight: 1.3, airJumps: 0 },
      ratings: { power: 5, speed: 1, defense: 5, range: 2, difficulty: 2 },
      ultimate: { name: "TITAN'S WRATH", desc: 'Evoca un enorme titano di pietra che schiaccia il nemico.' },
      ai: { style: 'grappler', range: [1.0, 2.6], aggression: 0.6 },
    },
    {
      id: 'aqua', name: 'AQUA', title: 'Regina degli Abissi', element: 'water', color: 0x2fa8ff, color2: 0x8ff0ff,
      archetype: 'Fluido', weapon: 'Tridente e lame d\'acqua', voice: 'female_regal',
      bio: 'Sovrana delle profondità marine. Il suo stile fluido trasforma ogni attacco subito in un contrattacco, e le sue onde travolgono tutto.',
      playstyle: 'Lunga portata, contrattacchi a specchio, tornadi che attirano; i colpi bagnano il nemico.',
      stats: { hp: 1000, walk: 3.8, run: 7.4, power: 1.0, defense: 1.0, weight: 1.0, airJumps: 1 },
      ratings: { power: 3, speed: 3, defense: 4, range: 4, difficulty: 3 },
      ultimate: { name: "OCEAN'S FURY", desc: 'Un maremoto colossale travolge e schiaccia l\'avversario.' },
      ai: { style: 'counter', range: [2, 5], aggression: 0.5 },
    },
    {
      id: 'aeris', name: 'AERIS', title: 'Signora del Vento', element: 'wind', color: 0x9ff5d0, color2: 0xffffff,
      archetype: 'Aerea', weapon: 'Ventagli da guerra', voice: 'female_light',
      bio: 'Danzatrice delle vette che non tocca quasi mai terra. Domina il cielo con salti multipli e raffiche taglienti.',
      playstyle: 'Tripli salti, scatti aerei, combo in volo e vortici che sollevano.',
      stats: { hp: 900, walk: 4.1, run: 8.0, power: 0.92, defense: 1.05, weight: 0.82, airJumps: 2 },
      ratings: { power: 2, speed: 5, defense: 2, range: 4, difficulty: 4 },
      ultimate: { name: "HEAVEN'S STORM", desc: 'Un tornado celeste solleva il nemico e lo trafigge di lame di vento.' },
      ai: { style: 'aerial', range: [2, 6], aggression: 0.65 },
    },
    {
      id: 'umbra', name: 'UMBRA', title: 'Guerriero delle Ombre', element: 'shadow', color: 0x6a2cff, color2: 0x1a0b2e,
      archetype: 'Ingannatore', weapon: 'Lame d\'ombra', voice: 'male_whisper',
      bio: 'Assassino senza volto. Appare alle spalle dei nemici, confonde con cloni oscuri e colpisce dove la luce non arriva.',
      playstyle: 'Teletrasporti, cloni oscuri, sostituzione difensiva e mix-up continui.',
      stats: { hp: 930, walk: 4.0, run: 8.2, power: 1.0, defense: 1.05, weight: 0.92, airJumps: 1 },
      ratings: { power: 3, speed: 4, defense: 2, range: 3, difficulty: 5 },
      ultimate: { name: 'DARKNESS ETERNAL', desc: 'Il mondo sprofonda nel buio: decine di ombre colpiscono da ogni direzione.' },
      ai: { style: 'trickster', range: [1.5, 5], aggression: 0.7 },
    },
    {
      id: 'lumen', name: 'LUMEN', title: 'Guerriera della Luce', element: 'light', color: 0xffe9a8, color2: 0xffffff,
      archetype: 'Paladina', weapon: 'Lancia e scudo di luce', voice: 'female_noble',
      bio: 'Paladina della luce sacra. La sua lancia colpisce a grande distanza e il suo scudo energetico respinge ogni minaccia.',
      playstyle: 'Portata superiore, lance di luce, scudi riflettenti ed esplosioni accecanti.',
      stats: { hp: 1050, walk: 3.6, run: 7.0, power: 1.0, defense: 0.95, weight: 1.05, airJumps: 1 },
      ratings: { power: 3, speed: 3, defense: 5, range: 5, difficulty: 2 },
      ultimate: { name: 'DIVINE JUDGMENT', desc: 'Un pilastro di luce divina scende dal cielo seguito da una pioggia di lance sacre.' },
      ai: { style: 'balanced', range: [2.2, 6], aggression: 0.55 },
    },
    {
      id: 'magnus', name: 'MAGNUS', title: 'Maestro del Magma', element: 'magma', color: 0xff3d0a, color2: 0x2a1410,
      archetype: 'Colosso', weapon: 'Martello di magma', voice: 'male_giant',
      bio: 'Fabbro titanico dal cuore di lava. La sua armatura vulcanica assorbe i colpi e il suo martello lascia colate incandescenti.',
      playstyle: 'Lentissimo ma devastante: armatura vulcanica, martellate a terra e pozze di lava.',
      stats: { hp: 1200, walk: 3.0, run: 5.9, power: 1.22, defense: 0.85, weight: 1.35, airJumps: 0 },
      ratings: { power: 5, speed: 1, defense: 5, range: 3, difficulty: 3 },
      ultimate: { name: 'WORLD ERUPTION', desc: 'La terra si squarcia: geyser di lava e una pioggia di meteore incandescenti.' },
      ai: { style: 'heavy', range: [1.5, 3.2], aggression: 0.55 },
    },
    {
      id: 'venom', name: 'VENOM', title: 'Alchimista Tossico', element: 'venom', color: 0x7cff3a, color2: 0x4a1f6e,
      archetype: 'Trappole', weapon: 'Artigli e fiale', voice: 'male_raspy',
      bio: 'Alchimista esiliato che distilla veleni dagli elementi. Avvelena lentamente, riempie l\'arena di nebbie e aspetta.',
      playstyle: 'Danni nel tempo, nebbie velenose, fiale esplosive a parabola e artigli rapidi.',
      stats: { hp: 960, walk: 3.9, run: 7.5, power: 0.95, defense: 1.0, weight: 0.95, airJumps: 1 },
      ratings: { power: 3, speed: 4, defense: 3, range: 4, difficulty: 4 },
      ultimate: { name: 'PLAGUE STORM', desc: 'Una tempesta di miasmi tossici avvolge il nemico e lo consuma.' },
      ai: { style: 'trapper', range: [3, 7], aggression: 0.5 },
    },
    {
      id: 'chronos', name: 'CHRONOS', title: 'Signore del Tempo', element: 'time', color: 0xe8c46a, color2: 0x6ad0e8,
      archetype: 'Tattico', weapon: 'Bastone della clessidra', voice: 'male_elder',
      bio: 'Antico custode delle ore. Rallenta il tempo dei nemici, si sposta tra gli istanti e richiama echi di sé stesso.',
      playstyle: 'Campi di rallentamento, scatti temporali, eco che ripete gli attacchi, riavvolgimento difensivo.',
      stats: { hp: 980, walk: 3.7, run: 7.2, power: 1.0, defense: 1.0, weight: 1.0, airJumps: 1 },
      ratings: { power: 3, speed: 3, defense: 3, range: 4, difficulty: 5 },
      ultimate: { name: 'TIME COLLAPSE', desc: 'Il tempo si ferma: Chronos colpisce mille volte, poi tutto riprende in un istante.' },
      ai: { style: 'tactician', range: [2, 6], aggression: 0.5 },
    },
    {
      id: 'dracon', name: 'DRACON', title: 'Guerriero Draconico', element: 'dragon', color: 0xd03a3a, color2: 0xf2c14e,
      archetype: 'Bestia', weapon: 'Artigli, ali e coda', voice: 'male_beast',
      bio: 'Ultimo erede del sangue dei draghi. Artigli, ali e coda lo rendono feroce a terra e in volo; il suo soffio contiene tutti gli elementi.',
      playstyle: 'Artigli rapidi, volo con le ali, picchiate e soffio elementale ad area.',
      stats: { hp: 1080, walk: 3.9, run: 7.8, power: 1.08, defense: 0.95, weight: 1.15, airJumps: 2 },
      ratings: { power: 4, speed: 4, defense: 4, range: 3, difficulty: 3 },
      ultimate: { name: 'ASCENSION OF THE DRAGON', desc: 'Dracon ascende in forma draconica e si abbatte con un soffio di tutti gli elementi.' },
      ai: { style: 'balanced', range: [1.3, 5], aggression: 0.7 },
    },
  ];

  const byId = {};
  for (const c of LIST) { c.kit = null; c.moveList = []; byId[c.id] = c; }

  EW.roster = {
    list: LIST,
    ids: LIST.map(c => c.id),
    get(id) { return byId[id] || null; },
    /** Called by js/game/chars/<id>.js. kit = { moves: {...}, moveList: [...], ...hooks } (see docs/MOVES_GUIDE.md) */
    registerMoves(id, kit) {
      const c = byId[id];
      if (!c) { console.warn('[roster] unknown character', id); return; }
      c.kit = kit;
      c.moveList = kit.moveList || [];
      EW.events.emit('roster:moves', { id });
    },
    hex(c) { return '#' + c.toString(16).padStart(6, '0'); },
  };
})();
