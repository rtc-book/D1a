#!/usr/bin/env bash
# Builds the extension's package (VSIX) for one VS Code platform target, with
# only that platform's native USB module.
#
# usage: scripts/package.sh TARGET
#
# TARGET is darwin-arm64, darwin-x64, win32-x64, win32-arm64, linux-x64 or
# linux-arm64. Writes d1a-link-TARGET-VERSION.vsix in the extension folder.
set -euo pipefail
target=${1:?usage: scripts/package.sh TARGET}
case $target in
  darwin-arm64) os=darwin cpu=arm64 native=usb-darwin-arm64 ;;
  darwin-x64)   os=darwin cpu=x64   native=usb-darwin-x64 ;;
  win32-x64)    os=win32  cpu=x64   native=usb-win32-x64-msvc ;;
  win32-arm64)  os=win32  cpu=arm64 native=usb-win32-arm64-msvc ;;
  linux-x64)    os=linux  cpu=x64   native=usb-linux-x64-gnu ;;
  linux-arm64)  os=linux  cpu=arm64 native=usb-linux-arm64-gnu ;;
  *) echo "unknown target: $target" >&2; exit 2 ;;
esac

here=$(cd "$(dirname "$0")/.." && pwd)
cd "$here"
npm run --silent build
version=$(node -p 'require("./package.json").version')
out=$here/d1a-link-$target-$version.vsix

stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
cp -R package.json package-lock.json README.md CHANGELOG.md .vscodeignore dist "$stage/"
license=()
if [ -f ../LICENSE ]; then cp ../LICENSE "$stage/"; else license=(--skip-license); fi
(cd "$stage" && npm ci --silent --omit=dev --os="$os" --cpu="$cpu" --libc=glibc --ignore-scripts --no-audit --no-fund)

found=$(ls "$stage/node_modules/@node-usb")
if [ "$found" != "$native" ]; then
  echo "expected only @node-usb/$native in the package, found: $(echo $found)" >&2
  exit 1
fi
(cd "$stage" && "$here/node_modules/.bin/vsce" package --target "$target" --out "$out" ${license[@]+"${license[@]}"})
echo "$out"
