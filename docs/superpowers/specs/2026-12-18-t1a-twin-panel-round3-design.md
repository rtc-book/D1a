# T1a twin panel, round 3: the EM board, the motor and the layout

Rico's notes on D1a.2.12's panel, 2026-12-18, approved as proposed in the
chat ("Yes, build round 3").

## Why

The panel should read like the bench: only what the labs use, cables that
visibly reach their jacks, a motor whose turning is easy to see, and the
instruments where a student looks for them, with the generator beside the
scope.

## Goals

1. **Breadboard view shows only the breadboard.** The debounced schematic
   showed under the breadboard: the breadboard's `.debounced` rule matched the
   schematic's class.
2. **The EM board has only what the labs use.** Header J7 (DIO7 … GNDA), Amp
   Trim, Enable and ENC1 go. The scope's C/DIO3 probe, which hooked J7, hooks
   the Amp Input switch's DIO3 pin, where C/DIO3's trace ends.
3. **Cables reach the board.** The EM board's part box isn't filled with the
   bench color, so a cable shows until it goes under the white board or the
   motor.
4. **The end view: one tick.** A plain face with one tick; the jaws and the rim
   ticks go. At speed the tick blurs as before.
5. **The top view's knurl turns.** Its lines move as lines on a turning
   cylinder seen from the side: squeezed near the edges, darker away from the
   light. Above the speed where a frame moves them more than half their
   spacing, they're an even band.
6. **A pressed switch shows.** Print, Stop and the interrupt switch (in both
   views): while held, the cap sinks and darkens and a ring in the panel's
   selection color (`--active`) shows around it.
7. **The motor's numbers are on its can.** Speed (rad/s), position (rev) and
   current (mA), three short lines below the band. The end view's speed label
   goes.
8. **The drawer opens on a click.** Clicking the can opens the motor's drawer
   (the graph, Hand on the shaft, Dry friction) under the EM board; its name
   closes it. No setup opens or closes it; the choice is kept in the browser.
   Closed, it takes no space.
9. **The layout.** From 900 px the scope is right under the EM board, or under
   the drawer when it's open, with the generator to its left:
   - 1150 px and wider: generator and scope side by side under the EM board.
   - 900–1149 px: the scope under the EM board, the generator under the keypad.
   - Below 900 px: as before.

## Non-goals

- The panel's colors, the twin framing, the chip.
- The keypad keys' pressed look.

## Decisions

- The drawer's state is `data-drawer="open"` on the bench, set by the panel,
  so the grid has the drawer's row only when it's open (an empty named row
  would still take a gap).
- The knurl's motion is computed in `bench.js`, tested in Node; the panel
  draws it in the SVG each frame.
- The top view's near side moves the way the end view's top point does.
- Left to the builder: exact sizes, the can's font (at least 8 px), the ring's
  width.
