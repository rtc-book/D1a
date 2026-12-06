# A stand-in myRIO for testing without hardware:
# - SSH as admin with a blank password;
# - NI's 2017 C library, with ARM programs run by QEMU;
# - a gdbserver replacement that uses QEMU's gdb stub;
# - python3 and iproute2 for the stand-in's end of the USB link (link.py).
# Needs a host that can run ARM programs under QEMU (Docker Desktop can;
# on Linux, install qemu-user-static or use docker/setup-qemu-action).
#
# Build from the repository root:
#   docker build -t fake-myrio:test -f test/fake-myrio/Dockerfile .

FROM debian:bookworm-slim AS sysroot
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates binutils \
 && rm -rf /var/lib/apt/lists/*
COPY image/make-sysroot.sh /tmp/
RUN bash /tmp/make-sysroot.sh /opt/nilrt \
 && mkdir /runtime && cp -a /opt/nilrt/lib/. /runtime/ && cp -a /opt/nilrt/usr/lib/*.so.* /runtime/
COPY test/workspace/C_Support/libvisa.so /runtime/

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      openssh-server qemu-user psmisc python3-minimal iproute2 \
 && rm -rf /var/lib/apt/lists/*
# ARM loader and libraries where an ARM program looks for them: /lib/ld-linux.so.3 etc.
# (/lib is /usr/lib here, and the host's own libraries live in /usr/lib/<arch>-linux-gnu.)
COPY --from=sysroot /runtime/ /usr/lib/
RUN useradd -m -s /bin/bash admin && passwd -d admin && mkdir -p /run/sshd \
 && printf 'PermitEmptyPasswords yes\n' > /etc/ssh/sshd_config.d/myrio.conf
COPY test/fake-myrio/gdbserver /usr/local/bin/gdbserver
# Tells myrio to use this gdbserver, not the one it would copy over.
RUN touch /etc/myrio-stand-in
EXPOSE 22 2345
CMD ["/usr/sbin/sshd", "-D", "-e"]
