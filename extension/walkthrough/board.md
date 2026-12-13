# Connect the myRIO

1. Open the workspace in its container. The status bar shows the link only in that window.
2. Connect the myRIO's power supply and wait 30 seconds for it to start.
3. Connect its USB cable to the computer.

The status bar at the bottom of the window shows `D1a:` and the board's name.

## Windows: the driver

The first time on a computer, the status bar shows `D1a: needs driver`.

1. Click `D1a: needs driver`.
2. Windows asks whether to allow Windows PowerShell to make changes. Click **Yes**, or enter an administrator's name and password.

Within a few seconds VS Code says "The myRIO's driver is installed.", and the status bar shows `D1a:` and the board's name. If the computer has NI's software for the myRIO, the status bar shows `D1a: NI driver` instead, and nothing needs installing.

## Linux: permission (not yet tested)

The first time on a computer, the status bar shows `D1a: needs permission`. Click it, and type your password when Linux asks for it. If the status bar doesn't show the board's name within a few seconds, unplug the USB cable and plug it in again.

## Other messages

| Status bar | What to do |
|---|---|
| `D1a: no board` | Check that the myRIO is on and its USB cable is plugged in. After the board restarts, wait about 30 seconds. |
| `D1a: board in use` | Close the other program that has the myRIO open, then run **D1a: Restart USB Link**. |
| `D1a: link is in another window` | Use that window, or close it and run **D1a: Restart USB Link** here. |
