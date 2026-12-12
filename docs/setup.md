# Setting up D1a.2

D1a.2 is the development system for the myRIO-1900 with the T1 board (target T1a). You edit, build and debug programs in VS Code. The compiler, debugger and the myRIO's C libraries are in a Docker container, and the RTC Book D1a Link extension connects the myRIO to the container over USB. NI software isn't needed.

> [!IMPORTANT]
> These steps are tested on macOS on Apple Silicon, and on Windows with NI's driver for the myRIO or with WinUSB. They are not yet tested on macOS on Intel or on Linux. Steps that differ by operating system are labeled.

1. [What you need](#1-what-you-need)
2. [Install the software](#2-install-the-software)
3. [Get the workspace](#3-get-the-workspace)
4. [Open the workspace in its container](#4-open-the-workspace-in-its-container)
5. [Connect the myRIO](#5-connect-the-myrio)
6. [Build, run and debug](#6-build-run-and-debug)
7. [Wi-Fi](#7-wi-fi)
8. [Troubleshooting](#8-troubleshooting)
9. [Removing the setup](#9-removing-the-setup)

## 1. What you need

- A computer with one of these:
  - macOS, one of the three latest versions, on Apple Silicon or Intel
  - Windows 10 (22H2) or Windows 11, 64-bit
  - Linux on x64 or Arm64
- About 4 GB of free disk space for Docker and the D1a image
- The myRIO-1900 with its power supply and USB cable, and the T1 board
- An internet connection the first time you open the workspace
- Windows: a driver for the myRIO, installed once per computer. Installing it needs an administrator account ([Windows: the board's driver](#windows-the-boards-driver)).

## 2. Install the software

### Docker

**macOS and Windows:** install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and start it. On Windows, Docker Desktop uses WSL 2. If the installer asks to set it up or to restart, do so.

**Linux:** install [Docker Engine](https://docs.docker.com/engine/install/), then add yourself to the `docker` group and log out and back in:

```
sudo usermod -aG docker $USER
```

On macOS and Windows, Docker Desktop must be running whenever you use the workspace. You can set it to start when you log in, in its settings.

### VS Code and its extensions

1. Install [VS Code](https://code.visualstudio.com/).
2. In VS Code, open the Extensions view (**View** > **Extensions**). Search for and install these two:
   - **Dev Containers**, by Microsoft
   - **RTC Book D1a Link**, by rtc-book

The C/C++ extension is installed in the container when the workspace first opens there.

## 3. Get the workspace

The workspace is the folder with the labs, the T1 library and NI's C support files. Clone it with git:

```
git clone --branch D1a.2 https://github.com/rtc-book/T1D1-workspace.git
```

Or download [T1D1-workspace-D1a.2.zip](https://github.com/rtc-book/T1D1-workspace/archive/refs/heads/D1a.2.zip) and unzip it.

If you downloaded the zip, use the folder that contains `lab0` and `C_Support`. On Windows, **Extract All** can put it inside a second folder with the same name. Rename that folder from `T1D1-workspace-D1a.2` to `T1D1-workspace`, the name the book uses.

Keep the workspace out of folders that OneDrive, iCloud Drive or Dropbox sync. The container writes build files in it, and syncing those can fail or slow the build.

On Windows, keep the workspace on the computer's own disk, for example in `C:\rtc`. Docker can't open a workspace on a network drive, such as `H:`. On a shared lab computer, files on its own disk may not be kept, so push your work to a remote Git repository when you finish.

## 4. Open the workspace in its container

1. Start Docker Desktop (macOS and Windows).
2. In VS Code, choose **File** > **Open Folder** and open the `T1D1-workspace` folder.
3. VS Code shows "Folder contains a Dev Container configuration file." Click **Reopen in Container**. If you missed it, open the Command Palette (Cmd-Shift-P on macOS, Ctrl-Shift-P on Windows and Linux) and run **Dev Containers: Reopen in Container**.

The first time, Docker downloads the D1a image (about 220 MB), which takes a few minutes. After that the workspace opens in its container in a few seconds. The lower-left corner of the window shows **Dev Container: D1a myRIO** while it's open.

When you open the workspace later, VS Code opens it in the container again. **File** > **Open Recent** lists it as "T1D1-workspace [Dev Container]".

## 5. Connect the myRIO

1. Connect the myRIO's power supply. It takes about 30 seconds to start.
2. Connect the myRIO's USB cable to the computer.
3. Look at the status bar at the bottom of the VS Code window. When the link is up, it shows `D1a: …` with the board's name.

| Status bar | Meaning | What to do |
|---|---|---|
| `D1a: …` with the board's name | The board is connected | Nothing |
| `D1a: no board` | No myRIO on USB | Check that the myRIO is powered on and its USB cable is plugged in. If it just started, wait 30 seconds. |
| `D1a: needs driver` | Windows: the board needs a driver | See [Windows: the board's driver](#windows-the-boards-driver) |
| `D1a: needs permission` | Linux: VS Code isn't allowed to use the board | See [Linux: permission for the board](#linux-permission-for-the-board) |
| `D1a: NI driver` | Windows: NI's driver is connected to the board | Nothing. The container uses NI's network adapter. |
| `D1a: board in use` | Another program has the board open | Close that program, then run **D1a: Restart USB Link** from the Command Palette |
| `D1a: link is in another window` | Another VS Code window runs the link | Use that window, or close it and run **D1a: Restart USB Link** |

Clicking the status bar item shows the link's log. For `D1a: needs driver` and `D1a: needs permission` it starts the setup.

### Windows: the board's driver

Windows needs a driver for the myRIO's USB connection. Until it has one, the status bar shows `D1a: needs driver`. The driver is installed once per computer, and installing it needs an administrator account. On a lab or work computer, ask the computer's administrator to install it.

Either of these drivers works:

- WinUSB, which is part of Windows. With it, the status bar shows the board's name.
- NI's driver, which comes with NI's software for the myRIO. With it, the status bar shows `D1a: NI driver`, and the container uses NI's network adapter.

To install WinUSB:

1. Connect the myRIO and wait for the status bar to show `D1a: needs driver`.
2. Click `D1a: needs driver`.
3. Windows asks whether to allow Windows PowerShell to make changes. Click **Yes**, or enter an administrator's name and password.
4. Within a few seconds, VS Code says "The myRIO's driver is installed", and the status bar shows the board's name.

This makes a driver package for the myRIO that uses Windows' own WinUSB driver, signs it with a certificate made for it on the computer, and installs it. The certificate can't sign anything else, because its private key is deleted. A board that has NI's driver keeps it.

You can also install WinUSB with [Zadig](https://zadig.akeo.ie/): choose **Options** > **List All Devices**, choose the myRIO (USB ID `3923 762F`), choose **WinUSB**, and click **Install Driver**. Then run **D1a: Restart USB Link** from the Command Palette.

### Linux: permission for the board

> [!WARNING]
> Not yet tested.

The first time you connect the board, the status bar shows `D1a: needs permission`:

1. Click `D1a: needs permission`.
2. Type your password when Linux asks for it.
3. If the status bar doesn't show the board's name within a few seconds, unplug the USB cable and plug it in again.

If that doesn't work, run this command in a terminal on the computer (outside VS Code's container), then unplug the USB cable and plug it in again:

```
echo 'SUBSYSTEM=="usb", ATTR{idVendor}=="3923", TAG+="uaccess"' | sudo tee /etc/udev/rules.d/70-rtc-book-d1a.rules && sudo udevadm control --reload-rules && sudo udevadm trigger
```

This is needed once per computer.

## 6. Build, run and debug

Open a file in a lab folder, such as `lab0/main.c`. The build, run and debug commands use the lab of the file that's open.

| To | Do this |
|---|---|
| Build the lab, copy it to the board and run it | **Terminal** > **Run Build Task**, or Cmd-Shift-B (macOS), Ctrl-Shift-B (Windows, Linux) |
| Debug the lab | **Run** > **Start Debugging**, or F5. The program stops at the start of `main`. |
| Stop a running program | Ctrl-C in the terminal. When debugging, the Stop button in the debug toolbar. |
| Build without running | **Terminal** > **Run Task** > **myRIO: build** |

The program's output appears in VS Code's terminal panel, and what you type there goes to the program. Compiler errors and warnings appear in the Problems panel (**View** > **Problems**); click one to go to its line.

If the USB link isn't up when you run or debug, the terminal shows a message that says what to do. See [Messages from myrio](#messages-from-myrio).

### Files the program writes

Each lab runs in its own folder on the board, `/home/admin/labs/<lab>`. When the program ends, files it wrote in that folder are copied into the lab folder in the workspace, and the terminal shows `myrio: copied … from the board` for each.

To copy a file from the board by hand, run **Terminal** > **Run Task** > **myRIO: copy a file from the board** and type the file's name. It goes into the lab folder of the open file.

### A new program

Copy a lab folder, such as `lab0`, and give the copy a new name. The folder's name is the program's name. Use letters, digits, `-` and `_` in it. The build uses every `.c` file in the folder, along with the T1 library and NI's C support files.

### Programs without the board

The `sandbox` folder holds a program that runs on the computer instead of the myRIO, for trying out C without the board. Open `sandbox/main.c`, then build and run it or debug it the same way as a lab. Its output appears in the terminal panel, and files it writes go straight into the `sandbox` folder. It can't use the myRIO's libraries (`MyRio.h`, `T1.h`).

To make another program like it, copy the `sandbox` folder and give the copy a new name.

### A shell on the board

Run **Terminal** > **Run Task** > **myRIO: open a shell on the board**.

## 7. Wi-Fi

If the myRIO is set up on a Wi-Fi network, the container can reach it at its Wi-Fi address, and the USB cable isn't needed. In the workspace, open `.vscode/settings.json` and set `myrio.address` to the board's address, for example:

```json
"myrio.address": "192.168.1.50",
```

Set it back to `172.22.11.2` to use USB again.

## 8. Troubleshooting

### VS Code and Docker

| Problem | What to do |
|---|---|
| No **Reopen in Container** prompt or command | Install the Dev Containers extension ([step 2](#vs-code-and-its-extensions)). |
| The container doesn't start, and the log says Docker isn't running | Start Docker Desktop, then run **Dev Containers: Reopen in Container**. |
| Windows: "failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine" | Docker Desktop hasn't finished starting. Wait until it shows **Engine running**, then run **Dev Containers: Reopen in Container**. Start Docker Desktop before VS Code from then on. |
| Windows: Docker Desktop says "running wslexec: An error occurred" | Restart the computer. WSL needs a restart after it's installed. |
| Windows: Docker Desktop doesn't open from the Start menu | Part of Docker Desktop is still running. Right-click the whale in the notification area and choose **Quit Docker Desktop**, or restart the computer. Then start Docker Desktop again. |
| Linux: "permission denied while trying to connect to the Docker daemon socket" | Run `sudo usermod -aG docker $USER`, then log out and back in. |
| No `D1a` item in the status bar | Install the RTC Book D1a Link extension in VS Code on the computer ([step 2](#vs-code-and-its-extensions)). The item appears only in the workspace's container window. |
| `D1a: USB support failed` or `D1a: link failed` | Run **D1a: Show Link Log** and send the log to your instructor. |
| `bash: myrio: command not found`, or "'myrio' is not recognized" | The workspace is open on the computer, not in its container. Run **Dev Containers: Reopen in Container**. |
| Dev Containers says Docker isn't installed | Install Docker ([step 2](#docker)). |
| Windows: **Reopen in Container** offers to install Docker in WSL, then says the WSL distribution isn't supported | Decline the offer. Start Docker Desktop and run **Dev Containers: Reopen in Container**. If the offer comes back, turn off the setting **Dev › Containers: Execute In WSL** and restart VS Code. |
| Windows: "A mount config is invalid … a source folder that exists on the machine where the Docker daemon is running" | The workspace is on a network drive, such as `H:`. Clone it to the computer's own disk, for example in `C:\rtc`, and open it from there ([step 3](#3-get-the-workspace)). |
| F5 shows "Unable to start debugging. Program path '…/build/current' is missing or invalid" | The build or the copy to the board failed. Read `myrio`'s message in the terminal, fix what it says, and press F5 again. |

### Messages from myrio

| Message | What to do |
|---|---|
| `myrio: … isn't inside a lab folder.` | Open a file in a lab folder, such as `lab0/main.c`, and try again. |
| `myrio: no myRIO is on USB.` | Check that the myRIO is powered on and its USB cable is plugged in. If it just started, wait 30 seconds. |
| `myrio: can't log in to the myRIO at … If it was just plugged in, wait 30 seconds` | Wait 30 seconds and try again. |
| `myrio: can't log in to the myRIO at … Check the USB cable.` | Check that the status bar shows the board's name ([step 5](#5-connect-the-myrio)). |
| `myrio: can't log in to the myRIO at … Check that it's powered on and connected to the network` | Check the board's network connection and `myrio.address` ([section 7](#7-wi-fi)). |
| `myrio: the RTC Book D1a Link extension isn't answering at …` | Install the extension ([step 2](#vs-code-and-its-extensions)). If it's installed, run **D1a: Restart USB Link**. |
| `myrio: the board needs setup on this computer.` | Click the `D1a` item in the status bar ([step 5](#5-connect-the-myrio)). |
| `myrio: another program on this computer has the myRIO's USB connection open.` | Close the other program, such as NI MAX, then run **D1a: Restart USB Link**. |
| `myrio: lost the connection to the myRIO at …` | Check the USB cable, or over Wi-Fi the network. If the board restarted, wait 30 seconds and try again. |
| `myrio: this container has no /dev/net/tun.` | Run **Dev Containers: Rebuild Container**. |
| `myrio: this container wasn't started with the workspace's settings, so it can't make the USB link.` | Run **Dev Containers: Rebuild Container**. |
| `myrio: the RTC Book D1a Link extension uses link version …` | Update the RTC Book D1a Link extension in VS Code's Extensions view, then run **Dev Containers: Rebuild Container**. |
| `myrio: the myRIO at … asks for a password.` | Run **Terminal** > **Run Task** > **myRIO: set up board (once per computer)** and type the board's password when asked. |
| `myrio: … crashed: Segmentation fault (signal 11).` | The program used a bad pointer or array index. Debug it (F5) to find the line. |
| `myrio: couldn't write … in …` | The file is open in another program, such as Excel. Close it, then run **Terminal** > **Run Task** > **myRIO: copy a file from the board**. |
| `myrio: the folder name "…" has characters the build can't use.` | Rename the lab folder as the message suggests. |
| `myrio: the workspace folder's name "…" has characters the build can't use.` | Close the window, rename the workspace folder as the message suggests, and open it again. |
| `myrio: … isn't on the board in …` | Check the file's name. It must be in the lab's folder on the board. |
| `myrio: moved the file /home/admin/labs on the board to /home/admin/labs.old` | Nothing. A file on the board, such as a program from older tools, had the name of the folder the labs run in. |

### The link's log

Run **D1a: Show Link Log** from the Command Palette, or click the `D1a` item in the status bar when it shows the board's name or `D1a: no board`. The log shows when the board connects and disconnects and why it can't be opened.

## 9. Removing the setup

**Windows:** to remove the WinUSB driver that clicking `D1a: needs driver` installed, and its certificate, open PowerShell as administrator and run:

```
(pnputil /enum-drivers | Out-String) -split '\r?\n\s*\r?\n' | Where-Object { $_ -match 'rtcbook-myrio\.inf' } | ForEach-Object { if ($_ -match 'oem\d+\.inf') { pnputil /delete-driver $Matches[0] /uninstall /force } }; Get-ChildItem Cert:\LocalMachine\Root, Cert:\LocalMachine\TrustedPublisher | Where-Object Subject -eq 'CN=RTC Book D1a myRIO driver' | Remove-Item
```

To remove a driver that Zadig installed, open Device Manager, right-click the myRIO under **Universal Serial Bus devices**, and choose **Uninstall device**. Check **Attempt to remove the driver for this device** and click **Uninstall**. If the driver comes back when the board is plugged in again, Windows has another copy of it. Zadig's drivers have the provider `libwdi`: list them with `pnputil /enum-drivers`, and remove the myRIO's with `pnputil /delete-driver oemNN.inf /uninstall /force`, using its published name.

**Linux:** to remove the permission rule, run:

```
sudo rm /etc/udev/rules.d/70-rtc-book-d1a.rules
```

**All:** uninstall the RTC Book D1a Link extension in VS Code's Extensions view. To remove the D1a image, run `docker image rm ghcr.io/rtc-book/d1a:edge` in a terminal on the computer.
