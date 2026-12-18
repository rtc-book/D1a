# T1a twin panel, round 5: rpm, ENC0, cables by setup, the motor's speed card, narrow layouts

Rico's notes on the round-3 panel (2026-12-18), after round 4 (be98906):

- The can should show rpm.
- ENC0 could be closer to the motor.
- Why is AI0 connected to the function generator in every setup?
- The motor's drawer: too much space above and below it; opening and closing should be animated;
  it should be clearer that it goes with the motor; perhaps less of a full drawer, which looks like
  a real instrument, and more a floating trace to the right of the motor when there's room.
- Narrower windows rearrange things awkwardly, even moving the EM board below the myRIO, which
  should probably never happen.

"Make these updates, test carefully, and deploy!" The release carries round 4 too, as D1a.2.14,
with the book's A.5 updated.

## Why it matters

Students mostly see the panel beside their code: A.5 says to drag its tab beside the editor. On a
laptop that's 550 to 750 px wide, which is where the layout is worst today: the generator takes the
EM board's place beside the myRIO, and the EM board drops below everything, its cables to C running
down past the keypad. The panel is a picture of a bench, so its parts should stay where they are on
one, at any width.

## Decisions

### 1. The can shows rpm

`Bench.motorStats` gives the speed as whole rpm: `−63 rpm`. Labs 4 and 7 read rpm, so they read it
on the can. The speed card (4) shows rpm and rad/s.

### 2. ENC0 above the motor

ENC0's header moves from the board's left side to just above the motor, between Vin and the board's
corner. The encoder's cable from the motor's back to its plug is a short loop instead of a run across
the board. Its silk label stays ENC0.

### 3. A cable is drawn only where its setup uses it

`Bench.cables(view, debounced, setup)` leaves out a cable unless the setup uses the parts at both its
ends: the generator's cable to C/AI0 only in Lab 6 and All parts, the power cable in labs 4, 7 and 8,
the breadboard's jumpers in lab 5. The USB cable is in every setup. The scope's cables follow its
channels in every setup, as now, dimmed when the setup doesn't use the scope.

The twin is unchanged: its generator still drives C/AI0 in every setup. No lab but 6 reads C/AI0.

Why AI0 looked connected everywhere: the panel drew every cable in every setup and dimmed the ones
the setup didn't use; the generator's was one.

### 4. The motor's speed card

The drawer becomes a card that floats beside the motor, like the myRIO's pins card. It takes no room
in the bench's grid, so the layouts no longer change when it opens, and no space opens above or below
it.

- **Where.** To the right of the EM board, level with the can, when the bench has room for it there
  (at least 316 px: a 300 px card and a 16 px gap). Otherwise under the motor, its right edge on the
  EM board's, over whatever is there. The bench's widest is raised from 1360 to 1440 px, so on a
  wide window it has that room.
- **Tied to the motor.** While it's open, the can keeps its green ring, and the card's border is
  the same green. Beside the board, a line runs from the can to the card. Under the motor, the card's
  top edge has a notch under the chuck.
- **Not an instrument.** It has the page's colors, as the pins card and the menus do, not an
  instrument's case and dark screen. Its chart is drawn on the card, its trace in the ring's green.
- **What's on it.** *Motor speed* with the speed in rpm and rad/s; the speed over the last 10 s in
  rpm, with its pointer readout; *Hand on the shaft*; *Dry friction*; *Close*. The position and the
  current are on the can, so they're no longer on the card.
- **Opening and closing.** It grows out of the can, scaling up from half size and fading in, in
  about 180 ms, and shrinks back into it on closing. With less motion asked for, it only fades.
- **Closing.** A click on the can, *Close*, or Escape in the card. Focus goes back to the can. It
  stays open or closed as left, as the drawer did.

### 5. Under 900 px, the bench keeps its arrangement

From 900 px the layouts stay as they are. Under 900 px:

- The myRIO stays between its boards: the breadboard and the keypad on its left, the EM board on its
  right with the power supply above it, as from 900 px.
- The breadboard, the keypad, the myRIO, the power supply and the computer's label scale down
  together (CSS `zoom`) by a factor `--fit` that the panel sets from the bench's width: the EM board
  takes the rest, and gets at least 480/844 of it, its least share before the rest shrinks. The EM
  board's switches and buttons are sized in the board's own units, so they stay on its drawing at
  any width.
- From 520 px the generator is under the EM board, beside the keypad, and the scope is under all
  of it. Under 520 px the generator is under the keypad's row too.
- Under 700 px the page's margins are smaller.
- The myRIO is drawn the same at every width, so the narrow-only placements of its name, chip and C
  connector go.

The instruments (generator, scope) and the speed card don't scale.

### 6. The book

A.5 says the can shows rpm; that clicking the can shows the motor's speed beside it, with *Hand on
the shaft* and *Dry friction*; how to close it; that a setup shows only its own cables; and that the
bench needs D1a.2.14 or later. Labs 4 and 7 read the speed on the can.

## Not changing

The twin's model; the wide layouts' arrangement; the scope, the generator, the pins card; the
motor's drawing apart from ENC0.

## Testing

Node tests for the numbers, the cables by setup, ENC0's place, the card's placement (a pure function
in bench.js), the fit factor, the CSS layouts at every width (the EM board beside the myRIO in all of
them, no row for the motor) and the card's markup. Then the panel in Chrome at 1600, 1440, 1300,
1150, 1031, 900, 800, 700, 600, 520 and 420 px, light and dark, with the card opened and closed, by
keyboard too, and with less motion asked for. Then the whole suite, the release, and the published
image in a fresh workspace.
