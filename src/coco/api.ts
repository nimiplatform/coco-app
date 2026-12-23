import type {
  CocoAccountProfile,
  CocoAssistant,
  CocoDatasource,
  CocoSearchDocument,
  CocoSearchResponse,
  CocoWorkspaceOverview,
} from './types';

export class CocoApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'CocoApiError';
    this.status = status;
  }
}

async function requestCocoJson<T>(
  proxyBaseUrl: string,
  apiPath: string,
  options: {
    readonly method?: 'GET' | 'POST';
    readonly fetchImpl?: typeof fetch;
  } = {},
): Promise<T> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const base = proxyBaseUrl.replace(/\/+$/u, '');
  const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  const res = await fetchImpl(`${base}${cleanPath}`, {
    method: options.method ?? 'GET',
    headers: { accept: 'application/json' },
  });

  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      parsed = text;
    }
  }

  if (!res.ok) {
    const errMsg =
      parsed && typeof parsed === 'object' && 'error' in parsed && typeof (parsed as Record<string, unknown>).error === 'string'
        ? ((parsed as Record<string, unknown>).error as string)
        : parsed && typeof parsed === 'object' && 'message' in parsed && typeof (parsed as Record<string, unknown>).message === 'string'
          ? ((parsed as Record<string, unknown>).message as string)
          : `Coco Server returned HTTP ${res.status}`;
    throw new CocoApiError(errMsg, res.status);
  }

  return parsed as T;
}

interface EsHitEnvelope {
  readonly hits?: {
    readonly total?: { readonly value?: number } | number;
    readonly hits?: Array<{
      readonly _id?: string;
      readonly _score?: number;
      readonly _source?: Record<string, unknown>;
    }>;
  };
}

function readTotalHits(raw: EsHitEnvelope | null | undefined, fallback: number): number {
  const total = raw?.hits?.total;
  if (typeof total === 'number') return total;
  if (total && typeof total.value === 'number') return total.value;
  return fallback;
}

export async function fetchCocoProfile(
  proxyBaseUrl: string,
  fetchImpl?: typeof fetch,
): Promise<CocoAccountProfile | null> {
  try {
    const raw = await requestCocoJson<Record<string, unknown>>(proxyBaseUrl, '/account/profile', {
      method: 'GET',
      fetchImpl,
    });
    if (!raw || typeof raw !== 'object') return null;
    return {
      name:
        typeof raw.name === 'string'
          ? raw.name
          : typeof raw.username === 'string'
            ? raw.username
            : null,
      email: typeof raw.email === 'string' ? raw.email : null,
    };
  } catch (error) {
    if (error instanceof CocoApiError && (error.status === 404 || error.status === 401)) {
      return null;
    }
    throw error;
  }
}

export async function fetchCocoDatasources(
  proxyBaseUrl: string,
  fetchImpl?: typeof fetch,
): Promise<CocoDatasource[]> {
  const raw = await requestCocoJson<EsHitEnvelope>(
    proxyBaseUrl,
    '/datasource/_search?from=0&size=50',
    { method: 'POST', fetchImpl },
  );
  const items = raw?.hits?.hits ?? [];
  return items
    .map((hit): CocoDatasource | null => {
      const src = hit._source;
      if (!src) return null;
      const id = typeof src.id === 'string' ? src.id : hit._id ?? '';
      const name = typeof src.name === 'string' ? src.name : id;
      if (!id) return null;
      return {
        id,
        name,
        type: typeof src.type === 'string' ? src.type : 'datasource',
        enabled: typeof src.enabled === 'boolean' ? src.enabled : true,
      };
    })
    .filter((item): item is CocoDatasource => item !== null);
}

export async function fetchCocoAssistants(
  proxyBaseUrl: string,
  fetchImpl?: typeof fetch,
): Promise<CocoAssistant[]> {
  try {
    const raw = await requestCocoJson<EsHitEnvelope>(
      proxyBaseUrl,
      '/assistant/_search?from=0&size=30',
      { method: 'POST', fetchImpl },
    );
    const items = raw?.hits?.hits ?? [];
    return items
      .map((hit): CocoAssistant | null => {
        const src = hit._source;
        if (!src) return null;
        const id = typeof src.id === 'string' ? src.id : hit._id ?? '';
        const name = typeof src.name === 'string' ? src.name : id;
        if (!id) return null;
        return {
          id,
          name,
          description: typeof src.description === 'string' ? src.description : undefined,
        };
      })
      .filter((item): item is CocoAssistant => item !== null);
  } catch (error) {
    if (error instanceof CocoApiError && (error.status === 404 || error.status === 403)) {
      return [];
    }
    throw error;
  }
}

export async function fetchCocoWorkspaceOverview(
  proxyBaseUrl: string,
  fetchImpl?: typeof fetch,
): Promise<CocoWorkspaceOverview> {
  const [profile, datasources, assistants] = await Promise.all([
    fetchCocoProfile(proxyBaseUrl, fetchImpl),
    fetchCocoDatasources(proxyBaseUrl, fetchImpl),
    fetchCocoAssistants(proxyBaseUrl, fetchImpl),
  ]);
  return {
    profile,
    datasources,
    assistants,
    syncedAtIso: new Date().toISOString(),
  };
}

export async function executeCocoFederatedSearch(
  proxyBaseUrl: string,
  input: {
    readonly query: string;
    readonly datasourceId?: string | null;
    readonly from?: number;
    readonly size?: number;
  },
  fetchImpl?: typeof fetch,
): Promise<CocoSearchResponse> {
  const params = new URLSearchParams({
    query: input.query.trim(),
    from: String(Math.max(0, input.from ?? 0)),
    size: String(Math.max(1, Math.min(50, input.size ?? 20))),
  });
  if (input.datasourceId) {
    params.set('datasource', input.datasourceId);
  }

  const raw = await requestCocoJson<EsHitEnvelope>(
    proxyBaseUrl,
    `/query/_search?${params.toString()}`,
    { method: 'GET', fetchImpl },
  );

  const hits: CocoSearchDocument[] = (raw?.hits?.hits ?? []).map((hit, idx) => {
    const src = hit._source ?? {};
    const sourceObj =
      src.source && typeof src.source === 'object' ? (src.source as Record<string, unknown>) : null;
    const ownerObj =
      src.owner && typeof src.owner === 'object' ? (src.owner as Record<string, unknown>) : null;
    return {
      id: typeof src.id === 'string' ? src.id : hit._id ?? `doc-${idx}`,
      title: typeof src.title === 'string' && src.title.trim() ? src.title : 'Untitled Document',
      summary:
        typeof src.summary === 'string'
          ? src.summary
          : typeof src.snippet === 'string'
            ? src.snippet
            : typeof src.content === 'string'
              ? src.content.slice(0, 400)
              : '',
      url: typeof src.url === 'string' && src.url.trim() ? src.url.trim() : null,
      category: typeof src.category === 'string' ? src.category : null,
      sourceId: typeof sourceObj?.id === 'string' ? sourceObj.id : null,
      sourceName: typeof sourceObj?.name === 'string' ? sourceObj.name : null,
      sourceType: typeof sourceObj?.type === 'string' ? sourceObj.type : null,
      score: typeof hit._score === 'number' ? Number(hit._score.toFixed(3)) : 0,
      updated: typeof src.updated === 'string' ? src.updated : null,
      owner:
        typeof ownerObj?.username === 'string'
          ? ownerObj.username
          : typeof src.owner === 'string'
            ? src.owner
            : null,
    };
  });

  return {
    query: input.query.trim(),
    datasourceId: input.datasourceId ?? null,
    total: readTotalHits(raw, hits.length),
    hits,
    searchedAtIso: new Date().toISOString(),
  };
}
