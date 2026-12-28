import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AlertTriangle, Check, Copy, Download, GitCompareArrows, Scale, Trash2, Zap } from 'lucide-react';
import { Badge, Button, EmptyState, Input, PageLoader, StatusBanner, Surface, Textarea } from '@/components/ui/Primitives';
import { Markdown } from '@/components/ui/Markdown';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { loadDraft, saveDraft } from '@/lib/workspaceState';
import type { SessionDetail, SessionSummary } from '@/types/api';
import { downloadTextFile, formatCurrency, formatDateTime, formatLatency, formatNumber, providerColor } from '@/lib/utils';

export const ComparePage: React.FC = () => {
  const { user } = useAuth();
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const saved = loadDraft(user?.id, 'compare', { lastSessionId: null as string | null, tab: 'sidebyside' as 'sidebyside' | 'rubric' | 'insights' });
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [tab, setTab] = useState<'sidebyside' | 'rubric' | 'insights'>(saved.tab);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [humanTarget, setHumanTarget] = useState<string | null>(null);
  const [humanScore, setHumanScore] = useState(80);
  const [humanNotes, setHumanNotes] = useState('');
  const [savingEval, setSavingEval] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [hiddenModels, setHiddenModels] = useState<string[]>([]);

  const loadList = async () => {
    const res = await apiRequest<{ items: SessionSummary[] }>('/sessions?limit=50');
    setSessions(res.items);
    return res.items;
  };

  useEffect(() => {
    setLoading(true);
    setError('');
    (async () => {
      try {
        const list = await loadList();
        const targetId =
          sessionId ||
          (saved.lastSessionId && list.some((s) => s.id === saved.lastSessionId) ? saved.lastSessionId : null) ||
          list[0]?.id;
        if (targetId) {
          const d = await apiRequest<SessionDetail>(`/sessions/${targetId}`);
          setDetail(d);
          saveDraft(user?.id, 'compare', { lastSessionId: targetId, tab });
        } else {
          setDetail(null);
        }
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    })();
  }, [sessionId]);

  useEffect(() => {
    saveDraft(user?.id, 'compare', { lastSessionId: detail?.id || null, tab });
  }, [user?.id, detail?.id, tab]);

  const submitHumanEval = async (responseId: string) => {
    if (!detail) return;
    setSavingEval(true);
    try {
      await apiRequest(`/sessions/${detail.id}/evaluate/human`, {
        method: 'POST',
        body: JSON.stringify({ response_id: responseId, criteria_scores: { overall_quality: humanScore }, overall_score: humanScore, notes: humanNotes }),
      });
      setDetail(await apiRequest<SessionDetail>(`/sessions/${detail.id}`));
      setHumanTarget(null);
      setHumanNotes('');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSavingEval(false);
    }
  };

  const deleteSession = async (id: string) => {
    await apiRequest(`/sessions/${id}`, { method: 'DELETE' });
    const list = await loadList();
    if (list[0]) navigate(`/compare/${list[0].id}`);
    else { setDetail(null); navigate('/compare'); }
  };

  const markHumanVerified = async (responseId: string) => {
    if (!detail) return;
    setSavingEval(true);
    try {
      await apiRequest(`/sessions/${detail.id}/evaluate/human`, {
        method: 'POST',
        body: JSON.stringify({
          response_id: responseId,
          criteria_scores: { factual_correctness: 100 },
          overall_score: 100,
          notes: 'Marked verified by human reviewer in Comparison Studio.',
        }),
      });
      setDetail(await apiRequest<SessionDetail>(`/sessions/${detail.id}`));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSavingEval(false);
    }
  };

  const exportComparison = () => {
    if (!detail) return;
    const lines = [`# Comparison — ${detail.title}`, '', `**Date:** ${formatDateTime(detail.created_at)}`, '', `## Prompt`, detail.prompt, ''];
    for (const r of detail.responses) {
      lines.push(`### ${r.model_label} (${r.status})`, '', r.status === 'completed' ? r.content : `Error: ${r.error_message || r.error_code}`, '');
    }
    downloadTextFile(`comparison-${detail.id.slice(0, 8)}.md`, lines.join('\n'), 'text/markdown;charset=utf-8');
  };

  if (loading) return <PageLoader label="Loading Comparison Studio..." />;

  const completedList = detail?.responses.filter((r) => r.status === 'completed') || [];
  const fastest = completedList.filter((r) => r.latency_ms !== null).sort((a, b) => (a.latency_ms ?? 0) - (b.latency_ms ?? 0))[0];
  const leanest = completedList.filter((r) => r.total_tokens > 0).sort((a, b) => a.total_tokens - b.total_tokens)[0];
  const visibleResponses = (detail?.responses || []).filter((r) => !hiddenModels.includes(r.id));

  return (
    <div className="space-y-5">
      {/* Horizontal Scrollable Session Ribbon (NO Sidebar!) */}
      {sessions.length > 0 && (
        <div className="flex gap-2.5 overflow-x-auto pb-2">
          {sessions.map((s) => {
            const active = detail?.id === s.id;
            return (
              <div
                key={s.id}
                className={`relative group shrink-0 w-64 rounded-2xl border transition-all ${
                  active
                    ? 'brand-gradient text-white border-transparent shadow-lg shadow-indigo-500/25'
                    : 'bg-surface border-line text-ink hover:border-indigo-300 shadow-sm'
                }`}
              >
                <Link to={`/compare/${s.id}`} className="block p-3 pr-8">
                  <div className="text-xs font-bold truncate">{s.title}</div>
                  <div className={`text-[10px] font-mono mt-1 flex justify-between ${active ? 'text-indigo-100' : 'text-ink-subtle'}`}>
                    <span>{s.completed_count}/{s.response_count} ok</span>
                    <span>{formatDateTime(s.created_at)}</span>
                  </div>
                </Link>
                <button
                  type="button"
                  title="Delete saved session"
                  aria-label="Delete saved session"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); deleteSession(s.id); }}
                  className={`absolute right-2 top-2 p-1 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity ${
                    active ? 'hover:bg-white/20 text-white' : 'hover:bg-rose-50 text-ink-subtle hover:text-conflict'
                  }`}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {error && <StatusBanner tone="error">{error}</StatusBanner>}

      {!detail ? (
        <EmptyState
          icon={<GitCompareArrows className="w-5 h-5" />}
          title="No comparisons saved yet"
          description="Run a prompt in the Playground to inspect side-by-side outputs, rubric evaluations, and divergences."
          action={<Link to="/playground"><Button>Launch Playground</Button></Link>}
        />
      ) : (
        <>
          {/* Hero Prompt Header + Animated Tabs */}
          <Surface className="p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 mb-1.5">
                  <Badge tone="signal">{detail.task_category}</Badge>
                  <span className="text-xs font-mono text-ink-subtle">{formatDateTime(detail.created_at)}</span>
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-extrabold text-ink">{detail.title}</h2>
                <p className="text-xs text-ink-muted mt-1.5">{detail.prompt}</p>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="secondary" onClick={exportComparison}><Download className="w-3.5 h-3.5" /> Export</Button>
                <Link to={`/consensus/${detail.id}`}><Button size="sm"><Scale className="w-3.5 h-3.5" /> Consensus</Button></Link>
                <Button size="sm" variant="danger" onClick={() => deleteSession(detail.id)}><Trash2 className="w-3.5 h-3.5" /></Button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-panel border border-line w-fit">
              {([
                ['sidebyside', 'Side-by-Side Outputs'],
                ['rubric', 'Evaluation Matrix'],
                ['insights', 'Agreements & Unique Terms'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setTab(key)}
                  className={`relative px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    tab === key ? 'text-white' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {tab === key && (
                    <motion.span layoutId="compareTabPill" className="absolute inset-0 rounded-lg brand-gradient shadow-sm" />
                  )}
                  <span className="relative z-10">{label}</span>
                </button>
              ))}
            </div>
          </Surface>

          {/* Colorful Winner Delta Podium */}
          {(fastest || leanest) && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-500/20 flex items-center justify-between">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-100">Fastest Response</div>
                  <div className="font-display font-bold text-base mt-0.5">{fastest?.model_label || '—'}</div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-white/20 text-xs font-mono font-bold inline-flex items-center gap-1">
                  <Zap className="w-3.5 h-3.5" /> {formatLatency(fastest?.latency_ms)}
                </span>
              </div>
              <div className="p-4 rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-lg shadow-sky-500/20 flex items-center justify-between">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-sky-100">Most Concise</div>
                  <div className="font-display font-bold text-base mt-0.5">{leanest?.model_label || '—'}</div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-white/20 text-xs font-mono font-bold">
                  {formatNumber(leanest?.total_tokens)} tok
                </span>
              </div>
              <div className="p-4 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/20 flex items-center justify-between">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-100">Completion Rate</div>
                  <div className="font-display font-bold text-base mt-0.5">{detail.completed_count} of {detail.response_count} models</div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-white/20 text-xs font-mono font-bold">
                  {formatCurrency(detail.estimated_cost_usd)}
                </span>
              </div>
            </div>
          )}

          <StatusBanner tone="warning" title="Evaluation Methodology & Epistemic Transparency">
            Automated criteria scores use deterministic structural/lexical heuristics (
            <code className="px-1.5 py-0.5 rounded bg-surface border border-line font-mono text-[11px] text-indigo-600">confidence: 0.42</code>
            ). <strong>Factual correctness is intentionally left unscored</strong> because heuristics cannot prove real-world truth without ground-truth references or external sources.
          </StatusBanner>

          {tab === 'sidebyside' && (
            <div className="space-y-3">
              {detail.responses.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-ink-subtle mr-1">Filter:</span>
                  {detail.responses.map((r) => {
                    const hidden = hiddenModels.includes(r.id);
                    return (
                      <button
                        key={r.id}
                        onClick={() => setHiddenModels((prev) => prev.includes(r.id) ? prev.filter((id) => id !== r.id) : [...prev, r.id])}
                        className={`px-3 py-1 rounded-full text-xs font-semibold border transition-all ${
                          !hidden ? 'bg-surface border-line-strong text-ink shadow-sm' : 'bg-panel border-line text-ink-subtle line-through'
                        }`}
                      >
                        {r.model_label}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {visibleResponses.map((r, idx) => (
                  <motion.div key={r.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: idx * 0.05 }}>
                    <Surface className="p-5 flex flex-col gap-3 h-full overflow-hidden">
                      <div className="h-1.5 -mx-5 -mt-5 mb-1" style={{ backgroundColor: providerColor(r.provider_id) }} />
                      <div className="flex items-center justify-between pb-2.5 border-b border-line">
                        <span className="font-display font-bold text-base text-ink truncate">{r.model_label}</span>
                        <div className="flex items-center gap-1.5">
                          {r.status === 'completed' && (
                            <button
                              onClick={() => { navigator.clipboard.writeText(r.content); setCopiedId(r.id); setTimeout(() => setCopiedId(null), 1500); }}
                              className="p-1.5 rounded-lg text-ink-subtle hover:text-indigo-600 hover:bg-panel"
                            >
                              {copiedId === r.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                          )}
                          <Badge tone={r.status === 'completed' ? 'verified' : r.status === 'unconfigured' ? 'caution' : 'conflict'}>{r.status}</Badge>
                        </div>
                      </div>
                      {r.status === 'completed' ? (
                        <div className="max-h-[440px] overflow-y-auto pr-1"><Markdown content={r.content} /></div>
                      ) : (
                        <div className="p-3 rounded-xl bg-rose-50/70 text-xs text-conflict break-words">{r.error_message || r.error_code}</div>
                      )}
                      <div className="mt-auto pt-2.5 border-t border-line flex flex-wrap justify-between gap-2 text-[11px] font-mono text-ink-subtle">
                        <span>{formatLatency(r.latency_ms)}</span>
                        <span>{formatNumber(r.total_tokens)} tok</span>
                        <span>{formatCurrency(r.estimated_cost_usd)}</span>
                        <button onClick={() => setHumanTarget(humanTarget === r.id ? null : r.id)} className="text-indigo-600 font-semibold hover:underline">
                          + Human Rating
                        </button>
                      </div>
                      {humanTarget === r.id && (
                        <div className="p-3 rounded-xl bg-indigo-50/60 dark:bg-panel border border-indigo-200 dark:border-line space-y-2.5">
                          <div className="flex items-center justify-between text-xs font-semibold">
                            <span>Reviewer Score (0–100)</span>
                            <Input type="number" min={0} max={100} value={humanScore} onChange={(e) => setHumanScore(Number(e.target.value))} className="w-20 h-8 text-xs font-mono" />
                          </div>
                          <Textarea rows={2} value={humanNotes} onChange={(e) => setHumanNotes(e.target.value)} placeholder="Notes / justification..." className="text-xs" />
                          <div className="flex justify-end gap-2">
                            <Button size="sm" variant="ghost" onClick={() => setHumanTarget(null)}>Cancel</Button>
                            <Button size="sm" loading={savingEval} onClick={() => submitHumanEval(r.id)}><Check className="w-3 h-3" /> Save</Button>
                          </div>
                        </div>
                      )}
                    </Surface>
                  </motion.div>
                ))}
              </div>
            </div>
          )}

          {tab === 'rubric' && (
            <Surface className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-panel border-b border-line text-[10px] font-bold uppercase text-ink-subtle">
                  <tr>
                    <th className="px-4 py-3">Model</th>
                    <th className="px-3 py-3">Factual</th>
                    <th className="px-3 py-3">Relevance</th>
                    <th className="px-3 py-3">Complete</th>
                    <th className="px-3 py-3">Clarity</th>
                    <th className="px-3 py-3">Instruction</th>
                    <th className="px-3 py-3">Citations</th>
                    <th className="px-3 py-3">Overall</th>
                    <th className="px-3 py-3">Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line font-mono">
                  {detail.responses.map((r) => {
                    const ev = r.evaluations?.find((e) => e.method !== 'human') || r.evaluations?.[0];
                    const humanVerified = r.evaluations?.some((e) => e.method === 'human');
                    const cs = ev?.criteria_scores || {};
                    const isFactuallyVerified = Boolean(humanVerified || cs.factual_correctness !== null && cs.factual_correctness !== undefined);
                    return (
                      <tr key={r.id} className="hover:bg-indigo-50/40 dark:hover:bg-panel/40">
                        <td className="px-4 py-3 font-sans font-semibold text-ink">{r.model_label}</td>
                        <td className="px-3 py-3">
                          {isFactuallyVerified ? (
                            <Badge tone="verified">
                              <Check className="w-3 h-3" /> {humanVerified ? 'Verified (Human)' : 'Verified'}
                            </Badge>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <Badge tone="caution">Unverified</Badge>
                              {r.status === 'completed' && (
                                <button
                                  type="button"
                                  disabled={savingEval}
                                  onClick={() => markHumanVerified(r.id)}
                                  className="font-sans text-[10px] font-semibold text-indigo-600 hover:underline disabled:opacity-50"
                                >
                                  Verify
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3">{cs.relevance ?? '—'}</td>
                        <td className="px-3 py-3">{cs.completeness ?? '—'}</td>
                        <td className="px-3 py-3">{cs.clarity ?? '—'}</td>
                        <td className="px-3 py-3">{cs.instruction_following ?? '—'}</td>
                        <td className="px-3 py-3">{cs.citation_presence ?? '—'}</td>
                        <td className="px-3 py-3">
                          <span className="font-bold text-indigo-600">{ev?.overall_score ?? '—'}</span>
                        </td>
                        <td className="px-3 py-3">{formatLatency(r.latency_ms)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Surface>
          )}

          {tab === 'insights' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Surface className="p-5 space-y-3 border-emerald-200/80">
                <h3 className="font-display font-bold text-sm text-emerald-700 dark:text-emerald-300">Shared Concepts</h3>
                <div className="flex flex-wrap gap-1.5">
                  {(detail.comparison_insights?.common_terms || []).map((t) => <Badge key={t} tone="verified">{t}</Badge>)}
                </div>
              </Surface>
              <Surface className="p-5 space-y-3 border-amber-200/80">
                <h3 className="font-display font-bold text-sm text-amber-700 dark:text-amber-300 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4" /> Coverage Notes
                </h3>
                <ul className="space-y-2 text-xs text-ink-muted">
                  {(detail.comparison_insights?.missing_info_notes || ['No coverage anomalies detected.']).map((n, i) => (
                    <li key={i} className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-panel border border-amber-200/60">{n}</li>
                  ))}
                </ul>
              </Surface>
              <Surface className="lg:col-span-2 p-5 space-y-4">
                <h3 className="font-display font-bold text-sm text-ink">Unique Terms per Model</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {Object.entries(detail.comparison_insights?.unique_by_model || {}).map(([model, terms]) => (
                    <div key={model} className="p-3.5 rounded-xl bg-panel/70 border border-line space-y-2">
                      <div className="text-xs font-bold text-indigo-600">{model}</div>
                      <div className="flex flex-wrap gap-1">
                        {terms.map((t) => <span key={t} className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-surface border border-line text-ink-muted">{t}</span>)}
                      </div>
                    </div>
                  ))}
                </div>
              </Surface>
            </div>
          )}
        </>
      )}
    </div>
  );
};
