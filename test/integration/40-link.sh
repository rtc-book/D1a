# The container side of the USB link. myrio asks the RTC Book D1a Link
# extension (here, the stand-in's link.py) for the board's state and acts on it.
. /test/lib.sh

export MYRIO_HOST=172.22.11.2 MYRIO_LINK=board:3922

# set_state STATE: what the stand-in's link.py answers.
set_state() { MYRIO_HOST=board on_board "echo $1 > /tmp/link-state"; }
# link_down: stop socat, which removes myrio0.
link_down() {
  for p in /proc/[0-9]*; do
    # kill is a shell builtin here; the image has no kill program for sudo to run.
    [ "$(cat "$p/comm" 2>/dev/null)" = socat ] && sudo sh -c "kill ${p#/proc/}"
  done
  for _ in $(seq 20); do ip link show myrio0 >/dev/null 2>&1 || return 0; sleep 0.1; done
}
no_link() { ! ip link show myrio0 >/dev/null 2>&1; }

set_state off
start=$(date +%s%N)
out=$(myrio usb 2>&1)
ms=$((($(date +%s%N) - start) / 1000000))
[ $ms -le 1000 ] && pass "with no extension, the probe gives up within 1 s" \
  || fail "with no extension, the probe gives up within 1 s" "took $ms ms"
assert_contains "$out" "isn't answering" "myrio usb says the extension isn't answering"
out=$(myrio run debug-demo 2>&1); status=$?
assert_contains "$out" "USB cable" "with no extension, the failure mentions the cable"
[ $status -ne 0 ] && pass "with no extension, run fails" || fail "with no extension, run fails" "$out"
no_link && pass "with no extension, no link is made" || fail "with no extension, no link is made"

# An extension that speaks another version of the link.
set_state "raw:d1a-link ok 2 board=ready:SMU1"
out=$(myrio usb 2>&1); status=$?
assert_contains "$out" "link version 2" "another link version is named"
assert_contains "$out" "Update the RTC Book D1a Link extension" "another link version says what to do"
[ $status -ne 0 ] && pass "another link version: usb fails" || fail "another link version: usb fails" "$out"
no_link && pass "another link version: no link is made" || fail "another link version: no link is made"

for state in driver permission; do
  set_state $state
  out=$(myrio run debug-demo 2>&1); status=$?
  assert_contains "$out" "the board needs setup on this computer. Click \"D1a\" in VS Code's status bar." "$state: says the board needs setup"
  [ $status -ne 0 ] && pass "$state: run fails" || fail "$state: run fails" "$out"
done

set_state busy
out=$(myrio run debug-demo 2>&1); status=$?
assert_contains "$out" "another program on this computer has the myRIO's USB connection open" "busy: says another program has the board"
[ $status -ne 0 ] && pass "busy: run fails" || fail "busy: run fails" "$out"

set_state ni-driver
out=$(myrio usb 2>&1)
assert_contains "$out" "NI's driver" "ni-driver: myrio usb says NI's driver has the board"
no_link && pass "ni-driver: no link is made" || fail "ni-driver: no link is made"

set_state none
out=$(myrio run debug-demo 2>&1); status=$?
assert_contains "$out" "Check that it's powered on and its USB cable is plugged in" "none: asks for power and the cable"
[ $status -ne 0 ] && pass "none: run fails when the board doesn't answer" || fail "none: run fails when the board doesn't answer" "$out"
link_down

set_state ready:FAKE
out=$(myrio run debug-demo 2>&1)
assert_contains "$out" "USB link is up" "ready: the link comes up"
assert_contains "$out" "done after 3 passes" "ready: run works over the link"
out=$(myrio usb 2>&1)
assert_contains "$out" "FAKE" "myrio usb names the board"

# With myrio0 up, the extension is asked again when the board doesn't answer.
set_state none
start=$(date +%s)
out=$(myrio run debug-demo 2>&1)
elapsed=$(($(date +%s) - start))
assert_contains "$out" "Check that it's powered on and its USB cable is plugged in" "link up, board unplugged: asks for power and the cable"
[ $elapsed -le 8 ] && pass "link up, board unplugged: fails within 8 s" || fail "link up, board unplugged: fails within 8 s" "took $elapsed s"
set_state busy
out=$(myrio run debug-demo 2>&1)
assert_contains "$out" "another program on this computer has the myRIO's USB connection open" "link up, busy: says another program has the board"
set_state off
out=$(myrio run debug-demo 2>&1)
assert_contains "$out" "isn't answering" "link up, extension gone: says the extension isn't answering"

# myrio setup brings up the link before it logs in.
link_down
set_state ready:FAKE
out=$(SSH_ASKPASS=/bin/true SSH_ASKPASS_REQUIRE=force myrio setup 2>&1)
assert_contains "$out" "accepts this computer's key" "setup works over the USB link"

link_down
set_state none
out=$(myrio usb 2>&1)
assert_contains "$out" "USB link is up, but no myRIO is plugged in" "myrio usb says when no board is plugged in"

# A board at another address (Wi-Fi): messages don't talk about USB.
out=$(MYRIO_HOST=192.0.2.1 myrio run hello-world 2>&1)
assert_contains "$out" "connected to the network" "a board at another address: the message is about the network"
assert_not_contains "$out" "USB" "a board at another address: the message doesn't mention USB"
