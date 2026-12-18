# Windows check of D1a.2

Checks the student setup in the setup guide, A.3 of the book at [rtcbook.org/d1a-setup](https://rtcbook.org/d1a-setup), on Windows, from a computer with nothing installed (or with the old setup removed), through to a myRIO connected and running programs: first with no driver, then with WinUSB installed from the status bar, or with NI's driver. Installing Docker Desktop and a driver needs an administrator account. On a lab computer, ask the computer's administrator.

Follow the guide and this plan together. Write down the result of each numbered step, and the Windows version (**Settings** > **System** > **About**: edition, version, and x64 or Arm64). Steps whose results aren't in the guide's tested list (Get the Workspace, myRIO: check the board, get my work from GitHub, the removal step in PowerShell) are new: note anything that differs from the guide.

## Before the run

The run needs the image `ghcr.io/rtc-book/d1a:2.4` that the release `D1a.2.4` published, with the changes this plan checks. Check it before step 1, on any computer with Docker, with the command below. Expected: `*`. If it prints nothing, or Docker can't find the image, the release isn't published yet; wait for it before you start the run. On the computer to be tested, step 2 removes the image again.

```
docker run --rm --pull always ghcr.io/rtc-book/d1a:2.4 git config --system --get-all safe.directory
```

Testers who used the old setup remove it first. These commands are untested. Run them in PowerShell.

1. Delete the old `T1D1-workspace` folder (wherever it was cloned, such as `C:\rtc\T1D1-workspace`), after copying anything to keep from it.
2. Remove the containers made from the D1a images, then the images. Expected: no error, and `docker image ls ghcr.io/rtc-book/d1a` lists nothing.

```
docker ps -aq --filter volume=rtcbook-config | ForEach-Object { docker rm -f $_ }; docker ps -aq --filter ancestor=ghcr.io/rtc-book/d1a:edge | ForEach-Object { docker rm -f $_ }; docker images -q ghcr.io/rtc-book/d1a | Sort-Object -Unique | ForEach-Object { docker image rm -f $_ }
```

3. Note whether RTC Book D1a Link is already installed in VS Code. If it is, uninstall it (and Dev Containers) so step 5 starts clean.

## Install

4. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and [VS Code](https://code.visualstudio.com/) as the guide says ([Windows](https://rtcbook.org/d1a-setup#d1a-windows), steps 1 to 3). Expected: Docker Desktop shows **Engine running**, and VS Code opens. Git for Windows isn't needed.
5. Install the extension from the Marketplace as the guide says (Windows, step 4): in VS Code's Extensions view (**View** > **Extensions**), search for `RTC Book D1a Link` and click **Install**. Expected: the extension installs as **RTC Book D1a Link** by rtc-book; Dev Containers is installed with it; and the setup page **Set up RTC Book D1a** opens.
6. Check the extension's version in the Extensions view. Expected: 2.6.0.
7. Quit Docker Desktop (right-click the whale in the notification area > **Quit Docker Desktop**). On the setup page, click **Get the Workspace**. Expected: VS Code says it is starting Docker Desktop, Docker Desktop starts, and Get the Workspace continues without being run again.
8. When it asks where to put the workspace, click **Choose another folder…** and choose a folder in OneDrive (a folder under `OneDrive`, or Documents or Desktop when OneDrive backs them up). Expected: a warning that the folder is synced by OneDrive, with **Choose Another Folder** and **Use It Anyway**. Click **Choose Another Folder**. Expected: the folder dialog opens again.
9. If the computer has a mapped network drive, choose a folder on it. Expected: a warning that the folder is on a network drive, with **Choose Another Folder** and **Use It Anyway**. Click **Choose Another Folder**. If there's no network drive, write "no network drive" and go on.
10. Choose **Put it in …** (or **Choose another folder…** and a folder on the computer's own disk). Expected: VS Code gets the development container (about 340 MB), then opens the workspace in its container. If VS Code offers to install Docker in WSL, decline.
11. When the workspace is open, check the lower-left corner and the terminal. Expected: the corner's text starts with **Dev Container: D1a myRIO**; the terminal shows `rtcbook: getting the course's files from …`, then `rtcbook: copied course-originals/lab0 to lab0, your own copy to work in` for each program in `course-originals`; and the status bar shows `D1a: no board`. In the Explorer, `lab0`, `hello-world`, `sandbox` and the others are at the top of the workspace next to `course-originals`.
12. Run **Terminal** > **Run Task**. Expected: the list has **myRIO: check the board** and **RTC Book: get my work from GitHub**.

## Without a driver

Use a computer where Device Manager lists the myRIO under **Other devices** once it's connected.

13. Power the myRIO, wait 30 seconds, and connect its USB cable. Expected: within 10 seconds the status bar shows `D1a: needs driver`.
14. Run **D1a: Show Link Log** from the Command Palette and copy the log. Expected: `found the board but can't open it: Windows has no driver for the myRIO`.
15. In a terminal in VS Code (in the container), run `myrio usb`. Expected: `myrio: the board needs setup on this computer. …`

## With WinUSB from the status bar

16. Click `D1a: needs driver`. Expected: Windows asks whether to allow Windows PowerShell to make changes. Click **Yes**, or enter an administrator's name and password. Within a few seconds VS Code says "The myRIO's driver is installed", and the status bar shows `D1a:` and the board's name.
17. Copy the link's log (**D1a: Show Link Log**). Expected: `driver install: the myRIO now uses WinUSB`.
18. In the container's terminal, run `myrio usb`. Expected: `myrio: USB link is up (board …)`.
19. Run **Terminal** > **Run Task** > **myRIO: check the board**. Expected: the last line is `myrio: the myRIO at … is ready: …, C library …, FPGA opened`.

To test the install again, remove the driver with the PowerShell command in the setup guide's "Removing the setup" (step 3), then unplug the board and plug it in. On a computer where a driver was installed by another tool, uninstall the device in Device Manager with **Attempt to remove the driver for this device** checked. If the driver comes back, list the other tool's packages (provider `libwdi`) with `pnputil /enum-drivers | Select-String -Context 2,3 libwdi` and remove the myRIO's with `pnputil /delete-driver oemNN.inf /uninstall /force`.

## Or with NI's driver

On a computer with NI's software for the myRIO, do these instead of steps 16 to 19.

- 16n. Connect the myRIO. Expected: the status bar shows `D1a: NI driver`.
- 17n. In the container's terminal, run `myrio usb`. Expected: `myrio: NI's driver is connected to the board, so its network adapter is used.`
- 18n. Run **Terminal** > **Run Task** > **myRIO: check the board**. Expected: the last line is `myrio: the myRIO at … is ready: …, C library …, FPGA opened`.

## Programs

20. Open `lab0/main.c` and press Ctrl-Shift-B. Expected: the terminal shows `myrio: running lab0` and then `Hello World!`, and the T1 board's display shows `Hello World!`. On a board that didn't have the workspace's FPGA bitfile, `myrio: copying the FPGA bitfile NiFpga_MyRio1900Fpga60.lvbitx to the board` comes first; the next run doesn't show it.
21. Open `lab0/main.c` and press F5. Expected: the debugger stops at the start of `main`. Step once and continue. Expected: the T1 board's display shows `Hello World!`. Stop the debugger.
22. Open `sandbox/main.c` and press Ctrl-Shift-B. Expected: `myrio: running sandbox on this computer` and `Hello from the sandbox!`. Press F5. Expected: the debugger stops at the start of `main`; continue to the end. Then open `hello-world/main.c` and press Ctrl-Shift-B. Expected: `myrio: running hello-world on this computer` and `Here`.
23. Open `debug-demo/main.c`, press F5, and press Stop as soon as the debug toolbar appears. Press F5 again. Expected: the second session stops at the start of `main` in `debug-demo`.
24. Make a program that keeps running. In a terminal in VS Code, run `mkdir counter && cp lab0/main.c lab0/Makefile counter/`. In `counter/main.c`, add the line `#include <unistd.h>` below the other `#include` lines, and replace the line `printf_lcd("\fHello World!\n");` with `for (int i = 0; ; i++) { printf_lcd("\f%d", i); sleep(1); }`. Press Ctrl-Shift-B. Expected: the T1 board's display counts up once a second. While it counts, close the run's terminal with the trash icon. Expected: the count stops within a few seconds, and the next Ctrl-Shift-B in `counter/main.c` starts it again from 0. Press Ctrl-C in its terminal. Expected: `myrio: counter stopped (Ctrl-C)`, and the count stops.
25. Unplug the USB cable, wait 5 seconds, and plug it in. Expected: the status bar shows `D1a: no board`, then the board's name (or `D1a: NI driver`). Open `lab0/main.c` and press Ctrl-Shift-B. Expected: `Hello World!`.
26. Copy the link's log (**D1a: Show Link Log**).

## The course's files

27. Open `course-originals/lab0/main.c` in the editor and try to type in it. Expected: the editor is read-only and says so. Do the same in `T1` and `C_Support`. Then edit `lab0/main.c`. Expected: the edit is kept.
28. In a terminal in VS Code (in the container), follow the book's Git appendix ([rtcbook.org/qa](https://rtcbook.org/qa), [rtcbook.org/5i](https://rtcbook.org/5i)): run `git init`, `git add -A`, and `git status`. Expected: the files to be committed are in the student's folders (`lab0`, and any others they have) and not in `course-originals/`, `C_Support/`, `T1/`, `.vscode/`, `.devcontainer/`, `.rtcbook/` or `.myrio/`.
29. In the same terminal, run `git config --show-origin core.excludesFile` and write down the whole output. Expected: one line, `file:/opt/d1a/git/workspace.gitconfig`, a tab, then `/opt/d1a/git/workspace-excludes`. If another line is printed (for example from `.gitconfig` in the home folder, which Dev Containers copies in from the computer), record it. The last line printed is the one in effect; a different file or value there means the course's folders aren't ignored.
30. Open VS Code's Source Control view. Expected: it lists the same files, and shows no "dubious ownership" message. Run `git commit -m "First commit"` in the terminal. Expected: it commits (if Git asks who you are, set `user.name` and `user.email` with `git config --global`, and note that it asked).
31. Run `gh auth login` and follow its prompts (GitHub.com, HTTPS, log in with a web browser). Expected: `gh auth status` shows you logged in.
32. Run `gh repo create workspace --private --source . --push` (a scratch repository; delete it at the end). Expected: the repository is created and the commit is pushed. Note its URL.
33. Click **Dev Container: D1a myRIO** in the lower-left corner of the window and choose **Rebuild Container**. Expected: the workspace opens again in its container, with `rtcbook: the workspace is up to date`, and `gh auth status` still shows the login.
34. In a terminal in VS Code, run `git config --global --show-origin user.name`. Expected: it prints the name Git used for the commit in step 30. Write down the file it names.

## Getting the workspace again

35. Open a new window (**File** > **New Window**), and close the workspace's window. In the new window, run **RTC Book: Get the Workspace** and click **Put it in …** (or **Choose another folder…** and the folder chosen in step 10). Expected: VS Code opens the workspace in its container, and the terminal shows `rtcbook: the workspace is up to date`. In a terminal in VS Code, `git status` shows a clean working tree, and `git log --oneline` shows the first commit.
36. Run **RTC Book: Get the Workspace**, click **Choose another folder…**, and make and choose a new folder, `rtc-bootstrap` in your home folder. As soon as the new window shows "Starting Dev Container", close that window. In File Explorer, open `rtc-bootstrap\T1D1-workspace`. Expected: it has `.devcontainer` and `.rtcbook`, and no `course-originals`. If `course-originals` is there, the start had finished; delete `rtc-bootstrap` and do this step again.
37. Run **RTC Book: Get the Workspace** again, click **Choose another folder…**, and choose `rtc-bootstrap`. Expected: no message that the folder has other files in it. VS Code opens `rtc-bootstrap\T1D1-workspace` in its container, and the terminal shows `rtcbook: getting the course's files from …`, then `rtcbook: copied course-originals/lab0 to lab0, your own copy to work in` for each program. Close that window.

## Restore

38. In the first workspace's window, in a terminal in VS Code, run `gh auth logout`, and answer yes if it asks. Expected: `gh auth status` says you aren't logged in to GitHub.
39. On github.com, open the scratch repository, click **Add file** > **Create new file**, name the file `README.md`, type a line in it, and click **Commit changes**. Expected: the repository lists `README.md` next to `lab0`.
40. Run **RTC Book: Get the Workspace**, click **Choose another folder…**, and make and choose a new folder whose name has a space and an accent, `rtc José` in your home folder (`C:\Users\<name>\rtc José`). Expected: VS Code opens `rtc José\T1D1-workspace` in its container, the terminal shows `rtcbook: getting the course's files from …`, then `rtcbook: copied course-originals/lab0 to lab0, your own copy to work in` for each program, and the first window's workspace is unchanged.
41. In that window, open `lab0/main.c` and run **Terminal** > **Run Task** > **myRIO: build**. Expected: the build finishes without an error.
42. Run **Terminal** > **Run Task** > **RTC Book: get my work from GitHub**, and type the scratch repository's URL. Expected: the terminal asks you to log in to GitHub. Log in as it says. Then the terminal shows `rtcbook: using the GitHub account …` with your account's name, and `rtcbook: your repository has README.md, which is the course's file. Delete it from your repository on GitHub, then run: rtcbook restore …`. In a terminal in VS Code, `ls -a` lists no `.git`, and `lab0` is still there.
43. On github.com, open `README.md` in the scratch repository, click **…** > **Delete file**, and click **Commit changes**. Run **RTC Book: get my work from GitHub** again with the same URL. Expected: no login this time. The terminal shows `rtcbook: using the GitHub account …`, then `rtcbook: restored your work from …`. `lab0` (with the edit from step 27) and any other folders of the student's are back, and `git status` shows a clean working tree.

## Updates

Not tested in this plan unless the course has changed since the workspace was made. If it has, run **RTC Book: update the workspace**. Expected: `rtcbook: updated the workspace with the course's changes`, and the student's folders are unchanged.

## Python

P1. In a newly created container (the first open after Get the Workspace, without reloading the window), open `course-originals/python-example/root_locus.py`. Expected: the status bar shows Python 3.11.2. Click **Run Cell** above the first cell. Expected: the Interactive Window opens beside the editor and shows `python (Python 3.11.2)` at its top, with no request to choose a kernel or to reload the window. If it asks for a kernel, or nothing runs, record that and what reloading the window changes.

P2. Run the other two cells. Expected: a root locus with a toolbar under it. Click a point on the upper branch. Expected: the title shows `Clicked at: …`, a gain and a damping ratio, and squares mark the closed-loop poles. Record whether the whole title is readable with the Interactive Window beside the editor.

P3. In a terminal in VS Code, run `python -c "import rtcbook; print(rtcbook.parameters('T1a').J)"`. Expected: `1.1e-05`.

P4. In the same terminal, run `pip install sympy`, then `python -c "import sympy"`. Expected: no error.

## Profiles

44. On a computer whose accounts use a roaming profile, before step 4, sign out and sign in again, and write down how long each took.
45. After the workspace exists (after the steps above, with the image and containers present), sign out and sign in again, and write down how long each took. Expected: no longer than 44 by more than a few seconds, and the sign-out doesn't hang on saving the profile. Skip this step on a computer without a roaming profile.

## Removing the setup

46. Delete the scratch repository first, while the GitHub login still exists: on github.com, open the repository, **Settings** > **Delete this repository**. Then follow the guide's [Removing the setup](https://rtcbook.org/d1a-setup#d1a-removing) for this computer, and delete the other workspace folders, `rtc-bootstrap` and `rtc José` in your home folder. Expected: each command finishes without an error, and `docker ps -a`, `docker images` and `docker volume ls` don't list the container, `ghcr.io/rtc-book/d1a` or `rtcbook-config`.

Note any security or firewall prompt, the text of any error, and how long the first image download took.

If the status bar shows `D1a: link failed`, copy the link's log and the output of this PowerShell command, which lists the UDP ports Windows reserves (the link uses 3922):

```
netsh int ipv4 show excludedportrange protocol=udp
```

## Runs

The runs before 2026-12-12 followed an earlier version of this plan, so their step numbers are that version's.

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

2026-12-14, a lab computer with an Intel Core i5-10400 (x64), release D1a.2.3 (image `2.3`, extension 2.1.0), D1a.2 setup guide (Get the Workspace, `course-originals`):

- Step 8: OneDrive isn't set up on this computer, so the step wasn't run.
- Step 9: the warning for a network drive appeared, and **Choose Another Folder** worked.
- Step 10: the suggested folder was in `C:\Users\TEMP.…`, a temporary Windows profile, which Windows deletes when the user signs out.
- The link connected to the board at first. While the workspace was being set up, it lost the board three times with `transferIn error: Stall` and connected again. After the third time it reported that Windows has no driver for the myRIO.
- Step 16: the driver was installed (`pnputil` added the package and installed it on the myRIO), and the link connected.
- When the link started, its log had about 150 lines `DHCP offer: board smu4 is 172.22.11.2` within 2 seconds, then one `DHCP ack`.
- Step 30: `git status` gave `fatal: detected dubious ownership in repository at '/workspaces/T1D1-workspace'`. After `git config --global --add safe.directory /workspaces/T1D1-workspace` it worked. In the container, the workspace's files on Windows belong to another user. Dev Containers adds the folder to `safe.directory` only when the folder has a `.git` when the container is set up, and when the folder's owner in Windows is the signed-in user.
- `gh auth login` didn't ask whether to authenticate Git, and `gh repo create … --push` pushed over https.
- Every other step passed.
