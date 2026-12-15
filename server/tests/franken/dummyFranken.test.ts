// Run with: npm test (sets FRANKEN_DUMMY=true, ENV=local, DATA_FOLDER=./test-data/)
import assert from 'node:assert/strict';
import { afterEach, before, test } from 'node:test';
import { connectFranken, disconnectFranken } from '../../src/8sleep/frankenServer.js';
import {
  clearDummyFrankenMessages,
  getDummyFrankenMessages,
  isDummyFrankenEnabled,
  setDummyFrankenResponder,
} from '../../src/8sleep/dummyFranken.js';

before(() => {
  assert.ok(isDummyFrankenEnabled(), 'FRANKEN_DUMMY=true is required; run these tests with npm test');
});

afterEach(async () => {
  setDummyFrankenResponder(undefined);
  clearDummyFrankenMessages();
  await disconnectFranken();
});

test('connects to the dummy device through the sock', async () => {
  const franken = await connectFranken();
  assert.equal(franken.isClosed, false);
});

test('writes the command number and arg to the sock', async () => {
  const franken = await connectFranken();
  await franken.callFunction('SET_TEMP', '-20');
  assert.deepEqual(getDummyFrankenMessages(), ['1\n-20']);
});

test('strips newlines from the arg before writing', async () => {
  const franken = await connectFranken();
  await franken.callFunction('SET_TEMP', '-2\n0');
  assert.deepEqual(getDummyFrankenMessages(), ['1\n-20']);
});

test('returns the response the dummy device sends back', async () => {
  setDummyFrankenResponder((message) => `echo:${message}`);
  const franken = await connectFranken();
  const response = await franken.sendMessage('0');
  assert.equal(response, 'echo:0');
});

test('reconnects after a disconnect', async () => {
  await connectFranken();
  await disconnectFranken();
  const franken = await connectFranken();
  await franken.callFunction('ALARM_CLEAR', 'empty');
  assert.deepEqual(getDummyFrankenMessages(), ['16\nempty']);
});
