/*
 * A program for the test of the mark in the twin's data files
 * (test/integration/81-twin-mat.sh): it writes a .mat file as the labs do,
 * waits for a key, and writes another.
 */
#include <stdio.h>

#include "MyRio.h"
#include "T1.h"
#include "matlabfiles.h"

static void save(char *name)
{
	int err;
	double x[] = {1, 2, 3};
	MATFILE *mf = openmatfile(name, &err);

	if (!mf) {
		printf("can't open %s: %d\n", name, err);
		return;
	}
	matfile_addstring(mf, "myName", "A Student");
	matfile_addmatrix(mf, "x", x, 3, 1, 0);
	matfile_close(mf);
}

int main(int argc, char **argv)
{
	NiFpga_Status status = MyRio_Open();
	if (MyRio_IsNotSuccess(status))
		return status;
	save("run 1.mat");
	printf("waiting for a key\n");
	fflush(stdout);
	getkey();
	save("second.mat");
	return MyRio_Close();
}
