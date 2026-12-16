/* One call to the twin's clock. See ../calls.h. */
#ifndef CALL_H_
#define CALL_H_

#include <stddef.h>
#include <stdint.h>
#include <stdio.h>

#include "../calls.h"

static long twin(long op, long a, long b, long c, long d, long e) {
  register long r7 __asm__("r7") = TWIN_SYSCALL;
  register long r0 __asm__("r0") = op;
  register long r1 __asm__("r1") = a;
  register long r2 __asm__("r2") = b;
  register long r3 __asm__("r3") = c;
  register long r4 __asm__("r4") = d;
  register long r5 __asm__("r5") = e;
  __asm__ volatile("svc 0" : "+r"(r0) : "r"(r7), "r"(r1), "r"(r2), "r"(r3), "r"(r4), "r"(r5) : "memory", "cc");
  return r0;
}

#endif
