'use strict';
// The T1a twin's panel. It asks the server (server.c) for the state about 25
// times a second while it's visible, and posts inputs to it.

const $ = (id) => document.getElementById(id);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let state = null;            // the latest answer
let pointer = null, mark = null;   // seconds on the oscilloscope: the pointer, and where a drag began
// Inputs go one request at a time, so keys typed quickly arrive in order.
let waiting = [], posting = false;
async function post(line) {
  waiting.push(line);
  if (posting) return;
  posting = true;
  while (waiting.length) {
    const body = waiting.splice(0, 50).join('\n');
    try { await fetch('/input', { method: 'POST', body, signal: AbortSignal.timeout(3000) }); } catch { /* the status says it isn't answering */ }
  }
  posting = false;
}

// ---- Settings, kept in this browser ----

const SIGNALS = [
  ['-1', 'off'], ['0', 'C/AI0, generator'], ['1', 'C/AO0, motor'], ['2', 'C/AO1'], ['3', 'C/DIO3, motor PWM'], ['4', 'A/DIO0, switch'],
];
const VOLTS = ['0.1', '0.2', '0.5', '1', '2', '5'];
const TIMES = [['0.0001', '100 µs'], ['0.0002', '200 µs'], ['0.0005', '500 µs'], ['0.001', '1 ms'], ['0.002', '2 ms'], ['0.005', '5 ms'],
  ['0.01', '10 ms'], ['0.02', '20 ms'], ['0.05', '50 ms'], ['0.1', '100 ms'], ['0.2', '200 ms'], ['0.5', '500 ms']];
const PRESETS = {
  lab4: { a: '3', av: '1', b: '-1', div: '0.01', on: '0', rise: '1', level: '1.5', normal: false },
  lab5: { a: '4', av: '2', b: '-1', div: '0.0005', on: '0', rise: '0', level: '2.5', normal: true },
  lab6: { a: '0', av: '2', b: '2', bv: '2', div: '0.02', on: '0', rise: '1', level: '0', normal: false },
  lab7: { a: '1', av: '0.5', b: '-1', div: '0.1', on: '0', rise: '1', level: '0.5', normal: false },
};
PRESETS.lab8 = PRESETS.lab7;
const DEFAULTS = { a: '0', av: '2', aac: false, b: '2', bv: '2', bac: false, div: '0.02', on: '0', rise: '1', level: '0', normal: false };
let view = { ...DEFAULTS };
try { view = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('view') || '{}') }; } catch { /* storage is off */ }

function fill(select, options) {
  for (const o of options) {
    const [value, text] = Array.isArray(o) ? o : [o, o];
    select.add(new Option(text, value));
  }
}
fill($('a'), SIGNALS); fill($('b'), SIGNALS); fill($('av'), VOLTS); fill($('bv'), VOLTS); fill($('div'), TIMES);

function showView() {
  for (const [k, v] of Object.entries(view)) {
    const e = $(k);
    if (e.type === 'checkbox') e.checked = v; else e.value = v;
  }
}
function setView(changes) {
  Object.assign(view, changes);
  try { localStorage.setItem('view', JSON.stringify(view)); } catch { /* storage is off */ }
  showView();
  mark = null;
}
for (const k of Object.keys(DEFAULTS))
  $(k).addEventListener('change', (e) => {
    if (k === 'level' && !Number.isFinite(e.target.valueAsNumber)) { showView(); return; }
    setView({ [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  });
$('preset').addEventListener('change', (e) => {
  if (e.target.value) setView({ aac: false, bac: false, ...PRESETS[e.target.value] });
  e.target.value = '';
});
let holding = false;
$('hold').addEventListener('click', () => {
  holding = !holding;
  $('hold').setAttribute('aria-pressed', holding);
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
  if (t.matches('select, input:not([type="checkbox"])')) return;
  if (e.key === 'Enter' && t.matches('button')) return;
  e.preventDefault();
  post('key ' + k);
});

// A control used with the mouse doesn't keep the keyboard, or the next Enter would press it again.
document.addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
let byMouse = false;
document.addEventListener('pointerdown', () => { byMouse = true; }, true);
document.addEventListener('keydown', () => { byMouse = false; }, true);
document.addEventListener('change', (e) => { if (byMouse && e.target.matches('select, [type="checkbox"], [type="range"]')) e.target.blur(); });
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

// ---- Function generator and motor ----

const generator = ['wave', 'amplitude', 'frequency', 'offset'].map($);
function sendGenerator() {
  const [wave, a, f, o] = generator;
  if (wave.value === 'off') { post('gen off'); return; }
  if (!generator.slice(1).every((i) => i.reportValidity() && Number.isFinite(i.valueAsNumber))) return;
  post(`gen ${wave.value} ${a.value} ${f.value} ${o.value}`);
}
for (const i of generator) i.addEventListener('change', sendGenerator);
$('load').addEventListener('input', (e) => { $('loadv').textContent = `${+e.target.value} mN·m`; post('load ' + e.target.value); });
$('friction').addEventListener('change', (e) => post('friction ' + (e.target.checked ? 'on' : 'off')));
// Show a setting made elsewhere, such as in another panel, but not while it's being changed here.
function follow(e, value) {
  if (document.activeElement === e) return;
  if (e.type === 'checkbox') e.checked = !!value; else if (e.value !== String(value)) e.value = value;
}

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
let css = {};
function readColors() {
  const s = getComputedStyle(document.documentElement);
  for (const k of ['ink', 'quiet', 'line', 'grid', 'one', 'two', 'plate', 'active']) css[k] = s.getPropertyValue('--' + k).trim();
}
readColors();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', readColors);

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

function drawScope() {
  const [g, w, h] = canvas('trace');
  g.lineWidth = 1;
  g.strokeStyle = css.grid;
  g.beginPath();
  for (let i = 1; i < 10; i++) { const x = Math.round((w * i) / 10) + 0.5; g.moveTo(x, 0); g.lineTo(x, h); }
  for (let i = 1; i < 8; i++) { const y = Math.round((h * i) / 8) + 0.5; g.moveTo(0, y); g.lineTo(w, y); }
  g.stroke();
  g.strokeStyle = css.line;
  g.beginPath();
  g.moveTo(0, Math.round(h / 2) + 0.5); g.lineTo(w, Math.round(h / 2) + 0.5);
  g.stroke();
  g.font = '12px ' + getComputedStyle(document.body).fontFamily;
  if (!shown) {
    g.fillStyle = css.quiet;
    g.fillText(view.normal ? 'Waiting for the trigger' : '', 10, 20);
    return;
  }
  const span = shown.div * 10, left = -span / 2, X = (t) => ((t - left) / span) * w;
  const Y = (mv, volts) => h / 2 - (mv / 1000 / volts / 8) * h;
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
  // The trigger's level, at the edge it's on.
  const source = +view.on, level = h / 2 - (+view.level / +view[source ? 'bv' : 'av'] / 8) * h;
  if (shown.y[source].length && level > 0 && level < h) {
    g.fillStyle = source ? css.two : css.one;
    g.beginPath(); g.moveTo(0, level - 5); g.lineTo(8, level); g.lineTo(0, level + 5); g.fill();
  }
  if (pointer !== null) {
    g.strokeStyle = css.quiet;
    g.lineWidth = 1;
    g.beginPath();
    for (const t of mark === null ? [pointer] : [mark, pointer]) { const x = Math.round(X(t)) + 0.5; g.moveTo(x, 0); g.lineTo(x, h); }
    g.stroke();
  }
  drawTip(w, X);
}
function valueAt(c, t) {
  const y = shown.y[c], k = Math.round((t - shown.from) / shown.step);
  if (shown.pairs) return k < 0 || 2 * k + 1 >= y.length ? null : [y[2 * k], y[2 * k + 1]];
  return k < 0 || k >= y.length ? null : [y[k], y[k]];
}
const volts = (mv) => `${+(mv / 1000).toFixed(3)} V`;
function tipRow(color, value, text) {
  const d = document.createElement('div');
  if (color) { const i = document.createElement('i'); i.style.color = color; d.append(i); }
  const b = document.createElement('b');
  b.textContent = value;
  d.append(b, ' ' + text);
  return d;
}
function drawTip(w, X) {
  const tip = $('tip');
  tip.hidden = pointer === null || !shown;
  if (tip.hidden) return;
  tip.replaceChildren();
  for (const c of [0, 1]) {
    const v = shown.y[c].length ? valueAt(c, pointer) : null;
    if (v) tip.append(tipRow(c ? css.two : css.one, v[0] === v[1] ? volts(v[0]) : `${volts(v[0])} to ${volts(v[1])}`, `channel ${c + 1}`));
  }
  if (mark === null) tip.append(tipRow('', time(pointer), shown.trigger >= 0 ? 'from the trigger' : ''));
  else {
    const d = Math.abs(pointer - mark);
    tip.append(tipRow('', time(d), d ? `(${frequency(1 / d)})` : ''));
  }
  const x = X(pointer);
  tip.style.left = `${x > w / 2 ? x - tip.offsetWidth - 10 : x + 12}px`;
}
{
  const screen = $('screen');
  const at = (e) => {
    const r = $('trace').getBoundingClientRect(), span = (shown ? shown.div : +view.div) * 10;
    return (Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) - 0.5) * span;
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
  if (!y.length) return '';
  let lo = Infinity, hi = -Infinity, sum = 0;
  for (const v of y) { if (v < lo) lo = v; if (v > hi) hi = v; sum += v; }
  const mean = sum / y.length;
  let text = `${volts(lo)} to ${volts(hi)}, mean ${volts(mean)}`;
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
    if (times.length > 1) text += `, ${frequency((times.length - 1) / ((times.at(-1) - times[0]) * shown.step))}`;
  }
  return text;
}

// The flywheel. Faster than the eye follows, its mark is a smear.
let lastTurns = 0;
function drawWheel() {
  const [g, w, h] = canvas('wheel'), r = w / 2 - 3, m = state.motor, angle = -m.turns * 2 * Math.PI;
  g.translate(w / 2, h / 2);
  g.lineWidth = 2;
  g.strokeStyle = css.quiet;
  g.fillStyle = css.plate;
  g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.stroke();
  const swept = Math.min(Math.abs(m.turns - lastTurns) * 2 * Math.PI, 2 * Math.PI);
  lastTurns = m.turns;
  g.fillStyle = css.ink;
  if (swept < 0.6 || reduced.matches) {
    g.rotate(angle);
    g.beginPath(); g.arc(r * 0.68, 0, r * 0.13, 0, 7); g.fill();
    g.rotate(-angle);
  } else {
    g.globalAlpha = 0.35;
    g.lineWidth = r * 0.26;
    g.strokeStyle = css.ink;
    g.beginPath();
    if (m.speed > 0) g.arc(0, 0, r * 0.68, angle, angle + swept); else g.arc(0, 0, r * 0.68, angle - swept, angle);
    g.stroke();
    g.globalAlpha = 1;
  }
  g.beginPath(); g.arc(0, 0, r * 0.12, 0, 7); g.fill();
}

let stripAt = null;          // where the pointer is on the speed chart, 0 to 1
function drawSpeeds() {
  const [g, w, h] = canvas('speeds'), y = state.chart.speed.map((v) => (v * 60) / (2 * Math.PI)), left = 46, right = w - 4;
  let top = Math.max(10, ...y), bottom = Math.min(0, ...y);
  const raw = (top - bottom) / 3, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].find((k) => k * p >= raw) * p;
  top = Math.ceil(top / step) * step;
  bottom = Math.floor(bottom / step) * step;
  const X = (k) => left + (k / (y.length - 1)) * (right - left), Y = (v) => 8 + ((top - v) / (top - bottom)) * (h - 16);
  g.font = '12px ' + getComputedStyle(document.body).fontFamily;
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  g.lineWidth = 1;
  for (let v = bottom; v <= top + step / 2; v += step) {
    const at = Math.round(Y(v)) + 0.5;
    g.strokeStyle = Math.abs(v) < step / 2 ? css.line : css.grid;
    g.beginPath(); g.moveTo(left, at); g.lineTo(right, at); g.stroke();
    g.fillStyle = css.quiet;
    g.fillText(String(Math.round(v)).replace('-', '−'), left - 7, at);
  }
  g.strokeStyle = css.one;
  g.lineWidth = 2;
  g.lineJoin = 'round';
  g.beginPath();
  y.forEach((v, k) => g.lineTo(X(k), Y(v)));
  g.stroke();
  const tip = $('striptip');
  tip.hidden = stripAt === null;
  if (stripAt !== null) {
    const k = Math.round(Math.min(1, Math.max(0, (stripAt * w - left) / (right - left))) * (y.length - 1)), x = X(k);
    g.strokeStyle = css.quiet;
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(Math.round(x) + 0.5, 0); g.lineTo(Math.round(x) + 0.5, h); g.stroke();
    tip.replaceChildren(tipRow('', `${Math.round(y[k])} rpm`, `${((y.length - 1 - k) * state.chart.step).toFixed(1)} s ago`));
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
  const { name, running, paused, motor: m } = state;
  $('status').textContent = !running ? `No program is running. To run a lab, open its main.c and press ${mac ? 'Cmd-Shift-B' : 'Ctrl-Shift-B'}.`
    : paused ? `${name} is stopped in the debugger, and so are the motor and the clock.` : `${name} is running.`;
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
  $('edges').textContent = state.edges ? `A/DIO0 has changed ${state.edges} times.` : '';
  KEYS.forEach((k, i) => keyButtons[i].classList.toggle('down', state.key === i));
  follow($('wave'), state.gen.wave);
  if (state.gen.wave !== 'off') { follow($('amplitude'), state.gen.amplitude); follow($('frequency'), state.gen.frequency); follow($('offset'), state.gen.offset); }
  else for (const k of ['amplitude', 'frequency', 'offset']) if (!$(k).value) $(k).value = state.gen[k];
  follow($('friction'), m.friction);
  if (document.activeElement !== $('load')) { $('load').value = m.load * 1000; $('loadv').textContent = `${+(m.load * 1000).toFixed(1)} mN·m`; }
  $('rpm').textContent = `${signed((m.speed * 60) / (2 * Math.PI), 0)} rpm`;
  $('rads').textContent = `${signed(m.speed, 1)} rad/s`;
  $('turns').textContent = `${signed(m.turns, 2)} rev`;
  $('current').textContent = `${signed(m.current * 1000, 1)} mA`;
  $('am').textContent = measure(0);
  $('bm').textContent = measure(1);
}

// ---- The loop ----

let preset = null;           // the lab the scope was last set up for by itself
let misses = 0;
async function ask() {
  const q = new URLSearchParams({
    a: view.a, b: view.b, aac: +view.aac, bac: +view.bac, div: view.div, on: view.on, rise: view.rise,
    level: view.level, normal: +view.normal, chart: 10,
  });
  const asked = view.div;
  const r = await fetch('/state?' + q, { signal: AbortSignal.timeout(3000) });
  state = await r.json();
  if (!holding) {
    const s = state.scope;
    // Waiting for a trigger: keep the last one on the screen.
    if (s.trigger >= 0 || !view.normal) shown = { ...s, div: +asked };
    else if (shown && shown.div !== +asked) shown = null;
  }
  if (state.running && preset === null) { preset = state.name; if (PRESETS[preset] && !localStorage.getItem('view')) setView(PRESETS[preset]); }
}
async function frame(now) {
  try {
    await ask();
    misses = 0;
    words(); drawLcd(); drawScope(); drawWheel(); drawSpeeds();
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
requestAnimationFrame(frame);
