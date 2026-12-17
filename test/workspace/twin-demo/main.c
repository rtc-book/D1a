/*
 * A program for the T1a twin's test (test/integration/80-twin.sh). It uses the
 * target system as the labs do: the display and keypad, a timer interrupt's
 * thread, analog input and output, the motor and its encoder. Asked for a
 * voltage, it applies it to the motor for 1 s of 2 ms periods, copies the
 * generator's signal from C/AI0 to C/AO1, and says what it measured.
 */
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>

#include "MyRio.h"
#include "T1.h"
#include "TimerIRQ.h"

NiFpga_Session myrio_session;

static MyRio_Aio CI0, CO0, CO1;
static MyRio_Encoder encC0;
static MyRio_IrqTimer timer;
static NiFpga_IrqContext irq;
static double volts;
static double high, low;
static int32_t counts;
static struct timespec began, ended;

static void next_interrupt(void)
{
	NiFpga_WriteU32(myrio_session, IRQTIMERWRITE, 2000);
	NiFpga_WriteBool(myrio_session, IRQTIMERSETTIME, NiFpga_True);
}

static void *periods(void *unused)
{
	NiFpga_Bool go_on = NiFpga_False;

	for (int k = 0; k < 500; k++) {
		uint32_t asserted = 0;
		Irq_Wait(irq, TIMERIRQNO, &asserted, &go_on);
		next_interrupt();
		if (!asserted)
			continue;
		double v = Aio_Read(&CI0);
		Aio_Write(&CO1, v);
		if (v > high) high = v;
		if (v < low) low = v;
		if (k == 0) clock_gettime(CLOCK_MONOTONIC, &began);
		Irq_Acknowledge(asserted);
	}
	clock_gettime(CLOCK_MONOTONIC, &ended);
	counts = (int32_t)Encoder_Counter(&encC0);
	return unused;
}

int main(int argc, char **argv)
{
	NiFpga_Status status = MyRio_Open();
	if (MyRio_IsNotSuccess(status))
		return status;
	Aio_InitCI0(&CI0);
	Aio_InitCO0(&CO0);
	Aio_InitCO1(&CO1);
	EncoderC_initialize(myrio_session, &encC0);

	volts = double_in("Volts: ");
	printf_lcd("\fMotor at %.2f V", volts);
	printf("%.2f V\n", volts);

	timer.timerWrite = IRQTIMERWRITE;
	timer.timerSet = IRQTIMERSETTIME;
	Irq_RegisterTimerIrq(&timer, &irq, 2000);
	Aio_Write(&CO0, volts);
	if (volts < 0)
		return 4;	/* without closing the session */
	pthread_t thread;
	pthread_create(&thread, NULL, periods, NULL);
	next_interrupt();
	pthread_join(thread, NULL);
	Aio_Write(&CO0, 0);
	Irq_UnregisterTimerIrq(&timer, irq);

	double ms = (ended.tv_sec - began.tv_sec) * 1e3 + (ended.tv_nsec - began.tv_nsec) / 1e6;
	printf("499 periods took %.1f ms\n", ms);
	printf("the motor turned %ld counts\n", (long)counts);
	printf("the signal went from %.2f V to %.2f V\n", low, high);
	FILE *f = fopen("twin.txt", "w");
	fprintf(f, "%ld\n", (long)counts);
	fclose(f);

	if (getenv("HOME") == NULL || argc > 1)
		return 3;
	MyRio_Close();
	return 0;
}
