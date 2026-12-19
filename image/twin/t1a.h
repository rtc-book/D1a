/* The simulated T1a target system: the myRIO's FPGA registers, the keypad and
 * display board, the EM board with its amplifier and motor, lab 5's switch,
 * and the bench's function generator and oscilloscope probes.
 *
 * Time here is board time, in picoseconds. Nothing in this file reads a clock:
 * the caller says "advance to t". The state is one structure, in memory shared
 * by the clock plugin (clock.c), which advances it while a lab program runs,
 * and the server (server.c), which does so between programs.
 */
#ifndef T1A_H_
#define T1A_H_

#include <pthread.h>
#include <stdint.h>

#define T1A_VERSION 3
#define T1A_SHM "/dev/shm/t1a-twin"

#define PS_NS 1000LL
#define PS_US (1000 * PS_NS)
#define PS_MS (1000 * PS_US)
#define PS_S  (1000 * PS_MS)
#define T1A_NEVER INT64_MAX

/* The motor and the signals are computed on this grid. */
#define T1A_GRID (20 * PS_US)
#define T1A_FAST (1 << 18)            /* samples kept at the grid: 5.2 s */
#define T1A_SLOW_STEPS 50             /* grid steps per slow sample: 1 ms */
#define T1A_SLOW (1 << 16)            /* slow samples kept: 65 s */
#define T1A_EVENTS 1024
#define T1A_REGS 0x140                /* registers 0x18000 to 0x1827E, every 2 */

/* Signals an oscilloscope probe can be on, in millivolts. SIG_AMP is the EM
 * board's Amp jack: the amplifier's input, after the Amp Input switch. */
enum { SIG_AI0, SIG_AO0, SIG_AO1, SIG_PWM, SIG_SWITCH, SIG_AMP, SIG_N };

/* The EM board's Amp Input switch, left to right. */
enum { AMPIN_DIO3, AMPIN_NC, AMPIN_AO0 };

/* Inputs from the panel or a script, applied at a board time. */
enum {
  EV_KEY = 1,     /* a = key code: press and let go */
  EV_KEYDOWN,     /* a = key code: press and hold */
  EV_KEYUP,       /* a = key code: let go */
  EV_PRINT,       /* a = 1 pressed, 0 not: lab 4's print switch, C/DIO1 */
  EV_STOP,        /* the same: lab 4's stop switch, C/DIO5 */
  EV_SWITCH,      /* the same: lab 5's switch, A/DIO0 */
  EV_DEBOUNCE,    /* a = 1: lab 5's switch goes through the debouncing circuit */
  EV_GEN,         /* a = waveform, x = amplitude V, y = frequency Hz, z = offset V */
  EV_LOAD,        /* x = torque of a hand on the shaft, N m */
  EV_FRICTION,    /* a = 1: dry friction, 0: the book's model */
  EV_BUTTON,      /* a = 1 pressed: the myRIO's Button0 */
  EV_EDGE,        /* a = level at A/DIO0: one bounce of lab 5's switch */
  EV_KEYNEXT,     /* the keypad's next press or release */
  EV_LCD,         /* a = a character arriving at the display, x = 0: garbled */
  EV_AMPIN,       /* a = AMPIN_DIO3, AMPIN_NC or AMPIN_AO0: the Amp Input switch */
  EV_LAB          /* a = 0 to 8: set up for that lab (the panel's Lab setup menu) */
};
enum { GEN_OFF, GEN_SINE, GEN_SQUARE, GEN_TRIANGLE };

typedef struct {
  int64_t t;
  uint32_t seq;                       /* order of events at the same time */
  int32_t op, a;
  double x, y, z;
} T1aEvent;

typedef struct {
  uint32_t version, size;
  pthread_mutex_t lock;               /* robust, shared between processes */

  /* The program that's running. Written by the clock plugin. */
  int32_t pid;                        /* 0: none */
  uint32_t runs;                      /* programs started so far */
  char name[64];
  char source[64];                    /* its source, as the panel shows it: lab4/main.c */
  int64_t started;                    /* board time it started */
  int64_t lost;                       /* ps dropped because the computer was behind */
  uint64_t violations;                /* accesses in the hardware's past: must be 0 */
  uint64_t accesses;
  uint8_t paused;                     /* stopped in the debugger */

  /* Time. */
  int64_t front;                      /* the hardware is computed to here */
  int64_t at;                         /* the motor's state is for this time */
  int64_t grid;                       /* number of the next grid sample */

  /* FPGA. */
  uint32_t reg[T1A_REGS];
  uint8_t open;
  int16_t ao[2];                      /* C/AO0 and AO1, in 4.883 mV steps */
  int64_t timer;                      /* when the timer interrupt fires */
  uint32_t irq;                       /* asserted */
  uint8_t irq_kept[32];               /* how many more of each wait for the acknowledgment */
  uint32_t edges[5];                  /* A/DIO0 to DIO3 and Button0 */
  int64_t enc_zero;                   /* encoder position the counter calls 0 */
  uint8_t enc_down;
  int64_t pwm_start;
  uint32_t unsimulated;               /* bit set: parts the program used that aren't here */

  /* Keypad. Keys wait in a queue, so typing fast loses none. */
  int8_t key;                         /* the key that's down, or -1 */
  uint8_t key_held;                   /* until EV_KEYUP */
  int64_t key_since;
  uint8_t keys[32], keys_held[32];
  uint32_t keys_in, keys_out;

  /* Display. */
  uint8_t lcd[4][20];
  uint8_t lcd_row, lcd_col, lcd_on, lcd_light, lcd_cursor, lcd_skip;
  uint32_t lcd_chars;

  /* The EM board's Amp Input switch: what the amplifier's input is. */
  uint8_t ampin;
  int8_t last_lab;                    /* the last lab set up for, 0 to 8, or -1 */

  /* Switches. */
  uint8_t sw_print, sw_stop, sw_pressed, sw_debounced, sw_level, button;
  uint32_t sw_presses, sw_edges;

  /* Function generator, to C/AI0. */
  int32_t gen;
  double gen_amp, gen_freq, gen_offset, gen_phase;  /* phase in cycles at gen_at */
  int64_t gen_at;

  /* Motor. */
  double pos, speed, current, torque; /* counts, rad/s, A, N m */
  double load;
  uint8_t friction;

  /* Inputs to come, in order of time. */
  T1aEvent events[T1A_EVENTS];
  uint32_t n_events, next_seq, dropped;

  /* Probes and charts. Sample k is at index k modulo the size. */
  int16_t fast[T1A_FAST][SIG_N];
  struct { float speed, pos, current, command; } slow[T1A_SLOW];
} T1a;

/* The motor, amplifier and supply: the book's T1a values (Appendix A.1). */
#define T1A_KA 0.06                   /* amplifier, A/V at its input (T1a_v2.edc) */
#define T1A_VHIGH 3.3                 /* C/DIO3 high at its pin, V */
/* C/DIO3 high, as it reaches the amplifier and the Amp jack: measured on a
 * board, 2026-12-17 (0.056 A to the motor). */
#define T1A_DIO3_AMP 0.94             /* V */
#define T1A_KM 0.0698                 /* motor constant, N m/A */
#define T1A_R 23.8                    /* armature resistance, ohm */
#define T1A_VCC 12.0                  /* supply, V */
#define T1A_J 1.1e-5                  /* rotor and flywheel, kg m^2 */
#define T1A_B 5.3368e-6               /* damping, N m s/rad */
#define T1A_CPR 2048.0                /* encoder counts per revolution */
/* Not in the book: dry friction, from recorded labs 7 and 8. */
#define T1A_TC 0.68e-3                /* N m */
/* The most a hand does: more than the supply's most current, T1A_VCC / T1A_R. */
#define T1A_HAND 40e-3                /* N m */
#define T1A_LSB 4.882813e-3           /* converters on connector C, V */

void t1a_init(T1a *s);

/* Advance to board time t, or to the first interrupt on the way: returns its
 * time, or -1 if there was none. */
int64_t t1a_advance(T1a *s, int64_t t);

/* Registers, at board time t, which must be where the hardware is (front).
 * Both return 0, or -1 if there's no such register. */
int t1a_read(T1a *s, int64_t t, uint32_t addr, uint32_t *value);
int t1a_write(T1a *s, int64_t t, uint32_t addr, uint32_t value);
void t1a_ack(T1a *s, int64_t t, uint32_t irqs);
void t1a_open(T1a *s, int64_t t);     /* also resets the FPGA */
void t1a_close(T1a *s, int64_t t);    /* also resets it; a program that just ends does not */

/* Queue an input for board time t (now, if that has passed). -1: queue full. */
int t1a_post(T1a *s, int64_t t, int op, int a, double x, double y, double z);

/* Forget the inputs still to come. Done when a program starts and when it ends,
 * so a script's inputs don't outlive its program. */
void t1a_forget_inputs(T1a *s);

/* The lab a program's name says, 0 to 8: "lab4", "Lab4", "lab4-final". -1: none. */
int t1a_lab_of(const char *name);

/* A program called name starts at board time t. If it's a lab other than the
 * last one, set up for it: lab 4 moves the Amp Input switch to DIO3, labs 7
 * and 8 to AO0. Running the same lab again leaves the switch as it is. */
void t1a_lab_starts(T1a *s, int64_t t, const char *name);

/* "key 5", "gen sine 5 8", ... as an input for board time t. -1: not one. */
int t1a_command(T1a *s, int64_t t, const char *line);

double t1a_gen(const T1a *s, int64_t t);      /* generator output, V */

/* The myRIO's pins at board time t, for the panel: DIO0 to DIO7 of A, B and C
 * as they read, C/AO0 and AO1 and C/AI0 and AI1 in V, and the Amp jack in V. */
typedef struct { uint8_t a, b, c; double ao[2], ai[2], amp; } T1aPins;
void t1a_pins(const T1a *s, int64_t t, T1aPins *p);
double t1a_pos(const T1a *s, int64_t t);      /* encoder position, counts */
const char *t1a_unsimulated(int bit);         /* the part's name, or NULL */

/* Attach to the shared T1a, making it if needed. NULL: failed. */
T1a *t1a_attach(const char *path);
void t1a_lock(T1a *s);
void t1a_unlock(T1a *s);

#endif
