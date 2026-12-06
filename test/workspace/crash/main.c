/* Writes crash.txt, then dereferences a null pointer: checks what myrio says
   when a program crashes, and that its files still come back. */
#include <stdio.h>

int main(void)
{
	volatile int *p = 0;
	FILE *f = fopen("crash.txt", "w");
	if (f) {
		fputs("before the crash\n", f);
		fclose(f);
	}
	printf("crashing\n");
	fflush(stdout);
	*p = 1;
	return 0;
}
