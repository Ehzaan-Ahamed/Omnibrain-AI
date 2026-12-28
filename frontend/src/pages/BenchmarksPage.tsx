import React, { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { FlaskConical, Play, Trash2, Upload } from 'lucide-react';
import { Badge, Button, EmptyState, Input, PageLoader, Select, StatusBanner, Surface, Textarea } from '@/components/ui/Primitives';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { loadDraft, saveDraft } from '@/lib/workspaceState';
import type { BenchmarkDataset, BenchmarkExperiment, ModelSelection, ProviderInfo } from '@/types/api';
import { formatCurrency, formatDateTime, formatLatency } from '@/lib/utils';

const SAMPLE_JSON = `[
  {
    "prompt": "What is the derivative of x^3? Respond with only the algebraic expression.",
    "expected_answer": "3x^2",
    "evaluation_type": "contains",
    "domain": "math"
  },
  {
    "prompt": "Return valid JSON with keys status and code for HTTP OK.",
    "expected_answer": "{\\"status\\": \\"ok\\", \\"code\\": 200}",
    "evaluation_type": "json_schema",
    "domain": "coding"
  }
]`;

export const BenchmarksPage: React.FC = () => {
  const { user } = useAuth();
  const saved = loadDraft(user?.id, 'benchmarks', {
    dsName: '',
    dsDomain: 'general',
    dsFmt: 'json' as 'json' | 'csv',
    dsRaw: '',
    runName: '',
    runDatasetId: '',
    runModels: [] as ModelSelection[],
    activeExpId: null as string | null,
  });
  const [datasets, setDatasets] = useState<BenchmarkDataset[]>([]);
  const [experiments, setExperiments] = useState<BenchmarkExperiment[]>([]);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [activeExp, setActiveExp] = useState<BenchmarkExperiment | null>(null);

  const [dsName, setDsName] = useState(saved.dsName);
  const [dsDomain, setDsDomain] = useState(saved.dsDomain);
  const [dsFmt, setDsFmt] = useState<'json' | 'csv'>(saved.dsFmt);
  const [dsRaw, setDsRaw] = useState(saved.dsRaw);

  const [runName, setRunName] = useState(saved.runName);
  const [runDatasetId, setRunDatasetId] = useState(saved.runDatasetId);
  const [runModels, setRunModels] = useState<ModelSelection[]>(saved.runModels);

  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadAll = async () => {
    const [dRes, eRes, pRes] = await Promise.all([
      apiRequest<{ items: BenchmarkDataset[] }>('/benchmarks/datasets'),
      apiRequest<{ items: BenchmarkExperiment[] }>('/benchmarks/experiments'),
      apiRequest<{ providers: ProviderInfo[] }>('/providers'),
    ]);
    setDatasets(dRes.items);
    setExperiments(eRes.items);
    setProviders(pRes.providers);
    if (!runDatasetId && dRes.items[0]) setRunDatasetId(dRes.items[0].id);
    if (runModels.length === 0) {
      const cfg = pRes.providers
        .filter((p) => p.configured && p.models[0])
        .slice(0, 2)
        .map((p) => ({ provider_id: p.provider_id, model_id: p.models[0].model_id }));
      setRunModels(cfg.length ? cfg : [{ provider_id: 'openai', model_id: 'gpt-4o-mini' }]);
    }
    const expTarget =
      (saved.activeExpId && eRes.items.some((e) => e.id === saved.activeExpId) ? saved.activeExpId : null) ||
      eRes.items[0]?.id;
    if (expTarget && !activeExp) {
      const full = await apiRequest<BenchmarkExperiment>(`/benchmarks/experiments/${expTarget}`);
      setActiveExp(full);
    }
  };

  useEffect(() => {
    saveDraft(user?.id, 'benchmarks', {
      dsName,
      dsDomain,
      dsFmt,
      dsRaw,
      runName,
      runDatasetId,
      runModels,
      activeExpId: activeExp?.id || null,
    });
  }, [user?.id, dsName, dsDomain, dsFmt, dsRaw, runName, runDatasetId, runModels, activeExp?.id]);

  useEffect(() => {
    loadAll()
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.name.toLowerCase().endsWith('.csv')) setDsFmt('csv');
    else setDsFmt('json');
    const reader = new FileReader();
    reader.onload = () => setDsRaw(String(reader.result || ''));
    reader.readAsText(file);
  };

  const uploadDataset = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploading(true);
    setError('');
    setMessage('');
    try {
      await apiRequest('/benchmarks/datasets', {
        method: 'POST',
        body: JSON.stringify({
          name: dsName,
          domain: dsDomain,
          source_format: dsFmt,
          raw_content: dsRaw,
        }),
      });
      setDsName('');
      setDsRaw('');
      setMessage('Benchmark dataset validated and persisted.');
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const runExperiment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!runDatasetId || runModels.length === 0) return;
    setRunning(true);
    setError('');
    setMessage('');
    try {
      const created = await apiRequest<BenchmarkExperiment>('/benchmarks/experiments/run', {
        method: 'POST',
        body: JSON.stringify({
          name: runName || `Run ${new Date().toLocaleTimeString()}`,
          dataset_id: runDatasetId,
          models: runModels,
          temperature: 0,
        }),
      });
      const full = await apiRequest<BenchmarkExperiment>(`/benchmarks/experiments/${created.id}`);
      setActiveExp(full);
      setRunName('');
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setRunning(false);
    }
  };

  const toggleModel = (pid: string, mid: string) => {
    const on = runModels.some((m) => m.provider_id === pid && m.model_id === mid);
    if (on) setRunModels((p) => p.filter((m) => !(m.provider_id === pid && m.model_id === mid)));
    else if (runModels.length < 6) setRunModels((p) => [...p, { provider_id: pid, model_id: mid }]);
  };

  const deleteDataset = async (id: string) => {
    await apiRequest(`/benchmarks/datasets/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  if (loading) return <PageLoader label="Loading benchmark laboratory..." />;

  const chartData = activeExp
    ? Object.values(activeExp.summary_by_model || {}).map((s) => ({
        model: s.model_label,
        avg_score: s.avg_score ?? 0,
        latency_ms: s.avg_latency_ms ?? 0,
      }))
    : [];

  return (
    <div className="space-y-5">
      {error && <StatusBanner tone="error">{error}</StatusBanner>}
      {message && <StatusBanner tone="success">{message}</StatusBanner>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Dataset Creation & Execution */}
        <div className="lg:col-span-5 space-y-5">
          <Surface className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-semibold text-sm text-ink">Upload Benchmark Dataset</h3>
              <button
                type="button"
                onClick={() => { setDsFmt('json'); setDsRaw(SAMPLE_JSON); setDsName('Starter Math & JSON Check'); }}
                className="text-[11px] font-mono text-signal hover:underline"
              >
                Load sample template
              </button>
            </div>
            <form onSubmit={uploadDataset} className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <Input required value={dsName} onChange={(e) => setDsName(e.target.value)} placeholder="Dataset name" />
                <Select value={dsDomain} onChange={(e) => setDsDomain(e.target.value)}>
                  <option value="general">Domain: general</option>
                  <option value="coding">Domain: coding</option>
                  <option value="math">Domain: math</option>
                  <option value="reasoning">Domain: reasoning</option>
                  <option value="research">Domain: research</option>
                </Select>
              </div>
              <div className="flex items-center gap-2">
                <Select value={dsFmt} onChange={(e) => setDsFmt(e.target.value as 'json' | 'csv')} className="w-32">
                  <option value="json">JSON</option>
                  <option value="csv">CSV</option>
                </Select>
                <label className="flex-1 h-10 px-3 rounded-lg bg-panel border border-dashed border-line-strong text-xs text-ink-muted flex items-center gap-2 cursor-pointer hover:border-signal/60">
                  <Upload className="w-3.5 h-3.5 text-signal" /> Choose CSV / JSON file
                  <input type="file" accept=".json,.csv" onChange={handleFile} className="hidden" />
                </label>
              </div>
              <Textarea
                rows={5}
                required
                value={dsRaw}
                onChange={(e) => setDsRaw(e.target.value)}
                placeholder='[{"prompt": "...", "expected_answer": "...", "evaluation_type": "exact|contains|numeric|json_schema"}]'
                className="font-mono text-xs"
              />
              <Button type="submit" loading={uploading} size="sm" className="w-full">
                Validate &amp; Save Dataset
              </Button>
            </form>
          </Surface>

          <Surface className="p-5 space-y-4">
            <h3 className="font-display font-semibold text-sm text-ink">Execute Reproducible Benchmark</h3>
            <form onSubmit={runExperiment} className="space-y-3">
              <Input value={runName} onChange={(e) => setRunName(e.target.value)} placeholder="Experiment name (e.g. Q1 Coding Suite)" />
              <Select value={runDatasetId} onChange={(e) => setRunDatasetId(e.target.value)} required>
                <option value="">Select dataset...</option>
                {datasets.map((d) => (
                  <option key={d.id} value={d.id}>{d.name} ({d.case_count} cases · {d.domain})</option>
                ))}
              </Select>
              <div className="flex flex-wrap gap-1.5">
                {providers.flatMap((p) =>
                  p.models.slice(0, 2).map((m) => {
                    const on = runModels.some((r) => r.provider_id === p.provider_id && r.model_id === m.model_id);
                    return (
                      <button
                        type="button"
                        key={`${p.provider_id}:${m.model_id}`}
                        onClick={() => toggleModel(p.provider_id, m.model_id)}
                        className={`px-2 py-1 rounded text-[11px] font-mono border ${
                          on ? 'bg-signal/15 border-signal/50 text-signal' : 'bg-panel border-line text-ink-muted'
                        }`}
                      >
                        {m.display_name}
                      </button>
                    );
                  })
                )}
              </div>
              <Button type="submit" loading={running} disabled={!runDatasetId || runModels.length === 0} className="w-full">
                <Play className="w-3.5 h-3.5" /> Run Benchmark Experiment
              </Button>
            </form>

            {datasets.length > 0 && (
              <div className="pt-3 border-t border-line space-y-2">
                <div className="text-[10px] font-mono uppercase tracking-wider text-ink-subtle">Stored Datasets</div>
                {datasets.map((d) => (
                  <div key={d.id} className="flex items-center justify-between text-xs p-2 rounded bg-panel border border-line">
                    <div className="min-w-0">
                      <div className="font-medium text-ink truncate">{d.name}</div>
                      <div className="text-[10px] font-mono text-ink-subtle">{d.case_count} cases · {d.source_format}</div>
                    </div>
                    <button onClick={() => deleteDataset(d.id)} className="text-ink-subtle hover:text-conflict p-1">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Surface>
        </div>

        {/* Right: Experiment History & Results */}
        <div className="lg:col-span-7 space-y-5">
          <Surface className="p-4">
            <div className="text-[11px] font-mono uppercase tracking-wider text-ink-subtle mb-2.5">Experiment History</div>
            {experiments.length === 0 ? (
              <EmptyState
                icon={<FlaskConical className="w-5 h-5" />}
                title="No benchmark runs recorded"
                description="Upload a CSV/JSON ground-truth dataset and execute models to compare real accuracy, latency, and cost."
              />
            ) : (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {experiments.map((exp) => (
                  <button
                    key={exp.id}
                    onClick={async () => setActiveExp(await apiRequest<BenchmarkExperiment>(`/benchmarks/experiments/${exp.id}`))}
                    className={`shrink-0 text-left px-3.5 py-2.5 rounded-lg border transition-colors ${
                      activeExp?.id === exp.id
                        ? 'bg-signal/12 border-signal/40'
                        : 'bg-panel border-line hover:border-line-strong'
                    }`}
                  >
                    <div className="text-xs font-medium text-ink">{exp.name}</div>
                    <div className="text-[10px] font-mono text-ink-subtle mt-0.5">
                      {exp.status} · {formatDateTime(exp.created_at)}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </Surface>

          {activeExp && (
            <>
              <Surface className="p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display font-semibold text-base text-ink">{activeExp.name}</h3>
                    <div className="text-[11px] font-mono text-ink-subtle">
                      Dataset: {activeExp.config_snapshot?.dataset_name} · temp {activeExp.config_snapshot?.temperature}
                    </div>
                  </div>
                  <Badge tone={activeExp.status === 'completed' ? 'verified' : activeExp.status === 'partial' ? 'caution' : 'conflict'}>
                    {activeExp.status}
                  </Badge>
                </div>

                {chartData.length > 0 && (
                  <div className="h-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(100,116,139,0.18)" />
                        <XAxis dataKey="model" tick={{ fill: '#6b7280', fontSize: 11 }} />
                        <YAxis domain={[0, 100]} tick={{ fill: '#6b7280', fontSize: 11 }} />
                        <Tooltip contentStyle={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-strong)', borderRadius: 8, fontSize: 12, color: 'var(--text-ink)' }} />
                        <Bar dataKey="avg_score" name="Avg Ground-Truth Score" fill="#2563eb" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-panel border-y border-line font-mono text-[10px] uppercase text-ink-subtle">
                      <tr>
                        <th className="px-3 py-2">Model</th>
                        <th className="px-3 py-2">Completed</th>
                        <th className="px-3 py-2">Avg Score</th>
                        <th className="px-3 py-2">Pass Rate</th>
                        <th className="px-3 py-2">Latency</th>
                        <th className="px-3 py-2">Est. Cost</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line font-mono">
                      {Object.values(activeExp.summary_by_model || {}).map((s) => (
                        <tr key={`${s.provider_id}:${s.model_id}`}>
                          <td className="px-3 py-2 font-sans font-medium text-ink">{s.model_label}</td>
                          <td className="px-3 py-2">{s.completed}/{s.total_cases}</td>
                          <td className="px-3 py-2 text-signal">{s.avg_score !== null ? `${s.avg_score}%` : '—'}</td>
                          <td className="px-3 py-2">{s.pass_rate !== null ? `${s.pass_rate}%` : '—'}</td>
                          <td className="px-3 py-2">{formatLatency(s.avg_latency_ms)}</td>
                          <td className="px-3 py-2">{formatCurrency(s.total_cost_usd)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Surface>

              {activeExp.results && activeExp.results.length > 0 && (
                <Surface className="overflow-x-auto">
                  <div className="px-4 py-3 border-b border-line text-xs font-display font-semibold text-ink">
                    Per-Case Audit Results ({activeExp.results.length})
                  </div>
                  <table className="w-full text-xs text-left">
                    <thead className="bg-panel border-b border-line font-mono text-[10px] uppercase text-ink-subtle">
                      <tr>
                        <th className="px-3 py-2">Model</th>
                        <th className="px-3 py-2">Prompt</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Score</th>
                        <th className="px-3 py-2">Method</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {activeExp.results.slice(0, 40).map((r) => (
                        <tr key={r.id}>
                          <td className="px-3 py-2 font-mono text-ink whitespace-nowrap">{r.model_id}</td>
                          <td className="px-3 py-2 text-ink-muted max-w-xs truncate">{r.prompt}</td>
                          <td className="px-3 py-2">
                            <Badge tone={r.status === 'completed' ? 'verified' : 'conflict'}>{r.status}</Badge>
                          </td>
                          <td className="px-3 py-2 font-mono">{r.score ?? '—'}</td>
                          <td className="px-3 py-2 font-mono text-ink-subtle">{r.evaluation_method}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Surface>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
