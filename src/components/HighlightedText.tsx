import type { HighlightSpan } from '@/core/types';

export function HighlightedText({
  text,
  spans,
  className,
}: {
  readonly text: string;
  readonly spans: readonly HighlightSpan[];
  readonly className?: string;
}) {
  if (!spans.length) {
    return <span className={className}>{text}</span>;
  }

  const parts: Array<{ readonly text: string; readonly highlighted: boolean; readonly key: number }> = [];
  let cursor = 0;

  for (const span of spans) {
    if (span.start > cursor) {
      parts.push({
        text: text.slice(cursor, span.start),
        highlighted: false,
        key: cursor,
      });
    }
    const clampedEnd = Math.min(text.length, span.end);
    if (clampedEnd > span.start) {
      parts.push({
        text: text.slice(span.start, clampedEnd),
        highlighted: true,
        key: span.start,
      });
      cursor = clampedEnd;
    }
  }

  if (cursor < text.length) {
    parts.push({
      text: text.slice(cursor),
      highlighted: false,
      key: cursor,
    });
  }

  return (
    <span className={className}>
      {parts.map((part) =>
        part.highlighted ? (
          <mark key={`m-${part.key}`} className="coco-mark">
            {part.text}
          </mark>
        ) : (
          <span key={`t-${part.key}`}>{part.text}</span>
        ),
      )}
    </span>
  );
}
