# T1a twin: the bench — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The twin's panel shows the bench: the myRIO, the boards and instruments around it, and the selected lab's cables between them, with a working Amp Input switch.

**Architecture:** The model (`t1a.c`) gains the Amp Input switch, one amplifier input, an Amp probe signal and the last lab run; the clock applies a lab's switch position when a lab program starts. The server adds them to `/state`. The panel's data and rules (parts, pins, lab setups, cables) go in a DOM-free `bench.js` tested with Node; `cables.js` draws the cable layer; `index.html`, `panel.css` and `panel.js` get the new parts, the top-bar Lab setup menu and the myRIO's pins view.

**Tech Stack:** C (model, clock plugin, server), plain HTML, CSS and JavaScript with no build step and no libraries, Node's built-in test runner for `bench.js`, Bash integration tests in the `d1a:test` image.

**Spec:** `docs/superpowers/specs/2026-12-17-t1a-twin-bench-design.md`. Read it first; this plan argues from it.

## Global Constraints

- Branch `twin-bench` in `~/rtcbook/D1a/.claude-worktrees/twin`. Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Amplifier: 0.06 A/V on its input (`T1A_KA`). C/DIO3 high reaches the amplifier and the Amp jack as 0.94 V (`T1A_DIO3_AMP`). C/DIO3's own pin level stays 3.3 V (`T1A_VHIGH`).
- A/DIO0 high: 3.3 V with the switch alone (the myRIO's pullup), 5 V with the debouncing circuit.
- A fresh T1a: switch at AO0, no last lab. `T1A_VERSION` becomes 2.
- Scope signal values `-1` to `4` keep their meaning (browsers have them kept); Amp is `5`.
- Each lab's setup is the spec's table, exactly: labs 0 to 3, 5 and 6 leave the switch; lab 4 sets DIO3; labs 7 and 8 set AO0.
- A program is lab N when its name matches `^lab[0-8]` (any case) not followed by a digit.
- Panel: no libraries, no build step, no network but its own server. Works from 1440 px down to 560 px wide, with the keyboard, with reduced motion, in light and dark.
- Drawings are made new. Nothing traced from NI's figures; pin names and numbers are facts and can be used.
- Plain writing in every visible string and doc: say what a thing is or does, sentence case, no editorializing.
- Nothing runs on the real myRIO. Containers use `--network none` and `MYRIO_HOST=192.0.2.1`. Integration tests run through `/private/tmp/claude-501/s/184967958341/scratchpad/free/trun.sh` (`test/run.sh` deletes its work folder).
- Solutions and programs made from them stay out of the repository.
- Pushing, tagging, releasing the image, the workspace or the book: each needs Rico's OK, once per action.

## Review Focus

1. **Lab 4's trigger on Amp's 0.94 V high level.** The old preset triggered at 1.5 V on DIO3's 3.3 V; on Amp it would never trigger. Test in Task 4: `lab4`'s preset shows `5` on channel 1 with a level between 0 and 0.94 V.
2. **Program names near a lab's name** (`Lab4`, `lab4-final`, `lab45`, `lab9`, `labs`). Expected: lab 4, lab 4, none, none, none. Test in Task 2.
3. **A browser that kept the old panel's settings** (`view.a = '3'`, `lab = 'lab4'` as a string). Expected: the view loads, the old `lab` key is ignored, and the next lab the twin runs sets the scope up once. Test in Task 4.
4. **Cables after the window changes width or a part is folded.** Expected: every cable still ends at its jacks, or at the folded part's header. Browser check in Task 6.
5. **The switch moved while a lab runs, then the same lab run again.** Expected: the motor's current changes at once, and the second run leaves the student's position. Test in Task 2.

## Files

| File | Change |
|:--|:--|
| `image/twin/t1a.h`, `t1a.c` | The switch, one amplifier input, `SIG_AMP`, A/DIO0's levels, the last lab, `t1a_lab_starts`, `t1a_pins`, the `ampin` and `lab` commands |
| `image/twin/clock.c` | `start()` calls `t1a_lab_starts` |
| `image/twin/server.c` | `/state` adds `ampin`, `lab` and `pins`; serves `bench.js` and `cables.js` |
| `image/twin/panel/bench.js` | New. Parts, pins, lab setups, scope presets, cables, the lab-following rule. No DOM. |
| `image/twin/panel/cables.js` | New. The SVG cable layer. |
| `image/twin/panel/index.html`, `panel.css`, `panel.js` | The bench layout and new parts, the top-bar menu, the switch, the pins view |
| `test/twin/model.c` | Model tests |
| `test/twin/bench.test.js` | New. `node --test` |
| `test/twin/panel.sh` | New. Starts a twin with its panel on `127.0.0.1:4770`, for browser checks |
| `test/workspace/lab4/`, `test/workspace/dio3-high/` | New. One small program under two names |
| `test/integration/80-twin.sh` | The switch at program start, `/state`'s new fields |
| `.github/workflows/image.yml` | Runs `node --test test/twin/bench.test.js` |
| `docs/twin.md` | The `ampin` and `lab` inputs, the Amp signal |
| Book: `t1a-twin.md` (A.5), each lab's `.online.md` | The bench, the switch, each lab's setup on the twin |

---

### Task 1: The Amp Input switch and one amplifier input

**Files:**
- Modify: `image/twin/t1a.h`, `image/twin/t1a.c`, `docs/twin.md`
- Test: `test/twin/model.c`

**Interfaces:**
- Produces: `enum { AMPIN_DIO3, AMPIN_NC, AMPIN_AO0 };` field `uint8_t ampin` in `T1a`; `EV_AMPIN` (a = position); command `ampin dio3|nc|ao0`; `SIG_AMP` (= 5, before `SIG_N`); `#define T1A_DIO3_AMP 0.94`; `T1A_KPWM` removed; `T1A_VERSION 2`.

- [ ] **Step 1: Write the failing tests** in `model.c`, a new `static void amp_input(void)` called from `main`:

```c
static void amp_input(void) {
  fresh();
  CHECK(s->ampin == AMPIN_AO0, "a fresh T1a's switch is at %d", s->ampin);
  wr(0x18072, 205); wr(0x1807A, 1);                  /* AO0 about 1 V */
  wr(0x180F6, 8); wr(0x180FE, 8);                    /* DIOC_70DIR, DIOC_70OUT: C/DIO3 out, high */
  run(MS(1));
  NEAR(s->current, 205 * T1A_LSB * T1A_KA, 1e-9);    /* AO0 only: not the sum */
  CHECK(s->fast[(s->grid - 1) & (T1A_FAST - 1)][SIG_AMP] == (int16_t)floor(205 * T1A_LSB * 1000 + 0.5), "Amp at AO0");
  CHECK(cmd(1, "ampin dio3") == 0, "ampin dio3");
  run(MS(2));
  NEAR(s->current, T1A_KA * T1A_DIO3_AMP, 1e-9);     /* 0.0564 A */
  CHECK(s->fast[(s->grid - 1) & (T1A_FAST - 1)][SIG_AMP] == 940, "Amp at DIO3");
  CHECK(s->fast[(s->grid - 1) & (T1A_FAST - 1)][SIG_PWM] == 3300, "DIO3's pin is still 3.3 V");
  CHECK(cmd(2, "ampin nc") == 0, "ampin nc");
  run(MS(3));
  NEAR(s->current, 0, 1e-12);
  CHECK(s->fast[(s->grid - 1) & (T1A_FAST - 1)][SIG_AMP] == 0, "Amp at NC");
  CHECK(cmd(3, "ampin dio4") == -1 && cmd(3, "ampin") == -1, "a position that isn't one");
}
static void switch_levels(void) {
  fresh();
  run(MS(1));
  CHECK(s->fast[(s->grid - 1) & (T1A_FAST - 1)][SIG_SWITCH] == 3300, "the switch alone: the myRIO's 3.3 V pullup");
  cmd(1, "debounce on"); run(MS(2));
  CHECK(s->fast[(s->grid - 1) & (T1A_FAST - 1)][SIG_SWITCH] == 5000, "debounced: Vdd, 5 V");
}
```

Change the existing check in `pwm_pin()` (`model.c:148`) (`0.01515 * 3.3`) to put the switch at DIO3 first (`cmd(…, "ampin dio3")`) and expect `T1A_KA * T1A_DIO3_AMP`.

- [ ] **Step 2: Run them and see them fail**

Run: `test/twin/run.sh`. Expected: the model doesn't compile (`AMPIN_AO0`, `SIG_AMP`, `T1A_DIO3_AMP` undeclared).

- [ ] **Step 3: Implement it in `t1a.h` and `t1a.c`**

- `motor_to`: demand current is `T1A_KA * amp_volts`, where `amp_volts` is AO0's volts at `AMPIN_AO0`, `T1A_DIO3_AMP * duty` at `AMPIN_DIO3`, 0 at `AMPIN_NC`. Drop `T1A_KPWM`.
- `sample`: `f[SIG_AMP]` is the Amp jack's mV from the same rule with DIO3's instantaneous level (`pin_c3`), and `f[SIG_SWITCH]` is 3300 or 5000 by `sw_debounced` when A/DIO0 is high.
- `apply`: `EV_AMPIN` calls `motor_to(s, e->t)` before changing `ampin`, so the change takes effect at its time.
- `t1a_command`: `ampin dio3|nc|ao0`.
- `t1a_init`: `ampin = AMPIN_AO0`. `T1A_VERSION` 2.
- Comment `T1A_DIO3_AMP`: "C/DIO3 high, as it reaches the amplifier and the Amp jack: measured on a board, 2026-12-17".

- [ ] **Step 4: Run the tests and see them pass**

Run: `test/twin/run.sh`. Expected: `model: N checks, 0 failed`, every clock case passes, and the scenario hash line prints (its value changes, since `fast` has a new column).

- [ ] **Step 5: Document the input.** `docs/twin.md`'s input table gets `| \`ampin dio3\` | The EM board's Amp Input switch: \`dio3\`, \`nc\` or \`ao0\` |`, and a sentence that a T1a starts with it at AO0.

- [ ] **Step 6: Commit** — "Twin: the Amp Input switch, one amplifier input, and the Amp signal"

---

### Task 2: The last lab, and the switch when a lab starts

**Files:**
- Modify: `image/twin/t1a.h`, `image/twin/t1a.c`, `image/twin/clock.c` (`start()`, after `t1a_forget_inputs`, before `load_script`), `docs/twin.md`
- Create: `test/workspace/lab4/{Makefile,main.c}`, `test/workspace/dio3-high/{Makefile,main.c}`
- Test: `test/twin/model.c`, `test/integration/80-twin.sh`

**Interfaces:**
- Consumes: Task 1's `ampin`, `EV_AMPIN`.
- Produces: field `int8_t last_lab` (-1: none); `int t1a_lab_of(const char *name)` (0 to 8, or -1); `void t1a_lab_starts(T1a *s, int64_t t, const char *name)`; `EV_LAB` (a = lab); command `lab labN`.

- [ ] **Step 1: Write the failing model tests**, `static void labs(void)`:

```c
static void labs(void) {
  CHECK(t1a_lab_of("lab4") == 4 && t1a_lab_of("Lab4") == 4 && t1a_lab_of("lab4-final") == 4 && t1a_lab_of("lab0") == 0, "lab names");
  CHECK(t1a_lab_of("lab45") == -1 && t1a_lab_of("lab9") == -1 && t1a_lab_of("labs") == -1 && t1a_lab_of("twin-demo") == -1 && t1a_lab_of(NULL) == -1, "not lab names");
  fresh();
  CHECK(s->last_lab == -1, "a fresh T1a has no last lab");
  t1a_lab_starts(s, s->front, "lab4");
  CHECK(s->last_lab == 4 && s->ampin == AMPIN_DIO3, "lab 4 starts: %d %d", s->last_lab, s->ampin);
  cmd(0, "ampin nc"); run(MS(1));
  t1a_lab_starts(s, s->front, "lab4");
  CHECK(s->ampin == AMPIN_NC, "the same lab again keeps the student's position");
  t1a_lab_starts(s, s->front, "lab5");
  CHECK(s->last_lab == 5 && s->ampin == AMPIN_NC, "lab 5 leaves the switch");
  t1a_lab_starts(s, s->front, "lab7");
  CHECK(s->ampin == AMPIN_AO0, "lab 7 sets AO0");
  t1a_lab_starts(s, s->front, "sandbox");
  CHECK(s->last_lab == 7 && s->ampin == AMPIN_AO0, "another program changes nothing");
  CHECK(cmd(1, "lab lab4") == 0, "lab lab4"); run(MS(2));
  CHECK(s->last_lab == 4 && s->ampin == AMPIN_DIO3, "the menu's lab 4");
  cmd(2, "ampin ao0"); cmd(3, "lab lab4"); run(MS(4));
  CHECK(s->ampin == AMPIN_DIO3, "choosing lab 4 again moves the switch back");
  CHECK(cmd(4, "lab lab9") == -1 && cmd(4, "lab 4") == -1, "not a lab");
}
```

Also in `amp_input()`: after `ampin dio3` and DIO3 high, the speed after 200 ms is greater than after 100 ms (Review Focus 5: a change mid-run moves the motor).

- [ ] **Step 2: Run them and see them fail.** Run: `test/twin/run.sh`. Expected: `t1a_lab_of` undeclared.

- [ ] **Step 3: Implement.** One static `lab_setup(T1a *s, int64_t t, int lab)` sets `last_lab` and moves the switch by the spec's table (4: DIO3; 7, 8: AO0; else unchanged), calling `motor_to(s, t)` first. `EV_LAB` always applies it. `t1a_lab_starts` applies it only when the name is a lab other than `last_lab`. `t1a_init`: `last_lab = -1`. In `clock.c`'s `start()`, call `t1a_lab_starts(hw, hw->front, name)` under the lock, before the script loads, so a script's `ampin` comes after it.

- [ ] **Step 4: Run them and see them pass.** Run: `test/twin/run.sh`. Expected: 0 failed.

- [ ] **Step 5: Write the failing end-to-end test.** `test/workspace/lab4/main.c` opens the FPGA, sets up the encoder, drives C/DIO3 high for 1 s (`nanosleep`), prints `the motor turned N counts`, drives it low and closes. Model it on `twin-demo`. `test/workspace/dio3-high/main.c` is `#include "../lab4/main.c"`. In `80-twin.sh`, in the unpaced section with no script:

```bash
counts() { sed -n 's/^the motor turned \(-\{0,1\}[0-9]*\) counts$/\1/p' <<<"$1"; }
out=$(timeout 60 myrio run lab4 2>&1)
[ "$(counts "$out")" -gt 10000 ] && pass "lab 4 starts with the switch at DIO3" || fail "lab 4 starts with the switch at DIO3" "$out"
out=$(timeout 60 myrio run dio3-high 2>&1)
[ "$(counts "$out")" = 0 ] && pass "another program finds the switch at AO0" || fail "another program finds the switch at AO0" "$out"
printf '0 ampin ao0\n' > /tmp/ampin
out=$(T1A_SCRIPT=/tmp/ampin timeout 60 myrio run lab4 2>&1)
[ "$(counts "$out")" = 0 ] && pass "a script's ampin comes after the lab's setting" || fail "a script's ampin comes after the lab's setting" "$out"
```

- [ ] **Step 6: Run it.** Run: `trun.sh 80-twin` (scratch script; it rebuilds nothing, so first `docker build -t d1a:test --build-arg D1A_VERSION=test image`). Expected: the three new checks pass, and all of 80-twin passes.

- [ ] **Step 7: Document.** `docs/twin.md`: the `lab lab4` input, and a paragraph: when a program named lab0 to lab8 starts and it's a different lab from the last one, the twin moves the switch (lab 4: DIO3; labs 7 and 8: AO0); a script's `ampin` comes after that.

- [ ] **Step 8: Commit** — "Twin: a lab program sets the Amp Input switch for its lab"

---

### Task 3: The server's new state

**Files:**
- Modify: `image/twin/t1a.h`, `image/twin/t1a.c`, `image/twin/server.c` (`state()`, `send_file()`)
- Test: `test/twin/model.c`, `test/integration/80-twin.sh`

**Interfaces:**
- Produces: `typedef struct { uint8_t a, b, c; double ao[2], ai[2], amp; } T1aPins;` `void t1a_pins(const T1a *s, int64_t t, T1aPins *p);` (`a`, `b`, `c`: DIO0 to DIO7 as the pins read, from `pins_a/b/c`). `/state` adds `"ampin":"dio3"|"nc"|"ao0"`, `"lab":-1..8`, `"pins":{"a":N,"b":N,"c":N,"ao":[V,V],"ai":[V,V],"amp":V}`. The server serves `bench.js` and `cables.js` as `text/javascript; charset=utf-8`.

- [ ] **Step 1: Write the failing tests.** `model.c`: after `ampin dio3` and C/DIO3 high, `t1a_pins` gives `c & 8` set and `amp` 0.94; after `switch on`, `a & 1` is 0. `80-twin.sh`, in the panel section:

```bash
[ "$(input 'ampin dio3')" = 204 ] && wait_for '"ampin":"dio3"' && pass "the state has the switch" || fail "the state has the switch" "$(curl -s "$panel/state" | head -c 400)"
[ "$(input 'lab lab7')" = 204 ] && wait_for '"lab":7' && wait_for '"ampin":"ao0"' && pass "the state has the last lab" || fail "the state has the last lab"
curl -s "$panel/state" | grep -q '"pins":{"a":' && pass "the state has the pins" || fail "the state has the pins"
[ "$(input 'ampin left')" = 400 ] && pass "a position that isn't one is refused" || fail "a position that isn't one is refused"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$panel/bench.js")" = 200 ] && pass "bench.js is served" || fail "bench.js is served"
```

- [ ] **Step 2: Run them and see them fail.** `test/twin/run.sh`, then `trun.sh 80-twin` after rebuilding `d1a:test`. Expected: the model doesn't compile; the server's checks fail.
- [ ] **Step 3: Implement** `t1a_pins` and the three fields, under the lock as the rest of `state()`. Create empty `panel/bench.js` and `panel/cables.js` so they're served.
- [ ] **Step 4: Run them and see them pass.** Same commands. Expected: all pass.
- [ ] **Step 5: Commit** — "Twin: the panel's state has the switch, the last lab and the pins"

---

### Task 4: `bench.js`, the bench as data

**Files:**
- Create: `image/twin/panel/bench.js`, `test/twin/bench.test.js`
- Modify: `.github/workflows/image.yml` (a step after the twin's model: `node --test test/twin/bench.test.js`)

**Interfaces:**
- Produces, as `globalThis.Bench` and, under Node, `module.exports`:
  - `SIGNALS`: `[value, text]` pairs: the six now, plus `['5', 'Amp, amplifier input']`.
  - `PARTS`: `{id: {name, description}}` for `myrio`, `keypad`, `breadboard`, `em`, `motor`, `supply`, `generator`, `scope`, `computer`. A description names the part's connections: "Function generator, its output to C/AI0 and to oscilloscope channel 1".
  - `SETUPS`: ordered `[{id, name, labs, inUse, ampin, scope}]`, ids `labs0-3`, `lab4`, `lab5`, `lab6`, `lab7`, `lab8`, `all`, names "Labs 0 to 3", "Lab 4", …, "All parts". `inUse` from the spec's table, with `myrio` and `computer` always. `ampin`: `'dio3'` (lab 4), `'ao0'` (7, 8), else `null`. `scope`: the preset (below); `all`'s is `null`.
  - `setupOf(lab: number) -> string | null`.
  - `follow(local, twinLab) -> {local, setup, preset}` and `choose(local, id) -> {local, setup, post, preset}`, where `local = {scopeLab: number|null, seen: number|null, override: string|null}`.
  - `cables(view: {a: string, b: string}, debounced: boolean) -> Cable[]`, `Cable = {id, kind, from: [part, jack], to: [part, jack], channel: 1|2|null, color: string|null, label}`, `kind` one of `bnc`, `y`, `clip`, `probe`, `jumper`, `leads`, `encoder`, `power`, `usb`.
  - `dimmed(setupId, cable) -> boolean`: true when either end's part isn't in use.
  - `PINS`: `[{conn: 'A'|'B'|'C', pin: number, name, use, setups: string[]}]`.

Presets: `labs0-3`: `{a: '-1', b: '-1'}`. `lab4`: `{a: '5', av: '0.5', b: '-1', div: '0.01', on: '0', rise: '1', level: '0.5', normal: false}` (Amp, not DIO3, so the level drops below 0.94 V; my call). `lab5`, `lab6`: as `panel.js`'s `PRESETS` now. `lab7`, `lab8`: the present `lab7` preset with `a: '-1'`.

The lab-following rule:

```text
follow(local, twinLab):
  if twinLab !== local.seen: local.seen = twinLab; local.override = null
  setup = local.override ?? setupOf(twinLab) ?? 'all'
  preset = null
  if twinLab >= 0 and twinLab !== local.scopeLab: preset = setup's scope; local.scopeLab = twinLab
choose(local, id):
  local.override = id
  if id is 'all': post = null, preset = null
  else: n = the setup's first lab; post = 'lab lab' + n; preset = its scope; local.scopeLab = n
```

Cables: always `generator.out → y` (kind `y`), `y → em.AI0` (`bnc`), `em.motor → motor.leads` (`leads`), `motor.encoder → em.ENC0` (`encoder`), `supply.out → em.power` (`power`), `myrio.usb → computer.usb` (`usb`). Jumpers from `myrio` to `breadboard`: with debouncing `A/+5V → vdd` (red), `A/DIO0 → q` (yellow), `A/DGND → gnd` (black); without, `A/DIO0 → no` (yellow) and `A/DGND → com` (black). For each channel showing a signal, a cable from its measuring point to `scope.ch1|ch2`: `0` from `generator.y` (`bnc`), `1` `em.AO0`, `2` `em.AO1`, `5` `em.Amp` (`bnc`), `3` from `em.J7/DIO3` (`probe`), `4` from `breadboard.dio0` (`clip`). Labels: "C/AO1 to oscilloscope channel 2", "Function generator to C/AI0", and so on.

`PINS`: every pin the bench uses, with numbers from NI's myRIO-1900 pinouts (the book's `fig:myrio-ni-msp`, and NI's MXP figure). A: +5V, DIO0, DGND. B: DIO0 to DIO7 (keypad), UART.TX (display). C: AI0+, AI0−, AI1+, AI1−, AO0, AO1, AGND, DIO0 (ENC0.A), DIO1 (Print), DIO2 (ENC0.B), DIO3 (run), DIO5 (Stop), +5V, +15V, −15V, DGND.

- [ ] **Step 1: Write the failing tests** in `test/twin/bench.test.js` (`node:test`, `node:assert/strict`, `require('../../image/twin/panel/bench.js')`):
  - `lab 4 measures Amp, and triggers below its 0.94 V high` (Review Focus 1): `SETUPS` `lab4`'s `scope.a === '5'`, `0 < +scope.level < 0.94`.
  - `labs 7 and 8 and 0 to 3 turn both channels off`.
  - `every setup's switch is the spec's`: `lab4` `'dio3'`, `lab7`/`lab8` `'ao0'`, others `null`.
  - `a fresh twin shows all parts`: `follow({scopeLab: null, seen: null, override: null}, -1)` gives `setup 'all'`, `preset null`.
  - `a new lab sets the scope once`: `follow(…, 4)` gives `lab4` and its preset; following again with 4 gives `preset null`.
  - `a kept old lab name is ignored` (Review Focus 3): `follow({scopeLab: 'lab4', seen: null, override: null}, 4).preset` is `lab4`'s.
  - `All parts holds until the twin runs another lab`: `choose(…, 'all')` then `follow(…, 4)` with `seen` 4 gives `all`; `follow(…, 7)` gives `lab7` and its preset.
  - `choosing lab 4 posts it`: `choose(…, 'lab4').post === 'lab lab4'`; `choose(…, 'labs0-3').post === 'lab lab0'`.
  - `lab 6's cables`: `cables({a: '0', b: '2'}, false)` has a `bnc` from `['generator', 'y']` to `['scope', 'ch1']` and one labeled exactly "C/AO1 to oscilloscope channel 2"; the generator's cable to `em.AI0` is there with the channels off too.
  - `the jumpers follow the debouncing circuit`: 3 jumpers with a red one from `A/+5V` when debounced, 2 when not.
  - `an off channel has no cable`; `both channels on one jack make two cables`.
  - `lab 4 dims the generator's cables`: `dimmed('lab4', <generator → y>)` is true; `dimmed('all', …)` false.
  - `the pins are unique and complete`: no repeated `conn`+`pin`; every name listed above is there.
- [ ] **Step 2: Run them and see them fail.** Run: `node --test test/twin/bench.test.js`. Expected: fails (empty module).
- [ ] **Step 3: Implement `bench.js`.** Data first, then the four functions. No DOM.
- [ ] **Step 4: Run them and see them pass.** Same command. Expected: all pass.
- [ ] **Step 5: Commit** — "Twin panel: the bench's parts, pins, lab setups and cables, as data"

---

### Task 5: The bench layout and its new parts

**Files:**
- Modify: `image/twin/panel/index.html`, `panel.css`, `panel.js`
- Create: `test/twin/panel.sh`

**Interfaces:**
- Consumes: `Bench.PARTS`, `Bench.SIGNALS`, `/state`'s `ampin`.
- Produces: one element per part with `data-part="<id>"`, and one per jack or plug end with `data-jack="<part>.<jack>"`, which Task 6 anchors cables to. Print and Stop keep `id="print"`, `id="stop"`; the interrupt switch `id="switch"`; the debouncing choice `id="debounce"`. The switch is a radio group `name="ampin"` with values `dio3`, `nc`, `ao0`, in that order, labeled DIO3, NC, AO0.

- [ ] **Step 1: Write `test/twin/panel.sh`.** The server listens on the container's loopback only (`server.c:375`), so the script starts `d1a:test` detached, on Docker's default network (no board is on it) with `-p 127.0.0.1:4770:4771`, `MYRIO_HOST=192.0.2.1`, a copy of `test/workspace` in a `mktemp -d` folder mounted at `/workspaces/w`, and runs `socat TCP-LISTEN:4771,fork,reuseaddr TCP:127.0.0.1:4770 & myrio target twin && myrio run sleeper`. It prints the container's name, which `docker stop` ends. Check: `curl -s 127.0.0.1:4770/ | grep -c '<title>T1a twin</title>'` prints 1.
- [ ] **Step 2: Build the layout** in the spec's arrangement (its Layout sketch), as a CSS grid: breadboard and keypad board left, the myRIO upright next to them with A above B on its left and C on its right, the EM board attached to C, the motor right, the generator and the scope below the EM board's jacks. The purple switches box goes; Print and Stop move to the EM board, the interrupt switch and the debouncing choice to the breadboard. The keypad, the display's 4 lines of 20 characters and the 3D motor stay as they are.
- [ ] **Step 3: Draw the new parts** as inline SVG, by the spec's Looks: the myRIO's dark gray case with two pin headers and the green terminal block; the white EM board with black silkscreen and its real labels, the green ESCON module, the BNC jacks along its bottom edge, the Amp Input slide switch with traces from C's DIO3 and AO0 to it and from it to the ESCON and the Amp jack, the live trace drawn as live; the breadboard with both of lab 5's circuits (only the selected one placed), the switch, the resistors and the SN7438; a small power supply; the USB cable's far end at the panel's edge, labeled "To the computer". Reference images (local only): `/Users/picone/Downloads/IMG_9174.HEIC` (also `/private/tmp/claude-501/s/184967958341/scratchpad/free/figs/em-board.jpg`), `/Users/picone/Downloads/motor_board.png`.
- [ ] **Step 4: Wire the switch.** A change posts `ampin <value>`; each state sets the checked radio from `state.ampin` unless the group has focus (the `follow()` helper in `panel.js`).
- [ ] **Step 5: Check it in a browser** with `test/twin/panel.sh` running. Screenshots at 1440, 1100, 760 and 560 px, light and dark (headless Chrome, `--screenshot --window-size=W,900`). Expected: every part is visible and none overlaps another; A and B are on the myRIO's left and C on its right; the parts look like the hardware, at the level of the keypad and the 3D motor; Print, Stop, the interrupt switch, the debouncing choice and the switch all work (the scope shows A/DIO0 change; the motor moves with `ampin dio3` and a lab 4 run).
- [ ] **Step 6: Commit** — "Twin panel: the bench, with the myRIO, the EM board and the breadboard"

---

### Task 6: The cables

**Files:**
- Modify: `image/twin/panel/cables.js`, `index.html`, `panel.css`, `panel.js`

**Interfaces:**
- Consumes: `Bench.cables`, `Bench.dimmed`, Task 5's `data-jack` anchors.
- Produces: `Cables.draw(layer: SVGSVGElement, cables: Cable[], setupId: string) -> void` and `Cables.watch(root: Element, redraw: () => void) -> void` (a `ResizeObserver` on the bench and every part, plus folding).

- [ ] **Step 1: Draw** each cable as an SVG path in one layer behind the parts, from the center of its `from` anchor to its `to` anchor, routed with a sag so it reads as a cable. Kinds by the spec's Looks: black BNC with plugs and a band at each end in the channel's color (`--one`, `--two`), the Y-adapter, the alligator clip, the probe clip, the jumpers' colors, the motor's two leads, the encoder cable. A cable that `Bench.dimmed` says is dimmed is drawn dimmed, as its parts are. Changes are drawn at once, with no animation.
- [ ] **Step 2: Name both ends.** Pointing at or focusing a jack or plug highlights its cable and shows its label, such as "C/AO1 to oscilloscope channel 2". Jacks are focusable; the label is also each jack's accessible description.
- [ ] **Step 3: Redraw** on every change of the scope's channels, the debouncing choice, the lab setup, the window's width and a part folding. A folded part's cables end at its header.
- [ ] **Step 4: Check it in a browser** (Review Focus 4). For labs 4, 5 and 6 and All parts, at the four widths: every cable ends on its jacks; no cable covers a control; lab 6 shows the Y-adapter from the generator to AI0 and to channel 1, and AO1 to channel 2; lab 5's alligator clip is on the DIO0 wire; turning the debouncing circuit on adds the red jumper from A/+5V. Resize from 1440 to 560 px and fold the scope: the cables follow.
- [ ] **Step 5: Commit** — "Twin panel: the cables of the selected lab"

---

### Task 7: The Lab setup menu, following the twin's last lab

**Files:**
- Modify: `image/twin/panel/index.html`, `panel.css`, `panel.js`

**Interfaces:**
- Consumes: `Bench.SETUPS`, `Bench.follow`, `Bench.choose`, `/state`'s `lab`.

- [ ] **Step 1: Move the menu** from the scope's head to the top bar, after the title: a button that shows the setup's name ("Lab setup: Lab 4") and opens a popover with the seven setups.
- [ ] **Step 2: Replace** `LABS`, `PRESETS`, `setUpFor` and the `lab` key in `panel.js` with `Bench`: `local` kept in `localStorage` as `bench`; every state calls `Bench.follow(local, state.lab)`, applies `preset` with `setView`, and sets `data-setup` on the bench, which dims the parts not in use (CSS) and is passed to the cables. A menu choice calls `Bench.choose` and posts `post`. Ignore the old `lab` key.
- [ ] **Step 3: Check it in a browser.** Choose Lab 4: the switch moves to DIO3, channel 1 shows Amp, the generator and breadboard dim. Choose Lab 7: the switch moves to AO0, both channels go off. Choose All parts: nothing is dimmed, the scope is unchanged. Run `lab5` (test workspace's `sleeper` copied as `lab5` in a scratch workspace): the panel changes to Lab 5 and sets its scope once; change a channel, run `lab5` again: it stays. Reload with the twin restarted: no lab is shown until a lab runs.
- [ ] **Step 4: Commit** — "Twin panel: the Lab setup menu in the top bar follows the twin"

---

### Task 8: The myRIO's pins

**Files:**
- Modify: `image/twin/panel/index.html`, `panel.css`, `panel.js`

**Interfaces:**
- Consumes: `Bench.PINS`, `/state`'s `pins`.

- [ ] **Step 1: Build the pins view.** The myRIO is a button. Clicking it, or Enter and Space on it, opens a view of A, B and C as their pin rows; each pin in `Bench.PINS` is labeled by its signal ("C 14 DIO3, run" with the real number), the setup's pins are marked, and each shows its live state: high or low from `pins.a/b/c`, volts for AO0, AO1, AI0, AI1. Escape or a second click closes it. A table with the same rows is there for screen readers.
- [ ] **Step 2: Check it in a browser.** During a lab 4 run, C's DIO3 flips between high and low and C's DIO0 and DIO2 change as the motor turns; with the generator on, AI0's volts change; open and close it from the keyboard.
- [ ] **Step 3: Commit** — "Twin panel: the myRIO opens to show its pins"

---

### Task 9: Accessibility, motion, contrast and the whole panel

**Files:**
- Modify: `image/twin/panel/*` as the checks find

- [ ] **Step 1: Check, with the panel running:** every part has its accessible name and description from `Bench.PARTS`; tab order goes through the top bar, the parts and the scope in reading order; the switch is a radio group; nothing moves on its own with `prefers-reduced-motion` and without it, except the readouts; cables and labels meet the panel's contrast in light and dark (measure the dimmed ones too); what can be clicked (buttons, the switch, the myRIO, jacks) looks clickable and what's only drawn (the fuse, the Enable jumper, Amp Trim, the power supply) doesn't; the panel works in VS Code's preview tab at split-editor width.
- [ ] **Step 2: Run the whole test set.** `node --test test/twin/bench.test.js`, `test/twin/run.sh`, `docker build -t d1a:test --build-arg D1A_VERSION=test image`, `test/image-smoke.sh d1a:test`, `trun.sh` (all). Expected: all pass.
- [ ] **Step 3: Independent review** of the branch (superpowers:requesting-code-review). Fix what it finds; run the tests again.
- [ ] **Step 4: Commit** — "Twin panel: accessibility and contrast fixes"

---

### Task 10: The book

**Files (book clone `scratchpad/repos/real-time-computing-parody`, a branch from `main`):**
- Modify: `chapters/target-system-hardware-setup/t1a-twin.md`; the `.online.md` of each lab that has "Without the equipment"; lab 4's setup in `finite-state-machine-and-open-loop-control.online.md`

- [ ] **Step 1: A.5:** the bench, the Lab setup menu, the Amp Input switch (and that lab programs set it), the myRIO's pins, the Amp signal. Replace any screenshot that shows the old panel; make new ones from `test/twin/panel.sh`.
- [ ] **Step 2: Each lab's "Without the equipment":** one or two sentences on what the twin shows for that lab's setup.
- [ ] **Step 3: Lab 4's setup:** the scope connects to the Amp jack, with the Amp Input switch at DIO3.
- [ ] **Step 4: Check.** `python3 test/guide-check.py` on the changed files (from the D1a repo); the book's build. Expected: no findings, build succeeds.
- [ ] **Step 5: Commit** on the branch. Don't push: publishing waits for Rico.

---

### Task 11: Release (each step needs Rico's OK)

- [ ] **Step 1:** Push `twin-bench` and merge to `main`; watch the Image run.
- [ ] **Step 2:** Tag `D1a.2.10`; watch the Image and Extension runs; pull the published image and run `34-check`, `80-twin` and the panel checks against it.
- [ ] **Step 3:** The students' workspace: pin `ghcr.io/rtc-book/d1a:2.10`, workspace check, push.
- [ ] **Step 4:** The book: push the branch to `main`, tag the next `v0.1.N`, watch the release and the rtcbook-web Deploy run, and check the live A.5 page.
- [ ] **Step 5:** Live test: a fresh container from the workspace, a lab 4 run on the twin, the panel in VS Code.
