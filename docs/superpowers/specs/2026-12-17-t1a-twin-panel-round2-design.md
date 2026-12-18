# T1a twin panel, round 2: the twin as the twin, the motor on the EM board, the circuit view

Approved by Rico on 2026-12-17 from the mockup at scratchpad `free/mockup`
("yes, build it"). Follows the bench design (`2026-12-17-t1a-twin-bench-design.md`).

## Why

- Joe's concern: students don't "get" where the code runs, even on the board.
  The panel should say which program runs, and where.
- Rico's concern: the twin must never be taken for the real myRIO. Everything
  that says "your program runs here" must also say "on the twin, on this
  computer". The reverse mistake matters too: a student watching the twin while
  labs run on the board.
- The motor is on the EM board, with its leads and encoder cable; its
  flywheel (the drill chuck on the shaft) must be visible turning.
- The interrupt switch's circuit is easier to follow as a schematic with live
  levels than as a breadboard.

## Goals

1. **The twin, said everywhere.** The panel uses the color and beaker icon of
   VS Code's "Runs on: T1a twin" status (amber): a frame around the bench, a tag
   "T1a twin: simulated on this computer, not a myRIO" at the top, a TWIN mark
   under the myRIO's name, and status lines that end "on the twin".
2. **Board mode.** When the workspace's `.myrio/target` says board and the twin
   runs nothing, the panel says "Labs run on the myRIO now, so the twin isn't
   running them" with how to switch, and dims the bench (still usable). A
   program the twin does run (`MYRIO_TARGET=twin`, or one started before the
   switch) gets no notice: the twin is running it.
3. **The chip.** A chip on the myRIO, labeled "Emulated ARM", shows the
   program's source (`lab4/main.c`) and running / stopped (in the debugger) /
   no program. Its tooltip: on the twin the program runs in an emulator of the
   myRIO's ARM processor, in the development container on this computer; on a
   myRIO it runs on the ARM processor in its Zynq chip.
4. **The start.** When a program starts, its name travels once along the USB
   cable from the development computer to the twin's myRIO, in amber. Not with
   reduced motion.
5. **The motor on the EM board**, top view, along the board's right edge: leads
   (red, black) to the motor terminals, the encoder cable to ENC0, the chuck past
   the board's bottom edge, and beside it an end view of the chuck's face (sleeve,
   nose, three jaws, one mark) turning with the shaft, with the speed under it.
   The motor is about 2.5 times as long as it is wide.
6. **The motor drawer** under the EM board: the head always shows speed,
   position and current; open, it has the speed chart, Hand on the shaft and Dry
   friction. It opens for setups that use the motor (labs 4, 7, 8, all parts)
   and closes for the others; a click holds until the setup changes.
7. **The circuit view.** A Breadboard / Circuit choice on the breadboard. The
   circuit is the book's corrected figure 5.16 (debounced) or the plain switch,
   following the debouncing checkbox. Each wire's color is its level (high,
   low), the levels are labeled, and the switch moves when pressed.

## Non-goals

- No change to the model, the clock or the timing.
- The breadboard stays as it is; the circuit view is a second view of it.
- No screenshot in A.5 (Rico adds one).

## Decisions (mine, within the approved mockup)

- `/state` gains `target` ("twin", "board", "unknown", from the workspace's
  `.myrio/target`, read on each request; no file is "board", as for myrio) and
  `source` (from `T1A_SOURCE`). myrio starts the server with
  `--workspace "$root"` and sets `T1A_SOURCE` to `<lab>/main.c` when that file
  exists, else the lab's name. Without `--workspace`, `target` is absent and the
  panel shows no board notice.
- The 3D motor drawing is removed: it showed the legacy aluminum flywheel, and
  the top view and end view replace it.
- The motor's leads and encoder cable are part of the EM board drawing, not
  cables: they never change. The motor's description names them.
- The end view is a canvas over the EM board, drawn each frame with the same
  smear as before when the shaft turns faster than the eye can follow.
- The circuit view's choice is kept in the browser.
- The Enable jumper stays (Rico didn't ask to remove it).
