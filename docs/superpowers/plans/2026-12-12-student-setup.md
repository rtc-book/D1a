# D1a.2 Student Setup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A student sets up D1a.2 with Docker Desktop, VS Code, one extension and one button, following one guide on rtcbook.org; course updates arrive by themselves, and the workspace's own Git repository is the student's.

**Architecture:**
- **`rtcbook`** keeps the course's repository at `.rtcbook/course.git` inside the workspace. It makes that repository on the first container start, whether from a bootstrap folder, a ZIP or an old clone, and updates it with a shallow fetch and `reset --keep`.
- **The extension** writes a bootstrap folder (the course's `devcontainer.json` and `.rtcbook/source`) and opens it in its container.
- **The guide** moves to the book's A.3, with per-OS tabs. A.1 gathers the once-per-kit hardware steps, which need Windows.

**Tech Stack:**
- `image/`: bash and git 2.39 in a Debian 12 image.
- `extension/`: TypeScript, tested with `node --test`, built with esbuild.
- The book: parody 0.66.0 Markdown, with `::: {.tabset}`.
- GitHub Actions and `gh`.

**Spec:** `docs/superpowers/specs/2026-12-12-student-setup-design.md` (approved by Rico, 2026-12-12). It builds on `docs/superpowers/specs/2026-12-06-d1a-2-design.md`.

**Repositories:**
- `D1a`, at `/Users/picone/rtcbook/D1a`, branch `D1a.2`, which becomes `main` in Task 5.
- `T1D1-workspace`, at `/Users/picone/rtcbook/T1D1-workspace`, branch `rtcbook-update`, equal to `D1a.2`.
- The book, at `/Users/picone/real-time-computing-parody`, on its local branch `D1a.2`. Never push or tag it without Rico's OK.

## Global Constraints

**Naming and repositories**
- The course repository is `https://github.com/rtc-book/T1D1-workspace.git`, and its branch is `main` once Task 5 is done.
- The course's programs folder is `course-originals/`. Students' copies sit at the top level (`lab3/`), and the book's paths (`lab3/main.c`) don't change.
- The course's repository inside the workspace is `.rtcbook/course.git`. Its URL and branch are in `.rtcbook/source`, which has the lines `repository=URL` and `branch=NAME`.

**Versions**
- During testing the image is `ghcr.io/rtc-book/d1a:edge`. At release it becomes `:2`.
- The extension's version is `2.0.3`. The publish job ties `2.0.x` to the tag `D1a.2.0`.

**Release and outward-facing actions**
- Release happens all at once: nothing reaches students until Tasks 1–12 are done.
- Each of these needs Rico's explicit OK at the time: a Marketplace publish, a release tag, pushing or tagging the book, and deploying the site.
- Pushes to D1a's `D1a.2` or `main` run CI. Docs-only commits use `[skip ci]`.

**Writing**
- Guides use plain imperative steps. No editorializing, no "X, not Y" contrasts, no colon-led fragments, and no bold lead-in on every paragraph. Quote the tools' messages exactly, in code spans.
- Mark untested OS steps. Use they/them for people.

**Git and commits**
- Never use a bare `git stash`.
- Leave the book repository's untracked `artifact/` and `print.pdf` alone.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

**Commands**
- Integration tests: `test/run.sh [NAME…]` in D1a. It needs Docker.
- Extension tests: `cd extension && npm test`.
- Workspace check: `test/workspace-check.sh /Users/picone/rtcbook/T1D1-workspace`.
- Guide check: `python3 test/guide-check.py [GUIDE]`.

## Rulings made while planning

- **Ruling: where the ignore rules live.** The spec put the student-side ignore rules (the course's folders) in the workspace's tracked `.gitignore`. They go instead in the image's git configuration: `/etc/gitconfig` has `[includeIf "gitdir:/workspaces/"]`, which sets `core.excludesFile` to `/opt/d1a/git/workspace-excludes`. The tracked `.gitignore` holds only `build/`, `.DS_Store`, `.rtcbook/` and `.myrio/`.
  - Why: a tracked `.gitignore` that ignores `course-originals/` would make maintainers of the course repository `git add -f` every new lab, and miss new files without noticing.
  - Cost if wrong: a student repository used with git outside the container would show the course's folders as untracked.
- **Ruling: a first start with course files already present.** Both the spec's case 1 with ZIP files and its case 3 replace course files that differ from the course's, keeping the old ones in `.rtcbook/discarded/<time>`. They don't stop and report "edited".
  - Why: after a fresh download there's nothing of the student's to lose, and older ZIP files would otherwise block every update.
  - Cost if wrong: an edit made to a course file before the first start ends up in `.rtcbook/discarded` without a prompt.
- **Ruling: settings keys.** The extension's settings are `rtcbook.workspace.repository` and `rtcbook.workspace.branch`, as the spec says, alongside the existing `d1aLink.*` settings.
- **Ruling: read-only folders.** These are read-only in VS Code: `course-originals/**`, `C_Support/**` and `T1/**`, the course folders students browse. `.vscode/` and `.devcontainer/` stay editable, because they're rarely opened, and students' own preferences belong in their user settings.

## Review Focus

1. **Offline first start.** A bootstrap folder opened without internet: the container still starts, `rtcbook` says it can't reach the course, and the next start completes the workspace. Test in Task 1.
2. **A workspace path with spaces and accents,** such as `C:\Users\José García\rtc` or `/Users/José García/rtc`. Get the workspace writes the bootstrap there and reports no problem. Test in Task 6.
3. **Get the workspace on a folder already set up,** including one with only the bootstrap, where the container was never started. It opens the folder; it doesn't refuse it or write over it. Test in Task 6.
4. **Converting an old-layout clone** (with `labs/`) and then updating to `course-originals/`. The student's copies are untouched and `labs/` is gone. Test in Task 1.
5. **Docker installed but not running.** The extension starts Docker Desktop, waits, and times out with a message saying what to do. Test in Task 6.

---

### Task 1: `rtcbook` keeps the course's repository inside the workspace

**Files:**
- Modify: `image/bin/rtcbook` (rewrite the course-repository parts; keep `digest`, `labs`, `lab`, `copy_lab`)
- Test: `test/integration/60-rtcbook.sh` (rewrite)

**Interfaces:**
- Produces:
  - `rtcbook update [--discard|--start]`, `rtcbook labs`, `rtcbook lab NAME [--fresh]`, all with `course-originals/`.
  - `.rtcbook/source` (`repository=`, `branch=`). The environment variables `RTCBOOK_REPO` and `RTCBOOK_BRANCH` are defaults used when `.rtcbook/source` is absent; the tests use them.
  - The bash helper `cg`, which is `git -c safe.directory='*' --git-dir="$root/.rtcbook/course.git" --work-tree="$root"`. Task 2 uses it.

- [ ] **Step 1: Rewrite `60-rtcbook.sh` for the new model.**
  - **Fixture.** A source repository `/tmp/src` on branch `main` with `course-originals/{lab0,sandbox}`, `T1/T1.h`, `.devcontainer/devcontainer.json` and a `.gitignore` holding `build/ .DS_Store .rtcbook/ .myrio/`. It's pushed to a bare `/tmp/course.git`. `export RTCBOOK_REPO=/tmp/course.git RTCBOOK_BRANCH=main`.
  - **Assertions.** Each is one `pass`/`fail`, and the strings are exact:
    - **Bootstrap.** A folder with only `.devcontainer/devcontainer.json` (containing `{"bootstrap":1}`) and a `.rtcbook/source` naming the course:
      - `rtcbook update --start` prints `rtcbook: getting the course's files from /tmp/course.git`;
      - then `rtcbook: copied course-originals/lab0 to lab0, your own copy to work in`;
      - `T1/T1.h` exists;
      - `devcontainer.json` equals the course's;
      - there's no `$ws/.git`;
      - `$ws/.rtcbook/course.git/HEAD` exists.
    - **Offline first start** (Review Focus 1):
      - with `.rtcbook/source` naming `/tmp/missing.git`, `update --start` exits 0 and prints `rtcbook: can't reach the course's repository, /tmp/missing.git. Check the internet connection, then run: rtcbook update`;
      - after `.rtcbook/source` is fixed, the next `update --start` gets the files.
    - **ZIP.** A copy of the course's files with an older `T1/T1.h` and no `.git`. `update` replaces `T1/T1.h` with the course's, prints `rtcbook: some of the course's files here were different from the course's, so they were replaced. The ones that were here are in .rtcbook/discarded/`, and the old file is under `.rtcbook/discarded/`.
    - **Clone conversion with the old layout** (Review Focus 4). A `git clone` of an older course commit that has `labs/lab0` and a student `lab0/` holding `/* mine */`. `update` moves `.git` to `.rtcbook/course.git`; `$ws/.git` no longer exists; `$ws/labs` is gone; `course-originals/lab0` exists; `lab0/main.c` still holds `mine`.
    - **The student's own `.git`.** `git init $ws` with a commit of `lab0/`, before the course repository exists. `update` leaves `$ws/.git` with that commit and makes `.rtcbook/course.git`.
    - **Update with a new lab and a change to `lab0`.** The output has `rtcbook: updated the workspace with the course's changes`, `copied course-originals/lab1 to lab1` and `rtcbook: the course has changed course-originals/lab0 since it was copied to lab0`. The student's `lab0` is untouched. A second `update` prints `rtcbook: the workspace is up to date`.
    - **Edited course file.** Edit `course-originals/lab0/main.c`. `update` prints `rtcbook: these are the course's files, which an update replaces, and they were edited:`, then `copy what you want to keep from them into your own folders, such as lab0 for course-originals/lab0. Then run: rtcbook update --discard`, and exits 1. `update --discard` restores the file and keeps the edited copy in `.rtcbook/discarded/`.
    - **Starting a lab over.** `lab lab0 --fresh` gives `lab0-previous`, then `lab0-previous-2`. An unknown lab gives `rtcbook: no lab named 'nope' in course-originals/. The labs are: lab0, lab1, sandbox.`.
    - **Shallow.** `git --git-dir=$ws/.rtcbook/course.git rev-parse --is-shallow-repository` prints `true`.
    - **Ownership.** `chown -R root $ws/.rtcbook/course.git` (with sudo in the container); `update` still prints `up to date`.

- [ ] **Step 2: Run it and watch it fail.**
  - Run: `test/run.sh 60-rtcbook`
  - Expected: FAIL on the bootstrap case, with no `getting the course's files`.

- [ ] **Step 3: Rewrite `image/bin/rtcbook`.** Keep the usage header in the file's style. It documents `update`, `update --discard`, `update --start`, `labs`, `lab NAME`, `lab NAME --fresh`, and the settings `D1A_WORKSPACE`, `RTCBOOK_REPO` and `RTCBOOK_BRANCH`.
  - `source_get KEY`: read `KEY=` from `.rtcbook/source`, falling back to `RTCBOOK_REPO` (the default course URL) for `repository` and to `RTCBOOK_BRANCH` (default `main`) for `branch`.
  - `ensure_course`: runs before every update. In order:
    1. If `.rtcbook/course.git` exists, return.
    2. If `$root/.git` is a directory, its `origin` is `same_repo` as the course (keep the existing `same_repo` function), and `git rev-list HEAD --not --remotes=origin` is empty: run `mv .git .rtcbook/course.git`, and record `repository` and `branch` (the clone's current branch) in `.rtcbook/source` unless that file exists. Then return.
    3. Otherwise: run `cg init -q`, which makes `.rtcbook/course.git`. Then run `cg remote add origin URL` and set `first=1`.
  - `update`:
    1. Run `ensure_course`.
    2. Run `cg fetch -q --depth 1 origin "$branch"` with `timeout 60` and `GIT_TERMINAL_PROMPT=0`.
    3. **If `first=1`:** take the paths of `FETCH_HEAD`'s tree (`cg ls-tree -r --name-only FETCH_HEAD`) that exist in the workspace and differ (`cmp`). Copy those to `.rtcbook/discarded/<time>/`. Then run `cg checkout -q -f -B "$branch" FETCH_HEAD`.
       - Print `getting the course's files from URL` before the fetch.
       - Print the discarded message only if something was kept.
       - Skip the bootstrap's `.devcontainer/devcontainer.json` when it's the only differing file: kept as discarded, but no message for it alone.
    4. **Otherwise:** run the edited-files check (`cg update-index -q --refresh`, then `cg diff --name-only HEAD --`). `--discard` behaves as now, using `cg reset -q --hard HEAD`. Then run `cg reset -q --keep FETCH_HEAD`. Print up-to-date or updated by comparing `rev-parse HEAD` before and after.
    5. Run `labs`.
    - With `--start`, failures print and exit 0 after `labs`, as now.
  - **Remove:** the "wasn't cloned with git" stop, re-pointing `origin`, the merge, and "commits of its own".
  - **Paths:** `programs`, `copy_lab`, `labs` and `lab` use `course-originals/` everywhere that said `labs/`, including their messages.

- [ ] **Step 4: Run it and watch it pass.**
  - Run: `test/run.sh 60-rtcbook 62-address`
  - Expected: both files `-- N passed, 0 failed`.

- [ ] **Step 5: Commit.**
  - `git add image/bin/rtcbook test/integration/60-rtcbook.sh`
  - `git commit -m "rtcbook: keep the course's repository inside the workspace, in .rtcbook/course.git"`

### Task 2: The student's own repository: `gh`, git settings that survive a rebuild, the course's folders ignored, `rtcbook restore`

**Files:**
- Modify: `image/Dockerfile` (`gh` from Debian 12's packages; `/home/student/.config/{gh,git}` owned by `student`, with `/home/student/.config/git/config` empty; `/etc/gitconfig` includeIf)
- Create: `image/git/workspace-excludes`, `image/git/workspace.gitconfig` (copied to `/opt/d1a/git/`)
- Modify: `image/bin/rtcbook` (add `restore URL`)
- Modify: `test/image-smoke.sh`
- Create: `test/integration/61-restore.sh`

**Interfaces:**
- Consumes: Task 1's `cg`, `.rtcbook/copied/NAME` stamps, `digest`, `labs`.
- Produces:
  - `rtcbook restore URL`.
  - Ignore rules for any repository under `/workspaces/`. These paths are ignored: `/.devcontainer/`, `/.vscode/`, `/C_Support/`, `/T1/`, `/course-originals/`, `/README.md`, `/.gitattributes`, `/.gitignore`.
  - Task 4 mounts a volume `rtcbook-config` at `/home/student/.config`.

- [ ] **Step 1: Write the failing tests.**
  - **`image-smoke.sh`** gains these checks:
    - `gh is installed`: `gh --version`.
    - `the student's config folder is theirs`: `stat -c %U /home/student/.config/gh` is `student`.
    - `a workspace repository ignores the course's folders`: in `/workspaces/t` (`sudo mkdir` and `chown`), `git init` and make `course-originals/x/main.c`, `lab0/main.c` and `C_Support/a.c`. `git status --porcelain` lists only `lab0/`.
    - `a repository elsewhere doesn't`: the same in `/tmp/t` lists all three.
  - **`61-restore.sh`** uses Task 1's fixture setup, with a workspace under `/workspaces/w/ws`.
    1. Make a student repository: in a started workspace, `git init`, edit `lab0/main.c` (`/* mine */`), make `my-robot/main.c`, `git add -A`, commit, and push to a bare `/tmp/student.git`.
    2. In a second, freshly started workspace:
       - `rtcbook restore /tmp/student.git` prints `rtcbook: restored your work from /tmp/student.git`;
       - `lab0/main.c` holds `mine`, and `my-robot/main.c` exists;
       - `sandbox/` exists, copied by `labs`;
       - `git status --porcelain` is empty.
    3. Run it again. It prints `rtcbook: this workspace already has a Git repository of its own, so there's nothing to restore into.` and exits 1.
    4. In a third workspace whose `lab0/main.c` was edited:
       - `restore` prints `rtcbook: these folders have changes that aren't in your repository:` and `lab0`;
       - then `Move them out of the workspace, then run: rtcbook restore /tmp/student.git`;
       - and exits 1.

- [ ] **Step 2: Run them and watch them fail.**
  - Run: `test/run.sh 61-restore`, and `docker build -t d1a:test image && test/image-smoke.sh d1a:test`
  - Expected: FAIL with `rtcbook: …` usage and with `gh: command not found`.

- [ ] **Step 3: Implement.**
  - **Dockerfile:** add `gh` to the apt list. As root, before `USER student`:
    - `install -d -o 1000 -g 1000 /home/student/.config/gh /home/student/.config/git`;
    - `touch` the git config and `chown` it to 1000;
    - append to `/etc/gitconfig` `[includeIf "gitdir:/workspaces/"]` with `path = /opt/d1a/git/workspace.gitconfig`;
    - that file holds `[core] excludesFile = /opt/d1a/git/workspace-excludes`.
  - **`restore URL`** in `rtcbook`:
    1. Refuse if `$root/.git` exists.
    2. For each `.rtcbook/copied/NAME` whose folder's `digest` equals the stamp, remove the folder.
    3. `git init -q`, add the remote `origin`, find its default branch with `git ls-remote --symref origin HEAD`, and fetch it.
    4. Take the top-level names in the fetched tree (`git ls-tree --name-only FETCH_HEAD`) that still exist in the workspace. If there are any, remove the `.git` just made, so `restore` can be run again, and stop with the folders listed.
    5. Check out the branch with tracking: `git checkout -q -b BRANCH --track origin/BRANCH`.
    6. Run `labs`.
    - Before fetching an `https://github.com` URL, run `gh auth status >/dev/null 2>&1 || gh auth login -h github.com -p https -w`, then `gh auth setup-git`.
    - Add `restore URL` to the usage header.

- [ ] **Step 4: Run them and watch them pass.**
  - Run: `test/run.sh 60-rtcbook 61-restore && test/image-smoke.sh d1a:test`
  - Expected: all pass.

- [ ] **Step 5: Commit.**
  - `git add image test/image-smoke.sh test/integration/61-restore.sh`
  - `git commit -m "The student's own repository: gh, settings kept across rebuilds, the course's folders ignored, rtcbook restore"`

### Task 3: `myrio check`

**Files:**
- Create: `image/check/main.c` (copied to `/opt/d1a/check/` in the Dockerfile)
- Modify: `image/bin/myrio` (the `check` subcommand and its usage line)
- Create: `test/integration/34-check.sh`
- Modify: `test/hardware/check.sh`

**Interfaces:**
- Consumes: `myrio`'s `use_root`, `build`, `copy`, `on_board`, `check_login`, `copy_bitfile`.
- Produces: `myrio check`. The workspace task in Task 4 runs it.

- [ ] **Step 1: Write the failing test `34-check.sh`.** It uses the stand-in board, which has no FPGA library, and the fixture workspace's `C_Support`.
  - `out=$(myrio check 2>&1); status=$?`
  - `assert_contains "$out" "myrio: checking the myRIO at board"`
  - `assert_contains "$out" "C library 2."`: the program prints `gnu_get_libc_version()`.
  - `assert_contains "$out" "myrio: the myRIO at board doesn't have NI's software for the myRIO. To install it, see rtcbook.org/t1a-setup"`
  - the exit status is 1;
  - `assert_not_contains "$out" "is ready"`;
  - the check leaves no `check` folder in the workspace's top level: it builds in `$root/.myrio/check`.

- [ ] **Step 2: Run it and watch it fail.**
  - Run: `test/run.sh 34-check`
  - Expected: FAIL with myrio's usage.

- [ ] **Step 3: Implement.**
  - **`image/check/main.c`:**
    1. It prints `libc: <gnu_get_libc_version()>`.
    2. It calls `MyRio_Open()`. On success it prints `fpga: open`, calls `MyRio_Close()`, and returns 0. Otherwise it returns 1.
  - **`myrio check`:**
    1. Copy `/opt/d1a/check/main.c` and a one-line Makefile (`include /opt/d1a/make/lab.mk`) to `$root/.myrio/check/`.
    2. Build it.
    3. `copy` it, which copies the bitfile too.
    4. Read `PRETTY_NAME` from `/etc/os-release` on the board.
    5. Run the program on the board and capture its output.
  - **What it reports:**
    - `fpga: open` → `myrio: the myRIO at HOST is ready: SYSTEM, C library V, FPGA opened` (exit 0).
    - `Could not load NiFpga library!` → the "doesn't have NI's software" message (exit 1).
    - Anything else → `myrio: the myRIO's FPGA didn't open. Restart the myRIO, wait 30 seconds, and run the check again. If it still doesn't open, see rtcbook.org/t1a-setup` (exit 1).
    - A C library older than 2.23 adds `myrio: the myRIO at HOST has C library V, older than the 2.23 the programs are built for. Update its software, as rtcbook.org/t1a-setup says.`
  - **Usage line:** `check   check that the myRIO is ready: the link, its software, and the FPGA`.
  - **Hardware check:** `test/hardware/check.sh` gains `out=$(myrio check 2>&1); assert_contains "$out" "is ready" "the kit check passes on a prepared myRIO"`.

- [ ] **Step 4: Run it and watch it pass.**
  - Run: `test/run.sh 34-check 32-bitfile 20-run-debug`
  - Expected: all pass.

- [ ] **Step 5: Commit.**
  - `git add image test/integration/34-check.sh test/hardware/check.sh`
  - `git commit -m "myrio check: the link, the board's software and its FPGA in one step"`

### Task 4: The workspace's new layout

**Files (in `T1D1-workspace`, branch `rtcbook-update`):**
- `git mv labs course-originals`.
- `course-originals/hello-world/Makefile` becomes `include /opt/d1a/make/sandbox.mk`.
- `.gitignore` becomes the four lines `build/`, `.DS_Store`, `.rtcbook/`, `.myrio/`, with a comment that the image ignores the course's folders for the student's own repository.
- `.devcontainer/devcontainer.json`:
  - `"mounts": ["source=rtcbook-config,target=/home/student/.config,type=volume"]`;
  - the comment's guide URL becomes `https://rtcbook.org/d1a-setup`;
  - the postStart comment says `course-originals/`.
- `.vscode/settings.json`: `"files.readonlyInclude": {"course-originals/**": true, "C_Support/**": true, "T1/**": true}`.
- `.vscode/tasks.json`:
  - add `myRIO: check the board` (`myrio check`);
  - add `RTC Book: get my work from GitHub` (`rtcbook restore ${input:repoUrl}`, with `promptString` "Your repository's URL, such as https://github.com/you/workspace");
  - "start a lab over" stays.
- `README.md`: get it with the extension (link `rtcbook.org/d1a-setup`), the layout table with `course-originals/`, and updates.

**Files (in D1a):** `test/workspace-check.sh`, `test/workspace-check/config.py`

**Interfaces:**
- Consumes: `rtcbook update|labs|lab|restore` (Tasks 1 and 2), `myrio check` (Task 3), the `rtcbook-config` volume target (Task 2).
- Produces: the workspace layout that Tasks 6, 8 and 9 describe.

- [ ] **Step 1: Make the workspace check fail on the new rules.**
  - **`config.py`:**
    - `RTCBOOK = {"update","labs","lab","restore"}`;
    - `SUBCOMMANDS` adds `"check"`;
    - devcontainer `mounts` equals the one above;
    - settings `files.readonlyInclude` has `course-originals/**`;
    - a task runs `myrio check`, and a task runs `rtcbook restore`.
  - **`workspace-check.sh`:**
    - required files use `course-originals/sandbox/main.c` and `course-originals/lab0/main.c`;
    - the build loop is `./course-originals/*/Makefile`;
    - the check-ignore expectations run in `d1a:test`, with the workspace mounted at `/workspaces/T1D1-workspace`, because the image's git configuration supplies the course's ignores. Run `git init` in a scratch copy first, then `git check-ignore`:
      - not ignored: `lab0/main.c`, `my-program/main.c`;
      - ignored: `course-originals/lab0/main.c`, `T1/T1.h`, `.vscode/tasks.json`, `.rtcbook/source`, `lab0/build/lab0`.
  - Run: `test/workspace-check.sh /Users/picone/rtcbook/T1D1-workspace`
  - Expected: FAIL (`labs/` layout).

- [ ] **Step 2: Make the workspace changes listed above.** Leave Rico's unstaged edit to `labs/sandbox/main.c` uncommitted. `git mv` carries the committed file, and the working-tree edit follows it to `course-originals/sandbox/main.c`. Don't stage that edit.

- [ ] **Step 3: Run the workspace check.**
  - Run: `test/workspace-check.sh /Users/picone/rtcbook/T1D1-workspace`
  - Expected: `workspace check: PASS`. Every program in `course-originals/` builds, and `hello-world` builds with `gcc`.

- [ ] **Step 4: Rehearse a bootstrap start end to end.**
  1. Make a scratch folder containing only the workspace's `devcontainer.json` and a `.rtcbook/source` naming the local `T1D1-workspace` checkout (`file://…`, branch `rtcbook-update`).
  2. Run `rtcbook update --start` in `d1a:test` with the folder mounted at `/workspaces/T1D1-workspace`.
  - Expected: all programs copied; `myrio build lab0` works; `myrio run hello-world` prints `myrio: running hello-world on this computer`.

- [ ] **Step 5: Commit, in both repositories.**
  - Workspace: `git commit -m "course-originals/, read-only course folders, hello-world on the computer, the check and restore tasks"`
  - D1a: `git commit -m "Workspace check: the course-originals layout"`

### Task 5: `D1a.2` becomes `main`

**Files:**
- `.github/workflows/image.yml` and `.github/workflows/extension.yml`: `D1a.2` becomes `main` in the push branches, the pull-request branches and `type=edge,branch=main`. Update the comments.
- `docs/release.md`: drop the "If the workspace's main branch becomes D1a.2" item. Add the release steps of Task 13.
- `README.md` (D1a): `blob/D1a.2` links become `blob/main`.
- The workspace's `README.md`: drop "This branch, D1a.2".
- `docs/setup.md`: the clone commands lose `--branch D1a.2`, until Task 8 replaces them.

**Interfaces:**
- Produces: the course branch `main`, which `rtcbook`'s `RTCBOOK_BRANCH` default (Task 1) and the extension's default (Task 6) use.

- [ ] **Step 1: Run the tests before switching.**
  - Run: `test/run.sh`
  - Expected: `== all passed`.
- [ ] **Step 2: Commit the workflow and link changes on `D1a.2` and push.**
  - Push the workspace's `rtcbook-update` to `D1a.2`.
  - Wait for D1a's image workflow to pass (`gh run list --branch D1a.2`).
- [ ] **Step 3: Rename the branches on GitHub, in each repository** (`rtc-book/T1D1-workspace`, then `rtc-book/D1a`):
  1. `gh api -X POST repos/rtc-book/REPO/branches/main/rename -f new_name=D1a.1`
  2. `gh api -X POST repos/rtc-book/REPO/branches/D1a.2/rename -f new_name=main`
  3. `gh repo edit rtc-book/REPO --default-branch main`
  - Expected: `gh repo view rtc-book/REPO --json defaultBranchRef --jq .defaultBranchRef.name` prints `main`, and `git ls-remote --heads` lists `main` and `D1a.1`.
- [ ] **Step 4: Point the local checkouts at the new branches.**
  - In each: `git fetch -p origin && git branch -m D1a.2 main && git branch -u origin/main main && git remote set-head origin -a`.
  - In the workspace checkout, rename `rtcbook-update` to `main` instead, or fast-forward local `main`.
- [ ] **Step 5: Check CI on `main` at the next push.** Don't make an empty commit for it. The next real push to `main` (Task 7) runs CI; check then that the image workflow publishes `:edge` from `main`.

### Task 6: The extension's Get the workspace logic

**Files:**
- Create: `extension/src/getWorkspace.ts`
- Create: `extension/test/getWorkspace.test.ts`

**Interfaces:**
- Produces, all exported from `getWorkspace.ts`:
  - `DEFAULT_REPOSITORY = 'https://github.com/rtc-book/T1D1-workspace.git'`, `DEFAULT_BRANCH = 'main'`.
  - `defaultFolder(home: string): string` returns `path.join(home, 'rtc', 'T1D1-workspace')`.
  - `rawDevcontainerUrl(repository: string, branch: string): string`. For the default it's `https://raw.githubusercontent.com/rtc-book/T1D1-workspace/main/.devcontainer/devcontainer.json`. It accepts `https://github.com/O/R(.git)` and `git@github.com:O/R.git`, and returns `undefined` for anything else.
  - `imageOf(devcontainerJson: string): string | undefined` reads `"image"` from JSON with comments.
  - `type FolderState = 'absent' | 'empty' | 'workspace' | 'other'`. A folder is `workspace` when it has `.devcontainer/devcontainer.json`.
  - `folderState(dir: string): FolderState`.
  - `folderProblem(dir: string, ctx: { platform: NodeJS.Platform; home: string; env: NodeJS.ProcessEnv; isNetworkDrive: (dir: string) => boolean }): string | undefined`. It returns a one-sentence reason for a network drive (UNC `\\`, or `isNetworkDrive`), OneDrive (under `env.OneDrive`, `env.OneDriveCommercial`, `env.OneDriveConsumer`, or `~/Library/CloudStorage/OneDrive-*`), iCloud Drive (`~/Library/Mobile Documents`, or `~/Desktop` and `~/Documents` when `~/Library/Mobile Documents/com~apple~CloudDocs/Desktop` exists), or Dropbox (`~/Dropbox`, `~/Library/CloudStorage/Dropbox`).
  - `writeBootstrap(dir: string, devcontainerJson: string, repository: string, branch: string): void` writes `.devcontainer/devcontainer.json` and `.rtcbook/source` (`repository=…\nbranch=…\n`).
  - `type Runner = (cmd: string, args: string[], timeoutMs: number) => Promise<{ code: number; stdout: string }>`.
  - `dockerState(run: Runner, docker: string): Promise<'missing' | 'stopped' | 'running'>` runs `docker info --format {{.ServerVersion}}`. A `Runner` returns `code: -1` when the command can't be started, which gives `missing`. Any other non-zero code gives `stopped`, and zero gives `running`.
  - `dockerExecutable(platform, home, exists: (p: string) => boolean): string` returns the first that exists of `docker` on PATH, `/usr/local/bin/docker`, `/opt/homebrew/bin/docker`, `~/.docker/bin/docker` and `C:\Program Files\Docker\Docker\resources\bin\docker.exe`. Otherwise it returns `'docker'`.
  - `dockerDesktopStart(platform: NodeJS.Platform): { command: string; args: string[] } | undefined`: `open -a Docker` on darwin, `C:\Program Files\Docker\Docker\Docker Desktop.exe` on win32, and `undefined` on Linux.
  - `waitForDocker(run: Runner, docker: string, timeoutMs: number, intervalMs: number): Promise<boolean>`.

- [ ] **Step 1: Write the failing tests, one `test()` each:**
  - `defaultFolder` for `/Users/ana`, and for `C:\Users\José García`. With `path.win32`, check the result holds `rtc` and `T1D1-workspace`.
  - `rawDevcontainerUrl` for the HTTPS, `.git`-less, SSH and non-GitHub forms.
  - `imageOf` on the workspace's real `devcontainer.json` text, with comments, gives `ghcr.io/rtc-book/d1a:edge`.
  - `folderState`: absent, empty, workspace, other.
    - Review Focus 3: a folder with only the bootstrap files is `workspace`.
  - `writeBootstrap` into a temporary folder named `rtc José García`, with spaces and an accent (Review Focus 2). Both files have exact contents, and `folderState` afterwards is `workspace`.
  - `folderProblem`:
    - `undefined` for `defaultFolder('/Users/ana')` on darwin, and for `C:\Users\José García\rtc\T1D1-workspace` on win32 with `isNetworkDrive` false;
    - a network reason for `\\server\home\rtc` and for `H:\rtc` when `isNetworkDrive` is true;
    - OneDrive with `env.OneDrive='C:\Users\a\OneDrive'`;
    - iCloud for `~/Library/Mobile Documents/x`.
  - `dockerState` with fake Runners for missing, stopped and running.
  - `waitForDocker` (Review Focus 5):
    - true when a Runner answers `running` on its third call;
    - false after the timeout when it never does (with `intervalMs` 1 and `timeoutMs` 20).
  - `dockerDesktopStart` for darwin, win32 and linux.

- [ ] **Step 2: Run them and watch them fail.**
  - Run: `cd extension && npm test`
  - Expected: FAIL, with `Cannot find module '../src/getWorkspace'`.

- [ ] **Step 3: Implement `src/getWorkspace.ts`** to the interfaces above. It uses no `vscode` import, so it stays testable.

- [ ] **Step 4: Run them and watch them pass.**
  - Run: `cd extension && npm test`
  - Expected: all tests pass, the existing ones included.

- [ ] **Step 5: Commit.**
  - `git add extension/src/getWorkspace.ts extension/test/getWorkspace.test.ts`
  - `git commit -m "Extension: the logic of Get the workspace"`

### Task 7: The extension's command, setup page and dependency (2.0.3)

**Files:**
- Modify: `extension/package.json`:
  - `"version": "2.0.3"`;
  - `"extensionDependencies": ["ms-vscode-remote.remote-containers"]`;
  - the command `d1aLink.getWorkspace`, titled `Get the Workspace`, category `RTC Book`;
  - the settings `rtcbook.workspace.repository` and `rtcbook.workspace.branch`;
  - `walkthroughs`: `rtcbook.setup`, titled `Set up RTC Book D1a`.
- Create: `extension/walkthrough/{docker,workspace,board,check}.md`. These are the steps' media.
  - `docker`: install and start Docker Desktop, with links.
  - `workspace`: a button `command:d1aLink.getWorkspace`.
  - `board`: plug in the myRIO; the status bar; Windows' `D1a: needs driver`.
  - `check`: run the task **myRIO: check the board**.
- Modify: `extension/src/extension.ts` (register the command), `extension/scripts/package.sh` (include `walkthrough/`), `extension/CHANGELOG.md`, `extension/README.md`.

**Interfaces:**
- Consumes: everything Task 6 produces.

- [ ] **Step 1: Write the failing test.** Add to `extension/test/getWorkspace.test.ts`: `package.json` declares the command `d1aLink.getWorkspace`, the extension dependency `ms-vscode-remote.remote-containers`, version `2.0.3`, and a walkthrough whose four steps each name an existing media file.
  - Run: `cd extension && npm test`
  - Expected: FAIL.

- [ ] **Step 2: Implement the command in `extension.ts`.** Its `run: Runner` wraps `child_process.execFile` with the timeout, and returns `code: -1` on `ENOENT`. The command runs these steps under `withProgress`:
  1. **Check Docker** with `dockerExecutable` and `dockerState`.
     - Missing: an error with the button **Get Docker Desktop**, which opens `https://www.docker.com/products/docker-desktop/`.
     - Stopped: on darwin and win32, spawn `dockerDesktopStart` and `waitForDocker` for 180 s. On timeout, say `Docker Desktop didn't start. Start it, wait until it shows Engine running, and try again.` On Linux, say `Docker isn't running. Start it with: sudo systemctl start docker`.
  2. **Pick the folder.** A quick pick offers `Put it in ` plus `defaultFolder(os.homedir())`, or `Choose another folder…` (`showOpenDialog`, folders only; the workspace goes in `T1D1-workspace` inside the chosen folder).
     - If `folderProblem` gives a reason, show it with **Choose Another Folder** and **Use It Anyway**.
     - Then use `folderState`: `workspace` → open it; `other` → say the folder has other files and offer to choose again; `absent` or `empty` → continue.
  3. **Fetch** `rawDevcontainerUrl(...)` with Node's `fetch` and a 30 s timeout. On failure, say `Can't reach GitHub. Check the internet connection, and try again.`
  4. **Pull the image:** `run(docker, ['pull', imageOf(json)], 600000)`, with the progress message `Getting the development container (about 220 MB)…`.
  5. **Write** `writeBootstrap(...)`.
  6. **Open it in its container:** `vscode.commands.executeCommand('remote-containers.openFolder', vscode.Uri.file(dir))`. If that throws, fall back to `vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(dir))`.
  - Run: `cd extension && npm test && npm run build`
  - Expected: PASS, and `dist/extension.js` is written.

- [ ] **Step 3: Check it by hand on this Mac.**
  1. Package with `extension/scripts/package.sh darwin-arm64`.
  2. Ask Rico before installing the VSIX into his VS Code. If he agrees: `code --install-extension …vsix`, open a new window, and run **RTC Book: Get the Workspace** with **Choose another folder** set to a scratch folder.
  - Expected: Docker is checked, the bootstrap is written, the window reopens in the container, and the postStart terminal shows `rtcbook: getting the course's files`. Record the result in the ledger.

- [ ] **Step 4: Commit and push.** Pushing to `main` runs CI, which packages the VSIX for all six platforms.
  - `git commit -m "Extension 2.0.3: Get the workspace, a setup page, and Dev Containers as a dependency"`
  - Expected: the extension and image workflows pass on `main`, and `:edge` is published from `main`.

### Task 8: The GitHub guide for testers, and a guide check the book can run

**Files:**
- Modify: `docs/setup.md`.
  - The per-OS setup steps become: Docker; VS Code; the extension (Dev Containers comes with it); **Get the workspace**; connect, with the Windows driver and the Linux permission; the task **myRIO: check the board**.
  - No git install and no clone command.
  - "Each time you work" adds a lab computer that doesn't keep files: **Get the workspace**, then **RTC Book: get my work from GitHub**, and push when done.
  - "Your lab folders and updates" says `course-originals/` and that it's read-only.
  - Messages tables: new `rtcbook` messages from Tasks 1–2, and `myrio check`'s messages; remove the deleted `rtcbook` rows.
  - §11 "Checking a myRIO" uses `myrio check`.
- Modify: `test/guide-check.py`. Add `--tools DIR`, defaulting to `<repo>/image/bin`, and `--extension PATH`, defaulting to `<repo>/extension/package.json`. The book's CI uses these to check its own guide against D1a's files fetched from GitHub.

- [ ] **Step 1: Write the guide changes.** Each message quoted from `rtcbook` or `myrio` must be the new text.
- [ ] **Step 2: Run the check.**
  - Run: `python3 test/guide-check.py && python3 test/guide-check.py --tools image/bin docs/setup.md`
  - Expected: no `FAIL` lines.
- [ ] **Step 3: Commit.**
  - `git commit -m "Guide: Get the workspace, course-originals, the board check, lab computers [skip ci]"`

### Task 9: The book's A.3 becomes the guide, with OS tabs

**Files:**
- Modify: `/Users/picone/real-time-computing-parody/chapters/target-system-hardware-setup/d1a-setup.md`

**Interfaces:**
- Consumes: Task 8's `docs/setup.md` text. It's the same content, with the per-OS steps in `::: {.tabset}` and `::: {.tab title="Windows"}`, `"macOS"` and `"Linux"`, in that order.

- [ ] **Step 1: Write A.3.**
  1. "What you need": the course's kits are prepared; your own kit links `[t1a-setup]{.hashref}`.
  2. "Set up your computer (once)", in tabs.
  3. "Each time you work".
  4. "Your lab folders and updates".
  5. "Build, run and debug".
  6. "Wi-Fi".
  7. "Troubleshooting".
  8. "Removing the setup", in tabs.
  9. "If you have the print edition", unchanged.

  Keep the front matter, the `#d1a-setup` heading and its classes. Use the book's span conventions: `[File,Open Folder]{.menu}`, `[Ctrl+Shift+b]{.keys}` and `[...]{.path}`. Keep messages in code spans and command names in bold, so the guide check reads them.
- [ ] **Step 2: Build and check the book.**
  - Run, in the book repository: `parody build . /tmp/claude-501/s/704850170415/scratchpad/book.json --media-root /tmp/claude-501/s/704850170415/scratchpad/book-media && parody check /tmp/claude-501/s/704850170415/scratchpad/book.ed1.json`. Use parody 0.66.0, as in `.github/workflows/build.yml`. If the edition split names the file differently, check each JSON written.
  - Expected: no errors.
- [ ] **Step 3: Look at the tabs.**
  - Run: `parody preview . -o /tmp/claude-501/s/704850170415/scratchpad/preview --artifact … --media-root …`, and open the A.3 page.
  - Expected: three tabs, Windows selected; code blocks, `.menu` spans and hashrefs render inside the tabs.
  - If they don't, write a ledger ruling: present the OS steps as three subsections, which still keeps the OSes apart, and tell Rico.
- [ ] **Step 4: Run the guide check on A.3.**
  - Run: `python3 /Users/picone/rtcbook/D1a/test/guide-check.py chapters/target-system-hardware-setup/d1a-setup.md`
  - Expected: no `FAIL`.
- [ ] **Step 5: Commit in the book repository. Don't push.**
  - `git commit -m "A.3: the D1a.2 setup guide, with a tab per OS"`

### Task 10: The book's A.1 becomes kit preparation

**Files:**
- Modify: `chapters/target-system-hardware-setup/specific-t1-target-systems.md`, the section `## Setting up a T1a target system {#t1a-setup .ts .T1}`.

- [ ] **Step 1: Write the section.**
  1. **Heading:** add `h="t1a-setup"` to the heading, so `rtcbook.org/t1a-setup` (quoted by `myrio check`) resolves.
  2. **An opening paragraph:** these are done once per kit, and the course's kits are already done. Two of them need a Windows computer with an administrator account, so do them in one sitting.
  3. **`### The myRIO {#myrio-setup}`:** the NI MAX steps from `docs/setup.md` §11 (bundle, firmware, software, SSH), marked untested with D1a.2.
  4. **The keypad, the EM board and the amplifier,** as now.
  5. **`### Checking the kit {#t1a-check}`:** with the workspace open and the board connected, run the task **myRIO: check the board**. Then list its messages.
- [ ] **Step 2: Build, check, and run the guide check,** as in Task 9, steps 2 and 4, on this file.
  - Expected: no errors, and the artifact has the hash `t1a-setup`, which can be found with `grep -c '"t1a-setup"'`.
- [ ] **Step 3: Commit. Don't push.**
  - `git commit -m "A.1: preparing a T1a kit, the myRIO with NI MAX, and the kit check"`

### Task 11: The rest of the book: §0.3, the Git appendix, the D1 systems list, and the book's guide check

**Files (book repository):**
- `chapters/getting-started/the-eclipse-workspace-and-hello-world.md`:
  - "The workspace that you got with **Get the workspace** when you set up…" ([d1a-setup]{.hashref}).
  - The Open Folder paragraph becomes: it's open in its container after setup; next time, see "Each time you work".
  - The workspace figure (`media/the-eclipse-workspace-and-hello-world-workspace-1-workspace-1.svg` and the chapter's `.pdf`) needs a `course-originals` row: "the course's originals of the programs". Search `~/rtcbook/real-time-computing` and `~/rtcbook/site-source` for its source. If it isn't found, draw a matching figure as a `.tex` in the chapter folder, like the pseudocode figures there, and build it the way they are built. If that's not possible, ledger it and tell Rico.
- `chapters/git/setting-up-your-workspace-as-a-git-repository.md`:
  - Always `git init`. Drop the "If you downloaded the workspace with `git clone`" sentences.
  - `git add -A` adds your own folders, because the course's come from the course.
  - "You can exclude other files…" becomes "…by listing them in a [.gitignore]{.path} file in the project's directory".
- `chapters/git/a-remote-git-repository.md`:
  - Remove the `git remote rename origin book` paragraph.
  - Add a paragraph: on another computer, or a lab computer that doesn't keep files, get your work back with the task **RTC Book: get my work from GitHub**.
- `chapters/target-system-hardware-setup/specific-d1-development-systems.md`:
  - "Workspace: [github.com/rtc-book/T1D1-workspace](https://github.com/rtc-book/T1D1-workspace)".
  - Add "Get it with the RTC Book D1a Link extension's **Get the workspace**".
- `versions.yaml`: `url-workspace` becomes `https://github.com/rtc-book/T1D1-workspace`.
- `.github/workflows/build.yml`: a step after "check" that
  1. fetches `test/guide-check.py`, `image/bin/myrio`, `image/bin/rtcbook` and `extension/package.json` from `https://raw.githubusercontent.com/rtc-book/D1a/main/…` into `d1a/`;
  2. runs `python3 d1a/test/guide-check.py --tools d1a/image/bin --extension d1a/extension/package.json chapters/target-system-hardware-setup/d1a-setup.md`.

- [ ] **Step 1: Make the edits above.**
- [ ] **Step 2: Build, check and preview,** as in Task 9. Run the guide check locally with the same arguments as the new CI step, using local paths.
  - Expected: no errors and no `FAIL`. §0.3 shows the new figure.
- [ ] **Step 3: Commit. Don't push.**
  - `git commit -m "§0.3, the Git appendix and the D1 systems list for Get the workspace; check the guide's messages in CI"`

### Task 12: The run-through on Windows and macOS

**Files:**
- Modify: `test/hardware/windows.md`. Steps 1–4 become:
  1. install Docker Desktop and VS Code;
  2. install the extension from the VSIX that Task 7's CI built, with the version expected to be 2.0.3;
  3. **Get the workspace**;
  4. the container's start shows `rtcbook: getting the course's files` and the copies.

  Step 11 becomes **myRIO: check the board**, expected `is ready`. Add steps:
  - **Restore:** a workspace pushed to a scratch GitHub repository with the Git appendix's commands, then **RTC Book: get my work from GitHub** in a second folder.
  - **Profiles:** sign-in and sign-out time with a roaming profile, where the computer has one.
- Create: `test/hardware/macos.md`. The same flow without the driver steps.

- [ ] **Step 1: Write both test plans. Commit with `[skip ci]`.**
- [ ] **Step 2: Hand them to Rico.** He and the testers run them. Joe and Cameron first remove their old `T1D1-workspace` and run `docker image rm ghcr.io/rtc-book/d1a:edge`.
- [ ] **Step 3: Record each run under "Runs" in the test plan, and fix what fails.** Each fix gets its own failing test first, in the task that owns the code.

### Task 13: Release `D1a.2.0`, all at once, with Rico's OK at each step

Follow `docs/release.md`, updated in Task 5, which lists these:

- [ ] **Step 1: Point the workspace at the release image.** Its `devcontainer.json` names `ghcr.io/rtc-book/d1a:2`. Run the workspace check, then push.
- [ ] **Step 2: Tag the release, with Rico's OK.** Tag `D1a.2.0` in D1a. The image workflow publishes `:2.0` and `:2`.
- [ ] **Step 3: Publish the extension, with Rico's OK.** The extension workflow's publish job publishes 2.0.3.
- [ ] **Step 4: Push the book and deploy the site, when Rico says.** Push the book's `D1a.2`, merge it, and tag `v*`.
- [ ] **Step 5: Shrink `docs/setup.md`, once the site is live.** It becomes a short page that points to `https://rtcbook.org/d1a-setup`, plus maintainers' notes: tests, release, and the Windows and macOS test plans. Update the extension's README and the workspace's README links. Commit with `[skip ci]`.
