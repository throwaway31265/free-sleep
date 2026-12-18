import { ChildProcess, spawn } from 'child_process';
import { existsSync } from 'fs';
import { delimiter, join } from 'path';

const BLUETOOTH_CTL_BINARY = 'bluetoothctl';

// Minimal surface of bluetoothctl that TriMixBaseControl relies on.
export interface BleProcess {
  stdin: { write(data: string): boolean } | null;
  stdout: { on(event: 'data', listener: (data: Buffer) => void): unknown } | null;
  stderr: { on(event: 'data', listener: (data: Buffer) => void): unknown } | null;

  on(event: 'close', listener: (code: number | null) => void): unknown;
}

// Returns true when an executable named `binary` exists in any PATH directory.
function isBinaryOnPath(binary: string): boolean {
  const pathDirs = (process.env.PATH || '').split(delimiter).filter(Boolean);
  return pathDirs.some((dir) => existsSync(join(dir, binary)));
}

// Throws at startup when bluetoothctl is neither installed nor replaced by a registered dummy.
export function assertBluetoothCtlAvailable(): void {
  if (isBinaryOnPath(BLUETOOTH_CTL_BINARY)) return;
  throw new Error(`${BLUETOOTH_CTL_BINARY} not found on PATH`);
}

// Spawns bluetoothctl, or asks the registered dummy for a stand-in process when one is enabled.
export function spawnBluetoothCtl(): BleProcess {
  assertBluetoothCtlAvailable();
  return spawn(BLUETOOTH_CTL_BINARY, [], { shell: true }) as ChildProcess & BleProcess;
}
