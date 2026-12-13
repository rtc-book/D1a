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
