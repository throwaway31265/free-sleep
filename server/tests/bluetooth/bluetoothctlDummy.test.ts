// Run with: npm test
import { strict as assert } from 'node:assert';
import {mkdtempSync, writeFileSync} from 'fs';
import {tmpdir} from 'os';
import {join} from 'path';
import {
    assertBluetoothCtlAvailable,
    spawnBluetoothCtl,
} from '../../src/8sleep/bluetoothctlProcess.js';
import {
    DUMMY_ENV_VAR,
    clearDummyBluetoothctlCommands,
    getDummyBluetoothctlCommands, createDummyBleProcess,
} from '../helpers/bluetoothctlDummy.js';

let savedDummyValue: string | undefined;
let savedPath: string | undefined;
let emptyDir: string;

// Clear the bluetooth dummy env var, and manually set per test. Restore env var after each test
beforeEach(() => {
    savedDummyValue = process.env[DUMMY_ENV_VAR];
    savedPath = process.env.PATH;
    emptyDir = mkdtempSync(join(tmpdir(), 'bluetoothctl-empty-'));
    process.env.PATH = emptyDir;
    delete process.env[DUMMY_ENV_VAR];
    clearDummyBluetoothctlCommands();
});
afterEach(() => {
    if (savedDummyValue === undefined) delete process.env[DUMMY_ENV_VAR];
    else process.env[DUMMY_ENV_VAR] = savedDummyValue;
    process.env.PATH = savedPath;
});

describe('bluetoothctl dummy process', () => {
    it('throws when bluetoothctl is not on PATH and dummy mode is disabled', () => {
        assert.throws(
            () => assertBluetoothCtlAvailable(),
            /bluetoothctl not found on PATH/,
        );
    });

    it('does not throw when bluetoothctl exists on PATH', () => {
        const binDir = mkdtempSync(join(tmpdir(), 'bluetoothctl-bin-'));
        writeFileSync(join(binDir, 'bluetoothctl'), '');
        process.env.PATH = binDir;

        assert.doesNotThrow(() => assertBluetoothCtlAvailable());
    });

    it('captures all stdin commands without trailing newlines', () => {
        const bleProcess = createDummyBleProcess();

        bleProcess.stdin?.write('info 3C:A5:51:9B:27:CA\n');
        bleProcess.stdin?.write('menu gatt\n');

        assert.deepEqual(getDummyBluetoothctlCommands(), [
            'info 3C:A5:51:9B:27:CA',
            'menu gatt',
        ]);
    });

    it('responds to connect command with "Connection successful"', async () => {
        const bleProcess = createDummyBleProcess();
        const received = new Promise<string>((resolve) => {
            bleProcess.stdout?.on('data', (data: Buffer) => resolve(data.toString()));
        });

        bleProcess.stdin?.write('connect 3C:A5:51:9B:27:CA\n');

        assert.equal(await received, 'Connection successful\n');
    });

    it('does not respond to non-connect commands', async () => {
        const bleProcess = createDummyBleProcess();
        let replied = false;
        bleProcess.stdout?.on('data', () => {
            replied = true;
        });

        bleProcess.stdin?.write('trust 3C:A5:51:9B:27:CA\n');
        await new Promise((resolve) => setTimeout(resolve, 20));

        assert.equal(replied, false);
    });
})
