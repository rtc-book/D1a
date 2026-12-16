/* Stands in for NI's libvisa.so on the T1a twin: the calls the T1 library's
 * UART functions use, on the myRIO's two serial ports. The display is on
 * connector B's, ASRL2. Nothing sends anything back. */
#include <string.h>
#include <time.h>

#include "call.h"

enum {
  VI_SUCCESS = 0,
  VI_ERROR_INV_OBJECT = (int)0xBFFF000E, VI_ERROR_RSRC_NFOUND = (int)0xBFFF0011,
  VI_ERROR_TMO = (int)0xBFFF0015, VI_ERROR_NSUP_ATTR = (int)0xBFFF001D
};
enum {
  BAUD = 0x3FFF0021, DATA_BITS = 0x3FFF0022, PARITY = 0x3FFF0023, STOP_BITS = 0x3FFF0024,
  AVAILABLE = 0x3FFF00AC, TIMEOUT = 0x3FFF001A
};
#define MANAGER 1
static struct port { int open; uint32_t baud, data, parity, stop, timeout; } ports[2];

static struct port *find(uint32_t vi) { return vi >= 2 && vi <= 3 && ports[vi - 2].open ? &ports[vi - 2] : NULL; }

int32_t viOpenDefaultRM(uint32_t *vi) { *vi = MANAGER; return VI_SUCCESS; }
int32_t viOpen(uint32_t manager, const char *name, uint32_t mode, uint32_t timeout, uint32_t *vi) {
  (void)mode; (void)timeout;
  if (manager != MANAGER) return VI_ERROR_INV_OBJECT;
  if (strncmp(name, "ASRL", 4) || (name[4] != '1' && name[4] != '2') || (name[5] != ':' && name[5])) return VI_ERROR_RSRC_NFOUND;
  int k = name[4] - '1';
  ports[k] = (struct port){1, 9600, 8, 0, 10, 2000};
  *vi = 2 + k;
  return VI_SUCCESS;
}
int32_t viClose(uint32_t vi) {
  struct port *p = find(vi);
  if (p) p->open = 0;
  return p || vi == MANAGER ? VI_SUCCESS : VI_ERROR_INV_OBJECT;
}

/* A port's setting. Attributes the twin has no use for are accepted. */
static uint32_t *setting(struct port *p, uint32_t attribute) {
  switch (attribute) {
    case BAUD: return &p->baud;
    case DATA_BITS: return &p->data;
    case PARITY: return &p->parity;
    case STOP_BITS: return &p->stop;
    case TIMEOUT: return &p->timeout;
  }
  return NULL;
}
int32_t viSetAttribute(uint32_t vi, uint32_t attribute, uint32_t value) {
  struct port *p = find(vi);
  if (!p) return VI_ERROR_INV_OBJECT;
  uint32_t *s = setting(p, attribute);
  if (s) *s = value;
  return VI_SUCCESS;
}
int32_t viGetAttribute(uint32_t vi, uint32_t attribute, void *value) {
  struct port *p = find(vi);
  if (!p) return VI_ERROR_INV_OBJECT;
  uint32_t *s = setting(p, attribute);
  if (!s && attribute != AVAILABLE) return VI_ERROR_NSUP_ATTR;
  if (attribute == DATA_BITS || attribute == PARITY || attribute == STOP_BITS) *(uint16_t *)value = (uint16_t)*s;
  else *(uint32_t *)value = s ? *s : 0;
  return VI_SUCCESS;
}

int32_t viWrite(uint32_t vi, const uint8_t *data, uint32_t n, uint32_t *written) {
  struct port *p = find(vi);
  if (!p) return VI_ERROR_INV_OBJECT;
  uint32_t bits = 1 + p->data + (p->parity != 0) + p->stop / 10;
  int good = p->baud == 19200 && p->data == 8 && p->parity == 0, display = p == &ports[1];
  for (uint32_t at = 0; at < n; at += TWIN_UART_MAX) {
    uint32_t some = n - at < TWIN_UART_MAX ? n - at : TWIN_UART_MAX;
    twin(TWIN_UART, (long)(data + at), (long)some, (long)p->baud, (long)(bits | display << 16), good);
  }
  if (written) *written = n;
  return VI_SUCCESS;
}
int32_t viRead(uint32_t vi, uint8_t *data, uint32_t n, uint32_t *got) {
  struct port *p = find(vi);
  (void)data; (void)n;
  if (!p) return VI_ERROR_INV_OBJECT;
  struct timespec t = {p->timeout / 1000, p->timeout % 1000 * 1000000L};
  nanosleep(&t, NULL);
  if (got) *got = 0;
  return VI_ERROR_TMO;
}
int32_t viFlush(uint32_t vi, uint16_t mask) { (void)mask; return find(vi) ? VI_SUCCESS : VI_ERROR_INV_OBJECT; }
int32_t viClear(uint32_t vi) { return viFlush(vi, 0); }
