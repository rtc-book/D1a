import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { linuxFix, UDEV_RULE, UDEV_RULE_PATH, windowsElevated } from '../src/fix';

test('the udev rule gives the logged-in user access to NI USB devices', () => {
  assert.equal(UDEV_RULE, 'SUBSYSTEM=="usb", ATTR{idVendor}=="3923", TAG+="uaccess"');
  assert.equal(UDEV_RULE_PATH, '/etc/udev/rules.d/70-rtc-book-d1a.rules');
});

test('the Linux fix runs one pkexec that writes the rule and reloads udev', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'd1a-fix-'));
  try {
    // A stand-in udevadm that records its arguments.
    fs.writeFileSync(path.join(dir, 'udevadm'), `#!/bin/sh\necho "$@" >> "${dir}/udevadm.log"\n`, { mode: 0o755 });
    const rule = path.join(dir, 'rules.d', '70-rtc-book-d1a.rules');
    const fix = linuxFix(rule);
    assert.equal(fix.command, 'pkexec');
    assert.deepEqual(fix.args.slice(0, 2), ['sh', '-c']);
    execFileSync(fix.args[0], fix.args.slice(1), { env: { PATH: `${dir}:/usr/bin:/bin` } });
    assert.equal(fs.readFileSync(rule, 'utf8'), UDEV_RULE + '\n');
    assert.equal(fs.readFileSync(path.join(dir, 'udevadm.log'), 'utf8'), 'control --reload\ntrigger --subsystem-match=usb --attr-match=idVendor=3923\n');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the Windows fix runs the installer once, elevated, and passes on its exit code', () => {
  const fix = windowsElevated(String.raw`C:\Users\O'Brien\.vscode\extensions\rtc-book.d1a-link\native\wdi-simple.exe`, ['--vid', '0x3923', '--name', 'NI myRIO']);
  assert.equal(fix.command, 'powershell.exe');
  assert.deepEqual(fix.args.slice(0, 3), ['-NoProfile', '-NonInteractive', '-Command']);
  const script = fix.args[3];
  assert.ok(script.includes(String.raw`-FilePath 'C:\Users\O''Brien\.vscode\extensions\rtc-book.d1a-link\native\wdi-simple.exe'`), script);
  assert.ok(script.includes(`-ArgumentList '--vid','0x3923','--name','"NI myRIO"'`), script);
  assert.ok(script.includes('-Verb RunAs'), script);
  assert.ok(script.includes('-Wait -PassThru'), script);
  assert.ok(script.trim().endsWith('exit $p.ExitCode'), script);
});
