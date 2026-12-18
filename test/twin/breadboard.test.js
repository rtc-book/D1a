// The panel's breadboard (image/twin/panel/index.html): the debouncing circuit
// it draws must be the book's flip-flop, wired as a student could copy it.
// node --test test/twin/breadboard.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '../../image/twin/panel/index.html'), 'utf8');
const drawing = html.slice(html.indexOf('<g class="debounced">'), html.indexOf('</svg>', html.indexOf('<g class="debounced">')));

// Where a point is on the breadboard: a rail, or a column of five holes.
const RAILS = { 13: 'Vdd', 21: 'top -', 159: 'bottom +', 167: 'GND' };
function node([x, y]) {
  for (const [ry, name] of Object.entries(RAILS)) if (Math.abs(y - ry) <= 1.5) return name;
  const col = Math.round((x - 14) / 9), cx = 14 + 9 * col;
  assert.ok(Math.abs(x - cx) <= 1.5, `x ${x} is between columns`);
  if (y >= 38 && y <= 78) return `top ${cx}`;
  if (y >= 100 && y <= 140) return `bottom ${cx}`;
  assert.fail(`(${x}, ${y}) isn't in a hole`);
}

// The two ends of an SVG path drawn with M, L, H, V, Q and C.
function ends(d) {
  const t = d.match(/[MLHVQC]|-?[\d.]+/g);
  let i = 0, x = 0, y = 0, first = null, cmd = null;
  const num = () => Number(t[i++]);
  while (i < t.length) {
    if (/[A-Z]/.test(t[i])) cmd = t[i++];
    if (cmd === 'M' || cmd === 'L') { x = num(); y = num(); }
    else if (cmd === 'H') x = num();
    else if (cmd === 'V') y = num();
    else if (cmd === 'Q') { i += 2; x = num(); y = num(); }
    else if (cmd === 'C') { i += 4; x = num(); y = num(); }
    first ??= [x, y];
  }
  return [first, [x, y]];
}

function circuit() {
  const parent = new Map();
  const find = (a) => { while (parent.has(a) && parent.get(a) !== a) a = parent.get(a); return a; };
  const join = (a, b) => { if (!parent.has(a)) parent.set(a, a); if (!parent.has(b)) parent.set(b, b); parent.set(find(a), find(b)); };
  const pins = {}, resistors = [], sw = {};
  for (const [, body] of drawing.matchAll(/<g>((?:(?!<\/?g[ >]).)*?)<\/g>/gs)) {
    const title = (/<title>(.*?)<\/title>/.exec(body) || [])[1] || '';
    if (/SN7438/.test(title)) {
      const at = (y) => [...body.matchAll(new RegExp(`<rect x="([\\d.]+)" y="${y}" width="3"`, 'g'))].map((m) => Number(m[1]) + 1.5).sort((a, b) => a - b);
      at(97).forEach((x, k) => { pins[k + 1] = `bottom ${x}`; });    // notch on the left: pin 1 at the bottom left
      at(75).forEach((x, k) => { pins[14 - k] = `top ${x}`; });
    } else if (/interrupt switch/.test(title)) {
      const xs = [...body.matchAll(/<rect x="([\d.]+)" y="[\d.]+" width="3"/g)].map((m) => Number(m[1]) + 1.5).sort((a, b) => a - b);
      assert.equal(xs.length, 3, 'the switch has three pins');
      ['common', 'NC', 'NO'].forEach((n, k) => { sw[n] = `bottom ${xs[k]}`; });
    } else if (/^Pullup/.test(title)) {
      const [a, b] = ends(/<path d="([^"]+)"/.exec(body)[1]);
      resistors.push([node(a), node(b)]);
    } else {
      for (const [, d] of body.matchAll(/<path d="([^"]+)"[^>]*stroke-width="2.6"/g)) {
        const [a, b] = ends(d);
        join(node(a), node(b));
      }
    }
  }
  const jack = (name) => {
    const m = new RegExp(`data-jack="breadboard\\.${name}"[^>]*cx="([\\d.]+)" cy="([\\d.]+)"`).exec(drawing);
    return node([Number(m[1]), Number(m[2])]);
  };
  return { net: (n) => find(n), pins, resistors, sw, vdd: jack('vdd'), gnd: jack('gnd'), dio0: jack('q') };
}

// The SN7438's gates, as in the book's figure of its pinout.
const GATES = [{ in: [1, 2], out: 3 }, { in: [4, 5], out: 6 }, { in: [9, 10], out: 8 }, { in: [12, 13], out: 11 }];

test('the debouncing circuit is the book\'s flip-flop, with Q* on A/DIO0', () => {
  const c = circuit(), net = c.net;
  assert.equal(Object.keys(c.pins).length, 14, 'the chip has 14 pins');
  const VDD = net(c.vdd), GND = net(c.gnd);
  assert.equal(net(c.pins[14]), VDD, 'pin 14, Vcc, is on Vdd');
  assert.equal(net(c.pins[7]), GND, 'pin 7 is on ground');
  assert.equal(net(c.sw.common), GND, 'the switch\'s common is on ground');
  const pulledUp = (n) => c.resistors.some(([a, b]) => (net(a) === VDD && net(b) === n) || (net(b) === VDD && net(a) === n));
  const gateWith = (n) => GATES.filter((g) => g.in.some((p) => net(c.pins[p]) === n));
  const NC = net(c.sw.NC), NO = net(c.sw.NO);
  assert.ok(pulledUp(NC) && pulledUp(NO), 'NC and NO each have a pullup');
  const [beta] = gateWith(NC), [alpha] = gateWith(NO);
  assert.equal(gateWith(NC).length, 1, 'NC goes to one gate, β');
  assert.equal(gateWith(NO).length, 1, 'NO goes to one gate, α');
  assert.notEqual(alpha, beta);
  const Q = net(c.pins[alpha.out]), Qstar = net(c.pins[beta.out]);
  const other = (g, n) => g.in.map((p) => net(c.pins[p])).find((m) => m !== n);
  assert.equal(other(alpha, NO), Qstar, 'α\'s other input is Q*, β\'s output');
  assert.equal(other(beta, NC), Q, 'β\'s other input is Q, α\'s output');
  assert.ok(pulledUp(Q) && pulledUp(Qstar), 'both outputs have pullups');
  assert.equal(net(c.dio0), Qstar, 'A/DIO0 is on Q*');
  for (const n of [Q, Qstar, NC, NO]) assert.ok(![VDD, GND].includes(n), 'no signal is tied to Vdd or ground');
  assert.equal(new Set([Q, Qstar, NC, NO]).size, 4, 'the four signals are apart');
});
