# T1a twin: design

Status: approved as a concept 2026-12-16 (task #1074), with design, build, test and release in one go. This describes the twin as built.

## Intent

The T1a twin is a simulated T1a target system. A student's lab program runs on it unchanged, in the D1a container, with no myRIO. A panel in VS Code or a browser shows the keypad, display, motor, switches, function generator and oscilloscope.

The myRIO's last-time buy was April 2026, so a reader who doesn't already have a board can't get one. The twin lets them do the labs. It also lets students debug before lab, gives instructors something to show in class, and lets us test every lab solution without hardware.

## Goals

- The same program: the ARM program `myrio build` makes for the board, with no added include and no second build.
- The same keys: Cmd-Shift-B (Ctrl-Shift-B) runs and F5 debugs, on the board or on the twin, whichever is selected.
- All nine lab solutions, `hello-world` and `debug-demo` work.
- Timing that doesn't depend on the computer. Two runs with the same inputs give the same results, bit for bit, on an idle or a busy computer.
- Each lab's lesson still shows. For example, printing lengthens lab 4's BTI, and a bouncing switch gives several interrupts in lab 5.
- Works in the D1a container on macOS, Windows and Linux, on x64 and Arm.

## Non-goals

- Wiring mistakes, noise, grounding and other electrical detail.
- Microsecond latency and jitter of the real board. Those need the hardware.
- Replacing `emulate.h`, which still works on the board and on the twin.
- The myRIO's SPI, I2C, audio, accelerometer, DMA FIFOs and analog-input interrupts.

## Anti-goals

- A student thinking a program ran on the board when it ran on the twin, or the reverse. Every run says where it ran.
- Changes for students who use the board. The board stays the default.
- Results that look right but depend on how busy the computer is.

## Approaches considered

1. **Replace the two libraries a lab program reaches the hardware through, and run the same program under QEMU.** Chosen. Verified: all nine solutions build unchanged and use only `libNiFpga.so` and `libvisa.so`.
2. **Extend `emulate.h`.** It swaps six calls in a program that runs on the board, so it needs a myRIO. It can't cover lab 3, where students write `getkey()`, or lab 5, which uses an interrupt.
3. **A browser-only simulator.** No install, but without the compiler, debugger and files that students use.

Compiling the labs for the container's own processor was also ruled out: lab 4 counts the clock cycles of the ARM instructions in `wait()`.

## Parts

```
 lab program (ARM, unchanged)
   libNiFpga.so, libvisa.so     stand-ins: each call becomes a system call the clock answers
 QEMU 11 (qemu-arm)
   clock plugin                 board clock, thread scheduler, system calls about time
   simulated T1a                registers, motor, keypad, display, switches, generator
      |  shared memory
 twin server                    panel page, live state, inputs; runs the T1a between programs
```

- **`image/twin/clock.c`**: the QEMU plugin. It owns time.
- **`image/twin/t1a.c`, `t1a.h`**: the simulated hardware, one state structure in shared memory. Compiled into both the plugin and the server. It has no notion of the wall clock: its only time input is "advance to board time t".
- **`image/twin/server.c`**: serves the panel on port 4770 and passes inputs on. The panel asks it for the state many times a second. It answers only requests for localhost.
- **`image/twin/stand-ins/`**: the two ARM libraries.
- **`image/twin/panel/`**: the page. Plain HTML, CSS and JavaScript with no build step or outside requests, since students work offline.
- **`image/bin/myrio`**: chooses the board or the twin.

QEMU is built from a pinned release (11.0.5, checked by SHA-256), for ARM programs only. Debian's 7.2 can't intercept system calls from a plugin or pause a running program from the debugger.

## Time

This is the part that decides whether the twin can be trusted.

### Why the computer's clock can't be used

Measured in the container on an 18-core Mac:

| | Board | Container, wall clock | Container, twin's clock |
|---|---|---|---|
| lab 4's `wait()` | 5.00 ms (from the book's cycle table) | 0.85 ms | 5.0007 ms |
| 5 ms sleep, idle | | 5.2 to 14 ms | 5.0004 to 5.0022 ms |
| 5 ms sleep, 3 busy workers per CPU | | 5.0 to 17 ms | 5.0004 to 5.0022 ms |

### Board time

Each thread of the program has its own board time, in picoseconds.

- **Instructions** add their cost in cycles at 667 MHz (1499 ps). The costs are the book's table (lab 4) where it has an entry, and Cortex-A9 figures otherwise.
- **Register accesses, system calls and interrupt delivery** add fixed costs, listed in one place in `clock.c`. These are estimates, not measurements of a myRIO.
- **Sleeps, interrupt waits and display writes** end at an exact board time. A display write takes 10 bits per character at the set baud rate.
- The program's own clock reads (`clock_gettime`, `gettimeofday`, `time`, `clock`) return board time.

### Rules

1. **One thread runs at a time: the one furthest behind in board time.** Ties go to the thread in the lower slot, which is the older one unless a slot has been used again. Two busy threads take turns every 100 µs of board time.
2. **A thread touches the hardware only when no other thread could still act earlier.** Interrupt waits, sleeps, futexes and clock reads follow the same rule.
3. **The hardware never goes past the earliest time any thread could act.** Each access checks this, and the count of violations must be zero.
4. **The wall clock sets only the pace.** Board time stays within 3 ms ahead of the wall clock. If the computer falls more than 250 ms behind, the twin drops the difference and shows that it's running slower than real time. Results don't change.
5. **The hardware is computed on a fixed 20 µs grid.** An input change splits a step at its exact time. So results don't depend on how often the hardware is advanced.

Rules 1 to 3 make the program a deterministic discrete-event simulation. Waiting on the keyboard is the one thing that has no board time: there, the clock follows the wall clock until input arrives.

### Consequences

- At a breakpoint, every thread and the motor stop. On the board the motor keeps turning. The guide says so.
- Opening and closing the FPGA session set the outputs to 0. A program that ends without closing it, as with Ctrl-C, leaves them as they are, so the motor keeps its last voltage. The T1a board does the same: seen on 2026-12-16, when lab 7 was stopped with Ctrl-C at 0 rpm and its last 0.9 V kept cancelling the amplifier's offset.
- The board has two cores. With three or more busy threads, the twin runs them as if each had its own core.
- `setitimer`, `alarm`, POSIX timers and `timerfd` run on the wall clock, and the program gets a note saying so. No lab uses them.
- Threads' priorities can be set and read but make no difference.
- A busy thread that looks at a variable can see another busy thread's change up to 100 µs late, because the two take turns.
- A turn of a loop that does nothing, such as `while (1);`, costs 100 cycles. With its real cost, QEMU would run it at barely real time.

### Threads that wait

A thread that waits returns to QEMU every so often, so that Ctrl-C, Pause and the program's end get through. A system call restarts (every 50 ms), and a computing thread starts its block of instructions over without running any of it (every 5 ms). Retries add no board time.

A waiting thread wakes only for something with a board time: its time limit, an interrupt, or what another thread did. In particular it doesn't look at its futex's value when it returns to QEMU. It did at first, and then a thread could wake before the other thread's `FUTEX_WAKE`, or after it, depending on how busy the computer was. The exception is a futex that another process could change, after a `fork`.

### Signals

A signal from one thread to another is kept in the plugin until its board time, and then the thread sends it to itself. This includes real-time signals and the one that `pthread_cancel` uses. The plugin records the call that it interrupts. When the handler returns, the call ends with `EINTR` or goes on with the time limit it had, by Linux's rules: `SA_RESTART`, and which calls never restart.

A signal that the thread ignores is dropped. One that the thread blocks goes to Linux, which keeps it until the thread unblocks it or waits for it. A signal for the whole process goes to a thread that doesn't block it, `main` first.

`pause`, `sigwait`, `sigtimedwait` and `sigsuspend` wait in the plugin, so their time limits are in board time. When the signal has come, Linux does the call, which is then over at once.

### Files

`read`, `write`, `select`, `poll`, `epoll_wait` and the like wait in the plugin and not in Linux, so threads that talk through a pipe do it in board time. Input from outside, such as a key in the terminal, arrives at the board time it is then.

### Pause

QEMU's user mode reads gdb's connection only while the program is stopped, so gdb's Pause did nothing. The plugin watches the connection and stops the program with SIGINT when gdb asks.

### Runs without the wall clock

`T1A_UNPACED=1` runs a program as fast as the computer can. `myrio run` gives such a run a T1a of its own, so a panel doesn't disturb it. With `T1A_SCRIPT`, a file of inputs at exact board times, this is how to test a lab automatically.

### Known limits

- A signal from outside the program, such as Ctrl-C, can arrive up to 50 ms late.
- Child processes run on the computer's clock and can't use the hardware.
- A robust mutex isn't released when its owner ends, because QEMU's user mode doesn't support that.
- At most 256 threads at a time.
- System V semaphores and message queues, file locks, opening a FIFO, and writing more to a pipe than it has room for wait in Linux. If such a call has to wait, the whole twin waits with it, for up to half a second.
- QEMU doesn't have the real-time signals 61 to 64.

## Simulated T1a

| Part | Model |
|---|---|
| Digital I/O | Direction, output and input registers for connectors A, B and C. Pull-ups on A and B, pull-downs on C. |
| Analog I/O | ±10 V, 12 bits, 4.883 mV. Outputs change on `AOSYSGO`. |
| Encoder | 2048 counts per revolution, 32-bit counter on C, with error and direction status |
| Timer interrupt | One shot, `IRQTIMERWRITE` µs after `IRQTIMERSETTIME` |
| Digital interrupts | A/DIO0 to DIO3: edge, count and number registers. An edge that arrives before the acknowledge is kept, once. |
| Keypad | 4 × 4 matrix on B/DIO0 to DIO7, read by the program's own scan |
| Display | Parallax 27979, 4 × 20, control codes, 19200 baud. Other serial settings show garbage, as on the real one. |
| Amplifier | Current command from C/AO0 (0.06 A/V) and C/DIO3 (0.01515 A/V), limited by the 12 V supply, back EMF and resistance |
| Motor | The book's T1a values, plus dry friction of 0.68 mN·m and a hand load from the panel |
| Switches | Lab 4's print and stop switches on C/DIO1 and DIO5. Lab 5's switch on A/DIO0, bouncing or through the debouncing circuit. |
| Function generator | Sine, square and triangle to C/AI0, with amplitude, offset and frequency |
| Oscilloscope | Two channels on a choice of signals, 50 kS/s, edge trigger, AC and DC coupling, cursors and measurements |
| Tachometer | The motor's true speed |

**Motor friction.** The recorded lab 8 data needs 0.68 mN·m of torque at 20 to 28 rad/s in both directions, and lab 7's needs 0.86 mN·m at 21 rad/s. The book's viscous damping gives 0.11 to 0.15. So the twin adds dry friction. The panel can turn it off to match the book's linear model.

**Not settled.** The recordings suggest an inertia near 6.5e-6 kg·m² where the book has 1.1e-5, and lab 4's recorded 2005 rpm needs more than the book's 12 V supply. The twin keeps the book's values.

## Panel

One page, light and dark, usable at VS Code's split-editor width and on a projector.

```
 T1a twin   lab4 is running.                12.4 s in real time
 +----------------+  +-------------------------------------+
 | LCD  4 x 20    |  | Oscilloscope   Lab setup  Measure   |
 | 1 2 3 UP       |  |                           Hold      |
 | 4 5 6 DWN      |  |  screen, with labeled divisions     |
 | 7 8 9 ENT      |  |                                     |
 | 0 . - DEL      |  |  [1 C/DIO3] [2 Off] [Time] [Trigger]|
 +----------------+  +-------------------------------------+
 | switches       |  | Motor                               |
 +----------------+  |  picture       speed, position,     |
 | Function       |  |  hand load     current, speed chart |
 | generator      |  |  dry friction                       |
 +----------------+  +-------------------------------------+
```

Each instrument is a box with a dark screen. The oscilloscope's settings are in menus that open from the four buttons under its screen, and each button shows its present settings. Running a different lab than the last one sets the oscilloscope up for it. The function generator's screen shows one period of the wave. An instrument folds away when its name is clicked. The hand on the shaft gives up to 40 mN·m, a little more than the 35 mN·m the motor gives at the supply's 12 V, so it can stop the motor.

The computer's keyboard works for the keypad. Each switch is on while it is pressed. The panel stays open between programs.

## Using it

- Tasks **RTC Book: use the T1a twin** and **RTC Book: use the myRIO** choose where labs run. `myrio target twin` and `myrio target board` do the same in a terminal. The choice is kept in the workspace's `.myrio/target`.
- `myrio run` prints `myrio: running lab4 on the T1a twin (Ctrl-C stops it)` and the panel's address. VS Code opens the panel in an editor tab when the port appears.
- Files the program writes appear in the lab's folder.
- When no board answers, the message names the twin as an alternative.

## Testing

1. **Clock**: exact waits, sleeps and interrupt periods. Identical results across repeated runs, idle and overloaded. Zero violations.
2. **Hardware model**: unit tests of each part against hand-computed values.
3. **Labs**: every solution runs with scripted inputs at exact board times. Data files are checked against theory, and must be identical between runs and between x64 and Arm.
4. **Against recordings**: labs 7 and 8 against the recorded hardware data.
5. **Debugger**: breakpoints in both threads, stepping, pause, restart.
6. **Panel**: every control, driven in a browser.
7. The existing D1a tests, so the board's workflow is unchanged.

The solutions are private, so CI uses small programs of its own that cover the same calls.

## Release

D1a.2.6 (image), then the workspace, then the book: a section in Appendix A, and a pointer from each lab's emulation section. The extension doesn't change.

## Left to the builder

Panel styling, the shared-memory layout, the wire format between server and page, and the fixed cost estimates.
