/*
 * Debugger exercise: set a breakpoint in average(), step into it,
 * watch sum and i change, and check samples[] in the Variables panel.
 * Runs on any Linux ARM target; doesn't open the FPGA.
 */
#include <stdio.h>

static double average(const double *x, int n)
{
	double sum = 0;
	for (int i = 0; i < n; i++)
		sum += x[i];
	return sum / n;
}

int main(int argc, char **argv)
{
	double samples[5] = {1.0, 2.5, 4.0, 5.5, 7.0};
	int passes = 0;

	for (int k = 0; k < 3; k++) {
		passes++;
		printf("pass %d: average = %g\n", k, average(samples, 5));
		samples[k] *= 2;
	}
	printf("done after %d passes\n", passes);
	return 0;
}
