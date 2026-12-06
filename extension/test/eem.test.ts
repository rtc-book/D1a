import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEem, wrapEem } from '../src/eem';

const frame = (n: number, fill = 0xab) => Buffer.alloc(n, fill);
const SENTINEL = Buffer.from([0xde, 0xad, 0xbe, 0xef]);

test('wrapEem pads a short frame to 60 bytes and adds the sentinel CRC', () => {
  const f = frame(42);
  const out = wrapEem(f, 512);
  assert.equal(out.length, 66);
  assert.deepEqual(out.subarray(0, 2), Buffer.from([0x40, 0x00]));
  assert.deepEqual(out.subarray(2, 44), f);
  assert.deepEqual(out.subarray(44, 62), Buffer.alloc(18));
  assert.deepEqual(out.subarray(62), SENTINEL);
});

test('wrapEem adds nothing when the transfer is not a multiple of the packet size', () => {
  assert.equal(wrapEem(frame(58), 64).length, 66);
});

test('wrapEem ends a transfer that is a multiple of the packet size with a zero header', () => {
  const out = wrapEem(frame(122), 64);
  assert.equal(out.length, 130);
  assert.deepEqual(out.subarray(124, 128), SENTINEL);
  assert.deepEqual(out.subarray(128), Buffer.from([0, 0]));
});

test('parseEem returns every frame in order, skipping zero headers and Echo commands', () => {
  const a = frame(70, 1);
  const b = frame(100, 2);
  const echo = Buffer.from([0x03, 0x80, 9, 9, 9]); // Echo, 3 bytes of data
  const echoResponse = Buffer.from([0x02, 0x88, 7, 7]); // Echo Response, 2 bytes
  const buf = Buffer.concat([wrapEem(a, 512), Buffer.from([0, 0]), echo, echoResponse, wrapEem(b, 512)]);
  assert.deepEqual(parseEem(buf), [a, b]);
});

test('parseEem ignores a packet that claims more bytes than remain', () => {
  const buf = Buffer.concat([Buffer.from([0x00, 0x01]), frame(10)]); // claims 256
  assert.deepEqual(parseEem(buf), []);
});

test('parseEem undoes wrapEem', () => {
  const f = frame(42, 5);
  assert.deepEqual(parseEem(wrapEem(f, 512)), [Buffer.concat([f, Buffer.alloc(18)])]);
});
