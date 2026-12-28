import React, { useEffect, useState } from 'react';
import { Compass, Sparkles } from 'lucide-react';
import { Badge, Button, Input, Select, StatusBanner, Surface } from '@/components/ui/Primitives';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { loadDraft, saveDraft } from '@/lib/workspaceState';
import { formatContext, providerColor } from '@/lib/utils';

export const RouterPage: React.FC = () => {
  const { user } = useAuth();
  const saved = loadDraft(user?.id, 'router', {
    taskCategory: 'coding',
    priority: 'balanced' as 'quality' | 'cost' | 'latency' | 'balanced',
    maxCost: '',
    minContext: '',
    requireConfigured: false,
  });
  const [taskCategory, setTaskCategory] = useState(saved.taskCategory);
  const [priority, setPriority] = useState<'quality' | 'cost' | 'latency' | 'balanced'>(saved.priority);
  const [maxCost, setMaxCost] = useState(saved.maxCost);
  const [minContext, setMinContext] = useState(saved.minContext);
  const [requireConfigured, setRequireConfigured] = useState(saved.requireConfigured);
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const runRouter = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/router/recommend', {
        method: 'POST',
        body: JSON.stringify({
          task_category: taskCategory,
          priority,
          max_cost_per_1m_output: maxCost ? Number(maxCost) : null,
          min_context_window: minContext ? Number(minContext) : null,
          require_configured: requireConfigured,
        }),
      });
      setResult(res);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    saveDraft(user?.id, 'router', { taskCategory, priority, maxCost, minContext, requireConfigured });
  }, [user?.id, taskCategory, priority, maxCost, minContext, requireConfigured]);

  useEffect(() => {
    runRouter();
  }, []);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left: Constraint Configurator */}
      <Surface className="lg:col-span-4 p-5 space-y-4">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-wider text-signal">Routing Engine</div>
          <h2 className="font-display text-lg font-semibold text-ink">Model Selection Criteria</h2>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-ink-muted mb-1">Task Category</label>
            <Select value={taskCategory} onChange={(e) => setTaskCategory(e.target.value)}>
              <option value="coding">Coding &amp; Engineering</option>
              <option value="reasoning">Deep Reasoning</option>
              <option value="research">Research &amp; Synthesis</option>
              <option value="summarization">Summarization</option>
              <option value="math">Mathematics</option>
              <option value="analysis">Analysis</option>
              <option value="general">General Assistance</option>
            </Select>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-muted mb-1">Optimization Priority</label>
            <div className="grid grid-cols-2 gap-2">
              {(['balanced', 'quality', 'cost', 'latency'] as const).map((p) => (
                <button
                  type="button"
                  key={p}
                  onClick={() => setPriority(p)}
                  className={`py-2 px-3 rounded-lg text-xs font-mono capitalize border transition-colors ${
                    priority === p
                      ? 'bg-signal/15 border-signal/50 text-signal font-semibold'
                      : 'bg-panel border-line text-ink-muted hover:text-ink'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-muted mb-1">Max Output Rate ($ / 1M tokens)</label>
            <Input type="number" step="0.5" min="0" value={maxCost} onChange={(e) => setMaxCost(e.target.value)} placeholder="No cap" />
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-muted mb-1">Minimum Context Window (tokens)</label>
            <Input type="number" step="10000" min="0" value={minContext} onChange={(e) => setMinContext(e.target.value)} placeholder="e.g. 100000" />
          </div>

          <label className="flex items-center gap-2 text-xs text-ink-muted cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={requireConfigured}
              onChange={(e) => setRequireConfigured(e.target.checked)}
              className="accent-blue-600"
            />
            Show only providers with configured API keys
          </label>
        </div>

        <Button onClick={runRouter} loading={loading} className="w-full">
          <Compass className="w-4 h-4" /> Compute Recommendations
        </Button>
      </Surface>

      {/* Right: Ranked Explainable Recommendations */}
      <div className="lg:col-span-8 space-y-4">
        {error && <StatusBanner tone="error">{error}</StatusBanner>}
        {result && (
          <>
            <StatusBanner tone={result.has_benchmark_data ? 'success' : 'info'} title="Routing Methodology">
              {result.methodology_note}
            </StatusBanner>

            {result.recommendations.length === 0 ? (
              <Surface className="p-8 text-center text-sm text-ink-muted">
                No models match all specified constraints. Try relaxing cost, context, or configured-key filters.
              </Surface>
            ) : (
              <div className="space-y-3">
                {result.recommendations.map((rec: any, idx: number) => (
                  <Surface key={`${rec.provider_id}:${rec.model_id}`} className={`p-4 ${idx === 0 ? 'border-signal/40 shadow-glow' : ''}`}>
                    <div className="flex flex-wrap items-start justify-between gap-3 mb-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className="w-7 h-7 rounded-lg bg-panel border border-line flex items-center justify-center font-mono text-xs font-semibold text-signal">
                          #{idx + 1}
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: providerColor(rec.provider_id) }} />
                            <span className="font-display font-semibold text-sm text-ink">{rec.display_name}</span>
                            {idx === 0 && (
                              <Badge tone="signal"><Sparkles className="w-3 h-3" /> Top Match</Badge>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-ink-subtle">
                            {rec.provider_id}/{rec.model_id} · Context: {formatContext(rec.context_window)} ·{' '}
                            {rec.output_cost_per_1m !== null ? `$${rec.output_cost_per_1m}/1M out` : 'Dynamic pricing'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone={rec.configured ? 'verified' : 'caution'}>
                          {rec.configured ? 'Ready' : 'No Key'}
                        </Badge>
                        <div className="text-right">
                          <div className="font-mono text-sm font-semibold text-signal">{rec.routing_score}</div>
                          <div className="text-[10px] font-mono text-ink-subtle">fit score</div>
                        </div>
                      </div>
                    </div>

                    <ul className="space-y-1 text-xs text-ink-muted pl-1">
                      {rec.reasons.map((reason: string, i: number) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="text-signal mt-0.5">•</span>
                          <span>{reason}</span>
                        </li>
                      ))}
                    </ul>
                  </Surface>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
