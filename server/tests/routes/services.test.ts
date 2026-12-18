// // Run with: npm test
import { strict as assert } from 'node:assert';
import { startTestApi, TestApi } from './testApi.js';

let api: TestApi;
before(async () => { api = await startTestApi(); });
after(async () => { await api.close(); });

describe('GET /api/services', () => {
  it('returns service health flags', async () => {
    const response = await fetch(`${api.baseUrl}/services`);

    assert.equal(response.status, 200);
    const body = await response.json() as { biometrics: unknown };
    assert.ok(body.biometrics);
  });
});
