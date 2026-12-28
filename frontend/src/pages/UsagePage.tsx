import React, { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download } from 'lucide-react';
import { Badge, Button, Input, PageLoader, StatusBanner, Surface } from '@/components/ui/Primitives';
import { apiRequest } from '@/lib/api';
import { downloadTextFile, formatCurrency, formatDateTime, formatLatency, formatNumber } from '@/lib/utils';

export const UsagePage: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [tokenLimit, setTokenLimit] = useState(2000000);
  const [costLimit, setCostLimit] = useState(50);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest('/usage/summary')
      .then((res) => {
        setData(res);
        setTokenLimit(res.limits.monthly_token_limit);
        setCostLimit(res.limits.monthly_cost_limit_usd);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const saveLimits = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    try {
      await apiRequest('/usage/limits', {
        method: 'PUT',
        body: JSON.stringify({
          monthly_token_limit: tokenLimit,
          monthly_cost_limit_usd: costLimit,
          alert_threshold_pct: 80,
        }),
      });
      setMsg('Usage budget limits updated.');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const exportCsv = () => {
    if (!data?.recent) return;
    const header = 'timestamp,feature,provider,model,status,input_tokens,output_tokens,total_tokens,latency_ms,estimated_cost_usd';
    const rows = data.recent.map((r: any) =>
      [r.created_at, r.feature, r.provider_id, r.model_id, r.status, r.input_tokens, r.output_tokens, r.total_tokens, r.latency_ms ?? '', r.estimated_cost_usd ?? ''].join(',')
    );
    downloadTextFile('omnibrain-usage-report.csv', [header, ...rows].join('\n'), 'text/csv');
  };

  if (loading) return <PageLoader label="Loading usage and billing telemetry..." />;
  if (error) return <StatusBanner tone="error">{error}</StatusBanner>;

  const pctTokens = Math.min(100, Math.round((data.totals.total_tokens / Math.max(1, tokenLimit)) * 100));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-ink">Usage &amp; Billing Governance</h2>
          <p className="text-xs text-ink-muted">{data.totals.billing_note}</p>
        </div>
        <Button size="sm" variant="secondary" onClick={exportCsv}>
          <Download className="w-3.5 h-3.5" /> Export CSV Report
        </Button>
      </div>

      {msg && <StatusBanner tone="success">{msg}</StatusBanner>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Surface className="p-4">
          <div className="text-[11px] font-mono uppercase text-ink-subtle">Total Requests</div>
          <div className="text-2xl font-display font-semibold text-ink mt-1">{formatNumber(data.totals.requests)}</div>
        </Surface>
        <Surface className="p-4">
          <div className="text-[11px] font-mono uppercase text-ink-subtle">Input Tokens</div>
          <div className="text-2xl font-display font-semibold text-ink mt-1">{formatNumber(data.totals.input_tokens)}</div>
        </Surface>
        <Surface className="p-4">
          <div className="text-[11px] font-mono uppercase text-ink-subtle">Output Tokens</div>
          <div className="text-2xl font-display font-semibold text-ink mt-1">{formatNumber(data.totals.output_tokens)}</div>
        </Surface>
        <Surface className="p-4">
          <div className="text-[11px] font-mono uppercase text-ink-subtle">Est. Reference Cost</div>
          <div className="text-2xl font-display font-semibold text-signal mt-1">{formatCurrency(data.totals.estimated_cost_usd)}</div>
        </Surface>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Surface className="lg:col-span-7 p-5 space-y-4">
          <h3 className="font-display font-semibold text-sm text-ink">Tokens by Provider</h3>
          {data.by_provider.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-ink-subtle border border-dashed border-line rounded-lg">
              No consumption records yet.
            </div>
          ) : (
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.by_provider}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(100,116,139,0.18)" />
                  <XAxis dataKey="provider_id" tick={{ fill: '#6b7280', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#6b7280', fontSize: 11 }} />
                  <Tooltip contentStyle={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-strong)', borderRadius: 8, fontSize: 12, color: 'var(--text-ink)' }} />
                  <Bar dataKey="tokens" fill="#2563eb" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Surface>

        <Surface className="lg:col-span-5 p-5 space-y-4">
          <h3 className="font-display font-semibold text-sm text-ink">Workspace Budget Thresholds</h3>
          <div>
            <div className="flex justify-between text-xs font-mono text-ink-muted mb-1">
              <span>Token Utilization</span>
              <span>{pctTokens}%</span>
            </div>
            <div className="h-2 rounded-full bg-panel overflow-hidden">
              <div className="h-full bg-signal transition-all" style={{ width: `${pctTokens}%` }} />
            </div>
          </div>
          <form onSubmit={saveLimits} className="space-y-3">
            <div>
              <label className="block text-xs text-ink-muted mb-1">Monthly Token Limit</label>
              <Input type="number" value={tokenLimit} onChange={(e) => setTokenLimit(Number(e.target.value))} />
            </div>
            <div>
              <label className="block text-xs text-ink-muted mb-1">Monthly Cost Alert (USD)</label>
              <Input type="number" step="1" value={costLimit} onChange={(e) => setCostLimit(Number(e.target.value))} />
            </div>
            <Button type="submit" loading={saving} size="sm" className="w-full">Save Limits</Button>
          </form>
        </Surface>
      </div>

      <Surface className="overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-line text-sm font-display font-semibold text-ink">
          Recent Usage Ledger
        </div>
        <table className="w-full text-xs text-left font-mono">
          <thead className="bg-panel border-b border-line text-[10px] uppercase text-ink-subtle">
            <tr>
              <th className="px-4 py-2.5">Time</th>
              <th className="px-3 py-2.5">Feature</th>
              <th className="px-3 py-2.5">Provider / Model</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5">Tokens</th>
              <th className="px-3 py-2.5">Latency</th>
              <th className="px-3 py-2.5">Est. Cost</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data.recent.map((r: any) => (
              <tr key={r.id}>
                <td className="px-4 py-2.5 text-ink-subtle">{formatDateTime(r.created_at)}</td>
                <td className="px-3 py-2.5">{r.feature}</td>
                <td className="px-3 py-2.5 text-ink">{r.provider_id}/{r.model_id}</td>
                <td className="px-3 py-2.5">
                  <Badge tone={r.status === 'completed' ? 'verified' : r.status === 'unconfigured' ? 'caution' : 'conflict'}>{r.status}</Badge>
                </td>
                <td className="px-3 py-2.5">{formatNumber(r.total_tokens)}</td>
                <td className="px-3 py-2.5">{formatLatency(r.latency_ms)}</td>
                <td className="px-3 py-2.5">{formatCurrency(r.estimated_cost_usd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Surface>
    </div>
  );
};
