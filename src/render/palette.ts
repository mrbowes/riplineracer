// Color palettes. Every generated texture, track material, environment theme,
// rider color and HUD accent reads from the active palette, so the whole look
// can be switched in one place. Chosen at boot from Settings (needs a reload).

export interface Palette {
  id: 'coastal' | 'neon';
  label: string;
  // --- road track ---
  road: { base: string; panel: string; speck: [string, string]; edge: string; lane: string; emissive: number };
  wall: { base: string; top: string; slats: string; emissive: number; opacity: number };
  skirt: number;
  pillar: { base: string; shade: string; band: string; dot: string; ring: number };
  support: number;
  supportGlow: number;
  hazard: number;
  chevron: number;
  archPost: number;
  banner: { fg: string; bg: string };
  checker: [string, string];
  // --- tunnel ---
  tunnel: { glass: string; seams: string; guide: string; rails: string; ribs: [number, number]; gate: number; gateGlow: number; support: number; supportGlow: number };
  // --- sprites ---
  sign: { bg: string; border: string; text: string; post: string };
  pylon: { post: string; lamp: string; core: string };
  palm: { trunk: string; fronds: string };
  ship: { hull: string; top: string; window: string; engine: string };
  blimp: { body: string; panel: string; text: string };
  cloud: [string, string, string, string];
  fish: [string, string, string];
  kelp: { stem: string; leaf: string; tip: string };
  loot: { speed: string; health: string };
  labelBg: string;
  adColors: string[];
  // --- riders ---
  player: number;
  bots: number[];
  particles: { line: number; hit: number; boom: number };
  // --- rendering ---
  exposure: number;
}

export const PALETTES: Record<Palette['id'], Palette> = {
  coastal: {
    id: 'coastal',
    label: 'COASTAL PASTEL',
    road: { base: '#ecd8cb', panel: '#e3cbbd', speck: ['#f4e4d8', '#dcc2b2'], edge: '#ffffff', lane: '#f29a88', emissive: 0.35 },
    wall: { base: '#f4efe6', top: '#8fd0c4', slats: '#e6d9c8', emissive: 0.15, opacity: 0.95 },
    skirt: 0xb7a58f,
    pillar: { base: '#f6efe3', shade: '#e4d8c6', band: '#ef8f80', dot: '#8fbfdc', ring: 0xf2a08f },
    support: 0xe9dfd0,
    supportGlow: 0x8fd0c4,
    hazard: 0xe8766d,
    chevron: 0xf6d77f,
    archPost: 0xf4efe6,
    banner: { fg: '#5f8fae', bg: '#fbf3e6' },
    checker: ['#ffffff', '#5f7f8f'],
    tunnel: {
      glass: 'rgba(200,240,240,0.10)', seams: 'rgba(255,255,255,0.35)', guide: 'rgba(242,160,143,0.95)', rails: 'rgba(246,215,127,0.9)',
      ribs: [0xf2a08f, 0xfbf3e6], gate: 0xf4efe6, gateGlow: 0xf6d77f, support: 0xd9cbb8, supportGlow: 0x8fd0c4,
    },
    sign: { bg: '#fbf3e6', border: '#f2a08f', text: '#5f8fae', post: '#d9cbb8' },
    pylon: { post: '#e9dfd0', lamp: '#f2a08f', core: '#fff6e0' },
    palm: { trunk: '#c9a27e', fronds: '#9ccc9c' },
    ship: { hull: '#f4efe6', top: '#8fbfdc', window: '#5f8fae', engine: '#f2a08f' },
    blimp: { body: '#f6c9c2', panel: '#fbf3e6', text: '#5f8fae' },
    cloud: ['#fbf6ee', '#f6dcd6', '#f9d2b8', '#dfe9ef'],
    fish: ['#f6d77f', '#f2a08f', '#8fd0c4'],
    kelp: { stem: '#8fc29a', leaf: '#a8d8a0', tip: '#d6efc8' },
    loot: { speed: '#f6c15f', health: '#8fd39a' },
    labelBg: 'rgba(251,243,230,0.85)',
    adColors: ['#5f8fae', '#e8766d', '#7fb8a8', '#d98fae'],
    player: 0xffffff,
    bots: [0xf2a08f, 0x8fbfdc, 0xf6d77f, 0x9ccc9c, 0xd9a8d8, 0xf6b48e, 0x7fb8b0, 0xe8a0b4],
    particles: { line: 0xf2a08f, hit: 0xf6d77f, boom: 0xf6b48e },
    exposure: 1.0,
  },
  neon: {
    id: 'neon',
    label: 'NEON NIGHT',
    road: { base: '#120d1e', panel: '#1b1530', speck: ['#1e1833', '#0d0a16'], edge: '#19e6ff', lane: '#ff2bd6', emissive: 0.45 },
    wall: { base: '#05121a', top: '#19e6ff', slats: '#0d5f75', emissive: 1.3, opacity: 0.85 },
    skirt: 0x0b0814,
    pillar: { base: '#1c1826', shade: '#2a2438', band: '#ffb02b', dot: '#ff2bd6', ring: 0xffb02b },
    support: 0x1a1526,
    supportGlow: 0xff2bd6,
    hazard: 0xff2040,
    chevron: 0xffcf2b,
    archPost: 0x221a33,
    banner: { fg: '#6bf3ff', bg: '#12051c' },
    checker: ['#ffffff', '#111111'],
    tunnel: {
      glass: 'rgba(60,190,210,0.07)', seams: 'rgba(120,230,255,0.22)', guide: 'rgba(43,240,255,0.95)', rails: 'rgba(255,43,214,0.85)',
      ribs: [0xff2bd6, 0x2bf0ff], gate: 0x221a33, gateGlow: 0xffcf2b, support: 0x12303a, supportGlow: 0x2bf0ff,
    },
    sign: { bg: '#12051c', border: '#ff2bd6', text: '#6bf3ff', post: '#2a2438' },
    pylon: { post: '#2a2438', lamp: '#ffb02b', core: '#fff3c4' },
    palm: { trunk: '#19e6ff', fronds: '#ff2bd6' },
    ship: { hull: '#3a3150', top: '#5a4e7a', window: '#6bf3ff', engine: '#ff6b2b' },
    blimp: { body: '#2d2440', panel: '#0a0612', text: '#ffcf6b' },
    cloud: ['#2a1a40', '#3a2050', '#24183a', '#1a1430'],
    fish: ['#ffcf6b', '#6bf3ff', '#ff6bd9'],
    kelp: { stem: '#1f8a5a', leaf: '#2fbf6a', tip: '#7dff9a' },
    loot: { speed: '#ffcf2b', health: '#55ff7a' },
    labelBg: 'rgba(10,4,20,0.6)',
    adColors: ['#6bf3ff', '#ff6bd9', '#ffcf6b', '#9dff6b'],
    player: 0xd8f8ff,
    bots: [0xff2bd6, 0x2bf0ff, 0xffb02b, 0x7dff2b, 0xb42bff, 0xff4b2b, 0x2b6bff, 0xfff02b],
    particles: { line: 0xff2bd6, hit: 0xffb02b, boom: 0xff6b2b },
    exposure: 1.1,
  },
};

/** The active palette (set once at boot). */
export let P: Palette = PALETTES.coastal;
export function setPalette(id: string) {
  P = PALETTES[id as Palette['id']] ?? PALETTES.coastal;
  document.body.classList.toggle('palette-coastal', P.id === 'coastal');
  document.body.classList.toggle('palette-neon', P.id === 'neon');
}

export const hexNum = (css: string) => parseInt(css.replace('#', ''), 16);
