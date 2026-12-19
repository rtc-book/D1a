# The T1a twin: running labs automatically, and its tests

The T1a twin is the simulated target system in the image. The book tells students how to use it: <https://rtcbook.org/t1a-twin>. The design, with how its clock works, is in [`superpowers/specs/2026-12-16-t1a-twin-design.md`](superpowers/specs/2026-12-16-t1a-twin-design.md).

## Run a lab with inputs from a file

Write the inputs in a text file, one on each line: a board time in milliseconds, then a command. This one is for lab exercise 4:

```
100 type 5
2000 type 3
4000 print on
10000 stop on
10200 print off
```

In a terminal in the development container, with the lab's folder as the working directory:

```
T1A_SCRIPT=inputs.txt T1A_UNPACED=1 MYRIO_TARGET=twin myrio run
```

- `T1A_SCRIPT` names the file. The path is from the working directory.
- `T1A_UNPACED=1` runs the program as fast as the computer can, on a simulated target system of its own, without the panel. Without it, the program runs in real time and the panel shows it.
- `MYRIO_TARGET=twin` chooses the twin for this run, whichever the workspace is set to.

The status of `myrio run` is the program's. Files that the program writes, such as `Lab4_10.mat`, go in the lab's folder. Two runs with the same program and inputs write the same data.

## The mark in data files

When a program on the twin ends, `myrio` adds a string variable, `simulated_by = 'T1a twin'`, to each `.mat` file in the lab's folder that was written during the run. The file's other variables don't change. Data from a board has no such variable.

- `myrio run` and `myrio debug` both do this, also after Ctrl-C. The command is `image/libexec/d1a-mark-mat`.
- A file that isn't whole, such as one the program was writing when it was stopped, is left as it is. So are files in folders below the lab's, and files that aren't MATLAB level 5 files, the kind the T1 library writes.
- It marks the `.mat` files that are new or changed since the run began, whatever wrote them. So a file copied into the lab's folder while a program runs on the twin, such as one from a board, is marked too when the program ends.
- It's a label, not a proof: it can be removed, and files from D1a.2.15 and older don't have it.

| Command | Meaning |
|---|---|
| `key K` | Press and release a key of the keypad. `K` is `0` to `9`, `.`, `-`, `UP`, `DWN`, `ENT` or `DEL`. |
| `keydown K`, `keyup K` | Press a key, and release it |
| `type TEXT` | Press the keys of a number one after the other, then `ENT` |
| `print on`, `stop on` | Lab exercise 4's switches, or `off` |
| `switch on` | Lab exercise 5's interrupt switch, or `off` |
| `debounce on` | The debouncing circuit on the interrupt switch, or `off` |
| `gen sine A F O` | The function generator: amplitude `A` in V, frequency `F` in Hz and offset `O` in V. Also `square` and `triangle`, and `gen off`. |
| `load M` | Friction torque of a hand on the shaft, in mN·m, 0 to 40. The motor's torque at the most current is 35 mN·m. |
| `friction off` | No dry friction in the motor, or `on` |
| `button on` | The myRIO's own button, or `off` |
| `ampin dio3` | The EM board's Amp Input switch: `dio3`, `nc` or `ao0`. It chooses what the amplifier's input is: C/DIO3, nothing, or C/AO0. |
| `lab lab4` | Set up for a lab, `lab0` to `lab8`, as the panel's Lab setup menu does: lab 4 moves the Amp Input switch to DIO3, labs 7 and 8 to AO0 |

A simulated T1a starts with the Amp Input switch at AO0. With it at DIO3, C/DIO3 high gives the motor 0.056 A, as measured on a board.

The panel's oscilloscope can show the EM board's Amp jack, which carries the amplifier's input: C/AO0's voltage with the switch at AO0, about 0.94 V while C/DIO3 is high with it at DIO3, and 0 V at NC. The 0.94 V is from the measured current; the board's jack hasn't been measured.

When a program named `lab0` to `lab8` starts (a name such as `lab4-final` counts as `lab4`) and it's a different lab from the last one, the twin sets the Amp Input switch for it: DIO3 for lab 4, AO0 for labs 7 and 8. Running the same lab again leaves the switch where it is. A script's `ampin` comes after this, so it can move the switch again. A run with `T1A_UNPACED=1` starts with no last lab.

A file can have 1024 inputs. `type` is one input for each key.

Edges on a digital input that come before the program has acknowledged the last interrupt are kept, up to 130 of them, and delivered one after the other. The number was measured on a board. So without the debouncing circuit, each falling edge of lab exercise 5's switch gives an interrupt.

## The panel's state

`myrio` starts the panel's server, `twin-server`, with `--workspace` and the workspace's folder, and runs the program with `T1A_SOURCE` set to its source as the panel shows it: `lab4/main.c` when the lab's folder has a `main.c`, otherwise the folder's name. The server's `GET /state` gives the state as JSON; besides the parts' state, it has:

| Field | Meaning |
|---|---|
| `name`, `source` | The program's name (`lab4`) and its source (`lab4/main.c`), shown on the myRIO's chip |
| `running`, `paused`, `runs` | Whether a program runs, whether the debugger has stopped it, and how many have started: the panel shows a new run going to the myRIO |
| `target` | Where the workspace runs labs, read from its `.myrio/target` as `myrio` reads it: `twin`, `board` or `unknown`. Not there when the server was started without `--workspace`. When it's `board` and no program runs, the panel says that labs run on the myRIO |
| `lab` | The last lab, for the Lab setup menu |

## Tests

| Command | What it tests |
|---|---|
| `test/twin/run.sh` | The hardware model, and the clock: each case runs as fast as possible, in real time and on an overloaded computer, and must give the same results each time |
| `test/twin/run.sh crowd files` | Some of the clock's cases, by name (`test/twin/clock/clock.c`) |
| `test/run.sh 80-twin` | `myrio` with the twin: run, stop, debug, pause, the panel's server |
| `test/run.sh 81-twin-mat` | The mark in the data files |
| `test/run.sh 82-twin-edges` | How many edges are kept before the acknowledgment, with the numbers from a board |
| `node --test test/twin/bench.test.js` | The panel's bench data (`image/twin/panel/bench.js`): its parts, pins, lab setups, the cables each setup draws, the myRIO's chip, the motor's numbers (rpm on the can), its knurl and how the shaft is drawn between states, where the motor's speed card goes, how much the bench scales under 900 px, the circuit view's levels and how the panel follows the twin's last lab; in `index.html`, that the page says it's the twin, draws the motor on the EM board with its leads and ENC0 beside it, and puts the motor's numbers on its can as the button that opens the speed card; and in `panel.css`, the bench's layouts at every width (the EM board always right of the myRIO), the speed card's opening and closing, the can's ring and the ring on a held switch |
| `node --test test/twin/breadboard.test.js` | The breadboard's debouncing circuit in `image/twin/panel/index.html` is the book's flip-flop, with Q* on A/DIO0, and so is the circuit view's schematic |
| `test/twin/panel.sh` | Not a test: starts a twin with its panel on `127.0.0.1:4770` (or `PORT`), running a program that sleeps, for checking the panel in a browser. `IMG` names the image (default `d1a:test`). Stop it with `docker stop` and the name it prints. |

`T1A_STATS=1` makes the program print the board time, the computer's time and the number of register accesses when it ends. `T1A_TRACE=FILE` writes each register access with its board time to a file.
