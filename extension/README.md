# RTC Book D1a Link

Connects a myRIO on USB to the D1a development container for *Real-Time Computing*, without NI software. It's part of D1a.2, the development system for target T1a.

The myRIO's USB connection is a network device that macOS has no driver for, and Windows has no driver for without NI's software. This extension runs on your computer, opens the board's USB network device directly, and passes its traffic to the container. In the container, `myrio run` and the debugger reach the board at 172.22.11.2.

## Use

1. Install the extension in VS Code on your computer.
2. Open the D1a workspace and reopen it in its container.
3. Plug in the myRIO's USB cable.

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

Commands, in the Command Palette:

- **D1a: Show Link Log**
- **D1a: Restart USB Link**
- **D1a: Set Up the Board on This Computer**

## Platforms

Tested on macOS on Apple Silicon, and on Windows x64 with NI's driver or with WinUSB installed by Zadig. Installing WinUSB from the status bar, and the packages for macOS on Intel, Windows on Arm64 and Linux (x64 and Arm64), are not yet tested.

## Settings

- `d1aLink.enabled`: connect the board when a D1a container window opens. Default `true`.
- `d1aLink.listenAddresses`: where to listen for the container, on UDP port 3922. The default is 127.0.0.1, plus docker0's address on Linux.

## Icon

The icon is from Wassily Kandinsky's *Circles in a Circle* (1923), which is in the public domain.
