# Setting up D1a.2

The setup guide for D1a.2 is A.3 of the book, at [rtcbook.org/d1a-setup](https://rtcbook.org/d1a-setup). Its source is `chapters/target-system-hardware-setup/d1a-setup.md` in `rtc-book/real-time-computing-parody`.

## For maintainers

- `test/guide-check.py` checks that the messages A.3 quotes are the ones the tools print, and that A.3's command for removing the myRIO's driver on Windows is `extension/test/windows/remove-driver.ps1`, which the extension's Windows test runs. The book's build runs the check on every push, with this repository's `main` branch. To run it here, give it the path to A.3 in a clone of the book:

  ```
  python3 test/guide-check.py BOOK/chapters/target-system-hardware-setup/d1a-setup.md
  ```

- Releasing: [release.md](release.md).
- Test plans for a computer and a myRIO: [Windows](../test/hardware/windows.md) and [macOS](../test/hardware/macos.md).
