/* The simulated T1a target system. See t1a.h. */
#define _GNU_SOURCE
#include "t1a.h"

#include <errno.h>
#include <fcntl.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <sys/file.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <unistd.h>

/* FPGA registers (C_Support/NiFpga_MyRio1900Fpga60.h). */
enum {
  AIC_0VAL = 0x18052, AIC_1VAL = 0x18056, AOC_0VAL = 0x18072, AOC_1VAL = 0x18076,
  AOSYSGO = 0x1807A, AOSYSSTAT = 0x1807E, DIBTN = 0x18082,
  IRQDI_BTNCNT = 0x18084, IRQDI_BTNENA = 0x1808A, IRQDI_BTNFALL = 0x1808E,
  IRQDI_BTNNO = 0x18092, IRQDI_BTNRISE = 0x18096,
  IRQDIO_A_0CNT = 0x18098, IRQDIO_A_0NO = 0x1809E, IRQDIO_A_1CNT = 0x180A0, IRQDIO_A_1NO = 0x180A6,
  DIOA_158DIR = 0x180AA, DIOA_158IN = 0x180AE, DIOA_158OUT = 0x180B2,
  IRQDIO_A_2CNT = 0x180B4, IRQDIO_A_2NO = 0x180BA, IRQDIO_A_3CNT = 0x180BC, IRQDIO_A_3NO = 0x180C2,
  DIOA_70DIR = 0x180C6, DIOA_70IN = 0x180CA, IRQDIO_A_70ENA = 0x180CE, IRQDIO_A_70FALL = 0x180D2,
  IRQDIO_A_70RISE = 0x180D6, DIOA_70OUT = 0x180DA,
  DIOB_158DIR = 0x180DE, DIOB_158IN = 0x180E2, DIOB_158OUT = 0x180E6,
  DIOB_70DIR = 0x180EA, DIOB_70IN = 0x180EE, DIOB_70OUT = 0x180F2,
  DIOC_70DIR = 0x180F6, DIOC_70IN = 0x180FA, DIOC_70OUT = 0x180FE, DOLED30 = 0x18102,
  ENCC_0CNFG = 0x1811E, ENCC_0CNTR = 0x18120, ENCC_0STAT = 0x18126,
  PWMA_0CMP = 0x18176, PWMC_0CMP = 0x181EE, PWMC_0CNFG = 0x181F2, PWMC_0CNTR = 0x181F6,
  PWMC_0CS = 0x181FA, PWMC_0MAX = 0x181FE, PWMC_1MAX = 0x18212,
  SYSACCRDY = 0x1824E, SYSAIRDY = 0x18252, SYSRDY = 0x18256, SYSSELECTA = 0x1825A,
  SYSSELECTC = 0x18262, IRQTIMERREAD = 0x18264, IRQTIMERSETTIME = 0x1826A, IRQTIMERWRITE = 0x1826C,
  REG_FIRST = 0x18000, REG_LAST = 0x1826C
};
#define REG(s, addr) ((s)->reg[((addr) - REG_FIRST) >> 1])

/* Parts of the myRIO that aren't simulated, by their registers' addresses. */
static const struct { uint32_t from, to; const char *name; } missing[] = {
  {0x18002, 0x1800A, "accelerometer"},
  {0x1800E, 0x1801A, "analog input interrupts"}, {0x18022, 0x1802A, "analog input interrupts"},
  {0x1803A, 0x1803E, "audio input"}, {0x18062, 0x18066, "audio output"},
  {0x18136, 0x18172, "I2C"}, {0x18216, 0x1824A, "SPI"},
};
const char *t1a_unsimulated(int bit) {
  return bit < (int)(sizeof missing / sizeof *missing) ? missing[bit].name : NULL;
}

/* Keys in the keypad's matrix: KEYS[row][column], as getkey's table has them. */
static const uint8_t KEYS[4][4] = {
  {'1', '2', '3', 91}, {'4', '5', '6', 93}, {'7', '8', '9', 10}, {'0', '.', '-', 8}};
/* A press lasts long enough for getkey's scan, which takes 40 ms. */
#define KEY_DOWN (80 * PS_MS)
#define KEY_GAP (50 * PS_MS)

static double seconds(int64_t ps) { return (double)ps * 1e-12; }

/* sin(2 pi x). Not the C library's: x64 and Arm versions can differ in the
 * last bit, and the twin's results must not. */
static double sine(double x) {
  x -= floor(x);                                 /* 0 to 1 */
  double sign = 1.0;
  if (x >= 0.5) { x -= 0.5; sign = -1.0; }
  if (x > 0.25) x = 0.5 - x;                     /* 0 to 1/4 */
  double a = x * 6.283185307179586, a2 = a * a;
  double p = -1.0 / 1307674368000.0;
  p = p * a2 + 1.0 / 6227020800.0;
  p = p * a2 - 1.0 / 39916800.0;
  p = p * a2 + 1.0 / 362880.0;
  p = p * a2 - 1.0 / 5040.0;
  p = p * a2 + 1.0 / 120.0;
  p = p * a2 - 1.0 / 6.0;
  p = p * a2 + 1.0;
  return sign * a * p;
}

/* ---- function generator ---- */

static double gen_cycles(const T1a *s, int64_t t) {
  return s->gen_phase + s->gen_freq * seconds(t - s->gen_at);
}
double t1a_gen(const T1a *s, int64_t t) {
  if (s->gen == GEN_OFF) return 0.0;
  double x = gen_cycles(s, t), v;
  x -= floor(x);
  switch (s->gen) {
    case GEN_SINE: v = sine(x); break;
    case GEN_SQUARE: v = x < 0.5 ? 1.0 : -1.0; break;
    default: v = x < 0.25 ? 4 * x : x < 0.75 ? 2 - 4 * x : 4 * x - 4; break;
  }
  return s->gen_amp * v + s->gen_offset;
}

/* Converters on connector C: 12 bits, +-10 V. */
static int16_t to_counts(double v) {
  double n = floor(v / T1A_LSB + 0.5);
  return (int16_t)(n < -2048 ? -2048 : n > 2047 ? 2047 : n);
}

/* ---- pins ---- */

static int pwm_on(const T1a *s) {                /* the FPGA's PWM drives C/DIO3 */
  return (REG(s, SYSSELECTC) & 4) && (REG(s, PWMC_0CNFG) & 4) && (REG(s, PWMC_0CS) & 7);
}
/* Time C/DIO3's PWM has been high from its start to t, in ps. The counter runs
 * from 0 to MAX at 40 MHz over the clock divider; the output is high below CMP. */
static int64_t pwm_high(const T1a *s, int64_t t, int *level) {
  int64_t tick = 25 * PS_NS << ((REG(s, PWMC_0CS) & 7) - 1);
  int64_t period = tick * ((int64_t)REG(s, PWMC_0MAX) + 1), high = tick * (int64_t)REG(s, PWMC_0CMP);
  if (high > period) high = period;
  int64_t d = t - s->pwm_start, n = d / period, r = d % period;
  int up = r < high;
  int64_t sum = n * high + (up ? r : high);
  if (REG(s, PWMC_0CNFG) & 1) { up = !up; sum = d - sum; }
  if (level) *level = up;
  return sum;
}
static int pin_c3(const T1a *s, int64_t t) {
  if (pwm_on(s)) { int up; pwm_high(s, t, &up); return up; }
  return (REG(s, DIOC_70DIR) & REG(s, DIOC_70OUT)) >> 3 & 1;
}

static uint8_t pins_a(const T1a *s) {            /* pulled up */
  uint8_t dir = REG(s, DIOA_70DIR), in = 0xFE | (s->sw_level ? 1 : 0);
  return (dir & REG(s, DIOA_70OUT)) | (~dir & in);
}
static uint8_t pins_b(const T1a *s) {            /* pulled up; the keypad joins a column and a row */
  uint8_t dir = REG(s, DIOB_70DIR), out = REG(s, DIOB_70OUT), in = 0xFF;
  if (s->key >= 0) {
    int col = 1 << (s->key & 3), row = 16 << (s->key >> 2), low = dir & ~out;
    if (low & col) in &= ~row;
    if (low & row) in &= ~col;
  }
  return (dir & out) | (~dir & in);
}
static uint8_t pins_c(const T1a *s, int64_t t) { /* pulled down */
  uint8_t dir = REG(s, DIOC_70DIR), in = 0;
  int64_t n = (int64_t)floor(t1a_pos(s, t));
  if (s->sw_print) in |= 1 << 1;
  if (s->sw_stop) in |= 1 << 5;
  if ((n & 3) == 1 || (n & 3) == 2) in |= 1 << 0;  /* the encoder's two phases */
  if ((n & 3) >= 2) in |= 1 << 2;
  uint8_t v = (dir & REG(s, DIOC_70OUT)) | (~dir & in);
  if (pwm_on(s)) v = (v & ~8) | pin_c3(s, t) << 3;
  return v;
}

/* ---- interrupts ---- */

/* While an interrupt waits for its acknowledgment, the myRIO keeps this many
 * more of the same number, and drops the rest. Measured with edges on A/DIO0. */
#define IRQ_KEPT 130

static int assert_irq(T1a *s, uint32_t number) {
  uint32_t n = number & 31, bit = 1u << n;
  if (s->irq & bit) {
    if (s->irq_kept[n] < IRQ_KEPT) s->irq_kept[n]++;
    return 0;
  }
  s->irq |= bit;
  return 1;
}
static int edge_irq(T1a *s, int ch, int rising) {
  static const uint32_t cnt[] = {IRQDIO_A_0CNT, IRQDIO_A_1CNT, IRQDIO_A_2CNT, IRQDIO_A_3CNT, IRQDI_BTNCNT};
  static const uint32_t num[] = {IRQDIO_A_0NO, IRQDIO_A_1NO, IRQDIO_A_2NO, IRQDIO_A_3NO, IRQDI_BTNNO};
  uint32_t ena, rise, fall;
  if (ch < 4) {
    ena = REG(s, IRQDIO_A_70ENA) >> ch & 1;
    rise = REG(s, IRQDIO_A_70RISE) >> ch & 1;
    fall = REG(s, IRQDIO_A_70FALL) >> ch & 1;
  } else {
    ena = REG(s, IRQDI_BTNENA) & 1; rise = REG(s, IRQDI_BTNRISE) & 1; fall = REG(s, IRQDI_BTNFALL) & 1;
  }
  if (!ena || !(rising ? rise : fall)) return 0;
  if (++s->edges[ch] < REG(s, cnt[ch])) return 0;
  s->edges[ch] = 0;
  return assert_irq(s, REG(s, num[ch]));
}
void t1a_ack(T1a *s, int64_t t, uint32_t irqs) {
  (void)t;
  for (int n = 0; n < 32; n++) {
    if (!(irqs >> n & 1)) continue;
    if (s->irq_kept[n]) s->irq_kept[n]--;      /* the next one is asserted at once */
    else s->irq &= ~(1u << n);
  }
}

/* ---- motor ---- */

static double sign(double x) { return x > 0 ? 1.0 : x < 0 ? -1.0 : 0.0; }

/* The Amp jack and the amplifier's input, V, with C/DIO3 at level dio3 (0 to 1,
 * or the PWM's average). */
static double amp_volts(const T1a *s, double dio3) {
  return s->ampin == AMPIN_AO0 ? s->ao[0] * T1A_LSB : s->ampin == AMPIN_DIO3 ? T1A_DIO3_AMP * dio3 : 0.0;
}

/* From s->at to t, with constant inputs. C/DIO3's PWM counts as its average. */
static void motor_to(T1a *s, int64_t t) {
  if (t <= s->at) return;
  double dt = seconds(t - s->at), duty;
  if (pwm_on(s)) duty = (double)(pwm_high(s, t, NULL) - pwm_high(s, s->at, NULL)) / (double)(t - s->at);
  else duty = pin_c3(s, t);
  double w = s->speed;
  double i = T1A_KA * amp_volts(s, duty);
  double hi = (T1A_VCC - T1A_KM * w) / T1A_R, lo = (-T1A_VCC - T1A_KM * w) / T1A_R;
  if (i > hi) i = hi;
  if (i < lo) i = lo;
  double tm = T1A_KM * i, tc = (s->friction ? T1A_TC : 0.0) + s->load, w2;
  if (w == 0.0 && fabs(tm) <= tc) {
    w2 = 0.0;                                    /* stuck */
  } else {
    double dir = w != 0.0 ? sign(w) : sign(tm);
    w2 = w + (tm - T1A_B * w - tc * dir) / T1A_J * dt;
    if (w * w2 < 0.0 && fabs(tm) <= tc) w2 = 0.0;  /* friction stops it, but doesn't turn it */
  }
  double moved = 0.5 * (w + w2) * dt * (T1A_CPR / 6.283185307179586);
  if (floor(s->pos + moved) != floor(s->pos)) s->enc_down = moved < 0;
  s->pos += moved;
  s->speed = w2;
  s->current = i;
  s->torque = tm;
  s->at = t;
}
double t1a_pos(const T1a *s, int64_t t) {
  return s->pos + s->speed * seconds(t - s->at) * (T1A_CPR / 6.283185307179586);
}

void t1a_pins(const T1a *s, int64_t t, T1aPins *p) {
  double ai = t1a_gen(s, t);
  p->a = pins_a(s);
  p->b = pins_b(s);
  p->c = pins_c(s, t);
  p->ao[0] = s->ao[0] * T1A_LSB;
  p->ao[1] = s->ao[1] * T1A_LSB;
  p->ai[0] = ai < -10 ? -10 : ai > 10 ? 10 : ai;
  p->ai[1] = 0;                                  /* the AI1 jack, open: 100 kOhm to ground */
  p->amp = amp_volts(s, pin_c3(s, t));
}

static void sample(T1a *s) {                     /* at grid point s->grid, with the motor there */
  int16_t *f = s->fast[s->grid & (T1A_FAST - 1)];
  double ai = t1a_gen(s, s->at);
  f[SIG_AI0] = (int16_t)floor((ai < -10 ? -10 : ai > 10 ? 10 : ai) * 1000 + 0.5);
  f[SIG_AO0] = (int16_t)floor(s->ao[0] * T1A_LSB * 1000 + 0.5);
  f[SIG_AO1] = (int16_t)floor(s->ao[1] * T1A_LSB * 1000 + 0.5);
  f[SIG_PWM] = pin_c3(s, s->at) ? 3300 : 0;
  f[SIG_SWITCH] = pins_a(s) & 1 ? (s->sw_debounced ? 5000 : 3300) : 0;   /* Vdd, or the myRIO's pullup */
  f[SIG_AMP] = (int16_t)floor(amp_volts(s, pin_c3(s, s->at)) * 1000 + 0.5);
  if (s->grid % T1A_SLOW_STEPS == 0) {
    int64_t k = s->grid / T1A_SLOW_STEPS & (T1A_SLOW - 1);
    s->slow[k].speed = (float)s->speed;
    s->slow[k].pos = (float)(s->pos / T1A_CPR);
    s->slow[k].current = (float)s->current;
    s->slow[k].command = (float)(s->ao[0] * T1A_LSB);
  }
  s->grid++;
}

/* ---- display: Parallax 27979 ---- */

static void lcd_next_line(T1a *s) { s->lcd_col = 0; s->lcd_row = (s->lcd_row + 1) & 3; }

/* A character arrives. good = 0: it was sent at the wrong serial settings. */
static void lcd(T1a *s, uint8_t c, int good) {
  if (!good) c = 33 + (c * 167u + 89u) % 94;     /* what arrives is something else */
  if (s->lcd_skip) { s->lcd_skip--; return; }    /* a custom character's eight rows */
  s->lcd_chars++;
  if (c >= 128 && c <= 207) { s->lcd_row = (c - 128) / 20; s->lcd_col = (c - 128) % 20; return; }
  if (c >= 248) { s->lcd_skip = 8; return; }
  switch (c) {
    case 8:
      if (s->lcd_col) s->lcd_col--;
      else { s->lcd_col = 19; s->lcd_row = (s->lcd_row + 3) & 3; }
      return;
    case 9: if (++s->lcd_col > 19) lcd_next_line(s); return;
    case 10: s->lcd_row = (s->lcd_row + 1) & 3; return;
    case 12: memset(s->lcd, ' ', sizeof s->lcd); s->lcd_row = s->lcd_col = 0; return;
    case 13: lcd_next_line(s); return;
    case 17: s->lcd_light = 1; return;
    case 18: s->lcd_light = 0; return;
    case 21: s->lcd_on = 0; return;
    case 22: case 23: case 24: case 25: s->lcd_on = 1; s->lcd_cursor = c - 22; return;
  }
  if (c < 32 || c > 127) return;
  s->lcd[s->lcd_row][s->lcd_col] = c;
  if (++s->lcd_col > 19) lcd_next_line(s);
}

/* ---- inputs ---- */

static int event_before(const T1aEvent *a, const T1aEvent *b) {
  return a->t < b->t || (a->t == b->t && (int32_t)(a->seq - b->seq) < 0);
}
int t1a_post(T1a *s, int64_t t, int op, int a, double x, double y, double z) {
  if (s->n_events >= T1A_EVENTS) { s->dropped++; return -1; }
  T1aEvent e = {t < s->front ? s->front : t, s->next_seq++, op, a, x, y, z};
  uint32_t i = s->n_events++;
  for (; i > 0 && event_before(&e, &s->events[i - 1]); i--) s->events[i] = s->events[i - 1];
  s->events[i] = e;
  return 0;
}

void t1a_forget_inputs(T1a *s) {
  uint32_t n = 0;
  for (uint32_t i = 0; i < s->n_events; i++) {   /* but let contacts settle and characters arrive */
    int op = s->events[i].op;
    if (op == EV_EDGE || op == EV_KEYNEXT || op == EV_LCD) s->events[n++] = s->events[i];
  }
  s->n_events = n;
}

static int key_index(int code) {
  for (int r = 0; r < 4; r++)
    for (int c = 0; c < 4; c++)
      if (KEYS[r][c] == code) return r * 4 + c;
  return -1;
}
static void key_start(T1a *s, int64_t t) {       /* the next key in the queue goes down */
  if (s->key >= 0 || s->keys_in == s->keys_out) return;
  uint32_t i = s->keys_out++ & 31;
  s->key = s->keys[i];
  s->key_held = s->keys_held[i];
  s->key_since = t;
  if (!s->key_held) t1a_post(s, t + KEY_DOWN, EV_KEYNEXT, 0, 0, 0, 0);
}

/* A/DIO0 changes to level at t. */
static int switch_level(T1a *s, int level) {
  if (s->sw_level == level) return 0;
  uint8_t before = pins_a(s);
  s->sw_level = level;
  uint8_t after = pins_a(s);
  if (before == after) return 0;
  s->sw_edges++;
  return edge_irq(s, 0, after & 1);
}

/* Contact bounce: after the first contact, the level changes back and forth for
 * about 1 to 5 ms. Presses differ, but in the same way every time. */
static void bounce(T1a *s, int64_t t, int level) {
  uint32_t r = 2463534242u + 7919u * ++s->sw_presses;
  for (int i = 0; i < 8; i++) { r ^= r << 13; r ^= r >> 17; r ^= r << 5; }
  int n = 3 + r % 5;
  for (int i = 0; i < n; i++) {
    r ^= r << 13; r ^= r >> 17; r ^= r << 5;
    t += (30 + r % 400) * PS_US;                 /* made, then broken */
    t1a_post(s, t, EV_EDGE, !level, 0, 0, 0);
    r ^= r << 13; r ^= r >> 17; r ^= r << 5;
    t += (20 + r % 250) * PS_US;
    t1a_post(s, t, EV_EDGE, level, 0, 0, 0);
  }
}

/* ---- each lab's setup ---- */

int t1a_lab_of(const char *name) {
  if (!name || strncasecmp(name, "lab", 3) || name[3] < '0' || name[3] > '8') return -1;
  return name[4] >= '0' && name[4] <= '9' ? -1 : name[3] - '0';
}

/* The Amp Input switch as each lab needs it; the others leave it. */
static void lab_setup(T1a *s, int64_t t, int lab) {
  motor_to(s, t);
  s->last_lab = (int8_t)lab;
  if (lab == 4) s->ampin = AMPIN_DIO3;
  if (lab == 7 || lab == 8) s->ampin = AMPIN_AO0;
}

void t1a_lab_starts(T1a *s, int64_t t, const char *name) {
  int lab = t1a_lab_of(name);
  if (lab >= 0 && lab != s->last_lab) lab_setup(s, t, lab);
}

static int apply(T1a *s, const T1aEvent *e) {    /* returns 1 if an interrupt was asserted */
  switch (e->op) {
    case EV_KEY:
    case EV_KEYDOWN: {
      int k = key_index(e->a);
      if (k < 0 || s->keys_in - s->keys_out >= 32) break;
      s->keys[s->keys_in & 31] = k;
      s->keys_held[s->keys_in++ & 31] = e->op == EV_KEYDOWN;
      /* Right away, unless a key is down or only just came up. */
      if (s->key < 0 && e->t >= s->key_since + KEY_GAP) key_start(s, e->t);
      break;
    }
    case EV_KEYUP: {
      int k = key_index(e->a);
      for (uint32_t i = s->keys_out; i != s->keys_in; i++)
        if (s->keys[i & 31] == k) s->keys_held[i & 31] = 0;
      if (s->key == k && s->key_held) {
        s->key_held = 0;
        int64_t up = s->key_since + KEY_DOWN;
        t1a_post(s, up > e->t ? up : e->t, EV_KEYNEXT, 0, 0, 0, 0);
      }
      break;
    }
    case EV_KEYNEXT:
      if (s->key >= 0) {                         /* up, and then a gap */
        s->key = -1;
        s->key_since = e->t;
        t1a_post(s, e->t + KEY_GAP, EV_KEYNEXT, 0, 0, 0, 0);
      } else {
        key_start(s, e->t);
      }
      break;
    case EV_PRINT: s->sw_print = !!e->a; break;
    case EV_STOP: s->sw_stop = !!e->a; break;
    case EV_SWITCH: {                            /* pressed: A/DIO0 is grounded */
      if (s->sw_pressed == !!e->a) break;
      s->sw_pressed = !!e->a;
      int level = !s->sw_pressed;
      if (!s->sw_debounced) bounce(s, e->t, level);
      return switch_level(s, level);
    }
    case EV_EDGE: return s->sw_debounced ? 0 : switch_level(s, e->a);
    case EV_DEBOUNCE: s->sw_debounced = !!e->a; return switch_level(s, !s->sw_pressed);
    case EV_GEN:
      s->gen_phase = gen_cycles(s, e->t);
      s->gen_phase -= floor(s->gen_phase);
      s->gen_at = e->t;
      if (s->gen != e->a) s->gen_phase = 0;
      s->gen = e->a; s->gen_amp = e->x; s->gen_freq = e->y; s->gen_offset = e->z;
      break;
    case EV_LOAD: s->load = e->x; break;
    case EV_LCD: lcd(s, e->a, e->x != 0); break;
    case EV_FRICTION: s->friction = !!e->a; break;
    case EV_AMPIN: s->ampin = (uint8_t)e->a; break;   /* the motor is already at e->t */
    case EV_LAB: lab_setup(s, e->t, e->a); break;
    case EV_BUTTON:
      if (s->button == !!e->a) break;
      s->button = !!e->a;
      return edge_irq(s, 4, s->button);
  }
  return 0;
}

/* ---- time ---- */

int64_t t1a_advance(T1a *s, int64_t to) {
  while (s->front < to) {
    int64_t next = s->grid * T1A_GRID;
    enum { GRID, TIMER, EVENT } what = GRID;
    if (s->timer <= next) { next = s->timer; what = TIMER; }
    if (s->n_events && s->events[0].t <= next) { next = s->events[0].t; what = EVENT; }
    if (next > to) { s->front = to; break; }
    if (next > s->front) s->front = next;
    int hit = 0;
    if (what == GRID) {
      motor_to(s, next);
      sample(s);
    } else if (what == TIMER) {
      s->timer = T1A_NEVER;
      hit = assert_irq(s, 0);
    } else {
      T1aEvent e = s->events[0];
      memmove(s->events, s->events + 1, --s->n_events * sizeof e);
      motor_to(s, next);
      hit = apply(s, &e);
    }
    if (hit) return s->front;
  }
  return -1;
}

/* ---- registers ---- */

static int usable(T1a *s, uint32_t addr) {
  if (addr < REG_FIRST || addr > REG_LAST || (addr & 1)) return 0;
  for (unsigned i = 0; i < sizeof missing / sizeof *missing; i++)
    if (addr >= missing[i].from && addr <= missing[i].to) s->unsimulated |= 1u << i;
  return 1;
}

static int64_t enc_count(const T1a *s, int64_t t) {
  if (!(REG(s, ENCC_0CNFG) & 1) || (REG(s, ENCC_0CNFG) & 2) || !(REG(s, SYSSELECTC) & 1)) return 0;
  return (int64_t)floor(t1a_pos(s, t)) - s->enc_zero;
}

int t1a_read(T1a *s, int64_t t, uint32_t addr, uint32_t *value) {
  if (t < s->front) s->violations++;
  s->accesses++;
  if (!usable(s, addr)) return -1;
  switch (addr) {
    case SYSRDY: case SYSAIRDY: case SYSACCRDY: *value = 1; break;
    case AOSYSSTAT: *value = 0; break;
    case DIOA_70IN: *value = pins_a(s); break;
    case DIOB_70IN: *value = pins_b(s); break;
    case DIOC_70IN: *value = pins_c(s, t); break;
    case DIOA_158IN: *value = (REG(s, DIOA_158DIR) & REG(s, DIOA_158OUT)) | (~REG(s, DIOA_158DIR) & 0xFF); break;
    case DIOB_158IN: *value = (REG(s, DIOB_158DIR) & REG(s, DIOB_158OUT)) | (~REG(s, DIOB_158DIR) & 0xFF); break;
    case DIBTN: *value = s->button; break;
    case AIC_0VAL: *value = (uint16_t)to_counts(t1a_gen(s, t)); break;
    case ENCC_0CNTR: *value = (uint32_t)enc_count(s, t); break;
    case ENCC_0STAT: *value = s->enc_down; break;
    case PWMC_0CNTR:
      *value = pwm_on(s) ? (uint32_t)((t - s->pwm_start) / (25 * PS_NS << ((REG(s, PWMC_0CS) & 7) - 1)) %
                                      ((int64_t)REG(s, PWMC_0MAX) + 1)) : 0;
      break;
    case IRQTIMERREAD:
      *value = s->timer == T1A_NEVER ? 0 : (uint32_t)((s->timer - t) / PS_US);
      break;
    default: *value = REG(s, addr);
  }
  return 0;
}

int t1a_write(T1a *s, int64_t t, uint32_t addr, uint32_t value) {
  if (t < s->front) s->violations++;
  s->accesses++;
  if (!usable(s, addr)) return -1;
  switch (addr) {
    case AOSYSGO:                                /* the outputs take their values */
      if (!value) break;
      motor_to(s, t);
      for (int i = 0; i < 2; i++) {
        int32_t v = (int16_t)REG(s, i ? AOC_1VAL : AOC_0VAL);
        s->ao[i] = (int16_t)(v < -2048 ? -2048 : v > 2047 ? 2047 : v);
      }
      break;
    case IRQTIMERSETTIME:                        /* IRQTIMERWRITE us from now; 0 stops it */
      if (value) s->timer = REG(s, IRQTIMERWRITE) ? t + (int64_t)REG(s, IRQTIMERWRITE) * PS_US : T1A_NEVER;
      break;
    case DIOC_70DIR: case DIOC_70OUT:
      motor_to(s, t);
      REG(s, addr) = value;
      break;
    case PWMC_0CMP: case PWMC_0CNFG: case PWMC_0CS: case PWMC_0MAX: case SYSSELECTC: {
      motor_to(s, t);
      int was = pwm_on(s);
      int64_t count = enc_count(s, t);
      REG(s, addr) = value;
      if (!was || addr == PWMC_0CS || addr == PWMC_0MAX) s->pwm_start = t;
      if (addr == SYSSELECTC) s->enc_zero = (int64_t)floor(t1a_pos(s, t)) - count;
      break;
    }
    case ENCC_0CNFG: {                           /* the count stops while it's disabled */
      motor_to(s, t);
      int64_t count = enc_count(s, t);
      REG(s, addr) = value;
      if (value & 2) count = 0;
      s->enc_zero = (int64_t)floor(t1a_pos(s, t)) - count;
      break;
    }
    case DIOA_70DIR: case DIOA_70OUT: {
      uint8_t before = pins_a(s);
      REG(s, addr) = value;
      uint8_t diff = before ^ pins_a(s);
      for (int ch = 0; ch < 4; ch++)
        if (diff >> ch & 1) edge_irq(s, ch, pins_a(s) >> ch & 1);
      break;
    }
    case DIOA_70IN: case DIOB_70IN: case DIOC_70IN: case AIC_0VAL: case AIC_1VAL: case ENCC_0CNTR: break;
    default: REG(s, addr) = value;
  }
  return 0;
}

static void reset_fpga(T1a *s, int64_t t) {
  motor_to(s, t);
  memset(s->reg, 0, sizeof s->reg);
  s->ao[0] = s->ao[1] = 0;
  s->timer = T1A_NEVER;
  s->irq = 0;
  memset(s->irq_kept, 0, sizeof s->irq_kept);
  memset(s->edges, 0, sizeof s->edges);
  s->enc_zero = (int64_t)floor(t1a_pos(s, t));
  s->enc_down = 0;
}
void t1a_open(T1a *s, int64_t t) { reset_fpga(s, t); s->open = 1; }
void t1a_close(T1a *s, int64_t t) { reset_fpga(s, t); s->open = 0; }

/* ---- commands: the panel's and scripts' inputs as text ---- */

static int on_off(const char *w) {
  return !strcmp(w, "on") || !strcmp(w, "down") || !strcmp(w, "1") ? 1
       : !strcmp(w, "off") || !strcmp(w, "up") || !strcmp(w, "0") ? 0 : -1;
}
int t1a_command(T1a *s, int64_t t, const char *line) {
  static const struct { const char *word; int op; } on[] = {
    {"print", EV_PRINT}, {"stop", EV_STOP}, {"switch", EV_SWITCH},
    {"debounce", EV_DEBOUNCE}, {"friction", EV_FRICTION}, {"button", EV_BUTTON}};
  char w[4][24] = {{0}};
  int n = sscanf(line, "%23s %23s %23s %23s", w[0], w[1], w[2], w[3]);
  if (n < 2) return -1;
  if (!strcmp(w[0], "key") || !strcmp(w[0], "keydown") || !strcmp(w[0], "keyup")) {
    int k = !strcmp(w[1], "ENT") ? 10 : !strcmp(w[1], "DEL") ? 8 : !strcmp(w[1], "UP") ? 91
          : !strcmp(w[1], "DWN") ? 93 : w[1][1] ? -1 : w[1][0];
    if (k < 0 || key_index(k) < 0) return -1;
    int op = !strcmp(w[0], "key") ? EV_KEY : !strcmp(w[0], "keydown") ? EV_KEYDOWN : EV_KEYUP;
    return t1a_post(s, t, op, k, 0, 0, 0);
  }
  if (!strcmp(w[0], "type")) {                   /* several keys, then ENT */
    for (const char *p = w[1]; *p; p++) if (key_index(*p) < 0) return -1;
    for (const char *p = w[1]; *p; p++) if (t1a_post(s, t, EV_KEY, *p, 0, 0, 0)) return -1;
    return t1a_post(s, t, EV_KEY, 10, 0, 0, 0);
  }
  for (unsigned i = 0; i < sizeof on / sizeof *on; i++)
    if (!strcmp(w[0], on[i].word)) {
      int v = on_off(w[1]);
      return v < 0 ? -1 : t1a_post(s, t, on[i].op, v, 0, 0, 0);
    }
  if (!strcmp(w[0], "lab")) {
    int lab = t1a_lab_of(w[1]);
    return lab < 0 || strlen(w[1]) != 4 ? -1 : t1a_post(s, t, EV_LAB, lab, 0, 0, 0);
  }
  if (!strcmp(w[0], "ampin")) {
    int p = !strcmp(w[1], "dio3") ? AMPIN_DIO3 : !strcmp(w[1], "nc") ? AMPIN_NC : !strcmp(w[1], "ao0") ? AMPIN_AO0 : -1;
    return p < 0 ? -1 : t1a_post(s, t, EV_AMPIN, p, 0, 0, 0);
  }
  if (!strcmp(w[0], "load")) {                   /* mN m */
    char *end; double v = strtod(w[1], &end);
    if (*end || !(v >= 0 && v <= T1A_HAND * 1e3)) return -1;
    return t1a_post(s, t, EV_LOAD, 0, v * 1e-3, 0, 0);
  }
  if (!strcmp(w[0], "gen")) {
    int g = !strcmp(w[1], "off") ? GEN_OFF : !strcmp(w[1], "sine") ? GEN_SINE
          : !strcmp(w[1], "square") ? GEN_SQUARE : !strcmp(w[1], "triangle") ? GEN_TRIANGLE : -1;
    double v[3] = {0, 1, 0};
    if (g < 0 || (g != GEN_OFF && n < 4)) return -1;
    if (g != GEN_OFF && sscanf(line, "%*s %*s %lf %lf %lf", &v[0], &v[1], &v[2]) < 2) return -1;
    if (!(v[0] >= 0 && v[0] <= 10) || !(v[1] > 0 && v[1] <= 10000) || !(v[2] >= -10 && v[2] <= 10)) return -1;
    return t1a_post(s, t, EV_GEN, g, v[0], v[1], v[2]);
  }
  return -1;
}

/* ---- shared memory ---- */

void t1a_init(T1a *s) {
  memset(s, 0, sizeof *s);
  pthread_mutexattr_t a;
  pthread_mutexattr_init(&a);
  pthread_mutexattr_setpshared(&a, PTHREAD_PROCESS_SHARED);
  pthread_mutexattr_setrobust(&a, PTHREAD_MUTEX_ROBUST);
  pthread_mutex_init(&s->lock, &a);
  s->timer = T1A_NEVER;
  s->key = -1;
  s->key_since = -KEY_GAP;
  memset(s->lcd, ' ', sizeof s->lcd);
  s->lcd_on = 1;
  s->lcd_cursor = 2;
  s->sw_level = 1;
  s->friction = 1;
  s->ampin = AMPIN_AO0;
  s->last_lab = -1;
  s->gen = GEN_OFF; s->gen_amp = 5; s->gen_freq = 8;
  s->size = sizeof *s;
  s->version = T1A_VERSION;
}

T1a *t1a_attach(const char *path) {
  int fd = open(path, O_RDWR | O_CREAT | O_CLOEXEC, 0600);
  if (fd < 0) return NULL;
  struct stat st;
  flock(fd, LOCK_EX);                            /* one of us makes it */
  T1a *s = MAP_FAILED;
  if (!fstat(fd, &st)) {
    int fresh = st.st_size != (off_t)sizeof(T1a);
    if (!fresh || !ftruncate(fd, sizeof(T1a)))
      s = mmap(NULL, sizeof(T1a), PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
    if (s != MAP_FAILED && (fresh || s->version != T1A_VERSION || s->size != sizeof(T1a))) t1a_init(s);
  }
  flock(fd, LOCK_UN);
  close(fd);
  return s == MAP_FAILED ? NULL : s;
}

void t1a_lock(T1a *s) {
  /* If a program was killed while it held the lock, at worst one input or one
   * sample is wrong. The next program resets the FPGA when it opens it. */
  if (pthread_mutex_lock(&s->lock) == EOWNERDEAD) pthread_mutex_consistent(&s->lock);
}
void t1a_unlock(T1a *s) { pthread_mutex_unlock(&s->lock); }
