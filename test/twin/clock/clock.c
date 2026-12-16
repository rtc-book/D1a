/* Checks of the T1a twin's clock, as a program that runs on it.
 *
 * usage: clock CASE
 *
 * Each case prints "ok" or "FAIL" lines and what it measured. Nothing it
 * prints may depend on the computer: test/twin/clock.sh runs each case many
 * times, paced and not, on an idle and a busy computer, and compares. */
#define _GNU_SOURCE
#include <errno.h>
#include <poll.h>
#include <pthread.h>
#include <semaphore.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/select.h>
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

int main(int argc, char **argv) {
  static const struct { const char *name; void (*run)(void); } cases[] = {
    {"sleeps", sleeps}, {"periods", periods}, {"computing", computing}, {"interrupts", interrupts},
    {"locks", locks}, {"sharing", sharing}, {"signals", signals}, {"input", input},
    {"processes", processes}, {"ending", ending},
  };
  for (unsigned k = 0; k < sizeof cases / sizeof *cases; k++)
    if (argc == 2 && !strcmp(argv[1], cases[k].name)) { cases[k].run(); return failed; }
  return 2;
}
