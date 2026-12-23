import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface CocoTestServerHandle {
  readonly baseUrl: string;
  readonly apiToken: string;
  readonly close: () => Promise<void>;
}

export async function startCocoTestServer(): Promise<CocoTestServerHandle> {
  const apiToken = 'coco-test-token-9876543210';

  const documents = [
    {
      _id: 'doc-runbook-1',
      _score: 8.42,
      _source: {
        id: 'doc-runbook-1',
        title: 'Easysearch Failover Runbook',
        summary: 'Steps to promote standby Easysearch shard replicas with zero downtime.',
        url: 'https://wiki.example.org/docs/easysearch-failover',
        category: 'Engineering',
        source: { id: 'ds-confluence', name: 'Engineering Wiki', type: 'confluence' },
        updated: '2026-12-20T10:15:00Z',
        owner: { username: 'alice' },
      },
    },
    {
      _id: 'doc-q4-2',
      _score: 6.15,
      _source: {
        id: 'doc-q4-2',
        title: 'Q4 Security Audit Notes',
        summary: 'API token encryption and read-only proxy requirements for desktop clients.',
        url: 'https://drive.example.org/file/q4-audit',
        category: 'Security',
        source: { id: 'ds-drive', name: 'Company Drive', type: 'google_drive' },
        updated: '2026-12-22T14:00:00Z',
        owner: { username: 'bob' },
      },
    },
  ];

  const server = createServer((req, res) => {
    const token = req.headers['x-api-token'];
    res.setHeader('content-type', 'application/json');
    if (token !== apiToken) {
      res.statusCode = 401;
      res.end(JSON.stringify({ message: 'Invalid X-API-TOKEN' }));
      return;
    }

    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const method = (req.method ?? 'GET').toUpperCase();

    if (method === 'GET' && url.pathname === '/account/profile') {
      res.end(JSON.stringify({ name: 'Alice Ops', email: 'alice@example.org' }));
      return;
    }

    if ((method === 'POST' || method === 'GET') && url.pathname === '/datasource/_search') {
      res.end(
        JSON.stringify({
          hits: {
            total: { value: 2 },
            hits: [
              { _id: 'ds-confluence', _source: { id: 'ds-confluence', name: 'Engineering Wiki', type: 'confluence', enabled: true } },
              { _id: 'ds-drive', _source: { id: 'ds-drive', name: 'Company Drive', type: 'google_drive', enabled: true } },
            ],
          },
        }),
      );
      return;
    }

    if ((method === 'POST' || method === 'GET') && url.pathname === '/assistant/_search') {
      res.end(
        JSON.stringify({
          hits: {
            total: { value: 1 },
            hits: [{ _id: 'asst-1', _source: { id: 'asst-1', name: 'Infra Helper', description: 'Team docs' } }],
          },
        }),
      );
      return;
    }

    if (method === 'GET' && url.pathname === '/query/_search') {
      const q = (url.searchParams.get('query') ?? '').toLowerCase();
      const ds = url.searchParams.get('datasource') ?? '';
      const filtered = documents.filter((d) => {
        if (ds && d._source.source.id !== ds) return false;
        if (!q) return true;
        return `${d._source.title} ${d._source.summary}`.toLowerCase().includes(q);
      });
      res.end(
        JSON.stringify({
          hits: {
            total: { value: filtered.length },
            hits: filtered,
          },
        }),
      );
      return;
    }

    res.statusCode = 404;
    res.end(JSON.stringify({ message: 'Not found' }));
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    apiToken,
    close: () =>
      new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}
