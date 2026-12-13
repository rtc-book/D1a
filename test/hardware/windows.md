# Windows check of the USB link

Checks that the RTC Book D1a Link extension connects a myRIO on Windows: first with no driver, then with WinUSB installed from the status bar, or with NI's driver. Installing a driver needs an administrator account. On a lab computer, ask the computer's administrator.

Write down the results of each numbered step, and the Windows version (**Settings** > **System** > **About**: edition, version, and x64 or Arm64).

## Install

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/), [VS Code](https://code.visualstudio.com/), [Git for Windows](https://git-scm.com/download/win), and the **Dev Containers** extension in VS Code.
2. In VS Code's Extensions view, search for **RTC Book D1a Link** (by rtc-book) and install it. Expected: version 2.0.2 or later. Note whether VS Code had already installed it.
3. Clone the workspace in PowerShell, into a folder on the computer's own disk. Docker can't open a workspace on a network drive.

```
mkdir -Force ~\rtc | Out-Null; cd ~\rtc; git clone https://github.com/rtc-book/T1D1-workspace.git
```

4. Open the `rtc\T1D1-workspace` folder in your home folder in VS Code and click **Reopen in Container**. Expected: after the image downloads, a terminal shows `rtcbook: copied course-originals/lab0 to lab0, your own copy to work in` for each program in `course-originals`, and the status bar shows `D1a: no board`. If VS Code offers to install Docker in WSL, decline, start Docker Desktop, and try again.

## Without a driver

Use a computer where Device Manager lists the myRIO under **Other devices** once it's connected.

5. Power the myRIO, wait 30 seconds, and connect its USB cable. Expected: within 10 seconds the status bar shows `D1a: needs driver`.
6. Run **D1a: Show Link Log** from the Command Palette and copy the log. Expected: `found the board but can't open it: Windows has no driver for the myRIO`.
7. In a terminal in VS Code (in the container), run `myrio usb`. Expected: `myrio: the board needs setup on this computer. …`

## With WinUSB from the status bar

8. Click `D1a: needs driver`. Expected: Windows asks whether to allow Windows PowerShell to make changes. Click **Yes**, or enter an administrator's name and password. Within a few seconds VS Code says "The myRIO's driver is installed", and the status bar shows `D1a:` and the board's name.
9. Copy the link's log (**D1a: Show Link Log**). Expected: `driver install: the myRIO now uses WinUSB`.
10. In the container's terminal, run `myrio usb`. Expected: `myrio: USB link is up (board …)`.

To test the install again, remove the driver with the PowerShell command in the setup guide's "Removing the setup", then unplug the board and plug it in. On a computer where a driver was installed by another tool, uninstall the device in Device Manager with **Attempt to remove the driver for this device** checked. If the driver comes back, list the other tool's packages (provider `libwdi`) with `pnputil /enum-drivers | Select-String -Context 2,3 libwdi` and remove the myRIO's with `pnputil /delete-driver oemNN.inf /uninstall /force`.

## Or with NI's driver

On a computer with NI's software for the myRIO, do these instead of steps 8–10.

- 8n. Connect the myRIO. Expected: the status bar shows `D1a: NI driver`.
- 9n. In the container's terminal, run `myrio usb`. Expected: `myrio: NI's driver is connected to the board, so its network adapter is used.`

## Programs

11. Open `hello-world/main.c` and press Ctrl-Shift-B. Expected: the terminal shows `myrio: running hello-world` and then `Here`, the line the program prints. On a board that didn't have the workspace's FPGA bitfile, `myrio: copying the FPGA bitfile NiFpga_MyRio1900Fpga60.lvbitx to the board` comes first; the next run doesn't show it.
12. Open `lab0/main.c` and press F5. Expected: the debugger stops at the start of `main`. Step once and continue. Expected: the T1 board's display shows `Hello World!`. Stop the debugger.
13. Open `sandbox/main.c` and press Ctrl-Shift-B. Expected: `myrio: running sandbox on this computer` and `Hello from the sandbox!`. Press F5. Expected: the debugger stops at the start of `main`; continue to the end.
14. Open `debug-demo/main.c`, press F5, and press Stop as soon as the debug toolbar appears. Press F5 again. Expected: the second session stops at the start of `main` in `debug-demo`.
15. Open `lab0/main.c` and press Ctrl-Shift-B. While lab0 runs, close its terminal with the trash icon. Expected: lab0 stops on the board (it no longer answers the keypad), and the next Ctrl-Shift-B starts it again.
16. Unplug the USB cable, wait 5 seconds, and plug it in. Expected: the status bar shows `D1a: no board`, then the board's name (or `D1a: NI driver`). Run hello-world again.
17. Copy the link's log again (**D1a: Show Link Log**).

## Updates

18. Run **Terminal** > **Run Task** > **RTC Book: update the workspace**. Expected: `rtcbook: the workspace is up to date`.
19. Edit `hello-world/main.c` (your copy), then run **RTC Book: update the workspace** again. Expected: `rtcbook: the workspace is up to date`, and your edit is still there.
20. Close VS Code, then open the workspace again. Expected: the container's start shows `rtcbook: the workspace is up to date`.

Note any Windows security or firewall prompt, the text of any error, and how long the first image download took.

If the status bar shows `D1a: link failed`, copy the link's log and the output of this PowerShell command, which lists the UDP ports Windows reserves (the link uses 3922):

```
netsh int ipv4 show excludedportrange protocol=udp
```

## Runs

2026-12-07, two lab computers, extension 2.0.0.

The first computer, with Windows 11 (x64), had no driver for the myRIO:

- Steps 1–4 passed once the workspace was cloned to `C:\`. On a network drive (`H:`) it gave "A mount config is invalid". Step 3 now clones to `C:\rtc`.
- At step 4, VS Code first offered to install Docker in WSL, and accepting gave "unsupported WSL distribution".
- Step 5 showed `D1a: no board`. Fixed in 2.0.1.
- Step 8 couldn't be done, because Zadig needs an administrator account.

The second computer, with Windows 10 (x64), had NI's software for the myRIO:

- Steps 8n, 9n, 11, 12, 14 and 15 passed. Steps 13 and 16 were skipped, and step 17 wasn't done.
- Step 11 first failed because the board had a file named `/home/admin/me477`, the folder `myrio` used then. Step 12 then failed with "Program path '…/build/current' is missing or invalid". `myrio` now uses `/home/admin/labs` and moves a file with that name out of the way. After the file was renamed, steps 11 and 12 passed.
- Zadig was opened to replace NI's driver with WinUSB. Step 11's output has no `myrio: USB link is up` line, so the container used NI's network adapter, and the replacement hadn't taken effect. Steps 12, 14 and 15 most likely used NI's driver too. WinUSB is untested.
- The T1 board's display showed scattered characters until it was swapped for another display.

2026-12-11, a lab computer with Windows 11 (build 26300) and WSL 3.0.5, extension 2.0.1:

- Docker Desktop didn't open from the Start menu at first. VS Code started it, but Dev Containers gave "failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine", because the engine hadn't finished starting. Docker Desktop then said "running wslexec: An error occurred" until the computer was restarted. Closing VS Code also closed the Docker Desktop that VS Code had started, and Docker Desktop then didn't open from the Start menu again. Once Docker Desktop was running before VS Code opened, the workspace opened in its container.
- Every step passed, with WinUSB installed by Zadig (steps 8z–10z).
- Zadig's driver was then removed, which needed **Attempt to remove the driver for this device** in Device Manager. With extension 2.0.2, clicking `D1a: needs driver` installed WinUSB, and the board connected (step 8).
