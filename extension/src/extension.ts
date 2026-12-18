/**
 * RTC Book D1a Link: connects a myRIO on USB to the D1a development
 * container, and gets the workspace (RTC Book: Get the Workspace). Runs on the
 * computer (not in the container), because the board is plugged into the
 * computer.
 */
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as vscode from 'vscode';
import { Board, hostHasNiAddress, UsbBoards } from './board';
import { driverInstallOutcome, linuxFix, windowsDriverInstall } from './fix';
import {
  commandExists,
  DEFAULT_BRANCH,
  DEFAULT_REPOSITORY,
  defaultFolder,
  dockerDesktopStart,
  dockerExecutable,
  dockerState,
  execRunner,
  folderDialogOptions,
  folderProblem,
  folderState,
  imageOf,
  rawDevcontainerUrl,
  SETUP_WALKTHROUGH,
  shouldOpenSetup,
  waitForDocker,
  writeBootstrap,
} from './getWorkspace';
import { LinkController } from './link';
import { listenAddresses, Relay } from './relay';
import { anotherWindow, linkFailed, Status, statusFor, usbSupportFailed } from './status';
import { otherTarget, parseTarget, Target, TARGET_FILE, targetStatus, TWIN_IN_IMAGE } from './target';
import { computerZone, isZoneName, TIMEZONE_FILE, timezoneToWrite } from './timezone';

const PORT = 3922;
const IMAGE = 'ghcr.io/rtc-book/d1a';
const DOCKER_DESKTOP = 'https://www.docker.com/products/docker-desktop/';

interface Running {
  relay: Relay;
  controller: LinkController<Board>;
  unwatch?: () => void;
}

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel('RTC Book D1a Link');
  const log = (line: string) => output.appendLine(`${new Date().toISOString()} ${line}`);
  const item = vscode.window.createStatusBarItem('d1aLink.status', vscode.StatusBarAlignment.Left, 100);
  item.name = 'RTC Book D1a Link';
  const show = (s: Status) => {
    item.text = s.text;
    item.tooltip = s.tooltip;
    item.command = s.command;
    item.show();
  };
  let running: Running | undefined;

  const stop = async () => {
    const r = running;
    running = undefined;
    r?.unwatch?.();
    await r?.controller.dispose();
    await r?.relay.close();
  };

  const start = async () => {
    await stop();
    const settings = vscode.workspace.getConfiguration('d1aLink');
    const addresses = listenAddresses(process.platform, os.networkInterfaces(), settings.get<string[]>('listenAddresses'));
    const relay = new Relay({ addresses, port: PORT, log });
    try {
      await relay.start();
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EADDRINUSE') {
        log(`UDP port ${PORT} is in use: another VS Code window (or another program) is running the link.`);
        show(anotherWindow());
        return;
      }
      // Such as EACCES, when Windows reserves the port, or EADDRNOTAVAIL from a
      // d1aLink.listenAddresses entry that isn't this computer's.
      log(`can't listen on UDP port ${PORT} at ${addresses.join(', ')}: ${(e as Error).message}`);
      show(linkFailed());
      return;
    }
    const usb = new UsbBoards(process.platform);
    let unwatch: (() => void) | undefined;
    try {
      unwatch = usb.watch(() => running?.controller.poke());
    } catch (e) {
      log(`can't load USB support: ${(e as Error).message}`);
      show(usbSupportFailed());
      await relay.close();
      return;
    }
    const controller = new LinkController({
      relay, usb, platform: process.platform, log, hostHasNiAddress,
      onState: (s) => show(statusFor(s)),
    });
    running = { relay, controller, unwatch };
    show(statusFor(relay.state));
    controller.start();
  };

  context.subscriptions.push(
    output,
    item,
    vscode.commands.registerCommand('d1aLink.showLog', () => output.show()),
    vscode.commands.registerCommand('d1aLink.restart', () => start().catch((e) => log(`can't start the link: ${e}`))),
    vscode.commands.registerCommand('d1aLink.fix', () => fix(context, output, log, () => {
      start().catch((e) => log(`can't start the link: ${e}`));
    })),
    vscode.commands.registerCommand('d1aLink.getWorkspace', () => getWorkspace(output, log).catch((e) => {
      log(`get the workspace: ${(e as Error).stack ?? e}`);
      void vscode.window.showErrorMessage(`Get the Workspace failed: ${(e as Error).message}`, 'Show Log').then((choice) => {
        if (choice) output.show();
      });
    })),
    { dispose: () => { void stop(); } },
  );

  openSetupOnce(context, log).catch((e) => log(`can't open the setup page: ${e}`));

  void (async () => {
    const folder = await d1aWorkspace();
    if (!folder) return;
    writeTimezone(folder, log).catch((e) => log(`can't write ${TIMEZONE_FILE}: ${e}`));
    showTarget(context, folder, log).catch((e) => log(`can't show where labs run: ${e}`));
    if (!vscode.workspace.getConfiguration('d1aLink').get<boolean>('enabled', true)) return;
    log(`D1a workspace: starting the USB link (${process.platform}, ${process.arch})`);
    await start();
  })().catch((e) => log(`can't start the link: ${e}`));
}

export function deactivate(): void {}

/** The globalState key that records that the extension opened the setup page. */
const SETUP_SHOWN = 'rtcbook.setupShown';

/** Opens the setup page once, after the extension is installed (shouldOpenSetup). */
async function openSetupOnce(context: vscode.ExtensionContext, log: Log): Promise<void> {
  const open = shouldOpenSetup({
    shown: context.globalState.get<boolean>(SETUP_SHOWN, false),
    remoteName: vscode.env.remoteName,
    defaultState: folderState(defaultFolder(os.homedir())),
  });
  if (!open) return;
  await vscode.commands.executeCommand('workbench.action.openWalkthrough', SETUP_WALKTHROUGH, false);
  await context.globalState.update(SETUP_SHOWN, true);
  log('opened the setup page, Set up RTC Book D1a, as the extension started for the first time');
}

/**
 * The status bar's "Runs on" item, which shows whether labs run on the myRIO or
 * on the T1a twin, and switches between them with a click. Not shown if the
 * container is a release without the twin.
 */
async function showTarget(context: vscode.ExtensionContext, folder: vscode.Uri, log: Log): Promise<void> {
  try {
    await vscode.workspace.fs.stat(folder.with({ path: TWIN_IN_IMAGE }));
  } catch {
    return;
  }
  const file = vscode.Uri.joinPath(folder, TARGET_FILE);
  const read = async (): Promise<Target> => {
    let bytes: Uint8Array;
    try {
      bytes = await vscode.workspace.fs.readFile(file);
    } catch (e) {
      if (e instanceof vscode.FileSystemError && e.code === 'FileNotFound') return parseTarget(undefined);
      throw e;
    }
    return parseTarget(Buffer.from(bytes).toString('utf8'));
  };
  // To the left of the link's item, which has priority 100.
  const item = vscode.window.createStatusBarItem('d1aLink.target', vscode.StatusBarAlignment.Left, 101);
  item.name = 'RTC Book: Where Labs Run';
  item.command = 'd1aLink.switchTarget';
  const refresh = async () => {
    const s = targetStatus(await read());
    item.text = s.text;
    item.tooltip = s.tooltip;
    item.backgroundColor = s.warning ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined;
    item.show();
  };
  const update = () => void refresh().catch((e) => log(`can't read ${TARGET_FILE}: ${e}`));
  // The task RTC Book: use the T1a twin and the command myrio target write the file too.
  const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, TARGET_FILE));
  context.subscriptions.push(
    item,
    watcher,
    watcher.onDidCreate(update),
    watcher.onDidChange(update),
    watcher.onDidDelete(update),
    // In case a change was missed, such as one made on the computer.
    vscode.window.onDidChangeWindowState((w) => { if (w.focused) update(); }),
    vscode.commands.registerCommand('d1aLink.switchTarget', async () => {
      try {
        const target = otherTarget(await read());
        await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(file, '..'));
        await vscode.workspace.fs.writeFile(file, Buffer.from(`${target}\n`));
        log(`labs now run on ${target === 'twin' ? 'the T1a twin' : 'the myRIO'}`);
        await refresh();
      } catch (e) {
        log(`can't write ${TARGET_FILE}: ${e}`);
        void vscode.window.showErrorMessage(`Can't change where labs run: ${(e as Error).message}`);
      }
    }),
  );
  await vscode.commands.executeCommand('setContext', 'd1aLink.hasTwin', true);
  await refresh();
}

/**
 * Writes the computer's time zone to the workspace's .myrio/timezone, where the
 * container (D1a.2.15 and later) sets its own zone from it (timezone.ts). Only
 * when the file says something else, so a window that starts changes nothing.
 */
async function writeTimezone(folder: vscode.Uri, log: Log): Promise<void> {
  const file = vscode.Uri.joinPath(folder, TIMEZONE_FILE);
  let current: string | undefined;
  try {
    current = Buffer.from(await vscode.workspace.fs.readFile(file)).toString('utf8');
  } catch (e) {
    if (!(e instanceof vscode.FileSystemError && e.code === 'FileNotFound')) throw e;
  }
  const zone = computerZone();
  if (zone === undefined || !isZoneName(zone)) {
    log(`the computer's time zone, ${zone}, isn't a zone name, so the container's stays as it is`);
    return;
  }
  const text = timezoneToWrite(zone, current);
  if (text === undefined) return;
  await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(file, '..'));
  await vscode.workspace.fs.writeFile(file, Buffer.from(text));
  log(`wrote the computer's time zone, ${zone}, to ${TIMEZONE_FILE}, for the container`);
}

/** The workspace folder of a dev container window whose devcontainer.json uses the D1a image. */
async function d1aWorkspace(): Promise<vscode.Uri | undefined> {
  if (vscode.env.remoteName !== 'dev-container') return undefined;
  for (const folder of vscode.workspace.workspaceFolders ?? []) {
    for (const path of ['.devcontainer/devcontainer.json', '.devcontainer.json']) {
      try {
        const bytes = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(folder.uri, path));
        if (Buffer.from(bytes).toString('utf8').includes(IMAGE)) return folder.uri;
      } catch {
        // not there
      }
    }
  }
  return undefined;
}

/** One-time setup of the board on this computer (the status bar's "needs driver" or "needs permission"). */
function fix(context: vscode.ExtensionContext, output: vscode.OutputChannel, log: (line: string) => void, retry: () => void): void {
  if (process.platform === 'win32') {
    const script = context.asAbsolutePath(path.join('windows', 'install-myrio-driver.ps1'));
    if (fs.existsSync(script)) {
      void installDriver(script, output, log, retry);
      return;
    }
  }
  if (process.platform === 'linux') {
    const { command, args } = linuxFix();
    log('setting up permission for the myRIO: pkexec writes /etc/udev/rules.d/70-rtc-book-d1a.rules');
    execFile(command, args, (err, _stdout, stderr) => {
      if (stderr.trim()) log(stderr.trim());
      if (err) {
        // pkexec exits with 126 when the password prompt is dismissed.
        const cancelled = (err as { code?: unknown }).code === 126;
        log(cancelled ? 'setup cancelled' : `setup failed: ${err.message}`);
        void vscode.window.showErrorMessage(cancelled
          ? 'Setup was cancelled.'
          : 'Setup failed. The D1a setup guide gives a command to run in a terminal instead.');
        return;
      }
      log('permission set up');
      retry();
      void vscode.window.showInformationMessage(
        'The myRIO is set up on this computer. If the status bar still says "needs permission", unplug the USB cable and plug it in again.');
    });
    return;
  }
  const steps: Partial<Record<NodeJS.Platform, string>> = {
    darwin: 'macOS needs nothing installed for the myRIO.',
    win32: 'Windows needs a driver for the myRIO, once per computer, and installing one needs an administrator account. See "Windows: the board\'s driver" in the D1a setup guide.',
  };
  void vscode.window.showInformationMessage(steps[process.platform] ?? 'Nothing to set up on this computer.');
}

let installing = false;

/** Windows: installs WinUSB for the board, with one administrator prompt, and restarts the link. */
async function installDriver(script: string, output: vscode.OutputChannel, log: (line: string) => void, retry: () => void): Promise<void> {
  if (installing) return;
  installing = true;
  const logFile = path.join(os.tmpdir(), `d1a-driver-${process.pid}-${Date.now()}.log`);
  try {
    const { command, args } = windowsDriverInstall(script, logFile);
    log("installing the myRIO's driver (WinUSB): Windows asks for an administrator's permission");
    const code = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: "Installing the myRIO's driver. Windows asks for an administrator's permission." },
      () => new Promise<number>((resolve) => {
        execFile(command, args, { windowsHide: true }, (err, _stdout, stderr) => {
          if (stderr.trim()) log(stderr.trim());
          const exit = (err as { code?: unknown } | null)?.code;
          resolve(err ? (typeof exit === 'number' ? exit : 1) : 0);
        });
      }));
    try {
      for (const line of fs.readFileSync(logFile, 'utf8').split(/\r?\n/)) if (line.trim()) log(`driver install: ${line.trim()}`);
    } catch {
      // No log: the script didn't run, such as when the prompt was canceled.
    }
    const outcome = driverInstallOutcome(code);
    log(`driver install ended with exit code ${code}`);
    if (outcome.ok) {
      retry();
      void vscode.window.showInformationMessage(outcome.message);
    } else {
      const choice = await vscode.window.showErrorMessage(outcome.message, 'Show Log');
      if (choice) output.show();
    }
  } finally {
    installing = false;
    fs.rm(logFile, { force: true }, () => {});
  }
}

type Log = (line: string) => void;
type Progress = vscode.Progress<{ message?: string }>;

/** Runs commands for Get the Workspace (a Runner): -1 when one isn't there, 124 on a timeout. */
const run = execRunner;

let getting = false;

/**
 * RTC Book: Get the Workspace. Checks Docker, picks the folder, writes the
 * bootstrap folder (the course's devcontainer.json and .rtcbook/source), and
 * opens it in its container, where the image's rtcbook gets the rest.
 */
async function getWorkspace(output: vscode.OutputChannel, log: Log): Promise<void> {
  if (getting) return;
  getting = true;
  try {
    const settings = vscode.workspace.getConfiguration('rtcbook.workspace');
    const repository = settings.get<string>('repository', DEFAULT_REPOSITORY).trim() || DEFAULT_REPOSITORY;
    const branch = settings.get<string>('branch', DEFAULT_BRANCH).trim() || DEFAULT_BRANCH;
    const url = rawDevcontainerUrl(repository, branch);
    if (!url) {
      void vscode.window.showErrorMessage(`The setting rtcbook.workspace.repository must be a GitHub repository, such as ${DEFAULT_REPOSITORY}.`);
      return;
    }
    log(`get the workspace: ${repository}, branch ${branch}`);

    const docker = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: 'RTC Book' },
      (progress) => readyDocker(progress, log));
    if (!docker) return;

    const dir = await pickFolder(log);
    if (!dir) return;

    if (folderState(dir) === 'workspace') {
      log(`get the workspace: ${dir} holds the workspace; opening it`);
    } else {
      const written = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: 'RTC Book' },
        (progress) => writeWorkspace(dir, repository, branch, url, docker, progress, output, log));
      if (!written) return;
    }
    await openInContainer(dir, log);
  } finally {
    getting = false;
  }
}

/** Step 1: the docker command, once Docker answers, or undefined after saying why not. */
async function readyDocker(progress: Progress, log: Log): Promise<string | undefined> {
  progress.report({ message: 'Checking Docker…' });
  const docker = dockerExecutable(process.platform, os.homedir(), (p) => commandExists(p, process.env, process.platform));
  const state = await dockerState(run, docker);
  log(`get the workspace: docker is ${docker}, ${state}`);
  if (state === 'running') return docker;
  if (state === 'missing') {
    void vscode.window.showErrorMessage("Docker isn't installed. Install Docker Desktop, start it, and try again.", 'Get Docker Desktop').then((choice) => {
      if (choice) void vscode.env.openExternal(vscode.Uri.parse(DOCKER_DESKTOP));
    });
    return undefined;
  }
  const start = dockerDesktopStart(process.platform);
  if (!start) {
    // Linux: docker info also fails for a user who isn't in the docker group.
    const { stderr } = await run(docker, ['info'], 15000);
    if (/permission denied/i.test(stderr)) {
      log(`get the workspace: ${stderr.trim()}`);
      void vscode.window.showErrorMessage("Docker doesn't let you use it. Add yourself to the docker group with: sudo usermod -aG docker $USER, then log out and back in.");
      return undefined;
    }
    void vscode.window.showErrorMessage("Docker isn't running. Start it with: sudo systemctl start docker");
    return undefined;
  }
  progress.report({ message: 'Starting Docker Desktop…' });
  log(`get the workspace: starting Docker Desktop: ${[start.command, ...start.args].join(' ')}`);
  try {
    const child = spawn(start.command, start.args, { detached: true, stdio: 'ignore' });
    child.on('error', (e) => log(`get the workspace: can't start Docker Desktop: ${e.message}`));
    child.unref();
  } catch (e) {
    log(`get the workspace: can't start Docker Desktop: ${(e as Error).message}`);
  }
  if (await waitForDocker(run, docker, 180000, 2000)) {
    log('get the workspace: Docker is running');
    return docker;
  }
  log("get the workspace: Docker didn't answer within 180 s");
  void vscode.window.showErrorMessage("Docker Desktop didn't start. Start it, wait until it shows Engine running, and try again.");
  return undefined;
}

/** Step 2: a folder that is absent, empty or holds the workspace, or undefined if the student stops. */
async function pickFolder(log: Log): Promise<string | undefined> {
  const suggested = defaultFolder(os.homedir());
  const here: vscode.QuickPickItem = { label: `Put it in ${suggested}` };
  const elsewhere: vscode.QuickPickItem = {
    label: 'Choose another folder…',
    detail: 'The workspace goes in a folder named T1D1-workspace inside the folder you choose.',
  };
  const pick = await vscode.window.showQuickPick([here, elsewhere], {
    title: 'RTC Book: Get the Workspace',
    placeHolder: 'Where to put the workspace',
    ignoreFocusOut: true,
  });
  if (!pick) return undefined;
  let dir = pick === here ? suggested : await chooseFolder();
  while (dir) {
    const network = await isNetworkDrive(dir);
    const problem = folderProblem(dir, { platform: process.platform, home: os.homedir(), env: process.env, isNetworkDrive: () => network });
    if (problem) {
      log(`get the workspace: ${dir}: ${problem}`);
      const choice = await vscode.window.showWarningMessage(problem, { modal: true, detail: dir }, 'Choose Another Folder', 'Use It Anyway');
      if (choice === 'Choose Another Folder') {
        dir = await chooseFolder();
        continue;
      }
      if (choice !== 'Use It Anyway') return undefined;
    }
    if (folderState(dir) !== 'other') return dir;
    log(`get the workspace: ${dir} has other files in it`);
    const choice = await vscode.window.showWarningMessage(
      'This folder already has other files in it; choose another folder.', { modal: true, detail: dir }, 'Choose Another Folder');
    if (choice !== 'Choose Another Folder') return undefined;
    dir = await chooseFolder();
  }
  return undefined;
}

/** The folder dialog. The workspace goes in T1D1-workspace inside the chosen folder, unless the chosen folder is that one. */
async function chooseFolder(): Promise<string | undefined> {
  const uris = await vscode.window.showOpenDialog(folderDialogOptions(os.homedir(), (p) => vscode.Uri.file(p)));
  const chosen = uris?.[0]?.fsPath;
  if (!chosen) return undefined;
  if (path.basename(chosen) === 'T1D1-workspace' || folderState(chosen) === 'workspace') return chosen;
  return path.join(chosen, 'T1D1-workspace');
}

/** Windows: whether the folder's drive is a network drive, such as a mapped H:. */
async function isNetworkDrive(dir: string): Promise<boolean> {
  if (process.platform !== 'win32') return false;
  const drive = /^([a-zA-Z]):/.exec(dir)?.[1];
  if (!drive) return false;
  const { code, stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(New-Object System.IO.DriveInfo '${drive}').DriveType`], 15000);
  return code === 0 && stdout.trim() === 'Network';
}

/** Steps 3 to 5: the course's devcontainer.json from GitHub, its image, and the bootstrap folder. */
async function writeWorkspace(
  dir: string, repository: string, branch: string, url: string, docker: string,
  progress: Progress, output: vscode.OutputChannel, log: Log,
): Promise<boolean> {
  const showLog = (choice: string | undefined) => {
    if (choice) output.show();
  };
  progress.report({ message: "Getting the workspace's settings from GitHub…" });
  let json: string;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (res.status === 404) {
      log(`get the workspace: ${url}: 404`);
      void vscode.window.showErrorMessage(
        `GitHub has no .devcontainer/devcontainer.json in ${repository} on the branch ${branch}. Check the settings rtcbook.workspace.repository and rtcbook.workspace.branch.`);
      return false;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    json = await res.text();
  } catch (e) {
    log(`get the workspace: can't get ${url}: ${(e as Error).message}`);
    void vscode.window.showErrorMessage("Can't reach GitHub. Check the internet connection, and try again.");
    return false;
  }
  const image = imageOf(json);
  if (!image) {
    log(`get the workspace: ${url} names no image`);
    void vscode.window.showErrorMessage(`The .devcontainer/devcontainer.json in ${repository} names no image.`);
    return false;
  }

  progress.report({ message: 'Getting the development container (about 220 MB)…' });
  log(`get the workspace: ${docker} pull ${image}`);
  const pull = await run(docker, ['pull', image], 600000);
  if (pull.code !== 0) {
    log(`get the workspace: docker pull ended with exit code ${pull.code}`);
    for (const line of pull.stderr.split(/\r?\n/)) if (line.trim()) log(`docker: ${line.trim()}`);
    void vscode.window.showErrorMessage(
      "Docker couldn't get the development container. Check the internet connection, and try again.", 'Show Log').then(showLog);
    return false;
  }

  const state = folderState(dir);
  if (state !== 'absent' && state !== 'empty') {
    log(`get the workspace: ${dir} changed while Docker got the development container (${state}); not writing`);
    void vscode.window.showErrorMessage(`${dir} changed while Docker got the development container. Run RTC Book: Get the Workspace again.`);
    return false;
  }
  try {
    writeBootstrap(dir, json, repository, branch);
  } catch (e) {
    log(`get the workspace: can't write ${dir}: ${(e as Error).message}`);
    void vscode.window.showErrorMessage(
      `Can't write to ${dir}. Check that you can save files there, or choose another folder, and try again.`, 'Show Log').then(showLog);
    return false;
  }
  log(`get the workspace: wrote ${path.join(dir, '.devcontainer', 'devcontainer.json')} and ${path.join(dir, '.rtcbook', 'source')}`);
  return true;
}

/** Step 6: Dev Containers opens the folder in its container; failing that, VS Code opens it and offers Reopen in Container. */
async function openInContainer(dir: string, log: Log): Promise<void> {
  const uri = vscode.Uri.file(dir);
  // This window, unless it already has a folder open.
  const forceNewWindow = (vscode.workspace.workspaceFolders?.length ?? 0) > 0 || vscode.workspace.workspaceFile !== undefined;
  try {
    await vscode.commands.executeCommand('remote-containers.openFolder', uri, { forceNewWindow });
    log(`get the workspace: opening ${dir} in its container`);
  } catch (e) {
    log(`get the workspace: Dev Containers can't open ${dir} (${(e as Error).message}); opening the folder instead`);
    await vscode.commands.executeCommand('vscode.openFolder', uri, { forceNewWindow });
  }
}
