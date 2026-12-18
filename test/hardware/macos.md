# macOS check of D1a.2

Checks the student setup in the setup guide, A.3 of the book at [rtcbook.org/d1a-setup](https://rtcbook.org/d1a-setup), on a Mac, from a computer with nothing installed (or with the old setup removed), through to a myRIO connected and running programs. macOS needs no driver for the myRIO.

Follow the guide and this plan together. Write down the result of each numbered step, and the Mac's macOS version and chip (**Apple menu** > **About This Mac**). Steps whose results aren't in the guide's tested list (Get the Workspace, myRIO: check the board, get my work from GitHub, the removal step in Terminal) are new: note anything that differs from the guide.

## Before the run

The run needs the image `ghcr.io/rtc-book/d1a:2.4` that the release `D1a.2.4` published, with the changes this plan checks. Check it before step 1, on any computer with Docker, with the command below. Expected: `*`. If it prints nothing, or Docker can't find the image, the release isn't published yet; wait for it before you start the run. On the computer to be tested, step 2 removes the image again.

```
docker run --rm --pull always ghcr.io/rtc-book/d1a:2.4 git config --system --get-all safe.directory
```

Testers who used the old setup remove it first. These commands are untested. Run them in Terminal.

1. Delete the old `T1D1-workspace` folder (wherever it was cloned, such as `~/rtc/T1D1-workspace`), after copying anything to keep from it.
2. Remove the containers made from the D1a images, then the images. Expected: no error, and `docker image ls ghcr.io/rtc-book/d1a` lists nothing. In Docker Desktop's **Containers** view, you can delete the containers there instead of using the first command.

```
docker ps -aq --filter volume=rtcbook-config | xargs -r docker rm -f; docker ps -aq --filter ancestor=ghcr.io/rtc-book/d1a:edge | xargs -r docker rm -f; docker images -q ghcr.io/rtc-book/d1a | sort -u | xargs -r docker image rm -f
```

3. Note whether RTC Book D1a Link is already installed in VS Code. If it is, uninstall it (and Dev Containers) so step 5 starts clean.

## Install

4. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and [VS Code](https://code.visualstudio.com/) as the guide says ([macOS](https://rtcbook.org/d1a-setup#d1a-macos), steps 1 to 3). Expected: Docker Desktop shows **Engine running**, and VS Code opens.
5. Install the extension from the Marketplace as the guide says (macOS, step 4): in VS Code's Extensions view (**View** > **Extensions**), search for `RTC Book D1a Link` and click **Install**. Expected: the extension installs as **RTC Book D1a Link** by rtc-book; Dev Containers is installed with it; and the setup page **Set up RTC Book D1a** opens.
6. Check the extension's version in the Extensions view. Expected: 2.6.0.
7. Quit Docker Desktop (the whale in the menu bar > **Quit Docker Desktop**). On the setup page, click **Get the Workspace**. Expected: VS Code starts Docker Desktop, waits for it, and Get the Workspace continues without being run again.
8. When it asks where to put the workspace, click **Choose another folder…** and choose a folder in iCloud Drive's Desktop or Documents (with **Desktop & Documents Folders** on in iCloud settings). Expected: a warning that the folder is synced by iCloud Drive, with **Choose Another Folder** and **Use It Anyway**. Click **Choose Another Folder**. Expected: the folder dialog opens again.
9. Choose **Put it in …** (or **Choose another folder…** and a folder that isn't synced). Expected: VS Code gets the development container (about 340 MB), then opens the workspace in its container.
10. When the workspace is open, check the lower-left corner and the terminal. Expected: the corner's text starts with **Dev Container: D1a myRIO**; the terminal shows `rtcbook: getting the course's files from …`, then `rtcbook: copied course-originals/lab0 to lab0, your own copy to work in` for each program in `course-originals`; and the status bar shows `D1a: no board`. In the Explorer, `lab0`, `hello-world`, `sandbox` and the others are at the top of the workspace next to `course-originals`.
11. Run **Terminal** > **Run Task**. Expected: the list has **myRIO: check the board** and **RTC Book: get my work from GitHub**.

## The board

12. Power the myRIO, wait 30 seconds, and connect its USB cable. Expected: within 10 seconds the status bar shows `D1a:` and the board's name, with no driver step.
13. In a terminal in VS Code (in the container), run `myrio usb`. Expected: `myrio: USB link is up (board …)`.
14. Run **Terminal** > **Run Task** > **myRIO: check the board**. Expected: the last line is `myrio: the myRIO at … is ready: …, C library …, FPGA opened`.

## Programs

15. Open `lab0/main.c` and press Cmd-Shift-B. Expected: the terminal shows `myrio: running lab0` and then `Hello World!`, and the T1 board's display shows `Hello World!`. On a board that didn't have the workspace's FPGA bitfile, `myrio: copying the FPGA bitfile NiFpga_MyRio1900Fpga60.lvbitx to the board` comes first; the next run doesn't show it.
16. Open `lab0/main.c` and press F5. Expected: the debugger stops at the start of `main`. Step once and continue. Expected: the T1 board's display shows `Hello World!`. Stop the debugger.
17. Open `sandbox/main.c` and press Cmd-Shift-B. Expected: `myrio: running sandbox on this computer` and `Hello from the sandbox!`. Press F5. Expected: the debugger stops at the start of `main`; continue to the end. Then open `hello-world/main.c` and press Cmd-Shift-B. Expected: `myrio: running hello-world on this computer` and `Here`.
18. Open `debug-demo/main.c`, press F5, and press Stop as soon as the debug toolbar appears. Press F5 again. Expected: the second session stops at the start of `main` in `debug-demo`.
19. Make a program that keeps running. In a terminal in VS Code, run `mkdir counter && cp lab0/main.c lab0/Makefile counter/`. In `counter/main.c`, add the line `#include <unistd.h>` below the other `#include` lines, and replace the line `printf_lcd("\fHello World!\n");` with `for (int i = 0; ; i++) { printf_lcd("\f%d", i); sleep(1); }`. Press Cmd-Shift-B. Expected: the T1 board's display counts up once a second. While it counts, close the run's terminal with the trash icon. Expected: the count stops within a few seconds, and the next Cmd-Shift-B in `counter/main.c` starts it again from 0. Press Ctrl-C in its terminal. Expected: `myrio: counter stopped (Ctrl-C)`, and the count stops.
20. Unplug the USB cable, wait 5 seconds, and plug it in. Expected: the status bar shows `D1a: no board`, then the board's name. Open `lab0/main.c` and press Cmd-Shift-B. Expected: `Hello World!`.
21. Copy the link's log (**D1a: Show Link Log**).

## The course's files

22. Open `course-originals/lab0/main.c` in the editor and try to type in it. Expected: the editor is read-only and says so. Do the same in `T1` and `C_Support`. Then edit `lab0/main.c`. Expected: the edit is kept.
23. In a terminal in VS Code (in the container), follow the book's Git appendix ([rtcbook.org/qa](https://rtcbook.org/qa), [rtcbook.org/5i](https://rtcbook.org/5i)): run `git init`, `git add -A`, and `git status`. Expected: the files to be committed are in the student's folders (`lab0`, and any others they have) and not in `course-originals/`, `C_Support/`, `T1/`, `.vscode/`, `.devcontainer/`, `.rtcbook/` or `.myrio/`.
24. In the same terminal, run `git config --show-origin core.excludesFile` and write down the whole output. Expected: one line, `file:/opt/d1a/git/workspace.gitconfig`, a tab, then `/opt/d1a/git/workspace-excludes`. If another line is printed (for example from `.gitconfig` in the home folder, which Dev Containers copies in from the computer), record it. The last line printed is the one in effect; a different file or value there means the course's folders aren't ignored.
25. Open VS Code's Source Control view. Expected: it lists the same files, and shows no "dubious ownership" message. Run `git commit -m "First commit"` in the terminal. Expected: it commits (if Git asks who you are, set `user.name` and `user.email` with `git config --global`, and note that it asked).
26. Run `gh auth login` and follow its prompts (GitHub.com, HTTPS, log in with a web browser). Expected: `gh auth status` shows you logged in.
27. Run `gh repo create workspace --private --source . --push` (a scratch repository; delete it at the end). Expected: the repository is created and the commit is pushed. Note its URL.
28. Click **Dev Container: D1a myRIO** in the lower-left corner of the window and choose **Rebuild Container**. Expected: the workspace opens again in its container, with `rtcbook: the workspace is up to date`, and `gh auth status` still shows the login.
29. In a terminal in VS Code, run `git config --global --show-origin user.name`. Expected: it prints the name Git used for the commit in step 25. Write down the file it names.

## Getting the workspace again

30. Open a new window (**File** > **New Window**), and close the workspace's window. In the new window, run **RTC Book: Get the Workspace** and click **Put it in …** (or **Choose another folder…** and the folder chosen in step 9). Expected: VS Code opens the workspace in its container, and the terminal shows `rtcbook: the workspace is up to date`. In a terminal in VS Code, `git status` shows a clean working tree, and `git log --oneline` shows the first commit.
31. Run **RTC Book: Get the Workspace**, click **Choose another folder…**, and make and choose a new folder, `rtc-bootstrap` in your home folder. As soon as the new window shows "Starting Dev Container", close that window. In Terminal, run `ls -a ~/rtc-bootstrap/T1D1-workspace`. Expected: it lists `.devcontainer` and `.rtcbook`, and no `course-originals`. If `course-originals` is there, the start had finished; delete `rtc-bootstrap` and do this step again.
32. Run **RTC Book: Get the Workspace** again, click **Choose another folder…**, and choose `rtc-bootstrap`. Expected: no message that the folder has other files in it. VS Code opens `rtc-bootstrap/T1D1-workspace` in its container, and the terminal shows `rtcbook: getting the course's files from …`, then `rtcbook: copied course-originals/lab0 to lab0, your own copy to work in` for each program. Close that window.

## Restore

33. In the first workspace's window, in a terminal in VS Code, run `gh auth logout`, and answer yes if it asks. Expected: `gh auth status` says you aren't logged in to GitHub.
34. On github.com, open the scratch repository, click **Add file** > **Create new file**, name the file `README.md`, type a line in it, and click **Commit changes**. Expected: the repository lists `README.md` next to `lab0`.
35. Run **RTC Book: Get the Workspace**, click **Choose another folder…**, and make and choose a new folder whose name has a space and an accent, `rtc José` in your home folder (`~/rtc José`). Expected: VS Code opens `rtc José/T1D1-workspace` in its container, the terminal shows `rtcbook: getting the course's files from …`, then `rtcbook: copied course-originals/lab0 to lab0, your own copy to work in` for each program, and the first window's workspace is unchanged.
36. In that window, open `lab0/main.c` and run **Terminal** > **Run Task** > **myRIO: build**. Expected: the build finishes without an error.
37. Run **Terminal** > **Run Task** > **RTC Book: get my work from GitHub**, and type the scratch repository's URL. Expected: the terminal asks you to log in to GitHub. Log in as it says. Then the terminal shows `rtcbook: using the GitHub account …` with your account's name, and `rtcbook: your repository has README.md, which is the course's file. Delete it from your repository on GitHub, then run: rtcbook restore …`. In a terminal in VS Code, `ls -a` lists no `.git`, and `lab0` is still there.
38. On github.com, open `README.md` in the scratch repository, click **…** > **Delete file**, and click **Commit changes**. Run **RTC Book: get my work from GitHub** again with the same URL. Expected: no login this time. The terminal shows `rtcbook: using the GitHub account …`, then `rtcbook: restored your work from …`. `lab0` (with the edit from step 22) and any other folders of the student's are back, and `git status` shows a clean working tree.

## Updates

Not tested in this plan unless the course has changed since the workspace was made. If it has, run **RTC Book: update the workspace**. Expected: `rtcbook: updated the workspace with the course's changes`, and the student's folders are unchanged.

## Python

P1. In a newly created container (the first open after Get the Workspace, without reloading the window), open `course-originals/python-example/root_locus.py`. Expected: the status bar shows Python 3.11.2. Click **Run Cell** above the first cell. Expected: the Interactive Window opens beside the editor and shows `python (Python 3.11.2)` at its top, with no request to choose a kernel or to reload the window. If it asks for a kernel, or nothing runs, record that and what reloading the window changes.

P2. Run the other two cells. Expected: a root locus with a toolbar under it. Click a point on the upper branch. Expected: the title shows `Clicked at: …`, a gain and a damping ratio, and squares mark the closed-loop poles. Record whether the whole title is readable with the Interactive Window beside the editor.

P3. In a terminal in VS Code, run `python -c "import rtcbook; print(rtcbook.parameters('T1a').J)"`. Expected: `1.1e-05`.

P4. In the same terminal, run `pip install sympy`, then `python -c "import sympy"`. Expected: no error.

## Removing the setup

39. Delete the scratch repository first, while the GitHub login still exists: on github.com, open the repository, **Settings** > **Delete this repository**. Then follow the guide's [Removing the setup](https://rtcbook.org/d1a-setup#d1a-removing) for this computer, and delete the other workspace folders, `rtc-bootstrap` and `rtc José` in your home folder. Expected: each command finishes without an error, and `docker ps -a`, `docker images` and `docker volume ls` don't list the container, `ghcr.io/rtc-book/d1a` or `rtcbook-config`.

Note any security or firewall prompt, the text of any error, and how long the first image download took.

## Runs

2026-12-13, a MacBook with macOS 26.5 and an Apple M5 Pro, release D1a.2.0 (extension 2.0.5), then D1a.2.1 (extension 2.1.0) from step 31:

- Step 5: the setup page didn't open after the install from the Marketplace. It opened from VS Code's Welcome page. Extension 2.1.0 opens it after the install.
- Step 10: the corner's text was **Dev Container: D1a myRIO @ desktop-linux**. Dev Containers adds the Docker context's name. The guide now says the text starts with **Dev Container: D1a myRIO**.
- Step 20: the link log showed `board disconnected: transferIn error: Unknown(3758097133)` when the cable was unplugged, then `connected to SMU1` and the DHCP lines 15 seconds later.
- Step 26: `gh auth login` didn't ask whether to authenticate Git, because the `~/.gitconfig` that Dev Containers copied in already names gh as Git's credential helper. The book now says to enter `Y` if it asks.
- Step 27: `gh repo create` made the repository, and the push failed with `git@github.com: Permission denied (publickey)`. The copied `~/.gitconfig` rewrites `https://github.com/` to SSH. Image 2.1 keeps GitHub's https addresses in the workspace's repository: after a rebuild with it, `git push` pushed to `https://github.com/…`. Before the push, Git printed `/opt/homebrew/bin/gh auth git-credential get: 1: /opt/homebrew/bin/gh: not found`, and a `store` line like it after. These come from the credential helper in the copied `~/.gitconfig`.
- Steps 31, 32 and 35 with extension 2.0.5: **Choose another folder…** in the workspace's window gave "Please enter a path that exists". With 2.1.0 they passed.
- Every other step passed.
