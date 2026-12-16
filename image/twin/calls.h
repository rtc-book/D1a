/* How the stand-in libraries, in the lab program, reach the clock plugin: a
 * system call number Linux doesn't use, which the plugin answers. Every result
 * other than 0 or an error goes through memory, because a system call can't
 * return every 32-bit value. */
#ifndef TWIN_CALLS_H_
#define TWIN_CALLS_H_

#define TWIN_SYSCALL 0xD1A0

enum {
  TWIN_HELLO = 1,   /* returns TWIN_CALLS_VERSION */
  TWIN_OPEN,
  TWIN_CLOSE,
  TWIN_RESET,
  TWIN_READ,        /* address, uint32_t *value */
  TWIN_WRITE,       /* address, value */
  TWIN_IRQ_WAIT,    /* irqs, timeout ms, uint32_t *asserted */
  TWIN_IRQ_ACK,     /* irqs */
  TWIN_UART         /* characters, how many, baud, bits per character, 1 if the display can read them */
};
#define TWIN_CALLS_VERSION 1
#define TWIN_UART_MAX 64
#define TWIN_NO_REGISTER (-22)

#endif
