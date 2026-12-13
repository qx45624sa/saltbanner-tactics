// Saltbanner Tactics — original data: classes, terrain, missions.
// A drowned-coast banner company holds three causeways against the Ashen Tide.

export const W = 12;
export const H = 9;

export const TERRAIN = {
  '.': { name: 'Salt flat', cost: 1, def: 0, avoid: 0, color: '#c9b083', dark: '#b89a6d' },
  'f': { name: 'Reedwood', cost: 2, def: 1, avoid: 18, color: '#4d7a52', dark: '#3c6242' },
  'h': { name: 'Dune crest', cost: 2, def: 1, avoid: 10, color: '#d9bd85', dark: '#c2a26a', rangeBonus: 1 },
  '~': { name: 'Black water', cost: 99, def: 0, avoid: 0, color: '#274b63', dark: '#1d3a4e', blocked: true },
  '=': { name: 'Causeway', cost: 1, def: 0, avoid: 5, color: '#9a8d78', dark: '#857760' },
  'F': { name: 'Lantern fort', cost: 1, def: 2, avoid: 15, color: '#a89a7d', dark: '#8f8165', heal: 4 },
  'r': { name: 'Wreck reef', cost: 2, def: 2, avoid: 8, color: '#7d7468', dark: '#665e53' },
  's': { name: 'Shrine sand', cost: 1, def: 0, avoid: 0, color: '#e3d3a8', dark: '#cdbb8d', heal: 2 },
};

export const CLASSES = {
  captain: {
    title: 'Banner Captain', weapon: 'Tidebrand sword', hp: 30, atk: 11, def: 5, spd: 7,
    move: 5, range: [1, 1], hit: 92, crit: 10, color: '#f2c14e', cloak: '#8c3b2e',
    ability: 'Rallying Lantern', abilityText: 'Heal adjacent allies 7 and +2 attack this turn.',
    blurb: 'Mara Vane carries the last dry banner on the coast.',
  },
  lancer: {
    title: 'Causeway Lancer', weapon: 'Reed lance', hp: 28, atk: 12, def: 6, spd: 6,
    move: 6, range: [1, 1], hit: 88, crit: 8, color: '#7fc7d9', cloak: '#2e5f74',
    ability: 'Breakwater Charge', abilityText: 'Next attack after moving 3+ tiles deals +6 damage.',
    blurb: 'Odo Pell has held every toll-bridge since he was fourteen.',
  },
  archer: {
    title: 'Gull Archer', weapon: 'Saltwood bow', hp: 22, atk: 10, def: 3, spd: 8,
    move: 5, range: [2, 3], hit: 90, crit: 14, color: '#a8d97c', cloak: '#46683a',
    ability: 'Gull Volley', abilityText: 'Strike a foe at range 2–4 for 70% damage, no counter.',
    blurb: 'Sef Arlen counts arrows the way misers count coins.',
  },
  tidecaller: {
    title: 'Tidecaller', weapon: 'Drowned bell', hp: 21, atk: 11, def: 2, spd: 6,
    move: 5, range: [1, 2], hit: 86, crit: 6, color: '#b79ce0', cloak: '#4b3a75',
    ability: 'Mend the Living', abilityText: 'Restore 12 HP to an ally within 3 tiles.',
    blurb: 'Ilya Moss rings the bell the sea tried to keep.',
  },
  scout: {
    title: 'Eel Scout', weapon: 'Glass daggers', hp: 24, atk: 9, def: 3, spd: 11,
    move: 7, range: [1, 1], hit: 95, crit: 20, color: '#f0e6d2', cloak: '#37524a',
    ability: 'Eelstep', abilityText: 'Slip to any open tile within 3, ignoring terrain.',
    blurb: 'Nix can cross a flooded market without wetting her sleeves.',
  },
  brute: {
    title: 'Ash Brute', weapon: 'Keel maul', hp: 34, atk: 13, def: 4, spd: 4,
    move: 4, range: [1, 1], hit: 80, crit: 5, color: '#c96f4a', cloak: '#5d3428',
    ability: '—', abilityText: '', blurb: 'It wears a ship’s ribcage as a breastplate.',
  },
  skirmisher: {
    title: 'Ash Skirmisher', weapon: 'Hook knife', hp: 23, atk: 10, def: 3, spd: 9,
    move: 6, range: [1, 1], hit: 90, crit: 12, color: '#d98a68', cloak: '#6e3a2c',
    ability: '—', abilityText: '', blurb: 'Fast, spiteful, and always first through the reeds.',
  },
  hexer: {
    title: 'Drowned Hexer', weapon: 'Silt curse', hp: 20, atk: 12, def: 2, spd: 5,
    move: 4, range: [1, 2], hit: 84, crit: 8, color: '#9a6bc0', cloak: '#3d2c52',
    ability: '—', abilityText: '', blurb: 'Its words arrive wet and leave bruises.',
  },
  arbalist: {
    title: 'Ash Arbalist', weapon: 'Iron arbalest', hp: 22, atk: 11, def: 3, spd: 5,
    move: 4, range: [2, 3], hit: 86, crit: 10, color: '#c2a15a', cloak: '#5a4a2a',
    ability: '—', abilityText: '', blurb: 'Every bolt is stamped with a drowned toll-mark.',
  },
  warden: {
    title: 'Warden of the Deep Toll', weapon: 'Anchor of Debts', hp: 46, atk: 15, def: 7, spd: 6,
    move: 4, range: [1, 2], hit: 88, crit: 12, color: '#e4572e', cloak: '#40222e',
    ability: 'Toll of Chains', abilityText: 'When below half HP, attacks splash 4 to neighbours.',
    blurb: 'It collects the fare from every soul the tide ever carried.',
  },
};

export const HEROES = [
  { id: 'mara', name: 'Mara Vane', cls: 'captain' },
  { id: 'odo', name: 'Odo Pell', cls: 'lancer' },
  { id: 'sef', name: 'Sef Arlen', cls: 'archer' },
  { id: 'ilya', name: 'Ilya Moss', cls: 'tidecaller' },
  { id: 'nix', name: 'Nix', cls: 'scout' },
];

// Maps are 12x9. Legend in TERRAIN. Heroes/enemies list [id-or-class, x, y].
export const MISSIONS = [
  {
    name: 'I · The Causeway Toll',
    objective: 'Defeat every Ashen raider',
    intro: 'Raiders have seized the toll-lanterns. Take the causeway back before the tide does.',
    par: 6,
    map: [
      '....ff..~~..',
      '.f....h.~~f.',
      '...==...~~..',
      'ff.==.r.==..',
      '...==F..==f.',
      '.h.==...==..',
      '...==.f.~~..',
      '.f....h.~~f.',
      '....ff..~~..',
    ],
    heroes: [[1, 4], [1, 3], [0, 2], [0, 6], [2, 5]],
    foes: [
      ['skirmisher', 8, 3], ['brute', 9, 4], ['arbalist', 10, 2],
      ['hexer', 10, 6], ['skirmisher', 8, 5], ['brute', 10, 4],
    ],
  },
  {
    name: 'II · Reedwood Ambush',
    objective: 'Defeat every ambusher — mind the hexers',
    intro: 'The reedwood moves against the wind. Something in it is counting your heartbeats.',
    par: 7,
    map: [
      'ff..f...f.ff',
      'f.h.ff.f...f',
      '..f...==.f..',
      '.ff.r.==..hf',
      '...f..F=.f..',
      'hf...==.r.ff',
      '..f.==...f..',
      'f...ff.h.f.f',
      'ff.f....f.ff',
    ],
    heroes: [[4, 4], [4, 3], [3, 2], [3, 6], [5, 5]],
    foes: [
      ['skirmisher', 2, 1], ['skirmisher', 9, 7], ['hexer', 1, 7],
      ['hexer', 10, 1], ['brute', 8, 4], ['arbalist', 10, 4],
      ['skirmisher', 6, 0], ['brute', 5, 8],
    ],
  },
  {
    name: 'III · The Deep Toll',
    objective: 'Bring down the Warden of the Deep Toll',
    intro: 'At the drowned gate the Warden waits, anchor in hand, to collect what the sea is owed.',
    par: 8,
    map: [
      '~~..ff....~~',
      '~....h..r..~',
      '..f..==..f..',
      '.r...==...r.',
      '...s.FF.s...',
      '.r...==...r.',
      '..f..==..f..',
      '~....h..r..~',
      '~~..ff....~~',
    ],
    heroes: [[3, 4], [3, 3], [2, 2], [2, 6], [4, 5]],
    foes: [
      ['warden', 9, 4], ['hexer', 8, 2], ['hexer', 8, 6],
      ['brute', 7, 4], ['arbalist', 10, 3], ['arbalist', 10, 5],
      ['skirmisher', 6, 1], ['skirmisher', 6, 7],
    ],
  },
];

export const DIFFICULTY = {
  story: { label: 'Story', foeHp: 0.85, foeAtk: -2, heroHeal: 6 },
  banner: { label: 'Banner', foeHp: 1, foeAtk: 0, heroHeal: 0 },
  deep: { label: 'Deep Toll', foeHp: 1.18, foeAtk: 2, heroHeal: 0 },
};
