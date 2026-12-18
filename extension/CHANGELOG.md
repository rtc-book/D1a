# Changes

## 2.15.0

- The development container uses the computer's time zone, so the time a program is built (`__TIME__`), Python's `datetime.now()` and the time in a terminal are the computer's, not UTC. The extension writes the zone to the workspace's `.myrio/timezone`, and the container (D1a.2.15 or later) sets its zone from it.

## 2.6.0

- The status bar shows where labs run, **Runs on: myRIO** or **Runs on: T1a twin**, and a click switches between them. The T1a twin is shown in the theme's warning color. The item appears with the development container D1a.2.6 or later.

## 2.1.0

- The setup page, **Set up RTC Book D1a**, opens after the extension is installed.
- **Choose another folder…** in **Get the Workspace** works in a window that's connected to a container.

## 2.0.5

- **Get the Workspace** accepts a folder that holds only `.DS_Store`, `Thumbs.db` or `desktop.ini`.

## 2.0.4

- The Marketplace summary says what the extension does now: it gets the course workspace, opens it in its development container, and connects the myRIO.

## 2.0.3

- **RTC Book: Get the Workspace** puts the workspace on the computer and opens it in its container, with no git on the computer. It checks Docker and starts Docker Desktop if it isn't running, warns about a network drive or a folder that OneDrive, iCloud Drive or Dropbox syncs, gets the development container, and writes the folder that the container's `rtcbook` completes.
- A setup page, **Set up RTC Book D1a**, with four steps: Docker, Get the Workspace, connect the myRIO, and check the board.
- Dev Containers is installed with the extension.
- The settings `rtcbook.workspace.repository` and `rtcbook.workspace.branch` choose another repository or branch for testing.

## 2.0.2

- Windows: clicking `D1a: needs driver` installs WinUSB for the myRIO, with one administrator prompt, and the link starts. Zadig isn't needed.

## 2.0.1

- Windows: a myRIO with no driver shows `D1a: needs driver`. It showed `D1a: no board`.
- The `D1a: needs driver` message says that installing a driver needs an administrator account, and points to the D1a setup guide.

## 2.0.0

First version, for D1a.2.0.
