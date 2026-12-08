# Files a program writes on the board come back to its lab folder.
. /test/lib.sh

out=$(myrio run writes-file 2>&1)
assert_contains "$out" "myrio: copied out.txt from the board" "run says which files it copied"
[ "$(cat writes-file/out.txt 2>&1)" = "hello from the board" ] && pass "run copies a file the program wrote" \
  || fail "run copies a file the program wrote" "$out"
assert_file "writes-file/data 1.csv" "run copies a file with a space in its name"
[ ! -e writes-file/writes-file ] && pass "the program itself isn't copied back" || fail "the program itself isn't copied back"
[ ! -e writes-file/.run-start ] && pass "hidden files aren't copied back" || fail "hidden files aren't copied back"

echo old > writes-file/out.txt
out=$(myrio run writes-file 2>&1)
[ "$(cat writes-file/out.txt 2>&1)" = "hello from the board" ] && pass "a second run replaces the file on the computer" \
  || fail "a second run replaces the file on the computer" "$out"

echo edited > writes-file/out.txt
myrio stop >/dev/null 2>&1
[ "$(cat writes-file/out.txt 2>&1)" = edited ] && pass "a file isn't copied again once it's been copied" \
  || fail "a file isn't copied again once it's been copied"

out=$(myrio run hello-world 2>&1)
assert_not_contains "$out" "copied" "a program that writes nothing copies nothing"

rm -f writes-file/out.txt "writes-file/data 1.csv"
on_board 'rm -f /home/admin/labs/writes-file/out.txt'
start_debug writes-file /tmp/debug.log
timeout 60 gdb-multiarch -batch -ex "target remote 127.0.0.1:2345" -ex continue build/current >/tmp/gdb.log 2>&1
out=$(myrio stop 2>&1)
assert_contains "$out" "myrio: copied out.txt from the board" "stop after debugging copies the files"
assert_file writes-file/out.txt "the file from the debug session is in the lab folder"
wait_gone "$debug_pid" 10

rm -f writes-file/out.txt
out=$(myrio fetch out.txt writes-file 2>&1)
[ "$(cat writes-file/out.txt 2>&1)" = "hello from the board" ] && pass "fetch copies a named file" \
  || fail "fetch copies a named file" "$out"

rm -f writes-file/out.txt
out=$(myrio fetch out.txt 2>&1)
assert_file writes-file/out.txt "fetch without a path uses the last lab run"

# The workspace folder renamed (the container sees it at a new path).
cp -a /workspaces/w /tmp/renamed
rm -f /tmp/renamed/writes-file/out.txt
out=$(cd /tmp/renamed && D1A_WORKSPACE=/tmp/renamed myrio fetch out.txt 2>&1)
[ -f /tmp/renamed/writes-file/out.txt ] && pass "fetch without a path works after the workspace folder is renamed" \
  || fail "fetch without a path works after the workspace folder is renamed" "$out"
[ -x /tmp/renamed/build/current ] && pass "build/current still points to the program after a rename" \
  || fail "build/current still points to the program after a rename" "$(ls -l /tmp/renamed/build 2>&1)"

out=$(myrio fetch missing.txt writes-file 2>&1); status=$?
assert_contains "$out" "missing.txt isn't on the board" "fetch says when a file isn't there"
[ $status -ne 0 ] && pass "fetch of a missing file exits non-zero" || fail "fetch of a missing file exits non-zero"

# A board can have a file where the labs folder goes, such as an old program
# named labs. It's moved to labs.old, and a second one replaces that.
for i in 1 2; do
  on_board "rm -rf /home/admin/labs && printf 'old $i' > /home/admin/labs"
  out=$(myrio run hello-world 2>&1)
  assert_contains "$out" "Here" "run works where a file has the labs folder's name ($i)"
  assert_contains "$out" "myrio: moved the file /home/admin/labs on the board to /home/admin/labs.old" "run says it moved the file ($i)"
  [ "$(on_board 'cat /home/admin/labs.old' 2>&1)" = "old $i" ] && on_board 'test -d /home/admin/labs/hello-world' \
    && pass "the file is moved to labs.old and the labs folder made ($i)" \
    || fail "the file is moved to labs.old and the labs folder made ($i)" "$out"
done
out=$(myrio run hello-world 2>&1)
assert_not_contains "$out" "moved" "run moves nothing when the labs folder is there"

# Closing the run's terminal in VS Code (trash icon, Terminate or Restart
# Task): the terminal's pty hangs up, and the kernel sends SIGHUP only to its
# session leader, myrio, which bash -c execs. script stands in for the
# terminal; killing it closes the pty.
procs() { for p in /proc/[0-9]*; do tr '\0' ' ' 2>/dev/null < "$p/cmdline" | grep -q "$1" && echo "${p#/proc/}"; done; }
rm -f hangup/partial.txt
SHELL=/bin/bash script -qc 'myrio run hangup' /dev/null >/tmp/hangup.log 2>&1 &
script_pid=$!
for _ in $(seq 150); do grep -q waiting /tmp/hangup.log && break; sleep 0.2; done
kill -KILL "$script_pid"
for _ in $(seq 25); do [ -f hangup/partial.txt ] && break; sleep 0.2; done
assert_file hangup/partial.txt "files written before the terminal closed come back within 5 s"
assert_contains "$(on_board 'killall -0 hangup 2>/dev/null && echo running || echo gone')" gone \
  "the program on the board ends when its terminal closes"
for _ in $(seq 25); do [ -z "$(procs '[m]yrio run hangup')" ] && break; sleep 0.2; done
[ -z "$(procs '[m]yrio run hangup')" ] && pass "myrio ends when its terminal closes" \
  || fail "myrio ends when its terminal closes" "$(cat /tmp/hangup.log)"
