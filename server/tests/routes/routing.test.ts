// // Run with: npm test
import { strict as assert } from 'node:assert';
import { startTestApi, TestApi } from './testApi.js';

let api: TestApi;
before(async () => {
    api = await startTestApi();
});
after(async () => {
    await api.close();
});

describe('API routing', () => {
    it('returns 404 with JSON error for unknown API endpoint', async () => {
        const response = await fetch(`${api.baseUrl}/does-not-exist`);

        assert.equal(response.status, 404);
        assert.deepEqual(await response.json(), {error: {message: 'Not Found'}});
    });

    it('returns 400 for malformed JSON request body', async () => {
        const response = await fetch(`${api.baseUrl}/settings`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: '{"temperatureFormat": ',
        });

        assert.equal(response.status, 400);
        assert.deepEqual(await response.json(), {error: {message: 'Invalid JSON'}});
    });

    it('returns all services with name and status fields', async () => {
        const response = await fetch(`${api.baseUrl}/serverStatus`);

        assert.equal(response.status, 200);
        const body = await response.json() as Record<string, { name: string; status: string }>;
        for (const key of ['alarmSchedule', 'database', 'express', 'franken']) {
            assert.equal(typeof body[key].name, 'string', `${key} has a name`);
            assert.equal(typeof body[key].status, 'string', `${key} has a status`);
        }
    });

    it('returns array of log file names', async () => {
        const response = await fetch(`${api.baseUrl}/logs`);

        assert.equal(response.status, 200);
        const body = await response.json() as { logs: unknown };
        assert.ok(Array.isArray(body.logs));
        for (const name of body.logs as unknown[]) assert.equal(typeof name, 'string');
    });

    it('streams not-found message via SSE for missing log file', async () => {
        const response = await fetch(`${api.baseUrl}/logs/no-such-file-free-sleep.log`);

        assert.equal(response.status, 200);
        assert.equal(response.headers.get('content-type'), 'text/event-stream');
        assert.match(await response.text(), /Log file not found/);
    });
});
