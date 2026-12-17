# Runs on the host: myrio check on a board with NI's FPGA library but without
# NI-VISA, which the T1 library uses for the display. A lab program needs
# libvisa.so to start, so the check looks for it. The stand-in board has no
# FPGA library: this test gives it one whose functions all fail, so the check's
# program loads it and then can't open the FPGA, as on a board whose FPGA
# doesn't open.
. test/lib.sh

check() {
  docker run --rm --network "$D1A_TEST_NET" --cap-add NET_ADMIN --device /dev/net/tun \
    -v "$D1A_TEST_WS:/workspaces/w" -w /workspaces/w -e D1A_WORKSPACE=/workspaces/w \
    -e MYRIO_HOST=board d1a:test myrio check 2>&1
}

# The stand-in FPGA library: each function NiFpga.c looks up returns an error.
docker run --rm -v "$D1A_TEST_WS:/workspaces/w" -w /workspaces/w d1a:test bash -c '
  grep -o "\"NiFpgaDll_[A-Za-z0-9_]*\"" C_Support/NiFpga.c | tr -d "\"" | sort -u |
    sed "s/.*/int &(void) { return -52003; }/" > /tmp/stub.c &&
  mkdir -p .myrio && arm-linux-gnueabi-gcc -shared -fPIC -nostdlib -o .myrio/stub-libNiFpga.so /tmp/stub.c' ||
  fail "the stand-in FPGA library builds"
docker cp "$D1A_TEST_WS/.myrio/stub-libNiFpga.so" "$D1A_TEST_BOARD:/usr/lib/libNiFpga.so"

out=$(check); status=$?
assert_contains "$out" "myrio: the myRIO's FPGA didn't open." "with NI-VISA, a board whose FPGA doesn't open fails the check at the FPGA"
assert_not_contains "$out" "NI-VISA" "and says nothing of NI-VISA"
[ $status -eq 1 ] && pass "and exits with 1" || fail "and exits with 1" "exit $status: $out"

docker exec "$D1A_TEST_BOARD" mv /usr/lib/libvisa.so /usr/lib/libvisa.so.away
out=$(check); status=$?
assert_contains "$out" "myrio: the myRIO at board doesn't have NI-VISA, which the display needs. To install it, see rtcbook.org/t1a-setup" \
  "without NI-VISA, the check says so"
assert_not_contains "$out" "visa: missing" "and doesn't show the program's own line"
assert_not_contains "$out" "is ready" "and doesn't call the board ready"
[ $status -eq 1 ] && pass "and exits with 1" || fail "and exits with 1" "exit $status: $out"

docker exec "$D1A_TEST_BOARD" mv /usr/lib/libNiFpga.so /usr/lib/libNiFpga.so.away
out=$(check); status=$?
assert_contains "$out" "myrio: the myRIO at board doesn't have NI's software for the myRIO." \
  "without NI-VISA or the FPGA library, the check says NI's software is missing"
assert_not_contains "$out" "NI-VISA" "and doesn't single out NI-VISA"
[ $status -eq 1 ] && pass "and exits with 1" || fail "and exits with 1" "exit $status: $out"

docker exec "$D1A_TEST_BOARD" mv /usr/lib/libvisa.so.away /usr/lib/libvisa.so
