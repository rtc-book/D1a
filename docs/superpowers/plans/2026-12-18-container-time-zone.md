# The container's time zone Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Times made in the D1a container (builds' `__TIME__`, Python's `datetime.now()`, `date`, commits, the twin's `localtime()`) use the computer's time zone.

**Architecture:** The extension, on the computer, writes the zone's IANA name to the workspace's `.myrio/timezone`. In the image, `/etc/localtime` and `/etc/timezone` link into a folder anyone can write; `d1a-timezone` sets those links from the file at container start, at each `myrio` command and at each interactive shell, and the course's Python does the same as it starts.

**Tech Stack:** bash, Python 3.11 (`.pth` start-up hook), TypeScript (VS Code extension, `node --test`), Docker.

**Spec:** `docs/superpowers/specs/2026-12-18-container-time-zone-design.md`

## Global Constraints

- The file is `.myrio/timezone` in the workspace: the zone's name and a newline.
- A zone name: `^[A-Za-z0-9_+-]+(/[A-Za-z0-9_+-]+)*$`, and in the container `/usr/share/zoneinfo/<name>` is a regular file. Anything else, or no file, means `Etc/UTC`.
- `d1a-timezone` never prints and always exits 0; it changes the links only when they differ.
- No sudo: `/opt/d1a/timezone` is writable by any UID (Dev Containers remaps student's UID on Linux).
- Extension version 2.15.0 (the release check wants 2.15.x for tag D1a.2.15).
- No attribution lines in commits.

## Review Focus

1. A zone name from the file with `..` or a leading `/` (`../../etc/passwd`, `/etc/shadow`): must not become the link's target; the zone stays `Etc/UTC`.
2. A process already running when the zone changes: Python must call `time.tzset()` after it changes the links, or `datetime.now()` keeps UTC.
3. Another UID than 1000 (Linux hosts): the links must still be writable.
4. No `D1A_WORKSPACE` and no argument (a plain `docker run`): no error, the zone stays as it is.
5. The extension in a window whose file already holds the zone: no write (the file watcher and git see nothing).

---

### Task 1: The image sets its zone from `.myrio/timezone`

**Files:**
- Create: `image/libexec/d1a-timezone`, `image/python/d1a_timezone.py`, `image/python/d1a_timezone.pth`
- Modify: `image/Dockerfile` (links, folder, libexec, Python hook, bash.bashrc), `image/bin/myrio` (call it once the workspace is known), `image/bin/rtcbook` (call it on `update --start`)
- Test: `test/image-smoke.sh`, `test/integration/14-timezone.sh`

**Interfaces:**
- Produces: `/opt/d1a/libexec/d1a-timezone [WORKSPACE]`; `/opt/d1a/timezone/{localtime,timezone}`.

- [ ] **Step 1: Write the failing image checks** in `test/image-smoke.sh`:
  - `/etc/localtime` resolves to `/usr/share/zoneinfo/Etc/UTC` and `/etc/timezone` reads `Etc/UTC`.
  - With `/tmp/ws/.myrio/timezone` = `America/Los_Angeles`, `d1a-timezone /tmp/ws` makes `date +%Z` print `PST` or `PDT`, `/etc/timezone` read `America/Los_Angeles`, and prints nothing.
  - Then `__TIME__` from `arm-linux-gnueabi-gcc -E` has the hour of `date +%H`.
  - Python started after it: `datetime.now().astimezone().tzname()` is `PST`/`PDT`.
  - Python started before the file changes, in the same container, with `D1A_WORKSPACE=/tmp/ws2` and a new zone written: a new `python -c` reports the new zone (the hook's `tzset`).
  - Each of `../../etc/passwd`, `/etc/shadow`, `Not/AZone`, an empty file, no file: back to `Etc/UTC`, exit 0.
  - An interactive `bash -ic 'date +%Z'` with `D1A_WORKSPACE=/tmp/ws` prints `PST`/`PDT`.
  - With no argument and no `D1A_WORKSPACE`: exit 0, zone unchanged.
  - As UID 1001 (second `docker run`): `d1a-timezone` changes the zone.
- [ ] **Step 2: Run** `IMG=d1a:bench` build then `test/image-smoke.sh d1a:bench`. Expected: the new checks FAIL, the old ones ok.
- [ ] **Step 3: Implement** the script, the Python hook (same rules; `time.tzset()` after a change), the Dockerfile lines, and the calls in `myrio` and `rtcbook`.
- [ ] **Step 4: Write** `test/integration/14-timezone.sh`: with `.myrio/timezone` = `Europe/Berlin` in `/workspaces/w`, `myrio build` of a lab whose `main.c` holds `const char *t = __TIME__;` leaves `/etc/timezone` = `Europe/Berlin` and the string in the binary has `TZ=Europe/Berlin date +%H`'s hour; `rtcbook update --start` with `America/New_York` sets that.
- [ ] **Step 5: Rebuild, run** image-smoke and `trun-bench.sh 14-timezone 10-build 60-rtcbook`. Expected: all ok.
- [ ] **Step 6: Commit** "Image: the container's time zone follows the workspace's .myrio/timezone".

### Task 2: The extension writes the computer's zone

**Files:**
- Create: `extension/src/timezone.ts`, `extension/test/timezone.test.ts`
- Modify: `extension/src/extension.ts` (write on start in a D1a workspace), `extension/package.json` (2.15.0), `extension/CHANGELOG.md`

**Interfaces:**
- Produces: `TIMEZONE_FILE = '.myrio/timezone'`; `isZoneName(name: string): boolean`; `timezoneToWrite(zone: string | undefined, current: string | undefined): string | undefined` — the text to write (`zone + '\n'`), or undefined when the zone isn't a name or the file already says it (white space aside).

- [ ] **Step 1: Write the failing tests**: `isZoneName` accepts `America/Los_Angeles`, `UTC`, `Etc/GMT+8`, `America/Argentina/Buenos_Aires`, `America/Port-au-Prince`; rejects `''`, `../etc`, `/etc/x`, `a//b`, `America/..`, `Etc/Unknown ` with a space, `a\nb`. `timezoneToWrite('America/Los_Angeles', undefined)` is `'America/Los_Angeles\n'`; with current `'America/Los_Angeles\n'` or `' America/Los_Angeles '` it is undefined; with current `'UTC\n'` it is the new text; with zone `undefined` or `'Etc/Un known'` it is undefined.
- [ ] **Step 2: Run** `npm test` in `extension/`. Expected: FAIL, no module `timezone`.
- [ ] **Step 3: Implement** `timezone.ts`, then in `extension.ts` after `d1aWorkspace()` finds the folder: read the file (absent is `undefined`), `timezoneToWrite(Intl.DateTimeFormat().resolvedOptions().timeZone, current)`, and if defined create `.myrio` and write it; log the zone; a failure is logged, not shown.
- [ ] **Step 4: Run** `npm test` and `npm run build`. Expected: all pass; the bundle builds.
- [ ] **Step 5: Version and changelog**: 2.15.0, "The development container uses the computer's time zone …".
- [ ] **Step 6: Commit** "Extension 2.15.0: pass the computer's time zone to the container".

### Task 3: Docs and the whole suite

- [ ] Add the time zone to `docs/setup.md` where the image's behavior is described (or `README.md`), one short paragraph.
- [ ] Run the whole suite (`round5-suite.sh`'s steps: node tests, twin, build, image-smoke, integration). Expected: no failures.
- [ ] Commit "Docs: the container's time zone".
