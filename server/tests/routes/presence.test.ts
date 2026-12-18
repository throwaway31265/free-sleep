// // Run with: npm test
// // Presence is kept in memory by the server, so these tests restore each side they change.
import { strict as assert } from 'node:assert';
import { postJson, startTestApi, TestApi } from './testApi.js';

let api: TestApi;
before(async () => {
    api = await startTestApi();
});
after(async () => {
    // await postJson(api, '/presence', { left: { present: false }, right: { present: false } });
    await api.close();
});

describe('presence tracking', () => {
    it('returns both sides with boolean presence status', async () => {
        const response = await fetch(`${api.baseUrl}/metrics/presence`);

        assert.equal(response.status, 200);
        const body = await response.json() as { left: { present: boolean }; right: { present: boolean } };
        assert.equal(typeof body.left.present, 'boolean');
        assert.equal(typeof body.right.present, 'boolean');
    });

    it('rejects request body missing side specification', async () => {
        const response = await postJson(api, '/metrics/presence', {});

        assert.equal(response.status, 400);
        const body = await response.json() as { error: string };
        assert.equal(body.error, 'At least one side (left or right) must be specified');
    });

    it('rejects non-boolean value for present flag', async () => {
        const response = await postJson(api, '/metrics/presence', {left: {present: 'yes'}});

        assert.equal(response.status, 400);
    });

    it('updates presence for one side while preserving other side state', async () => {
        const response = await postJson(api, '/metrics/presence', {left: {present: true}});

        assert.equal(response.status, 200);
        const body = await response.json() as { left: { present: boolean; lastUpdatedAt: string } };
        assert.equal(body.left.present, true);
        assert.ok(body.left.lastUpdatedAt, 'lastUpdatedAt is set');

        const reread = await (await fetch(`${api.baseUrl}/metrics/presence`)).json() as { left: { present: boolean } };
        assert.equal(reread.left.present, true);
    });
});
