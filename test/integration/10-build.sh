# myrio build: finds the workspace and the lab, and builds a program for the myRIO.
. /test/lib.sh

out=$(myrio build hello-world/main.c 2>&1)
assert_file hello-world/build/hello-world "build from a file makes build/<lab>"
header=$(readelf -h -A hello-world/build/hello-world 2>&1)
assert_contains "$header" "Version5 EABI, soft-float ABI" "program uses the soft-float calling convention"
assert_contains "$header" "Tag_FP_arch: VFPv3" "program uses VFPv3"
assert_contains "$header" "Type:                              EXEC" "program isn't position-independent"
assert_contains "$(readelf -l hello-world/build/hello-world 2>&1)" "/lib/ld-linux.so.3" "program uses the board's loader"

sum_file=$(md5sum < hello-world/build/hello-world 2>/dev/null)
rm -rf hello-world/build
myrio build hello-world >/dev/null 2>&1
sum_dir=$(md5sum < hello-world/build/hello-world 2>/dev/null)
if [ -n "$sum_file" ] && [ "$sum_file" = "$sum_dir" ]; then pass "build from the lab folder makes the same program"
else fail "build from the lab folder makes the same program"; fi

rm -rf hello-world/build
out=$(cd hello-world && myrio build 2>&1)
assert_file hello-world/build/hello-world "build with no path uses the current folder"

rm -rf hello-world/build
out=$(env -u D1A_WORKSPACE myrio build hello-world/main.c 2>&1)
assert_file hello-world/build/hello-world "without D1A_WORKSPACE, the folder with .devcontainer is the workspace"

out=$(myrio build C_Support/MyRio.c 2>&1); status=$?
assert_contains "$out" "isn't inside a lab folder" "a file outside any lab is refused"
[ $status -ne 0 ] && pass "refusal exits non-zero" || fail "refusal exits non-zero" "$out"

mkdir -p /tmp/stray && cp hello-world/main.c hello-world/Makefile /tmp/stray/
out=$(myrio build /tmp/stray/main.c 2>&1)
assert_contains "$out" "isn't inside a lab folder" "a lab outside the workspace is refused"

cp -R hello-world lab-4x && rm -rf lab-4x/build && echo 'int broken = ;' >> lab-4x/main.c
out=$(myrio build lab-4x 2>&1); status=$?
if grep -Eq '^/workspaces/w/lab-4x/main.c:[0-9]+:[0-9]+: error: ' <<<"$out"; then
  pass "compile errors name the file by its full path"
else fail "compile errors name the file by its full path" "$out"; fi
[ $status -ne 0 ] && pass "a compile error exits non-zero" || fail "a compile error exits non-zero" "$out"

# The book has students declare `NiFpga_Session myrio_session;` above main(),
# as C_Support/MyRio.c does too. The old toolchain linked the two as one
# variable; GCC 10 and later refuse it unless built with -fcommon.
cp -R hello-world lab4-session && rm -rf lab4-session/build
printf '#include "MyRio.h"\nNiFpga_Session myrio_session;\n' > lab4-session/session.c
out=$(myrio build lab4-session 2>&1)
assert_file lab4-session/build/lab4-session "a lab that declares myrio_session, as the book says, builds"

rm -rf hello-world/build
out=$(make -C hello-world 2>&1)
assert_file hello-world/build/hello-world "make in a lab folder builds with D1A_WORKSPACE"

rm -rf hello-world/build
out=$(env -u D1A_WORKSPACE make -C hello-world 2>&1)
assert_file hello-world/build/hello-world "make in a lab folder builds without D1A_WORKSPACE"

# On Linux the workspace is on a case-sensitive file system, and NI's
# C_Support/MyRio.c includes "myRIO.h". The container's own file system is
# case-sensitive on every host.
mkdir -p /tmp/case && cp -R /workspaces/w/. /tmp/case/ && rm -rf /tmp/case/hello-world/build
out=$(D1A_WORKSPACE=/tmp/case myrio build /tmp/case/hello-world 2>&1)
assert_file /tmp/case/hello-world/build/hello-world "builds on a case-sensitive file system"

rm -rf hello-world/build
out=$(NAME=other myrio build hello-world 2>&1)
assert_file hello-world/build/hello-world "NAME in the environment doesn't rename the program"

out=$(myrio build sandbox 2>&1)
assert_contains "$(file sandbox/build/sandbox 2>&1; readelf -h sandbox/build/sandbox 2>&1)" "$(case $(uname -m) in x86_64) echo X86-64;; aarch64) echo AArch64;; esac)" "a sandbox is built for this computer's processor"
