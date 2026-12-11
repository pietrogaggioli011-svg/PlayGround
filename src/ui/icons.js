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
};

export const icon = (name) => ICONS[name] || name;
