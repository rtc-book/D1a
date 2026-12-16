import { test } from 'node:test';
import assert from 'node:assert/strict';
import { otherTarget, parseTarget, targetStatus } from '../src/target';

test('the setting is read as myrio reads it: no file or an empty one is the board', () => {
  assert.equal(parseTarget(undefined), 'board');
  assert.equal(parseTarget(''), 'board');
  assert.equal(parseTarget('\n'), 'board');
  assert.equal(parseTarget('board\n'), 'board');
  assert.equal(parseTarget('twin\n'), 'twin');
  assert.equal(parseTarget(' twin\r\n'), 'twin');
  assert.equal(parseTarget('tw in\n'), 'twin');   // myrio drops all white space
});

test("anything else isn't a target", () => {
  assert.equal(parseTarget('Twin\n'), 'unknown');
  assert.equal(parseTarget('lab7'), 'unknown');
});

test('a click goes to the other target, and from an unknown one to the board', () => {
  assert.equal(otherTarget('board'), 'twin');
  assert.equal(otherTarget('twin'), 'board');
  assert.equal(otherTarget('unknown'), 'board');
});

test('the twin stands out, and the board does not', () => {
  const twin = targetStatus('twin');
  const board = targetStatus('board');
  assert.ok(twin.text.endsWith('Runs on: T1a twin'), twin.text);
  assert.ok(board.text.endsWith('Runs on: myRIO'), board.text);
  assert.equal(twin.warning, true);
  assert.equal(board.warning, false);
});

test('each says where labs run and what a click does', () => {
  assert.match(targetStatus('twin').tooltip, /not on the myRIO.*Click to run them on the myRIO/s);
  assert.match(targetStatus('board').tooltip, /on the myRIO.*Click to run them on the T1a twin/s);
  const unknown = targetStatus('unknown');
  assert.equal(unknown.warning, true);
  assert.match(unknown.tooltip, /\.myrio\/target/);
});
