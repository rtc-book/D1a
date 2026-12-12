# rtcbook: the student's own copies of the course's labs, and updates from the
# course's repository. A bare repository in /tmp stands in for the course's on
# GitHub (RTCBOOK_REPO), and /tmp/ws for a student's clone of it.
. /test/lib.sh

src=/tmp/src course=/tmp/course.git ws=/tmp/ws
commit() { git -C "$src" add -A && git -C "$src" -c user.name=course -c user.email=c@c commit -qm "$1" && git -C "$src" push -q origin D1a.2; }

git init -q -b D1a.2 "$src"
mkdir -p "$src/labs/lab0" "$src/labs/sandbox" "$src/T1" "$src/.devcontainer"
printf 'include /opt/d1a/make/lab.mk\n' > "$src/labs/lab0/Makefile"
printf 'int main(void) { return 0; }\n' > "$src/labs/lab0/main.c"
printf 'include /opt/d1a/make/sandbox.mk\n' > "$src/labs/sandbox/Makefile"
printf 'int main(void) { return 0; }\n' > "$src/labs/sandbox/main.c"
printf '/* T1 */\n' > "$src/T1/T1.h"
printf '{}\n' > "$src/.devcontainer/devcontainer.json"
# The workspace's .gitignore: the course's files are tracked, and everything
# else at the top is the student's.
printf '%s\n' '/*' '!/.devcontainer/' '!/.vscode/' '!/.gitattributes' '!/.gitignore' '!/README.md' \
  '!/labs/' '!/T1/' '!/C_Support/' 'build/' '.DS_Store' > "$src/.gitignore"
git -C "$src" add -A && git -C "$src" -c user.name=course -c user.email=c@c commit -qm one
git clone -q --bare "$src" "$course"
git -C "$src" remote add origin "$course"
git clone -q -b D1a.2 "$course" "$ws"
export D1A_WORKSPACE=$ws RTCBOOK_REPO=$course

# Copies of the labs.
out=$(rtcbook labs 2>&1)
assert_contains "$out" "rtcbook: copied labs/lab0 to lab0" "labs copies a lab the student doesn't have"
assert_file "$ws/lab0/main.c" "the copy has the lab's files"
assert_file "$ws/sandbox/Makefile" "every program in labs/ is copied"
[ -z "$(git -C "$ws" status --porcelain)" ] && pass "git ignores the student's copies" \
  || fail "git ignores the student's copies" "$(git -C "$ws" status --porcelain)"
mkdir "$ws/my-robot" && echo x > "$ws/my-robot/main.c"
[ -z "$(git -C "$ws" status --porcelain)" ] && pass "git ignores a folder the student makes" \
  || fail "git ignores a folder the student makes" "$(git -C "$ws" status --porcelain)"
out=$(rtcbook labs 2>&1)
assert_not_contains "$out" "copied" "labs copies nothing the second time"

# An update: a new lab, and a change to one the student has.
echo '/* mine */' >> "$ws/lab0/main.c"
mkdir -p "$src/labs/lab1" && cp "$src/labs/lab0/"* "$src/labs/lab1/"
echo '/* course fix */' >> "$src/labs/lab0/main.c"
commit "lab1, and a fix to lab0"
out=$(rtcbook update 2>&1); status=$?
[ $status -eq 0 ] && pass "update succeeds" || fail "update succeeds" "$out"
assert_contains "$out" "rtcbook: updated the workspace" "update says it updated"
assert_contains "$out" "rtcbook: copied labs/lab1 to lab1" "update copies a new lab"
assert_contains "$out" "rtcbook: the course has changed labs/lab0 since it was copied to lab0" "update says which lab the course changed"
assert_contains "$out" "rtcbook lab lab0 --fresh" "and how to start it over"
grep -q 'course fix' "$ws/labs/lab0/main.c" && pass "the course's lab has the fix" || fail "the course's lab has the fix"
grep -q mine "$ws/lab0/main.c" && ! grep -q 'course fix' "$ws/lab0/main.c" && pass "the student's copy is untouched" \
  || fail "the student's copy is untouched" "$(cat "$ws/lab0/main.c")"
out=$(rtcbook update 2>&1)
assert_contains "$out" "rtcbook: the workspace is up to date" "a second update says it's up to date"

# Starting a lab over.
out=$(rtcbook lab lab0 --fresh 2>&1)
assert_contains "$out" "rtcbook: moved lab0 to lab0-previous" "lab --fresh sets the student's copy aside"
grep -q mine "$ws/lab0-previous/main.c" && pass "the set-aside copy is the student's" || fail "the set-aside copy is the student's"
grep -q 'course fix' "$ws/lab0/main.c" && pass "the new copy is the course's" || fail "the new copy is the course's"
out=$(rtcbook lab lab0 --fresh 2>&1)
assert_contains "$out" "rtcbook: moved lab0 to lab0-previous-2" "a second --fresh keeps the first set-aside copy"
out=$(rtcbook labs 2>&1)
assert_not_contains "$out" "has changed" "a fresh copy isn't reported as changed"
out=$(rtcbook lab lab7 2>&1); status=$?
[ $status -ne 0 ] && pass "lab with an unknown name fails" || fail "lab with an unknown name fails"
assert_contains "$out" "lab0, lab1, sandbox" "and lists the labs"

# A lab folder left with only build files (the course's files moved away)
# gets the course's files back.
rm -rf "$ws/lab1" && mkdir -p "$ws/lab1/build" && echo old > "$ws/lab1/build/lab1"
out=$(rtcbook labs 2>&1)
assert_file "$ws/lab1/main.c" "labs fills a lab folder that has no Makefile"

# A course file the student edited.
echo '/* edited */' >> "$ws/labs/lab0/main.c"
echo '/* course again */' >> "$src/T1/T1.h" && commit "T1 change"
out=$(rtcbook update 2>&1); status=$?
[ $status -ne 0 ] && pass "update stops when a course file was edited" || fail "update stops when a course file was edited" "$out"
assert_contains "$out" "labs/lab0/main.c" "and names the file"
assert_contains "$out" "rtcbook update --discard" "and says how to go on"
out=$(rtcbook update --discard 2>&1); status=$?
[ $status -eq 0 ] && pass "update --discard succeeds" || fail "update --discard succeeds" "$out"
kept=$(find "$ws/.rtcbook/discarded" -path '*labs/lab0/main.c' | head -1)
[ -n "$kept" ] && grep -q edited "$kept" && pass "the edited file is kept in .rtcbook/discarded" \
  || fail "the edited file is kept in .rtcbook/discarded" "$out"
! grep -q edited "$ws/labs/lab0/main.c" && grep -q 'course again' "$ws/T1/T1.h" && pass "and the course's files are updated" \
  || fail "and the course's files are updated" "$out"

# A clone of a fork is pointed at the course's repository.
git clone -q --bare "$course" /tmp/fork.git
git -C "$ws" remote set-url origin /tmp/fork.git
out=$(rtcbook update 2>&1)
assert_contains "$out" "rtcbook: this workspace was cloned from /tmp/fork.git" "update notices a fork"
[ "$(git -C "$ws" remote get-url origin)" = "$course" ] && pass "and points the workspace at the course's repository" \
  || fail "and points the workspace at the course's repository" "$(git -C "$ws" remote get-url origin)"

# Files owned by someone else, as on a Windows or macOS folder in the container.
sudo chown -R root "$ws"/.git && sudo chmod -R a+rwX "$ws"/.git
echo '/* owned */' >> "$src/T1/T1.h" && commit "T1 again"
out=$(rtcbook update 2>&1); status=$?
[ $status -eq 0 ] && grep -q owned "$ws/T1/T1.h" && pass "update works when git's files have another owner" \
  || fail "update works when git's files have another owner" "$out"

# When the container starts: no network.
out=$(RTCBOOK_REPO=/tmp/nowhere.git rtcbook update --start 2>&1); status=$?
[ $status -eq 0 ] && pass "update --start doesn't fail without the course's repository" || fail "update --start doesn't fail without the course's repository" "$out"
assert_contains "$out" "rtcbook: can't reach the course's repository" "and says it can't reach it"
git -c safe.directory="$ws" -C "$ws" remote set-url origin "$course"

# A workspace from a ZIP file.
mkdir /tmp/zip && cp -R "$src/." /tmp/zip/ && rm -rf /tmp/zip/.git
out=$(D1A_WORKSPACE=/tmp/zip rtcbook update 2>&1); status=$?
[ $status -ne 0 ] && pass "update fails in a workspace that isn't a clone" || fail "update fails in a workspace that isn't a clone"
assert_contains "$out" "rtcbook: this workspace wasn't cloned with git" "and says why"
