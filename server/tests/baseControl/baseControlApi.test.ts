// // Run with: npm test
import { strict as assert } from 'node:assert';
import type { AddressInfo } from 'net';
import { fileURLToPath } from 'url';
import express from 'express';
import {
    clearDummyBluetoothctlCommands,
    createDummyBleProcess,
    getDummyBluetoothctlCommands,
} from '../helpers/bluetoothctlDummy.js';

const FIXTURE_CONFIG_PATH = fileURLToPath(new URL('./fixtures/AdjustableBaseConfiguration.json', import.meta.url));

// Byte strings the base receives for flat (head 0, feet 0, feed rate 50)
const FLAT_TORSO_WRITE = 'write "0xff 0xff 0xff 0xff 0x01 0x00 0x21 0x14 0x32 0x06 0x00 0x00 0x00 0x00 0x00 0x00 0x00 0x00 0x6a 0x04"';
const FLAT_LEG_WRITE = 'write "0xff 0xff 0xff 0xff 0x01 0x00 0x21 0x14 0x32 0x05 0x00 0x00 0x00 0x00 0x00 0x00 0x00 0x00 0x69 0x04"';
const STOP_WRITE = 'write "0xff 0xff 0xff 0xff 0x05 0x00 0x00 0x00 0x00 0xd7 0x00 0xd8 0x04"';
// Torso 20° (ticks 533 = 0x0215), feed rate 50.
const TORSO_20_WRITE = 'write "0xff 0xff 0xff 0xff 0x01 0x00 0x21 0x14 0x32 0x06 0x15 0x02 0x00 0x00 0x00 0x00 0x00 0x00 0x81 0x04"';
// Leg 15° (ticks 540 = 0x021c), feed rate 50.
const LEG_15_WRITE = 'write "0xff 0xff 0xff 0xff 0x01 0x00 0x21 0x14 0x32 0x05 0x1c 0x02 0x00 0x00 0x00 0x00 0x00 0x00 0x87 0x04"';

let server: ReturnType<express.Application['listen']>;
let baseUrl: string;
const getBluetoothCommands = getDummyBluetoothctlCommands;
const clearBluetoothCommands = clearDummyBluetoothctlCommands;

async function waitUntil(condition: () => boolean, timeoutMs = 5000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (!condition()) {
        if (Date.now() > deadline) throw new Error('Timed out waiting for condition');
        await new Promise((resolve) => setTimeout(resolve, 10));
    }
}

before(async () => {
    // trimixBaseControl reads these at import time, so they must be set before importing it.
    process.env.BLUETOOTHCTL_DUMMY = 'true';
    process.env.BASE_CONFIG_PATH = FIXTURE_CONFIG_PATH;

    const {initTrimixBase} = await import('../../src/8sleep/trimixBaseControl.ts');
    const {default: baseControlRouter} = await import('../../src/routes/baseControl/baseControl.ts');
    // The server does this at startup; the test has to start the controller itself.
    initTrimixBase(createDummyBleProcess());

    // Wait for the base to finish connecting through the dummy before any test runs.
    await waitUntil(() => getBluetoothCommands().includes('notify on'));
    clearBluetoothCommands();

    const app = express();
    app.use(express.json());
    app.use('/api/', baseControlRouter);
    server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const {port} = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}/api`;
});

afterEach(() => {
    clearBluetoothCommands();
});

after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
});

const postJson = (path: string, body?: unknown) => fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: body === undefined ? undefined : JSON.stringify(body),
});

const writeCommands = () => getBluetoothCommands().filter((command) => command.startsWith('write '));


describe('base control API', () => {
    describe('GET /api/base-control', () => {
        it('returns last known position with configured flag', async () => {
            const response = await fetch(`${baseUrl}/base-control`);

            assert.equal(response.status, 200);
            const body = await response.json() as Record<string, unknown>;
            assert.equal(body.head, 0);
            assert.equal(body.feet, 0);
            assert.equal(body.isMoving, false);
            assert.equal(body.isConfigured, true);
            assert.equal(typeof body.lastUpdate, 'string');
        });
    });

    describe('POST /api/base-control', () => {
        it('writes torso command before leg and returns accepted position', async () => {
            const response = await postJson('/base-control', {head: 0, feet: 0, feedRate: 50});
            assert.equal(response.status, 200);
            assert.deepEqual(await response.json(), {
                success: true,
                position: {head: 0, feet: 0, feedRate: 50},
            });
            assert.deepEqual(writeCommands(), [FLAT_TORSO_WRITE, FLAT_LEG_WRITE]);
        });

        it('defaults feedRate to 50 when omitted', async () => {
            const response = await postJson('/base-control', {head: 0, feet: 0});

            assert.equal(response.status, 200);
            assert.deepEqual((await response.json() as { position: unknown }).position, {
                head: 0,
                feet: 0,
                feedRate: 50
            });
            assert.deepEqual(writeCommands(), [FLAT_TORSO_WRITE, FLAT_LEG_WRITE]);
        });

        it('encodes head and feet degrees into motor ticks', async () => {
            // relax: head 30 -> torso ticks 763 (0x02fb), feet 15 -> leg ticks 540 (0x021c)
            const response = await postJson('/base-control', {head: 30, feet: 15});

            assert.equal(response.status, 200);
            const [torsoWrite, legWrite] = writeCommands();
            assert.match(torsoWrite, /0x32 0x06 0xfb 0x02 /);
            assert.match(legWrite, /0x32 0x05 0x1c 0x02 /);
        });

        it('sends exact torso command for 20 degree head angle', async () => {
            const response = await postJson('/base-control', {head: 20, feet: 0});

            assert.equal(response.status, 200);
            assert.deepEqual(writeCommands(), [TORSO_20_WRITE, FLAT_LEG_WRITE]);
        });

        it('sends exact leg command for 15 degree feet angle', async () => {
            const response = await postJson('/base-control', {head: 0, feet: 15});

            assert.equal(response.status, 200);
            assert.deepEqual(writeCommands(), [FLAT_TORSO_WRITE, LEG_15_WRITE]);
        });

        it('rejects head angle above 60 degree maximum without writing', async () => {
            const response = await postJson('/base-control', {head: 61, feet: 0});

            assert.equal(response.status, 400);
            const body = await response.json() as { error: string; details: string };
            assert.equal(body.error, 'Validation error');
            assert.match(body.details, /Head angle cannot exceed 60°/);
            assert.deepEqual(writeCommands(), []);
        });

        it('rejects negative feet angle without writing', async () => {
            const response = await postJson('/base-control', {head: 0, feet: -1});

            assert.equal(response.status, 400);
            const body = await response.json() as { details: string };
            assert.match(body.details, /Feet angle must be at least 0°/);
            assert.deepEqual(writeCommands(), []);
        });

        it('rejects feed rate above 100 without writing', async () => {
            const response = await postJson('/base-control', {head: 0, feet: 0, feedRate: 101});

            assert.equal(response.status, 400);
            assert.deepEqual(writeCommands(), []);
        });
    });

    describe('POST /api/base-control/preset', () => {
        it('moves base to preset angle and reports preset name', async () => {
            const response = await postJson('/base-control/preset', {preset: 'flat'});

            assert.equal(response.status, 200);
            assert.deepEqual(await response.json(), {
                success: true,
                preset: 'flat',
                position: {head: 0, feet: 0, feedRate: 50},
            });
            assert.deepEqual(writeCommands(), [FLAT_TORSO_WRITE, FLAT_LEG_WRITE]);
        });

        it('rejects unknown preset without writing', async () => {
            const response = await postJson('/base-control/preset', {preset: 'nap'});

            assert.equal(response.status, 400);
            assert.deepEqual(await response.json(), {error: 'Invalid preset'});
            assert.deepEqual(writeCommands(), []);
        });
    });

    describe('POST /api/base-control/stop', () => {
        it('sends stop command and confirms transmission', async () => {
            const response = await postJson('/base-control/stop');

            assert.equal(response.status, 200);
            assert.deepEqual(await response.json(), {success: true, message: 'Stop command sent'});
            assert.deepEqual(writeCommands(), [STOP_WRITE]);
        });
    });
})
