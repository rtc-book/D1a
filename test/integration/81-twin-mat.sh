# The mark in the .mat files that a program writes on the T1a twin: the string
# variable simulated_by. Files that the run didn't write stay as they are.
. /test/lib.sh
export MYRIO_HOST=192.0.2.1 MYRIO_TARGET=twin T1A_UNPACED=1
mark=/opt/d1a/libexec/d1a-mark-mat
# vars FILE: its variables, as SciPy reads them.
vars() {
  python -c '
import sys, scipy.io
d = scipy.io.loadmat(sys.argv[1])
print(*(f"{k}={d[k].ravel().tolist()}" for k in sorted(d) if k[0] != "_"))' "$1" 2>&1
}
marked="myName=['A Student'] simulated_by=['T1a twin'] x=[1.0, 2.0, 3.0]"
# make_mat FILE [VARIABLE VALUE]: a whole file that isn't from this run.
make_mat() {
  python -c '
import sys, scipy.io
d = {"x": [1.0, 2.0, 3.0]}
if len(sys.argv) > 2: d[sys.argv[2]] = sys.argv[3]
scipy.io.savemat(sys.argv[1], d)' "$@"
}
same() { cmp -s "$1" "$2" && pass "$3" || fail "$3" "$(vars "$1")"; }

# A run to the end.
make_mat twin-mat/old.mat; cp twin-mat/old.mat /tmp/old.mat
echo '500 key 1' > /tmp/key
out=$(T1A_SCRIPT=/tmp/key timeout 60 myrio run twin-mat 2>&1); status=$?
[ $status -eq 0 ] && pass "the run's status is the program's" || fail "the run's status is the program's" "exit $status: $out"
assert_contains "$(vars "twin-mat/run 1.mat")" "$marked" "a file with a space in its name is marked"
assert_contains "$(vars twin-mat/second.mat)" "$marked" "so is the second one, and its other variables are as they were"
assert_contains "$(python -c 'import rtcbook; print(rtcbook.loadmat("twin-mat/second.mat").simulated_by)' 2>&1)" "T1a twin" "rtcbook.loadmat reads the mark"
same twin-mat/old.mat /tmp/old.mat "a file from before the run isn't touched"
cp twin-mat/second.mat /tmp/second.mat
T1A_SCRIPT=/tmp/key timeout 60 myrio run twin-mat >/dev/null 2>&1
same twin-mat/second.mat /tmp/second.mat "another run writes the same file"

# Ctrl-C after the first file.
rm -f twin-mat/*.mat
perl -e '$SIG{INT} = "DEFAULT"; exec @ARGV' myrio run twin-mat >/tmp/int.log 2>&1 &
run_pid=$!
for _ in $(seq 100); do grep -q "waiting for a key" /tmp/int.log && break; sleep 0.1; done
kill -INT "$(cat build/current.pid)"
wait "$run_pid"; status=$?
[ $status -eq 130 ] && pass "Ctrl-C gives 130" || fail "Ctrl-C gives 130" "exit $status: $(cat /tmp/int.log)"
assert_contains "$(vars "twin-mat/run 1.mat")" "$marked" "a file written before Ctrl-C is marked"

# The debugger.
rm -f twin-mat/*.mat
export T1A_SCRIPT=/tmp/key
if start_debug twin-mat /tmp/debug.log; then
  timeout 45 gdb-multiarch -batch -ex "target remote 127.0.0.1:2345" -ex continue build/current >/tmp/gdb.log 2>&1
  wait_gone "$debug_pid" 15 || kill "$debug_pid"
  assert_contains "$(vars twin-mat/second.mat)" "$marked" "a file written under the debugger is marked"
else fail "debug starts the program" "$(cat /tmp/debug.log)"; fi
unset T1A_SCRIPT

# Files that aren't marked, by the command itself.
d=/tmp/made; mkdir -p "$d/keep" "$d/sub"
make_mat $d/before.mat; touch -d '1 minute ago' $d/before.mat
touch -d '30 seconds ago' /tmp/since
make_mat $d/whole.mat
head -c 190 $d/whole.mat > $d/cut.mat
make_mat $d/has.mat simulated_by someone
make_mat $d/sub/below.mat
echo "not a data file" > $d/text.mat
: > $d/empty.mat
make_mat $d/readonly.mat; chmod 444 $d/readonly.mat
cp -p $d/*.mat $d/keep/; cp $d/sub/below.mat $d/keep/
out=$($mark $d /tmp/since 2>&1); status=$?
[ $status -eq 0 ] && pass "marking never fails a run" || fail "marking never fails a run" "exit $status: $out"
assert_contains "$(vars $d/whole.mat)" "simulated_by=['T1a twin'] x=[1.0, 2.0, 3.0]" "a whole file is marked"
same $d/before.mat $d/keep/before.mat "an older file isn't touched"
same $d/cut.mat $d/keep/cut.mat "a file that was cut short isn't touched"
same $d/has.mat $d/keep/has.mat "a file that has the variable isn't given another"
same $d/text.mat $d/keep/text.mat "a file that isn't a data file isn't touched"
same $d/empty.mat $d/keep/empty.mat "nor is an empty one"
same $d/sub/below.mat $d/keep/below.mat "nor is one in a folder below"
same $d/readonly.mat $d/keep/readonly.mat "a file that can't be written stays as it is"
assert_contains "$out" "myrio: couldn't mark readonly.mat as the twin's" "and a message says so"
[ "$(wc -l <<<"$out")" = 1 ] && pass "there are no other messages" || fail "there are no other messages" "$out"
out=$($mark /tmp/none /tmp/since 2>&1); [ $? -eq 0 ] && pass "a folder that's gone is no error" || fail "a folder that's gone is no error" "$out"
