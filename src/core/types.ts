export type SourceId =
  | 'local-notes'
  | 'bookmarks'
  | 'code-snippets'
  | 'pdf-docs'
  | 'team-wiki';

export type Locale = 'en' | 'zh';
export type ThemePreference = 'system' | 'light' | 'dark';
export type DocumentLanguage = 'en' | 'zh' | 'mixed';

export interface ConnectorSource {
  readonly id: SourceId;
  readonly nameEn: string;
  readonly nameZh: string;
  readonly descriptionEn: string;
  readonly descriptionZh: string;
  readonly enabled: boolean;
  readonly accent: 'violet' | 'indigo' | 'fuchsia' | 'cyan' | 'emerald';
  readonly kind: 'notes' | 'bookmarks' | 'code' | 'documents' | 'wiki';
}

export interface IndexedDocument {
  readonly id: string;
  readonly sourceId: SourceId;
  readonly title: string;
  readonly body: string;
  readonly tags: readonly string[];
  readonly url?: string;
  readonly path?: string;
  readonly language: DocumentLanguage;
  readonly author?: string;
  readonly pinned?: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface HighlightSpan {
  readonly start: number;
  readonly end: number;
}

export interface SearchHit {
  readonly doc: IndexedDocument;
  readonly score: number;
  readonly bm25Score: number;
  readonly tfidfScore: number;
  readonly matchedTerms: readonly string[];
  readonly snippet: string;
  readonly snippetHighlights: readonly HighlightSpan[];
  readonly titleHighlights: readonly HighlightSpan[];
}

export interface SearchQueryOptions {
  readonly query: string;
  readonly sourceIds?: readonly SourceId[];
  readonly tags?: readonly string[];
  readonly limit?: number;
  readonly onlyEnabled?: boolean;
}

export interface SourceDistributionStat {
  readonly sourceId: SourceId;
  readonly docCount: number;
  readonly tokenCount: number;
  readonly share: number;
  readonly enabled: boolean;
}

export interface IndexStats {
  readonly totalDocs: number;
  readonly enabledDocs: number;
  readonly totalTokens: number;
  readonly uniqueTerms: number;
  readonly avgDocLength: number;
  readonly bySource: readonly SourceDistributionStat[];
}

export interface CocoWorkspaceState {
  readonly version: 1;
  readonly locale: Locale;
  readonly theme: ThemePreference;
  readonly connectors: readonly ConnectorSource[];
  readonly documents: readonly IndexedDocument[];
  readonly recentQueries: readonly string[];
}

export interface CocoIndexExportPayload {
  readonly format: 'coco-index-v1';
  readonly exportedAt: string;
  readonly appId: 'io.github.nimiplatform.coco-app';
  readonly connectors: readonly ConnectorSource[];
  readonly documents: readonly IndexedDocument[];
}

export const ALL_SOURCE_IDS: readonly SourceId[] = Object.freeze([
  'local-notes',
  'bookmarks',
  'code-snippets',
  'pdf-docs',
  'team-wiki',
]);

export function isSourceId(value: unknown): value is SourceId {
  return (
    typeof value === 'string' &&
    (ALL_SOURCE_IDS as readonly string[]).includes(value)
  );
}
