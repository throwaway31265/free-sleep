import { describe, expect, test } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { mockApiServer } from '../helpers/setup';
import { recordRequests } from '../helpers/recordRequests';
import { createProviderWrapper } from '../helpers/renderWithProviders';
import { postSchedules, useSchedules } from '@api/schedules.ts';
import { getSchedules } from '../../src/mocks/mockData';

describe('useSchedules', () => {
  test('GETs /api/schedules and returns the schedules', async () => {
    const { requests, record } = recordRequests();
    const body = structuredClone(getSchedules());
    mockApiServer.use(
      http.get('/api/schedules', async ({ request }) => {
        await record(request);
        return HttpResponse.json(body);
      }),
    );

    const { result } = renderHook(() => useSchedules(), { wrapper: createProviderWrapper().wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(body);
    expect(requests).toEqual([{ method: 'GET', path: '/api/schedules', query: {}, body: undefined }]);
  });
});

describe('postSchedules', () => {
  test('POSTs the partial schedule update to /api/schedules', async () => {
    const { requests, record } = recordRequests();
    mockApiServer.use(
      http.post('/api/schedules', async ({ request }) => {
        await record(request);
        return HttpResponse.json({ success: true });
      }),
    );

    await postSchedules({ left: { sunday: { alarm: { enabled: false } } } });

    expect(requests).toEqual([{ method: 'POST', path: '/api/schedules', query: {}, body: { left: { sunday: { alarm: { enabled: false } } } } }]);
  });
});
