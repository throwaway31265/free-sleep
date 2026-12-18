import { ReactNode } from 'react';
import { describe, expect, test } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { mockApiServer } from '../helpers/setup';
import {
  BASE_PRESETS,
  useBaseStatus,
  useSetBasePosition,
  useSetBasePreset,
  useStopBase,
} from '@api/baseControl.ts';
import { BasePresetSchema } from '../../../server/src/routes/baseControl/baseControlSchema.ts';

// Response bodies below match what server/src/routes/baseControl/baseControl.ts returns.
const STATUS_BODY = {
  head: 0,
  feet: 0,
  isMoving: false,
  lastUpdate: '2026-12-14T09:25:58.343Z',
  isConfigured: true,
};

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={ queryClient }>
      <MemoryRouter initialEntries={ ['/'] }>{ children }</MemoryRouter>
    </QueryClientProvider>
  );
  return { wrapper };
};

// Records each request the client makes, so tests can assert on method, path and body.
const recordRequests = () => {
  const requests: { method: string; path: string; body: unknown }[] = [];
  return {
    requests,
    record: async (request: Request) => {
      const text = await request.text();
      requests.push({
        method: request.method,
        path: new URL(request.url).pathname,
        body: text ? JSON.parse(text) : undefined,
      });
    },
  };
};

describe('useBaseStatus', () => {
  test('GETs /api/base-control and exposes position without lastUpdate', async () => {
    const { requests, record } = recordRequests();
    mockApiServer.use(
      http.get('/api/base-control', async ({ request }) => {
        await record(request);
        return HttpResponse.json(STATUS_BODY);
      }),
    );

    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useBaseStatus(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ head: 0, feet: 0, isMoving: false, isConfigured: true });
    expect(requests).toEqual([{ method: 'GET', path: '/api/base-control', body: undefined }]);
  });

  test('reports an error when the response does not match the server schema', async () => {
    mockApiServer.use(
      http.get('/api/base-control', () => HttpResponse.json({ ...STATUS_BODY, head: 'flat' })),
    );

    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useBaseStatus(), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });

  test('reports an error when the server returns 500', async () => {
    mockApiServer.use(
      http.get('/api/base-control', () => HttpResponse.json({ error: 'Failed to get base status' }, { status: 500 })),
    );

    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useBaseStatus(), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toMatchObject({ response: { status: 500 } });
  });
});

describe('useSetBasePosition', () => {
  test('POSTs head, feet and feedRate, then refetches the status', async () => {
    const { requests, record } = recordRequests();
    mockApiServer.use(
      http.get('/api/base-control', async ({ request }) => {
        await record(request);
        return HttpResponse.json(STATUS_BODY);
      }),
      http.post('/api/base-control', async ({ request }) => {
        await record(request);
        return HttpResponse.json({ success: true, position: { head: 20, feet: 15, feedRate: 50 } });
      }),
    );

    const { wrapper } = createWrapper();
    const { result } = renderHook(() => ({ status: useBaseStatus(), setPosition: useSetBasePosition() }), { wrapper });
    await waitFor(() => expect(result.current.status.isSuccess).toBe(true));

    await result.current.setPosition.mutateAsync({ head: 20, feet: 15, feedRate: 50 });

    expect(requests).toEqual([
      { method: 'GET', path: '/api/base-control', body: undefined },
      { method: 'POST', path: '/api/base-control', body: { head: 20, feet: 15, feedRate: 50 } },
      { method: 'GET', path: '/api/base-control', body: undefined },
    ]);
  });

  test('surfaces the server validation message when the position is rejected', async () => {
    mockApiServer.use(
      http.post('/api/base-control', () =>
        HttpResponse.json(
          { error: 'Validation error', details: 'Head angle cannot exceed 60°' },
          { status: 400 },
        ),
      ),
    );

    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useSetBasePosition(), { wrapper });

    await expect(result.current.mutateAsync({ head: 61, feet: 0, feedRate: 50 })).rejects.toBeDefined();
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toMatchObject({
      response: { status: 400, data: { details: 'Head angle cannot exceed 60°' } },
    });
  });
});

describe('useSetBasePreset', () => {
  test('POSTs the preset name to /api/base-control/preset', async () => {
    const { requests, record } = recordRequests();
    mockApiServer.use(
      http.post('/api/base-control/preset', async ({ request }) => {
        await record(request);
        return HttpResponse.json({
          success: true,
          preset: 'relax',
          position: { head: 30, feet: 15, feedRate: 50 },
        });
      }),
    );

    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useSetBasePreset(), { wrapper });

    await result.current.mutateAsync('relax');

    expect(requests).toEqual([
      { method: 'POST', path: '/api/base-control/preset', body: { preset: 'relax' } },
    ]);
  });

  test('client preset names match the presets the server accepts', () => {
    expect(Object.keys(BASE_PRESETS).sort()).toEqual([...BasePresetSchema.options].sort());
  });
});

describe('useStopBase', () => {
  test('POSTs to /api/base-control/stop and reports success', async () => {
    const { requests, record } = recordRequests();
    mockApiServer.use(
      http.post('/api/base-control/stop', async ({ request }) => {
        await record(request);
        return HttpResponse.json({ success: true, message: 'Stop command sent' });
      }),
    );

    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useStopBase(), { wrapper });

    await result.current.mutateAsync();

    expect(requests).toEqual([{ method: 'POST', path: '/api/base-control/stop', body: undefined }]);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });

  test('reports an error when the server cannot stop the base', async () => {
    mockApiServer.use(
      http.post('/api/base-control/stop', () =>
        HttpResponse.json({ error: 'Failed to stop base' }, { status: 500 }),
      ),
    );

    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useStopBase(), { wrapper });

    await expect(result.current.mutateAsync()).rejects.toBeDefined();
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toMatchObject({ response: { status: 500 } });
  });
});
