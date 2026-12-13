# D1a.2 student setup: design

Date: 2026-12-12. Builds on `2026-12-06-d1a-2-design.md`.

## Intent

A student setting up and using D1a.2 with a T1a kit should meet as little friction as possible. This comes from Joe and Cameron's review of the setup guide, and Rico's decisions of 2026-12-12.

## Goals

- **One place.** The guide is on rtcbook.org, in the book's A.3, next to the T1a setup in A.1. It keeps three things apart: what's done once per kit, what's done once per computer, and what's done each time.
- **One set of steps per OS.** The computer setup shows Windows, macOS and Linux tabs, with Windows first.
- **Nothing extra on the student's computer.** No git, terminal command or ZIP file is needed. The computer setup is Docker Desktop, VS Code, one extension and one button.
- **Automatic updates.** The course's updates reach students without any git skills.
- **The book's Git appendix works as written.** The workspace's own Git repository belongs to the student.
- **One check of the board.** It covers the link, SSH, NI's software and the FPGA bitfile.
- **The Windows-only hardware steps sit together,** done once per kit: NI MAX for the myRIO and ESCON Studio for the amplifier.

## Non-goals

- Installing NI's myRIO software or firmware without NI MAX. NI's package feeds over the USB link might work, but that's a separate research item.
- Configuring the ESCON amplifier without ESCON Studio.
- Testing Linux and Intel Macs. They stay marked untested.
- Supporting D1a.1.

## Anti-goals

- Touching the student's own Git repository or lab folders without asking.
- A setup step that fails without saying why, as when Docker Desktop isn't running.
- Asking students to choose something they can't judge, such as a branch or a repository URL.

## Constraints

- The book repository (`rtc-book/real-time-computing-parody`, private) is built with parody.
  - Parody's Lua filter supports `::: {.tabset}` with `::: {.tab title="…"}` children. No chapter uses it yet.
  - The book's `D1a.2` branch is local and unpushed.
- `rtc-book/T1D1-workspace` and `rtc-book/D1a` are public, and in both, `main` is an ancestor of `D1a.2`.
  - D1a's workflows publish `:edge` and run on pushes to `D1a.2`. Release tags are `D1a.2.*`.
- The extension is `ui`-kind and activates `onStartupFinished`.
  - A Marketplace publish needs Rico's explicit OK.
- Lab computers bring three problems:
  - an administrator only once, for Docker Desktop and the driver;
  - home drives on the network (`H:`);
  - OneDrive or iCloud syncing Desktop and Documents.
- `rtcbook` and `myrio` run in the container. `rtcbook` uses git there.
- The book's lab paths (`lab3/main.c`) stay as they are.
- Joe and Cameron, the testers, set up again with the new button, since that's what they test. Before that they remove their old workspace and the cached `:edge` image. No special handling for old `D1a.2` clones. (My call.)
- During testing, the workspace names `ghcr.io/rtc-book/d1a:edge`. At the `D1a.2.0` release it changes to `:2`, as `docs/release.md` says. The extension stays at version 2.0.x, which the publish job ties to the tag `D1a.2.0`, so this work ships it as 2.0.3.
- The site deploys from a `v*` tag in the book repository. Deploying needs Rico's OK. Until the site is live, D1a's `docs/setup.md` stays the full guide, so the links don't go in a circle.

## Approaches

Rico chose the recommended option for each of the four decisions on 2026-12-12:

1. **Where the guide lives.** On the site, with OS tabs. The other options were to keep the GitHub README, or to split it (the site for setup, GitHub for reference).
2. **How students get the workspace.** A button in the extension, with the course's repository hidden inside the workspace. The other options were `git clone` with the course repository moved aside later, or `git clone` as now with a rewritten Git appendix. The button removes git from the student's computer, which Rico wanted ("do away with the git part altogether").
3. **Branches.** `D1a.2` becomes `main` now in both repositories, and the old `main` is kept as the branch `D1a.1`.
4. **The course's programs folder.** `labs/` becomes `course-originals/`, and its files are read-only in VS Code.

## Design

### What the student does

**A.3 "Setting up a D1a development system" on rtcbook.org** (`rtcbook.org/d1a-setup`):

1. **What you need.** This lists the computer, the kit and an internet connection. The course's kits are prepared. A kit of your own is prepared once, as A.1 describes; that needs a Windows computer.
2. **Set up your computer (once).** Three tabs: Windows, macOS and Linux.
   - **Windows:**
     1. Install Docker Desktop. It needs an administrator account and a restart. Start it, and wait until it shows Engine running.
     2. Install VS Code.
     3. Install the RTC Book D1a Link extension. Dev Containers comes with it.
     4. Click **Get the workspace** on the setup page that opens. It is also in the Command Palette. The workspace opens in its container.
     5. Connect the myRIO, click `D1a: needs driver`, and click **Yes**.
     6. Run the task **myRIO: check the board**.
   - **macOS:** the same steps, without the driver.
   - **Linux** (untested): Docker Engine and the `docker` group, VS Code, the extension, **Get the workspace**, `D1a: needs permission`, and the check.
3. **Each time you work.**
   1. Open VS Code, which opens the workspace in its container.
   2. Connect the board.
   3. Open your lab's file, then build, run or debug.
   4. When you finish, push your work to your GitHub repository (from the Git appendix).
   - Some lab computers don't keep files between sessions; it varies (Rico, 2026-12-12). For those, the guide has a short path: on that computer, each session starts with **Get the workspace** and `rtcbook restore` with your repository's URL, and ends with a push.
4. **Your lab folders and updates.**
5. **Reference:** build, run and debug; Wi-Fi; troubleshooting; and removing the setup.

**A.1 "Setting up a T1a target system"** becomes the once-per-kit preparation:

- **The myRIO:** NI MAX, for its firmware, NI's software and SSH. Windows only.
- **The amplifier:** ESCON Studio, as now. Windows only.
- **The keypad and the EM board,** as now.
- **Checking the kit,** with `myrio check`.

An opening paragraph says that both Windows steps can be done in one sitting on one Windows computer with an administrator account, and that the course's kits are already prepared.

### The extension (2.0.3)

- **Dev Containers comes with it.** `extensionDependencies: ["ms-vscode-remote.remote-containers"]`.
- **The setup page.** The command **RTC Book: Get the workspace**, plus a walkthrough that holds it. The walkthrough opens when the extension is installed, and its steps are Docker, Get the workspace, Connect the myRIO, and Check the board.
- **What Get the workspace does:**
  1. **Checks Docker.**
     - No `docker` command: it says to install Docker and links to the download.
     - Docker installed but not running on macOS or Windows: it starts Docker Desktop and waits with a progress message until the engine answers.
     - On Linux: it says how to start the Docker service.
  2. **Picks the folder.** The default is `rtc/T1D1-workspace` in the home folder, Node's `os.homedir()`. On Windows that's the profile folder (`USERPROFILE`, `C:\Users\…`), which is on the local disk even when the network gives the user a home drive such as `H:`. **Choose another folder** is also offered.
     - **Roaming profiles (Windows):** the profile folder is a local copy that Windows copies to a server at sign-out and back at sign-in. The workspace is about 12 MB, including the course's shallow repository, so it travels with the student between lab computers at little cost. That makes the home folder a good place for it there. To check on one of the lab computers during the run-through: sign-in and sign-out times, and the profile's size limit.
     - It warns, and offers to choose again, for a network drive, a folder OneDrive syncs, or a folder iCloud Drive syncs.
     - A folder that already holds the workspace is just opened.
     - Any other folder that isn't empty is refused.
  3. **Pulls the image** named in that file, so a new setup never uses an old cached image.
  4. **Writes two files:**
     - The course's `.devcontainer/devcontainer.json`, fetched from the course repository's raw URL for the branch. If the fetch fails, the extension says to check the internet connection; the course couldn't be reached either.
     - `.rtcbook/source`, which names the repository and the branch.
  5. **Opens the folder in its container.** If the extension can't do that directly, it opens the folder, and VS Code offers **Reopen in Container**.
- **Settings for testers:** `rtcbook.workspace.repository` and `rtcbook.workspace.branch`. The defaults are `https://github.com/rtc-book/T1D1-workspace.git` and `main`.

### `rtcbook`: the course's repository inside the workspace

- **Where it lives.** The course's repository is `.rtcbook/course.git`, with the workspace folder as its work tree. Every git call passes `--git-dir`, `--work-tree` and `-c safe.directory`.
  - Its URL and branch come from `.rtcbook/source`. The default is `main` of `rtc-book/T1D1-workspace`.
  - VS Code's Source Control doesn't show this repository.
- **The first start** has three cases:
  1. **No course repository and no `.git`.** This is the extension's new folder or a ZIP. `rtcbook` makes the course repository, fetches the branch shallowly, and checks out the course's files. That replaces the bootstrap `devcontainer.json` and any copies from a ZIP. Then it copies the programs.
  2. **`.git` is a plain clone of the course.** Its `origin` is the course repository and it has no commits of its own. `rtcbook` moves it to `.rtcbook/course.git` and records its URL and branch. Existing clones are converted this way, so no one re-clones.
  3. **`.git` is the student's own.** It has another `origin`, or commits of its own. `rtcbook` leaves it alone and makes the course repository as in case 1. The student's repository doesn't track the course's files (see "The student's own repository"), so nothing conflicts.
- **Updates.**
  1. Fetch the branch shallowly.
  2. Stop if course files were edited, as now; `--discard` puts them back.
  3. Run `git reset --keep FETCH_HEAD`.
  - Nothing is merged, so a shallow history is enough. The course repository never has commits of its own.
- **Ignored files.**
  - The course repository's exclusions are everything at the top level except the course's own folders. They live in `.rtcbook/course.git/info/exclude`, which `rtcbook` writes.
  - The workspace's `.gitignore` serves the student's repository. It ignores the course's own paths (`.devcontainer/`, `.vscode/`, `C_Support/`, `T1/`, `course-originals/`, `README.md`, `.gitattributes`, and `.gitignore` itself), plus `build/`, `.rtcbook/`, `.myrio/` and `.DS_Store`. (My call.)

### The student's own repository

- It tracks only the student's folders: their copies of the labs and their own programs. The course's files come from the course, so a restored repository never brings back old course files. (My call.)
- `gh` is in the image. The Git appendix uses `gh repo create`, and `gh` wasn't in the image yet. Its login is kept in a Docker volume, so it survives **Rebuild Container**. (My call.)
- `rtcbook restore URL` brings the student's work back into a new workspace, such as on another computer. In order, it:
  1. checks that the workspace has no `.git` of its own;
  2. removes the lab copies that are unchanged from `course-originals/`, which it can tell from the digests it recorded;
  3. makes the repository, fetches the student's default branch and checks it out;
  4. copies any lab the student doesn't have yet.

  It uses `gh`'s login for a private repository. (My call.)
- The Git appendix's advice to add lines to `.gitignore` becomes a `.gitignore` in the project's own folder, which belongs to the student. The workspace's `.gitignore` is the course's.
- **Removed:**
  - re-pointing a fork's `origin`;
  - "this workspace wasn't cloned with git";
  - "has commits of its own".
- **Unchanged:** `labs`, `lab NAME`, `--fresh` and `--discard`, now with `course-originals/`.

### The workspace (`T1D1-workspace`, `main`)

- `labs/` becomes `course-originals/`.
  - `.vscode/settings.json` sets `"files.readonlyInclude": {"course-originals/**": true}`.
  - The tasks and the README change to match.
- `.gitignore` changes as above.
- `hello-world` runs on the computer, with the sandbox build, as the book's §0.3 says.
- The README says to get the workspace with the extension, and links to `rtcbook.org/d1a-setup`.

### `myrio check`

- **What it is.** A new subcommand, plus a task, **myRIO: check the board**.
- **What it does.**
  1. It builds a small program whose source is in the image, against the workspace's `C_Support`.
  2. It copies the bitfile and the program to the board and runs it.
  3. The program opens and closes the FPGA session.
  4. It prints the board's OS and C library versions.
- **What it reports:**
  - the board is ready;
  - the board has no NI software, from "Could not load NiFpga library!", pointing to A.1;
  - the FPGA didn't open;
  - the C library is older than 2.23.
- **Where it's used.** It replaces "Checking a myRIO" and the `hello-world` check in the guide.

### Branches

- In `T1D1-workspace` and in `D1a`:
  1. Rename `main` to `D1a.1`.
  2. Rename `D1a.2` to `main`.
  3. Make `main` the default branch.
- D1a's workflows then run on, and publish `:edge` from, `main`. Release tags stay `D1a.2.*`.
- These links change:
  - the book's A.2 workspace link;
  - the D1 systems list (`uh`);
  - the workspace README;
  - `docs/release.md`.

### The book (`real-time-computing-parody`, branch `D1a.2`)

- **A.3** becomes the guide, laid out as above, using tabs.
- **A.1** gets the kit preparation described above.
- **§0.3** (`xa`, the workspace and `hello-world`):
  - get the workspace with the button;
  - update the workspace figure for `course-originals/`.
- **The Git appendix** (`qa` and `5i`):
  - The workspace starts without a Git repository of its own, so `git init` comes first.
  - Drop renaming `origin` to `book`.
  - `gh repo create` stays.
- **D1 systems** (`uh`): the workspace is `main`.
- **Checking the quoted messages.** The guide quotes the tools' messages, so the guide check runs from the book's side: in its Makefile or CI, against D1a's scripts at the matching ref. D1a's CI can't read the private book repository.
- **D1a's `docs/setup.md`** becomes a short page that points to `rtcbook.org/d1a-setup`, plus maintainers' notes.

## Risks

- **Opening a folder straight in a container** isn't a documented part of the Dev Containers API. The fallback is the **Reopen in Container** prompt.
- **The walkthrough might not open on install** on some VS Code versions. The command stays in the Command Palette, and the guide names it.
- **Old clones of `main` change layout.** Pulling one gets the new layout. Rico accepted this, since D1a.1 is retired.
- **Shallow fetches and `reset --keep`** need tests for edited files, for conversion from a clone, and for a missing branch.
- **Parody's tabs are untested in this book.** Tab content is written by `pandoc.write` inside the filter. Hashrefs, `.menu` spans and code blocks in tabs need a check in a build.
- **Starting Docker Desktop** and detecting that its engine is ready differ between Windows and macOS.

## Milestones

1. **Image and workspace:**
   - the course repository inside the workspace;
   - `course-originals/` and the read-only setting;
   - `.gitignore`;
   - `hello-world` on the computer;
   - `myrio check`;
   - `gh` in the image, and `rtcbook restore`.

   The integration tests cover all three first-start cases, updates, `--discard`, `--fresh` and a missing branch.
2. **The branch switch** in both repositories, and their CI.
3. **Extension 2.0.3:** Get the workspace, the Dev Containers dependency, the walkthrough and starting Docker. It is published with Rico's OK.
4. **The book:** A.3, A.1, §0.3, the Git appendix and the D1 systems list. Also D1a's `docs/setup.md` as a pointer, and the guide check on the book's side.
5. **A run-through on Windows and macOS,** with the Windows test plan updated.

## Release

All at once (Rico, 2026-12-12). Nothing reaches students until milestones 1–5 are done. Then `D1a.2.0` is released together:

1. The image is tagged `:2`, and the workspace's `devcontainer.json` names it.
2. The extension is published as 2.0.3, with Rico's OK.
3. The site is deployed when Rico says. He reviews the pages first.

The branch switch (milestone 2) still happens now, as decided, because the testers' button setup uses `main`. The target remains 2026-12-31, from the 12-06 design.

## Left to the builder

- How the extension opens the folder in its container.
- How it starts Docker Desktop, waits for it, and detects network and synced folders.
- The walkthrough's text.
- The exact wording of messages, in the guide's plain style.
- The check program's source.
- Whether the site's tabs select the reader's OS on their own. That needs a parody change; only do it if it's small.
