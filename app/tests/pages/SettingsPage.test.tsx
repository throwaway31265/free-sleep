import { describe, expect, test } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { mockApiServer } from '../helpers/setup';
import { renderWithProviders } from '../helpers/renderWithProviders';
import SettingsPage from '../../src/pages/SettingsPage/SettingsPage.tsx';
import { getDeviceStatus, getServerStatus, getServices, getSettings } from '../../src/mocks/mockData';

// Settings from the app's demo data. Its shape is the settings schema the server returns.
const settingsBody = () => structuredClone(getSettings());

const serverInfoHandler = http.get('https://raw.githubusercontent.com/*', () =>
  HttpResponse.json({ version: '0.0.0' }),
);

// Other data the Settings page reads. Not under test here, so it uses the demo data.
const supportingHandlers = [
  http.get('/api/deviceStatus', () => HttpResponse.json(getDeviceStatus())),
  http.get('/api/serverStatus', () => HttpResponse.json(getServerStatus())),
  http.get('/api/serverInfo', () => HttpResponse.json({ version: '0.0.0' })),
  http.get('/api/services', () => HttpResponse.json(getServices())),
];

// Waits until the settings query has resolved, so inputs hold real names and not the fallback.
const findLoadedSideNames = async () => {
  await waitFor(() => expect(
    (screen.getAllByLabelText('Side Name') as HTMLInputElement[]).map((input) => input.value),
  ).toEqual(['Left side', 'Right side']));
  return screen.getAllByLabelText('Side Name') as HTMLInputElement[];
};

describe('SettingsPage', () => {
  test('GETs /api/settings and shows each side name', async () => {
    mockApiServer.use(
      serverInfoHandler,
      ...supportingHandlers,
      http.get('/api/settings', () => HttpResponse.json(settingsBody())),
    );

    renderWithProviders(<SettingsPage />);

    await findLoadedSideNames();
  });

  test('toggling Away mode on the left side POSTs only that side, then refetches settings', async () => {
    const posted: unknown[] = [];
    let settingsRequests = 0;
    mockApiServer.use(
      serverInfoHandler,
      ...supportingHandlers,
      http.get('/api/settings', () => {
        settingsRequests += 1;
        return HttpResponse.json(settingsBody());
      }),
      http.post('/api/settings', async ({ request }) => {
        posted.push(await request.json() as unknown);
        return HttpResponse.json({ success: true });
      }),
    );

    renderWithProviders(<SettingsPage />);

    const [leftAwayMode] = await screen.findAllByLabelText('Away mode');
    fireEvent.click(leftAwayMode);

    await waitFor(() => expect(posted).toEqual([{ left: { awayMode: true } }]));
    await waitFor(() => expect(settingsRequests).toBeGreaterThanOrEqual(2));
  });

  test('renaming the right side and leaving the field POSTs the trimmed name', async () => {
    const posted: unknown[] = [];
    mockApiServer.use(
      serverInfoHandler,
      ...supportingHandlers,
      http.get('/api/settings', () => HttpResponse.json(settingsBody())),
      http.post('/api/settings', async ({ request }) => {
        posted.push(await request.json() as unknown);
        return HttpResponse.json({ success: true });
      }),
    );

    renderWithProviders(<SettingsPage />);

    const [, rightNameInput] = await findLoadedSideNames();
    fireEvent.change(rightNameInput, { target: { value: '  Guest  ' } });
    fireEvent.blur(rightNameInput);

    await waitFor(() => expect(posted).toEqual([{ right: { name: 'Guest' } }]));
  });

  test('blurring an unchanged side name sends nothing', async () => {
    const posted: unknown[] = [];
    mockApiServer.use(
      serverInfoHandler,
      ...supportingHandlers,
      http.get('/api/settings', () => HttpResponse.json(settingsBody())),
      http.post('/api/settings', async ({ request }) => {
        posted.push(await request.json() as unknown);
        return HttpResponse.json({ success: true });
      }),
    );

    renderWithProviders(<SettingsPage />);

    const [leftNameInput] = await findLoadedSideNames();
    fireEvent.blur(leftNameInput);

    // Give any stray request a chance to fire before asserting none did.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(posted).toEqual([]);
  });
});
