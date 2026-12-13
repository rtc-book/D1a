# Releasing D1a.2.0

Steps for the instructor, in order. Commands run in a terminal on a computer with `git`, `gh` and Docker.

## Before the release

- [ ] The real-board checks pass on macOS: `test/hardware/run.sh`, and F5, Cmd-Shift-B and IntelliSense in the workspace.
- [ ] The extension's link works on Windows (with the driver installer) and on Linux (with the udev rule). Remove the "Not yet tested" warnings from `docs/setup.md` for what was tested, and update the list of tested systems at its top and in `extension/README.md`.
- [ ] The repository has a `LICENSE` file (MIT, added 2026-12-06). The Marketplace needs one.
- [ ] The container package `ghcr.io/rtc-book/d1a` is public (done 2026-12-06).
- [ ] In VS Code, in `sandbox/main.c` and in a lab: Cmd-Shift-B and F5; Stop then F5 at once; closing a run's terminal stops the program on the board.
- [ ] The Marketplace publisher `rtc-book` exists, with a Trusted Publishing policy for the workflow (done 2026-12-06; version 2.0.0 was published from the branch that day). At <https://marketplace.visualstudio.com/manage>, sign in with a Microsoft account, choose **Create publisher**, and enter `rtc-book` as the ID and `RTC Book` as the name. Then open the publisher, choose **Trusted Publishing** > **Create**, and enter: policy name `Extension workflow`, repository owner `rtc-book`, repository `D1a`, workflow `extension.yml`, environment empty. No token or secret is needed.

- [ ] rtcbook.org already describes three things that D1a.2 doesn't do yet. Make each true before the release, or change the book (`real-time-computing-parody`, then a new `v*` tag and the `rtcbook-web` Deploy workflow):
  - `hello-world` runs on the development computer (`sandbox.mk`), and `lab0` is the first program for the board. The book says so in section 0.3 (`chapters/getting-started/the-eclipse-workspace-and-hello-world.md`, the paragraph and terminal output after `main.c`) and section 0.5 (`chapters/getting-started/getting-started-with-c.md`, first paragraph of "A sandbox for C"). Change this guide's `hello-world` steps and `docs/windows.md` to match.
  - `gh` is installed in the image. The book uses it in section C.2 (`chapters/git/a-remote-git-repository.md`).
  - The image tag `ghcr.io/rtc-book/d1a:2` exists. The book names it in section A.2 (`chapters/target-system-hardware-setup/specific-d1-development-systems.md`, the D1a.2 list) and in `versions.yaml` (D1, development container image). The release makes this one true.

## Names that change at the release

- [ ] In T1D1-workspace's `.devcontainer/devcontainer.json`, change the image from `ghcr.io/rtc-book/d1a:edge` to `ghcr.io/rtc-book/d1a:2`.
- [ ] In `docs/setup.md`, change `ghcr.io/rtc-book/d1a:edge` to `ghcr.io/rtc-book/d1a:2`.
- [ ] In `extension/package.json`, the version is `2.0.x` (the publish job requires it for the tag `D1a.2.0`) and higher than the version on the Marketplace, which never takes a version twice.

## Release

1. Tag `main`. The tag starts the image and extension workflows:

```
git tag -a D1a.2.0 -m "D1a.2.0" && git push origin D1a.2.0
```

2. Check that the image has both platforms under the tags `2` and `2.0`:

```
docker manifest inspect ghcr.io/rtc-book/d1a:2 | grep architecture
```

3. Check that the Extension workflow's publish job ran, and that the Marketplace page for **RTC Book D1a Link** lists the new version for macOS, Windows and Linux.
4. Make a GitHub release for `D1a.2.0` with a link to `docs/setup.md`. The guide's zip link is GitHub's archive of the workspace's `main` branch, so no zip is attached. If it should be a fixed copy instead, attach `T1D1-workspace-D1a.2.zip` made with `git archive --prefix=T1D1-workspace/ -o T1D1-workspace-D1a.2.zip main` in the workspace, and link that.
5. Open the workspace on a computer that has never used it, following the setup for its operating system in `docs/setup.md`, and run `hello-world` on the board.
6. The book's D1a.2 sections are on rtcbook.org (since 2026-12-06, release `v0.1.44` of `real-time-computing-parody`). Check the three items listed under "Before the release" against what was released.

## Order of the release steps

1. Point the workspace at the release image: its `.devcontainer/devcontainer.json` names `ghcr.io/rtc-book/d1a:2`. Run the workspace check, then push.
2. Tag `D1a.2.0` in this repository, with Rico's OK. The image workflow publishes `:2.0` and `:2`.
3. Publish the extension, with Rico's OK. The extension workflow's publish job publishes 2.0.3.
4. Push the book and deploy the site, when Rico says: push the book's `D1a.2` branch, merge it, and tag `v*`.
5. When the site is live, shrink `docs/setup.md` to a short page that points to `https://rtcbook.org/d1a-setup`, plus maintainers' notes: tests, release, and the Windows and macOS test plans. Update the extension's README and the workspace's README links. Commit with `[skip ci]`.
