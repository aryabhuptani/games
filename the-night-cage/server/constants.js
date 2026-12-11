export const DIRS = [
  { name: 'N', dr: -1, dc: 0 },
  { name: 'E', dr: 0, dc: 1 },
  { name: 'S', dr: 1, dc: 0 },
  { name: 'W', dr: 0, dc: -1 }
];

export const PRISONER_PRESETS = [
  { id: 0, name: 'Crimson', color: '#d44c44', glow: 'rgba(224, 114, 72, 0.45)', candleShape: 'taper' },
  { id: 1, name: 'Cobalt', color: '#4d8bc4', glow: 'rgba(130, 178, 224, 0.42)', candleShape: 'pillar' },
  { id: 2, name: 'Ochre', color: '#dfa93e', glow: 'rgba(238, 186, 84, 0.46)', candleShape: 'stubby' },
  { id: 3, name: 'Verdigris', color: '#4ca67a', glow: 'rgba(110, 198, 152, 0.42)', candleShape: 'twisted' },
  { id: 4, name: 'Ivory', color: '#dfd6c5', glow: 'rgba(236, 224, 196, 0.45)', candleShape: 'cathedral' }
];

// Base exits at rotation 0 (0=N, 1=E, 2=S, 3=W)
export const BASE_EXITS = {
  start: [0, 1],
  straight: [0, 2],
  t: [0, 1, 3],
  fourway: [0, 1, 2, 3],
  key: [0, 1, 2, 3],
  gate: [0, 1, 2, 3],
  wax_eater: [0, 1, 2, 3],
  keeper: [0, 1, 2, 3],
  pit_fiend: [0, 1, 2, 3],
  pathless: [0, 1, 2, 3],
  omen: [0, 1, 2, 3],
  pit: []
};

export const MONSTER_TYPES = new Set(['wax_eater', 'keeper', 'pit_fiend', 'pathless']);

// 9-cell asymmetric monolith silhouette for The Dirge (3 rows x 4 cols bounding box)
// . X X .
// X X X X
// X X X .
export const DIRGE_BASE_CELLS = [
  [0, 1], [0, 2],
  [1, 0], [1, 1], [1, 2], [1, 3],
  [2, 0], [2, 1], [2, 2]
];

export function rotateDir(dir, rot) {
  return (dir + (rot % 4) + 4) % 4;
}

export function oppositeDir(dir) {
  return (dir + 2) % 4;
}

export function getTileExits(tile) {
  if (!tile || tile.type === 'pit') return [];
  const base = BASE_EXITS[tile.type] || [];
  return base.map((d) => rotateDir(d, tile.rot || 0));
}

export function wrapCoord(val, size) {
  return ((val % size) + size) % size;
}

export function stepCoord(r, c, dir, size) {
  const { dr, dc } = DIRS[dir];
  return [wrapCoord(r + dr, size), wrapCoord(c + dc, size)];
}

export function getRotatedDirgeCells(rot) {
  // Rotate base cells 90 deg clockwise `rot` times and normalize to min row/col = 0
  let cells = DIRGE_BASE_CELLS.map(([r, c]) => [r, c]);
  const times = ((rot % 4) + 4) % 4;
  for (let i = 0; i < times; i++) {
    cells = cells.map(([r, c]) => [c, -r]);
  }
  const minR = Math.min(...cells.map(([r]) => r));
  const minC = Math.min(...cells.map(([, c]) => c));
  return cells.map(([r, c]) => [r - minR, c - minC]);
}

export const DEFAULT_CONFIG = {
  prisonerCount: 4, // 4 (6x6) or 5 (7x7)
  difficulty: 'standard', // 'forgiving' | 'standard' | 'nightmare'
  advancedKeepers: false,
  advancedPitFiends: false,
  bossPathless: false,
  bossDirge: false
};
