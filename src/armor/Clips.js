// Clip cinematografiche a keyframe, ispirate allo storyboard delle pose chiave generato con Higgsfield
// (docs/storyboard-pose-chiave.jpg). Ogni keyframe: t (s), pose (nome o oggetto, solo i giunti coinvolti),
// ease del segmento che arriva a quel keyframe, rootY/rootPitch opzionali. "snap" accelera le molle
// durante la clip per azioni secche; "channel" fa sì che clip dello stesso tipo si sostituiscano.

export const EASE = {
  linear: (u) => u,
  inSine: (u) => 1 - Math.cos((u * Math.PI) / 2),
  outSine: (u) => Math.sin((u * Math.PI) / 2),
  inOutSine: (u) => -(Math.cos(Math.PI * u) - 1) / 2,
  inCubic: (u) => u * u * u,
  outCubic: (u) => 1 - Math.pow(1 - u, 3),
  inOutCubic: (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2),
  outBack: (u) => { const c1 = 1.70158, c3 = c1 + 1, m = u - 1; return 1 + c3 * m * m * m + c1 * m * m; },
  outExpo: (u) => (u >= 1 ? 1 : 1 - Math.pow(2, -10 * u)),
};

const sym = (o) => {
  const out = {};
  for (const [k, v] of Object.entries(o)) {
    if (k.endsWith('*')) { const b = k.slice(0, -1); out[b + 'L'] = v; out[b + 'R'] = [v[0], -v[1], -v[2]]; }
    else out[k] = v;
  }
  return out;
};

// Pannello 1 – anticipazione: accovacciata ampia, ginocchia fuori, braccia aperte e basse, sguardo in alto.
const CROUCH = sym({
  pelvis: [0.1, 0, 0], spine: [0.32, 0, 0], chest: [0.12, 0, 0], neck: [-0.55, 0, 0],
  'hip*': [-1.15, 0, 0.32], 'knee*': [1.85, 0, 0], 'ankle*': [-0.62, 0, -0.2],
  'shoulder*': [0.25, 0, 0.75], 'elbow*': [-0.35, 0, 0], 'wrist*': [1.35, 0, 0],
});
// Pannello 2 – slancio: corpo disteso, braccia leggermente aperte con palmi verso terra, punte in giù.
const LAUNCH = sym({
  pelvis: [0, 0, 0], spine: [-0.06, 0, 0], chest: [-0.05, 0, 0], neck: [-0.3, 0, 0],
  'hip*': [0.06, 0, 0.03], 'knee*': [0.06, 0, 0], 'ankle*': [0.7, 0, 0],
  'shoulder*': [0.12, 0, 0.42], 'elbow*': [-0.05, 0, 0], 'wrist*': [1.5, 0, 0],
});
// Avvicinamento al suolo: gambe avanti piegate, braccia aperte per bilanciarsi.
const LAND_PREP = sym({
  spine: [-0.12, 0, 0], neck: [0.25, 0, 0],
  'hip*': [-0.55, 0, 0.12], 'knee*': [0.95, 0, 0], 'ankle*': [0.05, 0, 0],
  'shoulder*': [-0.25, 0, 0.75], 'elbow*': [-0.45, 0, 0], 'wrist*': [1.2, 0, 0],
});
// Pannello 6 – atterraggio in tre punti.
const LAND_IMPACT = {
  pelvis: [0.15, 0, 0], spine: [0.5, 0, 0], chest: [0.18, 0, 0], neck: [0.15, 0, 0],
  hipL: [-1.55, 0, 0.22], kneeL: [2.1, 0, 0], ankleL: [-0.55, 0, 0],
  hipR: [-0.2, 0, -0.18], kneeR: [2.3, 0, 0], ankleR: [0.75, 0, 0],
  shoulderR: [-0.45, 0, -0.3], elbowR: [-0.05, 0, 0], wristR: [-0.35, 0, 0],
  shoulderL: [0.7, 0, 0.75], elbowL: [-0.55, 0, 0], wristL: [0.4, 0, 0],
};
const LAND_LOOKUP = { ...LAND_IMPACT, neck: [-0.35, 0, 0], spine: [0.38, 0, 0] };
const STAND = sym({
  spine: [0, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0], pelvis: [0, 0, 0],
  'hip*': [0, 0, 0.05], 'knee*': [0.04, 0, 0], 'ankle*': [-0.04, 0, -0.05],
  'shoulder*': [0.08, 0, 0.16], 'elbow*': [-0.25, 0, 0], 'wrist*': [0.05, 0, 0.05],
});
// Pannello 3 – avvio del boost: braccia scattano indietro lungo il corpo, gambe unite.
const TUCK = sym({
  spine: [0.1, 0, 0], neck: [-1.05, 0, 0],
  'shoulder*': [0.85, 0, 0.04], 'elbow*': [-0.02, 0, 0], 'wrist*': [1.5, 0, 0],
  'hip*': [0.05, 0, 0.0], 'knee*': [0.02, 0, 0], 'ankle*': [1.05, 0, 0],
});
// Pannello 5 – carica dell'uniraggio: petto in fuori, braccia spazzate indietro, pugni chiusi.
const BEAM_CHARGE = sym({
  spine: [-0.25, 0, 0], chest: [-0.2, 0, 0], neck: [0.12, 0, 0],
  'shoulder*': [0.95, 0, 0.55], 'elbow*': [-0.75, 0, 0], 'wrist*': [0.35, 0, 0],
  'hip*': [-0.3, 0, 0.14], 'knee*': [0.55, 0, 0], 'ankle*': [0.25, 0, 0],
});
const MISSILE_BRACE = sym({
  spine: [0.08, 0, 0], neck: [-0.12, 0, 0],
  'shoulder*': [0.25, 0, 0.62], 'elbow*': [-0.65, 0, 0], 'wrist*': [1.0, 0, 0],
});
// Gesti d'attesa a terra.
const LOOK_HAND = { shoulderR: [-0.65, 0.2, -0.25], elbowR: [-1.95, 0, 0], wristR: [0.2, 0.6, 0], neck: [0.5, -0.35, 0], chest: [0.05, -0.12, 0] };
const LOOK_LEFT = { neck: [-0.05, 0.75, 0], chest: [0, 0.18, 0] };
const LOOK_RIGHT = { neck: [0.05, -0.7, 0], chest: [0, -0.15, 0] };
// Menu: risveglio dell'armatura (testa che si solleva, spalle indietro, pugni).
const AWAKE = sym({ neck: [-0.12, 0, 0], spine: [-0.05, 0, 0], 'shoulder*': [0.15, 0, 0.22], 'elbow*': [-0.5, 0, 0], 'wrist*': [-0.3, 0, 0] });

export const CLIPS = {
  // Decollo: anticipazione (tenuta finché non si stacca), poi slancio con overshoot.
  crouch: { channel: 'body', dur: 0.3, snap: 1.4, fadeIn: 0.05, keys: [{ t: 0, pose: {} }, { t: 0.3, pose: CROUCH, ease: 'outCubic', rootY: -0.42 }] },
  launch: {
    channel: 'body', dur: 0.75, snap: 2.0, fadeIn: 0.02, fadeOut: 0.35,
    keys: [{ t: 0, pose: CROUCH, rootY: -0.42 }, { t: 0.12, pose: LAUNCH, ease: 'outBack', rootY: 0.08 }, { t: 0.75, pose: LAUNCH, ease: 'linear' }],
  },
  landPrep: { channel: 'body', dur: 0.35, snap: 1.2, keys: [{ t: 0, pose: {} }, { t: 0.35, pose: LAND_PREP, ease: 'outCubic' }] },
  // Atterraggio eroico: impatto, pausa, sguardo in alto, poi ci si rialza con calma.
  land: {
    channel: 'body', dur: 1.55, snap: 2.2, fadeIn: 0.02, fadeOut: 0.3,
    keys: [
      { t: 0, pose: LAND_PREP, rootY: 0 },
      { t: 0.1, pose: LAND_IMPACT, ease: 'outExpo', rootY: -0.62 },
      { t: 0.55, pose: LAND_IMPACT, ease: 'linear', rootY: -0.6 },
      { t: 0.8, pose: LAND_LOOKUP, ease: 'outCubic', rootY: -0.58 },
      { t: 1.55, pose: STAND, ease: 'inOutCubic', rootY: 0 },
    ],
  },
  softLand: { channel: 'body', dur: 0.55, snap: 1.6, keys: [{ t: 0, pose: {} }, { t: 0.12, pose: sym({ 'hip*': [-0.45, 0, 0.06], 'knee*': [0.85, 0, 0], 'ankle*': [-0.35, 0, 0], spine: [0.2, 0, 0] }), ease: 'outCubic', rootY: -0.2 }, { t: 0.55, pose: STAND, ease: 'inOutSine', rootY: 0 }] },
  boostKick: { channel: 'upper', dur: 0.55, snap: 2.2, fadeOut: 0.3, keys: [{ t: 0, pose: {} }, { t: 0.1, pose: TUCK, ease: 'outBack' }, { t: 0.55, pose: TUCK, ease: 'linear' }] },
  beamCharge: { channel: 'body', dur: 0.45, snap: 1.8, keys: [{ t: 0, pose: {} }, { t: 0.45, pose: BEAM_CHARGE, ease: 'outBack', rootPitch: -0.12 }] },
  missileBrace: { channel: 'upper', dur: 0.6, snap: 1.6, keys: [{ t: 0, pose: {} }, { t: 0.15, pose: MISSILE_BRACE, ease: 'outBack' }, { t: 0.6, pose: MISSILE_BRACE, ease: 'linear' }] },
  lookHand: { channel: 'idle', dur: 3.2, fadeIn: 0.5, fadeOut: 0.6, keys: [{ t: 0, pose: {} }, { t: 0.7, pose: LOOK_HAND, ease: 'inOutCubic' }, { t: 1.6, pose: { ...LOOK_HAND, wristR: [0.2, -0.5, 0] }, ease: 'inOutSine' }, { t: 2.4, pose: LOOK_HAND, ease: 'inOutSine' }, { t: 3.2, pose: {}, ease: 'inOutCubic' }] },
  lookAround: { channel: 'idle', dur: 3.6, fadeIn: 0.4, fadeOut: 0.5, keys: [{ t: 0, pose: {} }, { t: 0.8, pose: LOOK_LEFT, ease: 'inOutCubic' }, { t: 1.7, pose: LOOK_LEFT, ease: 'linear' }, { t: 2.5, pose: LOOK_RIGHT, ease: 'inOutCubic' }, { t: 3.6, pose: {}, ease: 'inOutCubic' }] },
  awake: { channel: 'body', dur: 1.2, snap: 1.3, keys: [{ t: 0, pose: {} }, { t: 0.5, pose: AWAKE, ease: 'outBack' }, { t: 1.2, pose: AWAKE, ease: 'linear' }] },
};
