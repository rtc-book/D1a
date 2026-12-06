/* Writes out.txt in its working folder: checks that files a program
   writes on the board come back to the lab folder. */
#include <stdio.h>

int main(void)
{
	FILE *f = fopen("out.txt", "w");
	if (!f) {
		perror("out.txt");
		return 1;
	}
	fputs("hello from the board\n", f);
	fclose(f);
	printf("wrote out.txt\n");
	return 0;
}
