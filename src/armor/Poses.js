// Pose dell'armatura come rotazioni Euler (x, y, z) per giunto. Convenzioni: fronte = +Z, lato sinistro = +X.
// Spalla: x negativo = braccio in avanti; z positivo = braccio sinistro in fuori.
// Anca: x negativo = coscia in avanti. Ginocchio: x positivo = flessione. Caviglia: x positivo = punta in giù.
const sym = (o) => {
  const out = {};
  for (const [k, v] of Object.entries(o)) {
    if (k.endsWith('*')) {
      const b = k.slice(0, -1);
      out[b + 'L'] = v;
      out[b + 'R'] = [v[0], -v[1], -v[2]];
    } else out[k] = v;
  }
  return out;
};

export const POSES = {
  idle: sym({
    'shoulder*': [0.06, 0, 0.13], 'elbow*': [-0.22, 0, 0], 'wrist*': [0.05, 0, 0.05],
    'hip*': [0.0, 0, 0.045], 'knee*': [0.04, 0, 0], 'ankle*': [-0.04, 0, -0.045],
  }),
  standby: sym({
    'shoulder*': [0.02, 0.05, 0.2], 'elbow*': [-0.12, 0, 0], 'wrist*': [0.1, 0, 0.1],
    'hip*': [0, 0, 0.06], 'knee*': [0.03, 0, 0], 'ankle*': [-0.03, 0, -0.06],
    neck: [0.18, 0, 0], spine: [0.02, 0, 0],
  }),
  hover: sym({
    'shoulder*': [0.12, 0, 0.42], 'elbow*': [-0.3, 0, 0], 'wrist*': [1.35, 0, 0],
    'hip*': [-0.1, 0, 0.05], 'knee*': [0.3, 0, 0], 'ankle*': [0.45, 0, 0],
    spine: [0.04, 0, 0],
  }),
  fly: sym({
    'shoulder*': [0.38, 0, 0.17], 'elbow*': [-0.12, 0, 0], 'wrist*': [1.4, 0, 0],
    'hip*': [0.06, 0, 0.03], 'knee*': [0.14, 0, 0], 'ankle*': [0.75, 0, 0],
    neck: [-0.85, 0, 0], spine: [0.04, 0, 0],
  }),
  boost: sym({
    'shoulder*': [0.5, 0, 0.07], 'elbow*': [-0.05, 0, 0], 'wrist*': [1.45, 0, 0],
    'hip*': [0.03, 0, 0.02], 'knee*': [0.04, 0, 0], 'ankle*': [0.9, 0, 0],
    neck: [-1.0, 0, 0], spine: [0.02, 0, 0],
  }),
  brake: sym({
    'shoulder*': [-0.8, 0, 0.35], 'elbow*': [-0.2, 0, 0], 'wrist*': [1.5, 0, 0],
    'hip*': [-0.65, 0, 0.08], 'knee*': [0.75, 0, 0], 'ankle*': [0.2, 0, 0],
    spine: [-0.18, 0, 0], neck: [0.1, 0, 0],
  }),
  land: {
    spine: [0.38, 0, 0], chest: [0.15, 0, 0], neck: [-0.25, 0, 0],
    hipL: [-1.45, 0, 0.15], kneeL: [2.05, 0, 0], ankleL: [-0.55, 0, 0],
    hipR: [-0.25, 0, -0.12], kneeR: [2.25, 0, 0], ankleR: [0.7, 0, 0],
    shoulderR: [-0.35, 0, -0.32], elbowR: [-0.05, 0, 0], wristR: [-0.3, 0, 0],
    shoulderL: [0.55, 0, 0.55], elbowL: [-0.7, 0, 0], wristL: [0.4, 0, 0],
  },
  tumble: sym({
    'shoulder*': [-1.4, 0, 1.1], 'elbow*': [-0.8, 0, 0], 'wrist*': [0.6, 0, 0],
    'hip*': [-0.6, 0, 0.25], 'knee*': [1.0, 0, 0], 'ankle*': [0.4, 0, 0],
    neck: [-0.4, 0, 0],
  }),
  unibeam: sym({
    'shoulder*': [0.55, 0, 0.55], 'elbow*': [-0.5, 0, 0], 'wrist*': [1.2, 0, 0],
    'hip*': [-0.25, 0, 0.1], 'knee*': [0.45, 0, 0], 'ankle*': [0.3, 0, 0],
    spine: [-0.18, 0, 0], chest: [-0.12, 0, 0], neck: [0.15, 0, 0],
  }),
  heroic: {
    'shoulderL': [0.15, 0, 0.32], 'elbowL': [-0.4, 0, 0], 'wristL': [1.3, 0, 0],
    'shoulderR': [-1.45, 0.1, -0.12], 'elbowR': [-0.08, 0, 0], 'wristR': [1.45, 0, 0],
    'hipL': [-0.05, 0, 0.12], 'hipR': [0.05, 0, -0.12], 'kneeL': [0.08, 0, 0], 'kneeR': [0.05, 0, 0],
    'ankleL': [-0.05, 0, -0.1], 'ankleR': [-0.05, 0, 0.1], neck: [0.02, -0.25, 0], spine: [0, -0.15, 0],
  },
};
