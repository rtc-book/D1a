# Builds the T1a twin's programs into OUT. The Dockerfile's twin stage runs it.
OUT ?= out
CROSS ?=
QEMU_INCLUDE ?= /usr/local/include
SYSROOT ?= /opt/nilrt-sysroot
PKG_CONFIG ?= pkg-config

# -ffp-contract=off: the same results on x64 and Arm.
CFLAGS := -O2 -Wall -Wextra -Werror -ffp-contract=off
ARM := arm-linux-gnueabi-gcc -march=armv7-a -mtune=cortex-a9 -mfpu=vfpv3 -mfloat-abi=softfp --sysroot=$(SYSROOT)

all: $(OUT)/clock.so $(OUT)/twin-server $(OUT)/arm/libNiFpga.so $(OUT)/arm/libvisa.so $(OUT)/panel

$(OUT)/clock.so: clock.c t1a.c t1a.h calls.h | $(OUT)/arm
	$(CROSS)gcc $(CFLAGS) -fPIC -shared -I$(QEMU_INCLUDE) -o $@ clock.c t1a.c \
	  $$($(PKG_CONFIG) --cflags --libs glib-2.0) -lm -lpthread
$(OUT)/twin-server: server.c t1a.c t1a.h | $(OUT)/arm
	$(CROSS)gcc $(CFLAGS) -o $@ server.c t1a.c -lm -lpthread
$(OUT)/arm/lib%.so: stand-ins/lib%.c stand-ins/call.h calls.h | $(OUT)/arm
	$(ARM) -O2 -Wall -Wextra -Werror -fPIC -shared -Wl,-soname,lib$*.so -o $@ $<
$(OUT)/panel: $(wildcard panel/*) | $(OUT)/arm
	mkdir -p $@ && cp panel/* $@/ && touch $@
$(OUT)/arm:
	mkdir -p $@
.PHONY: all
