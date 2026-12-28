import React, { useEffect, useState } from 'react';
import { MessageSquareQuote, Play, Trash2 } from 'lucide-react';
import { Badge, Button, EmptyState, PageLoader, Select, StatusBanner, Surface, Textarea } from '@/components/ui/Primitives';
import { Markdown } from '@/components/ui/Markdown';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { loadDraft, saveDraft } from '@/lib/workspaceState';
import type { DebateSession, ModelSelection, ProviderInfo } from '@/types/api';
import { formatDateTime, formatLatency, providerColor } from '@/lib/utils';

export const DebatePage: React.FC = () => {
  const { user } = useAuth();
  const saved = loadDraft(user?.id, 'debate', {
    topic: '',
    rounds: 3,
    selected: [] as ModelSelection[],
    activeDebateId: null as string | null,
  });
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [debates, setDebates] = useState<DebateSession[]>([]);
  const [active, setActive] = useState<DebateSession | null>(null);
  const [topic, setTopic] = useState(saved.topic);
  const [rounds, setRounds] = useState(saved.rounds);
  const [selected, setSelected] = useState<ModelSelection[]>(saved.selected);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');

  const loadDebates = async () => {
    const res = await apiRequest<{ items: DebateSession[] }>('/debates');
    setDebates(res.items);
    return res.items;
  };

  useEffect(() => {
    (async () => {
      try {
        const [pRes, list] = await Promise.all([
          apiRequest<{ providers: ProviderInfo[] }>('/providers'),
          loadDebates(),
        ]);
        setProviders(pRes.providers);
        if (saved.selected.length === 0) {
          const cfg = pRes.providers
            .filter((p) => p.configured && p.models[0])
            .slice(0, 3)
            .map((p) => ({ provider_id: p.provider_id, model_id: p.models[0].model_id }));
          if (cfg.length >= 2) setSelected(cfg);
        }
        const targetId =
          (saved.activeDebateId && list.some((d) => d.id === saved.activeDebateId) ? saved.activeDebateId : null) ||
          list[0]?.id;
        if (targetId) {
          const d = await apiRequest<DebateSession>(`/debates/${targetId}`);
          setActive(d);
        }
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    saveDraft(user?.id, 'debate', { topic, rounds, selected, activeDebateId: active?.id || null });
  }, [user?.id, topic, rounds, selected, active?.id]);

  const toggleParticipant = (pid: string, mid: string) => {
    const exists = selected.some((s) => s.provider_id === pid && s.model_id === mid);
    if (exists) {
      setSelected((prev) => prev.filter((s) => !(s.provider_id === pid && s.model_id === mid)));
    } else if (selected.length < 4) {
      setSelected((prev) => [...prev, { provider_id: pid, model_id: mid }]);
    }
  };

  const startDebate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selected.length < 2 || !topic.trim()) return;
    setRunning(true);
    setError('');
    try {
      const created = await apiRequest<DebateSession>('/debates', {
        method: 'POST',
        body: JSON.stringify({ topic: topic.trim(), participants: selected, rounds }),
      });
      setActive(created);
      setTopic('');
      await loadDebates();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setRunning(false);
    }
  };

  const openDebate = async (id: string) => {
    const d = await apiRequest<DebateSession>(`/debates/${id}`);
    setActive(d);
  };

  const deleteDebate = async (id: string) => {
    await apiRequest(`/debates/${id}`, { method: 'DELETE' });
    const list = await loadDebates();
    setActive(list[0] ? await apiRequest<DebateSession>(`/debates/${list[0].id}`) : null);
  };

  if (loading) return <PageLoader label="Loading AI debate room..." />;

  const phaseColor = (phase: string) =>
    phase === 'opening' ? 'signal' : phase === 'critique' ? 'caution' : 'verified';

  return (
    <div className="space-y-5">
      <Surface className="p-5">
        <form onSubmit={startDebate} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-wider text-signal">Structured Multi-Round Protocol</div>
              <h2 className="font-display text-lg font-semibold text-ink">Launch AI Debate</h2>
            </div>
            <div className="flex items-center gap-2">
              <Select value={rounds} onChange={(e) => setRounds(Number(e.target.value))} className="w-40 h-9 text-xs">
                <option value={1}>1 Round (Opening)</option>
                <option value={2}>2 Rounds (+ Critique)</option>
                <option value={3}>3 Rounds (+ Revision)</option>
              </Select>
              <Button type="submit" loading={running} disabled={selected.length < 2 || !topic.trim()}>
                <Play className="w-3.5 h-3.5" /> Start Debate ({selected.length} models)
              </Button>
            </div>
          </div>

          <Textarea
            rows={2}
            required
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Pose a contested technical, strategic, or scientific proposition for models to debate..."
          />

          <div className="flex flex-wrap gap-1.5">
            {providers.flatMap((p) =>
              p.models.slice(0, 2).map((m) => {
                const on = selected.some((s) => s.provider_id === p.provider_id && s.model_id === m.model_id);
                return (
                  <button
                    type="button"
                    key={`${p.provider_id}:${m.model_id}`}
                    onClick={() => toggleParticipant(p.provider_id, m.model_id)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-mono border transition-colors ${
                      on
                        ? 'bg-signal/15 border-signal/50 text-signal'
                        : 'bg-panel border-line text-ink-muted hover:border-line-strong'
                    }`}
                  >
                    {m.display_name} {!p.configured && '(no key)'}
                  </button>
                );
              })
            )}
          </div>
        </form>
      </Surface>

      {error && <StatusBanner tone="error">{error}</StatusBanner>}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <Surface className="xl:col-span-3 p-3.5 space-y-2">
          <div className="px-1 text-[11px] font-mono uppercase tracking-wider text-ink-subtle">Debate Archive</div>
          {debates.length === 0 ? (
            <div className="p-4 text-xs text-ink-subtle text-center">No debates yet.</div>
          ) : (
            <div className="space-y-1 max-h-[60vh] overflow-y-auto">
              {debates.map((d) => (
                <button
                  key={d.id}
                  onClick={() => openDebate(d.id)}
                  className={`w-full text-left p-2.5 rounded-lg border transition-colors ${
                    active?.id === d.id
                      ? 'bg-signal/12 border-signal/35'
                      : 'bg-panel/50 border-line hover:border-line-strong'
                  }`}
                >
                  <div className="text-xs font-medium text-ink truncate">{d.topic}</div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-ink-subtle mt-1">
                    <span>{d.status}</span>
                    <span>{formatDateTime(d.created_at)}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </Surface>

        <div className="xl:col-span-9 space-y-4">
          {!active ? (
            <EmptyState
              icon={<MessageSquareQuote className="w-5 h-5" />}
              title="No active debate selected"
              description="Select at least 2 models and launch a structured Opening → Critique → Revision debate timeline."
            />
          ) : (
            <>
              <Surface className="p-5 flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <Badge tone={active.status === 'completed' ? 'verified' : active.status === 'partial' ? 'caution' : 'conflict'}>
                      {active.status}
                    </Badge>
                    <span className="text-[11px] font-mono text-ink-subtle">{active.total_rounds} round(s)</span>
                  </div>
                  <h3 className="font-display font-semibold text-base text-ink">{active.topic}</h3>
                </div>
                <Button size="sm" variant="danger" onClick={() => deleteDebate(active.id)}>
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </Surface>

              {/* Vertical Structured Timeline */}
              <div className="relative pl-6 space-y-4 before:content-[''] before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-px before:bg-line-strong">
                {(active.turns || []).map((t) => (
                  <div key={t.id} className="relative">
                    <span
                      className="absolute -left-6 top-4 w-3 h-3 rounded-full border-2 border-canvas"
                      style={{ backgroundColor: providerColor(t.provider_id) }}
                    />
                    <Surface className="p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-line">
                        <div className="flex items-center gap-2">
                          <Badge tone={phaseColor(t.phase) as any}>R{t.round_number} · {t.phase}</Badge>
                          <span className="font-mono text-xs font-semibold text-ink">
                            {t.provider_id}/{t.model_id}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-ink-subtle">
                          {t.status} · {formatLatency(t.latency_ms)} · {t.tokens} tok
                        </div>
                      </div>
                      {t.status === 'completed' ? (
                        <Markdown content={t.content} />
                      ) : (
                        <div className="text-xs text-conflict font-mono">{t.error_message || t.status}</div>
                      )}
                    </Surface>
                  </div>
                ))}
              </div>

              {active.summary && (
                <Surface className="p-5 border-signal/30 space-y-2">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-signal">
                    Post-Debate Synthesis &amp; Unresolved Disagreements
                  </div>
                  <Markdown content={active.summary} />
                </Surface>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
