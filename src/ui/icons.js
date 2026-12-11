// Icone SVG originali per l'HUD (tratto chiaro, ereditano currentColor).
const svg = (body) => `<svg viewBox="0 0 32 32" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const ICONS = {
  // palmo con onda d'energia
  repulsor: svg('<circle cx="16" cy="16" r="5"/><circle cx="16" cy="16" r="1.6" fill="currentColor"/><path d="M8 8a11 11 0 0 1 16 0M8 24a11 11 0 0 0 16 0"/><path d="M4 16h3M25 16h3"/>'),
  // raggio caricato
  charge: svg('<circle cx="8" cy="16" r="4"/><path d="M12 13h16M12 19h16M12 16h18"/><path d="M5 9l2 2M5 23l2-2"/>'),
  // micro-missili
  missiles: svg('<path d="M6 26l10-10M10 28l12-12M4 20l12-12"/><path d="M16 16l4-1 1-4M22 16l4-1 1-4M16 8l4-1 1-4"/>'),
  // reattore a raggiera
  unibeam: svg('<polygon points="16,6 25,11 25,21 16,26 7,21 7,11"/><circle cx="16" cy="16" r="3.5" fill="currentColor"/><path d="M16 1v3M16 28v3"/>'),
  // scatto
  dash: svg('<path d="M6 10h10M3 16h13M6 22h10"/><path d="M18 8l8 8-8 8"/>'),
  // colpo di grazia
  finisher: svg('<path d="M16 3l3.5 8.5L28 13l-6.5 6 2 9L16 23l-7.5 5 2-9L4 13l8.5-1.5z"/>'),
  // pugno
  punch: svg('<rect x="8" y="10" width="14" height="12" rx="3"/><path d="M12 10v-2a2 2 0 0 1 4 0v2M16 10V8a2 2 0 0 1 4 0v2M22 14h2a2 2 0 0 1 0 6h-2"/><path d="M4 13h2M3 17h3M4 21h2"/>'),
  // pugno devastante con crepe
  smash: svg('<rect x="10" y="4" width="12" height="11" rx="3"/><path d="M16 15v4M6 26l5-4 3 3 2-6 2 6 3-3 5 4"/><path d="M4 28h24"/>'),
  // battito di mani: onde
  clap: svg('<path d="M10 9l6 7-6 7M22 9l-6 7 6 7"/><path d="M4 11a8 8 0 0 0 0 10M28 11a8 8 0 0 1 0 10"/>'),
  // rabbia
  rage: svg('<path d="M16 3c2 5 7 7 7 13a7 7 0 0 1-14 0c0-3 2-5 3-7 0 3 2 4 3 4-1-4 0-7 1-10z"/>'),
  // parata
  guard: svg('<path d="M16 3l11 4v8c0 7-5 11-11 14C10 26 5 22 5 15V7z"/><path d="M11 15l4 4 6-7"/>'),
  // martello
  hammer: svg('<rect x="5" y="5" width="16" height="9" rx="1.5" transform="rotate(-30 13 9.5)"/><path d="M15 14l9 14"/>'),
  // fulmine
  lightning: svg('<path d="M18 2L7 18h8l-2 12 12-17h-8z"/>'),
  // tempesta
  storm: svg('<path d="M8 13a6 6 0 0 1 11-4 5 5 0 0 1 6 5 4 4 0 0 1-3 7H9a4 4 0 0 1-1-8z"/><path d="M15 21l-3 5h4l-2 5"/>'),
  // scudo rotondo
  shield: svg('<circle cx="16" cy="16" r="12"/><circle cx="16" cy="16" r="8"/><path d="M16 11l1.5 3.5 3.5.3-2.7 2.3.9 3.6-3.2-2-3.2 2 .9-3.6-2.7-2.3 3.5-.3z" fill="currentColor"/>'),
  // carica con lo scudo
  shieldCharge: svg('<circle cx="21" cy="16" r="8"/><path d="M3 10h8M2 16h9M3 22h8"/>'),
  // schianto dello scudo
  shieldSlam: svg('<ellipse cx="16" cy="12" rx="8" ry="6"/><path d="M4 24l5-3 3 3 4-5 4 5 3-3 5 3M3 28h26"/>'),
};

export const icon = (name) => ICONS[name] || name;
