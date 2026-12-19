#!/usr/bin/env bash
# Checks the contents of a D1a image.
# usage: test/image-smoke.sh IMAGE
set -uo pipefail
image=${1:?usage: test/image-smoke.sh IMAGE}

docker run --rm -i "$image" bash -s <<'CHECKS'
failed=0
check() {  # check NAME COMMAND...
  local name=$1; shift
  if "$@" >/dev/null 2>&1; then echo "ok   $name"; else echo "FAIL $name"; failed=1; fi
}
# untracked DIR LIST: in a new repository in DIR, with a student's lab0 and
# two of the course's folders, git status lists LIST as untracked.
untracked() (
  sudo mkdir -p "$1" && sudo chown student "$1" && cd "$1" && git init -q &&
    mkdir -p course-originals/x lab0 C_Support && touch course-originals/x/main.c lab0/main.c C_Support/a.c &&
    [ "$(git status --porcelain | tr '\n' ' ')" = "$2" ]
)
# ignored PATH...: in a new repository in the workspace /workspaces/e, git ignores each PATH.
ignored() (
  sudo mkdir -p /workspaces/e && sudo chown student /workspaces/e && cd /workspaces/e && { [ -d .git ] || git init -q; } &&
    for p in "$@"; do mkdir -p "$(dirname "$p")" && touch "$p" && git check-ignore -q "$p" || exit 1; done
)
check "compiler is GCC 12"          bash -c 'arm-linux-gnueabi-gcc --version | grep -q " 12\."'
check "debugger is GDB 13"          bash -c 'gdb-multiarch --version | grep -q " 13\."'
check "gdbserver is ARM"            bash -c 'readelf -h /opt/d1a/gdbserver/gdbserver | grep -q "Machine:.*ARM"'
check "gdbserver is static"         bash -c 'readelf -l /opt/d1a/gdbserver/gdbserver > /tmp/l && ! grep -q INTERP /tmp/l'
check "sysroot has glibc 2.23"      test -f /opt/nilrt-sysroot/lib/libc-2.23.so
check "myrio is on PATH"            bash -c '[ "$(command -v myrio)" = /opt/d1a/bin/myrio ]'
check "rtcbook is on PATH"          bash -c '[ "$(command -v rtcbook)" = /opt/d1a/bin/rtcbook ]'
check "build rules are installed"   test -f /opt/d1a/make/lab.mk
check "user is UID 1000"            bash -c '[ "$(id -u)" = 1000 ]'
check "sudo needs no password"      sudo -n true
check "socat is installed"          socat -V
check "ip is installed"             ip -V
check "cross compiler builds for the board" bash -c 'echo "int main(void){return 0;}" > /tmp/b.c && arm-linux-gnueabi-gcc --sysroot=/opt/nilrt-sysroot -o /tmp/b /tmp/b.c && readelf -h /tmp/b | grep -q "Machine:.*ARM"'
check "sandbox rules are installed" test -f /opt/d1a/make/sandbox.mk
check "native compiler builds a program that runs" bash -c 'echo "int main(void){return 7;}" > /tmp/n.c && gcc -o /tmp/n /tmp/n.c; /tmp/n; [ $? = 7 ]'
check "gdbserver for sandboxes is installed" gdbserver --version
check "gh is installed"             gh --version
check "the twin's panel is installed" bash -c 'cd /opt/d1a/twin/panel && [ -s index.html ] && [ -s panel.js ] && [ -s panel.css ]'
check "and its server starts"       bash -c '/opt/d1a/twin/twin-server & sleep 2; curl -sf http://127.0.0.1:4770/state | grep -q "\"running\":false"; s=$?; kill $!; exit $s'
# A sleep of 1.5 ms on the twin ends on time by the board's clock, whatever this computer does.
cat > /tmp/s.c <<'C'
#include <time.h>
int main(void) {
  struct timespec a, b, d = {0, 1500000};
  clock_gettime(CLOCK_MONOTONIC, &a); nanosleep(&d, 0); clock_gettime(CLOCK_MONOTONIC, &b);
  long ns = (b.tv_sec - a.tv_sec) * 1000000000L + b.tv_nsec - a.tv_nsec;
  return ns >= 1500000 && ns < 1510000 ? 9 : 1;
}
C
check "a program for the board runs on the twin, in the board's time" bash -c 'arm-linux-gnueabi-gcc --sysroot=/opt/nilrt-sysroot -o /tmp/s /tmp/s.c && { timeout 60 /opt/d1a/twin/qemu-arm -cpu cortex-a9 -L /opt/nilrt-sysroot -plugin /opt/d1a/twin/clock.so /tmp/s; [ $? = 9 ]; }'
check "the student's config folder is theirs" bash -c '[ "$(stat -c %U /home/student/.config/gh)" = student ]'
check "a workspace repository ignores the course's folders" untracked /workspaces/t '?? lab0/ '
check "a repository elsewhere doesn't" untracked /tmp/t '?? C_Support/ ?? course-originals/ ?? lab0/ '
check "a workspace repository ignores .rtcbook/" ignored .rtcbook/course.git/HEAD
check "a workspace repository ignores .myrio/" ignored .myrio/id_ed25519
check "a workspace repository ignores build/" ignored lab0/build/main.o
check "a workspace repository ignores __pycache__/" ignored lab0/__pycache__/m.cpython-311.pyc
check "a workspace repository ignores .DS_Store" ignored lab0/.DS_Store
check "a workspace repository ignores Thumbs.db and desktop.ini" ignored Thumbs.db desktop.ini lab0/Thumbs.db lab0/desktop.ini
check "the course's repository inside a workspace doesn't get the exclusions" bash -c 'sudo mkdir -p /workspaces/c && sudo chown student /workspaces/c && git init -q --bare /workspaces/c/.rtcbook/course.git && [ -z "$(git --git-dir=/workspaces/c/.rtcbook/course.git config core.excludesFile)" ]'
check "and sees the workspace's files" bash -c 'cd /workspaces/c && mkdir -p C_Support .myrio && touch C_Support/a.c .myrio/id_ed25519 && [ "$(git --git-dir=.rtcbook/course.git --work-tree=. status --porcelain | tr "\n" " ")" = "?? .myrio/ ?? .rtcbook/ ?? C_Support/ " ]'
check "a repository nested in a workspace doesn't" bash -c 'sudo mkdir -p /workspaces/n/my-robot && sudo chown -R student /workspaces/n && cd /workspaces/n/my-robot && git init -q && touch README.md && [ "$(git status --porcelain)" = "?? README.md" ]'
check "git init gives no hint about the branch name" bash -c 'out=$(git init /tmp/scratch 2>&1) && ! grep -q "^hint:" <<<"$out"'
check "and its branch is main"      bash -c '[ "$(git -C /tmp/scratch symbolic-ref --short HEAD)" = main ]'
# The time zone: the computer's, which the extension writes to the workspace's
# .myrio/timezone, and d1a-timezone (or the course's Python) sets.
zone() { mkdir -p "$1/.myrio" && printf '%s\n' "$2" > "$1/.myrio/timezone"; }
utc() { [ "$(readlink -f /etc/localtime)" = /usr/share/zoneinfo/Etc/UTC ] && [ "$(cat /etc/timezone)" = Etc/UTC ]; }
# bad NAME: from Los Angeles, a file that says NAME sets UTC, and d1a-timezone succeeds.
bad() { /opt/d1a/libexec/d1a-timezone /tmp/ws && zone /tmp/tzbad "$1" && /opt/d1a/libexec/d1a-timezone /tmp/tzbad && utc; }
zone /tmp/ws America/Los_Angeles
zone /tmp/ws2 America/New_York
check "the zone starts at UTC"      utc
check "d1a-timezone sets the workspace's zone, quietly" bash -c 'out=$(/opt/d1a/libexec/d1a-timezone /tmp/ws 2>&1) && [ -z "$out" ] && [[ $(date +%Z) = P[SD]T ]] && [ "$(cat /etc/timezone)" = America/Los_Angeles ]'
check "a build's __TIME__ is in that zone" bash -c 'la() { TZ=America/Los_Angeles date +%H; }; h1=$(la); t=$(printf "__TIME__\n" | arm-linux-gnueabi-gcc -E -P -x c - | tail -1); h2=$(la); [ "${t:1:2}" = "$h1" ] || [ "${t:1:2}" = "$h2" ]'
check "and Python's time"           python -c 'import datetime, sys; sys.exit(datetime.datetime.now().astimezone().tzname() not in ("PST", "PDT"))'
check "Python sets the workspace's zone as it starts" env D1A_WORKSPACE=/tmp/ws2 python -c 'import datetime, sys; sys.exit(datetime.datetime.now().astimezone().tzname() not in ("EST", "EDT"))'
# d1a-timezone and Python read a file the same way, white space aside, as myrio reads .myrio/target.
agree() { printf "$2" > /tmp/ws3/.myrio/timezone && /opt/d1a/libexec/d1a-timezone /tmp/ws3 && [ "$(cat /etc/timezone)" = "$1" ] && /opt/d1a/libexec/d1a-timezone /tmp/ws && D1A_WORKSPACE=/tmp/ws3 python -c 'pass' && [ "$(cat /etc/timezone)" = "$1" ]; }
mkdir -p /tmp/ws3/.myrio
check "d1a-timezone and Python agree on spaces and a carriage return" agree America/New_York ' America/New_York \r\n'
check "and on a blank line first" agree Europe/Berlin '\nEurope/Berlin\n'
check "Python takes a zone that another program set as it started" env -u D1A_WORKSPACE python -c '
import importlib, os, subprocess, sys, time
import d1a_timezone
subprocess.run(["/opt/d1a/libexec/d1a-timezone", "/tmp/nf"]); time.tzset()
assert time.localtime().tm_zone == "UTC"
subprocess.run(["/opt/d1a/libexec/d1a-timezone", "/tmp/ws"])   # Los Angeles, before the hook looks
os.environ["D1A_WORKSPACE"] = "/tmp/ws"; importlib.reload(d1a_timezone)
sys.exit(time.localtime().tm_zone not in ("PST", "PDT"))'
check "an interactive shell sets it" bash -c 'D1A_WORKSPACE=/tmp/ws bash -ic "date +%Z" 2>/dev/null | grep -qx "P[SD]T"'
check "a name that climbs out of zoneinfo means UTC" bad ../../etc/passwd
check "so does a path"              bad /etc/shadow
check "so does an unknown zone"     bad Not/AZone
check "so does an empty file"       bad ''
check "so does no file"             bash -c '/opt/d1a/libexec/d1a-timezone /tmp/ws && mkdir -p /tmp/nf && /opt/d1a/libexec/d1a-timezone /tmp/nf && [ "$(cat /etc/timezone)" = Etc/UTC ]'
check "with no workspace, the zone stays" bash -c '/opt/d1a/libexec/d1a-timezone /tmp/ws && env -u D1A_WORKSPACE /opt/d1a/libexec/d1a-timezone && [ "$(cat /etc/timezone)" = America/Los_Angeles ]'
# On Windows the workspace's files belong to another user in the container
# (root). Git refuses such a repository unless safe.directory allows it.
# /workspaces/o: a workspace repository that root made.
sudo mkdir -p /workspaces/o && sudo git init -q /workspaces/o && sudo touch /workspaces/o/main.c
check "the system's git config allows any repository's owner" bash -c '[ "$(git config --system --get-all safe.directory)" = "*" ]'
check "git status works in a workspace repository whose files belong to root" git -C /workspaces/o status
check "and the workspace's git settings apply there" bash -c '[ "$(git -C /workspaces/o config core.excludesFile)" = /opt/d1a/git/workspace-excludes ]'
# A ~/.gitconfig that Dev Containers copies in from the computer may name
# another core.excludesFile, as SourceTree's does. /workspaces/h: a new
# repository with the course's files and folders and a student's lab0, and the
# course's repository.
printf '[core]\n\texcludesFile = /tmp/home-excludes\n' > ~/.gitconfig && touch /tmp/home-excludes
sudo mkdir -p /workspaces/h && sudo chown student /workspaces/h && (cd /workspaces/h && git init -q &&
  mkdir -p .devcontainer .vscode C_Support T1 course-originals/lab0 .rtcbook .myrio lab0/build &&
  touch .devcontainer/devcontainer.json .vscode/settings.json C_Support/a.c T1/T1.h course-originals/lab0/main.c \
    README.md .gitattributes .gitignore .rtcbook/source .myrio/id_ed25519 lab0/main.c lab0/build/main.o lab0/.DS_Store &&
  git init -q --bare .rtcbook/course.git)
check "with a ~/.gitconfig naming another core.excludesFile, a workspace repository's is still the image's" bash -c '[ "$(git -C /workspaces/h config core.excludesFile)" = /opt/d1a/git/workspace-excludes ]'
check "and git add -A takes in none of the course's files" bash -c '[ "$(git -C /workspaces/h add -A --dry-run)" = "add '\''lab0/main.c'\''" ]'
check "a repository nested in that workspace keeps the ~/.gitconfig's" bash -c 'git init -q /workspaces/h/my-robot && [ "$(git -C /workspaces/h/my-robot config core.excludesFile)" = /tmp/home-excludes ]'
check "and so does the course's repository" bash -c '[ "$(git --git-dir=/workspaces/h/.rtcbook/course.git config core.excludesFile)" = /tmp/home-excludes ]'
rm -f ~/.gitconfig
# A ~/.gitconfig that Dev Containers copies in from the computer may rewrite
# https://github.com/ to SSH, which has no key here, for fetches and for
# pushes. /workspaces/g: a workspace repository with the https origin that gh
# repo create adds; /tmp/g: a repository elsewhere, with the same origin.
printf '[url "git@github.com:"]\n\tinsteadOf = https://github.com/\n\tpushInsteadOf = https://github.com/\n' > ~/.gitconfig
sudo mkdir -p /workspaces/g && sudo chown student /workspaces/g && git init -q /workspaces/g && git -C /workspaces/g remote add origin https://github.com/u/r.git
git init -q /tmp/g && git -C /tmp/g remote add origin https://github.com/u/r.git
check "with a ~/.gitconfig that rewrites https://github.com/ to SSH, a workspace repository fetches from the https address" bash -c '[ "$(git -C /workspaces/g remote get-url origin)" = https://github.com/u/r.git ]'
check "and pushes to it" bash -c '[ "$(git -C /workspaces/g remote get-url --push origin)" = https://github.com/u/r.git ]'
check "a repository elsewhere keeps the ~/.gitconfig's rewrite" bash -c '[ "$(git -C /tmp/g remote get-url origin)" = git@github.com:u/r.git ] && [ "$(git -C /tmp/g remote get-url --push origin)" = git@github.com:u/r.git ]'
rm -f ~/.gitconfig
# A ~/.gitconfig that Dev Containers copies in from the computer may name the
# computer's gh as GitHub's credential helper, at a path that isn't here, and
# Dev Containers adds its own helper after it, which borrows the computer's
# login. /workspaces/k: a workspace repository; /tmp/k: a repository elsewhere.
# helpers REPO WANT: in REPO, git credential fill for github.com runs the
# helpers WANT, separated by ";". gh with no login answers nothing, and git
# prompts for nothing, so it fails, after the helpers.
helpers() {
  [ "$(printf 'protocol=https\nhost=github.com\n\n' | GIT_TRACE=1 GIT_TERMINAL_PROMPT=0 timeout 20 git -C "$1" credential fill 2>&1 |
    sed -n "s/.*trace: run_command: '\(.*\)'\$/\1/p" | paste -sd';' -)" = "$2" ]
}
printf '[credential "https://github.com"]\n\thelper =\n\thelper = !/opt/homebrew/bin/gh auth git-credential\n[credential]\n\thelper = !echo forwarded\n' > ~/.gitconfig
sudo mkdir -p /workspaces/k && sudo chown student /workspaces/k && git init -q /workspaces/k && git init -q /tmp/k
check "with a ~/.gitconfig naming the computer's gh and another credential helper, a workspace repository uses only the container's gh for GitHub" helpers /workspaces/k '/usr/bin/gh auth git-credential get'
check "and its last GitHub helper is the container's gh" bash -c '[ "$(git -C /workspaces/k config --get-all credential.https://github.com.helper | tail -1)" = "!/usr/bin/gh auth git-credential" ]'
check "a repository elsewhere keeps the ~/.gitconfig's helpers" helpers /tmp/k '/opt/homebrew/bin/gh auth git-credential get;echo forwarded get'
rm -f ~/.gitconfig
# rtcbook's reminder to rebuild compares the release the workspace's
# devcontainer.json names with the image's own, D1A_VERSION in its environment:
# 2.N in a release's image, which gets the reminder, and edge, test or dev
# otherwise, which don't. /tmp/rb: a workspace naming the release 0.1, whose
# course can't be reached.
reminder() {
  mkdir -p /tmp/rb/.devcontainer /tmp/rb/.rtcbook &&
    printf '{\n  "image": "ghcr.io/rtc-book/d1a:0.1",\n}\n' > /tmp/rb/.devcontainer/devcontainer.json &&
    printf 'repository=/tmp/missing.git\nbranch=main\n' > /tmp/rb/.rtcbook/source &&
    out=$(D1A_WORKSPACE=/tmp/rb rtcbook update --start 2>&1) || return 1
  if [[ ${D1A_VERSION:-} =~ ^[0-9]+\.[0-9]+$ ]]; then
    grep -qxF "rtcbook: the course uses the development container 0.1, and this one is $D1A_VERSION. To get it, click Dev Container in the lower-left corner of the window and choose Rebuild Container." <<<"$out"
  else
    [ -n "${D1A_VERSION:-}" ] && ! grep -qF "the course uses the development container" <<<"$out"
  fi
}
check "rtcbook's reminder to rebuild uses the image's D1A_VERSION, ${D1A_VERSION:-unset}" reminder
# The course's Python environment, /opt/d1a/python.
check "python is the course's environment" bash -c '[ "$(command -v python)" = /opt/d1a/python/bin/python ] && [ "$(command -v python3)" = /opt/d1a/python/bin/python3 ]'
check "the environment belongs to student" bash -c '[ "$(stat -c %U /opt/d1a/python/lib)" = student ]'
check "the analysis packages import" python -c 'import numpy, scipy, matplotlib, control, ipykernel, ipympl, rtcbook'
check "plain python draws without a display" bash -c 'cd /tmp && python -c "import matplotlib, matplotlib.pyplot as plt; assert matplotlib.get_backend().lower() == \"agg\"; plt.plot([0,1]); plt.savefig(\"/tmp/p.png\")" && [ -s /tmp/p.png ]'
check "a Jupyter kernel draws interactive figures" python /dev/stdin <<'PY'
from jupyter_client.manager import start_new_kernel
km, kc = start_new_kernel(kernel_name="python3")
r = kc.execute_interactive("import matplotlib; assert matplotlib.get_backend() == 'widget'", timeout=60)
km.shutdown_kernel()
raise SystemExit(r["content"]["status"] != "ok")
PY
check "clicking a root locus gives the gain" python /dev/stdin <<'PY'
import matplotlib; matplotlib.use("Agg")
import control as ct
from matplotlib.backend_bases import MouseEvent
ax = ct.root_locus_plot(ct.tf([1], [1, 9, 26, 24])).axes[0, 0]
ax.figure.canvas.draw()
x, y = ax.transData.transform((-1.361, 2.657))   # 7.2's example: K = 31.9 at zeta = 0.456
for e in ("button_press_event", "button_release_event"):
    MouseEvent(e, ax.figure.canvas, x, y, button=1)._process()
raise SystemExit("gain = 31.9" not in ax.get_title())
PY
exit $failed
CHECKS
failed=$?

# Another UID, as Dev Containers on Linux gives student: the environment is still writable.
if docker run --rm --user 1001:1001 "$image" python -c 'import compileall, os, sysconfig; d = sysconfig.get_paths()["purelib"]; f = os.path.join(d, "uid_probe.py"); open(f, "w").close(); assert compileall.compile_file(f, force=True, quiet=1); os.remove(f)' >/dev/null 2>&1; then
  echo "ok   another UID can write to the Python environment"
else
  echo "FAIL another UID can write to the Python environment"; failed=1
fi
if docker run --rm --user 1001:1001 "$image" bash -c 'mkdir -p /tmp/u/.myrio && echo Asia/Tokyo > /tmp/u/.myrio/timezone && /opt/d1a/libexec/d1a-timezone /tmp/u && [ "$(date +%Z)" = JST ]' >/dev/null 2>&1; then
  echo "ok   another UID can set the time zone"
else
  echo "FAIL another UID can set the time zone"; failed=1
fi
exit $failed
