#!/bin/bash
# test/twin/panel.sh: serves the twin's panel at http://127.0.0.1:4770/ from a
# container, for looking at the panel in a browser. It prints the container's
# name; `docker stop NAME` ends it. IMG chooses the image (default d1a:test),
# and PORT the port on this computer (default 4770, which VS Code may be using
# for a workspace's own panel).
# The container is on Docker's default network, where no board is, and its
# board address is one where nothing answers.
set -e
here=$(cd "$(dirname "$0")/.." && pwd)
ws=$(mktemp -d)
cp -R "$here/workspace/." "$ws/" && chmod -R a+rwX "$ws"
name=d1a-panel-$$
docker run -d --rm --name "$name" -p "127.0.0.1:${PORT:-4770}:4771" -e MYRIO_HOST=192.0.2.1 -e D1A_WORKSPACE=/workspaces/w \
  -v "$ws:/workspaces/w" -w /workspaces/w "${IMG:-d1a:test}" \
  bash -c 'socat TCP-LISTEN:4771,fork,reuseaddr TCP:127.0.0.1:4770 & myrio target twin && myrio run sleeper; sleep infinity' >/dev/null
echo "$name"
