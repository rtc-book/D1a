#!/usr/bin/env bash
# Checks the contents of a D1a image.
# usage: test/image-smoke.sh IMAGE
set -uo pipefail
image=${1:?usage: test/image-smoke.sh IMAGE}

docker run --rm -i "$image" bash -s <<'CHECKS'
failed=0
check() {  # check NAME COMMAND...
  local name=$1; shift
  if "$@" >/dev/null 2>&1; then echo "ok   $name"; else echo "FAIL $name"; failed=1; fi
}
check "compiler is GCC 12"          bash -c 'arm-linux-gnueabi-gcc --version | grep -q " 12\."'
check "debugger is GDB 13"          bash -c 'gdb-multiarch --version | grep -q " 13\."'
check "gdbserver is ARM"            bash -c 'readelf -h /opt/d1a/gdbserver/gdbserver | grep -q "Machine:.*ARM"'
check "gdbserver is static"         bash -c 'readelf -l /opt/d1a/gdbserver/gdbserver > /tmp/l && ! grep -q INTERP /tmp/l'
check "sysroot has glibc 2.23"      test -f /opt/nilrt-sysroot/lib/libc-2.23.so
check "myrio is on PATH"            bash -c '[ "$(command -v myrio)" = /opt/d1a/bin/myrio ]'
check "rtcbook is on PATH"          bash -c '[ "$(command -v rtcbook)" = /opt/d1a/bin/rtcbook ]'
check "build rules are installed"   test -f /opt/d1a/make/lab.mk
check "user is UID 1000"            bash -c '[ "$(id -u)" = 1000 ]'
check "sudo needs no password"      sudo -n true
check "socat is installed"          socat -V
check "ip is installed"             ip -V
check "cross compiler builds for the board" bash -c 'echo "int main(void){return 0;}" > /tmp/b.c && arm-linux-gnueabi-gcc --sysroot=/opt/nilrt-sysroot -o /tmp/b /tmp/b.c && readelf -h /tmp/b | grep -q "Machine:.*ARM"'
check "sandbox rules are installed" test -f /opt/d1a/make/sandbox.mk
check "native compiler builds a program that runs" bash -c 'echo "int main(void){return 7;}" > /tmp/n.c && gcc -o /tmp/n /tmp/n.c; /tmp/n; [ $? = 7 ]'
check "gdbserver for sandboxes is installed" gdbserver --version
exit $failed
CHECKS
