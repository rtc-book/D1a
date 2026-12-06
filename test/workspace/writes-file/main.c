/* Writes out.txt and "data 1.csv" in its working folder: checks that files a program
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
	f = fopen("data 1.csv", "w");
	if (!f) {
		perror("data 1.csv");
		return 1;
	}
	fputs("t,x\n0,1\n", f);
	fclose(f);
	printf("wrote out.txt and data 1.csv\n");
	return 0;
}
