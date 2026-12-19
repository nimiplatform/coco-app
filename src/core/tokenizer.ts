import type { DocumentLanguage, HighlightSpan } from './types';

const LATIN_STOP_WORDS = new Set<string>([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'for',
  'from',
  'has',
  'he',
  'in',
  'is',
  'it',
  'its',
  'of',
  'on',
  'or',
  'that',
  'the',
  'to',
  'was',
  'were',
  'will',
  'with',
  'this',
  'these',
  'those',
  'into',
  'their',
  'then',
  'than',
  'but',
  'not',
]);

const CJK_STOP_CHARS = new Set<string>([
  '的',
  '了',
  '和',
  '是',
  '在',
  '有',
  '与',
  '及',
  '等',
  '也',
  '就',
  '都',
  '而',
  '被',
  '把',
  '让',
  '给',
  '对',
  '于',
  '中',
]);

// CJK Unified Ideographs, Extension A, Hiragana, Katakana
const CJK_CHAR_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff]/u;
const SEGMENT_RE =
  /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff]+|[a-zA-Z0-9]+(?:[._'/-][a-zA-Z0-9]+)*/gu;

/**
 * Splits camelCase, snake_case, kebab-case, and dot-separated technical tokens
 * while preserving the full identifier when useful (e.g., `bm25Score` -> `bm25score`, `bm25`, `score`).
 */
function expandLatinSegment(raw: string): string[] {
  const result: string[] = [];
  const lowerFull = raw.toLowerCase();

  // Split on non-alphanumeric separators first
  const parts = raw.split(/[._'/-]+/u).filter(Boolean);
  for (const part of parts) {
    // Split camelCase / digit-to-uppercase boundaries: e.g. `bm25Score` -> `bm25`, `Score`
    const subParts = part
      .replace(/([a-z0-9])([A-Z])/gu, '$1 $2')
      .replace(/([A-Z]+)([A-Z][a-z])/gu, '$1 $2')
      .split(/\s+/u)
      .filter(Boolean);

    for (const sub of subParts) {
      const normalized = sub.toLowerCase();
      if (normalized.length >= 2 && !LATIN_STOP_WORDS.has(normalized)) {
        result.push(normalized);
      } else if (/^\d+$/u.test(normalized) && normalized.length >= 2) {
        result.push(normalized);
      }
    }
  }

  // Keep hyphenated/dotted compound if compact and meaningful (e.g. `tf-idf`, `fts5`, `v2`)
  const compact = lowerFull.replace(/[^a-z0-9]/gu, '');
  if (
    compact.length >= 2 &&
    compact.length <= 32 &&
    !LATIN_STOP_WORDS.has(compact) &&
    !result.includes(compact)
  ) {
    result.push(compact);
  }

  return result;
}

/**
 * Tokenizes a contiguous CJK run using overlapping bigrams plus informative unigrams.
 * Bigrams capture compound semantics (`语义检索` -> `语义`, `义检`, `检索`) while unigrams
 * ensure single-character queries and partial compound lookups still match accurately.
 */
function expandCjkRun(run: string): string[] {
  const chars = Array.from(run);
  const tokens: string[] = [];

  if (chars.length === 1) {
    const ch = chars[0];
    if (ch && !CJK_STOP_CHARS.has(ch)) {
      tokens.push(ch);
    }
    return tokens;
  }

  for (let i = 0; i < chars.length - 1; i += 1) {
    const a = chars[i];
    const b = chars[i + 1];
    if (!a || !b) continue;
    const bigram = `${a}${b}`;
    if (!(CJK_STOP_CHARS.has(a) && CJK_STOP_CHARS.has(b))) {
      tokens.push(bigram);
    }
  }

  for (const ch of chars) {
    if (!CJK_STOP_CHARS.has(ch)) {
      tokens.push(ch);
    }
  }

  return tokens;
}

/**
 * Bilingual CJK + Latin tokenizer for indexing document fields.
 * Preserves duplicate occurrences so BM25 and TF-IDF term frequencies are accurate.
 */
export function tokenize(text: string): string[] {
  if (!text) return [];
  const normalized = text.normalize('NFKC');
  const tokens: string[] = [];
  const matches = normalized.match(SEGMENT_RE);
  if (!matches) return [];

  for (const segment of matches) {
    if (CJK_CHAR_RE.test(segment)) {
      tokens.push(...expandCjkRun(segment));
    } else {
      tokens.push(...expandLatinSegment(segment));
    }
  }

  return tokens;
}

/**
 * Tokenizes a user search query and deduplicates query terms while preserving
 * informative Latin terms and CJK bigrams/unigrams.
 */
export function tokenizeQuery(query: string): string[] {
  const rawTokens = tokenize(query);
  if (rawTokens.length > 0) {
    return Array.from(new Set(rawTokens));
  }

  // Fallback for single-character or stop-word-only queries
  const trimmed = query.normalize('NFKC').trim().toLowerCase();
  if (!trimmed) return [];
  const fallback = trimmed
    .split(/\s+/u)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  return Array.from(new Set(fallback));
}

/**
 * Extracts raw non-empty query terms (phrases / words / CJK chunks) for visual highlighting.
 */
export function extractHighlightTerms(query: string): string[] {
  const trimmed = query.normalize('NFKC').trim();
  if (!trimmed) return [];

  const terms = new Set<string>();
  const segments = trimmed.match(SEGMENT_RE) ?? [];
  for (const seg of segments) {
    if (CJK_CHAR_RE.test(seg)) {
      terms.add(seg);
      const chars = Array.from(seg);
      for (let i = 0; i < chars.length - 1; i += 1) {
        const bg = `${chars[i]}${chars[i + 1]}`;
        if (bg.length === 2) terms.add(bg);
      }
      if (chars.length === 1 && chars[0]) {
        terms.add(chars[0]);
      }
    } else {
      const lower = seg.toLowerCase();
      if (lower.length >= 2 && !LATIN_STOP_WORDS.has(lower)) {
        terms.add(lower);
      }
      for (const expanded of expandLatinSegment(seg)) {
        if (expanded.length >= 2) {
          terms.add(expanded);
        }
      }
    }
  }

  if (terms.size === 0 && trimmed.length > 0) {
    terms.add(trimmed.toLowerCase());
  }

  // Longer terms first so highlighting prefers full phrases over sub-tokens
  return Array.from(terms).sort((a, b) => b.length - a.length);
}

/**
 * Finds merged, non-overlapping highlight character ranges `[start, end)` in `text`
 * matching any of `terms` (case-insensitive).
 */
export function extractHighlightSpans(
  text: string,
  terms: readonly string[],
): HighlightSpan[] {
  if (!text || terms.length === 0) return [];
  const lowerText = text.toLowerCase();
  const rawSpans: HighlightSpan[] = [];

  for (const term of terms) {
    const needle = term.toLowerCase();
    if (!needle) continue;
    let offset = 0;
    while (offset < lowerText.length) {
      const idx = lowerText.indexOf(needle, offset);
      if (idx === -1) break;
      rawSpans.push({ start: idx, end: idx + needle.length });
      offset = idx + Math.max(1, needle.length);
    }
  }

  if (rawSpans.length === 0) return [];

  rawSpans.sort((a, b) => (a.start !== b.start ? a.start - b.start : b.end - a.end));
  const merged: HighlightSpan[] = [];
  for (const span of rawSpans) {
    const prev = merged[merged.length - 1];
    if (!prev || span.start > prev.end) {
      merged.push(span);
    } else if (span.end > prev.end) {
      merged[merged.length - 1] = { start: prev.start, end: span.end };
    }
  }

  return merged;
}

/**
 * Classifies text language as `'en'`, `'zh'`, or `'mixed'` based on CJK vs Latin counts.
 */
export function detectLanguage(text: string): DocumentLanguage {
  let cjkCount = 0;
  let latinCount = 0;
  for (const ch of text) {
    if (CJK_CHAR_RE.test(ch)) {
      cjkCount += 1;
    } else if (/[a-zA-Z]/u.test(ch)) {
      latinCount += 1;
    }
  }
  if (cjkCount === 0) return 'en';
  if (latinCount === 0) return 'zh';
  const ratio = cjkCount / (cjkCount + latinCount);
  if (ratio >= 0.65) return 'zh';
  if (ratio <= 0.12) return 'en';
  return 'mixed';
}
