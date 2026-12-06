#!/usr/bin/env bash
# Build a myRIO sysroot (the target's C library, headers and startup files)
# from NI's public NI Linux Real-Time package feed.
#
# usage: make-sysroot.sh DEST
set -euo pipefail

dest=${1:?usage: make-sysroot.sh DEST}
feed=${NILRT_FEED:-https://download.ni.com/ni-linux-rt/feeds/2017/arm/cortexa9-vfpv3}
pkgs=(libc6 libc6-dev libgcc1 libgcc-s-dev libstdc++6 linux-libc-headers-dev)

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

curl -fsSL "$feed/Packages" -o "$work/Packages"
mkdir -p "$dest"

for p in "${pkgs[@]}"; do
  rec=$(awk -v RS= -v p="$p" 'index("\n" $0 "\n", "\nPackage: " p "\n") { print; exit }' "$work/Packages")
  file=$(sed -n 's/^Filename: //p' <<<"$rec")
  md5=$(sed -n 's/^MD5Sum: //p' <<<"$rec")
  ver=$(sed -n 's/^Version: //p' <<<"$rec")
  [ -n "$file" ] || { echo "error: $p not in $feed/Packages" >&2; exit 1; }
  echo "sysroot: $p $ver"
  curl -fsSL "$feed/$file" -o "$work/$file"
  echo "$md5  $work/$file" | md5sum -c --quiet -
  mkdir "$work/$p"
  (cd "$work/$p" && ar x "../$file" && tar -xzf data.tar.gz -C "$dest")
done

# Record what went in.
printf 'feed: %s\npackages: %s\n' "$feed" "${pkgs[*]}" > "$dest/SYSROOT-SOURCE"
