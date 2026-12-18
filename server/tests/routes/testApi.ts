import express from 'express';
import type { AddressInfo } from 'net';
import registerRoutes from '../../src/setup/routes.js';

export type TestApi = {
  // Base URL including /api, e.g. http://127.0.0.1:PORT/api
  baseUrl: string;
  close: () => Promise<void>;
};

// Mounts the real route table from setup/routes.ts on a random local port.
export async function startTestApi(): Promise<TestApi> {
  const app = express();
  app.use(express.json());
  registerRoutes(app);

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const { port } = server.address() as AddressInfo;

  // console.log("Started on port", port)

  return {
    baseUrl: `http://127.0.0.1:${port}/api`,
    // Keep-alive connections from fetch would keep server.close() waiting forever, so drop them first.
    close: () => new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    }),
  };
}

export const postJson = (api: TestApi, path: string, body: unknown) => fetch(`${api.baseUrl}${path}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
