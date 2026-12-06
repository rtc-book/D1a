"""The far end of the USB link, standing in for the RTC Book D1a Link extension.

Listens on UDP 3922. Answers "d1a-link hello 1" with the state in
/tmp/link-state, which tests set over SSH. The default, "off", sends no answer,
as when the extension isn't running; "raw:<reply>" sends <reply> as it is. In a "ready:<hostname>" state it passes
Ethernet frames between the UDP peer and a TAP interface, usb0, at
172.22.11.2/24, so the stand-in's sshd answers at the board's USB address.
"""
import fcntl
import os
import select
import socket
import struct
import subprocess

STATE_FILE = "/tmp/link-state"
TUNSETIFF = 0x400454CA
IFF_TAP = 0x0002
IFF_NO_PI = 0x1000


def state():
    try:
        with open(STATE_FILE) as f:
            return f.read().strip() or "off"
    except OSError:
        return "off"


def main():
    tap = os.open("/dev/net/tun", os.O_RDWR)
    fcntl.ioctl(tap, TUNSETIFF, struct.pack("16sH", b"usb0", IFF_TAP | IFF_NO_PI))
    subprocess.run(["ip", "addr", "add", "172.22.11.2/24", "dev", "usb0"], check=True)
    subprocess.run(["ip", "link", "set", "usb0", "up"], check=True)
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.bind(("0.0.0.0", 3922))
    print("link.py: listening on UDP 3922", flush=True)
    peer = None
    while True:
        ready, _, _ = select.select([sock, tap], [], [])
        if sock in ready:
            data, addr = sock.recvfrom(65535)
            if data.startswith(b"d1a-link "):
                s = state()
                if data.startswith(b"d1a-link hello ") and s.startswith("raw:"):
                    sock.sendto((s[4:] + "\n").encode(), addr)
                elif data.startswith(b"d1a-link hello ") and s != "off":
                    sock.sendto(f"d1a-link ok 1 board={s}\n".encode(), addr)
            elif state().startswith("ready:"):
                peer = addr
                os.write(tap, data)
        if tap in ready:
            frame = os.read(tap, 65535)
            if peer and state().startswith("ready:"):
                sock.sendto(frame, peer)


if __name__ == "__main__":
    main()
