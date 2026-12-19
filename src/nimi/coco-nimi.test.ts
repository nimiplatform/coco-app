import { describe, expect, it, vi } from 'vitest';
import type { NimiAppIntegrationProvider, NimiLocalAppTextTurnEvent } from '@nimiplatform/sdk/app';
import { createDefaultWorkspaceState } from '@/core/storage';
import {
  attachPassiveNimiLifecycle,
  registerActiveNimiOperation,
  type NimiAppScope,
  type NimiRequireRuntimeResult,
  type NimiShellElement,
} from './runtime';
import {
  COCO_INTEGRATION_ID,
  COCO_INTEGRATION_OPERATIONS,
  dispatchCocoSearchOperation,
  resolveCocoIntegrationProvider,
  SEARCH_LIST_SOURCES_OP,
  SEARCH_QUERY_OP,
  serveCocoSearchIntegrationScope,
} from './search-provider';
import {
  buildNoteFromSynthesis,
  parseSynthesizerResponse,
  retrieveContextForSynthesis,
  runFederatedSynthesizer,
  SEARCH_SYNTHESIZER_MAX_TOKENS,
  SEARCH_SYNTHESIZER_SLOT_ID,
} from './synthesizer';

function createMockStream(events: readonly NimiLocalAppTextTurnEvent[]) {
  const cancel = vi.fn(async () => undefined);
  return {
    cancel,
    async *[Symbol.asyncIterator]() {
      for (const ev of events) {
        yield ev;
      }
    },
  };
}

describe('Nimi passive lifecycle', () => {
  it('aborts in-flight operations on retained transient disconnect without clearing account state', () => {
    const shell = document.createElement('div') as unknown as NimiShellElement;
    const cancelOp = vi.fn();
    const onAbort = vi.fn();
    const onTransient = vi.fn();
    const onCleared = vi.fn();

    registerActiveNimiOperation(cancelOp);
    const detach = attachPassiveNimiLifecycle({
      shell,
      onAbortInFlightWork: onAbort,
      onTransientDisconnect: onTransient,
      onAccountSessionCleared: onCleared,
    });

    shell.dispatchEvent(
      new CustomEvent('nimi:scope-change', {
        detail: { scope: null, retained: true, reason: 'disconnected' },
      }),
    );

    expect(cancelOp).toHaveBeenCalledTimes(1);
    expect(onAbort).toHaveBeenCalledTimes(1);
    expect(onTransient).toHaveBeenCalledTimes(1);
    expect(onCleared).not.toHaveBeenCalled();

    shell.dispatchEvent(
      new CustomEvent('nimi:scope-change', {
        detail: { scope: null, retained: false, reason: 'signed-out' },
      }),
    );
    expect(onCleared).toHaveBeenCalledTimes(1);
    detach();
  });
});

describe('Coco AI search integration provider', () => {
  it('declares strict read-only non-retryable operations on io.github.nimiplatform.coco_app.search.v1', () => {
    expect(COCO_INTEGRATION_ID).toBe('io.github.nimiplatform.coco_app.search.v1');
    expect(COCO_INTEGRATION_OPERATIONS.map((op) => op.name)).toEqual([
      SEARCH_QUERY_OP,
      SEARCH_LIST_SOURCES_OP,
    ]);
    for (const op of COCO_INTEGRATION_OPERATIONS) {
      expect(op.effect).toBe('read');
      expect(op.supportsCancel).toBe(false);
      expect(op.retryPolicy).toBe('none');
      expect(() => JSON.parse(op.inputSchemaJson)).not.toThrow();
      expect(() => JSON.parse(op.outputSchemaJson)).not.toThrow();
    }
  });

  it('dispatches search.query and search.list_sources cleanly and fails closed on invalid calls', () => {
    const state = createDefaultWorkspaceState();
    const reader = { readWorkspaceState: () => state };

    const queryResult = dispatchCocoSearchOperation(
      reader,
      SEARCH_QUERY_OP,
      JSON.stringify({ query: 'BM25', limit: 3 }),
    );
    expect('hits' in queryResult && queryResult.hits.length).toBeGreaterThan(0);
    expect('hits' in queryResult && queryResult.hits.length).toBeLessThanOrEqual(3);

    const sourcesResult = dispatchCocoSearchOperation(
      reader,
      SEARCH_LIST_SOURCES_OP,
      '{}',
    );
    expect('sources' in sourcesResult && sourcesResult.sources.length).toBe(5);
    expect('totalDocs' in sourcesResult && sourcesResult.totalDocs).toBe(
      state.documents.length,
    );

    expect(() =>
      dispatchCocoSearchOperation(reader, SEARCH_QUERY_OP, '{bad'),
    ).toThrow('COCO_INVALID_INPUT');
    expect(() =>
      dispatchCocoSearchOperation(reader, 'search.delete_all', '{}'),
    ).toThrow('COCO_UNSUPPORTED_OPERATION');
  });

  it('resolves direct scope.client.integration and runs register -> poll -> complete -> unregister', async () => {
    const state = createDefaultWorkspaceState();
    const controller = new AbortController();

    const registerProvider = vi.fn(async () => ({ targetRef: 'target-coco-1' }));
    const unregisterProvider = vi.fn(async () => undefined);
    const completeProvider = vi.fn(async () => undefined);
    let polled = false;
    const pollProvider = vi.fn(async () => {
      if (!polled) {
        polled = true;
        return {
          calls: [
            {
              callId: 'call-1',
              targetRef: 'target-coco-1',
              operation: SEARCH_LIST_SOURCES_OP,
              inputJson: '{}',
            },
          ],
        };
      }
      controller.abort();
      return { calls: [] };
    });

    const providerMock = {
      registerProvider,
      unregisterProvider,
      pollProvider,
      completeProvider,
    } as unknown as NimiAppIntegrationProvider;

    const fakeScope = {
      client: { integration: providerMock },
      signal: controller.signal,
    } as unknown as NimiAppScope;

    expect(resolveCocoIntegrationProvider(fakeScope)).toBe(providerMock);

    await serveCocoSearchIntegrationScope(
      providerMock,
      { readWorkspaceState: () => state },
      controller.signal,
    );

    expect(registerProvider).toHaveBeenCalledWith(
      expect.objectContaining({
        integrationId: COCO_INTEGRATION_ID,
      }),
    );
    expect(completeProvider).toHaveBeenCalledWith(
      expect.objectContaining({
        callId: 'call-1',
        errorCode: '',
      }),
    );
    expect(unregisterProvider).toHaveBeenCalledWith({ targetRef: 'target-coco-1' });
  });
});

describe('AI Federated Answer Synthesizer', () => {
  it('gates with requireNimiRuntime and returns connection-required when blocked', async () => {
    const state = createDefaultWorkspaceState();
    const requireRuntimeFn = vi.fn(async () => ({
      ok: false as const,
      reason: 'disconnected',
      reasonCode: 'NIMI_CONNECTION_REQUIRED',
      prompted: true,
      slotId: SEARCH_SYNTHESIZER_SLOT_ID,
    })) as unknown as (opts?: unknown) => Promise<NimiRequireRuntimeResult>;

    const outcome = await runFederatedSynthesizer({
      prompt: 'Compare BM25 and TF-IDF ranking',
      documents: state.documents,
      connectors: state.connectors,
      locale: 'en',
      requireRuntimeFn,
    });

    expect(requireRuntimeFn).toHaveBeenCalledWith(
      expect.objectContaining({
        feature: 'AI Federated Answer Synthesizer',
        slotId: SEARCH_SYNTHESIZER_SLOT_ID,
      }),
    );
    expect(outcome.status).toBe('connection-required');
  });

  it('invokes streamTurn with maxTokens 2048, parses cited JSON, and builds a saveable note', async () => {
    const state = createDefaultWorkspaceState();
    const jsonPayload = [
      '```json',
      JSON.stringify({
        title: 'Hybrid BM25 & Local-First Research Brief',
        answer:
          'Weighted BM25 + TF-IDF ranking improves technical recall [1], while local-first storage keeps data private [2].',
        keyPoints: [
          'Boost title (2.4x) and tags (1.8x) for sharper ranking [1].',
          'Keep snapshots portable via .coco-index.json [2].',
        ],
        citedIndices: [1, 2],
        tags: ['bm25', 'local-first'],
      }),
      '```',
    ].join('\n');

    const streamTurn = vi.fn(async () =>
      createMockStream([
        { type: 'delta', sequence: '1', traceId: 't1', itemIndex: 0, text: jsonPayload },
        { type: 'completed', sequence: '2', traceId: 't1', finishReason: 'stop' },
      ]),
    );

    const controller = new AbortController();
    const requireRuntimeFn = vi.fn(async () => ({
      ok: true as const,
      scope: {
        signal: controller.signal,
        client: {
          ai: { text: { streamTurn } },
        },
      },
    })) as unknown as (opts?: unknown) => Promise<NimiRequireRuntimeResult>;

    const outcome = await runFederatedSynthesizer({
      prompt: 'Compare BM25 retrieval and local-first privacy',
      documents: state.documents,
      connectors: state.connectors,
      locale: 'en',
      requireRuntimeFn,
    });

    expect(streamTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        selection: { slotId: SEARCH_SYNTHESIZER_SLOT_ID },
        maxTokens: SEARCH_SYNTHESIZER_MAX_TOKENS,
      }),
    );
    expect(outcome.status).toBe('completed');
    if (outcome.status === 'completed') {
      expect(outcome.brief.title).toBe('Hybrid BM25 & Local-First Research Brief');
      expect(outcome.brief.answer).toContain('[1]');
      expect(outcome.brief.citations.length).toBe(2);

      const noteDoc = buildNoteFromSynthesis(
        outcome.brief,
        'Compare BM25 retrieval and local-first privacy',
      );
      expect(noteDoc.sourceId).toBe('local-notes');
      expect(noteDoc.title).toBe('Hybrid BM25 & Local-First Research Brief');
      expect(noteDoc.body).toContain('Cited Local Sources');
    }
  });

  it('rejects empty or broken JSON responses without faking success', () => {
    const state = createDefaultWorkspaceState();
    const retrieved = retrieveContextForSynthesis(
      'BM25',
      state.documents,
      state.connectors,
      3,
    );

    expect(parseSynthesizerResponse('', retrieved).ok).toBe(false);
    expect(parseSynthesizerResponse('{ "answer": ', retrieved).ok).toBe(false);
  });

  it('surfaces runtime stream failure events cleanly', async () => {
    const state = createDefaultWorkspaceState();
    const streamTurn = vi.fn(async () =>
      createMockStream([
        {
          type: 'failed',
          sequence: '1',
          traceId: 't-fail',
          reasonCode: 'MODEL_UNAVAILABLE',
          actionHint: 'Select a model in Nimi Center',
        },
      ]),
    );

    const controller = new AbortController();
    const requireRuntimeFn = vi.fn(async () => ({
      ok: true as const,
      scope: {
        signal: controller.signal,
        client: {
          ai: { text: { streamTurn } },
        },
      },
    })) as unknown as (opts?: unknown) => Promise<NimiRequireRuntimeResult>;

    const outcome = await runFederatedSynthesizer({
      prompt: 'Summarize connectors',
      documents: state.documents,
      connectors: state.connectors,
      locale: 'en',
      requireRuntimeFn,
    });

    expect(outcome.status).toBe('failed');
    if (outcome.status === 'failed') {
      expect(outcome.message).toContain('MODEL_UNAVAILABLE');
    }
  });
});
