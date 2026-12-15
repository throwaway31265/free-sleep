import { Socket, connect } from 'net';
import logger from '../logger.js';

// Set FRANKEN_DUMMY=true to have the server attach a fake Franken device to dac.sock (for tests and local dev).
export const FRANKEN_DUMMY_ENV_VAR = 'FRANKEN_DUMMY';

const MESSAGE_SEPARATOR = '\n\n';

export type DummyFrankenResponder = (message: string) => string;

// Non-empty on purpose: an empty reply is dropped by the message splitter and reads as a timeout.
const defaultResponder: DummyFrankenResponder = () => 'OK';
let responder: DummyFrankenResponder = defaultResponder;
const receivedMessages: string[] = [];

// True only when FRANKEN_DUMMY is "true" (case-insensitive, surrounding whitespace ignored).
export function isDummyFrankenEnabled(): boolean {
  return (process.env[FRANKEN_DUMMY_ENV_VAR] || '').trim().toLowerCase() === 'true';
}

// Every message the dummy device has received, in order, without the separator.
export function getDummyFrankenMessages(): string[] {
  return [...receivedMessages];
}

export function clearDummyFrankenMessages(): void {
  receivedMessages.length = 0;
}

// Sets how the dummy answers each message. Pass undefined to restore the default "OK" reply.
export function setDummyFrankenResponder(nextResponder: DummyFrankenResponder | undefined): void {
  responder = nextResponder ?? defaultResponder;
}

// Records a complete request, then replies the way the hardware does: response followed by the separator.
function handleDummyMessage(device: Socket, message: string): void {
  receivedMessages.push(message);
  logger.debug(`[dummy franken] received message: ${message}`);
  device.write(`${responder(message)}${MESSAGE_SEPARATOR}`);
}

// Connects a fake device to the unix socket at `socketPath`. Call only after the socket server is listening.
export function startDummyFrankenDevice(socketPath: string): Socket {
  logger.warn(`${FRANKEN_DUMMY_ENV_VAR}=true, attaching a dummy Franken device to ${socketPath}`);
  const device = connect(socketPath);
  let pending = '';

  device.on('data', (chunk: Buffer) => {
    pending += chunk.toString();
    let separatorIndex = pending.indexOf(MESSAGE_SEPARATOR);
    while (separatorIndex >= 0) {
      const message = pending.slice(0, separatorIndex);
      pending = pending.slice(separatorIndex + MESSAGE_SEPARATOR.length);
      handleDummyMessage(device, message);
      separatorIndex = pending.indexOf(MESSAGE_SEPARATOR);
    }
  });
  device.on('error', (error) => logger.debug(`[dummy franken] socket error: ${error.message}`));

  return device;
}
