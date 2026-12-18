// Run with: npm test (FRANKEN_DUMMY=true makes the socket answer with the canned status below)
import { strict as assert } from 'node:assert';
import { postJson, startTestApi, type TestApi } from './testApi.js';
import {
    CANNED_DEVICE_STATUS,
    clearDummyFrankenMessages,
    DEVICE_STATUS_COMMAND,
    getDummyFrankenMessages,
    setDummyFrankenResponder,
    startDummyFrankenDevice,
} from '../helpers/dummyFranken.js';
import config from "../../src/config.js";
import { FrankenServer } from "../../src/8sleep/frankenServer.js";

let api: TestApi;
before(async () => {
    api = await startTestApi();
    const franken = await FrankenServer.init()
    startDummyFrankenDevice(config.dacSockPath)
    await franken.waitForFrankenFirmwareConnection()
});
afterEach(async () => {
    clearDummyFrankenMessages();
});
// Add disconnect franke to after each?
after(async () => {
    await api.close();
});

describe('device status routes', () => {
    it('rejects alarm request with invalid side before querying device', async () => {
        setDummyFrankenResponder((message) => {
            return message === DEVICE_STATUS_COMMAND ? CANNED_DEVICE_STATUS : 'OK';
        });
        const response = await postJson(api, '/alarm', {
            side: 'middle', vibrationIntensity: 50, vibrationPattern: 'rise', duration: 0,
        });

        assert.equal(response.status, 400);
        const body = await response.json() as { error: string; details: unknown[] };
        assert.equal(body.error, 'Invalid request data');
        assert.ok(body.details.length > 0);
    });

    it('queries device status and parses hardware response fields', async () => {
        setDummyFrankenResponder((message) => (message === DEVICE_STATUS_COMMAND ? CANNED_DEVICE_STATUS : 'OK'));
        const response = await fetch(`${api.baseUrl}/deviceStatus`);

        assert.equal(response.status, 200);
        assert.ok(getDummyFrankenMessages().includes(DEVICE_STATUS_COMMAND), 'DEVICE_STATUS was sent to the sock');

        const body = await response.json() as {
            left: { targetTemperatureF: number; isOn: boolean };
            right: { isOn: boolean; secondsRemaining: number };
            waterLevel: string;
            isPriming: boolean;
            settings: { gainLeft: number; ledBrightness: number };
        };
        // tgHeatLevelL -20 maps to 77°F on the device scale.
        assert.equal(body.left.targetTemperatureF, 77);
        assert.equal(body.left.isOn, false);
        assert.equal(body.right.isOn, true);
        assert.equal(body.right.secondsRemaining, 1200);
        assert.equal(body.waterLevel, 'true');
        assert.equal(body.isPriming, false);
        assert.equal(body.settings.gainLeft, 1);
        assert.equal(body.settings.ledBrightness, 3);
    });

    it('rejects target temperature below minimum threshold of 55°F', async () => {
        const response = await postJson(api, '/deviceStatus', {left: {targetTemperatureF: 20}});

        assert.equal(response.status, 400);
        assert.deepEqual(getDummyFrankenMessages(), [], 'nothing is sent to the device');
    });

    it('rejects request body with unknown fields', async () => {
        const response = await postJson(api, '/deviceStatus', {notAField: true});

        assert.equal(response.status, 400);
    });

    it('sends temperature update to device and returns 204 on success', async () => {
        const response = await postJson(api, '/deviceStatus', {left: {targetTemperatureF: 80}});

        assert.equal(response.status, 204);
        assert.ok(getDummyFrankenMessages().length > 0, 'the device received a command');
    });
});
