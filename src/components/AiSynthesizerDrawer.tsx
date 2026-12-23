import { useEffect, useRef, useState } from 'react';
import { Loader2, Sparkles, Square, Wand2, X } from 'lucide-react';
import type { CocoSearchDocument } from '../coco/types';
import {
  streamAnswerSynthesis,
  SYNTHESIZER_SAFETY_NOTICE,
} from '../nimi/answer-synthesizer';
import { SLOT_SEARCH_SYNTHESIZER } from '../nimi/runtime';

interface AiSynthesizerDrawerProps {
  readonly query: string;
  readonly hits: readonly CocoSearchDocument[];
  readonly serverOrigin: string | null;
  readonly onClose: () => void;
}

export function AiSynthesizerDrawer({
  query,
  hits,
  serverOrigin,
  onClose,
}: AiSynthesizerDrawerProps) {
  const [question, setQuestion] = useState(
    query ? `Synthesize key findings for "${query}" with inline citations.` : '',
  );
  const [streaming, setStreaming] = useState(false);
  const [output, setOutput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const handleSynthesize = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStreaming(true);
    setError(null);
    setOutput('');

    const res = await streamAnswerSynthesis({
      question,
      hits,
      serverOrigin,
      signal: controller.signal,
      onDelta: (_chunk, fullText) => setOutput(fullText),
    });

    if (abortRef.current === controller) abortRef.current = null;
    setStreaming(false);
    if (res.status === 'completed') setOutput(res.text);
    else if (res.status === 'failed') setError(res.message);
  };

  return (
    <aside
      aria-label="Nimi AI Federated Answer Synthesizer"
      className="fixed inset-y-0 right-0 z-30 flex w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <h2 className="text-sm font-bold">AI Answer Synthesizer</h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Grounded strictly in {hits.length} live coco-server hit(s).
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close AI Answer Synthesizer"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2 dark:border-slate-800 dark:bg-slate-950/60">
        <span className="text-[11px] font-medium text-slate-500">Model</span>
        <nimi-model-pill slot-id={SLOT_SEARCH_SYNTHESIZER}></nimi-model-pill>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        <div className="rounded-2xl border border-sky-500/30 bg-sky-500/10 p-3 text-[11px] leading-relaxed text-sky-900 dark:text-sky-200">
          {SYNTHESIZER_SAFETY_NOTICE}
        </div>

        <textarea
          rows={3}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask a question over the live retrieved enterprise hits…"
          className="w-full rounded-2xl border border-slate-300 bg-slate-50 p-3 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-950"
        />

        <div className="flex gap-2">
          <button
            type="button"
            disabled={streaming || hits.length === 0}
            onClick={() => void handleSynthesize()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
          >
            {streaming ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
            <span>{streaming ? 'Synthesizing…' : 'Synthesize Answer'}</span>
          </button>
          {streaming && (
            <button
              type="button"
              onClick={() => {
                abortRef.current?.abort();
                setStreaming(false);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold dark:border-slate-700"
            >
              <Square className="h-3 w-3" />
              <span>Stop</span>
            </button>
          )}
        </div>

        {error && (
          <div className="rounded-xl bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {output && (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed whitespace-pre-wrap dark:border-slate-800 dark:bg-slate-950">
            {output}
          </div>
        )}
      </div>
    </aside>
  );
}
