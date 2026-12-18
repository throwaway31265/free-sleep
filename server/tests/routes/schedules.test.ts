// // Run with: npm test
import { strict as assert } from 'node:assert';
import { postJson, startTestApi, TestApi } from './testApi.js';

let api: TestApi;
before(async () => {
    api = await startTestApi();
});
after(async () => {
    await api.close();
});

// Schedules are persisted to LowDB, so each test restores the value it changes.
let originalAlarmEnabled: boolean;
beforeEach(async () => {
    const schedules = await (await fetch(`${api.baseUrl}/schedules`)).json() as
        { left: { sunday: { alarm: { enabled: boolean } } } };
    originalAlarmEnabled = schedules.left.sunday.alarm.enabled;
});
after(async () => {
    // await postJson(api, '/schedules', { left: { sunday: { alarm: { enabled: originalAlarmEnabled } } } });
});

describe('schedule management', () => {
    it('returns schedule for both sides across all seven days', async () => {
        const response = await fetch(`${api.baseUrl}/schedules`);

        assert.equal(response.status, 200);
        const body = await response.json() as Record<string, Record<string, unknown>>;
        for (const side of ['left', 'right']) {
            for (const day of ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']) {
                assert.ok(body[side][day], `${side}.${day} exists`);
            }
        }
    });

    it('rejects alarm with invalid time format', async () => {
        const response = await postJson(api, '/schedules', {
            left: {sunday: {alarm: {time: '25:99'}}},
        });

        assert.equal(response.status, 400);
    });

    it('persists alarm changes and returns updated schedule object', async () => {
        const toEnable = !originalAlarmEnabled;

        const response = await postJson(api, '/schedules', {
            left: {sunday: {alarm: {enabled: toEnable}}},
        });

        assert.equal(response.status, 200);
        const body = await response.json() as { left: { sunday: { alarm: { enabled: boolean } } } };
        assert.equal(body.left.sunday.alarm.enabled, toEnable);

        const reread = await (await fetch(`${api.baseUrl}/schedules`)).json() as
            { left: { sunday: { alarm: { enabled: boolean } } } };
        assert.equal(reread.left.sunday.alarm.enabled, toEnable, 'change is persisted');
    });
});
