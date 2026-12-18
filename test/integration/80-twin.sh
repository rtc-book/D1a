# Labs on the T1a twin, without the board: the board's address here is one
# where nothing answers. The twin's own tests are in test/twin.
. /test/lib.sh
export MYRIO_HOST=192.0.2.1
panel=http://127.0.0.1:4770
input() { curl -s -o /dev/null -w '%{http_code}' -d "$1" "$panel/input"; }
# wait_for TEXT: until the twin's state has TEXT, for 10 s.
wait_for() { for _ in $(seq 100); do curl -s "$panel/state" 2>/dev/null | grep -qF -- "$1" && return 0; sleep 0.1; done; return 1; }

out=$(myrio target 2>&1)
assert_contains "$out" "myrio: labs run on the myRIO." "labs run on the myRIO until the twin is chosen"
out=$(timeout 30 myrio run twin-demo 2>&1)
assert_contains "$out" "To run labs without the board, on the T1a twin, run: myrio target twin" "a run that finds no board names the twin"
out=$(myrio target twon 2>&1); status=$?
[ $status -eq 1 ] && pass "a target that isn't one is refused" || fail "a target that isn't one is refused" "$out"
out=$(myrio target twin 2>&1)
assert_contains "$out" "myrio: labs run on the T1a twin, a simulated target system." "target twin chooses the twin"
assert_contains "$(cat .myrio/target)" twin "the choice is kept in .myrio/target"

# With inputs from a script, as fast as possible.
printf '%s\n' '0 gen sine 3 50' '300 type 1.5   # at the prompt' > /tmp/script
export T1A_SCRIPT=/tmp/script T1A_UNPACED=1
out=$(timeout 60 myrio run twin-demo 2>&1); status=$?
assert_contains "$out" "myrio: running twin-demo on the T1a twin (Ctrl-C stops it)" "run says it's on the twin"
[ $status -eq 0 ] && pass "a run on the twin exits with the program's status" || fail "a run on the twin exits with the program's status" "exit $status: $out"
assert_contains "$out" "1.50 V" "the program reads the keypad"
assert_contains "$out" "499 periods took 1004." "its periods have the board's timing"
counts=$(sed -n 's/^the motor turned \(.*\) counts$/\1/p' <<<"$out")
[ "${counts:-0}" -gt 10000 ] && [ "$counts" -lt 100000 ] && pass "the motor turns and its encoder counts" || fail "the motor turns and its encoder counts" "$out"
assert_contains "$out" "the signal went from -3.00 V to 3.00 V" "the program reads the generator"
assert_file twin-demo/twin.txt "the files it writes are in the lab folder"
again=$(FOO=bar timeout 60 myrio run twin-demo 2>&1)
[ "$(grep -v '^myrio' <<<"$out")" = "$(grep -v '^myrio' <<<"$again")" ] && pass "another run gives the same results" || fail "another run gives the same results" "$again"
curl -s --max-time 1 "$panel/state" >/dev/null && fail "a fast run needs no panel" || pass "a fast run needs no panel"

out=$(timeout 30 myrio run crash 2>&1); status=$?
assert_contains "$out" "myrio: crash crashed: Segmentation fault (signal 11)" "a crash on the twin is named"
[ $status -eq 139 ] && pass "and exits with 139" || fail "and exits with 139" "exit $status"
out=$(timeout 30 myrio run fails 2>&1); status=$?
[ $status -ne 0 ] && [ $status -lt 128 ] && pass "a failing program's status is the run's" || fail "a failing program's status is the run's" "exit $status: $out"
# A lab program sets the Amp Input switch for its lab when it starts.
counts() { sed -n 's/^the motor turned \(-\{0,1\}[0-9]*\) counts$/\1/p' <<<"$1"; }
out=$(env -u T1A_SCRIPT timeout 60 myrio run lab4 2>&1)
[ "$(counts "$out")" -gt 10000 ] 2>/dev/null && pass "lab 4 starts with the switch at DIO3" || fail "lab 4 starts with the switch at DIO3" "$out"
out=$(env -u T1A_SCRIPT timeout 60 myrio run dio3-high 2>&1)
[ "$(counts "$out")" = 0 ] && pass "another program finds the switch at AO0" || fail "another program finds the switch at AO0" "$out"
printf '0 ampin ao0\n' > /tmp/ampin
out=$(T1A_SCRIPT=/tmp/ampin timeout 60 myrio run lab4 2>&1)
[ "$(counts "$out")" = 0 ] && pass "a script's ampin comes after the lab's setting" || fail "a script's ampin comes after the lab's setting" "$out"
unset T1A_UNPACED
ls /dev/shm/t1a-twin-* >/dev/null 2>&1 && fail "a fast run's T1a is gone afterward" "$(ls /dev/shm)" || pass "a fast run's T1a is gone afterward"
# In real time with a script; the rest of it doesn't reach the next program.
printf '%s\n' '100 type 1' '60000 key 7' >> /tmp/script
timeout 30 myrio run debug-demo >/dev/null 2>&1
unset T1A_SCRIPT

# In real time, with the panel.
perl -e '$SIG{INT} = "DEFAULT"; exec @ARGV' myrio run twin-demo >/tmp/twin.log 2>&1 &
run_pid=$!
wait_for '"Volts: ' && pass "the panel's server shows the display" || fail "the panel's server shows the display" "$(cat /tmp/twin.log; curl -s "$panel/state" | head -c 600)"
assert_contains "$(cat /tmp/twin.log)" "myrio: the twin's panel is at http://localhost:4770" "run says where the panel is"
assert_contains "$(curl -s "$panel/")" "<title>T1a twin</title>" "the panel's page is served"
assert_contains "$(curl -s "$panel/state")" '"source":"twin-demo/main.c"' "the state names the program's source"
assert_contains "$(curl -s "$panel/state")" '"target":"twin"' "the state says labs run on the twin"
[ "$(input 'type 2')" = 204 ] && pass "the panel's inputs are accepted" || fail "the panel's inputs are accepted"
[ "$(input 'what')" = 400 ] && pass "what isn't an input is refused" || fail "what isn't an input is refused"
[ "$(curl -s -o /dev/null -w '%{http_code}' -H 'Origin: http://example.com' -d 'type 2' "$panel/input")" = 403 ] && pass "another site's page can't send inputs" || fail "another site's page can't send inputs"
wait_for 'Motor at 2.00 V' && pass "keys from the panel reach the program" || fail "keys from the panel reach the program" "$(curl -s "$panel/state" | head -c 600)"
# gone PID: whether it ends within 10 s.
wait_gone "$run_pid" 10 && pass "the program ends" || fail "the program ends"
assert_contains "$(cat /tmp/twin.log)" "499 periods took 1004." "the timing is the same in real time"
wait_for '"running":false' && pass "the panel says no program is running" || fail "the panel says no program is running"
# The bench: the Amp Input switch, the last lab and the myRIO's pins.
[ "$(input 'ampin dio3')" = 204 ] && wait_for '"ampin":"dio3"' && pass "the state has the switch" || fail "the state has the switch" "$(curl -s "$panel/state" | head -c 400)"
[ "$(input 'lab lab7')" = 204 ] && wait_for '"lab":7' && wait_for '"ampin":"ao0"' && pass "the state has the last lab" || fail "the state has the last lab" "$(curl -s "$panel/state" | head -c 400)"
curl -s "$panel/state" | grep -q '"pins":{"a":' && pass "the state has the pins" || fail "the state has the pins" "$(curl -s "$panel/state" | head -c 400)"
# Where labs run, from the workspace's .myrio/target, as it changes.
myrio target board >/dev/null && wait_for '"target":"board"' && pass "the state says when labs run on the myRIO" || fail "the state says when labs run on the myRIO" "$(curl -s "$panel/state" | head -c 200)"
printf ' twin\n\n' > .myrio/target && wait_for '"target":"twin"' && pass "the target is read as myrio reads it" || fail "the target is read as myrio reads it" "$(curl -s "$panel/state" | head -c 200)"
[ "$(input 'ampin left')" = 400 ] && pass "a position that isn't one is refused" || fail "a position that isn't one is refused"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$panel/bench.js")" = 200 ] && pass "bench.js is served" || fail "bench.js is served"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$panel/cables.js")" = 200 ] && pass "cables.js is served" || fail "cables.js is served"

# Ctrl-C at the prompt, and a run that replaces one that's still going.
perl -e '$SIG{INT} = "DEFAULT"; exec @ARGV' myrio run twin-demo >/tmp/twin-int.log 2>&1 &
run_pid=$!
wait_for '"running":true'; wait_for '"Volts: '
kill -INT "$(cat build/current.pid)"
wait "$run_pid"; status=$?
assert_contains "$(cat /tmp/twin-int.log)" "myrio: twin-demo stopped (Ctrl-C)" "Ctrl-C stops a program on the twin"
[ $status -eq 130 ] && pass "and exits with 130" || fail "and exits with 130" "exit $status"
myrio run twin-demo >/tmp/twin-first.log 2>&1 &
first=$!
wait_for '"running":true'; wait_for '"Volts: '
myrio run twin-demo >/tmp/twin-second.log 2>&1 &
second=$!
wait_gone "$first" 10 && pass "a new run stops the one before" || fail "a new run stops the one before" "$(cat /tmp/twin-first.log)"
sleep 1; wait_for '"Volts: ' && input 'type 1' >/dev/null
wait_gone "$second" 15; assert_contains "$(cat /tmp/twin-second.log)" "499 periods took" "and runs"

# A program that ends without closing its session leaves the FPGA as it is, as
# on the board: the motor keeps its last voltage until a program opens a session.
speed() { curl -s "$panel/state" | sed 's/.*"motor":{"speed":\([-0-9]*\).*/\1/'; }   # rad/s, rounded down
for how in INT KILL return; do
  volts=1; [ "$how" = return ] && volts=-1       # twin-demo returns early for less than 0 V
  perl -e '$SIG{INT} = "DEFAULT"; exec @ARGV' myrio run twin-demo >/tmp/twin-left.log 2>&1 &
  run_pid=$!
  wait_for '"running":true'; wait_for '"Volts: '
  wait_for '"speed":0,' && pass "with a new session, the motor stops ($how)" || fail "with a new session, the motor stops ($how)" "$(speed) rad/s"
  input "type $volts" >/dev/null; wait_for "Motor at $volts.00 V"
  [ "$how" = return ] || { sleep 0.5; kill -"$how" "$(cat build/current.pid)"; }
  wait_gone "$run_pid" 10; wait_for '"running":false'; sleep 2
  left=$(speed); [ "${left#-}" -gt 50 ] && pass "the motor keeps its voltage after a program ends by $how" || fail "the motor keeps its voltage after a program ends by $how" "$left rad/s"
done
myrio run twin-demo >/tmp/twin-closed.log 2>&1 &
run_pid=$!
wait_for '"running":true'; wait_for '"Volts: '; input 'type 1' >/dev/null
wait_gone "$run_pid" 15; wait_for '"running":false'; sleep 3
[ "$(speed)" = 0 ] && pass "closing the session stops the motor" || fail "closing the session stops the motor" "$(speed) rad/s"

# The debugger.
if start_debug debug-demo /tmp/twin-debug.log; then pass "debug starts the program on the twin for the debugger"
else fail "debug starts the program on the twin for the debugger" "$(cat /tmp/twin-debug.log)"; fi
assert_contains "$(head -n 1 /tmp/twin-debug.log)" "myrio: building debug-demo" "debug begins with the line VS Code waits for"
out=$(timeout 45 gdb-multiarch -batch -ex "target remote 127.0.0.1:2345" -ex "break average" -ex continue -ex "info args" -ex delete -ex continue build/current 2>&1)
assert_contains "$out" "Breakpoint 1, average" "the debugger stops in average()"
assert_contains "$out" "n = 5" "and sees its arguments"
assert_contains "$out" "exited normally" "the program runs to the end under the debugger"
wait_gone "$debug_pid" 10 && pass "a debug session on the twin ends with the program" || { fail "a debug session on the twin ends with the program" "$(cat /tmp/twin-debug.log)"; kill "$debug_pid"; }
assert_contains "$(cat /tmp/twin-debug.log)" "done after 3 passes" "the program's output appears in the debug task's terminal"

# A breakpoint in the interrupt thread: the motor and the clock stop with it.
start_debug twin-demo /tmp/twin-debug2.log || fail "a second debug session starts" "$(cat /tmp/twin-debug2.log)"
(wait_for '"Volts: ' && input 'type 1.5') >/dev/null 2>&1 &
cat > /tmp/gdb.cmds <<'G'
set pagination off
target remote 127.0.0.1:2345

break main.c:44 if k == 100
continue
info threads
print began
shell sleep 1
next
print k
delete
continue
G
out=$(timeout 60 gdb-multiarch -batch -x /tmp/gdb.cmds build/current 2>&1)
assert_contains "$out" "hit Breakpoint 1, periods" "the debugger stops in the interrupt's thread"
assert_contains "$out" "* 2 " "and names the thread"
assert_contains "$out" '= 100' "and steps in it"
wait_gone "$debug_pid" 10 || kill "$debug_pid"
assert_contains "$(cat /tmp/twin-debug2.log)" "499 periods took 1004." "the time spent stopped isn't in the program's"

# Pause: gdb, as VS Code runs it, gets a SIGINT while the program waits for a
# key. The program stops there, and goes on to its end afterwards. (set -m:
# without it, bash starts background programs with SIGINT ignored.)
start_debug twin-demo /tmp/twin-pause.log || fail "a debug session to pause starts" "$(cat /tmp/twin-pause.log)"
mkfifo /tmp/gdb-in
set -m
timeout 60 gdb-multiarch -q --interpreter=mi build/current </tmp/gdb-in >/tmp/twin-pause-gdb.log 2>&1 &
gdb_pid=$!
set +m
exec 7>/tmp/gdb-in
echo '-target-select remote 127.0.0.1:2345' >&7
echo '-exec-continue' >&7
wait_for '"Volts: '
for k in 1 2; do
  for p in /proc/[0-9]*; do
    [ "$(cat "$p/comm" 2>/dev/null)" = gdb-multiarch ] && kill -INT "${p#/proc/}"
  done
  for _ in $(seq 60); do [ "$(grep -c 'signal-name="SIGINT"' /tmp/twin-pause-gdb.log)" -ge $k ] && break; sleep 0.05; done
  [ "$(grep -c 'signal-name="SIGINT"' /tmp/twin-pause-gdb.log)" = $k ] && pass "pause $k stops the program" || fail "pause $k stops the program" "$(tail -n 4 /tmp/twin-pause-gdb.log)"
  echo '-exec-continue' >&7; sleep 1
done
input 'type 1.5' >/dev/null
wait_gone "$debug_pid" 20 || kill "$debug_pid"
assert_contains "$(cat /tmp/twin-pause.log)" "499 periods took 1004." "and it goes on to its end"
echo '-gdb-exit' >&7; exec 7>&-
wait_gone "$gdb_pid" 5 || kill "$gdb_pid"

if start_debug twin-demo /tmp/twin-stop.log; then pass "a debug session waits for the debugger"; else fail "a debug session waits for the debugger" "$(cat /tmp/twin-stop.log)"; fi
out=$(timeout 30 myrio stop --debug 2>&1); status=$?
[ $status -eq 0 ] && wait_gone "$debug_pid" 10 && pass "stop ends it" || { fail "stop ends it" "$(cat /tmp/twin-stop.log) $out"; kill "$debug_pid" 2>/dev/null; }

out=$(timeout 30 myrio fetch twin.txt twin-demo 2>&1)
assert_contains "$out" "already in its folder" "fetch says the files are already there"
out=$(timeout 30 myrio run sandbox 2>&1)
assert_contains "$out" "myrio: running sandbox on this computer" "a sandbox still runs on this computer"
out=$(myrio target board 2>&1)
assert_contains "$out" "myrio: labs run on the myRIO." "target board chooses the myRIO again"
assert_contains "$(MYRIO_TARGET=twin myrio target)" "on the T1a twin" "MYRIO_TARGET overrides the choice"
