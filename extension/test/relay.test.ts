import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Relay } from '../src/relay';
import { FakeBoard, receive, udpClient, waitFor } from './fakes';
import { dhcpRequest } from './frames';

async function relay() {
  const r = new Relay({ addresses: ['127.0.0.1'], port: 0, log: () => {} });
  await r.start();
  return r;
}
const hello = Buffer.from('d1a-link hello 1\n');

test('a probe before any board is attached gets board=none', async () => {
  const r = await relay();
  const c = await udpClient();
  c.send(hello, r.boundPort, '127.0.0.1');
  assert.equal((await receive(c))?.toString(), 'd1a-link ok 1 board=none\n');
  c.close(); await r.close();
});

test('an attached board is ready under its USB name, then under its DHCP host name', async () => {
  const r = await relay();
  const board = new FakeBoard();
  const attached = r.attach(board, 'NI myRIO-1900');
  const c = await udpClient();
  c.send(hello, r.boundPort, '127.0.0.1');
  assert.equal((await receive(c))?.toString(), 'd1a-link ok 1 board=ready:NI-myRIO-1900\n');
  board.push(dhcpRequest(3, 'SMU1'));
  await waitFor(() => board.sent.length === 1);
  c.send(hello, r.boundPort, '127.0.0.1');
  assert.equal((await receive(c))?.toString(), 'd1a-link ok 1 board=ready:SMU1\n');
  board.end(); await attached;
  c.close(); await r.close();
});

test('the board answers DHCP through the relay, and the container never sees it', async () => {
  const r = await relay();
  const board = new FakeBoard();
  const attached = r.attach(board, 'myRIO');
  const c = await udpClient();
  c.send(Buffer.from('frame from the container'), r.boundPort, '127.0.0.1');
  await waitFor(() => board.sent.length === 1);
  board.push(dhcpRequest(1));
  await waitFor(() => board.sent.length === 2);
  assert.equal(board.sent[1][0], 0xff, 'an OFFER went back to the board');
  assert.equal(await receive(c, 200), undefined);
  board.end(); await attached;
  c.close(); await r.close();
});

test('data reaches the board, and board frames go to the data peer, not to whoever probed', async () => {
  const r = await relay();
  const board = new FakeBoard();
  const attached = r.attach(board, 'myRIO');
  const a = await udpClient();
  const b = await udpClient();
  a.send(Buffer.from('frame from a'), r.boundPort, '127.0.0.1');
  await waitFor(() => board.sent.length === 1);
  assert.equal(board.sent[0].toString(), 'frame from a');
  b.send(hello, r.boundPort, '127.0.0.1');
  assert.match((await receive(b))?.toString() ?? '', /^d1a-link ok 1 /);
  const gotA = receive(a);
  const gotB = receive(b, 200);
  board.push(Buffer.from('frame from the board'));
  assert.equal((await gotA)?.toString(), 'frame from the board');
  assert.equal(await gotB, undefined);
  board.end(); await attached;
  a.close(); b.close(); await r.close();
});

test('a second relay on the same port is refused with EADDRINUSE', async () => {
  const r = await relay();
  const second = new Relay({ addresses: ['127.0.0.1'], port: r.boundPort, log: () => {} });
  await assert.rejects(second.start(), { code: 'EADDRINUSE' });
  await r.close();
});

test('when the board goes away the state is none again', async () => {
  const r = await relay();
  const board = new FakeBoard();
  const attached = r.attach(board, 'myRIO');
  board.fail(new Error('LIBUSB_ERROR_NO_DEVICE'));
  await assert.rejects(attached);
  assert.deepEqual(r.state, { kind: 'none' });
  await r.close();
});
