# D1a: development system for target T1a

D1a is the development system for the T1a target system (the myRIO-1900 with the T1 board) in *Real-Time Computing*. See [rtcbook.org/versioning](https://rtcbook.org/versioning) for the versioning scheme.

D1a.2 is a container with the compiler and debugger, used from VS Code on macOS, Windows or Linux, and the RTC Book D1a Link extension, which connects the board over USB. Setup instructions: A.3 of the book, at [rtcbook.org/d1a-setup](https://rtcbook.org/d1a-setup).

The container uses the computer's time zone, which the extension writes to the workspace's `.myrio/timezone`; `image/libexec/d1a-timezone` and the course's Python (`image/python/d1a_timezone.py`) set the container's zone from it.

D1a.1, the Windows virtual machine, is release `D1a.1.6`.

| Path | Contents |
|---|---|
| `image/` | The container image `ghcr.io/rtc-book/d1a`: compiler, debugger, the board's C library, gdbserver, `myrio`, `rtcbook`, the build rules, and Python for analysis (`/opt/d1a/python`: control, NumPy, SciPy, Matplotlib, `rtcbook`) |
| `image/twin/` | The T1a twin, a simulated target system that runs the labs without the board |
| `extension/` | The RTC Book D1a Link extension for VS Code |
| `test/` | Image tests, a stand-in board, and integration tests |
| `docs/` | Design, plans, setup guide, and [how to run labs automatically on the twin](docs/twin.md) |

## License

MIT. See [LICENSE](LICENSE).

The image also contains QEMU, under the GNU General Public License, version 2: its license is in the image at `/opt/d1a/twin/COPYING.qemu`. [`image/Dockerfile`](image/Dockerfile) has the address of its source and the changes made to it.
