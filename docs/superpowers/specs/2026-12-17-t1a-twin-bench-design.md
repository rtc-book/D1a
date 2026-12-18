# T1a twin: the bench

Status: draft for review, 2026-12-17 (task #1074). Builds on the twin as released in D1a.2.9 (`2026-12-16-t1a-twin-design.md`).

## Intent

The twin's panel shows the T1a's instruments but not how they're connected. Someone who has never seen the hardware can't tell from it where the scope is clipped, what feeds the amplifier, or what lab 5's breadboard looks like. Rico: "getting a sense of the lab setup from the digital twin would be nice."

The panel becomes a picture of the bench: the myRIO with its connectors, the boards and instruments around it, and the cables of the selected lab between them. It should evoke the real hardware and stay easy to understand. Readers without the hardware learn each lab's setup from it, and students with the hardware can compare it with their own bench.

## Goals

- The panel shows the selected lab's connections, as the book's lab descriptions give them.
- The myRIO is shown, small, with connectors A and B on one side and C on the other, as on the real one. It opens to show its pins.
- The keypad and display board is on connector B, the EM board on C, and lab 5's breadboard on A.
- The EM board shows its real parts: the BNC jacks, the ESCON module, the Amp Input switch (DIO3, NC, AO0), Print and Stop, and the motor's connections.
- The Amp Input switch works as on the board, and each lab setup puts it where that lab needs it.
- Lab 5's two circuits are on the breadboard, and the debouncing choice switches between them.
- Each scope channel's cable goes to where its signal is measured. Either channel can still show any signal, or be off.
- The Lab setup menu moves from the oscilloscope to the top bar.

## Non-goals

- Students making the connections themselves by dragging cables. The twin shows the lab's wiring; it isn't a wiring exercise.
- The EM board's exact layout. Parts are placed so cables stay short.
- Simulating the EM board beyond the switch: the snubbers, protection diodes, fuse, Enable jumper, E-stop and the ESCON's monitor outputs are drawn but not simulated.
- A working Amp Trim. It's drawn; making it work (an offset current, as on Rico's stand) can come later.
- Changes to `emulate.h` and `libT1.a`.

## Anti-goals

- A cartoonish look. The new parts must sit at the level of the panel's keypad, display and 3D motor. The mockups' flat shapes were too simple.
- Not being able to tell what can be clicked from what's only drawn.
- A panel that stops working at VS Code's split-editor width, with the keyboard, or with reduced motion.
- A reader without the hardware stuck because the twin is set up for the wrong lab.

## Approaches considered

How to show the wiring:

- **A. The panel becomes the bench, with cables (chosen).** The parts are arranged around the myRIO, and cables run between them. It's the closest to the hardware and the most work.
- **B. A setup diagram above the panel**, drawn like the book's figures. Easier to build, but the wiring is apart from the instruments in use.
- **C. Each part names its connections, without cables.** The smallest change, but you read the setup instead of seeing it.

Who connects the cables: the twin shows each lab's wiring (chosen). Students dragging cables would be closer to lab practice, but would cost more to build and can leave a student stuck before the exercise starts. Rico: "We should follow the lab descriptions."

## The hardware

From the EM board's schematic (`motor_board.kicad_sch`, an earlier revision than the boards in use), a photo of a board in use, NI's connector C pinout (the book's figure `fig:myrio-ni-msp`) and the book's myRIO photo (`fig:myrio-top`).

**myRIO.** Connectors A and B (MXP, 34 pins each) are side by side on one long edge, and C (MSP, 20 screw terminals) is on the other. USB and power are at one end. On the bench the EM board is attached to C, so the panel draws the myRIO with C on its right side, and A above B on its left side.

**Keypad and display board.** It plugs into B. The keypad uses 8 DIO lines of B, and the display a UART transmit line of B.

**EM board.** It plugs into C, with all 20 terminals:

| Part | Connection |
|:--|:--|
| BNC `AO0` (J15) | C/AO0 |
| BNC `AO1` (J4) | C/AO1 |
| BNC `Amp` (J2) | the amplifier's input, after the switch |
| BNC `AI0` (J3) | C/AI0+ and AI0−, with 100 kΩ to analog ground |
| BNC `AI1` (J14) | C/AI1+ and AI1−, the same |
| Amp Input switch (SW4) | three positions, DIO3, NC, AO0. One pole connects C/DIO3 or C/AO0 to the ESCON's AI1+ and to the Amp jack. The other connects AI1− to digital ground or analog ground to match. NC connects neither. |
| ESCON Module 24/2 (J10) | a current amplifier. AI1 is its set value; AI2 is an offset from Amp Trim. |
| Amp Trim (RV1) | a potentiometer between ±15 V, into the ESCON's AI2 |
| Print (SW1), Stop (SW2) | connect C/DIO1 and C/DIO5 to 5 V while pressed |
| ENC0 header (J9, J12) | the encoder, to C/DIO0 (ENC0.A) and C/DIO2 (ENC0.B), with 2.7 kΩ pullups |
| ENC1 header (J8) | C/DIO4 and C/DIO6 (not used) |
| Header J7 | DIO7, DIO3, digital ground, 5 V, ±15 V, analog ground (DIO3 is on the boards in use, not in the schematic) |
| Motor terminals (J11) | the motor's leads |
| Power | a barrel jack, a 4 A fuse, the Aux and E-stop terminals, and the Enable jumper |

In lab 4, with the switch at DIO3, the Amp jack carries the run signal, and the scope is connected there with a BNC cable (Rico confirmed).

**Lab 5's circuits** (the book's figures `fig:interrupt-switch` and the debounced one after it). The first: the switch's common to DGND and its NO contact to A/DIO0, whose pullup is inside the myRIO. Two jumpers, DIO0 and DGND. The second: an SN7438 NAND flip-flop, pullups from the switch's NO and NC contacts and from both gate outputs to Vdd, and the flip-flop's output to A/DIO0. Three jumpers, Vdd, DIO0 and DGND.

## Each lab's setup

From each lab's "Lab setup" section on rtcbook.org and the book's parts table (`tbl:components-for-labs`).

| Lab | In use | Amp Input switch | Scope |
|:--|:--|:--|:--|
| 0 to 3 | myRIO, keypad and display on B, USB | as it is | both channels off |
| 4 | keypad and display; EM board, motor, encoder, power supply; Print and Stop | DIO3 | 1: Amp, the run signal. 2: off. |
| 5 | keypad and display; breadboard on A | as it is | 1: A/DIO0, by the alligator clip. 2: off. |
| 6 | keypad and display; EM board's jacks; function generator | as it is | 1: the generator, by the Y-adapter. 2: AO1. The generator's other branch goes to AI0. |
| 7 | keypad and display; EM board, motor, encoder, power supply | AO0 | both off (the lab uses no scope) |
| 8 | the same as 7 | AO0 | both off |

The motor's speed readout stands in for the tachometer of labs 4 and 7.

Lab 6's setup section lists only the myRIO, but its parts table includes the keypad. The keypad and display board is shown in use, since it's always there in the twin.

The scope's time base and trigger settings per lab stay as they are now, except that labs 7 and 8 turn both channels off.

## Design

### Layout

At full width:

```
 T1a twin   [Lab setup: Lab 4, motor PWM v]   lab4 is running.       12.4 s in real time
 +------------+  +----+  +-----------------------------+  +------------------------+
 | breadboard |==A    |  | EM board                    |==| Motor                  |
 | (lab 5)    |  |    C==|  ESCON   Amp Input switch   |  |  3D picture   readouts |
 +------------+  | my |  |  Print  Stop     terminals  |  |  hand load    chart    |
 +------------+  | RIO|  |  (AO0)(AO1)(Amp)(AI0)(AI1)  |  +------------------------+
 | keypad and |==B    |  +-----------------------------+
 | display    |  |    |   +------------+ +-------------------------------------+
 |            |  +----+   | Function   | | Oscilloscope                        |
 +------------+           | generator  | |                                     |
                          +------------+ +-------------------------------------+
```

- The myRIO is a narrow upright case between the left column and the EM board, not to scale. A is on its left side next to the breadboard, B below it next to the keypad board, and C on its right side, near the top, where the EM board attaches with no cable.
- The BNC jacks are along the EM board's bottom edge, above the generator and the scope, so their cables are short.
- The keypad and display board and the motor keep their present drawings: the real keys, the display's 4 lines of 20 characters, and the 3D motor.
- The purple switches box goes away. Print and Stop move to the EM board, and the Interrupt switch and the debouncing choice move to the breadboard.
- Narrower windows, down to VS Code's split-editor width, wrap the parts into fewer columns, keeping the breadboard and keypad board next to the myRIO where they can. The arrangement at each width is the builder's.

### Looks

Each new part looks like the real one, simplified:

- **myRIO**: the dark gray case, with the connectors drawn as they look: two pin headers on one side and a green screw terminal block on the other.
- **EM board**: a white board with black silkscreen, like the boards in use. Its real labels: AO0, AO1, Amp, AI0, AI1, Amp Input, DIO3 NC AO0, Amp Trim, Print, Stop, ENC0, Enable. The ESCON module is the green module on it.
- **Amp Input switch**: drawn as the slide switch. Silkscreen traces run from C's DIO3 and AO0 to the switch, and from the switch to the ESCON and the Amp jack. The trace that's connected is drawn as live, so you see which signal reaches the amplifier.
- **Breadboard**: an off-white breadboard with its parts placed the way the book's schematic reads: the switch, the resistors and the SN7438. Pointing at a part names it.
- **Cables**: black BNC cables with plugs, the Y-adapter, an alligator-clip lead, jumper wires from A to the breadboard (red for Vdd, black for DGND, another color for DIO0), the motor's two leads, and the encoder's cable to ENC0. A scope cable has a colored band at each end in its channel's color, blue or orange.

Parts the selected lab doesn't use are dimmed. They still work.

### Cables

- A cable is drawn from jack to jack, behind the parts. Where it passes behind a part, the part hides it, as on a bench. So any arrangement works, and none can cover a control.
- Cables are redrawn when the arrangement changes (the window's width, a part folded away).
- A jack or plug, pointed at or focused, highlights its cable and names both ends, such as "C/AO1 to oscilloscope channel 2".
- There is one set of cables, the model's connections, which don't change: the generator to AI0, the jumpers from A to the breadboard, the EM board to the motor, the encoder to ENC0, the power supply to the EM board's power input, and USB from the myRIO to the computer. A cable to a part the selected lab doesn't use is dimmed with that part (builder's check; my call). So lab 4 shows a dimmed generator cable, and if you turn the generator on anyway, you can see where its signal goes.
- The power supply is a small supply beside the EM board. The USB cable leaves the myRIO's top toward the edge of the panel, labeled as going to the computer. Both are drawn only, like the EM board's fuse and Enable jumper.
- A scope channel's cable follows its signal:

| Scope signal | Measured at |
|:--|:--|
| the generator (C/AI0) | the Y-adapter on the generator |
| C/AO0 | the AO0 jack |
| C/AO1 | the AO1 jack |
| Amp (new) | the Amp jack |
| C/DIO3, run | a probe clip on DIO3 of header J7 |
| A/DIO0, switch | an alligator clip on the breadboard's DIO0 wire |

### The myRIO's pins

Clicking the myRIO opens it. A, B and C are shown as their pin rows, with each pin in use labeled by its signal, such as "C 14 DIO3, run", and the selected lab's pins marked. Pins show their live state: high or low for DIO, volts for AO and AI. It closes with Escape or a second click. The same is in a table for screen readers.

### Lab setup

- The menu is in the top bar: Labs 0 to 3, Lab 4, Lab 5, Lab 6, Lab 7, Lab 8, and All parts (nothing dimmed, and the scope as the user set it).
- Choosing a lab dims the parts it doesn't use, moves the Amp Input switch as the table says, and sets the scope.
- The twin, not the panel, moves the Amp Input switch when a lab starts (builder's check; my call). The twin keeps the last lab it ran in its state. When a program named lab0 to lab8 starts and it's a different lab from the last one, the twin sets the switch as the table says before the program's first instruction. Running the same lab again leaves the switch where it is, so a student's own change holds. Programs with other names change nothing. This works with no panel open, at the same board time every run, and in unpaced runs, which get a fresh T1a with no last lab, so a scripted lab 4 run gets DIO3 without `ampin` in its script.
- The panel follows the twin's last lab, not a record of its own: when the twin's last lab changes, the panel dims and sets up the scope for it. So a twin that starts afresh and a browser that remembers an old lab can't disagree.
- Choosing a lab from the menu sets the panel up, moves the switch, and makes that lab the twin's last lab.
- The scope's settings are still kept in the browser.

### Model

- With the switch at DIO3, the amplifier gets 0.056 A when DIO3 is high (measured; see Decided after review). With it at AO0, it gets 0.06 A/V from AO0. At NC it gets nothing.
- The Amp Input switch is part of the twin's state, with a new input (`ampin dio3`, `ampin nc`, `ampin ao0`) for the panel and for `T1A_SCRIPT`. A fresh T1a starts with it at AO0 and no last lab.
- The twin's state also keeps the last lab run (see Lab setup), and a new input sets it (`lab lab4`), for the panel's menu.
- The amplifier's demand current comes from one input: 0.06 A/V times the Amp voltage. At AO0 that's C/AO0's voltage. At DIO3 it's 0.94 V times the PWM's present average (0.056 A when DIO3 is high). At NC it's 0. Today the twin adds the two inputs.
- New probe signal: Amp, the voltage at the Amp jack. It's C/AO0's voltage at AO0, 0 or 0.94 V with DIO3 at DIO3 (the level that reaches the amplifier; see Decided after review), and 0 V at NC.
- The panel's state carries the switch's position and the pin states the myRIO's pins view needs.

### Accessibility and motion

- Each part has an accessible name and description that includes its connections, such as "Function generator, its output to C/AI0 and to oscilloscope channel 1".
- The Amp Input switch is a group of three radio buttons. The myRIO opens from the keyboard.
- Nothing moves on its own. A change of lab setup changes the cables at once.
- The cables' and labels' colors meet the panel's contrast in light and dark.

## Book

Changes for rtcbook.org, published only with Rico's OK:

- A.5 (`t1a-twin.md`): the bench, the lab setups and the Amp Input switch.
- Each lab's "Without the equipment" paragraph: what the twin shows for that lab.
- Lab 4's setup on rtcbook.org: the scope connects to the Amp jack with the switch at DIO3.

Found along the way, for Rico to decide:

- The encoder is on C/DIO0 and C/DIO2 (ENC0.A and ENC0.B), as NI's pinout and the EM board say. Lab 4's figure (`fig:motor-schematic`) and the setup sections of labs 4, 7 and 8 say DIO0 and DIO4.
- Lab 5's text says to use connector A's +5 V (pin 1) as Vdd, but its figures show +3.3 V.
- Lab 6's setup section and its parts table differ on the keypad and display.

## Decided after review

- **Lab 5's Vdd is +5 V**, from connector A's `+5V` pin (pin 1), since the SN7438 is a 5 V TTL chip. The book's figure for the debounced circuit shows +3.3 V; that's an erratum (Rico, 2026-12-17). So the red jumper goes to A's pin 1, and A/DIO0 is 5 V high with the debouncing circuit. With the switch alone, A/DIO0 is pulled up inside the myRIO, to 3.3 V. The twin gives 5 V in both cases now. The lab 5 preset's 2.5 V trigger works with both.

- **The amplifier's gains, measured on a board** (2026-12-17). A program made from the lab 4 solution ran the motor at 20 %, 40 %, 60 % and 80 % duty (N = 5 `wait()` intervals of 5.05 ms) and timed the encoder with the board's clock, once through each position of the Amp Input switch, with "on" at 3.3 V either way. The same program ran on the twin.

  | Duty | Board, AO0 | Twin, AO0 at 0.06 A/V | Board, DIO3 | Twin, 0.050 A | Twin, 0.055 A | Twin, 0.060 A |
  |---|---|---|---|---|---|---|
  | 20 % | 1310 rpm | 1312 rpm | 186 rpm | 32 rpm | 157 rpm | 280 rpm |
  | 40 % | 1459 | 1467 | 1462 | 1238 | 1465 | 1467 |
  | 60 % | 1515 | 1523 | 1505 | 1523 | 1523 | 1523 |
  | 80 % | 1545 | 1552 | 1539 | 1552 | 1552 | 1552 |

  - Through AO0 the amplifier gives 0.06 A/V, as `T1a_v2.edc` sets, and the twin matches the board within 1 %. The coast-down from 1500 rpm to a stop also matches.
  - Through DIO3 the motor gets about 0.056 A when DIO3 is high (interpolating the twin's runs to 186 rpm), a quarter of what 3.3 V on AO0 gives. So the EM boards in use bring DIO3 to the amplifier at about 0.94 V; the schematic we have (an earlier revision) doesn't show how. Lab 4's "0.05 amps" is close enough, and needs no erratum.
  - The twin's DIO3 gain changes from 0.050 A to 0.056 A (`T1A_KPWM` 0.01515 to 0.0170 A/V). The twin's 40 % speed then matches the board's.
  - Still open: what the Amp jack shows during lab 4. If the cut is before the switch, Amp shows about 0.94 V when DIO3 is high; if it's in the switch's path to the amplifier only, it shows 3.3 V. The panel's Amp signal follows whichever a scope reading shows; until then, the level after the cut (0.94 V). Rico has asked Cameron for the latest EM board schematic, which may answer it without a scope (2026-12-17).

## References

The drawings are made from these. They stay outside the repository for now; Rico intends to publish the EM board's files on rtcbook.org.

- A photo of an EM board in use, with its motor (Rico's, `IMG_9174.HEIC`).
- The EM board's schematic and a render of its layout (`motor_board.pdf`, `motor_board.png`), an earlier revision than the boards in use.
- The book's myRIO photo (`fig:myrio-top`, the connectors' positions) and NI's connector C pinout (`fig:myrio-ni-msp`). The NI figure is used in the book by permission, without remixing, so the panel's connectors are drawn new, not traced from it. Pin names and positions are facts and can be used.
- Lab 5's figures (`fig:interrupt-switch` and the debounced one) for the breadboard's circuits.

## Left to the builder

The layout at each width, the drawing technique (SVG, canvas or HTML), the cable routing, the parts' exact drawings within "Looks", the state's wire format, the breadboard's parts placement, and the tests, which follow `2026-12-16-t1a-twin-design.md`: model checks in C, end-to-end runs with `T1A_SCRIPT`, and the panel driven in a browser.
