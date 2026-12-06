/* Exits with status 3: checks that myrio run passes on the program's status. */
#include <stdio.h>

int main(void)
{
	printf("failing on purpose\n");
	return 3;
}
