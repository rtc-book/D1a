/* The twin's clock: a QEMU plugin that runs a lab program in board time.
 *
 * Each thread of the program has its own board time, t. Instructions, system
 * calls and register accesses add to it; sleeps and interrupts end at exact
 * values of it. One thread runs at a time: the one furthest behind. The
 * simulated T1a (t1a.c) is advanced no further than the earliest time at which
 * any thread could still act. So what the program does depends on board time
 * alone, and the computer's clock only sets the pace.
 *
 * The design is in docs/superpowers/specs/2026-12-16-t1a-twin-design.md.
 *
 * Environment, all optional:
 *   T1A_SHM     the simulated T1a's shared memory (default /dev/shm/t1a-twin)
 *   T1A_NAME    the program's name on the panel
 *   T1A_SCRIPT  a file of inputs, "<ms since the program started> <command>"
 *   T1A_EPOCH   the program's date and time at its start, in s since 1970
 *   T1A_UNPACED 1: as fast as the computer can, not in real time
 *   T1A_TRACE   a file to write every register access to
 *   T1A_STATS   1: print what the clock did when the program ends
 *   T1A_GDB     the port of QEMU's -g option, for the debugger's Pause
 */
#define _GNU_SOURCE
#include <errno.h>
#include <glib.h>
#include <poll.h>
#include <pthread.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <arpa/inet.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

#include "calls.h"
#include "qemu-plugin.h"
#include "t1a.h"

QEMU_PLUGIN_EXPORT int qemu_plugin_version = QEMU_PLUGIN_VERSION;

typedef int64_t ps_t;

/* ---- what things cost, in board time ----
 * A cycle is 1/667 MHz. The instructions' costs are in cost(), below. The
 * others are estimates for the myRIO, not measurements of one. */
#define CYCLE 1499                    /* ps */
#define COST_SYSCALL (1 * PS_US)
#define COST_TIME (250 * PS_NS)       /* reading the time */
#define COST_REGISTER (2 * PS_US)     /* a register access through NI's driver */
#define COST_IRQ (10 * PS_US)         /* from an interrupt to its thread running */
#define COST_WAKE (5 * PS_US)         /* from waking a thread to its running */
#define COST_CLONE (40 * PS_US)
#define CLONE_START (30 * PS_US)

/* ---- pace ---- */
#define SLICE 13342                   /* a thread checks in every 13342 cycles, 20 us */
#define QUANTUM (100 * PS_US)         /* busy threads take turns this long */
#define LEAD (3 * PS_MS)              /* board time may lead the wall clock by this */
#define MAXLAG (250 * PS_MS)          /* and lag by this, before the difference is dropped */
#define NAP_CALL 50000000LL           /* ns to block in a system call before going back to QEMU */
#define NAP_BLOCK 5000000LL           /* the same, between instructions */
#define OUTSIDE 500000000LL           /* ns a system call may take before others go on without it */

#define THREADS 256
#define RESTART ((uint64_t)-512)      /* QEMU: do this system call again */

enum state {
  FREE,
  READY,                              /* can run, at its time t */
  RUNNING,                            /* has the turn */
  WAITING,                            /* until board time `wake`, an interrupt or a futex */
  OUTSIDE_WORLD                       /* for something with no board time, such as the keyboard */
};
typedef struct {
  enum state st;
  ps_t t, wake, busy;                 /* busy: time spent computing */
  uint64_t bias;                      /* cycles on the counter that aren't the program's */
  uint32_t irqs, irqs_hit;            /* interrupts it waits for; those that came */
  uint32_t futex;                     /* address it waits on, or 0 */
  uint32_t ctid;                      /* cleared, and woken, when the thread ends */
  int in;                             /* 0, or where it is in a system call that blocks: */
#define IN_ORDER 1                    /*   waiting for its turn */
#define IN_WAIT 2                     /*   waiting for what it asked for */
  int64_t num; uint64_t arg1, arg2, arg3;   /* that call */
  struct { int64_t num; uint64_t arg1, arg2; } cut;   /* a call that a signal handler ran in */
  int tid;                            /* Linux's number for the thread */
  int signaled;                       /* 1: sent a signal while it waited; 2: gone back to QEMU for it */
  ps_t until;                         /* when that wait would have ended */
  int to;                             /* the thread it's sending a signal to */
  int passing;                        /* 1: in a system call that Linux does */
  int64_t passing_since;
  pthread_cond_t turn;
} Thread;

static Thread T[THREADS];
static int nthreads, holder = -1;     /* holder: the thread that has the turn */
static int started, closing, detached;
static pthread_mutex_t L = PTHREAD_MUTEX_INITIALIZER;
static int64_t host0;                 /* at this host time, in ns ... */
static ps_t board0;                   /* ... board time was this */
static int64_t epoch;                 /* the program's date at board time 0, in ns */
static ps_t begin;                    /* board time when the program started */
static int64_t host_begin;            /* and host time */
static int64_t last_check;            /* host time of the running thread's last check-in */
static ps_t uart_free;
static T1a *hw;
static int unpaced;
static FILE *trace;
static uint32_t told;
static struct { int pending; ps_t t; uint32_t ctid; } clone_;
static struct qemu_plugin_scoreboard *board;
static qemu_plugin_u64 cycles;
static struct qemu_plugin_register *cpsr;

static int64_t host_ns(void) {
  struct timespec s;
  clock_gettime(CLOCK_MONOTONIC, &s);
  return s.tv_sec * 1000000000LL + s.tv_nsec;
}
/* Board time may go up to here now. */
static ps_t limit(void) {
  if (unpaced) return hw->front + PS_S;
  return board0 + (host_ns() - host0) * 1000 + LEAD;
}

/* ---- the turn, with L held ---- */

/* The earliest time thread i could do anything. */
static ps_t earliest(int i) { return T[i].st == WAITING ? T[i].wake : T[i].t; }

/* The other thread that could act first. The older one, if two could. */
static int next_thread(int me) {
  int m = -1;
  for (int i = 0; i < nthreads; i++)
    if (i != me && (T[i].st == READY || T[i].st == WAITING) && (m < 0 || earliest(i) < earliest(m))) m = i;
  return m;
}

static void wake(int i, ps_t t) {
  if (t > T[i].t) T[i].t = t;
  T[i].st = READY;
  T[i].irqs = 0;
  pthread_cond_signal(&T[i].turn);
}

static void interrupts(ps_t t) {
  for (int i = 0; i < nthreads; i++)
    if (T[i].st == WAITING && (T[i].irqs & hw->irq)) {
      T[i].irqs_hit = T[i].irqs & hw->irq;
      wake(i, t + COST_IRQ);
    }
}

/* Advance the hardware as far as it can go, wake threads whose time has come,
 * and give the turn to the next one if nobody has it. */
static void pump(void) {
  ps_t lim = limit();
  int m;
  t1a_lock(hw);
  for (;;) {
    ps_t to = lim;
    if (holder >= 0 && T[holder].st == RUNNING && T[holder].t < to) to = T[holder].t;
    if (clone_.pending && clone_.t < to) to = clone_.t;     /* a thread about to start */
    m = next_thread(holder);
    if (m >= 0 && earliest(m) < to) to = earliest(m);
    int64_t hit = t1a_advance(hw, to);
    if (hit >= 0) { interrupts(hit); continue; }
    if (m >= 0 && T[m].st == WAITING && T[m].wake <= hw->front) { wake(m, T[m].wake); continue; }
    break;
  }
  if (!unpaced && lim - LEAD - hw->front > MAXLAG) {   /* the computer can't keep up */
    hw->lost += lim - LEAD - hw->front;
    board0 = hw->front;
    host0 = host_ns();
  }
  t1a_unlock(hw);
  if (holder < 0 && m >= 0 && T[m].st == READY && T[m].t <= lim) {
    holder = m;
    T[m].st = RUNNING;
    last_check = host_ns();
    pthread_cond_signal(&T[m].turn);
  }
}

static void leave(int i, enum state st) {
  T[i].st = st;
  if (holder == i) holder = -1;
}

/* Wait for thread i's turn, for at most `most` ns. Returns 1 if it has it. */
static int take_turn(int i, int64_t most) {
  int64_t end = host_ns() + most;
  for (;;) {
    if (closing) return 0;
    pump();
    if (holder == i && T[i].t <= limit()) return 1;
    int64_t now = host_ns(), due = end;
    if (now >= end) return 0;
    if (!unpaced && earliest(i) != T1A_NEVER) {
      int64_t d = host0 + (earliest(i) - LEAD - board0) / 1000;
      if (d < due) due = d > now ? d : holder == i || holder < 0 ? now + 100000 : end;
    }
    struct timespec s = {due / 1000000000LL, due % 1000000000LL};
    pthread_cond_timedwait(&T[i].turn, &L, &s);
  }
}

/* Wait until nothing else can happen before thread i's time t, and the
 * hardware is there. Returns 1, or 0 to come back later. */
static int in_order(int i) {
  for (;;) {
    if (holder != i && !take_turn(i, NAP_CALL)) return 0;
    pump();
    int m = next_thread(i);
    if (m >= 0 && (earliest(m) < T[i].t || (earliest(m) == T[i].t && m < i))) leave(i, READY);
    else if (T[i].signaled) { T[i].signaled = 0; return 0; }   /* its handler comes before this call */
    else if (hw->front == T[i].t) return 1;
    else if (hw->front > T[i].t) {               /* must not happen: the tests check the count */
      hw->violations++;
      T[i].t = hw->front;
    }
    if (!take_turn(i, NAP_CALL)) return 0;
  }
}

/* Add what thread i has computed since the last time to its board time. */
static void count(int i) {
  uint64_t c = qemu_plugin_u64_get(cycles, i) - T[i].bias;
  qemu_plugin_u64_set(cycles, i, 0);
  T[i].bias = 0;
  T[i].t += c * CYCLE;
  T[i].busy += c * CYCLE;
}
static void check_again(int i) {      /* before the next block runs */
  qemu_plugin_u64_set(cycles, i, SLICE);
  T[i].bias = SLICE;
}

/* ---- signals ----
 * QEMU runs a signal's handler when the thread is back from the plugin. A
 * thread that's waiting goes back as soon as another thread sends it a signal,
 * at the sender's board time. (For one from outside, such as Ctrl-C, it goes
 * back when its nap ends.) Then either a handler runs, or, if the signal has
 * none, the same system call comes again and goes on waiting. */

static void signal_to(int from, int tid) {
  for (int i = 0; i < nthreads; i++)
    if (i != from && T[i].st != FREE && T[i].tid == tid && !T[i].signaled) {
      T[i].signaled = 1;
      if (T[i].st != WAITING) continue;
      T[i].until = T[i].wake;
      uint32_t irqs = T[i].irqs;
      wake(i, T[from].t + COST_WAKE);
      T[i].irqs = irqs;
    }
}

/* A signal handler is running in thread i, which was in a system call that
 * blocks. Let it run now. The call starts over after it, or a sleep ends. */
static void handler_runs(int i) {
  if (T[i].in == IN_WAIT) {
    if (T[i].st == WAITING) { T[i].until = T[i].wake; wake(i, hw->front); }
    T[i].cut.num = T[i].num; T[i].cut.arg1 = T[i].arg1; T[i].cut.arg2 = T[i].arg2;
  }
  T[i].futex = T[i].irqs = 0;
  T[i].signaled = 0;
  T[i].in = 0;
}

/* Whether this is that call again, after the handler. */
static int was_cut(int i, int64_t num, const uint64_t *a) {
  if (!T[i].cut.num || T[i].cut.num != num || T[i].cut.arg1 != a[0] || T[i].cut.arg2 != a[1]) return 0;
  T[i].cut.num = 0;
  return 1;
}

/* Wait for what thread i asked for in its system call. Returns 1 when that's
 * over, 0 to come back later. */
static int wait_over(int i) {
  if (T[i].signaled == 2) {                      /* no handler ran */
    T[i].signaled = 0;
    T[i].irqs_hit = hw->irq & T[i].irqs;
    /* A futex may have been woken meanwhile. Its callers check again. */
    if (!T[i].futex && !T[i].irqs_hit) { T[i].wake = T[i].until; leave(i, WAITING); }
  }
  if (!take_turn(i, NAP_CALL)) return 0;
  if (T[i].signaled) { T[i].signaled = 2; return 0; }
  T[i].in = 0;
  return 1;
}

/* Runs before a block of instructions when the thread has computed for SLICE. */
static void check_in(unsigned i, void *block) {
  if (detached) return;
  pthread_mutex_lock(&L);
  if (T[i].in) handler_runs(i);
  count(i);
  last_check = host_ns();
  if (holder == (int)i) {
    pump();
    int m = next_thread(i);
    if (m >= 0 && earliest(m) + QUANTUM < T[i].t) leave(i, READY);
  }
  int ok = take_turn(i, NAP_BLOCK) || closing;
  if (ok && T[i].signaled && !closing) { T[i].signaled = 0; ok = 0; }
  if (!ok) check_again(i);
  pthread_mutex_unlock(&L);
  if (ok) return;
  /* Not its turn yet. QEMU needs the thread back now and then, so start the
   * block over: this function runs again before any of its instructions. In
   * Thumb code that could lose an IT block's state, so there the block runs. */
  GByteArray *b = g_byte_array_new();
  int arm = cpsr && qemu_plugin_read_register(cpsr, b) && b->len >= 4 && !(b->data[0] & 0x20);
  g_byte_array_free(b, TRUE);
  if (arm) qemu_plugin_set_pc((uintptr_t)block);
}

/* ---- instructions ---- */

/* Cycles of an A32 instruction on the Cortex-A9. Where the book's table has an
 * entry (lab exercise 4), this is it. */
static unsigned cost(uint32_t w) {
  if (w >> 28 == 15) return 1;
  switch (w >> 25 & 7) {
    case 0:                                                  /* data processing, multiply, LDRH */
      return (w & 0x90) == 0x90 ? 2 : 1;
    case 1: return 1;                                        /* data processing */
    case 3: if (w & 0x10) return 1;                          /* media */
      /* fall through */
    case 2: return 2;                                        /* LDR, STR */
    case 4: {                                                /* LDM, STM, PUSH, POP */
      unsigned n = __builtin_popcount(w & 0xFFFF);
      return n < 3 ? 2 : (n + 1) / 2 + 1;
    }
    case 5: return 0;                                        /* branch */
    case 6: return 2;                                        /* VLDR, VSTR */
    default:
      if ((w & 0x0F000000) == 0x0F000000) return 0;          /* SVC */
      if ((w & 0x0F800E50) == 0x0E800A00) return w & 0x100 ? 25 : 15;   /* VDIV */
      if ((w & 0x0FBF0ED0) == 0x0EB10AC0) return w & 0x100 ? 32 : 17;   /* VSQRT */
      return 1;
  }
}

static void translate(qemu_plugin_id_t id, struct qemu_plugin_tb *tb) {
  (void)id;
  size_t n = qemu_plugin_tb_n_insns(tb);
  int thumb = 0;
  uint64_t c = 0;
  for (size_t k = 0; k < n; k++)
    if (qemu_plugin_insn_size(qemu_plugin_tb_get_insn(tb, k)) == 2) thumb = 1;
  for (size_t k = 0; k < n; k++) {
    uint32_t w = 0;
    struct qemu_plugin_insn *in = qemu_plugin_tb_get_insn(tb, k);
    if (thumb) { c += qemu_plugin_insn_size(in) / 2; continue; }
    qemu_plugin_insn_data(in, &w, 4);
    c += cost(w);
  }
  /* The check comes first, so a block that starts over isn't counted twice. */
  qemu_plugin_register_vcpu_tb_exec_cond_cb(tb, check_in, QEMU_PLUGIN_CB_RW_REGS_PC, QEMU_PLUGIN_COND_GE,
                                            cycles, SLICE, (void *)(uintptr_t)qemu_plugin_tb_vaddr(tb));
  if (c) qemu_plugin_register_vcpu_tb_exec_inline_per_vcpu(tb, QEMU_PLUGIN_INLINE_ADD_U64, cycles, c);
}

/* ---- the program's memory ---- */

static int get(uint64_t a, void *p, size_t n) {
  GByteArray *b = g_byte_array_new();
  int ok = qemu_plugin_read_memory_vaddr(a, b, n);
  if (ok) memcpy(p, b->data, n); else memset(p, 0, n);
  g_byte_array_free(b, TRUE);
  return ok;
}
static int put(uint64_t a, const void *p, size_t n) {
  GByteArray *b = g_byte_array_new();
  g_byte_array_append(b, p, n);
  int ok = qemu_plugin_write_memory_vaddr(a, b);
  g_byte_array_free(b, TRUE);
  return ok;
}
/* A struct timespec (or timeval: unit = 1000000), with 32- or 64-bit fields, in ns. */
static int64_t get_ns(uint64_t a, int wide, int64_t unit) {
  int64_t v[2];
  if (wide) get(a, v, 16);
  else { int32_t w[2]; get(a, w, 8); v[0] = w[0]; v[1] = w[1]; }
  if (v[0] > 9000000000LL) v[0] = 9000000000LL;
  return v[0] * 1000000000LL + v[1] * (1000000000LL / unit);
}
/* In ps, which can't hold a date: 46 days at most. */
static ps_t ps(int64_t ns) { return (ns > 4000000000000000LL ? 4000000000000000LL : ns) * 1000; }
static void put_time(uint64_t a, int wide, int64_t ns, int64_t unit) {
  int64_t v[2] = {ns / 1000000000LL, ns % 1000000000LL / (1000000000LL / unit)};
  if (wide) put(a, v, 16);
  else { int32_t w[2] = {(int32_t)v[0], (int32_t)v[1]}; put(a, w, 8); }
}

/* ---- system calls ---- */

static void note(unsigned bit, const char *what) {
  if (told & bit) return;
  told |= bit;
  fprintf(stderr, "twin: %s\n", what);
}

static void start_waiting(int i, ps_t until) {
  T[i].wake = until;
  T[i].in = IN_WAIT;
  leave(i, WAITING);
}

static int wake_futex(uint32_t address, int most, ps_t t) {
  int n = 0;
  while (n < most) {                             /* the one that has waited longest, first */
    int m = -1;
    for (int i = 0; i < nthreads; i++)
      if (T[i].st == WAITING && T[i].futex == address && (m < 0 || T[i].t < T[m].t)) m = i;
    if (m < 0) break;
    T[m].futex = 0;
    wake(m, t + COST_WAKE);
    n++;
  }
  return n;
}

static void log_access(int i, const char *what, uint32_t address, uint32_t value) {
  if (trace) fprintf(trace, "%lld %d %s %05x %x\n", (long long)(T[i].t - begin), i, what, address, value);
}

/* The stand-in libraries' calls. Returns 0 if the thread must come back. */
static int twin_call(int i, uint64_t op, uint64_t a, uint64_t b, uint64_t c, uint64_t d, uint64_t e, uint64_t *ret) {
  if (op == TWIN_IRQ_WAIT) {
    if (T[i].in != IN_WAIT) {
      if (!in_order(i)) return 0;
      T[i].t += COST_REGISTER;
      T[i].irqs_hit = hw->irq & a;
      if (!T[i].irqs_hit) {
        T[i].irqs = a;
        start_waiting(i, (uint32_t)b == 0xFFFFFFFF ? T1A_NEVER : T[i].t + (ps_t)b * PS_MS);
      }
    }
    if (T[i].in == IN_WAIT && !wait_over(i)) return 0;
    uint32_t hit = T[i].irqs_hit;
    log_access(i, "irq", 0, hit);
    put(c, &hit, 4);
    return 1;
  }
  if (op == TWIN_UART) {                         /* the characters arrive one by one */
    if (T[i].in != IN_WAIT && was_cut(i, TWIN_SYSCALL, (uint64_t[]){op, a})) return 1;   /* they're on their way */
    if (T[i].in != IN_WAIT) {
      if (!in_order(i)) return 0;
      uint8_t text[TWIN_UART_MAX];
      if (b > sizeof text || !get(a, text, b) || !c) { *ret = (uint64_t)-EINVAL; return 1; }
      ps_t each = (ps_t)(d & 0xFFFF) * (PS_S / (ps_t)c), at = T[i].t > uart_free ? T[i].t : uart_free;
      t1a_lock(hw);
      for (unsigned k = 0; k < b; k++)
        if (d >> 16) t1a_post(hw, at + (ps_t)(k + 1) * each, EV_LCD, text[k], (double)(e != 0), 0, 0);
      t1a_unlock(hw);
      for (unsigned k = 0; k < b; k++) log_access(i, "lcd", 0, text[k]);
      uart_free = at + (ps_t)b * each;
      T[i].t += COST_SYSCALL;
      start_waiting(i, uart_free > T[i].t ? uart_free : T[i].t);
    }
    return wait_over(i);
  }

  if (op == TWIN_HELLO) { *ret = TWIN_CALLS_VERSION; return 1; }
  if (!in_order(i)) return 0;
  uint32_t v = 0;
  int bad = 0;
  t1a_lock(hw);
  ps_t t = T[i].t;
  switch (op) {
    case TWIN_OPEN: t1a_open(hw, t); break;
    case TWIN_CLOSE: t1a_close(hw, t); break;
    case TWIN_RESET: t1a_open(hw, t); break;
    case TWIN_READ: bad = t1a_read(hw, t, a, &v); break;
    case TWIN_WRITE: bad = t1a_write(hw, t, a, v = b); break;
    case TWIN_IRQ_ACK: t1a_ack(hw, t, a); break;
    default: bad = 1;
  }
  if (hw->irq) interrupts(t);                    /* a write can cause one */
  uint32_t missing = hw->unsimulated;
  t1a_unlock(hw);
  log_access(i, op == TWIN_READ ? "read" : op == TWIN_WRITE ? "write" : "call", op > TWIN_RESET ? a : op, v);
  for (int k = 0; t1a_unsimulated(k); k++)
    if (missing >> k & 1 && !(told >> k & 1)) {
      char s[120];
      snprintf(s, sizeof s, "this program uses the myRIO's %s, which the T1a twin doesn't simulate", t1a_unsimulated(k));
      note(1u << k, s);
    }
  if (op == TWIN_READ && !bad) put(b, &v, 4);
  if (bad) *ret = (uint64_t)TWIN_NO_REGISTER;
  T[i].t += op == TWIN_OPEN ? PS_MS : COST_REGISTER;
  return 1;
}

static int futex(int i, uint64_t a, uint64_t op, uint64_t v, uint64_t time, uint64_t a2, uint64_t *ret, bool *done) {
  int dated = op >> 8 & 1;                       /* the time limit is a date */
  op &= 0x7F;
  if (op == 0 || op == 9) {                      /* WAIT, WAIT_BITSET */
    uint32_t now = 0;
    if (T[i].in != IN_WAIT) {
      if (!in_order(i)) return 0;
      T[i].t += COST_SYSCALL;
      get(a, &now, 4);
      if (now != (uint32_t)v) { *ret = (uint64_t)-EAGAIN; return 1; }
      ps_t until = T1A_NEVER;
      if (time) {
        int64_t ns = get_ns(time, 0, 1000000000);
        until = op == 0 ? T[i].t + ps(ns) : ps(dated ? ns - epoch : ns);
      }
      T[i].futex = a;
      start_waiting(i, until < T[i].t ? T[i].t : until);
    }
    if (!wait_over(i)) {
      /* Linux itself can change the value, not only another thread. */
      get(a, &now, 4);
      if (T[i].st == WAITING && now != (uint32_t)v) { T[i].futex = 0; wake(i, hw->front); }
      return 0;
    }
    if (T[i].futex && T[i].t >= T[i].wake) *ret = (uint64_t)-ETIMEDOUT;
    T[i].futex = 0;
    return 1;
  }
  if (op == 1 || op == 10 || op == 3 || op == 4 || op == 5) {   /* WAKE, REQUEUE, WAKE_OP */
    if (!in_order(i)) return 0;
    T[i].t += COST_SYSCALL;
    int n = wake_futex(a, op == 3 || op == 4 ? INT32_MAX : (int)v, T[i].t);
    if (op == 5) {                               /* Linux changes the second value */
      wake_futex(a2, INT32_MAX, T[i].t);
      *done = false;
    }
    *ret = n;
    return 1;
  }
  *done = false;                                 /* priority inheritance: Linux's */
  return in_order(i);
}

/* With L held. Returns 0 if the thread must come back. *done: the call has been answered. */
static int answer(int i, int64_t num, const uint64_t *a, uint64_t *ret, bool *done) {
  *done = true;
  *ret = 0;
  switch (num) {
    case TWIN_SYSCALL:
      return twin_call(i, a[0], a[1], a[2], a[3], a[4], a[5], ret);

    case 162: case 265: case 407: {              /* nanosleep, clock_nanosleep */
      if (T[i].in != IN_WAIT && was_cut(i, num, a)) {       /* by a signal: say how long was left */
        uint64_t left_at = num == 162 ? a[1] : a[1] & 1 ? 0 : a[3];
        ps_t left = T[i].until - T[i].t;
        if (left_at) put_time(left_at, num == 407, left > 0 ? left / 1000 : 0, 1000000000);
        *ret = (uint64_t)-EINTR;
        return 1;
      }
      if (T[i].in != IN_WAIT) {
        if (!in_order(i)) return 0;
        int64_t ns = get_ns(num == 162 ? a[0] : a[2], num == 407, 1000000000);
        ps_t until;
        if (ns < 0) { *ret = (uint64_t)-EINVAL; return 1; }
        if (num != 162 && (a[1] & 1)) until = ps(a[0] == 0 ? ns - epoch : ns);    /* at a time */
        else until = T[i].t + ps(ns);
        T[i].t += COST_SYSCALL;
        start_waiting(i, until < T[i].t ? T[i].t : until);
      }
      return wait_over(i);
    }
    case 142: case 335: case 413:                /* select and poll on nothing: a sleep */
    case 168: case 336: case 414: {
      int polls = num == 168 || num == 336 || num == 414;
      uint64_t n = polls ? a[1] : a[0], time = num == 142 || num == 335 || num == 413 ? a[4] : a[2];
      if (n != 0 || (num != 168 && !time) || (num == 168 && (int32_t)time < 0)) break;
      if (T[i].in != IN_WAIT) {
        if (!in_order(i)) return 0;
        ps_t d = num == 168 ? (ps_t)(uint32_t)time * PS_MS
                            : ps(get_ns(time, num == 413 || num == 414, num == 142 ? 1000000 : 1000000000));
        T[i].t += COST_SYSCALL;
        start_waiting(i, T[i].t + d);
      }
      return wait_over(i);
    }
    case 78: case 263: case 403: {               /* gettimeofday, clock_gettime */
      if (!in_order(i)) return 0;
      T[i].t += COST_TIME;
      int64_t ns = T[i].t / 1000, date = epoch + ns;
      if (num == 78) {
        if (a[0]) put_time(a[0], 0, date, 1000000);
        return 1;
      }
      switch ((int32_t)a[0]) {
        case 0: case 5: case 11: ns = date; break;            /* the date */
        case 2: {                                             /* the program's computing */
          ps_t sum = 0;
          for (int k = 0; k < nthreads; k++) sum += T[k].busy;
          ns = sum / 1000;
          break;
        }
        case 3: ns = T[i].busy / 1000; break;                 /* the thread's */
        default: break;
      }
      put_time(a[1], num == 403, ns, 1000000000);
      return 1;
    }
    case 240: return futex(i, a[0], a[1], a[2], a[3], a[4], ret, done);

    case 120:                                    /* clone */
      if (!in_order(i)) return 0;
      if (a[0] & 0x100) {                        /* a thread, not a process */
        clone_.pending = 1;
        clone_.t = T[i].t + CLONE_START;
        clone_.ctid = a[0] & 0x200000 ? (uint32_t)a[4] : 0;
        T[i].t += COST_CLONE;
      }
      *done = false;
      return 1;
    case 1:                                      /* the thread ends: see thread_ends() */
      if (!in_order(i)) return 0;
      for (int k = 0; k < nthreads; k++)
        if (k != i && T[k].st != FREE) { *done = false; return 1; }
      /* it was the last one */
      /* fall through */
    case 248:                                    /* the program ends */
      if (!in_order(i)) return 0;
      closing = 1;
      t1a_lock(hw);
      t1a_close(hw, T[i].t);
      t1a_forget_inputs(hw);
      hw->pid = 0;
      t1a_unlock(hw);
      for (int k = 0; k < nthreads; k++) pthread_cond_broadcast(&T[k].turn);
      *done = false;
      return 1;

    case 104: case 257:                          /* setitimer, timer_create */
      note(1u << 30, "this program uses a Linux timer (setitimer, alarm or timer_create), which runs on the "
                     "computer's clock here, not on the T1a twin's");
      break;
  }
  *done = false;                                 /* everything else is Linux's */
  return in_order(i);
}

/* System calls that wait for the outside world, if what they want isn't there. */
static int waits_outside(int64_t num, const uint64_t *a) {
  switch (num) {
    case 3: case 145: case 285: case 291: case 292: case 297: {   /* read, readv, accept, recv... */
      struct pollfd p = {.fd = (int)a[0], .events = POLLIN};
      return poll(&p, 1, 0) == 0;
    }
    case 29: case 114: case 142: case 168: case 177: case 179: case 252: case 280: case 335: case 336:
    case 413: case 414: return 1;                /* pause, wait, select, poll, sigwait */
  }
  return 0;
}

static bool before_call(qemu_plugin_id_t id, unsigned i, int64_t num, uint64_t a1, uint64_t a2, uint64_t a3,
                        uint64_t a4, uint64_t a5, uint64_t a6, uint64_t a7, uint64_t a8, uint64_t *ret) {
  (void)id; (void)a7; (void)a8;
  const uint64_t a[6] = {a1, a2, a3, a4, a5, a6};
  bool done = false;
  if (detached) {                                /* a child process: no hardware, the computer's clock */
    if (num == TWIN_SYSCALL) { *ret = (uint64_t)-ENOSYS; return true; }
    return false;
  }
  pthread_mutex_lock(&L);
  if (T[i].in && (num != T[i].num || a1 != T[i].arg1 || a2 != T[i].arg2 || a3 != T[i].arg3)) handler_runs(i);
  if (T[i].in) { qemu_plugin_u64_set(cycles, i, 0); T[i].bias = 0; }
  else { count(i); T[i].signaled = 0; }
  last_check = host_ns();
  if (!closing && !answer(i, num, a, ret, &done)) {
    if (!T[i].in) T[i].in = IN_ORDER;
    T[i].num = num; T[i].arg1 = a1; T[i].arg2 = a2; T[i].arg3 = a3;
    *ret = RESTART;
    done = true;
  } else if (!closing) {
    T[i].in = 0;
    if (!done && num != 1) {
      T[i].t += COST_SYSCALL;
      T[i].passing = 1;
      T[i].passing_since = host_ns();
      T[i].to = num == 37 && (pid_t)a1 == getpid() && a2 ? (int)a1 : num == 238 && a2 ? (int)a1
              : num == 268 && a3 ? (int)a2 : 0;              /* kill, tkill, tgkill */
      if (waits_outside(num, a)) { leave(i, OUTSIDE_WORLD); pump(); }
    }
  }
  /* The program is ending in another thread: this one does nothing more. */
  while (closing && num != 248 && num != 1) { pthread_mutex_unlock(&L); usleep(20000); pthread_mutex_lock(&L); }
  pthread_mutex_unlock(&L);
  return done;
}

static void after_call(qemu_plugin_id_t id, unsigned i, int64_t num, int64_t r) {
  (void)id;
  if (detached || !T[i].passing) return;
  pthread_mutex_lock(&L);
  if (num == 120 && clone_.pending) {            /* until the new thread is known here */
    int64_t end = host_ns() + 2000000000LL;
    while (r > 0 && clone_.pending && host_ns() < end) {
      pthread_mutex_unlock(&L); usleep(50); pthread_mutex_lock(&L);
    }
    clone_.pending = 0;
  }
  T[i].passing = 0;
  if (T[i].to && r == 0) signal_to(i, T[i].to);
  T[i].to = 0;
  if (T[i].st == OUTSIDE_WORLD) {                /* back, at the time it is now */
    pump();
    wake(i, hw->front);
    check_again(i);
  }
  pthread_mutex_unlock(&L);
}

/* ---- start and end ---- */

static void load_script(const char *path) {
  FILE *f = fopen(path, "r");
  if (!f) { fprintf(stderr, "twin: can't read %s\n", path); exit(1); }
  char line[200];
  for (int n = 1; fgets(line, sizeof line, f); n++) {
    double ms;
    int at = 0;
    char *hash = strchr(line, '#');
    if (hash) *hash = 0;
    if (strspn(line, " \t\r\n") == strlen(line)) continue;
    if (sscanf(line, "%lf %n", &ms, &at) < 1 || !at || t1a_command(hw, begin + (ps_t)(ms * 1e3) * PS_US, line + at)) {
      fprintf(stderr, "twin: %s, line %d isn't an input\n", path, n);
      exit(1);
    }
  }
  fclose(f);
}

/* Whether a lab program is running on this T1a. One that was killed leaves its
 * process ID behind, which can be another program's by now. */
static int occupied(void) {
  char path[40], comm[20] = "";
  if (!hw->pid || hw->pid == getpid() || kill(hw->pid, 0)) return 0;
  snprintf(path, sizeof path, "/proc/%d/comm", hw->pid);
  FILE *f = fopen(path, "r");
  if (f) { if (!fgets(comm, sizeof comm, f)) *comm = 0; fclose(f); }
  return !strncmp(comm, "qemu-arm", 8);
}

static void start(void) {
  const char *name = getenv("T1A_NAME"), *script = getenv("T1A_SCRIPT"), *date = getenv("T1A_EPOCH");
  t1a_lock(hw);
  if (occupied()) {
    fprintf(stderr, "twin: the T1a twin is already running %s\n", hw->name);
    t1a_unlock(hw);
    exit(1);
  }
  t1a_advance(hw, hw->grid * T1A_GRID);          /* programs start on the hardware's grid */
  t1a_close(hw, hw->front);
  t1a_forget_inputs(hw);
  begin = hw->started = hw->front;
  hw->pid = getpid();
  hw->runs++;
  hw->lost = 0;
  hw->violations = hw->accesses = 0;
  hw->unsimulated = 0;
  hw->paused = 0;
  snprintf(hw->name, sizeof hw->name, "%s", name ? name : "a program");
  if (script) load_script(script);
  t1a_unlock(hw);
  uart_free = begin;
  board0 = begin;
  host0 = host_begin = last_check = host_ns();
  struct timespec s;
  clock_gettime(CLOCK_REALTIME, &s);
  epoch = (date ? atoll(date) * 1000000000LL : s.tv_sec * 1000000000LL + s.tv_nsec) - begin / 1000;
  started = 1;
}

static void thread_starts(qemu_plugin_id_t id, unsigned i) {
  (void)id;
  if (detached) return;
  if (i >= THREADS) {
    fprintf(stderr, "twin: the T1a twin can run %d threads at a time\n", THREADS);
    exit(1);
  }
  pthread_mutex_lock(&L);
  if (!started) start();
  pthread_condattr_t c;
  pthread_condattr_init(&c);
  pthread_condattr_setclock(&c, CLOCK_MONOTONIC);
  memset(&T[i], 0, sizeof T[i]);
  pthread_cond_init(&T[i].turn, &c);
  if ((int)i >= nthreads) nthreads = i + 1;
  T[i].t = clone_.pending ? clone_.t : hw->front;
  T[i].ctid = clone_.pending ? clone_.ctid : 0;
  T[i].st = READY;
  T[i].tid = gettid();
  clone_.pending = 0;
  check_again(i);
  pump();
  pthread_mutex_unlock(&L);
  if (!cpsr) {
    GArray *regs = qemu_plugin_get_registers();
    for (guint k = 0; regs && k < regs->len; k++) {
      qemu_plugin_reg_descriptor *d = &g_array_index(regs, qemu_plugin_reg_descriptor, k);
      if (!strcmp(d->name, "cpsr")) cpsr = d->handle;
    }
    if (regs) g_array_free(regs, TRUE);
  }
}

/* QEMU is done with a thread that ended. It keeps the turn until now, and only
 * now wakes a thread that joins it: QEMU has just cleared the thread's ID, in
 * memory that the program uses again for its next thread. */
static void thread_ends(qemu_plugin_id_t id, unsigned i) {
  (void)id;
  if (detached || closing) return;
  pthread_mutex_lock(&L);
  if (T[i].ctid) wake_futex(T[i].ctid, INT32_MAX, T[i].t);
  leave(i, FREE);
  pump();
  pthread_mutex_unlock(&L);
}

/* The debugger's Pause. gdb asks for it with the byte 3, but QEMU reads from gdb
 * only while the program is stopped. So a 3 that is still unread after 20 ms is
 * a Pause of a running program, and the program gets the SIGINT that gdb expects
 * to see it stop with. gdb doesn't pass that signal on to the program.
 * QEMU shows gdb the signals it handles itself, and SIGINT is one only if the
 * program handles it. So until the program has stopped, SIGINT has the handler
 * that QEMU always has for SIGSEGV; otherwise it would end the program. */
static void watch_debugger(int port) {
  static int fd = -1, seen, borrowed;
  static struct sigaction before;
  if (fd < 0)
    for (int f = 3; f < 256 && fd < 0; f++) {
      struct sockaddr_in a, b;
      socklen_t m = sizeof a, n = sizeof b;
      if (!getsockname(f, (struct sockaddr *)&a, &m) && a.sin_family == AF_INET && ntohs(a.sin_port) == port &&
          !getpeername(f, (struct sockaddr *)&b, &n)) fd = f;
    }
  if (fd < 0) return;
  char c = 0;
  ssize_t n = recv(fd, &c, 1, MSG_PEEK | MSG_DONTWAIT);
  if (n < 0 && errno != EAGAIN && errno != EINTR) fd = -1;
  if (n != 1 || c != 3) {
    if (borrowed) sigaction(SIGINT, &before, NULL);
    borrowed = seen = 0;
    return;
  }
  if (++seen != 2) return;
  struct sigaction qemu;
  if (sigaction(SIGSEGV, NULL, &qemu) || !(qemu.sa_flags & SA_SIGINFO)) return;
  for (int i = 0; i < nthreads; i++)
    if (T[i].st != FREE) {
      borrowed = !sigaction(SIGINT, &qemu, &before);
      if (borrowed) tgkill(getpid(), T[i].tid, SIGINT);
      return;
    }
}

/* Keeps the hardware going while no thread checks in. */
static void *ticker(void *unused) {
  (void)unused;
  sigset_t all;
  sigfillset(&all);
  pthread_sigmask(SIG_SETMASK, &all, NULL);
  const char *gdb = getenv("T1A_GDB");
  int port = gdb ? atoi(gdb) : 0;
  for (unsigned tick = 0;; tick++) {
    usleep(5000);
    pthread_mutex_lock(&L);
    if (started && !closing) {
      if (port && tick % 4 == 0) watch_debugger(port);
      int64_t now = host_ns();
      for (int i = 0; i < nthreads; i++)
        if (T[i].passing && T[i].st == RUNNING && now - T[i].passing_since > OUTSIDE) leave(i, OUTSIDE_WORLD);
      hw->paused = holder >= 0 && !T[holder].passing && now - last_check > 300000000LL;
      pump();
    }
    pthread_mutex_unlock(&L);
  }
  return NULL;
}

static void in_child(void) { detached = 1; }

static void finish(qemu_plugin_id_t id, void *u) {
  (void)id; (void)u;
  if (detached) return;
  if (trace) fclose(trace);
  if (getenv("T1A_STATS"))
    fprintf(stderr, "twin: board %.3f ms, host %.3f ms, dropped %.1f ms, %llu accesses, %llu out of order\n",
            (hw->front - begin) / 1e9, (host_ns() - host_begin) / 1e6, hw->lost / 1e9,
            (unsigned long long)hw->accesses, (unsigned long long)hw->violations);
}

QEMU_PLUGIN_EXPORT int qemu_plugin_install(qemu_plugin_id_t id, const qemu_info_t *info, int argc, char **argv) {
  (void)info; (void)argc; (void)argv;
  const char *shm = getenv("T1A_SHM"), *file = getenv("T1A_TRACE"), *fast = getenv("T1A_UNPACED");
  hw = t1a_attach(shm ? shm : T1A_SHM);
  if (!hw) { fprintf(stderr, "twin: can't make the simulated T1a in %s\n", shm ? shm : T1A_SHM); return -1; }
  if (file && !(trace = fopen(file, "w"))) { fprintf(stderr, "twin: can't write %s\n", file); return -1; }
  unpaced = fast && *fast == '1';
  board = qemu_plugin_scoreboard_new(sizeof(uint64_t));
  cycles = qemu_plugin_scoreboard_u64(board);
  qemu_plugin_register_vcpu_init_cb(id, thread_starts);
  qemu_plugin_register_vcpu_exit_cb(id, thread_ends);
  qemu_plugin_register_vcpu_tb_trans_cb(id, translate);
  qemu_plugin_register_vcpu_syscall_filter_cb(id, before_call);
  qemu_plugin_register_vcpu_syscall_ret_cb(id, after_call);
  qemu_plugin_register_atexit_cb(id, finish, NULL);
  pthread_atfork(NULL, NULL, in_child);
  pthread_t t;
  if (pthread_create(&t, NULL, ticker, NULL)) return -1;
  pthread_detach(t);
  return 0;
}
