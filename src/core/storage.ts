import { DEFAULT_CONNECTORS, SEED_DOCUMENTS } from './seed-data';
import { detectLanguage } from './tokenizer';
import {
  isSourceId,
  type CocoIndexExportPayload,
  type CocoWorkspaceState,
  type ConnectorSource,
  type IndexedDocument,
  type Locale,
  type SourceId,
  type ThemePreference,
} from './types';

export const WORKSPACE_STORAGE_KEY = 'coco.local.workspace.v1';

function cloneDefaultConnectors(): ConnectorSource[] {
  return DEFAULT_CONNECTORS.map((c) => ({ ...c }));
}

function cloneSeedDocuments(): IndexedDocument[] {
  return SEED_DOCUMENTS.map((doc) => ({
    ...doc,
    tags: [...doc.tags],
  }));
}

export function createDefaultWorkspaceState(): CocoWorkspaceState {
  return {
    version: 1,
    locale: 'en',
    theme: 'system',
    connectors: cloneDefaultConnectors(),
    documents: cloneSeedDocuments(),
    recentQueries: ['BM25 hybrid search', '混合检索', 'keyboard spotlight', 'runbook'],
  };
}

function sanitizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const cleaned = item.trim().replace(/^#/u, '').slice(0, 32);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      tags.push(cleaned);
    }
  }
  return tags.slice(0, 12);
}

function sanitizeDocument(raw: unknown): IndexedDocument | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : '';
  const title = typeof rec.title === 'string' && rec.title.trim() ? rec.title.trim() : '';
  const body = typeof rec.body === 'string' ? rec.body.trim() : '';
  if (!id || !title || !body) return null;

  const sourceId: SourceId = isSourceId(rec.sourceId) ? rec.sourceId : 'local-notes';
  const nowIso = new Date().toISOString();
  const createdAt =
    typeof rec.createdAt === 'string' && rec.createdAt.trim() ? rec.createdAt : nowIso;
  const updatedAt =
    typeof rec.updatedAt === 'string' && rec.updatedAt.trim() ? rec.updatedAt : createdAt;

  const language =
    rec.language === 'en' || rec.language === 'zh' || rec.language === 'mixed'
      ? rec.language
      : detectLanguage(`${title} ${body}`);

  return {
    id,
    sourceId,
    title: title.slice(0, 180),
    body: body.slice(0, 40_000),
    tags: sanitizeTags(rec.tags),
    ...(typeof rec.url === 'string' && rec.url.trim() ? { url: rec.url.trim() } : {}),
    ...(typeof rec.path === 'string' && rec.path.trim() ? { path: rec.path.trim() } : {}),
    ...(typeof rec.author === 'string' && rec.author.trim() ? { author: rec.author.trim() } : {}),
    ...(rec.pinned === true ? { pinned: true } : {}),
    language,
    createdAt,
    updatedAt,
  };
}

function mergeConnectors(raw: unknown): ConnectorSource[] {
  const defaults = cloneDefaultConnectors();
  if (!Array.isArray(raw)) return defaults;

  const enabledById = new Map<SourceId, boolean>();
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    if (isSourceId(rec.id) && typeof rec.enabled === 'boolean') {
      enabledById.set(rec.id, rec.enabled);
    }
  }

  return defaults.map((connector) => ({
    ...connector,
    enabled: enabledById.has(connector.id) ? Boolean(enabledById.get(connector.id)) : connector.enabled,
  }));
}

export function loadWorkspaceState(): CocoWorkspaceState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createDefaultWorkspaceState();
  }

  try {
    const raw = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return createDefaultWorkspaceState();
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return createDefaultWorkspaceState();
    }

    const locale: Locale = parsed.locale === 'zh' ? 'zh' : 'en';
    const theme: ThemePreference =
      parsed.theme === 'light' || parsed.theme === 'dark' || parsed.theme === 'system'
        ? parsed.theme
        : 'system';
    const connectors = mergeConnectors(parsed.connectors);
    const documents = Array.isArray(parsed.documents)
      ? parsed.documents
          .map((item) => sanitizeDocument(item))
          .filter((doc): doc is IndexedDocument => doc !== null)
      : cloneSeedDocuments();

    const recentQueries = Array.isArray(parsed.recentQueries)
      ? parsed.recentQueries
          .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
          .map((q) => q.trim())
          .slice(0, 8)
      : [];

    return {
      version: 1,
      locale,
      theme,
      connectors,
      documents,
      recentQueries,
    };
  } catch {
    return createDefaultWorkspaceState();
  }
}

export function saveWorkspaceState(state: CocoWorkspaceState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully in constrained browser contexts.
  }
}

export function exportCocoIndexJson(state: CocoWorkspaceState): string {
  const payload: CocoIndexExportPayload = {
    format: 'coco-index-v1',
    exportedAt: new Date().toISOString(),
    appId: 'io.github.nimiplatform.coco-app',
    connectors: state.connectors,
    documents: state.documents,
  };
  return JSON.stringify(payload, null, 2);
}

export type ImportIndexResult =
  | {
      readonly ok: true;
      readonly state: CocoWorkspaceState;
      readonly addedCount: number;
      readonly updatedCount: number;
      readonly totalImported: number;
    }
  | {
      readonly ok: false;
      readonly error: string;
    };

/**
 * Validates and imports a `.coco-index.json` snapshot in either `'merge'` or `'replace'` mode.
 * Fails closed on malformed JSON or unsupported payloads.
 */
export function importCocoIndexJson(
  rawJson: string,
  currentState: CocoWorkspaceState,
  mode: 'merge' | 'replace' = 'merge',
): ImportIndexResult {
  const trimmed = rawJson.trim();
  if (!trimmed) {
    return { ok: false, error: 'The imported .coco-index.json file is empty.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax in .coco-index.json file.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Expected a JSON object matching coco-index-v1.' };
  }

  const record = parsed as Record<string, unknown>;
  if (record.format !== 'coco-index-v1') {
    return {
      ok: false,
      error: 'Unsupported index format. Expected "format": "coco-index-v1".',
    };
  }

  if (!Array.isArray(record.documents)) {
    return {
      ok: false,
      error: 'Invalid .coco-index.json payload: missing "documents" array.',
    };
  }

  const incomingDocs: IndexedDocument[] = [];
  for (const item of record.documents) {
    const clean = sanitizeDocument(item);
    if (clean) incomingDocs.push(clean);
  }

  if (incomingDocs.length === 0 && record.documents.length > 0) {
    return {
      ok: false,
      error: 'No valid documents found inside .coco-index.json (each needs id, title, and body).',
    };
  }

  const nextConnectors = Array.isArray(record.connectors)
    ? mergeConnectors(record.connectors)
    : [...currentState.connectors];

  if (mode === 'replace') {
    return {
      ok: true,
      state: {
        ...currentState,
        connectors: nextConnectors,
        documents: incomingDocs,
      },
      addedCount: incomingDocs.length,
      updatedCount: 0,
      totalImported: incomingDocs.length,
    };
  }

  // Merge mode: update matching IDs, append new documents
  const byId = new Map<string, IndexedDocument>();
  for (const doc of currentState.documents) {
    byId.set(doc.id, doc);
  }

  let addedCount = 0;
  let updatedCount = 0;
  for (const doc of incomingDocs) {
    if (byId.has(doc.id)) {
      updatedCount += 1;
    } else {
      addedCount += 1;
    }
    byId.set(doc.id, doc);
  }

  return {
    ok: true,
    state: {
      ...currentState,
      connectors: nextConnectors,
      documents: Array.from(byId.values()),
    },
    addedCount,
    updatedCount,
    totalImported: incomingDocs.length,
  };
}

export function inferSourceForFileName(fileName: string): SourceId {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.json') || lower.endsWith('.csv')) return 'pdf-docs';
  if (lower.endsWith('.ts') || lower.endsWith('.tsx') || lower.endsWith('.js') || lower.endsWith('.py') || lower.endsWith('.rs')) {
    return 'code-snippets';
  }
  if (lower.includes('wiki') || lower.includes('runbook')) return 'team-wiki';
  return 'local-notes';
}

/**
 * Parses a locally dropped or uploaded `.md`, `.txt`, `.json`, or `.csv` file
 * into an `IndexedDocument` ready for BM25 + TF-IDF indexing.
 */
export function parseUploadedFileToDocument(
  fileName: string,
  rawContent: string,
  targetSourceId?: SourceId,
  nowIso: string = new Date().toISOString(),
): IndexedDocument | null {
  const trimmed = rawContent.trim();
  if (!trimmed) return null;

  const baseName = fileName.replace(/\.[^.]+$/u, '').trim() || 'Untitled Document';
  const ext = fileName.includes('.') ? fileName.split('.').pop()?.toLowerCase() ?? 'txt' : 'txt';
  const sourceId = targetSourceId ?? inferSourceForFileName(fileName);

  let title = baseName;
  let body = trimmed;
  const tags = new Set<string>(['imported', ext]);

  if (ext === 'md' || ext === 'markdown') {
    const h1 = trimmed.match(/^#\s+(.+)$/mu);
    if (h1?.[1]?.trim()) {
      title = h1[1].trim().slice(0, 140);
    }
    const hashtagMatches = trimmed.match(/(?:^|\s)#([a-zA-Z0-9_\u4e00-\u9fff-]{2,24})/gu);
    if (hashtagMatches) {
      for (const m of hashtagMatches.slice(0, 5)) {
        tags.add(m.trim().replace(/^#/u, '').toLowerCase());
      }
    }
  } else if (ext === 'json') {
    try {
      const parsed = JSON.parse(trimmed);
      body = JSON.stringify(parsed, null, 2);
      tags.add('structured-data');
    } catch {
      // Keep raw text if JSON is non-standard
    }
  } else if (ext === 'csv') {
    const lines = trimmed.split(/\r?\n/u).filter((l) => l.trim().length > 0);
    if (lines.length > 0) {
      const header = lines[0] ?? '';
      const rowCount = Math.max(0, lines.length - 1);
      body = `CSV Columns: ${header}\nRows: ${rowCount}\n\n${lines.slice(0, 120).join('\n')}`;
      tags.add('table');
    }
  }

  return {
    id: `doc-file-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    sourceId,
    title: title.slice(0, 180),
    body: body.slice(0, 40_000),
    tags: Array.from(tags).slice(0, 8),
    path: `uploaded/${fileName}`,
    language: detectLanguage(`${title} ${body}`),
    author: 'Local File Upload',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}
