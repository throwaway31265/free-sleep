import { describe, expect, test } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { mockApiServer } from '../helpers/setup';
import { recordRequests } from '../helpers/recordRequests';
import { createProviderWrapper } from '../helpers/renderWithProviders';
import { useMovementRecords } from '@api/movement.ts';
import { listMovementRecords } from '../../src/mocks/mockData';

describe('useMovementRecords', () => {
  test('GETs /api/metrics/movement with no query when no params are given', async () => {
    const { requests, record } = recordRequests();
    mockApiServer.use(
      http.get('/api/metrics/movement', async ({ request }) => {
        await record(request);
        return HttpResponse.json(structuredClone(listMovementRecords()));
      }),
    );

    const { result } = renderHook(() => useMovementRecords(), { wrapper: createProviderWrapper().wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(requests).toEqual([{ method: 'GET', path: '/api/metrics/movement', query: {}, body: undefined }]);
  });

  test('sends only the query params that are set', async () => {
    const { requests, record } = recordRequests();
    mockApiServer.use(
      http.get('/api/metrics/movement', async ({ request }) => {
        await record(request);
        return HttpResponse.json([]);
      }),
    );

    const params = { startTime: '2026-12-01T00:00:00Z', side: 'right' as const };
    const { result } = renderHook(() => useMovementRecords(params), { wrapper: createProviderWrapper().wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(requests[0]).toMatchObject({
      path: '/api/metrics/movement',
      query: { startTime: '2026-12-01T00:00:00Z', side: 'right' },
    });
    expect(requests[0].query).not.toHaveProperty('endTime');
  });

  test('does not request anything when disabled', async () => {
    const { requests, record } = recordRequests();
    mockApiServer.use(
      http.get('/api/metrics/movement', async ({ request }) => {
        await record(request);
        return HttpResponse.json([]);
      }),
    );

    const { result } = renderHook(() => useMovementRecords(undefined, false), { wrapper: createProviderWrapper().wrapper });

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(result.current.fetchStatus).toBe('idle');
    expect(requests).toEqual([]);
  });
});
