// Run with: npm test (sets FRANKEN_DUMMY=true, ENV=local, DATA_FOLDER=./test-data/)
import assert from 'node:assert/strict';
import { AddressInfo } from 'net';
import { after, afterEach, before, test } from 'node:test';
import express from 'express';
import { disconnectFranken } from '../../src/8sleep/frankenServer.js';
import { clearDummyFrankenMessages, getDummyFrankenMessages } from '../../src/8sleep/dummyFranken.js';
import executeRouter from '../../src/routes/execute/execute.js';

let server: ReturnType<express.Application['listen']>;
let baseUrl: string;

before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/', executeRouter);
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}/api/execute`;
});

afterEach(async () => {
  clearDummyFrankenMessages();
  await disconnectFranken();
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const postExecute = (body: unknown) => fetch(baseUrl, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

test('POST /execute writes a valid command to the sock', async () => {
  const response = await postExecute({ command: 'SET_TEMP', arg: '-20' });

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    success: true,
    message: "Command 'SET_TEMP' executed successfully.",
  });
  assert.deepEqual(getDummyFrankenMessages(), ['1\n-20']);
});

test('POST /execute uses "empty" as the arg when none is given', async () => {
  const response = await postExecute({ command: 'ALARM_CLEAR' });

  assert.equal(response.status, 200);
  assert.deepEqual(getDummyFrankenMessages(), ['16\nempty']);
});

test('POST /execute rejects an unknown command without writing to the sock', async () => {
  const response = await postExecute({ command: 'NOT_A_COMMAND', arg: '1' });

  assert.equal(response.status, 400);
  assert.equal(await response.text(), 'Invalid command');
  assert.deepEqual(getDummyFrankenMessages(), []);
});
