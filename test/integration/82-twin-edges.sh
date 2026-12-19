# Edges on a digital input while an interrupt waits for its acknowledgment: the
# twin keeps as many as the myRIO does. The numbers are from a board, 2026-12-18:
# it keeps 130 more while one is held, and drops the rest.
. /test/lib.sh
export MYRIO_HOST=192.0.2.1 MYRIO_TARGET=twin T1A_UNPACED=1
out=$(timeout 120 myrio run twin-edges 2>&1); status=$?
[ $status -eq 0 ] && pass "the program ends" || fail "the program ends" "exit $status: $out"
for want in "1: interrupts 1" "2: interrupts 2" "5: interrupts 5" "130: interrupts 130" \
            "131: interrupts 131" "132: interrupts 131" "200: interrupts 131"; do
  grep -qx "falling edges $want" <<<"$out" && pass "falling edges $want" || fail "falling edges $want" "$(grep "^falling edges ${want%%:*}:" <<<"$out")"
done
assert_contains "$out" "the thread ends: interrupts 1" "a thread that ends acknowledges one"
grep -qx "registered again: interrupts 9" <<<"$out" && pass "the other 9 come when it's registered again" || fail "the other 9 come when it's registered again" "$(grep '^registered again' <<<"$out")"
grep -qx "both edges of 4 pulses: interrupts 8" <<<"$out" && pass "both edges of 4 pulses are 8 interrupts" || fail "both edges of 4 pulses are 8 interrupts" "$(grep '^both edges' <<<"$out")"
