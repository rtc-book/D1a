'use strict';
// The T1a twin's panel. It asks the server (server.c) for the state about 25
// times a second while it's visible, and posts inputs to it.

const $ = (id) => document.getElementById(id);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const minus = (text) => String(text).replace('-', '−');
let state = null;            // the latest answer
let pointer = null, mark = null;   // seconds on the oscilloscope: the pointer, and where a drag began
// Inputs go one request at a time, so keys typed quickly arrive in order.
let waiting = [], posting = false;
let settled = 0, fresh = true;   // when the last input arrived; whether the state was asked for well after it
async function post(line) {
  waiting.push(line);
  if (posting) return;
  posting = true;
  while (waiting.length) {
    const body = waiting.splice(0, 50).join('\n');
    try { await fetch('/input', { method: 'POST', body, signal: AbortSignal.timeout(3000) }); } catch { /* the status says it isn't answering */ }
  }
  posting = false;
  settled = performance.now();
}

// ---- The oscilloscope's settings, kept in this browser ----

const SIGNALS = Bench.SIGNALS;
const VOLTS = ['0.1', '0.2', '0.5', '1', '2', '5'].map((v) => [v, v]);
const TIMES = [['0.0001', '100 µs'], ['0.0002', '200 µs'], ['0.0005', '500 µs'], ['0.001', '1 ms'], ['0.002', '2 ms'], ['0.005', '5 ms'],
  ['0.01', '10 ms'], ['0.02', '20 ms'], ['0.05', '50 ms'], ['0.1', '100 ms'], ['0.2', '200 ms'], ['0.5', '500 ms']];
const DEFAULTS = { a: '0', av: '2', aac: false, b: '2', bv: '2', bac: false, div: '0.02', on: '0', rise: '1', level: '0', normal: false };
const kept = (k, otherwise) => { try { return JSON.parse(localStorage.getItem(k)) ?? otherwise; } catch { return otherwise; } };
const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage is off */ } };
let view = { ...DEFAULTS, ...kept('view', {}) };
for (const [k, options] of [['a', SIGNALS], ['b', SIGNALS], ['av', VOLTS], ['bv', VOLTS], ['div', TIMES]])
  if (!options.some((o) => o[0] === view[k])) view[k] = DEFAULTS[k];

// A row or list of choices, of which one is chosen.
function choices(id, options) {
  const group = $(id);
  group.setAttribute('role', 'radiogroup');
  if (!group.hasAttribute('aria-label')) group.setAttribute('aria-label', group.previousElementSibling.textContent);
  for (const [value, text] of options) {
    const label = document.createElement('label'), input = document.createElement('input'), face = document.createElement('span');
    input.type = 'radio'; input.name = id; input.value = value;
    if (text.startsWith('<')) { face.innerHTML = text; input.setAttribute('aria-label', value); label.title = value; } else face.textContent = text;
    label.append(input, face);
    group.append(label);
  }
}
choices('a', SIGNALS); choices('b', SIGNALS); choices('av', VOLTS); choices('bv', VOLTS); choices('div', TIMES);
choices('on', [['0', 'Channel 1'], ['1', 'Channel 2']]); choices('rise', [['1', 'Rising'], ['0', 'Falling']]);
choices('wave', [['off', 'Off'], ...[['sine', 'M2 8C6-2 11-2 15 8s9 10 13 0'], ['square', 'M2 8V2h13v12h13V8'], ['triangle', 'M2 8l6.5-6 13 12 6.5-6']]
  .map(([wave, path]) => [wave, `<svg viewBox="0 0 30 16" aria-hidden="true"><path d="${path}"/></svg>`])]);

// A control shows v: a group of choices, a checkbox or a field.
function show(e, v) {
  if (e.type === 'checkbox') e.checked = !!v;
  else if (e.matches('.choices, .ampin')) { for (const i of e.querySelectorAll('input')) i.checked = i.value === String(v); } else if (e.value !== String(v)) e.value = v;
}
const nameOf = (options, value) => options.find((o) => o[0] === value)[1];
function showView() {
  for (const [k, v] of Object.entries(view)) show($(k), v);
  for (const c of ['a', 'b']) {
    const off = view[c] === '-1', [pin, what] = nameOf(SIGNALS, view[c]).split(', ');
    $('key-' + c).textContent = pin;
    $('key-' + c).previousElementSibling.classList.toggle('off', off);
    $(`key-${c}v`).textContent = off ? 'Choose a signal' : `${view[c + 'v']} V/div${view[c + 'ac'] ? ' AC' : ''}, ${what}`;
  }
  $('key-div').textContent = `${nameOf(TIMES, view.div)}/div`;
  $('key-on').textContent = +view.on + 1;
  $('key-on').className = `chip ${+view.on ? 'two' : 'one'}`;
  $('key-trigger').textContent = `${+view.rise ? 'Rising' : 'Falling'}, ${minus(view.level)} V${view.normal ? ', waits' : ''}`;
}
function setView(changes) {
  Object.assign(view, changes);
  keep('view', view);
  showView();
  mark = null;
  cablesSoon();
}
for (const k of Object.keys(DEFAULTS))
  $(k).addEventListener('change', (e) => {
    if (k === 'level' && !Number.isFinite(e.target.valueAsNumber)) { showView(); return; }
    setView({ [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  });
// ---- The lab setup: what's in use, the Amp Input switch and the scope, for a lab ----

// The panel follows the twin's last lab (Bench.follow): when it changes, the
// scope is set up for it once. A choice from the menu sets the twin's last lab.
let local = kept('bench', null), keptLocal = '';
function setUp(r) {
  local = r.local;
  if (JSON.stringify(local) !== keptLocal) { keptLocal = JSON.stringify(local); keep('bench', local); }
  if (r.preset) setView({ aac: false, bac: false, ...r.preset });
  if (r.setup === $('bench').dataset.setup) return;
  const s = Bench.SETUPS.find((x) => x.id === r.setup);
  $('bench').dataset.setup = s.id;
  $('setup-key').textContent = `Lab setup: ${s.name}`;
  for (const b of $('menu-lab').children) b.setAttribute('aria-pressed', b.dataset.setup === s.id);
  for (const p of document.querySelectorAll('[data-part]')) p.classList.toggle('unused', !s.inUse.includes(p.dataset.part));
  for (const p of document.querySelectorAll('[data-dims]')) p.classList.toggle('unused', !s.inUse.includes(p.dataset.dims));
  setupId = s.id;
  cablesSoon();
  markPins();
}
for (const s of Bench.SETUPS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = s.name;
  b.dataset.setup = s.id;
  b.addEventListener('click', () => {
    const r = Bench.choose(local, s.id);
    if (r.post) post(r.post);
    setUp(r);
    $('menu-lab').hidePopover();
  });
  $('menu-lab').append(b);
}
let holding = false;
$('hold').addEventListener('click', () => {
  holding = !holding;
  $('hold').setAttribute('aria-pressed', holding);
});
function showMeasures(on) {
  $('measures').hidden = !on;
  $('measure').setAttribute('aria-pressed', on);
}
$('measure').addEventListener('click', () => { const on = $('measures').hidden; showMeasures(on); keep('measure', on); });

// An instrument folds away to its name, and stays that way.
const folded = kept('folded', []), folds = {};
for (const id of ['generator', 'scope']) {
  const b = $(id).querySelector('h2 button');
  folds[id] = (on) => { $(id).classList.toggle('folded', on); b.setAttribute('aria-expanded', !on); };
  folds[id](folded.includes(id));
  b.addEventListener('click', () => {
    folds[id](!$(id).classList.contains('folded'));
    keep('folded', ['generator', 'scope'].filter((x) => $(x).classList.contains('folded')));
  });
}

// Escape closes a menu. Browsers do that too, but not VS Code's tab.
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.querySelector(':popover-open')?.hidePopover(); });

// A menu opens over its button, or under it if there's no room.
for (const b of document.querySelectorAll('[popovertarget]')) {
  const menu = $(b.getAttribute('popovertarget'));
  const place = () => {
    const r = b.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight;
    const above = r.top - h - 6, under = r.bottom + 6;
    menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
    menu.style.top = `${menu.id === 'menu-lab' || above < 8 ? Math.max(8, Math.min(under, innerHeight - h - 8)) : above}px`;
    menu.classList.add('placed');
  };
  menu.addEventListener('beforetoggle', () => menu.classList.remove('placed'));
  menu.addEventListener('toggle', (e) => { b.setAttribute('aria-expanded', e.newState === 'open'); if (e.newState === 'open') place(); });
  for (const what of ['scroll', 'resize']) addEventListener(what, () => { if (menu.matches(':popover-open')) place(); }, { passive: true });
}

// ---- The myRIO's pins ----

// Clicking the myRIO opens a card with connectors A, B and C as their pin rows.
// Each pin the bench uses is labeled with its number and signal and shows what
// it reads now; the selected lab's pins are marked. A table holds the same.
// The card stays open while the bench is used, and can be dragged by its title.
const pinsCard = $('pins'), pinViews = [];
let pinsOpen = false, pinsAt = null, pinsHadFocus = false;
for (const [conn, count, what] of [['A', 34, 'breadboard'], ['B', 34, 'keypad and display'], ['C', 20, 'EM board']]) {
  const two = count === 34, box = document.createElement('div'), rows = document.createElement('div');
  box.className = `connector ${two ? 'two' : 'one'}`;
  box.innerHTML = `<h3><b>${conn}</b>${what}</h3>`;
  rows.className = 'rows';
  rows.style.gridTemplateRows = `repeat(${two ? count / 2 : count}, 16px)`;
  rows.innerHTML = '<span class="strip"></span>';
  for (let k = 1; k <= count; k++) {
    const row = two ? Math.ceil(k / 2) : k, left = two && k % 2 === 1, dot = document.createElement('i');
    dot.className = 'dot';
    dot.style.gridArea = `${row} / ${two ? (left ? 2 : 3) : 1}`;
    rows.append(dot);
    const p = Bench.PINS.find((x) => x.conn === conn && x.pin === k);
    if (!p) continue;
    const label = document.createElement('span');
    dot.classList.add('used');
    label.className = left ? 'lbl left' : 'lbl';
    label.style.gridArea = `${row} / ${two ? (left ? 1 : 4) : 2}`;
    label.title = `${conn} ${k} ${p.name}: ${p.use}`;
    label.innerHTML = `<small>${k}</small><span>${p.name}</span><em class="st"></em>`;
    rows.append(label);
    const tr = $('pins-rows').insertRow();
    tr.innerHTML = `<th scope="row">${conn} ${k}</th><td>${p.name}</td><td>${p.use}</td><td></td><td></td>`;
    pinViews.push({ p, dot, label, st: label.querySelector('.st'), used: tr.cells[3], now: tr.cells[4], shown: null });
  }
  box.append(rows);
  $('pins-drawing').append(box);
}
function markPins() {
  const all = setupId === 'all', name = Bench.SETUPS.find((x) => x.id === setupId).name;
  $('pins-note').textContent = `Marked: the pins used in ${all ? 'the labs' : name}. Point at a pin to see what it's for.`;
  $('pins-in').textContent = all ? 'In a lab' : `In ${name}`;
  for (const v of pinViews) {
    const on = all ? v.p.setups.length > 0 : v.p.setups.includes(setupId);
    v.dot.classList.toggle('mark', on);
    v.label.classList.toggle('mark', on);
    v.used.textContent = on ? 'yes' : 'no';
  }
}
function drawPins() {
  if (!pinsOpen || !state.pins) return;
  for (const v of pinViews) {
    const s = Bench.pinState(v.p, state.pins);
    if (s === v.shown) continue;
    v.shown = s;
    v.st.textContent = v.now.textContent = s;
    v.st.dataset.state = s === 'high' || s === 'low' ? s : 'v';
  }
}
// Beside the myRIO, on whichever side has room, or where it was dragged to.
function placePins() {
  const w = pinsCard.offsetWidth, h = pinsCard.offsetHeight;
  const fit = (x, y) => [Math.max(8, Math.min(x, innerWidth - w - 8)), Math.max(8, Math.min(y, innerHeight - h - 8))];
  let at = pinsAt;
  if (!at) {
    const r = $('myrio').getBoundingClientRect();
    at = [r.right + 12 + w <= innerWidth - 8 ? r.right + 12 : r.left - 12 - w >= 8 ? r.left - 12 - w : (innerWidth - w) / 2, r.top];
  }
  const [x, y] = fit(...at);
  pinsCard.style.left = `${x}px`;
  pinsCard.style.top = `${y}px`;
  pinsCard.classList.add('placed');
}
$('pins-key').addEventListener('click', () => pinsCard.togglePopover());
$('pins-close').addEventListener('click', () => pinsCard.hidePopover());
pinsCard.addEventListener('beforetoggle', (e) => {
  if (e.newState === 'closed') pinsHadFocus = pinsCard.contains(document.activeElement);
  else pinsCard.classList.remove('placed');
});
pinsCard.addEventListener('toggle', (e) => {
  pinsOpen = e.newState === 'open';
  $('pins-key').setAttribute('aria-expanded', pinsOpen);
  if (pinsOpen) {
    pinsAt = null;
    for (const v of pinViews) v.shown = null;
    markPins(); drawPins(); placePins();
    pinsCard.focus({ preventScroll: true });
  } else if (pinsHadFocus) $('pins-key').focus();
});
for (const what of ['scroll', 'resize']) addEventListener(what, () => { if (pinsOpen) placePins(); }, { passive: true });
function showPinsTable(on) {
  $('pins-table').setAttribute('aria-pressed', on);
  pinsCard.classList.toggle('as-table', on);
  $('pins-list').classList.toggle('sr-only', !on);
}
showPinsTable(kept('pins-table', false));
$('pins-table').addEventListener('click', () => {
  const on = $('pins-table').getAttribute('aria-pressed') !== 'true';
  showPinsTable(on);
  keep('pins-table', on);
  if (pinsOpen) placePins();
});
pinsCard.querySelector('.pins-head').addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || e.target.closest('button')) return;
  const head = e.currentTarget, r = pinsCard.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
  const move = (m) => { pinsAt = [m.clientX - dx, m.clientY - dy]; placePins(); };
  head.setPointerCapture(e.pointerId);
  head.addEventListener('pointermove', move);
  head.addEventListener('lostpointercapture', () => head.removeEventListener('pointermove', move), { once: true });
});

// ---- Keypad ----

const KEYS = ['1', '2', '3', 'UP', '4', '5', '6', 'DWN', '7', '8', '9', 'ENT', '0', '.', '-', 'DEL'];
const keyButtons = KEYS.map((k) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = k;
  if (k.length > 1) b.className = 'small';
  let down = false;
  const up = () => { if (down) { down = false; post('keyup ' + k); } };
  b.addEventListener('pointerdown', (e) => { if (e.button) return; b.setPointerCapture(e.pointerId); down = true; post('keydown ' + k); });
  b.addEventListener('pointerup', up);
  b.addEventListener('pointercancel', up);
  b.addEventListener('click', (e) => { if (e.detail === 0) post('key ' + k); });   // from the keyboard
  $('keypad').append(b);
  return b;
});
// The computer's keyboard types on the keypad, unless a control is using it.
const TYPED = { Enter: 'ENT', Backspace: 'DEL', Delete: 'DEL', ArrowUp: 'UP', ArrowDown: 'DWN' };
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  const k = TYPED[e.key] || (/^[0-9.-]$/.test(e.key) ? e.key : null);
  if (!k) return;
  const t = e.target;
  if (t.matches('input:not([type="checkbox"])')) return;
  if (e.key === 'Enter' && t.matches('button')) return;
  e.preventDefault();
  post('key ' + k);
});

// A control used with the mouse doesn't keep the keyboard, or the next Enter would press it again.
document.addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
let byMouse = false;
document.addEventListener('pointerdown', () => { byMouse = true; }, true);
document.addEventListener('keydown', () => { byMouse = false; }, true);
for (const what of ['change', 'click'])
  document.addEventListener(what, (e) => { if (byMouse && e.target.matches('[type="checkbox"], [type="radio"], [type="range"]')) e.target.blur(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[type="number"]')) e.target.blur(); });

// ---- Switches ----

// On while held, and for at least 0.1 s of the board's time, so a program that looks every so often sees a quick click.
for (const id of ['print', 'stop', 'switch']) {
  const b = $(id);
  let down = false, since = 0;
  const press = () => { if (!down) { down = true; since = state ? state.t : 0; post(id + ' on'); } };
  const release = async () => {
    if (!down) return;
    down = false;
    while (state && state.running && !state.paused && !down && state.t >= since && state.t - since < 0.1) await new Promise((done) => setTimeout(done, 20));
    if (!down) post(id + ' off');
  };
  b.addEventListener('pointerdown', (e) => { if (e.button) return; b.setPointerCapture(e.pointerId); press(); });
  b.addEventListener('pointerup', release);
  b.addEventListener('pointercancel', release);
  b.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); press(); } });
  b.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') release(); });
  b.addEventListener('blur', release);
}
$('debounce').addEventListener('change', (e) => post('debounce ' + (e.target.checked ? 'on' : 'off')));
// The EM board's Amp Input switch: what reaches the amplifier.
$('ampin').addEventListener('change', (e) => post('ampin ' + e.target.value));

// ---- Function generator and motor ----

const fields = ['amplitude', 'frequency', 'offset'].map($);
function sendGenerator() {
  const wave = $('wave').querySelector(':checked').value;
  if (wave === 'off') { post('gen off'); return; }
  if (!fields.every((i) => i.reportValidity() && Number.isFinite(i.valueAsNumber))) return;
  post(`gen ${wave} ${fields.map((i) => i.value).join(' ')}`);
}
for (const e of [$('wave'), ...fields]) e.addEventListener('change', sendGenerator);
// The hand, in mN·m: light touches have fine steps, and all of it is more than
// the motor's 35 mN·m at the most current that its supply can drive.
const FULL_HAND = 40;
function handOf(part) {
  const m = FULL_HAND * (part / 100) ** 2;
  return part === 0 ? 0 : m < 4 ? Math.max(0.1, Math.round(m * 10) / 10) : m < 10 ? Math.round(m * 2) / 2 : Math.round(m);
}
// The slider's label names the readout, so the slider is named and valued itself.
const showHand = (text) => { $('loadv').textContent = text; $('load').setAttribute('aria-valuetext', text); };
$('load').addEventListener('input', (e) => { const m = handOf(+e.target.value); showHand(`${m} mN·m`); post('load ' + m); });
$('friction').addEventListener('change', (e) => post('friction ' + (e.target.checked ? 'on' : 'off')));
// Show a setting made elsewhere, such as in another panel, but not while it's being changed here,
// nor from a state that a change made here may not have reached.
function follow(e, value) { if (fresh && !e.contains(document.activeElement)) show(e, value); }

// ---- Drawing ----

// A canvas's context, scaled to the screen, and its size in CSS pixels.
function canvas(id) {
  const c = $(id), w = c.clientWidth, h = c.clientHeight, r = devicePixelRatio || 1;
  if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); }
  const g = c.getContext('2d');
  g.setTransform(r, 0, 0, r, 0, 0);
  g.clearRect(0, 0, w, h);
  return [g, w, h];
}
// The screens' colors, which are the same in light and dark mode.
const css = {};
for (const k of ['ink', 'quiet', 'grid', 'axis']) css[k] = getComputedStyle(document.documentElement).getPropertyValue('--screen-' + k).trim();
for (const k of ['one', 'two', 'chip-one', 'chip-two']) css[k] = getComputedStyle(document.documentElement).getPropertyValue('--' + k).trim();
const FONT_FAMILY = getComputedStyle(document.body).fontFamily;
function labelStyle(g, align, baseline) {
  g.font = '12px ' + FONT_FAMILY;
  g.textAlign = align;
  g.textBaseline = baseline;
  g.fillStyle = css.quiet;
}
function line(g, color, width, ...points) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  for (const [x, y] of points) g.lineTo(x, y);
  g.stroke();
}
const crisp = (v) => Math.round(v) + 0.5;

// The display's 5 x 8 dot characters, from 32 to 126: five columns each, the top dot in bit 0.
const FONT = ('0000000000 00005F0000 0007000700 147F147F14 242A7F2A12 2313086462 3649562050 0008070300 001C224100 0041221C00 ' +
  '2A1C7F1C2A 08083E0808 0080703000 0808080808 0000606000 2010080402 3E5149453E 00427F4000 7249494946 2141494D33 1814127F10 ' +
  '2745454539 3C4A494931 4121110907 3649494936 464949291E 0000140000 0040340000 0008142241 1414141414 0041221408 0201590906 ' +
  '3E415D594E 7C1211127C 7F49494936 3E41414122 7F4141413E 7F49494941 7F09090901 3E41415173 7F0808087F 00417F4100 2040413F01 ' +
  '7F08142241 7F40404040 7F021C027F 7F0408107F 3E4141413E 7F09090906 3E4151215E 7F09192946 2649494932 03017F0103 3F4040403F ' +
  '1F2040201F 3F4038403F 6314081463 0304780403 6159494D43 007F414141 0204081020 004141417F 0402010204 4040404040 0003070800 ' +
  '2054547840 7F28444438 3844444428 384444287F 3854545418 00087E0902 18A4A49C78 7F08040478 00447D4000 2040403D00 7F10284400 ' +
  '00417F4000 7C04780478 7C08040478 3844444438 FC18242418 18242418FC 7C08040408 4854545424 04043F4424 3C4040207C 1C2040201C ' +
  '3C4030403C 4428102844 4C9090907C 4464544C44 0008364100 0000770000 0041360800 0201020402').split(' ');
let shownLcd = '';
function drawLcd() {
  const key = [...state.lcd, state.light, state.lcdOn, $('lcd').clientWidth, devicePixelRatio].join('\n');
  if (key === shownLcd) return;
  shownLcd = key;
  const c = $('lcd'), r = devicePixelRatio || 1, g = c.getContext('2d');
  // Whole device pixels per dot, so every dot is the same size.
  const dot = Math.max(1, Math.floor((c.clientWidth * r) / 121));
  c.width = dot * 121;
  c.height = dot * 40;
  g.fillStyle = state.light ? '#a8b651' : '#77803f';
  g.fillRect(0, 0, c.width, c.height);
  const gap = dot > 3 ? 1 : 0;
  for (let row = 0; row < 4; row++)
    for (let col = 0; col < 20; col++) {
      const x0 = 1 + col * 6, y0 = 1 + row * 10;
      const glyph = FONT[(state.lcd[row].charCodeAt(col) || 32) - 32] || FONT[0];
      for (let i = 0; i < 5; i++) {
        const bits = parseInt(glyph.slice(2 * i, 2 * i + 2), 16);
        for (let j = 0; j < 8; j++) {
          const on = state.lcdOn && (bits >> j) & 1;
          g.fillStyle = on ? '#1d2611' : state.light ? '#a0ae4c' : '#727b3c';
          g.fillRect((x0 + i) * dot, (y0 + j) * dot, dot - gap, dot - gap);
        }
      }
    }
  c.setAttribute('aria-label', 'Display: ' + state.lcd.map((l) => l.trimEnd()).join(' / '));
}

const time = (s) => {
  const a = Math.abs(s);
  return a === 0 ? '0' : a < 1e-3 ? `${+(s * 1e6).toPrecision(4)} µs` : a < 1 ? `${+(s * 1e3).toPrecision(4)} ms` : `${+s.toPrecision(4)} s`;
};
const frequency = (f) => (f >= 1000 ? `${+(f / 1000).toPrecision(4)} kHz` : `${+f.toPrecision(4)} Hz`);

let shown = null;            // the trace on the screen: scope data, with the view it was made for
let plot = { l: 46, r: 36, t: 26, b: 24 };   // the room around the divisions, for their labels

function chip(g, c, x, y) {
  g.fillStyle = css[c ? 'chip-two' : 'chip-one'];
  g.beginPath(); g.roundRect(x, y, 15, 15, 3); g.fill();
  g.fillStyle = '#fff';
  g.font = '600 11px ' + FONT_FAMILY;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(c + 1, x + 7.5, y + 8);
}
// The divisions, and what each one is in volts and in time.
function drawDivisions(g, w, h) {
  const on = [0, 1].filter((c) => view['ab'[c]] !== '-1'), scale = [+view.av, +view.bv];
  const two = on.length === 2 && scale[0] !== scale[1];
  plot = { l: 46, r: two ? 46 : 36, t: 26, b: 24 };
  const { l, r, t, b } = plot, pw = w - l - r, ph = h - t - b;
  const X = (k) => crisp(l + (pw * k) / 10), Y = (k) => crisp(t + (ph * k) / 8);
  for (let k = 0; k <= 10; k++) line(g, k === 5 ? css.axis : css.grid, 1, [X(k), Y(0)], [X(k), Y(8)]);
  for (let k = 0; k <= 8; k++) line(g, k === 4 ? css.axis : css.grid, 1, [X(0), Y(k)], [X(10), Y(k)]);
  const volts = (c, x, align) => {
    labelStyle(g, align, 'middle');
    for (let k = 0; k <= 8; k++) g.fillText(k === 4 ? '0' : minus(((4 - k) * scale[c]).toFixed(scale[c] < 1 ? 1 : 0)), x, Y(k));
  };
  if (on.length) {
    volts(on[0], l - 8, 'right');
    (two ? [0] : on).forEach((c, i) => chip(g, c, l + 19 * i, 4));
    labelStyle(g, 'right', 'middle');
    g.fillText('V', l - 8, 12);
  }
  if (two) {
    volts(1, w - r + 8, 'left');
    chip(g, 1, w - r - 15, 4);
    labelStyle(g, 'left', 'middle');
    g.fillText('V', w - r + 8, 12);
  }
  const most = +view.div * 5.0001, [unit, name] = most >= 1 ? [1, 's'] : most >= 1e-3 ? [1e-3, 'ms'] : [1e-6, 'µs'];
  const each = +view.div / unit, every = pw < 430 ? 2 : 1, last = every === 2 ? 9 : 10;
  labelStyle(g, 'center', 'alphabetic');
  for (let k = every === 2 ? 1 : 0; k <= 10; k += every) {
    const text = k === 5 ? '0' : minus(((k - 5) * each).toFixed(each % 1 > 1e-6 && each < 1 ? 1 : 0));
    g.textAlign = 'center';
    g.fillText(text, X(k), h - 8);
    if (k === last) { const half = g.measureText(text).width / 2; g.textAlign = 'left'; g.fillText(name, X(k) + half + 4, h - 8); }
  }
}
function drawScope() {
  const [g, w, h] = canvas('trace');
  drawDivisions(g, w, h);
  const { l, r, t, b } = plot, pw = w - l - r, ph = h - t - b, middle = t + ph / 2;
  if (!shown) {
    if (view.normal) { labelStyle(g, 'left', 'alphabetic'); g.fillText('Waiting for the trigger', l + 10, t + 20); }
    $('tip').hidden = true;
    return;
  }
  const span = shown.div * 10, X = (s) => l + (s / span + 0.5) * pw;
  const Y = (mv, volts) => middle - (mv / 1000 / volts / 8) * ph;
  g.save();
  g.beginPath(); g.rect(l, t - 1, pw + 1, ph + 2); g.clip();
  for (const c of [1, 0]) {
    const y = shown.y[c], volts = +view[c ? 'bv' : 'av'];
    if (!y.length) continue;
    g.strokeStyle = c ? css.two : css.one;
    g.lineWidth = 2;
    g.lineJoin = 'round';
    g.beginPath();
    const n = shown.pairs ? y.length / 2 : y.length;
    for (let k = 0; k < n; k++) {
      const x = X(shown.from + k * shown.step);
      if (shown.pairs) { g.lineTo(x, Y(y[2 * k], volts)); g.lineTo(x, Y(y[2 * k + 1], volts)); } else g.lineTo(x, Y(y[k], volts));
    }
    g.stroke();
  }
  g.restore();
  // The trigger's level.
  const source = +view.on, level = Y(view.level * 1000, +view[source ? 'bv' : 'av']);
  if (shown.y[source].length && level > t && level < h - b) {
    g.fillStyle = source ? css.two : css.one;
    g.beginPath(); g.moveTo(l, level - 5); g.lineTo(l + 8, level); g.lineTo(l, level + 5); g.fill();
  }
  if (pointer !== null)
    for (const s of mark === null ? [pointer] : [mark, pointer]) line(g, css.quiet, 1, [crisp(X(s)), t], [crisp(X(s)), h - b]);
  drawTip();
}
function valueAt(c, t) {
  const y = shown.y[c], k = Math.round((t - shown.from) / shown.step);
  if (shown.pairs) return k < 0 || 2 * k + 1 >= y.length ? null : [y[2 * k], y[2 * k + 1]];
  return k < 0 || k >= y.length ? null : [y[k], y[k]];
}
const volts = (mv) => `${minus(+(mv / 1000).toFixed(3))} V`;
function tipRow(value, text) {
  const d = document.createElement('div');
  const b = document.createElement('b');
  b.textContent = value;
  d.append(b, ' ' + text);
  return d;
}
// The readings at the pointer go over the plot, where they cover nothing.
function drawTip() {
  const tip = $('tip');
  tip.hidden = pointer === null || !shown;
  if (tip.hidden) return;
  tip.style.right = `${plot.r + (plot.r > 40 ? 30 : 0)}px`;
  tip.replaceChildren();
  for (const c of [0, 1]) {
    const v = shown.y[c].length ? valueAt(c, pointer) : null;
    if (!v) continue;
    const row = tipRow(v[0] === v[1] ? volts(v[0]) : `${volts(v[0])} to ${volts(v[1])}`, ''), name = document.createElement('i');
    name.className = `chip ${c ? 'two' : 'one'}`;
    name.textContent = c + 1;
    row.prepend(name);
    tip.append(row);
  }
  if (mark === null) tip.append(tipRow(minus(time(pointer)), shown.trigger >= 0 ? 'from the trigger' : ''));
  else {
    const d = Math.abs(pointer - mark);
    tip.append(tipRow(time(d), d ? `(${frequency(1 / d)})` : ''));
  }
}
{
  const screen = $('screen');
  const at = (e) => {
    const r = $('trace').getBoundingClientRect(), span = (shown ? shown.div : +view.div) * 10;
    return (Math.min(1, Math.max(0, (e.clientX - r.left - plot.l) / (r.width - plot.l - plot.r))) - 0.5) * span;
  };
  let dragging = false;
  screen.addEventListener('pointermove', (e) => { pointer = at(e); if (dragging && mark === null) mark = dragStart; drawIfHeld(); });
  let dragStart = 0;
  screen.addEventListener('pointerdown', (e) => { dragging = true; mark = null; dragStart = at(e); screen.setPointerCapture(e.pointerId); });
  screen.addEventListener('pointerup', () => { dragging = false; });
  screen.addEventListener('pointerleave', () => { if (!dragging) { pointer = null; mark = null; drawIfHeld(); } });
  screen.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step) { pointer = (pointer || 0) + (step * +view.div) / (e.shiftKey ? 1 : 10); const m = +view.div * 5; pointer = Math.min(m, Math.max(-m, pointer)); e.preventDefault(); drawIfHeld(); }
    if (e.key === 'Escape') { pointer = mark = null; drawIfHeld(); }
  });
  screen.addEventListener('blur', () => { pointer = mark = null; });
  function drawIfHeld() { if (holding) drawScope(); }
}

// Measurements of a channel's trace: its range, mean and frequency.
function measure(c) {
  const y = shown ? shown.y[c] : [];
  if (!y.length) return null;
  let lo = Infinity, hi = -Infinity, sum = 0, f = null;
  for (const v of y) { if (v < lo) lo = v; if (v > hi) hi = v; sum += v; }
  if (hi - lo > 20) {          // rising crossings of the middle, between a quarter and three quarters
    const n = shown.pairs ? y.length / 2 : y.length, at = (k) => (shown.pairs ? (y[2 * k] + y[2 * k + 1]) / 2 : y[k]);
    const low = lo + (hi - lo) / 4, mid = (lo + hi) / 2, high = hi - (hi - lo) / 4, times = [];
    let armed = false, cross = 0;
    for (let k = 1; k < n; k++) {
      const a = at(k - 1), b = at(k);
      if (a <= low) armed = true;
      if (a < mid && b >= mid) cross = k - 1 + (mid - a) / (b - a);
      if (armed && b >= high) { times.push(cross); armed = false; }
    }
    if (times.length > 1) f = (times.length - 1) / ((times.at(-1) - times[0]) * shown.step);
  }
  return { lo, hi, mean: sum / y.length, f };
}
const rows = [0, 1].map((c) => {
  const row = $('measures').tBodies[0].insertRow(), name = document.createElement('th');
  name.scope = 'row';
  name.innerHTML = `<i class="chip ${c ? 'two' : 'one'}">${c + 1}</i>`;
  row.append(name);
  for (let k = 0; k < 4; k++) row.insertCell();
  return row;
});
function drawMeasures() {
  if ($('measures').hidden) return;
  rows.forEach((row, c) => {
    const m = measure(c), digits = +view[c ? 'bv' : 'av'] < 1 ? 3 : 2, v = (mv) => `${signed(mv / 1000, digits)} V`;
    row.hidden = view['ab'[c]] === '-1';
    const texts = m ? [v(m.lo), v(m.hi), v(m.mean), m.f ? frequency(m.f) : 'needs two periods'] : ['', '', '', ''];
    texts.forEach((text, k) => { if (row.cells[k + 1].textContent !== text) row.cells[k + 1].textContent = text; });
  });
}

// One period of the function generator's wave, with a little of the ones beside it.
const WAVES = {
  sine: (p) => Math.sin(2 * Math.PI * p), square: (p) => (p < 0.5 ? 1 : -1), triangle: (p) => (p < 0.25 ? 4 * p : p < 0.75 ? 2 - 4 * p : 4 * p - 4),
};
function drawShape() {
  const [g, w, h] = canvas('shape'), { wave, amplitude, frequency: f, offset } = state.gen, left = 52, right = w - 12, top = 14, bottom = h - 28;
  const middle = (top + bottom) / 2, side = (right - left) * 0.11, x0 = left + side, x1 = right - side, shape = WAVES[wave];
  if (!shape) {
    line(g, css.axis, 2, [left, middle], [right, middle]);
    labelStyle(g, 'right', 'middle');
    g.fillText('0 V', left - 8, middle);
    $('shape').setAttribute('aria-label', 'The generator is off');
    return;
  }
  const high = offset + amplitude, low = offset - amplitude, Y = (v) => (amplitude ? top + ((high - v) / (2 * amplitude)) * (bottom - top) : middle);
  for (const v of [high, low]) line(g, css.grid, 1, [left, crisp(Y(v))], [right, crisp(Y(v))]);
  if (low < 0 && high > 0) line(g, css.axis, 1, [left, crisp(Y(0))], [right, crisp(Y(0))]);
  labelStyle(g, 'right', 'middle');
  const volt = (v) => `${minus(+v.toFixed(2))} V`;
  for (const v of amplitude ? [high, low] : [offset]) g.fillText(volt(v), left - 8, Y(v));
  const part = (from, to) => {
    const points = [];
    for (let x = from; x <= to; x += 0.5) { const p = (x - x0) / (x1 - x0); points.push([x, Y(offset + amplitude * shape(p - Math.floor(p)))]); }
    return points;
  };
  g.lineJoin = 'round';
  g.globalAlpha = 0.3;
  line(g, css.ink, 2, ...part(left, right));
  g.globalAlpha = 1;
  line(g, css.ink, 2, ...part(x0, x1 - 0.5));
  // The period.
  const y = h - 11, text = time(1 / f);
  labelStyle(g, 'center', 'middle');
  const half = g.measureText(text).width / 2 + 7, mid = (x0 + x1) / 2;
  for (const x of [x0, x1]) line(g, css.quiet, 1, [crisp(x), y - 5], [crisp(x), y + 5]);
  line(g, css.quiet, 1, [x0, crisp(y)], [mid - half, crisp(y)]);
  line(g, css.quiet, 1, [mid + half, crisp(y)], [x1, crisp(y)]);
  g.fillText(text, mid, y + 1);
  $('shape').setAttribute('aria-label', `One period of a ${wave} wave: ${text}, ${volt(low)} to ${volt(high)}`);
}

// The chuck on the motor's shaft, seen from its end: the sleeve, the nose and
// a mark that turns with the shaft. Faster than the eye follows, the mark is a
// smear.
function disk(g, x, y, radius, fill) { g.fillStyle = fill; g.beginPath(); g.arc(x, y, radius, 0, 7); g.fill(); }
// The motor's views turn at the display's frame rate, on a clock of their own
// in the twin's time, LAG display ms behind the newest state (Bench.viewClock):
// the states come about 12 times a second, too few for the knurl's lines to be
// seen turning. The knurl's band and the tick's blur go by the shaft's speed.
const motorSamples = [], LAG = 150;
let viewClock = null;
function spin(now) {
  const was = viewClock;
  viewClock = Bench.viewClock(viewClock, motorSamples, now, LAG);
  if (viewClock) {
    const slope = Bench.slopeAt(motorSamples, viewClock.at);                // turns per ms
    const step = was && was.at <= viewClock.at ? viewClock.at - was.at : 0;
    drawMotor(Bench.turnsAt(motorSamples, viewClock.at), slope * step * 2 * Math.PI, slope * 2000 * Math.PI);
  }
  requestAnimationFrame(spin);
}
requestAnimationFrame(spin);
let knurlNow = null, drawn = null;
// The shaft at `turns`, having turned `sweep` rad this frame, at `speed` rad/s;
// not drawn again while nothing changes.
function drawMotor(turns, sweep, speed) {
  const c = $('wheel'), next = { turns, sweep, width: c.clientWidth, height: c.clientHeight, still: reduced.matches };
  if (!Bench.redraw(drawn, next)) return;
  drawn = next;
  const [g, w, h] = canvas('wheel'), size = Math.min(w, h) / 2;
  knurlNow = Bench.knurl(turns, Math.abs(sweep), 24, !!knurlNow?.band, reduced.matches);
  drawKnurl(knurlNow);
  if (!size) return;
  const swept = Bench.motorBlur(sweep, speed, reduced.matches);
  const looks = Math.min(90, Math.ceil(swept / 0.07) || 1), back = Math.sign(sweep) * swept;
  g.translate(w / 2, h / 2);
  g.scale(size, size);
  const turned = g.createConicGradient(0.5, 0, 0);   // the light on a turned face doesn't turn with it
  for (const [at, v] of [[0, 178], [0.11, 226], [0.24, 168], [0.4, 152], [0.52, 178], [0.63, 222], [0.76, 166], [0.9, 154], [1, 178]]) turned.addColorStop(at, `rgb(${v} ${v + 4} ${v + 6})`);
  disk(g, 0, 0, 1, '#596064');
  disk(g, 0, 0, 0.95, turned);                       // the sleeve
  disk(g, 0, 0, 0.64, '#24282a');                    // the nose
  disk(g, 0, 0, 0.58, '#303538');
  disk(g, 0, 0, 0.16, '#0b0d0e');                    // the bore
  for (let k = 0; k < looks; k++) {
    g.save();
    g.rotate(-turns * 2 * Math.PI + (back * k) / looks);
    g.globalAlpha = 1 / (looks > 1 ? looks * 0.6 : 1);
    // One tick, across the nose and the sleeve: a single mark is the easiest to follow.
    g.fillStyle = '#f4f6f7';
    g.beginPath(); g.roundRect(-0.055, -0.6, 0.11, 0.42, 0.04); g.fill();
    g.fillStyle = '#2a2e30';
    g.beginPath(); g.roundRect(-0.04, -0.93, 0.08, 0.25, 0.03); g.fill();
    g.restore();
  }
}
// The sleeve's knurl in the top view: its lines where Bench.knurl puts them,
// darker toward the middle, or an even band.
const knurlLines = [];
function drawKnurl(k) {
  const g = $('knurl');
  if (!knurlLines.length) {
    const ns = 'http://www.w3.org/2000/svg';
    for (let i = 0; i < 25; i++) {
      const r = document.createElementNS(ns, 'rect');
      for (const [a, v] of [['y', 304], ['height', 22], ['fill', '#4f575b']]) r.setAttribute(a, v);
      knurlLines.push(r);
      g.append(r);
    }
    knurlLines[24].setAttribute('x', 455);
    knurlLines[24].setAttribute('width', 50);
  }
  const lines = k.band ? [] : k.lines;
  for (let i = 0; i < 24; i++) {
    const r = knurlLines[i], l = lines[i];
    r.setAttribute('display', l ? 'inline' : 'none');
    if (!l) continue;
    r.setAttribute('x', (454.2 + 50 * l.x).toFixed(2));
    r.setAttribute('width', (0.6 + 1.0 * l.shade).toFixed(2));
    r.setAttribute('opacity', (0.39 + 0.51 * l.shade).toFixed(2));
  }
  knurlLines[24].setAttribute('display', k.band ? 'inline' : 'none');
  knurlLines[24].setAttribute('opacity', 0.32);
}

// ---- Cables ----

// Under 900 px the boards and the myRIO scale by --fit, so the bench keeps its
// arrangement at any width (Bench.fit).
function fitBench() {
  const b = $('bench'), f = Bench.fit(b.clientWidth).toFixed(4);
  if (b.style.getPropertyValue('--fit') !== f) b.style.setProperty('--fit', f);
}
new ResizeObserver(fitBench).observe($('bench'));
fitBench();

// The cables follow the setup, the scope's channels and the debouncing circuit;
// the setup dims a scope cable when its lab doesn't use the scope.
let setupId = 'all', debounced = false;
function drawCables() {
  Cables.draw($('cables'), Bench.cables(view, debounced, setupId), setupId);
  describeParts();
  // Open or not: a closed card left beside a wide bench would widen a narrow page.
  placeSpeed();
}
const cablesSoon = Cables.watch($('bench'), drawCables);

// The motor's speed: a card over the bench beside the motor, tied to its can.
// Closed until the can is clicked, and kept as it was left; the can, Close or
// Escape in the card closes it. It takes no room in the bench's grid, and goes
// where Bench.speedPlace says, again whenever the bench changes size.
function speedOpen() { return $('motor').classList.contains('open'); }
function placeSpeed() {
  const card = $('motor'), tether = $('tether'), box = $('bench').getBoundingClientRect();
  const at = (e) => { const r = e.getBoundingClientRect(); return { left: r.left - box.left, top: r.top - box.top, right: r.right - box.left, bottom: r.bottom - box.top }; };
  const p = Bench.speedPlace({ bench: { left: 0, top: 0, right: box.width, bottom: box.height }, em: at($('em')), can: at($('motor-stats')) });
  card.dataset.side = p.side;
  Object.assign(card.style, { left: `${p.left}px`, top: `${p.top}px`, width: `${p.width}px` });
  card.style.setProperty('--origin', `${p.origin[0]}px ${p.origin[1]}px`);
  card.style.setProperty('--notch', `${p.notch ?? 0}px`);
  tether.hidden = !p.tether;
  if (p.tether) { const [x1, y, x2] = p.tether; Object.assign(tether.style, { left: `${x1}px`, top: `${y - 1}px`, width: `${x2 - x1}px` }); }
}
function showSpeed(open) {
  if (open) placeSpeed();
  $('motor').classList.toggle('open', open);
  $('tether').classList.toggle('open', open);
  $('motor-stats').setAttribute('aria-expanded', open);
}
function closeSpeed() { showSpeed(false); keep('drawer', false); $('motor-stats').focus(); }
$('motor-stats').addEventListener('click', () => { const open = !speedOpen(); showSpeed(open); keep('drawer', open); });
$('speed-close').addEventListener('click', closeSpeed);
$('motor').addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSpeed(); });
$('motor-stats').addEventListener('keydown', (e) => { if (e.key === 'Escape' && speedOpen()) closeSpeed(); });
showSpeed(kept('drawer', false));

// Each part is named as Bench.PARTS says, and described with what it is, its
// connections and whether the selected lab uses it, which the eye gets from the
// cables and the dimming.
const about = document.createElement('div');
about.hidden = true;
document.body.append(about);
for (const e of document.querySelectorAll('[data-part]')) {
  const d = document.createElement('p');
  d.id = `about-${e.dataset.part}`;
  about.append(d);
  if (e.tagName !== 'P') e.setAttribute('aria-label', Bench.PARTS[e.dataset.part].name);
  e.setAttribute('aria-describedby', d.id);
}
function describeParts() {
  const name = Bench.SETUPS.find((x) => x.id === setupId).name;
  for (const e of document.querySelectorAll('[data-part]')) {
    const unused = e.classList.contains('unused') ? ` ${name} doesn't use it.` : '';
    const text = Bench.describe(e.dataset.part, view, debounced, setupId);
    $(`about-${e.dataset.part}`).textContent = (e.tagName === 'P' ? text : text.slice(Bench.PARTS[e.dataset.part].name.length + 2)) + unused;
  }
}

let stripAt = null;          // where the pointer is on the speed chart, 0 to 1
// The speed chart is drawn on the card, in its colors: the trace in the green
// of the card's border and the can's ring.
function drawSpeeds() {
  const [g, w, h] = canvas('speeds'), y = state.chart.speed.map((v) => (v * 60) / (2 * Math.PI)), left = 40, right = w - 4, high = 24, low = h - 20;
  const look = getComputedStyle($('motor')), ink = (k) => look.getPropertyValue(k).trim();
  const color = { grid: ink('--edge'), axis: ink('--quiet'), trace: ink('--active') };
  const label = (align, baseline) => { labelStyle(g, align, baseline); g.fillStyle = color.axis; };
  let top = Math.max(10, ...y), bottom = Math.min(0, ...y);
  const raw = (top - bottom) / 3, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].find((k) => k * p >= raw) * p;
  top = Math.ceil(top / step) * step;
  bottom = Math.floor(bottom / step) * step;
  const X = (k) => left + (k / (y.length - 1)) * (right - left), Y = (v) => high + ((top - v) / (top - bottom)) * (low - high);
  for (let v = bottom; v <= top + step / 2; v += step) {
    line(g, Math.abs(v) < step / 2 ? color.axis : color.grid, 1, [left, crisp(Y(v))], [right, crisp(Y(v))]);
    label('right', 'middle');
    g.fillText(minus(Math.round(v)), left - 6, crisp(Y(v)));
  }
  label('right', 'alphabetic');
  g.fillText('rpm', left - 6, 9);
  label('left', 'alphabetic');
  g.fillText('10 s ago', left, h - 5);
  g.textAlign = 'right';
  g.fillText('now', right, h - 5);
  g.lineJoin = 'round';
  line(g, color.trace, 2, ...y.map((v, k) => [X(k), Y(v)]));
  const tip = $('striptip');
  tip.hidden = stripAt === null;
  if (stripAt !== null) {
    const k = Math.round(Math.min(1, Math.max(0, (stripAt * w - left) / (right - left))) * (y.length - 1)), x = X(k);
    line(g, color.axis, 1, [crisp(x), high], [crisp(x), low]);
    tip.replaceChildren(tipRow(`${minus(Math.round(y[k]))} rpm`, `${((y.length - 1 - k) * state.chart.step).toFixed(1)} s ago`));
    tip.style.left = `${x > w / 2 ? x - tip.offsetWidth - 10 : x + 12}px`;
  }
}
$('strip').addEventListener('pointermove', (e) => { const r = $('speeds').getBoundingClientRect(); stripAt = (e.clientX - r.left) / r.width; });
$('strip').addEventListener('pointerleave', () => { stripAt = null; });
$('strip').addEventListener('keydown', (e) => {
  const step = { ArrowLeft: -0.02, ArrowRight: 0.02 }[e.key];
  if (step) { stripAt = Math.min(1, Math.max(0, (stripAt ?? 1) + step)); e.preventDefault(); }
});
$('strip').addEventListener('blur', () => { stripAt = null; });

// ---- Words ----

const signed = (v, digits) => v.toFixed(digits).replace(/^-(0(\.0*)?)$/, '$1').replace('-', '−');
const list = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0]);
const mac = /Mac/.test(navigator.platform);
const history = [];          // [wall s, board s], for the pace
function pace() {
  const now = performance.now() / 1000;
  history.push([now, state.t]);
  while (history.length > 2 && now - history[0][0] > 1.5) history.shift();
  const [w0, t0] = history[0];
  return now - w0 > 0.7 ? (state.t - t0) / (now - w0) : null;
}
function words() {
  const { running, paused, motor: m } = state;
  $('status').textContent = Bench.status(state, mac ? 'Cmd-Shift-B' : 'Ctrl-Shift-B');
  // Where labs run: when it's the board, the twin isn't running them.
  const board = Bench.boardNotice(state);
  $('mode').hidden = !board;
  if (board) $('twin').dataset.target = 'board'; else delete $('twin').dataset.target;
  showChip();
  showStart();
  $('time').textContent = running ? `${state.since.toFixed(1)} s` : '';
  const p = pace();
  $('pace').textContent = !running || paused || p === null ? '' : p > 0.93 ? 'in real time' : `at ${p.toFixed(p < 0.1 ? 2 : 1)} of real speed`;
  const notes = [];
  if (state.unsimulated.length) notes.push(`This program uses the myRIO's ${list(state.unsimulated)}, which the twin doesn't simulate.`);
  if (state.outOfOrder) notes.push('The twin handled some events out of order, so this run may be wrong. Run the program again.');
  $('notice').textContent = notes.join(' ');
  $('notice').hidden = !notes.length;
  for (const id of ['print', 'stop', 'switch']) $(id).classList.toggle('down', !!state[id]);
  follow($('debounce'), state.debounce);
  $('breadboard').toggleAttribute('data-debounced', !!state.debounce);
  if (debounced !== !!state.debounce) { debounced = !!state.debounce; cablesSoon(); }
  follow($('ampin'), state.ampin);
  $('em').dataset.ampin = state.ampin;
  $('edges').textContent = state.edges ? `A/DIO0: ${state.edges} edge${state.edges > 1 ? 's' : ''}` : '';
  KEYS.forEach((k, i) => keyButtons[i].classList.toggle('down', state.key === i));
  follow($('wave'), state.gen.wave);
  if (state.gen.wave !== 'off') { follow($('amplitude'), state.gen.amplitude); follow($('frequency'), state.gen.frequency); follow($('offset'), state.gen.offset); }
  else for (const k of ['amplitude', 'frequency', 'offset']) if (!$(k).value) $(k).value = state.gen[k];
  follow($('friction'), m.friction);
  if (document.activeElement !== $('load') && fresh && handOf(+$('load').value) !== +(m.load * 1000).toFixed(1)) {
    $('load').value = 100 * Math.sqrt((m.load * 1000) / FULL_HAND);
    showHand(`${+(m.load * 1000).toFixed(1)} mN·m`);
  }
  $('rpm').textContent = `${signed((m.speed * 60) / (2 * Math.PI), 0)} rpm`;
  $('rads').textContent = `${signed(m.speed, 1)} rad/s`;
  const stats = Bench.motorStats(m);
  ['can-speed', 'can-turns', 'can-current'].forEach((id, i) => { $(id).textContent = stats[i]; });
}

// ---- The breadboard's circuit view ----

// The breadboard or its circuit as a schematic, each wire in its level's color
// and labeled with it, the switch where it is.
function showCircuit(on) {
  $('breadboard').dataset.view = on ? 'circuit' : 'breadboard';
  $('view-bb').setAttribute('aria-pressed', !on);
  $('view-circuit').setAttribute('aria-pressed', on);
  circuitShown = '';
  cablesSoon();
}
$('view-bb').addEventListener('click', () => { showCircuit(false); keep('circuit', false); });
$('view-circuit').addEventListener('click', () => { showCircuit(true); keep('circuit', true); });
let circuitShown = '';
const HIGH = ['low', 'high'];
function drawCircuit() {
  if ($('breadboard').dataset.view !== 'circuit') return;
  const debounced = !!state.debounce, pressed = !!state.switch, lv = Bench.levels(debounced, pressed, state.level);
  const key = JSON.stringify([debounced, pressed, lv]);
  if (key === circuitShown) return;
  circuitShown = key;
  const svg = document.querySelector(`.schem.${debounced ? 'debounced' : 'plain'}`);
  for (const e of svg.querySelectorAll('[data-node]')) {
    e.classList.toggle('hi', lv[e.dataset.node] === 1);
    e.classList.toggle('lo', lv[e.dataset.node] === 0);
  }
  for (const e of svg.querySelectorAll('[data-level]')) e.textContent = lv[e.dataset.level];
  svg.classList.toggle('pressed', pressed);
  const sw = `the switch ${pressed ? 'pressed' : 'released'}`;
  svg.setAttribute('aria-label', debounced
    ? `The debouncing circuit, with ${sw}: NO ${HIGH[lv.no]}, NC ${HIGH[lv.nc]}, Q ${HIGH[lv.q]}, Q* and A/DIO0 ${HIGH[lv.qn]}`
    : `The interrupt switch's circuit, with ${sw}: NO and A/DIO0 ${HIGH[lv.no]}`);
}
showCircuit(kept('circuit', false));

// ---- The program on the twin's myRIO ----

// The chip names the program and says whether it runs; its name fits its width.
let chipShown = '';
function showChip() {
  const c = Bench.chip(state), key = `${c.kind} ${c.program}`;
  if (key === chipShown) return;
  chipShown = key;
  $('cpu').className = `cpu ${c.kind}`;
  const prog = $('cpu-prog');
  prog.textContent = c.program;
  $('cpu-st').textContent = c.status;
  prog.style.fontSize = '';
  // The text's own width, to a fraction of a pixel (scrollWidth is whole pixels),
  // in the chip's pixels: under 900 px the myRIO is zoomed, and a range's box is
  // on the screen's.
  const range = document.createRange(), zoom = prog.getBoundingClientRect().width / prog.offsetWidth || 1;
  range.selectNodeContents(prog);
  prog.style.fontSize = `${Bench.fitSize(11, 8, prog.clientWidth, range.getBoundingClientRect().width / zoom)}px`;
  // Cut short, the whole name is in its tooltip.
  prog.title = prog.scrollWidth > prog.clientWidth ? c.program : '';
}
// The chip is narrower below 900 px: fit the name again.
addEventListener('resize', () => { chipShown = ''; });
$('cpu').addEventListener('click', () => $('pins-key').click());

// A program that starts goes from the development computer along the USB cable
// and down the twin's myRIO to its processor, once.
let lastRuns = null;
function showStart() {
  const go = Bench.started(lastRuns, state);
  lastRuns = state.runs;
  if (!go || reduced.matches) return;
  const route = $('bench').querySelector('path.route[data-cable="usb"]');
  if (!route) return;
  const bench = $('bench').getBoundingClientRect(), cpu = $('cpu').getBoundingClientRect();
  const length = route.getTotalLength(), usb = route.getPointAtLength(0);   // the route runs from the myRIO to the computer
  const chip = { x: cpu.left + cpu.width / 2 - bench.left + $('bench').scrollLeft, y: cpu.top + cpu.height / 2 - bench.top + $('bench').scrollTop };
  const down = Math.hypot(chip.x - usb.x, chip.y - usb.y), whole = length + down;
  const at = (d) => {
    if (d <= length) return route.getPointAtLength(length - d);
    const k = (d - length) / down;
    return { x: usb.x + (chip.x - usb.x) * k, y: usb.y + (chip.y - usb.y) * k };
  };
  const token = document.createElement('span'), began = performance.now();
  token.className = 'carry';
  token.textContent = state.name;
  token.setAttribute('aria-hidden', 'true');
  $('bench').append(token);
  const step = (now) => {
    const k = Math.min(1, (now - began) / 1400), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2, p = at(whole * e);
    token.style.left = `${p.x}px`;
    token.style.top = `${p.y}px`;
    if (k < 1) { requestAnimationFrame(step); return; }
    token.classList.add('arrived');
    $('cpu').classList.add('arrived');
    setTimeout(() => { token.remove(); $('cpu').classList.remove('arrived'); }, 700);
  };
  requestAnimationFrame(step);
}

// ---- The loop ----

let misses = 0;
async function ask() {
  const q = Bench.stateQuery(view, speedOpen());
  const asked = view.div, before = settled, late = !posting && performance.now() > settled + 100;
  const r = await fetch('/state?' + q, { signal: AbortSignal.timeout(3000) });
  state = await r.json();
  fresh = late && !posting && settled === before;
  if (!holding) {
    const s = state.scope;
    // Waiting for a trigger: keep the last one on the screen.
    if (s.trigger >= 0 || !view.normal) shown = { ...s, div: +asked };
    else if (shown && shown.div !== +asked) shown = null;
  }
  setUp(Bench.follow(local, state.lab));
}
async function frame(now) {
  try {
    await ask();
    misses = 0;
    Bench.addSample(motorSamples, { at: state.t * 1000, arrived: performance.now(), turns: state.motor.turns });
    words(); drawLcd(); drawShape(); drawScope(); drawMeasures(); if (state.chart) drawSpeeds(); drawPins(); drawCircuit();
  } catch (e) {
    if (++misses > 3) {
      $('status').textContent = 'The twin isn\'t answering. Run a lab on the twin to start it.';
      $('time').textContent = $('pace').textContent = '';
      console.error(e);
      await new Promise((done) => setTimeout(done, 1000));
    }
  }
  setTimeout(() => requestAnimationFrame(frame), Math.max(0, 35 - (performance.now() - now)));
}
showView();
showMeasures(kept('measure', false));
requestAnimationFrame(frame);
