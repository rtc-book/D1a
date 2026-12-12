# myrio address: the board's address, kept in .myrio/address, for a board on
# Wi-Fi. MYRIO_HOST, as the tests set it, comes first.
. /test/lib.sh

out=$(env -u MYRIO_HOST myrio address 2>&1)
assert_contains "$out" "myrio: the board's address is 172.22.11.2, over USB" "the address is USB's by default"

out=$(env -u MYRIO_HOST myrio address "$MYRIO_HOST" 2>&1)
assert_contains "$out" "myrio: the board's address is $MYRIO_HOST. To use USB again, run: myrio address usb" "address sets the board's address"
[ "$(cat .myrio/address 2>&1)" = "$MYRIO_HOST" ] && pass "it's kept in .myrio/address" || fail "it's kept in .myrio/address" "$(ls -la .myrio)"
out=$(env -u MYRIO_HOST myrio run hello-world 2>&1)
assert_contains "$out" "Here" "run uses the address"

out=$(env -u MYRIO_HOST myrio address 'not an address' 2>&1); status=$?
[ $status -ne 0 ] && pass "address refuses a name with spaces" || fail "address refuses a name with spaces" "$out"

out=$(env -u MYRIO_HOST myrio address usb 2>&1)
assert_contains "$out" "myrio: the board's address is 172.22.11.2, over USB" "address usb goes back to USB"
[ ! -e .myrio/address ] && pass "and removes .myrio/address" || fail "and removes .myrio/address"
