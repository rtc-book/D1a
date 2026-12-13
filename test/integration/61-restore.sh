# rtcbook restore: the student's own repository, brought back into a new
# workspace. A bare repository in /tmp stands in for the course's on GitHub
# (RTCBOOK_REPO), another for the student's, and folders /workspaces/NAME for
# the student's workspaces, where the image's git settings leave the course's
# files out of the student's repository.
. /test/lib.sh

src=/tmp/src course=/tmp/course.git mine=/tmp/student.git
commit() { git -C "$src" add -A && git -C "$src" -c user.name=course -c user.email=c@c commit -qm "$1" && git -C "$src" push -q origin main; }

# The course: its programs in course-originals/, and its other files.
git init -q -b main "$src"
mkdir -p "$src/course-originals/lab0" "$src/course-originals/sandbox" "$src/T1" "$src/C_Support" "$src/.devcontainer" "$src/.vscode"
printf 'include /opt/d1a/make/lab.mk\n' > "$src/course-originals/lab0/Makefile"
printf 'int main(void) { return 0; }\n' > "$src/course-originals/lab0/main.c"
printf 'include /opt/d1a/make/sandbox.mk\n' > "$src/course-originals/sandbox/Makefile"
printf 'int main(void) { return 0; }\n' > "$src/course-originals/sandbox/main.c"
printf '/* T1 */\n' > "$src/T1/T1.h"
printf '/* NI */\n' > "$src/C_Support/MyRio.h"
printf '{"image":"d1a"}\n' > "$src/.devcontainer/devcontainer.json"
printf '{}\n' > "$src/.vscode/settings.json"
printf '# The workspace\n' > "$src/README.md"
printf '*.cmd text eol=crlf\n' > "$src/.gitattributes"
printf '%s\n' build/ .DS_Store .rtcbook/ .myrio/ > "$src/.gitignore"
git -C "$src" add -A && git -C "$src" -c user.name=course -c user.email=c@c commit -qm "course"
git clone -q --bare "$src" "$course"
git -C "$src" remote add origin "$course"
export RTCBOOK_REPO=$course RTCBOOK_BRANCH=main

# start DIR: a new workspace in DIR, after its container's first start.
start() {
  sudo mkdir -p "$1" && sudo chown student "$1"
  mkdir -p "$1/.devcontainer"
  printf '{"bootstrap":1}\n' > "$1/.devcontainer/devcontainer.json"
  D1A_WORKSPACE=$1 rtcbook update --start >/dev/null 2>&1
}

# The student's repository: their lab0, edited, and a program of their own.
ws=/workspaces/ws1
start "$ws"
echo '/* mine */' >> "$ws/lab0/main.c"
mkdir "$ws/my-robot" && printf 'int main(void) { return 0; }\n' > "$ws/my-robot/main.c"
git -C "$ws" init -q && git -C "$ws" add -A && git -C "$ws" -c user.name=me -c user.email=m@m commit -qm "my work"
git init -q --bare "$mine" && git -C "$ws" push -q "$mine" HEAD
files=$(git -C "$ws" ls-files | cut -d/ -f1 | sort -u | paste -sd' ' -)
[ "$files" = "lab0 my-robot sandbox" ] && pass "the student's repository has only their own folders" \
  || fail "the student's repository has only their own folders" "$files"

# The same in a workspace just started, with a ~/.gitconfig that Dev Containers
# copies in from the computer and that names another core.excludesFile, as
# SourceTree's does: the student's first git init and git add -A, before any
# update has run, take in only their own folders.
printf '[core]\n\texcludesFile = ~/.gitignore_global\n' > "$HOME/.gitconfig"
wh=/workspaces/home-config
start "$wh"
st=$(cd "$wh" && git init -q && git add -A && git status --porcelain 2>&1)
top=$(cut -c4- <<<"$st" | cut -d/ -f1 | sort -u | paste -sd' ' -)
[ "$top" = "lab0 sandbox" ] && pass "with a ~/.gitconfig naming another core.excludesFile, a first git add -A takes in only the student's folders" \
  || fail "with a ~/.gitconfig naming another core.excludesFile, a first git add -A takes in only the student's folders" "$st"
rm -f "$HOME/.gitconfig"

# A second workspace, freshly started.
ws2=/workspaces/ws2
start "$ws2"
out=$(D1A_WORKSPACE=$ws2 rtcbook restore "$mine" 2>&1)
assert_contains "$out" "rtcbook: restored your work from /tmp/student.git" "restore says it restored the student's work"
grep -q mine "$ws2/lab0/main.c" && pass "lab0 is the student's" || fail "lab0 is the student's" "$out"
assert_file "$ws2/my-robot/main.c" "the student's own program is there"
assert_file "$ws2/sandbox/main.c" "sandbox/ is there"
st=$(git -C "$ws2" status --porcelain 2>&1)
[ -z "$st" ] && pass "git status lists nothing" || fail "git status lists nothing" "$st"
# A ~/.gitconfig that Dev Containers copies in from the computer may name
# another core.excludesFile; restore puts the course's patterns in .git/info/exclude.
printf '[core]\n\texcludesFile = /tmp/host-excludes\n' > /tmp/host.gitconfig && touch /tmp/host-excludes
st=$(GIT_CONFIG_GLOBAL=/tmp/host.gitconfig git -C "$ws2" status --porcelain 2>&1)
[ -z "$st" ] && pass "and lists nothing when the computer's git settings name another core.excludesFile" \
  || fail "and lists nothing when the computer's git settings name another core.excludesFile" "$st"
up=$(git -C "$ws2" rev-parse --abbrev-ref '@{upstream}' 2>&1)
[ "$up" = "origin/$(git -C "$ws" symbolic-ref --short HEAD)" ] && pass "the branch tracks the student's repository" \
  || fail "the branch tracks the student's repository" "$up"

# Again, in the same workspace.
out=$(D1A_WORKSPACE=$ws2 rtcbook restore "$mine" 2>&1); status=$?
[ $status -eq 1 ] && grep -qF "rtcbook: this workspace already has a Git repository of its own, so there's nothing to restore into." <<<"$out" \
  && pass "a second restore says there's a repository already, and exits 1" \
  || fail "a second restore says there's a repository already, and exits 1" "exit $status: $out"

# A third workspace, started after the course added lab1. Its lab0 was edited.
mkdir -p "$src/course-originals/lab1" && cp "$src/course-originals/lab0/"* "$src/course-originals/lab1/"
commit "lab1"
ws3=/workspaces/ws3
start "$ws3"
echo '/* edited here */' >> "$ws3/lab0/main.c"
out=$(D1A_WORKSPACE=$ws3 rtcbook restore "$mine" 2>&1); status=$?
assert_contains "$out" "rtcbook: these folders have changes that aren't in your repository:" "restore stops when a folder of the student's repository was changed here"
grep -qxE ' *lab0' <<<"$out" && pass "and lists lab0" || fail "and lists lab0" "$out"
[ $status -eq 1 ] && grep -qF "Move them out of the workspace, then run: rtcbook restore /tmp/student.git" <<<"$out" \
  && pass "and says how to go on, and exits 1" || fail "and says how to go on, and exits 1" "exit $status: $out"
[ ! -e "$ws3/.git" ] && grep -q 'edited here' "$ws3/lab0/main.c" && pass "and leaves no .git, and lab0 as it was" \
  || fail "and leaves no .git, and lab0 as it was" "$(ls -la "$ws3")"

# The edited lab0 moved out, restore runs again.
mv "$ws3/lab0" /tmp/lab0-edited
out=$(D1A_WORKSPACE=$ws3 rtcbook restore "$mine" 2>&1)
grep -q mine "$ws3/lab0/main.c" && pass "restore runs again once the folder is moved out" \
  || fail "restore runs again once the folder is moved out" "$out"
assert_contains "$out" "rtcbook: copied course-originals/lab1 to lab1" "and copies the lab the student's repository doesn't have"

# A restore stopped while it got the repository's files leaves a .git with no
# commit, and the URL as its origin: restore runs again.
ws4=/workspaces/ws4
start "$ws4"
git init -q "$ws4" && git -C "$ws4" remote add origin "$mine"
out=$(D1A_WORKSPACE=$ws4 rtcbook restore "$mine" 2>&1)
assert_contains "$out" "rtcbook: restored your work from /tmp/student.git" "restore runs again over the .git of a restore that was stopped"
grep -q mine "$ws4/lab0/main.c" && pass "and lab0 is the student's" || fail "and lab0 is the student's" "$out"
# A .git with no commit and another origin, or with a branch that has a commit,
# is the student's.
ws5=/workspaces/ws5
start "$ws5"
git init -q "$ws5" && git -C "$ws5" remote add origin /tmp/other.git
out=$(D1A_WORKSPACE=$ws5 rtcbook restore "$mine" 2>&1); status=$?
[ $status -eq 1 ] && grep -qF "rtcbook: this workspace already has a Git repository of its own" <<<"$out" && [ -d "$ws5/.git" ] \
  && pass "a .git with no commit and another origin stops restore, and stays" \
  || fail "a .git with no commit and another origin stops restore, and stays" "exit $status: $out"
rm -rf "$ws5/.git" && git init -q "$ws5" && git -C "$ws5" -c user.name=me -c user.email=m@m commit -q --allow-empty -m mine && git -C "$ws5" checkout -q --orphan new
out=$(D1A_WORKSPACE=$ws5 rtcbook restore "$mine" 2>&1); status=$?
[ $status -eq 1 ] && grep -qF "rtcbook: this workspace already has a Git repository of its own" <<<"$out" && [ -d "$ws5/.git" ] \
  && pass "a .git with a commit on a branch stops restore, and stays" \
  || fail "a .git with a commit on a branch stops restore, and stays" "exit $status: $out"
# A .git with a commit whose branch ref is broken, emptied or filled with NULs,
# and the URL as its origin: git skips the ref with a warning, but the commit
# is there, so it's the student's.
for broken in empty nul; do
  rm -rf "$ws5/.git" && git init -q -b main "$ws5" && git -C "$ws5" remote add origin "$mine"
  git -C "$ws5" -c user.name=me -c user.email=m@m commit -q --allow-empty -m mine
  commit=$(git -C "$ws5" rev-parse HEAD)
  if [ $broken = empty ]; then : > "$ws5/.git/refs/heads/main"; else head -c 40 /dev/zero > "$ws5/.git/refs/heads/main"; fi
  out=$(D1A_WORKSPACE=$ws5 rtcbook restore "$mine" 2>&1); status=$?
  [ $status -eq 1 ] && grep -qF "rtcbook: this workspace already has a Git repository of its own" <<<"$out" \
    && git -C "$ws5" cat-file -e "$commit" 2>/dev/null \
    && pass "a .git whose branch ref is broken ($broken) stops restore, and stays with its commit" \
    || fail "a .git whose branch ref is broken ($broken) stops restore, and stays with its commit" "exit $status: $out"
done

# The student's repository with a file of the course's, such as the README.md
# GitHub adds when asked: restore stops before it changes anything.
s2=/tmp/src2 mine2=/tmp/student2.git
git init -q -b main "$s2" && mkdir "$s2/lab0"
printf 'include /opt/d1a/make/lab.mk\n' > "$s2/lab0/Makefile" && printf '/* mine */\n' > "$s2/lab0/main.c"
printf '# My work\n' > "$s2/README.md"
git -C "$s2" add -A && git -C "$s2" -c user.name=me -c user.email=m@m commit -qm "README" && git clone -q --bare "$s2" "$mine2"
git -C "$s2" remote add origin "$mine2"
snap() { (cd "$1" && find . | LC_ALL=C sort && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum); }
ws6=/workspaces/ws6
start "$ws6"
before=$(snap "$ws6")
out=$(D1A_WORKSPACE=$ws6 rtcbook restore "$mine2" 2>&1); status=$?
[ $status -eq 1 ] && [ "$out" = "rtcbook: your repository has README.md, which is the course's file. Delete it from your repository on GitHub, then run: rtcbook restore /tmp/student2.git" ] \
  && pass "restore stops when the student's repository has a file of the course's, and says which" \
  || fail "restore stops when the student's repository has a file of the course's, and says which" "exit $status: $out"
[ "$(snap "$ws6")" = "$before" ] && [ ! -e "$ws6/.git" ] && pass "and leaves the workspace as it was, with no .git" \
  || fail "and leaves the workspace as it was, with no .git" "$(diff <(printf '%s\n' "$before") <(snap "$ws6"))"
printf 'build/\n' > "$s2/.gitignore" && git -C "$s2" add -A && git -C "$s2" -c user.name=me -c user.email=m@m commit -qm ignore && git -C "$s2" push -q origin main
out=$(D1A_WORKSPACE=$ws6 rtcbook restore "$mine2" 2>&1)
assert_contains "$out" "rtcbook: your repository has .gitignore, README.md, which are the course's files. Delete them from your repository on GitHub, then run: rtcbook restore /tmp/student2.git" "with two, it names both"
git -C "$s2" rm -q README.md .gitignore && git -C "$s2" -c user.name=me -c user.email=m@m commit -qm "the course's" && git -C "$s2" push -q origin main
out=$(D1A_WORKSPACE=$ws6 rtcbook restore "$mine2" 2>&1)
assert_contains "$out" "rtcbook: restored your work from /tmp/student2.git" "once they're deleted from the student's repository, restore runs"
cmp -s "$ws6/README.md" "$src/README.md" && pass "and README.md is the course's" || fail "and README.md is the course's" "$(cat "$ws6/README.md")"
out=$(D1A_WORKSPACE=$ws6 rtcbook update 2>&1)
assert_contains "$out" "rtcbook: the workspace is up to date" "and an update goes on as usual"

# A repository on GitHub: restore uses gh's login and says which account it
# is. A stand-in gh answers, and git reaches the student's repository through
# url.<base>.insteadOf for its whole address, in the global config. restore
# pins the address to itself, a rewrite as long; of two as long, git uses the
# one it read first, and it reads the global config before .git/config and -c.
mkdir -p /tmp/fakebin
printf '#!/bin/sh\n[ "$*" = "api user --jq .login" ] || exit 0\n[ -n "$GH_LOGIN" ] && echo "$GH_LOGIN"\n' > /tmp/fakebin/gh && chmod +x /tmp/fakebin/gh
printf '[url "/tmp/student.git"]\n\tinsteadOf = https://github.com/student.git\n' > /tmp/github.gitconfig
github() { PATH=/tmp/fakebin:$PATH GIT_CONFIG_GLOBAL=/tmp/github.gitconfig GIT_TERMINAL_PROMPT=0 "$@"; }
ws7=/workspaces/ws7
start "$ws7"
out=$(GH_LOGIN=octo-student D1A_WORKSPACE=$ws7 github rtcbook restore https://github.com/student.git 2>&1)
assert_contains "$out" "rtcbook: using the GitHub account octo-student" "restore from GitHub says which account it uses"
assert_contains "$out" "rtcbook: restored your work from https://github.com/student.git" "and restores"
ws8=/workspaces/ws8
start "$ws8"
out=$(GH_LOGIN= D1A_WORKSPACE=$ws8 github rtcbook restore https://github.com/student.git 2>&1)
assert_not_contains "$out" "GitHub account" "when gh can't say which account, restore says nothing of it"
assert_contains "$out" "rtcbook: restored your work from https://github.com/student.git" "and restores"

# A ~/.gitconfig that Dev Containers copies in from the computer may rewrite
# the start of the address the student types to one that doesn't work here, as
# url."git@github.com:".insteadOf = https://github.com/ does (there's no SSH
# key in the container). restore uses the address as typed, and pins it in
# .git/config, so later fetches and pushes use it too. The GitHub stand-in is
# itself such a rewrite, so this uses a file:// address and rewrites its start.
typed=file:///tmp/student.git
printf '[url "file:///nonexistent/"]\n\tinsteadOf = file:///tmp/\n' > "$HOME/.gitconfig"
ws9=/workspaces/ws9
start "$ws9"
out=$(D1A_WORKSPACE=$ws9 rtcbook restore "$typed" 2>&1)
assert_contains "$out" "rtcbook: restored your work from $typed" "with a ~/.gitconfig that rewrites the address to one that doesn't work, restore restores"
st=$(git -C "$ws9" status --porcelain 2>&1)
grep -q mine "$ws9/lab0/main.c" && [ -f "$ws9/my-robot/main.c" ] && [ "$st" = "?? lab1/" ] \
  && pass "and the student's files are back, and git status lists only lab1, which the course added since" \
  || fail "and the student's files are back, and git status lists only lab1, which the course added since" "$st"$'\n'"$out"
pinned=$(git -C "$ws9" config --get "url.$typed.insteadOf" 2>&1)
[ "$pinned" = "$typed" ] && pass "the repository's .git/config pins the address" \
  || fail "the repository's .git/config pins the address" "$pinned"
out=$(git -C "$ws9" fetch origin 2>&1) && pass "and a later git fetch reaches it" \
  || fail "and a later git fetch reaches it" "$out"
rm -f "$HOME/.gitconfig"

# The same for pushes only, as url."git@github.com:".pushInsteadOf =
# https://github.com/ does: the push address is the one typed, too.
printf '[url "file:///nonexistent/"]\n\tpushInsteadOf = file:///tmp/\n' > "$HOME/.gitconfig"
ws10=/workspaces/ws10
start "$ws10"
out=$(D1A_WORKSPACE=$ws10 rtcbook restore "$typed" 2>&1)
assert_contains "$out" "rtcbook: restored your work from $typed" "with a ~/.gitconfig that rewrites the push address, restore restores"
pushurl=$(git -C "$ws10" remote get-url --push origin 2>&1)
[ "$pushurl" = "$typed" ] && pass "and the push address is the one typed" \
  || fail "and the push address is the one typed" "$pushurl"
echo '/* pushed */' >> "$ws10/lab0/main.c"
git -C "$ws10" -c user.name=me -c user.email=m@m commit -qam "pushed"
out=$(git -C "$ws10" push -q origin HEAD 2>&1) && [ "$(git --git-dir=/tmp/student.git rev-parse HEAD)" = "$(git -C "$ws10" rev-parse HEAD)" ] \
  && pass "and a git push of a new commit reaches it" || fail "and a git push of a new commit reaches it" "$out"
rm -f "$HOME/.gitconfig"

# The student's first push to GitHub, as the book's C.2 does it: gh repo create
# --source . --push adds the origin https://github.com/USER/workspace.git in
# the workspace and pushes. A ~/.gitconfig that Dev Containers copies in from
# the computer may rewrite https://github.com/ to SSH, for fetches and for
# pushes; there's no SSH key here. The GitHub stand-in is a remote helper that
# git uses for the origin (remote.origin.vcs), given the address after any
# rewrite: it reaches a bare repository in /tmp/github for an https address,
# and refuses an SSH one, as GitHub does without a key.
mkdir -p /tmp/github/octo-student && git init -q --bare /tmp/github/octo-student/workspace.git
cat > /tmp/fakebin/git-remote-github <<'HELPER'
#!/bin/sh
case $2 in
  https://github.com/*) repo=/tmp/github/${2#https://github.com/} ;;
  *) echo "$2: Permission denied (publickey)." >&2; exit 128 ;;
esac
unset GIT_DIR
while read -r line; do
  case $line in
    capabilities) printf 'connect\n\n' ;;
    "connect git-"*) printf '\n'; exec git "${line#connect git-}" "$repo" ;;
    *) exit 1 ;;
  esac
done
HELPER
chmod +x /tmp/fakebin/git-remote-github
standin() { PATH=/tmp/fakebin:$PATH git -c remote.origin.vcs=github "$@"; }
printf '[url "git@github.com:"]\n\tinsteadOf = https://github.com/\n\tpushInsteadOf = https://github.com/\n' > "$HOME/.gitconfig"
wg=/workspaces/first-push
start "$wg"
git -C "$wg" init -q && git -C "$wg" add -A && git -C "$wg" -c user.name=me -c user.email=m@m commit -qm "my work"
git -C "$wg" remote add origin https://github.com/octo-student/workspace.git
out=$(standin -C "$wg" push -q --set-upstream origin HEAD 2>&1) \
  && [ "$(git --git-dir=/tmp/github/octo-student/workspace.git rev-parse HEAD)" = "$(git -C "$wg" rev-parse HEAD)" ] \
  && pass "with a ~/.gitconfig that rewrites https://github.com/ to SSH, a workspace's first push to GitHub reaches it" \
  || fail "with a ~/.gitconfig that rewrites https://github.com/ to SSH, a workspace's first push to GitHub reaches it" "$out"
out=$(standin -C "$wg" fetch origin 2>&1) && pass "and a later git fetch reaches it" \
  || fail "and a later git fetch reaches it" "$out"
rm -f "$HOME/.gitconfig"
