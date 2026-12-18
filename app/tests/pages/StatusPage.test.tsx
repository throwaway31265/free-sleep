import { describe, expect, test } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { mockApiServer } from '../helpers/setup';
import { renderWithProviders } from '../helpers/renderWithProviders';
import StatusPage from '../../src/pages/StatusPage/StatusPage.tsx';

// Shape matches server/src/routes/serverStatus: each entry is { name, status, description, message, timestamp? }.
const SERVER_STATUS = {
  database: {
    name: 'Database',
    status: 'failed',
    description: 'SQLite database connection',
    message: 'disk I/O error',
  },
  franken: {
    name: 'Franken sock',
    status: 'healthy',
    description: 'Hardware socket interface',
    message: '',
    timestamp: '2026-12-14T09:00:00.000Z',
  },
  // Key matches a job in server/src/routes/jobs/jobsSchema.ts, so the row gets a Run button.
  update: {
    name: 'Update',
    status: 'not_started',
    description: 'Update free-sleep',
    message: '',
  },
};

describe('StatusPage', () => {
  test('GETs /api/serverStatus and lists every service with its description', async () => {
    mockApiServer.use(
      http.get('/api/serverStatus', () => HttpResponse.json(SERVER_STATUS)),
    );

    renderWithProviders(<StatusPage />);

    const list = await screen.findByRole('list', { name: 'Service status' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(within(list).getByRole('heading', { name: 'Database' })).toBeTruthy();
    expect(within(list).getByText('Hardware socket interface')).toBeTruthy();
    expect(within(list).getByText('Update free-sleep')).toBeTruthy();
  });

  test('shows the error message and Failed status for an unhealthy service', async () => {
    mockApiServer.use(
      http.get('/api/serverStatus', () => HttpResponse.json(SERVER_STATUS)),
    );

    renderWithProviders(<StatusPage />);

    const databaseRow = (await screen.findByRole('heading', { name: 'Database' })).closest('li') as HTMLElement;
    expect(within(databaseRow).getByText('Error: disk I/O error')).toBeTruthy();
    expect(within(databaseRow).getByText('Failed')).toBeTruthy();
  });

  test('Run on a job row POSTs that job key to /api/jobs', async () => {
    const posted: unknown[] = [];
    mockApiServer.use(
      http.get('/api/serverStatus', () => HttpResponse.json(SERVER_STATUS)),
      http.post('/api/jobs', async ({ request }) => {
        posted.push(await request.json());
        return HttpResponse.json({ success: true });
      }),
    );

    renderWithProviders(<StatusPage />);

    const updateRow = (await screen.findByRole('heading', { name: 'Update' })).closest('li') as HTMLElement;
    fireEvent.click(within(updateRow).getByRole('button', { name: /run/i }));

    await waitFor(() => expect(posted).toEqual([['update']]));
  });

  test('rows without a matching job have no Run button', async () => {
    mockApiServer.use(
      http.get('/api/serverStatus', () => HttpResponse.json(SERVER_STATUS)),
    );

    renderWithProviders(<StatusPage />);

    const databaseRow = (await screen.findByRole('heading', { name: 'Database' })).closest('li') as HTMLElement;
    expect(within(databaseRow).queryByRole('button', { name: /run/i })).toBeNull();
  });
});
