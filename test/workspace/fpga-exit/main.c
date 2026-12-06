/* Opens the FPGA session, writes to the T1 LCD, closes and exits:
   checks that the debugger sees the exit of a program that uses T1. */
#include <stdio.h>
#include "MyRio.h"
#include "T1.h"

int main(void)
{
	NiFpga_Status status = MyRio_Open();
	printf("MyRio_Open: %d\n", (int)status);
	printf_lcd("\fdebugger exit test");
	printf("printf_lcd done\n");
	status = MyRio_Close();
	printf("MyRio_Close: %d\n", (int)status);
	return 0;
}
