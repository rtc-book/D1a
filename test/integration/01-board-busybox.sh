# The stand-in board's SSH sessions use BusyBox's tools, like the myRIO.
. /test/lib.sh

for tool in find tar touch date killall; do
  path=$(on_board "command -v $tool" 2>&1)
  [ "$path" = "/opt/busybox/$tool" ] && pass "$tool is BusyBox's" || fail "$tool is BusyBox's" "$path"
done
