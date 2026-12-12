/**
 * RTC Book D1a Link: connects a myRIO on USB to the D1a development
 * container. Runs on the computer (not in the container), because the board
 * is plugged into the computer.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as vscode from 'vscode';
import { Board, hostHasNiAddress, UsbBoards } from './board';
import { driverInstallOutcome, linuxFix, windowsDriverInstall } from './fix';
import { LinkController } from './link';
import { listenAddresses, Relay } from './relay';
import { anotherWindow, linkFailed, Status, statusFor, usbSupportFailed } from './status';

const PORT = 3922;
const IMAGE = 'ghcr.io/rtc-book/d1a';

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
    { dispose: () => { void stop(); } },
  );

  void (async () => {
    if (!vscode.workspace.getConfiguration('d1aLink').get<boolean>('enabled', true)) return;
    if (!(await isD1aWorkspace())) return;
    log(`D1a workspace: starting the USB link (${process.platform}, ${process.arch})`);
    await start();
  })().catch((e) => log(`can't start the link: ${e}`));
}

export function deactivate(): void {}

/** A dev container window whose devcontainer.json uses the D1a image. */
async function isD1aWorkspace(): Promise<boolean> {
  if (vscode.env.remoteName !== 'dev-container') return false;
  for (const folder of vscode.workspace.workspaceFolders ?? []) {
    for (const path of ['.devcontainer/devcontainer.json', '.devcontainer.json']) {
      try {
        const bytes = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(folder.uri, path));
        if (Buffer.from(bytes).toString('utf8').includes(IMAGE)) return true;
      } catch {
        // not there
      }
    }
  }
  return false;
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
