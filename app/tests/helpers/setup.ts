// Shared test setup: a mock API server that every test can add handlers to.
import { afterAll, afterEach, beforeAll } from 'vitest';
import { cleanup } from '@testing-library/react';
import { setupServer } from 'msw/node';

export const mockApiServer = setupServer();

beforeAll(() => {
  // Fail any test that calls an endpoint without a handler, so unexpected requests are visible.
  mockApiServer.listen({ onUnhandledFrame: 'error' });
});

afterEach(() => {
  cleanup();
  mockApiServer.resetHandlers();
});

afterAll(() => {
  mockApiServer.close();
});
