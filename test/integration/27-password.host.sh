# Runs on the host: gives the stand-in board's admin a password.
# myrio says the board has a password and how to set it up.
. test/lib.sh

docker exec "$D1A_TEST_BOARD" sh -c 'echo admin:secret | chpasswd'
out=$(docker run --rm --network "$D1A_TEST_NET" -v "$D1A_TEST_WS:/workspaces/w" -w /workspaces/w \
  -e MYRIO_HOST=board -e D1A_WORKSPACE=/workspaces/w d1a:test myrio run hello-world 2>&1)
assert_contains "$out" "myrio: the myRIO at board asks for a password." "a board with a password is named as such"
assert_contains "$out" "set up board" "the message names the set up task"
assert_not_contains "$out" "Check the USB cable" "a password isn't reported as a cable problem"

# myrio setup, typing the board's password, installs this computer's key;
# then runs log in with the key.
dev() { docker run --rm --network "$D1A_TEST_NET" -v "$D1A_TEST_WS:/workspaces/w" -w /workspaces/w \
  -e MYRIO_HOST=board -e D1A_WORKSPACE=/workspaces/w d1a:test "$@" 2>&1; }
out=$(dev bash -c 'printf "#!/bin/sh\necho secret\n" > /tmp/pw && chmod +x /tmp/pw && SSH_ASKPASS=/tmp/pw SSH_ASKPASS_REQUIRE=force myrio setup')
assert_contains "$out" "accepts this computer's key" "setup with the board's password installs this computer's key"
out=$(dev myrio run hello-world)
assert_contains "$out" "running hello-world" "after setup, programs run on a board with a password"
assert_not_contains "$out" "asks for a password" "after setup, the board doesn't ask for its password"
