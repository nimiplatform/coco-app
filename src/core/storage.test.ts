import { beforeEach, describe, expect, it } from 'vitest';
import {
  createDefaultWorkspaceState,
  exportCocoIndexJson,
  importCocoIndexJson,
  loadWorkspaceState,
  parseUploadedFileToDocument,
  saveWorkspaceState,
  WORKSPACE_STORAGE_KEY,
} from './storage';

describe('.coco-index.json portability and local storage', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('round-trips workspace state via localStorage and falls back cleanly on corrupt JSON', () => {
    const state = createDefaultWorkspaceState();
    const updated = { ...state, locale: 'zh' as const };
    saveWorkspaceState(updated);

    const loaded = loadWorkspaceState();
    expect(loaded.locale).toBe('zh');
    expect(loaded.documents.length).toBe(state.documents.length);

    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, '{corrupt json');
    const recovered = loadWorkspaceState();
    expect(recovered.documents.length).toBeGreaterThan(0);
  });

  it('exports authentic coco-index-v1 JSON and merges/replaces cleanly on import', () => {
    const base = createDefaultWorkspaceState();
    const exported = exportCocoIndexJson(base);
    const parsed = JSON.parse(exported) as { format: string; appId: string; documents: unknown[] };
    expect(parsed.format).toBe('coco-index-v1');
    expect(parsed.appId).toBe('io.github.nimiplatform.coco-app');
    expect(parsed.documents.length).toBe(base.documents.length);

    const customSnapshot = JSON.stringify({
      format: 'coco-index-v1',
      exportedAt: '2026-05-05T10:00:00Z',
      appId: 'io.github.nimiplatform.coco-app',
      connectors: base.connectors.map((c) =>
        c.id === 'bookmarks' ? { ...c, enabled: false } : c,
      ),
      documents: [
        {
          id: 'doc-imported-1',
          sourceId: 'local-notes',
          title: 'Imported Architecture Note',
          body: 'Federated indexing across browser sessions.',
          tags: ['imported'],
          language: 'en',
          createdAt: '2026-05-05T10:00:00Z',
          updatedAt: '2026-05-05T10:00:00Z',
        },
        {
          ...base.documents[0]!,
          title: 'Updated Hybrid BM25 Title',
        },
      ],
    });

    const merged = importCocoIndexJson(customSnapshot, base, 'merge');
    expect(merged.ok).toBe(true);
    if (merged.ok) {
      expect(merged.addedCount).toBe(1);
      expect(merged.updatedCount).toBe(1);
      expect(merged.state.documents.length).toBe(base.documents.length + 1);
      expect(
        merged.state.connectors.find((c) => c.id === 'bookmarks')?.enabled,
      ).toBe(false);
    }

    const replaced = importCocoIndexJson(customSnapshot, base, 'replace');
    expect(replaced.ok).toBe(true);
    if (replaced.ok) {
      expect(replaced.state.documents.length).toBe(2);
    }
  });

  it('fails closed on invalid or unsupported .coco-index.json inputs', () => {
    const base = createDefaultWorkspaceState();
    expect(importCocoIndexJson('', base).ok).toBe(false);
    expect(importCocoIndexJson('{bad', base).ok).toBe(false);
    expect(importCocoIndexJson('{"format":"unknown","documents":[]}', base).ok).toBe(
      false,
    );
    expect(
      importCocoIndexJson('{"format":"coco-index-v1","documents":[{"id":""}]}', base)
        .ok,
    ).toBe(false);
  });

  it('parses uploaded .md, .json, and .csv files into indexed documents', () => {
    const mdDoc = parseUploadedFileToDocument(
      'rag-guide.md',
      '# RAG Evaluation Checklist\n\nVerify #citations and #bm25 recall.',
    );
    expect(mdDoc).not.toBeNull();
    expect(mdDoc?.title).toBe('RAG Evaluation Checklist');
    expect(mdDoc?.sourceId).toBe('local-notes');
    expect(mdDoc?.tags).toContain('citations');
    expect(mdDoc?.tags).toContain('bm25');

    const csvDoc = parseUploadedFileToDocument(
      'connectors.csv',
      'name,status\nLocal Notes,active\nTeam Wiki,active',
      'team-wiki',
    );
    expect(csvDoc).not.toBeNull();
    expect(csvDoc?.sourceId).toBe('team-wiki');
    expect(csvDoc?.body).toContain('CSV Columns: name,status');
    expect(csvDoc?.body).toContain('Rows: 2');

    const jsonDoc = parseUploadedFileToDocument(
      'config.json',
      '{"engine":"bm25","b":0.75}',
    );
    expect(jsonDoc).not.toBeNull();
    expect(jsonDoc?.sourceId).toBe('pdf-docs');
    expect(jsonDoc?.tags).toContain('structured-data');

    expect(parseUploadedFileToDocument('empty.txt', '   \n ')).toBeNull();
  });
});
