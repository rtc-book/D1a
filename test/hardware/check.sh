# Checks on a real myRIO, run by test/hardware/run.sh inside the D1a image.
. /test/lib.sh

out=$(myrio usb 2>&1)
echo "$out"
if [ "$MYRIO_HOST" = 172.22.11.2 ]; then
  assert_contains "$out" "USB link is up" "the USB link comes up"
fi

# The board's own tools, which myrio's commands on the board use.
echo "-- the board's tools:"
on_board 'for t in find tar touch date killall pkill pidof; do p=$(command -v $t) || p=missing; echo "   $t: $p $(readlink $p 2>/dev/null)"; done'
out=$(on_board 'cd /tmp && now=$(date +%s) && touch -d @$((now - 1)) .d1a-mark 2>/dev/null && m=$(date -r .d1a-mark +%s 2>/dev/null) && [ "$m" -eq $((now - 1)) ] && echo backdated; rm -f .d1a-mark' 2>&1)
assert_contains "$out" backdated "touch -d @N backdates the run mark"
out=$(on_board 'killall -0 no-such-program 2>/dev/null && echo found || echo absent' 2>&1)
assert_contains "$out" absent "killall -0 reports a program that isn't running"
out=$(on_board 'sleep 0.2 && echo fractional' 2>&1)
assert_contains "$out" fractional "sleep takes fractions of a second (stop waits in 0.2 s steps)"
on_board 'echo "   login shell: $0 ($(readlink /proc/$$/exe))"'
on_board 'echo "   system: $(. /etc/os-release && echo $PRETTY_NAME), $(/lib/libc.so.6 | head -1)"'

# The FPGA bitfile: the board's is set aside, and a run copies the
# workspace's. The FPGA checks below then use the copied one.
bitfiles=/var/local/natinst/bitfiles
if [ -f C_Support/NiFpga_MyRio1900Fpga60.lvbitx ]; then
  on_board "[ -f $bitfiles/NiFpga_MyRio1900Fpga60.lvbitx ] && mv $bitfiles/NiFpga_MyRio1900Fpga60.lvbitx $bitfiles/.NiFpga_MyRio1900Fpga60.lvbitx.saved; true"
  out=$(myrio run hello-world 2>&1)
  assert_contains "$out" "copying the FPGA bitfile NiFpga_MyRio1900Fpga60.lvbitx" "a run copies the FPGA bitfile to a board without one"
  here=$(md5sum < C_Support/NiFpga_MyRio1900Fpga60.lvbitx | cut -d' ' -f1)
  there=$(on_board "md5sum < $bitfiles/NiFpga_MyRio1900Fpga60.lvbitx" | cut -d' ' -f1)
  [ "$here" = "$there" ] && pass "the board's bitfile is the workspace's" || fail "the board's bitfile is the workspace's" "$here vs $there"
  out=$(myrio run hello-world 2>&1)
  assert_not_contains "$out" "FPGA bitfile" "the next run doesn't copy it again"
else
  echo "-- no bitfile in C_Support (set BITFILE): the bitfile copy isn't checked"
fi

out=$(myrio check 2>&1); assert_contains "$out" "is ready" "the kit check passes on a prepared myRIO"

# The debugger sees the exit of a program that opens the FPGA session
# (gdbserver 8.0.1 on the board missed it about 1 run in 3).
# As VS Code's launch configuration does, the debugger ignores a stray SIGSTOP
# from gdbserver (about 1 session in 80); print counts them.
sigstop=(-ex "handle SIGSTOP nostop print nopass")
ok=0
strays=0
for i in $(seq 10); do
  if ! start_debug fpga-exit "/tmp/fpga-exit-$i.log"; then
    echo "   run $i: gdbserver didn't start: $(tail -n 3 "/tmp/fpga-exit-$i.log")"
    continue
  fi
  out=$(timeout 45 gdb-multiarch -batch "${sigstop[@]}" -ex "target remote 127.0.0.1:2345" -ex continue build/current 2>&1)
  if grep -q "exited normally" <<<"$out"; then ok=$((ok + 1)); else echo "   run $i: $(tail -n 2 <<<"$out")"; fi
  grep -q "signal SIGSTOP" <<<"$out" && strays=$((strays + 1))
  myrio stop >/dev/null 2>&1
  wait_gone "$debug_pid" 10 || kill "$debug_pid" 2>/dev/null
done
echo "   stray SIGSTOPs ignored: $strays of 10 sessions"
[ $ok -eq 10 ] && pass "fpga-exit: the debugger sees the exit 10 of 10 times" \
  || fail "fpga-exit: the debugger sees the exit 10 of 10 times" "$ok of 10"

# Stop in the middle of a session (as VS Code's Stop button does), then debug again.
start_debug fpga-exit /tmp/stop-1.log
timeout 60 gdb-multiarch -batch "${sigstop[@]}" -ex "target remote 127.0.0.1:2345" -ex "break main" -ex continue \
  -ex "shell sleep 60" build/current >/tmp/stop-gdb.log 2>&1 &
gdb_pid=$!
for _ in $(seq 100); do grep -q "Breakpoint 1, main" /tmp/stop-gdb.log && break; sleep 0.2; done
kill -9 "$gdb_pid" 2>/dev/null
wait "$gdb_pid" 2>/dev/null
myrio stop >/dev/null 2>&1
wait_gone "$debug_pid" 10 && pass "stop ends a session stopped at a breakpoint" \
  || { fail "stop ends a session stopped at a breakpoint" "$(cat /tmp/stop-1.log)"; kill "$debug_pid" 2>/dev/null; }
if start_debug fpga-exit /tmp/stop-2.log; then
  out=$(timeout 45 gdb-multiarch -batch "${sigstop[@]}" -ex "target remote 127.0.0.1:2345" -ex continue build/current 2>&1)
  assert_contains "$out" "exited normally" "the next session runs to the end"
  assert_contains "$(cat /tmp/stop-2.log)" "MyRio_Open: 0" "the next session opens the FPGA"
else
  fail "debug starts again after stop" "$(cat /tmp/stop-2.log)"
fi
myrio stop >/dev/null 2>&1
wait_gone "$debug_pid" 10

out=$(myrio run writes-file 2>&1)
assert_contains "$out" "myrio: copied out.txt from the board" "files the program wrote come back"
assert_file "writes-file/data 1.csv" "a file with a space in its name comes back"

# Closing the run's terminal in VS Code: SIGHUP to myrio alone, the
# terminal's session leader. script stands in for the terminal.
rm -f hangup/partial.txt
SHELL=/bin/bash script -qc 'myrio run hangup' /dev/null >/tmp/hangup.log 2>&1 &
script_pid=$!
for _ in $(seq 150); do grep -q waiting /tmp/hangup.log && break; sleep 0.2; done
kill -KILL "$script_pid"
for _ in $(seq 25); do [ -f hangup/partial.txt ] && break; sleep 0.2; done
assert_file hangup/partial.txt "files written before the terminal closed come back within 5 s"
assert_contains "$(on_board 'killall -0 hangup 2>/dev/null && echo running || echo gone')" gone \
  "the program on the board ends when its terminal closes"

myrio run stubborn >/tmp/stubborn.log 2>&1 &
run_pid=$!
for _ in $(seq 150); do grep -q "ignoring SIGTERM" /tmp/stubborn.log && break; sleep 0.2; done
myrio stop >/dev/null 2>&1
wait_gone "$run_pid" 10 && pass "stop ends a program that ignores SIGTERM" \
  || { fail "stop ends a program that ignores SIGTERM" "$(cat /tmp/stubborn.log)"; kill "$run_pid" 2>/dev/null; }

# How a program ends: none of these is a lost board.
out=$(myrio run crash 2>&1)
assert_not_contains "$out" "lost the connection" "a crash isn't reported as a lost board"
assert_contains "$out" "crashed: Segmentation fault (signal 11)" "a crash is named"
myrio run sleeper >/tmp/int.log 2>&1 &
run_pid=$!
for _ in $(seq 150); do grep -q sleeping /tmp/int.log && break; sleep 0.2; done
on_board 'killall -INT sleeper'
wait_gone "$run_pid" 10 || kill "$run_pid" 2>/dev/null
assert_contains "$(cat /tmp/int.log)" "myrio: sleeper stopped (Ctrl-C)" "Ctrl-C is named, not reported as a lost board"
start_debug debug-demo /tmp/debug-stop.log
myrio stop >/dev/null 2>&1
wait_gone "$debug_pid" 10 || kill "$debug_pid" 2>/dev/null
assert_not_contains "$(cat /tmp/debug-stop.log)" "lost the connection" "stopping gdbserver isn't reported as a lost board"

echo "-- by hand: unplug the board during 'myrio run sleeper'; it should end within 15 s with 'lost the connection'."
