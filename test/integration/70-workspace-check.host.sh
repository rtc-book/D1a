# Runs on the host: test/workspace-check.sh, which checks a student workspace
# such as T1D1-workspace against the image. Here, workspaces that have only
# the workspace's devcontainer.json, each naming a tag of the image. With
# D1A_IMAGE a published image, ghcr.io/rtc-book/d1a:TAG, as in the release
# checklist, devcontainer.json must name that image. Those runs have no
# Docker (DOCKER_HOST names no daemon), so nothing is pulled and the checks
# that need the image fail; only the devcontainer.json lines are looked at.
# The default image, d1a:test, is built from image/ as test/run.sh does.
. test/lib.sh

base=$D1A_TEST_WS.ws
rm -rf "$base"
nodocker=unix:///nonexistent/docker.sock

# ws TAG: make a workspace whose devcontainer.json names
# ghcr.io/rtc-book/d1a:TAG, and print its folder.
ws() {
  local w=$base/$1
  mkdir -p "$w/.devcontainer" && git init -q "$w"
  cat > "$w/.devcontainer/devcontainer.json" <<EOF
{
  // The D1a.2 development container for the myRIO (target T1a).
  "name": "D1a myRIO",
  "image": "ghcr.io/rtc-book/d1a:$1",
  "remoteUser": "student",
  "runArgs": [
    "--cap-add=NET_ADMIN",
    "--device=/dev/net/tun",
    "--add-host=host.docker.internal:host-gateway"
  ],
  "mounts": ["source=rtcbook-config,target=/home/student/.config,type=volume"],
  "containerEnv": {
    "D1A_WORKSPACE": "\${containerWorkspaceFolder}"
  },
  "postStartCommand": "rtcbook update --start",
  "customizations": {
    "vscode": {
      "extensions": ["ms-vscode.cpptools", "rtc-book.d1a-link", "ms-python.python", "ms-toolsai.jupyter"],
      "settings": {
        "python.defaultInterpreterPath": "/opt/d1a/python/bin/python",
        "python.useEnvironmentsExtension": false
      }
    }
  }
}
EOF
  echo "$w"
}

# A release's image that the workspace names.
w=$(ws 2.3)
out=$(DOCKER_HOST=$nodocker D1A_IMAGE=ghcr.io/rtc-book/d1a:2.3 test/workspace-check.sh "$w" 2>&1)
assert_contains "$out" "ok   devcontainer.json names D1A_IMAGE, ghcr.io/rtc-book/d1a:2.3" \
  "with D1A_IMAGE ghcr.io/rtc-book/d1a:2.3, a workspace that names it passes the image check"
assert_not_contains "$out" "FAIL devcontainer.json" "and the other devcontainer.json checks"

# A workspace that names another tag than the image the check runs with.
w=$(ws 2.30)
out=$(DOCKER_HOST=$nodocker D1A_IMAGE=ghcr.io/rtc-book/d1a:2.3 test/workspace-check.sh "$w" 2>&1); status=$?
[ $status -eq 1 ] && grep -qxF "FAIL devcontainer.json names ghcr.io/rtc-book/d1a:2.30, and D1A_IMAGE is ghcr.io/rtc-book/d1a:2.3" <<<"$out" \
  && grep -qxF "workspace check: FAIL" <<<"$out" \
  && pass "a workspace that names ghcr.io/rtc-book/d1a:2.30 fails the check with ghcr.io/rtc-book/d1a:2.3, naming both" \
  || fail "a workspace that names ghcr.io/rtc-book/d1a:2.30 fails the check with ghcr.io/rtc-book/d1a:2.3, naming both" "exit $status: $out"
out=$(python3 test/workspace-check/config.py "$w" ghcr.io/rtc-book/d1a:2.3 2>&1); status=$?
[ $status -eq 1 ] && grep -qxF "FAIL devcontainer.json names ghcr.io/rtc-book/d1a:2.30, and D1A_IMAGE is ghcr.io/rtc-book/d1a:2.3" <<<"$out" \
  && pass "config.py, given the image, fails the same way" || fail "config.py, given the image, fails the same way" "exit $status: $out"

# The default image, d1a:test, built here: the workspace as it is names :2,
# and a release names :2.N. Neither is compared with d1a:test.
for tag in 2 2.3; do
  w=$(ws "$tag")
  out=$(env -u D1A_IMAGE test/workspace-check.sh "$w" 2>&1)
  grep -qxF "ok   devcontainer.json uses ghcr.io/rtc-book/d1a" <<<"$out" && ! grep -qF "FAIL devcontainer.json" <<<"$out" \
    && ! grep -qF "devcontainer.json names" <<<"$out" \
    && pass "with the default image, d1a:test, a workspace that names :$tag passes the devcontainer.json checks" \
    || fail "with the default image, d1a:test, a workspace that names :$tag passes the devcontainer.json checks" "$out"
done
# Python: the extensions, the interpreter and the requirements file.
w=$(ws 2.3)
dcj=$w/.devcontainer/devcontainer.json
out=$(python3 test/workspace-check/config.py "$w" 2>&1)
assert_contains "$out" "ok   devcontainer.json installs the C/C++, D1a Link, Python and Jupyter extensions" "a workspace with the Python and Jupyter extensions passes that check"
assert_contains "$out" "ok   devcontainer.json's Python is /opt/d1a/python/bin/python" "and the interpreter check"
assert_contains "$out" "ok   devcontainer.json turns off the Python Environments extension" "and the Environments extension check"
assert_contains "$out" "image-path /opt/d1a/python/bin/python" "and names the interpreter as a path the image must have"
assert_not_contains "$out" "python-requirements.txt" "with no python-requirements.txt, nothing is said about it"

w=$(ws nopyext)
sed -i.bak -e 's/, "ms-python.python", "ms-toolsai.jupyter"//' "$w/.devcontainer/devcontainer.json"
out=$(python3 test/workspace-check/config.py "$w" 2>&1)
assert_contains "$out" "FAIL devcontainer.json installs the C/C++, D1a Link, Python and Jupyter extensions" "a workspace without the Python extensions fails the extensions check"

w=$(ws nopyset)
python3 - "$w/.devcontainer/devcontainer.json" <<'PY'
import re, sys
p = sys.argv[1]
t = open(p).read()
t = re.sub(r',\n      "settings": \{.*?\}', '', t, flags=re.S)
open(p, 'w').write(t)
PY
out=$(python3 test/workspace-check/config.py "$w" 2>&1)
assert_contains "$out" "FAIL devcontainer.json's Python is /opt/d1a/python/bin/python" "a workspace without the settings fails the interpreter check"
assert_contains "$out" "FAIL devcontainer.json turns off the Python Environments extension" "and the Environments extension check"

w=$(ws pyreq)
printf '# The course packages\r\n\r\nrtcbook==0.1.0\r\n' > "$w/.devcontainer/python-requirements.txt"
out=$(python3 test/workspace-check/config.py "$w" 2>&1)
assert_contains "$out" "ok   python-requirements.txt pins each package with ==" "a python-requirements.txt with CRLF endings, a comment, a blank line and rtcbook==0.1.0 passes"

printf 'rtcbook==0.1.0\nrtcbook>=0.1\n' > "$w/.devcontainer/python-requirements.txt"
out=$(python3 test/workspace-check/config.py "$w" 2>&1)
assert_contains "$out" "FAIL python-requirements.txt pins each package with ==: rtcbook>=0.1 isn't name==version" "a python-requirements.txt line rtcbook>=0.1 fails, naming the line"
# Python: the extensions, the interpreter and the requirements file.
w=$(ws 2.3)
dcj=$w/.devcontainer/devcontainer.json
out=$(python3 test/workspace-check/config.py "$w" 2>&1)
assert_contains "$out" "ok   devcontainer.json installs the C/C++, D1a Link, Python and Jupyter extensions" "a workspace with the Python and Jupyter extensions passes that check"
assert_contains "$out" "ok   devcontainer.json's Python is /opt/d1a/python/bin/python" "and the interpreter check"
assert_contains "$out" "ok   devcontainer.json turns off the Python Environments extension" "and the Environments extension check"
assert_contains "$out" "image-path /opt/d1a/python/bin/python" "and names the interpreter as a path the image must have"
assert_not_contains "$out" "python-requirements.txt" "with no python-requirements.txt, nothing is said about it"

w=$(ws nopyext)
sed -i.bak -e 's/, "ms-python.python", "ms-toolsai.jupyter"//' "$w/.devcontainer/devcontainer.json"
out=$(python3 test/workspace-check/config.py "$w" 2>&1)
assert_contains "$out" "FAIL devcontainer.json installs the C/C++, D1a Link, Python and Jupyter extensions" "a workspace without the Python extensions fails the extensions check"

w=$(ws nopyset)
python3 - "$w/.devcontainer/devcontainer.json" <<'PY'
import re, sys
p = sys.argv[1]
t = open(p).read()
t = re.sub(r',\n      "settings": \{.*?\}', '', t, flags=re.S)
open(p, 'w').write(t)
PY
out=$(python3 test/workspace-check/config.py "$w" 2>&1)
assert_contains "$out" "FAIL devcontainer.json's Python is /opt/d1a/python/bin/python" "a workspace without the settings fails the interpreter check"
assert_contains "$out" "FAIL devcontainer.json turns off the Python Environments extension" "and the Environments extension check"

w=$(ws pyreq)
printf '# The course packages\r\n\r\nrtcbook==0.1.0\r\n' > "$w/.devcontainer/python-requirements.txt"
out=$(python3 test/workspace-check/config.py "$w" 2>&1)
assert_contains "$out" "ok   python-requirements.txt pins each package with ==" "a python-requirements.txt with CRLF endings, a comment, a blank line and rtcbook==0.1.0 passes"

printf 'rtcbook==0.1.0\nrtcbook>=0.1\n' > "$w/.devcontainer/python-requirements.txt"
out=$(python3 test/workspace-check/config.py "$w" 2>&1)
assert_contains "$out" "FAIL python-requirements.txt pins each package with ==: rtcbook>=0.1 isn't name==version" "a python-requirements.txt line rtcbook>=0.1 fails, naming the line"
rm -rf "$base"
