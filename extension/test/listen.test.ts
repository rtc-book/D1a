import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { NetworkInterfaceInfo } from 'node:os';
import { listenAddresses } from '../src/relay';

const docker0: NodeJS.Dict<NetworkInterfaceInfo[]> = {
  docker0: [{ address: '172.17.0.1', family: 'IPv4', netmask: '255.255.0.0', mac: '02:42:00:00:00:00', internal: false, cidr: '172.17.0.1/16' }],
};

test('macOS and Windows listen on loopback', () => {
  assert.deepEqual(listenAddresses('darwin', docker0, undefined), ['127.0.0.1']);
  assert.deepEqual(listenAddresses('win32', {}, []), ['127.0.0.1']);
});

test("Linux also listens on docker0's address, where host.docker.internal points", () => {
  assert.deepEqual(listenAddresses('linux', docker0, undefined), ['127.0.0.1', '172.17.0.1']);
  assert.deepEqual(listenAddresses('linux', {}, undefined), ['127.0.0.1']);
});

test('the setting overrides', () => {
  assert.deepEqual(listenAddresses('linux', docker0, ['10.0.0.5']), ['10.0.0.5']);
});
