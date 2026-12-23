import { useState } from 'react';
import {
  Bot,
  Database,
  ExternalLink,
  FileText,
  Loader2,
  LogOut,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { executeCocoFederatedSearch } from '../coco/api';
import type {
  CocoConnectionInfo,
  CocoSearchDocument,
  CocoSearchResponse,
  CocoWorkspaceOverview,
} from '../coco/types';

interface CocoSearchDashboardProps {
  readonly connection: CocoConnectionInfo;
  readonly overview: CocoWorkspaceOverview | null;
  readonly loadingOverview: boolean;
  readonly overviewError: string | null;
  readonly onRefreshOverview: () => Promise<void>;
  readonly onDisconnect: () => Promise<void>;
  readonly onOpenSynthesizer: (query: string, hits: readonly CocoSearchDocument[]) => void;
}

export function CocoSearchDashboard({
  connection,
  overview,
  loadingOverview,
  overviewError,
  onRefreshOverview,
  onDisconnect,
  onOpenSynthesizer,
}: CocoSearchDashboardProps) {
  const [query, setQuery] = useState('');
  const [selectedDatasourceId, setSelectedDatasourceId] = useState<string>('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResult, setSearchResult] = useState<CocoSearchResponse | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<CocoSearchDocument | null>(null);

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    setSearching(true);
    setSearchError(null);
    try {
      const res = await executeCocoFederatedSearch(connection.proxyBaseUrl, {
        query: trimmed,
        datasourceId: selectedDatasourceId || null,
        from: 0,
        size: 25,
      });
      setSearchResult(res);
      setSelectedDoc(res.hits[0] ?? null);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Coco Server search failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleOpenOriginal = async (url: string) => {
    try {
      await window.cocoNimiHost?.openDocumentUrl(url);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Unable to open document URL.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-4 text-slate-900 dark:bg-[#090d16] dark:text-slate-100 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white px-5 py-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-sky-600/15 text-sky-600 dark:text-sky-400">
              <Search className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-bold">Coco AI · {connection.label}</h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {connection.serverOrigin}
                {overview?.profile?.name ? ` · ${overview.profile.name}` : ''}
                {overview ? ` · ${overview.datasources.length} datasource(s)` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Read-Only Search Proxy</span>
            </span>
            <button
              type="button"
              disabled={loadingOverview}
              onClick={() => void onRefreshOverview()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingOverview ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              disabled={!searchResult || searchResult.hits.length === 0}
              onClick={() =>
                onOpenSynthesizer(searchResult?.query ?? query, searchResult?.hits ?? [])
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-45"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>AI Synthesis</span>
            </button>
            <button
              type="button"
              onClick={() => void onDisconnect()}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-rose-500/10 hover:text-rose-600 dark:border-slate-700 dark:text-slate-300"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Disconnect</span>
            </button>
          </div>
        </header>

        {/* Federated Search Bar + Datasource Filter */}
        <form
          onSubmit={(e) => void handleSearch(e)}
          className="flex flex-wrap items-center gap-2.5 rounded-3xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              aria-label="Search coco-server enterprise index"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search across your authorized coco-server enterprise datasources…"
              className="w-full rounded-2xl border border-slate-300 bg-slate-50 py-2.5 pr-4 pl-10 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <select
            aria-label="Filter by datasource"
            value={selectedDatasourceId}
            onChange={(e) => setSelectedDatasourceId(e.target.value)}
            className="rounded-2xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">All Datasources ({overview?.datasources.length ?? 0})</option>
            {(overview?.datasources ?? []).map((ds) => (
              <option key={ds.id} value={ds.id}>
                {ds.name} ({ds.type})
              </option>
            ))}
          </select>

          <button
            type="submit"
            disabled={searching || !query.trim()}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-sky-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
          >
            {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            <span>Search</span>
          </button>
        </form>

        {(overviewError || searchError) && (
          <div role="alert" className="rounded-2xl bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
            {searchError || overviewError}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.25fr]">
          {/* Results List */}
          <section className="space-y-2 rounded-3xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="font-bold uppercase tracking-wide">
                {searchResult
                  ? `Results (${searchResult.hits.length} of ${searchResult.total})`
                  : 'Authorized Datasources'}
              </span>
              {searchResult && <span>{searchResult.searchedAtIso}</span>}
            </div>

            {!searchResult ? (
              <div className="space-y-2 pt-2">
                {(overview?.datasources ?? []).length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">
                    Enter a query above to run a live federated search against your coco-server.
                  </p>
                ) : (
                  overview!.datasources.map((ds) => (
                    <button
                      key={ds.id}
                      type="button"
                      onClick={() => setSelectedDatasourceId(ds.id)}
                      className="flex w-full items-center justify-between rounded-2xl border border-slate-200 px-3.5 py-2.5 text-left text-xs hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
                    >
                      <span className="flex items-center gap-2 font-semibold">
                        <Database className="h-3.5 w-3.5 text-sky-500" />
                        {ds.name}
                      </span>
                      <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[10px] dark:bg-slate-800">
                        {ds.type}
                      </span>
                    </button>
                  ))
                )}

                {(overview?.assistants ?? []).length > 0 && (
                  <div className="pt-3">
                    <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      Server Assistants (Metadata Only)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {overview!.assistants.map((a) => (
                        <span
                          key={a.id}
                          className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] dark:bg-slate-800"
                        >
                          <Bot className="h-3 w-3 text-sky-500" />
                          {a.name}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : searchResult.hits.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">
                No documents matched &ldquo;{searchResult.query}&rdquo; on your coco-server.
              </p>
            ) : (
              searchResult.hits.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => setSelectedDoc(doc)}
                  className={`w-full rounded-2xl border p-3.5 text-left text-xs transition ${
                    selectedDoc?.id === doc.id
                      ? 'border-sky-500 bg-sky-500/10'
                      : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-slate-100">
                      {doc.title}
                    </span>
                    <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] dark:bg-slate-800">
                      {doc.sourceName ?? doc.category ?? 'doc'}
                    </span>
                  </div>
                  {doc.summary && (
                    <p className="mt-1 line-clamp-2 text-[11px] text-slate-600 dark:text-slate-400">
                      {doc.summary}
                    </p>
                  )}
                </button>
              ))
            )}
          </section>

          {/* Document Preview Pane */}
          <section className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            {selectedDoc ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-sky-500" />
                      <h2 className="text-base font-bold">{selectedDoc.title}</h2>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Source: {selectedDoc.sourceName ?? selectedDoc.sourceType ?? 'coco-server'}
                      {selectedDoc.category ? ` · ${selectedDoc.category}` : ''}
                      {selectedDoc.updated ? ` · Updated ${selectedDoc.updated}` : ''}
                    </p>
                  </div>

                  {selectedDoc.url && (
                    <button
                      type="button"
                      onClick={() => void handleOpenOriginal(selectedDoc.url!)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Open Original</span>
                    </button>
                  )}
                </div>

                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed whitespace-pre-wrap dark:border-slate-800 dark:bg-slate-950">
                  {selectedDoc.summary || 'No snippet text returned for this document.'}
                </div>

                {selectedDoc.url && (
                  <div className="truncate font-mono text-[11px] text-slate-500">
                    URL: {selectedDoc.url}
                  </div>
                )}
              </div>
            ) : (
              <p className="py-12 text-center text-xs text-slate-500">
                Select a search hit to inspect its snippet, metadata, and open the original document.
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
