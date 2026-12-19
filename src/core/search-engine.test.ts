import { describe, expect, it } from 'vitest';
import {
  buildSearchIndex,
  collectPopularTags,
  computeIndexStats,
  searchHybrid,
} from './search-engine';
import { DEFAULT_CONNECTORS, SEED_DOCUMENTS } from './seed-data';
import {
  detectLanguage,
  extractHighlightSpans,
  extractHighlightTerms,
  tokenize,
  tokenizeQuery,
} from './tokenizer';
import type { ConnectorSource, IndexedDocument } from './types';

describe('bilingual CJK + Latin tokenizer', () => {
  it('splits camelCase, kebab-case, and filters English stop words while keeping technical tokens', () => {
    const tokens = tokenize('The bm25Score and tf-idf engine in TypeScript');
    expect(tokens).toContain('bm25');
    expect(tokens).toContain('score');
    expect(tokens).toContain('bm25score');
    expect(tokens).toContain('tf');
    expect(tokens).toContain('idf');
    expect(tokens).toContain('tfidf');
    expect(tokens).toContain('typescript');
    expect(tokens).not.toContain('the');
    expect(tokens).not.toContain('and');
  });

  it('produces overlapping CJK bigrams and unigrams for Chinese phrases', () => {
    const tokens = tokenize('双语混合检索');
    expect(tokens).toContain('双语');
    expect(tokens).toContain('混合');
    expect(tokens).toContain('检索');
    expect(tokens).toContain('检');
    expect(tokens).toContain('索');
  });

  it('handles mixed English + Chinese queries cleanly', () => {
    const queryTerms = tokenizeQuery('BM25 混合检索');
    expect(queryTerms).toContain('bm25');
    expect(queryTerms).toContain('混合');
    expect(queryTerms).toContain('检索');
  });

  it('detects en, zh, and mixed document languages accurately', () => {
    expect(detectLanguage('Hybrid BM25 search architecture')).toBe('en');
    expect(detectLanguage('本地优先知识库检索架构设计')).toBe('zh');
    expect(detectLanguage('SQLite FTS5 双语混合索引查询模板')).toBe('mixed');
  });

  it('extracts and merges overlapping highlight spans case-insensitively', () => {
    const terms = extractHighlightTerms('BM25 search');
    const text = 'Okapi BM25 improves Search recall.';
    const spans = extractHighlightSpans(text, terms);
    expect(spans).toEqual([
      { start: 6, end: 10 },
      { start: 20, end: 26 },
    ]);
  });
});

describe('BM25 + TF-IDF hybrid search engine', () => {
  it('ranks documents with title & tag matches ahead of casual body mentions', () => {
    const docs: IndexedDocument[] = [
      {
        id: 'body-only',
        sourceId: 'local-notes',
        title: 'Weekly Team Sync Notes',
        body: 'We briefly mentioned bm25 once at the end of the meeting alongside deployment plans and roadmap tasks.',
        tags: ['meeting'],
        language: 'en',
        createdAt: '2026-05-01T00:00:00Z',
        updatedAt: '2026-05-01T00:00:00Z',
      },
      {
        id: 'title-tag-hit',
        sourceId: 'code-snippets',
        title: 'Okapi BM25 Ranking Formula',
        body: 'BM25 scoring with k1 and b parameters ranks lexical relevance accurately.',
        tags: ['bm25', 'search'],
        language: 'en',
        createdAt: '2026-05-01T00:00:00Z',
        updatedAt: '2026-05-01T00:00:00Z',
      },
    ];

    const index = buildSearchIndex(docs);
    const hits = searchHybrid(index, { query: 'BM25' }, DEFAULT_CONNECTORS);
    expect(hits).toHaveLength(2);
    expect(hits[0]?.doc.id).toBe('title-tag-hit');
    expect(hits[0]!.score).toBeGreaterThan(hits[1]!.score);
    expect(hits[0]!.bm25Score).toBeGreaterThan(0);
    expect(hits[0]!.tfidfScore).toBeGreaterThan(0);
  });

  it('ranks Chinese queries accurately across the bilingual seed corpus', () => {
    const index = buildSearchIndex(SEED_DOCUMENTS);
    const hits = searchHybrid(index, { query: '混合检索 中文分词' }, DEFAULT_CONNECTORS);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]?.doc.id).toBe('doc-note-bilingual-index-zh');
    expect(hits[0]!.snippetHighlights.length).toBeGreaterThan(0);
  });

  it('excludes documents from disabled source connectors and respects source/tag facets', () => {
    const index = buildSearchIndex(SEED_DOCUMENTS);
    const pausedNotes: ConnectorSource[] = DEFAULT_CONNECTORS.map((c) =>
      c.id === 'local-notes' ? { ...c, enabled: false } : c,
    );

    const withoutNotes = searchHybrid(index, { query: 'BM25' }, pausedNotes);
    expect(withoutNotes.length).toBeGreaterThan(0);
    expect(withoutNotes.every((h) => h.doc.sourceId !== 'local-notes')).toBe(true);

    const onlyWiki = searchHybrid(
      index,
      { query: '', sourceIds: ['team-wiki'] },
      DEFAULT_CONNECTORS,
    );
    expect(onlyWiki.length).toBeGreaterThan(0);
    expect(onlyWiki.every((h) => h.doc.sourceId === 'team-wiki')).toBe(true);

    const runbookTagged = searchHybrid(
      index,
      { query: '', tags: ['runbook'] },
      DEFAULT_CONNECTORS,
    );
    expect(runbookTagged.length).toBeGreaterThan(0);
    expect(runbookTagged.every((h) => h.doc.tags.includes('runbook'))).toBe(true);
  });

  it('computes accurate index statistics and per-source token distribution', () => {
    const stats = computeIndexStats(SEED_DOCUMENTS, DEFAULT_CONNECTORS);
    expect(stats.totalDocs).toBe(SEED_DOCUMENTS.length);
    expect(stats.enabledDocs).toBe(SEED_DOCUMENTS.length);
    expect(stats.uniqueTerms).toBeGreaterThan(100);
    expect(stats.totalTokens).toBeGreaterThan(stats.uniqueTerms);
    expect(stats.bySource).toHaveLength(5);
    const sumDocs = stats.bySource.reduce((acc, s) => acc + s.docCount, 0);
    expect(sumDocs).toBe(SEED_DOCUMENTS.length);

    const tags = collectPopularTags(SEED_DOCUMENTS, DEFAULT_CONNECTORS);
    expect(tags.length).toBeGreaterThan(0);
  });
});
