import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anotherWindow, linkFailed, statusFor, usbSupportFailed } from '../src/status';

test('a connected board shows its name, and a click shows the log', () => {
  const s = statusFor({ kind: 'ready', hostname: 'SMU1' });
  assert.equal(s.text, '$(plug) D1a: SMU1');
  assert.equal(s.command, 'd1aLink.showLog');
});

test('each state has its text, and problems lead to the fix', () => {
  const cases: [Parameters<typeof statusFor>[0], string, string][] = [
    [{ kind: 'none' }, 'D1a: no board', 'd1aLink.showLog'],
    [{ kind: 'driver' }, 'D1a: needs driver', 'd1aLink.fix'],
    [{ kind: 'permission' }, 'D1a: needs permission', 'd1aLink.fix'],
    [{ kind: 'ni-driver' }, 'D1a: NI driver', 'd1aLink.showLog'],
    [{ kind: 'busy' }, 'D1a: board in use', 'd1aLink.showLog'],
  ];
  for (const [state, text, command] of cases) {
    const s = statusFor(state);
    assert.ok(s.text.endsWith(text), `${state.kind}: ${s.text}`);
    assert.equal(s.command, command, state.kind);
    assert.ok(s.tooltip.length > 20, `${state.kind} has a tooltip saying what to do`);
  }
});

test('a link in another window says so', () => {
  assert.ok(anotherWindow().text.endsWith('D1a: link is in another window'));
});

test("a failure to load USB support says so and leads to the log", () => {
  const s = usbSupportFailed();
  assert.ok(s.text.endsWith('D1a: USB support failed'));
  assert.equal(s.command, 'd1aLink.showLog');
});

test('needs driver says a click installs it, with an administrator', () => {
  const tip = statusFor({ kind: 'driver' }).tooltip;
  assert.match(tip, /Click to install it/);
  assert.match(tip, /administrator/);
});

test('no board asks for power as well as the cable', () => {
  assert.match(statusFor({ kind: 'none' }).tooltip, /powered on/);
});

test('a link that fails to start says so, and a click shows the log', () => {
  const s = linkFailed();
  assert.ok(s.text.endsWith('D1a: link failed'), s.text);
  assert.equal(s.command, 'd1aLink.showLog');
});
