# A sandbox (sandbox.mk) builds, runs and debugs on this computer, without
# the board: the board's address here is one where nothing answers.
. /test/lib.sh
export MYRIO_HOST=192.0.2.1

out=$(timeout 30 myrio run sandbox 2>&1); status=$?
assert_contains "$out" "myrio: running sandbox on this computer (Ctrl-C stops it)" "run says the sandbox runs on this computer"
assert_contains "$out" "sandbox on $(uname -m)" "the sandbox runs on the container's own processor"
[ $status -eq 0 ] && pass "a sandbox run exits with the program's status" || fail "a sandbox run exits with the program's status" "exit $status: $out"
assert_file sandbox/local.txt "the sandbox writes files in its own folder"

out=$(SANDBOX_CRASH=1 timeout 30 myrio run sandbox 2>&1); status=$?
assert_contains "$out" "about to crash" "a sandbox program's standard error appears"
assert_contains "$out" "myrio: sandbox crashed: Segmentation fault (signal 11)" "a crash in the sandbox is named"
assert_not_contains "$out" "line " "bash's own crash report doesn't appear"
[ $status -eq 139 ] && pass "a sandbox run exits with 139 after a crash" || fail "a sandbox run exits with 139 after a crash" "exit $status"

# A program started with & ignores SIGINT; one in VS Code's terminal doesn't.
SANDBOX_WAIT=1 perl -e '$SIG{INT} = "DEFAULT"; exec @ARGV' myrio run sandbox >/tmp/sb-int.log 2>&1 &
run_pid=$!
for _ in $(seq 150); do grep -q waiting /tmp/sb-int.log && break; sleep 0.2; done
kill -INT "$(cat build/current.pid)"
wait "$run_pid"; status=$?
assert_contains "$(cat /tmp/sb-int.log)" "myrio: sandbox stopped (Ctrl-C)" "Ctrl-C in the sandbox is named"
[ $status -eq 130 ] && pass "a sandbox run exits with 130 after Ctrl-C" || fail "a sandbox run exits with 130 after Ctrl-C" "exit $status"

if start_debug sandbox /tmp/sb-debug.log; then pass "debug starts gdbserver for the sandbox"
else fail "debug starts gdbserver for the sandbox" "$(cat /tmp/sb-debug.log)"; fi
out=$(timeout 45 gdb-multiarch -batch -ex "target remote 127.0.0.1:2345" -ex "break main" -ex continue -ex continue build/current 2>&1)
assert_contains "$out" "Breakpoint 1, main" "the debugger stops at main in the sandbox"
assert_contains "$out" "exited normally" "the sandbox runs to the end under the debugger"
wait_gone "$debug_pid" 10 && pass "a sandbox debug session ends with the program" \
  || { fail "a sandbox debug session ends with the program" "$(cat /tmp/sb-debug.log)"; kill "$debug_pid" 2>/dev/null; }
assert_contains "$(cat /tmp/sb-debug.log)" "sandbox on" "the program's output appears in the debug task's terminal"

if SANDBOX_WAIT=1 start_debug sandbox /tmp/sb-stop.log; then pass "a sandbox debug session waits for the debugger"
else fail "a sandbox debug session waits for the debugger" "$(cat /tmp/sb-stop.log)"; fi
gdbserver_pid=$(cat build/current.pid 2>/dev/null)
out=$(timeout 30 myrio stop --debug 2>&1); status=$?
wait_gone "$debug_pid" 10 && pass "stop ends a sandbox debug session" \
  || { fail "stop ends a sandbox debug session" "$(cat /tmp/sb-stop.log) $out"; kill "$debug_pid" 2>/dev/null; }
[ -n "$gdbserver_pid" ] && ! kill -0 "$gdbserver_pid" 2>/dev/null && [ ! -e build/current.pid ] \
  && pass "stop ends gdbserver for the sandbox" || fail "stop ends gdbserver for the sandbox" "pid ${gdbserver_pid:-none}"
assert_not_contains "$(cat /tmp/sb-stop.log)" "address space randomization" "gdbserver doesn't warn about address randomization"
[ $status -eq 0 ] && pass "stop after a sandbox session doesn't need the board" || fail "stop after a sandbox session doesn't need the board" "exit $status: $out"

out=$(timeout 30 myrio fetch local.txt sandbox 2>&1)
assert_contains "$out" "already in its folder" "fetch in the sandbox says its files are already in its folder"

# A stale build/current.pid (the terminal was closed) that now names another
# process: that process is left alone.
sleep 60 &
other=$!
echo "$other" > build/current.pid
out=$(timeout 30 myrio run sandbox 2>&1)
kill -0 "$other" 2>/dev/null && pass "a stale process ID doesn't stop another program" \
  || fail "a stale process ID doesn't stop another program" "$out"
assert_contains "$out" "sandbox on" "the run goes ahead after a stale process ID"
kill "$other" 2>/dev/null
