import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  CocoConnectionStore,
  CocoOriginAllowlist,
  encodeCocoProxyBaseUrl,
  handleCocoProxyRequest,
  testCocoConnection,
  validateExternalDocumentUrl,
  type CocoSecretCipher,
} from '../src-electron/coco-proxy';
import { createCocoSessionLifecycleHandlers } from '../src-electron/coco-session-lifecycle';
import { executeCocoFederatedSearch, fetchCocoWorkspaceOverview } from '../src/coco/api';
import { startCocoTestServer, type CocoTestServerHandle } from './coco-test-server';

const fakeCipher: CocoSecretCipher = {
  isAvailable: () => true,
  encrypt: (plain) => Buffer.from(`enc:${plain}`, 'utf8').toString('base64'),
  decrypt: (cipher) => {
    const raw = Buffer.from(cipher, 'base64').toString('utf8');
    if (!raw.startsWith('enc:')) throw new Error('Bad ciphertext');
    return raw.slice(4);
  },
};

describe('Coco Server Native Proxy, safeStorage & Fail-Closed Read-Only Search Guard', () => {
  let srv: CocoTestServerHandle;
  let tmpDir: string;

  beforeAll(async () => {
    srv = await startCocoTestServer();
    tmpDir = await mkdtemp(path.join(os.tmpdir(), 'coco-companion-test-'));
  });

  afterAll(async () => {
    await srv.close();
    await rm(tmpDir, { recursive: true, force: true });
  });

  it('encrypts X-API-TOKEN via safeStorage and purges legacy plaintext on load', async () => {
    const connFile = path.join(tmpDir, 'connection.json');
    const allowFile = path.join(tmpDir, 'allowlist.json');
    const allowlist = new CocoOriginAllowlist(allowFile);
    const store = new CocoConnectionStore(connFile, allowlist, fakeCipher);

    const saved = await store.save({
      serverUrl: srv.baseUrl,
      apiToken: srv.apiToken,
      label: 'Test Coco',
    });
    expect(saved.sessionOnly).toBe(false);

    const disk = await readFile(connFile, 'utf8');
    expect(disk).not.toContain(srv.apiToken);
    expect(disk).toContain('apiTokenEncrypted');

    const reloaded = new CocoConnectionStore(connFile, allowlist, fakeCipher);
    expect((await reloaded.load())?.apiToken).toBe(srv.apiToken);

    await writeFile(
      connFile,
      JSON.stringify({ serverUrl: srv.baseUrl, apiToken: srv.apiToken, label: 'Legacy' }),
      'utf8',
    );
    const purged = new CocoConnectionStore(connFile, allowlist, fakeCipher);
    expect(await purged.load()).toBeNull();
    expect(purged.getReconnectHint()?.reason).toBe('legacy-plaintext-purged');
    expect(await readFile(connFile, 'utf8')).not.toContain(srv.apiToken);
  });

  it('validates real coco-server credentials, runs federated search with datasource filter, and blocks non-search writes fail-closed', async () => {
    const bad = await testCocoConnection({ serverUrl: srv.baseUrl, apiToken: 'bad-token' });
    expect(bad.ok).toBe(false);
    expect(bad.statusCode).toBe(401);

    const ssrf = await testCocoConnection({
      serverUrl: 'http://169.254.169.254',
      apiToken: srv.apiToken,
    });
    expect(ssrf.ok).toBe(false);
    expect(ssrf.statusCode).toBe(403);

    const good = await testCocoConnection({ serverUrl: srv.baseUrl, apiToken: srv.apiToken });
    expect(good.ok).toBe(true);
    expect(good.accountName).toBe('Alice Ops');
    expect(good.datasourceCount).toBe(2);

    const allowlist = new CocoOriginAllowlist(null);
    const store = new CocoConnectionStore(null, allowlist, fakeCipher);
    await store.save({ serverUrl: srv.baseUrl, apiToken: srv.apiToken });

    const rendererOrigin = 'https://coco.invalid';
    const proxyBaseUrl = encodeCocoProxyBaseUrl(srv.baseUrl, rendererOrigin);
    const proxyFetch: typeof fetch = async (input, init) => {
      const req = new Request(String(input), init);
      return handleCocoProxyRequest(req, {
        allowlist,
        activeServerUrl: store.get()?.serverUrl ?? null,
        getActiveAuthHeaders: (origin) => store.getAuthHeadersForOrigin(origin),
        getActiveServerBasePath: (origin) => store.getBasePathnameForOrigin(origin),
        rendererOrigin,
      });
    };

    const overview = await fetchCocoWorkspaceOverview(proxyBaseUrl, proxyFetch);
    expect(overview.profile?.name).toBe('Alice Ops');
    expect(overview.datasources).toHaveLength(2);
    expect(overview.assistants).toHaveLength(1);

    const search = await executeCocoFederatedSearch(
      proxyBaseUrl,
      { query: 'Easysearch', datasourceId: 'ds-confluence' },
      proxyFetch,
    );
    expect(search.total).toBe(1);
    expect(search.hits[0].title).toBe('Easysearch Failover Runbook');
    expect(search.hits[0].url).toBe('https://wiki.example.org/docs/easysearch-failover');
    expect(validateExternalDocumentUrl(search.hits[0].url)).toBe(
      'https://wiki.example.org/docs/easysearch-failover',
    );

    // Non-search writes/deletes/chat are blocked fail-closed
    const deleteRes = await proxyFetch(`${proxyBaseUrl}/datasource/ds-confluence`, {
      method: 'DELETE',
    });
    expect(deleteRes.status).toBe(403);

    const chatRes = await proxyFetch(`${proxyBaseUrl}/chat/_new`, {
      method: 'POST',
      body: JSON.stringify({ message: 'hi' }),
    });
    expect(chatRes.status).toBe(403);

    expect(() => validateExternalDocumentUrl('javascript:alert(1)')).toThrow();
  });

  it('clears credentials and resets renderer on session invalidation', async () => {
    const onClearCredentials = vi.fn();
    const resetRenderer = vi.fn();
    const handlers = createCocoSessionLifecycleHandlers({ onClearCredentials, resetRenderer });
    handlers.onSessionInvalidated();
    await Promise.resolve();
    expect(onClearCredentials).toHaveBeenCalledTimes(1);
    expect(resetRenderer).toHaveBeenCalledTimes(1);
  });
});
