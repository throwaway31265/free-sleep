import { describe, expect, test } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { mockApiServer } from '../helpers/setup';
import { recordRequests } from '../helpers/recordRequests';
import { createProviderWrapper } from '../helpers/renderWithProviders';
import { postSettings, useSettings } from '@api/settings.ts';
import { getSettings } from '../../src/mocks/mockData';

describe('useSettings', () => {
  test('GETs /api/settings and returns the settings', async () => {
    const { requests, record } = recordRequests();
    const body = structuredClone(getSettings());
    mockApiServer.use(
      http.get('/api/settings', async ({ request }) => {
        await record(request);
        return HttpResponse.json(body);
      }),
    );

    const { result } = renderHook(() => useSettings(), { wrapper: createProviderWrapper().wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(body);
    expect(requests).toEqual([{ method: 'GET', path: '/api/settings', query: {}, body: undefined }]);
  });
});

describe('postSettings', () => {
  test('POSTs the partial update to /api/settings', async () => {
    const { requests, record } = recordRequests();
    mockApiServer.use(
      http.post('/api/settings', async ({ request }) => {
        await record(request);
        return HttpResponse.json({ success: true });
      }),
    );

    await postSettings({ temperatureFormat: 'celsius' });

    expect(requests).toEqual([
      { method: 'POST', path: '/api/settings', query: {}, body: { temperatureFormat: 'celsius' } },
    ]);
  });
});
