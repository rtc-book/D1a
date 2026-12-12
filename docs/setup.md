# Setting up D1a.2

D1a.2 is the development system for the myRIO-1900 with the T1 board (target T1a). You edit, build and debug programs in VS Code. The compiler, debugger and the myRIO's C libraries are in a Docker container, and the RTC Book D1a Link extension connects the myRIO to the container over USB. NI software isn't needed.

Set up your computer once, following the section for macOS, Windows or Linux. After that, follow [Each time you work](#5-each-time-you-work).

> [!IMPORTANT]
> These steps are tested on macOS on Apple Silicon and on Windows. They are not yet tested on macOS on Intel or on Linux.

1. [What you need](#1-what-you-need)
2. [Set up a Mac (once)](#2-set-up-a-mac-once)
3. [Set up a Windows computer (once)](#3-set-up-a-windows-computer-once)
4. [Set up a Linux computer (once)](#4-set-up-a-linux-computer-once)
5. [Each time you work](#5-each-time-you-work)
6. [Your lab folders and updates](#6-your-lab-folders-and-updates)
7. [Build, run and debug](#7-build-run-and-debug)
8. [Wi-Fi](#8-wi-fi)
9. [Troubleshooting](#9-troubleshooting)
10. [Removing the setup](#10-removing-the-setup)
11. [Preparing a myRIO](#11-preparing-a-myrio)

## 1. What you need

- A computer with one of these:
  - macOS, one of the three latest versions, on Apple Silicon or Intel
  - Windows 10 (22H2) or Windows 11, 64-bit
  - Linux on x64 or Arm64
- About 4 GB of free disk space
- The myRIO-1900 with its power supply and USB cable, and the T1 board. The myRIO must be prepared once, as [Preparing a myRIO](#11-preparing-a-myrio) says. The course's myRIOs are already prepared.
- An internet connection during setup
- Windows: an administrator account, once, to install Docker Desktop and the myRIO's driver. On a lab computer, ask the computer's administrator.

## 2. Set up a Mac (once)

1. Find out which chip your Mac has: choose **Apple menu** > **About This Mac**. It shows **Chip** (Apple silicon, such as M1) or **Processor** (Intel).
2. Download [Docker Desktop](https://www.docker.com/products/docker-desktop/) for Mac, the Apple Silicon or Intel version to match. Open the downloaded file and drag **Docker** to **Applications**.
3. Open Docker from Applications. Accept the agreement and use the recommended settings, typing your password if it asks. You don't need a Docker account, so skip signing in. Wait until Docker Desktop shows **Engine running**.
4. Download [VS Code](https://code.visualstudio.com/) and move **Visual Studio Code** to **Applications**. Open it.
5. In VS Code, open the Extensions view (**View** > **Extensions**). Search for and install these two:
   - **Dev Containers**, by Microsoft
   - **RTC Book D1a Link**, by rtc-book
6. Open the **Terminal** app (in **Applications** > **Utilities**) and check for git:

```
git --version
```

7. If it prints a version, go on. If a window offers to install the command line developer tools, click **Install** and wait for it to finish.
8. Get the workspace, the folder with the labs, the T1 library and NI's C support files. In Terminal, run this to put it in a folder named `rtc` in your home folder:

```
mkdir -p ~/rtc && cd ~/rtc && git clone --branch D1a.2 https://github.com/rtc-book/T1D1-workspace.git
```

9. In VS Code, choose **File** > **Open Folder**, go to your home folder, and open `rtc/T1D1-workspace`.
10. VS Code shows "Folder contains a Dev Container configuration file." Click **Reopen in Container**. The first time, Docker downloads the D1a image (about 220 MB), which takes a few minutes. When the workspace is open in its container, the lower-left corner of the window shows **Dev Container: D1a myRIO**, and a terminal shows `rtcbook: copied labs/lab0 to lab0, your own copy to work in` for each lab.
11. Connect the myRIO's power supply and wait 30 seconds for it to start. Connect its USB cable to the Mac. The status bar at the bottom of the window shows `D1a:` and the board's name. macOS needs no driver for the myRIO.
12. Check that it works: open `hello-world/main.c` and press Cmd-Shift-B. The terminal shows `myrio: running hello-world` and then `Here`, the line the program prints.

Keep the workspace out of folders that iCloud Drive or Dropbox sync, such as Desktop and Documents when iCloud syncs them. The container writes build files in it, and syncing those can fail or slow the build.

## 3. Set up a Windows computer (once)

1. Download [Docker Desktop](https://www.docker.com/products/docker-desktop/) for Windows. Most computers need the AMD64 version; a computer with an Arm processor needs the ARM64 version. Run the installer and keep **Use WSL 2** selected. Installing it needs an administrator account. When the installer asks you to restart or log out, do so.
2. Start Docker Desktop from the Start menu. Accept the agreement. You don't need a Docker account, so skip signing in. If it asks to install or update WSL, do so and restart the computer. Wait until Docker Desktop shows **Engine running**.
3. Download and install [VS Code](https://code.visualstudio.com/). Open it.
4. In VS Code, open the Extensions view (**View** > **Extensions**). Search for and install these two:
   - **Dev Containers**, by Microsoft
   - **RTC Book D1a Link**, by rtc-book
5. Download and install [Git for Windows](https://git-scm.com/download/win) with its default options.
6. Get the workspace, the folder with the labs, the T1 library and NI's C support files. Open **PowerShell** from the Start menu and run this to put it in `C:\rtc`:

```
mkdir -Force C:\rtc | Out-Null; cd C:\rtc; git clone --branch D1a.2 https://github.com/rtc-book/T1D1-workspace.git
```

7. In VS Code, choose **File** > **Open Folder** and open `C:\rtc\T1D1-workspace`.
8. VS Code shows "Folder contains a Dev Container configuration file." Click **Reopen in Container**. If VS Code offers to install Docker in WSL, decline. The first time, Docker downloads the D1a image (about 220 MB), which takes a few minutes. When the workspace is open in its container, the lower-left corner of the window shows **Dev Container: D1a myRIO**, and a terminal shows `rtcbook: copied labs/lab0 to lab0, your own copy to work in` for each lab.
9. Connect the myRIO's power supply and wait 30 seconds for it to start. Connect its USB cable to the computer. The status bar at the bottom of the window shows `D1a: needs driver`.
10. Click `D1a: needs driver`. Windows asks whether to allow Windows PowerShell to make changes. Click **Yes**, or enter an administrator's name and password. Within a few seconds VS Code says "The myRIO's driver is installed", and the status bar shows `D1a:` and the board's name. If the computer has NI's software for the myRIO, the status bar shows `D1a: NI driver` instead, and nothing needs installing.
11. Check that it works: open `hello-world/main.c` and press Ctrl-Shift-B. The terminal shows `myrio: running hello-world` and then `Here`, the line the program prints.

Keep the workspace on the computer's own disk, as in `C:\rtc`. Docker can't open a workspace on a network drive, such as `H:`. Keep it out of folders that OneDrive syncs, such as Documents when OneDrive backs it up. The container writes build files in it, and syncing those can fail or slow the build.

The driver in step 10 uses Windows' own WinUSB driver. The extension makes a driver package for the myRIO, signs it with a certificate made for it on the computer, and installs it. The certificate can't sign anything else, because its private key is deleted. A myRIO that has NI's driver keeps it.

## 4. Set up a Linux computer (once)

> [!WARNING]
> Not yet tested.

1. Install [Docker Engine](https://docs.docker.com/engine/install/). Add yourself to the `docker` group, then log out and back in:

```
sudo usermod -aG docker $USER
```

2. Install [VS Code](https://code.visualstudio.com/) from its `.deb` or `.rpm` package. Open it.
3. In VS Code, open the Extensions view (**View** > **Extensions**). Search for and install these two:
   - **Dev Containers**, by Microsoft
   - **RTC Book D1a Link**, by rtc-book
4. Install git, with `sudo apt install git` on Debian or Ubuntu, or `sudo dnf install git` on Fedora.
5. Get the workspace, the folder with the labs, the T1 library and NI's C support files. In a terminal, run this to put it in a folder named `rtc` in your home folder:

```
mkdir -p ~/rtc && cd ~/rtc && git clone --branch D1a.2 https://github.com/rtc-book/T1D1-workspace.git
```

6. In VS Code, choose **File** > **Open Folder** and open `~/rtc/T1D1-workspace`.
7. VS Code shows "Folder contains a Dev Container configuration file." Click **Reopen in Container**. The first time, Docker downloads the D1a image (about 220 MB), which takes a few minutes. When the workspace is open in its container, the lower-left corner of the window shows **Dev Container: D1a myRIO**, and a terminal shows `rtcbook: copied labs/lab0 to lab0, your own copy to work in` for each lab.
8. Connect the myRIO's power supply and wait 30 seconds for it to start. Connect its USB cable to the computer. The status bar at the bottom of the window shows `D1a: needs permission`.
9. Click `D1a: needs permission`, and type your password when Linux asks for it. If the status bar doesn't show the board's name within a few seconds, unplug the USB cable and plug it in again.
10. Check that it works: open `hello-world/main.c` and press Ctrl-Shift-B. The terminal shows `myrio: running hello-world` and then `Here`, the line the program prints.

If step 9 doesn't work, run this in a terminal on the computer (outside VS Code's container), then unplug the USB cable and plug it in again:

```
echo 'SUBSYSTEM=="usb", ATTR{idVendor}=="3923", TAG+="uaccess"' | sudo tee /etc/udev/rules.d/70-rtc-book-d1a.rules && sudo udevadm control --reload-rules && sudo udevadm trigger
```

## 5. Each time you work

1. On macOS and Windows, start Docker Desktop and wait until it shows **Engine running**. Start it before VS Code. You can set it to start when you sign in, in its **Settings** > **General**.
2. Open VS Code. If it doesn't reopen the workspace, choose **File** > **Open Recent** > **T1D1-workspace [Dev Container]**.
3. When the container starts, `rtcbook` gets the course's latest files. A terminal shows `rtcbook: the workspace is up to date` or `rtcbook: updated the workspace with the course's changes`. It also says if the course has changed a lab you already have ([Your lab folders and updates](#6-your-lab-folders-and-updates)).
4. Connect the myRIO's power supply and wait 30 seconds. Connect its USB cable. The status bar shows `D1a:` and the board's name.
5. Open the lab's `main.c` in your own folder, such as `lab3/main.c`. Press Cmd-Shift-B (macOS) or Ctrl-Shift-B (Windows, Linux) to build and run it, or F5 to debug it ([Build, run and debug](#7-build-run-and-debug)).
6. When you finish, close VS Code. On a shared lab computer, files on its own disk may not be kept, so copy your folders, such as `lab3`, to your own storage, such as OneDrive or a USB drive. Next time, copy them back into the workspace folder.

### The status bar

| Status bar | Meaning | What to do |
|---|---|---|
| `D1a: …` with the board's name | The board is connected | Nothing |
| `D1a: no board` | No myRIO on USB | Check that the myRIO is powered on and its USB cable is plugged in. If it just started, wait 30 seconds. |
| `D1a: needs driver` | Windows: the board needs a driver | Click it ([step 10 of the Windows setup](#3-set-up-a-windows-computer-once)) |
| `D1a: needs permission` | Linux: VS Code isn't allowed to use the board | Click it ([step 9 of the Linux setup](#4-set-up-a-linux-computer-once)) |
| `D1a: NI driver` | Windows: NI's driver is connected to the board | Nothing. The container uses NI's network adapter. |
| `D1a: board in use` | Another program has the board open | Close that program, then run **D1a: Restart USB Link** from the Command Palette |
| `D1a: link is in another window` | Another VS Code window runs the link | Use that window, or close it and run **D1a: Restart USB Link** |

Clicking the status bar item shows the link's log. For `D1a: needs driver` and `D1a: needs permission` it starts the setup. To open the Command Palette, press Cmd-Shift-P (macOS) or Ctrl-Shift-P (Windows, Linux).

## 6. Your lab folders and updates

The course's programs are in the `labs` folder: `lab0` to `lab8`, the examples `hello-world` and `debug-demo`, and `sandbox`. Don't edit them. Each has a copy of your own at the top of the workspace, such as `lab3`, and you work there. When the container starts, each program in `labs` that you don't have yet is copied to a folder of your own.

The course updates `labs`, the T1 library, NI's C support files and the VS Code settings during the term. Each time the container starts, `rtcbook` gets those updates. To get them at another time, run **Terminal** > **Run Task** > **RTC Book: update the workspace**. Your own folders are never changed by an update.

When the course changes a lab you already have, the update shows `rtcbook: the course has changed labs/lab3 since it was copied to lab3`. Your `lab3` stays as it was. To start over from the course's version, run **Terminal** > **Run Task** > **RTC Book: start a lab over** and type the lab's name, such as `lab3`. Your copy is moved to `lab3-previous`, so you can copy your work from it.

## 7. Build, run and debug

Open a file in one of your folders, such as `lab0/main.c`. The build, run and debug commands use the folder of the file that's open.

| To | Do this |
|---|---|
| Build the lab, copy it to the board and run it | **Terminal** > **Run Build Task**, or Cmd-Shift-B (macOS), Ctrl-Shift-B (Windows, Linux) |
| Debug the lab | **Run** > **Start Debugging**, or F5. The program stops at the start of `main`. |
| Stop a running program | Ctrl-C in the terminal. When debugging, the Stop button in the debug toolbar. |
| Build without running | **Terminal** > **Run Task** > **myRIO: build** |

The program's output appears in VS Code's terminal panel, and what you type there goes to the program. Compiler errors and warnings appear in the Problems panel (**View** > **Problems**); click one to go to its line.

If the USB link isn't up when you run or debug, the terminal shows a message that says what to do. See [Messages from myrio](#messages-from-myrio).

### Files the program writes

Each lab runs in its own folder on the board, `/home/admin/labs/<lab>`. When the program ends, files it wrote in that folder are copied into the lab's folder in the workspace, and the terminal shows `myrio: copied … from the board` for each.

To copy a file from the board by hand, run **Terminal** > **Run Task** > **myRIO: copy a file from the board** and type the file's name. It goes into the folder of the open file.

### A new program

Copy one of your folders, such as `lab0`, and give the copy a new name. The folder's name is the program's name. Use letters, digits, `-` and `_` in it. The build uses every `.c` file in the folder, along with the T1 library and NI's C support files.

### Programs without the board

The `sandbox` folder holds a program that runs on the computer instead of the myRIO, for trying out C without the board. Open `sandbox/main.c`, then build and run it or debug it the same way as a lab. Its output appears in the terminal panel, and files it writes go straight into the `sandbox` folder. It can't use the myRIO's libraries (`MyRio.h`, `T1.h`).

To make another program like it, copy the `sandbox` folder and give the copy a new name.

### A shell on the board

Run **Terminal** > **Run Task** > **myRIO: open a shell on the board**.

## 8. Wi-Fi

If the myRIO is set up on a Wi-Fi network, the container can reach it at its Wi-Fi address, and the USB cable isn't needed. In a terminal in VS Code, run `myrio address` with the board's address, for example:

```
myrio address 192.168.1.50
```

To use USB again, run:

```
myrio address usb
```

## 9. Troubleshooting

### VS Code and Docker

| Problem | What to do |
|---|---|
| No **Reopen in Container** prompt or command | Install the Dev Containers extension in VS Code's Extensions view. |
| The container doesn't start, and the log says Docker isn't running | Start Docker Desktop, then run **Dev Containers: Reopen in Container**. |
| Dev Containers says Docker isn't installed | Install Docker as the setup for your computer says. |
| No `D1a` item in the status bar | Install the RTC Book D1a Link extension in VS Code's Extensions view. The item appears only in the workspace's container window. |
| `D1a: USB support failed` or `D1a: link failed` | Run **D1a: Show Link Log** and send the log to your instructor. |
| `bash: myrio: command not found`, or "'myrio' is not recognized" | The workspace is open on the computer, outside its container. Run **Dev Containers: Reopen in Container**. |
| F5 shows "Unable to start debugging. Program path '…/build/current' is missing or invalid" | The build or the copy to the board failed. Read `myrio`'s message in the terminal, fix what it says, and press F5 again. |
| Windows: "failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine" | Docker Desktop hasn't finished starting. Wait until it shows **Engine running**, then run **Dev Containers: Reopen in Container**. Start Docker Desktop before VS Code from then on. |
| Windows: Docker Desktop says "running wslexec: An error occurred" | Restart the computer. WSL needs a restart after it's installed. |
| Windows: Docker Desktop doesn't open from the Start menu | Part of Docker Desktop is still running. Right-click the whale in the notification area and choose **Quit Docker Desktop**, or restart the computer. Then start Docker Desktop again. |
| Windows: **Reopen in Container** offers to install Docker in WSL, then says the WSL distribution isn't supported | Decline the offer. Start Docker Desktop and run **Dev Containers: Reopen in Container**. If the offer comes back, turn off the setting **Dev › Containers: Execute In WSL** and restart VS Code. |
| Windows: "A mount config is invalid … a source folder that exists on the machine where the Docker daemon is running" | The workspace is on a network drive, such as `H:`. Clone it to `C:\rtc` ([step 6 of the Windows setup](#3-set-up-a-windows-computer-once)) and open it from there. |
| Linux: "permission denied while trying to connect to the Docker daemon socket" | Run `sudo usermod -aG docker $USER`, then log out and back in. |

### Messages from rtcbook

| Message | What to do |
|---|---|
| `rtcbook: the course has changed labs/… since it was copied to …` | Your copy is unchanged. To start over from the course's version, see [Your lab folders and updates](#6-your-lab-folders-and-updates). |
| `rtcbook: these are the course's files, which an update replaces, and they were edited:` | Copy what you want to keep from the files it lists into your own folders, such as `lab3` for `labs/lab3`. Then run `rtcbook update --discard` in a terminal in VS Code. It puts back the course's files and keeps your edited copies in the folder `.rtcbook/discarded`. |
| `rtcbook: can't reach the course's repository, …` | Check the internet connection, then run **Terminal** > **Run Task** > **RTC Book: update the workspace**. |
| `rtcbook: this workspace wasn't cloned with git …` | Clone the workspace again as the setup for your computer says. Copy your own folders, such as `lab3`, into the new workspace folder. |
| `rtcbook: this workspace was cloned from …, which doesn't get the course's updates.` | Nothing. `rtcbook` points the workspace at the course's repository. |
| `rtcbook: the course's changes can't be added, because this workspace has commits of its own.` | Ask your instructor. |

### Messages from myrio

| Message | What to do |
|---|---|
| `myrio: … isn't inside a lab folder.` | Open a file in a lab folder, such as `lab0/main.c`, and try again. |
| `myrio: no myRIO is on USB.` | Check that the myRIO is powered on and its USB cable is plugged in. If it just started, wait 30 seconds. |
| `myrio: can't log in to the myRIO at … If it was just plugged in, wait 30 seconds` | Wait 30 seconds and try again. |
| `myrio: can't log in to the myRIO at … Check the USB cable.` | Check that the status bar shows the board's name ([The status bar](#the-status-bar)). |
| `myrio: can't log in to the myRIO at … Check that it's powered on and connected to the network` | Check the board's network connection and its address ([Wi-Fi](#8-wi-fi)). |
| `myrio: the RTC Book D1a Link extension isn't answering at …` | Install the extension in VS Code's Extensions view. If it's installed, run **D1a: Restart USB Link**. |
| `myrio: the board needs setup on this computer.` | Click the `D1a` item in the status bar ([The status bar](#the-status-bar)). |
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

### Messages from a lab program

| Message | What to do |
|---|---|
| `Could not load NiFpga library!` | The myRIO doesn't have NI's software. See [Preparing a myRIO](#11-preparing-a-myrio). |
| `Could not Open FPGA!` | Another program on the myRIO may have its FPGA open. Restart the myRIO, wait 30 seconds, and run the lab again. If the message comes back, see [Preparing a myRIO](#11-preparing-a-myrio). |

### The link's log

Run **D1a: Show Link Log** from the Command Palette, or click the `D1a` item in the status bar when it shows the board's name or `D1a: no board`. The log shows when the board connects and disconnects and why it can't be opened.

## 10. Removing the setup

### macOS

1. In VS Code's Extensions view, uninstall RTC Book D1a Link and Dev Containers.
2. In Terminal, remove the D1a image:

```
docker image rm ghcr.io/rtc-book/d1a:edge
```

3. Delete the workspace folder, `rtc/T1D1-workspace` in your home folder, after copying your own folders from it.

### Windows

1. In VS Code's Extensions view, uninstall RTC Book D1a Link and Dev Containers.
2. In PowerShell, remove the D1a image:

```
docker image rm ghcr.io/rtc-book/d1a:edge
```

3. To remove the myRIO's driver and its certificate, open PowerShell as administrator and run:

```
(pnputil /enum-drivers | Out-String) -split '\r?\n\s*\r?\n' | Where-Object { $_ -match 'rtcbook-myrio\.inf' } | ForEach-Object { if ($_ -match 'oem\d+\.inf') { pnputil /delete-driver $Matches[0] /uninstall /force } }; Get-ChildItem Cert:\LocalMachine\Root, Cert:\LocalMachine\TrustedPublisher | Where-Object Subject -eq 'CN=RTC Book D1a myRIO driver' | Remove-Item
```

4. Delete the workspace folder, `C:\rtc\T1D1-workspace`, after copying your own folders from it.

### Linux

1. In VS Code's Extensions view, uninstall RTC Book D1a Link and Dev Containers.
2. Remove the D1a image and the permission rule for the board:

```
docker image rm ghcr.io/rtc-book/d1a:edge && sudo rm /etc/udev/rules.d/70-rtc-book-d1a.rules
```

3. Delete the workspace folder, `~/rtc/T1D1-workspace`, after copying your own folders from it.

## 11. Preparing a myRIO

A myRIO needs this once. A myRIO set up for the course's earlier Eclipse tools already has it.

- NI Linux Real-Time with NI's myRIO software from 2017 or later. The lab programs need its C library (glibc 2.23 or later) and NI's FPGA library.
- SSH turned on, for the user `admin`.

The FPGA bitfile needs no setup. The first time a lab runs on a myRIO, `myrio` copies the bitfile from the workspace's `C_Support` folder to `/var/local/natinst/bitfiles` on the board, and the terminal shows `myrio: copying the FPGA bitfile … to the board`. It copies it again if the course updates the bitfile.

### Checking a myRIO

1. In the workspace's container, with the myRIO connected, run **Terminal** > **Run Task** > **myRIO: open a shell on the board**.
2. Run this on the board. It prints the C library's version, such as `release version 2.24`.

```
/lib/libc.so.6 | head -1
```

3. Type `exit`. Open `lab0/main.c` and press Cmd-Shift-B (macOS) or Ctrl-Shift-B (Windows, Linux). If it prints `Could not load NiFpga library!`, the myRIO needs NI's software.

### Installing NI's software and firmware

> [!WARNING]
> Not yet tested with D1a.2. These steps follow NI's documentation and need a Windows computer.

NI's software for the myRIO, and its firmware, are installed from NI MAX, which comes with the LabVIEW myRIO Software Bundle.

1. On a Windows computer, install the [LabVIEW myRIO Software Bundle](https://www.ni.com/en/support/downloads/software-products/download.labview-myrio-software-bundle.html).
2. Connect the myRIO by USB, and open NI MAX. Under **Remote Systems**, select the myRIO.
3. On the **System Settings** tab, click **Update Firmware** and choose the newest firmware file it offers.
4. Under the myRIO, right-click **Software** and choose **Add/Remove Software**. Install the recommended software set.
5. On the **System Settings** tab, under **Startup Settings**, select **Enable Secure Shell Server (sshd)** and click **Save**.

NI's software also installs NI's driver for the myRIO on that computer. The extension then shows `D1a: NI driver` and works through NI's driver.
