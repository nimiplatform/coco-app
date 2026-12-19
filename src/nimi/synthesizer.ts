import type {
  NimiLocalAppTextMessage,
  NimiLocalAppTextTurnEvent,
  NimiLocalAppTextTurnInput,
} from '@nimiplatform/sdk/app';
import { buildSearchIndex, searchHybrid } from '@/core/search-engine';
import { detectLanguage } from '@/core/tokenizer';
import type {
  ConnectorSource,
  IndexedDocument,
  Locale,
  SearchHit,
  SourceId,
} from '@/core/types';
import {
  isNimiConnectionRequiredResult,
  registerActiveNimiOperation,
  requireNimiRuntime,
  type NimiRequireRuntimeBlockedResult,
  type RequireRuntimeFn,
} from './runtime';

export const SEARCH_SYNTHESIZER_SLOT_ID = 'search_synthesizer';
export const SEARCH_SYNTHESIZER_MAX_TOKENS = 2048;

export interface GroundedCitation {
  readonly index: number;
  readonly docId: string;
  readonly title: string;
  readonly sourceId: SourceId;
  readonly score: number;
}

export interface SynthesizedBrief {
  readonly title: string;
  readonly answer: string;
  readonly keyPoints: readonly string[];
  readonly citations: readonly GroundedCitation[];
  readonly tags: readonly string[];
  readonly usedFallback: boolean;
}

export type SynthesisOutcome =
  | {
      readonly status: 'completed';
      readonly brief: SynthesizedBrief;
      readonly rawText: string;
    }
  | { readonly status: 'cancelled'; readonly partialText: string }
  | {
      readonly status: 'connection-required';
      readonly blocked: NimiRequireRuntimeBlockedResult;
    }
  | {
      readonly status: 'failed';
      readonly message: string;
      readonly partialText: string;
    };

export function getSampleSynthesisPrompt(locale: Locale): string {
  if (locale === 'zh') {
    return '请结合我的本地笔记、书签与白皮书摘要，对比 BM25 + TF-IDF 混合检索方案与本地优先隐私规范，总结三条可直接落地的架构建议，并使用 [1]、[2] 标注引用来源。';
  }
  return 'Synthesize across my local notes, bookmarks, and whitepaper digests: how should we combine BM25 + TF-IDF hybrid retrieval with local-first privacy and citation grounding? Cite exact local sources with [1]/[2].';
}

/**
 * Retrieves top matching local documents via the BM25 + TF-IDF hybrid search engine
 * to ground the AI Federated Answer Synthesizer.
 * Falls back to top enabled documents if the prompt has zero lexical overlap so broad
 * overview questions still get grounded context.
 */
export function retrieveContextForSynthesis(
  prompt: string,
  documents: readonly IndexedDocument[],
  connectors: readonly ConnectorSource[],
  maxDocs = 5,
): readonly SearchHit[] {
  const index = buildSearchIndex(documents);
  const directHits = searchHybrid(
    index,
    { query: prompt, limit: maxDocs, onlyEnabled: true },
    connectors,
  );
  if (directHits.length > 0) {
    return directHits;
  }

  return searchHybrid(
    index,
    { query: '', limit: maxDocs, onlyEnabled: true },
    connectors,
  );
}

/**
 * Extracts a JSON object from fenced ```json ... ``` blocks or balanced braces.
 */
export function extractJsonObjectFromText(rawText: string): string | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/giu;
  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(trimmed)) !== null) {
    const candidate = match[1]?.trim();
    if (candidate && candidate.startsWith('{')) {
      return candidate;
    }
  }

  const start = trimmed.indexOf('{');
  if (start < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
    } else if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return trimmed.slice(start, i + 1).trim();
      }
    }
  }

  const lastBrace = trimmed.lastIndexOf('}');
  if (lastBrace > start) {
    return trimmed.slice(start, lastBrace + 1).trim();
  }
  return null;
}

function parseLooseJson(jsonText: string): unknown {
  try {
    return JSON.parse(jsonText);
  } catch {
    const noTrailing = jsonText.replace(/,\s*([}\]])/gu, '$1');
    return JSON.parse(noTrailing);
  }
}

function toStringList(raw: unknown, max = 8): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean)
      .slice(0, max);
  }
  if (typeof raw === 'string' && raw.trim()) {
    return raw
      .split(/\r?\n/u)
      .map((line) => line.replace(/^[-*•\d.)\s]+/u, '').trim())
      .filter(Boolean)
      .slice(0, max);
  }
  return [];
}

function normalizeCitationIndices(
  rawIndices: unknown,
  answerText: string,
  maxIndex: number,
): number[] {
  const chosen = new Set<number>();

  if (Array.isArray(rawIndices)) {
    for (const item of rawIndices) {
      const n = typeof item === 'number' ? item : Number.parseInt(String(item), 10);
      if (Number.isInteger(n) && n >= 1 && n <= maxIndex) {
        chosen.add(n);
      }
    }
  }

  // Also capture inline [1], [2] markers directly from the answer text
  const markerRegex = /\[(\d{1,2})\]/gu;
  let match: RegExpExecArray | null;
  while ((match = markerRegex.exec(answerText)) !== null) {
    const n = Number.parseInt(match[1] ?? '', 10);
    if (Number.isInteger(n) && n >= 1 && n <= maxIndex) {
      chosen.add(n);
    }
  }

  if (chosen.size === 0 && maxIndex > 0) {
    for (let i = 1; i <= Math.min(2, maxIndex); i += 1) {
      chosen.add(i);
    }
  }

  return Array.from(chosen).sort((a, b) => a - b);
}

function buildCitationsFromIndices(
  indices: readonly number[],
  retrievedHits: readonly SearchHit[],
): GroundedCitation[] {
  const citations: GroundedCitation[] = [];
  for (const idx of indices) {
    const hit = retrievedHits[idx - 1];
    if (!hit) continue;
    citations.push({
      index: idx,
      docId: hit.doc.id,
      title: hit.doc.title,
      sourceId: hit.doc.sourceId,
      score: hit.score,
    });
  }
  return citations;
}

/**
 * Parses a structured JSON synthesis response into a grounded `SynthesizedBrief`.
 * Falls back cleanly to readable prose only when non-JSON text is substantive;
 * rejects empty or broken JSON fragments (never fakes success).
 */
export function parseSynthesizerResponse(
  rawText: string,
  retrievedHits: readonly SearchHit[],
  fallbackTitle = 'Synthesized Research Brief',
):
  | { readonly ok: true; readonly brief: SynthesizedBrief }
  | { readonly ok: false; readonly error: string } {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'AI Synthesizer returned an empty response. Please retry.',
    };
  }

  const jsonText = extractJsonObjectFromText(trimmed);
  if (jsonText) {
    try {
      const parsed = parseLooseJson(jsonText);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const obj = parsed as Record<string, unknown>;
        const answer =
          typeof obj.answer === 'string' && obj.answer.trim()
            ? obj.answer.trim()
            : typeof obj.summary === 'string' && obj.summary.trim()
              ? obj.summary.trim()
              : '';

        if (answer) {
          const title =
            typeof obj.title === 'string' && obj.title.trim()
              ? obj.title.trim().slice(0, 140)
              : fallbackTitle;
          const keyPoints = toStringList(obj.keyPoints ?? obj.highlights ?? obj.bullets, 6);
          const indices = normalizeCitationIndices(
            obj.citedIndices ?? obj.citations,
            `${answer}\n${keyPoints.join('\n')}`,
            retrievedHits.length,
          );
          const citations = buildCitationsFromIndices(indices, retrievedHits);
          const rawTags = toStringList(obj.tags, 6)
            .map((t) => t.toLowerCase().replace(/^#/u, ''))
            .filter(Boolean);
          const tags = Array.from(new Set(['research-brief', 'ai-synthesis', ...rawTags])).slice(
            0,
            6,
          );

          return {
            ok: true,
            brief: {
              title,
              answer,
              keyPoints,
              citations,
              tags,
              usedFallback: false,
            },
          };
        }
      }
    } catch {
      // Fall through to prose check below if readable prose exists
    }
  }

  // Reject broken/truncated JSON fragments without readable prose
  const stripped = trimmed.replace(/```[\s\S]*?```/gu, '').trim();
  if (!stripped || stripped.startsWith('{') || stripped.length < 16) {
    return {
      ok: false,
      error:
        'AI Synthesizer returned malformed JSON without a readable answer. Please retry.',
    };
  }

  const lines = stripped
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
  const headingMatch = lines[0]?.match(/^#{1,3}\s+(.+)$/u);
  const title = headingMatch?.[1]?.trim()
    ? headingMatch[1].trim().slice(0, 140)
    : fallbackTitle;
  const answer = headingMatch ? lines.slice(1).join('\n\n').trim() || stripped : stripped;

  const indices = normalizeCitationIndices([], answer, retrievedHits.length);
  const citations = buildCitationsFromIndices(indices, retrievedHits);

  return {
    ok: true,
    brief: {
      title,
      answer,
      keyPoints: [],
      citations,
      tags: ['research-brief', 'ai-synthesis'],
      usedFallback: true,
    },
  };
}

export function buildSynthesizerMessages(options: {
  readonly prompt: string;
  readonly retrievedHits: readonly SearchHit[];
  readonly connectors: readonly ConnectorSource[];
  readonly locale: Locale;
}): readonly NimiLocalAppTextMessage[] {
  const connectorNameById = new Map(
    options.connectors.map((c) => [c.id, options.locale === 'zh' ? c.nameZh : c.nameEn]),
  );

  const contextBlocks = options.retrievedHits
    .map((hit, idx) => {
      const num = idx + 1;
      const sourceName = connectorNameById.get(hit.doc.sourceId) ?? hit.doc.sourceId;
      const bodyExcerpt = hit.doc.body.slice(0, 1400).trim();
      return [
        `[${num}] Title: ${hit.doc.title}`,
        `Source: ${sourceName} (${hit.doc.sourceId}) | Tags: ${hit.doc.tags.join(', ') || 'none'}`,
        bodyExcerpt,
      ].join('\n');
    })
    .join('\n\n---\n\n');

  const schemaExample = {
    title: 'Hybrid BM25 Retrieval & Local-First Synthesis Brief',
    answer:
      'Combining Okapi BM25 with TF-IDF cosine similarity improves recall across technical identifiers and natural language queries [1]. Keeping all indexes local with explicit [1]/[2] citation provenance protects privacy while making synthesis verifiable [2].',
    keyPoints: [
      'Weight title (2.4x) and tags (1.8x) above body text to preserve core concepts [1].',
      'Retain all documents in local storage with portable .coco-index.json snapshots [2].',
    ],
    citedIndices: [1, 2],
    tags: ['search', 'bm25', 'local-first'],
  };

  return [
    {
      role: 'system',
      text: [
        'You are Coco AI Federated Answer Synthesizer.',
        'Answer the user question strictly grounded in the numbered local documents provided below.',
        'Rules:',
        '- Cite supporting facts inline using bracketed numbers like [1], [2] matching the provided document numbers.',
        '- Reply in the same language as the user prompt (English or Simplified Chinese).',
        '- Never invent sources outside the provided numbered documents.',
        '- Output ONLY a single fenced ```json code block matching this exact schema:',
        JSON.stringify(schemaExample),
      ].join('\n'),
    },
    {
      role: 'user',
      text: [
        'Retrieved Local Workspace Documents:',
        contextBlocks || '(No matching local documents available.)',
        '',
        `Question:\n${options.prompt.trim()}`,
      ].join('\n'),
    },
  ];
}

/**
 * Converts a synthesized brief into a clean `IndexedDocument` under `local-notes`
 * ready to be saved straight into the user's local search index.
 */
export function buildNoteFromSynthesis(
  brief: SynthesizedBrief,
  prompt: string,
  nowIso: string = new Date().toISOString(),
): IndexedDocument {
  const sections: string[] = [brief.answer.trim()];

  if (brief.keyPoints.length > 0) {
    sections.push(
      `## Key Takeaways\n${brief.keyPoints.map((pt) => `- ${pt}`).join('\n')}`,
    );
  }

  if (brief.citations.length > 0) {
    sections.push(
      `## Cited Local Sources\n${brief.citations
        .map((c) => `- [${c.index}] ${c.title} (${c.sourceId})`)
        .join('\n')}`,
    );
  }

  sections.push(`_Synthesized from query: "${prompt.trim()}"_`);

  const body = sections.join('\n\n');
  return {
    id: `doc-brief-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    sourceId: 'local-notes',
    title: brief.title.trim().slice(0, 160),
    body,
    tags: [...brief.tags],
    path: `~/notes/brief-${nowIso.slice(0, 10)}.md`,
    language: detectLanguage(`${brief.title} ${body}`),
    author: 'Coco AI Synthesizer',
    pinned: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Runs on-demand grounded federated answer synthesis through Nimi Runtime's
 * `search_synthesizer` (`text.generate`) slot with `maxTokens: 2048`.
 */
export async function runFederatedSynthesizer(options: {
  readonly prompt: string;
  readonly documents: readonly IndexedDocument[];
  readonly connectors: readonly ConnectorSource[];
  readonly locale: Locale;
  readonly retrievedHits?: readonly SearchHit[];
  readonly signal?: AbortSignal;
  readonly onDelta?: (delta: string, accumulated: string) => void;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}): Promise<SynthesisOutcome> {
  const cleanPrompt = options.prompt.trim();
  if (!cleanPrompt) {
    return {
      status: 'failed',
      message: 'Enter a question or pick the sample prompt before synthesizing.',
      partialText: '',
    };
  }

  const retrievedHits =
    options.retrievedHits ??
    retrieveContextForSynthesis(cleanPrompt, options.documents, options.connectors, 5);

  if (retrievedHits.length === 0) {
    return {
      status: 'failed',
      message: 'No enabled local documents are indexed to ground an answer.',
      partialText: '',
    };
  }

  const requireFn = options.requireRuntimeFn ?? requireNimiRuntime;
  const runtime = await requireFn({
    feature: 'AI Federated Answer Synthesizer',
    slotId: SEARCH_SYNTHESIZER_SLOT_ID,
    ...(options.signal ? { signal: options.signal } : {}),
  });

  if (isNimiConnectionRequiredResult(runtime) || !runtime.ok) {
    return { status: 'connection-required', blocked: runtime };
  }

  const { scope } = runtime;
  if (scope.signal.aborted || options.signal?.aborted) {
    return { status: 'cancelled', partialText: '' };
  }

  let cancelled = false;
  let cancelStreamFn: (() => Promise<void>) | null = null;
  const triggerCancel = () => {
    if (cancelled) return;
    cancelled = true;
    void cancelStreamFn?.().catch(() => undefined);
  };

  const unregister = registerActiveNimiOperation(triggerCancel);
  options.signal?.addEventListener('abort', triggerCancel, { once: true });
  scope.signal.addEventListener('abort', triggerCancel, { once: true });

  let accumulated = '';
  try {
    const turnInput: NimiLocalAppTextTurnInput = {
      selection: { slotId: SEARCH_SYNTHESIZER_SLOT_ID },
      messages: [
        ...buildSynthesizerMessages({
          prompt: cleanPrompt,
          retrievedHits,
          connectors: options.connectors,
          locale: options.locale,
        }),
      ],
      maxTokens: SEARCH_SYNTHESIZER_MAX_TOKENS,
      temperature: 0.25,
    };

    const stream = await scope.client.ai.text.streamTurn(turnInput);
    cancelStreamFn = () => stream.cancel();

    if (cancelled || scope.signal.aborted || options.signal?.aborted) {
      await stream.cancel().catch(() => undefined);
      return { status: 'cancelled', partialText: accumulated };
    }

    for await (const event of stream as AsyncIterable<NimiLocalAppTextTurnEvent>) {
      if (cancelled || scope.signal.aborted || options.signal?.aborted) {
        await stream.cancel().catch(() => undefined);
        return { status: 'cancelled', partialText: accumulated };
      }

      if (event.type === 'delta' && event.text) {
        accumulated += event.text;
        options.onDelta?.(event.text, accumulated);
      } else if (event.type === 'failed') {
        const hint = event.actionHint ? ` (${event.actionHint})` : '';
        return {
          status: 'failed',
          message: `${event.reasonCode || 'AI synthesis failed'}${hint}`,
          partialText: accumulated,
        };
      } else if (event.type === 'completed') {
        break;
      }
    }

    if (cancelled) {
      return { status: 'cancelled', partialText: accumulated };
    }

    const parsed = parseSynthesizerResponse(
      accumulated,
      retrievedHits,
      cleanPrompt.slice(0, 72),
    );
    if (!parsed.ok) {
      return {
        status: 'failed',
        message: parsed.error,
        partialText: accumulated,
      };
    }

    return {
      status: 'completed',
      brief: parsed.brief,
      rawText: accumulated,
    };
  } catch (error) {
    if (cancelled || scope.signal.aborted || options.signal?.aborted) {
      return { status: 'cancelled', partialText: accumulated };
    }
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : String(error),
      partialText: accumulated,
    };
  } finally {
    unregister();
    options.signal?.removeEventListener('abort', triggerCancel);
    scope.signal.removeEventListener('abort', triggerCancel);
  }
}
