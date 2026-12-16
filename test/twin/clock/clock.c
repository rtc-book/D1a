/* Checks of the T1a twin's clock, as a program that runs on it.
 *
 * usage: clock CASE
 *
 * Each case prints "ok" or "FAIL" lines and what it measured. Nothing it
 * prints may depend on the computer: test/twin/clock.sh runs each case many
 * times, paced and not, on an idle and a busy computer, and compares. */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <pthread.h>
#include <sched.h>
#include <semaphore.h>
#include <setjmp.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/epoll.h>
#include <sys/mman.h>
#include <sys/resource.h>
#include <sys/select.h>
#include <sys/times.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

#include "call.h"

#define TIMER_WRITE 0x1826C
#define TIMER_SET 0x1826A
#define TIMER_IRQ 1u                  /* interrupt 0 */

static int failed;
static long long now(clockid_t c) {
  struct timespec t;
  clock_gettime(c, &t);
  return t.tv_sec * 1000000000LL + t.tv_nsec;
}
#define NOW now(CLOCK_MONOTONIC)
/* ns in [lo, hi] */
static void within(const char *what, long long ns, long long lo, long long hi) {
  int ok = ns >= lo && ns <= hi;
  if (!ok) failed = 1;
  printf("%s %s: %lld ns (%lld to %lld)\n", ok ? "ok" : "FAIL", what, ns, lo, hi);
}
static void check(const char *what, int ok) {
  if (!ok) failed = 1;
  printf("%s %s\n", ok ? "ok" : "FAIL", what);
}
static void spin(int n) {
  for (volatile int i = 0; i < n; i++) { }
}
static void sleep_ns(long long ns) {
  struct timespec t = {ns / 1000000000, ns % 1000000000};
  nanosleep(&t, NULL);
}
static void open_board(void) {
  if (twin(TWIN_HELLO, 0, 0, 0, 0, 0) != TWIN_CALLS_VERSION) { printf("FAIL not on the twin\n"); exit(1); }
  twin(TWIN_OPEN, 0, 0, 0, 0, 0);
}
static uint32_t wait_irq(uint32_t irqs, long ms) {
  uint32_t hit = 0;
  twin(TWIN_IRQ_WAIT, (long)irqs, ms, (long)&hit, 0, 0);
  return hit;
}

/* Sleeps end when they should, and not later for the computer's sake. */
static void sleeps(void) {
  static const long long each[] = {0, 1000, 50000, 100000, 1000000, 5000000, 25000000};
  for (unsigned k = 0; k < sizeof each / sizeof *each; k++) {
    long long t = NOW;
    sleep_ns(each[k]);
    within("nanosleep", NOW - t - each[k], 0, 10000);
  }
  long long t = NOW;
  usleep(700);
  within("usleep 700", NOW - t - 700000, 0, 10000);
  t = NOW;
  struct timeval v = {0, 2000};
  select(0, NULL, NULL, NULL, &v);
  within("select 2 ms", NOW - t - 2000000, 0, 10000);
  t = NOW;
  poll(NULL, 0, 3);
  within("poll 3 ms", NOW - t - 3000000, 0, 10000);
}

/* A loop paced by absolute times doesn't drift. */
static void periods(void) {
  struct timespec next;
  clock_gettime(CLOCK_MONOTONIC, &next);
  long long t0 = next.tv_sec * 1000000000LL + next.tv_nsec, worst = 0;
  for (int k = 1; k <= 400; k++) {
    next.tv_nsec += 500000;
    if (next.tv_nsec >= 1000000000) { next.tv_nsec -= 1000000000; next.tv_sec++; }
    clock_nanosleep(CLOCK_MONOTONIC, TIMER_ABSTIME, &next, NULL);
    long long late = NOW - t0 - k * 500000LL;
    if (late < 0 || late > worst) worst = late;
    spin(2000);
  }
  within("latest of 400 periods of 0.5 ms", worst, 0, 10000);
}

/* The same loop takes the same time, in proportion to its length. */
static void computing(void) {
  spin(10);
  long long t0 = NOW;
  spin(100000);
  long long t1 = NOW;
  spin(200000);
  long long t2 = NOW;
  within("100000 turns of a loop", t1 - t0, 700000, 3000000);
  within("200000 turns take twice as long", (t2 - t1) - 2 * (t1 - t0), -30000, 30000);
  long long c0 = now(CLOCK_THREAD_CPUTIME_ID), m0 = NOW;
  sleep_ns(10000000);
  spin(100000);
  long long c1 = now(CLOCK_THREAD_CPUTIME_ID), m1 = NOW;
  within("the thread's clock leaves out a sleep", (m1 - m0) - (c1 - c0) - 10000000, 0, 20000);
}

/* Timer interrupts, set again in the thread that waits for them, as the labs do. */
static long long irq_at[200];
static void *isr(void *unused) {
  (void)unused;
  for (int k = 0; k < 200; k++) {
    uint32_t hit = wait_irq(TIMER_IRQ, -1);
    irq_at[k] = NOW;
    twin(TWIN_WRITE, TIMER_WRITE, 500, 0, 0, 0);
    twin(TWIN_WRITE, TIMER_SET, 1, 0, 0, 0);
    twin(TWIN_IRQ_ACK, (long)hit, 0, 0, 0, 0);
    spin(5000);                                            /* shorter than the period */
  }
  return NULL;
}
static void interrupts(void) {
  open_board();
  pthread_t t;
  pthread_create(&t, NULL, isr, NULL);
  long long t0 = NOW;
  twin(TWIN_WRITE, TIMER_WRITE, 500, 0, 0, 0);
  twin(TWIN_WRITE, TIMER_SET, 1, 0, 0, 0);
  for (int k = 0; k < 300; k++) spin(3000);               /* main computes, as in lab 6 */
  pthread_join(t, NULL);
  long long lo = irq_at[1] - irq_at[0], hi = lo;
  for (int k = 2; k < 200; k++) {
    long long d = irq_at[k] - irq_at[k - 1];
    if (d < lo) lo = d;
    if (d > hi) hi = d;
  }
  within("the first interrupt", irq_at[0] - t0, 500000, 530000);
  within("the shortest period", lo, 500000, 530000);
  within("the longest period less the shortest", hi - lo, 0, 2000);
  long long t1 = NOW;
  uint32_t hit = wait_irq(0x100, 7);
  check("a wait for an interrupt that doesn't come says so", hit == 0);
  within("and takes as long as asked", NOW - t1 - 7000000, 0, 10000);
}

/* Mutexes, condition variables, semaphores and join. */
static pthread_mutex_t m = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t c = PTHREAD_COND_INITIALIZER;
static sem_t s1, s2;
static int shared, turn;
static void *adds(void *unused) {
  (void)unused;
  for (int k = 0; k < 300; k++) {
    pthread_mutex_lock(&m);
    int v = shared;
    spin(50);
    shared = v + 1;
    pthread_mutex_unlock(&m);
    spin(20);
  }
  return NULL;
}
static void *pongs(void *unused) {
  (void)unused;
  for (int k = 0; k < 200; k++) { sem_wait(&s1); sem_post(&s2); }
  return NULL;
}
static void *signals_later(void *unused) {
  (void)unused;
  sleep_ns(4000000);
  pthread_mutex_lock(&m);
  turn = 1;
  pthread_cond_signal(&c);
  pthread_mutex_unlock(&m);
  return NULL;
}
static void *returns(void *x) { spin(100); return x; }
static void locks(void) {
  pthread_t t[4];
  for (int k = 0; k < 4; k++) pthread_create(&t[k], NULL, adds, NULL);
  for (int k = 0; k < 4; k++) pthread_join(t[k], NULL);
  check("four threads add under a mutex", shared == 1200);

  sem_init(&s1, 0, 0); sem_init(&s2, 0, 0);
  pthread_create(t, NULL, pongs, NULL);
  long long t0 = NOW;
  for (int k = 0; k < 200; k++) { sem_post(&s1); sem_wait(&s2); }
  within("200 turns of two semaphores", NOW - t0, 2000000, 8000000);
  pthread_join(t[0], NULL);

  pthread_create(t, NULL, signals_later, NULL);
  t0 = NOW;
  pthread_mutex_lock(&m);
  while (!turn) pthread_cond_wait(&c, &m);
  pthread_mutex_unlock(&m);
  within("a condition signaled after 4 ms", NOW - t0, 4000000, 4100000);
  pthread_join(t[0], NULL);

  struct timespec d;
  clock_gettime(CLOCK_REALTIME, &d);
  d.tv_nsec += 6000000;
  if (d.tv_nsec >= 1000000000) { d.tv_nsec -= 1000000000; d.tv_sec++; }
  t0 = NOW;
  pthread_mutex_lock(&m);
  int r = pthread_cond_timedwait(&c, &m, &d);
  pthread_mutex_unlock(&m);
  check("a timed wait times out", r == ETIMEDOUT);
  within("after 6 ms", NOW - t0, 5990000, 6020000);

  int sum = 0;
  for (int k = 0; k < 60; k++) {
    void *v;
    pthread_create(t, NULL, returns, (void *)(long)k);
    pthread_join(t[0], &v);
    sum += (int)(long)v;
  }
  check("60 threads, one after another", sum == 1770);
}

/* Two threads that compute get the same share, and one that sleeps wakes on time. */
static volatile int stop;
static long turns[2];
static void *computes(void *x) {
  long n = 0;
  while (!stop) { spin(100); n++; }
  turns[(long)x] = n;
  return NULL;
}
static void sharing(void) {
  pthread_t t[2];
  for (long k = 0; k < 2; k++) pthread_create(&t[k], NULL, computes, (void *)k);
  long long worst = 0;
  for (int k = 0; k < 50; k++) {
    long long t0 = NOW;
    sleep_ns(1000000);
    long long late = NOW - t0 - 1000000;
    if (late > worst) worst = late;
  }
  stop = 1;
  pthread_join(t[0], NULL);
  pthread_join(t[1], NULL);
  within("the latest of 50 sleeps of 1 ms", worst, 0, 10000);
  printf("turns %ld %ld\n", turns[0], turns[1]);
  long d = turns[0] - turns[1];
  check("two threads that compute advance together", d > -60 && d < 60 && turns[0] > 1000);
}

/* Signals: a handler runs in the middle of a sleep or a wait. */
static volatile sig_atomic_t got;
static void handler(int n) { (void)n; got++; }
static pthread_t main_thread;
static void *kills(void *unused) {
  (void)unused;
  sleep_ns(3000000);
  pthread_kill(main_thread, SIGUSR1);
  return NULL;
}
static void *waits_for_ever(void *unused) {
  wait_irq(2, -1);
  return unused;
}
static void *sleeps_for_ever(void *unused) {
  for (;;) sleep(1000);
  return unused;
}
static void *cancels(void *unused) {
  pthread_t t;
  pthread_create(&t, NULL, sleeps_for_ever, NULL);
  sleep_ns(2000000);
  pthread_cancel(t);
  void *r;
  pthread_join(t, &r);
  check("and says so", r == PTHREAD_CANCELED);
  return unused;
}
static void signals(void) {
  struct sigaction a = {.sa_handler = handler};
  sigaction(SIGUSR1, &a, NULL);
  main_thread = pthread_self();
  pthread_t t;
  pthread_create(&t, NULL, kills, NULL);
  struct timespec want = {0, 50000000}, left = {0, 0};
  int r = nanosleep(&want, &left);
  check("a signal ends a sleep", r == -1 && errno == EINTR && got == 1);
  check("which says what was left", left.tv_nsec > 40000000 && left.tv_nsec < 47100000);
  pthread_join(t, NULL);

  long long t0 = NOW;
  signal(SIGUSR1, SIG_IGN);
  pthread_create(&t, NULL, kills, NULL);
  sleep_ns(20000000);
  within("a signal that's ignored doesn't end a sleep", NOW - t0 - 20000000, 0, 100000);
  pthread_join(t, NULL);

  sigaction(SIGUSR1, &a, NULL);
  t0 = NOW;
  pthread_create(&t, NULL, cancels, NULL);
  pthread_join(t, NULL);
  within("a thread that waits for ever is canceled", NOW - t0, 2000000, 2300000);

  a.sa_flags = SA_RESTART;
  sigaction(SIGUSR1, &a, NULL);
  open_board();
  twin(TWIN_WRITE, TIMER_WRITE, 8000, 0, 0, 0);
  twin(TWIN_WRITE, TIMER_SET, 1, 0, 0, 0);
  pthread_create(&t, NULL, kills, NULL);
  check("a wait for an interrupt goes on after a handler", wait_irq(TIMER_IRQ, -1) == TIMER_IRQ && got == 2);
  pthread_join(t, NULL);
  raise(SIGUSR1);
  check("a thread signals itself", got == 3);
}

/* Reading input from the computer, while another thread keeps its periods. */
static void *keeps_time(void *late) {
  long long worst = 0;
  while (!stop) {
    long long t0 = NOW;
    sleep_ns(1000000);
    long long l = NOW - t0 - 1000000;
    if (l > worst) worst = l;
  }
  *(long long *)late = worst;
  return NULL;
}
static void input(void) {
  char line[40] = "";
  long long late = 0;
  pthread_t t;
  pthread_create(&t, NULL, keeps_time, &late);
  int ok = fgets(line, sizeof line, stdin) != NULL;
  stop = 1;
  pthread_join(t, NULL);
  check("a line arrives", ok && !strcmp(line, "hello\n"));
  within("the other thread's sleeps aren't late", late, 0, 10000);
  ok = fgets(line, sizeof line, stdin) == NULL;
  check("then the end of the input", ok);
}

/* A child process, and the date. */
static void processes(void) {
  time_t t = time(NULL);
  printf("the date is %ld\n", (long)t);
  fflush(stdout);
  pid_t p = fork();
  if (p == 0) _exit(7);
  int st = 0;
  check("wait gives the child's status", waitpid(p, &st, 0) == p && WIFEXITED(st) && WEXITSTATUS(st) == 7);
  long long t0 = NOW;
  sleep_ns(1000000);
  within("and sleeps are right after it", NOW - t0 - 1000000, 0, 10000);
}

/* The program ends while other threads wait for ever. */
static void *computes_for_ever(void *unused) {
  for (;;) spin(1000);
  return unused;
}
static void ending(void) {
  open_board();
  pthread_t t;
  pthread_create(&t, NULL, waits_for_ever, NULL);
  pthread_create(&t, NULL, computes_for_ever, NULL);
  sleep_ns(2000000);
  check("ends with threads waiting and computing", 1);
}

/* Time limits that have passed, and times that aren't times. The run's date is
 * one for which a limit in 1970 once overflowed. */
static void limits(void) {
  sem_t s;
  sem_init(&s, 0, 0);
  struct timespec past = {0, 5000000}, odd = {0, 1500000000}, negative = {-1, 0};
  long long t0 = NOW;
  check("sem_timedwait with a limit in 1970 ends at once", sem_timedwait(&s, &past) == -1 && errno == ETIMEDOUT);
  within("it took", NOW - t0, 0, 200000);
  check("nanosleep refuses 1.5e9 ns", nanosleep(&odd, NULL) == -1 && errno == EINVAL);
  check("and negative times", nanosleep(&negative, NULL) == -1 && errno == EINVAL);
  struct timeval v = {0, 5000};
  t0 = NOW;
  select(0, NULL, NULL, NULL, &v);
  within("select sleeps", NOW - t0 - 5000000, 0, 10000);
  check("and leaves nothing of its time limit", v.tv_sec == 0 && v.tv_usec == 0);
  struct rusage a, b;
  getrusage(RUSAGE_SELF, &a);
  t0 = NOW;
  spin(300000);
  long long t1 = NOW;
  getrusage(RUSAGE_SELF, &b);
  long long used = (b.ru_utime.tv_sec - a.ru_utime.tv_sec) * 1000000000LL + (b.ru_utime.tv_usec - a.ru_utime.tv_usec) * 1000LL;
  within("getrusage has the time computed", used - (t1 - t0), -10000, 10000);
  struct tms use;
  clock_t c0 = times(&use);
  sleep_ns(50000000);
  check("times() is board time, with and without an address", times(NULL) - c0 == 5);
  check("nice() gives the new value", nice(5) == 5 && nice(0) == 5);
}

/* Many threads that meet at a barrier, share a lock and wait for a broadcast,
 * some with a time limit; and others that come and go, detached. */
#define CROWD 24
static pthread_barrier_t meet;
static pthread_rwlock_t book = PTHREAD_RWLOCK_INITIALIZER;
static pthread_mutex_t gate = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t opens = PTHREAD_COND_INITIALIZER;
static sem_t gone;
static int round_, written;
static uint64_t history = 14695981039346656037u;
static void record(long long v) {                /* with the gate locked */
  history = (history ^ (uint64_t)v) * 1099511628211u;
}
static void *one_of_many(void *x) {
  long k = (long)x;
  unsigned dice = (unsigned)k * 7919 + 1;
  for (int n = 0; n < 6; n++) {
    dice = dice * 1103515245 + 12345;
    spin(dice >> 20 & 1023);
    pthread_barrier_wait(&meet);
    int seen;
    if ((dice >> 8 & 7) == 0) { pthread_rwlock_wrlock(&book); seen = written += k; spin(200); }
    else { pthread_rwlock_rdlock(&book); seen = written; spin(100); }
    pthread_rwlock_unlock(&book);
    pthread_mutex_lock(&gate);
    record(k); record(seen); record(NOW);
    while (round_ <= n) {
      if (k % 3) { pthread_cond_wait(&opens, &gate); continue; }
      struct timespec d;
      clock_gettime(CLOCK_REALTIME, &d);
      d.tv_nsec += 300000;
      if (d.tv_nsec >= 1000000000) { d.tv_sec++; d.tv_nsec -= 1000000000; }
      pthread_cond_timedwait(&opens, &gate, &d);
    }
    record(NOW);
    pthread_mutex_unlock(&gate);
  }
  return NULL;
}
static void *passer_by(void *x) {
  spin((long)x * 13 % 700);
  pthread_mutex_lock(&gate);
  record(NOW);
  pthread_mutex_unlock(&gate);
  sem_post(&gone);
  return NULL;
}
static void crowd(void) {
  pthread_t t[CROWD], d;
  pthread_attr_t detached;
  pthread_barrier_init(&meet, NULL, CROWD);
  sem_init(&gone, 0, 0);
  pthread_attr_init(&detached);
  pthread_attr_setdetachstate(&detached, PTHREAD_CREATE_DETACHED);
  for (long k = 0; k < CROWD; k++) pthread_create(&t[k], NULL, one_of_many, (void *)k);
  for (int n = 0; n < 6; n++) {
    sleep_ns(1300000);
    for (long k = 0; k < 10; k++) pthread_create(&d, &detached, passer_by, (void *)(n * 100 + k));
    pthread_mutex_lock(&gate);
    round_++;
    pthread_cond_broadcast(&opens);
    pthread_mutex_unlock(&gate);
  }
  for (int k = 0; k < CROWD; k++) pthread_join(t[k], NULL);
  for (int k = 0; k < 60; k++) sem_wait(&gone);
  printf("ok what happened, and when: %016llx, until %lld ns\n", (unsigned long long)history, NOW);
  /* More threads than the twin runs at a time, but never more than two. */
  pthread_t a, b;
  int bad = 0;
  pthread_create(&a, NULL, returns, NULL);
  for (int k = 0; k < 400; k++) { bad |= pthread_create(&b, NULL, returns, NULL); pthread_join(a, NULL); a = b; }
  pthread_join(a, NULL);
  check("400 threads, two at a time", !bad);
}

/* What a signal's handler does to the call it interrupts. */
static volatile int handled;
static volatile long long slept_in_handler;
static sigjmp_buf out;
static struct timespec nap = {0, 20000000};
static pthread_t first;
static void counts(int n) { (void)n; handled++; }
static void naps(int n) { (void)n; long long t0 = NOW; nanosleep(&nap, NULL); slept_in_handler = NOW - t0; }
static void leaves(int n) { (void)n; siglongjmp(out, 1); }
static void on_signal(void (*f)(int), int flags) {
  struct sigaction a = {.sa_handler = f, .sa_flags = flags};
  sigaction(SIGUSR1, &a, NULL);
}
static void *one_signal(void *unused) { sleep_ns(5000000); pthread_kill(first, SIGUSR1); return unused; }
static void *signal_then_post(void *s) { one_signal(NULL); sleep_ns(5000000); sem_post(s); return NULL; }
static void *two_signals(void *unused) { sleep_ns(5000000); pthread_kill(first, SIGUSR1); pthread_kill(first, SIGUSR1); return unused; }
static void interrupted(void) {
  pthread_t t;
  sem_t s;
  sem_init(&s, 0, 0);
  first = pthread_self();
  on_signal(counts, 0);
  long long t0 = NOW;
  pthread_create(&t, NULL, signal_then_post, &s);
  check("sem_wait ends with EINTR", sem_wait(&s) == -1 && errno == EINTR && handled == 1);
  within("when the signal came", NOW - t0 - 5000000, 0, 200000);
  check("and then waits", sem_wait(&s) == 0);
  pthread_join(t, NULL);
  on_signal(counts, SA_RESTART);
  t0 = NOW;
  pthread_create(&t, NULL, signal_then_post, &s);
  check("with SA_RESTART it goes on waiting", sem_wait(&s) == 0 && handled == 2);
  within("until the post", NOW - t0 - 10000000, 0, 200000);
  pthread_join(t, NULL);
  struct timeval v = {0, 20000};
  pthread_create(&t, NULL, one_signal, NULL);
  check("select ends with EINTR, whatever the flag", select(0, NULL, NULL, NULL, &v) == -1 && errno == EINTR);
  pthread_join(t, NULL);
  handled = 0;
  pthread_create(&t, NULL, two_signals, NULL);
  nanosleep(&nap, NULL);
  pthread_join(t, NULL);
  printf("ok two signals at once were handled %d time%s\n", handled, handled == 1 ? "" : "s");
  on_signal(naps, 0);
  t0 = NOW;
  pthread_create(&t, NULL, one_signal, NULL);
  check("a sleep that the same sleep in a handler cuts ends with EINTR", nanosleep(&nap, NULL) == -1 && errno == EINTR);
  within("after it", NOW - t0 - 25000000, 0, 100000);
  within("and that one wasn't cut", slept_in_handler - 20000000, 0, 10000);
  pthread_join(t, NULL);
  on_signal(leaves, 0);
  pthread_create(&t, NULL, one_signal, NULL);
  if (!sigsetjmp(out, 1)) nanosleep(&nap, NULL);
  t0 = NOW;
  nanosleep(&nap, NULL);
  within("a sleep after a handler that left with siglongjmp", NOW - t0 - 20000000, 0, 10000);
  pthread_join(t, NULL);
}

/* Two threads that talk through pipes, and questions that don't wait. */
static int there[2], back[2];
static void *answers(void *unused) {
  char c;
  while (read(there[0], &c, 1) == 1) if (write(back[1], &c, 1) != 1) break;
  return unused;
}
static void *writes_later(void *unused) {
  sleep_ns(3000000);
  if (write(back[1], "x", 1) != 1) failed = 1;
  return unused;
}
static void files(void) {
  pthread_t t;
  char c = 0;
  check("two pipes", !pipe(there) && !pipe(back));
  pthread_create(&t, NULL, answers, NULL);
  long long t0 = NOW;
  for (int k = 0; k < 25; k++) {
    sleep_ns(1000000);
    if (write(there[1], &c, 1) != 1 || read(back[0], &c, 1) != 1) failed = 1;
  }
  within("25 times 1 ms, a question and its answer", NOW - t0 - 25000000, 0, 1000000);
  close(there[1]);
  pthread_join(t, NULL);
  fd_set f;
  struct timeval v = {0, 0};
  t0 = NOW;
  for (int k = 0; k < 100; k++) {
    FD_ZERO(&f);
    FD_SET(back[0], &f);
    if (select(back[0] + 1, &f, NULL, NULL, &v) || FD_ISSET(back[0], &f)) failed = 1;
    struct pollfd p = {.fd = back[0], .events = POLLIN};
    if (poll(&p, 1, 0)) failed = 1;
  }
  within("200 looks at an empty pipe", NOW - t0, 0, 2000000);
  FD_ZERO(&f);
  FD_SET(back[0], &f);
  v = (struct timeval){0, 2000};
  t0 = NOW;
  check("select gives up", select(back[0] + 1, &f, NULL, NULL, &v) == 0 && !FD_ISSET(back[0], &f));
  within("at its time limit", NOW - t0 - 2000000, 0, 20000);
  struct pollfd p = {.fd = back[0], .events = POLLIN};
  t0 = NOW;
  pthread_create(&t, NULL, writes_later, NULL);
  check("poll sees what another thread writes", poll(&p, 1, 10000) == 1 && p.revents == POLLIN);
  within("when it does", NOW - t0 - 3000000, 0, 200000);
  pthread_join(t, NULL);
  check("and it's there", read(back[0], &c, 1) == 1 && c == 'x');
  fcntl(back[0], F_SETFL, O_NONBLOCK);
  t0 = NOW;
  check("a read that mustn't wait doesn't", read(back[0], &c, 1) == -1 && errno == EAGAIN);
  within("it took", NOW - t0, 0, 20000);
}

/* Threads with priorities, as a program on the myRIO can make them, and a
 * mutex with priority inheritance. */
static pthread_mutex_t heir;
static void *holds_and_lets_go(void *unused) {
  for (int k = 0; k < 4; k++) {
    pthread_mutex_lock(&heir);
    sleep_ns(2000000);
    pthread_mutex_unlock(&heir);
    sleep_ns(500000);
  }
  return unused;
}
static pthread_cond_t bell = PTHREAD_COND_INITIALIZER;
static int rung, answered;
static void *rings(void *unused) {
  for (int k = 0; k < 3; k++) {
    sleep_ns(5000000);
    pthread_mutex_lock(&heir);
    rung++;
    pthread_cond_signal(&bell);
    spin(1000);
    pthread_mutex_unlock(&heir);
  }
  return unused;
}
static void *waits_for_three(void *unused) {
  pthread_mutex_lock(&heir);
  while (rung < 3) pthread_cond_wait(&bell, &heir);
  answered++;
  spin(1000);
  pthread_mutex_unlock(&heir);
  return unused;
}
/* Two signals to a thread that waits for the mutex, a little apart. */
static volatile int held;
static volatile sig_atomic_t interruptions;
static void interrupts_it(int n) { (void)n; interruptions++; }
static void *signals_twice(void *waiter) {
  for (int k = 0; k < 60; k++) {
    pthread_mutex_lock(&heir);
    held = 1;
    sleep_ns(1000000);
    pthread_kill(*(pthread_t *)waiter, SIGUSR1);
    spin(k * 4);
    pthread_kill(*(pthread_t *)waiter, SIGUSR2);
    sleep_ns(300000);
    held = 0;
    pthread_mutex_unlock(&heir);
    sleep_ns(500000);
  }
  return NULL;
}
static void priorities(void) {
  pthread_attr_t a;
  struct sched_param p = {.sched_priority = 50}, q = {0};
  int policy = 0;
  pthread_t t;
  pthread_attr_init(&a);
  pthread_attr_setinheritsched(&a, PTHREAD_EXPLICIT_SCHED);
  pthread_attr_setschedpolicy(&a, SCHED_FIFO);
  pthread_attr_setschedparam(&a, &p);
  check("a thread with SCHED_FIFO starts", pthread_create(&t, &a, holds_and_lets_go, NULL) == 0);
  pthread_join(t, NULL);
  check("a thread's priority can be set", pthread_setschedparam(pthread_self(), SCHED_RR, &p) == 0);
  pthread_getschedparam(pthread_self(), &policy, &q);
  check("and read", policy == SCHED_RR && q.sched_priority == 50);
  p.sched_priority = 100;
  check("but not to 100", pthread_setschedparam(pthread_self(), SCHED_RR, &p) == EINVAL);
  pthread_mutexattr_t m;
  pthread_mutexattr_init(&m);
  pthread_mutexattr_setprotocol(&m, PTHREAD_PRIO_INHERIT);
  check("a mutex with priority inheritance", pthread_mutex_init(&heir, &m) == 0);
  pthread_create(&t, NULL, holds_and_lets_go, NULL);
  sleep_ns(1000000);
  for (int k = 0; k < 4; k++) {
    long long t0 = NOW;
    pthread_mutex_lock(&heir);
    within("waited for it", NOW - t0, 900000, 1800000);
    sleep_ns(1000000);
    pthread_mutex_unlock(&heir);
    sleep_ns(300000);
  }
  pthread_join(t, NULL);

  pthread_create(&t, NULL, rings, NULL);
  for (int k = 1; k <= 3; k++) {
    long long t0 = NOW;
    pthread_mutex_lock(&heir);
    while (rung < k) pthread_cond_wait(&bell, &heir);
    pthread_mutex_unlock(&heir);
    within("a condition variable with that mutex", NOW - t0, 4900000, 5200000);
  }
  pthread_join(t, NULL);
  struct timespec d;
  clock_gettime(CLOCK_REALTIME, &d);
  d.tv_nsec += 4000000;
  if (d.tv_nsec >= 1000000000) { d.tv_sec++; d.tv_nsec -= 1000000000; }
  pthread_mutex_lock(&heir);
  check("which has a time limit", pthread_cond_timedwait(&bell, &heir, &d) == ETIMEDOUT);
  rung = 0;
  pthread_mutex_unlock(&heir);
  pthread_t w[4];
  for (int k = 0; k < 4; k++) pthread_create(&w[k], NULL, waits_for_three, NULL);
  sleep_ns(1000000);
  pthread_mutex_lock(&heir);
  rung = 3;
  pthread_cond_broadcast(&bell);
  pthread_mutex_unlock(&heir);
  for (int k = 0; k < 4; k++) pthread_join(w[k], NULL);
  check("and a broadcast", answered == 4);

  struct sigaction s = {.sa_handler = interrupts_it};
  sigaction(SIGUSR1, &s, NULL);
  sigaction(SIGUSR2, &s, NULL);
  pthread_t self = pthread_self();
  int both = 0;
  pthread_create(&t, NULL, signals_twice, &self);
  for (int k = 0; k < 60; k++) {
    while (!held) sleep_ns(50000);
    pthread_mutex_lock(&heir);
    both += held;
    pthread_mutex_unlock(&heir);
  }
  pthread_join(t, NULL);
  check("signals don't give a thread a mutex that another one has", both == 0 && interruptions == 120);
}

/* main ends before another thread, which joins it and ends the program. */
static void *outlives(void *main_) {
  check("main can be joined", pthread_join(*(pthread_t *)main_, NULL) == 0);
  within("when it ends", NOW, 7000000, 9000000);
  fflush(stdout);
  return NULL;
}
static void leaving(void) {
  pthread_t t;
  first = pthread_self();
  pthread_create(&t, NULL, outlives, &first);
  sleep_ns(7000000);
  pthread_exit(NULL);
}

/* Semaphores in memory shared with a child process. */
static void sharedmem(void) {
  sem_t *s = mmap(NULL, 4096, PROT_READ | PROT_WRITE, MAP_SHARED | MAP_ANONYMOUS, -1, 0);
  sem_init(&s[0], 1, 0);
  sem_init(&s[1], 1, 0);
  fflush(stdout);
  pid_t p = fork();
  if (p == 0) {
    for (int k = 0; k < 5; k++) { sem_wait(&s[0]); sem_post(&s[1]); }
    _exit(0);
  }
  for (int k = 0; k < 5; k++) { sem_post(&s[0]); sem_wait(&s[1]); sleep_ns(5000000); }
  check("five rounds with a child process", waitpid(p, NULL, 0) == p);
}

/* main does nothing, for ever, while a thread does the work. */
static void *works(void *unused) {
  long long worst = 0;
  for (int k = 1; k <= 5; k++) {
    long long t0 = NOW;
    sleep_ns(10000000);
    if (NOW - t0 - 10000000 > worst) worst = NOW - t0 - 10000000;
  }
  within("a thread's sleeps while main does while (1);", worst, 0, 10000);
  exit(failed);
  return unused;
}
static void nothing(void) {
  pthread_t t;
  pthread_create(&t, NULL, works, NULL);
  while (1);
}

/* Signals that end no wait: ignored or blocked ones, some sent just after the
 * thread was woken; and ones that come just after the data. */
static int pokes_with_sem;
static void *pokes(void *s) {
  for (int k = 0; k < 10; k++) {
    sleep_ns(5000000);
    if (k % 3 == 0) pthread_kill(first, SIGUSR1);
    sleep_ns(1000000);
    if (pokes_with_sem) sem_post(s);
    else {
      pthread_mutex_lock(&m);
      turn = 1;
      pthread_cond_signal(&c);
      pthread_mutex_unlock(&m);
    }
    pthread_kill(first, SIGUSR1);
  }
  return NULL;
}
static void *writes_and_signals(void *unused) {
  for (int k = 0; k < 9; k++) {
    sleep_ns(5000000);
    if (write(there[1], "x", 1) != 1) failed = 1;
    pthread_kill(first, SIGUSR1);
  }
  return unused;
}
static void undisturbed(void) {
  pthread_t t;
  sem_t s;
  sigset_t usr1;
  first = pthread_self();
  sem_init(&s, 0, 0);
  sigemptyset(&usr1);
  sigaddset(&usr1, SIGUSR1);
  for (int how = 0; how < 4; how++) {
    pokes_with_sem = how & 1;
    signal(SIGUSR1, how < 2 ? SIG_IGN : SIG_DFL);
    pthread_sigmask(how < 2 ? SIG_UNBLOCK : SIG_BLOCK, &usr1, NULL);
    long long t0 = NOW;
    pthread_create(&t, NULL, pokes, &s);
    for (int k = 0; k < 10; k++) {
      if (pokes_with_sem) { if (sem_wait(&s)) failed = 1; continue; }
      pthread_mutex_lock(&m);
      while (!turn) pthread_cond_wait(&c, &m);
      turn = 0;
      pthread_mutex_unlock(&m);
    }
    within(how < 2 ? "ten waits, with signals it ignores" : "ten waits, with signals it blocks", NOW - t0, 60000000, 61000000);
    pthread_join(t, NULL);
  }
  on_signal(counts, 0);
  pthread_sigmask(SIG_UNBLOCK, &usr1, NULL);
  check("the one that waited is handled when it's unblocked", handled == 1);
  handled = 0;
  if (pipe(there)) failed = 1;
  pthread_create(&t, NULL, writes_and_signals, NULL);
  int good = 0;
  for (int k = 0; k < 9; k++) {
    char x;
    struct pollfd p = {.fd = there[0], .events = POLLIN};
    fd_set f;
    FD_ZERO(&f);
    FD_SET(there[0], &f);
    if (k % 3 == 1) good += poll(&p, 1, 1000) == 1;
    if (k % 3 == 2) good += select(there[0] + 1, &f, NULL, NULL, NULL) == 1;
    if (k % 3 == 0) { good += read(there[0], &x, 1) == 1; continue; }
    sleep_ns(1000000);
    if (read(there[0], &x, 1) != 1) failed = 1;
  }
  pthread_join(t, NULL);
  check("data that was there before the signal is read", good == 9 && handled == 9);
}

/* Threads that wait for signals, and calls with a signal mask. */
static volatile long count;
static long counted[20];
static volatile int rounds;
static void *kills_process(void *unused) {
  for (int k = 0; k < 3; k++) { sleep_ns(5000000); kill(getpid(), SIGUSR1); }
  return unused;
}
static void *opens_it(void *unused) {            /* main blocks the signal, this thread doesn't */
  sigset_t s;
  sigemptyset(&s);
  sigaddset(&s, SIGUSR1);
  pthread_sigmask(SIG_UNBLOCK, &s, NULL);
  for (int k = 0; k < 3; k++) if (nanosleep(&nap, NULL) == 0) failed = 1;
  return unused;
}
static void *signal_then_count(void *unused) {
  for (int k = 0; k < 20; k++) {
    sleep_ns(3000000);
    count = 0;
    handled = 0;
    pthread_kill(first, SIGUSR1);
    while (!handled) count++;
    counted[k] = count;
  }
  rounds = 1;
  pthread_kill(first, SIGUSR1);
  return unused;
}
static long long heard, told_;
static int values;
static void hears(int n, siginfo_t *i, void *u) { (void)n; (void)u; heard = NOW; values = values * 10 + i->si_value.sival_int; }
static void *queues(void *unused) {
  for (int k = 1; k <= 3; k++) {
    sleep_ns(3000000);
    union sigval v = {.sival_int = k};
    told_ = NOW;
    pthread_sigqueue(first, SIGRTMIN + 2, v);
  }
  return unused;
}
static void listening(void) {
  pthread_t t, u;
  sigset_t usr1, none;
  struct timespec five = {0, 5000000};
  int n = 0;
  first = pthread_self();
  sigemptyset(&none);
  sigemptyset(&usr1);
  sigaddset(&usr1, SIGUSR1);
  pthread_sigmask(SIG_BLOCK, &usr1, NULL);

  pthread_kill(first, SIGUSR1);
  sigwait(&usr1, &n);                            /* the first call also looks the function up */
  pthread_kill(first, SIGUSR1);
  long long t0 = NOW;
  sigwait(&usr1, &n);
  within("sigwait for a signal that has come doesn't wait", NOW - t0, 0, 10000);
  check("and gives its number", n == SIGUSR1);
  pthread_create(&t, NULL, one_signal, NULL);
  t0 = NOW;
  check("sigwait for one that another thread sends", sigwait(&usr1, &n) == 0 && n == SIGUSR1);
  within("when it does", NOW - t0 - 5000000, 0, 200000);
  pthread_join(t, NULL);
  t0 = NOW;
  pthread_create(&t, NULL, kills_process, NULL);
  for (int k = 0; k < 3; k++) sigwait(&usr1, &n);
  within("three for the process", NOW - t0 - 15000000, 0, 200000);
  pthread_join(t, NULL);

  t0 = NOW;
  check("sigtimedwait gives up", sigtimedwait(&usr1, NULL, &five) == -1 && errno == EAGAIN);
  within("at its time limit", NOW - t0 - 5000000, 0, 10000);
  t0 = NOW;
  check("so does pselect with a signal mask", pselect(0, NULL, NULL, NULL, &five, &none) == 0);
  within("at its own", NOW - t0 - 5000000, 0, 10000);
  int e = epoll_create(1), f[2];
  struct epoll_event v = {.events = EPOLLIN};
  if (pipe(f) || epoll_ctl(e, EPOLL_CTL_ADD, f[0], &v)) failed = 1;
  t0 = NOW;
  check("and epoll_wait", epoll_wait(e, &v, 1, 5) == 0);
  within("too", NOW - t0 - 5000000, 0, 10000);
  if (write(f[1], "x", 1) != 1) failed = 1;
  t0 = NOW;
  check("epoll_wait has what is there", epoll_wait(e, &v, 1, 5) == 1 && v.events == EPOLLIN);
  within("at once", NOW - t0, 0, 10000);

  on_signal(counts, SA_RESTART);
  pthread_create(&t, NULL, one_signal, NULL);
  t0 = NOW;
  check("ppoll lets a signal through", ppoll(NULL, 0, NULL, &none) == -1 && errno == EINTR && handled == 1);
  within("when it comes", NOW - t0 - 5000000, 0, 200000);
  pthread_join(t, NULL);
  pthread_create(&t, NULL, one_signal, NULL);
  t0 = NOW;
  check("and so does sigsuspend", sigsuspend(&none) == -1 && errno == EINTR && handled == 2);
  within("then", NOW - t0 - 5000000, 0, 200000);
  pthread_join(t, NULL);
  pthread_create(&t, NULL, one_signal, NULL);
  sleep_ns(8000000);
  check("a blocked signal waits", handled == 2);
  t0 = NOW;
  check("for sigsuspend", sigsuspend(&none) == -1 && handled == 3);
  within("which is over at once", NOW - t0, 0, 20000);
  pthread_join(t, NULL);

  handled = 0;
  pthread_create(&t, NULL, opens_it, NULL);
  pthread_create(&u, NULL, kills_process, NULL);
  pthread_join(u, NULL);
  pthread_join(t, NULL);
  check("a signal for the process goes to the thread that doesn't block it", handled == 3);

  pthread_sigmask(SIG_UNBLOCK, &usr1, NULL);
  pthread_create(&t, NULL, signal_then_count, NULL);
  while (!rounds) pause();
  pthread_join(t, NULL);
  printf("ok a thread counts until a handler has run elsewhere:");
  for (int k = 0; k < 20; k++) printf(" %ld", counted[k]);
  printf("\n");

  struct sigaction a = {.sa_sigaction = hears, .sa_flags = SA_SIGINFO};
  sigaction(SIGRTMIN + 2, &a, NULL);
  pthread_create(&t, NULL, queues, NULL);
  for (int k = 0; k < 3; k++) {
    nanosleep(&nap, NULL);
    within("a real-time signal's handler runs after", heard - told_, 0, 20000);
  }
  check("and has its values", values == 123);
  pthread_join(t, NULL);
}

int main(int argc, char **argv) {
  static const struct { const char *name; void (*run)(void); } cases[] = {
    {"sleeps", sleeps}, {"periods", periods}, {"computing", computing}, {"interrupts", interrupts},
    {"locks", locks}, {"sharing", sharing}, {"signals", signals}, {"input", input},
    {"processes", processes}, {"ending", ending},
    {"limits", limits}, {"crowd", crowd}, {"interrupted", interrupted}, {"files", files},
    {"priorities", priorities}, {"leaving", leaving}, {"sharedmem", sharedmem},
    {"nothing", nothing}, {"undisturbed", undisturbed}, {"listening", listening},
  };
  for (unsigned k = 0; k < sizeof cases / sizeof *cases; k++)
    if (argc == 2 && !strcmp(argv[1], cases[k].name)) { cases[k].run(); return failed; }
  return 2;
}
