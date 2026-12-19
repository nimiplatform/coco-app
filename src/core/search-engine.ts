import {
  extractHighlightSpans,
  extractHighlightTerms,
  tokenize,
  tokenizeQuery,
} from './tokenizer';
import {
  ALL_SOURCE_IDS,
  type ConnectorSource,
  type HighlightSpan,
  type IndexedDocument,
  type IndexStats,
  type SearchHit,
  type SearchQueryOptions,
  type SourceDistributionStat,
  type SourceId,
} from './types';

const BM25_K1 = 1.5;
const BM25_B = 0.75;
const TITLE_WEIGHT = 2.4;
const TAG_WEIGHT = 1.8;
const BODY_WEIGHT = 1.0;
const HYBRID_BM25_WEIGHT = 0.62;
const HYBRID_TFIDF_WEIGHT = 0.38;

interface IndexedDocRecord {
  readonly doc: IndexedDocument;
  readonly termFreqs: ReadonlyMap<string, number>;
  readonly weightedDocLength: number;
  readonly rawTokenCount: number;
  readonly tfidfVector: ReadonlyMap<string, number>;
  readonly tfidfNorm: number;
  readonly lowerTitle: string;
  readonly lowerBody: string;
  readonly lowerTags: readonly string[];
}

export interface HybridSearchIndex {
  readonly records: readonly IndexedDocRecord[];
  readonly idf: ReadonlyMap<string, number>;
  readonly avgDocLength: number;
  readonly totalTokens: number;
  readonly uniqueTerms: number;
}

function addWeightedTerms(
  map: Map<string, number>,
  tokens: readonly string[],
  weight: number,
): number {
  let added = 0;
  for (const token of tokens) {
    map.set(token, (map.get(token) ?? 0) + weight);
    added += weight;
  }
  return added;
}

/**
 * Builds an in-memory BM25 + TF-IDF cosine-similarity search index over all documents.
 * Uses smoothed Okapi BM25 IDF and L2-normalized log-TF-IDF document vectors.
 */
export function buildSearchIndex(
  documents: readonly IndexedDocument[],
): HybridSearchIndex {
  const docCount = documents.length;
  const docFreq = new Map<string, number>();

  const preliminary = documents.map((doc) => {
    const titleTokens = tokenize(doc.title);
    const tagTokens = tokenize(doc.tags.join(' '));
    const bodyTokens = tokenize(doc.body);

    const termFreqs = new Map<string, number>();
    let weightedDocLength = 0;
    weightedDocLength += addWeightedTerms(termFreqs, titleTokens, TITLE_WEIGHT);
    weightedDocLength += addWeightedTerms(termFreqs, tagTokens, TAG_WEIGHT);
    weightedDocLength += addWeightedTerms(termFreqs, bodyTokens, BODY_WEIGHT);

    for (const term of termFreqs.keys()) {
      docFreq.set(term, (docFreq.get(term) ?? 0) + 1);
    }

    return {
      doc,
      termFreqs,
      weightedDocLength,
      rawTokenCount: titleTokens.length + tagTokens.length + bodyTokens.length,
    };
  });

  // Smoothed BM25 IDF: ln(1 + (N - df + 0.5) / (df + 0.5))
  const idf = new Map<string, number>();
  for (const [term, df] of docFreq.entries()) {
    const value = Math.log(1 + (docCount - df + 0.5) / (df + 0.5));
    idf.set(term, value);
  }

  let totalWeightedLength = 0;
  let totalRawTokens = 0;

  const records: IndexedDocRecord[] = preliminary.map((item) => {
    totalWeightedLength += item.weightedDocLength;
    totalRawTokens += item.rawTokenCount;

    const tfidfVector = new Map<string, number>();
    let sumSquares = 0;
    for (const [term, tf] of item.termFreqs.entries()) {
      const termIdf = idf.get(term) ?? 0;
      const weight = (1 + Math.log(tf)) * termIdf;
      if (weight > 0) {
        tfidfVector.set(term, weight);
        sumSquares += weight * weight;
      }
    }

    return {
      doc: item.doc,
      termFreqs: item.termFreqs,
      weightedDocLength: item.weightedDocLength,
      rawTokenCount: item.rawTokenCount,
      tfidfVector,
      tfidfNorm: Math.sqrt(sumSquares),
      lowerTitle: item.doc.title.toLowerCase(),
      lowerBody: item.doc.body.toLowerCase(),
      lowerTags: item.doc.tags.map((t) => t.toLowerCase()),
    };
  });

  return {
    records,
    idf,
    avgDocLength: docCount > 0 ? totalWeightedLength / docCount : 1,
    totalTokens: totalRawTokens,
    uniqueTerms: docFreq.size,
  };
}

/**
 * Generates a contextual snippet centered around the first/best matching query window.
 */
export function buildHighlightedSnippet(
  body: string,
  highlightTerms: readonly string[],
  maxLength = 190,
): { readonly snippet: string; readonly highlights: readonly HighlightSpan[] } {
  const compact = body.replace(/\s+/gu, ' ').trim();
  if (!compact) {
    return { snippet: '', highlights: [] };
  }

  if (highlightTerms.length === 0) {
    const truncated =
      compact.length > maxLength ? `${compact.slice(0, maxLength - 1)}…` : compact;
    return { snippet: truncated, highlights: [] };
  }

  const lowerCompact = compact.toLowerCase();
  let bestPos = -1;
  for (const term of highlightTerms) {
    const pos = lowerCompact.indexOf(term.toLowerCase());
    if (pos >= 0 && (bestPos === -1 || pos < bestPos)) {
      bestPos = pos;
    }
  }

  let start = 0;
  let end = Math.min(compact.length, maxLength);
  if (bestPos >= 0 && compact.length > maxLength) {
    const lead = Math.floor(maxLength * 0.34);
    start = Math.max(0, bestPos - lead);
    end = Math.min(compact.length, start + maxLength);
    if (end - start < maxLength) {
      start = Math.max(0, end - maxLength);
    }
  }

  let slice = compact.slice(start, end).trim();
  const prefix = start > 0 ? '…' : '';
  const suffix = end < compact.length ? '…' : '';
  slice = `${prefix}${slice}${suffix}`;

  return {
    snippet: slice,
    highlights: extractHighlightSpans(slice, highlightTerms),
  };
}

/**
 * Executes a hybrid BM25 + TF-IDF cosine-similarity search with optional connector & tag facets.
 */
export function searchHybrid(
  index: HybridSearchIndex,
  options: SearchQueryOptions,
  connectors?: readonly ConnectorSource[],
): SearchHit[] {
  const enabledSet = new Set<SourceId>();
  if (connectors && options.onlyEnabled !== false) {
    for (const c of connectors) {
      if (c.enabled) enabledSet.add(c.id);
    }
  } else {
    for (const id of ALL_SOURCE_IDS) {
      enabledSet.add(id);
    }
  }

  const sourceFilterSet =
    options.sourceIds && options.sourceIds.length > 0
      ? new Set<SourceId>(options.sourceIds)
      : null;

  const tagFilterSet =
    options.tags && options.tags.length > 0
      ? new Set<string>(options.tags.map((t) => t.toLowerCase().trim()).filter(Boolean))
      : null;

  const limit =
    typeof options.limit === 'number' && Number.isFinite(options.limit)
      ? Math.max(1, Math.floor(options.limit))
      : 50;

  const candidates = index.records.filter((record) => {
    if (!enabledSet.has(record.doc.sourceId)) return false;
    if (sourceFilterSet && !sourceFilterSet.has(record.doc.sourceId)) return false;
    if (tagFilterSet) {
      for (const requiredTag of tagFilterSet) {
        if (!record.lowerTags.includes(requiredTag)) return false;
      }
    }
    return true;
  });

  const cleanQuery = options.query.trim();
  if (!cleanQuery) {
    const sortedBrowse = [...candidates].sort((a, b) => {
      const pinDiff = Number(Boolean(b.doc.pinned)) - Number(Boolean(a.doc.pinned));
      if (pinDiff !== 0) return pinDiff;
      return b.doc.updatedAt.localeCompare(a.doc.updatedAt);
    });

    return sortedBrowse.slice(0, limit).map((record) => {
      const { snippet } = buildHighlightedSnippet(record.doc.body, []);
      return {
        doc: record.doc,
        score: 0,
        bm25Score: 0,
        tfidfScore: 0,
        matchedTerms: [],
        snippet,
        snippetHighlights: [],
        titleHighlights: [],
      };
    });
  }

  const queryTerms = tokenizeQuery(cleanQuery);
  const highlightTerms = extractHighlightTerms(cleanQuery);
  const lowerQuery = cleanQuery.toLowerCase();

  // Build query TF-IDF vector
  const queryVec = new Map<string, number>();
  let querySqSum = 0;
  for (const term of queryTerms) {
    const termIdf = index.idf.get(term) ?? 0.65;
    queryVec.set(term, termIdf);
    querySqSum += termIdf * termIdf;
  }
  const queryNorm = Math.sqrt(querySqSum);

  interface RawScored {
    readonly record: IndexedDocRecord;
    readonly bm25: number;
    readonly cosine: number;
    readonly phraseBonus: number;
    readonly matchedTerms: string[];
  }

  const scored: RawScored[] = [];
  let maxBm25 = 0;

  for (const record of candidates) {
    let bm25 = 0;
    let dotProduct = 0;
    const matchedTerms: string[] = [];

    for (const term of queryTerms) {
      const tf = record.termFreqs.get(term) ?? 0;
      if (tf > 0) {
        matchedTerms.push(term);
        const termIdf = index.idf.get(term) ?? 0.65;
        const denom =
          tf + BM25_K1 * (1 - BM25_B + BM25_B * (record.weightedDocLength / Math.max(1, index.avgDocLength)));
        bm25 += termIdf * ((tf * (BM25_K1 + 1)) / denom);

        const docWeight = record.tfidfVector.get(term) ?? 0;
        const qWeight = queryVec.get(term) ?? 0;
        dotProduct += docWeight * qWeight;
      }
    }

    // Exact substring / phrase match support (important for code identifiers, URLs, short CJK)
    let phraseBonus = 0;
    if (record.lowerTitle.includes(lowerQuery)) {
      phraseBonus += 0.22;
      if (matchedTerms.length === 0) matchedTerms.push(lowerQuery);
    } else if (record.lowerTags.some((tag) => tag.includes(lowerQuery))) {
      phraseBonus += 0.16;
      if (matchedTerms.length === 0) matchedTerms.push(lowerQuery);
    } else if (record.lowerBody.includes(lowerQuery)) {
      phraseBonus += 0.08;
      if (matchedTerms.length === 0) matchedTerms.push(lowerQuery);
    }

    if (bm25 <= 0 && phraseBonus <= 0) {
      continue;
    }

    if (bm25 > maxBm25) {
      maxBm25 = bm25;
    }

    const cosine =
      queryNorm > 0 && record.tfidfNorm > 0
        ? dotProduct / (queryNorm * record.tfidfNorm)
        : 0;

    scored.push({
      record,
      bm25,
      cosine,
      phraseBonus,
      matchedTerms,
    });
  }

  const hits: SearchHit[] = scored.map((item) => {
    const normBm25 = maxBm25 > 0 ? item.bm25 / maxBm25 : 0;
    const rawHybrid =
      HYBRID_BM25_WEIGHT * normBm25 +
      HYBRID_TFIDF_WEIGHT * item.cosine +
      item.phraseBonus;
    const score = Math.min(1, Number(rawHybrid.toFixed(4)));
    const { snippet, highlights } = buildHighlightedSnippet(
      item.record.doc.body,
      highlightTerms,
    );
    const titleHighlights = extractHighlightSpans(item.record.doc.title, highlightTerms);

    return {
      doc: item.record.doc,
      score,
      bm25Score: Number(item.bm25.toFixed(3)),
      tfidfScore: Number(item.cosine.toFixed(3)),
      matchedTerms: item.matchedTerms,
      snippet,
      snippetHighlights: highlights,
      titleHighlights,
    };
  });

  hits.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.bm25Score !== a.bm25Score) return b.bm25Score - a.bm25Score;
    return b.doc.updatedAt.localeCompare(a.doc.updatedAt);
  });

  return hits.slice(0, limit);
}

/**
 * Computes aggregate index & per-source token distribution metrics.
 */
export function computeIndexStats(
  documents: readonly IndexedDocument[],
  connectors: readonly ConnectorSource[],
): IndexStats {
  const index = buildSearchIndex(documents);
  const enabledBySource = new Map<SourceId, boolean>(
    connectors.map((c) => [c.id, c.enabled]),
  );

  const countBySource = new Map<SourceId, number>();
  const tokensBySource = new Map<SourceId, number>();
  for (const id of ALL_SOURCE_IDS) {
    countBySource.set(id, 0);
    tokensBySource.set(id, 0);
  }

  let enabledDocs = 0;
  for (const record of index.records) {
    const sid = record.doc.sourceId;
    countBySource.set(sid, (countBySource.get(sid) ?? 0) + 1);
    tokensBySource.set(sid, (tokensBySource.get(sid) ?? 0) + record.rawTokenCount);
    if (enabledBySource.get(sid) ?? true) {
      enabledDocs += 1;
    }
  }

  const totalDocs = documents.length;
  const bySource: SourceDistributionStat[] = ALL_SOURCE_IDS.map((sourceId) => {
    const docCount = countBySource.get(sourceId) ?? 0;
    return {
      sourceId,
      docCount,
      tokenCount: tokensBySource.get(sourceId) ?? 0,
      share: totalDocs > 0 ? docCount / totalDocs : 0,
      enabled: enabledBySource.get(sourceId) ?? true,
    };
  });

  return {
    totalDocs,
    enabledDocs,
    totalTokens: index.totalTokens,
    uniqueTerms: index.uniqueTerms,
    avgDocLength:
      totalDocs > 0 ? Math.round(index.totalTokens / totalDocs) : 0,
    bySource,
  };
}

/**
 * Collects top tags across enabled documents sorted by frequency.
 */
export function collectPopularTags(
  documents: readonly IndexedDocument[],
  connectors: readonly ConnectorSource[],
  limit = 12,
): readonly { readonly tag: string; readonly count: number }[] {
  const enabled = new Set(connectors.filter((c) => c.enabled).map((c) => c.id));
  const freq = new Map<string, number>();

  for (const doc of documents) {
    if (!enabled.has(doc.sourceId)) continue;
    for (const rawTag of doc.tags) {
      const tag = rawTag.trim().toLowerCase();
      if (!tag) continue;
      freq.set(tag, (freq.get(tag) ?? 0) + 1);
    }
  }

  return Array.from(freq.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => (b.count !== a.count ? b.count - a.count : a.tag.localeCompare(b.tag)))
    .slice(0, limit);
}
