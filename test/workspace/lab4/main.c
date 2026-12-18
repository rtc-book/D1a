/* Drives C/DIO3 high for 1 s and says how far the motor turned. The twin's
 * tests run it as lab4, which sets the Amp Input switch to DIO3 when it
 * starts, and as dio3-high, which leaves the switch at AO0. */
#include <stdint.h>
#include <stdio.h>
#include <time.h>

#include "MyRio.h"
#include "T1.h"
#include "DIO.h"
#include "Encoder.h"

NiFpga_Session myrio_session;

int main(void) {
	NiFpga_Status status = MyRio_Open();
	if (MyRio_IsNotSuccess(status)) return status;
	MyRio_Dio run;
	run.dir = DIOC_70DIR;
	run.out = DIOC_70OUT;
	run.in = DIOC_70IN;
	run.bit = 3;
	MyRio_Encoder enc;
	EncoderC_initialize(myrio_session, &enc);
	uint32_t start = Encoder_Counter(&enc);
	Dio_WriteBit(&run, NiFpga_True);
	struct timespec second = {1, 0};
	nanosleep(&second, NULL);
	Dio_WriteBit(&run, NiFpga_False);
	printf("the motor turned %ld counts\n", (long)(int32_t)(Encoder_Counter(&enc) - start));
	return MyRio_Close();
}
