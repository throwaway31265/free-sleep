import { describe, expect, test } from 'vitest';
import { http, HttpResponse } from 'msw/http';
import { mockApiServer } from '../helpers/setup';
import { recordRequests } from '../helpers/recordRequests';
import { JobKeyListSchema, postJobs } from '@api/jobs.ts';

describe('postJobs', () => {
  test('POSTs the job list to /api/jobs', async () => {
    const { requests, record } = recordRequests();
    mockApiServer.use(
      http.post('/api/jobs', async ({ request }) => {
        await record(request);
        return HttpResponse.json({ success: true });
      }),
    );

    const jobs = ['analyzeSleepLeft', 'reboot'] as const;
    // The client sends exactly what the server's job schema accepts.
    expect(JobKeyListSchema.parse(jobs)).toEqual(jobs);

    await postJobs([...jobs]);

    expect(requests).toEqual([{ method: 'POST', path: '/api/jobs', query: {}, body: [...jobs] }]);
  });
});
