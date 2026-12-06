import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyOpenError } from '../src/board';
import { BoardState, wireState } from '../src/control';
import { LinkController, UsbAccess } from '../src/link';
import { Relay } from '../src/relay';
import { FakeBoard, waitFor } from './fakes';
import { dhcpRequest } from './frames';

class FakeUsb implements UsbAccess<string> {
  present = false;
  openError?: Error;
  finds = 0;
  opens = 0;
  port = new FakeBoard();
  async find() { this.finds++; return this.present ? 'NI myRIO-1900' : undefined; }
  name(device: string) { return device; }
  async open() {
    this.opens++;
    if (this.openError) throw this.openError;
    return this.port;
  }
}

async function setup(platform: NodeJS.Platform = 'darwin') {
  const relay = new Relay({ addresses: ['127.0.0.1'], port: 0, log: () => {} });
  await relay.start();
  const usb = new FakeUsb();
  const states: string[] = [];
  const link = new LinkController({
    relay, usb, platform, pollMs: 50, log: () => {}, hostHasNiAddress: () => false,
    onState: (s: BoardState) => states.push(wireState(s)),
  });
  link.start();
  const last = () => states[states.length - 1];
  return { relay, usb, link, last };
}

test('with no board the state is none, and the controller keeps looking', async () => {
  const { relay, usb, link, last } = await setup();
  await waitFor(() => usb.finds >= 3);
  assert.equal(last(), 'none');
  await link.dispose(); await relay.close();
});

test('a board that appears is opened and is ready, then named by its DHCP request', async () => {
  const { relay, usb, link, last } = await setup();
  usb.present = true;
  await waitFor(() => last() === 'ready:NI-myRIO-1900');
  usb.port.push(dhcpRequest(3, 'SMU1'));
  await waitFor(() => last() === 'ready:SMU1');
  await link.dispose(); await relay.close();
});

test('an unplugged board gives none, and is reopened on the same port when it returns', async () => {
  const { relay, usb, link, last } = await setup();
  const port = relay.boundPort;
  usb.present = true;
  await waitFor(() => last()?.startsWith('ready:'));
  usb.present = false;
  usb.port.fail(new Error('LIBUSB_ERROR_NO_DEVICE'));
  await waitFor(() => last() === 'none', 3000);
  assert.equal(relay.state.kind, 'none');
  usb.port = new FakeBoard();
  usb.present = true;
  await waitFor(() => last()?.startsWith('ready:'));
  assert.equal(usb.opens, 2);
  assert.equal(relay.boundPort, port);
  await link.dispose(); await relay.close();
});

test('a board the user may not open on Linux gives permission, and looking continues', async () => {
  const { relay, usb, link, last } = await setup('linux');
  usb.present = true;
  usb.openError = new Error('Permission denied (os error 13)');
  await waitFor(() => last() === 'permission');
  assert.equal(relay.state.kind, 'permission', 'the container is told too');
  const opens = usb.opens;
  await waitFor(() => usb.opens > opens);
  usb.openError = undefined;
  await waitFor(() => last()?.startsWith('ready:'));
  await link.dispose(); await relay.close();
});

test('classifyOpenError names the fix for each platform', () => {
  const denied = new Error('Permission denied (os error 13)');
  const unsupported = new Error('Not supported');
  const busy = new Error('Resource busy');
  assert.equal(classifyOpenError(denied, 'linux', false), 'permission');
  assert.equal(classifyOpenError(busy, 'linux', false), 'busy');
  assert.equal(classifyOpenError(unsupported, 'win32', false), 'driver');
  assert.equal(classifyOpenError(unsupported, 'win32', true), 'ni-driver');
  assert.equal(classifyOpenError(busy, 'win32', false), 'busy');
  assert.equal(classifyOpenError(busy, 'darwin', false), 'busy');
});
