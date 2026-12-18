// Run with: npm test
import { strict as assert } from 'node:assert';
import { startTestApi, type TestApi, postJson } from './testApi.js';
import {
  CANNED_DEVICE_STATUS,
  clearDummyFrankenMessages,
  DEVICE_STATUS_COMMAND,
  setDummyFrankenResponder,
  startDummyFrankenDevice,
  useIsolatedSockPath,
} from '../helpers/dummyFranken.js';
import config from '../../src/config.js';
import { FrankenServer } from '../../src/8sleep/frankenServer.js';
import serverStatus from '../../src/serverStatus.js';

let api: TestApi;
let originalDacSockPath: string;

before(async () => {
  originalDacSockPath = config.dacSockPath;
  api = await startTestApi();
});
beforeEach(async () => {
  // The alarm route runs executeAlarm in the background, which reads device status from a registered
  // Franken. Give each test its own dummy device so that job never reaches another test's socket.
  const sockPath = useIsolatedSockPath();
  config.dacSockPath = sockPath;
  const franken = await FrankenServer.init(sockPath);
  startDummyFrankenDevice(sockPath);
  await franken.waitForFrankenFirmwareConnection();
  // executeAlarm only fires when the side is on, and the canned status has the left side off (heatTimeL = 0).
  const deviceStatusWithLeftOn = CANNED_DEVICE_STATUS.replace('heatTimeL = 0', 'heatTimeL = 600');
  setDummyFrankenResponder((message) => (message === DEVICE_STATUS_COMMAND ? deviceStatusWithLeftOn : 'OK'));
  serverStatus.status.alarmSchedule.status = 'not_started';
});
afterEach(async () => {
  clearDummyFrankenMessages();
  await FrankenServer.disconnect();
  config.dacSockPath = originalDacSockPath;
});
after(async () => {
  await api.close();
});

// Waits until executeAlarm has finished, marked by its status moving to 'healthy' or 'failed'.
async function waitForAlarmToSettle(timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (!['healthy', 'failed'].includes(serverStatus.status.alarmSchedule.status)) {
    if (Date.now() > deadline) {
      throw new Error(`Alarm job did not settle within ${timeoutMs}ms`);
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

describe('POST /api/alarm', () => {
    it('rejects alarm job with invalid side value', async () => {
        const response = await postJson(api, '/alarm', {
            side: 'middle', vibrationIntensity: 50, vibrationPattern: 'rise', duration: 0,
        });

        assert.equal(response.status, 400);
        const body = await response.json() as { error: string; details: unknown[] };
        assert.equal(body.error, 'Invalid request data');
        assert.ok(body.details.length > 0);
    });

    it('rejects alarm with vibration intensity exceeding valid range', async () => {
        const response = await postJson(api, '/alarm', {
            side: 'left', vibrationIntensity: 500, vibrationPattern: 'rise', duration: 0,
        });

        assert.equal(response.status, 400);
    });

    it('accepts valid alarm and returns updated schedule for both sides', async () => {
        // Shortest allowed duration (the schema requires more than 0) keeps the vibration brief.
        const response = await postJson(api, '/alarm', {
            side: 'left', vibrationIntensity: 50, vibrationPattern: 'rise', duration: 1,
        });

        assert.equal(response.status, 200);
        const body = await response.json() as { left: unknown; right: unknown };
        assert.ok(body.left && body.right, 'response contains both sides');

        // The route answers before the alarm job finishes, so wait for it before the test ends.
        await waitForAlarmToSettle();
        assert.equal(serverStatus.status.alarmSchedule.status, 'healthy', serverStatus.status.alarmSchedule.message);
    });
});
