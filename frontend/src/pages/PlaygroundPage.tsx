import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  BookMarked,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  GitCompareArrows,
  Loader2,
  Maximize2,
  Play,
  RotateCcw,
  Scale,
  Settings,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { Badge, Button, Input, PageLoader, Select, StatusBanner, Surface, Textarea } from '@/components/ui/Primitives';
import { Markdown } from '@/components/ui/Markdown';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { clearDraft, loadDraft, saveDraft } from '@/lib/workspaceState';
import type { ModelResponseItem, ModelSelection, ProviderInfo, SessionDetail, SessionSummary } from '@/types/api';
import { downloadTextFile, formatCurrency, formatLatency, formatNumber, providerColor } from '@/lib/utils';

const PLAYGROUND_SCOPE = 'playground';
const TASK_CATEGORIES = ['general', 'reasoning', 'coding', 'research', 'summarization', 'analysis', 'math'];

const PROMPT_TEMPLATES = [
  { label: 'Architecture', category: 'reasoning', color: 'from-indigo-500 to-violet-600', prompt: 'Should a high-write multi-tenant SaaS use PostgreSQL RLS or schema-per-tenant? Compare trade-offs, operational risks, and edge cases.' },
  { label: 'Security Audit', category: 'analysis', color: 'from-rose-500 to-pink-600', prompt: 'Compare JWT stored in localStorage vs HttpOnly cookies for a React + FastAPI app. List attack vectors, mitigations, and recommendations.' },
  { label: 'Rate Limiter', category: 'coding', color: 'from-sky-500 to-blue-600', prompt: 'Design a distributed rate limiter in Redis for a multi-instance API. Compare sliding window vs token bucket and include a valid JSON config example.' },
  { label: 'SQL Tuning', category: 'coding', color: 'from-emerald-500 to-teal-600', prompt: 'A PostgreSQL table with 50M rows has slow pagination queries using OFFSET. Explain keyset pagination, index design, and migration pitfalls.' },
  { label: 'VP Eval Checklist', category: 'summarization', color: 'from-amber-500 to-orange-500', prompt: 'Outline a 5-point evaluation checklist an engineering VP should require before deploying an LLM feature into production.' },
];

interface PlaygroundDraft {
  selected: ModelSelection[];
  title: string;
  prompt: string;
  systemPrompt: string;
  taskCategory: string;
  temperature: number;
  maxTokens: number;
  showParams: boolean;
  lastSessionId: string | null;
}

const DEFAULT_DRAFT: PlaygroundDraft = {
  selected: [],
  title: '',
  prompt: '',
  systemPrompt: '',
  taskCategory: 'reasoning',
  temperature: 0.2,
  maxTokens: 1024,
  showParams: false,
  lastSessionId: null,
};

export const PlaygroundPage: React.FC = () => {
  const { user } = useAuth();
  const initialDraft = loadDraft<PlaygroundDraft>(user?.id, PLAYGROUND_SCOPE, DEFAULT_DRAFT);

  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<ModelSelection[]>(initialDraft.selected);
  const [title, setTitle] = useState(initialDraft.title);
  const [prompt, setPrompt] = useState(initialDraft.prompt);
  const [systemPrompt, setSystemPrompt] = useState(initialDraft.systemPrompt);
  const [taskCategory, setTaskCategory] = useState(initialDraft.taskCategory);
  const [temperature, setTemperature] = useState(initialDraft.temperature);
  const [maxTokens, setMaxTokens] = useState(initialDraft.maxTokens);
  const [showParams, setShowParams] = useState(initialDraft.showParams);
  const [running, setRunning] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [session, setSession] = useState<SessionDetail | null>(null);
  const [lastSessionId, setLastSessionId] = useState<string | null>(initialDraft.lastSessionId);
  const [recentSessions, setRecentSessions] = useState<SessionSummary[]>([]);
  const [showTemplates, setShowTemplates] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedResp, setExpandedResp] = useState<ModelResponseItem | null>(null);
  const [activeProviderFilter, setActiveProviderFilter] = useState('all');
  const [error, setError] = useState('');

  useEffect(() => {
    saveDraft<PlaygroundDraft>(user?.id, PLAYGROUND_SCOPE, {
      selected, title, prompt, systemPrompt, taskCategory, temperature, maxTokens, showParams, lastSessionId,
    });
  }, [user?.id, selected, title, prompt, systemPrompt, taskCategory, temperature, maxTokens, showParams, lastSessionId]);

  useEffect(() => {
    (async () => {
      try {
        const [res, sRes] = await Promise.all([
          apiRequest<{ providers: ProviderInfo[] }>('/providers'),
          apiRequest<{ items: SessionSummary[] }>('/sessions?limit=15'),
        ]);
        setProviders(res.providers);
        setRecentSessions(sRes.items);
        if (initialDraft.selected.length === 0) {
          const cfgModels: ModelSelection[] = [];
          for (const p of res.providers) {
            if (p.configured && p.models[0]) cfgModels.push({ provider_id: p.provider_id, model_id: p.models[0].model_id });
            if (cfgModels.length >= 4) break;
          }
          setSelected(cfgModels.length ? cfgModels : [{ provider_id: 'gemini', model_id: 'gemini-3-flash-preview' }]);
        }
        if (initialDraft.lastSessionId) {
          try {
            setSession(await apiRequest<SessionDetail>(`/sessions/${initialDraft.lastSessionId}`));
          } catch {
            setLastSessionId(null);
          }
        }
      } catch (e: any) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const isSelected = (pid: string, mid: string) =>
    selected.some((s) => s.provider_id === pid && s.model_id === mid);

  const toggleModel = (pid: string, mid: string) => {
    if (isSelected(pid, mid)) setSelected((prev) => prev.filter((s) => !(s.provider_id === pid && s.model_id === mid)));
    else if (selected.length < 8) setSelected((prev) => [...prev, { provider_id: pid, model_id: mid }]);
  };

  const runQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || selected.length === 0) return;
    setError('');
    setRunning(true);
    try {
      const res = await apiRequest<SessionDetail>('/sessions/execute', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim() || undefined,
          prompt: prompt.trim(),
          system_prompt: systemPrompt.trim(),
          task_category: taskCategory,
          models: selected,
          temperature,
          max_tokens: maxTokens,
          save_session: true,
        }),
      });
      setSession(res);
      setLastSessionId(res.id);
      apiRequest<{ items: SessionSummary[] }>('/sessions?limit=15').then((sRes) => setRecentSessions(sRes.items)).catch(() => {});
    } catch (err: any) {
      setError(err.message);
    } finally {
      setRunning(false);
    }
  };

  const resetComposer = () => {
    setTitle('');
    setPrompt('');
    setSystemPrompt('');
    setSession(null);
    setLastSessionId(null);
    setError('');
    clearDraft(user?.id, PLAYGROUND_SCOPE);
  };

  const retryResponse = async (responseId: string) => {
    if (!session) return;
    setRetryingId(responseId);
    try {
      setSession(await apiRequest<SessionDetail>(`/sessions/${session.id}/retry`, {
        method: 'POST',
        body: JSON.stringify({ response_id: responseId }),
      }));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setRetryingId(null);
    }
  };

  const copyResponse = (r: ModelResponseItem) => {
    navigator.clipboard.writeText(r.content);
    setCopiedId(r.id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const exportSessionMd = () => {
    if (!session) return;
    const lines = [`# ${session.title}`, '', `**Task:** ${session.task_category}`, '', `## Prompt`, session.prompt, ''];
    for (const r of session.responses) {
      lines.push(`### ${r.model_label} (${r.status})`);
      lines.push(`- Latency: ${formatLatency(r.latency_ms)} | Tokens: ${formatNumber(r.total_tokens)} | Cost: ${formatCurrency(r.estimated_cost_usd)}`);
      lines.push('', r.status === 'completed' ? r.content : `> Error: ${r.error_message || r.error_code}`, '');
    }
    downloadTextFile(`omnibrain-run-${session.id.slice(0, 8)}.md`, lines.join('\n'), 'text/markdown;charset=utf-8');
  };

  const switchSession = async (id: string) => {
    if (!id) return;
    const d = await apiRequest<SessionDetail>(`/sessions/${id}`);
    setSession(d);
    setLastSessionId(d.id);
    setPrompt(d.prompt);
    setTitle(d.title);
    setTaskCategory(d.task_category);
  };

  if (loading) return <PageLoader label="Loading Multi-Model Studio..." />;

  const visibleProviders = activeProviderFilter === 'all' ? providers : providers.filter((p) => p.provider_id === activeProviderFilter);

  return (
    <div className="space-y-6">
      {/* Studio Header Strip */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <Badge tone="neural" className="mb-2"><Sparkles className="w-3 h-3" /> Concurrent Multi-Model Studio</Badge>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-ink">
            Ask once. Hear from <span className="brand-text-gradient">{selected.length} AI minds</span> together.
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {recentSessions.length > 0 && (
            <Select value={session?.id || ''} onChange={(e) => switchSession(e.target.value)} className="h-9 text-xs w-56">
              <option value="">Jump to saved run...</option>
              {recentSessions.map((rs) => <option key={rs.id} value={rs.id}>{rs.title}</option>)}
            </Select>
          )}
          <Link to="/settings">
            <Button variant="secondary" size="sm"><Settings className="w-3.5 h-3.5" /> API Vault</Button>
          </Link>
        </div>
      </div>

      {/* Horizontal Colorful Model Chip Picker (NO Sidebar!) */}
      <Surface className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveProviderFilter('all')}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all ${
                activeProviderFilter === 'all' ? 'brand-gradient text-white shadow-sm' : 'bg-panel text-ink-muted hover:text-ink'
              }`}
            >
              All Labs ({providers.length})
            </button>
            {providers.map((p) => (
              <button
                type="button"
                key={p.provider_id}
                onClick={() => setActiveProviderFilter(p.provider_id)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 border transition-all ${
                  activeProviderFilter === p.provider_id
                    ? 'bg-surface border-indigo-400 text-ink shadow-sm'
                    : 'bg-panel/70 border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: providerColor(p.provider_id) }} />
                {p.name}
              </button>
            ))}
          </div>
          <span className="text-xs font-mono font-semibold text-indigo-600 dark:text-indigo-300">{selected.length}/8 selected</span>
        </div>

        <div className="flex flex-wrap gap-2">
          {visibleProviders.flatMap((p) =>
            p.models.map((m) => {
              const active = isSelected(p.provider_id, m.model_id);
              const color = providerColor(p.provider_id);
              return (
                <button
                  type="button"
                  key={`${p.provider_id}:${m.model_id}`}
                  onClick={() => toggleModel(p.provider_id, m.model_id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all inline-flex items-center gap-2 ${
                    active ? 'bg-surface shadow-md -translate-y-[1px] text-ink' : 'bg-panel/60 border-line text-ink-muted hover:bg-surface hover:text-ink'
                  }`}
                  style={active ? { borderColor: color, boxShadow: `0 6px 16px -8px ${color}` } : undefined}
                >
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />
                  <span>{m.display_name}</span>
                  {!p.configured && <span className="text-[9px] font-mono text-amber-600">(no key)</span>}
                </button>
              );
            })
          )}
        </div>
      </Surface>

      {/* Prompt Composer Card */}
      <Surface className="p-5 sm:p-6 border-indigo-200/70 dark:border-indigo-800/40 shadow-[0_12px_36px_-18px_rgba(79,70,229,0.22)]">
        <form onSubmit={runQuery} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowTemplates((v) => !v)}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-500/20 transition-colors"
              >
                <BookMarked className="w-3.5 h-3.5" /> Prompt Templates
              </button>
              <Select value={taskCategory} onChange={(e) => setTaskCategory(e.target.value)} className="h-8 text-xs w-36 rounded-full">
                {TASK_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </div>
            {(session || prompt) && (
              <Button type="button" variant="ghost" size="sm" onClick={resetComposer}>New Query</Button>
            )}
          </div>

          {showTemplates && (
            <div className="flex flex-wrap gap-2">
              {PROMPT_TEMPLATES.map((tpl) => (
                <button
                  type="button"
                  key={tpl.label}
                  onClick={() => { setPrompt(tpl.prompt); setTaskCategory(tpl.category); setShowTemplates(false); }}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold text-white bg-gradient-to-r ${tpl.color} shadow-sm hover:brightness-110 transition-all`}
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          )}

          <Textarea
            rows={4}
            required
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Write one ambitious question to compare across your selected AI models..."
            className="text-[15px] leading-relaxed"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setShowParams((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-indigo-600"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Parameters · temp {temperature} · max {maxTokens} tok
            </button>
            <div className="flex flex-wrap items-center gap-2">
              {session && (
                <>
                  <Button type="button" variant="secondary" size="sm" onClick={exportSessionMd}><Download className="w-3.5 h-3.5" /> Export</Button>
                  <Link to={`/compare/${session.id}`}><Button type="button" variant="secondary" size="sm"><GitCompareArrows className="w-3.5 h-3.5 text-sky-500" /> Compare</Button></Link>
                  <Link to={`/consensus/${session.id}`}><Button type="button" variant="secondary" size="sm"><Scale className="w-3.5 h-3.5 text-emerald-500" /> Consensus</Button></Link>
                </>
              )}
              <Button type="submit" size="lg" loading={running} disabled={selected.length === 0 || !prompt.trim()}>
                <Play className="w-4 h-4" /> Dispatch to {selected.length} Model{selected.length !== 1 ? 's' : ''}
              </Button>
            </div>
          </div>

          {showParams && (
            <div className="pt-4 border-t border-line grid grid-cols-1 md:grid-cols-4 gap-3">
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Session title (optional)" />
              <div>
                <div className="text-[11px] font-mono text-ink-subtle mb-1">Temperature ({temperature})</div>
                <input type="range" min={0} max={1.5} step={0.05} value={temperature} onChange={(e) => setTemperature(parseFloat(e.target.value))} className="w-full accent-indigo-600" />
              </div>
              <Input type="number" min={64} max={4096} value={maxTokens} onChange={(e) => setMaxTokens(Number(e.target.value))} placeholder="Max tokens" />
              <Input value={systemPrompt} onChange={(e) => setSystemPrompt(e.target.value)} placeholder="System instruction..." />
            </div>
          )}
        </form>
      </Surface>

      {error && <StatusBanner tone="error">{error}</StatusBanner>}

      {running && (
        <Surface className="p-10 flex flex-col items-center justify-center gap-3 text-center">
          <div className="w-12 h-12 rounded-2xl brand-gradient flex items-center justify-center shadow-lg shadow-indigo-500/30">
            <Loader2 className="w-6 h-6 animate-spin text-white" />
          </div>
          <div className="font-display font-bold text-base text-ink">Querying {selected.length} AI models in parallel...</div>
          <div className="text-xs text-ink-muted">Each provider runs independently with isolated timeouts and retries.</div>
        </Surface>
      )}

      {!running && session && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-ink-muted">
              <Badge tone="verified">{session.completed_count}/{session.response_count} completed</Badge>
              <Badge tone="signal">{formatNumber(session.total_tokens)} tokens</Badge>
              <Badge tone="neutral">Est. {formatCurrency(session.estimated_cost_usd)}</Badge>
            </div>
            <Link to={`/compare/${session.id}`} className="text-xs font-semibold text-indigo-600 hover:underline">
              Open Comparison Studio →
            </Link>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {session.responses.map((r, idx) => (
              <motion.div
                key={r.id}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.06 }}
              >
                <Surface className="p-5 flex flex-col gap-3 h-full overflow-hidden">
                  <div className="h-1.5 -mx-5 -mt-5 mb-1" style={{ backgroundColor: providerColor(r.provider_id) }} />
                  <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-line">
                    <div className="min-w-0">
                      <div className="font-display font-bold text-base text-ink truncate">{r.model_label}</div>
                      <div className="text-[11px] font-mono text-ink-subtle">{r.provider_id}/{r.model_id}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {r.status === 'completed' && (
                        <>
                          <button type="button" onClick={() => copyResponse(r)} className="p-1.5 rounded-lg text-ink-subtle hover:text-indigo-600 hover:bg-panel">
                            {copiedId === r.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                          <button type="button" onClick={() => setExpandedResp(r)} className="p-1.5 rounded-lg text-ink-subtle hover:text-indigo-600 hover:bg-panel">
                            <Maximize2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      <Badge tone={r.status === 'completed' ? 'verified' : r.status === 'unconfigured' ? 'caution' : 'conflict'}>
                        {r.status === 'completed' ? <CheckCircle2 className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                        {r.status}
                      </Badge>
                    </div>
                  </div>

                  {r.status === 'completed' ? (
                    <div className="max-h-96 overflow-y-auto pr-1">
                      <Markdown content={r.content} />
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/25 border border-rose-200 dark:border-rose-800/40 text-xs text-ink-muted space-y-2 overflow-hidden">
                      <div className="font-mono font-semibold text-conflict">{r.error_code || r.status}</div>
                      <p className="break-words">{r.error_message || 'Provider did not return a response.'}</p>
                      <Button size="sm" variant="secondary" loading={retryingId === r.id} onClick={() => retryResponse(r.id)}>
                        <RotateCcw className="w-3 h-3" /> Retry
                      </Button>
                    </div>
                  )}

                  <div className="mt-auto pt-2.5 border-t border-line flex flex-wrap justify-between gap-2 text-[11px] font-mono text-ink-subtle">
                    <span>{formatLatency(r.latency_ms)}</span>
                    <span>{formatNumber(r.total_tokens)} tok</span>
                    <span>{formatCurrency(r.estimated_cost_usd)}</span>
                    {r.evaluations?.[0]?.overall_score != null && (
                      <span className="text-indigo-600 dark:text-indigo-300 font-semibold">Heuristic {r.evaluations[0].overall_score}</span>
                    )}
                  </div>
                </Surface>
              </motion.div>
            ))}
          </div>
        </div>
      )}

      {!running && !session && (
        <Surface className="p-12 text-center border-dashed border-indigo-300/60">
          <div className="w-12 h-12 rounded-2xl brand-gradient text-white flex items-center justify-center mx-auto mb-3 shadow-lg shadow-indigo-500/25">
            <Cpu className="w-6 h-6" />
          </div>
          <h3 className="font-display font-bold text-lg text-ink mb-1">Ready for your next multi-model run</h3>
          <p className="text-xs text-ink-muted max-w-md mx-auto">
            Pick colorful model chips above, try a Prompt Template, and watch responses stream in side by side.
          </p>
        </Surface>
      )}

      {expandedResp && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setExpandedResp(null)}>
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-4xl max-h-[86vh] rounded-3xl bg-surface border border-line-strong shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-1.5" style={{ backgroundColor: providerColor(expandedResp.provider_id) }} />
            <div className="px-6 py-4 border-b border-line flex items-center justify-between gap-3">
              <div>
                <div className="font-display font-bold text-base text-ink">{expandedResp.model_label}</div>
                <div className="text-xs font-mono text-ink-subtle">{formatLatency(expandedResp.latency_ms)} · {formatNumber(expandedResp.total_tokens)} tokens</div>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => copyResponse(expandedResp)}>
                  {copiedId === expandedResp.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />} Copy
                </Button>
                <button onClick={() => setExpandedResp(null)} className="p-2 rounded-xl hover:bg-panel"><X className="w-4 h-4" /></button>
              </div>
            </div>
            <div className="p-6 overflow-y-auto"><Markdown content={expandedResp.content} /></div>
          </motion.div>
        </div>
      )}
    </div>
  );
};
