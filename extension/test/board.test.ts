import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardName } from '../src/board';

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
