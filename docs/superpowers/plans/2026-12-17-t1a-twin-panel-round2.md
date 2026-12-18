# T1a twin panel, round 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The panel says it's the twin everywhere, names the running program on the twin's myRIO, puts the motor on the EM board with an end view of its chuck, and adds a live circuit view of the interrupt switch.

**Architecture:** The server adds `target` and `source` to `/state`; bench.js gains pure functions for the chip, the start, the drawer and the circuit's levels (tested with Node); index.html, panel.css and panel.js draw them; static checks of index.html in the Node tests pin the drawings' structure.

**Tech Stack:** C (server, clock plugin), bash (myrio), plain JS/HTML/CSS (panel), node:test, the integration test 80-twin.

**Spec:** `docs/superpowers/specs/2026-12-17-t1a-twin-panel-round2-design.md`

## Global Constraints

- The twin's color: dark scheme fill `#d9a83a` with ink `#1d1600`; light scheme fill `#f0c75e` with ink `#3d2a00` and frame `#b07d00`.
- Status lines: running "`NAME` is running on the twin."; paused "`NAME` is stopped in the debugger, and so are the twin's motor and clock."; none "No program is running on the twin. To run a lab, open its main.c and press KEYS."
- Board notice: "Labs run on the myRIO now, so the twin isn't running them. To run them on the twin, click **Runs on: myRIO** in VS Code's status bar."
- Chip tooltip: "On the twin, your program runs in an emulator of the myRIO's ARM processor, in the development container on this computer. On a myRIO, the same program runs on the ARM processor in its Zynq chip."
- Reduced motion: no start motion, no smear animation beyond the existing rule.
- Tests: `node --test test/twin/bench.test.js test/twin/breadboard.test.js`; `bash scratchpad/free/t80.sh d1a:bench` for the server; whole suite `scratchpad/free/final-suite.sh`.

## Review Focus

- A server started without `--workspace` (an old myrio, `panel.sh`): `/state` has no `target`, and the panel shows no notice.
- A target file with spaces or a newline ("twin\n"): read as twin, like myrio.
- A program whose folder has no main.c (a sandbox renamed): the chip shows the folder's name.
- The page loaded while a program already runs: no start motion (only a new run moves).
- Narrow widths (VS Code's side panel, ~420 px): the EM board with the motor, the end view and the drawer stay legible and the overlays stay on their parts.

---

### Task 1: The server says where labs run and which source runs

**Files:** Modify `image/twin/t1a.h` (T1a: `char source[64]`), `image/twin/clock.c` (read `T1A_SOURCE`), `image/twin/server.c` (`--workspace DIR`; `target`, `source` in state), `image/bin/myrio` (`use_twin`: `T1A_SOURCE`, `--workspace "$root"`); Test `test/integration/80-twin.sh`.

**Interfaces:** Produces `/state` fields `"source":"twin-demo/main.c"` and `"target":"twin"|"board"|"unknown"` (absent without `--workspace`).

- [ ] Step 1: In 80-twin, after "the state has the pins": assert `/state` has `"source":"twin-demo/main.c"` (the test workspace's twin-demo has main.c) and `"target":"twin"`; run `myrio target board`, wait for `"target":"board"`, run `myrio target twin` back.
- [ ] Step 2: Build d1a:bench, run t80 → those assertions FAIL.
- [ ] Step 3: Implement. Target: read `DIR/.myrio/target` on each `/state`, drop white space; empty or missing → board; twin, board, else unknown.
- [ ] Step 4: Rebuild, t80 → all pass.
- [ ] Step 5: Commit.

### Task 2: The bench's data for the chip, the start, the drawer and the circuit

**Files:** Modify `image/twin/panel/bench.js`; Test `test/twin/bench.test.js`.

**Interfaces:** Produces
- `Bench.chip(state) -> {program, status, kind}`: running → `{program: source || name, status: 'running', kind: 'run'}`; paused → status `'stopped'`, kind `'pause'`; not running → `{program: 'no program', status: 'idle', kind: 'none'}`.
- `Bench.started(lastRuns, state) -> boolean`: true when `lastRuns` is a number, `state.running`, and `state.runs !== lastRuns`.
- `Bench.drawerOpen(setupId) -> boolean`: the setup uses the motor.
- `Bench.levels(debounced, pressed, level) -> {[node]: 0|1}`: plain: `{gnd: 0, no: level}`; debounced: `{vdd: 1, gnd: 0, nc: pressed?1:0, no: pressed?0:1, qn: level, q: 1-level}`.
- `Bench.cables` no longer has `leads` or `encoder`; `PARTS.motor.what` names the leads (motor terminals) and the encoder (ENC0).

- [ ] Step 1: Tests: 'the chip names the source, else the name, and the state'; 'a start is a new run, not the first look'; 'the drawer opens for the setups that use the motor' (lab4, lab7, lab8, all open; labs0-3, lab5, lab6 closed); 'the circuit's levels follow the switch and DIO0'; 'the motor is on the EM board, so its leads and encoder are no cables' (no cable id leads/encoder; describe('motor') matches /motor terminals/ and /ENC0/).
- [ ] Step 2: Run → FAIL (functions missing).
- [ ] Step 3: Implement; remove the `leads` and `encoder` kinds from cables.js.
- [ ] Step 4: Run → PASS. Step 5: Commit.

### Task 3: The twin, said everywhere: frame, tag, mark, status, board notice, chip, start

**Files:** Modify `index.html`, `panel.css`, `panel.js`; Test `test/twin/bench.test.js` (static checks of index.html).

**Interfaces:** Consumes Task 1's `target`, `source`, Task 2's `chip`, `started`.

- [ ] Step 1: Static tests: 'the page says it is the twin' (a `.twintag` with "simulated on this computer, not a myRIO"; `.twin-mark` in the myRIO; `#cpu` with the chip tooltip; `#mode` hidden at load).
- [ ] Step 2: Run → FAIL. Step 3: Implement: `<div class="twin">` wraps header, notices and bench; status lines; `#mode` + `.twin[data-target=board]` dims the bench; chip text fit to its width; the start token moves along `path.route[data-cable=usb]` from its end to its start over 1.2 s.
- [ ] Step 4: Run → PASS; browser: running, paused, none, board, the start at 1300 and 420 px; reduced motion. Step 5: Commit.

### Task 4: The motor on the EM board, its end view, and the drawer

**Files:** Modify `index.html` (EM viewBox `0 0 600 372`, motor group `data-part="motor"`, leads to J11, encoder to ENC0, chuck; `#wheel` canvas and `#wheel-speed` over the end view; the motor case as the drawer), `panel.css` (overlays /600 and /372; grid with the drawer under the EM board), `panel.js` (end view drawing; drawer folding by `drawerOpen`; remove the 3D code); Test `test/twin/bench.test.js`.

- [ ] Step 1: Static tests: 'the motor is drawn on the EM board, with its leads and encoder cable' (the EM svg's `g[data-part=motor]` has paths ending at J11's terminals and at the ENC0 plug; the motor's length/width between 2.2 and 2.8); 'the drawer shows speed, position and current in its head'.
- [ ] Step 2: Run → FAIL. Step 3: Implement. Step 4: Run → PASS; browser: labs 4 (open, turning), 6 (closed, motor dimmed), widths 1300/900/420. Step 5: Commit.

### Task 5: The circuit view

**Files:** Modify `index.html` (Breadboard / Circuit buttons; two `svg.schem`, plain and debounced, wires with `data-node`), `panel.css`, `panel.js` (levels each frame; the switch's two positions); Test `test/twin/breadboard.test.js`.

- [ ] Step 1: Tests: "the circuit view's nodes are the levels' nodes" (every `data-node` in each schematic is a key of `Bench.levels` for that circuit, and each key is drawn); 'the debounced circuit is the corrected figure' (DIO0's label is on the qn node; NC goes to β, NO to α by their gate groups).
- [ ] Step 2: Run → FAIL. Step 3: Implement. Step 4: Run → PASS; browser: press the switch in both circuits. Step 5: Commit.

### Task 6: Docs and the whole suite

**Files:** Modify `docs/twin.md`; book `chapters/target-system-hardware-setup/t1a-twin.md` (the panel table: the twin's frame and chip, the motor and its drawer, the circuit view; board mode; the fold sentence).

- [ ] Step 1: Write. Step 2: `final-suite.sh` → all pass; `book-check.sh` → built and valid. Step 3: Commit both repos (book branch stays local).
