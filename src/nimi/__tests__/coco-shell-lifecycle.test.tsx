import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { NimiAppSessionSnapshot, NimiShellElement } from '@nimiplatform/app-shell';
import { App } from '../../App';
import { streamAnswerSynthesis } from '../answer-synthesizer';
import {
  advanceAccountEpoch,
  createPassiveNimiLifecycleController,
  getAccountEpoch,
} from '../runtime';

function createFakeShell(initial: NimiAppSessionSnapshot): {
  shell: NimiShellElement;
  emit: (next: NimiAppSessionSnapshot) => void;
} {
  const target = new EventTarget();
  let current = initial;
  const shell = {
    get snapshot() {
      return current;
    },
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
  } as unknown as NimiShellElement;
  return {
    shell,
    emit: (next) => {
      current = next;
      target.dispatchEvent(new Event('nimi:state-change'));
    },
  };
}

function makeSnapshot(overrides: Partial<NimiAppSessionSnapshot> = {}): NimiAppSessionSnapshot {
  return {
    identity: { status: 'signed-in', viewKey: 'view-coco-a' },
    revoked: false,
    view: { viewKey: 'view-coco-a', scope: { signal: new AbortController().signal } as never },
    ...overrides,
  } as unknown as NimiAppSessionSnapshot;
}

describe('Coco AI App Shell 0.28.0 lifecycle & honest disconnected startup', () => {
  it('preserves state on transient disconnect (view === null) and clears + advances epoch on account switch/revocation', () => {
    const { shell, emit } = createFakeShell(makeSnapshot());
    const onTransientDisconnect = vi.fn();
    const onAccountSessionCleared = vi.fn();
    const before = getAccountEpoch();

    const ctrl = createPassiveNimiLifecycleController({
      shell,
      onTransientDisconnect,
      onAccountSessionCleared,
    });

    emit(makeSnapshot({ view: null, revoked: false }));
    expect(onTransientDisconnect).toHaveBeenCalledTimes(1);
    expect(onAccountSessionCleared).not.toHaveBeenCalled();
    expect(getAccountEpoch()).toBe(before);

    emit(
      makeSnapshot({
        identity: { status: 'signed-in', viewKey: 'view-coco-b' } as never,
        view: { viewKey: 'view-coco-b', scope: { signal: new AbortController().signal } as never },
      }),
    );
    expect(onAccountSessionCleared).toHaveBeenCalledWith('account-switch');
    expect(getAccountEpoch()).toBe(before + 1);

    emit(makeSnapshot({ revoked: true, view: null }));
    expect(onAccountSessionCleared).toHaveBeenCalledWith('revoked');
    expect(ctrl.isRevocationLatched()).toBe(true);
    expect(getAccountEpoch()).toBe(before + 2);
    ctrl.dispose();
  });

  it('guards AI Answer Synthesizer async write-backs with monotonic accountEpoch', async () => {
    const res = await streamAnswerSynthesis({
      question: 'Summarize findings',
      hits: [
        {
          id: '1',
          title: 'Runbook',
          summary: 'Details',
          url: 'https://wiki.example.org/doc',
          category: 'Ops',
          sourceId: 'ds-1',
          sourceName: 'Wiki',
          sourceType: 'confluence',
          score: 5,
          updated: null,
          owner: null,
        },
      ],
      requireRuntimeFn: async () => {
        advanceAccountEpoch();
        return {
          ok: true,
          scope: {
            signal: new AbortController().signal,
            client: { ai: { text: { streamTurn: vi.fn() } } },
          },
        } as never;
      },
    });
    expect(res.status).toBe('canceled');
  });

  it('boots into an honest disconnected state with ZERO fake local connectors or seeded documents', async () => {
    window.cocoNimiHost = {
      getConnection: vi.fn().mockResolvedValue(null),
      getReconnectHint: vi.fn().mockResolvedValue(null),
      testConnection: vi.fn(),
      saveConnection: vi.fn(),
      openDocumentUrl: vi.fn(),
      disconnect: vi.fn(),
    };
    render(<App />);
    expect(await screen.findByText(/Connect Coco Server/i)).toBeInTheDocument();
    expect(screen.queryByText(/BM25/i)).not.toBeInTheDocument();
  });
});
