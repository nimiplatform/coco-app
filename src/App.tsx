import { useCallback, useEffect, useState } from 'react';
import { fetchCocoWorkspaceOverview } from './coco/api';
import type {
  CocoConnectionInfo,
  CocoReconnectHint,
  CocoSearchDocument,
  CocoWorkspaceOverview,
} from './coco/types';
import { AiSynthesizerDrawer } from './components/AiSynthesizerDrawer';
import { CocoSearchDashboard } from './components/CocoSearchDashboard';
import { ConnectCocoView } from './components/ConnectCocoView';
import { createPassiveNimiLifecycleController } from './nimi/runtime';

export function App() {
  const [connection, setConnection] = useState<CocoConnectionInfo | null>(null);
  const [reconnectHint, setReconnectHint] = useState<CocoReconnectHint | null>(null);
  const [overview, setOverview] = useState<CocoWorkspaceOverview | null>(null);
  const [booting, setBooting] = useState(true);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [aiDrawer, setAiDrawer] = useState<{
    open: boolean;
    query: string;
    hits: readonly CocoSearchDocument[];
  }>({ open: false, query: '', hits: [] });

  const refreshOverview = useCallback(async (conn: CocoConnectionInfo) => {
    setLoadingOverview(true);
    setOverviewError(null);
    try {
      const next = await fetchCocoWorkspaceOverview(conn.proxyBaseUrl);
      setOverview(next);
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : 'Failed to load Coco Server metadata.');
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    const lifecycle = createPassiveNimiLifecycleController({
      onAccountSessionCleared: () => {
        setAiDrawer({ open: false, query: '', hits: [] });
        setConnection(null);
        setOverview(null);
      },
    });
    return () => lifecycle.dispose();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const host = window.cocoNimiHost;
    if (!host) {
      setBooting(false);
      return;
    }
    void Promise.all([host.getConnection(), host.getReconnectHint()])
      .then(([conn, hint]) => {
        if (cancelled) return;
        setConnection(conn);
        setReconnectHint(hint);
        if (conn) void refreshOverview(conn);
      })
      .finally(() => {
        if (!cancelled) setBooting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshOverview]);

  const handleDisconnect = async () => {
    await window.cocoNimiHost?.disconnect();
    setConnection(null);
    setOverview(null);
    setAiDrawer({ open: false, query: '', hits: [] });
  };

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-xs text-slate-500 dark:bg-[#090d16]">
        Loading Coco AI Companion…
      </div>
    );
  }

  if (!connection) {
    return (
      <ConnectCocoView
        reconnectHint={reconnectHint}
        onConnected={(profile) => {
          setConnection(profile);
          setReconnectHint(null);
          void refreshOverview(profile);
        }}
      />
    );
  }

  return (
    <>
      <CocoSearchDashboard
        connection={connection}
        overview={overview}
        loadingOverview={loadingOverview}
        overviewError={overviewError}
        onRefreshOverview={async () => {
          await refreshOverview(connection);
        }}
        onDisconnect={handleDisconnect}
        onOpenSynthesizer={(query, hits) => setAiDrawer({ open: true, query, hits })}
      />
      {aiDrawer.open && (
        <AiSynthesizerDrawer
          query={aiDrawer.query}
          hits={aiDrawer.hits}
          serverOrigin={connection.serverOrigin}
          onClose={() => setAiDrawer((prev) => ({ ...prev, open: false }))}
        />
      )}
    </>
  );
}

export default App;
