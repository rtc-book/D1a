# The container's time zone follows the workspace's .myrio/timezone, which the
# RTC Book D1a Link extension writes on the computer: myrio sets it before a
# build, so a program's __TIME__ is the computer's time, and rtcbook update
# --start sets it as the container starts.
. /test/lib.sh

mkdir -p .myrio lab-time
printf 'include /opt/d1a/make/lab.mk\n' > lab-time/Makefile
cat > lab-time/main.c <<'C'
#include <stdio.h>
const char stamp[] = "built at " __TIME__;
int main(void) { puts(stamp); return 0; }
C

printf 'Europe/Berlin\n' > .myrio/timezone
before=$(TZ=Europe/Berlin date +%H)
out=$(myrio build lab-time 2>&1)
after=$(TZ=Europe/Berlin date +%H)
[ "$(cat /etc/timezone)" = Europe/Berlin ] && pass "myrio build sets the workspace's zone" || fail "myrio build sets the workspace's zone" "$(cat /etc/timezone)"
hour=$(strings lab-time/build/lab-time 2>/dev/null | sed -n 's/^built at \([0-9][0-9]\):.*/\1/p')
if [ -n "$hour" ] && { [ "$hour" = "$before" ] || [ "$hour" = "$after" ]; }; then pass "the program's __TIME__ is in that zone"
else fail "the program's __TIME__ is in that zone" "hour $hour, Berlin $before; $out"; fi

printf 'America/New_York\n' > .myrio/timezone
rtcbook update --start >/dev/null 2>&1
[ "$(cat /etc/timezone)" = America/New_York ] && pass "rtcbook update --start sets it" || fail "rtcbook update --start sets it" "$(cat /etc/timezone)"

# A program on the twin gets the zone from glibc's localtime(), as on the board.
# QEMU's sysroot has no etc/localtime of its own, so the program reads the
# container's; a sysroot or base image that changed that would give UTC here.
# The run's clock may be simulated, so this checks the zone and its offset (Tokyo
# keeps +0900 all year), not the hour.
mkdir -p lab-clock
printf 'include /opt/d1a/make/lab.mk\n' > lab-clock/Makefile
cat > lab-clock/main.c <<'C'
#include <stdio.h>
#include <time.h>
int main(void) {
  time_t now = time(NULL);
  char s[64];
  strftime(s, sizeof s, "zone %Z %z", localtime(&now));
  puts(s);
  return 0;
}
C
printf 'Asia/Tokyo\n' > .myrio/timezone
out=$(MYRIO_TARGET=twin T1A_UNPACED=1 timeout 60 myrio run lab-clock 2>&1)
if grep -qF "on the T1a twin" <<<"$out" && grep -qF "zone JST +0900" <<<"$out"; then pass "a program on the twin gets the zone from localtime()"
else fail "a program on the twin gets the zone from localtime()" "$out"; fi
