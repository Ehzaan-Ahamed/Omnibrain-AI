import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Search, Settings } from 'lucide-react';
import { Badge, Button, Input, PageLoader, Select, StatusBanner, Surface } from '@/components/ui/Primitives';
import { apiRequest } from '@/lib/api';
import type { ProviderInfo } from '@/types/api';
import { formatContext, formatLatency, providerColor } from '@/lib/utils';

export const ModelsPage: React.FC = () => {
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [search, setSearch] = useState('');
  const [filterProvider, setFilterProvider] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<{ providers: ProviderInfo[] }>('/providers')
      .then((res) => setProviders(res.providers))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <PageLoader label="Loading model intelligence registry..." />;
  if (error) return <StatusBanner tone="error">{error}</StatusBanner>;

  const rows = providers.flatMap((p) =>
    p.models.map((m) => ({ ...m, providerName: p.name, docsUrl: p.docs_url, healthStatus: p.health_status }))
  ).filter((m) => {
    if (filterProvider !== 'all' && m.provider_id !== filterProvider) return false;
    if (filterStatus === 'configured' && !m.configured) return false;
    if (filterStatus === 'unconfigured' && m.configured) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        m.display_name.toLowerCase().includes(q) ||
        m.model_id.toLowerCase().includes(q) ||
        m.providerName.toLowerCase().includes(q) ||
        m.capabilities.some((c) => c.toLowerCase().includes(q))
      );
    }
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-ink">Model Intelligence Center</h2>
          <p className="text-xs text-ink-muted">
            Verified catalog metadata paired with actual workspace availability, latency, and benchmark records.
          </p>
        </div>
        <Link to="/settings">
          <Button size="sm" variant="secondary"><Settings className="w-3.5 h-3.5" /> Configure Providers</Button>
        </Link>
      </div>

      <StatusBanner tone="info">
        Pricing figures reflect reference provider list rates only (marked <em>Unverified</em> where dynamic, such as OpenRouter).
        Observed latency and benchmark accuracy populate exclusively from your executed workspace runs.
      </StatusBanner>

      <Surface className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-ink-subtle absolute left-3 top-3" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search models, capabilities..." className="pl-9" />
        </div>
        <Select value={filterProvider} onChange={(e) => setFilterProvider(e.target.value)}>
          <option value="all">All Providers ({providers.length})</option>
          {providers.map((p) => <option key={p.provider_id} value={p.provider_id}>{p.name}</option>)}
        </Select>
        <Select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
          <option value="all">All Availability States</option>
          <option value="configured">Configured (Key Ready)</option>
          <option value="unconfigured">Missing Credentials</option>
        </Select>
      </Surface>

      <Surface className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-panel border-b border-line font-mono text-[10px] uppercase text-ink-subtle">
            <tr>
              <th className="px-4 py-3">Model</th>
              <th className="px-3 py-3">Provider</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3">Context</th>
              <th className="px-3 py-3">Ref. In / Out ($/1M)</th>
              <th className="px-3 py-3">Observed Latency</th>
              <th className="px-3 py-3">Benchmark Avg</th>
              <th className="px-3 py-3">Capabilities</th>
              <th className="px-3 py-3">Docs</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((m) => (
              <tr key={`${m.provider_id}:${m.model_id}`} className="hover:bg-panel/40">
                <td className="px-4 py-3">
                  <div className="font-medium text-ink">{m.display_name}</div>
                  <div className="font-mono text-[10px] text-ink-subtle">{m.model_id}</div>
                </td>
                <td className="px-3 py-3">
                  <span className="inline-flex items-center gap-1.5 text-ink-muted">
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: providerColor(m.provider_id) }} />
                    {m.providerName}
                  </span>
                </td>
                <td className="px-3 py-3">
                  <Badge tone={m.configured ? 'verified' : 'caution'}>
                    {m.configured ? 'Configured' : 'No Key'}
                  </Badge>
                </td>
                <td className="px-3 py-3 font-mono">{formatContext(m.context_window)}</td>
                <td className="px-3 py-3 font-mono">
                  {m.input_cost_per_1m !== null && m.output_cost_per_1m !== null
                    ? `$${m.input_cost_per_1m.toFixed(2)} / $${m.output_cost_per_1m.toFixed(2)}`
                    : <span className="text-ink-subtle">Dynamic</span>}
                </td>
                <td className="px-3 py-3 font-mono">
                  {m.observed_avg_latency_ms ? `${formatLatency(m.observed_avg_latency_ms)} (${m.observed_calls})` : '—'}
                </td>
                <td className="px-3 py-3 font-mono text-signal">
                  {m.benchmark_avg_score !== null && m.benchmark_avg_score !== undefined
                    ? `${m.benchmark_avg_score}% (${m.benchmark_runs})`
                    : '—'}
                </td>
                <td className="px-3 py-3">
                  <div className="flex flex-wrap gap-1 max-w-[200px]">
                    {m.capabilities.slice(0, 3).map((c) => (
                      <span key={c} className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-panel text-ink-muted">{c}</span>
                    ))}
                  </div>
                </td>
                <td className="px-3 py-3">
                  <a href={m.docsUrl} target="_blank" rel="noreferrer" className="text-signal hover:underline inline-flex items-center gap-1">
                    API <ExternalLink className="w-3 h-3" />
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Surface>
    </div>
  );
};
