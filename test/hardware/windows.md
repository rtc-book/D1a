# Windows check of the USB link

Checks that the RTC Book D1a Link extension connects a myRIO on Windows through the WinUSB driver, without NI software. Use a Windows PC that doesn't have NI's myRIO software installed.

Write down the results of each numbered step, and the Windows version (**Settings** > **System** > **About**: edition, version, and x64 or Arm64).

## Install

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/), [VS Code](https://code.visualstudio.com/), [Git for Windows](https://git-scm.com/download/win), and the **Dev Containers** extension in VS Code.
2. Download the extension package. On the D1a repository's **Actions** tab, open the latest **Extension** run on branch D1a.2, and download the artifact `d1a-link-win32-x64` (or `d1a-link-win32-arm64` on an Arm PC). Unzip it to get a `.vsix` file.
3. In VS Code's Extensions view, open the **…** menu, choose **Install from VSIX…** and select the file.
4. Clone the workspace in PowerShell:

```
git clone --branch D1a.2 https://github.com/rtc-book/T1D1-workspace.git
```

5. Open the `T1D1-workspace` folder in VS Code and click **Reopen in Container**. Expected: after the image downloads, the status bar shows `D1a: no board`.

## Without the driver

6. Power the myRIO, wait 30 seconds, and connect its USB cable. Expected: the status bar shows `D1a: needs driver`.
7. Run **D1a: Show Link Log** from the Command Palette and copy the log.
8. In a terminal in VS Code (in the container), run `myrio usb`. Expected: `myrio: the board needs setup on this computer. …`

## With WinUSB from Zadig

9. Download [Zadig](https://zadig.akeo.ie/) and run it. Choose **Options** > **List All Devices**. Find the myRIO entry with USB ID `3923 762F` whose current driver is empty. If there are several myRIO entries, write down each one's name and driver, and pick the empty one. Select **WinUSB** as the target driver and click **Install Driver**.
10. In VS Code, run **D1a: Restart USB Link**. Expected: within a few seconds the status bar shows `D1a:` and the board's name.
11. In the container's terminal, run `myrio usb`. Expected: `myrio: USB link is up (board …)`.
12. Open `hello-world/main.c` and press Ctrl-Shift-B. Expected: the terminal shows `Hello World!`, and the board's display shows it too.
13. Open `lab0/main.c` and press F5. Expected: the debugger stops at the start of `main`. Step once, continue, and stop the debugger.
14. Open `sandbox/main.c` and press Ctrl-Shift-B. Expected: `myrio: running sandbox on this computer` and `Hello from the sandbox!`. Press F5. Expected: the debugger stops at the start of `main`; continue to the end.
15. Open `debug-demo/main.c`, press F5, and press Stop as soon as the debug toolbar appears. Press F5 again. Expected: the second session stops at the start of `main` in `debug-demo`.
16. Open `lab0/main.c` and press Ctrl-Shift-B. While lab0 runs, close its terminal with the trash icon. Expected: lab0 stops on the board (it no longer answers the keypad), and the next Ctrl-Shift-B starts it again.
17. Unplug the USB cable, wait 5 seconds, and plug it in. Expected: the status bar shows `D1a: no board`, then the board's name. Run hello-world again.
18. Copy the link's log again (**D1a: Show Link Log**).

Note any Windows security or firewall prompt, the text of any error, and how long the first image download took.

If the status bar shows `D1a: link failed`, copy the link's log and the output of this PowerShell command, which lists the UDP ports Windows reserves (the link uses 3922):

```
netsh int ipv4 show excludedportrange protocol=udp
```
