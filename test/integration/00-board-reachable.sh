# The stand-in board accepts a login with the tools' SSH options.
. /test/lib.sh

out=$(on_board 'echo logged-in' 2>&1)
assert_contains "$out" logged-in "board reachable"
