/* Checks the T1 library's emulator on a myRIO (book: "Emulation" in the
 * motor velocity control and discrete dynamic system labs).
 *
 * Copy this folder into the workspace as emutest, open emutest/main.c and
 * press Ctrl+Shift+b (Cmd+Shift+b on macOS). The board needs nothing
 * connected to its connectors. Expected: the analog input follows the
 * emulated 1 V, 2 Hz sine, and with 2 V on the emulated amplifier the
 * emulated motor speeds up and levels off within about half a second. The
 * loop reads the encoder and writes the voltage every 5 ms, as a lab's control
 * loop does (the emulator's first encoder read sets the voltage to 0), and
 * prints every 50 ms.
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
	uint32_t count, last = 0;
	int i;

	status = MyRio_Open();
	if (MyRio_IsNotSuccess(status)) return status;

	AIO_initialize(&CI0, &CO0);
	EncoderC_initialize(myrio_session, &encC0);
	fg_set(1, 1.0, 2.0);
	for (i = 1; i <= 200; i++) {
		usleep(5000);
		count = Encoder_Counter(&encC0);
		Aio_Write(&CO0, 2.0);
		if (i % 10 == 0) {
			printf("t %7.3f s   analog in %+.3f V   counts per 50 ms %u\n",
			       TODsec(), Aio_Read(&CI0), (unsigned) (count - last));
		}
		if (i % 10 == 0 || i == 1) last = count;
	}
	Aio_Write(&CO0, 0.0);
	status = MyRio_Close();
	return status;
}
