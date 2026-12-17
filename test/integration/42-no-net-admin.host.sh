# Runs on the host: a container started without NET_ADMIN (not from the
# workspace's devcontainer.json) can't make the link's network device.
. test/lib.sh

docker exec "$D1A_TEST_BOARD" sh -c 'echo ready:SMU1 > /tmp/link-state'
docker run --rm --name d1a-test-dev --network "$D1A_TEST_NET" --device /dev/net/tun \
  -v "$D1A_TEST_WS:/workspaces/w" -w /workspaces/w -e D1A_WORKSPACE=/workspaces/w \
  -e MYRIO_LINK=board:3922 d1a:test myrio usb >/tmp/d1a-no-net-admin.log 2>&1 &
pid=$!
wait "$pid"; status=$?
out=$(cat /tmp/d1a-no-net-admin.log)
assert_contains "$out" "click Dev Container in the lower-left corner of the window and choose Rebuild Container" "without NET_ADMIN, myrio says how to rebuild the container"
[ $status -ne 0 ] && pass "without NET_ADMIN, usb fails" || fail "without NET_ADMIN, usb fails" "$out"
docker exec "$D1A_TEST_BOARD" sh -c 'echo off > /tmp/link-state'
