import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dhcpReply } from '../src/dhcp';
import { arpRequest, BOARD_MAC, dhcpOptions, dhcpRequest, ipChecksum } from './frames';

const ip = (...b: number[]) => Buffer.from(b);

test('a DISCOVER gets an OFFER of 172.22.11.2', () => {
  const r = dhcpReply(dhcpRequest(1));
  assert.ok(r);
  assert.equal(r.kind, 'offer');
  assert.equal(r.hostname, 'SMU1');
  const f = r.reply;
  assert.deepEqual(f.subarray(0, 6), Buffer.alloc(6, 0xff), 'to broadcast');
  assert.deepEqual(f.subarray(6, 12), Buffer.from([0x02, 0x4d, 0x79, 0x52, 0x49, 0x4f]), 'from the server MAC');
  assert.deepEqual(f.subarray(12, 14), Buffer.from([0x08, 0x00]));
  assert.equal(ipChecksum(f.subarray(14, 34)), 0, 'IPv4 header checksum verifies');
  assert.deepEqual(f.subarray(26, 30), ip(172, 22, 11, 1), 'IP source');
  assert.equal(f.readUInt16BE(34), 67);
  assert.equal(f.readUInt16BE(36), 68);
  const bootp = f.subarray(42);
  assert.equal(bootp[0], 2, 'BOOTP reply');
  assert.equal(bootp.readUInt32BE(4), 0x12345678, 'xid echoed');
  assert.deepEqual(bootp.subarray(16, 20), ip(172, 22, 11, 2), 'yiaddr');
  assert.deepEqual(bootp.subarray(28, 34), BOARD_MAC, 'chaddr echoed');
  const o = dhcpOptions(f);
  assert.deepEqual(o.get(53), Buffer.from([2]));
  assert.deepEqual(o.get(54), ip(172, 22, 11, 1));
  assert.equal(o.get(51)?.readUInt32BE(0), 86400);
  assert.deepEqual(o.get(1), ip(255, 255, 255, 0));
  assert.equal(o.has(3), false, 'no router');
  assert.equal(o.has(6), false, 'no DNS');
});

test('a REQUEST gets an ACK', () => {
  const r = dhcpReply(dhcpRequest(3));
  assert.ok(r);
  assert.equal(r.kind, 'ack');
  assert.deepEqual(dhcpOptions(r.reply).get(53), Buffer.from([5]));
});

test('frames that are not DHCP requests get no reply', () => {
  assert.equal(dhcpReply(arpRequest()), null);
  const reply = dhcpReply(dhcpRequest(1));
  assert.ok(reply);
  assert.equal(dhcpReply(reply.reply), null, 'a DHCP reply');
  assert.equal(dhcpReply(dhcpRequest(1).subarray(0, 200)), null, 'a truncated frame');
});
