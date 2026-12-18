import { describe, expect, test } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { mockApiServer } from '../helpers/setup';
import { recordRequests } from '../helpers/recordRequests';
import { createProviderWrapper } from '../helpers/renderWithProviders';
import { postServices, useServices } from '@api/services.ts';
import { getServices } from '../../src/mocks/mockData';

describe('useServices', () => {
  test('GETs /api/services and returns the service flags', async () => {
    const { requests, record } = recordRequests();
    const body = structuredClone(getServices());
    mockApiServer.use(
      http.get('/api/services', async ({ request }) => {
        await record(request);
        return HttpResponse.json(body);
      }),
    );

    const { result } = renderHook(() => useServices(), { wrapper: createProviderWrapper().wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(body);
    expect(requests).toEqual([{ method: 'GET', path: '/api/services', query: {}, body: undefined }]);
  });
});

describe('postServices', () => {
  test('POSTs the service change to /api/services', async () => {
    const { requests, record } = recordRequests();
    mockApiServer.use(
      http.post('/api/services', async ({ request }) => {
        await record(request);
        return HttpResponse.json({ success: true });
      }),
    );

    await postServices({ biometrics: { enabled: true } });

    expect(requests).toEqual([
      { method: 'POST', path: '/api/services', query: {}, body: { biometrics: { enabled: true } } },
    ]);
  });
});
