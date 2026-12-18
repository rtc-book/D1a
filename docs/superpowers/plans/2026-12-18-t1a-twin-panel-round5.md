# T1a twin panel, round 5 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** rpm on the can, ENC0 by the motor, cables only where their setup uses them, a floating speed card for the motor, and narrow layouts that keep the EM board beside the myRIO.

**Architecture:** Pure logic goes in `image/twin/panel/bench.js` and is tested with Node; the page (`index.html`, `panel.css`, `panel.js`) uses it. The card is absolutely placed in the bench by `Bench.speedPlace`; the narrow bench scales its boards by `--fit` from `Bench.fit`.

**Tech Stack:** plain HTML, CSS, JS; `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-18-t1a-twin-panel-round5-design.md`

## Global Constraints

- Tests: `node --test test/twin/bench.test.js test/twin/breadboard.test.js`.
- Copy: sentence case, plain words; a true minus sign (U+2212) in numbers.
- Layout tests parse `panel.css` (`benchAreas()`); keep the grid templates on `.bench` selectors.
- No change to the twin's model (`t1a.c`, `server.c`).

## Review Focus

1. Window widths between the breakpoints (899/900, 519/520, 1371/1372 where the card's side changes): no overlap of the card with the motor, the can or the end view; no part off the bench.
2. Resizing or scrolling with the card open: it stays tied to the motor.
3. The card opened, then the setup changed (motor dimmed) or board mode: it dims with the bench, and still closes.
4. Zoomed parts under 900 px: cables still end at their jacks; the chip's name still fits; menus and the pins card open beside their buttons.
5. Keyboard: the can's button, Escape in the card, focus back on the can; Tab order with the card open.

---

### Task 1: rpm on the can

**Files:** `image/twin/panel/bench.js` (motorStats), `test/twin/bench.test.js`.

- [ ] Test "the motor's numbers, as the can shows them": `motorStats({ speed: 12.34, turns: -867.57, current: 0.0451 })` → `['118 rpm', '−867.6 rev', '45 mA']`; `{ speed: -0.01, ... }` → `'0 rpm'` (no minus zero); `{ speed: -69.06 }` → `'−659 rpm'`; `{ speed: 300 }` → `'2865 rpm'`. Run: FAIL on rad/s.
- [ ] `motorStats`: speed `signed(speed * 60 / (2π), 0) + ' rpm'`. Run: PASS. Commit.

### Task 2: cables by setup

**Files:** `bench.js` (`cables(view, debounced, setup = 'all')`), `panel.js` (drawCables, describeParts), tests.

- [ ] Tests: "each setup draws only its own cables": for each setup id, the non-scope cable ids are: labs0-3 `[usb]`; lab4 `[power, usb]`; lab5 `[usb, dio0, dgnd]` (`vdd` too when debounced); lab6 `[generator, usb]`; lab7, lab8 `[power, usb]`; all: every one. "the scope's cables follow its channels in every setup": `cables({a:'1',b:'-1'}, false, 'lab7')` has `scope1` from em.AO0, and `Bench.dimmed('lab7', it)` is true. Update "lab 6's cables" (the generator's cable to AI0 is in lab 6 and all, not lab 4) and "lab 4 dims the generator's cables" (it leaves it out). Run: FAIL.
- [ ] Filter in `cables`: keep a cable with a `channel`, else keep it if the setup's `inUse` has both ends. Pass `setupId` from panel.js. `describe(part, view, debounced, setup)` names only drawn cables. Run: PASS. Commit.

### Task 3: ENC0 above the motor

**Files:** `index.html` (ENC0 header, its label, the encoder cable and plug), tests.

- [ ] Test "ENC0 is by the motor": the plug's center is within 70 units of the motor's back (the rect at y 108, x 458..502); the encoder cable's path is under 120 units long (sum of segment lengths between its points, curves by their end points). Keep the existing assertions (the cable ends at the plug's right side's middle; the plug covers the header). Run: FAIL.
- [ ] Move ENC0: header `x=444 y=64 w=44 h=10`, plug `x=442 y=61.5 w=48 h=15`, label at `466, 56`; cable `M492 110C492 96 502 69 490 69` (ends at the plug's right side's middle). Check by eye that nothing overlaps Vin, the hole at 514,16 or the leads. Run: PASS. Commit.

### Task 4: the motor's speed card

**Files:** `bench.js` (`speedPlace`), `index.html` (the card), `panel.css`, `panel.js`, tests.

**Interfaces:** `Bench.speedPlace({ bench, em, can }, { width, height })` with rects `{ left, top, right, bottom }` in the bench's pixels → `{ side: 'right' | 'below', left, top, width, origin, tether: [x1, y1, x2, y2] | null, notch: number | null }`.

- [ ] Tests "the speed card goes right of the EM board when there's room, else under the motor": with `em = {left: 392, top: 80, right: 992, bottom: 452}` and `can` from EM units (450..510, 128..282 of 600 x 372): bench right 1376 → `side 'right'`, `left 1008`, `width 300`, tether from the can's right at its middle to the card's left; bench right 1300 → `side 'below'`, `right edge = em.right`, `top = em.top + 350/372 * emHeight`, width `min(360, em width)`, `notch` at the can's center less `left`; a narrow EM (width 300) → width 300.
- [ ] Test "the speed card is a card, not a drawer": `<section class="speed" id="motor" data-part="motor" role="dialog"... aria-label="Motor speed">`, has `id="rpm"`, `id="rads"`, `id="strip"`, `id="load"`, `id="friction"`, a `Close` button, no `readouts`, no `case`. CSS: `.speed` is `position: absolute` and in the `.bench > :not(...)` exclusion; no template has `motor`; no `data-drawer` selector.
- [ ] Implement: markup; CSS (card look, `.open` state, transitions, notch, tether SVG, reduced motion); JS (`showSpeed(open)`, `placeSpeed()` on open, on bench resize and on scroll-free layout changes; chart colors from the card's CSS; Escape; focus back to the can). Keep `keep('drawer')`. Run: PASS. Commit.

### Task 5: narrow layouts

**Files:** `bench.js` (`fit(width)`), `panel.css`, `panel.js`, tests.

- [ ] Tests: "the EM board is right of the myRIO at every width" (each template: `em` shares a row with `myrio` and is to its right); "templates by width" (keys `0`, `520`, `900`, `1150`); "under 900 px the generator is under the EM board from 520 px, and the scope under all"; `Bench.fit(1000) === 1`, `Bench.fit(28 + 422) === 0.5`; the narrow CSS zooms `.breadboard, .board, .myrio, .supply, .computer` by `var(--fit)` and its columns are `calc(284px * var(--fit)) calc(80px * var(--fit)) minmax(0, 1fr)`; no narrow-only myRIO rule. Run: FAIL.
- [ ] Implement the templates, the zoom, `--fit` from a ResizeObserver on the bench, the EM board's overlays in `cqw`, the supply over Vin, the smaller margins under 700 px, the chip fit under zoom. Run: PASS. Commit.

### Task 6: docs

- [ ] `docs/twin.md`'s test row says what the tests now cover. Commit.

Then: whole suite (`round3-suite.sh`), the browser checks in the spec, the final review, fixes, the book's A.5, release.
