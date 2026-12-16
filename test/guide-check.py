"""Checks that the messages the setup guide quotes are the ones the tools print.

usage: python3 test/guide-check.py [--tools DIR] [--extension PATH] GUIDE

  GUIDE             the guide to check: A.3 of the book,
                    chapters/target-system-hardware-setup/d1a-setup.md in
                    rtc-book/real-time-computing-parody
  --tools DIR       the folder with myrio and rtcbook (default image/bin)
  --extension PATH  the extension's package.json (default
                    extension/package.json). The status bar texts are read
                    from src/status.ts in the same folder as PATH.

The defaults are in this repository. The book's CI fetches these files from
GitHub into one folder tree and names them with --tools and --extension.

- A code span that starts with "myrio: " quotes DIR/myrio, and one that
  starts with "rtcbook: " quotes DIR/rtcbook.
- A code span that starts with "D1a: " quotes a status bar text in status.ts.
- Bold text that starts with a command category in package.json, "D1a: " or
  "RTC Book: ", names a command: the category, ": " and the command's title,
  such as "RTC Book: Get the Workspace". The workspace's task names start the
  same way, with lower case after the colon, such as "RTC Book: update the
  workspace". The workspace's tasks.json isn't in this repository, so those
  aren't checked, unless one matches a command's name in all but capitals.

- The guide's line with "pnputil /delete-driver", the command that removes the
  myRIO's driver on Windows, is test/windows/remove-driver.ps1 in the same
  folder as PATH, which the extension's Windows test runs.

A quote may leave out a variable part with "…", or show an example of it: a
program's name such as lab0 or hello-world. Each piece between them must
appear in the source. Prints each quote with ok or FAIL, and exits 1 if any failed.
"""
import argparse
import json
import pathlib
import re
import sys

root = pathlib.Path(__file__).resolve().parent.parent
parser = argparse.ArgumentParser(
    description="Checks that the messages the setup guide quotes are the ones the tools print.")
parser.add_argument("guide", type=pathlib.Path, metavar="GUIDE",
                    help="the guide to check: A.3 in a clone of the book")
parser.add_argument("--tools", type=pathlib.Path, default=root / "image/bin", metavar="DIR",
                    help="the folder with myrio and rtcbook (default image/bin)")
parser.add_argument("--extension", type=pathlib.Path, default=root / "extension/package.json", metavar="PATH",
                    help="the extension's package.json (default extension/package.json); "
                         "the status bar texts are read from src/status.ts in its folder")
args = parser.parse_args()


def shown(path):
    """A path as the report shows it: relative to this repository for the defaults."""
    try:
        return str(path.relative_to(root))
    except ValueError:
        return str(path)


def read(path):
    try:
        return path.read_text()
    except FileNotFoundError:
        sys.exit(f"FAIL {shown(path)} is missing")


text = read(args.guide)
myrio_path = args.tools / "myrio"
rtcbook_path = args.tools / "rtcbook"
status_path = args.extension.parent / "src/status.ts"
myrio = read(myrio_path).replace('\\"', '"')
rtcbook = read(rtcbook_path).replace('\\"', '"')
status = read(status_path)
commands = json.loads(read(args.extension))["contributes"]["commands"]
titles = {f'{c["category"]}: {c["title"]}' for c in commands}
categories = sorted({c["category"] for c in commands}, key=len, reverse=True)
# Examples the guide gives of a variable part of a message: program names, and
# the board's labs folder (myrio's $dir).
EXAMPLES = re.compile(r"/home/admin/labs|\b(?:lab\d|hello-world|debug-demo|sandbox)\b")

failed = False


def report(ok, what):
    global failed
    print(("ok   " if ok else "FAIL ") + what)
    failed |= not ok


def pieces_in(quote, source):
    return all(p.strip() in source for p in EXAMPLES.sub("…", quote).split("…") if p.strip())


quotes = 0
for span in re.findall(r"`([^`\n]+)`", text):
    if span.startswith("myrio: "):
        quotes += 1
        report(pieces_in(span[len("myrio: "):], myrio), f"`{span}` is in {shown(myrio_path)}")
    elif span.startswith("rtcbook: "):
        quotes += 1
        report(pieces_in(span[len("rtcbook: "):], rtcbook), f"`{span}` is in {shown(rtcbook_path)}")
    elif span.startswith("D1a: "):
        quotes += 1
        report(pieces_in(span, status), f"`{span}` is in {shown(status_path)}")
folded = {t.casefold() for t in titles}
prefix = "|".join(re.escape(c) for c in categories)
for bold in re.findall(rf"\*\*((?:{prefix}): [^*]+)\*\*", text):
    name = bold.split(": ", 1)[1]
    if bold not in titles and bold.casefold() not in folded and name[:1].islower():
        continue  # a task's name
    quotes += 1
    report(bold in titles, f"**{bold}** is a command in {shown(args.extension)}")
remove_path = args.extension.parent / "test/windows/remove-driver.ps1"
remove = read(remove_path).strip()
lines = [line.strip() for line in text.splitlines() if "pnputil /delete-driver" in line]
report(lines == [remove], f"the guide's driver removal command is {shown(remove_path)}")
report(quotes > 0, f"{quotes} quotes checked")
sys.exit(1 if failed else 0)
