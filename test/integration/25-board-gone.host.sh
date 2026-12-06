# Runs on the host, not in the container: it pauses the stand-in board.
# The board stops answering during myrio run: myrio ends within 15 s and says why.
. test/lib.sh

dev=d1a-test-dev
docker rm -f "$dev" >/dev/null 2>&1
docker run -d --name "$dev" --network "$D1A_TEST_NET" -v "$D1A_TEST_WS:/workspaces/w" -w /workspaces/w \
  -e MYRIO_HOST=board -e D1A_WORKSPACE=/workspaces/w d1a:test myrio run sleeper >/dev/null

for _ in $(seq 150); do docker logs "$dev" 2>&1 | grep -q sleeping && break; sleep 0.2; done
docker pause "$D1A_TEST_BOARD" >/dev/null
start=$(date +%s)
while [ "$(docker inspect -f '{{.State.Running}}' "$dev")" = true ] && [ $(($(date +%s) - start)) -lt 25 ]; do sleep 0.5; done
elapsed=$(($(date +%s) - start))
docker unpause "$D1A_TEST_BOARD" >/dev/null

out=$(docker logs "$dev" 2>&1)
[ "$elapsed" -le 15 ] && pass "run ends within 15 s when the board stops answering" \
  || fail "run ends within 15 s when the board stops answering" "took ${elapsed} s: $out"
assert_contains "$out" "lost the connection to the myRIO" "run says the connection was lost"
assert_not_contains "$out" "USB" "a board at another address: losing it isn't put down to USB"
docker rm -f "$dev" >/dev/null 2>&1
