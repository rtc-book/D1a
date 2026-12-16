#!/usr/bin/env bash
# Tests of the T1a twin: its model of the target system (model.c) and its clock
# (clock/clock.c, an ARM program that runs on it). Labs on the twin, through
# myrio, are tested in test/integration/80-twin.sh.
#
# usage: test/twin/run.sh [CASE...]
#
# CASE is one of clock.c's cases; the default is the model and all of them.
# Needs Docker. Runs in the image's twin stage, which has the compilers.
set -euo pipefail
cd "$(dirname "$0")/../.."
docker build -q --target twin -t d1a-twin:test image >/dev/null
exec docker run --rm -v "$PWD/test/twin:/test:ro" d1a-twin:test bash /test/inside.sh "$@"
