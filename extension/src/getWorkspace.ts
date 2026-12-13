/**
 * The logic of "Get the Workspace": pick a folder, check Docker, write a small
 * bootstrap folder (.devcontainer/devcontainer.json and .rtcbook/source) that
 * the image's `rtcbook` then completes inside the container. No vscode import,
 * so it can be tested on its own; extension.ts wires it to the UI.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_REPOSITORY = 'https://github.com/rtc-book/T1D1-workspace.git';
export const DEFAULT_BRANCH = 'main';

export function defaultFolder(home: string): string {
  return path.join(home, 'rtc', 'T1D1-workspace');
}

/** The setup page, the walkthrough Set up RTC Book D1a: the extension's ID, #, and the walkthrough's id in package.json. */
export const SETUP_WALKTHROUGH = 'rtc-book.d1a-link#rtcbook.setup';

/**
 * Whether the extension opens the setup page when it starts: if it hasn't
 * before, the window is on this computer (not connected to a container), and
 * the default folder doesn't hold the workspace yet. VS Code doesn't always
 * open it when the extension is installed.
 */
export function shouldOpenSetup(s: { shown: boolean; remoteName: string | undefined; defaultState: FolderState }): boolean {
  return !s.shown && s.remoteName === undefined && s.defaultState !== 'workspace';
}

/** The URL of the repository's .devcontainer/devcontainer.json on GitHub, or undefined if it isn't a GitHub repository. */
export function rawDevcontainerUrl(repository: string, branch: string): string | undefined {
  const m = /^https:\/\/github\.com\/([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(repository.trim()) ?? /^git@github\.com:([^/\s]+)\/([^/\s]+?)(?:\.git)?$/.exec(repository.trim());
  if (!m) return undefined;
  return `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${branch}/.devcontainer/devcontainer.json`;
}

/** Removes // and /* comments, and leaves string contents (a URL has //) alone. */
function stripComments(text: string): string {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j + 1;
    } else if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
    } else if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 2;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** The "image" of a devcontainer.json (JSON with comments and trailing commas), or undefined. */
export function imageOf(devcontainerJson: string): string | undefined {
  try {
    const clean = stripComments(devcontainerJson).replace(/,(\s*[}\]])/g, '$1');
    const image = (JSON.parse(clean) as { image?: unknown }).image;
    return typeof image === 'string' ? image : undefined;
  } catch {
    return undefined;
  }
}

export type FolderState = 'absent' | 'empty' | 'workspace' | 'other';

/** Files that Finder and Windows Explorer put in a folder they show. A folder holding only these is empty. */
const SYSTEM_FILES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini']);

export function folderState(dir: string): FolderState {
  try {
    if (!fs.statSync(dir).isDirectory()) return 'other';
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ENOENT' ? 'absent' : 'other';
  }
  try {
    if (fs.existsSync(path.join(dir, '.devcontainer', 'devcontainer.json'))) return 'workspace';
    return fs.readdirSync(dir).every((name) => SYSTEM_FILES.has(name.toLowerCase())) ? 'empty' : 'other';
  } catch {
    return 'other';
  }
}

/**
 * The options of the folder dialog for Choose another folder…, which starts at
 * the home folder: fileUri (vscode.Uri.file) makes it a file: URI, so VS Code
 * shows the computer's own folder dialog in any window. With no start folder, a
 * window connected to a container shows VS Code's simple dialog on the
 * container's files, which refuses the computer's paths ("Please enter a path
 * that exists").
 */
export function folderDialogOptions<U>(home: string, fileUri: (p: string) => U) {
  return {
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    title: 'Choose the folder to put T1D1-workspace in',
    openLabel: 'Choose',
    defaultUri: fileUri(home),
  };
}

export interface FolderContext {
  platform: NodeJS.Platform;
  home: string;
  env: NodeJS.ProcessEnv;
  isNetworkDrive: (dir: string) => boolean;
}

/** A one-sentence reason the folder is a poor place for the workspace, or undefined. */
export function folderProblem(dir: string, ctx: FolderContext): string | undefined {
  const p = ctx.platform === 'win32' ? path.win32 : path.posix;
  const fold = (s: string) => (ctx.platform === 'win32' ? s.toLowerCase() : s);
  const within = (parent: string, child: string) => {
    const rel = p.relative(fold(p.resolve(parent)), fold(p.resolve(child)));
    return rel === '' || (!rel.startsWith('..') && !p.isAbsolute(rel));
  };
  const home = (...parts: string[]) => p.join(ctx.home, ...parts);

  if (ctx.platform === 'win32' && (dir.startsWith('\\\\') || dir.startsWith('//'))) {
    return 'This folder is on a network drive, which Docker may not be able to use; choose a folder on this computer.';
  }
  if (ctx.isNetworkDrive(dir)) {
    return 'This folder is on a network drive, which Docker may not be able to use; choose a folder on this computer.';
  }

  const oneDrive = [ctx.env.OneDrive, ctx.env.OneDriveCommercial, ctx.env.OneDriveConsumer].filter((s): s is string => !!s);
  const cloud = home('Library', 'CloudStorage');
  if (oneDrive.some((o) => within(o, dir)) || (within(cloud, dir) && /^onedrive/i.test(p.relative(cloud, dir).split(/[\\/]/)[0]))) {
    return 'This folder is synced by OneDrive, which can lock or move files the container is using; choose a folder that is not synced.';
  }

  const iCloudRoot = home('Library', 'Mobile Documents');
  const iCloudDesktop = p.join(iCloudRoot, 'com~apple~CloudDocs', 'Desktop');
  const iCloudDesktopOn = ctx.platform === 'darwin' && fs.existsSync(iCloudDesktop);
  if (within(iCloudRoot, dir) || (iCloudDesktopOn && (within(home('Desktop'), dir) || within(home('Documents'), dir)))) {
    return 'This folder is synced by iCloud Drive, which can move files out of the folder; choose a folder that is not synced.';
  }

  if (within(home('Dropbox'), dir) || (within(cloud, dir) && /^dropbox/i.test(p.relative(cloud, dir).split(/[\\/]/)[0]))) {
    return 'This folder is synced by Dropbox, which can lock or move files the container is using; choose a folder that is not synced.';
  }
  return undefined;
}

/**
 * Writes the folder the container opens: .rtcbook/source, where `rtcbook` gets
 * the rest, then the course's devcontainer.json, last because it makes the
 * folder a workspace (folderState). Call it on an absent or empty folder. If a
 * step fails, it removes the folders it made, so the folder is absent or empty
 * again, and throws the error.
 */
export function writeBootstrap(dir: string, devcontainerJson: string, repository: string, branch: string): void {
  const made: string[] = [];
  const mkdir = (d: string) => {
    const first = fs.mkdirSync(d, { recursive: true });
    if (first) made.push(first);
  };
  try {
    mkdir(dir);
    mkdir(path.join(dir, '.rtcbook'));
    fs.writeFileSync(path.join(dir, '.rtcbook', 'source'), `repository=${repository}\nbranch=${branch}\n`);
    mkdir(path.join(dir, '.devcontainer'));
    fs.writeFileSync(path.join(dir, '.devcontainer', 'devcontainer.json'), devcontainerJson);
  } catch (e) {
    for (const d of made.reverse()) {
      try {
        fs.rmSync(d, { recursive: true, force: true });
      } catch {
        // The error to report is the write's.
      }
    }
    throw e;
  }
}

/** Runs a command; code is -1 when it can't be started. */
export type Runner = (cmd: string, args: string[], timeoutMs: number) => Promise<{ code: number; stdout: string }>;

/**
 * The Runner for real commands. code is -1 only when the command isn't there
 * (ENOENT), 124 when the timeout stops it, and otherwise its exit code (1 when
 * it has none), so a slow command never reads as a missing one.
 */
export function execRunner(cmd: string, args: string[], timeoutMs: number): Promise<{ code: number; stdout: string; stderr: string }> {
  // Docker's helpers, such as docker-credential-desktop, are found on PATH: give
  // them the folder of a docker found elsewhere. (Windows' installer puts its
  // folder on PATH.)
  const env = path.isAbsolute(cmd) && process.platform !== 'win32'
    ? { ...process.env, PATH: [path.dirname(cmd), process.env.PATH].filter(Boolean).join(path.delimiter) }
    : process.env;
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: timeoutMs, env, windowsHide: true, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (!err) return resolve({ code: 0, stdout, stderr });
      const e = err as { code?: unknown; killed?: boolean };
      if (e.code === 'ENOENT') return resolve({ code: -1, stdout, stderr });
      if (e.killed) return resolve({ code: 124, stdout, stderr });
      resolve({ code: typeof e.code === 'number' && e.code !== -1 ? e.code : 1, stdout, stderr });
    });
  });
}

/**
 * Whether a command is there: an absolute path as it is, and a bare name in a
 * folder on PATH (as name or, on Windows, name.exe). platform gives PATH's
 * separator; the files are looked up on this computer.
 */
export function commandExists(cmd: string, env: NodeJS.ProcessEnv, platform: NodeJS.Platform): boolean {
  const isFile = (f: string) => {
    try {
      return fs.statSync(f).isFile();
    } catch {
      return false;
    }
  };
  if (path.isAbsolute(cmd)) return isFile(cmd);
  if (/[\\/]/.test(cmd)) return false;
  const dirs = (env.PATH ?? env.Path ?? '').split(platform === 'win32' ? ';' : ':').filter(Boolean);
  const names = platform === 'win32' ? [cmd, `${cmd}.exe`] : [cmd];
  return dirs.some((d) => names.some((n) => isFile(path.join(d, n))));
}

export async function dockerState(run: Runner, docker: string): Promise<'missing' | 'stopped' | 'running'> {
  const { code } = await run(docker, ['info', '--format', '{{.ServerVersion}}'], 15000);
  return code === -1 ? 'missing' : code === 0 ? 'running' : 'stopped';
}

/** The first known docker that exists ('docker' means the one on PATH), else 'docker'. */
export function dockerExecutable(platform: NodeJS.Platform, home: string, exists: (p: string) => boolean): string {
  const p = platform === 'win32' ? path.win32 : path.posix;
  const candidates = [
    'docker',
    '/usr/local/bin/docker',
    '/opt/homebrew/bin/docker',
    p.join(home, '.docker', 'bin', 'docker'),
    'C:\\Program Files\\Docker\\Docker\\resources\\bin\\docker.exe',
  ];
  return candidates.find((c) => exists(c)) ?? 'docker';
}

export function dockerDesktopStart(platform: NodeJS.Platform): { command: string; args: string[] } | undefined {
  if (platform === 'darwin') return { command: 'open', args: ['-a', 'Docker'] };
  if (platform === 'win32') return { command: 'C:\\Program Files\\Docker\\Docker\\Docker Desktop.exe', args: [] };
  return undefined;
}

/** Polls until Docker answers, or the timeout passes. */
export async function waitForDocker(run: Runner, docker: string, timeoutMs: number, intervalMs: number): Promise<boolean> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    if ((await dockerState(run, docker)) === 'running') return true;
    if (Date.now() + intervalMs > end) return false;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}
