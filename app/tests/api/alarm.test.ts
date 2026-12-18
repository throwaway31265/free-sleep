import { describe, expect, test } from 'vitest';
import { http, HttpResponse } from 'msw/http';
import { mockApiServer } from '../helpers/setup';
import { recordRequests } from '../helpers/recordRequests';
import { postAlarm } from '@api/alarm.ts';
import { AlarmJobSchema } from '../../../server/src/db/schedulesSchema.ts';

describe('postAlarm', () => {
  test('POSTs the alarm job to /api/alarm', async () => {
    const { requests, record } = recordRequests();
    mockApiServer.use(
      http.post('/api/alarm', async ({ request }) => {
        await record(request);
        return HttpResponse.json({ success: true });
      }),
    );

    const job = { side: 'left' as const, force: true, vibrationIntensity: 50, vibrationPattern: 'rise' as const, duration: 180 };
    // The body must be valid for the server's own schema, or the server would reject it.
    AlarmJobSchema.parse(job);

    await postAlarm(job);

    expect(requests).toEqual([{ method: 'POST', path: '/api/alarm', query: {}, body: job }]);
  });
});
