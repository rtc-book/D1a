# How a run or debug session ends: a crash, Ctrl-C, myrio stop, or a program
# that returns -1. None of these is a lost board, and the program's files still
# come back.
. /test/lib.sh

out=$(myrio run crash 2>&1); status=$?
assert_not_contains "$out" "lost the connection" "a crash isn't reported as a lost board"
assert_contains "$out" "myrio: crash crashed: Segmentation fault (signal 11)" "a crash is named"
[ $status -eq 139 ] && pass "run exits with 139 after a segmentation fault" || fail "run exits with 139 after a segmentation fault" "exit $status: $out"
assert_file crash/crash.txt "files written before a crash come back"

out=$(myrio run minus-one 2>&1); status=$?
assert_not_contains "$out" "lost the connection" "a program returning -1 isn't reported as a lost board"
[ $status -eq 255 ] && pass "run exits with 255 when the program returns -1" || fail "run exits with 255 when the program returns -1" "exit $status: $out"
assert_file minus-one/result.txt "files from a program returning -1 come back"

# Ctrl-C in the terminal sends SIGINT to the program on the board.
myrio run sleeper >/tmp/int.log 2>&1 &
run_pid=$!
for _ in $(seq 150); do grep -q sleeping /tmp/int.log && break; sleep 0.2; done
on_board 'killall -INT sleeper'
wait "$run_pid"; status=$?
assert_not_contains "$(cat /tmp/int.log)" "lost the connection" "Ctrl-C isn't reported as a lost board"
assert_contains "$(cat /tmp/int.log)" "myrio: sleeper stopped (Ctrl-C)" "Ctrl-C is named"
[ $status -eq 130 ] && pass "run exits with 130 after Ctrl-C" || fail "run exits with 130 after Ctrl-C" "exit $status"

myrio run sleeper >/tmp/stop.log 2>&1 &
run_pid=$!
for _ in $(seq 150); do grep -q sleeping /tmp/stop.log && break; sleep 0.2; done
myrio stop >/dev/null 2>&1
wait "$run_pid"
assert_not_contains "$(cat /tmp/stop.log)" "lost the connection" "stop during a run isn't reported as a lost board"
assert_contains "$(cat /tmp/stop.log)" "myrio: sleeper stopped" "stop during a run says the program stopped"

start_debug debug-demo /tmp/debug.log
myrio stop >/dev/null 2>&1
wait "$debug_pid"; status=$?
assert_not_contains "$(cat /tmp/debug.log)" "lost the connection" "stop during debugging isn't reported as a lost board"
[ $status -eq 0 ] && pass "debug exits with 0 when stopped" || fail "debug exits with 0 when stopped" "exit $status: $(cat /tmp/debug.log)"

# Running while debugging ends the debug session; VS Code then runs the
# post-debug task, myrio stop --debug, which must leave the run alone.
start_debug sleeper /tmp/debug2.log
myrio run sleeper >/tmp/run2.log 2>&1 &
run_pid=$!
wait_gone "$debug_pid" 10
myrio stop --debug >/tmp/stop2.log 2>&1
for _ in $(seq 150); do grep -q sleeping /tmp/run2.log && break; sleep 0.2; done
sleep 1
if kill -0 "$run_pid" 2>/dev/null; then pass "stop --debug leaves a run started while debugging"
else fail "stop --debug leaves a run started while debugging" "$(cat /tmp/run2.log /tmp/stop2.log)"; fi
myrio stop >/dev/null 2>&1
wait_gone "$run_pid" 10

# A file that can't be replaced on the computer (here a folder has its name;
# on Windows, a file open in Excel).
mkdir -p writes-file/out.txt
out=$(myrio run writes-file 2>&1); status=$?
[ $status -eq 0 ] && pass "a failed copy-back keeps the program's status" || fail "a failed copy-back keeps the program's status" "exit $status: $out"
assert_not_contains "$out" "myrio: copied out.txt" "a file that wasn't written isn't reported as copied"
assert_contains "$out" "myrio: couldn't write out.txt" "a file that can't be written is named"
assert_file "writes-file/data 1.csv" "the other files still come back"
leftovers=$(ls -A writes-file | grep '^\.' || true)
[ -z "$leftovers" ] && pass "copy-back leaves no temporary files" || fail "copy-back leaves no temporary files" "$leftovers"

out=$(myrio fetch out.txt writes-file 2>&1); status=$?
assert_not_contains "$out" "myrio: copied out.txt" "fetch doesn't report a file it couldn't write"
[ $status -ne 0 ] && pass "fetch fails when it can't write the file" || fail "fetch fails when it can't write the file" "$out"
[ ! -e writes-file/out.txt.part ] && pass "fetch leaves no partial file" || fail "fetch leaves no partial file"

# After debugging, VS Code's postDebugTask (myrio stop --debug) shows its
# terminal only if it fails, so it fails when a file couldn't be written.
start_debug writes-file /tmp/debug-cw.log
timeout 60 gdb-multiarch -batch -ex "target remote 127.0.0.1:2345" -ex continue build/current >/dev/null 2>&1
out=$(myrio stop --debug 2>&1); status=$?
assert_contains "$out" "myrio: couldn't write out.txt" "stop after debugging names a file it couldn't write"
[ $status -ne 0 ] && pass "stop after debugging fails when a file couldn't be written" \
  || fail "stop after debugging fails when a file couldn't be written" "exit $status: $out"
wait_gone "$debug_pid" 10
rmdir writes-file/out.txt

# Ctrl-C typed in a terminal (script stands in for VS Code's): ssh passes it
# to the board as a keystroke.
(for _ in $(seq 150); do grep -q sleeping /tmp/tty-int.log 2>/dev/null && break; sleep 0.2; done
 printf '\003'; sleep 15) | SHELL=/bin/bash script -qec 'myrio run sleeper' /dev/null >/tmp/tty-int.log 2>&1
status=$?
assert_contains "$(cat /tmp/tty-int.log)" "myrio: sleeper stopped (Ctrl-C)" "Ctrl-C typed in the terminal stops the program"
[ $status -eq 130 ] && pass "Ctrl-C typed in the terminal gives exit 130" || fail "Ctrl-C typed in the terminal gives exit 130" "exit $status: $(cat /tmp/tty-int.log)"
