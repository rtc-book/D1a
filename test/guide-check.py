"""Checks that the messages the setup guide quotes are the ones the tools print.

usage: python3 test/guide-check.py [GUIDE]   (default docs/setup.md)

- A code span that starts with "myrio: " quotes image/bin/myrio.
- A code span that starts with "D1a: " quotes a status bar text in
  extension/src/status.ts.
- Bold text that starts with "D1a: " names a command in extension/package.json.

A quote may leave out a variable part with "…"; each piece must appear in the
source. Prints each quote with ok or FAIL, and exits 1 if any failed.
"""
import json
import pathlib
import re
import sys

root = pathlib.Path(__file__).resolve().parent.parent
guide = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root / "docs/setup.md"
myrio = (root / "image/bin/myrio").read_text().replace('\\"', '"')
status = (root / "extension/src/status.ts").read_text()
titles = {"D1a: " + c["title"] for c in json.loads((root / "extension/package.json").read_text())["contributes"]["commands"]}

try:
    text = guide.read_text()
except FileNotFoundError:
    sys.exit(f"FAIL {guide} is missing")

failed = False


def report(ok, what):
    global failed
    print(("ok   " if ok else "FAIL ") + what)
    failed |= not ok


def pieces_in(quote, source):
    return all(p.strip() in source for p in quote.split("…") if p.strip())


quotes = 0
for span in re.findall(r"`([^`\n]+)`", text):
    if span.startswith("myrio: "):
        quotes += 1
        report(pieces_in(span[len("myrio: "):], myrio), f"`{span}` is in image/bin/myrio")
    elif span.startswith("D1a: "):
        quotes += 1
        report(pieces_in(span, status), f"`{span}` is in extension/src/status.ts")
for bold in re.findall(r"\*\*(D1a: [^*]+)\*\*", text):
    quotes += 1
    report(bold in titles, f"**{bold}** is a command")
report(quotes > 0, f"{quotes} quotes checked")
sys.exit(1 if failed else 0)
