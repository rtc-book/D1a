/* Runs for a minute: for tests that stop a program or lose the board mid-run. */
#include <stdio.h>
#include <unistd.h>

int main(void)
{
	printf("sleeping\n");
	fflush(stdout);
	sleep(60);
	printf("woke up\n");
	return 0;
}
