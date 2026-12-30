import { WAGONS, ENGINES, BIOMES, EXTENSIONS, SINGLE } from './data.js';
import { analyse, upgrades, failsAt, speedAt, tidy, slots, maxWagons, level, trainOrder, reorder, stats, packsInto, network } from './model.js';
import { WAGON_INFO, EXTENSION_INFO, ENGINE_INFO } from './info.js';
import { drawScene, LEVEL_COLOURS, STEP_PX, compactScreen } from './scene.js';

const $ = id => document.getElementById(id);
const w = (type, lvl = 1, ext = [], on = true) => ({ type, level: lvl, ext, on });
const base = { engine: 'coaler', biome: 'meadows', players: 4, station: 10, speed: 0.237, completed: 0, trip: 0, stock: { ahead: 5, tracks: 3, wood: 3, iron: 3 } };
const PRESETS = {
  'First upgrades': { ...base, wagons: [w('crafter', 1, ['pull']), w('storage'), w('dynamite', 1, ['pull']), w('tank')] },
  'Starting train': { ...base, station: 1, speed: 0.1, stock: { ahead: 3, tracks: 0, wood: 0, iron: 0 }, wagons: [w('crafter', 1, ['pull']), w('storage')] },
  'Collector build': { ...base, station: 17, speed: 0.413, completed: 1, wagons: [w('crafter', 3, ['pull', 'speed']), w('storage', 3, ['stack']), w('collector', 2, ['pull', 'push']), w('dynamite', 1, ['pull']), w('tank', 2)] },
  'Hydrocharged and fast': { ...base, biome: 'island', station: 24, speed: 0.906, completed: 3, stock: { ahead: 6, tracks: 10, wood: 13, iron: 13 }, wagons: [w('crafter', 5, ['pull', 'hydro', 'hydro']), w('storage', 5, ['stack', 'super']), w('collector', 4, ['pull', 'push', 'hydro']), w('dynamite', 3, ['pull', 'speed']), w('dynamite', 3, ['pull']), w('tank', 4)] },
};

const KEY = 'unrailed-planner-1';
let state, selected = 0, past = [];
let tab = 'build', panel = 'wagon'; // panel: what the Build tab shows, one of wagon, new, engine
let before = null; // the four main numbers before the last change

// ---------- formatting ----------
const num = (x, d = 2) => Number.isFinite(x) ? x.toFixed(d) : 'no limit';
const secs = x => !Number.isFinite(x) ? 'No limit' : x >= 120 ? `${Math.floor(Math.round(x) / 60)}m ${Math.round(x) % 60}s` : x < 10 ? `${x.toFixed(1)}s` : `${Math.round(x)}s`;
const pct = x => Number.isFinite(x) ? `${Math.round(x * 100)}%` : 'No limit';
const every = rate => rate > 0 ? secs(1 / rate) : 'never';
const options = (list, value) => list.map(([v, t, off]) => `<option value="${v}"${v === value ? ' selected' : ''}${off ? ' disabled' : ''}>${t}</option>`).join('');

// Game icons, from the wiki. Decorative: the name is always written beside them.
const ico = (name, size = 32) => `<img class="ico" src="img/${name}.png" alt="" width="${size}" height="${size}">`;

// ---------- MathML ----------
const mi = x => `<mi>${x}</mi>`, mn = x => `<mn>${x}</mn>`, mo = x => `<mo>${x}</mo>`, mt = x => `<mtext>${x}</mtext>`;
const frac = (a, b) => `<mfrac><mrow>${a}</mrow><mrow>${b}</mrow></mfrac>`, sub = (a, b) => `<msub>${mi(a)}<mrow>${mt(b)}</mrow></msub>`;
const math = (...x) => `<math display="block">${x.join('')}</math>`;

// ---------- state ----------
function commit(change, note = true) {
  if (note) past = [...past.slice(-49), state];
  before = figures(analyse(state), state);
  const next = structuredClone(state);
  change(next);
  state = tidy(next);
  selected = state.wagons.length ? Math.min(selected, state.wagons.length - 1) : -1;
  save(); render();
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private window */ } }
function lookup(s) {
  const v = speedAt(s.engine, s.biome, s.station, s.players);
  if (v !== null) { s.speed = v; s.manual = false; }
}

// ---------- drawing ----------
let hideTip = () => {};
function render() {
  hideTip();
  const a = analyse(state), focus = document.activeElement?.id;
  const host = $('scene'), left = host.scrollLeft, first = !host.firstChild;
  if (!state.wagons.length && panel === 'wagon') panel = 'new';
  if (panel === 'new' && state.wagons.length >= maxWagons(state)) panel = 'wagon';
  drawScene(host, state, a, panel === 'wagon' ? selected : panel);
  host.scrollLeft = left;
  if (first) reveal();
  layout(); controls(); editor(a); verdict(a); loads(a); needs(a); shop(a); diagram(a); laws(a);
  if (focus && document.activeElement?.id !== focus) $(focus)?.focus({ preventScroll: true });
}

// Show the chosen tab, and the chosen panel inside Build.
const TABS = ['build', 'buy', 'maths', 'run'];
function layout() {
  for (const t of TABS) {
    $(t).hidden = t !== tab;
    $(`tab-${t}`).setAttribute('aria-selected', t === tab); $(`tab-${t}`).tabIndex = t === tab ? 0 : -1;
  }
  $('editor').hidden = panel !== 'wagon'; $('adding').hidden = panel !== 'new'; $('motor').hidden = panel !== 'engine';
  $('cancel').hidden = !state.wagons.length;
}
function open(nextTab, nextPanel = panel) {
  const moved = nextTab !== tab || nextPanel !== panel, pinned = $('top').offsetTop;
  tab = nextTab; panel = nextPanel; render();
  if (moved && scrollY > pinned) scrollTo(0, pinned); // start the new panel at its top, with the train still pinned
}

// Scroll the scene so the selected wagon is in the middle.
function reveal() {
  const host = $('scene'), g = $(`wagon-${panel === 'engine' ? 'engine' : selected}`);
  if (!g) return;
  const a = g.getBoundingClientRect(), b = host.getBoundingClientRect();
  host.scrollLeft += a.left + a.width / 2 - b.left - b.width / 2;
}

function controls() {
  const set = (id, v) => { if (document.activeElement !== $(id)) $(id).value = v; };
  for (const b of $('engines').children) b.setAttribute('aria-pressed', b.dataset.engine === state.engine);
  $('engineinfo').textContent = ENGINE_INFO[state.engine];
  $('biome').value = state.biome; $('players').value = state.players;
  set('completed', state.completed); set('station', state.station); set('speed', state.speed); set('trip', state.trip || '');
  for (const k of ['ahead', 'tracks', 'wood', 'iron']) set(k, state.stock[k]);
  const max = maxWagons(state), n = state.wagons.length;
  for (const b of $('add').querySelectorAll('button')) b.setAttribute('aria-disabled', n >= max);
  $('biomepic').src = `img/biome-${state.biome}.png`;
  $('room').textContent = `${n} of ${max} wagon spaces used`;
  $('undo').disabled = !past.length;
  $('speednote').textContent = state.manual ? 'Using the speed you typed. Change anything here to look it up instead.'
    : speedAt(state.engine, state.biome, state.station, state.players) === null ? 'The published speeds stop before this station. Type the speed at the top.' : 'Using the published speed for this station.';
}

// The numbers for one wagon, as [label, value] pairs.
function factsOf(t, r) {
  return [r.time && (t.burns ? [`Burns 1 ${t.uses} every`, secs(r.time)] : ['Makes one every', r.time < 10 ? `${num(r.time)}s` : secs(r.time)]),
    r.out && ['Holds finished tracks', r.out], r.size && ['Holds of each wood and iron', r.size],
    r.rate && ['Handles per second', num(r.rate)], r.water && ['Water', `${Math.round(r.water)}s`]].filter(Boolean);
}
const factList = list => `<dl class="facts">${list.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

// Why an extension can't go on the selected wagon right now, or ''.
function blocked(e) {
  const wagon = state.wagons[selected];
  if (SINGLE.includes(e) && wagon.ext.includes(e)) return 'Already fitted. A second one does nothing.';
  return wagon.ext.length >= slots(state) ? 'No free slot. Remove one first.' : '';
}

// ---------- info on hover or keyboard focus ----------
function tipFor(key) {
  const [kind, id] = key.split(':');
  const head = (pic, name) => `<b>${ico(pic, 40)}${name}</b>`;
  if (kind === 'fig') { const f = figures(analyse(state), state)[+id]; return `<b>${f.title}</b><p>${f.sub}.</p>`; }
  if (kind === 'engine') { const e = id || state.engine; return `${head('engine-' + e, ENGINES[e].name)}<p>${ENGINE_INFO[e]}</p>`; }
  if (kind === 'wagon') { // one on the train
    const i = +id, w = state.wagons[i], t = WAGONS[w.type], n = level(state, i);
    return `${head(w.type, t.name)}<p>${WAGON_INFO[w.type]}</p>${factList([['Level', n > w.level ? `${w.level}, works as ${n}` : w.level], ...factsOf(t, stats(state, i))])}${w.ext.length ? `<p>Has ${w.ext.map(e => EXTENSIONS[e]).join(', ')}</p>` : ''}`;
  }
  if (kind === 'type') { // one you could add
    const t = WAGONS[id], at = lvl => factsOf(t, stats({ ...state, engine: 'coaler', wagons: [w(id, lvl)] }, 0)), a = at(1), b = at(6);
    const full = state.wagons.length >= maxWagons(state) ? '<p class="why">Your train is full. Remove a wagon first.</p>' : '';
    return `${head(id, t.name)}<p>${WAGON_INFO[id]}</p>${factList(a.map(([k, v], x) => [k, v === b[x][1] ? v : `${v} → ${b[x][1]}`]))}${a.some(([, v], x) => v !== b[x][1]) ? '<p class="key">Level 1 → level 6</p>' : ''}${full}`;
  }
  // An extension, with what it would change on the selected wagon.
  const wagon = kind === 'ext' ? state.wagons[selected] : null, t = WAGONS[wagon?.type];
  let change = '';
  if (wagon && t.fits.includes(id) && !blocked(id)) {
    const next = { ...state, wagons: state.wagons.map((x, k) => k === selected ? { ...x, ext: [...x.ext, id] } : x) };
    const a = factsOf(t, stats(state, selected)), b = factsOf(t, stats(next, selected)), from = level(state, selected), to = level(next, selected);
    const rows = [...(from !== to ? [['Works as level', `${from} → ${to}`]] : []), ...a.flatMap(([k, v], x) => v === b[x][1] ? [] : [[k, `${v} → ${b[x][1]}`]])];
    if (rows.length) change = `<p class="key">On this ${t.name}</p>${factList(rows)}`;
  }
  return `${head('ext-' + id, EXTENSIONS[id])}<p>${EXTENSION_INFO[id]}</p>${change}${wagon && blocked(id) ? `<p class="why">${blocked(id)}</p>` : ''}`;
}
function tips() {
  const tip = $('tip');
  let on = null, spot = null;
  const hide = () => { on?.removeAttribute('aria-describedby'); on = null; tip.hidden = true; preview(null); };
  const show = el => {
    if (el === on) return;
    hide();
    if (!el || document.querySelector('.dragging')) return;
    on = el;
    tip.innerHTML = tipFor(el.dataset.tip);
    tip.hidden = false;
    preview(wouldBe(el.dataset.tip));
    el.setAttribute('aria-describedby', 'tip');
    const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect(), W = document.documentElement.clientWidth;
    spot = r;
    // Never cover the pinned train and numbers when describing something below them.
    const roof = el.closest('main') && getComputedStyle($('top')).position === 'sticky' ? $('top').getBoundingClientRect().bottom + 6 : 8;
    const above = r.top - t.height - 10, below = r.bottom + 10, fits = below + t.height <= innerHeight - 8;
    const beside = above < roof && !fits; // no room above or below: sit next to it
    tip.style.left = `${Math.max(8, Math.min(W - t.width - 8, !beside ? r.left + r.width / 2 - t.width / 2 : r.right + t.width + 18 <= W ? r.right + 10 : r.left - t.width - 10))}px`;
    tip.style.top = `${above >= roof ? above : fits ? below : Math.max(roof, innerHeight - t.height - 8)}px`;
  };
  const find = e => e.target.closest?.('[data-tip]') ?? null;
  document.addEventListener('pointerover', e => { if (e.pointerType === 'mouse' && !e.buttons) show(find(e)); });
  document.addEventListener('pointerdown', hide, true);
  document.addEventListener('focusin', e => { if (e.target.matches?.(':focus-visible')) show(find(e)); });
  document.addEventListener('focusout', hide);
  document.addEventListener('click', e => { const el = e.target.closest?.('[data-tap]'); if (el) show(el); }); // for touch screens
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
  addEventListener('scroll', () => { // close only if the thing it describes moved
    if (!on) return;
    const r = on.getBoundingClientRect();
    if (Math.abs(r.top - spot.top) > 2 || Math.abs(r.left - spot.left) > 2) hide();
  }, true);
  return hide;
}

function editor(a) {
  const box = $('editor'), wagon = state.wagons[selected];
  if (!wagon) { box.innerHTML = '<p>No wagons yet. Add a Crafter and a Storage to begin.</p>'; return; }
  const t = WAGONS[wagon.type], real = level(state, selected), n = slots(state), r = a.all[selected];
  const facts = factsOf(t, r);
  const pusher = ENGINES[state.engine].pushes, empty = Math.max(0, n - wagon.ext.length);
  box.innerHTML = `<div class="card">
    <h2>${ico(wagon.type, 56)}<span>${t.name}</span></h2>
    <p class="hint">${WAGON_INFO[wagon.type]}</p>
    <div class="levels" role="group" aria-label="Level">${[1, 2, 3, 4, 5, 6].map(k => `<button type="button" id="lvl-${k}" data-level="${k}" aria-label="Level ${k}" aria-pressed="${k === wagon.level}" style="--c:${LEVEL_COLOURS[k - 1]}">${k}</button>`).join('')}</div>
    ${real > wagon.level ? `<p class="hint">Works as level ${real} with its boosts.</p>` : ''}
    ${facts.length ? factList(facts) : '<p class="hint">This one doesn\'t change the numbers yet.</p>'}
    ${wagon.type === 'compactor' ? compactor(a, wagon) : ''}
    ${t.uses ? `<label class="check"><input type="checkbox" id="on"${wagon.on ? ' checked' : ''}>Always running, using ${t.uses === 'track' ? 'tracks' : t.uses}</label>` : ''}
    <div class="acts">
      <button id="back" type="button"${selected >= state.wagons.length - 1 ? ' disabled' : ''}>Move back</button>
      <button id="fwd" type="button"${selected <= 0 ? ' disabled' : ''}>Move forward</button>
      <button id="remove" type="button">Remove</button>
      ${pusher ? '<button id="pushhere" type="button">Put engine in front</button>' : ''}
    </div>
    ${t.note ? `<p class="hint">${t.note}</p>` : ''}</div>
  <div><h3>Extensions <span class="hint">${wagon.ext.length} of ${n} used</span></h3>
    <ul class="fitted">${wagon.ext.map((e, k) => `<li><button type="button" class="chip" id="fitted-${k}" data-tip="buy:${e}" data-tap>${ico('ext-' + e)}${EXTENSIONS[e]}</button><button type="button" class="x" id="unfit-${k}" data-unfit="${k}" aria-label="Remove ${EXTENSIONS[e]}"><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 2L12 12M12 2L2 12"/></svg></button></li>`).join('')}${'<li class="empty">Empty slot</li>'.repeat(empty)}</ul>
    <div class="exts picks" role="group" aria-label="Add an extension">${t.fits.map(e => `<button type="button" id="fit-${e}" data-fit="${e}" data-tip="ext:${e}"${blocked(e) ? ' aria-disabled="true"' : ''}>${ico('ext-' + e)}${EXTENSIONS[e]}</button>`).join('')}</div></div>`;
}

// What the Compactor squeezes, and what that does to Storage right now.
function compactor(a, wagon) {
  const to = packsInto(state, selected), r = a.refills.find(x => x.i === to);
  const says = to === null ? '<b>Not connected to Storage, so it changes nothing yet.</b> Add Storage-Push, or put a Storage with Front-Pull right behind it.'
    : !r.rate ? 'Nothing pulls from that Storage, so there\'s nothing to help with yet.'
    : r.slow ? `<b>Too slow at this speed.</b> It would need to be ${pct(r.packLoad)} busy, so Storage is counted as holding normal pieces.`
    : !r.packed.includes(r.item) ? `<b>${r.item === 'iron' ? 'Iron' : 'Wood'} still runs out after ${secs(r.gap)}</b>, because it isn't compressed.`
    : `<b>A full Storage now lasts ${secs(r.gap)}.</b> You still have to gather just as much, but in fewer trips.`;
  return `<div class="row"><label for="packs">Compresses</label><select id="packs">${options([['both', 'Wood and iron'], ['wood', 'Only wood'], ['iron', 'Only iron']], wagon.packs ?? 'both')}</select></div>
    <p class="hint" id="packsays">${says}</p>`;
}
// "3 iron", or "3 compressed iron, worth 15"
const holds = r => {
  const one = k => r.packed.includes(k) ? `${r.size} compressed ${k}` : `${r.size} ${k}`;
  return r.both ? `It holds ${one('wood')} and ${one('iron')}${r.packed.length === 2 ? `, worth ${r.units} each` : ''}`
    : `It holds ${one(r.item)}${r.packed.includes(r.item) ? `, worth ${r.units}` : ''}. That runs out first`;
};

const fresh = type => w(type, 1, type === 'crafter' ? ['pull'] : []);

// The four numbers that stay in view. Bigger is better for all of them.
function figures(a, s) {
  const gap = a.refill?.gap, f = a.water.first, fail = failsAt(s, a.topSpeed), kind = a.limit.kind;
  const where = fail === null ? 'Enough for every published station' : fail === 1 ? 'Too slow from station 1' : `Lasts through station ${fail - 1} in ${BIOMES[s.biome].name}`;
  return [
    { pic: 'speed', title: a.storageTop === null && gap !== undefined ? 'Top speed if stocked' : 'Top speed', n: a.topSpeed, text: num(a.topSpeed, 3), unit: 'm/s', bad: kind === 'crafter' || kind === 'storage',
      sub: a.storageTop === null ? 'This is the Crafter\'s limit only. Storage\'s depends on your seconds between drop-offs' : `${a.storageTop < a.crafterTop ? `Held back by ${a.cap.by === 'compactor' ? 'the Compactor' : 'Storage'}` : 'Held back by the Crafter'}. ${where}` },
    { pic: 'storage', title: 'Refill Storage every', n: gap ?? 0, text: gap === undefined ? 'None' : secs(gap), bad: kind === 'storage',
      sub: gap === undefined ? 'There is no Storage on this train' : !Number.isFinite(gap) ? 'Nothing pulls from Storage' : `The longest you can leave Storage. ${holds(a.refill)}` },
    { pic: 'track', title: 'Track runs out in', n: a.reserve.gather, text: secs(a.reserve.gather), sub: `How long you last if everyone stops gathering, or ${secs(a.reserve.lay)} if nobody lays track either. Set what you have in My run` },
    { pic: 'fire', title: 'First fire in', n: f.at, text: secs(f.at), sub: `If nobody refills water. ${f.name} burns first` },
  ];
}

function verdict(a) {
  const s = state, L = a.limit, gap = a.refill?.gap, d = a.need;
  const [head, why] = {
    nocrafter: ['Nothing makes track', 'Add a Crafter to your train.'],
    nostorage: ['Nothing holds your wood and iron', 'Add a Storage, or someone has to feed the Crafter by hand.'],
    hand: ['The Crafter needs feeding by hand', 'Give it Storage-Pull so it can take wood and iron from Storage.'],
    crafter: ['Your Crafter is too slow', `It makes ${num(a.craftRate, 3)} tracks a second and you need ${num(a.tracks, 3)}.`],
    storage: ['Your Storage is too small', `It runs dry after ${secs(gap)}, but you drop off every ${secs(s.trip)}.${a.refill?.slow ? ' Your Compactor is too slow to help.' : ''}`],
    ask: [`Your Storage runs dry in ${secs(gap)}`, 'If you drop off less often than that, it\'s your bottleneck. Enter your seconds between drop-offs at the top.'],
    gathering: ['Your train keeps up', `Gathering is the limit. Bring 1 wood every ${every(d.wood)} and 1 iron every ${every(d.iron)}.`],
  }[L.kind];
  if ($('headline').textContent !== head) $('headline').textContent = head;
  if ($('reason').textContent !== why) $('reason').textContent = why;
  $('figures').innerHTML = figures(a, s).map((f, k) => `<button type="button" id="fig-${k}" class="fig${f.bad ? ' bad' : ''}" data-tip="fig:${k}" data-tap><span>${ico(f.pic, 22)}${f.title}</span><b>${f.text}${f.unit ? `<i> ${f.unit}</i>` : ''}</b><small></small></button>`).join('');
  preview(null);
}

// The line under each number: what it was before the last change, or what it would become.
const trend = (from, to) => Math.abs(to - from) < 1e-9 || from === to ? '' : to > from ? 'up' : 'down';
function preview(next) {
  if (!$('fig-0')) return;
  const now = figures(analyse(state), state), then = next && figures(analyse(next), next);
  now.forEach((f, k) => {
    const el = $(`fig-${k}`).querySelector('small'), was = before?.[k];
    const way = then ? trend(f.n, then[k].n) : was ? trend(was.n, f.n) : '';
    el.className = way; el.textContent = !way || (then ?? before)[k].text === f.text ? '' : then ? `would be ${then[k].text}` : `was ${was.text}`;
  });
}
// The train after adding whatever is being pointed at, or null.
function wouldBe(key) {
  const [kind, id] = key.split(':');
  if (kind === 'type' && state.wagons.length < maxWagons(state)) return tidy({ ...state, wagons: [...state.wagons, fresh(id)] });
  if (kind === 'ext' && !blocked(id)) return tidy({ ...state, wagons: state.wagons.map((x, k) => k === selected ? { ...x, ext: [...x.ext, id] } : x) });
  if (kind === 'engine' && id && id !== state.engine) { const s = structuredClone(state); s.engine = id; if (!s.manual) lookup(s); return tidy(s); }
  return null;
}

function loads(a) {
  const bar = (pic, name, load, text) => `<div class="load${load > 1 ? ' over' : ''}"><div><span>${ico(pic)}${name}</span><b>${pct(load)}</b></div><div class="track"><i style="width:${Math.min(100, load * 100) || 0}%"></i></div><p class="hint">${text}</p></div>`;
  const c = a.crafters;
  $('loads').innerHTML = (c.length ? bar('crafter', c.length > 1 ? `Crafters (${c.length})` : 'Crafter', a.load,
    a.load > 1 ? 'Over 100% means it falls further behind every second.' : `Someone has to clear its finished tracks every ${secs(a.collect?.gap ?? Infinity)}, or it fills up.`) : '<p>No Crafter on this train.</p>')
    + (a.refill?.rate ? s_trip(a, bar) : '')
    + a.helpers.map(x => bar(x.w.type, x.t.name, x.load, { collector: 'If it picked up every item your train needs.', transformer: 'If it made all of your iron from wood.', compactor: x.to === null ? 'Not connected to Storage, so it changes nothing yet.' : x.load > 1 ? 'Too slow, so Storage counts as holding normal pieces.' : 'Squeezing what other wagons take from Storage.' }[x.w.type]
      + (x.load > 1 && x.w.type !== 'compactor' ? ' Players have to cover the rest.' : ''))).join('');
}

// Storage has no speed of its own, so its load is the drop-off time against how long a stack lasts.
function s_trip(a, bar) {
  const { gap } = a.refill, t = state.trip;
  return t ? bar('storage', 'Storage', t / gap, t > gap ? `Drop-offs are ${secs(t)} apart, but a full stack lasts ${secs(gap)}.` : `A full stack lasts ${secs(gap)} and you drop off every ${secs(t)}.`)
    : `<div class="load"><div><span>${ico('storage')}Storage</span><b>Need your timing</b></div><p class="hint">It's over 100% if drop-offs are more than ${secs(gap)} apart.</p></div>`;
}

function needs(a) {
  const rows = [['Track', a.tracks, a.tracks, 'track']];
  for (const x of a.all) if (x.t.uses && x.t.uses !== 'track' && x.w.on) rows.push([x.t.name, x.t.uses === 'wood' ? 1 / x.time : 0, x.t.uses === 'iron' ? 1 / x.time : 0, x.w.type]);
  const cell = x => x ? num(x * 60, 1) : '–';
  $('needs').innerHTML = `<thead><tr><th scope="col">Per minute</th><th scope="col"><span>${ico('wood', 24)}Wood</span></th><th scope="col"><span>${ico('iron', 24)}Iron</span></th></tr></thead><tbody>${rows.map(r => `<tr><td><span>${ico(r[3])}${r[0]}</span></td><td>${cell(r[1])}</td><td>${cell(r[2])}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td>Total</td><td>${cell(a.need.wood)}</td><td>${cell(a.need.iron)}</td></tr></tfoot>`;
}

function shop(a) {
  const spare = a.crafterTop >= state.speed, held = a.storageTop !== null && a.storageTop < a.crafterTop;
  const tip = held ? 'Storage is holding you back, so Crafter upgrades add nothing yet' : spare ? `Your Crafter already handles ${num(state.speed, 3)} m/s, so this is for later` : 'Your Crafter needs this now';
  const all = upgrades(state);
  $('upgrades').innerHTML = [['speed', 'To go faster', tip, x => `${num(x.from, 3)} to ${num(x.to, 3)} m/s`],
    ['refill', 'To refill less often', 'Time a full Storage lasts', x => `${secs(x.from)} to ${secs(x.to)}`],
    ['water', 'To stay cool longer', 'Time until the first fire', x => `${secs(x.from)} to ${secs(x.to)}`]].map(([kind, title, what, show]) => {
    const list = all.filter(x => x.kind === kind).slice(0, 4);
    return `<div><h3>${ico({ speed: 'speed', refill: 'storage', water: 'water' }[kind])}${title}</h3><p class="hint">${what}</p>${list.length ? `<ol>${list.map(x => `<li><div><span data-tip="${x.icon.startsWith('ext-') ? 'buy:' + x.icon.slice(4) : 'type:' + x.icon}">${ico(x.icon)}${x.label}</span><span title="bolts">${x.cost}${ico('bolt', 24)}<span class="sr">bolts</span></span></div><div class="track" aria-hidden="true"><i style="width:${100 * x.perBolt / list[0].perBolt}%"></i></div><p class="hint">${show(x)}${x.waterCost > 0.5 ? `, but fire comes ${secs(x.waterCost)} sooner` : ''}</p></li>`).join('')}</ol>` : '<p>Nothing here improves it.</p>'}</div>`;
  }).join('');
}

// ---------- the queueing network, drawn like the figures in the book (2.3 to 2.5) ----------
const E = x => `<b>E</b>[<i>${x}</i>]`;
const small = x => x < 0.9995 ? num(x, 3) : x.toFixed(x % 1 < 0.005 ? 0 : 2);
const DEVICE = { storage: 'Drop-offs at Storage', compactor: 'Compactor', crafter: 'Crafter' };

// Styling lives in the drawing itself, so it looks right even if the stylesheet is missing or out of date.
const SERIF = "font-family:'STIX Two Text','Times New Roman',serif;", TXT = `${SERIF}fill:var(--ink,#18282a);`;
const LOOK = {
  name: `${TXT}font-size:19px;text-anchor:middle`, 'name on': `${SERIF}fill:var(--redink,#b72a18);font-size:19px;font-weight:600;text-anchor:middle`,
  tag: `${SERIF}fill:var(--redink,#b72a18);font-size:17px;font-weight:600;text-anchor:middle`, val: `${TXT}font-size:17px;text-anchor:middle`,
  note: `${SERIF}fill:var(--soft,#4c5f5c);font-size:14.5px;text-anchor:middle`, flow: `${TXT}font-size:17px`,
  mu: `${TXT}font-size:21px;font-style:italic;text-anchor:middle`, sub: 'font-size:14px;font-style:normal', i: 'font-style:italic', e: 'font-weight:700',
  line: 'fill:none;stroke:var(--ink,#18282a);stroke-width:1.8', slots: 'fill:none;stroke:var(--soft,#4c5f5c);stroke-width:1', head: 'fill:var(--ink,#18282a)',
  server: 'fill:none;stroke:var(--ink,#18282a);stroke-width:1.8', 'server on': 'fill:#e2432e26;stroke:#e2432e;stroke-width:3',
};
const styled = svg => svg.replace(/class="([^"]+)"/g, (m, c) => LOOK[c] ? `${m} style="${LOOK[c]}"` : m);

// One device: an open-ended queue joined to a round server. x, y is the middle of the queue's open end.
function station(r, n, x, y, hot, tag, off) {
  const w = 92, h = 60, R = 30, k = Math.min(r.places ?? 5, 9), from = x + 20, step = (w - 20) / k, cx = x + w + R, mid = x + (w + 2 * R) / 2;
  const lines = Array.from({ length: k }, (_, q) => `M${from + q * step} ${y - h / 2}V${y + h / 2}`).join('');
  return `<g${off ? ' style="opacity:.55"' : ''}><text class="name${hot ? ' on' : ''}" x="${mid}" y="${y - 48}">${DEVICE[r.id]}${r.n > 1 ? ` (${r.n})` : ''}</text>
    <path class="slots" d="${lines}"/><path class="line" d="M${x} ${y - h / 2}H${x + w}V${y + h / 2}H${x}"/>
    <circle class="server${hot ? ' on' : ''}" cx="${cx}" cy="${y}" r="${R}"/><text class="mu" x="${cx}" y="${y + 7}">μ<tspan class="sub" dy="5">${n}</tspan></text>
    <text class="note" x="${mid}" y="${y + 54}">${r.note}</text>
    <text class="val" x="${mid}" y="${y + 80}"><tspan class="e">E</tspan>[<tspan class="i">V</tspan>] = ${small(r.V)}</text>
    <text class="val" x="${mid}" y="${y + 103}"><tspan class="e">E</tspan>[<tspan class="i">S</tspan>] = ${r.S === null ? '?' : `${+r.S.toFixed(2)} sec`}</text>
    ${hot ? `<text class="tag" x="${mid}" y="${y + 128}">${tag}</text>` : ''}</g>`;
}
const head = (x, y) => `<path class="head" d="M${x} ${y}l-11 -5v10z"/>`; // arrowhead pointing right
function figure(g, wide, tag) {
  const rows = g.around ? [g.rows[0], g.around, ...g.rows.slice(1)] : g.rows, off = r => r === g.around, dash = r => off(r) ? ' stroke-dasharray="5 5" opacity=".55"' : '';
  const n = rows.length, LEN = 152, out = `X = ${num(g.X, 3)}`;
  const text = (x, y, lines, anchor) => lines.map((l, k) => `<text class="flow" x="${x}" y="${y + k * 20}" text-anchor="${anchor}">${l}</text>`).join('');
  let body = '', W, H;
  if (wide) {
    const y = g.around ? 112 : 78, gap = 78, x0 = 196; let x = x0;
    body += text(124, y - 12, ['Wood and iron', 'from your', 'team (λ)'], 'end') + `<path class="line" d="M136 ${y}H${x - 8}"/>${head(x, y)}`;
    rows.forEach((r, k) => {
      body += station(r, k + 1, x, y, !off(r) && r.id === g.slowest, tag, off(r));
      const end = x + LEN, next = k < n - 1 ? end + gap : end + 58;
      if (off(rows[k + 1])) { // the route splits: solid over the top, dashed through the Compactor
        const back = next + LEN + gap;
        body += `<path class="line" d="M${end} ${y}H${end + 24}V${y - 80}H${back - 40}V${y}H${back - 8}"/><path class="line"${dash(rows[k + 1])} d="M${end + 24} ${y}H${next - 8}"/>${head(next, y)}`;
      } else body += off(r) ? `<path class="line"${dash(r)} d="M${end} ${y}H${next - 40}"/>${head(next, y)}` : `<path class="line" d="M${end} ${y}H${next - 8}"/>${head(next, y)}`;
      x = next;
    });
    body += text(x + 10, y - 3, ['Tracks out', out], 'start'); W = x + 116; H = y + 138;
  } else { // narrow: one device per row, with the arrow looping back like the ones in figure 2.3
    const row = 236, x = 100; W = 350; H = row * n + 22;
    body += text(8, 18, ['Wood and iron from your team (λ)'], 'start') + `<path class="line" d="M30 28V118H${x - 8}"/>${head(x, 118)}`;
    rows.forEach((r, k) => {
      const y = 118 + k * row, end = x + LEN;
      body += station(r, k + 1, x, y, !off(r) && r.id === g.slowest, tag, off(r));
      if (off(rows[k + 1])) body += `<path class="line" d="M${end} ${y}H322V${y + 146}H30V${y + 2 * row}H${x - 8}"/><path class="line"${dash(rows[k + 1])} d="M30 ${y + row}H${x - 8}"/>${head(x, y + row)}`;
      else if (off(r)) body += `<path class="line"${dash(r)} d="M${end} ${y}H322V${y + 146}H30"/>${head(x, y + row)}`;
      else if (k < n - 1) body += `<path class="line" d="M${end} ${y}H322V${y + 146}H30V${y + row}H${x - 8}"/>${head(x, y + row)}`;
      else body += `<path class="line" d="M${end} ${y}H${end + 26}"/>${head(end + 34, y)}` + text(W - 2, y + 24, ['Tracks', 'out'], 'end');
    });
  }
  return styled(`<svg viewBox="0 0 ${W} ${H}" style="display:block;width:100%;height:auto;margin:0 auto;max-width:${wide ? W * 1.15 : 420}px" role="img" aria-label="Queueing network: wood and iron arrive from your team, then pass through ${g.rows.map(r => DEVICE[r.id]).join(', then ')}, and leave as track.">${body}</svg>`);
}

function diagram(a) {
  const g = network(state, a), box = $('network');
  if (!g) { box.innerHTML = `<p>${a.crafters.length ? 'Enter a train speed to draw it.' : 'Add a Crafter to draw it.'}</p>`; return; }
  const by = id => g.rows.find(r => r.id === id), store = by('storage'), craft = by('crafter'), squeeze = by('compactor') ?? g.around, hot = by(g.slowest);
  const others = [...new Set(g.branches.storage.map(x => x.t.name))].join(', ');
  if (store) store.note = 'Items waiting to be carried';
  if (squeeze) squeeze.note = g.around ? 'Skipped, see below' : 'Items waiting to be squeezed';
  craft.note = !store ? 'Fed by hand' : store.packed.length === 2 ? `Storage: space for ${store.size} + ${store.size} compressed` : store.packed.length ? `Storage: space for ${store.size} + ${store.size}, ${store.packed[0]} compressed` : `Storage: space for ${store.size} wood, ${store.size} iron`;
  craft.places = store?.size;
  const tag = g.sure ? 'Bottleneck' : 'Slowest so far', name = g.slowest === 'storage' ? 'dropping off at Storage' : `the ${DEVICE[g.slowest]}`;
  const over = g.rows.some(r => r.busy > 1);
  const verdict = !g.sure ? (a.fedByHand ? 'Someone feeds a Crafter by hand, and that isn\'t timed here, so it could be the real bottleneck.' : 'To find the real bottleneck, enter your seconds between drop-offs at the top of the page.')
    : `The bottleneck is <b>${name}</b>. It can't support a train faster than <b>${num(hot.top, 3)}&nbsp;m/s</b>. Yours is going ${num(g.X, 3)}, ${hot.top >= g.X ? 'so it keeps up as long as your team gathers enough.' : 'so it falls behind.'}`;
  const extra = [!squeeze && a.all.some(x => x.w.type === 'compactor') && 'Your Compactor isn\'t in the diagram because it isn\'t filling the Storage your Crafter pulls from. It needs Storage-Push, and the Crafter needs Storage-Pull.', others && `${others} also takes items from Storage.`,
    g.steady && 'Some of your wagons use items at a steady rate whatever the train\'s speed, so here the fastest speed isn\'t exactly 1 ÷ <b>E</b>[<i>D</i>]. Go by the last column.',
    over && 'A real <i>ρ</i> can\'t pass 100%. Above that, the device is busy all the time and still falls behind.'].filter(Boolean);
  const skip = !g.around ? '' : `<p><b>Why the Compactor is skipped:</b> ${store.top !== null
    ? `with drop-offs every ${secs(state.trip)}, Storage alone can support ${num(store.top, 3)}&nbsp;m/s. Squeezing everything would cap you at ${num(g.around.top, 3)}&nbsp;m/s, so you'd go faster dropping items straight into Storage. ${a.refill.packed.length ? `At your speed now it still helps you make fewer trips, since a full Storage lasts ${secs(a.refill.gap)}.` : 'It\'s also too slow for your speed now.'}`
    : `at this speed it would have to be ${pct(g.around.busy)} busy, so it can't keep up.`} A higher level or Speed-Boost makes it squeeze faster.</p>`;
  box.innerHTML = `<figure>${figure(g, (box.clientWidth || document.querySelector('main').clientWidth) >= 700, tag)}
    <figcaption><b>Your train as an open queueing network.</b> Items wait in the open boxes and circles do the work. One job is one track.</figcaption></figure>
  <p class="find">${verdict}</p>${skip}
  <table class="book"><thead><tr><th scope="col">Device</th><th scope="col">${E('V')}<small>visits per track</small></th><th scope="col">${E('S')}<small>seconds per visit</small></th><th scope="col">${E('D')} = ${E('V')} · ${E('S')}<small>seconds per track</small></th><th scope="col"><i>ρ</i> = <i>X</i> · ${E('D')}<small>how busy</small></th><th scope="col">Fastest speed<small>${g.steady ? 'm/s' : `1 ÷ ${E('D')}, in m/s`}</small></th></tr></thead>
  <tbody>${[g.rows[0], g.around, ...g.rows.slice(1)].filter(Boolean).map(r => `<tr${r === hot ? ' class="hot"' : ''}${r === g.around ? ' style="opacity:.65"' : ''}><th scope="row">${DEVICE[r.id]}${r.n > 1 ? ` (${r.n})` : ''}${r === g.around ? ', skipped' : ''}</th><td>${small(r.V)}</td><td>${r.S === null ? '?' : num(r.S)}</td><td>${r.D === null ? '?' : num(r.D)}</td><td>${r.busy === null ? '?' : pct(r.busy)}</td><td>${r.top === null ? '?' : num(r.top, 3)}</td></tr>`).join('')}</tbody></table>
  ${extra.length ? `<p class="hint">${extra.join(' ')}</p>` : ''}
  <h3>What V means</h3>
  <p class="vmeans"><i>V</i> is the <b>visit ratio</b>: how many visits a device gets for each track. ${craft.V > 1.001 ? `The Crafter's is ${small(craft.V)} because Brake Track uses up extra tracks.` : 'The Crafter\'s is 1 because every track is crafted once.'}${store ? ` For drop-offs it's ${small(store.V)}, because one full Storage covers ${+(1 / store.V).toFixed(1)} tracks.` : ''}${squeeze ? ` For the Compactor it's ${small(squeeze.V)}, because each squeeze handles 5 items at once.` : ''} ${g.steady ? '' : `The device with the biggest ${E('D')} is the bottleneck${g.around ? ', not counting the skipped Compactor' : ''}.`}</p>`;
}

function laws(a) {
  const g = network(state, a), st = state.stock, W = a.water, c = a.crafters[0], out = [];
  const Ex = (x, i) => mi('𝐄') + '<mo stretchy="false">[</mo>' + (i ? sub(x, i) : mi(x)) + '<mo stretchy="false">]</mo>';
  const law = (title, where, text, ...eq) => out.push(`<div class="law"><div><h3>${title}</h3><p>${text}</p><p class="hint">${where}</p></div><div class="eq">${eq.join('')}</div></div>`);
  if (g) {
    const by = id => g.rows.find(r => r.id === id), store = by('storage'), craft = by('crafter'), hot = by(g.slowest), X = num(g.X, 3);
    if (store) law('Forced Flow Law', 'Section 6.8', `How often each device must finish a visit. Your train uses ${X} tracks a second, so this is how often Storage needs a full drop-off: <b>every ${secs(1 / (store.V * g.X))}</b>.${a.load > 1 ? ` Your Crafter is too slow to use it that fast, so in practice a full Storage lasts ${secs(a.refill.gap)}.` : ''}`,
      math(sub('X', 'drop-offs'), mo('='), Ex('V', 'drop-offs'), mo('·'), mi('X')), math(sub('X', 'drop-offs'), mo('='), mn(small(store.V)), mo('·'), mn(X), mo('='), mn(num(store.V * g.X, 3)), mt('\u00a0per sec')));
    law('Utilization Law', 'Section 6.4.3', `How busy the Crafter is: tracks it must make per second, times seconds to make one.${craft.busy > 1 ? ' This is over 100%, so it can\'t keep up. The law itself only covers devices that can.' : ''}`,
      math(sub('ρ', 'crafter'), mo('='), sub('X', 'crafter'), mo('·'), Ex('S', 'crafter')), math(sub('ρ', 'crafter'), mo('='), mn(num(a.tracks, 3)), mo('·'), mn(num(craft.S)), mo('='), mn(pct(craft.busy))));
    law('Bottleneck Law, and the speed limit it sets', 'Sections 6.10, 7.2 and 7.5', `No device can be more than 100% busy, so the biggest demand caps the whole train.${g.sure ? '' : ' This only counts the devices with known times.'}${g.steady ? ' Your steady wagons take their share first, so your limit is a little different from 1 ÷ D.' : ''} It's a ceiling: you only reach it if your team gathers enough.`,
      math(sub('ρ', 'i'), mo('='), mi('X'), mo('·'), Ex('D', 'i'), mo('≤'), mn(1), mspace(), mo('⇒'), mspace(), mi('X'), mo('≤'), frac(mn(1), sub('D', 'max'))),
      g.steady ? math(mi('X'), mo('≤'), mn(num(hot.top, 3)), mt('\u00a0m/s')) : math(mi('X'), mo('≤'), frac(mn(1), mn(num(hot.D))), mo('='), mn(num(hot.top, 3)), mt('\u00a0m/s')));
    if (st.ahead) law("Little's Law", 'Section 6.1', `If you keep ${st.ahead} track${st.ahead === 1 ? '' : 's'} laid ahead <b>on average</b>, this is how long after you lay a track the train reaches it. More track ahead means more time to react.`,
      math(Ex('N'), mo('='), mi('λ'), mo('·'), Ex('T'), mspace(), mo('⇒'), mspace(), Ex('T'), mo('='), frac(Ex('N'), mi('λ'))), math(Ex('T'), mo('='), frac(mn(st.ahead), mn(X)), mo('='), mn(secs(st.ahead / g.X))));
  }
  if (a.v) {
    const v = num(a.v, 3), simple = (st.ahead + st.tracks + a.reserve.craftable) / a.v, exact = c && Math.abs(simple - a.reserve.gather) < 1e-6;
    law('If gathering stops', 'Plain arithmetic, not from the book. Little\'s Law needs items to keep arriving', exact ? 'Tracks laid ahead, finished tracks, and the tracks your wood and iron can still make, divided by speed. This assumes other wagons stop taking wood and iron.'
      : c ? 'Your Crafter can\'t turn wood and iron into track fast enough, so the train catches up while some is still unused.' : 'Without a Crafter, only finished tracks count.',
      math(mi('time'), mo('='), exact ? frac(mi('ahead') + mo('+') + mi('finished') + mo('+') + mi('craftable'), mi('speed')) : frac(mi('ahead') + mo('+') + mi('finished'), mi('speed') + (c ? mo('−') + mi('crafting rate') : ''))),
      math(mi('time'), mo('='), exact ? frac(mn(st.ahead) + mo('+') + mn(st.tracks) + mo('+') + mn(a.reserve.craftable), mn(v)) : frac(mn(st.ahead) + mo('+') + mn(st.tracks), mn(v) + (c ? mo('−') + mn(num(a.craftRate, 3)) : '')), mo('='), mn(secs(a.reserve.gather))));
  }
  law('First fire', 'Plain arithmetic, not from the book', `Everything hot drains the shared Tank first (${Math.round(W.tank)}s of water), then its own water. Your ${W.first.name} burns first.`,
    math(mi('time'), mo('='), frac(mi('Tank'), mi('total heat')), mo('+'), frac(mi('own water'), mi('own heat'))), math(mi('time'), mo('='), frac(mn(Math.round(W.tank)), mn(num(W.heat))), mo('+'), frac(mn(W.first.cap), mn(num(W.first.heat))), mo('='), mn(secs(W.first.at))));
  $('math').innerHTML = out.join('');
}
function mspace() { return '<mspace width="0.6em"></mspace>'; }

// ---------- events ----------
function wire() {
  $('preset').innerHTML = options([['', 'Choose one'], ...Object.keys(PRESETS).map(k => [k, k])], '');
  $('engines').innerHTML = Object.entries(ENGINES).map(([k, e]) => `<button type="button" id="engine-${k}" data-engine="${k}" data-tip="engine:${k}">${ico('engine-' + k, 48)}${e.name}</button>`).join('');
  $('biome').innerHTML = options(Object.entries(BIOMES).map(([k, b]) => [k, b.name]));
  const picks = other => Object.entries(WAGONS).filter(([, t]) => (t.role === 'other') === other).map(([k, t]) => `<button type="button" id="add-${k}" data-type="${k}" data-tip="type:${k}">${ico(k, 48)}${t.name}</button>`).join('');
  $('add').innerHTML = `<div class="picks">${picks(false)}</div><h4>Not modelled yet</h4><div class="picks">${picks(true)}</div>`;

  $('preset').onchange = e => { const p = PRESETS[e.target.value]; if (p) { selected = 0; panel = 'wagon'; commit(s => Object.assign(s, structuredClone(p), { manual: false, enginePos: 0 })); reveal(); } e.target.value = ''; };
  $('undo').onclick = () => { if (past.length) { state = past.pop(); before = null; selected = Math.min(Math.max(selected, 0), state.wagons.length - 1); save(); render(); } };
  $('engines').onclick = e => { const k = e.target.closest('button')?.dataset.engine; if (k) commit(s => { s.engine = k; if (!s.manual) lookup(s); }); };
  $('cancel').onclick = () => open('build', 'wagon');
  $('tabs').onclick = e => { const t = e.target.closest('[role=tab]'); if (t) open(t.id.slice(4)); };
  $('tabs').onkeydown = e => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!step) return;
    open(TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length]); $(`tab-${tab}`).focus();
  };
  new ResizeObserver(() => { document.documentElement.style.scrollPaddingTop = `${$('top').offsetHeight + 8}px`; }).observe($('top'));
  $('add').onclick = e => { const type = e.target.closest('button')?.dataset.type; if (!type || state.wagons.length >= maxWagons(state)) return; selected = state.wagons.length; panel = 'wagon'; commit(s => s.wagons.push(fresh(type))); reveal(); };
  for (const id of ['players', 'biome', 'station']) $(id).addEventListener(id === 'station' ? 'input' : 'change', e => { if (e.target.value !== '') commit(s => { s[id] = id === 'biome' ? e.target.value : +e.target.value; lookup(s); }); });
  $('speed').oninput = e => { if (e.target.value !== '') commit(s => { s.speed = +e.target.value; s.manual = true; }); };
  $('completed').oninput = e => { if (e.target.value !== '') commit(s => { s.completed = +e.target.value; }); };
  $('trip').oninput = e => commit(s => { s.trip = +e.target.value || 0; });
  for (const k of ['ahead', 'tracks', 'wood', 'iron']) $(k).oninput = e => commit(s => { s.stock[k] = +e.target.value || 0; });
  document.addEventListener('focusout', e => { if (e.target.matches?.('input[type=number]')) setTimeout(controls); });

  $('editor').onclick = e => {
    const i = selected;
    const fit = e.target.closest('[data-fit]')?.dataset.fit, unfit = e.target.closest('[data-unfit]')?.dataset.unfit, lvl = e.target.closest('[data-level]')?.dataset.level;
    if (lvl) { commit(s => { s.wagons[i].level = +lvl; }); return; }
    if (fit) { if (!blocked(fit)) commit(s => { s.wagons[i].ext.push(fit); }); return; }
    if (unfit) { commit(s => { s.wagons[i].ext.splice(+unfit, 1); }); return; }
    if (e.target.id === 'pushhere') commit(s => { s.enginePos = i; });
    else act({ remove: 'del' }[e.target.id] ?? e.target.id, i);
  };
  $('editor').onchange = e => {
    const i = selected, t = e.target;
    if (t.id === 'packs') commit(s => { s.wagons[i].packs = t.value; });
    if (t.id === 'on') commit(s => { s.wagons[i].on = t.checked; });
  };
  const pick = e => { const b = e.target.closest?.('.sbtn'); if (b) { if (b.getAttribute('aria-disabled') !== 'true') act(b.dataset.act, +b.dataset.i, !e.detail); return true; } const g = e.target.closest?.('.wagon,.engine'); if (g) { if (g.dataset.i === 'engine') open('build', 'engine'); else { selected = +g.dataset.i; open('build', 'wagon'); }
    const p = $(`wagon-${g.dataset.i}`).getBoundingClientRect(), q = $('scene').getBoundingClientRect(); if (p.left < q.left || p.right > q.right) reveal(); return true; } };
  $('scene').onclick = e => { if (!dragged) pick(e); };
  dragging($('scene'));
  $('scene').onkeydown = e => {
    const g = e.target.closest?.('.wagon');
    if (g && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); act('del', +g.dataset.i); return; }
    if ((e.key === 'Enter' || e.key === ' ') && pick(e)) e.preventDefault(); };
  let wide = $('scene').clientWidth;
  const resized = new ResizeObserver(() => { const n = $('scene').clientWidth; if (n !== wide && !$('scene').querySelector('.dragging')) { wide = n; const a = analyse(state); drawScene($('scene'), state, a, panel === 'wagon' ? selected : panel); diagram(a); reveal(); } });
  resized.observe($('scene'));
  compactScreen.addEventListener('change', render);
}

// Drag a wagon along the train to move it. The rest slide over to show where it will land.
let dragged = false; // true just after a drag, so letting go doesn't count as a click
function dragging(host) {
  let d = null;
  const groupOf = id => host.querySelector(`.${id === 'engine' ? 'engine' : 'wagon'}[data-i="${id}"]`);
  const place = () => {
    const dx = d.x - d.x0 + host.scrollLeft - d.scroll0;
    d.g.style.transform = `translate(${dx}px,-12px)`;
    d.to = Math.max(d.first, Math.min(d.order.length - 1, d.from - Math.round(dx / STEP_PX)));
    d.order.forEach((id, k) => {
      if (k === d.from) return;
      const shift = k > d.from && k <= d.to ? 1 : k < d.from && k >= d.to ? -1 : 0;
      groupOf(id).style.transform = shift ? `translate(${shift * STEP_PX}px)` : '';
    });
  };
  const edge = () => { // scroll along when held near either end of the view
    if (!d?.on) return;
    const b = host.getBoundingClientRect(), pull = d.x < b.left + 44 ? -7 : d.x > b.right - 44 ? 7 : 0;
    if (pull) { host.scrollLeft += pull; place(); }
    requestAnimationFrame(edge);
  };
  const finish = keep => {
    if (!d) return;
    const { on, from, to, order, pointer } = d;
    d = null;
    if (!on) return;
    if (host.hasPointerCapture(pointer)) host.releasePointerCapture(pointer);
    dragged = true; setTimeout(() => { dragged = false; });
    if (keep && to !== from) {
      const r = reorder(state, from, to), id = order[from];
      selected = r.order.filter(x => x !== 'engine').indexOf(id === 'engine' ? selected : id);
      commit(s => { s.wagons = r.wagons; s.enginePos = r.enginePos; });
    } else render();
  };
  host.addEventListener('pointerdown', e => {
    const g = e.target.closest('.wagon,.movable');
    if (!g || e.button || d) return;
    const order = trainOrder(state), id = g.dataset.i === 'engine' ? 'engine' : +g.dataset.i, from = order.indexOf(id);
    d = { g, order, from, to: from, first: ENGINES[state.engine].pushes ? 0 : 1, x0: e.clientX, y0: e.clientY, x: e.clientX, scroll0: host.scrollLeft, pointer: e.pointerId };
  });
  host.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.pointer) return;
    d.x = e.clientX;
    if (!d.on) {
      if (Math.abs(d.x - d.x0) < 6) return;
      d.on = true;
      host.setPointerCapture(d.pointer);
      host.firstChild.classList.add('dragging');
      d.g.classList.add('held');
      // Draw it on top by moving the others behind it. Moving the held one would cancel a touch.
      while (d.g.nextElementSibling) d.g.before(d.g.nextElementSibling);
      requestAnimationFrame(edge);
    }
    place();
  });
  host.addEventListener('touchmove', e => { // a sideways pull on a wagon drags it, not the view
    const t = e.touches[0];
    if (d && e.cancelable && (d.on || Math.abs(t.clientX - d.x0) > Math.abs(t.clientY - d.y0))) e.preventDefault();
  }, { passive: false });
  host.addEventListener('pointerup', e => { if (e.pointerId === d?.pointer) finish(true); });
  host.addEventListener('pointercancel', e => { if (e.pointerId === d?.pointer) finish(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') finish(false); });
}

// Changes to one wagon, from the editor or from the buttons on the train.
function act(name, i, keys) {
  const wagon = state.wagons[i];
  if (name === 'new') { open('build', 'new'); if (keys) $('add').querySelector('button').focus({ preventScroll: true }); return; }
  if (!wagon) return;
  if (name === 'del') { if (i < selected) selected--; commit(s => { s.wagons.splice(i, 1); if (s.enginePos > i) s.enginePos--; }); }
  const j = i + (name === 'back' ? 1 : -1);
  if ((name === 'back' || name === 'fwd') && state.wagons[j]) {
    selected = j;
    commit(s => { [s.wagons[i], s.wagons[j]] = [s.wagons[j], s.wagons[i]]; });
    reveal();
  }
}

function start(kept) {
  let saved = kept?.state;
  if (!saved) try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { /* nothing saved */ }
  state = tidy(saved?.wagons ? saved : PRESETS['First upgrades']);
  selected = Math.min(kept?.selected ?? 0, state.wagons.length - 1);
  wire(); hideTip = tips(); render();
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ state, selected }));
if (hot?.ready) hot.ready(start); else start(hot?.data ?? {});
