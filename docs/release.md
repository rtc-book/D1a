# Releasing D1a.2.0

Steps for the instructor, in order. Commands run in a terminal on a computer with `git`, `gh` and Docker.

## Before the release

- [ ] The real-board checks pass on macOS: `test/hardware/run.sh`, and F5, Cmd-Shift-B and IntelliSense in the workspace.
- [ ] The extension's link works on Windows (with the driver installer) and on Linux (with the udev rule). Remove the "Not yet tested" warnings from A.3 of the book (`chapters/target-system-hardware-setup/d1a-setup.md`) for what was tested, and update the list of tested systems at its top and in `extension/README.md`.
- [ ] The repository has a `LICENSE` file (MIT, added 2026-12-06). The Marketplace needs one.
- [ ] The container package `ghcr.io/rtc-book/d1a` is public (done 2026-12-06).
- [ ] In VS Code, in `sandbox/main.c` and in a lab: Cmd-Shift-B and F5; Stop then F5 at once; closing a run's terminal stops the program on the board.
- [ ] The Marketplace publisher `rtc-book` exists, with a Trusted Publishing policy for the workflow (done 2026-12-06; version 2.0.0 was published from the branch that day). At <https://marketplace.visualstudio.com/manage>, sign in with a Microsoft account, choose **Create publisher**, and enter `rtc-book` as the ID and `RTC Book` as the name. Then open the publisher, choose **Trusted Publishing** > **Create**, and enter: policy name `Extension workflow`, repository owner `rtc-book`, repository `D1a`, workflow `extension.yml`, environment empty. No token or secret is needed.

- [ ] rtcbook.org already describes three things that D1a.2 doesn't do yet. Make each true before the release, or change the book (`real-time-computing-parody`, then a new `v*` tag and the `rtcbook-web` Deploy workflow):
  - `hello-world` runs on the development computer (`sandbox.mk`), and `lab0` is the first program for the board. The book says so in section 0.3 (`chapters/getting-started/the-eclipse-workspace-and-hello-world.md`, the paragraph and terminal output after `main.c`) and section 0.5 (`chapters/getting-started/getting-started-with-c.md`, first paragraph of "A sandbox for C").
  - `gh` is installed in the image. The book uses it in section C.2 (`chapters/git/a-remote-git-repository.md`).
  - The image tag `ghcr.io/rtc-book/d1a:2` exists. The book names it in section A.2 (`chapters/target-system-hardware-setup/specific-d1-development-systems.md`, the D1a.2 list) and in `versions.yaml` (D1, development container image). The release makes this one true.

## Names that change at the release

- [x] In T1D1-workspace's `.devcontainer/devcontainer.json`, change the image from `ghcr.io/rtc-book/d1a:edge` to `ghcr.io/rtc-book/d1a:2`.
- [x] For the tag `D1a.2.0`, the version in `extension/package.json` was `2.0.x`, as the publish job requires: 2.0.5, which went to the Marketplace from `main` on 2026-12-13, before the test runs. `main` now has 2.1.0, which the publish job of the tag `D1a.2.1` publishes (see "Patch releases" below).

## Release

Steps 1 to 4, 6 and 7 push, publish or deploy, so each needs Rico's OK first.

1. Tag `main` in this repository (needs Rico's OK). The tag starts the image and extension workflows and publishes the image tags `2.0` and `2`:

```
git tag -a D1a.2.0 -m "D1a.2.0" && git push origin D1a.2.0
```

   Check that the image has both platforms under the tags `2` and `2.0`:

```
docker manifest inspect ghcr.io/rtc-book/d1a:2 | grep architecture
```

2. Point the workspace at the release image, after step 1 has published it, so that Get the Workspace never names an image that doesn't exist yet. Make the changes listed under "Names that change at the release": in the workspace, `.devcontainer/devcontainer.json` names `ghcr.io/rtc-book/d1a:2`. Run the workspace check (`test/workspace-check.sh`) on it, then push the workspace's `main` branch (needs Rico's OK).
3. Publish the extension (needs Rico's OK). For the tag, the Extension workflow's publish job publishes the version in `extension/package.json`, or skips it if the Marketplace already has it. Check that the job ran, and that the Marketplace page for **RTC Book D1a Link** lists that version for macOS, Windows and Linux.
4. Push the book and deploy the site (needs Rico's OK). Done on 2026-12-13: release `v0.1.50` of `real-time-computing-parody` is on rtcbook.org. Check the three items listed under "Before the release" against what was released.
5. Open the workspace on a computer that has never used it, following the setup for its operating system in A.3 of the book (https://rtcbook.org/d1a-setup), and run `lab0` on the board.
6. Update the "not yet tested" note at the top of A.3 in the book (`chapters/target-system-hardware-setup/d1a-setup.md`) to what step 5 and the runs of the test plans in `test/hardware` tested. Push it (needs Rico's OK); the book's change reaches rtcbook.org with its next `v*` tag.
7. Done on 2026-12-15: `docs/setup.md` points to https://rtcbook.org/d1a-setup, and the guide check runs in the book's build (see `docs/setup.md`).

## Patch releases (D1a.2.1 and later)

A patch release D1a.2.N, such as D1a.2.3, publishes the image tags `2.N` and `2`, and the extension if it changed. The book names `2`, so each release keeps publishing it. The workspace names the release's own tag, `ghcr.io/rtc-book/d1a:2.N`, and each release points it at the new one: Dev Containers keeps using a tag the computer already has, and a rebuild gets a tag the computer doesn't have. Steps 2 to 4 push or publish, so each needs Rico's OK first.

When a release changes a message that A.3 quotes, change A.3 in the same release, and run the guide check on it before tagging (`docs/setup.md` says how). The book's build runs the check against D1a's `main` branch, so a message changed here fails the book's next build until A.3 matches.

1. If the extension changed since the last release, raise its version to 2.N.0: in `extension/`, run `npm version 2.N.0 --no-git-tag-version`, change the version in the version test (`extension/test/getWorkspace.test.ts`), and add the changes to `extension/CHANGELOG.md`. The tag's publish job publishes 2.N.x for the tag D1a.2.N, and skips a version the Marketplace already has. If the extension didn't change, leave its version: the tag's publish job skips it, as its version is older than 2.N. The image is published either way. A newer version, or another major, fails the job (`test/extension-release.js` decides). Before tagging, check the version:

```
node -p 'require("./extension/package.json").version'
```

2. Push `main` and wait until its Image and Extension workflows pass (needs Rico's OK).
3. Tag `main` and push the tag (needs Rico's OK). The tag publishes the image tags `2.N` and `2`, and the extension if its version is 2.N.x. For D1a.2.3:

```
git tag -a D1a.2.3 -m "D1a.2.3" && git push origin D1a.2.3
```

   Check that the image has both platforms under the tag `2.N`. If the extension changed, check that the Marketplace page for **RTC Book D1a Link** lists the new version for macOS, Windows and Linux. For D1a.2.3:

```
docker manifest inspect ghcr.io/rtc-book/d1a:2.3 | grep architecture
```

4. Point the workspace at the new image, after step 3 shows it under the tag `2.N` and the tag's run of the Image workflow has passed. That run's publish job smoke-tests the published image on both platforms after pushing it. Get the Workspace then never names an image that doesn't exist yet or that failed its checks. In T1D1-workspace's `.devcontainer/devcontainer.json`, name `ghcr.io/rtc-book/d1a:2.N`. Run the workspace check on it with that image, from this repository, giving the path of the T1D1-workspace checkout. It prints `workspace check: PASS`, and fails if the file names an image other than `D1A_IMAGE`. For D1a.2.3, with T1D1-workspace next to this repository:

```
D1A_IMAGE=ghcr.io/rtc-book/d1a:2.3 test/workspace-check.sh ../T1D1-workspace
```

   Then commit the change and push the workspace's `main` branch (needs Rico's OK).

   Students see the change at their next container start. The course's update brings the new `devcontainer.json`, and VS Code may offer to rebuild the container ("Configuration file(s) changed: devcontainer.json."). Until the container is rebuilt, each start and update prints `rtcbook: the course uses the development container …, and this one is …`, with the new release and the container's own. The rebuild gets the new image. A rebuild uses the `devcontainer.json` from before its own update, so in a workspace that has been open since before the release, the update comes first (the task **RTC Book: update the workspace**); otherwise it takes two rebuilds. Images before 2.3 don't have that message: students in a container from one of those see only VS Code's offer.

5. If the extension changed, update its expected version in step 6 of the test plans, `test/hardware/macos.md` and `test/hardware/windows.md`.
