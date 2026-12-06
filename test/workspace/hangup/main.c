/* Writes a file, then waits a minute: for the test that closes the
   terminal (SIGHUP) during a run. */
#include <stdio.h>
#include <unistd.h>

int main(void)
{
	FILE *f = fopen("partial.txt", "w");

	if (f) {
		fputs("written before the hangup\n", f);
		fclose(f);
	}
	printf("waiting\n");
	fflush(stdout);
	sleep(60);
	return 0;
}
