/* A sandbox program (sandbox.mk): runs on this computer. Prints the
   processor it runs on and writes a file; with SANDBOX_WAIT set, waits a
   minute, for the stop and Ctrl-C tests; with SANDBOX_CRASH set, crashes. */
#include <stdio.h>
#include <stdlib.h>
#include <sys/utsname.h>
#include <unistd.h>

int main(void)
{
	struct utsname u;
	FILE *f;

	uname(&u);
	printf("sandbox on %s\n", u.machine);
	f = fopen("local.txt", "w");
	if (f) {
		fputs("written here\n", f);
		fclose(f);
	}
	if (getenv("SANDBOX_CRASH")) {
		fprintf(stderr, "about to crash\n");
		*(volatile int *)0 = 0;
	}
	if (getenv("SANDBOX_WAIT")) {
		printf("waiting\n");
		fflush(stdout);
		sleep(60);
	}
	return 0;
}
