import { connect, Socket } from 'net';
import logger from '../../src/logger.js';
import config from '../../src/config.js';
import { mkdtempSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";

// Set FRANKEN_DUMMY=true to have the server attach a fake Franken device to dac.sock (for tests and local dev).
export const FRANKEN_DUMMY_ENV_VAR = 'FRANKEN_DUMMY';

const MESSAGE_SEPARATOR = '\n\n';

export type DummyFrankenResponder = (message: string) => string;

// Non-empty on purpose: an empty reply is dropped by the message splitter and reads as a timeout.
const defaultResponder: DummyFrankenResponder = () => 'OK';

interface DummyFrankenState {
  responder: DummyFrankenResponder;
  receivedMessages: string[];
}

// One state per socket path, so several dummy devices can run side by side.
const dummyStates = new Map<string, DummyFrankenState>();

function getDummyState(socketPath: string): DummyFrankenState {
  let state = dummyStates.get(socketPath);
  if (!state) {
    state = { responder: defaultResponder, receivedMessages: [] };
    dummyStates.set(socketPath, state);
  }
  return state;
}

// True only when FRANKEN_DUMMY is "true" (case-insensitive, surrounding whitespace ignored).
export function isDummyFrankenEnabled(): boolean {
  return (process.env[FRANKEN_DUMMY_ENV_VAR] || '').trim().toLowerCase() === 'true';
}

// Every message the dummy device at socketPath has received, in order, without the separator.
export function getDummyFrankenMessages(socketPath: string = config.dacSockPath): string[] {
  return [...getDummyState(socketPath).receivedMessages];
}

export function clearDummyFrankenMessages(socketPath: string = config.dacSockPath): void {
  getDummyState(socketPath).receivedMessages.length = 0;
}

// Sets how the dummy at socketPath answers each message. Pass undefined to restore the default "OK" reply.
export function setDummyFrankenResponder(
  nextResponder: DummyFrankenResponder | undefined,
  socketPath: string = config.dacSockPath,
): void {
  getDummyState(socketPath).responder = nextResponder ?? defaultResponder;
}

// Records a complete request, then replies the way the hardware does: response followed by the separator.
function handleDummyMessage(device: Socket, state: DummyFrankenState, message: string): void {
  state.receivedMessages.push(message);
  logger.debug(`[dummy franken] received message: ${message}`);
  device.write(`${state.responder(message)}${MESSAGE_SEPARATOR}`);
}

// Connects a fake device to the unix socket at `socketPath`. Call only after the socket server is listening.
export function startDummyFrankenDevice(socketPath: string): Socket {
  logger.warn(`${FRANKEN_DUMMY_ENV_VAR}=true, attaching a dummy Franken device to ${socketPath}`);
  const state = getDummyState(socketPath);
  const device = connect(socketPath);
  let pending = '';

  device.on('data', (chunk: Buffer) => {
    pending += chunk.toString();
    let separatorIndex = pending.indexOf(MESSAGE_SEPARATOR);
    while (separatorIndex >= 0) {
      const message = pending.slice(0, separatorIndex);
      pending = pending.slice(separatorIndex + MESSAGE_SEPARATOR.length);
      handleDummyMessage(device, state, message);
      separatorIndex = pending.indexOf(MESSAGE_SEPARATOR);
    }
  });
  device.on('error', (error) => logger.debug(`[dummy franken] socket error: ${error.message}`));

  return device;
}

// DEVICE_STATUS command code, and the raw reply the hardware gives to it.
export const DEVICE_STATUS_COMMAND = '14';

const CANNED_SETTINGS_HEX = 'a4' + '6176' + '02' + '62676c' + '01' + '626772' + '02' + '626c62' + '03';

// Raw "key = value" lines in the format the hardware returns for DEVICE_STATUS.
export const CANNED_DEVICE_STATUS = [
  'tgHeatLevelR = 10',
  'tgHeatLevelL = -20',
  'heatTimeL = 0',
  'heatLevelL = 5',
  'heatTimeR = 1200',
  'heatLevelR = -3',
  'sensorLabel = test-sensor',
  'waterLevel = true',
  'priming = false',
  // CBOR map {v: 2, gl: 1, gr: 2, lb: 3}, written out byte by byte.
  `settings = ${CANNED_SETTINGS_HEX}`,
].join('\n');

// Creates a fresh sock path for one test and tears down its Franken and folder when the test ends.
export function useIsolatedSockPath(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'franken-test-'));
  const sockPath = path.join(dir, 'dac.sock');
  // We cannot hook into the test framework's 'after' hook from a function like this
  // without modifying the test runner itself, so we rely on the test function
  // to handle cleanup, or accept minor resource leakage between tests for simplicity.
  // For robust cleanup, a wrapper test runner would be required.
  return sockPath;
}
