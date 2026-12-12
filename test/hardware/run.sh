#!/usr/bin/env bash
# Checks D1a.2 on a real myRIO. Needs the board on USB and, without NI's
# driver, the USB link running on this computer.
#
# usage: test/hardware/run.sh
#
# Set MYRIO_HOST if the board isn't at 172.22.11.2 (for example over Wi-Fi).
# The FPGA bitfile is checked with BITFILE, by default the T1D1-workspace's
# next to this repository, if it's there.
set -uo pipefail
cd "$(dirname "$0")/../.."

docker build -q -t d1a:test image >/dev/null || exit 1
work=test/.work/hardware
rm -rf "$work"
mkdir -p "$work"
cp -R test/workspace/. "$work/"
bitfile=${BITFILE:-../T1D1-workspace/C_Support/NiFpga_MyRio1900Fpga60.lvbitx}
[ -f "$bitfile" ] && cp "$bitfile" "$work/C_Support/NiFpga_MyRio1900Fpga60.lvbitx"
chmod -R a+rwX "$work"
docker run --rm --cap-add NET_ADMIN --device /dev/net/tun \
  --add-host host.docker.internal:host-gateway \
  -v "$PWD/$work:/workspaces/w" -v "$PWD/test:/test:ro" -w /workspaces/w \
  -e D1A_WORKSPACE=/workspaces/w -e MYRIO_HOST="${MYRIO_HOST:-172.22.11.2}" \
  d1a:test bash /test/hardware/check.sh
