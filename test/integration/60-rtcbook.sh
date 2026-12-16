# rtcbook: the course's repository inside the workspace, in .rtcbook/course.git,
# updates from it, and the student's own copies of the course's programs. A
# bare repository in /tmp stands in for the course's on GitHub (RTCBOOK_REPO),
# and folders in /tmp for students' workspaces, with one in /workspaces.
. /test/lib.sh

src=/tmp/src course=/tmp/course.git ws=/tmp/ws
commit() { git -C "$src" add -A && git -C "$src" -c user.name=course -c user.email=c@c commit -qm "$1" && git -C "$src" push -q origin main; }

# An older commit of the course, with its programs in labs/.
git init -q -b main "$src"
mkdir -p "$src/labs/lab0" "$src/labs/sandbox" "$src/T1" "$src/.devcontainer"
printf 'include /opt/d1a/make/lab.mk\n' > "$src/labs/lab0/Makefile"
printf 'int main(void) { return 0; }\n' > "$src/labs/lab0/main.c"
printf 'include /opt/d1a/make/sandbox.mk\n' > "$src/labs/sandbox/Makefile"
printf 'int main(void) { return 0; }\n' > "$src/labs/sandbox/main.c"
printf '/* T1 */\n' > "$src/T1/T1.h"
printf '{"image":"d1a"}\n' > "$src/.devcontainer/devcontainer.json"
printf '%s\n' '/*' '!/.devcontainer/' '!/.gitignore' '!/labs/' '!/T1/' 'build/' '.DS_Store' > "$src/.gitignore"
git -C "$src" add -A && git -C "$src" -c user.name=course -c user.email=c@c commit -qm "labs"
git clone -q --bare "$src" "$course"
git -C "$src" remote add origin "$course"
# A student's clone of that commit, with their copy of lab0.
git clone -q "$course" /tmp/clone
cp -R /tmp/clone/labs/lab0 /tmp/clone/lab0 && echo '/* mine */' >> /tmp/clone/lab0/main.c

# The course now: its programs in course-originals/.
git -C "$src" mv labs course-originals
printf '%s\n' build/ .DS_Store .rtcbook/ .myrio/ > "$src/.gitignore"
commit "course-originals"
export RTCBOOK_REPO=$course RTCBOOK_BRANCH=main

# A first start in a folder with only the bootstrap files.
mkdir -p "$ws/.devcontainer" "$ws/.rtcbook"
printf '{"bootstrap":1}\n' > "$ws/.devcontainer/devcontainer.json"
printf 'repository=%s\nbranch=main\n' "$course" > "$ws/.rtcbook/source"
export D1A_WORKSPACE=$ws
out=$(rtcbook update --start 2>&1)
assert_contains "$out" "rtcbook: getting the course's files from /tmp/course.git" "a first start gets the course's files"
assert_contains "$out" "rtcbook: copied course-originals/lab0 to lab0, your own copy to work in" "and copies the course's programs"
assert_not_contains "$out" "were different" "the bootstrap's devcontainer.json alone isn't reported"
assert_file "$ws/T1/T1.h" "the course's files are in the workspace"
cmp -s "$ws/.devcontainer/devcontainer.json" "$src/.devcontainer/devcontainer.json" && pass "the course's devcontainer.json replaces the bootstrap's" \
  || fail "the course's devcontainer.json replaces the bootstrap's" "$(cat "$ws/.devcontainer/devcontainer.json")"
[ ! -e "$ws/.git" ] && pass "the workspace has no .git" || fail "the workspace has no .git" "$(ls -la "$ws")"
assert_file "$ws/.rtcbook/course.git/HEAD" "the course's repository is .rtcbook/course.git"

# A first start without internet, then one with it.
off=/tmp/offline
mkdir -p "$off/.devcontainer" "$off/.rtcbook"
printf '{"bootstrap":1}\n' > "$off/.devcontainer/devcontainer.json"
printf 'repository=/tmp/missing.git\nbranch=main\n' > "$off/.rtcbook/source"
out=$(D1A_WORKSPACE=$off rtcbook update --start 2>&1); status=$?
[ $status -eq 0 ] && grep -qF "rtcbook: can't reach the course's repository, /tmp/missing.git. Check the internet connection, then run: rtcbook update" <<<"$out" \
  && pass "a first start without the course's repository says so and exits 0" \
  || fail "a first start without the course's repository says so and exits 0" "exit $status: $out"
printf 'repository=%s\nbranch=main\n' "$course" > "$off/.rtcbook/source"
out=$(D1A_WORKSPACE=$off rtcbook update --start 2>&1)
[ -f "$off/T1/T1.h" ] && [ -f "$off/lab0/main.c" ] && pass "the next start gets the course's files" \
  || fail "the next start gets the course's files" "$out"

# A workspace from a ZIP file: the course's files, one of them older.
zip=/tmp/zip
mkdir "$zip" && git -C "$src" archive HEAD | tar -x -C "$zip"
printf '/* T1, older */\n' > "$zip/T1/T1.h"
out=$(D1A_WORKSPACE=$zip rtcbook update 2>&1)
cmp -s "$zip/T1/T1.h" "$src/T1/T1.h" && pass "an update replaces a ZIP file's older course file" \
  || fail "an update replaces a ZIP file's older course file" "$out"
assert_contains "$out" "rtcbook: some of the course's files here were different from the course's, so they were replaced. The ones that were here are in .rtcbook/discarded/" "and says so"
kept=$(find "$zip/.rtcbook/discarded" -path '*/T1/T1.h' 2>/dev/null | head -1)
[ -n "$kept" ] && grep -q older "$kept" && pass "the older file is kept in .rtcbook/discarded" \
  || fail "the older file is kept in .rtcbook/discarded" "$(find "$zip/.rtcbook" 2>&1)"

# The same, when .rtcbook/discarded can't be made: nothing is replaced.
zip2=/tmp/zip2
mkdir -p "$zip2/.rtcbook" && git -C "$src" archive HEAD | tar -x -C "$zip2"
printf '/* T1, older */\n' > "$zip2/T1/T1.h" && touch "$zip2/.rtcbook/discarded"
out=$(D1A_WORKSPACE=$zip2 rtcbook update 2>&1); status=$?
[ $status -ne 0 ] && grep -q older "$zip2/T1/T1.h" && pass "a first start that can't keep a differing file replaces nothing, and fails" \
  || fail "a first start that can't keep a differing file replaces nothing, and fails" "exit $status: $out"
assert_contains "$out" "rtcbook: can't keep a copy of T1/T1.h in .rtcbook/discarded/, so nothing was replaced." "and says which file it couldn't keep"
out=$(D1A_WORKSPACE=$zip2 rtcbook update --start 2>&1); status=$?
[ $status -eq 0 ] && grep -q older "$zip2/T1/T1.h" && grep -qF "rtcbook: can't keep a copy of T1/T1.h" <<<"$out" \
  && pass "with --start, it says so and exits 0" || fail "with --start, it says so and exits 0" "exit $status: $out"

# A clone of the course with the old layout, labs/.
out=$(D1A_WORKSPACE=/tmp/clone rtcbook update 2>&1)
assert_file /tmp/clone/.rtcbook/course.git/HEAD "an update moves a clone's .git to .rtcbook/course.git"
[ ! -e /tmp/clone/.git ] && pass "the clone's .git is gone" || fail "the clone's .git is gone" "$out"
[ ! -e /tmp/clone/labs ] && pass "labs/ is gone" || fail "labs/ is gone" "$(find /tmp/clone/labs 2>&1)"
[ -d /tmp/clone/course-originals/lab0 ] && pass "course-originals/lab0 is there" || fail "course-originals/lab0 is there" "$out"
grep -q mine /tmp/clone/lab0/main.c && pass "the student's lab0 is untouched" || fail "the student's lab0 is untouched" "$(cat /tmp/clone/lab0/main.c)"
grep -qx "repository=$course" /tmp/clone/.rtcbook/source && grep -qx branch=main /tmp/clone/.rtcbook/source \
  && pass "the clone's repository and branch are recorded in .rtcbook/source" \
  || fail "the clone's repository and branch are recorded in .rtcbook/source" "$(cat /tmp/clone/.rtcbook/source 2>&1)"

# A workspace with the student's own .git, made before the course's repository.
own=/tmp/own
mkdir -p "$own/lab0"
printf 'include /opt/d1a/make/lab.mk\n' > "$own/lab0/Makefile"
printf '/* mine */\n' > "$own/lab0/main.c"
git init -q -b main "$own" && git -C "$own" add -A && git -C "$own" -c user.name=me -c user.email=m@m commit -qm "my lab0"
mine=$(git -C "$own" rev-parse HEAD)
out=$(D1A_WORKSPACE=$own rtcbook update 2>&1)
[ "$(git -C "$own" rev-parse HEAD 2>&1)" = "$mine" ] && [ -z "$(git -C "$own" status --porcelain -- lab0)" ] \
  && pass "an update leaves the student's own .git as it was" \
  || fail "an update leaves the student's own .git as it was" "$out"
assert_file "$own/.rtcbook/course.git/HEAD" "and makes the course's repository in .rtcbook/course.git"

# Clones of the course with work of the student's own, on another branch or in
# a stash: each .git is the student's.
git clone -q "$course" /tmp/branchy
git -C /tmp/branchy checkout -q -b mine && echo '/* mine */' >> /tmp/branchy/T1/T1.h
git -C /tmp/branchy -c user.name=me -c user.email=m@m commit -qam "mine" && git -C /tmp/branchy checkout -q main
out=$(D1A_WORKSPACE=/tmp/branchy rtcbook update 2>&1)
git -C /tmp/branchy rev-parse -q --verify mine >/dev/null && [ -f /tmp/branchy/.rtcbook/course.git/HEAD ] \
  && pass "a clone with a commit on another branch keeps its .git, and gets the course's repository" \
  || fail "a clone with a commit on another branch keeps its .git, and gets the course's repository" "$out"
git clone -q "$course" /tmp/stashy
echo '/* stashed */' >> /tmp/stashy/T1/T1.h && git -C /tmp/stashy -c user.name=me -c user.email=m@m stash push -q -m mine
out=$(D1A_WORKSPACE=/tmp/stashy rtcbook update 2>&1)
git -C /tmp/stashy rev-parse -q --verify refs/stash >/dev/null && [ -f /tmp/stashy/.rtcbook/course.git/HEAD ] \
  && pass "a clone with a stash keeps its .git, and gets the course's repository" \
  || fail "a clone with a stash keeps its .git, and gets the course's repository" "$out"

# An update: a new lab, and a change to one the student has.
echo '/* mine */' >> "$ws/lab0/main.c"
mkdir -p "$src/course-originals/lab1" && cp "$src/course-originals/lab0/"* "$src/course-originals/lab1/"
echo '/* course fix */' >> "$src/course-originals/lab0/main.c"
commit "lab1, and a fix to lab0"
out=$(rtcbook update 2>&1)
assert_contains "$out" "rtcbook: updated the workspace with the course's changes" "an update says it updated"
assert_contains "$out" "copied course-originals/lab1 to lab1" "an update copies a new lab"
assert_contains "$out" "rtcbook: the course has changed course-originals/lab0 since it was copied to lab0" "an update says which lab the course changed"
grep -q mine "$ws/lab0/main.c" && ! grep -q 'course fix' "$ws/lab0/main.c" && pass "the student's lab0 is untouched by an update" \
  || fail "the student's lab0 is untouched by an update" "$(cat "$ws/lab0/main.c")"
out=$(rtcbook update 2>&1)
assert_contains "$out" "rtcbook: the workspace is up to date" "a second update says it's up to date"

# A course file the student edited.
echo '/* edited */' >> "$ws/course-originals/lab0/main.c"
out=$(rtcbook update 2>&1); status=$?
assert_contains "$out" "rtcbook: these are the course's files, which an update replaces, and they were edited:" "an update stops when a course file was edited"
[ $status -eq 1 ] && grep -qF "copy what you want to keep from them into your own folders, for example from course-originals/lab0/main.c to lab0/main.c. Then run: rtcbook update --discard" <<<"$out" \
  && pass "and says how to go on, and exits 1" || fail "and says how to go on, and exits 1" "exit $status: $out"
# update --discard when .rtcbook/discarded can't be made: nothing is put back.
mv "$ws/.rtcbook/discarded" /tmp/discarded.saved && touch "$ws/.rtcbook/discarded"
out=$(rtcbook update --discard 2>&1); status=$?
[ $status -ne 0 ] && grep -q edited "$ws/course-originals/lab0/main.c" \
  && grep -qF "rtcbook: can't keep a copy of course-originals/lab0/main.c in .rtcbook/discarded/, so nothing was replaced." <<<"$out" \
  && pass "update --discard that can't keep an edited file puts back nothing, says so, and fails" \
  || fail "update --discard that can't keep an edited file puts back nothing, says so, and fails" "exit $status: $out"
rm "$ws/.rtcbook/discarded" && mv /tmp/discarded.saved "$ws/.rtcbook/discarded"
out=$(rtcbook update --discard 2>&1)
grep -q 'course fix' "$ws/course-originals/lab0/main.c" && ! grep -q edited "$ws/course-originals/lab0/main.c" \
  && pass "update --discard puts back the course's file" || fail "update --discard puts back the course's file" "$out"
kept=$(find "$ws/.rtcbook/discarded" -path '*/course-originals/lab0/main.c' 2>/dev/null | head -1)
[ -n "$kept" ] && grep -q edited "$kept" && pass "the edited file is kept in .rtcbook/discarded" \
  || fail "the edited file is kept in .rtcbook/discarded" "$out"

# Starting a lab over.
out=$(rtcbook lab lab0 --fresh 2>&1)
[ -d "$ws/lab0-previous" ] && grep -qF "rtcbook: moved lab0 to lab0-previous" <<<"$out" && pass "lab --fresh moves the student's copy to lab0-previous" \
  || fail "lab --fresh moves the student's copy to lab0-previous" "$out"
out=$(rtcbook lab lab0 --fresh 2>&1)
[ -d "$ws/lab0-previous-2" ] && grep -qF "rtcbook: moved lab0 to lab0-previous-2" <<<"$out" && pass "a second --fresh moves it to lab0-previous-2" \
  || fail "a second --fresh moves it to lab0-previous-2" "$out"
out=$(rtcbook lab nope 2>&1)
assert_contains "$out" "rtcbook: no lab named 'nope' in course-originals/. The labs are: lab0, lab1, sandbox." "an unknown lab lists the labs"

# The course's repository has only the latest commit.
[ "$(git --git-dir="$ws/.rtcbook/course.git" rev-parse --is-shallow-repository 2>&1)" = true ] && pass "the course's repository is shallow" \
  || fail "the course's repository is shallow" "$(git --git-dir="$ws/.rtcbook/course.git" rev-parse --is-shallow-repository 2>&1)"

# Files owned by someone else, as on a Windows or macOS folder in the container.
sudo chown -R root "$ws/.rtcbook/course.git" && sudo chmod -R a+rwX "$ws/.rtcbook/course.git"
out=$(rtcbook update 2>&1)
assert_contains "$out" "rtcbook: the workspace is up to date" "update works when the course's repository has another owner"

# A workspace in /workspaces/, where the image's git settings apply to the
# student's own repository: a file of the student's where the course's next
# commit adds one stops the update, and is left as it was.
vs=/workspaces/vs
sudo mkdir -p "$vs" && sudo chown student "$vs"
D1A_WORKSPACE=$vs rtcbook update >/dev/null 2>&1
mkdir -p "$vs/.vscode" && echo mine > "$vs/.vscode/launch.json"
mkdir -p "$src/.vscode" && echo course > "$src/.vscode/launch.json"
commit "launch.json"
out=$(D1A_WORKSPACE=$vs rtcbook update 2>&1); status=$?
[ $status -eq 1 ] && grep -qF "rtcbook: the course's changes can't be added to the workspace. Ask your instructor." <<<"$out" \
  && pass "in /workspaces/, an update that would replace a file of the student's stops, and exits 1" \
  || fail "in /workspaces/, an update that would replace a file of the student's stops, and exits 1" "exit $status: $out"
[ "$(cat "$vs/.vscode/launch.json")" = mine ] && pass "and leaves the student's file as it was" \
  || fail "and leaves the student's file as it was" "$(cat "$vs/.vscode/launch.json")"

# A student's repository in a workspace, where a ~/.gitconfig that Dev
# Containers copies in from the computer names another core.excludesFile: each
# start puts the course's patterns in the repository's .git/info/exclude, once.
hw=/workspaces/hw marker="# rtcbook: the course's files"
sudo mkdir -p "$hw" && sudo chown student "$hw"
D1A_WORKSPACE=$hw rtcbook update --start >/dev/null 2>&1
printf '[core]\n\texcludesFile = /tmp/host-excludes\n' > /tmp/host.gitconfig && touch /tmp/host-excludes
export GIT_CONFIG_GLOBAL=/tmp/host.gitconfig
mkdir -p "$hw/.myrio" && touch "$hw/.myrio/id_ed25519"
git -C "$hw" init -q && echo '*.log' >> "$hw/.git/info/exclude"
git init -q "$hw/my-robot"
out=$(D1A_WORKSPACE=$hw rtcbook update --start 2>&1)
st=$(git -C "$hw" status --porcelain 2>&1 | tr '\n' ' ')
[ "$st" = "?? lab0/ ?? lab1/ ?? my-robot/ ?? sandbox/ " ] \
  && pass "a start leaves the course's files, .rtcbook/ and .myrio/ out of the student's repository, whatever core.excludesFile is" \
  || fail "a start leaves the course's files, .rtcbook/ and .myrio/ out of the student's repository, whatever core.excludesFile is" "$st"$'\n'"$out"
out=$(D1A_WORKSPACE=$hw rtcbook update --start 2>&1)
[ "$(grep -cxF "$marker" "$hw/.git/info/exclude")" = 1 ] && [ "$(grep -cxF /T1/ "$hw/.git/info/exclude")" = 1 ] \
  && pass "a second start leaves one copy of the patterns in .git/info/exclude" \
  || fail "a second start leaves one copy of the patterns in .git/info/exclude" "$(cat "$hw/.git/info/exclude")"
grep -qxF '*.log' "$hw/.git/info/exclude" && pass "and keeps the student's own lines" \
  || fail "and keeps the student's own lines" "$(cat "$hw/.git/info/exclude")"
! grep -qsF "$marker" "$hw/.rtcbook/course.git/info/exclude" "$hw/my-robot/.git/info/exclude" \
  && pass "the course's repository and a nested one don't get the patterns" \
  || fail "the course's repository and a nested one don't get the patterns" "$(grep -sF "$marker" "$hw/.rtcbook/course.git/info/exclude" "$hw/my-robot/.git/info/exclude")"
printf '# mine\n' > "$hw/.git/info/exclude" && chmod a-w "$hw/.git/info/exclude"
out=$(D1A_WORKSPACE=$hw rtcbook update --start 2>&1); status=$?
[ $status -eq 0 ] && [ "$out" = "rtcbook: the workspace is up to date" ] \
  && pass "a start that can't write .git/info/exclude goes on, and says nothing of it" \
  || fail "a start that can't write .git/info/exclude goes on, and says nothing of it" "exit $status: $out"
unset GIT_CONFIG_GLOBAL

# A ~/.gitconfig that Dev Containers copies in from the computer, which would
# break the course's git operations: insteadOf rewrites the course's URL to
# somewhere unreachable (as the computer's rewrite of https://github.com/ to
# SSH does in the container, with no key), and the LFS filter is required but
# isn't there. A first start and a later update still get the course's files.
gc=$HOME/.gitconfig gc_saved=/tmp/gitconfig.saved
[ -f "$gc" ] && cp "$gc" "$gc_saved"
printf '[url "file:///nonexistent/"]\n\tinsteadOf = %s\n[filter "lfs"]\n\trequired = true\n\tprocess = /nonexistent/git-lfs filter-process\n\tclean = /nonexistent/git-lfs clean -- %%f\n\tsmudge = /nonexistent/git-lfs smudge -- %%f\n' "$course" > "$gc"
# Also a Git for Windows setting, and an excludesFile naming something the course adds.
printf '[core]\n\tautocrlf = true\n\texcludesFile = /tmp/host-excludes2\n' >> "$gc"
echo 'host-ignored.txt' > /tmp/host-excludes2
hc=/tmp/hostcfg
mkdir -p "$hc/.rtcbook"
printf 'repository=%s\nbranch=main\n' "$course" > "$hc/.rtcbook/source"
out=$(D1A_WORKSPACE=$hc rtcbook update --start 2>&1)
assert_contains "$out" "rtcbook: getting the course's files from $course" "with a host ~/.gitconfig that rewrites the course's URL, a first start gets the course's files"
assert_contains "$out" "rtcbook: copied course-originals/lab0 to lab0, your own copy to work in" "and copies the course's programs"
assert_not_contains "$out" "can't reach" "and doesn't say the course's repository can't be reached"
assert_file "$hc/T1/T1.h" "the course's files are in the workspace"
echo '/* host config */' >> "$src/T1/T1.h"
GIT_CONFIG_GLOBAL=/dev/null commit "T1, for the host config"
out=$(D1A_WORKSPACE=$hc rtcbook update 2>&1)
assert_contains "$out" "rtcbook: updated the workspace with the course's changes" "a later update gets the course's changes"
grep -q 'host config' "$hc/T1/T1.h" && pass "and the file is the course's newer one" || fail "and the file is the course's newer one" "$out"
! grep -q $'\r' "$hc/course-originals/lab0/main.c" "$hc/lab0/main.c" "$hc/T1/T1.h" \
  && pass "a host core.autocrlf doesn't put CRLF in the course's files or the student's copies" \
  || fail "a host core.autocrlf doesn't put CRLF in the course's files or the student's copies" "$(od -c "$hc/lab0/main.c" | head -3)"
# A host core.excludesFile doesn't make the course's repository ignore a student's file where the course adds one.
echo mine > "$hc/host-ignored.txt"
echo course > "$src/host-ignored.txt"
GIT_CONFIG_GLOBAL=/dev/null commit "host-ignored.txt"
out=$(D1A_WORKSPACE=$hc rtcbook update 2>&1); status=$?
[ $status -eq 1 ] && [ "$(cat "$hc/host-ignored.txt")" = mine ] \
  && pass "a host core.excludesFile doesn't let an update overwrite a student's file" \
  || fail "a host core.excludesFile doesn't let an update overwrite a student's file" "exit $status: $out"
rm -f "$gc"
if [ -f "$gc_saved" ]; then mv "$gc_saved" "$gc"; fi

# The reminder to rebuild the container. The course's devcontainer.json names
# a release of the image, such as ghcr.io/rtc-book/d1a:2.3, and Dev Containers
# changes to it only when the container is rebuilt. The container's own
# release is D1A_VERSION, in the image's environment.
[ -n "${D1A_VERSION:-}" ] && pass "the image's environment has D1A_VERSION, which rtcbook reads" \
  || fail "the image's environment has D1A_VERSION, which rtcbook reads" "$(env | sort)"
rb=/tmp/rebuild
mkdir -p "$rb/.rtcbook"
printf 'repository=%s\nbranch=main\n' "$course" > "$rb/.rtcbook/source"
# course_image NAME: the course's devcontainer.json names the image NAME.
course_image() {
  printf '{\n  // The D1a.2 development container.\n  "name": "D1a myRIO",\n  "image": "%s",\n  "remoteUser": "student"\n}\n' "$1" > "$src/.devcontainer/devcontainer.json"
  commit "image $1"
}
# reminder WANT HAVE: the line that says to rebuild.
reminder() { echo "rtcbook: the course uses the development container $1, and this one is $2. Rebuild it: choose Rebuild if VS Code offers it, or run Dev Containers: Rebuild Container from the Command Palette."; }
said="the course uses the development container"
course_image ghcr.io/rtc-book/d1a:2
out=$(D1A_WORKSPACE=$rb D1A_VERSION=2.2 rtcbook update --start 2>&1)
assert_contains "$out" "rtcbook: copied course-originals/lab0 to lab0" "a first start in a workspace whose course names the image :2"
assert_not_contains "$out" "$said" "gives no reminder to rebuild"
course_image ghcr.io/rtc-book/d1a:2.2
out=$(D1A_WORKSPACE=$rb D1A_VERSION=2.2 rtcbook update 2>&1)
assert_contains "$out" "rtcbook: updated the workspace with the course's changes" "an update to a course that names the container's own release, 2.2"
assert_not_contains "$out" "$said" "gives no reminder to rebuild"
course_image ghcr.io/rtc-book/d1a:2.3
out=$(D1A_WORKSPACE=$rb D1A_VERSION=2.2 rtcbook update 2>&1); status=$?
[ $status -eq 0 ] && grep -qF "rtcbook: updated the workspace with the course's changes" <<<"$out" && grep -qxF "$(reminder 2.3 2.2)" <<<"$out" \
  && pass "an update to a course that names the release 2.3, in the container 2.2, says to rebuild it on one line, and exits 0" \
  || fail "an update to a course that names the release 2.3, in the container 2.2, says to rebuild it on one line, and exits 0" "exit $status: $out"
out=$(D1A_WORKSPACE=$rb D1A_VERSION=2.2 rtcbook update --start 2>&1); status=$?
[ $status -eq 0 ] && grep -qxF "rtcbook: the workspace is up to date" <<<"$out" && grep -qxF "$(reminder 2.3 2.2)" <<<"$out" \
  && pass "so does a start that finds the workspace up to date, and exits 0" \
  || fail "so does a start that finds the workspace up to date, and exits 0" "exit $status: $out"
for v in edge dev; do
  out=$(D1A_WORKSPACE=$rb D1A_VERSION=$v rtcbook update --start 2>&1)
  assert_not_contains "$out" "$said" "in a container whose D1A_VERSION is $v, no reminder to rebuild"
done
out=$(env -u D1A_VERSION D1A_WORKSPACE=$rb rtcbook update --start 2>&1); status=$?
[ $status -eq 0 ] && ! grep -qF "$said" <<<"$out" && pass "with no D1A_VERSION, no reminder to rebuild" \
  || fail "with no D1A_VERSION, no reminder to rebuild" "exit $status: $out"
# Without the course's repository: the workspace's devcontainer.json as it is.
printf 'repository=/tmp/missing.git\nbranch=main\n' > "$rb/.rtcbook/source"
out=$(D1A_WORKSPACE=$rb D1A_VERSION=2.2 rtcbook update --start 2>&1); status=$?
[ $status -eq 0 ] && grep -qF "rtcbook: can't reach the course's repository, /tmp/missing.git." <<<"$out" && grep -qxF "$(reminder 2.3 2.2)" <<<"$out" \
  && pass "a start that can't reach the course's repository says so, says to rebuild, and exits 0" \
  || fail "a start that can't reach the course's repository says so, says to rebuild, and exits 0" "exit $status: $out"
out=$(D1A_WORKSPACE=$rb D1A_VERSION=2.2 rtcbook update 2>&1); status=$?
[ $status -eq 1 ] && grep -qF "rtcbook: can't reach the course's repository, /tmp/missing.git." <<<"$out" && grep -qxF "$(reminder 2.3 2.2)" <<<"$out" \
  && pass "an update that can't reach it says so, says to rebuild, and exits 1 as before" \
  || fail "an update that can't reach it says so, says to rebuild, and exits 1 as before" "exit $status: $out"
# The workspace's devcontainer.json in other forms, D1A_VERSION 2.2.
dcj=$rb/.devcontainer/devcontainer.json
# names DESCRIPTION WANT LINE...: with devcontainer.json made of the lines LINE,
# a start says to rebuild to WANT, or with WANT "-" says nothing of it.
names() {
  local what=$1 want=$2; shift 2
  printf '%s\n' "$@" > "$dcj"
  out=$(D1A_WORKSPACE=$rb D1A_VERSION=2.2 rtcbook update --start 2>&1); status=$?
  if [ "$want" = - ]; then
    [ $status -eq 0 ] && ! grep -qF "$said" <<<"$out" && pass "$what: no reminder to rebuild" || fail "$what: no reminder to rebuild" "exit $status: $out"
  else
    [ $status -eq 0 ] && grep -qxF "$(reminder "$want" 2.2)" <<<"$out" && pass "$what: the reminder to rebuild" || fail "$what: the reminder to rebuild" "exit $status: $out"
  fi
}
names "a devcontainer.json with CRLF line endings that names 2.3" 2.3 '{'$'\r' '  "image": "ghcr.io/rtc-book/d1a:2.3",'$'\r' '  "remoteUser": "student"'$'\r' '}'$'\r'
names "the release 2.3 in a comment, and 2.2" - '{' '  // "image": "ghcr.io/rtc-book/d1a:2.3",' '  "image": "ghcr.io/rtc-book/d1a:2.2",' '}'
names "the tag edge" - '{' '  "image": "ghcr.io/rtc-book/d1a:edge"' '}'
names "another image with the tag 2.3" - '{' '  "image": "ghcr.io/someone/d1a:2.3"' '}'
names "a devcontainer.json whose image line is broken" - '{' '  "image": "ghcr.io/rtc-book/d1a:2.3' '}'
rm -f "$dcj"
out=$(D1A_WORKSPACE=$rb D1A_VERSION=2.2 rtcbook update --start 2>&1); status=$?
[ $status -eq 0 ] && ! grep -qF "$said" <<<"$out" && ! grep -qi "no such file" <<<"$out" \
  && pass "no devcontainer.json: no reminder to rebuild, and no error" \
  || fail "no devcontainer.json: no reminder to rebuild, and no error" "exit $status: $out"
