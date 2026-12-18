/* The T1a bench as data: its parts, the myRIO pins they use, each lab's setup,
 * and the cables between the parts. No DOM: the panel (panel.js, cables.js)
 * draws from it, and test/twin/bench.test.js tests it with Node.
 *
 * A cable end is [part, jack]. The panel has an element with
 * data-jack="<part>.<jack>" for every end a cable can have. */
'use strict';
const Bench = (() => {
  // Oscilloscope signals: the values are the twin's (t1a.h, SIG_*), and browsers keep them.
  const SIGNALS = [
    ['-1', 'Off'], ['0', 'C/AI0, generator'], ['1', 'C/AO0, motor'], ['2', 'C/AO1, filter'], ['3', 'C/DIO3, motor PWM'],
    ['4', 'A/DIO0, switch'], ['5', 'Amp, amplifier input'],
  ];

  const PARTS = {
    myrio: { name: 'myRIO', what: 'The myRIO-1900, with connectors A and B on one side and C on the other.' },
    keypad: { name: 'Keypad and display', what: 'The keypad and display board, plugged into connector B.' },
    breadboard: { name: 'Breadboard', what: "Lab 5's interrupt switch, alone or through the debouncing circuit." },
    em: { name: 'EM board', what: 'The electromechanical board, on connector C: the amplifier, the Amp Input switch, Print and Stop, and the BNC jacks.' },
    motor: { name: 'Motor', what: "The motor, held to the EM board, with a drill chuck on its shaft for a flywheel. Its leads go to the EM board's motor terminals, and its encoder's cable to ENC0: C/DIO0 and C/DIO2." },
    supply: { name: 'Power supply', what: 'The 12 V supply for the EM board.' },
    generator: { name: 'Function generator', what: 'The function generator, with a Y-adapter on its output.' },
    scope: { name: 'Oscilloscope', what: 'The oscilloscope.' },
    computer: { name: 'Development computer', what: 'The development computer, where you write and build the program, connected by USB.' },
  };

  const ALWAYS = ['myrio', 'computer', 'keypad'];
  const SETUPS = [
    { id: 'labs0-3', name: 'Labs 0 to 3', labs: [0, 1, 2, 3], inUse: ALWAYS, ampin: null, scope: { a: '-1', b: '-1' } },
    { id: 'lab4', name: 'Lab 4', labs: [4], inUse: [...ALWAYS, 'em', 'motor', 'supply', 'scope'], ampin: 'dio3',
      scope: { a: '5', av: '0.5', b: '-1', div: '0.01', on: '0', rise: '1', level: '0.5', normal: false } },
    { id: 'lab5', name: 'Lab 5', labs: [5], inUse: [...ALWAYS, 'breadboard', 'scope'], ampin: null,
      scope: { a: '4', av: '2', b: '-1', div: '0.0005', on: '0', rise: '0', level: '2.5', normal: true } },
    { id: 'lab6', name: 'Lab 6', labs: [6], inUse: [...ALWAYS, 'em', 'generator', 'scope'], ampin: null,
      scope: { a: '0', av: '2', b: '2', bv: '2', div: '0.02', on: '0', rise: '1', level: '0', normal: false } },
    { id: 'lab7', name: 'Lab 7', labs: [7], inUse: [...ALWAYS, 'em', 'motor', 'supply'], ampin: 'ao0',
      scope: { a: '-1', av: '0.5', b: '-1', div: '0.1', on: '0', rise: '1', level: '0.5', normal: false } },
    { id: 'lab8', name: 'Lab 8', labs: [8], inUse: [...ALWAYS, 'em', 'motor', 'supply'], ampin: 'ao0',
      scope: { a: '-1', av: '0.5', b: '-1', div: '0.1', on: '0', rise: '1', level: '0.5', normal: false } },
    { id: 'all', name: 'All parts', labs: [], inUse: Object.keys(PARTS), ampin: null, scope: null },
  ];
  const byId = (id) => SETUPS.find((s) => s.id === id);
  const setupOf = (lab) => SETUPS.find((s) => s.labs.includes(lab))?.id ?? null;

  // local: what this browser keeps. scopeLab: the lab the scope was last set up
  // for by itself; seen: the twin's last lab when last looked at; override: a
  // setup chosen from the menu, shown until the twin's last lab changes.
  const tidy = (local) => ({
    scopeLab: Number.isInteger(local?.scopeLab) ? local.scopeLab : null,
    seen: Number.isInteger(local?.seen) ? local.seen : null,
    override: byId(local?.override) ? local.override : null,
  });
  function follow(kept, twinLab) {
    const local = tidy(kept);
    if (twinLab !== local.seen) { local.seen = twinLab; local.override = null; }
    const lab = setupOf(twinLab);
    let preset = null;
    // A choice from the menu holds until the twin's lab changes: the states in
    // between still carry the old lab, and mustn't set the scope up for it.
    if (lab && twinLab !== local.scopeLab && !local.override) { preset = byId(lab).scope; local.scopeLab = twinLab; }
    return { local, setup: local.override ?? lab ?? 'all', preset };
  }
  function choose(kept, id) {
    const local = tidy(kept), s = byId(id);
    local.override = id;
    if (!s.labs.length) return { local, setup: id, post: null, preset: null };
    local.scopeLab = s.labs[0];
    return { local, setup: id, post: `lab lab${s.labs[0]}`, preset: s.scope };
  }

  // Where each scope signal is measured, and with what.
  const MEASURED_AT = {
    0: { at: ['generator', 'y'], kind: 'bnc', name: 'Function generator' },
    1: { at: ['em', 'AO0'], kind: 'bnc', name: 'C/AO0' },
    2: { at: ['em', 'AO1'], kind: 'bnc', name: 'C/AO1' },
    3: { at: ['em', 'DIO3'], kind: 'probe', name: 'C/DIO3 at the Amp Input switch' },
    4: { at: ['breadboard', 'dio0'], kind: 'clip', name: 'A/DIO0 on the breadboard' },
    5: { at: ['em', 'Amp'], kind: 'bnc', name: 'The Amp jack' },
  };
  const cable = (id, kind, from, to, label, more = {}) => ({ id, kind, from, to, channel: null, color: null, label, ...more });
  // The cables of a setup: those between the parts it uses, and the scope's,
  // which follow its channels in every setup. The rest aren't drawn: in the lab
  // they aren't connected for it.
  function cables(view, debounced, setup = 'all') {
    const uses = (byId(setup) ?? byId('all')).inUse;
    const list = [
      cable('generator', 'bnc', ['generator', 'y'], ['em', 'AI0'], 'Function generator to C/AI0'),
      cable('power', 'power', ['supply', 'out'], ['em', 'power'], 'Power supply, 12 V, to the EM board'),
      cable('usb', 'usb', ['myrio', 'usb'], ['computer', 'usb'], "myRIO's USB to the development computer"),
    ];
    if (debounced) list.push(
      cable('vdd', 'jumper', ['myrio', 'A/+5V'], ['breadboard', 'vdd'], 'A/+5V, pin 1, to Vdd on the breadboard', { color: 'red' }),
      cable('dio0', 'jumper', ['myrio', 'A/DIO0'], ['breadboard', 'q'], "A/DIO0, pin 11, to the flip-flop's Q* output", { color: 'yellow' }),
      cable('dgnd', 'jumper', ['myrio', 'A/DGND'], ['breadboard', 'gnd'], 'A/DGND, pin 12, to ground on the breadboard', { color: 'black' }));
    else list.push(
      cable('dio0', 'jumper', ['myrio', 'A/DIO0'], ['breadboard', 'no'], "A/DIO0, pin 11, to the switch's NO contact", { color: 'yellow' }),
      cable('dgnd', 'jumper', ['myrio', 'A/DGND'], ['breadboard', 'com'], "A/DGND, pin 12, to the switch's common contact", { color: 'black' }));
    for (const [channel, key] of [[1, 'a'], [2, 'b']]) {
      const m = MEASURED_AT[view?.[key]];
      if (m) list.push(cable(`scope${channel}`, m.kind, m.at, ['scope', `ch${channel}`], `${m.name} to oscilloscope channel ${channel}`, { channel }));
    }
    return list.filter((c) => c.channel || (uses.includes(c.from[0]) && uses.includes(c.to[0])));
  }
  function dimmed(setupId, c) {
    const s = byId(setupId);
    return !!s && !(s.inUse.includes(c.from[0]) && s.inUse.includes(c.to[0]));
  }
  function describe(part, view, debounced, setup = 'all') {
    const p = PARTS[part], ends = cables(view, debounced, setup).filter((c) => c.from[0] === part || c.to[0] === part).map((c) => c.label);
    return `${p.name}. ${p.what}${ends.length ? ` Connections: ${ends.join('; ')}.` : ''}`;
  }

  // The myRIO's pins the bench uses (NI's MXP and MSP pinouts).
  const LABS = ['labs0-3', 'lab4', 'lab5', 'lab6', 'lab7', 'lab8'], EM = ['lab4', 'lab6', 'lab7', 'lab8'], MOTOR = ['lab4', 'lab7', 'lab8'];
  const pin = (conn, n, name, use, setups) => ({ conn, pin: n, name, use, setups });
  const PINS = [
    pin('A', 1, '+5V', "Vdd for lab 5's debouncing circuit", ['lab5']),
    pin('A', 11, 'DIO0', 'the interrupt switch', ['lab5']),
    pin('A', 12, 'DGND', 'ground for the breadboard', ['lab5']),
    pin('B', 1, '+5V', 'power for the keypad and display', LABS),
    pin('B', 8, 'DGND', 'ground for the keypad and display', LABS),
    ...[11, 13, 15, 17, 19, 21, 23, 25].map((n, k) => pin('B', n, `DIO${k}`, k < 4 ? `keypad column ${k + 1}` : `keypad row ${k - 3}`, LABS)),
    pin('B', 14, 'UART.TX', 'the display', LABS),
    pin('C', 1, '+15V', 'the EM board', EM),
    pin('C', 2, '−15V', 'the EM board', EM),
    pin('C', 3, 'AGND', 'analog ground', EM),
    pin('C', 4, 'AO0', 'the AO0 jack, and the Amp Input switch', ['lab6', 'lab7', 'lab8']),
    pin('C', 5, 'AO1', 'the AO1 jack', ['lab6']),
    pin('C', 6, 'AGND', 'analog ground', EM),
    pin('C', 7, 'AI0+', 'the AI0 jack', ['lab6']),
    pin('C', 8, 'AI0−', 'the AI0 jack', ['lab6']),
    pin('C', 9, 'AI1+', 'the AI1 jack', []),
    pin('C', 10, 'AI1−', 'the AI1 jack', []),
    pin('C', 11, 'DIO0', 'ENC0.A, the encoder', MOTOR),
    pin('C', 12, 'DIO1', 'Print', ['lab4']),
    pin('C', 13, 'DIO2', 'ENC0.B, the encoder', MOTOR),
    pin('C', 14, 'DIO3', 'run, to the Amp Input switch', ['lab4']),
    pin('C', 16, 'DIO5', 'Stop', ['lab4']),
    pin('C', 19, 'DGND', 'digital ground', EM),
    pin('C', 20, '+5V', 'Print, Stop and the encoder', MOTOR),
  ];

  // What a pin shows in the myRIO's pins view, from /state's pins: high or low
  // for DIO, volts for AO and AI (AIn+ carries the input's volts), else nothing.
  function pinState(p, pins) {
    const dio = /^DIO(\d)$/.exec(p.name), ao = /^AO(\d)$/.exec(p.name), ai = /^AI(\d)\+$/.exec(p.name);
    if (dio) return (pins[p.conn.toLowerCase()] >> dio[1]) & 1 ? 'high' : 'low';
    const v = ao ? pins.ao[ao[1]] : ai ? pins.ai[ai[1]] : null;
    return v === null ? '' : `${v.toFixed(2).replace(/^-(0\.00)$/, '$1').replace('-', '−')} V`;
  }

  // The myRIO's chip: which program runs on the twin, from /state, and how.
  function chip(state) {
    if (!state.running) return { program: 'no program', status: 'idle', kind: 'none' };
    const program = state.source || state.name;
    return state.paused ? { program, status: 'stopped', kind: 'pause' } : { program, status: 'running', kind: 'run' };
  }
  // Whether a program started since the panel last looked: a new run, not the first look.
  const started = (lastRuns, state) => typeof lastRuns === 'number' && !!state.running && state.runs !== lastRuns;
  // The shaft's turns at time t, between the states received around then
  // ({ at, turns }, oldest first); held at the first or last, never guessed ahead.
  function turnsAt(samples, t) {
    if (!samples.length) return null;
    if (t <= samples[0].at) return samples[0].turns;
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1], b = samples[i];
      if (t < b.at) return a.turns + ((b.turns - a.turns) * (t - a.at)) / (b.at - a.at);
    }
    return samples[samples.length - 1].turns;
  }
  // Where the motor's speed card goes, in the bench's pixels, from the bench's,
  // the EM board's and the can's boxes ({ left, top, right, bottom }): right of
  // the board, level with the can and tied to it by a line, when the bench has
  // room there; otherwise under the chuck and the end view, its right edge on
  // the board's, with a notch under the can, reaching left over the myRIO when
  // the board is narrower than the card. It grows out of the can (origin, in
  // the card's own pixels).
  const SPEED_WIDE = 300, SPEED_GAP = 16;
  function speedPlace({ bench, em, can }) {
    const middle = (can.top + can.bottom) / 2, center = (can.left + can.right) / 2;
    if (bench.right - em.right >= SPEED_WIDE + SPEED_GAP) {
      const left = em.right + SPEED_GAP, top = can.top - 8;
      return { side: 'right', left, top, width: SPEED_WIDE, origin: [0, middle - top], tether: [can.right, middle, left, middle], notch: null };
    }
    const width = Math.min(SPEED_WIDE, em.right - bench.left), left = em.right - width;
    return { side: 'below', left, top: em.top + (350 / 372) * (em.bottom - em.top), width, origin: [center - left, 0], tether: null, notch: center - left };
  }
  // Under 900 px the bench keeps its arrangement: the breadboard, the keypad,
  // the myRIO, the power supply and the computer's label scale together by this
  // factor, and the EM board takes the rest of a bench `width` px wide, at least
  // 480/844 of it: its least share before the rest shrinks. 28 is two gaps.
  const fit = (width) => Math.min(1, (width - 28) / (284 + 80 + 480));
  // The query for the twin's state: the scope's settings, and the speed chart
  // only while the motor's speed card is open.
  const stateQuery = (view, drawerOpen) => new URLSearchParams({
    a: view.a, b: view.b, aac: +view.aac, bac: +view.bac, div: view.div, on: view.on, rise: view.rise,
    level: view.level, normal: +view.normal, chart: drawerOpen ? 10 : 0,
  });
  // Whether the motor's views need drawing again: the last frame's and this
  // one's { turns, sweep, width, height, still }.
  const redraw = (last, next) => !last || ['turns', 'sweep', 'width', 'height', 'still'].some((k) => last[k] !== next[k]);
  // The shaft's speed at time t, in turns per ms of the twin's time: the slope
  // between the states around t, or of the nearest two.
  function slopeAt(samples, t) {
    if (samples.length < 2) return 0;
    let i = 1;
    while (i < samples.length - 1 && t >= samples[i].at) i++;
    const a = samples[i - 1], b = samples[i];
    return b.at > a.at ? (b.turns - a.turns) / (b.at - a.at) : 0;
  }
  // Keeps the last `keep` states ({ at, arrived, turns }); a twin that started
  // again, its time going back, drops those from before.
  function addSample(samples, s, keep = 8) {
    if (samples.length && s.at < samples[samples.length - 1].at) samples.length = 0;
    samples.push(s);
    while (samples.length > keep) samples.shift();
    return samples;
  }
  // The motor's views have a clock of their own, in the twin's time (ms): `lag`
  // display ms behind the newest state, going at the twin's pace over the states
  // kept, and drawn gently toward that mark, so that a state that comes early or
  // late makes the shaft neither jump nor hold. It never passes the newest state
  // and never goes back, unless the twin started again.
  function viewClock(prev, samples, now, lag) {
    if (!samples.length) return null;
    const a = samples[0], z = samples[samples.length - 1];
    const pace = z.arrived > a.arrived ? Math.min(1.5, Math.max(0, (z.at - a.at) / (z.arrived - a.arrived))) : 0;
    const mark = Math.min(z.at, z.at + pace * (now - z.arrived - lag));
    if (!prev || prev.at > z.at || mark - prev.at > 1000) return { at: mark, now };
    const dt = Math.max(0, now - prev.now), ahead = prev.at + pace * dt;
    const at = ahead + Math.min(1, dt / 400) * (mark - ahead);
    return { at: Math.min(z.at, Math.max(prev.at, at)), now };
  }
  // How far the end view's tick is blurred, from the shaft's turn this frame
  // (rad) and its speed (rad/s). With less motion asked for, it's a ring from
  // the speed at which it was one when drawn with each state, 12 times a second.
  const motorBlur = (sweep, speed, still) => (still && Math.abs(speed) / 12 > 0.6 ? 2 * Math.PI : Math.min(Math.abs(sweep), 2 * Math.PI));
  // The knurl on the chuck's sleeve, seen from above: n lines around it, each
  // at x (0 to 1 across the sleeve) with its shade (1 facing the viewer, 0 at
  // the edge). The near side moves the way the end view's top point does: left
  // as the turns grow. A frame that moves the lines more than half their
  // spacing would make them strobe; then they're an even band, as a camera
  // would see them. From a band, they're lines again under 3/4 of that, so
  // a speed near it doesn't flicker between the two.
  // With less motion asked for (still), it's a band whenever the shaft turns.
  function knurl(turns, swept, n, wasBand = false, still = false) {
    if (swept > (still ? 0 : (wasBand ? 0.75 : 1) * Math.PI / n)) return { band: true };
    const lines = [];
    for (let i = 0; i < n; i++) {
      const a = 2 * Math.PI * (i / n - turns), shade = Math.cos(a);
      if (shade > 1e-9) lines.push({ x: 0.5 + 0.5 * Math.sin(a), shade });
    }
    return { lines };
  }
  // A font size that fits a text `scroll` wide into `width`, from `size` down to
  // `min`, with half a pixel to spare: text a fraction of a pixel too wide ends
  // in an ellipsis.
  function fitSize(size, min, width, scroll) {
    const room = width - 0.5;
    return !width || scroll <= room ? size : Math.max(min, (size * room) / scroll);
  }
  // The status line: what the twin runs. In board mode it asks for no build,
  // since a build would run on the myRIO.
  function status(state, keys) {
    const { name, running, paused } = state;
    if (!running) return boardNotice(state) ? 'No program is running on the twin.'
      : `No program is running on the twin. To run a lab, open its main.c and press ${keys}.`;
    return paused ? `${name} is stopped in the debugger, and so are the twin's motor and clock.` : `${name} is running on the twin.`;
  }
  // When labs run on the board and the twin runs nothing, the panel says so:
  // the twin isn't what's running the student's program.
  const boardNotice = (state) => state.target === 'board' && !state.running;
  // A number with a true minus sign, and no minus zero.
  const signed = (v, digits) => v.toFixed(digits).replace(/^-(0(\.0*)?)$/, '$1').replace('-', '\u2212');
  // The motor's numbers as its can shows them: speed in rpm, as a tachometer
  // reads it, position and current.
  const motorStats = (m) => [`${signed((m.speed * 60) / (2 * Math.PI), 0)} rpm`, `${signed(m.turns, Math.abs(m.turns) < 999.95 ? 1 : 0)} rev`, `${signed(m.current * 1000, 0)} mA`];

  // Each node's level, 1 high or 0 low, in the circuit view: the plain switch
  // (NO to A/DIO0, common to ground) or the debouncing flip-flop of figure 5.16
  // (NC to β, NO to α, Q* to A/DIO0). Released, the common contact is on NC.
  // level is A/DIO0's.
  function levels(debounced, pressed, level) {
    const l = level ? 1 : 0;
    if (!debounced) return { gnd: 0, no: l };
    return { vdd: 1, gnd: 0, nc: pressed ? 1 : 0, no: pressed ? 0 : 1, q: 1 - l, qn: l };
  }

  return { SIGNALS, PARTS, SETUPS, setupOf, follow, choose, MEASURED_AT, cables, dimmed, describe, PINS, pinState, chip, started, boardNotice, turnsAt, slopeAt, addSample, viewClock, motorBlur, redraw, stateQuery, speedPlace, fit, knurl, fitSize, status, motorStats, levels };
})();
if (typeof module === 'object' && module.exports) module.exports = Bench;
