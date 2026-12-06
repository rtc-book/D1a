# D1a.2 Student Workspace and Setup Guide Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the `D1a.2` branch of `T1D1-workspace`, which students open in VS Code, and write the setup guide that takes a student from nothing to F5 on each platform.

**Architecture:**
- The workspace branch drops D1a.1's Eclipse files.
- It holds NI's C Support sources in `C_Support/`, the T1 library in `T1/`, one-line lab Makefiles, a `devcontainer.json` that names the D1a image and the link's container options, and `.vscode` tasks, launch and IntelliSense settings from the spike.
- The D1a repository gets a check that builds every lab of a workspace in the image, and the setup guide `docs/setup.md`.

**Tech Stack:** VS Code Dev Containers, JSON with comments, GNU make, bash, GitHub Markdown.

**Spec:** `docs/superpowers/specs/2026-12-06-d1a-2-design.md` (sections "Student workspace", "Goals", "Anti-goals").

## Global Constraints

- **Image:** `devcontainer.json` names `ghcr.io/rtc-book/d1a:2`. Until `D1a.2.0` is tagged that tag doesn't exist, so the branch uses `:edge`, and the release checklist (Task 4) switches it.
- **Container options:** `runArgs` are `--cap-add=NET_ADMIN`, `--device=/dev/net/tun` and `--add-host=host.docker.internal:host-gateway`. `remoteUser` is `student`; `containerEnv.D1A_WORKSPACE` is `${containerWorkspaceFolder}`.
- **Extensions:** `ms-vscode.cpptools` and `rtc-book.d1a-link`, in `customizations.vscode.extensions` and `.vscode/extensions.json`.
- **Board settings** (`.vscode/settings.json`): `myrio.address` `172.22.11.2`, `myrio.sshPort` 22, `myrio.gdbPort` 2345.
- **Labs:** each is a folder with `main.c` and a one-line `Makefile` (`include /opt/d1a/make/lab.mk`).
- **Line endings:** `.gitattributes` uses LF except `*.cmd`. Binary types: `*.a`, `*.so`, `*.lvbitx`, `*.zip`.
- **Docs:** plain instructions, no editorializing, GitHub Markdown. OS-specific steps are labeled, and untested platforms are marked.
- **Anti-goal:** nothing in the workspace changes the board's configuration.

## Review Focus

1. **A student opens the workspace folder before the extension or Docker is installed:** the setup guide's order prevents it, and its troubleshooting section names the symptom. Covered in Task 3.
2. **A Windows checkout with `core.autocrlf=true`:** the Makefiles and sources keep LF. Covered in Task 1.
3. **IntelliSense finds `MyRio.h`, `T1.h` and the C library headers** (no red squiggles in `lab0/main.c`). Covered in Task 2.
4. **Every lab compiles in the image on a case-sensitive file system.** Covered in Task 1.
5. **F5 from a file in a lab folder debugs that lab, not the last one.** Covered in Task 2.

---

### Task 1: Workspace branch contents, checked by building every lab

**Files (in `~/rtcbook/T1D1-workspace`, new branch `D1a.2` from `main`):**
- Delete: `.metadata/`, `RemoteSystemsTempFiles/`, every `.project`, `.cproject`, `.settings/` and `Debug/`, and `sandbox-template.zip`.
- Move: `C Support for myRIO/source/*` to `C_Support/`. Keep `C Support for myRIO/documentation` as `C_Support/documentation`; drop the Eclipse template project.
- Create: a one-line `Makefile` in `hello-world/` and `lab0/` to `lab8/`; `debug-demo/` from the spike; `.gitattributes`; `.gitignore` (`build/`, `.myrio/`, `.DS_Store`).
- Modify: `lab0/main.c`, with the spike's `do … while` fix.

**In D1a:** create `test/workspace-check.sh WORKSPACE`. It copies the workspace into a `d1a:test` container's own file system (case-sensitive), runs `myrio build` on every folder with a `Makefile`, and prints `ok`/`FAIL` per lab. It also checks with `git ls-files --eol` that no tracked text file is stored with CRLF.

- [ ] **Step 1: Write `test/workspace-check.sh`.** Run it on the workspace's `main` branch. Expected: FAIL, because there are no Makefiles and `C_Support/` is missing.
- [ ] **Step 2: Make the branch contents.**
- [ ] **Step 3: Run `test/workspace-check.sh ~/rtcbook/T1D1-workspace`.** Expected: every lab `ok`, and no CRLF files.
- [ ] **Step 4: Commit in both repositories.** Workspace: `D1a.2: workspace for the D1a.2 container`. D1a: `D1a.2: check that a workspace's labs build`.

### Task 2: Dev container and VS Code configuration

**Files (workspace):**
- Create: `.devcontainer/devcontainer.json`.
- Create `.vscode/` from the spike, with `myrio` on the PATH instead of `tools/myrio`:
  - `tasks.json`, which adds "myRIO: copy a file from the board" (prompts for a name, runs `myrio fetch NAME ${fileDirname}`);
  - `launch.json`, `settings.json`, `c_cpp_properties.json`, `extensions.json`.

**In D1a:** extend `test/workspace-check.sh` to check:
- `devcontainer.json` parses as JSON with comments and has the Global Constraints' image prefix, run arguments, environment and extensions;
- every task's command is `myrio` with a known subcommand;
- `launch.json`'s `preLaunchTask` and `postDebugTask` name existing tasks;
- `c_cpp_properties.json`'s include paths exist in the workspace or the image.

- [ ] **Step 1: Add the configuration checks to `test/workspace-check.sh`.** Expected: FAIL on the workspace branch, because `.devcontainer` is missing.
- [ ] **Step 2: Write the configuration files.**
- [ ] **Step 3: Run `test/workspace-check.sh`.** Expected: PASS.
- [ ] **Step 4: Check by hand on macOS with the board** (when connected): open the workspace in its container, then:
  - F5 in `lab0/main.c` stops at `main`;
  - Cmd-Shift-B in `hello-world/main.c` runs hello-world;
  - `lab0/main.c` shows no IntelliSense errors.
- [ ] **Step 5: Commit both repositories.** Workspace: `D1a.2: dev container and VS Code settings`. D1a: `D1a.2: check workspace configuration`.

### Task 3: Setup guide

**Files:** create `docs/setup.md` in D1a, and link it from `README.md`.

The guide's sections:
1. What you need (a computer with macOS 13+, Windows 10 22H2+ or 11, or Linux with Docker; the myRIO and its USB cable).
2. Install Docker Desktop (per OS; Linux: Docker Engine), VS Code, and the Dev Containers and RTC Book D1a Link extensions.
3. Get the workspace (git clone, or the release zip).
4. Open it in the container (first time: the image download).
5. Connect the board (status bar states; Windows: click "needs driver"; Linux: click "needs permission").
6. Build, run, debug (Cmd/Ctrl-Shift-B, F5), and files from the board.
7. Wi-Fi and NI's driver (setting `myrio.address`).
8. Troubleshooting:
   - each status bar state;
   - each `myrio:` message;
   - "can't log in";
   - "Reopen in Container" missing;
   - the extension not installed.
9. Undoing the Windows driver.

- [ ] **Step 1: Write the guide, marking untested platforms, and the Windows steps until checked.**
- [ ] **Step 2: Check every `myrio:` message the guide quotes against `image/bin/myrio`, and every status bar text against `extension/src/status.ts`.** Use a small script that extracts the quoted strings and greps for them. Expected: all found.
- [ ] **Step 3: Commit:** `D1a.2: setup guide`.

### Task 4: Release checklist

**Files:** create `docs/release.md` in D1a. It lists the steps for `D1a.2.0`:
- switch the workspace's image to `:2`;
- set the extension version;
- tag `D1a.2.0` in D1a;
- check the image tags and the Marketplace listing;
- attach the workspace zip to the release;
- merge or switch the workspace's default branch.

- [ ] **Step 1: Write the checklist.**
- [ ] **Step 2: Commit:** `D1a.2: release checklist`.
