# D1a: development system for target T1a

D1a is the development system for the T1a target system (the myRIO-1900 with the T1 board) in *Real-Time Computing*. See [rtcbook.org/versioning](https://rtcbook.org/versioning) for the versioning scheme.

D1a.2 is a container with the compiler and debugger, used from VS Code on macOS, Windows or Linux, and the RTC Book D1a Link extension, which connects the board over USB. Setup instructions: A.3 of the book, at [rtcbook.org/d1a-setup](https://rtcbook.org/d1a-setup).

D1a.1, the Windows virtual machine, is release `D1a.1.6`.

| Path | Contents |
|---|---|
| `image/` | The container image `ghcr.io/rtc-book/d1a`: compiler, debugger, the board's C library, gdbserver, `myrio`, `rtcbook` and the build rules |
| `extension/` | The RTC Book D1a Link extension for VS Code |
| `test/` | Image tests, a stand-in board, and integration tests |
| `docs/` | Design, plans and setup guide |

## License

MIT. See [LICENSE](LICENSE).
