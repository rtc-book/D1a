# Runs in the image's twin stage: see run.sh.
set -uo pipefail
twin=/opt/d1a/twin
failed=0
bad() { echo "FAIL $*"; failed=1; }
mkdir /tmp/t && cd /tmp/t || exit 1

if [ $# -eq 0 ]; then
  echo "== the model"
  gcc -O2 -ffp-contract=off -Wall -Wextra -Werror -I/twin -o model /test/model.c /twin/t1a.c -lm -lpthread && ./model || failed=1
fi

arm-linux-gnueabi-gcc --sysroot=/opt/nilrt-sysroot -march=armv7-a -mfpu=vfpv3 -mfloat-abi=softfp -g -O0 -Wall -Werror \
  -I/twin/stand-ins -o clock /test/clock/clock.c -lpthread -lrt || exit 1

# once CASE NAME [VARIABLE=VALUE...]: run a case on a T1a of its own. Its output
# goes to NAME.out, its register accesses to NAME.trace and the clock's words to NAME.err.
once() {
  local case=$1 to=$2; shift 2
  # The input case's line comes after 30 ms, then the end of the input.
  { [ "$case" != input ] || { sleep 0.03; echo hello; sleep 0.03; }; } |
    timeout 20 env -i "T1A_SHM=/dev/shm/$to" "T1A_TRACE=$to.trace" T1A_STATS=1 T1A_EPOCH=1800000000 "$@" \
      $twin/qemu-arm -U T1A_SHM,T1A_TRACE,T1A_STATS,T1A_EPOCH,T1A_UNPACED -cpu cortex-a9 -L /opt/nilrt-sysroot \
      -plugin $twin/clock.so ./clock "$case" >"$to.out" 2>"$to.err"
  echo "exit $?" >>"$to.out"
  rm -f "/dev/shm/$to"
}

cases=("$@")
[ $# -gt 0 ] || cases=(sleeps periods computing interrupts locks sharing signals input processes ending
  limits crowd interrupted files priorities leaving sharedmem nothing undisturbed listening)
for c in "${cases[@]}"; do
  echo "== clock: $c"
  once "$c" first T1A_UNPACED=1
  cat first.out
  [ "$(tail -n 1 first.out)" = "exit 0" ] || { bad "$c"; cat first.err; }
  grep -q ', 0 out of order' first.err || { bad "$c: events out of order"; cat first.err; }
  # The same again: as fast as possible, in real time, and in real time with
  # six busy programs for each processor, where board time falls behind and
  # threads are held up in the middle of anything.
  for how in fast fast real real busy busy busy busy busy busy; do
    pids=()
    if [ $how = busy ]; then for _ in $(seq $((6 * $(nproc)))); do (while :; do :; done) & pids+=($!); done; fi
    if [ $how = fast ]; then once "$c" again T1A_UNPACED=1; else once "$c" again; fi
    [ ${#pids[@]} -eq 0 ] || { kill "${pids[@]}"; wait "${pids[@]}" 2>/dev/null; }
    # Input and child processes take time of the computer's, so only the checks must pass.
    if [[ " input processes sharedmem " == *" $c "* ]]; then
      [ "$(tail -n 1 again.out)" = "exit 0" ] || { bad "$c ($how)"; cat again.out again.err; }
    else
      cmp -s first.out again.out || { bad "$c ($how): another result"; diff first.out again.out; }
      cmp -s first.trace again.trace || bad "$c ($how): other register accesses"
    fi
    grep -q ', 0 out of order' again.err || { bad "$c ($how): events out of order"; cat again.err; }
    echo "   $how: $(grep -o 'board.*' again.err)"
  done
done
[ $failed = 0 ] && echo "== all passed" || echo "== failed"
exit $failed
