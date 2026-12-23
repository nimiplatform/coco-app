import { useState } from 'react';
import { CheckCircle2, KeyRound, Loader2, Search, Server, ShieldCheck } from 'lucide-react';
import type {
  CocoConnectionInfo,
  CocoConnectionTestResult,
  CocoReconnectHint,
} from '../coco/types';

interface ConnectCocoViewProps {
  readonly reconnectHint: CocoReconnectHint | null;
  readonly onConnected: (profile: CocoConnectionInfo) => void;
}

export function ConnectCocoView({ reconnectHint, onConnected }: ConnectCocoViewProps) {
  const [serverUrl, setServerUrl] = useState(
    reconnectHint?.serverUrl ?? 'http://127.0.0.1:9000',
  );
  const [apiToken, setApiToken] = useState('');
  const [label, setLabel] = useState(reconnectHint?.label ?? '');
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<CocoConnectionTestResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const host = window.cocoNimiHost;

  const handleTest = async () => {
    if (!host) {
      setError('Coco Electron host bridge is unavailable.');
      return;
    }
    setTesting(true);
    setError(null);
    setTestResult(null);
    try {
      const res = await host.testConnection({
        serverUrl: serverUrl.trim(),
        apiToken: apiToken.trim(),
      });
      setTestResult(res);
      if (!res.ok) setError(res.error ?? 'Connection test failed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection test failed.');
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!host) {
      setError('Coco Electron host bridge is unavailable.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await host.saveConnection({
        serverUrl: serverUrl.trim(),
        apiToken: apiToken.trim(),
        label: label.trim() || undefined,
      });
      setApiToken('');
      onConnected(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save Coco Server connection.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10 dark:bg-[#090d16]">
      <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-7 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-600/15 text-sky-600 dark:text-sky-400">
            <Search className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Connect Coco Server
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Native Enterprise Search Companion for self-hosted infinilabs/coco-server
            </p>
          </div>
        </div>

        {reconnectHint && (
          <div className="mt-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
            Re-enter your <code>X-API-TOKEN</code> for <strong>{reconnectHint.serverUrl}</strong> (
            {reconnectHint.reason}).
          </div>
        )}

        <form onSubmit={(e) => void handleSave(e)} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="coco-server-url"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              <Server className="h-3.5 w-3.5" />
              <span>Coco Server URL</span>
            </label>
            <input
              id="coco-server-url"
              type="url"
              required
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder="http://127.0.0.1:9000"
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label
              htmlFor="coco-api-token"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>X-API-TOKEN</span>
            </label>
            <input
              id="coco-api-token"
              type="password"
              required
              autoComplete="off"
              value={apiToken}
              onChange={(e) => setApiToken(e.target.value)}
              placeholder="Enter your coco-server API token"
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label
              htmlFor="coco-label"
              className="text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Server Label (optional)
            </label>
            <input
              id="coco-label"
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Team Easysearch Cluster"
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          {testResult?.ok && (
            <div className="flex items-center gap-2 rounded-xl bg-emerald-500/15 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                Connected (HTTP {testResult.statusCode})
                {testResult.accountName ? ` · ${testResult.accountName}` : ''}
                {typeof testResult.datasourceCount === 'number'
                  ? ` · ${testResult.datasourceCount} datasource(s)`
                  : ''}
              </span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
            >
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={testing || saving || !serverUrl.trim() || !apiToken.trim()}
              onClick={() => void handleTest()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Test Connection</span>
            </button>
            <button
              type="submit"
              disabled={saving || testing || !serverUrl.trim() || !apiToken.trim()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Connect &amp; Encrypt Token</span>
            </button>
          </div>
        </form>

        <div className="mt-5 flex items-start gap-2 rounded-2xl bg-slate-100 p-3 text-[11px] leading-relaxed text-slate-600 dark:bg-slate-800/60 dark:text-slate-400">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>
            <code>X-API-TOKEN</code> is encrypted in OS <code>safeStorage</code> and injected only
            in the Electron main process. The search proxy is strictly read-only (
            <code>/account/profile</code>, <code>/query/_search</code>,{' '}
            <code>/datasource/_search</code>, <code>/assistant/_search</code>).
          </span>
        </div>
      </div>
    </div>
  );
}
