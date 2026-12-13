import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  defaultFolder,
  dockerDesktopStart,
  dockerExecutable,
  dockerState,
  folderProblem,
  folderState,
  imageOf,
  rawDevcontainerUrl,
  Runner,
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
  assert.equal(imageOf(REAL_DEVCONTAINER), 'ghcr.io/rtc-book/d1a:edge');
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
