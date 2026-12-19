import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Database,
  Languages,
  Moon,
  Plus,
  Search,
  Sparkles,
  Sun,
} from 'lucide-react';
import { getCopy } from '@/core/i18n';
import {
  buildSearchIndex,
  collectPopularTags,
  computeIndexStats,
  searchHybrid,
} from '@/core/search-engine';
import {
  createDefaultWorkspaceState,
  exportCocoIndexJson,
  importCocoIndexJson,
  loadWorkspaceState,
  saveWorkspaceState,
} from '@/core/storage';
import type {
  CocoWorkspaceState,
  IndexedDocument,
  SourceId,
} from '@/core/types';
import { attachPassiveNimiLifecycle } from '@/nimi/runtime';
import { attachCocoSearchIntegrationProvider } from '@/nimi/search-provider';
import { CocoBrandMark } from './components/CocoBrandMark';
import { ConnectorsManagerView } from './components/ConnectorsManagerView';
import { QuickAddModal } from './components/QuickAddModal';
import { SpotlightSearchView } from './components/SpotlightSearchView';
import { SynthesizerDrawer } from './components/SynthesizerDrawer';

type ActiveTab = 'search' | 'sources';

function resolveEffectiveTheme(theme: CocoWorkspaceState['theme']): 'light' | 'dark' {
  if (theme === 'dark' || theme === 'light') return theme;
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }
  return 'light';
}

export function App() {
  const [workspace, setWorkspace] = useState<CocoWorkspaceState>(() =>
    loadWorkspaceState(),
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>('search');
  const [query, setQuery] = useState('');
  const [selectedSourceId, setSelectedSourceId] = useState<SourceId | 'all'>('all');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(
    () => workspace.documents[0]?.id ?? null,
  );
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');

  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;

  // Persist workspace to localStorage whenever state changes
  useEffect(() => {
    saveWorkspaceState(workspace);
  }, [workspace]);

  // Apply light/dark surface tone cleanly
  const effectiveTheme = resolveEffectiveTheme(workspace.theme);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = effectiveTheme;
    root.classList.toggle('dark', effectiveTheme === 'dark');
    root.lang = workspace.locale === 'zh' ? 'zh-CN' : 'en';
  }, [effectiveTheme, workspace.locale]);

  // Passive Nimi lifecycle & cross-app search provider (never calls requireNimiRuntime on boot)
  useEffect(() => {
    const detachLifecycle = attachPassiveNimiLifecycle();
    const detachProvider = attachCocoSearchIntegrationProvider({
      reader: {
        readWorkspaceState: () => workspaceRef.current,
      },
    });
    return () => {
      detachProvider();
      detachLifecycle();
    };
  }, []);

  const copy = useMemo(() => getCopy(workspace.locale), [workspace.locale]);

  const searchIndex = useMemo(
    () => buildSearchIndex(workspace.documents),
    [workspace.documents],
  );

  const indexStats = useMemo(
    () => computeIndexStats(workspace.documents, workspace.connectors),
    [workspace.documents, workspace.connectors],
  );

  const popularTags = useMemo(
    () => collectPopularTags(workspace.documents, workspace.connectors),
    [workspace.documents, workspace.connectors],
  );

  const searchResult = useMemo(() => {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    const hits = searchHybrid(
      searchIndex,
      {
        query,
        sourceIds: selectedSourceId === 'all' ? undefined : [selectedSourceId],
        tags: selectedTag ? [selectedTag] : undefined,
        limit: 80,
        onlyEnabled: true,
      },
      workspace.connectors,
    );
    const t1 = typeof performance !== 'undefined' ? performance.now() : 0;
    const elapsedMs = Math.max(0.1, t1 - t0).toFixed(1);
    return { hits, elapsedMs };
  }, [searchIndex, query, selectedSourceId, selectedTag, workspace.connectors]);

  const handleToggleLocale = () => {
    setWorkspace((prev) => ({
      ...prev,
      locale: prev.locale === 'en' ? 'zh' : 'en',
    }));
  };

  const handleToggleTheme = () => {
    setWorkspace((prev) => ({
      ...prev,
      theme: effectiveTheme === 'dark' ? 'light' : 'dark',
    }));
  };

  const handleCommitQuery = (term: string) => {
    const trimmed = term.trim();
    if (!trimmed) return;
    setWorkspace((prev) => {
      const next = [
        trimmed,
        ...prev.recentQueries.filter((q) => q.toLowerCase() !== trimmed.toLowerCase()),
      ].slice(0, 8);
      return { ...prev, recentQueries: next };
    });
  };

  const handleAddDocuments = (incoming: readonly IndexedDocument[]) => {
    if (incoming.length === 0) return;
    setWorkspace((prev) => ({
      ...prev,
      documents: [...incoming, ...prev.documents],
    }));
    const first = incoming[0];
    if (first) {
      setSelectedDocId(first.id);
    }
  };

  const handleTogglePin = (docId: string) => {
    setWorkspace((prev) => ({
      ...prev,
      documents: prev.documents.map((doc) =>
        doc.id === docId ? { ...doc, pinned: !doc.pinned } : doc,
      ),
    }));
  };

  const handleDeleteDoc = (docId: string) => {
    setWorkspace((prev) => ({
      ...prev,
      documents: prev.documents.filter((doc) => doc.id !== docId),
    }));
  };

  const handleToggleConnector = (sourceId: SourceId) => {
    setWorkspace((prev) => ({
      ...prev,
      connectors: prev.connectors.map((c) =>
        c.id === sourceId ? { ...c, enabled: !c.enabled } : c,
      ),
    }));
    if (selectedSourceId === sourceId) {
      setSelectedSourceId('all');
    }
  };

  const handleExportIndex = () => {
    const json = exportCocoIndexJson(workspace);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `coco-workspace-${new Date().toISOString().slice(0, 10)}.coco-index.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleImportIndexText = (
    rawJson: string,
    mode: 'merge' | 'replace',
  ): { readonly ok: boolean; readonly message: string } => {
    const result = importCocoIndexJson(rawJson, workspace, mode);
    if (!result.ok) {
      return { ok: false, message: result.error };
    }
    setWorkspace(result.state);
    return {
      ok: true,
      message:
        workspace.locale === 'zh'
          ? mode === 'replace'
            ? `已替换为导入快照（共 ${result.totalImported} 篇文档）。`
            : `已合并导入 ${result.totalImported} 篇文档（新增 ${result.addedCount}，更新 ${result.updatedCount}）。`
          : mode === 'replace'
            ? `Replaced workspace index with ${result.totalImported} imported documents.`
            : `Merged ${result.totalImported} documents (${result.addedCount} added, ${result.updatedCount} updated).`,
    };
  };

  const handleResetDemo = () => {
    const fresh = createDefaultWorkspaceState();
    setWorkspace({
      ...fresh,
      locale: workspace.locale,
      theme: workspace.theme,
    });
    setQuery('');
    setSelectedSourceId('all');
    setSelectedTag(null);
    setSelectedDocId(fresh.documents[0]?.id ?? null);
  };

  const handleAskAiForDoc = (doc: IndexedDocument) => {
    setAiPrompt(
      workspace.locale === 'zh'
        ? `请结合“${doc.title}”及本地索引中的相关文档，提炼核心观点与实践建议，并标注 [1]/[2] 引用。`
        : `Synthesize key takeaways and actionable practices around "${doc.title}" together with related documents in my local index, citing sources with [1]/[2].`,
    );
    setAiDrawerOpen(true);
  };

  const handleInspectCitedDoc = (docId: string) => {
    setSelectedDocId(docId);
    setSelectedSourceId('all');
    setSelectedTag(null);
    setQuery('');
    setActiveTab('search');
    setAiDrawerOpen(false);
  };

  return (
    <div className="coco-app-shell flex min-h-full flex-col">
      {/* Compact Brand Header — ZERO permanent Nimi status bars or login cards */}
      <header className="coco-surface sticky top-0 z-30 border-b backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          {/* Brand + Indexed Document Count */}
          <div className="flex items-center gap-3">
            <CocoBrandMark className="h-8 w-8 shrink-0 drop-shadow-xs" />
            <div className="leading-tight">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight">
                  {copy.appTitle}
                </span>
                <span
                  data-testid="cc-doc-count"
                  className="inline-flex items-center rounded-full border border-violet-500/25 bg-violet-500/10 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:text-violet-200"
                >
                  {copy.docsCountLabel(workspace.documents.length)}
                </span>
              </div>
              <div className="hidden text-[11px] text-[var(--coco-text-muted)] sm:block">
                {copy.appSubtitle}
              </div>
            </div>
          </div>

          {/* Primary Navigation Switcher */}
          <nav
            aria-label="Primary"
            className="flex items-center rounded-xl border border-[var(--coco-border)] bg-[var(--coco-surface-subtle)] p-1"
          >
            <button
              type="button"
              data-testid="cc-nav-search"
              onClick={() => setActiveTab('search')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'search'
                  ? 'bg-[var(--coco-surface)] text-violet-700 shadow-xs dark:text-violet-200'
                  : 'text-[var(--coco-text-muted)] hover:text-[var(--coco-text)]'
              }`}
            >
              <Search className="h-3.5 w-3.5" />
              <span>{copy.navSearch}</span>
            </button>

            <button
              type="button"
              data-testid="cc-nav-sources"
              onClick={() => setActiveTab('sources')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'sources'
                  ? 'bg-[var(--coco-surface)] text-violet-700 shadow-xs dark:text-violet-200'
                  : 'text-[var(--coco-text-muted)] hover:text-[var(--coco-text)]'
              }`}
            >
              <Database className="h-3.5 w-3.5" />
              <span>{copy.navSources}</span>
            </button>
          </nav>

          {/* Action Controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setQuickAddOpen(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--coco-border)] bg-[var(--coco-surface-elevated)] px-2.5 py-1.5 text-xs font-medium transition hover:border-violet-500/40"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{copy.addDocButton}</span>
            </button>

            <button
              type="button"
              data-testid="cc-open-ai-btn"
              onClick={() => setAiDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:from-violet-500 hover:to-indigo-500"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{copy.aiSynthesizerButton}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleLocale}
              aria-label={workspace.locale === 'en' ? 'Switch to Chinese' : '切换至英文'}
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--coco-border)] bg-[var(--coco-surface-elevated)] px-2.5 py-1.5 text-xs font-semibold text-[var(--coco-text-muted)] transition hover:border-violet-500/40 hover:text-[var(--coco-text)]"
            >
              <Languages className="h-3.5 w-3.5" />
              <span>{workspace.locale === 'en' ? '中文' : 'EN'}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={
                effectiveTheme === 'dark' ? copy.themeToLight : copy.themeToDark
              }
              className="rounded-xl border border-[var(--coco-border)] bg-[var(--coco-surface-elevated)] p-1.5 text-[var(--coco-text-muted)] transition hover:border-violet-500/40 hover:text-[var(--coco-text)]"
            >
              {effectiveTheme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex flex-1 flex-col">
        {activeTab === 'search' ? (
          <SpotlightSearchView
            query={query}
            onQueryChange={setQuery}
            onCommitQuery={handleCommitQuery}
            hits={searchResult.hits}
            elapsedMs={searchResult.elapsedMs}
            totalEnabledDocs={indexStats.enabledDocs}
            connectors={workspace.connectors}
            selectedSourceId={selectedSourceId}
            onSelectSourceId={setSelectedSourceId}
            selectedTag={selectedTag}
            onSelectTag={setSelectedTag}
            popularTags={popularTags}
            recentQueries={workspace.recentQueries}
            selectedDocId={selectedDocId}
            onSelectDocId={setSelectedDocId}
            onTogglePin={handleTogglePin}
            onDeleteDoc={handleDeleteDoc}
            onAskAiForDoc={handleAskAiForDoc}
            onResetFilters={() => {
              setQuery('');
              setSelectedSourceId('all');
              setSelectedTag(null);
            }}
            locale={workspace.locale}
            copy={copy}
          />
        ) : (
          <ConnectorsManagerView
            connectors={workspace.connectors}
            stats={indexStats}
            locale={workspace.locale}
            copy={copy}
            onToggleConnector={handleToggleConnector}
            onIngestDocuments={handleAddDocuments}
            onExportIndex={handleExportIndex}
            onImportIndexText={handleImportIndexText}
            onResetDemo={handleResetDemo}
          />
        )}
      </main>

      {/* Quick-Add Document Modal */}
      <QuickAddModal
        open={quickAddOpen}
        connectors={workspace.connectors}
        locale={workspace.locale}
        copy={copy}
        onClose={() => setQuickAddOpen(false)}
        onAddDocument={(doc) => handleAddDocuments([doc])}
      />

      {/* On-Demand AI Federated Answer Synthesizer Slide-Over Drawer */}
      <SynthesizerDrawer
        open={aiDrawerOpen}
        prompt={aiPrompt}
        onPromptChange={setAiPrompt}
        documents={workspace.documents}
        connectors={workspace.connectors}
        locale={workspace.locale}
        copy={copy}
        onClose={() => setAiDrawerOpen(false)}
        onSaveBriefDocument={(doc) => handleAddDocuments([doc])}
        onInspectCitedDoc={handleInspectCitedDoc}
      />
    </div>
  );
}

export default App;
