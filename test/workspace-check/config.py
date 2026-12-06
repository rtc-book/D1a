"""Checks a workspace's dev container and VS Code files (JSON with comments).

usage: python3 config.py WORKSPACE

Prints "ok ..." or "FAIL ..." per check, and "image-path PATH" for each path
that must exist in the image (workspace-check.sh checks those in a container).
Exits 1 if a check failed.
"""
import json
import os
import re
import sys

ws = sys.argv[1]
failed = False

# The myrio subcommands, from image/bin/myrio's usage.
SUBCOMMANDS = {"build", "run", "debug", "stop", "fetch", "setup", "ssh", "usb"}
RUN_ARGS = ["--cap-add=NET_ADMIN", "--device=/dev/net/tun", "--add-host=host.docker.internal:host-gateway"]
EXTENSIONS = ["ms-vscode.cpptools", "rtc-book.d1a-link"]


def check(ok, what):
    global failed
    print(("ok   " if ok else "FAIL ") + what)
    if not ok:
        failed = True


def jsonc(path):
    """Reads JSON with // and /* */ comments and trailing commas, as VS Code does."""
    text = open(os.path.join(ws, path), encoding="utf-8").read()
    out, i, n = [], 0, len(text)
    while i < n:
        c = text[i]
        if c == '"':
            j = i + 1
            while text[j] != '"':
                j += 2 if text[j] == "\\" else 1
            out.append(text[i:j + 1])
            i = j + 1
        elif text.startswith("//", i):
            i = text.find("\n", i) if "\n" in text[i:] else n
        elif text.startswith("/*", i):
            i = text.index("*/", i) + 2
        else:
            out.append(c)
            i += 1
    return json.loads(re.sub(r",(\s*[}\]])", r"\1", "".join(out)))


def load(path):
    try:
        return jsonc(path)
    except FileNotFoundError:
        check(False, f"{path} is missing")
    except (ValueError, IndexError) as e:
        check(False, f"{path} doesn't parse: {e}")
    return None


dc = load(".devcontainer/devcontainer.json")
if dc is not None:
    check(str(dc.get("image", "")).startswith("ghcr.io/rtc-book/d1a:"), "devcontainer.json uses ghcr.io/rtc-book/d1a")
    check(all(a in dc.get("runArgs", []) for a in RUN_ARGS), "devcontainer.json has the link's run arguments")
    check(dc.get("remoteUser") == "student", "devcontainer.json's user is student")
    check(dc.get("containerEnv", {}).get("D1A_WORKSPACE") == "${containerWorkspaceFolder}", "devcontainer.json sets D1A_WORKSPACE")
    exts = dc.get("customizations", {}).get("vscode", {}).get("extensions", [])
    check(all(e in exts for e in EXTENSIONS), "devcontainer.json installs the C/C++ and D1a Link extensions")

rec = load(".vscode/extensions.json")
if rec is not None:
    check(all(e in rec.get("recommendations", []) for e in EXTENSIONS), "extensions.json recommends the C/C++ and D1a Link extensions")

settings = load(".vscode/settings.json")
if settings is not None:
    check(settings.get("myrio.address") == "172.22.11.2", "settings.json: myrio.address is 172.22.11.2")
    check(settings.get("myrio.sshPort") == 22 and settings.get("myrio.gdbPort") == 2345, "settings.json: SSH port 22, GDB port 2345")

tasks = load(".vscode/tasks.json")
labels = set()
if tasks is not None:
    for t in tasks.get("tasks", []):
        label, args = t.get("label", "?"), t.get("args", [])
        labels.add(label)
        check(t.get("command") == "myrio" and args[:1] and args[0] in SUBCOMMANDS, f"task {label!r} runs a myrio subcommand")
        if args[:1] and args[0] in ("build", "run", "debug"):
            check("${fileDirname}" in args, f"task {label!r} uses the open file's lab")
    check(len(labels) == len(tasks.get("tasks", [])), "task labels are unique")

launch = load(".vscode/launch.json")
if launch is not None:
    for c in launch.get("configurations", []):
        name = c.get("name", "?")
        for key in ("preLaunchTask", "postDebugTask"):
            if key in c:
                check(c[key] in labels, f"launch {name!r}: {key} {c[key]!r} is a task")
        check(c.get("program") == "${workspaceFolder}/build/current", f"launch {name!r} debugs build/current")
        setup = [x.get("text") for x in c.get("setupCommands", [])]
        check("handle SIGSTOP nostop noprint nopass" in setup, f"launch {name!r} ignores gdbserver's stray SIGSTOP")
        # myrio debug serves gdbserver here: a forward to the board, or a sandbox's own.
        check(c.get("miDebuggerServerAddress") == "127.0.0.1:${config:myrio.gdbPort}",
              f"launch {name!r} connects to 127.0.0.1:${{config:myrio.gdbPort}} in the container")
        if "miDebuggerPath" in c:
            print("image-path " + c["miDebuggerPath"])

cpp = load(".vscode/c_cpp_properties.json")
if cpp is not None:
    for c in cpp.get("configurations", []):
        for p in c.get("includePath", []):
            if p.startswith("${workspaceFolder}/"):
                rel = p[len("${workspaceFolder}/"):]
                check(os.path.isdir(os.path.join(ws, rel)), f"include path {rel} exists in the workspace")
            else:
                print("image-path " + p)
        if "compilerPath" in c:
            print("image-path " + c["compilerPath"])

sys.exit(1 if failed else 0)
