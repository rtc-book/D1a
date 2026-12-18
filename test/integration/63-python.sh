# rtcbook update installs the Python packages that the course's
# .devcontainer/python-requirements.txt names. A directory of wheels in
# /tmp/wheels stands in for PyPI, and a bare repository in /tmp for the
# course's on GitHub.
. /test/lib.sh

# Two versions of rtc-probe, and rtc-probe-extra, as wheels (the environment
# has no wheel package to build them with).
mkwheel() { # NAME VERSION
  mkdir -p /tmp/wheels
  /opt/d1a/python/bin/python - "$1" "$2" <<'PY'
import sys, zipfile
name, version = sys.argv[1:]
mod = name.replace("-", "_")
info = f"{mod}-{version}.dist-info"
with zipfile.ZipFile(f"/tmp/wheels/{mod}-{version}-py3-none-any.whl", "w") as z:
    z.writestr(f"{mod}/__init__.py", "")
    z.writestr(f"{info}/METADATA", f"Metadata-Version: 2.1\nName: {name}\nVersion: {version}\n")
    z.writestr(f"{info}/WHEEL", "Wheel-Version: 1.0\nGenerator: test\nRoot-Is-Purelib: true\nTag: py3-none-any\n")
    z.writestr(f"{info}/RECORD", "")
PY
}
mkwheel rtc-probe 1.0
mkwheel rtc-probe 2.0
mkwheel rtc-probe 1.0.0
mkwheel rtc-probe-extra 1.0
export PIP_NO_INDEX=1 PIP_FIND_LINKS=/tmp/wheels
py=/opt/d1a/python/bin/python
probe() { $py -c "import importlib.metadata as m; print(m.version('rtc-probe'))" 2>&1; }

src=/tmp/src course=/tmp/course.git ws=/tmp/ws req=.devcontainer/python-requirements.txt
git init -q -b main "$src"
mkdir -p "$src/.devcontainer"
printf '{"image":"d1a"}\n' > "$src/.devcontainer/devcontainer.json"
printf '%s\n' '/*' '!/.devcontainer/' > "$src/.gitignore"
git -C "$src" add -A && git -C "$src" -c user.name=course -c user.email=c@c commit -qm base
git clone -q --bare "$src" "$course"
git -C "$src" remote add origin "$course"
export RTCBOOK_REPO=$course RTCBOOK_BRANCH=main
# set_req TEXT: the course's python-requirements.txt, as published.
set_req() {
  printf "$1" > "$src/$req"
  git -C "$src" add -A && git -C "$src" -c user.name=course -c user.email=c@c commit -qm req && git -C "$src" push -q origin main
}

mkdir -p "$ws/.rtcbook"
printf 'repository=%s\nbranch=main\n' "$course" > "$ws/.rtcbook/source"
export D1A_WORKSPACE=$ws

# 1. No file.
out=$(rtcbook update --start 2>&1)
assert_not_contains "$out" "Python packages" "without python-requirements.txt, nothing is said about Python packages"

# 2. CRLF, a comment, a blank line.
set_req '# the course\r\n\r\nrtc-probe==1.0\r\n'
out=$(rtcbook update --start 2>&1); status=$?
assert_contains "$out" "rtcbook: installing the course's Python packages: rtc-probe 1.0" "a package the course names is installed"
[ "$(probe)" = 1.0 ] && [ $status -eq 0 ] && pass "at the version named" || fail "at the version named" "exit $status: $(probe)"

# 3a. 1.0.0 is 1.0.
/opt/d1a/python/bin/pip install -q --disable-pip-version-check --force-reinstall --no-deps /tmp/wheels/rtc_probe-1.0.0-py3-none-any.whl >/dev/null 2>&1
[ "$(probe)" = 1.0.0 ] || fail "1.0.0 is installed for the PEP 440 case" "$(probe)"
out=$(rtcbook update --start 2>&1)
assert_not_contains "$out" "installing" "1.0.0 is installed when the file says 1.0 (PEP 440)"

# 3. Again.
out=$(rtcbook update --start 2>&1)
assert_not_contains "$out" "installing" "at that version already, nothing is installed"

# 4. Another version.
set_req 'rtc-probe==2.0\n'
out=$(rtcbook update --start 2>&1)
assert_contains "$out" "installing the course's Python packages: rtc-probe 2.0" "another version is installed"
[ "$(probe)" = 2.0 ] && pass "and replaces the old one" || fail "and replaces the old one" "$(probe)"

# 5. The student's own package stays.
/opt/d1a/python/bin/pip install -q --disable-pip-version-check rtc-probe-extra >/dev/null 2>&1
set_req 'rtc-probe==1.0\n'
rtcbook update --start >/dev/null 2>&1
$py -c "import rtc_probe_extra" 2>/dev/null && pass "a package the student installed stays" || fail "a package the student installed stays"

# 6, 7. Not available.
set_req 'rtc-probe==3.0\n'
out=$(rtcbook update --start 2>&1); status=$?
assert_contains "$out" "rtcbook: couldn't install the course's Python packages. Python works with the ones the container has. Run rtcbook update to try again." "with --start, a package that can't be installed is said"
assert_contains "$out" "rtcbook: installing the course's Python packages: rtc-probe 3.0" "the installing line comes first"
[ $status -eq 0 ] && pass "and the exit status is 0" || fail "and the exit status is 0" "exit $status"
out=$(rtcbook update 2>&1 >/dev/null); status=$?
assert_contains "$out" "rtcbook: couldn't install the course's Python packages." "without --start, it says so on stderr"
assert_not_contains "$out" "Run rtcbook update to try again" "without --start, with pip's error instead of the advice"
assert_contains "$out" "rtc-probe==3.0" "and pip's error line is shown"
[ $status -eq 1 ] && pass "and the exit status is 1" || fail "and the exit status is 1" "exit $status"

# Two packages at once, with a BOM on the first line.
set_req '\xef\xbb\xbfrtc-probe==2.0\nrtc-probe-extra==1.0\n'
/opt/d1a/python/bin/pip uninstall -y -q rtc-probe-extra >/dev/null 2>&1
out=$(rtcbook update --start 2>&1)
assert_contains "$out" "installing the course's Python packages: rtc-probe 2.0, rtc-probe-extra 1.0" "two packages are joined with a comma, after a BOM"

# 8. A line without ==.
set_req 'rtc-probe>=1\nrtc-probe==2.0\n'
out=$(rtcbook update --start 2>&1)
assert_contains "$out" "rtcbook: .devcontainer/python-requirements.txt: ignoring the line 'rtc-probe>=1', which doesn't name a version with ==" "a line without == is ignored, with a message"
[ "$(probe)" = 2.0 ] && pass "and the others are installed" || fail "and the others are installed" "$(probe)"

# 9. Names compare the way pip's do.
set_req 'RTC_Probe==2.0\n'
out=$(rtcbook update --start 2>&1)
assert_not_contains "$out" "installing" "RTC_Probe is rtc-probe"

# 10. An environment that belongs to another user.
sudo -n chown -R root:root /opt/d1a/python
set_req 'rtc-probe==1.0\n'
out=$(rtcbook update --start 2>&1)
[ "$(probe)" = 1.0 ] && pass "an environment owned by root still gets the package" || fail "an environment owned by root still gets the package" "$out"
[ -z "$(find /opt/d1a/python ! -user "$(id -u)" | head -1)" ] && pass "and belongs to the user again" \
  || fail "and belongs to the user again" "$(find /opt/d1a/python ! -user "$(id -u)" | head -3)"
