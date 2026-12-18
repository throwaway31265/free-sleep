import { EventEmitter } from 'events';
import logger from '../../src/logger.js';
import type { BleProcess } from '../../src/8sleep/bluetoothctlProcess.js';

// Set BLUETOOTHCTL_DUMMY=true to replace bluetoothctl with a logging stand-in (for dev machines without it).
export const DUMMY_ENV_VAR = 'BLUETOOTHCTL_DUMMY';

// True only when BLUETOOTHCTL_DUMMY is set to "true" (case-insensitive, surrounding whitespace ignored).
export function isDummyEnabled(): boolean {
  return (process.env[DUMMY_ENV_VAR] || '').trim().toLowerCase() === 'true';
}

// Every command the dummy has received, in order, without the trailing newline.
const receivedDummyCommands: string[] = [];

export function getDummyBluetoothctlCommands(): string[] {
  return [...receivedDummyCommands];
}

export function clearDummyBluetoothctlCommands(): void {
  receivedDummyCommands.length = 0;
}

// Stand-in for bluetoothctl: logs each command and never spawns a process.
// A `connect` command gets a fake success line so the normal connection flow runs.
export function createDummyBleProcess(): BleProcess {
  logger.warn(`${DUMMY_ENV_VAR}=true, using a logging dummy instead of bluetoothctl.`);
  const stdoutEmitter = new EventEmitter();
  return {
    stdin: {
      write(data: string): boolean {
        const command = data.trimEnd();
        receivedDummyCommands.push(command);
        logger.info(`[dummy bluetoothctl] received: ${command}`);
        if (command.startsWith('connect ')) {
          setImmediate(() => stdoutEmitter.emit('data', Buffer.from('Connection successful\n')));
        }
        return true;
      },
    },
    stdout: stdoutEmitter,
    stderr: null,
    // The dummy never exits, so no close listener is ever invoked.
    on(): unknown {
      return undefined;
    },
  };
}
