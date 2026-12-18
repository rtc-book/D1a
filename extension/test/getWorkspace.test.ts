import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
  Runner,
  SETUP_WALKTHROUGH,
  shouldOpenSetup,
  waitForDocker,
  writeBootstrap,
} from '../src/getWorkspace';

// A copy of the workspace's .devcontainer/devcontainer.json, with its comments.
const REAL_DEVCONTAINER = fs.readFileSync(path.join(__dirname, '..', '..', 'test', 'fixtures', 'devcontainer.jsonc'), 'utf8');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'd1a-ws-'));

test('defaultFolder is rtc/T1D1-workspace under the home folder', () => {
  assert.equal(defaultFolder('/Users/ana'), path.join('/Users/ana', 'rtc', 'T1D1-workspace'));
  const win = path.win32.join('C:\\Users\\José García', 'rtc', 'T1D1-workspace');
  assert.ok(win.includes('rtc') && win.includes('T1D1-workspace'));
  assert.ok(defaultFolder('C:\\Users\\José García').includes('José García'));
  assert.ok(defaultFolder('C:\\Users\\José García').includes('rtc'));
  assert.ok(defaultFolder('C:\\Users\\José García').includes('T1D1-workspace'));
});

test('rawDevcontainerUrl handles GitHub HTTPS and SSH, and nothing else', () => {
  const want = 'https://raw.githubusercontent.com/rtc-book/T1D1-workspace/main/.devcontainer/devcontainer.json';
  assert.equal(rawDevcontainerUrl('https://github.com/rtc-book/T1D1-workspace.git', 'main'), want);
  assert.equal(rawDevcontainerUrl('https://github.com/rtc-book/T1D1-workspace', 'main'), want);
  assert.equal(rawDevcontainerUrl('git@github.com:rtc-book/T1D1-workspace.git', 'main'), want);
  assert.equal(
    rawDevcontainerUrl('https://github.com/ana/fork.git', 'lab1'),
    'https://raw.githubusercontent.com/ana/fork/lab1/.devcontainer/devcontainer.json',
  );
  assert.equal(rawDevcontainerUrl('https://gitlab.com/rtc-book/T1D1-workspace.git', 'main'), undefined);
  assert.equal(rawDevcontainerUrl('not a url', 'main'), undefined);
});

test('imageOf reads the image from the real devcontainer.json, comments and all', () => {
  // The workspace names a release's own tag, such as 2.3.
  assert.equal(imageOf(REAL_DEVCONTAINER), 'ghcr.io/rtc-book/d1a:2.3');
  // The same with Windows line endings.
  assert.equal(imageOf(REAL_DEVCONTAINER.replace(/\n/g, '\r\n')), 'ghcr.io/rtc-book/d1a:2.3');
  assert.equal(imageOf('{ "name": "x" }'), undefined);
  assert.equal(imageOf('not json'), undefined);
});

test('folderState tells absent, empty, workspace and other apart', () => {
  const root = tmp();
  try {
    assert.equal(folderState(path.join(root, 'nope')), 'absent');
    const empty = path.join(root, 'empty');
    fs.mkdirSync(empty);
    assert.equal(folderState(empty), 'empty');
    const other = path.join(root, 'other');
    fs.mkdirSync(other);
    fs.writeFileSync(path.join(other, 'notes.txt'), 'x');
    assert.equal(folderState(other), 'other');
    const ws = path.join(root, 'ws');
    fs.mkdirSync(path.join(ws, '.devcontainer'), { recursive: true });
    fs.writeFileSync(path.join(ws, '.devcontainer', 'devcontainer.json'), '{}');
    assert.equal(folderState(ws), 'workspace');
    // Only the bootstrap files: still a workspace.
    const boot = path.join(root, 'boot');
    writeBootstrap(boot, '{}', 'https://github.com/rtc-book/T1D1-workspace.git', 'main');
    assert.deepEqual(fs.readdirSync(boot).sort(), ['.devcontainer', '.rtcbook']);
    assert.equal(folderState(boot), 'workspace');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('folderState calls a folder holding only .DS_Store, Thumbs.db or desktop.ini empty', () => {
  const root = tmp();
  try {
    const cases = [['.DS_Store'], ['Thumbs.db'], ['desktop.ini'], ['Desktop.ini'], ['.DS_Store', 'Thumbs.db', 'desktop.ini']];
    for (const [i, names] of cases.entries()) {
      const dir = path.join(root, String(i));
      fs.mkdirSync(dir);
      for (const n of names) fs.writeFileSync(path.join(dir, n), 'x');
      assert.equal(folderState(dir), 'empty', names.join(', '));
      fs.writeFileSync(path.join(dir, 'notes.txt'), 'x');
      assert.equal(folderState(dir), 'other', `${names.join(', ')} and notes.txt`);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('writeBootstrap works in a folder with spaces and an accent', () => {
  const root = tmp();
  try {
    const dir = path.join(root, 'rtc José García');
    writeBootstrap(dir, REAL_DEVCONTAINER, 'https://github.com/rtc-book/T1D1-workspace.git', 'main');
    assert.equal(fs.readFileSync(path.join(dir, '.devcontainer', 'devcontainer.json'), 'utf8'), REAL_DEVCONTAINER);
    assert.equal(
      fs.readFileSync(path.join(dir, '.rtcbook', 'source'), 'utf8'),
      'repository=https://github.com/rtc-book/T1D1-workspace.git\nbranch=main\n',
    );
    assert.equal(folderState(dir), 'workspace');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

const REPO = 'https://github.com/rtc-book/T1D1-workspace.git';

/** Makes fs.writeFileSync fail, as a full disk would, for a file of this name, and records every write. */
function failWrites(name: string | undefined, writes: string[] = []) {
  const write = fs.writeFileSync;
  return mock.method(fs, 'writeFileSync', (file: fs.PathOrFileDescriptor, data: string | NodeJS.ArrayBufferView, options?: fs.WriteFileOptions) => {
    writes.push(String(file));
    if (name !== undefined && path.basename(String(file)) === name) {
      throw Object.assign(new Error(`ENOSPC: no space left on device, open '${String(file)}'`), { code: 'ENOSPC' });
    }
    return write(file, data, options);
  });
}

test('writeBootstrap writes source before devcontainer.json, and a failed write removes only what it made', () => {
  const root = tmp();
  const dir = path.join(root, 'ws');
  // The test's own: a folder where devcontainer.json goes, so writing it fails (EISDIR).
  fs.mkdirSync(path.join(dir, '.devcontainer', 'devcontainer.json'), { recursive: true });
  const writes: string[] = [];
  const spy = failWrites(undefined, writes);
  try {
    assert.throws(() => writeBootstrap(dir, '{}', REPO, 'lab1'), { code: 'EISDIR' });
    assert.deepEqual(writes.map((w) => path.relative(dir, w)), [
      path.join('.rtcbook', 'source'),
      path.join('.devcontainer', 'devcontainer.json'),
    ]);
    // .rtcbook, which this write made, is gone; the test's folder stays.
    assert.deepEqual(fs.readdirSync(dir), ['.devcontainer']);
    assert.deepEqual(fs.readdirSync(path.join(dir, '.devcontainer')), ['devcontainer.json']);
    assert.ok(fs.statSync(path.join(dir, '.devcontainer', 'devcontainer.json')).isDirectory());
  } finally {
    spy.mock.restore();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a failed writeBootstrap into an absent folder removes the folders it made', () => {
  const root = tmp();
  const dir = path.join(root, 'rtc', 'T1D1-workspace');
  try {
    for (const name of ['source', 'devcontainer.json']) {
      const spy = failWrites(name);
      try {
        assert.throws(() => writeBootstrap(dir, '{}', REPO, 'main'), { code: 'ENOSPC' }, name);
      } finally {
        spy.mock.restore();
      }
      assert.deepEqual(fs.readdirSync(root), [], name);
      assert.equal(folderState(dir), 'absent', name);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a failed writeBootstrap into an empty folder leaves it empty', () => {
  const root = tmp();
  const dir = path.join(root, 'T1D1-workspace');
  fs.mkdirSync(dir);
  try {
    for (const name of ['source', 'devcontainer.json']) {
      const spy = failWrites(name);
      try {
        assert.throws(() => writeBootstrap(dir, '{}', REPO, 'main'), { code: 'ENOSPC' }, name);
      } finally {
        spy.mock.restore();
      }
      assert.deepEqual(fs.readdirSync(dir), [], name);
      assert.equal(folderState(dir), 'empty', name);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('writeBootstrap into a folder holding only .DS_Store leaves .DS_Store where it is', () => {
  const root = tmp();
  try {
    const dir = path.join(root, 'T1D1-workspace');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, '.DS_Store'), 'finder');
    assert.equal(folderState(dir), 'empty');
    writeBootstrap(dir, REAL_DEVCONTAINER, REPO, 'main');
    assert.deepEqual(fs.readdirSync(dir).sort(), ['.DS_Store', '.devcontainer', '.rtcbook']);
    assert.equal(fs.readFileSync(path.join(dir, '.DS_Store'), 'utf8'), 'finder');
    assert.equal(folderState(dir), 'workspace');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a failed writeBootstrap into a folder holding only .DS_Store leaves only .DS_Store', () => {
  const root = tmp();
  const dir = path.join(root, 'T1D1-workspace');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, '.DS_Store'), 'finder');
  try {
    for (const name of ['source', 'devcontainer.json']) {
      const spy = failWrites(name);
      try {
        assert.throws(() => writeBootstrap(dir, '{}', REPO, 'main'), { code: 'ENOSPC' }, name);
      } finally {
        spy.mock.restore();
      }
      assert.deepEqual(fs.readdirSync(dir), ['.DS_Store'], name);
      assert.equal(folderState(dir), 'empty', name);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('folderProblem accepts ordinary folders', () => {
  const none = () => false;
  assert.equal(folderProblem(defaultFolder('/Users/ana'), { platform: 'darwin', home: '/Users/ana', env: {}, isNetworkDrive: none }), undefined);
  assert.equal(
    folderProblem('C:\\Users\\José García\\rtc\\T1D1-workspace', { platform: 'win32', home: 'C:\\Users\\José García', env: {}, isNetworkDrive: none }),
    undefined,
  );
});

test('folderProblem names network drives', () => {
  const win = { platform: 'win32' as const, home: 'C:\\Users\\a', env: {} };
  assert.match(folderProblem('\\\\server\\home\\rtc', { ...win, isNetworkDrive: () => false }) ?? '', /network/i);
  assert.match(folderProblem('H:\\rtc', { ...win, isNetworkDrive: () => true }) ?? '', /network/i);
});

test('folderProblem names OneDrive, iCloud and Dropbox folders', () => {
  const none = () => false;
  assert.match(
    folderProblem('C:\\Users\\a\\OneDrive\\rtc', { platform: 'win32', home: 'C:\\Users\\a', env: { OneDrive: 'C:\\Users\\a\\OneDrive' }, isNetworkDrive: none }) ?? '',
    /OneDrive/,
  );
  assert.match(
    folderProblem('/Users/ana/Library/CloudStorage/OneDrive-Uni/rtc', { platform: 'darwin', home: '/Users/ana', env: {}, isNetworkDrive: none }) ?? '',
    /OneDrive/,
  );
  assert.match(
    folderProblem('/Users/ana/Library/Mobile Documents/x', { platform: 'darwin', home: '/Users/ana', env: {}, isNetworkDrive: none }) ?? '',
    /iCloud/,
  );
  assert.match(folderProblem('/Users/ana/Dropbox/rtc', { platform: 'darwin', home: '/Users/ana', env: {}, isNetworkDrive: none }) ?? '', /Dropbox/);
});

test('dockerState maps the Runner result', async () => {
  const run = (code: number): Runner => async () => ({ code, stdout: '' });
  assert.equal(await dockerState(run(-1), 'docker'), 'missing');
  assert.equal(await dockerState(run(1), 'docker'), 'stopped');
  assert.equal(await dockerState(run(0), 'docker'), 'running');
  let seen: string[] = [];
  await dockerState(async (cmd, args) => ((seen = [cmd, ...args]), { code: 0, stdout: '' }), '/x/docker');
  assert.deepEqual(seen, ['/x/docker', 'info', '--format', '{{.ServerVersion}}']);
});

test('waitForDocker is true once Docker answers, false after the timeout', async () => {
  let calls = 0;
  const third: Runner = async () => ({ code: ++calls >= 3 ? 0 : 1, stdout: '' });
  assert.equal(await waitForDocker(third, 'docker', 1000, 1), true);
  assert.equal(calls, 3);
  const never: Runner = async () => ({ code: 1, stdout: '' });
  assert.equal(await waitForDocker(never, 'docker', 20, 1), false);
});

test('dockerDesktopStart per platform', () => {
  assert.deepEqual(dockerDesktopStart('darwin'), { command: 'open', args: ['-a', 'Docker'] });
  assert.deepEqual(dockerDesktopStart('win32'), { command: 'C:\\Program Files\\Docker\\Docker\\Docker Desktop.exe', args: [] });
  assert.equal(dockerDesktopStart('linux'), undefined);
});

test('dockerExecutable picks the first known location that exists', () => {
  assert.equal(dockerExecutable('darwin', '/Users/ana', (p) => p === '/opt/homebrew/bin/docker'), '/opt/homebrew/bin/docker');
  assert.equal(dockerExecutable('darwin', '/Users/ana', () => false), 'docker');
});

test('folderState calls a file or an unreadable path other, not absent or an error', (t) => {
  const root = tmp();
  const locked = path.join(root, 'locked');
  try {
    const file = path.join(root, 'file.txt');
    fs.writeFileSync(file, 'x');
    assert.equal(folderState(file), 'other');
    if (process.platform === 'win32' || (process.getuid && process.getuid() === 0)) {
      t.diagnostic('permissions do not apply here; skipping the mode 000 cases');
      return;
    }
    fs.mkdirSync(path.join(locked, 'inner'), { recursive: true });
    fs.chmodSync(locked, 0o000);
    assert.equal(folderState(locked), 'other');
    assert.equal(folderState(path.join(locked, 'inner')), 'other');
    assert.equal(folderState(path.join(locked, 'nope')), 'other');
  } finally {
    try { fs.chmodSync(locked, 0o700); } catch { /* not created */ }
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('folderDialogOptions makes the start folder from the home folder, with the URI maker it is given', () => {
  const made: string[] = [];
  const fileUri = (p: string) => (made.push(p), { scheme: 'file', fsPath: p });
  const options = folderDialogOptions('/Users/ana', fileUri);
  assert.deepEqual(made, ['/Users/ana']);
  assert.deepEqual(options, {
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    title: 'Choose the folder to put T1D1-workspace in',
    openLabel: 'Choose',
    defaultUri: { scheme: 'file', fsPath: '/Users/ana' },
  });
});

test('shouldOpenSetup: once, in a window on this computer, unless the default folder holds the workspace', () => {
  const first = { shown: false, remoteName: undefined, defaultState: 'absent' as const };
  for (const defaultState of ['absent', 'empty', 'other'] as const) {
    assert.equal(shouldOpenSetup({ ...first, defaultState }), true, defaultState);
  }
  assert.equal(shouldOpenSetup({ ...first, shown: true }), false, 'shown before');
  assert.equal(shouldOpenSetup({ ...first, remoteName: 'dev-container' }), false, 'a window connected to a container');
  assert.equal(shouldOpenSetup({ ...first, remoteName: 'wsl' }), false, 'a WSL window');
  assert.equal(shouldOpenSetup({ ...first, defaultState: 'workspace' }), false, 'the default folder holds the workspace');
});

test('SETUP_WALKTHROUGH names the setup walkthrough in package.json', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf8'));
  const id = pkg.contributes.walkthroughs.find((w: { title: string }) => w.title === 'Set up RTC Book D1a')?.id;
  assert.equal(SETUP_WALKTHROUGH, `${pkg.publisher}.${pkg.name}#${id}`);
  assert.equal(SETUP_WALKTHROUGH, 'rtc-book.d1a-link#rtcbook.setup');
});

test('package.json declares Get the Workspace, the Dev Containers dependency, 2.15.0 and the setup walkthrough', () => {
  const root = path.join(__dirname, '..', '..');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '2.15.0');
  assert.deepEqual(pkg.extensionDependencies, ['ms-vscode-remote.remote-containers']);
  const command = pkg.contributes.commands.find((c: { command: string }) => c.command === 'd1aLink.getWorkspace');
  assert.deepEqual(command, { command: 'd1aLink.getWorkspace', title: 'Get the Workspace', category: 'RTC Book' });

  const settings = Object.assign({}, ...[pkg.contributes.configuration].flat().map((c: { properties: object }) => c.properties));
  assert.equal(settings['rtcbook.workspace.repository']?.default, DEFAULT_REPOSITORY);
  assert.equal(settings['rtcbook.workspace.branch']?.default, DEFAULT_BRANCH);

  const walkthrough = pkg.contributes.walkthroughs.find((w: { id: string }) => w.id === 'rtcbook.setup');
  assert.equal(walkthrough?.title, 'Set up RTC Book D1a');
  const steps: { id: string; description: string; media: { markdown: string } }[] = walkthrough.steps;
  assert.deepEqual(steps.map((s) => s.id), ['docker', 'workspace', 'board', 'check']);
  for (const s of steps) assert.ok(fs.existsSync(path.join(root, s.media.markdown)), `${s.id}: ${s.media.markdown} is missing`);
  const workspace = steps[1];
  assert.match(workspace.description, /\(command:d1aLink\.getWorkspace\)/);
  assert.match(fs.readFileSync(path.join(root, workspace.media.markdown), 'utf8'), /\(command:d1aLink\.getWorkspace\)/);
});

test('commandExists finds a bare name on PATH, and checks an absolute path directly', () => {
  const root = tmp();
  try {
    const bin = path.join(root, 'bin');
    fs.mkdirSync(path.join(bin, 'adir'), { recursive: true });
    fs.writeFileSync(path.join(bin, 'docker'), '');
    fs.writeFileSync(path.join(bin, 'tool.exe'), '');
    const env = { PATH: ['/nowhere', bin].join(':') };
    assert.equal(commandExists('docker', env, 'darwin'), true);
    assert.equal(commandExists('podman', env, 'darwin'), false);
    assert.equal(commandExists('adir', env, 'darwin'), false);
    assert.equal(commandExists('docker', {}, 'darwin'), false);
    assert.equal(commandExists(path.join(bin, 'docker'), {}, 'darwin'), true);
    assert.equal(commandExists(path.join(bin, 'nope'), env, 'darwin'), false);
    // Windows: PATH's separator is ';', and a bare name may be name.exe.
    assert.equal(commandExists('tool', { Path: `C:\\nowhere;${bin}` }, 'win32'), true);
    assert.equal(commandExists('tool', { PATH: bin }, 'darwin'), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('execRunner gives the exit code, -1 when the command is missing, and 124 on a timeout', async () => {
  const node = process.execPath;
  assert.deepEqual(await execRunner(node, ['-e', 'process.stdout.write("hi")'], 10000).then((r: { code: number; stdout: string }) => [r.code, r.stdout]), [0, 'hi']);
  assert.equal((await execRunner(node, ['-e', 'process.exit(3)'], 10000)).code, 3);
  assert.equal((await execRunner('d1a-no-such-command', [], 10000)).code, -1);
  assert.equal((await execRunner(node, ['-e', 'setTimeout(() => {}, 20000)'], 300)).code, 124);
  const r = await execRunner(node, ['-e', 'console.error("why"); process.exit(1)'], 10000);
  assert.equal(r.stderr.trim(), 'why');
});

test('execRunner puts the folder of a command given by path first on its PATH', { skip: process.platform === 'win32' }, async () => {
  const r = await execRunner('/bin/sh', ['-c', 'echo "$PATH"'], 10000);
  assert.equal(r.stdout.trim().split(':')[0], '/bin');
});
