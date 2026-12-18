# T1a twin panel, round 3: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rico's round-3 notes: the breadboard view, the EM board's unused parts, cables that reach the board, the motor's faces, pressed switches, the motor's numbers and drawer, and the layout.

**Architecture:** The panel's files in `image/twin/panel/`: data and pure functions in `bench.js` (tested in Node), the drawing in `index.html`, styles in `panel.css`, per-frame drawing in `panel.js`, cables in `cables.js`.

**Tech Stack:** HTML, CSS grid, SVG, canvas; Node's test runner.

**Spec:** `docs/superpowers/specs/2026-12-18-t1a-twin-panel-round3-design.md`

## Global Constraints

- Tests: `node --test test/twin/bench.test.js test/twin/breadboard.test.js`.
- Browser checks on the panel container (`scratchpad/free/sync-panel.sh`, port 4790), at 420, 760, 1000 and 1400 px, dark and light.
- The pressed ring uses `var(--active)`; the can's numbers are at least 8 px.
- Commit messages have no attribution lines.

## Review Focus

- The drawer's state survives a reload, and choosing a lab setup doesn't change it.
- Cables to the EM board's jacks show up to the board's edge at every width, including the stacked layout under 700 px.
- The can's numbers at 420 px: legible, not over the leads or the band.
- The knurl around the blur speed: no strobing back and forth.
- The pressed ring in light and dark, and on the circuit view's switch.

---

### Task 1: Breadboard view shows only the breadboard

**Files:** `image/twin/panel/panel.css`; test `test/twin/breadboard.test.js`

- [ ] Test "Breadboard view shows no schematic": every rule in `panel.css` that shows `.debounced` or `.simple` (display other than none) scopes it to `.bb`. Run: RED.
- [ ] Scope `.breadboard .debounced`, `.breadboard[data-debounced] .simple` and `.breadboard[data-debounced] .debounced` to `.bb`. Run: GREEN. Browser: debounce on, Breadboard view: one drawing.
- [ ] Commit.

### Task 2: The EM board has only what the labs use; cables reach it

**Files:** `index.html`, `panel.css`, `bench.js`; tests `test/twin/bench.test.js`

**Produces:** jack `em.DIO3` (`data-out="up"`) at the Amp Input switch's DIO3 pin (179.3, 136); `MEASURED_AT[3] = { at: ['em', 'DIO3'], kind: 'probe', name: 'C/DIO3 at the Amp Input switch' }`.

- [ ] Tests: "the EM board has only what the labs use" (no J7, Amp Trim, Enable or ENC1 in `index.html`); the scope-signal test expects `em.DIO3 probe` for 3; "cables show up to the EM board" (`.em` has no background in `panel.css`). Run: RED.
- [ ] Remove the four parts and their silk; add the DIO3 jack; drop `.em` from the background rule. Run: GREEN. Browser: lab 4 and All parts, the cables to AI0 and Amp at 1400 and 420 px.
- [ ] Commit.

### Task 3: The motor's faces

**Files:** `bench.js`, `index.html`, `panel.js`; test `test/twin/bench.test.js`

**Produces:** `Bench.knurl(turns, swept, n) → { band: true } | { lines: [{ x, shade }] }`: `x` from 0 to 1 across the sleeve, for each line on the near half; `shade` from 0 (edge) to 1 (middle); `band` when `swept` (radians this frame) is over `π / n`.

- [ ] Tests "the knurl turns with the shaft" (lines move one way as turns grows; the same at turns + 1/n; x in 0..1, symmetric at turns 0) and "the knurl blurs when a frame moves it more than half its spacing". Run: RED.
- [ ] `Bench.knurl`; the sleeve's static lines become `<g id="knurl">`, drawn each frame by `drawMotor` (a band rect when blurred); the end view: one tick, no jaws or rim ticks. Run: GREEN. Browser: at rest, slow (−0.3 V), fast (−1.5 V).
- [ ] Commit.

### Task 4: A pressed switch shows

**Files:** `panel.css`; test `test/twin/bench.test.js`

- [ ] Test "a held switch is ringed": `.tact.down` and `.lever.down` set a `box-shadow` with `var(--active)`. Run: RED.
- [ ] The styles: the cap sinks and darkens, the ring. Run: GREEN. Browser: hold Print, the interrupt switch in both views, light and dark.
- [ ] Commit.

### Task 5: The motor's numbers on its can; the drawer opens on a click

**Files:** `bench.js`, `index.html`, `panel.css`, `panel.js`; tests `test/twin/bench.test.js`

**Produces:** `Bench.motorStats(motor) → [speed, position, current]` as strings: `'12.3 rad/s'`, `'−867.6 rev'`, `'45 mA'` (minus sign U+2212); `#motor-stats`, a button over the can with `aria-controls="motor"` and `aria-expanded`; `#bench[data-drawer="open"]` while the drawer shows. `Bench.drawerOpen` and `#wheel-speed` are removed.

- [ ] Tests: `motorStats` formats; "the can shows the motor's numbers and opens the drawer" (`#motor-stats` inside the EM board, `aria-controls="motor"`); "no setup opens the drawer" (`drawerOpen` gone); the speed-label test becomes "the end view has no speed label". Run: RED.
- [ ] Implement; the drawer's state kept as `drawer` in the browser; its h2 closes it. Run: GREEN. Browser: click the can, reload, change the lab setup.
- [ ] Commit.

### Task 6: The layout

**Files:** `panel.css`; test `test/twin/bench.test.js`

- [ ] Test "the scope is under the EM board, or under the open drawer, with the generator to its left": from `panel.css`'s grid templates for 900 px and 1150 px, closed and open: `motor` only in the open ones; the scope's first row is the row after the EM board's (closed) or the drawer's (open); `gen` is left of `scope` in a row; at 1150 px, `gen` and `scope` share a row. Run: RED.
- [ ] The templates (replacing the 1320 px one). Run: GREEN. Browser at 760, 1000, 1200 and 1568 px, drawer open and closed.
- [ ] Commit.

### Task 7: Docs and the whole suite

**Files:** `docs/twin.md`; the book's `chapters/target-system-hardware-setup/t1a-twin.md`

- [ ] A.5: the Motor row (numbers on the can, the drawer opens on a click, the end view's tick), the fold paragraph; `docs/twin.md`'s test rows if they change.
- [ ] Whole suite (`round2-suite.sh` pointed at this plan's workspace) after rebuilding `d1a:bench`; `book-check.sh`.
- [ ] Commit in both repositories; the book stays local.
