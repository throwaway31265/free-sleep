import { afterEach, describe, expect, test, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { mockApiServer } from '../helpers/setup';
import { createProviderWrapper } from '../helpers/renderWithProviders';
import { useServerInfo } from '@api/serverInfo.ts';
import localServerInfo from '../../../server/src/serverInfo.json';

const LATEST_URL = 'https://raw.githubusercontent.com/andrewmzhang/free-sleep/main/server/src/serverInfo.json';

// Returns the version the repo's main branch advertises.
const serveLatest = (version: string) => {
  mockApiServer.use(
    // GitHub's raw host sends CORS headers; jsdom needs them to accept a cross-origin response.
    http.get(LATEST_URL, () => HttpResponse.json({ version, branch: 'main' }, {
      headers: { 'Access-Control-Allow-Origin': '*' },
    })),
  );
};

const loadServerInfo = async () => {
  const { result } = renderHook(() => useServerInfo(), { wrapper: createProviderWrapper().wrapper });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  return result.current.data;
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('useServerInfo', () => {
  test('reports an update when the latest version is newer than the installed one', async () => {
    serveLatest('999.0.0');

    const info = await loadServerInfo();

    expect(info).toEqual({ version: '999.0.0', branch: 'main', updateAvailable: true });
  });

  test('reports no update when the latest version matches the installed one', async () => {
    serveLatest(localServerInfo.version);

    const info = await loadServerInfo();

    expect(info?.updateAvailable).toBe(false);
  });

  test('reports no update when the latest version is older than the installed one', async () => {
    serveLatest('0.0.1');

    const info = await loadServerInfo();

    expect(info?.updateAvailable).toBe(false);
  });

  test('demo builds always report an update available', async () => {
    vi.stubEnv('VITE_ENV', 'demo');
    serveLatest(localServerInfo.version);

    const info = await loadServerInfo();

    expect(info?.updateAvailable).toBe(true);
  });
});
