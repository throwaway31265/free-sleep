// Records each request the app makes to the mock API, so tests can assert on method, path, query and body.
export type RecordedRequest = {
  method: string;
  path: string;
  query: Record<string, string>;
  body: unknown;
};

export function recordRequests() {
  const requests: RecordedRequest[] = [];

  const record = async (request: Request): Promise<void> => {
    const url = new URL(request.url);
    const text = request.method === 'GET' || request.method === 'DELETE' ? '' : await request.text();
    requests.push({
      method: request.method,
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      body: text ? JSON.parse(text) as unknown : undefined,
    });
  };

  return { requests, record };
}
