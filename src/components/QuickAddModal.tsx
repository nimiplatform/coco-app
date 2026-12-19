import { useState, type FormEvent } from 'react';
import { Plus, X } from 'lucide-react';
import { getConnectorName, type CocoCopy } from '@/core/i18n';
import { detectLanguage } from '@/core/tokenizer';
import type {
  ConnectorSource,
  IndexedDocument,
  Locale,
  SourceId,
} from '@/core/types';

interface QuickAddModalProps {
  readonly open: boolean;
  readonly connectors: readonly ConnectorSource[];
  readonly locale: Locale;
  readonly copy: CocoCopy;
  readonly onClose: () => void;
  readonly onAddDocument: (doc: IndexedDocument) => void;
}

export function QuickAddModal({
  open,
  connectors,
  locale,
  copy,
  onClose,
  onAddDocument,
}: QuickAddModalProps) {
  const [title, setTitle] = useState('');
  const [sourceId, setSourceId] = useState<SourceId>('local-notes');
  const [tagsRaw, setTagsRaw] = useState('');
  const [urlOrPath, setUrlOrPath] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    if (!cleanTitle || !cleanBody) {
      setError(
        locale === 'zh'
          ? '请填写文档标题和正文内容。'
          : 'Please enter both a title and document content.',
      );
      return;
    }

    const tags = Array.from(
      new Set(
        tagsRaw
          .split(/[,，]/u)
          .map((t) => t.trim().replace(/^#/u, '').toLowerCase())
          .filter(Boolean),
      ),
    ).slice(0, 10);

    const nowIso = new Date().toISOString();
    const loc = urlOrPath.trim();
    const isUrl = /^https?:\/\//iu.test(loc);

    const nextDoc: IndexedDocument = {
      id: `doc-user-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      sourceId,
      title: cleanTitle.slice(0, 180),
      body: cleanBody.slice(0, 40_000),
      tags,
      ...(loc ? (isUrl ? { url: loc } : { path: loc }) : {}),
      language: detectLanguage(`${cleanTitle} ${cleanBody}`),
      author: locale === 'zh' ? '手动录入' : 'Manual Entry',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    onAddDocument(nextDoc);
    setTitle('');
    setTagsRaw('');
    setUrlOrPath('');
    setBody('');
    setError(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="coco-quick-add-title"
    >
      <div className="coco-surface w-full max-w-xl rounded-2xl border shadow-2xl">
        <div className="flex items-start justify-between border-b border-[var(--coco-border)] px-5 py-4">
          <div>
            <h2 id="coco-quick-add-title" className="text-base font-semibold">
              {copy.quickAddTitle}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--coco-text-muted)]">
              {copy.quickAddSubtitle}
            </p>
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

        <form onSubmit={handleSubmit} className="space-y-3.5 px-5 py-4">
          {error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="cc-add-title" className="block text-xs font-medium">
              {copy.fieldTitle}
            </label>
            <input
              id="cc-add-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={copy.fieldTitlePlaceholder}
              className="mt-1 w-full rounded-xl border border-[var(--coco-border)] bg-[var(--coco-surface-elevated)] px-3 py-2 text-sm outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/25"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="cc-add-source" className="block text-xs font-medium">
                {copy.fieldSource}
              </label>
              <select
                id="cc-add-source"
                value={sourceId}
                onChange={(e) => setSourceId(e.target.value as SourceId)}
                className="mt-1 w-full rounded-xl border border-[var(--coco-border)] bg-[var(--coco-surface-elevated)] px-3 py-2 text-sm outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/25"
              >
                {connectors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {getConnectorName(c, locale)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="cc-add-tags" className="block text-xs font-medium">
                {copy.fieldTags}
              </label>
              <input
                id="cc-add-tags"
                type="text"
                value={tagsRaw}
                onChange={(e) => setTagsRaw(e.target.value)}
                placeholder={copy.fieldTagsPlaceholder}
                className="mt-1 w-full rounded-xl border border-[var(--coco-border)] bg-[var(--coco-surface-elevated)] px-3 py-2 text-sm outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/25"
              />
            </div>
          </div>

          <div>
            <label htmlFor="cc-add-location" className="block text-xs font-medium">
              {copy.fieldUrlOrPath}
            </label>
            <input
              id="cc-add-location"
              type="text"
              value={urlOrPath}
              onChange={(e) => setUrlOrPath(e.target.value)}
              placeholder={copy.fieldUrlOrPathPlaceholder}
              className="mt-1 w-full rounded-xl border border-[var(--coco-border)] bg-[var(--coco-surface-elevated)] px-3 py-2 text-sm outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/25"
            />
          </div>

          <div>
            <label htmlFor="cc-add-body" className="block text-xs font-medium">
              {copy.fieldBody}
            </label>
            <textarea
              id="cc-add-body"
              rows={5}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={copy.fieldBodyPlaceholder}
              className="mt-1 w-full resize-y rounded-xl border border-[var(--coco-border)] bg-[var(--coco-surface-elevated)] px-3 py-2 text-sm outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/25"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--coco-border)] px-3.5 py-2 text-xs font-medium text-[var(--coco-text-muted)] transition hover:bg-[var(--coco-surface-subtle)]"
            >
              {copy.cancelBtn}
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:from-violet-500 hover:to-indigo-500"
            >
              <Plus className="h-3.5 w-3.5" />
              {copy.saveDocBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
