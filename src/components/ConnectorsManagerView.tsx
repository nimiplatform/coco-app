import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Database,
  Download,
  FileUp,
  RotateCcw,
  Upload,
  AlertCircle,
} from 'lucide-react';
import {
  getConnectorDescription,
  getConnectorName,
  type CocoCopy,
} from '@/core/i18n';
import { parseUploadedFileToDocument } from '@/core/storage';
import type {
  ConnectorSource,
  IndexedDocument,
  IndexStats,
  Locale,
  SourceId,
} from '@/core/types';
import { getSourceColorClasses, SourceIcon } from './CocoBrandMark';

interface ConnectorsManagerViewProps {
  readonly connectors: readonly ConnectorSource[];
  readonly stats: IndexStats;
  readonly locale: Locale;
  readonly copy: CocoCopy;
  readonly onToggleConnector: (sourceId: SourceId) => void;
  readonly onIngestDocuments: (docs: readonly IndexedDocument[]) => void;
  readonly onExportIndex: () => void;
  readonly onImportIndexText: (
    rawJson: string,
    mode: 'merge' | 'replace',
  ) => { readonly ok: boolean; readonly message: string };
  readonly onResetDemo: () => void;
}

const ACCEPTED_FILE_EXTENSIONS = ['.md', '.markdown', '.txt', '.json', '.csv'];

export function ConnectorsManagerView({
  connectors,
  stats,
  locale,
  copy,
  onToggleConnector,
  onIngestDocuments,
  onExportIndex,
  onImportIndexText,
  onResetDemo,
}: ConnectorsManagerViewProps) {
  const [uploadTarget, setUploadTarget] = useState<SourceId | 'auto'>('auto');
  const [isDragging, setIsDragging] = useState(false);
  const [feedback, setFeedback] = useState<{
    readonly kind: 'success' | 'error';
    readonly text: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const importMergeInputRef = useRef<HTMLInputElement | null>(null);
  const importReplaceInputRef = useRef<HTMLInputElement | null>(null);

  const processFiles = async (files: FileList | readonly File[]) => {
    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;

    const parsedDocs: IndexedDocument[] = [];
    const skippedNames: string[] = [];

    for (const file of fileArray) {
      const lower = file.name.toLowerCase();
      const allowed = ACCEPTED_FILE_EXTENSIONS.some((ext) => lower.endsWith(ext));
      if (!allowed) {
        skippedNames.push(file.name);
        continue;
      }
      try {
        const text = await file.text();
        const doc = parseUploadedFileToDocument(
          file.name,
          text,
          uploadTarget === 'auto' ? undefined : uploadTarget,
        );
        if (doc) {
          parsedDocs.push(doc);
        } else {
          skippedNames.push(file.name);
        }
      } catch {
        skippedNames.push(file.name);
      }
    }

    if (parsedDocs.length > 0) {
      onIngestDocuments(parsedDocs);
      setFeedback({
        kind: 'success',
        text:
          locale === 'zh'
            ? `已成功将 ${parsedDocs.length} 个本地文件写入检索索引${skippedNames.length ? `（跳过 ${skippedNames.length} 个不支持或空文件）` : ''}。`
            : `Indexed ${parsedDocs.length} local file${parsedDocs.length > 1 ? 's' : ''} into your workspace${skippedNames.length ? ` (${skippedNames.length} skipped)` : ''}.`,
      });
    } else {
      setFeedback({
        kind: 'error',
        text:
          locale === 'zh'
            ? '未能解析任何有效文件，请上传非空的 .md、.txt、.json 或 .csv 文件。'
            : 'No valid files could be indexed. Please choose non-empty .md, .txt, .json, or .csv files.',
      });
    }
  };

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) {
      void processFiles(event.target.files);
      event.target.value = '';
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (event.dataTransfer.files) {
      void processFiles(event.dataTransfer.files);
    }
  };

  const handleImportFile = async (
    event: ChangeEvent<HTMLInputElement>,
    mode: 'merge' | 'replace',
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const rawText = await file.text();
      const result = onImportIndexText(rawText, mode);
      setFeedback({
        kind: result.ok ? 'success' : 'error',
        text: result.message,
      });
    } catch {
      setFeedback({
        kind: 'error',
        text:
          locale === 'zh'
            ? '读取 .coco-index.json 文件失败。'
            : 'Failed to read the selected .coco-index.json file.',
      });
    }
  };

  const maxSourceTokens = Math.max(
    1,
    ...stats.bySource.map((entry) => entry.tokenCount),
  );

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-5 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{copy.connectorsHeading}</h1>
          <p className="mt-1 text-xs text-[var(--coco-text-muted)]">
            {copy.connectorsSubtitle}
          </p>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedback.kind === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-200'
          }`}
        >
          {feedback.kind === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Index Statistics Row */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {[
          { label: copy.statTotalDocs, value: stats.totalDocs.toLocaleString() },
          { label: copy.statEnabledDocs, value: stats.enabledDocs.toLocaleString() },
          { label: copy.statUniqueTerms, value: stats.uniqueTerms.toLocaleString() },
          { label: copy.statTotalTokens, value: stats.totalTokens.toLocaleString() },
          { label: copy.statAvgLength, value: stats.avgDocLength.toLocaleString() },
        ].map((metric) => (
          <div
            key={metric.label}
            className="coco-surface rounded-2xl border px-4 py-3.5 shadow-xs"
          >
            <div className="text-[11px] font-medium text-[var(--coco-text-muted)]">
              {metric.label}
            </div>
            <div className="mt-1.5 text-2xl font-bold tracking-tight text-violet-700 dark:text-violet-300">
              {metric.value}
            </div>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Source Connectors Toggle List */}
        <section className="coco-surface flex flex-col rounded-2xl border p-5 lg:col-span-7">
          <div className="mb-4 flex items-center gap-2">
            <Database className="h-4 w-4 text-violet-600 dark:text-violet-300" />
            <h2 className="text-sm font-semibold">{copy.connectorsHeading}</h2>
          </div>

          <div className="space-y-3">
            {connectors.map((connector) => {
              const sourceStat = stats.bySource.find((s) => s.sourceId === connector.id);
              const colors = getSourceColorClasses(connector.id);
              return (
                <div
                  key={connector.id}
                  className={`flex items-center justify-between gap-4 rounded-xl border p-3.5 transition ${
                    connector.enabled
                      ? 'border-[var(--coco-border)] bg-[var(--coco-surface-elevated)]'
                      : 'border-dashed border-[var(--coco-border)] bg-[var(--coco-surface-subtle)]/40 opacity-75'
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${colors.badge}`}
                    >
                      <SourceIcon sourceId={connector.id} className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold">
                          {getConnectorName(connector, locale)}
                        </span>
                        <span className="rounded-md bg-[var(--coco-surface-subtle)] px-2 py-0.5 text-[10px] font-medium text-[var(--coco-text-muted)]">
                          {sourceStat?.docCount ?? 0} {copy.docsUnit} ·{' '}
                          {(sourceStat?.tokenCount ?? 0).toLocaleString()} {copy.tokensUnit}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[var(--coco-text-muted)]">
                        {getConnectorDescription(connector, locale)}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={connector.enabled}
                    aria-label={`${getConnectorName(connector, locale)} (${connector.enabled ? copy.connectorEnabled : copy.connectorPaused})`}
                    onClick={() => onToggleConnector(connector.id)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
                      connector.enabled
                        ? 'bg-gradient-to-r from-violet-600 to-indigo-600'
                        : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition ${
                        connector.enabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Per-Source Distribution Bar Chart + File Upload + Portability */}
        <div className="flex flex-col gap-5 lg:col-span-5">
          {/* Distribution Bar Chart */}
          <section className="coco-surface rounded-2xl border p-5">
            <div className="mb-3 flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-indigo-600 dark:text-indigo-300" />
              <div>
                <h2 className="text-sm font-semibold">{copy.distributionTitle}</h2>
                <p className="text-[11px] text-[var(--coco-text-muted)]">
                  {copy.distributionSubtitle}
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-1">
              {stats.bySource.map((entry) => {
                const connector = connectors.find((c) => c.id === entry.sourceId);
                const colors = getSourceColorClasses(entry.sourceId);
                const widthPct =
                  entry.tokenCount > 0
                    ? Math.max(8, Math.round((entry.tokenCount / maxSourceTokens) * 100))
                    : 0;
                const docPct = Math.round(entry.share * 100);
                return (
                  <div key={entry.sourceId} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5 font-medium">
                        <span className={`h-2 w-2 rounded-full ${colors.dot}`} />
                        <span>
                          {connector ? getConnectorName(connector, locale) : entry.sourceId}
                        </span>
                      </span>
                      <span className="text-[11px] text-[var(--coco-text-muted)]">
                        {entry.docCount} {copy.docsUnit} ({docPct}%) ·{' '}
                        {entry.tokenCount.toLocaleString()} {copy.tokensUnit}
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--coco-surface-subtle)]">
                      <div
                        className={`h-full rounded-full bg-gradient-to-r transition-all duration-300 ${colors.bar} ${
                          entry.enabled ? 'opacity-100' : 'opacity-35'
                        }`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Local File Upload / Dropzone */}
          <section className="coco-surface rounded-2xl border p-5">
            <div className="mb-3 flex items-center gap-2">
              <FileUp className="h-4 w-4 text-violet-600 dark:text-violet-300" />
              <div>
                <h2 className="text-sm font-semibold">{copy.uploadHeading}</h2>
                <p className="text-[11px] text-[var(--coco-text-muted)]">
                  {copy.uploadSubtitle}
                </p>
              </div>
            </div>

            <div className="mb-3">
              <label
                htmlFor="cc-upload-target"
                className="block text-[11px] font-medium text-[var(--coco-text-muted)]"
              >
                {copy.uploadTargetLabel}
              </label>
              <select
                id="cc-upload-target"
                value={uploadTarget}
                onChange={(e) => setUploadTarget(e.target.value as SourceId | 'auto')}
                className="mt-1 w-full rounded-xl border border-[var(--coco-border)] bg-[var(--coco-surface-elevated)] px-3 py-1.5 text-xs outline-none focus:border-violet-500"
              >
                <option value="auto">{copy.uploadAutoDetect}</option>
                {connectors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {getConnectorName(c, locale)}
                  </option>
                ))}
              </select>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition ${
                isDragging
                  ? 'border-violet-500 bg-violet-500/10'
                  : 'border-[var(--coco-border-strong)] bg-[var(--coco-surface-elevated)]'
              }`}
            >
              <Upload className="h-5 w-5 text-violet-600 dark:text-violet-300" />
              <div className="text-xs font-medium">{copy.uploadDropLabel}</div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:from-violet-500 hover:to-indigo-500"
              >
                {copy.uploadBrowseBtn}
              </button>
              <div className="text-[10px] text-[var(--coco-text-muted)]">
                {copy.uploadAcceptedHint}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".md,.markdown,.txt,.json,.csv"
                onChange={handleFileInputChange}
                className="hidden"
                aria-label={copy.uploadBrowseBtn}
              />
            </div>
          </section>

          {/* .coco-index.json Portability */}
          <section className="coco-surface rounded-2xl border p-5">
            <h2 className="text-sm font-semibold">{copy.portabilityHeading}</h2>
            <p className="mt-0.5 text-[11px] text-[var(--coco-text-muted)]">
              {copy.portabilitySubtitle}
            </p>

            <div className="mt-3.5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onExportIndex}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:from-violet-500 hover:to-indigo-500"
              >
                <Download className="h-3.5 w-3.5" />
                {copy.exportIndexBtn}
              </button>

              <button
                type="button"
                onClick={() => importMergeInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--coco-border)] bg-[var(--coco-surface-elevated)] px-3 py-2 text-xs font-medium transition hover:border-violet-500/40"
              >
                <Upload className="h-3.5 w-3.5" />
                {copy.importMergeBtn}
              </button>

              <button
                type="button"
                onClick={() => importReplaceInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--coco-border)] bg-[var(--coco-surface-elevated)] px-3 py-2 text-xs font-medium transition hover:border-violet-500/40"
              >
                <Upload className="h-3.5 w-3.5" />
                {copy.importReplaceBtn}
              </button>

              <button
                type="button"
                onClick={onResetDemo}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--coco-border)] px-3 py-2 text-xs font-medium text-[var(--coco-text-muted)] transition hover:bg-[var(--coco-surface-subtle)]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {copy.resetDemoBtn}
              </button>

              <input
                ref={importMergeInputRef}
                type="file"
                accept=".json,.coco-index.json"
                onChange={(e) => void handleImportFile(e, 'merge')}
                className="hidden"
                aria-label={copy.importMergeBtn}
              />
              <input
                ref={importReplaceInputRef}
                type="file"
                accept=".json,.coco-index.json"
                onChange={(e) => void handleImportFile(e, 'replace')}
                className="hidden"
                aria-label={copy.importReplaceBtn}
              />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
