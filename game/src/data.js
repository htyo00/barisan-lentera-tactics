// Lantern Line data: hero classes, shadow types and the five campaign missions.
// Terrain glyphs in mission maps: '.' stone, '^' high ground, '#' rubble blocker,
// 'L' a movable lantern standing on stone.

export const COLS = 9;
export const ROWS = 7;

export const HERO_CLASSES = {
  warden: {
    kind: 'warden', name: 'Warden', letter: 'W', hp: 30, move: 3, range: 1, dmg: 8,
    color: '#f2b04e', dark: '#8a5a1d', role: 'Shield of the line',
    ability: 'Shove', cdMax: 2,
    abilityText: 'Push an adjacent shadow 2 tiles. +4 dmg if it slams rubble or lands in dark.',
  },
  lancer: {
    kind: 'lancer', name: 'Lancer', letter: 'L', hp: 24, move: 4, range: 2, dmg: 7,
    color: '#57c7e8', dark: '#1d5f7a', role: 'Spear reach 2',
    ability: 'Piercing Thrust', cdMax: 3,
    abilityText: 'Spear every shadow in a straight line of 3 tiles for 6 dmg.',
  },
  archer: {
    kind: 'archer', name: 'Ember Archer', letter: 'A', hp: 20, move: 3, range: 3, dmg: 7,
    color: '#ff8a5c', dark: '#8a3d1d', role: 'Bow reach 3',
    ability: 'Flare Arrow', cdMax: 3,
    abilityText: 'Blast a tile (reach 3): 5 dmg in a cross and light it for 2 rounds.',
  },
  keeper: {
    kind: 'keeper', name: 'Lantern Keeper', letter: 'K', hp: 22, move: 3, range: 2, dmg: 5,
    color: '#ffe28a', dark: '#96742a', role: 'Carries the light',
    ability: 'Radiant Pulse', cdMax: 3,
    abilityText: 'Heal allies near you +7; shadows near you take 5 and are pushed back.',
  },
};

export const SHADOW_TYPES = {
  shade: {
    kind: 'shade', name: 'Shade', letter: 'S', hp: 18, move: 3, range: 1, dmg: 7,
    color: '#8d7bff', dark: '#372a75', trait: 'Hits +3 in darkness, shuns bright tiles.',
  },
  skitter: {
    kind: 'skitter', name: 'Skitter', letter: 'k', hp: 13, move: 5, range: 1, dmg: 6,
    color: '#5fe0b0', dark: '#1c6b4d', trait: 'Very fast, fragile. Rushes weak heroes.',
  },
  brute: {
    kind: 'brute', name: 'Gloom Brute', letter: 'B', hp: 34, move: 2, range: 1, dmg: 10,
    color: '#e85c7a', dark: '#7a2238', trait: 'Slow wall of dark. Its hits shove heroes back.',
  },
  spitter: {
    kind: 'spitter', name: 'Spitter', letter: 'p', hp: 16, move: 3, range: 3, dmg: 7,
    color: '#b6e05c', dark: '#4d6b1c', trait: 'Spits from reach 3, prefers to stand in dark.',
  },
  wraith: {
    kind: 'wraith', name: 'Wraith', letter: 'r', hp: 20, move: 4, range: 1, dmg: 8,
    color: '#d8e6ff', dark: '#4a5f8a', trait: 'Drifts through rubble and drains life to heal.',
  },
};

export const HERO_ORDER = ['warden', 'lancer', 'archer', 'keeper'];

// Each mission: map rows, hero start tiles (in HERO_ORDER), shadow placements.
export const MISSIONS = [
  {
    name: 'Mission 1 — First Lanterns',
    objective: 'Defeat every shadow',
    goal: 'rout',
    intro: 'Shades gather beyond the broken court. Hold the lantern line.',
    map: [
      '.........',
      '..#...#..',
      '....^....',
      '.L.....L.',
      '....^....',
      '..#...#..',
      '.........',
    ],
    heroes: [[1, 5], [2, 6], [0, 6], [1, 4]],
    shadows: [['shade', 7, 1], ['shade', 7, 5], ['skitter', 8, 3], ['shade', 6, 3]],
  },
  {
    name: 'Mission 2 — Rubble Market',
    objective: 'Defeat every shadow',
    goal: 'rout',
    intro: 'Skitters nest in the stalls. Push a lantern forward and flush them out.',
    map: [
      '..#...#..',
      '....^....',
      '.##...##.',
      '....L....',
      '.##...##.',
      '....^....',
      '..#...#..',
    ],
    heroes: [[0, 3], [1, 2], [0, 5], [1, 4]],
    shadows: [['skitter', 8, 1], ['skitter', 8, 5], ['spitter', 7, 3], ['shade', 6, 0], ['shade', 6, 6]],
  },
  {
    name: 'Mission 3 — Hold the Steps',
    objective: 'Survive 6 rounds',
    goal: 'survive',
    surviveRounds: 6,
    intro: 'The steps must stay lit until dawn. You need not kill them all.',
    map: [
      '....#....',
      '..^...^..',
      '....L....',
      '.#.....#.',
      '..^...^..',
      '....L....',
      '.........',
    ],
    heroes: [[3, 6], [5, 6], [4, 5], [4, 6]],
    shadows: [['shade', 0, 0], ['shade', 8, 0], ['skitter', 0, 3], ['skitter', 8, 3], ['spitter', 4, 0], ['brute', 4, 1]],
  },
  {
    name: 'Mission 4 — Wraith Hollow',
    objective: 'Defeat every shadow',
    goal: 'rout',
    intro: 'Wraiths drift through rubble. Bright tiles are your only wall.',
    map: [
      '.#..^..#.',
      '...#.#...',
      '^..L.L..^',
      '...#.#...',
      '.#.....#.',
      '...^#^...',
      '.........',
    ],
    heroes: [[0, 6], [2, 6], [1, 5], [0, 4]],
    shadows: [['wraith', 8, 1], ['wraith', 7, 4], ['spitter', 8, 6], ['shade', 6, 2]],
  },
  {
    name: 'Mission 5 — The Gloom Brute',
    objective: 'Destroy the Gloom Brute',
    goal: 'boss',
    intro: 'One huge shadow drinks the light. Shove it into the dark it loves — then burn it bright.',
    map: [
      '....^....',
      '..#...#..',
      '.L.....L.',
      '....#....',
      '.L.....L.',
      '..#...#..',
      '....^....',
    ],
    heroes: [[0, 3], [1, 1], [0, 5], [1, 3]],
    shadows: [['brute', 7, 3, true], ['wraith', 8, 1], ['spitter', 8, 5], ['shade', 6, 0], ['shade', 6, 6]],
  },
];
