import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  Loader2,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import type { CocoCopy } from '@/core/i18n';
import type {
  ConnectorSource,
  IndexedDocument,
  Locale,
} from '@/core/types';
import {
  buildNoteFromSynthesis,
  getSampleSynthesisPrompt,
  retrieveContextForSynthesis,
  runFederatedSynthesizer,
  SEARCH_SYNTHESIZER_SLOT_ID,
  type SynthesizedBrief,
} from '@/nimi/synthesizer';
import { SourceBadge } from './CocoBrandMark';

interface SynthesizerDrawerProps {
  readonly open: boolean;
  readonly prompt: string;
  readonly onPromptChange: (value: string) => void;
  readonly documents: readonly IndexedDocument[];
  readonly connectors: readonly ConnectorSource[];
  readonly locale: Locale;
  readonly copy: CocoCopy;
  readonly onClose: () => void;
  readonly onSaveBriefDocument: (doc: IndexedDocument) => void;
  readonly onInspectCitedDoc: (docId: string) => void;
}

function renderTextWithCitations(
  text: string,
  brief: SynthesizedBrief,
  onInspectCitedDoc: (docId: string) => void,
) {
  const citationByIndex = new Map(brief.citations.map((c) => [c.index, c]));
  const parts = text.split(/(\[\d{1,2}\])/gu);

  return parts.map((segment, idx) => {
    const match = segment.match(/^\[(\d{1,2})\]$/u);
    if (!match) {
      return <span key={`seg-${idx}`}>{segment}</span>;
    }
    const num = Number.parseInt(match[1] ?? '', 10);
    const citation = citationByIndex.get(num);
    if (!citation) {
      return (
        <span
          key={`cit-${idx}`}
          className="mx-0.5 inline-flex items-center rounded bg-violet-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-violet-700 dark:text-violet-200"
        >
          [{num}]
        </span>
      );
    }

    return (
      <button
        key={`cit-${idx}`}
        type="button"
        title={citation.title}
        onClick={() => onInspectCitedDoc(citation.docId)}
        className="mx-0.5 inline-flex items-center rounded bg-violet-600/15 px-1.5 py-0.5 text-[11px] font-semibold text-violet-700 transition hover:bg-violet-600 hover:text-white dark:bg-violet-500/25 dark:text-violet-200"
      >
        [{num}]
      </button>
    );
  });
}

export function SynthesizerDrawer({
  open,
  prompt,
  onPromptChange,
  documents,
  connectors,
  locale,
  copy,
  onClose,
  onSaveBriefDocument,
  onInspectCitedDoc,
}: SynthesizerDrawerProps) {
  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [brief, setBrief] = useState<SynthesizedBrief | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedBriefKey, setSavedBriefKey] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      abortRef.current = null;
      setIsGenerating(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const retrievedHits = useMemo(
    () => retrieveContextForSynthesis(prompt, documents, connectors, 5),
    [prompt, documents, connectors],
  );

  if (!open) return null;

  const handleSampleClick = () => {
    onPromptChange(getSampleSynthesisPrompt(locale));
    setErrorMessage(null);
  };

  const handleGenerate = async () => {
    if (isGenerating) {
      abortRef.current?.abort();
      return;
    }

    setErrorMessage(null);
    setBrief(null);
    setSavedBriefKey(null);
    setStreamingText('');
    setIsGenerating(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const outcome = await runFederatedSynthesizer({
        prompt,
        documents,
        connectors,
        locale,
        retrievedHits,
        signal: controller.signal,
        onDelta: (_delta, accumulated) => {
          setStreamingText(accumulated);
        },
      });

      if (outcome.status === 'completed') {
        setBrief(outcome.brief);
      } else if (outcome.status === 'connection-required') {
        const reasonDetail = outcome.blocked.reason?.trim();
        setErrorMessage(
          reasonDetail
            ? `${copy.aiConnectionRequiredPrefix} (${reasonDetail})`
            : copy.aiConnectionRequiredPrefix,
        );
      } else if (outcome.status === 'failed') {
        setErrorMessage(outcome.message);
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsGenerating(false);
    }
  };

  const briefFingerprint = brief ? `${brief.title}::${brief.answer.slice(0, 48)}` : null;
  const isSaved = briefFingerprint !== null && savedBriefKey === briefFingerprint;

  const handleSaveBrief = () => {
    if (!brief || !briefFingerprint || isSaved) return;
    const noteDoc = buildNoteFromSynthesis(brief, prompt);
    onSaveBriefDocument(noteDoc);
    setSavedBriefKey(briefFingerprint);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs">
      <div
        className="flex-1"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        data-testid="cc-ai-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={copy.aiDrawerTitle}
        className="coco-surface flex h-full w-full max-w-xl flex-col border-l shadow-2xl"
      >
        {/* Drawer Header with on-demand <nimi-model-pill> */}
        <div className="border-b border-[var(--coco-border)] px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 via-purple-600 to-indigo-600 text-white shadow-xs">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold">{copy.aiDrawerTitle}</h2>
                <p className="mt-0.5 text-[11px] text-[var(--coco-text-muted)]">
                  {copy.aiDrawerSubtitle}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={copy.cancelBtn}
              className="rounded-lg p-1.5 text-[var(--coco-text-muted)] transition hover:bg-violet-500/10 hover:text-[var(--coco-text)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <nimi-model-pill slot-id={SEARCH_SYNTHESIZER_SLOT_ID}></nimi-model-pill>
          </div>
        </div>

        {/* Drawer Body */}
        <div className="coco-scrollbar flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Sample Prompt Chip */}
          <div>
            <button
              type="button"
              data-testid="cc-ai-sample-btn"
              onClick={handleSampleClick}
              className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-violet-500/30 bg-violet-500/10 px-3 py-1.5 text-left text-xs font-medium text-violet-700 transition hover:bg-violet-500/18 dark:text-violet-200"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{copy.aiSampleChip}</span>
            </button>
          </div>

          {/* Prompt Input */}
          <div className="space-y-2">
            <textarea
              data-testid="cc-ai-input"
              rows={3}
              value={prompt}
              onChange={(e) => onPromptChange(e.target.value)}
              placeholder={copy.aiInputPlaceholder}
              aria-label={copy.aiDrawerTitle}
              className="w-full resize-y rounded-xl border border-[var(--coco-border)] bg-[var(--coco-surface-elevated)] px-3.5 py-2.5 text-sm outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/25"
            />

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[var(--coco-text-muted)]">
                {copy.aiRetrievedHeading(retrievedHits.length)}
              </span>

              <button
                type="button"
                data-testid="cc-ai-generate-btn"
                onClick={() => void handleGenerate()}
                disabled={!isGenerating && !prompt.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:from-violet-500 hover:to-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isGenerating ? (
                  <>
                    <Square className="h-3.5 w-3.5" />
                    {copy.aiCancelBtn}
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    {copy.aiGenerateBtn}
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Grounded Local Context Preview */}
          <div className="rounded-xl border border-[var(--coco-border)] bg-[var(--coco-surface-elevated)] p-3">
            {retrievedHits.length === 0 ? (
              <p className="text-xs text-[var(--coco-text-muted)]">
                {copy.aiNoRetrievedDocs}
              </p>
            ) : (
              <ul className="space-y-1.5">
                {retrievedHits.map((hit, idx) => (
                  <li
                    key={hit.doc.id}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onInspectCitedDoc(hit.doc.id)}
                      className="flex min-w-0 items-center gap-2 text-left hover:text-violet-600 dark:hover:text-violet-300"
                    >
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-violet-500/15 text-[10px] font-bold text-violet-700 dark:text-violet-200">
                        {idx + 1}
                      </span>
                      <span className="truncate font-medium">{hit.doc.title}</span>
                    </button>
                    <SourceBadge
                      sourceId={hit.doc.sourceId}
                      connectors={connectors}
                      locale={locale}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Error / Connection Required Banner */}
          {errorMessage && (
            <div
              data-testid="cc-ai-error"
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-3 text-xs text-rose-700 dark:text-rose-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="leading-relaxed">{errorMessage}</div>
            </div>
          )}

          {/* Streaming Indicator */}
          {isGenerating && (
            <div className="rounded-xl border border-violet-500/30 bg-violet-500/5 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-violet-700 dark:text-violet-200">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{copy.aiGeneratingBtn}</span>
              </div>
              {streamingText && (
                <pre className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap break-words font-mono text-[11px] text-[var(--coco-text-muted)]">
                  {streamingText}
                </pre>
              )}
            </div>
          )}

          {/* Structured Grounded Answer Card */}
          {brief && (
            <div className="space-y-3.5 rounded-2xl border border-violet-500/30 bg-[var(--coco-surface-elevated)] p-4 shadow-xs">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[10px] font-semibold tracking-wider text-violet-600 uppercase dark:text-violet-300">
                    {copy.aiAnswerHeading}
                  </div>
                  <h3 className="mt-0.5 text-base font-bold leading-snug">
                    {brief.title}
                  </h3>
                </div>
              </div>

              <p className="whitespace-pre-wrap text-sm leading-relaxed">
                {renderTextWithCitations(brief.answer, brief, onInspectCitedDoc)}
              </p>

              {brief.keyPoints.length > 0 && (
                <div className="space-y-1.5 border-t border-[var(--coco-border)] pt-3">
                  <div className="text-[11px] font-semibold text-[var(--coco-text-muted)]">
                    {copy.aiKeyPointsHeading}
                  </div>
                  <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed">
                    {brief.keyPoints.map((pt, idx) => (
                      <li key={`kp-${idx}`}>
                        {renderTextWithCitations(pt, brief, onInspectCitedDoc)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {brief.citations.length > 0 && (
                <div className="space-y-1.5 border-t border-[var(--coco-border)] pt-3">
                  <div className="text-[11px] font-semibold text-[var(--coco-text-muted)]">
                    {copy.aiCitationsHeading}
                  </div>
                  <div className="space-y-1.5">
                    {brief.citations.map((citation) => (
                      <button
                        key={citation.docId}
                        type="button"
                        onClick={() => onInspectCitedDoc(citation.docId)}
                        className="flex w-full items-center justify-between gap-2 rounded-lg border border-[var(--coco-border)] bg-[var(--coco-surface)] px-2.5 py-1.5 text-left text-xs transition hover:border-violet-500/40"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-violet-600 text-[10px] font-bold text-white">
                            {citation.index}
                          </span>
                          <span className="truncate font-medium">{citation.title}</span>
                        </span>
                        <SourceBadge
                          sourceId={citation.sourceId}
                          connectors={connectors}
                          locale={locale}
                        />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--coco-border)] pt-3">
                <button
                  type="button"
                  data-testid="cc-ai-save-btn"
                  onClick={handleSaveBrief}
                  disabled={isSaved}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold shadow-xs transition ${
                    isSaved
                      ? 'border border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-200'
                      : 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white hover:from-violet-500 hover:to-indigo-500'
                  }`}
                >
                  {isSaved ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      {copy.aiSavedBriefBtn}
                    </>
                  ) : (
                    <>
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      {copy.aiSaveBriefBtn}
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* In-Product AI Notice Footer */}
        <div className="border-t border-[var(--coco-border)] px-5 py-2.5 text-[11px] text-[var(--coco-text-muted)]">
          {copy.aiNotice}
        </div>
      </aside>
    </div>
  );
}
