/* The program myrio check runs on the board. myrio check builds it in the
   workspace's .myrio/check, against the workspace's C_Support, and reads its
   output: the C library's version, then "fpga: open" if NI's FPGA session
   opens. If it doesn't, MyRio_Open prints why, such as "Could not load
   NiFpga library!" on a board without NI's software. */
#include <stdio.h>
#include <gnu/libc-version.h>
#include "MyRio.h"

int main(void)
{
	/* Each line goes out at once, so a crash in MyRio_Open loses none. */
	setvbuf(stdout, NULL, _IOLBF, 0);
	printf("libc: %s\n", gnu_get_libc_version());
	if (MyRio_IsNotSuccess(MyRio_Open()))
		return 1;
	printf("fpga: open\n");
	MyRio_Close();
	return 0;
}
