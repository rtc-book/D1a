# Helpers for the integration tests in test/integration. Each test sources this
# file, runs in the fixture workspace (/workspaces/w) inside the D1a image, and
# reaches the stand-in board as $MYRIO_HOST. A summary prints when the test ends.
set -uo pipefail

_passed=0
_failed=0

pass() { echo "ok   $1"; _passed=$((_passed + 1)); }

# fail NAME [DETAIL]: DETAIL (such as a command's output) is shown indented.
fail() {
  echo "FAIL $1"
  [ $# -lt 2 ] || printf '%s\n' "$2" | tail -n 25 | sed 's/^/   | /'
  _failed=$((_failed + 1))
}

# assert_contains OUTPUT TEXT NAME
assert_contains() {
  if grep -qF -- "$2" <<<"$1"; then pass "$3"; else fail "$3" "$1"; fi
}

# assert_not_contains OUTPUT TEXT NAME
assert_not_contains() {
  if grep -qF -- "$2" <<<"$1"; then fail "$3" "$1"; else pass "$3"; fi
}

# assert_file FILE NAME
assert_file() {
  if [ -f "$1" ]; then pass "$2"; else fail "$2" "no file $1"; fi
}

# on_board COMMAND: run a shell command on the stand-in board as admin.
on_board() {
  SSH_ASKPASS=/bin/true SSH_ASKPASS_REQUIRE=force ssh -p "${MYRIO_SSH_PORT:-22}" \
    -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR \
    -o ConnectTimeout=5 -o NumberOfPasswordPrompts=1 "admin@$MYRIO_HOST" "$@"
}

# start_debug LAB LOG: myrio debug in the background, waiting for gdbserver.
start_debug() {
  myrio debug "$1" >"$2" 2>&1 &
  debug_pid=$!
  for _ in $(seq 150); do
    grep -q "Listening on port" "$2" && return 0
    kill -0 "$debug_pid" 2>/dev/null || return 1
    sleep 0.2
  done
  return 1
}
# wait_gone PID SECONDS: true if PID exits within SECONDS.
wait_gone() {
  for _ in $(seq $(($2 * 5))); do kill -0 "$1" 2>/dev/null || return 0; sleep 0.2; done
  return 1
}
_summary() {
  local status=$?
  if [ "$status" -ne 0 ] && [ "$_failed" -eq 0 ]; then
    fail "test script stopped early (exit $status)"
  fi
  echo "-- $_passed passed, $_failed failed"
  # An EXIT trap sets the script's status only through exit.
  if [ "$_failed" -eq 0 ]; then exit 0; else exit 1; fi
}
trap _summary EXIT
