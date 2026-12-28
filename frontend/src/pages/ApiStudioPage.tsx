import React, { useEffect, useState } from 'react';
import { Code2, Copy, KeyRound, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Input, PageLoader, StatusBanner, Surface } from '@/components/ui/Primitives';
import { apiRequest } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

export const ApiStudioPage: React.FC = () => {
  const [keys, setKeys] = useState<any[]>([]);
  const [logs, setLogs] = useState<any>({ items: [], rate_limit: {} });
  const [keyName, setKeyName] = useState('');
  const [newKeyValue, setNewKeyValue] = useState('');
  const [snippetTab, setSnippetTab] = useState<'curl' | 'python' | 'ts'>('curl');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  const loadAll = async () => {
    const [kRes, lRes] = await Promise.all([
      apiRequest('/developer/keys'),
      apiRequest('/developer/logs'),
    ]);
    setKeys(kRes.items);
    setLogs(lRes);
  };

  useEffect(() => {
    loadAll()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const createKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError('');
    try {
      const res = await apiRequest('/developer/keys', {
        method: 'POST',
        body: JSON.stringify({ name: keyName, scopes: ['execute', 'read'] }),
      });
      setNewKeyValue(res.api_key);
      setKeyName('');
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  };

  const revokeKey = async (id: string) => {
    await apiRequest(`/developer/keys/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const snippets = {
    curl: `curl -X POST http://localhost:8000/api/v1/sessions/execute \\
  -H "Authorization: Bearer ob_live_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"prompt":"Explain CAP theorem trade-offs.","models":[{"provider_id":"openai","model_id":"gpt-4o-mini"}]}'`,
    python: `import httpx

resp = httpx.post(
    "http://localhost:8000/api/v1/sessions/execute",
    headers={"Authorization": "Bearer ob_live_YOUR_KEY"},
    json={
        "prompt": "Explain CAP theorem trade-offs.",
        "models": [{"provider_id": "openai", "model_id": "gpt-4o-mini"}],
    },
)
print(resp.json())`,
    ts: `const res = await fetch("http://localhost:8000/api/v1/sessions/execute", {
  method: "POST",
  headers: {
    "Authorization": "Bearer ob_live_YOUR_KEY",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    prompt: "Explain CAP theorem trade-offs.",
    models: [{ provider_id: "openai", model_id: "gpt-4o-mini" }],
  }),
});
const data = await res.json();`,
  };

  if (loading) return <PageLoader label="Loading developer API studio..." />;

  return (
    <div className="space-y-5">
      {error && <StatusBanner tone="error">{error}</StatusBanner>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-6 space-y-5">
          <Surface className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-semibold text-sm text-ink flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-signal" /> Workspace API Keys
              </h3>
              <Badge tone="neutral">
                Limit: {logs.rate_limit?.requests_per_minute || 120}/min
              </Badge>
            </div>
            <form onSubmit={createKey} className="flex gap-2">
              <Input required value={keyName} onChange={(e) => setKeyName(e.target.value)} placeholder="Key label (e.g. CI Benchmark Runner)" />
              <Button type="submit" loading={creating}><Plus className="w-3.5 h-3.5" /> Create</Button>
            </form>

            {newKeyValue && (
              <StatusBanner tone="warning" title="Copy your API key now — it will never be shown again">
                <div className="mt-2 flex items-center gap-2">
                  <code className="flex-1 p-2 rounded bg-canvas border border-line font-mono text-[11px] break-all text-signal">
                    {newKeyValue}
                  </code>
                  <Button size="sm" variant="secondary" onClick={() => navigator.clipboard.writeText(newKeyValue)}>
                    <Copy className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </StatusBanner>
            )}

            <div className="divide-y divide-line">
              {keys.length === 0 ? (
                <div className="py-6 text-center text-xs text-ink-subtle">No API keys created yet.</div>
              ) : (
                keys.map((k) => (
                  <div key={k.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-ink flex items-center gap-2">
                        <span>{k.name}</span>
                        <Badge tone={k.is_active ? 'verified' : 'conflict'}>{k.is_active ? 'active' : 'revoked'}</Badge>
                      </div>
                      <div className="text-[11px] font-mono text-ink-subtle mt-0.5">
                        {k.key_prefix}_•••• · {k.request_count} reqs · Last used: {formatDateTime(k.last_used_at)}
                      </div>
                    </div>
                    {k.is_active && (
                      <Button size="sm" variant="danger" onClick={() => revokeKey(k.id)}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>
                ))
              )}
            </div>
          </Surface>

          <Surface className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-semibold text-sm text-ink flex items-center gap-2">
                <Code2 className="w-4 h-4 text-signal" /> Integration Quickstart
              </h3>
              <a href="http://localhost:8000/docs" target="_blank" rel="noreferrer" className="text-xs text-signal hover:underline">
                Interactive OpenAPI Docs →
              </a>
            </div>
            <div className="flex gap-1.5">
              {(['curl', 'python', 'ts'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setSnippetTab(t)}
                  className={`px-3 py-1 rounded text-xs font-mono uppercase ${
                    snippetTab === t ? 'bg-cta text-cta-fg font-semibold' : 'bg-panel text-ink-muted hover:text-ink'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            <pre className="p-4 rounded-xl bg-slate-950 text-slate-200 text-xs font-mono overflow-x-auto leading-relaxed">
              {snippets[snippetTab]}
            </pre>
          </Surface>
        </div>

        <Surface className="lg:col-span-6 overflow-x-auto">
          <div className="px-5 py-3.5 border-b border-line">
            <h3 className="font-display font-semibold text-sm text-ink">API Request History</h3>
            <p className="text-xs text-ink-muted">Logged calls authenticated via Developer API keys</p>
          </div>
          {logs.items.length === 0 ? (
            <div className="p-10 text-center text-xs text-ink-subtle">
              No API-key requests logged yet. Call any endpoint with your{' '}
              <code className="px-1.5 py-0.5 rounded bg-elevated font-mono text-[11px] text-signal">ob_live_</code>{' '}
              key to inspect logs here.
            </div>
          ) : (
            <table className="w-full text-xs text-left font-mono">
              <thead className="bg-panel border-b border-line text-[10px] uppercase text-ink-subtle">
                <tr>
                  <th className="px-4 py-2.5">Method</th>
                  <th className="px-3 py-2.5">Path</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Latency</th>
                  <th className="px-3 py-2.5">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {logs.items.map((l: any) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2.5 text-signal">{l.method}</td>
                    <td className="px-3 py-2.5 text-ink">{l.path}</td>
                    <td className="px-3 py-2.5">
                      <Badge tone={l.status_code < 400 ? 'verified' : 'conflict'}>{l.status_code}</Badge>
                    </td>
                    <td className="px-3 py-2.5 text-ink-muted">{l.latency_ms} ms</td>
                    <td className="px-3 py-2.5 text-ink-subtle">{formatDateTime(l.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Surface>
      </div>
    </div>
  );
};
