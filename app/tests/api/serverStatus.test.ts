import { describe, expect, test } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { mockApiServer } from '../helpers/setup';
import { recordRequests } from '../helpers/recordRequests';
import { createProviderWrapper } from '../helpers/renderWithProviders';
import { useServerStatus } from '@api/serverStatus.ts';
import { getServerStatus } from '../../src/mocks/mockData';

describe('useServerStatus', () => {
  test('GETs /api/serverStatus and returns each service entry', async () => {
    const { requests, record } = recordRequests();
    const body = structuredClone(getServerStatus());
    mockApiServer.use(
      http.get('/api/serverStatus', async ({ request }) => {
        await record(request);
        return HttpResponse.json(body);
      }),
    );

    const { result } = renderHook(() => useServerStatus(), { wrapper: createProviderWrapper().wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(body);
    expect(requests).toEqual([{ method: 'GET', path: '/api/serverStatus', query: {}, body: undefined }]);
  });
});
