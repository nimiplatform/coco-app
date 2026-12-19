import {
  Bookmark,
  BookOpen,
  Code2,
  FileText,
  StickyNote,
} from 'lucide-react';
import type { ConnectorSource, Locale, SourceId } from '@/core/types';
import { getConnectorName } from '@/core/i18n';

export function CocoBrandMark({ className = 'h-8 w-8' }: { readonly className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id="cocoBrandBg" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#9333ea" />
          <stop offset="52%" stopColor="#6d28d9" />
          <stop offset="100%" stopColor="#4338ca" />
        </linearGradient>
        <linearGradient id="cocoBrandRing" x1="16" y1="14" x2="46" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#e879f9" />
          <stop offset="55%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#67e8f9" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="56" height="56" rx="16" fill="url(#cocoBrandBg)" />
      <circle cx="29" cy="29" r="14" stroke="url(#cocoBrandRing)" strokeWidth="4.5" />
      <circle cx="29" cy="29" r="5" fill="#ffffff" fillOpacity="0.92" />
      <path d="M39.5 39.5L49 49" stroke="#e0e7ff" strokeWidth="4.5" strokeLinecap="round" />
      <path
        d="M46 15L47.6 18.4L51 20L47.6 21.6L46 25L44.4 21.6L41 20L44.4 18.4L46 15Z"
        fill="#67e8f9"
      />
    </svg>
  );
}

export function SourceIcon({
  sourceId,
  className = 'h-3.5 w-3.5',
}: {
  readonly sourceId: SourceId;
  readonly className?: string;
}) {
  switch (sourceId) {
    case 'local-notes':
      return <StickyNote className={className} />;
    case 'bookmarks':
      return <Bookmark className={className} />;
    case 'code-snippets':
      return <Code2 className={className} />;
    case 'pdf-docs':
      return <FileText className={className} />;
    case 'team-wiki':
      return <BookOpen className={className} />;
  }
}

export function getSourceColorClasses(sourceId: SourceId): {
  readonly badge: string;
  readonly dot: string;
  readonly bar: string;
} {
  switch (sourceId) {
    case 'local-notes':
      return {
        badge:
          'bg-violet-500/12 text-violet-700 dark:bg-violet-500/20 dark:text-violet-200 border-violet-500/25',
        dot: 'bg-violet-500',
        bar: 'from-violet-500 to-purple-600',
      };
    case 'bookmarks':
      return {
        badge:
          'bg-indigo-500/12 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200 border-indigo-500/25',
        dot: 'bg-indigo-500',
        bar: 'from-indigo-500 to-blue-600',
      };
    case 'code-snippets':
      return {
        badge:
          'bg-fuchsia-500/12 text-fuchsia-700 dark:bg-fuchsia-500/20 dark:text-fuchsia-200 border-fuchsia-500/25',
        dot: 'bg-fuchsia-500',
        bar: 'from-fuchsia-500 to-purple-600',
      };
    case 'pdf-docs':
      return {
        badge:
          'bg-cyan-500/12 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-200 border-cyan-500/25',
        dot: 'bg-cyan-500',
        bar: 'from-cyan-500 to-indigo-500',
      };
    case 'team-wiki':
      return {
        badge:
          'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-200 border-emerald-500/25',
        dot: 'bg-emerald-500',
        bar: 'from-emerald-500 to-teal-500',
      };
  }
}

export function SourceBadge({
  sourceId,
  connectors,
  locale,
}: {
  readonly sourceId: SourceId;
  readonly connectors: readonly ConnectorSource[];
  readonly locale: Locale;
}) {
  const connector = connectors.find((c) => c.id === sourceId);
  const label = connector ? getConnectorName(connector, locale) : sourceId;
  const colors = getSourceColorClasses(sourceId);

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${colors.badge}`}
    >
      <SourceIcon sourceId={sourceId} className="h-3 w-3 shrink-0" />
      <span className="truncate">{label}</span>
    </span>
  );
}
