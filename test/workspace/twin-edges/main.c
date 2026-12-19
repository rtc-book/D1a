/*
 * A program for the T1a twin's test (test/integration/82-twin-edges.sh): how
 * many edges on A/DIO0 does the myRIO keep while an interrupt waits for its
 * acknowledgment? It needs no switch: it pulls the line low or lets go of it,
 * so the pull-up makes it high. It never drives the line high, so it can run on
 * a board too. The thread holds the first interrupt while main() makes the
 * edges, and then acknowledges as fast as it can.
 */
#include <pthread.h>
#include <stdio.h>
#include <time.h>

#include "MyRio.h"
#include "T1.h"
#include "DIIRQ.h"

extern NiFpga_Session myrio_session;

static volatile int interrupts, hold, running;
static NiFpga_IrqContext context;
static NiFpga_Bool ready;
static pthread_t thread;
static MyRio_IrqDi di = {IRQDIO_A_0CNT, IRQDIO_A_0NO, IRQDIO_A_70ENA,
                         IRQDIO_A_70RISE, IRQDIO_A_70FALL, Irq_Dio_A0};

static void pause_ms(double ms)
{
	struct timespec t = {0, (long)(ms * 1e6)};
	nanosleep(&t, NULL);
}

static void line(int low)
{
	uint8_t dir = 0;
	NiFpga_ReadU8(myrio_session, DIOA_70DIR, &dir);
	NiFpga_WriteU8(myrio_session, DIOA_70DIR, low ? dir | 1 : dir & ~1);
}

static void *isr(void *unused)
{
	while (running) {
		uint32_t asserted = 0;
		Irq_Wait(context, 2, &asserted, &ready);
		if (!(asserted & (1 << 2)))
			continue;
		interrupts++;
		while (hold)
			pause_ms(1);
		Irq_Acknowledge(asserted);
	}
	return unused;
}

static int start(Irq_Dio_Type type)
{
	running = 1;
	ready = NiFpga_True;
	if (Irq_RegisterDiIrq(&di, &context, 2, 1, type) != NiFpga_Status_Success)
		return 0;
	pthread_create(&thread, NULL, isr, NULL);
	pause_ms(50);
	return 1;
}

static void join(void)
{
	running = 0;
	hold = 0;
	ready = NiFpga_False;
	pthread_join(thread, NULL);
}

/* n times low and high again, while the first interrupt is held. */
static void pulses(int n)
{
	interrupts = 0;
	hold = 1;
	while (n--) {
		line(1); pause_ms(0.1);
		line(0); pause_ms(0.1);
	}
	pause_ms(50);
}

static int settle(void)
{
	int last, i;
	for (i = 0; i < 40; i++) {
		last = interrupts;
		pause_ms(300);
		if (interrupts == last)
			break;
	}
	return interrupts;
}

int main(int argc, char **argv)
{
	static const int n[] = {1, 2, 5, 130, 131, 132, 200};
	uint8_t out = 0;
	unsigned k;
	NiFpga_Status status = MyRio_Open();
	if (MyRio_IsNotSuccess(status))
		return status;
	NiFpga_ReadU8(myrio_session, DIOA_70OUT, &out);
	NiFpga_WriteU8(myrio_session, DIOA_70OUT, out & ~1);
	line(0);
	pause_ms(20);

	if (!start(Irq_Dio_FallingEdge))
		return 1;
	for (k = 0; k < sizeof n / sizeof *n; k++) {
		pulses(n[k]);
		hold = 0;
		printf("falling edges %d: interrupts %d\n", n[k], settle());
	}
	pulses(10);
	join();
	printf("falling edges 10, the thread ends: interrupts %d\n", interrupts);
	Irq_UnregisterDiIrq(&di, context, 2);
	interrupts = 0;
	if (!start(Irq_Dio_FallingEdge))
		return 1;
	printf("registered again: interrupts %d\n", settle());
	join();
	Irq_UnregisterDiIrq(&di, context, 2);

	if (!start(Irq_Dio_Edge))
		return 1;
	pulses(4);
	hold = 0;
	printf("both edges of 4 pulses: interrupts %d\n", settle());
	join();
	Irq_UnregisterDiIrq(&di, context, 2);
	return MyRio_Close();
}
