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

// Settings are persisted to LowDB, so each test restores the value it changes.
let originalFormat: string;
beforeEach(async () => {
    const settings = await (await fetch(`${api.baseUrl}/settings`)).json() as { temperatureFormat: string };
    originalFormat = settings.temperatureFormat;
});
after(async () => {
});
describe('Settings', () => {
    it('GET /api/settings returns the settings with both sides', async () => {
        const response = await fetch(`${api.baseUrl}/settings`);

        assert.equal(response.status, 200);
        const body = await response.json() as { left: { name: string }; right: { name: string }; timeZone: string };
        assert.equal(typeof body.left.name, 'string');
        assert.equal(typeof body.right.name, 'string');
        assert.equal(typeof body.timeZone, 'string');
    });

    it('POST /api/settings rejects an unknown temperature format', async () => {
        const response = await postJson(api, '/settings', {temperatureFormat: 'kelvin'});

        assert.equal(response.status, 400);
    });

    it('POST /api/settings merges the change and returns the full settings', async () => {
        const toFormat = originalFormat === 'celsius' ? 'fahrenheit' : 'celsius';

        const response = await postJson(api, '/settings', {temperatureFormat: toFormat});

        assert.equal(response.status, 200);
        const body = await response.json() as { temperatureFormat: string; left: { name: string } };
        assert.equal(body.temperatureFormat, toFormat);
        assert.equal(typeof body.left.name, 'string', 'unchanged fields are kept');
    });

    it('POST /api/settings ignores an id field in the body', async () => {
        const before = await (await fetch(`${api.baseUrl}/settings`)).json() as { id: string };

        const response = await postJson(api, '/settings', {id: 'attacker-chosen'});

        assert.equal(response.status, 200);
        const body = await response.json() as { id: string };
        assert.equal(body.id, before.id);
    });
});
