/* Tests of the simulated T1a (image/twin/t1a.c) against values worked out by hand. */
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "t1a.h"

static int failed, checks;
#define CHECK(ok, ...) do { checks++; if (!(ok)) { failed++; printf("FAIL line %d: ", __LINE__); printf(__VA_ARGS__); puts(""); } } while (0)
#define NEAR(a, b, tol) CHECK(fabs((double)(a) - (double)(b)) <= (tol), #a " = %.9g, expected %.9g +- %g", (double)(a), (double)(b), (double)(tol))

static T1a *s;
static void fresh(void) { if (!s) s = malloc(sizeof *s); t1a_init(s); t1a_open(s, 0); }
static int64_t go(int64_t t) { int64_t h = t1a_advance(s, t); if (h < 0) CHECK(s->front == t, "front %lld", (long long)s->front); return h; }
static void run(int64_t t) { while (s->front < t) t1a_advance(s, t); }
static uint32_t rd(uint32_t a) { uint32_t v = 0xDEAD; CHECK(!t1a_read(s, s->front, a, &v), "read %x", a); return v; }
static void wr(uint32_t a, uint32_t v) { CHECK(!t1a_write(s, s->front, a, v), "write %x", a); }
static int cmd(double ms, const char *c) { return t1a_command(s, (int64_t)(ms * 1e9), c); }
#define MS(x) ((int64_t)((x) * 1e9))

/* As T1's keypad code scans: each column low in turn, the others floating. */
static int scan(void) {
  static const char keys[4][4] = {{'1', '2', '3', 'U'}, {'4', '5', '6', 'D'}, {'7', '8', '9', 'E'}, {'0', '.', '-', 'X'}};
  for (int c = 0; c < 4; c++) {
    wr(0x180EA, 1 << c);
    wr(0x180F2, 0);
    uint32_t in = rd(0x180EE);
    for (int r = 0; r < 4; r++) if (!(in >> (4 + r) & 1)) return keys[r][c];
  }
  return 0;
}

static void keypad(void) {
  fresh();
  CHECK(scan() == 0, "a key is down at the start");
  const char *codes[] = {"1", "2", "3", "UP", "4", "5", "6", "DWN", "7", "8", "9", "ENT", "0", ".", "-", "DEL"};
  const char *expect = "123U456D789E0.-X";
  for (int i = 0; i < 16; i++) {
    char c[20];
    snprintf(c, sizeof c, "key %s", codes[i]);
    CHECK(cmd(0, c) == 0, "%s", c);
  }
  for (int i = 0; i < 16; i++) {                 /* 80 ms down, 50 ms up, in order */
    run(MS(130.0 * i + 40));
    CHECK(scan() == expect[i], "key %d is %c", i, scan());
    run(MS(130.0 * i + 100));
    CHECK(scan() == 0, "no gap after key %d", i);
  }
  run(MS(3000));
  cmd(3000, "keydown 5"); run(MS(5000)); CHECK(scan() == '5', "5 isn't held");
  cmd(5000, "keyup 5"); run(MS(5001)); CHECK(scan() == 0, "5 isn't let go");
  CHECK(cmd(0, "key Q") == -1 && cmd(0, "key 12") == -1 && cmd(0, "nonsense 1") == -1, "bad command taken");
  CHECK(cmd(0, "type 12.5") == 0, "type");
}

static void timer(void) {
  fresh();
  run(MS(1.234567));
  wr(0x1826C, 5000);
  wr(0x1826A, 1);
  int64_t t0 = s->front;
  CHECK(go(t0 + MS(10)) == t0 + MS(5), "the timer fired at %lld", (long long)s->front);
  CHECK(s->irq == 1, "irq %x", s->irq);
  CHECK(go(t0 + MS(20)) < 0, "it fired twice");
  t1a_ack(s, s->front, 1);
  CHECK(s->irq == 0, "not acknowledged");
}

static void converters(void) {
  fresh();
  CHECK(cmd(0, "gen square 5 8") == 0, "gen");
  run(MS(10));
  int16_t v = (int16_t)rd(0x18052);
  NEAR(v * T1A_LSB, 5.0, T1A_LSB);
  run(MS(70));
  NEAR((int16_t)rd(0x18052) * T1A_LSB, -5.0, T1A_LSB);
  cmd(70, "gen sine 3 100 1");
  run(MS(72.5));                                 /* a quarter cycle */
  NEAR((int16_t)rd(0x18052) * T1A_LSB, 4.0, T1A_LSB);
  run(MS(77.5));
  NEAR((int16_t)rd(0x18052) * T1A_LSB, -2.0, T1A_LSB);
  cmd(77.5, "gen sine 10 100 5");                /* past the converter's range */
  run(MS(80)); NEAR((int16_t)rd(0x18052), 2047, 1024);
  for (double x = 0; x < 1; x += 0.001) {        /* against the C library */
    s->gen = GEN_SINE; s->gen_amp = 1; s->gen_offset = 0; s->gen_phase = x; s->gen_at = s->front;
    NEAR(t1a_gen(s, s->front), sin(2 * M_PI * x), 1e-9);
  }
  fresh();
  wr(0x18072, (uint16_t)(int16_t)-1024);
  run(MS(1)); CHECK(s->ao[0] == 0, "the output changed before AOSYSGO");
  wr(0x1807A, 1);
  CHECK(s->ao[0] == -1024, "output %d", s->ao[0]);
}

static void motor(void) {
  /* A step of torque with the book's model: w = T/B (1 - exp(-B t/J)). */
  fresh();
  cmd(0, "friction off");
  int16_t n = 200;                               /* 0.9766 V, 0.0586 A */
  wr(0x18072, (uint16_t)n); wr(0x1807A, 1);
  double i = n * T1A_LSB * T1A_KA, tq = i * T1A_KM;
  NEAR(i, 0.058594, 1e-5);
  run(MS(200));
  NEAR(s->speed, tq / T1A_B * (1 - exp(-T1A_B * 0.2 / T1A_J)), 0.01);
  NEAR(s->current, i, 1e-9);
  double p = tq / T1A_B * (0.2 - T1A_J / T1A_B * (1 - exp(-T1A_B * 0.2 / T1A_J))) * 2048 / (2 * M_PI);
  NEAR(t1a_pos(s, s->front), p, 2);
  /* The supply limits it: at rest 12 V / 23.8 ohm, and it runs up to where
   * KM i = B w, i = (12 - KM w)/R. */
  fresh(); cmd(0, "friction off");
  wr(0x18072, 2047); wr(0x1807A, 1);
  run(MS(0.02)); NEAR(s->current, T1A_VCC / T1A_R, 2e-3);
  run(MS(5000)); NEAR(s->speed, T1A_KM * T1A_VCC / T1A_R / (T1A_B + T1A_KM * T1A_KM / T1A_R), 0.05);
  wr(0x18072, 0); wr(0x1807A, 1);
  double w0 = s->speed; run(MS(6000));           /* coasting */
  NEAR(s->speed, w0 * exp(-T1A_B / T1A_J), 0.02);
  /* Dry friction: below it, nothing moves; above it, it does; and it stops a coasting motor. */
  fresh();
  wr(0x18072, 33); wr(0x1807A, 1);               /* 0.67 mN m */
  run(MS(500)); CHECK(s->speed == 0 && s->pos == 0, "it moved");
  wr(0x18072, 36); wr(0x1807A, 1);               /* 0.74 */
  run(MS(1000)); CHECK(s->speed > 1, "it's stuck, %g", s->speed);
  wr(0x18072, 0); wr(0x1807A, 1);
  run(MS(3000)); CHECK(s->speed == 0, "it's still turning, %g", s->speed);
  wr(0x18072, (uint16_t)-100); wr(0x1807A, 1);   /* backwards */
  run(MS(3500)); CHECK(s->speed < -1, "speed %g", s->speed);
  CHECK(rd(0x18126) == 1, "encoder direction");
  cmd(3500, "load 20"); run(MS(4500)); CHECK(s->speed == 0, "a hand doesn't stop it, %g", s->speed);
  /* The firmest hand stops it at the most current, either way; it doesn't turn it; and it lets go. */
  CHECK(cmd(0, "load 40.1") != 0, "a hand is too strong");
  for (int way = -1; way <= 1; way += 2) {
    fresh(); cmd(0, "friction off");
    wr(0x18072, (uint16_t)(int16_t)(way * 2047)); wr(0x1807A, 1);
    run(MS(1000)); CHECK(s->speed * way > 100, "speed %g", s->speed);
    CHECK(cmd(1000, "load 40") == 0, "load");
    run(MS(2000)); CHECK(s->speed == 0, "the firmest hand doesn't stop it, %g", s->speed);
    double held = s->pos;
    run(MS(2500)); CHECK(s->pos == held, "it slips");
    cmd(2500, "load 0"); run(MS(3500)); CHECK(s->speed * way > 100, "it doesn't let go, %g", s->speed);
  }
}

static void pwm_pin(void) {
  /* Lab 4, with the Amp Input switch at DIO3: C/DIO3 high is 0.056 A. Toggling it
   * half the time is half that on average. */
  fresh(); cmd(0, "friction off"); cmd(0, "ampin dio3");
  wr(0x180F6, 8); wr(0x180FE, 8);
  run(MS(1)); NEAR(s->current, T1A_KA * T1A_DIO3_AMP, 1e-9);
  CHECK(rd(0x180FA) & 8, "the pin reads low");
  fresh(); cmd(0, "friction off"); cmd(0, "ampin dio3");
  for (int k = 0; k < 100; k++) {
    wr(0x180F6, 8); wr(0x180FE, k & 1 ? 8 : 0);
    run((k + 1) * MS(5));
  }
  double half = 0.5 * T1A_KA * T1A_DIO3_AMP * T1A_KM;
  NEAR(s->speed, half / T1A_B * (1 - exp(-T1A_B * 0.5 / T1A_J)), 2);
  /* The FPGA's PWM: 10 kHz, 30 % (Appendix C). */
  fresh(); cmd(0, "friction off"); cmd(0, "ampin dio3");
  wr(0x181F2, 4); wr(0x181FA, 3); wr(0x181FE, 999); wr(0x181EE, 300); wr(0x18262, 4);
  run(MS(1000));
  double tq = 0.3 * T1A_KA * T1A_DIO3_AMP * T1A_KM;
  NEAR(s->speed, tq / T1A_B * (1 - exp(-T1A_B / T1A_J)), 0.05);
  int high = 0;
  for (int k = 0; k < 1000; k++) { run(MS(1000) + (k + 1) * 1100 * PS_NS); high += rd(0x180FA) >> 3 & 1; }
  NEAR(high, 300, 15);
}

static void encoder(void) {
  fresh();
  s->pos = 1000.7; s->speed = 0;
  CHECK(rd(0x18120) == 0, "it counts while it's disabled");
  wr(0x18262, 1); wr(0x1811E, 1);
  CHECK(rd(0x18120) == 0, "it doesn't start at 0: %d", (int)rd(0x18120));
  s->friction = 0; s->speed = -2 * M_PI;         /* one turn a second, backwards */
  s->at = s->front; run(s->front + MS(100));
  NEAR((int32_t)rd(0x18120), -204, 4);
  wr(0x1811E, 3); CHECK(rd(0x18120) == 0, "reset");
  wr(0x1811E, 1); CHECK(rd(0x18120) == 0, "after reset: %d", (int)rd(0x18120));
  /* Reading between grid points interpolates, and reads don't change anything. */
  double a = t1a_pos(s, s->front + 10 * PS_US) - t1a_pos(s, s->front);
  NEAR(a, s->speed * 1e-5 * 2048 / (2 * M_PI), 1e-9);
}

static int lab5(const char *mode, int *edges) {  /* interrupts from one press and release */
  fresh();
  if (*mode) cmd(0, mode);
  wr(0x1809E, 2); wr(0x18098, 1); wr(0x180D2, 1); wr(0x180CE, 1);
  cmd(10, "switch on"); cmd(500, "switch off");
  int n = 0;
  while (s->front < MS(1000)) if (t1a_advance(s, MS(1000)) >= 0) { n++; CHECK(s->irq == 4, "irq %x", s->irq); t1a_ack(s, s->front, 4); }
  *edges = s->sw_edges;
  CHECK(rd(0x180CA) & 1, "the input isn't high after the switch is let go");
  return n;
}
static void digital_irq(void) {
  int e, n = lab5("", &e);
  CHECK(n >= 4, "a bouncing switch made %d interrupts", n);
  n = lab5("debounce on", &e);
  CHECK(n == 1 && e == 2, "the debounced switch made %d interrupts, %d edges", n, e);
  /* Edges before the acknowledge are kept, and come one after the other. */
  fresh();
  wr(0x1809E, 2); wr(0x18098, 1); wr(0x180D2, 1); wr(0x180CE, 1);
  cmd(1, "switch on");
  run(MS(400));
  int falls = (s->sw_edges + 1) / 2;
  CHECK(falls >= 4, "a press made %d falling edges", falls);
  CHECK(s->irq == 4 && s->irq_kept[2] == falls - 1, "irq %x, %d kept of %d", s->irq, s->irq_kept[2], falls);
  for (int k = 1; k < falls; k++) { t1a_ack(s, s->front, 4); CHECK(s->irq == 4, "edge %d was lost", k + 1); }
  t1a_ack(s, s->front, 4); CHECK(s->irq == 0, "still asserted");
  /* A count of 3. */
  fresh(); cmd(0, "debounce on");
  wr(0x1809E, 1); wr(0x18098, 3); wr(0x180D2, 1); wr(0x180CE, 1);
  for (int k = 0; k < 6; k++) { cmd(10 + 20 * k, "switch on"); cmd(20 + 20 * k, "switch off"); }
  n = 0;
  while (s->front < MS(200)) if (t1a_advance(s, MS(200)) >= 0) { n++; t1a_ack(s, s->front, 2); }
  CHECK(n == 2, "6 presses, count 3: %d interrupts", n);
}

static void send(const char *text) { for (; *text; text++) t1a_post(s, s->front, EV_LCD, (uint8_t)*text, 1, 0, 0); run(s->front + 1); }
static void lcd(void) {
  fresh();
  send("\x11\x0chello"); CHECK(!memcmp(s->lcd[0], "hello      ", 11), "[%.20s]", s->lcd[0]);
  CHECK(s->lcd_light, "the backlight is off");
  send("\x0dline 2\x0d\x0dline 4"); CHECK(!memcmp(s->lcd[1], "line 2 ", 7) && !memcmp(s->lcd[3], "line 4 ", 7), "lines");
  send("\x80J"); CHECK(!memcmp(s->lcd[0], "Jello ", 6), "start of the first line");
  send("\x08 \x08"); CHECK(!memcmp(s->lcd[0], " ello ", 6) && s->lcd_col == 0, "backspace");
  send("\x94xy\xa8z"); CHECK(s->lcd[1][0] == 'x' && s->lcd[2][0] == 'z', "lines by number");
  send("\x0c""12345678901234567890AB"); CHECK(!memcmp(s->lcd[1], "AB ", 3) && s->lcd[0][19] == '0', "it doesn't wrap");
  send("\xf8\x01\x02\x03\x04\x05\x06\x07\x08Q"); CHECK(s->lcd[1][2] == 'Q', "a custom character's rows were shown");
}

/* The result must not depend on how often the hardware is advanced. */
static uint64_t hash(void) {
  uint64_t h = 1469598103934665603ULL;
  const unsigned char *p = (const void *)s->fast;
  for (size_t i = 0; i < sizeof s->fast; i++) h = (h ^ p[i]) * 1099511628211ULL;
  p = (const void *)s->slow;
  for (size_t i = 0; i < sizeof s->slow; i++) h = (h ^ p[i]) * 1099511628211ULL;
  p = (const void *)&s->pos;
  for (size_t i = 0; i < sizeof s->pos; i++) h = (h ^ p[i]) * 1099511628211ULL;
  return h;
}
static uint64_t scenario(int64_t chunk) {
  fresh();
  memset(s->fast, 0, sizeof s->fast); memset(s->slow, 0, sizeof s->slow);
  cmd(3.3333, "gen triangle 4 37 0.5"); cmd(100, "load 0.3"); cmd(222.22, "switch on"); cmd(400, "key 5");
  static const struct { int64_t t; uint32_t a, v; } w[] = {
    {1234567890, 0x18072, 300}, {1234567890, 0x1807A, 1}, {222333444555, 0x18072, 65000}, {222333444555, 0x1807A, 1},
    {300000000001, 0x180F6, 8}, {300000000001, 0x180FE, 8}};
  for (unsigned k = 0; k < 6; k++) {
    while (s->front < w[k].t) t1a_advance(s, s->front + chunk < w[k].t ? s->front + chunk : w[k].t);
    wr(w[k].a, w[k].v);
  }
  while (s->front < MS(600)) t1a_advance(s, s->front + chunk < MS(600) ? s->front + chunk : MS(600));
  return hash();
}
static void grid(void) {
  uint64_t a = scenario(MS(1000)), b = scenario(7777777), c = scenario(MS(3));
  CHECK(a == b && a == c, "it depends on how often it's advanced: %llx %llx %llx",
        (unsigned long long)a, (unsigned long long)b, (unsigned long long)c);
  CHECK(s->violations == 0, "violations");
  printf("scenario hash %016llx\n", (unsigned long long)a);
}

/* A script's inputs end with its program; what's under way doesn't. */
static void forgetting(void) {
  fresh();
  run(MS(300));
  cmd(400, "key 7");
  cmd(400, "gen sine 3 50");
  cmd(301, "switch on");
  run(MS(301.01));                               /* the contact has only just been made */
  t1a_post(s, MS(302), EV_LCD, 'x', 1, 0, 0);
  t1a_forget_inputs(s);
  run(MS(500));
  CHECK(s->key < 0 && s->keys_in == 0, "the key arrived");
  CHECK(s->gen == GEN_OFF, "the generator changed");
  CHECK(s->lcd[0][0] == 'x', "the character didn't arrive");
  CHECK(s->sw_edges > 1 && s->sw_level == 0, "%u edges, level %d", s->sw_edges, s->sw_level);
}

static void bad_register(void) {
  fresh();
  uint32_t v;
  CHECK(t1a_read(s, 0, 0x17FFE, &v) && t1a_read(s, 0, 0x18270, &v) && t1a_read(s, 0, 0x18053, &v), "a register that isn't there");
  CHECK(s->unsimulated == 0, "unsimulated %x", s->unsimulated);
  t1a_write(s, 0, 0x18136, 1);
  int bit = -1;
  for (int k = 0; t1a_unsimulated(k); k++) if (s->unsimulated >> k & 1) bit = k;
  CHECK(bit >= 0 && !strcmp(t1a_unsimulated(bit), "I2C"), "I2C isn't reported");
}

/* The EM board's Amp Input switch: the amplifier's input is C/DIO3, nothing, or C/AO0. */
static void amp_input(void) {
  fresh();
  CHECK(s->ampin == AMPIN_AO0, "a fresh T1a's switch is at %d", s->ampin);
  wr(0x18072, 205); wr(0x1807A, 1);                  /* AO0 about 1 V */
  wr(0x180F6, 8); wr(0x180FE, 8);                    /* DIOC_70DIR, DIOC_70OUT: C/DIO3 out, high */
  run(MS(1));
  NEAR(s->current, 205 * T1A_LSB * T1A_KA, 1e-9);    /* AO0 only: not the sum */
  CHECK(s->fast[(s->grid - 1) & (T1A_FAST - 1)][SIG_AMP] == (int16_t)floor(205 * T1A_LSB * 1000 + 0.5), "Amp at AO0");
  CHECK(cmd(1, "ampin dio3") == 0, "ampin dio3");
  run(MS(2));
  NEAR(s->current, T1A_KA * T1A_DIO3_AMP, 1e-9);     /* 0.0564 A */
  CHECK(s->fast[(s->grid - 1) & (T1A_FAST - 1)][SIG_AMP] == 940, "Amp at DIO3");
  CHECK(s->fast[(s->grid - 1) & (T1A_FAST - 1)][SIG_PWM] == 3300, "DIO3's pin is still 3.3 V");
  CHECK(cmd(2, "ampin nc") == 0, "ampin nc");
  run(MS(3));
  NEAR(s->current, 0, 1e-12);
  CHECK(s->fast[(s->grid - 1) & (T1A_FAST - 1)][SIG_AMP] == 0, "Amp at NC");
  CHECK(cmd(3, "ampin dio4") == -1 && cmd(3, "ampin") == -1, "a position that isn't one");
}

/* A/DIO0 high: the myRIO's 3.3 V pullup with the switch alone, Vdd (5 V) through the debouncing circuit. */
static void switch_levels(void) {
  fresh();
  run(MS(1));
  CHECK(s->fast[(s->grid - 1) & (T1A_FAST - 1)][SIG_SWITCH] == 3300, "the switch alone: the myRIO's 3.3 V pullup");
  cmd(1, "debounce on"); run(MS(2));
  CHECK(s->fast[(s->grid - 1) & (T1A_FAST - 1)][SIG_SWITCH] == 5000, "debounced: Vdd, 5 V");
}

/* A lab program sets the switch for its lab when it starts, unless it's the last lab run again. */
static void lab_start(void) {
  CHECK(t1a_lab_of("lab4") == 4 && t1a_lab_of("Lab4") == 4 && t1a_lab_of("lab4-final") == 4 && t1a_lab_of("lab0") == 0, "lab names");
  CHECK(t1a_lab_of("lab45") == -1 && t1a_lab_of("lab9") == -1 && t1a_lab_of("labs") == -1 && t1a_lab_of("twin-demo") == -1 && t1a_lab_of(NULL) == -1, "not lab names");
  fresh();
  CHECK(s->last_lab == -1, "a fresh T1a has no last lab");
  t1a_lab_starts(s, s->front, "lab4");
  CHECK(s->last_lab == 4 && s->ampin == AMPIN_DIO3, "lab 4 starts: %d %d", s->last_lab, s->ampin);
  cmd(0, "ampin nc"); run(MS(1));
  t1a_lab_starts(s, s->front, "lab4");
  CHECK(s->ampin == AMPIN_NC, "the same lab again keeps the student's position");
  t1a_lab_starts(s, s->front, "lab5");
  CHECK(s->last_lab == 5 && s->ampin == AMPIN_NC, "lab 5 leaves the switch");
  t1a_lab_starts(s, s->front, "lab7");
  CHECK(s->ampin == AMPIN_AO0, "lab 7 sets AO0");
  t1a_lab_starts(s, s->front, "sandbox");
  CHECK(s->last_lab == 7 && s->ampin == AMPIN_AO0, "another program changes nothing");
  CHECK(cmd(1, "lab lab4") == 0, "lab lab4"); run(MS(2));
  CHECK(s->last_lab == 4 && s->ampin == AMPIN_DIO3, "the menu's lab 4");
  cmd(2, "ampin ao0"); cmd(3, "lab lab4"); run(MS(4));
  CHECK(s->ampin == AMPIN_DIO3, "choosing lab 4 again moves the switch back");
  CHECK(cmd(4, "lab lab9") == -1 && cmd(4, "lab 4") == -1, "not a lab");
}

/* Moving the switch while a program runs changes the motor's current at once. */
static void switch_mid_run(void) {
  fresh(); cmd(0, "friction off");
  wr(0x180F6, 8); wr(0x180FE, 8);                    /* C/DIO3 high, the switch at AO0 */
  run(MS(100));
  CHECK(s->speed == 0, "DIO3 moved the motor with the switch at AO0: %g", s->speed);
  cmd(100, "ampin dio3");
  run(MS(150)); double a = s->speed;
  run(MS(200));
  CHECK(a > 0 && s->speed > a, "the motor doesn't speed up: %g %g", a, s->speed);
}

/* The myRIO's pins as the panel shows them. */
static void pin_states(void) {
  fresh();
  cmd(0, "ampin dio3"); cmd(0, "gen sine 2 10");
  run(MS(1));
  wr(0x180F6, 8); wr(0x180FE, 8);                    /* C/DIO3 out, high */
  wr(0x18072, 205); wr(0x1807A, 1);                  /* AO0 about 1 V */
  T1aPins p;
  t1a_pins(s, s->front, &p);
  CHECK(p.c & 8, "C/DIO3 doesn't read high: %x", p.c);
  CHECK(p.a & 1, "A/DIO0 isn't pulled up: %x", p.a);
  NEAR(p.amp, T1A_DIO3_AMP, 1e-9);
  NEAR(p.ao[0], 205 * T1A_LSB, 1e-9);
  NEAR(p.ai[0], t1a_gen(s, s->front), 1e-9);
  cmd(1, "debounce on"); cmd(1, "switch on"); run(MS(50));
  t1a_pins(s, s->front, &p);
  CHECK(!(p.a & 1), "A/DIO0 isn't low with the switch pressed: %x", p.a);
}

int main(void) {
  keypad(); timer(); converters(); motor(); pwm_pin(); encoder(); digital_irq(); lcd(); grid(); forgetting(); bad_register(); amp_input(); switch_levels(); lab_start(); switch_mid_run(); pin_states();
  printf("model: %d checks, %d failed\n", checks, failed);
  return failed != 0;
}
