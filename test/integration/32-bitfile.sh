# The FPGA bitfile: NI's C support opens it at
# /var/local/natinst/bitfiles/NiFpga_MyRio1900Fpga60.lvbitx on the board. A
# run copies the workspace's C_Support copy there when it's missing or
# different. (The fixture workspace has no bitfile; the test makes one.)
. /test/lib.sh

board_file=/var/local/natinst/bitfiles/NiFpga_MyRio1900Fpga60.lvbitx
on_board 'rm -rf /var/local/natinst/bitfiles'

out=$(myrio run hello-world 2>&1)
assert_not_contains "$out" "bitfile" "without a bitfile in C_Support, run doesn't copy one"

printf 'bitfile one\n' > C_Support/NiFpga_MyRio1900Fpga60.lvbitx
out=$(myrio run hello-world 2>&1)
assert_contains "$out" "myrio: copying the FPGA bitfile NiFpga_MyRio1900Fpga60.lvbitx to the board" "run copies the bitfile when the board has none"
assert_contains "$out" "Here" "and runs the program"
[ "$(on_board "cat $board_file" 2>&1)" = "bitfile one" ] && pass "the board has the bitfile" \
  || fail "the board has the bitfile" "$(on_board "ls -l /var/local/natinst/bitfiles" 2>&1)"

out=$(myrio run hello-world 2>&1)
assert_not_contains "$out" "bitfile" "run doesn't copy it again"

printf 'bitfile two\n' > C_Support/NiFpga_MyRio1900Fpga60.lvbitx
start_debug hello-world /tmp/debug.log
assert_contains "$(cat /tmp/debug.log)" "myrio: copying the FPGA bitfile" "debug copies a changed bitfile"
myrio stop >/dev/null 2>&1; wait_gone "$debug_pid" 10
[ "$(on_board "cat $board_file" 2>&1)" = "bitfile two" ] && pass "the board has the new bitfile" \
  || fail "the board has the new bitfile" "$(on_board "cat $board_file" 2>&1)"

out=$(myrio run sandbox 2>&1)
assert_not_contains "$out" "bitfile" "a sandbox doesn't copy the bitfile"
