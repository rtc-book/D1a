import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isZoneName, TIMEZONE_FILE, timezoneToWrite } from '../src/timezone';

test('the file is the one the container reads', () => {
  assert.equal(TIMEZONE_FILE, '.myrio/timezone');
});

test('zone names are IANA names, as the container checks them', () => {
  for (const name of ['America/Los_Angeles', 'UTC', 'Etc/GMT+8', 'Etc/GMT-14', 'America/Argentina/Buenos_Aires', 'America/Port-au-Prince']) {
    assert.equal(isZoneName(name), true, name);
  }
  for (const name of ['', '../etc', '/etc/x', 'a//b', 'America/..', 'America/', 'Etc/Un known', 'a\nb', 'Europe/Kyiv.', 'C:\\zone']) {
    assert.equal(isZoneName(name), false, JSON.stringify(name));
  }
});

test('the zone is written when the file is missing or says another zone', () => {
  assert.equal(timezoneToWrite('America/Los_Angeles', undefined), 'America/Los_Angeles\n');
  assert.equal(timezoneToWrite('America/Los_Angeles', 'UTC\n'), 'America/Los_Angeles\n');
  assert.equal(timezoneToWrite('America/Los_Angeles', ''), 'America/Los_Angeles\n');
});

test('nothing is written when the file already says the zone', () => {
  assert.equal(timezoneToWrite('America/Los_Angeles', 'America/Los_Angeles\n'), undefined);
  assert.equal(timezoneToWrite('America/Los_Angeles', ' America/Los_Angeles \r\n'), undefined);
});

test('nothing is written for a zone that isn\'t a name', () => {
  assert.equal(timezoneToWrite(undefined, undefined), undefined);
  assert.equal(timezoneToWrite('', 'UTC\n'), undefined);
  assert.equal(timezoneToWrite('Etc/Un known', undefined), undefined);
});
