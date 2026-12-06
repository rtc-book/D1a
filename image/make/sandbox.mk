# Build rules for a sandbox: a program that runs on this computer (in the
# container), not on the board, for trying out C. Its Makefile is one line:
#
#   include /opt/d1a/make/sandbox.mk
#
# The program is built to build/<folder name> from the folder's own .c files.
# The myRIO's libraries (MyRio.h, T1.h) are for the board, so they aren't here.

NAME    := $(notdir $(CURDIR))
CC      := gcc
CFLAGS  += -g -O0 -Wall -fmessage-length=0 -pthread
LDFLAGS += -pthread
LDLIBS  += -lm

SRC := $(wildcard *.c)
OBJ := $(SRC:%.c=build/%.o)

build/$(NAME): $(OBJ)
	$(CC) $(LDFLAGS) -o $@ $^ $(LDLIBS)

# Absolute paths in compiler messages, so VS Code can link to them.
build/%.o: %.c
	@mkdir -p $(@D)
	$(CC) $(CPPFLAGS) $(CFLAGS) -MMD -MP -c -o $@ $(abspath $<)

.PHONY: clean d1a-target
clean:
	rm -rf build

# Where the program runs, for myrio: here.
d1a-target:
	@echo computer

-include $(OBJ:.o=.d)
