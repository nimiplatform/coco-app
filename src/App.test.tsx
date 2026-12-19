import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SEED_DOCUMENTS } from '@/core/seed-data';
import * as runtimeModule from '@/nimi/runtime';
import { App } from './App';

describe('Coco AI App end-to-end interactions', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('renders offline Spotlight workspace with zero forced login cards and switches EN/ZH cleanly', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByTestId('cc-nav-search')).toBeInTheDocument();
    expect(screen.getByTestId('cc-nav-sources')).toBeInTheDocument();
    expect(screen.getByTestId('cc-open-ai-btn')).toBeInTheDocument();
    expect(screen.getByTestId('cc-doc-count')).toHaveTextContent(
      `${SEED_DOCUMENTS.length} docs`,
    );
    expect(screen.queryByTestId('cc-ai-drawer')).not.toBeInTheDocument();

    // Toggle to Chinese UI
    await user.click(screen.getByRole('button', { name: 'Switch to Chinese' }));
    expect(screen.getByTestId('cc-nav-search')).toHaveTextContent('聚合搜索');
    expect(screen.getByTestId('cc-nav-sources')).toHaveTextContent('数据源与索引');
    expect(screen.getByTestId('cc-doc-count')).toHaveTextContent(
      `${SEED_DOCUMENTS.length} 篇文档`,
    );
  });

  it('supports bilingual Spotlight search, keyboard navigation, and Quick-Add document persistence', async () => {
    const user = userEvent.setup();
    render(<App />);

    const searchInput = screen.getByRole('searchbox', { name: 'Spotlight Search' });
    await user.type(searchInput, '混合检索');

    // Preview heading combines highlighted <mark>混合检索</mark> with surrounding text
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(
      '双语混合检索与中文分词设计笔记',
    );
    expect(screen.getAllByText('混合检索').length).toBeGreaterThan(0);

    // Keyboard roving navigation
    fireEvent.keyDown(searchInput, { key: 'ArrowDown' });
    fireEvent.keyDown(searchInput, { key: 'ArrowUp' });
    fireEvent.keyDown(searchInput, { key: 'Enter' });

    // Quick-Add a new local document and verify cc-doc-count increments
    await user.click(screen.getByRole('button', { name: /Add Doc/i }));
    await user.type(screen.getByLabelText('Title'), 'Custom Quantum Search Memo');
    await user.type(screen.getByLabelText('Tags (comma-separated)'), 'quantum, memo');
    await user.type(
      screen.getByLabelText('Content'),
      'Unique local memo indexed immediately into BM25 + TF-IDF.',
    );
    await user.click(screen.getByRole('button', { name: /Add to Index/i }));

    expect(screen.getByTestId('cc-doc-count')).toHaveTextContent(
      `${SEED_DOCUMENTS.length + 1} docs`,
    );
  });

  it('toggles connectors in Connectors & Index and excludes paused sources from Spotlight search', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByTestId('cc-nav-sources'));
    expect(screen.getByText('Per-Source Index Distribution')).toBeInTheDocument();
    expect(screen.getByText('Index Portability (.coco-index.json)')).toBeInTheDocument();

    const notesSwitch = screen.getByRole('switch', { name: /Local Notes/i });
    expect(notesSwitch).toHaveAttribute('aria-checked', 'true');
    await user.click(notesSwitch);
    expect(notesSwitch).toHaveAttribute('aria-checked', 'false');

    // Return to Spotlight search and confirm Local Notes doc is excluded
    await user.click(screen.getByTestId('cc-nav-search'));
    const searchInput = screen.getByRole('searchbox', { name: 'Spotlight Search' });
    await user.type(searchInput, 'Spotlight Command-Lens Keyboard Ergonomics');
    expect(
      screen.queryByRole('heading', { name: 'Spotlight Command-Lens Keyboard Ergonomics' }),
    ).not.toBeInTheDocument();
  });

  it('opens on-demand AI Synthesizer drawer, surfaces error when disconnected, and saves synthesized brief when connected', async () => {
    const user = userEvent.setup();

    // 1. Disconnected path -> cc-ai-error must appear cleanly
    const requireSpy = vi
      .spyOn(runtimeModule, 'requireNimiRuntime')
      .mockResolvedValueOnce({
        ok: false,
        reason: 'disconnected',
        reasonCode: runtimeModule.NIMI_CONNECTION_REQUIRED_REASON_CODE,
        prompted: true,
        slotId: 'search_synthesizer',
      } as unknown as runtimeModule.NimiRequireRuntimeResult);

    render(<App />);
    await user.click(screen.getByTestId('cc-open-ai-btn'));

    const drawer = screen.getByTestId('cc-ai-drawer');
    expect(drawer).toBeInTheDocument();
    expect(
      drawer.querySelector('nimi-model-pill[slot-id="search_synthesizer"]'),
    ).not.toBeNull();

    await user.click(screen.getByTestId('cc-ai-sample-btn'));
    expect((screen.getByTestId('cc-ai-input') as HTMLTextAreaElement).value.length).toBeGreaterThan(20);

    await user.click(screen.getByTestId('cc-ai-generate-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('cc-ai-error')).toBeInTheDocument();
    });
    expect(screen.getByTestId('cc-ai-error')).toHaveTextContent(/Nimi PC/i);

    // 2. Connected path -> renders cited brief & 1-click Save Research Brief increments cc-doc-count
    const controller = new AbortController();
    const jsonBrief = JSON.stringify({
      title: 'Synthesized Hybrid Search Architecture Brief',
      answer:
        'Combining BM25 with TF-IDF cosine scoring improves bilingual recall [1] while preserving local-first data sovereignty [2].',
      keyPoints: ['Weighted fields keep titles prominent [1].'],
      citedIndices: [1, 2],
      tags: ['bm25', 'privacy'],
    });

    requireSpy.mockResolvedValueOnce({
      ok: true,
      scope: {
        signal: controller.signal,
        client: {
          ai: {
            text: {
              streamTurn: async () => ({
                cancel: async () => undefined,
                async *[Symbol.asyncIterator]() {
                  yield {
                    type: 'delta',
                    sequence: '1',
                    traceId: 'trace-ok',
                    itemIndex: 0,
                    text: `\`\`\`json\n${jsonBrief}\n\`\`\``,
                  };
                  yield {
                    type: 'completed',
                    sequence: '2',
                    traceId: 'trace-ok',
                    finishReason: 'stop',
                  };
                },
              }),
            },
          },
        },
      },
    } as unknown as runtimeModule.NimiRequireRuntimeResult);

    await user.click(screen.getByTestId('cc-ai-generate-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('cc-ai-save-btn')).toBeInTheDocument();
    });
    expect(
      screen.getByText('Synthesized Hybrid Search Architecture Brief'),
    ).toBeInTheDocument();

    await user.click(screen.getByTestId('cc-ai-save-btn'));
    expect(screen.getByTestId('cc-doc-count')).toHaveTextContent(
      `${SEED_DOCUMENTS.length + 1} docs`,
    );
  });
});
