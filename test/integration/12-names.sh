# Lab and workspace folder names that make and the board's shell can't use
# (spaces, parentheses) are refused with a message that says how to rename.
. /test/lib.sh

cp -R hello-world "hello-world copy"
out=$(myrio build "hello-world copy/main.c" 2>&1); status=$?
assert_contains "$out" "myrio: the folder name \"hello-world copy\"" "a lab folder with a space is refused"
assert_contains "$out" "hello-world-copy" "the message suggests a name"
[ $status -ne 0 ] && pass "the build fails" || fail "the build fails" "$out"

cp -R hello-world "lab (1)"
out=$(myrio run "lab (1)" 2>&1)
assert_contains "$out" "myrio: the folder name \"lab (1)\"" "a lab folder with parentheses is refused"

cp -R /workspaces/w "/tmp/T1D1 workspace 2"
out=$(D1A_WORKSPACE="/tmp/T1D1 workspace 2" myrio build "/tmp/T1D1 workspace 2/hello-world" 2>&1)
assert_contains "$out" "myrio: the workspace folder's name \"T1D1 workspace 2\"" "a workspace folder with a space is refused"
assert_contains "$out" "T1D1-workspace-2" "the message suggests a name for the workspace"
