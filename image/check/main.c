/* The program myrio check runs on the board. myrio check builds it in the
   workspace's .myrio/check, against the workspace's C_Support, and reads its
   output: the C library's version, "visa: missing" if NI-VISA isn't there,
   then "fpga: open" if NI's FPGA session opens. If it doesn't, MyRio_Open
   prints why, such as "Could not load NiFpga library!" on a board without
   NI's software. The T1 library uses NI-VISA for the display, so a lab
   program can't start without libvisa.so; this program doesn't need it. */
#include <stdio.h>
#include <dlfcn.h>
#include <gnu/libc-version.h>
#include "MyRio.h"

int main(void)
{
	/* Each line goes out at once, so a crash in MyRio_Open loses none. */
	setvbuf(stdout, NULL, _IOLBF, 0);
	printf("libc: %s\n", gnu_get_libc_version());
	void *visa = dlopen("libvisa.so", RTLD_LAZY);
	if (visa)
		dlclose(visa);
	else
		printf("visa: missing\n");
	if (MyRio_IsNotSuccess(MyRio_Open()))
		return 1;
	printf("fpga: open\n");
	MyRio_Close();
	return 0;
}
