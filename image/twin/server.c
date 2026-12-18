/* Serves the twin's panel, at http://localhost:4770, and keeps the simulated
 * T1a going while no lab program runs: a motor coasts to a stop and the
 * function generator goes on. While a program runs, the clock (clock.c) does.
 *
 *   GET  /                 the panel (panel/)
 *   GET  /state?...        the T1a's state, and an oscilloscope trace, as JSON
 *   POST /input            inputs, one a line: "key 5", "gen sine 2 10", ...
 *
 * usage: twin-server [--port N] [--shm FILE] [--panel FOLDER] [--workspace FOLDER]
 *
 * With --workspace, the state says where the workspace runs labs (its
 * .myrio/target), so the panel can say when they run on the board instead.
 */
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <ctype.h>
#include <errno.h>
#include <fcntl.h>
#include <math.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <poll.h>
#include <signal.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

#include "t1a.h"

static T1a *s;
static char panel[512];

static int64_t host_ns(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1000000000LL + t.tv_nsec;
}

/* ---- text ---- */

typedef struct { char *p; size_t n, size; } Text;
static void add(Text *t, const char *f, ...) __attribute__((format(printf, 2, 3)));
static void add(Text *t, const char *f, ...) {
  for (;;) {
    va_list a;
    va_start(a, f);
    int k = vsnprintf(t->p + t->n, t->size - t->n, f, a);
    va_end(a);
    if (k < 0) return;
    if (t->n + k < t->size) { t->n += k; return; }
    t->size = (t->size + k) * 2 + 1024;
    char *p = realloc(t->p, t->size);
    if (!p) exit(1);
    t->p = p;
  }
}
static void add_string(Text *t, const char *p, size_t n) {
  add(t, "\"");
  for (size_t i = 0; i < n && p[i]; i++) {
    unsigned char c = p[i];
    if (c == '"' || c == '\\') add(t, "\\%c", c);
    else if (c < 32 || c > 126) add(t, "\\u%04x", c);
    else add(t, "%c", c);
  }
  add(t, "\"");
}

/* ---- the running program ---- */

static int alive(pid_t pid) {
  char name[40], line[256] = "";
  if (kill(pid, 0) && errno == ESRCH) return 0;
  snprintf(name, sizeof name, "/proc/%d/stat", (int)pid);
  int f = open(name, O_RDONLY | O_CLOEXEC);
  if (f < 0) return 0;
  ssize_t n = read(f, line, sizeof line - 1);
  close(f);
  const char *p = n > 0 ? strrchr(line, ')') : NULL;
  return !(p && p[1] == ' ' && (p[2] == 'Z' || p[2] == 'X'));
}

/* With no program running, board time follows the wall clock. */
static void keep_going(void) {
  static int64_t last;
  int64_t now = host_ns(), d = now - last;
  last = now;
  if (d > 500000000LL) d = 500000000LL;
  t1a_lock(s);
  if (s->pid && !alive(s->pid)) {                /* it was killed: the FPGA goes on as it is */
    t1a_forget_inputs(s);
    s->pid = 0;
    s->paused = 0;
  }
  if (!s->pid) {
    int64_t to = s->front + d * 1000;
    while (s->front < to) t1a_advance(s, to);
    if (s->front > 4000000 * PS_S) t1a_init(s);  /* after 46 days, start over */
  }
  t1a_unlock(s);
}

/* ---- oscilloscope ---- */

typedef struct {
  int ch[2], ac[2];                              /* signals, or -1; AC coupling */
  double div;                                    /* s per division, 10 of them */
  int source, rising, normal;                    /* trigger on channel 0 or 1 */
  double level;                                  /* V */
  double chart;                                  /* s of the speed chart */
} View;

#define COLUMNS 500

static double mean(int sig, int64_t from, int64_t n) {
  int64_t sum = 0;
  for (int64_t k = from; k < from + n; k++) sum += s->fast[k & (T1A_FAST - 1)][sig];
  return n > 0 ? (double)sum / (double)n : 0;
}

static void scope(Text *t, const View *v) {
  int64_t n = (int64_t)(v->div * 10 / 20e-6 + 0.5), end = s->grid, oldest = end > T1A_FAST ? end - T1A_FAST : 0;
  if (n < 10) n = 10;
  if (n > T1A_FAST - 2) n = T1A_FAST - 2;
  double off[2];
  for (int c = 0; c < 2; c++)
    off[c] = v->ch[c] >= 0 && v->ac[c] ? mean(v->ch[c], end - n > oldest ? end - n : oldest, end - n > oldest ? n : end - oldest) : 0;
  /* The latest trigger with a full screen: half of it before, half after. */
  int64_t at = -1;
  double part = 0;
  int sig = v->ch[v->source];
  if (sig >= 0) {
    double level = v->level * 1000 + off[v->source];
    int64_t first = oldest + n / 2 + 1, stop = v->normal ? first : end - n / 2 - n - 50000;   /* auto: 1 s back */
    if (stop < first) stop = first;
    for (int64_t k = end - (n - n / 2); k >= stop; k--) {
      double a = s->fast[(k - 1) & (T1A_FAST - 1)][sig], b = s->fast[k & (T1A_FAST - 1)][sig];
      if (v->rising ? a < level && b >= level : a > level && b <= level) {
        at = k;
        part = (b - level) / (b - a);            /* the crossing is this far before sample k */
        if (fabs(b - a) > 1000) part = 0;        /* an edge, not a slope */
        break;
      }
    }
  }
  int64_t from = at >= 0 ? at - n / 2 : end - n, step = n > 2 * COLUMNS ? n / COLUMNS : 1;
  add(t, ",\"scope\":{\"trigger\":%lld,\"from\":%.9g,\"step\":%.9g,\"pairs\":%d,\"y\":[", (long long)at,
      (at >= 0 ? (double)(from - at) + part : (double)-(n / 2)) * 20e-6, (double)step * 20e-6, step > 1);
  for (int c = 0; c < 2; c++) {
    add(t, c ? ",[" : "[");
    if (v->ch[c] >= 0 && (at >= 0 || !v->normal)) {
      const char *comma = "";
      for (int64_t k = from; k + step <= from + n; k += step) {
        int lo = 32767, hi = -32768;
        for (int64_t j = k; j < k + step; j++) {
          int x = j < oldest ? 0 : s->fast[j & (T1A_FAST - 1)][v->ch[c]];
          if (x < lo) lo = x;
          if (x > hi) hi = x;
        }
        int o = (int)lround(off[c]);
        if (step > 1) add(t, "%s%d,%d", comma, lo - o, hi - o);
        else add(t, "%s%d", comma, lo - o);
        comma = ",";
      }
    }
    add(t, "]");
  }
  add(t, "]}");
}

static void chart(Text *t, double seconds) {
  int64_t n = (int64_t)(seconds * 1000), last = (s->grid + T1A_SLOW_STEPS - 1) / T1A_SLOW_STEPS - 1;
  if (n > T1A_SLOW - 2) n = T1A_SLOW - 2;
  int64_t step = n / 300 > 0 ? n / 300 : 1;
  last -= (last % step + step) % step;           /* the same samples from one time to the next */
  add(t, ",\"chart\":{\"last\":%.4f,\"step\":%.4f,\"speed\":[", (double)last / 1000, (double)step / 1000);
  for (int64_t k = last - 300 * step, c = 0; k <= last; k += step, c++)
    add(t, "%s%.5g", c ? "," : "", k < 0 ? 0.0 : (double)s->slow[k & (T1A_SLOW - 1)].speed);
  add(t, "]}");
}

static char workspace[4096];

/* Where labs run, read as myrio reads it: the workspace's .myrio/target without
 * its white space. No file, or an empty one, is the board. */
static const char *target(void) {
  char path[sizeof workspace + 16], text[64] = "", word[64];
  size_t n = 0;
  snprintf(path, sizeof path, "%s/.myrio/target", workspace);
  FILE *f = fopen(path, "r");
  if (f) { text[fread(text, 1, sizeof text - 1, f)] = 0; fclose(f); }
  for (const char *p = text; *p; p++) if (!isspace((unsigned char)*p) && n < sizeof word - 1) word[n++] = *p;
  word[n] = 0;
  return !n || !strcmp(word, "board") ? "board" : !strcmp(word, "twin") ? "twin" : "unknown";
}

static void state(Text *t, const View *v) {
  static const char *const waves[] = {"off", "sine", "square", "triangle"};
  const char *where = workspace[0] ? target() : NULL;
  t1a_lock(s);
  add(t, "{\"t\":%.6f,\"running\":%s,\"name\":", (double)s->front * 1e-12, s->pid ? "true" : "false");
  add_string(t, s->name, sizeof s->name);
  add(t, ",\"source\":");
  add_string(t, s->source, sizeof s->source);
  if (where) add(t, ",\"target\":\"%s\"", where);
  add(t, ",\"since\":%.6f,\"paused\":%s,\"runs\":%u,\"outOfOrder\":%llu,\"unsimulated\":[",
      (double)(s->front - s->started) * 1e-12, s->paused ? "true" : "false", s->runs, (unsigned long long)s->violations);
  const char *comma = "";
  for (int k = 0; t1a_unsimulated(k); k++)
    if (s->unsimulated >> k & 1) { add(t, "%s\"%s\"", comma, t1a_unsimulated(k)); comma = ","; }
  add(t, "],\"lcd\":[");
  for (int r = 0; r < 4; r++) { if (r) add(t, ","); add_string(t, (const char *)s->lcd[r], 20); }
  add(t, "],\"lcdOn\":%d,\"light\":%d,\"key\":%d,\"print\":%d,\"stop\":%d,\"switch\":%d,\"debounce\":%d,\"level\":%d"
         ",\"presses\":%u,\"edges\":%u,\"button\":%d,\"leds\":%u",
      s->lcd_on, s->lcd_light, s->key, s->sw_print, s->sw_stop, s->sw_pressed, s->sw_debounced, s->sw_level,
      s->sw_presses, s->sw_edges, s->button, s->reg[(0x18102 - 0x18000) >> 1] & 15);
  add(t, ",\"gen\":{\"wave\":\"%s\",\"amplitude\":%.6g,\"frequency\":%.6g,\"offset\":%.6g}", waves[s->gen & 3], s->gen_amp,
      s->gen_freq, s->gen_offset);
  add(t, ",\"motor\":{\"speed\":%.6g,\"turns\":%.4f,\"current\":%.5g,\"torque\":%.5g,\"load\":%.5g,\"friction\":%d}",
      s->speed, s->pos / T1A_CPR, s->current, s->torque, s->load, s->friction);
  static const char *const ampins[] = {"dio3", "nc", "ao0"};
  T1aPins p;
  t1a_pins(s, s->front, &p);
  add(t, ",\"ampin\":\"%s\",\"lab\":%d,\"pins\":{\"a\":%u,\"b\":%u,\"c\":%u,\"ao\":[%.4f,%.4f],\"ai\":[%.4f,%.4f],\"amp\":%.4f}",
      ampins[s->ampin % 3], s->last_lab, p.a, p.b, p.c, p.ao[0], p.ao[1], p.ai[0], p.ai[1], p.amp);
  scope(t, v);
  if (v->chart > 0) chart(t, v->chart);
  t1a_unlock(s);
  add(t, "}");
}

static double number(const char *q, const char *name, double otherwise) {
  size_t n = strlen(name);
  for (const char *p = q; p && *p; p = strchr(p, '&') ? strchr(p, '&') + 1 : NULL)
    if (!strncmp(p, name, n) && p[n] == '=') {
      double v = strtod(p + n + 1, NULL);
      return isfinite(v) ? v : otherwise;
    }
  return otherwise;
}
static View read_view(const char *q) {
  View v = {{(int)number(q, "a", -1), (int)number(q, "b", -1)}, {number(q, "aac", 0) != 0, number(q, "bac", 0) != 0},
            number(q, "div", 0.01), number(q, "on", 0) != 0, number(q, "rise", 1) != 0, number(q, "normal", 0) != 0,
            number(q, "level", 0), number(q, "chart", 0)};
  for (int c = 0; c < 2; c++) if (v.ch[c] < 0 || v.ch[c] >= SIG_N) v.ch[c] = -1;
  if (!(v.div >= 20e-6)) v.div = 20e-6;
  if (!(v.div <= 0.5)) v.div = 0.5;
  if (!(v.level >= -40 && v.level <= 40)) v.level = 0;
  if (!(v.chart >= 0 && v.chart <= 60)) v.chart = 0;
  return v;
}

/* ---- HTTP ---- */

#define CLIENTS 64
#define REQUEST 8192
typedef struct { int fd; char in[REQUEST + 1]; size_t n; char *out; size_t sent, size; int closing; int64_t heard; } Client;
static Client clients[CLIENTS];

static void reply(Client *c, const char *status, const char *type, const char *body, size_t n, int head) {
  Text t = {0};
  add(&t, "HTTP/1.1 %s\r\nContent-Type: %s\r\nContent-Length: %zu\r\nCache-Control: no-store\r\n"
          "X-Content-Type-Options: nosniff\r\nConnection: %s\r\n\r\n", status, type, n, c->closing ? "close" : "keep-alive");
  c->size = t.n + (head ? 0 : n);
  c->out = realloc(t.p, c->size);
  if (!c->out) exit(1);
  if (!head) memcpy(c->out + t.n, body, n);
  c->sent = 0;
}
static void reply_text(Client *c, const char *status, const char *text) { reply(c, status, "text/plain", text, strlen(text), 0); }

static const char *header(const char *in, const char *name, char *value, size_t size) {
  size_t n = strlen(name);
  for (const char *p = strstr(in, "\r\n"); p; p = strstr(p, "\r\n")) {
    p += 2;
    if (!strncasecmp(p, name, n) && p[n] == ':') {
      p += n + 1;
      p += strspn(p, " \t");
      size_t k = strcspn(p, "\r\n");
      if (k >= size) k = size - 1;
      memcpy(value, p, k);
      value[k] = 0;
      return value;
    }
  }
  return NULL;
}

static void send_file(Client *c, const char *name, int head) {
  static const struct { const char *name, *type; } files[] = {
    {"index.html", "text/html; charset=utf-8"}, {"panel.js", "text/javascript; charset=utf-8"},
    {"panel.css", "text/css; charset=utf-8"}, {"icon.svg", "image/svg+xml"},
    {"bench.js", "text/javascript; charset=utf-8"}, {"cables.js", "text/javascript; charset=utf-8"}};
  for (unsigned i = 0; i < sizeof files / sizeof *files; i++) {
    if (strcmp(name, files[i].name)) continue;
    char path[600];
    Text t = {0};
    snprintf(path, sizeof path, "%s/%s", panel, name);
    FILE *f = fopen(path, "rb");
    if (!f) break;
    char b[16384];
    for (size_t k; (k = fread(b, 1, sizeof b, f)) > 0;) {
      if (t.n + k + 1 > t.size) { t.size = (t.size + k) * 2; char *p = realloc(t.p, t.size); if (!p) exit(1); t.p = p; }
      memcpy(t.p + t.n, b, k);
      t.n += k;
    }
    fclose(f);
    reply(c, "200 OK", files[i].type, t.p ? t.p : "", t.n, head);
    free(t.p);
    return;
  }
  reply_text(c, "404 Not Found", "There's nothing here. The panel is at /.\n");
}

static void inputs(Client *c, char *body) {
  int bad = 0;
  t1a_lock(s);
  for (char *save = NULL, *line = strtok_r(body, "\r\n", &save); line; line = strtok_r(NULL, "\r\n", &save))
    if (t1a_command(s, s->front, line)) bad = 1;
  t1a_unlock(s);
  if (bad) reply_text(c, "400 Bad Request", "That isn't an input.\n");
  else reply(c, "204 No Content", "text/plain", "", 0, 0);
}

static int is_local(const char *host) {
  static const char *const names[] = {"localhost", "127.0.0.1", "[::1]"};
  for (size_t k = 0; k < sizeof names / sizeof *names; k++) {
    size_t n = strlen(names[k]);
    if (!strncasecmp(host, names[k], n) && (!host[n] || (host[n] == ':' && strspn(host + n + 1, "0123456789") == strlen(host + n + 1)))) return 1;
  }
  return 0;
}

/* Handle one complete request, if there is one. */
static void serve(Client *c) {
  c->in[c->n] = 0;
  char *end = strstr(c->in, "\r\n\r\n"), method[8], url[1024], v[256], host[256];
  if (!end) {
    if (c->n >= REQUEST) { c->closing = 1; reply_text(c, "431 Request Header Fields Too Large", "Too long.\n"); c->n = 0; }
    return;
  }
  end[2] = 0;                                    /* headers only, for header() */
  char *body = end + 4;
  long length = header(c->in, "Content-Length", v, sizeof v) ? atol(v) : 0;
  size_t whole = (size_t)(body - c->in) + (length > 0 ? (size_t)length : 0);
  if (length < 0 || whole > REQUEST) { c->closing = 1; reply_text(c, "413 Content Too Large", "Too long.\n"); c->n = 0; return; }
  if (c->n < whole) { end[2] = '\r'; return; }
  if (header(c->in, "Connection", v, sizeof v) && !strcasecmp(v, "close")) c->closing = 1;
  int ok = sscanf(c->in, "%7s %1023s", method, url) == 2;
  /* A page from elsewhere, in the same browser, gets no say here. Nor does one
   * whose own name has been made to mean this computer: the panel is only ever
   * at localhost, on any port, as VS Code may choose another. */
  int here = header(c->in, "Host", host, sizeof host) && is_local(host);
  int foreign = !here || (header(c->in, "Origin", v, sizeof v) && (!strstr(v, "://") || strcmp(strstr(v, "://") + 3, host)));
  char next = body[length];
  body[length] = 0;
  char *q = strchr(url, '?');
  if (q) *q++ = 0;
  int head = ok && !strcmp(method, "HEAD");
  if (!ok) { c->closing = 1; reply_text(c, "400 Bad Request", "That isn't HTTP.\n"); }
  else if (!here) reply_text(c, "403 Forbidden", "The panel is at localhost.\n");
  else if (!strcmp(method, "POST") && !strcmp(url, "/input")) {
    if (foreign) reply_text(c, "403 Forbidden", "Use the panel.\n");
    else inputs(c, body);
  } else if (strcmp(method, "GET") && !head) reply_text(c, "405 Method Not Allowed", "GET or POST.\n");
  else if (!strcmp(url, "/state")) {
    Text t = {0};
    View view = read_view(q ? q : "");
    state(&t, &view);
    reply(c, "200 OK", "application/json", t.p, t.n, head);
    free(t.p);
  } else send_file(c, strcmp(url, "/") ? url + 1 : "index.html", head);
  body[length] = next;
  memmove(c->in, c->in + whole, c->n - whole);
  c->n -= whole;
}

static void drop(Client *c) {
  close(c->fd);
  free(c->out);
  c->fd = -1;
  c->out = NULL;
  c->n = c->sent = c->size = 0;
  c->closing = 0;
}

int main(int argc, char **argv) {
  int port = 4770;
  const char *shm = T1A_SHM;
  ssize_t k = readlink("/proc/self/exe", panel, sizeof panel - 8);
  if (k > 0) { panel[k] = 0; char *slash = strrchr(panel, '/'); if (slash) strcpy(slash, "/panel"); }
  for (int i = 1; i + 1 < argc; i += 2) {
    if (!strcmp(argv[i], "--port")) port = atoi(argv[i + 1]);
    else if (!strcmp(argv[i], "--shm")) shm = argv[i + 1];
    else if (!strcmp(argv[i], "--panel")) snprintf(panel, sizeof panel, "%s", argv[i + 1]);
    else if (!strcmp(argv[i], "--workspace")) snprintf(workspace, sizeof workspace, "%s", argv[i + 1]);
  }
  signal(SIGPIPE, SIG_IGN);
  int l = socket(AF_INET, SOCK_STREAM | SOCK_CLOEXEC | SOCK_NONBLOCK, 0), one = 1;
  setsockopt(l, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one);
  struct sockaddr_in a = {.sin_family = AF_INET, .sin_port = htons((uint16_t)port), .sin_addr.s_addr = htonl(INADDR_LOOPBACK)};
  if (l < 0 || bind(l, (struct sockaddr *)&a, sizeof a) || listen(l, 16)) {
    fprintf(stderr, "twin-server: can't use port %d: %s\n", port, strerror(errno));
    return 1;
  }
  s = t1a_attach(shm);
  if (!s) { fprintf(stderr, "twin-server: can't make the simulated T1a in %s\n", shm); return 1; }
  for (int i = 0; i < CLIENTS; i++) clients[i].fd = -1;

  int64_t active = 0;                            /* when a panel last asked */
  for (;;) {
    struct pollfd p[CLIENTS + 1] = {{.fd = l, .events = POLLIN}};
    for (int i = 0; i < CLIENTS; i++)
      p[i + 1] = (struct pollfd){.fd = clients[i].fd, .events = clients[i].out ? POLLOUT : POLLIN};
    poll(p, CLIENTS + 1, host_ns() - active < 2000000000LL ? 10 : 400);
    keep_going();
    if (p[0].revents & POLLIN) {
      int f = accept4(l, NULL, NULL, SOCK_NONBLOCK | SOCK_CLOEXEC), i = 0;
      while (i < CLIENTS && clients[i].fd >= 0) i++;
      if (i == CLIENTS) {                        /* full: the one that has been quiet longest makes room */
        i = 0;
        for (int k = 1; k < CLIENTS; k++) if (clients[k].heard < clients[i].heard) i = k;
        if (f >= 0) drop(&clients[i]);
      }
      if (f >= 0) {
        clients[i].fd = f;
        clients[i].heard = host_ns();
        setsockopt(f, IPPROTO_TCP, TCP_NODELAY, &one, sizeof one);
      }
    }
    for (int i = 0; i < CLIENTS; i++) {
      Client *c = &clients[i];
      if (c->fd < 0 || p[i + 1].fd != c->fd || !p[i + 1].revents) continue;
      if (!c->out) {
        ssize_t r = read(c->fd, c->in + c->n, REQUEST - c->n);
        if (r == 0 || (r < 0 && errno != EAGAIN && errno != EINTR)) { drop(c); continue; }
        if (r > 0) c->n += (size_t)r;
        active = c->heard = host_ns();
        serve(c);
      }
      if (c->out) {
        ssize_t w = write(c->fd, c->out + c->sent, c->size - c->sent);
        if (w < 0 && errno != EAGAIN && errno != EINTR) { drop(c); continue; }
        if (w > 0) c->sent += (size_t)w;
        if (c->sent == c->size) {
          free(c->out);
          c->out = NULL;
          if (c->closing) { drop(c); continue; }
          if (c->n) serve(c);                    /* the next request may be here already */
        }
      }
    }
  }
}
