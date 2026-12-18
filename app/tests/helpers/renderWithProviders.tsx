import { ReactElement, ReactNode } from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

// Builds the providers the app uses: React Query and a router.
// Retries are off so a failing mock shows up immediately instead of after backoff.
export function createProviderWrapper({ route = '/' }: { route?: string } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={ queryClient }>
      <MemoryRouter initialEntries={ [route] }>{ children }</MemoryRouter>
    </QueryClientProvider>
  );
  return { wrapper, queryClient };
}

// Renders a page inside the app's providers.
export function renderWithProviders(ui: ReactElement, options: { route?: string } = {}) {
  const { wrapper, queryClient } = createProviderWrapper(options);
  return { ...render(ui, { wrapper }), queryClient };
}
