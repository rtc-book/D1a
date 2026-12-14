# Setting up D1a.2

D1a.2 is the development system for the myRIO-1900 with the T1 board (target T1a). You edit, build and debug programs in VS Code. The compiler, debugger and the myRIO's C libraries are in a Docker container, and the RTC Book D1a Link extension connects the myRIO to the container over USB. NI software isn't needed.

Set up your computer once, following the section for Windows, macOS or Linux. After that, follow [Each time you work](#5-each-time-you-work).

> [!IMPORTANT]
> These steps are tested on Windows and on macOS on Apple Silicon, except **RTC Book: Get the Workspace**, **myRIO: check the board**, **RTC Book: get my work from GitHub** and step 2 of [Removing the setup](#10-removing-the-setup), which are not yet tested. Nothing is yet tested on macOS on Intel or on Linux.

1. [What you need](#1-what-you-need)
2. [Set up a Windows computer (once)](#2-set-up-a-windows-computer-once)
3. [Set up a Mac (once)](#3-set-up-a-mac-once)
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
  - Windows 10 (22H2) or Windows 11, 64-bit
  - macOS, one of the three latest versions, on Apple Silicon or Intel
  - Linux on x64 or Arm64
- About 4 GB of free disk space
- The myRIO-1900 with its power supply and USB cable, and the T1 board. If your instructor prepared your kit, it's ready to use. Otherwise, prepare your kit once, as the book's [Setting up a T1a target system](https://rtcbook.org/t1a-setup) describes.
- A [GitHub](https://github.com/) account, to keep your work in a repository on GitHub. On a lab computer that doesn't keep files, you need it each time you work ([On a lab computer that doesn't keep files](#on-a-lab-computer-that-doesnt-keep-files)).
- An internet connection during setup
- Windows: an administrator account, once, to install Docker Desktop and the myRIO's driver. On a lab computer, ask the computer's administrator.

## 2. Set up a Windows computer (once)

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) for Windows, the AMD64 version (ARM64 on a computer with an Arm processor). Keep **Use WSL 2** selected. Installing it needs an administrator account. Restart when it asks.
2. Start Docker Desktop, accept the agreement, and skip signing in. If it asks to install or update WSL, do so and restart. Wait until it shows **Engine running**.
3. Install [VS Code](https://code.visualstudio.com/) and open it.
4. In VS Code's Extensions view (**View** > **Extensions**), search for `RTC Book D1a Link` and click **Install**. VS Code also installs Dev Containers (by Microsoft), which the extension needs, and opens the extension's setup page, **Set up RTC Book D1a**.
5. On the setup page, click **Get the Workspace**. If the setup page isn't open, press Ctrl-Shift-P to open the Command Palette, and run **RTC Book: Get the Workspace**. If Docker Desktop isn't running, it starts it and waits for it.
6. Choose where to put the workspace, the folder with the labs, the T1 library and NI's C support files. **Put it in …** puts it in `rtc\T1D1-workspace` in your home folder, which is `C:\Users\` followed by your user name. To put it somewhere else on the computer's own disk, click **Choose another folder…**. The workspace goes in a folder named `T1D1-workspace` inside the folder you choose. If VS Code warns that the folder is on a network drive or synced by OneDrive, click **Choose Another Folder**.
7. Wait while VS Code gets the development container (about 220 MB), which takes a few minutes. Then VS Code opens the workspace in its container. If VS Code offers to install Docker in WSL, decline. When the workspace is open in its container, the text in the lower-left corner of the window starts with **Dev Container: D1a myRIO**. A terminal shows `rtcbook: getting the course's files from …`, then `rtcbook: copied course-originals/lab0 to lab0, your own copy to work in` for each program.
8. Connect the myRIO's power supply and wait 30 seconds for it to start. Connect its USB cable to the computer. The status bar at the bottom of the window shows `D1a: needs driver`.
9. Click `D1a: needs driver`. Windows asks whether to allow Windows PowerShell to make changes. Click **Yes**, or enter an administrator's name and password. Within a few seconds VS Code says "The myRIO's driver is installed", and the status bar shows `D1a:` and the board's name. If the computer has NI's software for the myRIO, the status bar shows `D1a: NI driver` instead, and nothing needs installing.
10. Run **Terminal** > **Run Task** > **myRIO: check the board**. The check copies a small program to the board and runs it. When the board is ready, the terminal shows `myrio: the myRIO at … is ready: …, C library …, FPGA opened`. Otherwise the terminal's last line says what to do ([Messages from myrio](#messages-from-myrio)).

Keep the workspace on the computer's own disk. Docker can't open a workspace on a network drive, such as `H:`. Keep it out of folders that OneDrive syncs, such as Documents and Desktop when OneDrive backs them up. The container writes build files in it, and syncing those can fail or slow the build.

The driver in step 9 uses Windows' own WinUSB driver. The extension makes a driver package for the myRIO, signs it with a certificate made for it on the computer, and installs it. The certificate can't sign anything else, because its private key is deleted. A myRIO that has NI's driver keeps it.

## 3. Set up a Mac (once)

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) for Mac, the Apple Silicon or Intel version. **Apple menu** > **About This Mac** shows which chip your Mac has. Drag **Docker** to **Applications**.
2. Open Docker, accept the agreement and the recommended settings, and skip signing in. Wait until it shows **Engine running**.
3. Install [VS Code](https://code.visualstudio.com/) by moving **Visual Studio Code** to **Applications**, and open it.
4. In VS Code's Extensions view (**View** > **Extensions**), search for `RTC Book D1a Link` and click **Install**. VS Code also installs Dev Containers (by Microsoft), which the extension needs, and opens the extension's setup page, **Set up RTC Book D1a**.
5. On the setup page, click **Get the Workspace**. If the setup page isn't open, press Cmd-Shift-P to open the Command Palette, and run **RTC Book: Get the Workspace**. If Docker Desktop isn't running, it starts it and waits for it.
6. Choose where to put the workspace, the folder with the labs, the T1 library and NI's C support files. **Put it in …** puts it in `rtc/T1D1-workspace` in your home folder. To put it somewhere else, click **Choose another folder…**. The workspace goes in a folder named `T1D1-workspace` inside the folder you choose. If VS Code warns that the folder is synced by iCloud Drive, OneDrive or Dropbox, click **Choose Another Folder**.
7. Wait while VS Code gets the development container (about 220 MB), which takes a few minutes. Then VS Code opens the workspace in its container. When the workspace is open in its container, the text in the lower-left corner of the window starts with **Dev Container: D1a myRIO**. A terminal shows `rtcbook: getting the course's files from …`, then `rtcbook: copied course-originals/lab0 to lab0, your own copy to work in` for each program.
8. Connect the myRIO's power supply and wait 30 seconds for it to start. Connect its USB cable to the Mac. The status bar at the bottom of the window shows `D1a:` and the board's name. macOS needs no driver for the myRIO.
9. Run **Terminal** > **Run Task** > **myRIO: check the board**. The check copies a small program to the board and runs it. When the board is ready, the terminal shows `myrio: the myRIO at … is ready: …, C library …, FPGA opened`. Otherwise the terminal's last line says what to do ([Messages from myrio](#messages-from-myrio)).

Keep the workspace out of folders that iCloud Drive, OneDrive or Dropbox sync, such as Desktop and Documents when iCloud syncs them. The container writes build files in it, and syncing those can fail or slow the build.

## 4. Set up a Linux computer (once)

> [!WARNING]
> Not yet tested.

1. Install [Docker Engine](https://docs.docker.com/engine/install/). Add yourself to the `docker` group with `sudo usermod -aG docker $USER`, then log out and back in.
2. Install [VS Code](https://code.visualstudio.com/) from its `.deb` or `.rpm` package, and open it.
3. In VS Code's Extensions view (**View** > **Extensions**), search for `RTC Book D1a Link` and click **Install**. VS Code also installs Dev Containers (by Microsoft), which the extension needs, and opens the extension's setup page, **Set up RTC Book D1a**.
4. On the setup page, click **Get the Workspace**. If the setup page isn't open, press Ctrl-Shift-P to open the Command Palette, and run **RTC Book: Get the Workspace**. If Docker isn't running, VS Code says how to start it.
5. Choose where to put the workspace, the folder with the labs, the T1 library and NI's C support files. **Put it in …** puts it in `~/rtc/T1D1-workspace`. To put it somewhere else, click **Choose another folder…**. The workspace goes in a folder named `T1D1-workspace` inside the folder you choose.
6. Wait while VS Code gets the development container (about 220 MB), which takes a few minutes. Then VS Code opens the workspace in its container. When the workspace is open in its container, the text in the lower-left corner of the window starts with **Dev Container: D1a myRIO**. A terminal shows `rtcbook: getting the course's files from …`, then `rtcbook: copied course-originals/lab0 to lab0, your own copy to work in` for each program.
7. Connect the myRIO's power supply and wait 30 seconds for it to start. Connect its USB cable to the computer. The status bar at the bottom of the window shows `D1a: needs permission`.
8. Click `D1a: needs permission`, and type your password when Linux asks for it. If the status bar doesn't show the board's name within a few seconds, unplug the USB cable and plug it in again.
9. Run **Terminal** > **Run Task** > **myRIO: check the board**. The check copies a small program to the board and runs it. When the board is ready, the terminal shows `myrio: the myRIO at … is ready: …, C library …, FPGA opened`. Otherwise the terminal's last line says what to do ([Messages from myrio](#messages-from-myrio)).

If step 8 doesn't work, run this in a terminal on the computer (outside VS Code's container), then unplug the USB cable and plug it in again:

```
echo 'SUBSYSTEM=="usb", ATTR{idVendor}=="3923", TAG+="uaccess"' | sudo tee /etc/udev/rules.d/70-rtc-book-d1a.rules && sudo udevadm control --reload-rules && sudo udevadm trigger
```

## 5. Each time you work

1. On macOS and Windows, start Docker Desktop and wait until it shows **Engine running**. Start it before VS Code. You can set it to start when you sign in, in its **Settings** > **General**.
2. Open VS Code. It opens the workspace in its container. If it doesn't, run **RTC Book: Get the Workspace** from the Command Palette and choose the same place as when you set up. It opens the workspace in its container.
3. When the container starts, `rtcbook` gets the course's latest files. A terminal shows `rtcbook: the workspace is up to date` or `rtcbook: updated the workspace with the course's changes`. It also says if the course has changed a lab you already have ([Your lab folders and updates](#6-your-lab-folders-and-updates)).
4. Connect the myRIO's power supply and wait 30 seconds. Connect its USB cable. The status bar shows `D1a:` and the board's name.
5. Open the lab's `main.c` in your own folder, such as `lab3/main.c`. Press Cmd-Shift-B (macOS) or Ctrl-Shift-B (Windows, Linux) to build and run it, or F5 to debug it ([Build, run and debug](#7-build-run-and-debug)).
6. When you finish, commit your work and push it to your repository on GitHub, as the book's [Git appendix](https://rtcbook.org/5i) describes. Then close VS Code.

### On a lab computer that doesn't keep files

Some lab computers delete your files when you sign out. On one of those, keep your work in your repository on GitHub. Make the repository once, as the book's Git appendix describes in [Setting up your workspace as a Git repository](https://rtcbook.org/qa) and [A remote Git repository](https://rtcbook.org/5i). The lab computer needs Docker Desktop, VS Code and the RTC Book D1a Link extension. Each time you work there:

1. Start Docker Desktop and open VS Code.
2. If the RTC Book D1a Link extension isn't installed, install it. In VS Code's Extensions view (**View** > **Extensions**), search for `RTC Book D1a Link` and click **Install**. A computer that deletes your files can remove VS Code's extensions too.
3. Run **RTC Book: Get the Workspace** from the Command Palette and click **Put it in …**. If the computer didn't keep the development container, getting it again takes a few minutes.
4. When the workspace is open in its container, run **Terminal** > **Run Task** > **RTC Book: get my work from GitHub**, and type your repository's URL, such as `https://github.com/you/workspace`. If the terminal asks you to log in to GitHub, log in as it says. The terminal shows `rtcbook: using the GitHub account …` with the account's name, then `rtcbook: restored your work from …`. If the account isn't yours, run `gh auth logout`, then `gh auth login -w -p https`, in a terminal in VS Code, and log in to your own account. If the task stopped before `rtcbook: restored your work from …`, run it again.
5. Connect the myRIO and work as in [Each time you work](#5-each-time-you-work).
6. When you finish, commit your work and push it to GitHub.
7. On a computer others use, run `gh auth logout` in a terminal in VS Code. Your GitHub login stays on the computer until you do. Then close VS Code.

### The status bar

| Status bar | Meaning | What to do |
|---|---|---|
| `D1a: …` with the board's name | The board is connected | Nothing |
| `D1a: no board` | No myRIO on USB | Check that the myRIO is powered on and its USB cable is plugged in. If it just started, wait 30 seconds. |
| `D1a: needs driver` | Windows: the board needs a driver | Click it ([step 9 of the Windows setup](#2-set-up-a-windows-computer-once)) |
| `D1a: needs permission` | Linux: VS Code isn't allowed to use the board | Click it ([step 8 of the Linux setup](#4-set-up-a-linux-computer-once)) |
| `D1a: NI driver` | Windows: NI's driver is connected to the board | Nothing. The container uses NI's network adapter. |
| `D1a: board in use` | Another program has the board open | Close that program, then run **D1a: Restart USB Link** from the Command Palette |
| `D1a: link is in another window` | Another VS Code window runs the link | Use that window, or close it and run **D1a: Restart USB Link** |

Clicking the status bar item shows the link's log. For `D1a: needs driver` and `D1a: needs permission` it starts the setup. To open the Command Palette, press Cmd-Shift-P (macOS) or Ctrl-Shift-P (Windows, Linux).

## 6. Your lab folders and updates

The course's programs are in the `course-originals` folder: `lab0` to `lab8`, the examples `hello-world` and `debug-demo`, and `sandbox`. VS Code opens them read-only, as it does the `T1` and `C_Support` folders. Each program has a copy of your own at the top of the workspace, such as `lab3`, and you work there. When the container starts, each program in `course-originals` that you don't have yet is copied to a folder of your own.

The course updates `course-originals`, the T1 library, NI's C support files and the VS Code settings during the term. Each time the container starts, `rtcbook` gets those updates. To get them at another time, run **Terminal** > **Run Task** > **RTC Book: update the workspace**. Your own folders are never changed by an update. If one of the course's files was edited, the update stops and lists it ([Messages from rtcbook](#messages-from-rtcbook)).

An update can also name a new development container. VS Code may then show "Configuration file(s) changed: devcontainer.json." Choose **Rebuild**. Getting the new container takes a few minutes, and your files stay. Until the container is rebuilt, each update shows `rtcbook: the course uses the development container …, and this one is …. Rebuild it: …`.

When the course changes a lab you already have, the update shows `rtcbook: the course has changed course-originals/lab3 since it was copied to lab3`. Your `lab3` stays as it was. To start over from the course's version, run **Terminal** > **Run Task** > **RTC Book: start a lab over** and type the lab's name, such as `lab3`, or run `rtcbook lab lab3 --fresh` in a terminal in VS Code. Your copy is moved to `lab3-previous`, so you can copy your work from it.

### Your own Git repository

The workspace has no Git repository of its own until you make one, as the book's [Git appendix](https://rtcbook.org/qa) describes. Your repository holds your own folders. In the container, Git leaves out the course's folders and files, such as `course-originals`, `T1`, `C_Support`, `.devcontainer` and `.vscode`, because the course's updates keep them. The course's own repository is in the `.rtcbook` folder. Leave that folder as it is.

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

The `sandbox` and `hello-world` folders hold programs that run on the computer instead of the myRIO, for trying out C without the board. Open `sandbox/main.c`, then build and run it or debug it the same way as a lab. Its output appears in the terminal panel, and files it writes go straight into the `sandbox` folder. These programs can't use the myRIO's libraries (`MyRio.h`, `T1.h`).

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

### Getting the workspace

These are the messages **RTC Book: Get the Workspace** shows.

| Message | What to do |
|---|---|
| "Docker isn't installed. Install Docker Desktop, start it, and try again." | Install Docker as the setup for your computer says, and start it. On a Mac, open Docker once after installing it. Then run **RTC Book: Get the Workspace** again. |
| "Docker Desktop didn't start. Start it, wait until it shows Engine running, and try again." | Start Docker Desktop and wait until it shows **Engine running**. Then run **RTC Book: Get the Workspace** again. If Docker Desktop doesn't start, restart the computer. |
| Linux: "Docker isn't running. Start it with: sudo systemctl start docker" | Run `sudo systemctl start docker` in a terminal, then run **RTC Book: Get the Workspace** again. |
| Linux: "Docker doesn't let you use it. Add yourself to the docker group with: sudo usermod -aG docker $USER, then log out and back in." | Run `sudo usermod -aG docker $USER` in a terminal, then log out and back in. |
| "This folder is on a network drive, which Docker may not be able to use; choose a folder on this computer." | Click **Choose Another Folder** and choose a folder on the computer's own disk. |
| "This folder is synced by …, which can lock or move files the container is using; choose a folder that is not synced." or "This folder is synced by iCloud Drive, which can move files out of the folder; choose a folder that is not synced." | Click **Choose Another Folder** and choose a folder that isn't synced. |
| "This folder already has other files in it; choose another folder." | Click **Choose Another Folder** and choose another folder, or move the files out of the folder it names. |
| "Can't reach GitHub. Check the internet connection, and try again." | Check the internet connection, then run **RTC Book: Get the Workspace** again. |
| "Docker couldn't get the development container. Check the internet connection, and try again." | Check the internet connection, then run **RTC Book: Get the Workspace** again. **Show Log** shows Docker's message. |
| "Can't write to …. Check that you can save files there, or choose another folder, and try again." | Run **RTC Book: Get the Workspace** again and click **Choose another folder…**. |
| "… changed while Docker got the development container. Run RTC Book: Get the Workspace again." | Run **RTC Book: Get the Workspace** again. |
| "GitHub has no .devcontainer/devcontainer.json in … on the branch …." | If you changed the settings `rtcbook.workspace.repository` or `rtcbook.workspace.branch`, set them back to their defaults. Otherwise ask your instructor. |
| "Get the Workspace failed: …" | Click **Show Log** and send the log to your instructor. |

### VS Code and Docker

| Problem | What to do |
|---|---|
| No **RTC Book: Get the Workspace** in the Command Palette | Install the RTC Book D1a Link extension in VS Code's Extensions view. |
| The container doesn't start, and the log says Docker isn't running | Start Docker Desktop, then run **Dev Containers: Reopen in Container**. |
| Dev Containers says Docker isn't installed | Install Docker as the setup for your computer says. |
| No `D1a` item in the status bar | Install the RTC Book D1a Link extension in VS Code's Extensions view. The item appears only in the workspace's container window. |
| `D1a: USB support failed` or `D1a: link failed` | Run **D1a: Show Link Log** and send the log to your instructor. |
| `bash: myrio: command not found`, or "'myrio' is not recognized" | The workspace is open on the computer, outside its container. Run **Dev Containers: Reopen in Container**. |
| F5 shows "Unable to start debugging. Program path '…/build/current' is missing or invalid" | The build or the copy to the board failed. Read `myrio`'s message in the terminal, fix what it says, and press F5 again. |
| Windows: "failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine" | Docker Desktop hasn't finished starting. Wait until it shows **Engine running**, then run **Dev Containers: Reopen in Container**. Start Docker Desktop before VS Code from then on. |
| Windows: Docker Desktop says "running wslexec: An error occurred" | Restart the computer. WSL needs a restart after it's installed. |
| Windows: Docker Desktop doesn't open from the Start menu | Part of Docker Desktop is still running. Right-click the whale in the notification area and choose **Quit Docker Desktop**, or restart the computer. Then start Docker Desktop again. |
| Windows: VS Code offers to install Docker in WSL, then says the WSL distribution isn't supported | Decline the offer. Start Docker Desktop and run **Dev Containers: Reopen in Container**. If the offer comes back, turn off the setting **Dev › Containers: Execute In WSL** and restart VS Code. |
| Windows: "A mount config is invalid … a source folder that exists on the machine where the Docker daemon is running" | The workspace is on a network drive, such as `H:`. Run **RTC Book: Get the Workspace**, click **Put it in …**, and copy your own folders into the new workspace. |
| Linux: "permission denied while trying to connect to the Docker daemon socket" | Run `sudo usermod -aG docker $USER`, then log out and back in. |

### Messages from rtcbook

| Message | What to do |
|---|---|
| `rtcbook: can't reach the course's repository, …` | Check the internet connection. Then choose **Terminal** > **New Terminal** and run `rtcbook update`. Once the workspace has the course's files, **Terminal** > **Run Task** > **RTC Book: update the workspace** does the same. |
| `rtcbook: the course has changed course-originals/… since it was copied to …` | Your copy is unchanged. To start over from the course's version, see [Your lab folders and updates](#6-your-lab-folders-and-updates). |
| `rtcbook: the course uses the development container …, and this one is …. Rebuild it: choose Rebuild if VS Code offers it, or run Dev Containers: Rebuild Container from the Command Palette.` | After the course's update, VS Code may show "Configuration file(s) changed: devcontainer.json." Choose **Rebuild** if VS Code offers it, or run **Dev Containers: Rebuild Container** from the Command Palette (**View** > **Command Palette**). Your files stay. |
| `rtcbook: these are the course's files, which an update replaces, and they were edited:` | Copy what you want to keep from the files it lists into your own folders, such as `lab3` for `course-originals/lab3`. Then run `rtcbook update --discard` in a terminal in VS Code. It puts back the course's files and keeps your edited copies in the folder `.rtcbook/discarded`. |
| `rtcbook: put back the course's version of the edited files. Your edited copies are in …` | Nothing. Copy what you want to keep from the folder it names into your own folders. |
| `rtcbook: some of the course's files here were different from the course's, so they were replaced. The ones that were here are in .rtcbook/discarded/` | Nothing. If you had changed any of those files, copy what you want to keep from `.rtcbook/discarded` into your own folders. |
| `rtcbook: can't keep a copy of … in .rtcbook/discarded/, so nothing was replaced.` | Check that the computer's disk has free space. Then choose **Terminal** > **New Terminal** and run `rtcbook update`. |
| `rtcbook: can't make the folder .rtcbook` or `rtcbook: can't make the course's repository, .rtcbook/course.git` | Check that the computer's disk has free space and that you can save files in the workspace folder. Then choose **Terminal** > **New Terminal** and run `rtcbook update`. |
| `rtcbook: can't move … to …. Close any program using it and try again.` | Close any program that has a file in the workspace open, then try again. |
| `rtcbook: no lab named '…' in course-originals/. The labs are: …` | Run **RTC Book: start a lab over** again and type one of the names it lists. |
| `rtcbook: the course's changes can't be added to the workspace. Ask your instructor.` or `rtcbook: the course's files can't be put in the workspace. Ask your instructor.` | Ask your instructor, and show them the message. |
| `rtcbook: say which repository to restore from, …` | Run **RTC Book: get my work from GitHub** again and type your repository's URL. |
| `rtcbook: this workspace already has a Git repository of its own, so there's nothing to restore into.` | Your repository is already in this workspace. To get the work you pushed from another computer, run `git pull` in a terminal in VS Code. |
| `rtcbook: can't log in to GitHub. To try again, run: rtcbook restore …` | Run **RTC Book: get my work from GitHub** again, and log in to GitHub as the terminal says. |
| `rtcbook: using the GitHub account …` | Nothing, if it's your account. If it isn't, run `gh auth logout`, then `gh auth login -w -p https`, in a terminal in VS Code, and log in to your own account. Your pushes use that login. If the task stopped before `rtcbook: restored your work from …`, run **RTC Book: get my work from GitHub** again. |
| `rtcbook: can't reach …. Check the URL and the internet connection, then run: rtcbook restore …` | Check your repository's URL, such as `https://github.com/you/workspace`, and the internet connection. If the line `rtcbook: using the GitHub account …` before it names an account that isn't yours, run `gh auth logout`, then `gh auth login -w -p https`, in a terminal in VS Code, and log in to your own account. Then run **RTC Book: get my work from GitHub** again. |
| `rtcbook: there's nothing in … to restore.` | The repository is empty. Check its URL, and that you pushed your work to it. |
| `rtcbook: can't get your repository's files from …. Check the internet connection, then run: rtcbook restore …` | Check the internet connection, then run **RTC Book: get my work from GitHub** again. |
| `rtcbook: your repository has …, which is the course's file. Delete it from your repository on GitHub, then run: rtcbook restore …` or `rtcbook: your repository has …, which are the course's files. …` | The workspace gets those files and folders from the course, such as the `README.md` that GitHub can add when it makes a repository. On GitHub, delete the ones it names from your repository. Then run **RTC Book: get my work from GitHub** again. Nothing in the workspace was changed. |
| `rtcbook: can't remove …, an unchanged copy of course-originals/…. Close any program using it, then run: rtcbook restore …` | Close any program that has a file in that folder open, then run **RTC Book: get my work from GitHub** again. |
| `rtcbook: these folders have changes that aren't in your repository:` | Your repository has folders of the same names. Move the folders it lists out of the workspace, then run **RTC Book: get my work from GitHub** again. |
| `rtcbook: your repository's files can't be put in the workspace. Ask your instructor.` | Ask your instructor, and show them the message. |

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
| `myrio: the myRIO at … is ready: …, C library …, FPGA opened` | Nothing. The board is ready for the labs. |
| `myrio: the myRIO at … runs …, C library …` | Read the line after it, which says what to do. |
| `myrio: the myRIO at … doesn't have NI's software for the myRIO.` | Install NI's software on the myRIO ([Installing NI's software and firmware](#installing-nis-software-and-firmware)). |
| `myrio: the myRIO at … has C library …, older than the 2.23 the programs are built for.` | Update NI's software on the myRIO ([Installing NI's software and firmware](#installing-nis-software-and-firmware)). |
| `myrio: the myRIO's FPGA didn't open.` | Restart the myRIO, wait 30 seconds, and run **myRIO: check the board** again. If the FPGA still doesn't open, see [Preparing a myRIO](#11-preparing-a-myrio). |

### Messages from a lab program

| Message | What to do |
|---|---|
| `Could not load NiFpga library!` | The myRIO doesn't have NI's software. See [Preparing a myRIO](#11-preparing-a-myrio). |
| `Could not Open FPGA!` | Another program on the myRIO may have its FPGA open. Restart the myRIO, wait 30 seconds, and run the lab again. If the message comes back, see [Preparing a myRIO](#11-preparing-a-myrio). |

### The link's log

Run **D1a: Show Link Log** from the Command Palette, or click the `D1a` item in the status bar when it shows the board's name or `D1a: no board`. The log shows when the board connects and disconnects and why it can't be opened. It also shows what **RTC Book: Get the Workspace** did.

## 10. Removing the setup

### Windows

1. In VS Code's Extensions view, uninstall RTC Book D1a Link and Dev Containers.
2. Close VS Code. In PowerShell, remove the workspace's container, the D1a images, and the Docker volume `rtcbook-config` with your Git settings and GitHub login:

```
docker ps -aq --filter volume=rtcbook-config | ForEach-Object { docker rm -f $_ }; docker images -q ghcr.io/rtc-book/d1a | Sort-Object -Unique | ForEach-Object { docker image rm -f $_ }; docker volume rm rtcbook-config
```

3. To remove the myRIO's driver and its certificate, open PowerShell as administrator and run:

```
(pnputil /enum-drivers | Out-String) -split '\r?\n\s*\r?\n' | Where-Object { $_ -match 'rtcbook-myrio\.inf' } | ForEach-Object { if ($_ -match 'oem\d+\.inf') { pnputil /delete-driver $Matches[0] /uninstall /force } }; Get-ChildItem Cert:\LocalMachine\Root, Cert:\LocalMachine\TrustedPublisher | Where-Object Subject -eq 'CN=RTC Book D1a myRIO driver' | Remove-Item
```

4. Delete the workspace folder, `rtc\T1D1-workspace` in your home folder, after pushing your work to GitHub or copying your own folders from it.

### macOS

1. In VS Code's Extensions view, uninstall RTC Book D1a Link and Dev Containers.
2. Close VS Code. In Terminal, remove the workspace's container, the D1a images, and the Docker volume `rtcbook-config` with your Git settings and GitHub login:

```
docker ps -aq --filter volume=rtcbook-config | xargs -r docker rm -f; docker images -q ghcr.io/rtc-book/d1a | sort -u | xargs -r docker image rm -f; docker volume rm rtcbook-config
```

3. Delete the workspace folder, `rtc/T1D1-workspace` in your home folder, after pushing your work to GitHub or copying your own folders from it.

### Linux

1. In VS Code's Extensions view, uninstall RTC Book D1a Link and Dev Containers.
2. Close VS Code. Remove the workspace's container, the D1a images, the Docker volume `rtcbook-config` with your Git settings and GitHub login, and the permission rule for the board:

```
docker ps -aq --filter volume=rtcbook-config | xargs -r docker rm -f; docker images -q ghcr.io/rtc-book/d1a | sort -u | xargs -r docker image rm -f; docker volume rm rtcbook-config; sudo rm -f /etc/udev/rules.d/70-rtc-book-d1a.rules
```

3. Delete the workspace folder, `~/rtc/T1D1-workspace`, after pushing your work to GitHub or copying your own folders from it.

## 11. Preparing a myRIO

A myRIO needs this once. A myRIO set up for the course's earlier Eclipse tools already has it.

- NI Linux Real-Time with NI's myRIO software from 2017 or later. The lab programs need its C library (glibc 2.23 or later) and NI's FPGA library.
- SSH turned on, for the user `admin`.

The FPGA bitfile needs no setup. The first time a lab runs on a myRIO, `myrio` copies the bitfile from the workspace's `C_Support` folder to `/var/local/natinst/bitfiles` on the board, and the terminal shows `myrio: copying the FPGA bitfile … to the board`. It copies it again if the course updates the bitfile.

### Checking a myRIO

With the workspace open in its container and the myRIO connected, run **Terminal** > **Run Task** > **myRIO: check the board**. The check builds a small program, copies it to the board with the FPGA bitfile, and runs it. The program opens the FPGA and closes it again. When the myRIO is ready, the terminal shows `myrio: the myRIO at … is ready: …, C library …, FPGA opened`, with the board's system and the version of its C library. Otherwise the terminal's last line says what to do ([Messages from myrio](#messages-from-myrio)).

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
