/* Writes result.txt and returns -1, which is exit status 255, the status ssh
   uses for a lost connection. */
#include <stdio.h>

int main(void)
{
	FILE *f = fopen("result.txt", "w");
	if (!f) {
		perror("result.txt");
		return 1;
	}
	fputs("42\n", f);
	fclose(f);
	printf("returning -1\n");
	return -1;
}
