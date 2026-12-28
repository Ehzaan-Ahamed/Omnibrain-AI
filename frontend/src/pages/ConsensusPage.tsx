import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, RefreshCw, Scale, ShieldAlert } from 'lucide-react';
import { Badge, Button, EmptyState, PageLoader, Select, StatusBanner, Surface } from '@/components/ui/Primitives';
import { Markdown } from '@/components/ui/Markdown';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { loadDraft, saveDraft } from '@/lib/workspaceState';
import type { ConsensusReport, ProviderInfo, SessionDetail, SessionSummary } from '@/types/api';
import { formatDateTime } from '@/lib/utils';

export const ConsensusPage: React.FC = () => {
  const { user } = useAuth();
  const { sessionId } = useParams();
  const saved = loadDraft(user?.id, 'consensus', { lastSessionId: null as string | null, synthModel: '' });
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [report, setReport] = useState<ConsensusReport | null>(null);
  const [synthModel, setSynthModel] = useState(saved.synthModel);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    (async () => {
      try {
        const [sRes, pRes] = await Promise.all([
          apiRequest<{ items: SessionSummary[] }>('/sessions?limit=50'),
          apiRequest<{ providers: ProviderInfo[] }>('/providers'),
        ]);
        setSessions(sRes.items);
        setProviders(pRes.providers);
        const target =
          sessionId ||
          (saved.lastSessionId && sRes.items.some((s) => s.id === saved.lastSessionId) ? saved.lastSessionId : null) ||
          sRes.items[0]?.id;
        if (target) {
          const d = await apiRequest<SessionDetail>(`/sessions/${target}`);
          setDetail(d);
          setReport(d.consensus);
          saveDraft(user?.id, 'consensus', { lastSessionId: target, synthModel });
        }
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    })();
  }, [sessionId]);

  useEffect(() => {
    saveDraft(user?.id, 'consensus', { lastSessionId: detail?.id || null, synthModel });
  }, [user?.id, detail?.id, synthModel]);

  const regenerate = async () => {
    if (!detail) return;
    setGenerating(true);
    setError('');
    try {
      const synthesizer = synthModel
        ? { provider_id: synthModel.split(':')[0], model_id: synthModel.split(':').slice(1).join(':') }
        : null;
      setReport(await apiRequest<ConsensusReport>(`/sessions/${detail.id}/consensus`, {
        method: 'POST',
        body: JSON.stringify({ synthesizer }),
      }));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setGenerating(false);
    }
  };

  if (loading) return <PageLoader label="Loading Consensus Studio..." />;

  const configuredModels = providers
    .filter((p) => p.configured)
    .flatMap((p) => p.models.map((m) => ({ value: `${p.provider_id}:${m.model_id}`, label: `${p.name} — ${m.display_name}` })));

  const totalBar = report ? Math.max(1, report.agreements.length + report.disagreements.length + report.unsupported_claims.length) : 1;

  return (
    <div className="space-y-5">
      {/* Horizontal Session Ribbon (NO Sidebar!) */}
      {sessions.length > 0 && (
        <div className="flex gap-2.5 overflow-x-auto pb-2">
          {sessions.map((s) => {
            const active = detail?.id === s.id;
            return (
              <Link
                key={s.id}
                to={`/consensus/${s.id}`}
                className={`shrink-0 w-60 p-3 rounded-2xl border transition-all ${
                  active
                    ? 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white border-transparent shadow-lg shadow-emerald-500/25'
                    : 'bg-surface border-line text-ink hover:border-emerald-300 shadow-sm'
                }`}
              >
                <div className="text-xs font-bold truncate">{s.title}</div>
                <div className={`text-[10px] font-mono mt-1 ${active ? 'text-emerald-100' : 'text-ink-subtle'}`}>
                  {formatDateTime(s.created_at)}
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {error && <StatusBanner tone="error">{error}</StatusBanner>}

      {!detail ? (
        <EmptyState
          icon={<Scale className="w-5 h-5" />}
          title="No sessions available for consensus"
          description="Submit a multi-model query in the Playground first to extract claims and preserve contradictions."
          action={<Link to="/playground"><Button>Launch Playground</Button></Link>}
        />
      ) : (
        <>
          <Surface className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="min-w-0">
              <Badge tone="verified" className="mb-2">Consensus Intelligence Engine</Badge>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-ink">{detail.title}</h2>
              <p className="text-xs text-ink-muted mt-1 line-clamp-2">{detail.prompt}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Select value={synthModel} onChange={(e) => setSynthModel(e.target.value)} className="w-60 h-9 text-xs">
                <option value="">Structural Claim Consensus</option>
                {configuredModels.map((m) => <option key={m.value} value={m.value}>LLM Assist: {m.label}</option>)}
              </Select>
              <Button size="sm" loading={generating} onClick={regenerate}>
                <RefreshCw className="w-3.5 h-3.5" /> Synthesize
              </Button>
            </div>
          </Surface>

          {!report ? (
            <EmptyState
              icon={<Scale className="w-5 h-5" />}
              title="No consensus report yet"
              description="Click Synthesize to cluster agreements, detect contradictions, and inspect uncited claims."
              action={<Button loading={generating} onClick={regenerate}>Run Consensus Engine</Button>}
            />
          ) : (
            <>
              {/* Visual Consensus Ratio Gauge */}
              <Surface className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="neural">{report.synthesis_method}</Badge>
                    <Badge tone="signal">{report.model_count} model(s)</Badge>
                  </div>
                  <div className="text-xs font-semibold text-ink-muted">
                    Confidence Ceiling: <span className="font-mono text-indigo-600 font-bold">{Math.round(report.confidence * 100)}%</span>
                  </div>
                </div>
                <div className="h-3 rounded-full bg-panel overflow-hidden flex">
                  <div className="bg-emerald-500 h-full transition-all" style={{ width: `${(report.agreements.length / totalBar) * 100}%` }} />
                  <div className="bg-rose-500 h-full transition-all" style={{ width: `${(report.disagreements.length / totalBar) * 100}%` }} />
                  <div className="bg-amber-400 h-full transition-all" style={{ width: `${(report.unsupported_claims.length / totalBar) * 100}%` }} />
                </div>
                <div className="flex flex-wrap gap-4 text-xs font-semibold">
                  <span className="text-emerald-600">● {report.agreements.length} Agreements</span>
                  <span className="text-rose-600">● {report.disagreements.length} Disagreements</span>
                  <span className="text-amber-600">● {report.unsupported_claims.length} Uncited Claims</span>
                </div>
              </Surface>

              <StatusBanner tone="warning" title="Epistemic Guardrail — Majority Agreement Does Not Prove Truth">
                {report.limitations}
              </StatusBanner>

              <Surface className="p-6">
                <Markdown content={report.synthesized_answer} />
              </Surface>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <Surface className="p-5 space-y-3 border-emerald-200 dark:border-emerald-800/40 bg-emerald-50/40 dark:bg-surface">
                  <h3 className="font-display font-bold text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4" /> Model Convergence ({report.agreements.length})
                  </h3>
                  {report.agreements.length === 0 ? (
                    <p className="text-xs text-ink-subtle">No overlapping claims crossed the threshold.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {report.agreements.map((a) => (
                        <div key={a.id} className="p-3.5 rounded-xl bg-surface border border-emerald-200/70 text-xs space-y-1 shadow-sm">
                          <div className="text-ink leading-relaxed font-medium">{a.statement}</div>
                          <div className="font-mono text-[10px] text-ink-subtle">{a.models.join(', ')} · {a.has_citation ? 'cited' : 'uncited'}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </Surface>

                <Surface className="p-5 space-y-3 border-rose-200 dark:border-rose-800/40 bg-rose-50/40 dark:bg-surface">
                  <h3 className="font-display font-bold text-sm text-rose-700 dark:text-rose-300 flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4" /> Preserved Disagreements ({report.disagreements.length})
                  </h3>
                  {report.disagreements.length === 0 ? (
                    <p className="text-xs text-ink-subtle">No polarity or numerical contradictions detected.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {report.disagreements.map((d) => (
                        <div key={d.id} className="p-3.5 rounded-xl bg-surface border border-rose-200/70 text-xs space-y-1.5 shadow-sm">
                          <div className="font-mono text-[10px] font-bold uppercase text-rose-600">{d.reason}</div>
                          {d.positions.map((pos, idx) => (
                            <div key={idx} className="text-ink-muted">
                              <span className="font-mono font-semibold text-ink">{pos.model}:</span> {pos.statement}
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </Surface>
              </div>

              <Surface className="overflow-x-auto">
                <div className="px-5 py-3.5 border-b border-line flex items-center justify-between">
                  <h3 className="font-display font-bold text-sm text-ink">Claim Ledger ({report.claims.length})</h3>
                  {report.unsupported_claims.length > 0 && (
                    <Badge tone="caution"><AlertTriangle className="w-3 h-3" /> {report.unsupported_claims.length} uncited</Badge>
                  )}
                </div>
                <table className="w-full text-xs text-left">
                  <thead className="bg-panel border-b border-line font-bold text-[10px] uppercase text-ink-subtle">
                    <tr>
                      <th className="px-4 py-2.5">ID</th>
                      <th className="px-4 py-2.5">Statement</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Support</th>
                      <th className="px-3 py-2.5">Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {report.claims.map((c) => (
                      <tr key={c.id} className="hover:bg-panel/40">
                        <td className="px-4 py-2.5 font-mono text-ink-subtle whitespace-nowrap">{c.id}</td>
                        <td className="px-4 py-2.5 text-ink max-w-md">{c.statement}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <Badge tone={c.status === 'agreement' ? 'verified' : c.status === 'contradicted' ? 'conflict' : c.status === 'unique_cited' ? 'signal' : 'caution'}>
                            {c.status}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5 font-mono">{c.support_count}/{c.total_models}</td>
                        <td className="px-3 py-2.5 text-ink-muted">{c.evidence_note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Surface>
            </>
          )}
        </>
      )}
    </div>
  );
};
