# D1a.2 development container for target T1a: the myRIO-1900
# (NI Linux Real-Time, ARMv7, soft-float calling convention).
# For linux/amd64 and linux/arm64. The gdbserver and sysroot stages make the
# same ARM files for either, so they run on the build machine's own platform.

# gdbserver for the board, from GDB 13.2. Linked statically, so it runs on any
# myRIO whatever its C library. `myrio debug` copies it to the board. The board's
# own gdbserver (8.0.1 on NI Linux Real-Time 7.0) sometimes misses a program's exit.
FROM --platform=$BUILDPLATFORM debian:bookworm-slim AS gdbserver
ARG DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      g++-arm-linux-gnueabi make curl ca-certificates xz-utils bison flex texinfo \
 && rm -rf /var/lib/apt/lists/*
ARG GDB_VERSION=13.2
ARG GDB_SHA256=fd5bebb7be1833abdb6e023c2f498a354498281df9d05523d8915babeb893f0a
RUN curl -fsSL -o /tmp/gdb.tar.xz https://ftp.gnu.org/gnu/gdb/gdb-$GDB_VERSION.tar.xz \
 && echo "$GDB_SHA256  /tmp/gdb.tar.xz" | sha256sum -c - \
 && tar -xJf /tmp/gdb.tar.xz -C /tmp \
 && mkdir /tmp/build && cd /tmp/build \
 && /tmp/gdb-$GDB_VERSION/configure --host=arm-linux-gnueabi --disable-gdb --enable-gdbserver \
      --disable-sim --disable-gprofng --disable-binutils --disable-ld --disable-gas --disable-gold \
      --disable-nls --disable-werror --disable-inprocess-agent \
      LDFLAGS="-static -static-libstdc++ -static-libgcc" \
 && make -j"$(nproc)" all-gdbserver \
 && arm-linux-gnueabi-strip -o /gdbserver gdbserver/gdbserver

# The board's C library and headers, from NI's 2017 feed (glibc 2.23). Programs
# linked against it run on any myRIO with NI Linux Real-Time 2017 or later.
FROM --platform=$BUILDPLATFORM debian:bookworm-slim AS sysroot
ARG DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
 && apt-get install -y --no-install-recommends curl ca-certificates binutils \
 && rm -rf /var/lib/apt/lists/*
COPY make-sysroot.sh /tmp/make-sysroot.sh
RUN bash /tmp/make-sysroot.sh /opt/nilrt-sysroot

FROM debian:bookworm-slim
ARG D1A_VERSION=dev
LABEL org.opencontainers.image.title="D1a" \
      org.opencontainers.image.description="Development system D1a for the myRIO (target T1a), Real-Time Computing book" \
      org.opencontainers.image.source="https://github.com/rtc-book/D1a" \
      org.opencontainers.image.version="$D1A_VERSION"

ARG DEBIAN_FRONTEND=noninteractive
# socat, iproute2 and sudo are for the USB link (myrio0). gcc, libc6-dev and
# gdbserver are for sandbox programs, which run here (make/sandbox.mk).
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      gcc-arm-linux-gnueabi gdb-multiarch make binutils \
      gcc libc6-dev gdbserver \
      openssh-client ca-certificates curl git less \
      socat iproute2 sudo \
 && rm -rf /var/lib/apt/lists/*

COPY --from=sysroot /opt/nilrt-sysroot /opt/nilrt-sysroot
COPY --from=gdbserver /gdbserver /opt/d1a/gdbserver/gdbserver
COPY bin/ /opt/d1a/bin/
COPY make/ /opt/d1a/make/
COPY include/ /opt/d1a/include/
ENV PATH=/opt/d1a/bin:$PATH \
    MYRIO_SYSROOT=/opt/nilrt-sysroot \
    MYRIO_GDBSERVER=/opt/d1a/gdbserver/gdbserver \
    D1A_VERSION=$D1A_VERSION

# Non-root user. The dev container tooling remaps its UID to the host user's on Linux.
RUN useradd -m -s /bin/bash -u 1000 student \
 && echo 'student ALL=(root) NOPASSWD: ALL' > /etc/sudoers.d/student
USER student
