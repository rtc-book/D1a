/* Ignores SIGTERM and runs for a minute: checks that myrio stop still ends it. */
#include <signal.h>
#include <stdio.h>
#include <unistd.h>

int main(void)
{
	signal(SIGTERM, SIG_IGN);
	printf("ignoring SIGTERM\n");
	fflush(stdout);
	sleep(60);
	printf("woke up\n");
	return 0;
}
