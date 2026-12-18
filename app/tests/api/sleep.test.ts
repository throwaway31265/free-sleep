import { describe, expect, test } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { mockApiServer } from '../helpers/setup';
import { recordRequests } from '../helpers/recordRequests';
import { createProviderWrapper } from '../helpers/renderWithProviders';
import { deleteSleepRecord, updateSleepRecord, useSleepRecords } from '@api/sleep.ts';
import { sleepRecordSchema } from '../../../server/src/db/sleepRecordsSchema.ts';
import { listSleepRecords } from '../../src/mocks/mockData';

describe('useSleepRecords', () => {
  test('GETs /api/metrics/sleep and returns the records', async () => {
    const { requests, record } = recordRequests();
    const body = structuredClone(listSleepRecords());
    mockApiServer.use(
      http.get('/api/metrics/sleep', async ({ request }) => {
        await record(request);
        return HttpResponse.json(body);
      }),
    );

    const { result } = renderHook(() => useSleepRecords(), { wrapper: createProviderWrapper().wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(body);
    expect(requests).toEqual([{ method: 'GET', path: '/api/metrics/sleep', query: {}, body: undefined }]);
  });

  test('sends the start, end and side filters as query params', async () => {
    const { requests, record } = recordRequests();
    mockApiServer.use(
      http.get('/api/metrics/sleep', async ({ request }) => {
        await record(request);
        return HttpResponse.json([]);
      }),
    );

    const params = { startTime: '2026-12-01T00:00:00Z', endTime: '2026-12-07T23:59:59Z', side: 'left' as const };
    const { result } = renderHook(() => useSleepRecords(params), { wrapper: createProviderWrapper().wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(requests[0].query).toEqual({
      startTime: '2026-12-01T00:00:00Z',
      endTime: '2026-12-07T23:59:59Z',
      side: 'left',
    });
  });
});

describe('deleteSleepRecord', () => {
  test('DELETEs the record by id and resolves with no body (server replies 204)', async () => {
    const { requests, record } = recordRequests();
    mockApiServer.use(
      http.delete('/api/metrics/sleep/:id', async ({ request }) => {
        await record(request);
        return new HttpResponse(null, { status: 204 });
      }),
    );

    await expect(deleteSleepRecord(42)).resolves.toBeUndefined();
    expect(requests).toEqual([{ method: 'DELETE', path: '/api/metrics/sleep/42', query: {}, body: undefined }]);
  });
});

describe('updateSleepRecord', () => {
  test('PUTs the partial update to /api/metrics/sleep/:id and returns the saved record', async () => {
    const { requests, record } = recordRequests();
    const saved = { id: 42, side: 'left' };
    mockApiServer.use(
      http.put('/api/metrics/sleep/:id', async ({ request }) => {
        await record(request);
        return HttpResponse.json(saved);
      }),
    );

    const updates = { side: 'left' as const };
    // The body must pass the server's partial schema, or the server would return 400.
    expect(sleepRecordSchema.partial().safeParse(updates).success).toBe(true);

    const response = await updateSleepRecord(42, updates);

    expect(response.data).toEqual(saved);
    expect(requests).toEqual([{ method: 'PUT', path: '/api/metrics/sleep/42', query: {}, body: updates }]);
  });
});
