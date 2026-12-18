// Tests of the twin panel's bench data (image/twin/panel/bench.js): node --test test/twin/bench.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Bench = require('../../image/twin/panel/bench.js');

const setup = (id) => Bench.SETUPS.find((s) => s.id === id);
const fresh = () => ({ scopeLab: null, seen: null, override: null });
const find = (cables, from, to) => cables.find((c) => c.from.join('.') === from && c.to.join('.') === to);

test('the signals keep their values, and Amp is 5', () => {
  assert.deepEqual(Bench.SIGNALS.map((s) => s[0]), ['-1', '0', '1', '2', '3', '4', '5']);
  assert.match(Bench.SIGNALS[6][1], /^Amp, /);
});

test('lab 4 measures Amp, and triggers below its 0.94 V high', () => {
  const s = setup('lab4').scope;
  assert.equal(s.a, '5');
  assert.ok(+s.level > 0 && +s.level < 0.94, s.level);
});

test('labs 7 and 8 and 0 to 3 turn both channels off', () => {
  for (const id of ['labs0-3', 'lab7', 'lab8']) {
    assert.equal(setup(id).scope.a, '-1', id);
    assert.equal(setup(id).scope.b, '-1', id);
  }
});

test("every setup's switch is the spec's", () => {
  const want = { 'labs0-3': null, lab4: 'dio3', lab5: null, lab6: null, lab7: 'ao0', lab8: 'ao0', all: null };
  assert.deepEqual(Object.fromEntries(Bench.SETUPS.map((s) => [s.id, s.ampin])), want);
  assert.deepEqual(Bench.SETUPS.map((s) => s.name), ['Labs 0 to 3', 'Lab 4', 'Lab 5', 'Lab 6', 'Lab 7', 'Lab 8', 'All parts']);
});

test('each lab is in one setup', () => {
  assert.equal(Bench.setupOf(0), 'labs0-3');
  assert.equal(Bench.setupOf(3), 'labs0-3');
  assert.equal(Bench.setupOf(4), 'lab4');
  assert.equal(Bench.setupOf(8), 'lab8');
  assert.equal(Bench.setupOf(-1), null);
  assert.equal(Bench.setupOf(9), null);
});

test('a fresh twin shows all parts', () => {
  const r = Bench.follow(fresh(), -1);
  assert.equal(r.setup, 'all');
  assert.equal(r.preset, null);
});

test('a new lab sets the scope once', () => {
  const r = Bench.follow(fresh(), 4);
  assert.equal(r.setup, 'lab4');
  assert.deepEqual(r.preset, setup('lab4').scope);
  const again = Bench.follow(r.local, 4);
  assert.equal(again.setup, 'lab4');
  assert.equal(again.preset, null);
});

test('a kept old lab name is ignored', () => {
  const r = Bench.follow({ scopeLab: 'lab4', seen: null, override: null }, 4);
  assert.deepEqual(r.preset, setup('lab4').scope);
  assert.equal(Bench.follow(null, 4).setup, 'lab4');
});

test('All parts holds until the twin runs another lab', () => {
  let r = Bench.follow(fresh(), 4);
  r = Bench.choose(r.local, 'all');
  assert.equal(r.post, null);
  assert.equal(r.preset, null);
  assert.equal(Bench.follow(r.local, 4).setup, 'all');
  r = Bench.follow(r.local, 7);
  assert.equal(r.setup, 'lab7');
  assert.deepEqual(r.preset, setup('lab7').scope);
});

test('choosing lab 4 posts it, and shows it until the twin has it', () => {
  let r = Bench.follow(fresh(), 7);
  r = Bench.choose(r.local, 'lab4');
  assert.equal(r.post, 'lab lab4');
  assert.equal(r.setup, 'lab4');
  assert.deepEqual(r.preset, setup('lab4').scope);
  const stale = Bench.follow(r.local, 7);  // the twin hasn't had the choice yet
  assert.equal(stale.setup, 'lab4');
  assert.equal(stale.preset, null);
  assert.equal(stale.local.scopeLab, 4);
  const now = Bench.follow(r.local, 4);
  assert.equal(now.setup, 'lab4');
  assert.equal(now.preset, null);
  assert.equal(Bench.choose(fresh(), 'labs0-3').post, 'lab lab0');
});

test("lab 6's cables", () => {
  const c = Bench.cables({ a: '0', b: '2' }, false);
  const one = find(c, 'generator.y', 'scope.ch1');
  assert.ok(one && one.kind === 'bnc' && one.channel === 1);
  const two = c.find((x) => x.label === 'C/AO1 to oscilloscope channel 2');
  assert.ok(two && two.from.join('.') === 'em.AO1' && two.channel === 2);
  assert.ok(find(Bench.cables({ a: '-1', b: '-1' }, false, 'lab6'), 'generator.y', 'em.AI0'), 'lab 6: the generator on AI0');
});

test('each setup draws only its own cables', () => {
  const ids = (setup, debounced = false) => Bench.cables({ a: '-1', b: '-1' }, debounced, setup).map((c) => c.id).sort();
  assert.deepEqual(ids('labs0-3'), ['usb']);
  assert.deepEqual(ids('lab4'), ['power', 'usb']);
  assert.deepEqual(ids('lab5'), ['dgnd', 'dio0', 'usb']);
  assert.deepEqual(ids('lab5', true), ['dgnd', 'dio0', 'usb', 'vdd']);
  assert.deepEqual(ids('lab6'), ['generator', 'usb']);
  for (const s of ['lab7', 'lab8']) assert.deepEqual(ids(s), ['power', 'usb'], s);
  assert.deepEqual(ids('all'), ['dgnd', 'dio0', 'generator', 'power', 'usb']);
  assert.deepEqual(ids(undefined), ids('all'), 'no setup: all of them');
});

test("the scope's cables follow its channels in every setup", () => {
  const c = Bench.cables({ a: '1', b: '-1' }, false, 'lab7').find((x) => x.channel === 1);
  assert.equal(c.from.join('.'), 'em.AO0');
  assert.equal(Bench.dimmed('lab7', c), true, 'lab 7 does not use the scope');
  assert.equal(Bench.dimmed('lab4', Bench.cables({ a: '5', b: '-1' }, false, 'lab4').find((x) => x.channel === 1)), false);
});

test('each scope signal is measured where the spec says', () => {
  const at = { 0: 'generator.y bnc', 1: 'em.AO0 bnc', 2: 'em.AO1 bnc', 3: 'em.DIO3 probe', 4: 'breadboard.dio0 clip', 5: 'em.Amp bnc' };
  for (const [sig, want] of Object.entries(at)) {
    const c = Bench.cables({ a: sig, b: '-1' }, false).find((x) => x.channel === 1);
    assert.equal(`${c.from.join('.')} ${c.kind}`, want, sig);
  }
});

test('the jumpers follow the debouncing circuit', () => {
  const jumpers = (d) => Bench.cables({ a: '-1', b: '-1' }, d).filter((c) => c.kind === 'jumper');
  const on = jumpers(true), off = jumpers(false);
  assert.equal(on.length, 3);
  assert.ok(on.some((c) => c.color === 'red' && c.from.join('.') === 'myrio.A/+5V'));
  assert.equal(off.length, 2);
  assert.ok(!off.some((c) => c.color === 'red'));
});

test('an off channel has no cable, and two channels on one jack make two cables', () => {
  assert.equal(Bench.cables({ a: '-1', b: '-1' }, false).filter((c) => c.channel).length, 0);
  const both = Bench.cables({ a: '2', b: '2' }, false).filter((c) => c.channel);
  assert.deepEqual(both.map((c) => c.channel), [1, 2]);
  assert.notEqual(both[0].id, both[1].id);
});

test("lab 4 has no cable from the generator", () => {
  assert.equal(find(Bench.cables({ a: '-1', b: '-1' }, false, 'lab4'), 'generator.y', 'em.AI0'), undefined);
  const gen = find(Bench.cables({ a: '-1', b: '-1' }, false, 'all'), 'generator.y', 'em.AI0');
  assert.equal(Bench.dimmed('all', gen), false);
});

test("a part's description names its connections", () => {
  const d = Bench.describe('generator', { a: '0', b: '-1' }, false);
  assert.match(d, /^Function generator/);
  assert.match(d, /C\/AI0/);
  assert.doesNotMatch(Bench.describe('generator', { a: '-1', b: '-1' }, false, 'lab7'), /C\/AI0/, "only the setup's cables");
  assert.match(d, /oscilloscope channel 1/);
});

test('the pins are unique and complete', () => {
  const keys = Bench.PINS.map((p) => `${p.conn}${p.pin}`);
  assert.equal(new Set(keys).size, keys.length);
  const names = (conn) => Bench.PINS.filter((p) => p.conn === conn).map((p) => p.name);
  for (const n of ['+5V', 'DIO0', 'DGND']) assert.ok(names('A').includes(n), `A ${n}`);
  for (const n of ['DIO0', 'DIO1', 'DIO2', 'DIO3', 'DIO4', 'DIO5', 'DIO6', 'DIO7', 'UART.TX']) assert.ok(names('B').includes(n), `B ${n}`);
  for (const n of ['AI0+', 'AI0−', 'AI1+', 'AI1−', 'AO0', 'AO1', 'AGND', 'DIO0', 'DIO1', 'DIO2', 'DIO3', 'DIO5', '+5V', '+15V', '−15V', 'DGND'])
    assert.ok(names('C').includes(n), `C ${n}`);
  const pin = (conn, name) => Bench.PINS.find((p) => p.conn === conn && p.name === name).pin;
  assert.equal(pin('A', '+5V'), 1);
  assert.equal(pin('A', 'DIO0'), 11);
  assert.equal(pin('B', 'UART.TX'), 14);
  assert.equal(pin('C', 'DIO3'), 14);
  assert.equal(pin('C', 'DIO0'), 11);
  assert.equal(pin('C', 'AO0'), 4);
});

test('a pin shows high or low for DIO, volts for AO and AI, nothing for the rest', () => {
  const at = (conn, name) => Bench.PINS.find((p) => p.conn === conn && p.name === name);
  const pins = { a: 0, b: 32, c: 8, ao: [-2.5, -0.001], ai: [1.234, 0], amp: 0.94 };
  assert.equal(Bench.pinState(at('C', 'DIO3'), pins), 'high');
  assert.equal(Bench.pinState(at('C', 'DIO0'), pins), 'low');
  assert.equal(Bench.pinState(at('B', 'DIO5'), pins), 'high');
  assert.equal(Bench.pinState(at('A', 'DIO0'), pins), 'low');
  assert.equal(Bench.pinState(at('C', 'AO0'), pins), '−2.50 V');
  assert.equal(Bench.pinState(at('C', 'AO1'), pins), '0.00 V');
  assert.equal(Bench.pinState(at('C', 'AI0+'), pins), '1.23 V');
  for (const [conn, name] of [['C', 'AI0−'], ['C', '+5V'], ['B', 'UART.TX'], ['A', 'DGND']]) assert.equal(Bench.pinState(at(conn, name), pins), '');
});

test('the USB cable goes to the development computer', () => {
  assert.equal(Bench.PARTS.computer.name, 'Development computer');
  const usb = Bench.cables({ a: '-1', b: '-1' }, false).find((c) => c.id === 'usb');
  assert.equal(usb.label, "myRIO's USB to the development computer");
  assert.match(require('node:fs').readFileSync(require('node:path').join(__dirname, '../../image/twin/panel/index.html'), 'utf8'), />To the development computer</);
});

test("the EM board shows none of the parts the labs don't use", () => {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../image/twin/panel/index.html'), 'utf8');
  const em = html.slice(html.indexOf('id="em"'), html.indexOf('</section>', html.indexOf('id="em"')));
  for (const gone of ['4 A fuse', '4A Fuse', 'Aux', 'E-stop', 'Capacitor', 'Header J7', '>DIO7<', '>GNDA<', 'Amp Trim', 'Enable', 'ENC1']) assert.ok(!em.includes(gone), `${gone} is still drawn`);
  for (const kept of ['Vin', 'ESCON', 'Amp Input', 'ENC0', '>Print<', '>Stop<', 'Motor terminals']) assert.ok(em.includes(kept), `${kept} is missing`);
});

test('the chip names the source, else the name, and the state', () => {
  assert.deepEqual(Bench.chip({ running: true, paused: false, name: 'lab4', source: 'lab4/main.c' }), { program: 'lab4/main.c', status: 'running', kind: 'run' });
  assert.deepEqual(Bench.chip({ running: true, paused: true, name: 'lab4', source: 'lab4/main.c' }), { program: 'lab4/main.c', status: 'stopped', kind: 'pause' });
  assert.deepEqual(Bench.chip({ running: true, paused: false, name: 'sandbox' }), { program: 'sandbox', status: 'running', kind: 'run' });
  assert.deepEqual(Bench.chip({ running: false, paused: false, name: 'lab4', source: 'lab4/main.c' }), { program: 'no program', status: 'idle', kind: 'none' });
});

test('a start is a new run, not the first look', () => {
  assert.equal(Bench.started(null, { running: true, runs: 3 }), false);
  assert.equal(Bench.started(3, { running: true, runs: 3 }), false);
  assert.equal(Bench.started(3, { running: true, runs: 4 }), true);
  assert.equal(Bench.started(3, { running: false, runs: 4 }), false);
});

test('no setup opens the motor\'s speed: a click on the motor does', () => {
  assert.equal(Bench.drawerOpen, undefined);
});

test("the circuit's levels follow the switch and DIO0", () => {
  assert.deepEqual(Bench.levels(false, false, 1), { gnd: 0, no: 1 });
  assert.deepEqual(Bench.levels(false, true, 0), { gnd: 0, no: 0 });
  // Released, the common contact is on NC: NC low, NO high, so Q* (DIO0) is high.
  assert.deepEqual(Bench.levels(true, false, 1), { vdd: 1, gnd: 0, nc: 0, no: 1, q: 0, qn: 1 });
  assert.deepEqual(Bench.levels(true, true, 0), { vdd: 1, gnd: 0, nc: 1, no: 0, q: 1, qn: 0 });
});

test('the motor is on the EM board, so its leads and encoder are no cables', () => {
  for (const debounced of [false, true]) {
    const ids = Bench.cables({ a: '-1', b: '-1' }, debounced).map((c) => c.id);
    assert.ok(!ids.includes('leads') && !ids.includes('encoder'), ids.join());
  }
  const d = Bench.describe('motor', { a: '-1', b: '-1' }, false);
  assert.match(d, /motor terminals/);
  assert.match(d, /ENC0/);
});

const page = () => require('node:fs').readFileSync(require('node:path').join(__dirname, '../../image/twin/panel/index.html'), 'utf8');

test('the page says it is the twin', () => {
  const h = page();
  assert.match(h, /<div class="twin" id="twin">\s*<header>[^]*<main class="bench"[^]*<\/main>\s*<\/div>/);
  assert.match(h, /<h1 class="twintag">[^]*T1a twin[^]*simulated on this computer, not a myRIO<\/span><\/h1>/);
  assert.match(h, /<p class="name">myRIO<span class="twin-mark">twin<\/span><\/p>/);
  assert.match(h, /<p id="mode" role="status" hidden>/);
});

test("the myRIO's chip is the emulated ARM, and says where programs really run", () => {
  const cpu = /<p class="cpu" id="cpu" title="([^"]*)">([^]*?)<\/p>/.exec(page());
  assert.ok(cpu, 'no chip');
  assert.equal(cpu[1], "On the twin, your program runs in an emulator of the myRIO's ARM processor, in the development container on this computer. On a myRIO, the same program runs on the ARM processor in its Zynq chip.");
  assert.match(cpu[2], /Emulated ARM/);
  assert.match(cpu[2], /id="cpu-prog"/);
  assert.match(cpu[2], /id="cpu-st"/);
});

const emOf = (h) => h.slice(h.indexOf('id="em"'), h.indexOf('</section>', h.indexOf('id="em"')));
// Where an SVG path ends: its absolute M, L, H, V, C and Q commands, followed.
function lastPoint(d) {
  let x = null, y = null;
  for (const [, c, args] of d.matchAll(/([MLHVCQ])([^MLHVCQ]*)/g)) {
    const n = args.match(/-?[\d.]+/g).map(Number);
    if (c === 'H') x = n.at(-1);
    else if (c === 'V') y = n.at(-1);
    else [x, y] = n.slice(-2);
  }
  return [x, y];
}

// How long an SVG path is, near enough: the straight lines between the points
// its absolute M, L, H, V, C and Q commands end at.
function pathLength(d) {
  let x = null, y = null, length = 0;
  for (const [, c, args] of d.matchAll(/([MLHVCQ])([^MLHVCQ]*)/g)) {
    const n = args.match(/-?[\d.]+/g).map(Number), was = [x, y];
    if (c === 'H') x = n.at(-1);
    else if (c === 'V') y = n.at(-1);
    else [x, y] = n.slice(-2);
    if (c !== 'M') length += Math.hypot(x - was[0], y - was[1]);
  }
  return length;
}

test('ENC0 is by the motor, on a short cable from its encoder', () => {
  const em = emOf(page());
  const plug = /<rect class="enc-plug" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(em).slice(1).map(Number);
  const back = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="4" fill="url\(#motor-can\)"\/>/.exec(em).slice(1).map(Number);
  const gap = Math.hypot(plug[0] + plug[2] / 2 - (back[0] + back[2] / 2), plug[1] + plug[3] / 2 - back[1]);
  assert.ok(gap < 70, `ENC0's plug is ${gap.toFixed(0)} from the motor's back`);
  const cable = /<path class="encoder-cable" d="([^"]+)"/.exec(em)[1];
  assert.ok(pathLength(cable) < 120, `the encoder's cable is ${pathLength(cable).toFixed(0)} long`);
  const label = /<text class="silk small" x="([\d.]+)" y="([\d.]+)" text-anchor="middle">ENC0<\/text>/.exec(em).slice(1).map(Number);
  assert.ok(Math.abs(label[0] - (plug[0] + plug[2] / 2)) < 4 && label[1] < plug[1], 'its label over the plug');
});

test('the motor is drawn on the EM board, with its leads and encoder cable', () => {
  const h = page(), em = emOf(h);
  assert.match(em, /viewBox="0 0 600 372"/);
  assert.match(em, /<g class="motor-top" data-dims="motor">/);
  const can = /<rect class="can" x="[\d.]+" y="[\d.]+" width="([\d.]+)" height="([\d.]+)"/.exec(em);
  assert.ok(can, 'no motor can');
  const long = can[2] / can[1];
  assert.ok(long > 2.2 && long < 2.8, `the motor is ${long.toFixed(2)} times as long as it is wide`);
  // The leads end on the motor terminals' screws, the encoder's cable at its plug on ENC0.
  const screws = [...em.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="5" fill="#c9cdd0"/g)].map((m) => [+m[1], +m[2]]);
  for (const color of ['red', 'black']) {
    const lead = new RegExp(`<path class="lead lead-${color}" d="([^"]+)"`).exec(em);
    assert.ok(lead, `no ${color} lead`);
    assert.ok(screws.some(([x, y]) => String([x, y]) === String(lastPoint(lead[1]))), `the ${color} lead ends at ${lastPoint(lead[1])}`);
  }
  const plug = /<rect class="enc-plug" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(em).slice(1).map(Number);
  const cable = /<path class="encoder-cable" d="([^"]+)"/.exec(em);
  assert.deepEqual(lastPoint(cable[1]), [plug[0] + plug[2], plug[1] + plug[3] / 2]);
  const header = /ENC0: the encoder[^]*?<rect class="black" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(em).slice(1).map(Number);
  assert.ok(plug[0] <= header[0] && plug[0] + plug[2] >= header[0] + header[2], 'the plug covers the ENC0 header');
  // The end view of the chuck is on the EM board; the motor has no cables of its own.
  assert.match(em, /<canvas id="wheel" data-dims="motor"/);
  assert.ok(!h.includes('data-jack="motor.'), 'a motor jack is left');
});

const cssText = () => require('node:fs').readFileSync(require('node:path').join(__dirname, '../../image/twin/panel/panel.css'), 'utf8');

test('the motor speed is a card tied to the can, not a drawer', () => {
  const h = page(), card = h.slice(h.indexOf('id="motor"'), h.indexOf('</section>', h.indexOf('id="motor"')));
  // A dialog named by its heading (the panel sets every part's aria-label to the part's name, "Motor").
  assert.match(h, /<section class="speed" id="motor" data-part="motor" role="dialog" aria-labelledby="speed-title">/, 'closed at first, and not an instrument case');
  assert.match(card, /<h2 id="speed-title">Motor speed<\/h2>/);
  for (const id of ['rpm', 'rads', 'strip', 'speeds', 'striptip', 'load', 'friction']) assert.ok(card.includes(`id="${id}"`), id);
  assert.match(card, /<button type="button" id="speed-close" aria-label="Close the motor's speed card">Close<\/button>/);
  for (const gone of ['readouts', 'id="turns"', 'id="current"', 'class="screen"', 'class="head"']) assert.ok(!card.includes(gone), `${gone} is left`);
  assert.match(h, /<div class="tether" id="tether" aria-hidden="true"><\/div>/);
  const css = cssText();
  assert.match(css, /\.bench > :not\(\.cables, \.cable-tip, \.carry, \.speed, \.tether\) \{ position: relative; z-index: 1; \}/, 'out of the grid');
  assert.match(/\n\.bench \.speed \{([^}]*)\}/.exec(css)[1], /position: absolute;/);
  assert.ok(!css.includes('data-drawer'), 'the layouts no longer change when it opens');
  // As narrow as a narrow EM board: its contents shrink with it.
  assert.match(/\n\.bench \.speed \{([^}]*)\}/.exec(css)[1], /grid-template-columns: minmax\(0, 1fr\);/);
  assert.match(/\n\.speed \.now \{([^}]*)\}/.exec(css)[1], /min-width: 0;[^}]*text-overflow: ellipsis;/);
  // It grows out of the can, unless less motion is asked for.
  assert.match(/\n\.bench \.speed \{([^}]*)\}/.exec(css)[1], /transform-origin: var\(--origin\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[^\n]*\.bench \.speed[^\n]*scale: 1;/);
});

test('the speed card shrinks back into the can when it closes', () => {
  // The closed card's transition outranks the dimming rule's, .bench [data-part] { transition: filter },
  // which comes later and would otherwise make it vanish at once.
  const css = cssText().replace(/\/\*[\s\S]*?\*\//g, '');
  const closed = [...css.matchAll(/\n([^{}\n]+)\{([^}]*)\}/g)].filter(([, , body]) => /scale: 0\.5;/.test(body));
  assert.equal(closed.length, 1);
  assert.equal(closed[0][1].trim(), '.bench .speed:not(.open)');
  assert.match(closed[0][2], /transition: opacity [^;]*scale [^;]*visibility[^;]*filter/);
});

test("the can's ring is drawn behind its plate, which can be wider than the can", () => {
  // An outline paints over the element's own content, so it would cross a plate that overhangs the can.
  const css = cssText();
  assert.doesNotMatch(css, /#motor-stats:hover[^{]*\{[^}]*outline/);
  assert.match(/\n#motor-stats \{([^}]*)\}/.exec(css)[1], /isolation: isolate;/);
  const ring = /\n#motor-stats::before \{([^}]*)\}/.exec(css)[1];
  assert.match(ring, /position: absolute;/);
  assert.match(ring, /z-index: -1;/);
  assert.match(ring, /border: 2px solid var\(--active\);/);
  assert.match(css, /#motor-stats:is\(:hover, \[aria-expanded="true"\]\)::before \{ opacity: 1; \}/);
});

test("the can's ring, the line and the card are one green, edged where it meets the light board", () => {
  const css = cssText(), rule = (sel) => new RegExp(`\\n${sel.replace(/[.()]/g, '\\$&')} \\{([^}]*)\\}`).exec(css)[1];
  assert.match(rule('#motor-stats::before'), /border: 2px solid var\(--active\);[^}]*box-shadow: 0 0 0 1px var\(--tie-edge\);/);
  assert.match(rule('.bench .tether'), /background: var\(--active\);[^}]*box-shadow: 0 0 0 1px var\(--tie-edge\);/);
  assert.match(rule('.bench .tether::before'), /background: var\(--active\);[^}]*box-shadow: 0 0 0 1px var\(--tie-edge\);/);
  assert.match(rule('.bench .speed'), /border: 2px solid var\(--active\);/);
  // No edge in light mode, where the green is already dark; the dark green in dark mode, where it is light.
  const light = /:root \{([^}]*)\}/.exec(css)[1], dark = /@media \(prefers-color-scheme: dark\) \{\s*:root \{([^}]*)\}/.exec(css)[1];
  assert.match(light, /--tie-edge: transparent;/);
  assert.match(dark, /--tie-edge: #1d5a3c;/);
});

const script = () => require('node:fs').readFileSync(require('node:path').join(__dirname, '../../image/twin/panel/panel.js'), 'utf8');

test('a closed speed card is placed with the bench too, so it never widens the page', () => {
  // Left where it was beside a wide bench, a closed card made a narrow page scroll sideways.
  const draw = /\nfunction drawCables\(\) \{\n([^]*?)\n\}/.exec(script())[1].split('\n').map((l) => l.trim());
  assert.ok(draw.includes('placeSpeed();'), draw.join(' | '));
});

test('Escape closes the speed card from the can as well as from inside it, and Tab goes from the can to the card', () => {
  assert.match(script(), /\$\('motor-stats'\)\.addEventListener\('keydown', \(e\) => \{ if \(e\.key === 'Escape' && speedOpen\(\)\) closeSpeed\(\); \}\);/);
  const h = page(), between = h.slice(h.indexOf('id="motor-stats"'), h.indexOf('<section class="speed"'));
  assert.ok(h.indexOf('id="ampin"') < h.indexOf('id="motor-stats"'), 'the Amp Input switch before the can');
  assert.doesNotMatch(between.slice(1), /<(button|input|select|a)\b|tabindex/, 'nothing to Tab to between the can and the card');
});

test('the speed card goes right of the EM board when the bench has room, else under the motor', () => {
  // The EM board at 1:1 (600 x 372), its can at 450..510 x 128..282.
  const em = { left: 392, top: 80, right: 992, bottom: 452 }, can = { left: 842, top: 208, right: 902, bottom: 362 };
  const bench = (right) => ({ left: 0, top: 0, right, bottom: 1200 });
  assert.deepEqual(Bench.speedPlace({ bench: bench(1376), em, can }),
    { side: 'right', left: 1008, top: 200, width: 300, origin: [0, 85], tether: [902, 285, 1008, 285], notch: null });
  assert.equal(Bench.speedPlace({ bench: bench(1308), em, can }).side, 'right', 'just room: 300 and a 16 px gap');
  // No room: under the chuck and the end view, its right edge on the board's.
  assert.deepEqual(Bench.speedPlace({ bench: bench(1307), em, can }),
    { side: 'below', left: 692, top: 430, width: 300, origin: [180, 0], tether: null, notch: 180 });
  // A board narrower than the card: the card keeps its width and reaches left, over the myRIO.
  const small = Bench.speedPlace({ bench: bench(520), em: { left: 200, top: 50, right: 480, bottom: 224 }, can: { left: 410, top: 110, right: 438, bottom: 182 } });
  assert.deepEqual([small.side, small.left, small.top, small.width, small.notch], ['below', 180, 50 + (350 / 372) * 174, 300, 244]);
  // A bench narrower than the card (a phone): as wide as the bench.
  const phone = Bench.speedPlace({ bench: bench(250), em: { left: 120, top: 50, right: 250, bottom: 131 }, can: { left: 210, top: 70, right: 223, bottom: 103 } });
  assert.deepEqual([phone.left, phone.width, phone.notch], [0, 250, 216.5]);
});

test('the board notice shows when labs run on the board and the twin runs nothing', () => {
  assert.equal(Bench.boardNotice({ target: 'board', running: false }), true);
  assert.equal(Bench.boardNotice({ target: 'board', running: true }), false);   // MYRIO_TARGET=twin, or a run from before the switch
  assert.equal(Bench.boardNotice({ target: 'twin', running: false }), false);
  assert.equal(Bench.boardNotice({ running: false }), false);                   // a server without --workspace
});

test("the chip's name shrinks to fit, but not below 8 px", () => {
  assert.equal(Bench.fitSize(11, 8, 62, 50), 11);
  assert.equal(Bench.fitSize(11, 8, 62, 124), 8);
  assert.ok(Math.abs(Bench.fitSize(11, 8, 62, 70) - (11 * 61.5) / 70) < 1e-9);   // half a pixel to spare
  assert.equal(Bench.fitSize(11, 8, 0, 70), 11);   // not laid out yet
});

test('the end view has no speed label: the can says the speed', () => {
  assert.ok(!page().includes('id="wheel-speed"'));
});

test('the start token is out of the bench grid', () => {
  const css = require('fs').readFileSync(require('path').join(__dirname, '../../image/twin/panel/panel.css'), 'utf8');
  // .bench's children are lifted above the cables (specificity 0,2,0); the token must not be one of them.
  const lifted = /\.bench > :not\(([^)]*)\) \{[^}]*position: relative/.exec(css);
  assert.ok(lifted, 'the rule that lifts the bench parts');
  assert.match(lifted[1], /\.carry/, 'the token would become a grid item, stretched to its column');
});

test('in board mode, the status line asks for no build', () => {
  const idle = { running: false };
  assert.match(Bench.status({ ...idle, target: 'twin' }, 'Ctrl-Shift-B'), /^No program is running on the twin\. To run a lab, open its main\.c and press Ctrl-Shift-B\.$/);
  assert.equal(Bench.status({ ...idle, target: 'board' }, 'Ctrl-Shift-B'), 'No program is running on the twin.');
  assert.equal(Bench.status({ running: true, name: 'lab4', target: 'board' }, 'Ctrl-Shift-B'), 'lab4 is running on the twin.');
  assert.equal(Bench.status({ running: true, paused: true, name: 'lab4' }, 'Ctrl-Shift-B'), "lab4 is stopped in the debugger, and so are the twin's motor and clock.");
});

// panel.css's @media blocks, by brace counting: [{ query, rules: [[selector, body], ...] }].
function mediaBlocks() {
  const css = cssText().replace(/\/\*[\s\S]*?\*\//g, ''), out = [];
  for (let i = css.indexOf('@media'); i >= 0; i = css.indexOf('@media', i + 1)) {
    const open = css.indexOf('{', i);
    let depth = 1, j = open + 1;
    while (depth) { if (css[j] === '{') depth++; else if (css[j] === '}') depth--; j++; }
    const inner = css.slice(open + 1, j - 1);
    out.push({ query: css.slice(i + 6, open).trim(), rules: [...inner.matchAll(/([^{}]+)\{([^}]*)\}/g)].map((m) => [m[1].trim(), m[2]]) });
  }
  return out;
}

test('the myRIO is drawn the same at every width: under 900 px it only scales', () => {
  for (const { query, rules } of mediaBlocks().filter((b) => /max-width/.test(b.query))) {
    for (const [sel, body] of rules) {
      const zoomOnly = body.trim() === 'zoom: var(--fit, 1);';
      for (const part of ['.myrio', '.cpu', '.leds', '.msp', '.conn-', '.computer', '.usb']) assert.ok(!sel.includes(part) || zoomOnly, `${query}: ${sel} { ${body.trim()} }`);
    }
  }
});

test('a name that fits is never cut short by rounding', () => {
  // Widths are laid out to fractions of a pixel: "no program" is 66.2 px at 11 px.
  for (let scroll = 62.01; scroll < 90; scroll += 0.07) {
    const size = Bench.fitSize(11, 8, 62, scroll);
    if (size > 8) assert.ok((scroll * size) / 11 <= 61.6, `${scroll.toFixed(2)} px at 11 px is ${((scroll * size) / 11).toFixed(2)} px at ${size.toFixed(2)} px`);
  }
});

test("C/DIO3's probe hooks the Amp Input switch", () => {
  const html = page();
  // C/DIO3's probe hooks the Amp Input switch's DIO3 pin, where its trace ends.
  assert.match(html, /<path class="trace dio3" d="M7 122H179\.3V136"\/>/);
  assert.match(html, /<circle data-jack="em\.DIO3" data-out="up" cx="179\.3" cy="136"/);
});

test('cables show up to the EM board', () => {
  // The board's box is wider and taller than the white board (the motor hangs
  // off it): filled, it would hide a cable well before the board.
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../image/twin/panel/panel.css'), 'utf8');
  for (const [, sel, body] of css.matchAll(/([^{}]*)\{([^}]*)\}/g)) {
    if (/background/.test(body)) for (const s of sel.split(',')) assert.ok(!/^\s*\.em\s*$/.test(s), `.em has a background: ${body.trim()}`);
  }
});

test('the knurl turns with the shaft', () => {
  const xs = (turns) => Bench.knurl(turns, 0, 12).lines.map((l) => l.x).sort((a, b) => a - b);
  const at0 = xs(0);
  assert.equal(at0.length, 5, 'the near half of 12 lines, the edges not counted');
  for (const x of at0) assert.ok(x > 0 && x < 1);
  at0.forEach((x, k) => assert.ok(Math.abs(x - (1 - at0[at0.length - 1 - k])) < 1e-9, 'symmetric at turns 0'));
  // The near side moves the way the end view's top point does: left as the turns grow.
  const middle = (turns) => Bench.knurl(turns, 0, 12).lines.reduce((a, b) => (b.shade > a.shade ? b : a));
  assert.ok(middle(0.01).x < middle(0).x, 'the line in front moves left');
  assert.ok(middle(0).shade > 0.99 && Bench.knurl(0, 0, 12).lines.every((l) => l.shade > 0 && l.shade <= 1));
  xs(1 / 12).forEach((x, k) => assert.ok(Math.abs(x - at0[k]) < 1e-9, 'a twelfth of a turn later, the same lines'));
});

test('the knurl blurs when a frame moves it more than half its spacing', () => {
  assert.ok(Bench.knurl(0, Math.PI / 12 - 0.001, 12).lines, 'just under half the spacing: lines');
  assert.deepEqual(Bench.knurl(0, Math.PI / 12 + 0.001, 12), { band: true });
});

test("the motor's views follow the shaft between states", () => {
  const samples = [{ at: 1000, turns: 2 }, { at: 1080, turns: 2.4 }, { at: 1160, turns: 2.6 }];
  assert.equal(Bench.turnsAt(samples, 1040), 2.2, 'halfway between two states');
  assert.ok(Math.abs(Bench.turnsAt(samples, 1120) - 2.5) < 1e-12);
  assert.equal(Bench.turnsAt(samples, 900), 2, 'before the first: the first');
  assert.equal(Bench.turnsAt(samples, 1300), 2.6, 'after the last: the last, not guessed ahead');
  assert.equal(Bench.turnsAt([], 1000), null);
});

// The panel's motor views over `ms` of display time at 60 frames a second: states
// sampled every 83 ms, arriving 15 to 35 ms later, board time boardAt(display ms).
function simulate(boardAt, radPerSec, ms = 4500) {
  const samples = [], perTurn = (2 * Math.PI) / radPerSec;
  let clock = null, k = null, flips = 0, holds = 0, backs = 0, frames = 0;
  const steps = [], pending = [];
  for (let i = 0; i * 83 < ms; i++) {
    const at = boardAt(i * 83);
    pending.push({ at, arrived: i * 83 + 15 + ((i * 7) % 21), turns: at / 1000 / perTurn });
  }
  for (let now = 0; now < ms; now += 1000 / 60) {
    while (pending.length && pending[0].arrived <= now) Bench.addSample(samples, pending.shift());
    const was = clock;
    clock = Bench.viewClock(clock, samples, now, 150);
    if (!clock || !was) continue;
    const step = clock.at - was.at, sweep = Bench.slopeAt(samples, clock.at) * step * 2 * Math.PI;
    const band = !!k?.band;
    k = Bench.knurl(Bench.turnsAt(samples, clock.at), Math.abs(sweep), 24, band);
    if (now < 1000) continue;
    frames++; steps.push(step);
    if (!!k.band !== band) flips++;
    if (step < 0) backs++;
    if (step === 0 && boardAt(now) > boardAt(now - 17)) holds++;
  }
  const mean = steps.reduce((a, b) => a + b, 0) / steps.length;
  return { flips, holds, backs, frames, spread: Math.max(...steps.map((x) => Math.abs(x - mean))) };
}

test("the motor's views go evenly at the twin's pace", () => {
  for (const pace of [1, 0.8, 0.5, 0.3]) {
    const r = simulate((ms) => ms * pace, 5);
    assert.equal(r.holds, 0, `pace ${pace}: the shaft holds`);
    assert.equal(r.backs, 0, `pace ${pace}: the shaft steps back`);
    assert.equal(r.flips, 0, `pace ${pace}: the knurl flickers`);
    assert.ok(r.spread < 1.5, `pace ${pace}: frames uneven by ${r.spread.toFixed(2)} ms`);
  }
  for (const [pace, speed] of [[0.5, 20], [0.3, 60], [1, 7.5]]) assert.equal(simulate((ms) => ms * pace, speed).flips, 0, `pace ${pace} at ${speed} rad/s`);
});

test("the motor's views stop with the twin and go on with it", () => {
  // stopped from 1.5 s to 3 s, as at a breakpoint
  const r = simulate((ms) => (ms < 1500 ? ms : ms < 3000 ? 1500 : ms - 1500), 5, 6000);
  assert.equal(r.backs, 0);
  assert.equal(r.flips, 0);
});

test('a twin that starts again starts the views again', () => {
  const samples = [];
  for (const at of [5000, 5083, 5166]) Bench.addSample(samples, { at, arrived: at, turns: at / 1000 });
  Bench.addSample(samples, { at: 40, arrived: 5250, turns: 0.04 });
  assert.equal(samples.length, 1, 'the states from before are dropped');
  const clock = Bench.viewClock({ at: 5016, now: 5260 }, samples, 5266, 150);
  assert.equal(clock.at, 40, 'the clock goes back with the twin');
  for (let i = 0; i < 20; i++) Bench.addSample(samples, { at: 100 + i, arrived: 5300 + i, turns: 0 });
  assert.equal(samples.length, 8, 'eight states are kept');
});

test('with less motion asked for, the knurl is still and the tick blurs to a ring as before', () => {
  assert.deepEqual(Bench.knurl(0, 0.01, 24, false, true), { band: true }, 'turning: an even band');
  assert.ok(Bench.knurl(0, 0, 24, false, true).lines, 'at rest: its lines');
  assert.equal(Bench.motorBlur(0.17, 10, true), 2 * Math.PI, '10 rad/s: a ring, as when drawn with each state');
  assert.equal(Bench.motorBlur(-0.08, -5, true), 0.08, '5 rad/s: turning');
  assert.equal(Bench.motorBlur(-0.17, -10, false), 0.17);
  assert.equal(Bench.motorBlur(9, 600, false), 2 * Math.PI);
});

test('the knurl stays a band until a frame moves it well under half its spacing', () => {
  const half = Math.PI / 12;
  assert.deepEqual(Bench.knurl(0, 0.9 * half, 12, true), { band: true }, 'just under: still a band');
  assert.ok(Bench.knurl(0, 0.7 * half, 12, true).lines, 'well under: lines again');
  assert.ok(Bench.knurl(0, 0.9 * half, 12, false).lines, 'from lines, just under: lines');
});

test('a held switch is ringed in a green that shows on the light boards in both schemes', () => {
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../image/twin/panel/panel.css'), 'utf8');
  for (const sel of ['.tact.down', '.lever.down']) {
    const rule = new RegExp(`(^|\\n)${sel.replace(/\./g, '\\.')} \\{([^}]*)\\}`).exec(css);
    assert.ok(rule, `no ${sel} rule`);
    assert.match(rule[2], /box-shadow:[^;]*var\(--held\)/, `${sel} has no ring in --held`);
  }
  const held = [...css.matchAll(/--held:\s*(#[0-9a-f]{6})/gi)];
  assert.equal(held.length, 1, '--held is the same in both schemes');
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  for (const board of ['#f2f3ee', '#eeebe2', '#f7f7f3']) assert.ok((lum(board) + 0.05) / (lum(held[0][1]) + 0.05) >= 3, `the ring on ${board}`);
});

test('a held Print or Stop stays where it is', () => {
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../image/twin/panel/panel.css'), 'utf8');
  const rule = /(^|\n)\.tact\.down \{([^}]*)\}/.exec(css)[2];
  const t = /translate:\s*([^;]+);/.exec(rule);
  assert.ok(!t || /^-50% calc\(-50% \+ \d+px\)$/.test(t[1].trim()), `.tact.down moves the switch: translate ${t?.[1]}`);
});

test("the motor's numbers, as the can shows them", () => {
  // The speed in whole rpm: labs 4 and 7 read rpm, as a tachometer would.
  assert.deepEqual(Bench.motorStats({ speed: 12.34, turns: -867.57, current: 0.0451 }), ['118 rpm', '\u2212867.6 rev', '45 mA']);
  assert.deepEqual(Bench.motorStats({ speed: -0.01, turns: 0, current: -0.0004 }), ['0 rpm', '0.0 rev', '0 mA'], 'no minus zero');
  assert.deepEqual(Bench.motorStats({ speed: -69.06, turns: 3, current: -0.017871 }), ['\u2212659 rpm', '3.0 rev', '\u221218 mA']);
  assert.equal(Bench.motorStats({ speed: 300, turns: 0, current: 0 })[0], '2865 rpm');
  // From 1000 rev, whole turns: the can is narrow.
  assert.equal(Bench.motorStats({ speed: 0, turns: -1747.66, current: 0 })[1], '\u22121748 rev');
  assert.equal(Bench.motorStats({ speed: 0, turns: 999.94, current: 0 })[1], '999.9 rev');
});

test('the can shows the motor\'s numbers and opens its speed', () => {
  const html = page(), em = html.slice(html.indexOf('id="em"'), html.indexOf('</section>', html.indexOf('id="em"')));
  const button = /<button type="button" id="motor-stats"[^>]*>(.*?)<\/button>/.exec(em);
  assert.ok(button, 'a button on the can, on the EM board');
  assert.match(button[0], /aria-controls="motor"/);
  assert.match(button[0], /aria-expanded="false"/);
  for (const id of ['can-speed', 'can-turns', 'can-current']) assert.ok(button[1].includes(`id="${id}"`), id);
  assert.match(html, /<section class="speed" id="motor" data-part="motor" role="dialog" aria-labelledby="speed-title">/, 'closed until clicked');
});

// The bench's grid templates in panel.css, by the least width they're for and
// whether the drawer is open: { '900': [['.', 'computer', ...], ...], '900 open': ... }.
function benchAreas() {
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../image/twin/panel/panel.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const out = {}, media = [], re = /([^{}]+)\{|\}/g;
  let m;
  while ((m = re.exec(css))) {
    if (m[0] === '}') { media.pop(); continue; }
    const sel = m[1].trim();
    if (sel.startsWith('@')) { media.push(sel); continue; }
    const end = css.indexOf('}', re.lastIndex), body = css.slice(re.lastIndex, end);
    re.lastIndex = end + 1;
    const areas = /grid-template-areas:\s*([^;]+);/.exec(body);
    if (!areas || !/^\.bench(\[data-drawer="open"\])?$/.test(sel)) continue;
    const at = media.map((s) => /min-width: (\d+)px/.exec(s)?.[1]).filter(Boolean).pop() ?? '0';
    out[at + (sel.includes('open') ? ' open' : '')] = [...areas[1].matchAll(/"([^"]*)"/g)].map((r) => r[1].trim().split(/\s+/));
  }
  return out;
}
const rowsOf = (rows, area) => rows.flatMap((r, i) => (r.includes(area) ? [i] : []));

test('the bench has a layout from 0, 520, 900 and 1150 px', () => {
  assert.deepEqual(Object.keys(benchAreas()).sort((a, b) => a - b), ['0', '520', '900', '1150']);
});

test('the EM board is right of the myRIO at every width', () => {
  for (const [k, rows] of Object.entries(benchAreas())) {
    for (const r of rows.filter((x) => x.includes('em'))) {
      assert.ok(r.includes('myrio') && r.indexOf('em') > r.indexOf('myrio'), `${k}: ${r.join(' ')}`);
    }
    assert.ok(rows.some((r) => r.includes('em')), `${k}: an EM board`);
  }
});

test('under 900 px the generator is under the EM board from 520 px, and the scope is under all', () => {
  const t = benchAreas(), last = (rows, a) => Math.max(...rowsOf(rows, a));
  const beside = t['520'].find((r) => r.includes('keys'));
  assert.equal(beside[beside.indexOf('myrio') + 1], 'gen', '520: the generator beside the keypad, under the EM board');
  assert.ok(t['0'].find((r) => r.includes('keys')).every((a) => a !== 'gen'), '0: the generator under the keypad row');
  for (const k of ['0', '520']) {
    assert.ok(rowsOf(t[k], 'scope')[0] > Math.max(last(t[k], 'keys'), last(t[k], 'gen')), `${k}: the scope under all`);
    assert.deepEqual(t[k].find((r) => r.includes('scope')), ['scope', 'scope', 'scope'], `${k}: the scope's full width`);
  }
});

test('under 900 px the boards and the myRIO scale together, and the EM board takes the rest', () => {
  assert.equal(Bench.fit(1000), 1);
  assert.equal(Bench.fit(872), 1, '284 + 80 + 480 and two 14 px gaps');
  assert.equal(Bench.fit(28 + 422), 0.5);
  assert.equal(Bench.fit(28 + 633), 0.75);
  const narrow = new Map(mediaBlocks().find((b) => b.query === '(max-width: 899px)').rules);
  assert.match(narrow.get('.bench'), /grid-template-columns: calc\(284px \* var\(--fit, 1\)\) calc\(80px \* var\(--fit, 1\)\) minmax\(0, 1fr\);/);
  assert.equal(narrow.get('.bench > :is(.breadboard, .board, .myrio, .supply, .computer)').trim(), 'zoom: var(--fit, 1);');
  // The supply's jack over Vin (412 of the board's 600, the jack 82 px into the supply), in a rule
  // that outranks .supply's own, which comes later.
  assert.equal(narrow.get('.bench > .supply').trim(), 'margin-left: max(0px, calc(412 / 600 * 100% - 82px));');
});

test("the EM board's switches are sized in its own units, so they stay on its drawing", () => {
  const css = cssText();
  const rule = (sel) => new RegExp(`\\n${sel.replace(/[.]/g, '\\.')} \\{([^}]*)\\}`).exec(css)[1];
  assert.match(rule('.tact'), /width: calc\(26 \/ 600 \* 100cqw\); height: calc\(26 \/ 600 \* 100cqw\);/);
  assert.match(rule('.ampin'), /width: calc\(68 \/ 600 \* 100cqw\); height: calc\(18 \/ 600 \* 100cqw\);/);
  for (const sel of ['.tact', '.tact:hover', '.tact.down']) assert.doesNotMatch(rule(sel), /radial-gradient\([^)]*\dpx/, `${sel}: its cap in px`);
});

test('from 900 px the scope is under the EM board, with the generator to its left', () => {
  const t = benchAreas();
  for (const w of ['900', '1150']) {
    const rows = t[w];
    assert.equal(rowsOf(rows, 'scope')[0], Math.max(...rowsOf(rows, 'em')) + 1, `${w}: the scope right under the EM board`);
    const row = rows.find((r) => r.includes('gen') && r.includes('scope'));
    assert.ok(row && row.indexOf('gen') < row.indexOf('scope'), `${w}: the generator left of the scope`);
  }
  assert.deepEqual(rowsOf(t['1150'], 'gen'), rowsOf(t['1150'], 'scope'), '1150: side by side');
});

test('no layout has a row for the motor, and the myRIO spans the breadboard and keypad rows', () => {
  for (const [k, rows] of Object.entries(benchAreas())) {
    assert.ok(!rows.flat().includes('motor'), k);
    assert.deepEqual(rowsOf(rows, 'myrio'), [...rowsOf(rows, 'bread'), ...rowsOf(rows, 'keys')], `${k}: the myRIO's subgrid`);
  }
});

test('the speed chart is asked for only while the card is open', () => {
  const view = { a: 3, b: 0, aac: false, bac: true, div: 0.1, on: 'a', rise: true, level: 0.5, normal: true };
  assert.equal(Bench.stateQuery(view, false).get('chart'), '0');
  assert.equal(Bench.stateQuery(view, true).toString(), 'a=3&b=0&aac=0&bac=1&div=0.1&on=a&rise=true&level=0.5&normal=1&chart=10');
});

test("the motor's views are drawn only when they change", () => {
  const at = { turns: 2.5, sweep: 0.01, width: 60, height: 60, still: false };
  assert.equal(Bench.redraw(null, at), true, 'the first frame');
  assert.equal(Bench.redraw(at, { ...at }), false, 'the same: not drawn again');
  for (const [k, v] of [['turns', 2.51], ['sweep', 0], ['width', 0], ['height', 61], ['still', true]]) assert.equal(Bench.redraw(at, { ...at, [k]: v }), true, k);
});

test('the whole can opens the motor\'s speed, and its button is named for the motor', () => {
  const html = page(), b = /<button type="button" id="motor-stats"[^>]*>(.*?)<\/button>/.exec(html);
  assert.match(b[0], /style="--x: 480; --y: 205"/, 'centered on the can (450..510, 128..282)');
  assert.match(b[1], /^<span class="sr-only">Motor<\/span>/);
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../image/twin/panel/panel.css'), 'utf8');
  const rule = /\n#motor-stats \{([^}]*)\}/.exec(css)[1];
  assert.match(rule, /width: calc\(60 \/ 600 \* 100%\)/);
  assert.match(rule, /height: calc\(154 \/ 372 \* 100%\)/);
});
