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
 *   T1A_SOURCE  its source on the panel, such as lab4/main.c (default: the name)
 *   T1A_SCRIPT  a file of inputs, "<ms since the program started> <command>"
 *   T1A_EPOCH   the program's date and time at its start, in s since 1970
 *   T1A_UNPACED 1: as fast as the computer can, not in real time
 *   T1A_TRACE   a file to write every register access to
 *   T1A_STATS   1: print what the clock did when the program ends
 *   T1A_GDB     the port of QEMU's -g option, for the debugger's Pause
 */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <glib.h>
#include <poll.h>
#include <pthread.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <arpa/inet.h>
#include <sys/select.h>
#include <sys/socket.h>
#include <sys/syscall.h>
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
#define STARTING 30000000000LL        /* ns to wait for a new thread's first instruction */

#define THREADS 256
#define RESTART ((uint64_t)-512)      /* QEMU: do this system call again */

enum state {
  FREE,
  READY,                              /* can run, at its time t */
  RUNNING,                            /* has the turn */
  WAITING,                            /* until board time `wake`, an interrupt, a futex or a file */
  OUTSIDE_WORLD                       /* for something with no board time, such as a child process */
};
/* A system call that a signal's handler interrupted, and what it does when the
 * handler returns: start over with the time limit it had, end with EINTR, or
 * end well, since what it waited for had come. */
enum after { GO_ON, INTERRUPTED, OVER };
typedef struct { int64_t num; uint64_t a[3]; uint32_t sp; ps_t until; enum after then; } Cut;
#define CUTS 16
/* A signal that another thread has sent, as Linux describes it. */
typedef struct { int sig, code; uint32_t pid, uid, value; } Signal;
#define SIGNALS 4096                  /* that a thread can have waiting */

typedef struct {
  enum state st;
  unsigned cpu;                       /* QEMU's number for it */
  ps_t t, wake, busy;                 /* busy: time spent computing */
  uint64_t bias;                      /* cycles on the counter that aren't the program's */
  uint32_t irqs, irqs_hit;            /* interrupts it waits for; those that came */
  uint32_t futex;                     /* address it waits on, or 0 */
  int inherits;                       /* that's a priority inheritance mutex */
  uint32_t mutex;                     /* or a condition variable's, and it gets this one with it */
  struct pollfd *fds; int nfds;       /* files it waits for */
  int selects;                        /* as select does, not poll */
  int listens;                        /* it waits for a signal */
  uint64_t opens;                     /* and these end its wait though it blocks them, in Linux's numbers */
  int there;                          /* what it waited for is there: Linux can do the call at once */
  uint32_t ctid;                      /* cleared, and woken, when the thread ends */
  int in;                             /* 0, or where it is in a system call that blocks: */
#define IN_ORDER 1                    /*   waiting for its turn */
#define IN_WAIT 2                     /*   waiting for what it asked for */
  int64_t num; uint64_t arg1, arg2, arg3;   /* that call */
  Cut cuts[CUTS]; int ncuts;          /* calls that handlers now running interrupted */
  int returning;                      /* a handler has just returned */
  int goes_on;                        /* this call has the time limit `until` already */
  int tid;                            /* Linux's number for the thread */
  int signaled;                       /* 1: sent a signal; 2: gone back to QEMU for it */
  int cut;                            /* and its wait wasn't over then */
  Signal *signals; int nsignals;      /* those it hasn't got yet */
  ps_t until;                         /* when that wait would have ended */
  int policy, priority, nice;         /* what it asked for: the twin has no use for them */
  int passing;                        /* 1: in a system call that Linux does */
  int64_t passing_since;
  pthread_cond_t turn;
} Thread;

static Thread T[THREADS];
static int nthreads, holder = -1;     /* holder: the thread that has the turn */
static __thread int me;               /* this thread's place in T */
static int started, closing, detached;
static int forked;                    /* the program has made another process */
static uint32_t handlers[65], sa_flags[65];   /* the program's signal handlers: 0 is none, 1 ignores it */
static pthread_mutex_t L = PTHREAD_MUTEX_INITIALIZER;
static int64_t host0;                 /* at this host time, in ns ... */
static ps_t board0;                   /* ... board time was this */
static int64_t epoch;                 /* the program's date at board time 0, in ns */
static ps_t begin;                    /* board time when the program started */
static int64_t host_begin;            /* and host time */
static int64_t last_check;            /* host time of the running thread's last check-in */
static ps_t uart_free;
static ps_t past;                     /* computing done by threads that have ended */
static T1a *hw;
static int unpaced;
static FILE *trace;
static uint32_t told;
static struct { int pending, from; ps_t t; uint32_t ctid; } clone_;
static struct qemu_plugin_scoreboard *board;
static qemu_plugin_u64 cycles;
static struct qemu_plugin_register *cpsr, *r0, *sp;

static int64_t host_ns(void) {
  struct timespec s;
  clock_gettime(CLOCK_MONOTONIC, &s);
  return s.tv_sec * 1000000000LL + s.tv_nsec;
}
/* Whether the computer's clock sets the pace. Without pacing it does too while
 * a thread waits for something outside, which happens at the computer's speed. */
static int paced(void) {
  static int outside;
  if (!unpaced) return 1;
  int was = outside;
  outside = 0;
  for (int i = 0; i < nthreads; i++)
    if (T[i].st == OUTSIDE_WORLD || (T[i].st == WAITING && (T[i].nfds || T[i].listens))) outside = 1;
  if (outside && !was) { board0 = hw->front; host0 = host_ns(); }
  return outside;
}
/* Board time may go up to here now. */
static ps_t limit(void) {
  if (!paced()) return hw->front + PS_S;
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
  if (paced() && lim - LEAD - hw->front > MAXLAG) {    /* the computer can't keep up */
    if (!unpaced) hw->lost += lim - LEAD - hw->front;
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
    if (earliest(i) != T1A_NEVER && paced()) {
      int64_t d = host0 + (earliest(i) - LEAD - board0) / 1000;
      if (d < due) due = d > now ? d : holder == i || holder < 0 ? now + 100000 : end;
    }
    struct timespec s = {due / 1000000000LL, due % 1000000000LL};
    pthread_cond_timedwait(&T[i].turn, &L, &s);
  }
}

/* The same in a system call. A thread that another one has sent a signal goes
 * back for it only when its turn comes, not whenever its nap ends. */
static int my_turn(int i, int64_t most) {
  while (!take_turn(i, most))
    if (closing || !T[i].signaled) return 0;
  return 1;
}

/* QEMU has other numbers for some signals: those of qemu-arm's signal_table_init(). */
static int on_host(int sig) { return sig == SIGABRT ? 35 : sig < 32 ? sig : sig + 4; }
static uint64_t set_on_host(uint64_t set) {
  return (set & 0x7FFFFFDF) | (set >> 5 & 1) << 34 | set >> 31 << 35;
}
#define LAST_SIGNAL 60                /* QEMU has none for 61 to 64 */

static void give_signal(int i, const Signal *s) {          /* to thread i, through Linux */
  /* Linux takes the description only of a signal from sigqueue(). */
  if (s->code >= 0 || s->code == SI_TKILL) { tgkill(getpid(), T[i].tid, on_host(s->sig)); return; }
  siginfo_t info = {.si_signo = on_host(s->sig), .si_code = s->code};
  info.si_pid = s->pid;
  info.si_uid = s->uid;
  info.si_value.sival_ptr = (void *)(uintptr_t)s->value;
  syscall(SYS_rt_tgsigqueueinfo, getpid(), T[i].tid, info.si_signo, &info);
}

/* Thread i gets the signals that other threads have sent it: QEMU runs their
 * handlers as soon as the plugin returns. */
static void get_signals(int i) {
  int n = T[i].nsignals;
  T[i].nsignals = 0;
  for (int sig = 1; n && sig <= LAST_SIGNAL; sig++)
    for (int k = 0; k < n; k++) if (T[i].signals[k].sig == sig) give_signal(i, &T[i].signals[k]);
}

/* Wait until nothing else can happen before thread i's time t, and the
 * hardware is there. Returns 1, or 0 to come back later. */
static int in_order(int i) {
  for (;;) {
    if (holder != i && !my_turn(i, NAP_CALL)) return 0;
    pump();
    int m = next_thread(i);
    if (m >= 0 && (earliest(m) < T[i].t || (earliest(m) == T[i].t && m < i))) leave(i, READY);
    else if (T[i].signaled) { T[i].signaled = 0; get_signals(i); return 0; }   /* its handler comes before this call */
    else if (hw->front == T[i].t) return 1;
    else if (hw->front > T[i].t) {               /* must not happen: the tests check the count */
      hw->violations++;
      T[i].t = hw->front;
    }
    if (!my_turn(i, NAP_CALL)) return 0;
  }
}

/* Add what thread i has computed since the last time to its board time. */
static void count(int i) {
  uint64_t c = qemu_plugin_u64_get(cycles, T[i].cpu) - T[i].bias;
  qemu_plugin_u64_set(cycles, T[i].cpu, 0);
  T[i].bias = 0;
  T[i].t += c * CYCLE;
  T[i].busy += c * CYCLE;
}
static void check_again(int i) {      /* before the next block runs */
  qemu_plugin_u64_set(cycles, T[i].cpu, SLICE);
  T[i].bias = SLICE;
}

/* ---- signals ----
 * QEMU runs a signal's handler when the thread is back from the plugin. When
 * another thread sends it one, the signal is kept here until its board time
 * comes, and then the thread sends it to itself and goes back. So whether two
 * signals are one, as they are in Linux if the first is still waiting, depends
 * on board time too. One that the thread blocks goes to Linux at once, which
 * keeps it. (For one from outside, such as Ctrl-C, the thread goes back when
 * its nap ends.) Then either a handler runs, or, if the signal has none, the
 * same system call comes again and goes on waiting.
 *
 * The call that comes again is a block of instructions that starts with SVC. A
 * handler's first block doesn't, which is how check_in() knows one is running.
 * When the handler returns, the interrupted call comes again too, right after
 * the sigreturn, and goes on as Linux would have it. */

static uint32_t value_of(struct qemu_plugin_register *reg) {
  uint32_t v = 0;
  GByteArray *b = g_byte_array_new();
  /* QEMU's handle for register 0 is NULL, so only cpsr tells if they're known. */
  if (cpsr && qemu_plugin_read_register(reg, b) && b->len >= 4) memcpy(&v, b->data, 4);
  g_byte_array_free(b, TRUE);
  return v;
}

/* The signals thread i blocks, in Linux's numbers: QEMU keeps Linux's mask the
 * same as the program's while the program runs or is in the plugin. */
static uint64_t blocked(int i) {
  char path[60], text[4096];
  snprintf(path, sizeof path, "/proc/self/task/%d/status", T[i].tid);
  int f = open(path, O_RDONLY | O_CLOEXEC);
  ssize_t n = f < 0 ? -1 : read(f, text, sizeof text - 1);
  if (f >= 0) close(f);
  text[n < 0 ? 0 : n] = 0;
  char *line = strstr(text, "SigBlk:");
  return line ? strtoull(line + 7, NULL, 16) : 0;
}
/* Those that wait because this thread blocks them. */
static uint64_t pending(void) {
  uint64_t set = 0;
  syscall(SYS_rt_sigpending, &set, sizeof set);
  return set;
}
static int ignored(int sig) {
  int by_default = sig == SIGCHLD || sig == SIGCONT || sig == SIGURG || sig == SIGWINCH;
  return handlers[sig] == 1 || (!handlers[sig] && by_default);
}

/* The thread that gets a signal for the whole process: main, if it can. */
static int receiver(int sig) {
  int m = -1;
  for (int i = 0; i < nthreads; i++)
    if (T[i].st != FREE && !((blocked(i) & ~T[i].opens) >> (on_host(sig) - 1) & 1)) {
      if (T[i].tid == getpid()) return i;
      if (m < 0) m = i;
    }
  return m;
}

/* Thread i sends thread k a signal, at i's board time. */
static void send_signal(int i, int k, Signal s) {
  int bit = on_host(s.sig) - 1, blocks = blocked(k) >> bit & 1, outside = T[k].st == OUTSIDE_WORLD;
  if (!blocks && ignored(s.sig)) return;
  if (k == i || outside || (blocks && !(T[k].opens >> bit & 1))) {
    give_signal(k, &s);
    if (k != i && outside && !blocks) {          /* Linux ends the call it's in */
      wake(k, T[i].t + COST_WAKE);
      T[k].passing_since = host_ns();
    }
    return;
  }
  for (int n = 0; n < T[k].nsignals; n++) if (s.sig < 32 && T[k].signals[n].sig == s.sig) return;
  if (T[k].nsignals % 16 == 0) T[k].signals = realloc(T[k].signals, (T[k].nsignals + 16) * sizeof s);
  T[k].signals[T[k].nsignals++] = s;
  if (T[k].signaled) return;
  T[k].signaled = 1;
  T[k].cut = T[k].st == WAITING;
  if (!T[k].cut) return;
  uint32_t irqs = T[k].irqs;
  T[k].until = T[k].wake;
  wake(k, T[i].t + COST_WAKE);
  T[k].irqs = irqs;
}

/* Whether thread i still waits, perhaps with a signal on its way to it. */
static int waits(int i) { return T[i].st == WAITING || (T[i].st == READY && T[i].signaled && T[i].cut); }
/* What it waited for came first. */
static void came(int i, ps_t t) {
  T[i].futex = T[i].cut = 0;
  if (T[i].st == WAITING) wake(i, t);
}

/* poll(), without waiting, or the same with what select() calls ready. */
static int ready(struct pollfd *p, int n, int selects) {
  int r = poll(p, n, 0);
  if (r <= 0 || !selects) return r;
  r = 0;
  for (int k = 0; k < n; k++) {
    short for_ = p[k].events, is = p[k].revents;
    if (is & POLLNVAL || (for_ & POLLIN && is & (POLLIN | POLLHUP | POLLERR)) ||
        (for_ & POLLOUT && is & (POLLOUT | POLLERR)) || (for_ & is & POLLPRI)) r++;
  }
  return r;
}
static int files_are_ready(int i) { return T[i].nfds && ready(T[i].fds, T[i].nfds, T[i].selects); }

static int waits_for_files(int64_t num) {        /* read, write and the like, but not select and poll */
  switch (num) {
    case 3: case 4: case 145: case 146: case 276: case 277: case 285: case 289: case 290: case 291: case 292:
    case 296: case 297: case 366: return 1;
  }
  return 0;
}
/* Those with a time limit of their own, which they keep from their start. */
static int selects_or_polls(int64_t num) {
  switch (num) {
    case 142: case 168: case 252: case 335: case 336: case 346: case 413: case 414: return 1;
  }
  return 0;
}

/* A signal handler is starting in thread i, which was in a system call. */
static void handler_runs(int i) {
  if (T[i].in == IN_WAIT || T[i].goes_on) {
    Cut c = {.num = T[i].num, .a = {T[i].arg1, T[i].arg2, T[i].arg3}, .sp = value_of(sp)};
    uint32_t sig = value_of(r0);
    int restart = sig < 65 && sa_flags[sig] & 0x10000000;                      /* SA_RESTART */
    int waited = T[i].in == IN_WAIT, op = c.num == 240 ? (int)(c.a[1] & 0x7F) : -1;
    int cut = waited && (T[i].st == WAITING || (T[i].signaled && T[i].cut));   /* else its wait was over */
    if (cut && files_are_ready(i)) cut = 0;
    if (T[i].st == WAITING) { T[i].until = T[i].wake; wake(i, hw->front); }
    else if (waited && !cut) T[i].until = T[i].wake;
    c.until = T[i].until;
    if (c.num == TWIN_SYSCALL) c.then = c.a[0] == TWIN_UART ? OVER : GO_ON;    /* the characters are on their way */
    else if (op >= 0 && waited && !T[i].futex) c.then = OVER;
    else if (waited ? !cut : !selects_or_polls(c.num)) c.then = GO_ON;         /* or hadn't begun again */
    else if (op == 6 || op == 11) c.then = GO_ON;                              /* mutexes with priority inheritance */
    else if ((op >= 0 && c.until == T1A_NEVER) || waits_for_files(c.num)) c.then = restart ? GO_ON : INTERRUPTED;
    else c.then = INTERRUPTED;                   /* sleeps, select, poll, pause, and futexes with a time limit */
    /* Handlers that were left with longjmp() don't return: forget their calls. */
    while (T[i].ncuts && T[i].cuts[T[i].ncuts - 1].sp <= c.sp) T[i].ncuts--;
    if (T[i].ncuts == CUTS) memmove(T[i].cuts, T[i].cuts + 1, sizeof(Cut) * --T[i].ncuts);
    T[i].cuts[T[i].ncuts++] = c;
  }
  T[i].futex = T[i].mutex = T[i].irqs = T[i].inherits = T[i].nfds = T[i].listens = 0;
  T[i].opens = 0;
  T[i].signaled = T[i].nsignals > 0;
  T[i].in = T[i].goes_on = 0;
}

/* Wait for what thread i asked for in its system call. Returns 1 when that's
 * over, 0 to come back later. */
static int wait_over(int i, int64_t nap) {
  if (T[i].signaled == 2) {                      /* no handler ran */
    T[i].signaled = 0;
    if (T[i].cut) {
      T[i].irqs_hit = hw->irq & T[i].irqs;
      /* A futex's callers check again. */
      if (!T[i].futex && !T[i].irqs_hit && !files_are_ready(i)) {
        T[i].wake = T[i].until;
        leave(i, WAITING);
      }
    }
  }
  if (!my_turn(i, T[i].opens ? NAP_BLOCK : nap)) {
    /* QEMU doesn't hear of a signal from outside that the thread blocks. */
    if (T[i].st == WAITING && T[i].opens && pending() & T[i].opens) wake(i, hw->front);
    return 0;
  }
  if (T[i].signaled) {
    T[i].signaled = 2;
    get_signals(i);
    if (!T[i].opens || !(pending() & T[i].opens)) return 0;
    T[i].signaled = 0;
  }
  T[i].there = T[i].opens && pending() & T[i].opens;
  T[i].opens = 0;
  T[i].in = T[i].listens = 0;
  return 1;
}

/* Runs before a block of instructions when the thread has computed for SLICE,
 * and before the first one after a system call that isn't over. `block` is its
 * address, plus 1 if it starts with SVC. */
static void check_in(unsigned cpu, void *block) {
  (void)cpu;
  if (detached) return;
  int i = me, call = (uintptr_t)block & 1;
  pthread_mutex_lock(&L);
  if ((T[i].in || T[i].returning) && call) { pthread_mutex_unlock(&L); return; }
  T[i].returning = 0;
  if (T[i].in) handler_runs(i);
  count(i);
  last_check = host_ns();
  if (holder == i) {
    pump();
    int m = next_thread(i);
    if (m >= 0 && T[i].t - earliest(m) > QUANTUM) leave(i, READY);
  }
  int ok = take_turn(i, NAP_BLOCK) || closing;
  if (ok && T[i].signaled && !closing) { T[i].signaled = 0; get_signals(i); ok = 0; }
  if (!ok) check_again(i);
  pthread_mutex_unlock(&L);
  if (ok) return;
  /* Not its turn yet. QEMU needs the thread back now and then, so start the
   * block over: this function runs again before any of its instructions. In
   * Thumb code that could lose an IT block's state, so there the block runs. */
  if (cpsr && !(value_of(cpsr) & 0x20)) qemu_plugin_set_pc((uintptr_t)block & ~(uintptr_t)1);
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

/* Whether a block of instructions is a loop that does nothing, such as
 * `while (1);`: any NOPs, and a branch to the first of them. */
static int idles(struct qemu_plugin_tb *tb, size_t n) {
  for (size_t k = 0; k < n; k++) {
    struct qemu_plugin_insn *in = qemu_plugin_tb_get_insn(tb, k);
    uint32_t w = 0, back = -(uint32_t)(k + 2);
    size_t size = qemu_plugin_insn_size(in);
    qemu_plugin_insn_data(in, &w, size);
    if (k == n - 1) return w == (size == 2 ? 0xE000 | (back & 0x7FF) : 0xEA000000 | (back & 0xFFFFFF));
    if (size == 2 ? w != 0xBF00 && w != 0x46C0 : w != 0xE320F000 && w != 0xE1A00000) return 0;
  }
  return 0;
}

static void translate(qemu_plugin_id_t id, struct qemu_plugin_tb *tb) {
  (void)id;
  size_t n = qemu_plugin_tb_n_insns(tb);
  int thumb = 0, call = 0;                       /* call: the first is SVC */
  uint64_t c = 0;
  for (size_t k = 0; k < n; k++)
    if (qemu_plugin_insn_size(qemu_plugin_tb_get_insn(tb, k)) == 2) thumb = 1;
  if (n) {
    struct qemu_plugin_insn *in = qemu_plugin_tb_get_insn(tb, 0);
    uint32_t w = 0;
    size_t size = qemu_plugin_insn_size(in);
    qemu_plugin_insn_data(in, &w, size);
    call = size == 2 ? (w & 0xFF00) == 0xDF00 : !thumb && (w & 0x0F000000) == 0x0F000000;
  }
  for (size_t k = 0; k < n; k++) {
    uint32_t w = 0;
    struct qemu_plugin_insn *in = qemu_plugin_tb_get_insn(tb, k);
    if (thumb) { c += qemu_plugin_insn_size(in) / 2; continue; }
    qemu_plugin_insn_data(in, &w, 4);
    c += cost(w);
  }
  /* A branch costs nothing, but time must go on in a loop that is nothing else.
   * A turn of a loop that does nothing takes longer here, so that QEMU has fewer
   * to do: it could hardly keep up. (A block that starts with a system call may
   * start over any number of times, and stays at 0.) */
  if (idles(tb, n)) c = 100;
  else if (!c && !call) c = 1;
  /* The check comes first, so a block that starts over isn't counted twice. */
  qemu_plugin_register_vcpu_tb_exec_cond_cb(tb, check_in, QEMU_PLUGIN_CB_RW_REGS_PC, QEMU_PLUGIN_COND_GE,
                                            cycles, SLICE, (void *)(uintptr_t)(qemu_plugin_tb_vaddr(tb) | call));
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
  if (v[0] < -4000000000LL) v[0] = -4000000000LL;
  return v[0] * 1000000000LL + v[1] * (1000000000LL / unit);
}
/* Whether Linux would refuse it as a time. */
static int not_a_time(uint64_t a, int wide) {
  int64_t v[2];
  if (wide) get(a, v, 16);
  else { int32_t w[2]; get(a, w, 8); v[0] = w[0]; v[1] = w[1]; }
  return v[0] < 0 || v[1] < 0 || v[1] > 999999999;
}
/* In ps, which can't hold a date: from 46 days ago to 46 days ahead. */
static ps_t ps(int64_t ns) {
  const int64_t most = 4000000000000000LL;
  return (ns > most ? most : ns < -most ? -most : ns) * 1000;
}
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

/* A call that goes on after a handler, or after a file was ready for another
 * thread, keeps the time limit it had. */
static ps_t deadline(int i, ps_t t) { return T[i].goes_on ? T[i].until : t; }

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
      if (waits(i) && T[i].futex == address && !T[i].inherits && !T[i].mutex && (m < 0 || T[i].t < T[m].t)) m = i;
    if (m < 0) break;
    came(m, t + COST_WAKE);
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
        start_waiting(i, deadline(i, (uint32_t)b == 0xFFFFFFFF ? T1A_NEVER : T[i].t + (ps_t)b * PS_MS));
      }
    }
    if (T[i].in == IN_WAIT && !wait_over(i, NAP_CALL)) return 0;
    uint32_t hit = T[i].irqs_hit;
    log_access(i, "irq", 0, hit);
    put(c, &hit, 4);
    return 1;
  }
  if (op == TWIN_UART) {                         /* the characters arrive one by one */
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
    return wait_over(i, NAP_CALL);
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

/* Lock or unlock a mutex with priority inheritance, as Linux does: the word
 * holds its owner's thread number, and unlocking hands it to a thread that waits. */
#define WAITERS 0x80000000u
#define OWNER 0x3FFFFFFFu
static int inheriting(int i, uint64_t a, int op, uint64_t time, uint64_t *ret) {
  uint32_t v = 0;
  if (op == 7) {                                 /* unlock */
    if (!in_order(i)) return 0;
    T[i].t += COST_SYSCALL;
    get(a, &v, 4);
    if ((v & OWNER) != (uint32_t)T[i].tid) { *ret = (uint64_t)-EPERM; return 1; }
    int m = -1, waiters = 0;
    for (int k = 0; k < nthreads; k++)
      if (T[k].inherits && T[k].futex == a && waits(k)) {
        waiters++;
        if (m < 0 || T[k].t < T[m].t) m = k;
      }
    v = m < 0 ? 0 : (uint32_t)T[m].tid | (waiters > 1 ? WAITERS : 0);
    put(a, &v, 4);
    if (m >= 0) came(m, T[i].t + COST_WAKE);
    return 1;
  }
  for (;;) {                                     /* lock, or try to */
    if (T[i].in != IN_WAIT) {
      if (!in_order(i)) return 0;
      get(a, &v, 4);
      if (!(v & OWNER)) {
        v = (uint32_t)T[i].tid | (v & WAITERS);
        put(a, &v, 4);
        T[i].t += COST_SYSCALL;
        return 1;
      }
      if ((v & OWNER) == (uint32_t)T[i].tid) { *ret = (uint64_t)-EDEADLK; return 1; }
      if (op == 8) { *ret = (uint64_t)-EAGAIN; return 1; }
      v |= WAITERS;
      put(a, &v, 4);
      ps_t until = deadline(i, time ? ps(get_ns(time, 0, 1000000000) - epoch) : T1A_NEVER);
      T[i].t += COST_SYSCALL;
      T[i].futex = a;
      T[i].inherits = 1;
      start_waiting(i, until < T[i].t ? T[i].t : until);
    }
    if (!wait_over(i, NAP_CALL)) return 0;
    int given = !T[i].futex, late = T[i].t >= T[i].wake;
    T[i].futex = T[i].inherits = 0;
    if (given) return 1;
    if (late) { *ret = (uint64_t)-ETIMEDOUT; return 1; }
    T[i].goes_on = 1;                            /* a signal without a handler: try again */
  }
}

/* Signal a condition variable, at a, whose mutex, at a2, has priority
 * inheritance: the first thread that waits gets the mutex if it's free, and
 * the others wait for it from now on. */
static int requeue(int i, uint64_t a, uint32_t v, int64_t most, uint64_t a2, uint64_t *ret) {
  uint32_t now = 0, word = 0;
  if (!in_order(i)) return 0;
  T[i].t += COST_SYSCALL;
  get(a, &now, 4);
  get(a2, &word, 4);
  if (now != v) { *ret = (uint64_t)-EAGAIN; return 1; }
  int n = 0;
  for (; n < most; n++) {
    int m = -1;
    for (int k = 0; k < nthreads; k++)
      if (waits(k) && T[k].futex == a && T[k].mutex && (m < 0 || T[k].t < T[m].t)) m = k;
    if (m < 0) break;
    if (T[m].mutex != a2) { if (!n) *ret = (uint64_t)-EINVAL; break; }
    T[m].mutex = 0;
    if (word & OWNER) { word |= WAITERS; T[m].futex = a2; T[m].inherits = 1; }
    else { word = (uint32_t)T[m].tid | (word & WAITERS); came(m, T[i].t + COST_WAKE); }
  }
  put(a2, &word, 4);
  if (n) *ret = n;
  return 1;
}

/* Whether another process, or Linux for one, could change this futex. After a
 * fork, one that isn't private to the process might be in memory they share. */
static int shared(uint64_t a, uint64_t op) {
  if (!forked || op & 128) return 0;
  for (int k = 0; k < nthreads; k++)
    if (T[k].st != FREE && T[k].ctid == a) return 0;
  return 1;
}

static int futex(int i, uint64_t a, uint64_t op, uint64_t v, uint64_t time, uint64_t a2, uint64_t v3, uint64_t *ret,
                 bool *done) {
  int dated = op >> 8 & 1, others = shared(a, op);   /* dated: the time limit is a date */
  op &= 0x7F;
  if (op == 11) others = 0;
  if (op == 0 || op == 9 || op == 11) {          /* WAIT, WAIT_BITSET, WAIT_REQUEUE_PI */
    uint32_t now = 0;
    if (T[i].in != IN_WAIT) {
      if (!in_order(i)) return 0;
      T[i].t += COST_SYSCALL;
      if (time && not_a_time(time, 0)) { *ret = (uint64_t)-EINVAL; return 1; }
      get(a, &now, 4);
      if (now != (uint32_t)v) { *ret = (uint64_t)-EAGAIN; return 1; }
      ps_t until = T1A_NEVER;
      if (time) {
        int64_t ns = get_ns(time, 0, 1000000000);
        until = op == 0 ? T[i].t + ps(ns) : ps(dated ? ns - epoch : ns);
      }
      until = deadline(i, until);
      T[i].futex = a;
      T[i].mutex = op == 11 ? a2 : 0;
      start_waiting(i, until < T[i].t ? T[i].t : until);
    }
    if (!wait_over(i, others ? NAP_BLOCK : NAP_CALL)) {
      /* Another process can't wake this thread, so it looks at the value. The
       * program's own threads wake it only with FUTEX_WAKE: if it looked at
       * the value then too, it could wake before that call, or not, depending
       * on how busy the computer is. */
      if (others && T[i].st == WAITING) {
        get(a, &now, 4);
        if (now != (uint32_t)v) { T[i].futex = 0; wake(i, hw->front); }
      }
      return 0;
    }
    if (T[i].futex && T[i].t >= T[i].wake) *ret = (uint64_t)-ETIMEDOUT;
    else if (T[i].futex && op == 11) *ret = (uint64_t)-EAGAIN;   /* it doesn't have the mutex */
    T[i].futex = T[i].mutex = T[i].inherits = 0;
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
    if (others) *done = false;                   /* and wakes the other processes' threads */
    *ret = n;
    return 1;
  }
  if (op >= 6 && op <= 8) return inheriting(i, a, op, time, ret);
  if (op == 12) return requeue(i, a, (uint32_t)v3, (int64_t)(int32_t)v + (int32_t)time, a2, ret);
  *done = false;                                 /* the rest is Linux's */
  return in_order(i);
}

/* ---- files ----
 * A thread that reads from an empty pipe or the keyboard, or writes to a full
 * pipe, waits here and not in Linux. Then a pipe between two threads works in
 * board time: the reader wakes when the writer's system call is over. Other
 * things that come from outside, such as a key, arrive at whatever board time
 * it is. And the time limits of select and poll are in board time. */

enum { LATER, FILE_READY, TIME_UP, SIGNAL };
/* at: the time limit; opens: signals that end the wait though the thread blocks them. */
static int wait_for_files(int i, const struct pollfd *p, int n, int selects, ps_t at, uint64_t opens) {
  for (;;) {
    if (T[i].in != IN_WAIT) {
      if (!in_order(i)) return LATER;
      struct pollfd now[1024];
      memcpy(now, p, n * sizeof *p);
      if (ready(now, n, selects)) return FILE_READY;   /* or an error, for Linux to report */
      if (opens && pending() & opens) return SIGNAL;
      ps_t until = deadline(i, at);
      if (until <= T[i].t) return TIME_UP;
      T[i].fds = realloc(T[i].fds, (n ? n : 1) * sizeof *p);
      memcpy(T[i].fds, p, n * sizeof *p);
      T[i].nfds = n;
      T[i].selects = selects;
      T[i].opens = opens;
      T[i].listens = opens != 0;
      start_waiting(i, until);
    }
    if (!wait_over(i, NAP_CALL)) return LATER;
    T[i].nfds = T[i].there = 0;
    T[i].until = T[i].wake;                      /* another thread may have read it first */
    T[i].goes_on = 1;
  }
}

/* Wake threads whose files are ready. t: the board time, if thread `by` may
 * have made them so. */
static void files_ready(int by, ps_t t) {
  for (int k = 0; k < nthreads; k++)
    if (k != by && T[k].st == WAITING && files_are_ready(k)) wake(k, t);
}

/* Whether a system call would wait for its file, and then for what, in *p, and
 * until when, in *at. */
static int blocks_on(int64_t num, const uint64_t *a, struct pollfd *p, ps_t *at) {
  uint64_t flags = 0;
  *p = (struct pollfd){.fd = (int)a[0], .events = POLLIN};
  *at = T1A_NEVER;
  if (!waits_for_files(num)) return 0;
  if (num == 4 || num == 146 || num == 276 || num == 289 || num == 290 || num == 296) p->events = POLLOUT;
  if (num == 289 || num == 290 || num == 291 || num == 292) flags = a[3];      /* send, sendto, recv, recvfrom */
  if (num == 296 || num == 297) flags = a[2];                                  /* sendmsg, recvmsg */
  if ((num == 276 || num == 277) && a[4]) *at = ps(get_ns(a[4], 0, 1000000000) - epoch);   /* mq_timed... */
  int mode = fcntl(p->fd, F_GETFL);
  return mode >= 0 && !(mode & O_NONBLOCK) && !(flags & MSG_DONTWAIT);
}

/* The signals that a call with a signal mask, at `mask`, lets through. */
static int let_through(uint64_t mask, uint64_t *opens) {
  uint64_t set = 0, none = 0;
  int ok = get(mask, &set, 8);
  for (int sig = 1; sig <= LAST_SIGNAL; sig++) if (ignored(sig)) none |= 1ull << (sig - 1);
  *opens = ~set_on_host(set | none);
  return ok;
}

/* select, poll and epoll_wait take time themselves, once, and their time limit
 * starts then. */
static int begins(int i, ps_t d) {
  if (T[i].in == IN_WAIT || T[i].goes_on) return 1;
  if (!in_order(i)) return 0;
  T[i].t += COST_SYSCALL;
  T[i].until = d == T1A_NEVER ? T1A_NEVER : T[i].t + d;
  T[i].goes_on = 1;
  return 1;
}

static int select_or_poll(int i, int64_t num, const uint64_t *a, uint64_t opens, uint64_t *ret, bool *done) {
  int polls = num == 168 || num == 336 || num == 414, wide = num == 413 || num == 414, n = (int)a[polls ? 1 : 0];
  uint64_t time = a[polls ? 2 : 4];
  int64_t unit = num == 142 ? 1000000 : 1000000000;
  struct pollfd p[1024];
  uint32_t set[3][32] = {{0}};
  size_t words = (n + 31) / 32;
  int count = 0;
  if (polls) { count = n; if (n && !get(a[0], p, n * sizeof *p)) { *ret = (uint64_t)-EFAULT; return 1; } }
  else {
    for (int k = 0; k < 3; k++) if (a[k + 1] && n) get(a[k + 1], set[k], words * 4);
    for (int f = 0; f < n; f++) {
      short e = (set[0][f / 32] >> f % 32 & 1 ? POLLIN : 0) | (set[1][f / 32] >> f % 32 & 1 ? POLLOUT : 0) |
                (set[2][f / 32] >> f % 32 & 1 ? POLLPRI : 0);
      if (e) p[count++] = (struct pollfd){.fd = f, .events = e};
    }
  }
  ps_t d = T1A_NEVER;
  if (num == 168) { if ((int32_t)time >= 0) d = (ps_t)(uint32_t)time * PS_MS; }
  else if (time) {
    int64_t ns = get_ns(time, wide, unit);
    if (ns < 0 || (num != 142 && not_a_time(time, wide))) { *ret = (uint64_t)-EINVAL; return 1; }
    d = ps(ns);
  }
  if (!begins(i, d)) return 0;
  int r = wait_for_files(i, p, count, !polls, T1A_NEVER, opens);
  if (r == LATER) return 0;
  if (r == SIGNAL) { *done = false; T[i].there = 1; return 1; }   /* Linux's, with this signal mask */
  if (polls) {
    int k = poll(p, n, 0);
    *ret = k < 0 ? (uint64_t)-errno : (uint64_t)k;
    if (n) put(a[0], p, n * sizeof *p);
  } else {
    fd_set f[3];
    struct timeval zero = {0, 0};
    for (int k = 0; k < 3; k++) { FD_ZERO(&f[k]); memcpy(&f[k], set[k], words * 4); }
    int k = select(n, &f[0], &f[1], &f[2], &zero);
    *ret = k < 0 ? (uint64_t)-errno : (uint64_t)k;
    for (int m = 0; k >= 0 && m < 3; m++) if (a[m + 1] && n) put(a[m + 1], &f[m], words * 4);
  }
  if (num != 168 && time) put_time(time, wide, T[i].until > T[i].t ? (T[i].until - T[i].t) / 1000 : 0, unit);
  return 1;
}

/* pause, sigsuspend and sigtimedwait. The thread waits here, and when its
 * signal has come, Linux does the call, which is over at once. pause needs no
 * more than the signal. */
static int wait_for_signal(int i, int64_t num, const uint64_t *a, uint64_t *ret, bool *done) {
  if (T[i].in != IN_WAIT) {
    if (!in_order(i)) return 0;
    uint64_t opens = 0;
    ps_t until = T1A_NEVER;
    int ok = 1;
    if (num == 179) ok = let_through(a[0], &opens);
    if (num == 177) {
      uint64_t set = 0;
      int32_t w[2];
      ok = get(a[0], &set, 8) && (!a[2] || get(a[2], w, 8));
      opens = set_on_host(set);
      if (ok && a[2]) {
        if (not_a_time(a[2], 0)) { *ret = (uint64_t)-EINVAL; return 1; }
        until = T[i].t + ps(get_ns(a[2], 0, 1000000000));
      }
    }
    T[i].there = !ok || pending() & opens;       /* not ok: Linux reports the error */
    if (T[i].there) { *done = false; return 1; }
    T[i].t += COST_SYSCALL;
    T[i].opens = opens;
    T[i].listens = 1;
    start_waiting(i, until < T[i].t ? T[i].t : until);
  }
  if (!wait_over(i, NAP_CALL)) return 0;
  if (T[i].there) *done = false;
  else *ret = (uint64_t)-EAGAIN;
  return 1;
}

/* With L held. Returns 0 if the thread must come back. *done: the call has been answered. */
static int answer(int i, int64_t num, const uint64_t *a, uint64_t *ret, bool *done) {
  *done = true;
  *ret = 0;
  switch (num) {
    case TWIN_SYSCALL:
      return twin_call(i, a[0], a[1], a[2], a[3], a[4], a[5], ret);

    case 162: case 265: case 407: {              /* nanosleep, clock_nanosleep */
      if (T[i].in != IN_WAIT) {
        if (!in_order(i)) return 0;
        uint64_t time = num == 162 ? a[0] : a[2];
        char there[8];
        if (!get(time, there, 8)) { *ret = (uint64_t)-EFAULT; return 1; }
        if (not_a_time(time, num == 407)) { *ret = (uint64_t)-EINVAL; return 1; }
        int64_t ns = get_ns(time, num == 407, 1000000000);
        ps_t until;
        if (num != 162 && (a[1] & 1)) until = ps(a[0] == 0 ? ns - epoch : ns);    /* at a time */
        else until = T[i].t + ps(ns);
        until = deadline(i, until);
        T[i].t += COST_SYSCALL;
        start_waiting(i, until < T[i].t ? T[i].t : until);
      }
      return wait_over(i, NAP_CALL);
    }
    case 142: case 168: case 335: case 336: case 413: case 414: {   /* select, poll, pselect, ppoll */
      uint32_t mask = num == 335 || num == 413 ? a[5] : num == 336 || num == 414 ? a[3] : 0;
      uint64_t opens = 0;
      if ((num == 335 || num == 413) && mask) get(mask, &mask, 4);
      if ((uint32_t)a[num == 168 || num == 336 || num == 414 ? 1 : 0] > 1024) break;
      if (mask && !let_through(mask, &opens)) { *ret = (uint64_t)-EFAULT; return in_order(i); }
      return select_or_poll(i, num, a, opens, ret, done);
    }
    case 252: case 346: {                        /* epoll_wait, epoll_pwait */
      struct pollfd p = {.fd = (int)a[0], .events = POLLIN};
      uint64_t opens = 0;
      if (num == 346 && a[4] && !let_through(a[4], &opens)) { *ret = (uint64_t)-EFAULT; return in_order(i); }
      if (!begins(i, (int32_t)a[3] < 0 ? T1A_NEVER : (ps_t)a[3] * PS_MS)) return 0;
      int r = wait_for_files(i, &p, 1, 0, T1A_NEVER, opens);
      if (r == LATER) return 0;
      *done = r == TIME_UP;
      T[i].there = !*done;
      return 1;
    }
    case 29: case 177: case 179:                 /* pause, sigtimedwait, sigsuspend */
      return wait_for_signal(i, num, a, ret, done);
    case 78: case 263: case 403: {               /* gettimeofday, clock_gettime */
      int clock = num == 78 ? 0 : (int32_t)a[0], whose = i;
      if (clock > 11) { *ret = (uint64_t)-EINVAL; return in_order(i); }
      if (clock < 0) {                           /* from pthread_getcpuclockid() */
        for (int k = 0; k < nthreads; k++) if (T[k].st != FREE && T[k].tid == ~(clock >> 3)) whose = k;
        clock = clock & 4 ? 3 : 2;
      }
      if (!in_order(i)) return 0;
      T[i].t += COST_TIME;
      int64_t ns = T[i].t / 1000, date = epoch + ns;
      if (num == 78) {
        if (a[0]) put_time(a[0], 0, date, 1000000);
        return 1;
      }
      switch (clock) {
        case 0: case 5: case 11: ns = date; break;            /* the date */
        case 2: {                                             /* the program's computing */
          ps_t sum = past;
          for (int k = 0; k < nthreads; k++) sum += T[k].busy;
          ns = sum / 1000;
          break;
        }
        case 3: ns = T[whose].busy / 1000; break;             /* the thread's */
        default: break;
      }
      put_time(a[1], num == 403, ns, 1000000000);
      return 1;
    }
    case 240: return futex(i, a[0], a[1], a[2], a[3], a[4], a[5], ret, done);

    case 2: case 190:                            /* fork, vfork */
      forked = 1;
      break;
    case 120:                                    /* clone */
      if (!in_order(i)) return 0;
      if (!(a[0] & 0x100) || a[0] & 0x4000) forked = 1;
      else {                                     /* a thread, not a process */
        clone_.pending = 1;
        clone_.from = i;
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
      t1a_forget_inputs(hw);                     /* the FPGA goes on as it is, unless the program closed it */
      hw->pid = 0;
      t1a_unlock(hw);
      for (int k = 0; k < nthreads; k++) pthread_cond_broadcast(&T[k].turn);
      *done = false;
      return 1;

    case 104: case 257: case 350:                /* setitimer, timer_create, timerfd_create */
      note(1u << 30, "this program uses a Linux timer (setitimer, alarm, timer_create or timerfd_create), which runs "
                     "on the computer's clock here, not on the T1a twin's");
      break;
    case 37: case 178: case 238: case 268: case 363: {   /* kill, sigqueue, tkill, tgkill, tgsigqueue */
      int all = num == 37 || num == 178, group = num == 268 || num == 363;   /* all: for the process, not a thread */
      int sig = (int)a[1 + group], k = 0;
      if (num != 238 && (pid_t)a[0] != getpid()) break;
      if (sig < 1 || sig > LAST_SIGNAL || sig == SIGKILL || sig == SIGSTOP) break;   /* Linux's */
      if (!in_order(i)) return 0;
      Signal s = {.sig = sig, .code = all ? SI_USER : SI_TKILL, .pid = getpid(), .uid = getuid()};
      if (num == 178 || num == 363) {
        uint32_t w[6];
        if (!get(a[2 + group], w, sizeof w)) break;
        s.code = (int)w[2]; s.pid = w[3]; s.uid = w[4]; s.value = w[5];
      }
      if (all) k = receiver(sig);                /* if every thread blocks it, Linux keeps it */
      else while (k < nthreads && (T[k].st == FREE || T[k].tid != (int)a[group])) k++;
      if (k < 0 || k == nthreads) break;
      T[i].t += COST_SYSCALL;
      if (T[k].nsignals == SIGNALS) *ret = (uint64_t)-EAGAIN;
      else send_signal(i, k, s);
      return 1;
    }
    case 256:                                    /* set_tid_address: the first thread's */
      T[i].ctid = a[0];
      break;
    case 67: case 174:                           /* sigaction, rt_sigaction */
      if (!in_order(i)) return 0;
      if (a[1] && a[0] < 65) {
        get(a[1], &handlers[a[0]], 4);
        get(a[1] + (num == 67 ? 8 : 4), &sa_flags[a[0]], 4);
      }
      break;

    /* Programs on the myRIO may do these, which Linux refuses a program here.
     * Threads' priorities make no difference on the twin. */
    case 154: case 155: case 156: case 157: {    /* sched_setparam, getparam, setscheduler, getscheduler */
      if (!in_order(i)) return 0;
      T[i].t += COST_SYSCALL;
      int k = 0;
      while (k < nthreads && (T[k].st == FREE || T[k].tid != (a[0] ? (int)a[0] : T[i].tid))) k++;
      if (k == nthreads) { *ret = (uint64_t)-ESRCH; return 1; }
      if (num == 157) { *ret = T[k].policy; return 1; }
      if (num == 155) { put(a[1], &T[k].priority, 4); return 1; }
      int policy = num == 156 ? (int)a[1] & 0xFF : T[k].policy, priority = 0;
      get(a[num == 156 ? 2 : 1], &priority, 4);
      int fixed = policy == 1 || policy == 2;    /* SCHED_FIFO, SCHED_RR */
      if (policy > 5 || (fixed ? priority < 1 || priority > 99 : priority != 0)) { *ret = (uint64_t)-EINVAL; return 1; }
      T[k].policy = policy;
      T[k].priority = priority;
      return 1;
    }
    case 96: case 97: {                          /* getpriority, setpriority, which nice() uses */
      int k = 0, nice = (int)a[2];
      while (k < nthreads && (T[k].st == FREE || T[k].tid != (a[1] ? (int)a[1] : T[i].tid))) k++;
      if (a[0] || k == nthreads) break;
      if (!in_order(i)) return 0;
      T[i].t += COST_SYSCALL;
      if (num == 96) *ret = 20 - T[k].nice;
      else T[k].nice = nice < -20 ? -20 : nice > 19 ? 19 : nice;
      return 1;
    }
    case 150: case 151: case 152: case 153:      /* mlock, munlock, mlockall, munlockall */
      if (!in_order(i)) return 0;
      T[i].t += COST_SYSCALL;
      return 1;

    case 43: case 77: {                          /* times, getrusage: the program's computing */
      if (num == 77 && ((int32_t)a[0] < 0 || !a[1])) break;
      if (!in_order(i)) return 0;
      T[i].t += COST_SYSCALL;
      ps_t sum = past;
      for (int k = 0; k < nthreads; k++) sum += T[k].busy;
      if (num == 77 && a[0] == 1) sum = T[i].busy;
      uint32_t use[18] = {0};
      if (num == 77) {
        put(a[1], use, sizeof use);
        put_time(a[1], 0, sum / 1000, 1000000);
      } else {                                   /* in 1/100 s */
        use[0] = sum / (PS_S / 100);
        if (a[0]) put(a[0], use, 16);
        *ret = T[i].t / (PS_S / 100);
      }
      return 1;
    }
  }
  struct pollfd p;
  ps_t at;
  if (blocks_on(num, a, &p, &at)) {
    int w = wait_for_files(i, &p, 1, 0, at, 0);
    if (w == LATER) return 0;
    if (w == TIME_UP) { *ret = (uint64_t)-ETIMEDOUT; return 1; }
  }
  *done = false;                                 /* everything else is Linux's */
  return in_order(i);
}

/* System calls in which Linux waits, so that other threads go on meanwhile. */
static int waits_outside(int64_t num, const uint64_t *a) {
  switch (num) {
    case 114: return !(a[2] & 1);                /* wait4, without WNOHANG */
    case 280: return !(a[3] & 1);                /* waitid */
  }
  return selects_or_polls(num);                  /* those with too many files for the plugin */
}

/* A handler has returned to the call it interrupted. Returns 1 if that's its end. */
static int call_again(int i, int64_t num, const uint64_t *a, uint64_t *ret) {
  T[i].returning = 0;
  if (!T[i].ncuts) return 0;
  Cut *c = &T[i].cuts[T[i].ncuts - 1];
  if (c->num != num || c->a[0] != a[0] || c->a[1] != a[1] || c->a[2] != a[2]) return 0;
  T[i].ncuts--;
  T[i].until = c->until;
  *ret = 0;
  if (c->then == GO_ON) { T[i].goes_on = 1; return 0; }
  if (c->then == OVER) return 1;
  *ret = (uint64_t)-EINTR;
  int64_t left = c->until > T[i].t ? (c->until - T[i].t) / 1000 : 0;
  if (num == 162 && a[1]) put_time(a[1], 0, left, 1000000000);
  if ((num == 265 || num == 407) && !(a[1] & 1) && a[3]) put_time(a[3], num == 407, left, 1000000000);
  if (num == 142 && a[4]) put_time(a[4], 0, left, 1000000);
  return 1;
}

static bool before_call(qemu_plugin_id_t id, unsigned cpu, int64_t num, uint64_t a1, uint64_t a2, uint64_t a3,
                        uint64_t a4, uint64_t a5, uint64_t a6, uint64_t a7, uint64_t a8, uint64_t *ret) {
  (void)id; (void)cpu; (void)a7; (void)a8;
  const uint64_t a[6] = {a1, a2, a3, a4, a5, a6};
  bool done = false;
  if (detached) {                                /* a child process: no hardware, the computer's clock */
    if (num == TWIN_SYSCALL) { *ret = (uint64_t)-ENOSYS; return true; }
    return false;
  }
  int i = me, over = 0;
  pthread_mutex_lock(&L);
  if (T[i].in) { qemu_plugin_u64_set(cycles, T[i].cpu, 0); T[i].bias = 0; }
  else { count(i); T[i].there = 0; }
  if (T[i].returning) over = call_again(i, num, a, ret);
  last_check = host_ns();
  if (!closing && !over && !answer(i, num, a, ret, &done)) {
    if (!T[i].in) T[i].in = IN_ORDER;
    T[i].num = num; T[i].arg1 = a1; T[i].arg2 = a2; T[i].arg3 = a3;
    *ret = RESTART;
    done = true;
    check_again(i);                              /* to see whether a signal's handler runs first */
  } else if (over) {
    T[i].t += COST_SYSCALL;
    done = true;
  } else if (!closing) {
    T[i].in = T[i].goes_on = 0;
    if (!done && num != 1) {
      T[i].passing = 1;                          /* its time comes in after_call() */
      T[i].passing_since = host_ns();
      if (!T[i].there && waits_outside(num, a)) { leave(i, OUTSIDE_WORLD); pump(); }
      if (num == 119 || num == 173) { T[i].returning = 1; check_again(i); }   /* sigreturn */
    }
  }
  /* The program is ending in another thread: this one does nothing more. */
  while (closing && num != 248 && num != 1) { pthread_mutex_unlock(&L); usleep(20000); pthread_mutex_lock(&L); }
  pthread_mutex_unlock(&L);
  return done;
}

static void after_call(qemu_plugin_id_t id, unsigned cpu, int64_t num, int64_t r) {
  (void)id; (void)cpu;
  int i = me;
  if (detached || !T[i].passing) return;
  pthread_mutex_lock(&L);
  if (num == 120 && clone_.pending) {            /* until the new thread is known here */
    int64_t end = host_ns() + STARTING;
    while (r > 0 && clone_.pending && host_ns() < end) {
      pthread_mutex_unlock(&L); usleep(50); pthread_mutex_lock(&L);
    }
    clone_.pending = 0;
  }
  T[i].passing = 0;
  T[i].t += COST_SYSCALL;                        /* not before the call: time could go on during it */
  if (T[i].st == OUTSIDE_WORLD) {                /* back, at the time it is now */
    pump();
    wake(i, hw->front);
  } else files_ready(i, T[i].t + COST_WAKE);
  if (holder != i) check_again(i);               /* it waits for its turn before it goes on */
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
    if (hw->n_events == T1A_EVENTS) {
      fprintf(stderr, "twin: %s has more than the %d inputs the twin can keep\n", path, T1A_EVENTS);
      exit(1);
    }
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
  const char *name = getenv("T1A_NAME"), *source = getenv("T1A_SOURCE"), *script = getenv("T1A_SCRIPT"), *date = getenv("T1A_EPOCH");
  t1a_lock(hw);
  if (occupied()) {
    fprintf(stderr, "twin: the T1a twin is already running %s\n", hw->name);
    t1a_unlock(hw);
    exit(1);
  }
  t1a_advance(hw, hw->grid * T1A_GRID);          /* programs start on the hardware's grid */
  t1a_forget_inputs(hw);                         /* the FPGA is reset when the program opens it */
  begin = hw->started = hw->front;
  hw->pid = getpid();
  hw->runs++;
  hw->lost = 0;
  hw->violations = hw->accesses = 0;
  hw->unsimulated = 0;
  hw->paused = 0;
  snprintf(hw->name, sizeof hw->name, "%s", name ? name : "a program");
  snprintf(hw->source, sizeof hw->source, "%s", source ? source : hw->name);
  t1a_lab_starts(hw, hw->front, name);          /* before the script's inputs, which may move the switch again */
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

static void thread_starts(qemu_plugin_id_t id, unsigned cpu) {
  (void)id;
  if (detached) return;
  pthread_mutex_lock(&L);
  int i = 0;
  while (i < THREADS && T[i].st != FREE) i++;    /* QEMU's own numbers only go up */
  if (i == THREADS) {
    fprintf(stderr, "twin: the T1a twin can run %d threads at a time\n", THREADS);
    exit(1);
  }
  me = i;
  if (!started) start();
  pthread_condattr_t c;
  pthread_condattr_init(&c);
  pthread_condattr_setclock(&c, CLOCK_MONOTONIC);
  ps_t busy = T[i].busy;                         /* of a thread before: the program's total keeps it */
  past += busy;
  free(T[i].fds);
  free(T[i].signals);
  memset(&T[i], 0, sizeof T[i]);
  pthread_cond_init(&T[i].turn, &c);
  if (i >= nthreads) nthreads = i + 1;
  T[i].cpu = cpu;
  T[i].t = clone_.pending ? clone_.t : hw->front;
  if (clone_.pending) {
    const Thread *from = &T[clone_.from];
    T[i].ctid = clone_.ctid;
    T[i].policy = from->policy; T[i].priority = from->priority; T[i].nice = from->nice;
  }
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
      if (!strcmp(d->name, "r0")) r0 = d->handle;
      if (!strcmp(d->name, "sp") || !strcmp(d->name, "r13")) sp = d->handle;
    }
    if (regs) g_array_free(regs, TRUE);
  }
}

/* QEMU is done with a thread that ended. It keeps the turn until now, and only
 * now wakes a thread that joins it: QEMU has just cleared the thread's ID, in
 * memory that the program uses again for its next thread. */
static void thread_ends(qemu_plugin_id_t id, unsigned cpu) {
  (void)id; (void)cpu;
  if (detached || closing) return;
  int i = me;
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
        if (T[i].passing && T[i].st == RUNNING && !clone_.pending && now - T[i].passing_since > OUTSIDE) leave(i, OUTSIDE_WORLD);
      if (holder < 0 || !T[holder].passing) files_ready(-1, hw->front);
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
  unpaced = fast && !strcmp(fast, "1");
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
