# myrio run, debug and stop. Each lab runs in its own folder on the board.
. /test/lib.sh

out=$(myrio run debug-demo 2>&1)
assert_contains "$out" "done after 3 passes" "run shows the program's output"
if on_board 'test -x /home/admin/me477/debug-demo/debug-demo'; then pass "program is copied to its lab folder on the board"
else fail "program is copied to its lab folder on the board" "$(on_board 'ls -R /home/admin/me477' 2>&1)"; fi
[ "$(readlink build/current)" = ../debug-demo/build/debug-demo ] && pass "build/current points to the program" \
  || fail "build/current points to the program" "$(ls -l build 2>&1)"
[ "$(cat build/current.lab 2>&1)" = debug-demo ] && pass "build/current.lab names the lab folder" \
  || fail "build/current.lab names the lab folder" "$(cat build/current.lab 2>&1)"

out=$(myrio run writes-file 2>&1)
if on_board 'test -f /home/admin/me477/writes-file/out.txt'; then pass "program runs in its lab folder on the board"
else fail "program runs in its lab folder on the board" "$out"; fi

out=$(myrio run fails 2>&1); status=$?
[ $status -eq 3 ] && pass "run exits with the program's status" || fail "run exits with the program's status" "exit $status: $out"

# As VS Code does: myrio forwards 127.0.0.1:2345 in the container to the board.
gdb_session() {
  timeout 60 gdb-multiarch -batch -ex "target remote 127.0.0.1:2345" -ex "break average" \
    -ex continue -ex "info args" -ex delete -ex continue build/current 2>&1
}

if start_debug debug-demo /tmp/debug1.log; then pass "debug starts gdbserver"
else fail "debug starts gdbserver" "$(cat /tmp/debug1.log)"; fi
starting=$(grep -n "myrio: starting gdbserver on port 2345" /tmp/debug1.log | cut -d: -f1)
listening=$(grep -n "Listening on port 2345" /tmp/debug1.log | cut -d: -f1)
[ -n "$starting" ] && [ -n "$listening" ] && [ "$starting" -lt "$listening" ] \
  && pass "debug says it's starting gdbserver first" || fail "debug says it's starting gdbserver first" "$(cat /tmp/debug1.log)"
out=$(gdb_session)
assert_contains "$out" "n = 5" "debugger stops in average()"
assert_contains "$out" "exited normally" "debugger sees the program exit"
myrio stop >/dev/null 2>&1
wait_gone "$debug_pid" 10 && pass "debug ends when the program ends" || fail "debug ends when the program ends" "$(cat /tmp/debug1.log)"
assert_not_contains "$(cat /tmp/debug1.log)" "/opt/d1a/bin/myrio: line" "a debug session ends without errors from myrio"
[ -z "$(ss -Hltn 'sport = :2345')" ] && pass "nothing listens on port 2345 here after a session" \
  || fail "nothing listens on port 2345 here after a session" "$(ss -ltnp)"

if start_debug debug-demo /tmp/debug2.log; then pass "a second debug session starts"
else fail "a second debug session starts" "$(cat /tmp/debug2.log)"; fi
assert_contains "$(gdb_session)" "exited normally" "the second session runs to the end"
myrio stop >/dev/null 2>&1
wait_gone "$debug_pid" 10

# Stop while the debugger is attached and stopped at a breakpoint.
start_debug debug-demo /tmp/debug-bp.log
timeout 60 gdb-multiarch -batch -ex "target remote 127.0.0.1:2345" -ex "break average" -ex continue \
  -ex "shell sleep 60" build/current >/tmp/debug-bp-gdb.log 2>&1 &
gdb_pid=$!
for _ in $(seq 150); do grep -q "Breakpoint 1, average" /tmp/debug-bp-gdb.log && break; sleep 0.2; done
assert_contains "$(cat /tmp/debug-bp-gdb.log)" "Breakpoint 1, average" "the debugger stops at a breakpoint"
myrio stop >/dev/null 2>&1
wait_gone "$debug_pid" 10 && pass "stop ends a session stopped at a breakpoint" \
  || { fail "stop ends a session stopped at a breakpoint" "$(cat /tmp/debug-bp.log /tmp/debug-bp-gdb.log)"; kill "$debug_pid" 2>/dev/null; }
kill "$gdb_pid" 2>/dev/null; wait "$gdb_pid" 2>/dev/null

# A session the debugger never connects to (F5, then Stop before it attaches).
start_debug debug-demo /tmp/debug3.log
myrio stop >/tmp/stop.log 2>&1
wait_gone "$debug_pid" 10 && pass "stop ends a debug session within 10 s" \
  || { fail "stop ends a debug session within 10 s" "$(cat /tmp/debug3.log /tmp/stop.log)"; kill "$debug_pid" 2>/dev/null; }
[ -z "$(ss -Hltn 'sport = :2345')" ] && pass "stop frees port 2345 here" \
  || fail "stop frees port 2345 here" "$(ss -ltnp)"
if start_debug debug-demo /tmp/debug4.log; then pass "debug starts again after stop"
else fail "debug starts again after stop" "$(cat /tmp/debug4.log)"; fi
assert_contains "$(gdb_session)" "exited normally" "the debugger connects again after stop"
myrio stop >/dev/null 2>&1
wait_gone "$debug_pid" 10

# A session left waiting, then debug again without stop (F5 twice).
start_debug debug-demo /tmp/debug5.log
first_pid=$debug_pid
if start_debug debug-demo /tmp/debug6.log; then pass "debug starts while an earlier session waits"
else fail "debug starts while an earlier session waits" "$(cat /tmp/debug6.log)"; fi
assert_contains "$(gdb_session)" "exited normally" "the debugger reaches the newer session"
myrio stop >/dev/null 2>&1
wait_gone "$debug_pid" 10
wait_gone "$first_pid" 10 || kill "$first_pid" 2>/dev/null

# An earlier session that ends after a newer one has started (F5 twice)
# leaves the newer session's forward alone. The stand-in "forward" is a
# process whose command line looks like one.
start_debug debug-demo /tmp/debug-old.log
old_pid=$debug_pid
bash -c 'exec -a "socat TCP-LISTEN:2345,bind=127.0.0.1" sleep 60' &
newer=$!
echo "$newer" > build/current.forward
on_board 'killall gdbserver 2>/dev/null || pkill -x gdbserver'
wait_gone "$old_pid" 10 || kill "$old_pid" 2>/dev/null
kill -0 "$newer" 2>/dev/null && pass "an earlier session's end leaves a newer forward running" \
  || fail "an earlier session's end leaves a newer forward running" "$(cat /tmp/debug-old.log)"
[ "$(cat build/current.forward 2>&1)" = "$newer" ] && pass "an earlier session's end keeps the newer forward's record" \
  || fail "an earlier session's end keeps the newer forward's record" "$(cat build/current.forward 2>&1)"
kill "$newer" 2>/dev/null; rm -f build/current.forward
[ -z "$(ss -Hltn 'sport = :2345')" ] && pass "the earlier session's own forward is gone" \
  || fail "the earlier session's own forward is gone" "$(ss -ltnp)"

myrio run sleeper >/tmp/sleeper.log 2>&1 &
run_pid=$!
for _ in $(seq 150); do grep -q sleeping /tmp/sleeper.log && break; sleep 0.2; done
myrio stop >/dev/null 2>&1
wait_gone "$run_pid" 10 && pass "stop ends a running program" \
  || { fail "stop ends a running program" "$(cat /tmp/sleeper.log)"; kill "$run_pid" 2>/dev/null; }

myrio run stubborn >/tmp/stubborn.log 2>&1 &
run_pid=$!
for _ in $(seq 150); do grep -q "ignoring SIGTERM" /tmp/stubborn.log && break; sleep 0.2; done
myrio stop >/dev/null 2>&1
wait_gone "$run_pid" 10 && pass "stop ends a program that ignores SIGTERM" \
  || { fail "stop ends a program that ignores SIGTERM" "$(cat /tmp/stubborn.log)"; kill "$run_pid" 2>/dev/null; }
