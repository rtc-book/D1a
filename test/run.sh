#!/usr/bin/env bash
# Integration tests: the D1a image against a stand-in board (test/fake-myrio).
#
# usage: test/run.sh [TEST...]
#
# TEST is a file name in test/integration without .sh; the default is all of
# them. Each test runs in a fresh copy of test/workspace, in a d1a:test
# container on the network d1a-test, with a freshly started board named
# "board". Tests named *.host.sh run here on the host instead, with
# D1A_TEST_BOARD (the board's container), D1A_TEST_NET and D1A_TEST_WS (the
# workspace copy) set. Needs Docker, and a host that can run ARM programs
# under QEMU.
set -uo pipefail
cd "$(dirname "$0")/.."

net=d1a-test
board=d1a-test-board
work=test/.work

echo "== building d1a:test and fake-myrio:test"
docker build -q -t d1a:test image >/dev/null || exit 1
docker build -q -t fake-myrio:test -f test/fake-myrio/Dockerfile . >/dev/null || exit 1
docker network inspect "$net" >/dev/null 2>&1 || docker network create "$net" >/dev/null

start_board() {
  docker rm -f "$board" >/dev/null 2>&1
  docker run -d --name "$board" --network "$net" --network-alias board \
    --cap-add NET_ADMIN --device /dev/net/tun fake-myrio:test >/dev/null || return 1
  for _ in $(seq 50); do
    docker exec "$board" bash -c 'exec 3<>/dev/tcp/127.0.0.1/22' 2>/dev/null && return 0
    sleep 0.2
  done
  echo "board didn't start"; docker logs "$board"; return 1
}

# A fresh copy of the fixture workspace. a+rwX: the container's user (UID 1000)
# may differ from the one running this script.
fresh_workspace() {
  rm -rf "$work/$1"
  mkdir -p "$work/$1"
  cp -R test/workspace/. "$work/$1/"
  chmod -R a+rwX "$work/$1"
}

if [ $# -gt 0 ]; then tests=("$@"); else
  tests=(); for f in test/integration/*.sh; do t=${f##*/}; tests+=("${t%.sh}"); done
fi

failed=()
for t in "${tests[@]}"; do
  [ -f "test/integration/$t.sh" ] || { echo "no test named $t"; failed+=("$t"); continue; }
  echo "== $t"
  start_board || { failed+=("$t"); continue; }
  fresh_workspace "$t"
  if [[ $t == *.host ]]; then
    D1A_TEST_BOARD=$board D1A_TEST_NET=$net D1A_TEST_WS=$PWD/$work/$t \
      bash "test/integration/$t.sh" || failed+=("$t")
    continue
  fi
  docker run --rm --network "$net" --cap-add NET_ADMIN --device /dev/net/tun \
    -v "$PWD/$work/$t:/workspaces/w" -v "$PWD/test:/test:ro" -w /workspaces/w \
    -e MYRIO_HOST=board -e D1A_WORKSPACE=/workspaces/w \
    d1a:test bash "/test/integration/$t.sh" || failed+=("$t")
done
docker rm -f "$board" >/dev/null 2>&1

if [ ${#failed[@]} -gt 0 ]; then echo "== failed: ${failed[*]}"; exit 1; fi
echo "== all passed"
