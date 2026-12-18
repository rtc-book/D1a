# D1a.2 development container for target T1a: the myRIO-1900
# (NI Linux Real-Time, ARMv7, soft-float calling convention).
# For linux/amd64 and linux/arm64. The gdbserver and sysroot stages make the
# same ARM files for either, so they run on the build machine's own platform.
# So do the qemu and twin stages, which cross-compile for the image's platform.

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

# QEMU, for the T1a twin (twin/), which runs a lab's ARM program here, without
# a board. Only its emulator of 32-bit ARM Linux programs, with plugins. Debian's
# QEMU, 7.2, is too old: the twin's plugin answers system calls (QEMU 11).
FROM --platform=$BUILDPLATFORM debian:bookworm-slim AS qemu
ARG DEBIAN_FRONTEND=noninteractive
ARG TARGETARCH
# apt installs linux-libc-dev for both platforms only in the same version. Its
# security updates reach one platform hours before the other, so not from there.
RUN printf 'Package: linux-libc-dev:any\nPin: release l=Debian-Security\nPin-Priority: -1\n' \
      > /etc/apt/preferences.d/linux-libc-dev \
 && dpkg --add-architecture "$TARGETARCH" && apt-get update \
 && case $TARGETARCH in amd64) cross=x86-64-linux-gnu ;; arm64) cross=aarch64-linux-gnu ;; esac \
 && apt-get install -y --no-install-recommends \
      gcc-arm-linux-gnueabi gcc libc6-dev "gcc-$cross" "libc6-dev:$TARGETARCH" "libglib2.0-dev:$TARGETARCH" \
      make ninja-build python3 python3-venv pkg-config curl ca-certificates xz-utils bzip2 flex bison
ARG QEMU_VERSION=11.0.5
ARG QEMU_SHA256=38a1a09f349660cb0e20b8fe5f224d6a53ec4235eb36f2e33a31e21bb6138147
RUN curl -fsSL -o /tmp/qemu.tar.xz https://download.qemu.org/qemu-$QEMU_VERSION.tar.xz \
 && echo "$QEMU_SHA256  /tmp/qemu.tar.xz" | sha256sum -c - \
 && mkdir /src && tar -xJf /tmp/qemu.tar.xz -C /src --strip-components=1
# Two messages of its own are left out, as myrio says how a program ended: that
# a program which crashed "dumped core", which isn't so here, and that the
# debugger ended it.
RUN cd /src && sed -i 's/^    if (core_dumped) {$/    if (0) {/' linux-user/signal.c && grep -q '^    if (0) {$' linux-user/signal.c \
 && sed -i '/error_report("QEMU: Terminated via GDBstub");/d' gdbstub/gdbstub.c && ! grep -q 'Terminated via GDBstub' gdbstub/gdbstub.c
COPY twin/cross.sh /cross.sh
RUN . /cross.sh && cd /src \
 && ./configure --cross-prefix="$CROSS" --target-list=arm-linux-user --enable-plugins \
      --disable-system --disable-tools --disable-docs --disable-guest-agent --disable-werror \
 && ninja -C build qemu-arm \
 && "${CROSS}strip" -o /qemu-arm build/qemu-arm

# The T1a twin: its clock (a QEMU plugin) and panel server, for the image's
# platform, and its stand-ins for NI's libraries, which a lab's ARM program loads.
FROM qemu AS twin
COPY --from=sysroot /opt/nilrt-sysroot /opt/nilrt-sysroot
COPY twin/ /twin/
RUN . /cross.sh && make -C /twin OUT=/opt/d1a/twin CROSS="$CROSS" \
      QEMU_INCLUDE=/src/include/plugins SYSROOT=/opt/nilrt-sysroot \
 && cp /qemu-arm /opt/d1a/twin/qemu-arm && cp /src/COPYING /opt/d1a/twin/COPYING.qemu

FROM debian:bookworm-slim
ARG D1A_VERSION=dev
LABEL org.opencontainers.image.title="D1a" \
      org.opencontainers.image.description="Development system D1a for the myRIO (target T1a), Real-Time Computing book" \
      org.opencontainers.image.source="https://github.com/rtc-book/D1a" \
      org.opencontainers.image.version="$D1A_VERSION"

ARG DEBIAN_FRONTEND=noninteractive
# socat, iproute2 and sudo are for the USB link (myrio0). gcc, libc6-dev and
# gdbserver are for sandbox programs, which run here (make/sandbox.mk). gh is
# for the student's own repository on GitHub. libglib2.0-0 is for the twin's QEMU.
# python3 and python3-venv are for the course's Python environment, below.
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      gcc-arm-linux-gnueabi gdb-multiarch make binutils \
      gcc libc6-dev gdbserver \
      openssh-client ca-certificates curl git gh less \
      socat iproute2 sudo libglib2.0-0 \
      python3 python3-venv \
 && rm -rf /var/lib/apt/lists/*

# Non-root user. The dev container tooling remaps its UID to the host user's on Linux.
# The student's git settings and gh's login are in /home/student/.config, where
# the dev container mounts a volume, so they're kept when it's rebuilt. git
# config --global writes to .config/git/config, as it exists and ~/.gitconfig
# doesn't.
RUN useradd -m -s /bin/bash -u 1000 student \
 && echo 'student ALL=(root) NOPASSWD: ALL' > /etc/sudoers.d/student \
 && install -d -o 1000 -g 1000 /home/student/.config /home/student/.config/gh /home/student/.config/git \
 && touch /home/student/.config/git/config \
 && chown 1000:1000 /home/student/.config/git/config

# The course's Python environment, for the analysis work: numpy, scipy,
# matplotlib, control, a Jupyter kernel with ipympl, and rtcbook. Every package
# is pinned, with hashes, in python/requirements.txt, so a rebuild gets the same
# versions. It's made and owned by student in one RUN, as a later chown would
# copy the whole environment into a new layer. Everyone can write to it, as
# Dev Containers on Linux changes student's UID, and pip and bytecode need to
# write there. It comes before bin/, so a
# change there doesn't rebuild it. The kernel's config makes a figure
# interactive in the Interactive Window; matplotlibrc, which MATPLOTLIBRC
# names, sets the figure size for it.
COPY python/ /tmp/python/
RUN python3 -m venv /opt/d1a/python \
 && /opt/d1a/python/bin/pip install --no-cache-dir --require-hashes -r /tmp/python/requirements.txt \
 && install -D -m 644 /tmp/python/ipython_kernel_config.py /opt/d1a/python/etc/ipython/ipython_kernel_config.py \
 && install -m 644 /tmp/python/matplotlibrc /opt/d1a/python/etc/matplotlibrc \
 && install -m 644 /tmp/python/d1a_timezone.py /tmp/python/d1a_timezone.pth \
      "$(/opt/d1a/python/bin/python -c 'import sysconfig; print(sysconfig.get_paths()["purelib"])')" \
 && find /opt/d1a/python -name __pycache__ -prune -exec rm -rf {} + \
 && chown -R student:student /opt/d1a/python && chmod -R a+rwX /opt/d1a/python && rm -rf /tmp/python

COPY --from=sysroot /opt/nilrt-sysroot /opt/nilrt-sysroot
COPY --from=gdbserver /gdbserver /opt/d1a/gdbserver/gdbserver
COPY --from=twin /opt/d1a/twin /opt/d1a/twin
COPY bin/ /opt/d1a/bin/
COPY make/ /opt/d1a/make/
COPY include/ /opt/d1a/include/
# The program myrio check builds and runs on the board.
COPY check/ /opt/d1a/check/
# The time zone: the computer's. /etc/localtime and /etc/timezone link into
# /opt/d1a/timezone, which any user can write (Dev Containers gives student the
# computer's UID on Linux), so libexec/d1a-timezone and the course's Python
# (d1a_timezone.py) set it with no sudo, from the zone the RTC Book D1a Link
# extension writes to the workspace's .myrio/timezone. It starts at UTC. myrio,
# rtcbook update --start and each interactive shell run d1a-timezone.
COPY libexec/ /opt/d1a/libexec/
RUN mkdir -p /opt/d1a/timezone \
 && ln -s /usr/share/zoneinfo/Etc/UTC /opt/d1a/timezone/localtime \
 && echo Etc/UTC > /opt/d1a/timezone/timezone \
 && chmod 777 /opt/d1a/timezone && chmod 666 /opt/d1a/timezone/timezone \
 && ln -sfn /opt/d1a/timezone/localtime /etc/localtime \
 && ln -sfn /opt/d1a/timezone/timezone /etc/timezone \
 && printf '\n# The computer'"'"'s time zone, from the workspace'"'"'s .myrio/timezone.\n/opt/d1a/libexec/d1a-timezone\n' >> /etc/bash.bashrc
COPY git/ /opt/d1a/git/
ENV PATH=/opt/d1a/python/bin:/opt/d1a/bin:$PATH \
    MATPLOTLIBRC=/opt/d1a/python/etc/matplotlibrc \
    MYRIO_SYSROOT=/opt/nilrt-sysroot \
    MYRIO_GDBSERVER=/opt/d1a/gdbserver/gdbserver \
    D1A_VERSION=$D1A_VERSION

# A workspace's own repository, /workspaces/NAME/.git, leaves out the course's
# files, keeps a GitHub https address as https, and uses the container's gh as
# GitHub's only credential helper (git/). The pattern's * doesn't match a /, so
# this leaves out the course's repository, .rtcbook/course.git, which must see
# the student's files so that an update doesn't replace them, and repositories
# in the student's folders. A new repository's branch is main, as on GitHub,
# and git init gives no hint about it. Git works in a repository whose files
# belong to another user (safe.directory = *): the container has one user, and
# every repository in it is the student's. On Windows the workspace's files
# belong to another user in the container, and Git 2.39 can't match a folder
# prefix such as /workspaces/*. Set here, it also covers VS Code's Source
# Control, whatever environment it runs git with.
RUN printf '[includeIf "gitdir:/workspaces/*/.git"]\n\tpath = /opt/d1a/git/workspace.gitconfig\n[init]\n\tdefaultBranch = main\n[safe]\n\tdirectory = *\n' >> /etc/gitconfig
# The same include in git's environment config, which git reads after
# ~/.gitconfig and after the repository's .git/config. Dev Containers copies
# ~/.gitconfig in from the computer, and a core.excludesFile there (SourceTree
# sets one, as do many .DS_Store how-tos) would override /etc/gitconfig's, so a
# student's first git add -A would take in the course's files. It also
# overrides a core.excludesFile set in the workspace's own repository. The
# credential helper's reset works only from here, as git reads it last.
# /etc/gitconfig keeps the include for a program that sets GIT_CONFIG_COUNT
# itself, which replaces these, and for the https rewrite, which works only
# from a config git reads before ~/.gitconfig.
ENV GIT_CONFIG_COUNT=1 \
    GIT_CONFIG_KEY_0=includeIf.gitdir:/workspaces/*/.git.path \
    GIT_CONFIG_VALUE_0=/opt/d1a/git/workspace.gitconfig
USER student
