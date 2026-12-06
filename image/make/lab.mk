# Build rules shared by every lab. A lab's Makefile is one line:
#
#   include ../myrio.mk
#
# The program is built to build/<lab folder name>, from the lab's own .c files
# plus the C Support for myRIO sources, linked with the T1 library.

ROOT    := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
NAME    ?= $(notdir $(CURDIR))
SYSROOT ?= $(or $(MYRIO_SYSROOT),/opt/nilrt-sysroot)
CROSS   ?= arm-linux-gnueabi-
CC      := $(CROSS)gcc

# myRIO: Cortex-A9, VFPv3, soft-float calling convention (NI Linux Real-Time ARM).
TARGET   := -march=armv7-a -mtune=cortex-a9 -mfpu=vfpv3 -mfloat-abi=softfp --sysroot=$(SYSROOT)
CPPFLAGS += -DMyRio_1900 -I$(ROOT)/C_Support -I$(ROOT)/T1
CFLAGS   += $(TARGET) -g -O0 -Wall -fmessage-length=0 -fno-pie
LDFLAGS  += $(TARGET) -no-pie -Wl,--as-needed -L$(ROOT)/C_Support -L$(ROOT)/T1/lib
LDLIBS   += -lT1 -lvisa -lpthread -ldl -lm

SRC     := $(wildcard *.c)
SUPPORT := $(notdir $(wildcard $(ROOT)/C_Support/*.c))
OBJ     := $(SRC:%.c=build/%.o) $(SUPPORT:%.c=build/C_Support/%.o)

build/$(NAME): $(OBJ)
	$(CC) $(LDFLAGS) -o $@ $^ $(LDLIBS)

# Absolute paths in compiler messages, so VS Code can link to them.
build/%.o: %.c
	@mkdir -p $(@D)
	$(CC) $(CPPFLAGS) $(CFLAGS) -MMD -MP -c -o $@ $(abspath $<)

# NI's support code: build quietly, its warnings aren't the student's.
build/C_Support/%.o: $(ROOT)/C_Support/%.c
	@mkdir -p $(@D)
	$(CC) $(CPPFLAGS) $(CFLAGS) -w -MMD -MP -c -o $@ $<

.PHONY: clean
clean:
	rm -rf build

-include $(OBJ:.o=.d)
