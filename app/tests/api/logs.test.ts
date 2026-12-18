import { describe, expect, test } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { mockApiServer } from '../helpers/setup';
import { recordRequests } from '../helpers/recordRequests';
import { createProviderWrapper } from '../helpers/renderWithProviders';
import { useLogList } from '@api/logs.ts';

describe('useLogList', () => {
  test('GETs /api/logs and returns the file names', async () => {
    const { requests, record } = recordRequests();
    mockApiServer.use(
      http.get('/api/logs', async ({ request }) => {
        await record(request);
        return HttpResponse.json({ logs: ['free-sleep.log', 'free-sleep.log.1'] });
      }),
    );

    const { result } = renderHook(() => useLogList(), { wrapper: createProviderWrapper().wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ logs: ['free-sleep.log', 'free-sleep.log.1'] });
    expect(requests).toEqual([{ method: 'GET', path: '/api/logs', query: {}, body: undefined }]);
  });

  test('reports an error when the server cannot list logs', async () => {
    mockApiServer.use(http.get('/api/logs', () => HttpResponse.json({}, { status: 500 })));

    const { result } = renderHook(() => useLogList(), { wrapper: createProviderWrapper().wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});
