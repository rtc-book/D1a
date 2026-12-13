# myrio check: the link, NI's software on the board, its C library and the
# FPGA, in one step. The check's program is built in .myrio/check against the
# workspace's C_Support. The stand-in board has NI's C library (2.23) but not
# NI's FPGA library, so its FPGA session can't open.
. /test/lib.sh

myrio run hello-world >/dev/null 2>&1

out=$(myrio check 2>&1); status=$?
assert_contains "$out" "myrio: checking the myRIO at board" "check names the board it checks"
assert_contains "$out" "C library 2." "check shows the board's C library version"
assert_contains "$out" "myrio: the myRIO at board doesn't have NI's software for the myRIO. To install it, see rtcbook.org/t1a-setup" \
  "check finds that the board has no FPGA library"
[ $status -eq 1 ] && pass "check exits with 1" || fail "check exits with 1" "exit $status: $out"
assert_not_contains "$out" "is ready" "check doesn't call the board ready"
[ ! -e check ] && pass "check leaves no check folder in the workspace" || fail "check leaves no check folder in the workspace" "$(ls -la)"
assert_file .myrio/check/build/check "check builds its program in .myrio/check"
[ "$(cat build/current.lab 2>&1)" = hello-world ] && pass "check leaves the last lab as it was (build/current.lab)" \
  || fail "check leaves the last lab as it was (build/current.lab)" "$(cat build/current.lab 2>&1)"

# A C library older than 2.23: D1A_TEST_LIBC stands in for the version the
# board reports. 2.9 is older than 2.23, though it sorts after it as text.
out=$(D1A_TEST_LIBC=2.9 myrio check 2>&1); status=$?
assert_contains "$out" "myrio: the myRIO at board has C library 2.9, older than the 2.23 the programs are built for. Update its software, as rtcbook.org/t1a-setup says." \
  "check finds a C library older than 2.23"
[ $status -eq 1 ] && pass "and exits with 1" || fail "and exits with 1" "exit $status: $out"
assert_not_contains "$out" "NI's software" "and doesn't run the program"
