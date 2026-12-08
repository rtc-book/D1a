import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardName, findDriverlessBoard, UsbBoards } from '../src/board';
import { BoardState, wireState } from '../src/control';
import { LinkController } from '../src/link';
import { Relay } from '../src/relay';
import { waitFor } from './fakes';

// The status bar shows the same name before and after the board's DHCP
// request, which gives its host name: the one in the product name's brackets.
test('the board is named by the host name in its USB product name', () => {
  assert.equal(boardName('NI myRIO-1900 [SMU1]'), 'SMU1');
});

test('without a host name in brackets, the product name stands', () => {
  assert.equal(boardName('NI myRIO-1900'), 'NI myRIO-1900');
  assert.equal(boardName('NI myRIO-1900 []'), 'NI myRIO-1900 []');
});

test('a board with no product name is a myRIO', () => {
  assert.equal(boardName(undefined), 'myRIO');
});

// On Windows, the usb package lists only devices that have a driver, so a
// myRIO with no driver is found in `pnputil /enum-devices /connected`.
// The labels are in the computer's language; the instance IDs aren't.
const pnputil = (...devices: string[][]) =>
  ['Microsoft PnP Utility', '', ...devices.map((d) => d.join('\r\n') + '\r\n')].join('\r\n');
const device = (id: string, description: string, labels = ['Instance ID:', 'Device Description:', 'Status:']) => [
  `${labels[0]}                ${id}`,
  `${labels[1]}         ${description}`,
  `${labels[2]}                     Problem`,
];
const driverless1900 = device('USB\\VID_3923&PID_762F\\030E5B1A', 'NI myRIO-1900 [smu4]');

test('a connected myRIO is found in pnputil\'s list, with its USB product name', () => {
  const list = pnputil(device('USB\\VID_046D&PID_C52B\\5&2A3B&0&2', 'USB Composite Device'), driverless1900);
  assert.equal(findDriverlessBoard(list)?.productName, 'NI myRIO-1900 [smu4]');
});

test('a myRIO is found by its description when its product ID is another', () => {
  const list = pnputil(device('USB\\VID_3923&PID_7630\\0310AA00', 'NI myRIO-1950 [lab2]'));
  assert.equal(findDriverlessBoard(list)?.productName, 'NI myRIO-1950 [lab2]');
});

test('other NI devices and the myRIO\'s own interfaces are not a board', () => {
  const list = pnputil(
    device('USB\\VID_3923&PID_755B\\01A2B3C4', 'NI USB-6001'),
    device('USB\\VID_3923&PID_762F&MI_00\\6&1B2C&0&0000', 'NI myRIO-1900 [smu4]'),
  );
  assert.equal(findDriverlessBoard(list), undefined);
  assert.equal(findDriverlessBoard(''), undefined);
});

test('the list is read the same in another language', () => {
  const list = pnputil(device('USB\\VID_3923&PID_762F\\030E5B1A', 'NI myRIO-1900 [smu4]',
    ['Instanz-ID:', 'Gerätebeschreibung:', 'Status:']));
  assert.equal(findDriverlessBoard(list)?.productName, 'NI myRIO-1900 [smu4]');
});

test('a myRIO with no description is a myRIO', () => {
  const list = pnputil(device('USB\\VID_3923&PID_762F\\030E5B1A', ''));
  const board = findDriverlessBoard(list);
  assert.ok(board);
  assert.equal(board.productName, null);
});

function windowsBoards(list: () => Promise<string>, platform: NodeJS.Platform = 'win32') {
  let now = 0;
  let runs = 0;
  const boards = new UsbBoards(platform, {
    getDevices: async () => [],
    listConnected: () => { runs++; return list(); },
    now: () => now,
  });
  return { boards, runs: () => runs, at: (ms: number) => { now = ms; } };
}

test('on Windows, a myRIO with no driver gives the state "driver", named by its host name', async () => {
  const { boards } = windowsBoards(async () => pnputil(driverless1900));
  const relay = new Relay({ addresses: ['127.0.0.1'], port: 0, log: () => {} });
  await relay.start();
  const states: string[] = [];
  const lines: string[] = [];
  const link = new LinkController({
    relay, usb: boards, platform: 'win32', pollMs: 50, log: (l) => lines.push(l), hostHasNiAddress: () => false,
    onState: (s: BoardState) => states.push(wireState(s)),
  });
  link.start();
  await waitFor(() => states.includes('driver'));
  assert.ok(lines.includes("found the board but can't open it: Windows has no driver for the myRIO"), lines.join('\n'));
  const board = await boards.find();
  assert.ok(board);
  assert.equal(boards.name(board), 'smu4');
  await link.dispose(); await relay.close();
});

test('pnputil is run at most once in 5 seconds while no board is found', async () => {
  const { boards, runs, at } = windowsBoards(async () => pnputil());
  assert.equal(await boards.find(), undefined);
  at(4999);
  assert.equal(await boards.find(), undefined);
  assert.equal(runs(), 1);
  at(5000);
  await boards.find();
  assert.equal(runs(), 2);
});

test('a board found by pnputil is remembered until the next run', async () => {
  const { boards, at } = windowsBoards(async () => pnputil(driverless1900));
  assert.ok(await boards.find());
  at(1000);
  assert.ok(await boards.find());
});

test('if pnputil fails, there is no board', async () => {
  const { boards } = windowsBoards(async () => { throw new Error('pnputil: unknown option /connected'); });
  assert.equal(await boards.find(), undefined);
});

test('pnputil is run only on Windows', async () => {
  for (const platform of ['darwin', 'linux'] as const) {
    const { boards, runs } = windowsBoards(async () => pnputil(driverless1900), platform);
    assert.equal(await boards.find(), undefined);
    assert.equal(runs(), 0);
  }
});
