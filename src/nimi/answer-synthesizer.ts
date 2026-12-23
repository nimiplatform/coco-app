import type {
  NimiLocalAppTextMessage,
  NimiLocalAppTextTurnEvent,
  NimiLocalAppTextTurnInput,
} from '@nimiplatform/sdk/app';
import type { CocoSearchDocument } from '../coco/types';
import {
  COCO_AI_MAX_TOKENS,
  getAccountEpoch,
  getRequireRuntimeFn,
  isNimiConnectionRequiredResult,
  registerActiveNimiOperation,
  SLOT_SEARCH_SYNTHESIZER,
  type RequireRuntimeFn,
} from './runtime';

export const SYNTHESIZER_SAFETY_NOTICE =
  'Nimi Runtime AI Synthesis — grounded strictly in live coco-server search hits shown below. Separate from coco-server built-in chat and strictly read-only.';

export type SynthesisStreamResult =
  | { readonly status: 'completed'; readonly text: string }
  | { readonly status: 'canceled'; readonly text: string }
  | { readonly status: 'connection-required' }
  | { readonly status: 'failed'; readonly message: string; readonly text: string };

export interface StreamAnswerSynthesisOptions {
  readonly question: string;
  readonly hits: readonly CocoSearchDocument[];
  readonly serverOrigin?: string | null;
  readonly signal?: AbortSignal;
  readonly onDelta?: (chunk: string, fullText: string) => void;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}

export function buildAnswerSynthesisMessages(
  options: Pick<StreamAnswerSynthesisOptions, 'question' | 'hits' | 'serverOrigin'>,
): readonly NimiLocalAppTextMessage[] {
  const citations = options.hits.slice(0, 10).map((doc, idx) => ({
    ref: `[${idx + 1}]`,
    title: doc.title,
    source: doc.sourceName ?? doc.sourceType ?? 'coco-server',
    category: doc.category,
    updated: doc.updated,
    summary: doc.summary.slice(0, 600),
  }));

  return [
    {
      role: 'system',
      text: [
        'You are the Nimi AI Federated Answer Synthesizer for Coco Server search results.',
        'STRICT GROUNDING: Answer ONLY using the numbered live search hits provided below.',
        'Cite sources inline with [1], [2], etc. If the hits do not answer the question, state that clearly.',
      ].join('\n'),
    },
    {
      role: 'user',
      text: [
        `Question: ${options.question.trim() || 'Summarize the key findings across the retrieved enterprise documents.'}`,
        `Server Origin: ${options.serverOrigin ?? 'unknown'}`,
        '',
        'Live Retrieved Coco Server Hits:',
        JSON.stringify(citations, null, 2),
      ].join('\n'),
    },
  ];
}

export async function streamAnswerSynthesis(
  options: StreamAnswerSynthesisOptions,
): Promise<SynthesisStreamResult> {
  if (options.hits.length === 0) {
    return {
      status: 'failed',
      message: 'Run a live coco-server search with at least one result before synthesizing.',
      text: '',
    };
  }
  const startEpoch = getAccountEpoch();
  const requireFn = getRequireRuntimeFn(options.requireRuntimeFn);
  const runtime = await requireFn({
    feature: 'AI Federated Answer Synthesizer',
    action: 'ai',
    slotId: SLOT_SEARCH_SYNTHESIZER,
    ...(options.signal ? { signal: options.signal } : {}),
  });

  if (startEpoch !== getAccountEpoch()) return { status: 'canceled', text: '' };
  if (isNimiConnectionRequiredResult(runtime) || !runtime.ok) {
    return { status: 'connection-required' };
  }

  const { scope } = runtime;
  if (options.signal?.aborted || scope.signal.aborted) return { status: 'canceled', text: '' };

  const turnInput: NimiLocalAppTextTurnInput = {
    selection: { slotId: SLOT_SEARCH_SYNTHESIZER },
    messages: buildAnswerSynthesisMessages(options),
    maxTokens: COCO_AI_MAX_TOKENS,
    temperature: 0.2,
  };

  let fullText = '';
  let aborted = false;
  let cancelStreamFn: (() => Promise<void>) | null = null;

  const cancelStream = () => {
    if (aborted) return;
    aborted = true;
    void cancelStreamFn?.().catch(() => undefined);
  };

  const unregister = registerActiveNimiOperation(cancelStream);
  options.signal?.addEventListener('abort', cancelStream, { once: true });
  scope.signal.addEventListener('abort', cancelStream, { once: true });

  try {
    const stream = await scope.client.ai.text.streamTurn(turnInput);
    cancelStreamFn = () => Promise.resolve(stream.cancel());

    if (aborted || startEpoch !== getAccountEpoch() || options.signal?.aborted || scope.signal.aborted) {
      await Promise.resolve(stream.cancel()).catch(() => undefined);
      return { status: 'canceled', text: fullText };
    }

    for await (const event of stream as AsyncIterable<NimiLocalAppTextTurnEvent>) {
      if (aborted || startEpoch !== getAccountEpoch() || options.signal?.aborted || scope.signal.aborted) {
        await Promise.resolve(stream.cancel()).catch(() => undefined);
        return { status: 'canceled', text: fullText };
      }
      if (event.type === 'delta' && event.text) {
        fullText += event.text;
        options.onDelta?.(event.text, fullText);
      } else if (event.type === 'failed') {
        const hint = event.actionHint ? ` (${event.actionHint})` : '';
        return {
          status: 'failed',
          message: `${event.reasonCode || 'AI Answer Synthesizer failed'}${hint}`,
          text: fullText,
        };
      } else if (event.type === 'completed') {
        return startEpoch !== getAccountEpoch()
          ? { status: 'canceled', text: '' }
          : { status: 'completed', text: fullText };
      }
    }
    return aborted || startEpoch !== getAccountEpoch()
      ? { status: 'canceled', text: '' }
      : { status: 'completed', text: fullText };
  } catch (error) {
    if (aborted || startEpoch !== getAccountEpoch() || options.signal?.aborted || scope.signal.aborted) {
      return { status: 'canceled', text: fullText };
    }
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : String(error),
      text: fullText,
    };
  } finally {
    unregister();
    options.signal?.removeEventListener('abort', cancelStream);
    scope.signal.removeEventListener('abort', cancelStream);
  }
}
