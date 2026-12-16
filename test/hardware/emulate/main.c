/* Checks the T1 library's emulator on a myRIO (book: "Emulation" in the
 * motor velocity control and discrete dynamic system labs).
 *
 * Copy this folder into the workspace as emutest, open emutest/main.c and
 * press Ctrl+Shift+b (Cmd+Shift+b on macOS). The board needs nothing
 * connected to its connectors. Expected: the analog input follows the
 * emulated 1 V, 2 Hz sine, and with 2 V on the emulated amplifier the
 * encoder count changes steadily. The voltage is written after each encoder
 * read, as a lab's control loop does: the emulator's first encoder read sets
 * the amplifier's voltage to 0.
 */
#include <stdio.h>
#include <unistd.h>
#include "MyRio.h"
#include "T1.h"
#include "emulate.h"

extern NiFpga_Session myrio_session;

int main(void)
{
	NiFpga_Status status;
	MyRio_Aio CI0, CO0;
	MyRio_Encoder encC0;
	int i;

	status = MyRio_Open();
	if (MyRio_IsNotSuccess(status)) return status;

	AIO_initialize(&CI0, &CO0);
	EncoderC_initialize(myrio_session, &encC0);
	fg_set(1, 1.0, 2.0);
	for (i = 0; i < 10; i++) {
		usleep(50000);
		printf("t %7.3f s   analog in %+.3f V   encoder %u\n",
		       TODsec(), Aio_Read(&CI0), (unsigned) Encoder_Counter(&encC0));
		Aio_Write(&CO0, 2.0);
	}
	Aio_Write(&CO0, 0.0);
	status = MyRio_Close();
	return status;
}
