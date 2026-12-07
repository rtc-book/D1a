# Windows check of the USB link

Checks that the RTC Book D1a Link extension connects a myRIO on Windows through the WinUSB driver, without NI software. Use a Windows PC that doesn't have NI's myRIO software installed.

Write down the results of each numbered step, and the Windows version (**Settings** > **System** > **About**: edition, version, and x64 or Arm64).

## Install

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/), [VS Code](https://code.visualstudio.com/), [Git for Windows](https://git-scm.com/download/win), and the **Dev Containers** extension in VS Code.
2. In VS Code's Extensions view, search for **RTC Book D1a Link** (by rtc-book) and install it. Expected: version 2.0.0 or later. Note whether VS Code had already installed it.
3. Clone the workspace in PowerShell:

```
git clone --branch D1a.2 https://github.com/rtc-book/T1D1-workspace.git
```

4. Open the `T1D1-workspace` folder in VS Code and click **Reopen in Container**. Expected: after the image downloads, the status bar shows `D1a: no board`.

## Without the driver

5. Power the myRIO, wait 30 seconds, and connect its USB cable. Expected: the status bar shows `D1a: needs driver`.
6. Run **D1a: Show Link Log** from the Command Palette and copy the log.
7. In a terminal in VS Code (in the container), run `myrio usb`. Expected: `myrio: the board needs setup on this computer. …`

## With WinUSB from Zadig

8. Download [Zadig](https://zadig.akeo.ie/) and run it. Choose **Options** > **List All Devices**. Find the myRIO entry with USB ID `3923 762F` whose current driver is empty. If there are several myRIO entries, write down each one's name and driver, and pick the empty one. Select **WinUSB** as the target driver and click **Install Driver**.
9. In VS Code, run **D1a: Restart USB Link**. Expected: within a few seconds the status bar shows `D1a:` and the board's name.
10. In the container's terminal, run `myrio usb`. Expected: `myrio: USB link is up (board …)`.
11. Open `hello-world/main.c` and press Ctrl-Shift-B. Expected: the terminal shows `myrio: running hello-world` and then `Here`, the line the program prints.
12. Open `lab0/main.c` and press F5. Expected: the debugger stops at the start of `main`. Step once, continue, and stop the debugger.
13. Open `sandbox/main.c` and press Ctrl-Shift-B. Expected: `myrio: running sandbox on this computer` and `Hello from the sandbox!`. Press F5. Expected: the debugger stops at the start of `main`; continue to the end.
14. Open `debug-demo/main.c`, press F5, and press Stop as soon as the debug toolbar appears. Press F5 again. Expected: the second session stops at the start of `main` in `debug-demo`.
15. Open `lab0/main.c` and press Ctrl-Shift-B. While lab0 runs, close its terminal with the trash icon. Expected: lab0 stops on the board (it no longer answers the keypad), and the next Ctrl-Shift-B starts it again.
16. Unplug the USB cable, wait 5 seconds, and plug it in. Expected: the status bar shows `D1a: no board`, then the board's name. Run hello-world again.
17. Copy the link's log again (**D1a: Show Link Log**).

Note any Windows security or firewall prompt, the text of any error, and how long the first image download took.

If the status bar shows `D1a: link failed`, copy the link's log and the output of this PowerShell command, which lists the UDP ports Windows reserves (the link uses 3922):

```
netsh int ipv4 show excludedportrange protocol=udp
```
