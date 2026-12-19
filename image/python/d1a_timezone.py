"""Set the container's time zone to the computer's as the course's Python starts.

d1a_timezone.pth imports this module. It does what /opt/d1a/libexec/d1a-timezone does
for myrio, rtcbook and the shell: it links /etc/localtime (through /opt/d1a/timezone) to
the zone named in the workspace's .myrio/timezone ($D1A_WORKSPACE), which the RTC Book
D1a Link extension writes on the computer. A missing file, or a name that isn't a zone,
means Etc/UTC; with no workspace, nothing changes.

Python has read the zone by the time a .pth file runs, so this then calls time.tzset(),
and datetime.now() and rtcbook.sos2header()'s time stamp use the zone. It does whether or
not it changed the link: another program (such as rtcbook update --start) may have changed
it since this Python started. It never raises and never prints.
"""

import os
import re
import time

DIR = "/opt/d1a/timezone"
ZONEINFO = "/usr/share/zoneinfo"
_NAME = re.compile(r"[A-Za-z0-9_+-]+(/[A-Za-z0-9_+-]+)*")
_SPACE = {ord(c): None for c in " \t\n\v\f\r"}


def zone_of(workspace: str) -> str:
    """The zone the workspace names, or Etc/UTC."""
    try:
        with open(os.path.join(workspace, ".myrio", "timezone"), encoding="utf-8", errors="replace") as f:
            # As d1a-timezone reads it (tr -d '[:space:]'): white space doesn't count.
            name = f.read().translate(_SPACE)
    except OSError:
        return "Etc/UTC"
    if not _NAME.fullmatch(name):
        return "Etc/UTC"
    try:
        with open(os.path.join(ZONEINFO, name), "rb") as f:
            return name if f.read(4) == b"TZif" else "Etc/UTC"
    except OSError:
        return "Etc/UTC"


def _replace(path: str, make) -> None:
    tmp = f"{path}.{os.getpid()}"
    try:
        make(tmp)
        os.replace(tmp, path)
    except OSError:
        try:
            os.remove(tmp)
        except OSError:
            pass


def sync(workspace: "str | None" = None) -> bool:
    """Set the links from the workspace's file. True if /etc/localtime changed."""
    workspace = workspace or os.environ.get("D1A_WORKSPACE")
    if not workspace:
        return False
    zone = zone_of(workspace)
    target = os.path.join(ZONEINFO, zone)
    link = os.path.join(DIR, "localtime")
    try:
        current = os.readlink(link)
    except OSError:
        current = None
    changed = current != target
    if changed:
        _replace(link, lambda tmp: os.symlink(target, tmp))
    name = os.path.join(DIR, "timezone")
    try:
        with open(name, encoding="utf-8") as f:
            same = f.read().strip() == zone
    except OSError:
        same = False
    if not same:
        def write(tmp: str) -> None:
            with open(tmp, "w", encoding="utf-8") as f:
                f.write(zone + "\n")
        _replace(name, write)
    return changed


try:
    sync()
    time.tzset()
except Exception:
    pass
