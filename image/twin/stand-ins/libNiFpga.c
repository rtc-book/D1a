/* Stands in for NI's libNiFpga.so on the T1a twin. NI's C support opens it and
 * looks up every function in NiFpga.c's table, so each one must be here. The
 * registers are the simulated myRIO's. DMA FIFOs, arrays and the register
 * types the myRIO's FPGA doesn't have report that they aren't supported. */
#include "call.h"

typedef int32_t Status;
typedef uint32_t Session;
enum {
  OK = 0, INVALID_PARAMETER = -52005, RESOURCE_NOT_INITIALIZED = -52010,
  NOT_SUPPORTED = -63193, INVALID_SESSION = -63195,
  IRQ_TIMEOUT = 61060                            /* a warning: Irq_Wait tests for it and waits again */
};
static int sessions;                             /* how many are open */

Status NiFpgaDll_Open(const char *path, const char *signature, const char *resource, uint32_t attribute,
                      Session *session) {
  (void)path; (void)signature; (void)resource; (void)attribute;
  if (twin(TWIN_HELLO, 0, 0, 0, 0, 0) != TWIN_CALLS_VERSION) {
    fprintf(stderr, "twin: this library works only on the T1a twin (myrio run)\n");
    return RESOURCE_NOT_INITIALIZED;
  }
  if (!session) return INVALID_PARAMETER;
  if (!sessions++) twin(TWIN_OPEN, 0, 0, 0, 0, 0);
  *session = 1;
  return OK;
}
#define CHECK(session) if ((session) != 1 || !sessions) return INVALID_SESSION

Status NiFpgaDll_Close(Session session, uint32_t attribute) {
  CHECK(session);
  if (!--sessions && !(attribute & 1)) twin(TWIN_CLOSE, 0, 0, 0, 0, 0);   /* 1: don't reset the FPGA */
  return OK;
}
Status NiFpgaDll_Run(Session session, uint32_t attribute) { (void)attribute; CHECK(session); return OK; }
Status NiFpgaDll_Abort(Session session) { CHECK(session); twin(TWIN_RESET, 0, 0, 0, 0, 0); return OK; }
Status NiFpgaDll_Reset(Session session) { CHECK(session); twin(TWIN_RESET, 0, 0, 0, 0, 0); return OK; }
Status NiFpgaDll_Download(Session session) { CHECK(session); twin(TWIN_RESET, 0, 0, 0, 0, 0); return OK; }

/* ---- registers ---- */

#define REGISTER(Name, type)                                                              \
  Status NiFpgaDll_Read##Name(Session session, uint32_t indicator, type *value) {         \
    uint32_t v = 0;                                                                       \
    CHECK(session);                                                                       \
    if (twin(TWIN_READ, (long)indicator, (long)&v, 0, 0, 0)) return INVALID_PARAMETER;    \
    *value = (type)v;                                                                     \
    return OK;                                                                            \
  }                                                                                       \
  Status NiFpgaDll_Write##Name(Session session, uint32_t control, type value) {           \
    CHECK(session);                                                                       \
    return twin(TWIN_WRITE, (long)control, (long)(uint32_t)value, 0, 0, 0) ? INVALID_PARAMETER : OK; \
  }
REGISTER(Bool, uint8_t)
REGISTER(U8, uint8_t)
REGISTER(U16, uint16_t)
REGISTER(U32, uint32_t)
/* Signed values would extend into bits the register doesn't have. */
#define SIGNED(Name, type, bits)                                                          \
  Status NiFpgaDll_Read##Name(Session session, uint32_t indicator, type *value) {         \
    return NiFpgaDll_ReadU##bits(session, indicator, (uint##bits##_t *)value);            \
  }                                                                                       \
  Status NiFpgaDll_Write##Name(Session session, uint32_t control, type value) {           \
    return NiFpgaDll_WriteU##bits(session, control, (uint##bits##_t)value);               \
  }
SIGNED(I8, int8_t, 8)
SIGNED(I16, int16_t, 16)
SIGNED(I32, int32_t, 32)

#define NO_REGISTER(Name, type)                                                                        \
  Status NiFpgaDll_Read##Name(Session s, uint32_t r, type *v) { (void)s; (void)r; (void)v; return NOT_SUPPORTED; } \
  Status NiFpgaDll_Write##Name(Session s, uint32_t r, type v) { (void)s; (void)r; (void)v; return NOT_SUPPORTED; }
NO_REGISTER(I64, int64_t)
NO_REGISTER(U64, uint64_t)
NO_REGISTER(Sgl, float)
NO_REGISTER(Dbl, double)

/* ---- interrupts ---- */

static char irq_contexts[16];                    /* only their addresses are used */
static unsigned next_context;
Status NiFpgaDll_ReserveIrqContext(Session session, void **context) {
  CHECK(session);
  if (!context) return INVALID_PARAMETER;
  *context = &irq_contexts[next_context++ % sizeof irq_contexts];
  return OK;
}
Status NiFpgaDll_UnreserveIrqContext(Session session, void *context) { (void)context; CHECK(session); return OK; }
Status NiFpgaDll_WaitOnIrqs(Session session, void *context, uint32_t irqs, uint32_t timeout, uint32_t *asserted,
                            uint8_t *timed_out) {
  uint32_t hit = 0;
  (void)context;
  CHECK(session);
  if (twin(TWIN_IRQ_WAIT, (long)irqs, (long)timeout, (long)&hit, 0, 0)) return INVALID_PARAMETER;
  if (asserted) *asserted = hit;
  if (timed_out) *timed_out = !hit;
  return hit ? OK : IRQ_TIMEOUT;
}
Status NiFpgaDll_AcknowledgeIrqs(Session session, uint32_t irqs) {
  CHECK(session);
  twin(TWIN_IRQ_ACK, (long)irqs, 0, 0, 0, 0);
  return OK;
}

/* ---- what the twin doesn't have ---- */

#define NO_ARRAY(Name, type)                                                                           \
  Status NiFpgaDll_ReadArray##Name(Session s, uint32_t r, type *a, size_t n) {                         \
    (void)s; (void)r; (void)a; (void)n; return NOT_SUPPORTED; }                                        \
  Status NiFpgaDll_WriteArray##Name(Session s, uint32_t r, const type *a, size_t n) {                  \
    (void)s; (void)r; (void)a; (void)n; return NOT_SUPPORTED; }                                        \
  Status NiFpgaDll_ReadFifo##Name(Session s, uint32_t f, type *d, size_t n, uint32_t t, size_t *left) {  \
    (void)s; (void)f; (void)d; (void)n; (void)t; (void)left; return NOT_SUPPORTED; }                   \
  Status NiFpgaDll_WriteFifo##Name(Session s, uint32_t f, const type *d, size_t n, uint32_t t, size_t *left) { \
    (void)s; (void)f; (void)d; (void)n; (void)t; (void)left; return NOT_SUPPORTED; }                   \
  Status NiFpgaDll_AcquireFifoReadElements##Name(Session s, uint32_t f, type **e, size_t n, uint32_t t,  \
                                                 size_t *got, size_t *left) {                          \
    (void)s; (void)f; (void)e; (void)n; (void)t; (void)got; (void)left; return NOT_SUPPORTED; }        \
  Status NiFpgaDll_AcquireFifoWriteElements##Name(Session s, uint32_t f, type **e, size_t n, uint32_t t, \
                                                  size_t *got, size_t *left) {                         \
    (void)s; (void)f; (void)e; (void)n; (void)t; (void)got; (void)left; return NOT_SUPPORTED; }
NO_ARRAY(Bool, uint8_t)
NO_ARRAY(I8, int8_t)
NO_ARRAY(U8, uint8_t)
NO_ARRAY(I16, int16_t)
NO_ARRAY(U16, uint16_t)
NO_ARRAY(I32, int32_t)
NO_ARRAY(U32, uint32_t)
NO_ARRAY(I64, int64_t)
NO_ARRAY(U64, uint64_t)
NO_ARRAY(Sgl, float)
NO_ARRAY(Dbl, double)

Status NiFpgaDll_ConfigureFifo(Session s, uint32_t f, size_t n) { (void)s; (void)f; (void)n; return NOT_SUPPORTED; }
Status NiFpgaDll_ConfigureFifo2(Session s, uint32_t f, size_t n, size_t *got) {
  (void)s; (void)f; (void)n; (void)got; return NOT_SUPPORTED; }
Status NiFpgaDll_StartFifo(Session s, uint32_t f) { (void)s; (void)f; return NOT_SUPPORTED; }
Status NiFpgaDll_StopFifo(Session s, uint32_t f) { (void)s; (void)f; return NOT_SUPPORTED; }
Status NiFpgaDll_ReleaseFifoElements(Session s, uint32_t f, size_t n) { (void)s; (void)f; (void)n; return NOT_SUPPORTED; }
Status NiFpgaDll_GetPeerToPeerFifoEndpoint(Session s, uint32_t f, uint32_t *e) {
  (void)s; (void)f; (void)e; return NOT_SUPPORTED; }
Status NiFpgaDll_GetBitfileContents(Session s, const char **x) { (void)s; (void)x; return NOT_SUPPORTED; }
Status NiFpgaDll_ClientFunctionCall(Session s, uint32_t g, uint32_t f, const void *in, size_t inn, void *out, size_t outn) {
  (void)s; (void)g; (void)f; (void)in; (void)inn; (void)out; (void)outn; return NOT_SUPPORTED; }
