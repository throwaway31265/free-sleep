import { describe, expect, test } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { mockApiServer } from '../helpers/setup';
import { recordRequests } from '../helpers/recordRequests';
import { createProviderWrapper } from '../helpers/renderWithProviders';
import { useVitalsRecords, useVitalsSummary } from '@api/vitals.ts';
import { listVitalsRecords } from '../../src/mocks/mockData';

describe('useVitalsRecords', () => {
  test('GETs /api/metrics/vitals and returns the records', async () => {
    const { requests, record } = recordRequests();
    const body = structuredClone(listVitalsRecords());
    mockApiServer.use(
      http.get('/api/metrics/vitals', async ({ request }) => {
        await record(request);
        return HttpResponse.json(body);
      }),
    );

    const { result } = renderHook(() => useVitalsRecords(), { wrapper: createProviderWrapper().wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(body);
    expect(requests).toEqual([{ method: 'GET', path: '/api/metrics/vitals', query: {}, body: undefined }]);
  });

  test('does not request anything when disabled', async () => {
    const { requests, record } = recordRequests();
    mockApiServer.use(
      http.get('/api/metrics/vitals', async ({ request }) => {
        await record(request);
        return HttpResponse.json([]);
      }),
    );

    const { result } = renderHook(() => useVitalsRecords(undefined, false), { wrapper: createProviderWrapper().wrapper });

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(result.current.fetchStatus).toBe('idle');
    expect(requests).toEqual([]);
  });
});

describe('useVitalsSummary', () => {
  test('GETs /api/metrics/vitals/summary with the side filter', async () => {
    const { requests, record } = recordRequests();
    mockApiServer.use(
      http.get('/api/metrics/vitals/summary', async ({ request }) => {
        await record(request);
        return HttpResponse.json({ avgHeartRate: 55 });
      }),
    );

    const { result } = renderHook(() => useVitalsSummary({ side: 'right' }), { wrapper: createProviderWrapper().wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ avgHeartRate: 55 });
    expect(requests).toEqual([
      { method: 'GET', path: '/api/metrics/vitals/summary', query: { side: 'right' }, body: undefined },
    ]);
  });
});
