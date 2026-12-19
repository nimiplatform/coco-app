import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  FileCode2,
  Pin,
  Search,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { getConnectorName, type CocoCopy } from '@/core/i18n';
import { extractHighlightSpans, extractHighlightTerms } from '@/core/tokenizer';
import type {
  ConnectorSource,
  IndexedDocument,
  Locale,
  SearchHit,
  SourceId,
} from '@/core/types';
import { getSourceColorClasses, SourceBadge, SourceIcon } from './CocoBrandMark';
import { HighlightedText } from './HighlightedText';

interface SpotlightSearchViewProps {
  readonly query: string;
  readonly onQueryChange: (value: string) => void;
  readonly onCommitQuery: (value: string) => void;
  readonly hits: readonly SearchHit[];
  readonly elapsedMs: string;
  readonly totalEnabledDocs: number;
  readonly connectors: readonly ConnectorSource[];
  readonly selectedSourceId: SourceId | 'all';
  readonly onSelectSourceId: (sourceId: SourceId | 'all') => void;
  readonly selectedTag: string | null;
  readonly onSelectTag: (tag: string | null) => void;
  readonly popularTags: readonly { readonly tag: string; readonly count: number }[];
  readonly recentQueries: readonly string[];
  readonly selectedDocId: string | null;
  readonly onSelectDocId: (docId: string) => void;
  readonly onTogglePin: (docId: string) => void;
  readonly onDeleteDoc: (docId: string) => void;
  readonly onAskAiForDoc: (doc: IndexedDocument) => void;
  readonly onResetFilters: () => void;
  readonly locale: Locale;
  readonly copy: CocoCopy;
}

export function SpotlightSearchView({
  query,
  onQueryChange,
  onCommitQuery,
  hits,
  elapsedMs,
  totalEnabledDocs,
  connectors,
  selectedSourceId,
  onSelectSourceId,
  selectedTag,
  onSelectTag,
  popularTags,
  recentQueries,
  selectedDocId,
  onSelectDocId,
  onTogglePin,
  onDeleteDoc,
  onAskAiForDoc,
  onResetFilters,
  locale,
  copy,
}: SpotlightSearchViewProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Global `/` or `Ctrl+K` / `Cmd+K` Spotlight shortcut
  useEffect(() => {
    const onGlobalKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      } else if (
        event.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, []);

  const activeIndex = useMemo(() => {
    if (hits.length === 0) return -1;
    const found = hits.findIndex((h) => h.doc.id === selectedDocId);
    return found >= 0 ? found : 0;
  }, [hits, selectedDocId]);

  const activeHit = activeIndex >= 0 ? hits[activeIndex] ?? null : null;

  const highlightTerms = useMemo(() => extractHighlightTerms(query), [query]);

  const previewBodySpans = useMemo(() => {
    if (!activeHit || highlightTerms.length === 0) return [];
    return extractHighlightSpans(activeHit.doc.body, highlightTerms);
  }, [activeHit, highlightTerms]);

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      if (hits.length === 0) return;
      event.preventDefault();
      const next = (activeIndex + 1) % hits.length;
      const nextHit = hits[next];
      if (nextHit) onSelectDocId(nextHit.doc.id);
    } else if (event.key === 'ArrowUp') {
      if (hits.length === 0) return;
      event.preventDefault();
      const prev = (activeIndex - 1 + hits.length) % hits.length;
      const prevHit = hits[prev];
      if (prevHit) onSelectDocId(prevHit.doc.id);
    } else if (event.key === 'Enter') {
      if (query.trim()) onCommitQuery(query.trim());
      if (activeHit) onSelectDocId(activeHit.doc.id);
    } else if (event.key === 'Escape') {
      if (query) {
        onQueryChange('');
      }
    }
  };

  const handleCopy = (doc: IndexedDocument) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(`${doc.title}\n\n${doc.body}`).catch(() => undefined);
    }
    setCopiedId(doc.id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === doc.id ? null : prev));
    }, 1600);
  };

  const enabledConnectors = connectors.filter((c) => c.enabled);

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-4 py-5 sm:px-6">
      {/* Unified Spotlight Command Bar */}
      <section aria-label={copy.navSearch} className="space-y-3">
        <div className="coco-surface coco-spotlight-input flex items-center gap-3 rounded-2xl border px-4 py-3 shadow-sm transition-all">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white shadow-sm">
            <Search className="h-4 w-4" />
          </div>

          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder={copy.searchPlaceholder}
            aria-label={copy.navSearch}
            className="min-w-0 flex-1 bg-transparent text-sm font-medium outline-none placeholder:text-[var(--coco-text-muted)] sm:text-base"
          />

          {query && (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              aria-label={copy.clearQuery}
              className="rounded-lg p-1.5 text-[var(--coco-text-muted)] transition hover:bg-violet-500/10 hover:text-[var(--coco-text)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}

          <span className="hidden items-center rounded-lg border border-violet-500/25 bg-violet-500/10 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-violet-700 dark:text-violet-200 sm:inline-flex">
            {copy.searchEngineBadge}
          </span>
        </div>

        {/* Faceted Source Connector Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={copy.sourceLabel}>
            <button
              type="button"
              onClick={() => onSelectSourceId('all')}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                selectedSourceId === 'all'
                  ? 'border-violet-600 bg-violet-600 text-white shadow-xs'
                  : 'border-[var(--coco-border)] bg-[var(--coco-surface)] text-[var(--coco-text-muted)] hover:border-violet-400/60 hover:text-[var(--coco-text)]'
              }`}
            >
              {copy.allSources}
            </button>

            {enabledConnectors.map((connector) => {
              const active = selectedSourceId === connector.id;
              const colors = getSourceColorClasses(connector.id);
              return (
                <button
                  key={connector.id}
                  type="button"
                  onClick={() => onSelectSourceId(active ? 'all' : connector.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'border-violet-600 bg-violet-600 text-white shadow-xs'
                      : 'border-[var(--coco-border)] bg-[var(--coco-surface)] text-[var(--coco-text-muted)] hover:border-violet-400/60 hover:text-[var(--coco-text)]'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-white' : colors.dot}`}
                  />
                  <SourceIcon sourceId={connector.id} className="h-3.5 w-3.5" />
                  <span>{getConnectorName(connector, locale)}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-xs text-[var(--coco-text-muted)]">
            <span>
              {query.trim()
                ? copy.resultsSummary(hits.length, totalEnabledDocs, elapsedMs)
                : copy.browseSummary(hits.length)}
            </span>
          </div>
        </div>

        {/* Tag Facets & Quick Try Queries */}
        <div className="flex flex-wrap items-center gap-1.5">
          {popularTags.length > 0 && (
            <>
              <span className="inline-flex items-center gap-1 pr-1 text-[11px] font-medium text-[var(--coco-text-muted)]">
                <Tag className="h-3 w-3" />
                {copy.activeFilters}:
              </span>
              {popularTags.slice(0, 9).map(({ tag, count }) => {
                const active = selectedTag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onSelectTag(active ? null : tag)}
                    className={`rounded-lg border px-2 py-0.5 text-[11px] font-medium transition ${
                      active
                        ? 'border-indigo-500 bg-indigo-500/15 text-indigo-700 dark:text-indigo-200'
                        : 'border-[var(--coco-border)] bg-[var(--coco-surface)] text-[var(--coco-text-muted)] hover:border-indigo-400/50 hover:text-[var(--coco-text)]'
                    }`}
                  >
                    #{tag} <span className="opacity-65">{count}</span>
                  </button>
                );
              })}
            </>
          )}

          {!query.trim() && recentQueries.length > 0 && (
            <div className="ml-auto hidden flex-wrap items-center gap-1.5 lg:flex">
              <span className="text-[11px] text-[var(--coco-text-muted)]">
                {copy.recentQueries}:
              </span>
              {recentQueries.slice(0, 4).map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => onQueryChange(sample)}
                  className="rounded-lg bg-[var(--coco-surface-subtle)] px-2 py-0.5 text-[11px] text-[var(--coco-text-muted)] transition hover:bg-violet-500/15 hover:text-violet-700 dark:hover:text-violet-200"
                >
                  {sample}
                </button>
              ))}
            </div>
          )}

          {(query.trim() || selectedSourceId !== 'all' || selectedTag) && (
            <button
              type="button"
              onClick={onResetFilters}
              className="ml-auto text-[11px] font-medium text-violet-600 hover:underline dark:text-violet-300"
            >
              {copy.clearFilters}
            </button>
          )}
        </div>
      </section>

      {/* Split-Pane Ranked Hits + Instant Document Preview */}
      <section className="grid min-h-[480px] flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left Pane: Ranked Results List */}
        <div className="coco-surface flex flex-col overflow-hidden rounded-2xl border lg:col-span-5">
          <div className="flex items-center justify-between border-b border-[var(--coco-border)] px-4 py-2.5 text-[11px] text-[var(--coco-text-muted)]">
            <span className="font-medium">{copy.keyboardHints}</span>
            <span>{hits.length}</span>
          </div>

          {hits.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-500/10 text-violet-600 dark:text-violet-300">
                <Search className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold">{copy.noResultsTitle}</h3>
                <p className="mt-1 max-w-xs text-xs text-[var(--coco-text-muted)]">
                  {copy.noResultsBody}
                </p>
              </div>
              <button
                type="button"
                onClick={onResetFilters}
                className="rounded-xl border border-violet-500/30 bg-violet-500/10 px-3.5 py-1.5 text-xs font-medium text-violet-700 transition hover:bg-violet-500/20 dark:text-violet-200"
              >
                {copy.resetFiltersBtn}
              </button>
            </div>
          ) : (
            <ul
              role="listbox"
              aria-label={copy.navSearch}
              className="coco-scrollbar flex-1 divide-y divide-[var(--coco-border)] overflow-y-auto"
            >
              {hits.map((hit, idx) => {
                const isSelected = idx === activeIndex;
                const matchPct = Math.round(hit.score * 100);
                return (
                  <li key={hit.doc.id} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      onClick={() => onSelectDocId(hit.doc.id)}
                      className={`group flex w-full flex-col gap-1.5 px-4 py-3 text-left transition ${
                        isSelected
                          ? 'bg-gradient-to-r from-violet-600/12 via-indigo-600/8 to-transparent ring-1 ring-inset ring-violet-500/35'
                          : 'hover:bg-[var(--coco-surface-subtle)]/65'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <SourceBadge
                          sourceId={hit.doc.sourceId}
                          connectors={connectors}
                          locale={locale}
                        />
                        <div className="flex items-center gap-1.5">
                          {hit.doc.pinned && (
                            <Pin className="h-3 w-3 text-violet-500" aria-label={copy.unpinDoc} />
                          )}
                          {query.trim() && matchPct > 0 && (
                            <span
                              title={`${copy.bm25Label}: ${hit.bm25Score} · ${copy.tfidfLabel}: ${hit.tfidfScore}`}
                              className="rounded-md bg-violet-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700 dark:text-violet-200"
                            >
                              {matchPct}%
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-sm font-semibold leading-snug">
                        <HighlightedText
                          text={hit.doc.title}
                          spans={hit.titleHighlights}
                        />
                      </div>

                      <p className="line-clamp-2 text-xs leading-relaxed text-[var(--coco-text-muted)]">
                        <HighlightedText
                          text={hit.snippet}
                          spans={hit.snippetHighlights}
                        />
                      </p>

                      {hit.doc.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {hit.doc.tags.slice(0, 4).map((tag) => (
                            <span
                              key={tag}
                              className="rounded bg-[var(--coco-surface-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--coco-text-muted)]"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Right Pane: Instant Document Preview */}
        <article className="coco-surface flex flex-col overflow-hidden rounded-2xl border lg:col-span-7">
          {!activeHit ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-[var(--coco-text-muted)]">
              <FileCode2 className="h-8 w-8 opacity-40" />
              <h3 className="text-sm font-semibold text-[var(--coco-text)]">
                {copy.previewEmptyTitle}
              </h3>
              <p className="max-w-sm text-xs">{copy.previewEmptyBody}</p>
            </div>
          ) : (
            <>
              <div className="border-b border-[var(--coco-border)] px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <SourceBadge
                        sourceId={activeHit.doc.sourceId}
                        connectors={connectors}
                        locale={locale}
                      />
                      <span className="rounded-md border border-[var(--coco-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--coco-text-muted)]">
                        {activeHit.doc.language}
                      </span>
                      {query.trim() && activeHit.score > 0 && (
                        <span className="rounded-md border border-indigo-500/25 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-200">
                          {copy.hybridScoreLabel} {Math.round(activeHit.score * 100)}% ·{' '}
                          {copy.bm25Label} {activeHit.bm25Score} · {copy.tfidfLabel}{' '}
                          {activeHit.tfidfScore}
                        </span>
                      )}
                    </div>

                    <h2 className="text-lg font-bold leading-snug">
                      <HighlightedText
                        text={activeHit.doc.title}
                        spans={activeHit.titleHighlights}
                      />
                    </h2>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--coco-text-muted)]">
                      {activeHit.doc.path && (
                        <span className="font-mono text-[11px]">{activeHit.doc.path}</span>
                      )}
                      {activeHit.doc.url && (
                        <a
                          href={activeHit.doc.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-violet-600 hover:underline dark:text-violet-300"
                        >
                          <span className="max-w-xs truncate">{activeHit.doc.url}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      )}
                      <span>
                        {copy.updatedLabel}: {activeHit.doc.updatedAt.slice(0, 10)}
                      </span>
                    </div>
                  </div>

                  {/* Document Actions */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onAskAiForDoc(activeHit.doc)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:from-violet-500 hover:to-indigo-500"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {copy.askAiAboutDoc}
                    </button>

                    <button
                      type="button"
                      onClick={() => onTogglePin(activeHit.doc.id)}
                      className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
                        activeHit.doc.pinned
                          ? 'border-violet-500/40 bg-violet-500/12 text-violet-700 dark:text-violet-200'
                          : 'border-[var(--coco-border)] text-[var(--coco-text-muted)] hover:bg-[var(--coco-surface-subtle)]'
                      }`}
                    >
                      <Pin className="h-3.5 w-3.5" />
                      <span>{activeHit.doc.pinned ? copy.unpinDoc : copy.pinDoc}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopy(activeHit.doc)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--coco-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--coco-text-muted)] transition hover:bg-[var(--coco-surface-subtle)]"
                    >
                      {copiedId === activeHit.doc.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                          <span>{copy.copiedToast}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>{copy.copyBody}</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteDoc(activeHit.doc.id)}
                      aria-label={copy.deleteDoc}
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--coco-border)] px-2.5 py-1.5 text-xs font-medium text-rose-600 transition hover:border-rose-500/40 hover:bg-rose-500/10 dark:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {activeHit.doc.tags.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {activeHit.doc.tags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => onSelectTag(selectedTag === tag ? null : tag)}
                        className="rounded-lg border border-[var(--coco-border)] bg-[var(--coco-surface-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--coco-text-muted)] transition hover:border-violet-500/40 hover:text-violet-700 dark:hover:text-violet-200"
                      >
                        #{tag}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="coco-scrollbar flex-1 overflow-y-auto px-5 py-4">
                <div className="whitespace-pre-wrap break-words font-sans text-sm leading-7 text-[var(--coco-text)]">
                  <HighlightedText
                    text={activeHit.doc.body}
                    spans={previewBodySpans}
                  />
                </div>
              </div>
            </>
          )}
        </article>
      </section>
    </div>
  );
}
