// The maths. No page code in here. Units: tiles, seconds, items.
import { WAGONS, ENGINES, BIOMES, SPEED, RECIPE, UPGRADE_COST, EXTENSION_COST, NEW_WAGON_COST, SINGLE } from './data.js';

const count = (w, ext) => w.ext.filter(e => e === ext).length;
const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
export const slots = s => 3 + (s.engine === 'spectral' ? Math.floor(s.completed / 2) : 0); // plus its free Ghost
export const maxWagons = s => ENGINES[s.engine].fixed ? 5 : Math.min(13, ENGINES[s.engine].wagons + s.completed);

// The train from front to back: wagon numbers, plus 'engine'. Only the Pusher can leave the front.
export function trainOrder(s) {
  const order = s.wagons.map((_, i) => i);
  order.splice(s.enginePos, 0, 'engine');
  return order;
}
export function reorder(s, from, to) {
  const order = trainOrder(s);
  order.splice(to, 0, ...order.splice(from, 1));
  return { wagons: order.filter(x => x !== 'engine').map(i => s.wagons[i]), enginePos: order.indexOf('engine'), order };
}

// Row of the speed table for a station within a biome.
export const speedRow = (engine, biome, station) => station + ENGINES[engine].offset + BIOMES[biome].offset;
export const speedAt = (engine, biome, station, players) =>
  SPEED[speedRow(engine, biome, station) - 1]?.[players - 1] ?? null;

export function level(s, i) {
  const w = s.wagons[i];
  let n = w.level + count(w, 'super') + 2 * count(w, 'hydro');
  if (ENGINES[s.engine].pushes) {
    const distance = i < s.enginePos ? s.enginePos - i : i - s.enginePos + 1;
    if (distance <= 1 + s.completed) n += 2;
  }
  return n;
}

// Speed-Boost: time / (1 + 0.15n), from the Extensions page. Wagon pages word it as "-15%".
const boosted = (time, w) => time / (1 + 0.15 * count(w, 'speed'));

export function stats(s, i) {
  const w = s.wagons[i], t = WAGONS[w.type], n = level(s, i), r = { level: n };
  if (t.time) {
    r.time = t.burns ? t.time(n) * (1 + 0.2 * count(w, 'time')) : boosted(t.time(n), w);
    if (w.type === 'crafter') r.time = Math.max(0.1, r.time);
  }
  if (t.out) r.out = Math.min(20, Math.floor(t.out(n)) + 2 * count(w, 'stack'));
  if (t.size) r.size = Math.min(21, t.size(n) + 2 * count(w, 'stack'));
  if (t.interval) r.rate = (t.per ?? 1) / boosted(t.interval(n), w); // items per second
  if (t.water) r.water = t.water(n) * (1 + 0.2 * count(w, 'time'));
  return r;
}

const nearestStorage = (s, i) => s.wagons
  .map((w, j) => ({ j, d: Math.abs(i - j), ok: w.type === 'storage' }))
  .filter(x => x.ok).sort((a, b) => a.d - b.d)[0]?.j ?? null;

// Which Storage feeds this wagon on its own, if any.
function feeder(s, i) {
  const w = s.wagons[i];
  if (w.ext.includes('pull')) return nearestStorage(s, i);
  if (w.ext.includes('front') && s.wagons[i - 1]?.type === 'storage') return i - 1;
  return null;
}

const KINDS = ['wood', 'iron'], PACK = 5; // a compressed piece counts as 5
export const packKinds = w => KINDS.includes(w.packs) ? [w.packs] : KINDS;
// Which Storage a Compactor fills on its own, if any.
export function packsInto(s, i) {
  if (s.wagons[i].ext.includes('push')) return nearestStorage(s, i);
  const behind = s.wagons[i + 1];
  return behind?.type === 'storage' && behind.ext.includes('front') ? i + 1 : null;
}

// How busy a set of Compactors is: each kind alone, then together, since they can share a Compactor.
const squeezeLoad = (mine, kinds, d) => Math.max(...[...kinds.map(k => [k]), kinds].map(g =>
  sum(g, k => d[k]) / sum(mine.filter(p => p.kinds.some(k => g.includes(k))), p => p.rate)));

export function analyse(s) {
  const v = s.speed;
  const all = s.wagons.map((w, i) => ({ i, w, t: WAGONS[w.type], ...stats(s, i) }));
  const crafters = all.filter(x => x.w.type === 'crafter');
  const stores = all.filter(x => x.w.type === 'storage');
  const running = all.filter(x => x.t.uses && x.w.on !== false);

  // Tracks: the rail uses v per second. Each brake track costs 3 and replaces 1.
  const brakes = running.filter(x => x.t.uses === 'track');
  const extraTracks = sum(brakes, x => 2 / x.time);
  const tracks = v + extraTracks;
  const craftRate = sum(crafters, x => 1 / x.time);
  const load = craftRate ? tracks / craftRate : Infinity; // utilization
  const made = Math.min(tracks, craftRate);

  // Wood and iron needed to keep all of that going.
  const need = { wood: tracks * RECIPE.wood, iron: tracks * RECIPE.iron };
  for (const x of running) if (x.t.uses !== 'track') need[x.t.uses] += 1 / x.time;

  // How fast each Storage drains, and so how long a full stack lasts.
  const drains = new Map(stores.map(x => [x.i, { wood: 0, iron: 0 }]));
  for (const x of crafters) {
    const f = feeder(s, x.i);
    if (f === null || !craftRate) continue;
    const share = made * (1 / x.time) / craftRate;
    drains.get(f).wood += share * RECIPE.wood;
    drains.get(f).iron += share * RECIPE.iron;
  }
  for (const x of running) {
    const f = x.t.uses === 'track' ? null : feeder(s, x.i);
    if (f !== null) drains.get(f)[x.t.uses] += 1 / x.time;
  }
  // ASSUMPTION: a compressed piece takes one place in Storage and counts as 5, and normal pieces
  // don't mix with it. So a Compactor that can't keep up is no help, and Storage counts as normal.
  const packers = all.filter(x => x.w.type === 'compactor').map(x => ({ i: x.i, to: packsInto(s, x.i), kinds: packKinds(x.w), rate: x.rate }));
  const packLoad = (j, d) => { // how busy the Compactors filling Storage j are; null if there are none
    const mine = packers.filter(p => p.to === j), kinds = KINDS.filter(k => mine.some(p => p.kinds.includes(k)));
    if (!kinds.length) return { kinds, load: null };
    return { kinds, load: squeezeLoad(mine, kinds, d) };
  };
  const lasts = (x, d) => {
    const { kinds, load } = packLoad(x.i, d), packed = load !== null && load <= 1;
    const hold = Object.fromEntries(KINDS.map(k => [k, x.size * (packed && kinds.includes(k) ? PACK : 1)]));
    const gaps = KINDS.map(k => d[k] ? hold[k] / d[k] : Infinity), item = gaps[1] < gaps[0] ? 'iron' : 'wood';
    return { i: x.i, size: x.size, hold, units: hold[item], rate: d[item], item, both: gaps[0] === gaps[1], gap: Math.min(...gaps),
      packLoad: load, packed: packed ? kinds : [], slow: load > 1 };
  };
  const refills = stores.map(x => lasts(x, drains.get(x.i)));
  const refill = [...refills].sort((a, b) => a.gap - b.gap)[0] ?? null;
  // Fastest speed each Storage can support if it is topped up every `trip` seconds:
  // a drop-off can't add more than one full stack, so use per second <= size / trip.
  const crafterTop = Math.max(0, craftRate - extraTracks);
  const fed = stores.flatMap(x => { // Storages that feed a Crafter, what else pulls from them, and who fills them
    const share = sum(crafters.filter(c => feeder(s, c.i) === x.i), c => 1 / c.time) / (craftRate || 1);
    if (!share) return [];
    const others = { wood: 0, iron: 0 };
    for (const r of running) if (r.t.uses !== 'track' && feeder(s, r.i) === x.i) others[r.t.uses] += 1 / r.time;
    const mine = packers.filter(p => p.to === x.i), kinds = KINDS.filter(k => mine.some(p => p.kinds.includes(k)));
    // The Compactors also have to squeeze everything that passes through.
    const byRate = kinds.length ? Math.min(...[...kinds.map(k => [k]), kinds].map(g =>
      (sum(mine.filter(p => p.kinds.some(k => g.includes(k))), p => p.rate) - sum(g, k => others[k])) / (share * sum(g, k => RECIPE[k])))) : null;
    return [{ x, share, others, mine, kinds, byRate }];
  });
  const caps = !s.trip ? [] : fed.map(({ x, share, others, kinds, byRate }) => {
    const top = hold => Math.min(...KINDS.map(k => (hold[k] / s.trip - others[k]) / (share * RECIPE[k])));
    const normal = { i: x.i, top: top({ wood: x.size, iron: x.size }), units: x.size, by: 'size', packed: false };
    normal.bySize = normal.top;
    if (!kinds.length) return normal;
    const bySize = top(Object.fromEntries(KINDS.map(k => [k, x.size * (kinds.includes(k) ? PACK : 1)])));
    const packed = Math.min(bySize, byRate);
    // Skip the Compactor only if it would really slow the train. If the Crafter is slower anyway, it just saves trips.
    return packed > normal.top || packed - extraTracks >= crafterTop ? { i: x.i, top: packed, units: x.size * (kinds.length === 2 ? PACK : 1), by: byRate < bySize ? 'compactor' : 'size', packed: true, bySize } : normal;
  }).map(c => ({ ...c, top: Math.max(0, c.top - extraTracks), bySize: Math.max(0, c.bySize - extraTracks) })).sort((a, b) => a.top - b.top);
  const storageTop = caps[0]?.top ?? null; // null: unknown until the player gives a drop-off time
  const fedByHand = crafters.some(x => feeder(s, x.i) === null);
  const collect = crafters.length && made ? { size: sum(crafters, x => x.out), gap: sum(crafters, x => x.out) / made } : null;

  return {
    v, all, fed, cap: caps[0] ?? null, crafters, stores, tracks, extraTracks, craftRate, load, need, refills, refill, collect, fedByHand,
    crafterTop, storageTop, topSpeed: Math.min(crafterTop, storageTop ?? Infinity),
    // Drop-offs further apart than this make Storage a tighter limit than the Crafter, at any speed.
    crossover: fed.length && !fedByHand ? Math.min(...fed.map(({ x, share, others }) =>
      lasts(x, { wood: others.wood + share * craftRate * RECIPE.wood, iron: others.iron + share * craftRate * RECIPE.iron }).gap)) : null,
    helpers: all.filter(x => x.t.role === 'helper').map(x => {
      if (x.w.type === 'compactor') {
        const to = packsInto(s, x.i), demand = sum(packKinds(x.w), k => to === null ? need[k] : drains.get(to)[k]);
        return { ...x, to, demand, load: to === null ? demand / x.rate : packLoad(to, drains.get(to)).load };
      }
      const demand = x.t.handles === 'iron' ? need.iron : need.wood + need.iron;
      return { ...x, demand, load: demand / x.rate };
    }),
    reserve: reserve(s, craftRate), water: water(s, all, load), limit: limiter(s, crafters, stores, crafterTop, caps[0], refill, fedByHand),
  };
}

// The train as a network of queues, one row per step (book, chapter 6). The job is one track laid,
// so X is the train's speed. V = visits to a step per track, S = seconds per visit, D = V x S, busy = X x D (sections 6.8 and 6.10).
export function network(s, a) {
  const X = s.speed;
  if (!X || !a.crafters.length) return null;
  const step = (id, i, V, S, top, more = {}) => ({ id, i, V, S, D: S === null ? null : V * S, busy: S === null ? null : X * V * S, top, ...more });
  const rows = []; let around = null; // a connected Compactor that items are better off skipping
  const j = a.cap?.i ?? (a.fed.some(f => f.x.i === a.refill?.i) ? a.refill.i : a.fed[0]?.x.i);
  const f = a.fed.find(q => q.x.i === j);
  if (f) {
    const size = f.x.size, d = {}; // what the train asks for, even if the Crafter can't keep up with it
    for (const k of KINDS) d[k] = f.share * a.tracks * RECIPE[k] + f.others[k];
    const packed = f.kinds.length > 0 && (a.cap ? a.cap.packed : !a.refills.find(r => r.i === j).slow);
    // Share of a full stack used per track, for whichever of wood and iron runs out first.
    const V = Math.max(...KINDS.map(k => d[k] / (size * (packed && f.kinds.includes(k) ? PACK : 1)))) / X;
    rows.push(step('storage', j, V, s.trip || null, a.cap?.bySize ?? null, { size, packed: packed ? f.kinds : [] }));
    if (f.kinds.length) {
      const visits = sum(f.kinds, k => d[k]) / PACK / X;
      const row = (step('compactor', f.mine[0].i, visits, squeezeLoad(f.mine, f.kinds, d) / (visits * X), Math.max(0, f.byRate - a.extraTracks), { n: f.mine.length }));
      if (packed) rows.push(row); else around = row;
    }
  }
  rows.push(step('crafter', a.crafters[0].i, a.tracks / X, 1 / a.craftRate, a.crafterTop, { n: a.crafters.length, out: sum(a.crafters, x => x.out) }));
  const known = rows.filter(r => r.top !== null);
  const slowest = known.reduce((m, r) => r.top < m.top ? r : m);
  // Wagons on their own clock. They use up wood, iron or track, but no track waits for them.
  const side = a.all.filter(x => x.t.uses && x.w.on !== false);
  return { X, rows, slowest: slowest.id, sure: known.length === rows.length && !a.fedByHand, around, gather: (a.need.wood + a.need.iron) / X, steady: side.length > 0,
    branches: { storage: side.filter(x => x.t.uses !== 'track' && f && feeder(s, x.i) === j), crafter: side.filter(x => x.t.uses === 'track') } };
}

// Time = items / rate. Plain arithmetic, not Little's Law, since nothing is arriving. The gathering-stops case also respects crafting speed.
export function reserve(s, craftRate) {
  const { ahead, tracks, wood, iron } = s.stock, v = s.speed;
  const craftable = Math.min(wood / RECIPE.wood, iron / RECIPE.iron);
  if (!v) return { lay: Infinity, gather: Infinity, craftable };
  const ready = ahead + tracks;
  let gather = (ready + (craftRate ? craftable : 0)) / v;
  if (craftRate && v > craftRate) {
    const dry = ready / (v - craftRate); // track runs out while the Crafter is still working
    if (dry < craftable / craftRate) gather = dry;
  }
  return { lay: ahead / v, gather, craftable };
}

// Every heat source drains the shared Tank first; then each part drains its own water.
export function water(s, all, crafterLoad) {
  const sources = [{ i: null, name: ENGINES[s.engine].name, heat: 1, cap: ENGINES[s.engine].water }];
  for (const x of all) {
    const h = count(x.w, 'hydro');
    if (!h) continue;
    const busy = x.w.type === 'crafter' ? Math.min(1, crafterLoad) : x.t.uses && x.w.on === false ? 0 : 1;
    if (busy) sources.push({ i: x.i, name: x.t.name, heat: h * busy, cap: 50 - 2 * h });
  }
  const tank = sum(all, x => x.water ?? 0), heat = sum(sources, x => x.heat);
  const tankTime = tank / heat;
  const fires = sources.map(x => ({ ...x, at: tankTime + x.cap / x.heat })).sort((a, b) => a.at - b.at);
  return { tank, heat, tankTime, fires, first: fires[0] };
}

function limiter(s, crafters, stores, crafterTop, cap, refill, fedByHand) {
  if (!crafters.length) return { kind: 'nocrafter' };
  if (!stores.length) return { kind: 'nostorage' };
  if (fedByHand) return { kind: 'hand', i: crafters[0].i };
  if (cap && cap.top < s.speed && cap.top <= crafterTop) return { kind: 'storage', i: cap.i };
  if (s.speed > crafterTop) return { kind: 'crafter', i: crafters[0].i };
  if (!s.trip && refill) return { kind: 'ask', i: refill.i }; // Crafter is fine; Storage depends on drop-offs
  return { kind: 'gathering' };
}

// First station where the Crafter cannot keep up, or null if the table never gets there.
export function failsAt(s, topSpeed) {
  for (let n = 1; ; n++) {
    const v = speedAt(s.engine, s.biome, n, s.players);
    if (v === null) return null;
    if (v > topSpeed) return n;
  }
}

// Try every single purchase and see what it changes.
export function upgrades(s) {
  const base = analyse(s), found = [];
  const goal = { crafter: ['speed'], storage: ['refill', 'speed'], tank: ['water'], compactor: ['refill', 'speed'] };
  const measure = { speed: a => a.topSpeed, refill: a => a.refill?.gap ?? 0, water: a => a.water.first.at };
  const attempt = (wagons, cost, label, kind, icon) => {
    const a = analyse({ ...s, wagons }), from = measure[kind](base), to = measure[kind](a);
    const gain = to - from;
    if (gain > 1e-9 && Number.isFinite(gain)) found.push({ kind, label, icon, cost, from, to, gain, perBolt: gain / cost, waterCost: kind === 'water' ? 0 : base.water.first.at - a.water.first.at });
  };
  const change = (i, w) => s.wagons.map((x, j) => j === i ? { ...x, ...w } : x);
  s.wagons.forEach((w, i) => {
    for (const kind of goal[w.type] ?? []) {
    const { name, fits } = WAGONS[w.type];
    if (w.level < 6) attempt(change(i, { level: w.level + 1 }), UPGRADE_COST[w.level - 1], `${name} to level ${w.level + 1}`, kind, w.type);
    if (w.ext.length < slots(s)) for (const [e, label] of [['super', 'Supercharge'], ['hydro', 'Hydrocharge'], ['speed', 'Speed-Boost'], ['stack', 'Stack-Boost'], ['time', 'Time-Extension'], ['push', 'Storage-Push']])
      if (fits.includes(e) && !(SINGLE.includes(e) && w.ext.includes(e))) attempt(change(i, { ext: [...w.ext, e] }), EXTENSION_COST, `${label} on ${name}`, kind, 'ext-' + e);
    }
  });
  if (s.wagons.length < maxWagons(s)) attempt([...s.wagons, { type: 'tank', level: 1, ext: [] }], NEW_WAGON_COST, 'New level 1 Tank', 'water', 'tank');
  return found.sort((a, b) => b.perBolt - a.perBolt);
}

// Clean up anything loaded from storage, and after engine changes.
export function tidy(s) {
  const num = (x, lo, hi, d) => Number.isFinite(+x) && x !== null && x !== '' ? Math.min(hi, Math.max(lo, +x)) : d;
  const engine = ENGINES[s.engine] ? s.engine : 'coaler', completed = Math.round(num(s.completed, 0, 12, 0));
  const r = { engine, completed, biome: BIOMES[s.biome] ? s.biome : 'meadows', players: Math.round(num(s.players, 1, 4, 4)),
    station: Math.round(num(s.station, 1, 32, 1)), speed: num(s.speed, 0, 3, 0.1), manual: !!s.manual, trip: num(s.trip, 0, 600, 0),
    stock: Object.fromEntries(['ahead', 'tracks', 'wood', 'iron'].map(k => [k, Math.round(num(s.stock?.[k], 0, 200, 0))])) };
  r.wagons = (Array.isArray(s.wagons) ? s.wagons : []).filter(w => WAGONS[w?.type]).slice(0, maxWagons(r)).map(w => {
    const ext = [];
    for (const e of Array.isArray(w.ext) ? w.ext : [])
      if (WAGONS[w.type].fits.includes(e) && ext.length < slots(r) && !(SINGLE.includes(e) && ext.includes(e))) ext.push(e);
    return { type: w.type, level: Math.round(num(w.level, 1, 6, 1)), ext, on: w.on !== false, ...(w.type === 'compactor' && { packs: KINDS.includes(w.packs) ? w.packs : 'both' }) };
  });
  r.enginePos = ENGINES[engine].pushes ? Math.round(num(s.enginePos, 0, r.wagons.length, 0)) : 0;
  return r;
}
