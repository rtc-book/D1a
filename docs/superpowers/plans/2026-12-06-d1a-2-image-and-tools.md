# D1a.2 Image and Board Tools Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the D1a.2 container image (`ghcr.io/rtc-book/d1a`) with the `myrio` board tool and build rules, tested against a stand-in board, and published by GitHub Actions.

**Architecture:** One multi-stage Dockerfile under `image/` produces the toolchain image. It holds the cross-compiler, GDB, NI's 2017 sysroot, a static gdbserver 13.2, `/opt/d1a/bin/myrio` and `/opt/d1a/make/lab.mk`. Integration tests run the image against `test/fake-myrio`, a stand-in board. That's an ARM Debian container with sshd that runs programs under QEMU and can act as the USB link's far end. A CI workflow runs the tests and pushes the image. The code starts from the spike in `~/rtcbook/myrio-spike`.

**Tech Stack:** Docker (buildx, multi-arch), Debian bookworm, bash, GNU make, OpenSSH, socat, QEMU user mode, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-06-d1a-2-design.md`

## Global Constraints

- **Target flags:** `-march=armv7-a -mtune=cortex-a9 -mfpu=vfpv3 -mfloat-abi=softfp`, plus `-fno-pie` and `-no-pie`. Link with `-lT1 -lvisa -lpthread -ldl -lm`.
- **Sysroot:** NI feed `https://download.ni.com/ni-linux-rt/feeds/2017/arm/cortexa9-vfpv3`. Packages: libc6, libc6-dev, libgcc1, libgcc-s-dev, libstdc++6, linux-libc-headers-dev. MD5-checked against the feed index.
- **gdbserver:** GDB 13.2, SHA-256 `fd5bebb7be1833abdb6e023c2f498a354498281df9d05523d8915babeb893f0a`. Linked statically.
- **Board login:** user `admin`, blank password through `SSH_ASKPASS=/bin/true SSH_ASKPASS_REQUIRE=force`, or the key `.myrio/id_ed25519` in the workspace if present. SSH options: `ServerAliveInterval=2`, `ServerAliveCountMax=3`, `ConnectTimeout=5`, no host key checking.
- **Board paths:**
  - board folder `MYRIO_DIR=/home/admin/me477`;
  - each lab runs in `$MYRIO_DIR/<lab>/` as `./<lab>`;
  - the bundled gdbserver lives in `$MYRIO_DIR/.gdbserver/<12 hex of md5>/gdbserver`.
- **Writes on the board:** nothing outside `/home/admin/me477`, except `~/.ssh/authorized_keys` in `myrio setup`.
- **USB link addressing:** the container side is `myrio0`, `172.22.11.1/24`. The board is `172.22.11.2`.
- **Link endpoint:** `MYRIO_LINK`, default `host.docker.internal:3922`, UDP. Each datagram is one Ethernet frame, except control messages that start with `d1a-link `.
- **Image paths:** `/opt/d1a/bin/myrio` (on `PATH`), `/opt/d1a/make/lab.mk`, `/opt/d1a/gdbserver/gdbserver`, `/opt/nilrt-sysroot`. User `student`, UID 1000, with passwordless sudo.
- **Image name and tags:** `ghcr.io/rtc-book/d1a`, platforms `linux/amd64` and `linux/arm64`. Tag `edge` from branch `D1a.2`. Release tags follow the book's versioning, `D1a.<major>.<minor>`: git tag `D1a.2.1` publishes image tags `2.1` and `2`.
- **Messages:** start with `myrio: `, in plain language, saying what to do next.
- **Docs:** plain instructions; OS-specific steps labeled; untested platforms stated.

## Link control protocol, version 1 (shared with the extension plan)

- The container sends `d1a-link hello 1\n`.
- The extension replies `d1a-link ok 1 board=<state>\n`. `<state>` is one of:
  - `ready:<hostname>`: board connected and addressed;
  - `none`: no board on USB;
  - `driver`: Windows needs WinUSB;
  - `permission`: Linux needs the udev rule;
  - `ni-driver`: NI's driver holds the board;
  - `busy`: another VS Code window holds the board.
- `myrio` brings up `myrio0` for `ready` and `none`. For `none`, it also prints `myrio: plug in the myRIO's USB cable.` and fails if the board doesn't answer.
  - `driver` and `permission`: print `myrio: the board needs setup on this computer. Click "D1a" in VS Code's status bar.` and fail.
  - `busy`: print `myrio: another VS Code window is connected to the board. Close it, or use that window.` and fail.
  - `ni-driver`, or no reply within 0.5 s: use the network as it is, with no `myrio0`.

## Review Focus

1. **A lab name with a hyphen or digits** (`lab4`, `hello-world`): the board folder and program name match the lab folder exactly. Covered in Task 3.
2. **A program that writes no files, or a file it rewrites but whose name already exists on the computer:** nothing is copied, or the computer's copy is replaced and the name printed. Covered in Task 5.
3. **Stop while the program is still running, then debug again at once:** the second session starts. Covered in Task 4.
4. **The board stops answering mid-run:** `myrio run` ends within 15 s with a message. Covered in Task 4.
5. **A compile error:** printed with an absolute path in `file:line:col: error: message` form, so VS Code's problem matcher links it. Covered in Task 3.

---

### Task 1: Branch skeleton and image build

**Files:**
- Delete: `Vagrantfile`, `Makefile`, `eclipse-preferences.epf`, `releases/`, the `workspace` submodule (`.gitmodules`, `workspace`).
- Create:
  - `image/Dockerfile`: three stages, `gdbserver`, `sysroot` and the final image. Starts from the spike's `.devcontainer/Dockerfile`, with the gdbserver stage installing to `/opt/d1a/gdbserver/gdbserver`.
  - `image/make-sysroot.sh`, from the spike, unchanged.
  - `image/bin/myrio` and `image/make/lab.mk`: for now, copies of the spike's `tools/myrio` and `myrio.mk`. Tasks 3 to 6 rewrite them.
  - `test/image-smoke.sh`.
  - `.gitattributes`, `.gitignore`.
- Modify: `README.md`, a short description of D1a.2 that points to `docs/setup.md` (written in Plan 3). Keep `docs/figures`.

**Interfaces:**
- Produces:
  - image `d1a:test`, built by `docker build -t d1a:test image`;
  - `test/image-smoke.sh IMAGE`, which exits 0 when the image's contents are right.

- [ ] **Step 1: Write the smoke test `test/image-smoke.sh IMAGE`.** It runs these checks inside the image and prints `ok`/`FAIL` for each:
  - `arm-linux-gnueabi-gcc --version` mentions `12.`;
  - `gdb-multiarch --version` mentions `13.`;
  - `file /opt/d1a/gdbserver/gdbserver` mentions `ARM` and `statically linked`;
  - `/opt/nilrt-sysroot/lib/libc-2.23.so` exists;
  - `command -v myrio` is `/opt/d1a/bin/myrio`;
  - `/opt/d1a/make/lab.mk` exists;
  - `id -u` is `1000`;
  - `sudo -n true` succeeds;
  - `socat -V` and `ip -V` succeed.
- [ ] **Step 2: Run it against the spike's image (`myrio-dev-test`).** Expected: FAIL on the `/opt/d1a` paths.
- [ ] **Step 3: Do the deletions and create the files listed above.** In the image, `ENV PATH=/opt/d1a/bin:$PATH`. Add OCI labels: `org.opencontainers.image.source=https://github.com/rtc-book/D1a`, and `version` from build arg `D1A_VERSION` (default `dev`).
- [ ] **Step 4: Build and smoke-test.** Run `docker build -t d1a:test image && test/image-smoke.sh d1a:test`. Expected: every line `ok`, exit 0.
- [ ] **Step 5: Commit:** `D1a.2: image skeleton from the spike`.

### Task 2: Stand-in board and test harness

**Files:**
- Create:
  - `test/fake-myrio/Dockerfile`, `test/fake-myrio/gdbserver`: from the spike. Keep `/etc/myrio-stand-in`. Add `python3-minimal` and `iproute2`.
  - `test/fake-myrio/link.py`: the stand-in's end of the USB link. Used in Task 6.
  - `test/workspace/`, a fixture workspace:
    - `C_Support/` and `T1/`, from the spike;
    - `.devcontainer/devcontainer.json`, which marks the root;
    - labs `hello-world/`, `debug-demo/` and `fpga-exit/` (from the spike), and `writes-file/` (new: writes `out.txt` containing `hello from the board\n` and prints `wrote out.txt`);
    - each lab's `Makefile` is `include /opt/d1a/make/lab.mk`.
  - `test/lib.sh`: `assert_contains OUTPUT TEXT NAME`, `assert_file FILE NAME`, `pass`, `fail`, and a summary at exit.
  - `test/run.sh`:
    - builds `d1a:test` and `fake-myrio:test`;
    - creates network `d1a-test`;
    - starts the board as `board` (port 22, gdbserver port 2345, `--cap-add NET_ADMIN --device /dev/net/tun`);
    - runs each `test/integration/*.sh` inside `d1a:test` on that network, with `test/workspace` copied to a fresh temporary folder mounted at `/workspaces/w`;
    - passes env `MYRIO_HOST=board`, `D1A_WORKSPACE=/workspaces/w`;
    - exits non-zero if any test fails;
    - accepts test names as arguments to run a subset.
  - `test/integration/00-board-reachable.sh`: `ssh` with the tool's options logs in and runs `true`.

**Interfaces:**
- Consumes: `d1a:test` from Task 1.
- Produces: `test/run.sh [TEST...]`. Tests are bash scripts that source `test/lib.sh` and run in `/workspaces/w` as user `student`. The stand-in board is reachable as `board`.

- [ ] **Step 1: Write `test/integration/00-board-reachable.sh` and the harness.**
- [ ] **Step 2: Run `test/run.sh 00-board-reachable`.** Expected: `ok board reachable`, exit 0.
- [ ] **Step 3: Commit:** `D1a.2: stand-in board and integration test harness`.

### Task 3: Build rules and `myrio build`

**Files:**
- Modify: `image/make/lab.mk`, `image/bin/myrio`.
- Test: `test/integration/10-build.sh`.

**Interfaces:**
- Produces:
  - `myrio build PATH` builds the lab containing `PATH` into `<lab>/build/<lab>`.
  - The workspace root is `$D1A_WORKSPACE` if set, otherwise the nearest ancestor of `PATH` containing `.devcontainer/`.
  - A lab is the nearest folder at or above `PATH`, below the root, that contains a `Makefile`.
  - `lab.mk` uses `D1A_WORKSPACE` (passed by `myrio`; defaults to `$(abspath ..)`) to find `C_Support/` and `T1/`.

- [ ] **Step 1: Write the tests.** Each `myrio build` case checks:
  - `hello-world/main.c` produces `hello-world/build/hello-world`. `readelf -h -A` shows `Version5 EABI, soft-float ABI` and `Tag_FP_arch: VFPv3`; `readelf -l` shows `/lib/ld-linux.so.3` and type `EXEC`.
  - Building from a lab folder path, and from a file path, produce the same program.
  - A path outside any lab fails with `isn't inside a lab folder`.
  - A copy of `hello-world` named `lab-4x` with a syntax error prints a line matching `^/workspaces/w/lab-4x/main.c:[0-9]+:[0-9]+: error: `.
  - `make -C hello-world`, run directly without `myrio`, also builds, using `D1A_WORKSPACE` from the environment.
- [ ] **Step 2: Run `test/run.sh 10-build`.** Expected: FAIL. The spike's `myrio` finds the root from its own location.
- [ ] **Step 3: Implement root discovery and the `D1A_WORKSPACE` variable in `myrio` and `lab.mk`.** Keep the spike's flags and the `-w` for `C_Support` sources.
- [ ] **Step 4: Rebuild the image and run `test/run.sh 10-build`.** Expected: PASS.
- [ ] **Step 5: Commit:** `D1a.2: build rules find the workspace from the environment`.

### Task 4: Run, debug and stop with per-lab board folders

**Files:**
- Modify: `image/bin/myrio`.
- Test: `test/integration/20-run-debug.sh`.

**Interfaces:**
- Consumes: `myrio build` from Task 3.
- Produces:
  - `myrio run PATH`: builds, then copies to `$MYRIO_DIR/<lab>/<lab>` with a write-then-rename. Stops gdbserver and any running copy, then runs `./<lab>` in `$MYRIO_DIR/<lab>` under `ssh -tt`. Exits with the program's status.
  - `myrio debug PATH`: the same up to the stop, then starts gdbserver (the bundled one copied to the board, or the board's own on the stand-in) at `:$MYRIO_GDB_PORT ./<lab>` in that folder. Prints `myrio: starting gdbserver on port N` before gdbserver's own `Listening on port N`.
  - Both record `$root/build/current` (a symlink to the program on the computer) and `$root/build/current.lab` (the lab folder's absolute path on the computer, one line).
  - `myrio stop`: stops gdbserver and the program named in `current.lab`, waiting until they're gone.

- [ ] **Step 1: Write the tests.**
  - `myrio run debug-demo` prints `done after 3 passes`, and the board has `/home/admin/me477/debug-demo/debug-demo`.
  - After `myrio run writes-file`, `/home/admin/me477/writes-file/out.txt` exists on the board. That shows the program ran in its lab's folder. Check it over `ssh` with the tool's options.
  - Debug once:
    1. `myrio debug debug-demo` in the background.
    2. Wait for `Listening on port`.
    3. `gdb-multiarch -batch -ex "target remote board:2345" -ex "break average" -ex continue -ex "info args" -ex "delete" -ex continue build/current` prints `n = 5` and `exited normally`.
  - Debug twice in a row with `myrio stop` between: the second session also reaches `exited normally`.
  - Stop mid-session: start debug, then run `myrio stop` without attaching. The background `myrio debug` exits within 10 s, and a new `myrio debug` reaches `Listening on port`.
  - Board goes away: `docker pause board` during `myrio run` of a lab that sleeps 60 s. `myrio run` exits within 15 s. Unpause afterwards. The pause and unpause need the Docker socket, so `test/run.sh` handles this case on the host side. It's marked `host:` in the test name.
- [ ] **Step 2: Run `test/run.sh 20-run-debug`.** Expected: FAIL, because the folder layout differs.
- [ ] **Step 3: Implement the per-lab board folder and `current.lab` in `myrio`.** Keep the spike's askpass login, keepalive, `board_gdbserver` and stand-in detection.
- [ ] **Step 4: Run `test/run.sh 20-run-debug`.** Expected: PASS.
- [ ] **Step 5: Commit:** `D1a.2: run each lab in its own folder on the board`.

### Task 5: Copy files back from the board

**Files:**
- Modify: `image/bin/myrio`.
- Test: `test/integration/30-files.sh`.

**Interfaces:**
- Consumes: `current.lab` and the per-lab folder from Task 4.
- Produces:
  - Before starting the program, `myrio run` and `myrio debug` create `$MYRIO_DIR/<lab>/.run-start` (with `touch`) on the board.
  - When `myrio run` ends, and in `myrio stop`, regular files in `$MYRIO_DIR/<lab>/` (depth 1) that are newer than `.run-start` are copied into the lab folder on the computer, overwriting it. The program and names starting with `.` are skipped. The copy uses `tar` over `ssh`, and `myrio` prints `myrio: copied NAME from the board` for each file.
  - `myrio fetch NAME [PATH]` copies one file from the lab's board folder. Without `PATH`, it uses the lab in `current.lab`.

- [ ] **Step 1: Write the tests.**
  - `myrio run writes-file` leaves `writes-file/out.txt` on the computer, containing `hello from the board`, and prints `copied out.txt`.
  - A second run with an existing `writes-file/out.txt` containing `old` replaces it.
  - `myrio run hello-world` prints no `copied` line.
  - Debug `writes-file`, let it exit, then `myrio stop` copies `out.txt`.
  - `myrio fetch out.txt writes-file` copies the file.
  - `myrio fetch missing.txt writes-file` fails with `missing.txt isn't on the board`.
- [ ] **Step 2: Run `test/run.sh 30-files`.** Expected: FAIL.
- [ ] **Step 3: Implement the copy-back with BusyBox-compatible commands** (`find -maxdepth 1 -type f -newer`, `tar cf -`).
- [ ] **Step 4: Run `test/run.sh 30-files`.** Expected: PASS.
- [ ] **Step 5: Commit:** `D1a.2: copy files a program writes back to the lab folder`.

### Task 6: Container side of the USB link (protocol version 1)

**Files:**
- Modify: `image/bin/myrio`, `test/fake-myrio/link.py`, `test/fake-myrio/Dockerfile` (start `link.py` when `FAKE_LINK_STATE` is set).
- Test: `test/integration/40-link.sh`.

**Interfaces:**
- Consumes: the protocol section above.
- Produces:
  - `myrio` probes `MYRIO_LINK` before contacting the board, but only when `MYRIO_HOST` is `172.22.11.2` and `myrio0` doesn't exist. It acts on the reply as the protocol section says.
  - `myrio usb` brings the link up explicitly and prints the state.
- The stand-in's `link.py`:
  - listens on UDP 3922;
  - answers `hello` with `board=$FAKE_LINK_STATE`;
  - bridges other datagrams to a TAP `usb0` at `172.22.11.2/24` inside the stand-in.

- [ ] **Step 1: Write the tests.** Each starts the board with a link state. Runs use `MYRIO_HOST=172.22.11.2 MYRIO_LINK=board:3922`.
  - State `ready:FAKE`: `myrio run debug-demo` prints `USB link is up` and `done after 3 passes`.
  - State `none`: prints `plug in the myRIO's USB cable`.
  - State `driver`: fails with `needs setup on this computer`.
  - State `busy`: fails with `another VS Code window`.
  - No `link.py` running: the probe returns within 1 s, and the failure message mentions the cable.
- [ ] **Step 2: Run `test/run.sh 40-link`.** Expected: FAIL. The spike speaks `myrio-usb?`.
- [ ] **Step 3: Implement the probe and state handling in `myrio`, and `link.py`.**
- [ ] **Step 4: Run the full suite with `test/run.sh`.** Expected: all PASS.
- [ ] **Step 5: Commit:** `D1a.2: USB link protocol version 1, container side`.

### Task 7: CI: test and publish the image

**Files:**
- Create: `.github/workflows/image.yml`.

**Interfaces:**
- Produces:
  - On push to `D1a.2` and on pull requests: smoke test and integration tests on `ubuntu-latest`, with QEMU from `docker/setup-qemu-action` for the stand-in board.
  - Then on branch `D1a.2`: a multi-arch build pushed as `ghcr.io/rtc-book/d1a:edge`.
  - On tags `D1a.2.*`: image tags `2.<minor>` and `2`, taken from the git tag.
  - Uses `GITHUB_TOKEN` with `packages: write`.

- [ ] **Step 1: Write the workflow.** It runs `test/image-smoke.sh` and `test/run.sh`, then `docker/build-push-action` with `platforms: linux/amd64,linux/arm64` and build arg `D1A_VERSION`.
- [ ] **Step 2: Lint it with `actionlint`, run through Docker.** Run `docker run --rm -v "$PWD:/repo" -w /repo rhysd/actionlint:latest`. Expected: no errors.
- [ ] **Step 3: Commit:** `D1a.2: CI for the image`.
- [ ] **Step 4: Push branch `D1a.2` to `origin` (not `main`) and watch the run.** Use `gh run watch`. Expected: success, and `ghcr.io/rtc-book/d1a:edge` exists (`docker manifest inspect` shows both platforms).

### Task 8: Hardware check on the myRIO (when the board is connected)

This is manual. It needs the myRIO on USB with the spike's link running (`~/rtcbook/myrio-spike/tools/myrio-usb`), and a container from `d1a:test` with the spike's `runArgs`.

- [ ] **Step 1: Ten debug runs of `fpga-exit`.** Each is `myrio debug`, then GDB `continue`, under `timeout 45`. Expected: 10 of 10 print `exited normally`.
- [ ] **Step 2: Stop, then F5.**
  1. `myrio debug lab0`, attach GDB, break at `main`.
  2. Kill GDB, then run `myrio stop`.
  3. `myrio debug lab0` again.

  Expected: `Listening on port` and `MyRio_Open` returns 0.
- [ ] **Step 3: `writes-file` copy-back on the board.** Expected: `copied out.txt`.
- [ ] **Step 4: If step 1 fails, add the exit watcher.** `myrio debug` starts a board-side loop that ends gdbserver when the program's process is a zombie or gone. It gets its own test in `20-run-debug.sh` using a stand-in board program that leaves a zombie thread. Then repeat step 1.
- [ ] **Step 5: Record the results in the design's risk table,** and commit: `D1a.2: hardware check results`.
