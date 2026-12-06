/* NI's C Support for myRIO (MyRio.c) includes "myRIO.h", but the file is
   MyRio.h. On a case-sensitive file system, as on Linux, that include fails,
   so the build rules put this folder on the include path after C_Support. */
#include "MyRio.h"
