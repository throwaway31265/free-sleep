import { describe, expect, test } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { mockApiServer } from '../helpers/setup';
import { recordRequests } from '../helpers/recordRequests';
import { createProviderWrapper } from '../helpers/renderWithProviders';
import { postDeviceStatus, useDeviceStatus } from '@api/deviceStatus.ts';
import { getDeviceStatus } from '../../src/mocks/mockData';

describe('useDeviceStatus', () => {
  test('GETs /api/deviceStatus and returns the device data unchanged', async () => {
    const { requests, record } = recordRequests();
    const body = structuredClone(getDeviceStatus());
    mockApiServer.use(
      http.get('/api/deviceStatus', async ({ request }) => {
        await record(request);
        return HttpResponse.json(body);
      }),
    );

    const { result } = renderHook(() => useDeviceStatus(), { wrapper: createProviderWrapper().wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(body);
    expect(requests).toEqual([{ method: 'GET', path: '/api/deviceStatus', query: {}, body: undefined }]);
  });
});

describe('postDeviceStatus', () => {
  test('POSTs the partial update to /api/deviceStatus', async () => {
    const { requests, record } = recordRequests();
    mockApiServer.use(
      http.post('/api/deviceStatus', async ({ request }) => {
        await record(request);
        return HttpResponse.json({ success: true });
      }),
    );

    await postDeviceStatus({ waterLevel: 'false' });

    expect(requests).toEqual([{ method: 'POST', path: '/api/deviceStatus', query: {}, body: { waterLevel: 'false' } }]);
  });
});
