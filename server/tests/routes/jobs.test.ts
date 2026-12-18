// Run with: npm test
// Only the empty list is posted for a successful run: every other job can run for real
// (analyze sleep, calibration, reboot, update), so those are not exercised here.
import { strict as assert } from 'node:assert';
import { startTestApi, TestApi, postJson } from './testApi.js';

let api: TestApi;
before(async () => { api = await startTestApi(); });
after(async () => { await api.close(); });

describe('POST /api/jobs', () => {
    it('accepts empty job array and returns 204', async () => {
        const response = await postJson(api, '/jobs', []);

        assert.equal(response.status, 204);
    });

    it('rejects request with unknown job identifier', async () => {
        const response = await postJson(api, '/jobs', ['selfDestruct']);

        assert.equal(response.status, 400);
        const body = await response.json() as { error: string };
        assert.equal(body.error, 'Invalid request data');
    });

    it('rejects request body that is not an array', async () => {
        const response = await postJson(api, '/jobs', {job: 'reboot'});

        assert.equal(response.status, 400);
    });
});
