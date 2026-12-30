// Draws the train as blocks in SVG. All art is original.
// x runs along the track, y away from the viewer, z up. One unit = one tile.
import { WAGONS, ENGINES } from './data.js';
import { maxWagons, trainOrder } from './model.js';

const U = 44, DX = 0.34, DY = 0.6, DZ = 0.82, BASE = 262, HEIGHT = 392;
const px = (x, y) => (x * U + y * U * DX).toFixed(1), py = (y, z) => (BASE - y * U * DY - z * U * DZ).toFixed(1);
const shade = (hex, k) => '#' + [1, 3, 5].map(i => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k)).toString(16).padStart(2, '0')).join('');
const poly = (pts, fill) => `<polygon points="${pts.map(([x, y, z]) => px(x, y) + ',' + py(y, z)).join(' ')}" fill="${fill}"/>`;

function box(x, y, z, w, d, h, c) {
  const X = x + w, Y = y + d, Z = z + h;
  return poly([[X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z]], shade(c, 0.62))
    + poly([[x, y, z], [X, y, z], [X, y, Z], [x, y, Z]], shade(c, 0.82))
    + poly([[x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]], shade(c, 1.1));
}
const flat = (x, y, w, d, c) => poly([[x, y, 0], [x + w, y, 0], [x + w, y + d, 0], [x, y + d, 0]], c);
const boxes = (ox, oy, oz, list) => list.map(([x, y, z, w, d, h, c]) => box(ox + x, oy + y, oz + z, w, d, h, c)).join('');
const rand = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };

const STEP = 2.06; // tiles from one wagon to the next
export const STEP_PX = STEP * U;
export const LEVEL_COLOURS = ['#9aa0a3', '#5fb544', '#3f8fe0', '#a05bd6', '#f2c230', '#e2432e'];

const WOOD = '#a8683a', IRON = '#8794a0', DARK = '#3b424d', RAIL = '#c9d0d6', RED = '#d8402f', GOLD = '#f0b93a', BLUE = '#3f9fe0', WHITE = '#eef1ee', GREEN = '#58a63c';
const pile = (x, n, c) => Array.from({ length: Math.min(5, Math.ceil(n / 3)) }, (_, k) => [x, 0.24, 0.06 + k * 0.17, 0.62, 0.5, 0.14, k % 2 ? shade(c, 1.12) : c]);
const crate = c => [[0.12, 0.14, 0, 1.66, 0.7, 0.62, c]];

// Block models. Units are tiles, measured from the top of the wagon's base.
const BODY = {
  crafter: r => [[0.1, 0.14, 0, 0.86, 0.7, 0.66, '#d98b3a'], [0.24, 0.3, 0.66, 0.2, 0.34, 0.34, DARK], [0.56, 0.3, 0.66, 0.26, 0.34, 0.14, GOLD],
    ...Array.from({ length: Math.min(4, Math.ceil(r.out / 4)) }, (_, k) => [1.08, 0.2, k * 0.15, 0.7, 0.58, 0.07, k % 2 ? WOOD : RAIL])],
  storage: r => [[0.08, 0.78, 0, 1.74, 0.08, 0.4, '#7c5230'], ...pile(0.2, r.size, WOOD), ...pile(1.04, r.size, IRON), [0.08, 0.1, 0, 1.74, 0.08, 0.2, '#7c5230']],
  dynamite: () => [[0.1, 0.14, 0, 1.7, 0.7, 0.3, '#6b4a34'], ...[0.3, 0.62, 0.94, 1.26].flatMap(x => [[x, 0.32, 0.3, 0.26, 0.3, 0.52, RED], [x + 0.09, 0.42, 0.82, 0.07, 0.07, 0.14, WHITE]])],
  torpedo: () => [[0.1, 0.14, 0, 1.7, 0.7, 0.2, DARK], [0.2, 0.3, 0.24, 1.1, 0.36, 0.36, WHITE], [1.3, 0.34, 0.28, 0.34, 0.28, 0.28, RED]],
  bridge: () => [[0.1, 0.14, 0, 1.7, 0.7, 0.2, BLUE], ...[0.2, 0.62, 1.04, 1.46].map(x => [x, 0.16, 0.24, 0.3, 0.66, 0.1, WOOD]), [0.6, 0.34, 0.4, 0.8, 0.3, 0.26, WOOD]],
  supercharger: () => [[0.1, 0.14, 0, 1.7, 0.7, 0.3, DARK], [0.3, 0.3, 0.3, 0.3, 0.34, 0.6, GOLD], [0.8, 0.3, 0.3, 0.3, 0.34, 0.8, GOLD], [1.3, 0.3, 0.3, 0.3, 0.34, 0.6, GOLD]],
  collector: () => [...crate('#d9b13d'), [0.5, 0.3, 0.62, 0.9, 0.4, 0.16, DARK], [0.75, 0.36, 0.78, 0.4, 0.28, 0.3, BLUE]],
  braketrack: () => [...crate('#7a5bb0'), [0.4, 0.2, 0.62, 1, 0.56, 0.08, RED], [0.4, 0.2, 0.74, 1, 0.56, 0.08, RAIL]],
  transformer: () => [[0.1, 0.14, 0, 0.7, 0.7, 0.6, WOOD], [0.8, 0.3, 0.1, 0.3, 0.4, 0.3, GOLD], [1.1, 0.14, 0, 0.7, 0.7, 0.6, IRON]],
  compactor: () => [[0.1, 0.14, 0, 1.7, 0.7, 0.2, DARK], [0.5, 0.26, 0.2, 0.9, 0.46, 0.26, IRON], [0.3, 0.2, 0.54, 1.3, 0.58, 0.34, GOLD]],
  tank: () => [[0.14, 0.16, 0, 1.62, 0.66, 0.74, BLUE], [0.14, 0.16, 0.3, 1.62, 0.66, 0.1, WHITE], [0.72, 0.3, 0.74, 0.46, 0.36, 0.14, DARK]],
  miner: () => [...crate('#7b6a58'), [0.3, 0.3, 0.62, 1.2, 0.3, 0.2, IRON], [0.8, 0.06, 0.2, 0.3, 0.1, 0.3, GOLD]],
  magtractor: () => [...crate('#4a5a72'), [0.4, 0.3, 0.62, 0.28, 0.3, 0.4, RED], [0.68, 0.3, 0.62, 0.5, 0.3, 0.16, RED], [1.18, 0.3, 0.62, 0.28, 0.3, 0.4, RED]],
  cannon: () => [[0.1, 0.14, 0, 1.7, 0.7, 0.2, WOOD], [0.3, 0.3, 0.2, 0.6, 0.4, 0.4, DARK], [0.9, 0.34, 0.34, 0.8, 0.3, 0.3, DARK]],
  carriage: () => [[0.1, 0.14, 0, 0.8, 0.7, 0.14, WOOD], [1, 0.14, 0, 0.8, 0.7, 0.14, WOOD], [0.24, 0.26, 0.14, 0.5, 0.46, 0.3, RAIL]],
  slot: () => [...crate('#c23a6b'), [0.36, 0.1, 0.2, 0.34, 0.05, 0.28, WHITE], [0.8, 0.1, 0.2, 0.34, 0.05, 0.28, WHITE], [1.5, 0.4, 0.62, 0.12, 0.12, 0.4, RED]],
  turret: () => [[0.1, 0.14, 0, 1.7, 0.7, 0.2, DARK], [0.6, 0.26, 0.2, 0.7, 0.46, 0.56, WHITE], [1.3, 0.4, 0.48, 0.44, 0.16, 0.14, DARK]],
  brake: () => [...crate('#b5402f'), [0.8, 0.36, 0.62, 0.3, 0.26, 0.46, GOLD]],
  ghost: () => [[0.3, 0.2, 0.06, 1.3, 0.6, 0.86, '#dfe8f5'], [0.6, 0.18, 0.5, 0.16, 0.03, 0.18, DARK], [1.1, 0.18, 0.5, 0.16, 0.03, 0.18, DARK]],
  milk: () => [[0.1, 0.14, 0, 1.7, 0.7, 0.2, WOOD], [0.4, 0.26, 0.2, 0.44, 0.44, 0.6, WHITE], [1.06, 0.26, 0.2, 0.44, 0.44, 0.6, WHITE]],
  piggy: () => [[0.3, 0.2, 0.1, 1.2, 0.6, 0.62, '#f09ab0'], [1.5, 0.36, 0.26, 0.16, 0.28, 0.24, '#e07f98'], [0.76, 0.44, 0.72, 0.3, 0.1, 0.12, GOLD]],
  toaster: () => [...crate(RAIL), [0.4, 0.34, 0.62, 0.4, 0.2, 0.2, GOLD], [1.06, 0.34, 0.62, 0.4, 0.2, 0.2, GOLD]],
  printer: () => [...crate(WHITE), [0.3, 0.3, 0.62, 1.3, 0.34, 0.14, DARK]],
  hextree: () => [[0.1, 0.14, 0, 1.7, 0.7, 0.2, WOOD], [0.84, 0.4, 0.2, 0.2, 0.2, 0.3, '#6b4a34'], [0.5, 0.2, 0.5, 0.9, 0.6, 0.5, GREEN], [0.7, 0.16, 0.64, 0.18, 0.05, 0.16, GOLD]],
  mimic: () => [...crate('#4d8f5a'), [0.4, 0.1, 0.3, 0.2, 0.05, 0.2, WHITE], [1.2, 0.1, 0.3, 0.2, 0.05, 0.2, WHITE]],
  teleporter: () => [[0.1, 0.14, 0, 1.7, 0.7, 0.2, DARK], [0.4, 0.24, 0.2, 1.1, 0.5, 0.12, '#58d0d8'], [0.7, 0.36, 0.32, 0.5, 0.26, 0.5, '#8fe6ea']],
};
const ENGINE = {
  coaler: ['#2f6fb8', RED], toy: ['#e8973a', '#3aa0a8'], spectral: ['#b9c8ea', '#7d8fd0'], pusher: ['#4d5563', GOLD],
};
const engineBody = ([a, b]) => [[0.05, 0.1, 0, 0.8, 0.78, 1, a], [0, 0.04, 1, 0.9, 0.9, 0.12, b], [0.18, 0.08, 0.5, 0.5, 0.03, 0.3, '#d6f0ff'],
  [0.85, 0.2, 0, 0.95, 0.58, 0.58, a], [1.38, 0.36, 0.58, 0.26, 0.26, 0.42, DARK], [1.34, 0.32, 1, 0.34, 0.34, 0.12, b], [1.8, 0.14, -0.12, 0.16, 0.7, 0.22, b]];

const tree = (x, y, h) => box(x + 0.36, y + 0.36, 0, 0.28, 0.28, 0.4, '#7c5230') + box(x + 0.1, y + 0.1, 0.4, 0.8, 0.8, h, '#4b9a37') + box(x + 0.24, y + 0.24, 0.4 + h, 0.52, 0.52, 0.32, '#5bb043');
const rock = (x, y, h) => box(x + 0.08, y + 0.1, 0, 0.84, 0.8, h, '#6e7a86') + box(x + 0.24, y + 0.08, h * 0.4, 0.18, 0.03, 0.14, '#e0a27c') + box(x + 0.3, y + 0.3, h, 0.42, 0.4, 0.2, '#808d99');
const hill = (x, y, h) => box(x, y, 0, 1, 1, h, '#5b7a4a');

function wheels(x) { return [0.22, 1.32].map(k => box(x + k, 0.02, 0.02, 0.36, 0.1, 0.24, '#2b3038')).join(''); }
function vehicle(x, colour, parts, attrs, extra = '') {
  return `<g ${attrs}><g class="ride">${box(x, 0.08, 0.2, 1.9, 0.84, 0.17, colour)}${wheels(x)}${boxes(x, 0, 0.37, parts)}${extra}</g>`;
}
function plate(x, lines, cls) {
  const cx = +px(x + 0.95, 0), top = BASE + 16;
  return `<g class="plate ${cls}"><rect x="${cx - 44}" y="${top}" width="88" height="${lines.length * 16 + 8}" rx="6"/>${lines.map((l, k) => `<text x="${cx}" y="${top + 17 + k * 16}">${l}</text>`).join('')}</g></g>`;
}
function marker(x, y, z, text) {
  const cx = +px(x, y), b = +py(y, z), w = text.length * 8 + 24;
  return `<g class="marker"><rect x="${cx - w / 2}" y="${b - 36}" width="${w}" height="26" rx="6"/><path d="M${cx - 8} ${b - 11}h16l-8 10z"/><text x="${cx}" y="${b - 18}">${text}</text></g>`;
}

const SIGN = { plus: 'M-6 0H6M0 -6V6', cross: 'M-4 -4L4 4M4 -4L-4 4' };

// Rows of the drawing to show. Small screens lose some sky, so the train and the panel below both fit.
export const compactScreen = matchMedia('(max-width:700px),(max-height:820px)');
const BOTTOM = 344, skyline = () => compactScreen.matches ? 116 : 60;

// selected is a wagon's number, 'engine' or 'new'.
export function drawScene(host, s, a, selected) {
  const n = s.wagons.length + 1, shown = Math.min(8, s.stock.ahead);
  const room = s.wagons.length < maxWagons(s), pad = room ? STEP : 0;
  const need = 1 + pad + n * STEP + shown + 1.6, W = Math.max(need, host.clientWidth / U), width = Math.ceil(W * U);
  const start = Math.max(0.6, (W - need) / 2 + 0.6) + pad; // left end of the train
  let g = '', far = '';

  for (let y = 7; y >= -6; y--) for (let x = -4; x < W + 2; x++) g += flat(x, y, 1.02, 1.02, (x + y) % 2 ? '#86c653' : '#7dbd4b');
  const pond = Math.floor(W * 0.62);
  g += flat(pond, 2, 4, 2, '#3f9fe0') + flat(pond + 0.3, 2.3, 1.6, 0.14, '#8fd0f5') + flat(pond + 2, 3.2, 1.4, 0.14, '#8fd0f5');
  let grove = null;
  for (let y = 6; y >= 2; y--) for (let x = -3; x < W + 1; x++) {
    const r = rand(x, y), wet = x >= pond - 1 && x < pond + 4 && y < 4;
    if (wet) continue;
    if (y >= 5) { if (r > 0.28) far += hill(x, y, 0.5 + Math.round(r * 3) * 0.32); continue; }
    if (r > 0.6) far += tree(x, y, 0.5 + r * 0.35); else if (r < 0.2) far += rock(x, y, 0.4 + r);
    if (r > 0.6 && y === 2 && x > W * 0.25 && !grove) grove = [x + 0.5, 2.5];
  }
  // Rails: under the train, plus the tracks laid ahead.
  const end = start + n * STEP + shown;
  for (let x = Math.ceil(end) - 1; x > -4; x--) {
    if (x + 1 > end + 0.6) continue;
    g += flat(x + 0.1, 0.02, 0.22, 0.96, '#8a5a34') + flat(x + 0.6, 0.02, 0.22, 0.96, '#8a5a34');
    g += flat(x, 0.2, 1.01, 0.1, '#dfe5e8') + flat(x, 0.72, 1.01, 0.1, '#dfe5e8');
  }

  // Order along the track, front to back. The Pusher can sit anywhere.
  const order = trainOrder(s);
  const limit = a.limit.i ?? null, g1 = a.refill?.gap;
  const tag = { hand: 'Needs feeding', ask: `Empty in ${g1 < 10 ? g1.toFixed(1) : Math.round(g1)}s` }[a.limit.kind] ?? 'Bottleneck';
  let train = '', marks = '', tools = '';
  order.slice().reverse().forEach((id, k) => {
    const x = start + k * STEP;
    if (id === 'engine') {
      train += vehicle(x, '#4a515c', engineBody(ENGINE[s.engine]), `class="engine${ENGINES[s.engine].pushes ? ' movable' : ''}" role="button" tabindex="0" id="wagon-engine" data-i="engine" data-tip="engine:" aria-pressed="${selected === 'engine'}" aria-label="${ENGINES[s.engine].name}, engine"`) + plate(x, ENGINES[s.engine].name.split(' '), selected === 'engine' ? 'sel' : '');
      return;
    }
    const w = s.wagons[id], t = WAGONS[w.type], words = t.name.split(' ');
    const cls = (id === selected ? 'sel ' : '') + (id === limit ? 'limit' : '');
    train += vehicle(x, LEVEL_COLOURS[w.level - 1], BODY[w.type](a.all[id]),
      `class="wagon" role="button" tabindex="0" id="wagon-${id}" data-i="${id}" data-tip="wagon:${id}" aria-pressed="${id === selected}" aria-label="${t.name}, level ${w.level}${id === limit ? ', ' + tag.toLowerCase() : ''}"`)
      + plate(x, [...words, `Level ${w.level}`], cls);
    const cx = +px(x + 0.95, 0), top = BASE + 16;
    tools += `<g class="sbtn del" role="button" tabindex="0" id="del-${id}" data-act="del" data-i="${id}" aria-label="Remove ${t.name}"><title>Remove ${t.name}</title><circle class="hit" cx="${cx + 38}" cy="${top}" r="17"/><circle class="face" cx="${cx + 38}" cy="${top}" r="10"/><path d="${SIGN.cross}" transform="translate(${cx + 38} ${top})"/></g>`;
    if (id === limit) marks += marker(x + 0.95, 0.4, 1.75, tag);
  });
  if (a.limit.kind === 'gathering' && grove) marks += marker(grove[0], grove[1], 1.6, 'Gathering is the limit');

  if (room) {
    const x = +px(start - STEP + 0.95, 0), y = BASE - 24;
    tools = `<g class="sbtn new${selected === 'new' ? ' on' : ''}" role="button" tabindex="0" id="new-0" data-act="new" aria-label="Add a wagon"><rect class="face" x="${x - 40}" y="${y - 26}" width="80" height="60" rx="8"/><path d="${SIGN.plus}" transform="translate(${x} ${y - 6})"/><text x="${x}" y="${y + 24}">Add</text></g>` + tools;
  }

  host.innerHTML = `<svg width="${width}" height="${BOTTOM - skyline()}" viewBox="0 ${skyline()} ${width} ${BOTTOM - skyline()}" role="group" aria-label="Your train. Choose a wagon to edit it.">${g}${far}<rect class="night" width="${width}" height="${HEIGHT}"/>${train}${tools}${marks}</svg>`;
}
