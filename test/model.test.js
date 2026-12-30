import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse, speedAt, failsAt, upgrades, tidy, level, stats, maxWagons, reorder } from '../js/model.js';
import { SPEED } from '../js/data.js';

const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} is not close to ${b}`);
const w = (type, lvl = 1, ext = [], on = true) => ({ type, level: lvl, ext, on });
const train = (o = {}) => tidy({ engine: 'coaler', biome: 'meadows', players: 4, station: 10, speed: 0.237, completed: 0,
  stock: { ahead: 5, tracks: 3, wood: 3, iron: 3 }, wagons: [w('crafter', 1, ['pull']), w('storage')], ...o });

test('speed table and the wiki worked example', () => {
  assert.equal(SPEED.length, 32);
  assert.equal(speedAt('pusher', 'canyon', 10, 3), 0.376);
  assert.equal(speedAt('coaler', 'meadows', 10, 4), 0.237);
  assert.equal(speedAt('coaler', 'meadows', 33, 4), null);
});
test('level 1 Crafter is 83% busy at 0.237 m/s', () => near(analyse(train()).load, 0.8295, 0.001));
test('Crafter levels fail at stations 13, 15, 18, 22, 28, never', () => {
  const got = [1, 2, 3, 4, 5, 6].map(n => { const s = train({ wagons: [w('crafter', n, ['pull']), w('storage')] }); return failsAt(s, analyse(s).topSpeed); });
  assert.deepEqual(got, [13, 15, 18, 22, 28, null]);
});
test('refill gap by Storage level', () => {
  for (const [n, t] of [[1, 12.66], [2, 21.1], [6, 54.85]]) near(analyse(train({ wagons: [w('crafter', 1, ['pull']), w('storage', n)] })).refill.gap, t);
});
test('reserve: 21s and 46s', () => { const r = analyse(train()).reserve; near(r.lay, 21.1); near(r.gather, 46.41); });
test('reserve when the Crafter is too slow, against a step-by-step simulation', () => {
  const s = train({ speed: 0.6, stock: { ahead: 3, tracks: 0, wood: 10, iron: 10 } });
  let rail = 3, left = 10, t = 0; const dt = 0.001;
  while (rail > 0) { const c = Math.min(left, dt / 3.5); left -= c; rail += c - 0.6 * dt; t += dt; }
  near(analyse(s).reserve.gather, t, 0.05);
});
test('Dynamite adds iron, and drains Storage only with Storage-Pull', () => {
  const a = analyse(train({ wagons: [w('crafter', 1, ['pull']), w('storage'), w('dynamite')] }));
  near(a.need.iron, 0.262, 1e-6); near(a.need.wood, 0.237, 1e-6); near(a.refill.gap, 12.66);
  const b = analyse(train({ wagons: [w('crafter', 1, ['pull']), w('storage'), w('dynamite', 1, ['pull'])] }));
  near(b.refill.gap, 3 / 0.262); assert.equal(b.refill.item, 'iron');
  near(analyse(train({ wagons: [w('crafter', 1, ['pull']), w('storage'), w('dynamite', 1, ['pull'], false)] })).need.iron, 0.237, 1e-6);
});
test('water: wiki example (Tank 30s, engine 60s, always-active wagon with 2 Hydrocharge)', () => {
  const f = analyse(train({ wagons: [w('tank'), w('dynamite', 1, ['hydro', 'hydro'])] })).water;
  near(f.tankTime, 10); near(f.first.at, 33); near(f.fires[1].at, 70);
});
test('Hydrocharged Crafter heats only while crafting', () => {
  const a = analyse(train({ wagons: [w('crafter', 1, ['pull', 'hydro']), w('storage')] }));
  near(a.water.heat, 1 + 0.237 * 2.3, 1e-6);
});
test('levels above 6 and Pusher range', () => {
  const s = train({ engine: 'pusher', enginePos: 1, wagons: [w('crafter', 6, ['pull', 'super']), w('storage'), w('dynamite')] });
  assert.deepEqual([0, 1, 2].map(i => level(s, i)), [9, 3, 1]);
  near(stats(s, 0).time, 0.2);
});
test('limits: Crafter, Storage only when the player gives a trip time, otherwise gathering', () => {
  assert.equal(analyse(train({ speed: 0.3 })).limit.kind, 'crafter');
  assert.equal(analyse(train({ trip: 25 })).limit.kind, 'storage');
  assert.equal(analyse(train()).limit.kind, 'ask');
  assert.equal(analyse(train({ trip: 10 })).limit.kind, 'gathering');
  assert.equal(analyse(train({ wagons: [] })).limit.kind, 'nocrafter');
  assert.equal(analyse(train({ wagons: [w('crafter')] })).limit.kind, 'nostorage');
});
test('upgrades have a gain and a cost, and tidy rejects bad input', () => {
  const u = upgrades(train());
  assert.ok(u.length > 5 && u.every(x => x.gain > 0 && x.cost > 0));
  assert.deepEqual(new Set(u.map(x => x.kind)), new Set(['speed', 'refill', 'water']));
  const t = tidy({ engine: 'nope', wagons: [w('storage', 99, ['hydro', 'pull', 'super', 'super', 'super', 'super']), { type: 'x' }], speed: 'abc' });
  assert.deepEqual(t.wagons, [{ type: 'storage', level: 6, ext: ['super', 'super', 'super'], on: true }]);
  assert.equal(maxWagons(tidy({ engine: 'spectral', completed: 5 })), 5);
});
test('reorder moves wagons, and the Pusher engine among them', () => {
  const list = ['crafter', 'storage', 'tank'].map(x => w(x));
  const names = r => r.wagons.map(x => x.type).join();
  assert.equal(names(reorder(train({ wagons: list }), 1, 3)), 'storage,tank,crafter'); // place 0 is the engine
  assert.equal(names(reorder(train({ wagons: list }), 3, 1)), 'tank,crafter,storage');
  const r = reorder(train({ engine: 'pusher', enginePos: 0, wagons: list }), 0, 2);
  assert.equal(names(r), 'crafter,storage,tank'); assert.equal(r.enginePos, 2);
});
test('a maxed Crafter with a level 1 Storage is held back by Storage', () => {
  const at = (lvl, size, trip, speed = 0.237) => analyse(train({ trip, speed, wagons: [w('crafter', lvl, ['pull']), w('storage', size)] }));
  const a = at(6, 1, 25);
  assert.equal(a.limit.kind, 'storage'); near(a.topSpeed, 3 / 25, 1e-9); near(a.crossover, 1.5, 1e-9);
  near(at(1, 1, 25).topSpeed, a.topSpeed, 1e-9); // upgrading the Crafter changes nothing
  assert.equal(at(6, 6, 25).limit.kind, 'gathering');
  assert.equal(at(1, 6, 25, 0.4).limit.kind, 'crafter'); // both could fail: the lower one is named
});
test('Storage top speed matches a simulation with drop-offs', () => {
  const run = v => { let s = 3, out = 0, buffer = 3, dt = 0.01; // buffer stands for finished track
    for (let t = 0; t < 4000; t += dt) { if (Math.floor(t / 25) !== Math.floor((t - dt) / 25)) s = 3; const m = Math.min(s, dt / 0.5, 3 - buffer + v * dt); s -= m; buffer += m - v * dt; if (buffer < 0) out = 1; if (out) return false; } return true; };
  assert.ok(run(0.119)); assert.ok(!run(0.125));
});
test('losing Storage-Pull is reported as unfed, not as a slow Crafter', () => {
  assert.equal(analyse(train({ wagons: [w('crafter', 6, ['hydro', 'super']), w('storage')] })).limit.kind, 'hand');
});
test('with Storage in the way, only Storage upgrades raise top speed', () => {
  const u = upgrades(train({ trip: 25, wagons: [w('crafter', 5, ['pull']), w('storage')] })).filter(x => x.kind === 'speed');
  assert.ok(u.length && u.every(x => x.label.includes('Storage')));
});
test('everything has a description', async () => {
  const { WAGON_INFO, EXTENSION_INFO, ENGINE_INFO } = await import('../js/info.js');
  const { WAGONS, EXTENSIONS, ENGINES } = await import('../js/data.js');
  for (const [a, b] of [[WAGONS, WAGON_INFO], [EXTENSIONS, EXTENSION_INFO], [ENGINES, ENGINE_INFO]]) assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort());
});
const packed = (o = {}, packs = 'both', ext = ['push'], lvl = 1) => train({ ...o, wagons: [w('crafter', o.crafter ?? 1, ['pull']), w('storage'), { ...w('compactor', lvl, ext), packs }] });
test('a connected Compactor makes Storage last 5 times as long', () => {
  const plain = analyse(train()).refill.gap;
  near(analyse(packed()).refill.gap, 5 * plain, 1e-9);
  near(analyse(packed({}, 'both', [])).refill.gap, plain, 1e-9); // not connected
  near(analyse(packed({}, 'iron')).refill.gap, plain, 1e-9); // wood still runs out
  assert.equal(analyse(packed({}, 'iron')).refill.item, 'wood');
  near(analyse(train({ wagons: [w('crafter', 1, ['pull']), w('compactor'), w('storage', 1, ['front'])] })).refill.gap, 5 * plain, 1e-9);
});
test('a Compactor fixes a Storage bottleneck, but not a slow Crafter', () => {
  assert.equal(analyse(train({ trip: 25 })).limit.kind, 'storage');
  assert.equal(analyse(packed({ trip: 25 })).limit.kind, 'gathering');
  near(analyse(packed({ trip: 25 })).topSpeed, 1 / 3.5, 1e-9);
  assert.equal(analyse(packed({ trip: 25, speed: 0.35 })).limit.kind, 'crafter');
});
test('a Compactor has its own top speed: 5 pieces per 6s, shared by wood and iron', () => {
  near(analyse(packed({ trip: 25, crafter: 6 })).topSpeed, 5 / 6 / 2, 1e-9);
  near(analyse(packed({ trip: 60, crafter: 6 })).topSpeed, 15 / 60, 1e-9); // here size is the limit
  assert.equal(analyse(packed({ crafter: 6, speed: 0.42 })).refill.slow, true);
  assert.equal(analyse(packed({ crafter: 6, speed: 0.41 })).refill.slow, false);
  assert.ok(upgrades(packed({ trip: 25, crafter: 6 })).some(x => x.kind === 'speed' && x.label === 'Compactor to level 2'));
});
test('"runs dry before the next drop-off" and "top speed too low" always agree', () => {
  for (const packs of ['both', 'wood', 'iron']) for (const lvl of [1, 3, 6]) for (const dyn of [false, true]) for (let v = 0.05; v < 1.6; v += 0.0371) for (const trip of [3, 11, 25, 70]) {
    const s = packed({ trip, speed: v, crafter: 6 }, packs, ['push'], lvl);
    if (dyn) s.wagons.push(w('dynamite', 1, ['pull']));
    const a = analyse(s);
    assert.equal(a.refill.gap >= trip, a.storageTop >= v, JSON.stringify({ packs, lvl, dyn, v, trip }));
  }
});
test('compressed Storage matches a simulation with drop-offs', () => {
  const run = v => { // full of 3 compressed pieces of each every 60s, each opened into 5
    const dt = 0.01; let wood = 15, iron = 15, buffer = 3;
    for (let k = 0; k < 400000; k++) { if (k && k % 6000 === 0) wood = iron = 15; const m = Math.min(wood, iron, dt / 0.5, 3 - buffer + v * dt); wood -= m; iron -= m; buffer += m - v * dt; if (buffer < -1e-9) return false; }
    return true; };
  assert.ok(run(0.249)); assert.ok(!run(0.256));
});
test('tidy keeps what a Compactor compresses', () => {
  assert.equal(packed({}, 'iron').wagons[2].packs, 'iron');
  assert.equal(tidy({ wagons: [w('compactor')] }).wagons[0].packs, 'both');
});
test('network: V, S and D for each step', async () => {
  const { network } = await import('../js/model.js');
  const rows = s => Object.fromEntries(network(s, analyse(s)).rows.map(r => [r.id, r]));
  let r = rows(train({ trip: 25 }));
  near(r.crafter.V, 1, 1e-9); near(r.crafter.D, 3.5, 1e-9); near(r.storage.V, 1 / 3, 1e-9); near(r.storage.D, 25 / 3, 1e-9);
  r = rows(packed({ trip: 25 }));
  near(r.storage.V, 1 / 15, 1e-9); near(r.compactor.V, 0.4, 1e-9); near(r.compactor.S, 6, 1e-9);
  r = rows(train());
  assert.equal(r.storage.S, null); assert.equal(r.storage.top, null);
  assert.equal(network(train({ speed: 0 }), analyse(train({ speed: 0 }))), null);
});
test('network: the bottleneck row always has the top speed shown at the top of the page', async () => {
  const { network } = await import('../js/model.js');
  for (const packs of ['none', 'both', 'iron']) for (const crafter of [1, 6]) for (const lvl of [1, 6]) for (const trip of [3, 11, 25, 70]) for (const v of [0.1, 0.45, 1]) for (const extra of [[], ['dynamite'], ['braketrack']]) {
    const s = packs === 'none' ? train({ trip, speed: v, wagons: [w('crafter', crafter, ['pull']), w('storage')] }) : packed({ trip, speed: v, crafter }, packs, ['push'], lvl);
    for (const x of extra) s.wagons.push(w(x, 1, x === 'dynamite' ? ['pull'] : []));
    const a = analyse(s), g = network(s, a), hot = g.rows.find(r => r.id === g.slowest), at = JSON.stringify({ packs, crafter, lvl, trip, v, extra });
    assert.ok(Math.abs(hot.top - a.topSpeed) < 1e-9, at);
    if (!extra.length) for (const r of g.rows) assert.ok(Math.abs(r.top * r.D - 1) < 1e-9, `${r.id} ${at}`); // X max = 1 / D
    if (!extra.length) assert.ok(g.rows.every(r => r.D <= hot.D + 1e-9), at); // and the biggest D is the bottleneck
    for (const r of g.rows) assert.equal(r.busy > 1 + 1e-9, r.top < v - 1e-9, `${r.id} ${at}`);
  }
});
test('network: a connected Compactor is always present, either in the route or skipped', async () => {
  const { network } = await import('../js/model.js');
  let skipped = 0;
  for (const trip of [0, 3, 6, 7, 25]) for (const speed of [0.1, 0.45, 0.6]) for (const lvl of [1, 2, 6]) {
    const s = packed({ trip, speed, crafter: 6 }, 'both', ['push'], lvl), g = network(s, analyse(s));
    assert.equal(g.rows.some(r => r.id === 'compactor') + (g.around !== null), 1);
    if (g.around) { skipped++; if (trip) assert.ok(g.around.top <= g.rows[0].top + 1e-9); }
  }
  assert.ok(skipped > 0);
  const s = packed({}, 'both', []); assert.equal(network(s, analyse(s)).around, null);
});
test('network: a Compactor is skipped only when it would lower the top speed', async () => {
  const { network } = await import('../js/model.js');
  const at = crafter => { const s = packed({ trip: 6, crafter }, 'both', ['push'], 2); return { a: analyse(s), g: network(s, analyse(s)) }; };
  const slow = at(1), fast = at(6);
  assert.equal(slow.g.around, null); near(slow.a.topSpeed, 1 / 3.5, 1e-9); assert.equal(slow.g.slowest, 'crafter');
  assert.ok(fast.g.around); near(fast.a.topSpeed, 0.5, 1e-9);
});
