#!/usr/bin/env bash
# Checks a student workspace (such as T1D1-workspace's D1a.2 branch) against
# the image: no text file is stored with CRLF line endings, git ignores the
# student's own folders but not the course's, the dev container and VS Code
# files are consistent with the image, myrio and rtcbook, and every program in
# labs/ builds.
#
# usage: test/workspace-check.sh WORKSPACE
#
# The workspace's files (tracked, and new ones git doesn't ignore) are copied
# into the container's own file system, which is case-sensitive like a Linux
# computer's. D1A_IMAGE names the image (default d1a:test, built from image/).
set -uo pipefail
ws=$(cd "${1:?usage: test/workspace-check.sh WORKSPACE}" && pwd) || exit 2
here=$(cd "$(dirname "$0")/.." && pwd)
image=${D1A_IMAGE:-d1a:test}
failed=0
ok() { echo "ok   $*"; }
bad() { echo "FAIL $*"; failed=1; }

if [ "$image" = d1a:test ]; then
  docker build -q -t d1a:test "$here/image" > /dev/null || { echo "can't build the image" >&2; exit 2; }
fi

# Line endings in the repository: i/crlf or i/mixed in git's index, for files
# not marked binary (-text) in .gitattributes.
crlf=$(git -C "$ws" ls-files --eol | awk '($1 == "i/crlf" || $1 == "i/mixed") && $3 != "attr/-text" { sub(/^[^\t]*\t/, ""); print }')
if [ -z "$crlf" ]; then
  ok "no CRLF text files"
else
  bad "$(echo "$crlf" | wc -l | tr -d ' ') CRLF text files, such as:"; echo "$crlf" | head -10 | sed 's/^/       /'
fi

# Required files.
for f in C_Support/MyRio.c C_Support/MyRio.h C_Support/NiFpga_MyRio1900Fpga60.lvbitx T1/T1.h T1/lib/libT1.a labs/sandbox/main.c labs/lab0/main.c; do
  if [ -f "$ws/$f" ]; then ok "$f"; else bad "$f is missing"; fi
done

# The student's folders at the top (copies of the labs, programs of their own,
# rtcbook's and myrio's records) are ignored; the course's aren't.
for p in lab0/main.c my-program/main.c .rtcbook/copied/lab0 .myrio/address labs/lab0/build/lab0; do
  if git -C "$ws" check-ignore -q --no-index "$p"; then ok "git ignores $p"; else bad "git doesn't ignore $p"; fi
done
for p in labs/lab0/main.c T1/T1.h C_Support/MyRio.h .vscode/tasks.json .devcontainer/devcontainer.json; do
  if git -C "$ws" check-ignore -q --no-index "$p"; then bad "git ignores $p, a course file"; else ok "git keeps $p"; fi
done

# Dev container and VS Code files, then the image paths they name.
config=$(python3 "$here/test/workspace-check/config.py" "$ws") || failed=1
echo "$config" | grep -v '^image-path ' | grep .
paths=$(echo "$config" | sed -n 's/^image-path //p')
if [ -n "$paths" ]; then
  # shellcheck disable=SC2086
  missing=$(docker run --rm "$image" sh -c 'for p; do [ -e "$p" ] || echo "$p"; done' sh $paths)
  for p in $paths; do
    case " $(echo $missing) " in *" $p "*) bad "$p (named in .vscode) is missing in the image" ;; *) ok "$p is in the image" ;; esac
  done
fi

# Build every lab in the image.
# macOS tar would add extended attributes and ._ files, which GNU tar warns about.
tar_flags=(--null -T - -cf -)
if tar --version 2>/dev/null | grep -q bsdtar; then tar_flags=(--no-mac-metadata --no-xattrs "${tar_flags[@]}"); fi
out=$(cd "$ws" && git ls-files -z --cached --others --exclude-standard | COPYFILE_DISABLE=1 tar "${tar_flags[@]}" |
  docker run --rm -i -e D1A_WORKSPACE=/tmp/w "$image" bash -c '
    mkdir /tmp/w && tar -xf - -C /tmp/w || exit 2
    labs=$(cd /tmp/w && find ./labs -mindepth 2 -maxdepth 2 -name Makefile | sed "s|^\./||; s|/Makefile$||" | sort)
    [ -n "$labs" ] || { echo "FAIL no programs with a Makefile in labs/"; exit 1; }
    status=0
    for lab in $labs; do
      if log=$(myrio build "/tmp/w/$lab" 2>&1) && [ -x "/tmp/w/$lab/build/${lab##*/}" ]; then
        echo "ok   build $lab"
      else
        echo "FAIL build $lab"; echo "$log" | tail -15 | sed "s/^/       /"; status=1
      fi
    done
    exit $status') || failed=1
echo "$out"

if [ $failed = 0 ]; then echo "workspace check: PASS"; else echo "workspace check: FAIL"; exit 1; fi
