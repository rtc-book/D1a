# The container's time zone: the computer's

Approved by Rico on 2026-12-18 ("1!", option 1 of two).

## Why

The development container's time zone is UTC, and nothing sets it, so every time made in it is
off by the computer's offset (8 hours in Seattle in winter): `__TIME__` and `__DATE__` in a build,
the stamp `rtcbook.sos2header()` writes in lab 8's controller header (`datetime.now()`), `date` in a
terminal, the times of commits, and `localtime()` in a program on the T1a twin. A program on the
myRIO uses the board's own clock and zone, which this doesn't touch.

## Approaches

1. **The extension passes the computer's zone (chosen).** The RTC Book D1a Link extension runs on
   the computer, so it knows the zone's IANA name. It writes the name to the workspace, and the
   container sets its zone from it. Right for anyone, anywhere; needs a new extension and image.
2. Set `TZ` to `America/Los_Angeles` in the workspace's devcontainer.json. One line, no new image,
   wrong outside the Pacific zone.

Not possible: `${localEnv:TZ}` in devcontainer.json (macOS and Windows don't set `TZ`); mounting
the computer's `/etc/localtime` (no such file on Windows, and a failed mount stops the container).

## Design

**Extension (2.15.0).** In a D1a dev container window, when it starts, it writes the computer's
zone (`Intl.DateTimeFormat().resolvedOptions().timeZone`) and a newline to the workspace's
`.myrio/timezone` (git ignores `.myrio/`), only if the file says something else. A name that isn't
an IANA name (letters, digits, `_`, `+`, `-`, `/`-separated, no `.` parts) isn't written.

**Image (D1a.2.15).** `/etc/localtime` and `/etc/timezone` are links into `/opt/d1a/timezone/`,
which anyone can write (the student's UID is remapped on Linux), so the zone changes with no sudo:

- `localtime` → `/usr/share/zoneinfo/<zone>`, `timezone` holds the name. They start at `Etc/UTC`.
- `/opt/d1a/libexec/d1a-timezone [WORKSPACE]` sets them from `WORKSPACE/.myrio/timezone`
  (default `$D1A_WORKSPACE`). A missing file, or a name with no zoneinfo file, means `Etc/UTC`. It
  changes the links only when they differ, never prints, and always exits 0.
- It runs when the container starts (`rtcbook update --start`), at each `myrio` command (so a
  build's `__TIME__` is right), and when an interactive shell starts (`/etc/bash.bashrc`).
- The course's Python does the same as it starts, before anything reads the time: a `.pth` file in
  its site-packages imports `d1a_timezone`. (Debian's own `sitecustomize` shadows one of ours.)

A process that read the zone before the file changed keeps the old one (glibc caches it); a new
one gets the new zone. So the first session after the extension is updated is right from the
first build, terminal or Python run on; the container start is right from the next session on.

## Not changing

The myRIO's clock and zone. `writeBootstrap` (Get the Workspace) doesn't write the file: the
extension writes it when the new window starts. The book needs nothing.
