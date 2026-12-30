// Game values, from wiki.unrailed.gg (read December 2026) unless a comment says otherwise.
// Nothing in this file is a guess about how well players gather.

// ASSUMPTION: no source states this outright.
export const RECIPE = { wood: 1, iron: 1 };

export const UPGRADE_COST = [3, 4, 6, 12, 24]; // bolts, level 1->2 ... 5->6 (Blacksmith)
export const EXTENSION_COST = 4;
export const NEW_WAGON_COST = 4; // level 1 with no extensions

export const EXTENSIONS = {
  pull: 'Storage-Pull', push: 'Storage-Push', front: 'Front-Pull', drop: 'Auto-Drop',
  magnet: 'Magnet-Pick', ghost: 'Ghost', hydro: 'Hydrocharge', super: 'Supercharge',
  range: 'Range-Extension', speed: 'Speed-Boost', stack: 'Stack-Boost', time: 'Time-Extension',
  key: 'Key',
};
export const SINGLE = ['pull', 'push', 'front', 'drop', 'ghost']; // no effect when stacked

// One digit per extension, in the order above (wiki compatibility table).
const fits = bits => Object.keys(EXTENSIONS).filter((_, i) => bits[i] === '1');

// at(table, step, limits): levels 1-6 from the table, then a fixed step per bonus level.
const at = (table, step, { min = -Infinity, max = Infinity } = {}) => level =>
  Math.min(max, Math.max(min, level <= 6 ? table[level - 1] : table[5] + step * (level - 6)));
const flat = n => () => n;

// role: core    = the wood/iron -> track line
//       user    = uses up resources or tracks for as long as you keep it running
//       helper  = moves or converts resources; how much depends on the players
//       tank    = water
//       other   = can be placed, not modelled
export const WAGONS = {
  crafter: { name: 'Crafter', role: 'core', fits: fits('1011111101101'),
    time: at([3.5, 2.9, 2.3, 1.7, 1.1, 0.5], -0.1, { min: 0.1 }), out: at([3, 5, 7, 9, 11, 13], 0.67, { max: 20 }) },
  storage: { name: 'Storage', role: 'core', fits: fits('0010110100101'),
    // The compatibility table allows Hydrocharge here; the wagon page and changelog say it was disabled.
    size: at([3, 5, 7, 9, 11, 13], 2, { max: 21 }) },
  dynamite: { name: 'Dynamite', role: 'user', fits: fits('1011111111001'),
    uses: 'iron', time: at([40, 40, 40, 40, 40, 40], -1, { min: 1 }) },
  torpedo: { name: 'Torpedo', role: 'user', fits: fits('1011111111001'), uses: 'iron', time: flat(40) },
  bridge: { name: 'Bridge', role: 'user', fits: fits('1011111111001'), uses: 'wood', time: flat(30) },
  supercharger: { name: 'Supercharger', role: 'user', fits: fits('1010111100111'), uses: 'iron', time: flat(20), burns: true,
    note: 'The iron it burns is counted. The levels it gives are not, because no source says how many.' },
  collector: { name: 'Collector', role: 'helper', fits: fits('1111111111111'), uses: 'wood', time: flat(15), burns: true,
    handles: 'all', interval: at([1, 0.9, 0.9, 0.8, 0.8, 0.7], -0.06, { min: 0.05 }) },
  braketrack: { name: 'Brake Track', role: 'user', fits: fits('1011111101101'),
    uses: 'track', time: at([30, 26.4, 22.8, 19.2, 15.6, 12], -0.6, { min: 1 }),
    note: 'Takes 3 tracks and gives back 1 brake track. The slowdown itself is not modelled.' },
  transformer: { name: 'Transformer', role: 'helper', fits: fits('1111111101101'),
    handles: 'iron', interval: at([3.5, 2.9, 2.3, 1.7, 1.1, 0.5], -0.05, { min: 0.05 }) },
  compactor: { name: 'Compactor', role: 'helper', fits: fits('1111111101101'),
    handles: 'all', per: 5, interval: at([6, 5.3, 4.6, 3.9, 3.2, 2.5], -0.2, { min: 0.2 }) },
  tank: { name: 'Tank', role: 'tank', fits: fits('0000010100011'), // Time-Extension: wagon page says yes, table says no
    water: at([30, 40, 50, 60, 70, 80], 10) },
  miner: { name: 'Miner', role: 'user', fits: fits('1010111111111'), uses: 'iron', time: flat(20), burns: true,
    note: 'The iron it burns is counted. What it mines depends on the map.' },
  magtractor: { name: 'Mag-Tractor', role: 'other', fits: fits('1010111110111') },
  cannon: { name: 'Cannon', role: 'other', fits: fits('1010110111101') },
  carriage: { name: 'Carriage', role: 'other', fits: fits('1010110100101') },
  slot: { name: 'Slot Machine', role: 'other', fits: fits('0000011101101') },
  turret: { name: 'Turret Tower', role: 'other', fits: fits('0000011111001') },
  brake: { name: 'Brake', role: 'other', fits: fits('0000010100011') },
  ghost: { name: 'Ghost', role: 'other', fits: fits('0000000100001') },
  milk: { name: 'Milk', role: 'other', fits: fits('0000010101101') },
  piggy: { name: 'Piggy Bank', role: 'other', fits: fits('1010110100001') },
  toaster: { name: 'Cartridge Toaster', role: 'other', fits: fits('0000010100001') },
  printer: { name: 'Wagon Printer', role: 'other', fits: fits('0010110100001') },
  hextree: { name: 'Hex Tree', role: 'other', fits: fits('0000010101001') },
  mimic: { name: 'Mimic', role: 'other', fits: fits('1111111111111') },
  teleporter: { name: 'Teleporter', role: 'other', fits: fits('0000011110001') },
};

export const ENGINES = {
  coaler: { name: 'Hydro Coaler', offset: 0, wagons: 5, water: 60 },
  toy: { name: 'Toy Engine', offset: 0, wagons: 4, water: 60 },
  spectral: { name: 'Spectral Express', offset: 1, wagons: 5, water: 40, fixed: true },
  pusher: { name: 'Pusher Engine', offset: 5, wagons: 6, water: 40, pushes: true },
};

export const BIOMES = {
  meadows: { name: 'Monorail Meadows', offset: 0 },
  bayou: { name: 'Boxcar Bayou', offset: 2 },
  canyon: { name: 'Cargo Canyon', offset: 2 },
  island: { name: 'Island Interchange', offset: 3 },
  badlands: { name: 'Boiler Badlands', offset: 4 },
}; // Loco Labyrinth and Underground Unit: speed offset not documented

// m/s at stations 1-32, for 1, 2, 3 and 4 players.
export const SPEED = [
  [0.040, 0.050, 0.080, 0.100],
  [0.046, 0.056, 0.087, 0.108],
  [0.056, 0.066, 0.098, 0.119],
  [0.067, 0.077, 0.111, 0.133],
  [0.079, 0.089, 0.125, 0.147],
  [0.092, 0.102, 0.140, 0.163],
  [0.106, 0.116, 0.156, 0.180],
  [0.120, 0.130, 0.173, 0.198],
  [0.136, 0.146, 0.190, 0.217],
  [0.152, 0.162, 0.209, 0.237],
  [0.169, 0.179, 0.229, 0.258],
  [0.187, 0.197, 0.250, 0.280],
  [0.206, 0.216, 0.272, 0.304],
  [0.227, 0.237, 0.295, 0.328],
  [0.249, 0.259, 0.321, 0.355],
  [0.273, 0.283, 0.347, 0.383],
  [0.298, 0.308, 0.376, 0.413],
  [0.325, 0.335, 0.407, 0.446],
  [0.355, 0.365, 0.440, 0.480],
  [0.388, 0.398, 0.476, 0.518],
  [0.424, 0.434, 0.515, 0.559],
  [0.463, 0.473, 0.558, 0.604],
  [0.507, 0.517, 0.606, 0.653],
  [0.555, 0.565, 0.658, 0.706],
  [0.609, 0.619, 0.716, 0.766],
  [0.670, 0.680, 0.780, 0.832],
  [0.738, 0.748, 0.852, 0.906],
  [0.815, 0.825, 0.933, 0.988],
  [0.902, 0.912, 1.024, 1.081],
  [1.001, 1.011, 1.126, 1.186],
  [1.113, 1.123, 1.243, 1.304],
  [1.241, 1.251, 1.375, 1.438],
];
