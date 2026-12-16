# RTC Book D1a Link

Connects a myRIO on USB to the D1a development container for *Real-Time Computing*, without NI software, and gets the D1a workspace. It's part of D1a.2, the development system for target T1a.

The myRIO's USB connection is a network device that macOS has no driver for, and Windows has no driver for without NI's software. This extension runs on your computer, opens the board's USB network device directly, and passes its traffic to the container. In the container, `myrio run` and the debugger reach the board at 172.22.11.2.

Installing the extension also installs Dev Containers (by Microsoft).

## Use

1. Install and start Docker Desktop.
2. Install the extension in VS Code on your computer. The setup page, **Set up RTC Book D1a**, opens. To open it later, run **Welcome: Open Walkthrough…** from the Command Palette and choose **Set up RTC Book D1a**.
3. Click **Get the Workspace** on the setup page, or run **RTC Book: Get the Workspace** from the Command Palette. Choose where to put the workspace. The default is `rtc/T1D1-workspace` in your home folder. The workspace opens in its container.
4. Plug in the myRIO's USB cable.

## Get the Workspace

**RTC Book: Get the Workspace**:

1. Checks Docker. If Docker Desktop isn't running on macOS or Windows, it starts it and waits up to 3 minutes for it.
2. Asks where to put the workspace. It warns about a network drive or a folder that OneDrive, iCloud Drive or Dropbox syncs. A folder that already holds the workspace is opened as it is. A folder with other files in it is refused. `.DS_Store`, `Thumbs.db` and `desktop.ini`, which Finder and Windows Explorer add, don't count.
3. Gets the course's `.devcontainer/devcontainer.json` from GitHub, and the development container it names (about 220 MB).
4. Writes `.devcontainer/devcontainer.json` and `.rtcbook/source` into the folder.
5. Opens the folder in its container. When the container starts, `rtcbook` gets the course's files.

## The link

The status bar shows the link's state:

| Status bar | Meaning | What to do |
|---|---|---|
| D1a: *board name* | Connected | Nothing |
| D1a: no board | No myRIO on USB | Plug in the USB cable. After a board restart, wait about 30 seconds. |
| D1a: needs driver | Windows: the board has no driver | Click it to install WinUSB, once per computer. Windows asks for an administrator's permission. |
| D1a: needs permission | Linux: VS Code may not use the board | Click it, once per computer |
| D1a: NI driver | Windows: NI's driver has the board | Nothing: the container uses NI's network adapter |
| D1a: board in use | Another program has the board open | Close that program, then run **D1a: Restart USB Link** |
| D1a: link is in another window | Another VS Code window runs the link | Use that window, or close it and run **D1a: Restart USB Link** |

## Where labs run

Next to the link's item, the status bar shows where labs run and debug. Click it to switch. The development container has the T1a twin, a simulated target system, since D1a.2.6; the item isn't shown with an earlier one.

| Status bar | Meaning |
|---|---|
| Runs on: myRIO | Labs run on the board |
| Runs on: T1a twin, on the theme's warning color | Labs run on the simulated target system, also when a board is connected |

The setting is kept in the workspace. The tasks **RTC Book: use the T1a twin** and **RTC Book: use the myRIO** change the same setting. A program that is already running isn't affected.

## Commands

In the Command Palette:

- **RTC Book: Get the Workspace**
- **RTC Book: Switch Between the myRIO and the T1a Twin**
- **D1a: Show Link Log**
- **D1a: Restart USB Link**
- **D1a: Set Up the Board on This Computer**

## Platforms

Tested on macOS on Apple Silicon, and on Windows x64 with NI's driver or with WinUSB. The packages for macOS on Intel, Windows on Arm64 and Linux (x64 and Arm64) are not yet tested.

## Settings

- `d1aLink.enabled`: connect the board when a D1a container window opens. Default `true`.
- `d1aLink.listenAddresses`: where to listen for the container, on UDP port 3922. The default is 127.0.0.1, plus docker0's address on Linux.
- `rtcbook.workspace.repository`: the GitHub repository that **Get the Workspace** gets the workspace from. Default `https://github.com/rtc-book/T1D1-workspace.git`. Change it only to test another repository.
- `rtcbook.workspace.branch`: its branch. Default `main`.

## Icon

The icon is from Wassily Kandinsky's *Circles in a Circle* (1923), which is in the public domain.
