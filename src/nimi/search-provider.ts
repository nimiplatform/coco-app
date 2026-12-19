import {
  getNimiShell,
  requireNimiRuntime,
  waitForNimiShell,
  type NimiAppScope,
  type NimiRequireRuntimeResult,
  type NimiShellElement,
} from '@nimiplatform/app-shell';
import type {
  NimiAppIntegrationProvider,
  NimiIntegrationProviderOperation,
} from '@nimiplatform/sdk/app';
import {
  buildSearchIndex,
  computeIndexStats,
  searchHybrid,
} from '@/core/search-engine';
import { loadWorkspaceState } from '@/core/storage';
import {
  isSourceId,
  type CocoWorkspaceState,
  type SourceId,
} from '@/core/types';

export const COCO_INTEGRATION_ID = 'io.github.nimiplatform.coco_app.search.v1';
export const COCO_INTEGRATION_DISPLAY_NAME = 'Coco AI · Federated Local Search';
export const SEARCH_QUERY_OP = 'search.query';
export const SEARCH_LIST_SOURCES_OP = 'search.list_sources';

export interface CocoSearchQueryMatch {
  readonly id: string;
  readonly sourceId: SourceId;
  readonly sourceName: string;
  readonly title: string;
  readonly snippet: string;
  readonly score: number;
  readonly bm25Score: number;
  readonly tfidfScore: number;
  readonly tags: readonly string[];
  readonly language: string;
  readonly updatedAt: string;
}

export interface SearchQueryOutput {
  readonly query: string;
  readonly totalMatches: number;
  readonly returnedMatches: number;
  readonly hits: readonly CocoSearchQueryMatch[];
}

export interface SearchListSourcesOutput {
  readonly totalDocs: number;
  readonly enabledDocs: number;
  readonly uniqueTerms: number;
  readonly totalTokens: number;
  readonly sources: readonly {
    readonly id: SourceId;
    readonly nameEn: string;
    readonly nameZh: string;
    readonly enabled: boolean;
    readonly docCount: number;
    readonly tokenCount: number;
  }[];
}

const SEARCH_QUERY_INPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    query: { type: 'string', maxLength: 512 },
    sourceIds: {
      type: 'array',
      items: {
        type: 'string',
        enum: ['local-notes', 'bookmarks', 'code-snippets', 'pdf-docs', 'team-wiki'],
      },
    },
    tags: {
      type: 'array',
      items: { type: 'string', maxLength: 48 },
    },
    limit: { type: 'integer', minimum: 1, maximum: 50 },
  },
});

const SEARCH_QUERY_OUTPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    query: { type: 'string' },
    totalMatches: { type: 'integer' },
    returnedMatches: { type: 'integer' },
    hits: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          id: { type: 'string' },
          sourceId: { type: 'string' },
          sourceName: { type: 'string' },
          title: { type: 'string' },
          snippet: { type: 'string' },
          score: { type: 'number' },
          bm25Score: { type: 'number' },
          tfidfScore: { type: 'number' },
          tags: { type: 'array', items: { type: 'string' } },
          language: { type: 'string' },
          updatedAt: { type: 'string' },
        },
        required: [
          'id',
          'sourceId',
          'sourceName',
          'title',
          'snippet',
          'score',
          'bm25Score',
          'tfidfScore',
          'tags',
          'language',
          'updatedAt',
        ],
      },
    },
  },
  required: ['query', 'totalMatches', 'returnedMatches', 'hits'],
});

const SEARCH_LIST_SOURCES_INPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {},
});

const SEARCH_LIST_SOURCES_OUTPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    totalDocs: { type: 'integer' },
    enabledDocs: { type: 'integer' },
    uniqueTerms: { type: 'integer' },
    totalTokens: { type: 'integer' },
    sources: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          id: { type: 'string' },
          nameEn: { type: 'string' },
          nameZh: { type: 'string' },
          enabled: { type: 'boolean' },
          docCount: { type: 'integer' },
          tokenCount: { type: 'integer' },
        },
        required: ['id', 'nameEn', 'nameZh', 'enabled', 'docCount', 'tokenCount'],
      },
    },
  },
  required: ['totalDocs', 'enabledDocs', 'uniqueTerms', 'totalTokens', 'sources'],
});

export const COCO_INTEGRATION_OPERATIONS: readonly NimiIntegrationProviderOperation[] =
  Object.freeze([
    {
      name: SEARCH_QUERY_OP,
      displayName: 'Query local federated search index',
      description:
        'Runs a bilingual CJK/Latin BM25 + TF-IDF hybrid search across enabled Coco AI local connectors with optional source and tag filters.',
      inputSchemaJson: SEARCH_QUERY_INPUT_SCHEMA,
      outputSchemaJson: SEARCH_QUERY_OUTPUT_SCHEMA,
      effect: 'read',
      supportsCancel: false,
      retryPolicy: 'none',
    },
    {
      name: SEARCH_LIST_SOURCES_OP,
      displayName: 'List local connectors and index statistics',
      description:
        'Lists Coco AI local source connectors, enabled states, per-source document/token counts, and aggregate vocabulary metrics.',
      inputSchemaJson: SEARCH_LIST_SOURCES_INPUT_SCHEMA,
      outputSchemaJson: SEARCH_LIST_SOURCES_OUTPUT_SCHEMA,
      effect: 'read',
      supportsCancel: false,
      retryPolicy: 'none',
    },
  ]);

export interface CocoWorkspaceStateReader {
  readonly readWorkspaceState: () => CocoWorkspaceState;
}

export function selectSearchQuery(
  state: CocoWorkspaceState,
  params: {
    readonly query?: string;
    readonly sourceIds?: readonly SourceId[];
    readonly tags?: readonly string[];
    readonly limit?: number;
  } = {},
): SearchQueryOutput {
  const query = typeof params.query === 'string' ? params.query.trim() : '';
  const limit =
    typeof params.limit === 'number' && Number.isFinite(params.limit)
      ? Math.max(1, Math.min(50, Math.floor(params.limit)))
      : 15;

  const index = buildSearchIndex(state.documents);
  const allMatches = searchHybrid(
    index,
    {
      query,
      sourceIds: params.sourceIds,
      tags: params.tags,
      limit: state.documents.length + 1,
      onlyEnabled: true,
    },
    state.connectors,
  );

  const sourceNameById = new Map(state.connectors.map((c) => [c.id, c.nameEn]));
  const hits: CocoSearchQueryMatch[] = allMatches.slice(0, limit).map((hit) => ({
    id: hit.doc.id,
    sourceId: hit.doc.sourceId,
    sourceName: sourceNameById.get(hit.doc.sourceId) ?? hit.doc.sourceId,
    title: hit.doc.title,
    snippet: hit.snippet,
    score: hit.score,
    bm25Score: hit.bm25Score,
    tfidfScore: hit.tfidfScore,
    tags: [...hit.doc.tags],
    language: hit.doc.language,
    updatedAt: hit.doc.updatedAt,
  }));

  return {
    query,
    totalMatches: allMatches.length,
    returnedMatches: hits.length,
    hits,
  };
}

export function selectSourcesList(state: CocoWorkspaceState): SearchListSourcesOutput {
  const stats = computeIndexStats(state.documents, state.connectors);
  const connectorById = new Map(state.connectors.map((c) => [c.id, c]));

  return {
    totalDocs: stats.totalDocs,
    enabledDocs: stats.enabledDocs,
    uniqueTerms: stats.uniqueTerms,
    totalTokens: stats.totalTokens,
    sources: stats.bySource.map((entry) => {
      const connector = connectorById.get(entry.sourceId);
      return {
        id: entry.sourceId,
        nameEn: connector?.nameEn ?? entry.sourceId,
        nameZh: connector?.nameZh ?? entry.sourceId,
        enabled: entry.enabled,
        docCount: entry.docCount,
        tokenCount: entry.tokenCount,
      };
    }),
  };
}

export function dispatchCocoSearchOperation(
  reader: CocoWorkspaceStateReader,
  operation: string,
  inputJson: string,
): SearchQueryOutput | SearchListSourcesOutput {
  let parsedInput: Record<string, unknown> = {};
  if (inputJson && inputJson.trim()) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(inputJson);
    } catch {
      throw new Error('COCO_INVALID_INPUT');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('COCO_INVALID_INPUT');
    }
    parsedInput = parsed as Record<string, unknown>;
  }

  if (operation === SEARCH_QUERY_OP) {
    const rawSourceIds = Array.isArray(parsedInput.sourceIds)
      ? parsedInput.sourceIds.filter((item): item is SourceId => isSourceId(item))
      : undefined;
    const rawTags = Array.isArray(parsedInput.tags)
      ? parsedInput.tags.filter((item): item is string => typeof item === 'string')
      : undefined;

    return selectSearchQuery(reader.readWorkspaceState(), {
      query: typeof parsedInput.query === 'string' ? parsedInput.query : undefined,
      sourceIds: rawSourceIds,
      tags: rawTags,
      limit: typeof parsedInput.limit === 'number' ? parsedInput.limit : undefined,
    });
  }

  if (operation === SEARCH_LIST_SOURCES_OP) {
    return selectSourcesList(reader.readWorkspaceState());
  }

  throw new Error('COCO_UNSUPPORTED_OPERATION');
}

/**
 * Resolves the integration provider directly from `scope.client.integration`
 * without importing runtime values from `@nimiplatform/sdk`.
 */
export function resolveCocoIntegrationProvider(
  scope: NimiAppScope,
): NimiAppIntegrationProvider | null {
  const candidate = (
    scope.client as { integration?: Partial<NimiAppIntegrationProvider> }
  ).integration;
  if (
    candidate &&
    typeof candidate.registerProvider === 'function' &&
    typeof candidate.unregisterProvider === 'function' &&
    typeof candidate.pollProvider === 'function' &&
    typeof candidate.completeProvider === 'function'
  ) {
    return candidate as NimiAppIntegrationProvider;
  }
  return null;
}

/**
 * On-demand runtime check helper for integration access, omitting `action` in `requireNimiRuntime`.
 */
export async function requireCocoIntegrationRuntime(
  options: {
    readonly silent?: boolean;
    readonly signal?: AbortSignal;
  } = {},
): Promise<NimiRequireRuntimeResult> {
  return requireNimiRuntime({
    feature: 'Coco AI Federated Search Integration',
    ...(options.silent !== undefined ? { silent: options.silent } : {}),
    ...(options.signal ? { signal: options.signal } : {}),
  });
}

export async function serveCocoSearchIntegrationScope(
  provider: NimiAppIntegrationProvider,
  reader: CocoWorkspaceStateReader,
  signal: AbortSignal,
): Promise<void> {
  const target = await provider.registerProvider({
    integrationId: COCO_INTEGRATION_ID,
    displayName: COCO_INTEGRATION_DISPLAY_NAME,
    skill:
      'Search local bilingual Coco AI documents via BM25 + TF-IDF hybrid retrieval and inspect configured local source connectors.',
    operations: [...COCO_INTEGRATION_OPERATIONS],
  });

  try {
    while (!signal.aborted) {
      let batch;
      try {
        batch = await provider.pollProvider({ waitMs: 25_000 });
      } catch {
        if (signal.aborted) break;
        await new Promise((resolve) => setTimeout(resolve, 1500));
        continue;
      }

      for (const call of batch.calls) {
        if (signal.aborted) return;
        let resultJson = '';
        let errorCode = '';
        try {
          if (call.targetRef !== target.targetRef) {
            throw new Error('COCO_TARGET_MISMATCH');
          }
          const payload = dispatchCocoSearchOperation(
            reader,
            call.operation,
            call.inputJson,
          );
          resultJson = JSON.stringify(payload);
        } catch (cause) {
          resultJson = '';
          errorCode =
            cause instanceof Error && /^COCO_[A-Z_]+$/u.test(cause.message)
              ? cause.message
              : 'COCO_OPERATION_FAILED';
        }

        if (!signal.aborted) {
          await provider
            .completeProvider({
              callId: call.callId,
              resultJson,
              errorCode,
            })
            .catch(() => undefined);
        }
      }
    }
  } finally {
    await provider
      .unregisterProvider({ targetRef: target.targetRef })
      .catch(() => undefined);
  }
}

/**
 * Passively attaches to `<nimi-shell>` and registers `io.github.nimiplatform.coco_app.search.v1`
 * whenever a connected Runtime scope exposes `scope.client.integration`.
 */
export function attachCocoSearchIntegrationProvider(
  options: {
    readonly shell?: NimiShellElement | null;
    readonly reader?: CocoWorkspaceStateReader;
  } = {},
): () => void {
  const reader: CocoWorkspaceStateReader = options.reader ?? {
    readWorkspaceState: () => loadWorkspaceState(),
  };

  let disposed = false;
  let activeController: AbortController | null = null;
  let activeScopeRef: NimiAppScope | null = null;
  let boundShell: NimiShellElement | null = null;

  const stopCurrent = (): void => {
    activeController?.abort();
    activeController = null;
    activeScopeRef = null;
  };

  const startForScope = (scope: NimiAppScope | null | undefined): void => {
    if (disposed) return;
    if (!scope || scope.signal.aborted) {
      stopCurrent();
      return;
    }
    if (activeScopeRef === scope) return;
    stopCurrent();

    const provider = resolveCocoIntegrationProvider(scope);
    if (!provider) return;

    const controller = new AbortController();
    activeController = controller;
    activeScopeRef = scope;

    const onScopeAbort = () => controller.abort();
    scope.signal.addEventListener('abort', onScopeAbort, { once: true });

    void serveCocoSearchIntegrationScope(provider, reader, controller.signal)
      .catch(() => {
        // Provider unavailable or integration.provide not active on this session.
      })
      .finally(() => {
        scope.signal.removeEventListener('abort', onScopeAbort);
        if (activeController === controller) {
          activeController = null;
          activeScopeRef = null;
        }
      });
  };

  const onScopeChange = (event: Event): void => {
    const detail = (event as CustomEvent<{ scope?: NimiAppScope | null }>).detail;
    startForScope(detail?.scope ?? null);
  };

  const onDisconnected = (): void => {
    stopCurrent();
  };

  const onRevoked = (): void => {
    stopCurrent();
  };

  const bind = (shell: NimiShellElement): void => {
    if (disposed || boundShell === shell) return;
    boundShell = shell;
    shell.addEventListener('nimi:scope-change', onScopeChange);
    shell.addEventListener('nimi:disconnected', onDisconnected);
    shell.addEventListener('nimi:revoked', onRevoked);
    startForScope(shell.scope);
  };

  const immediate = options.shell ?? getNimiShell();
  if (immediate) {
    bind(immediate);
  } else if (typeof document !== 'undefined') {
    void waitForNimiShell({ timeoutMs: 15_000 })
      .then((shell) => bind(shell))
      .catch(() => undefined);
  }

  return () => {
    disposed = true;
    stopCurrent();
    if (boundShell) {
      boundShell.removeEventListener('nimi:scope-change', onScopeChange);
      boundShell.removeEventListener('nimi:disconnected', onDisconnected);
      boundShell.removeEventListener('nimi:revoked', onRevoked);
      boundShell = null;
    }
  };
}
