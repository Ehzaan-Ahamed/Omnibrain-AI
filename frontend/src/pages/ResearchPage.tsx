import React, { useEffect, useState } from 'react';
import { BookOpen, Download, Play, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, EmptyState, Input, PageLoader, StatusBanner, Surface, Textarea } from '@/components/ui/Primitives';
import { Markdown } from '@/components/ui/Markdown';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { loadDraft, saveDraft } from '@/lib/workspaceState';
import type { ModelSelection, ProviderInfo, ResearchProject } from '@/types/api';
import { downloadTextFile } from '@/lib/utils';

export const ResearchPage: React.FC = () => {
  const { user } = useAuth();
  const saved = loadDraft(user?.id, 'research', {
    activeProjectId: null as string | null,
    newTitle: '',
    newQuestion: '',
  });
  const [projects, setProjects] = useState<ResearchProject[]>([]);
  const [active, setActive] = useState<ResearchProject | null>(null);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [selectedModels, setSelectedModels] = useState<ModelSelection[]>([]);

  const [newTitle, setNewTitle] = useState(saved.newTitle);
  const [newQuestion, setNewQuestion] = useState(saved.newQuestion);
  const [srcTitle, setSrcTitle] = useState('');
  const [srcUrl, setSrcUrl] = useState('');
  const [srcExcerpt, setSrcExcerpt] = useState('');
  const [claimText, setClaimText] = useState('');

  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');

  const loadList = async () => {
    const res = await apiRequest<{ items: ResearchProject[] }>('/research');
    setProjects(res.items);
    return res.items;
  };

  useEffect(() => {
    (async () => {
      try {
        const [list, pRes] = await Promise.all([
          loadList(),
          apiRequest<{ providers: ProviderInfo[] }>('/providers'),
        ]);
        setProviders(pRes.providers);
        const cfg = pRes.providers
          .filter((p) => p.configured && p.models[0])
          .slice(0, 2)
          .map((p) => ({ provider_id: p.provider_id, model_id: p.models[0].model_id }));
        setSelectedModels(cfg.length ? cfg : [{ provider_id: 'openai', model_id: 'gpt-4o-mini' }]);
        const targetId =
          (saved.activeProjectId && list.some((p) => p.id === saved.activeProjectId) ? saved.activeProjectId : null) ||
          list[0]?.id;
        if (targetId) setActive(await apiRequest<ResearchProject>(`/research/${targetId}`));
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    saveDraft(user?.id, 'research', { activeProjectId: active?.id || null, newTitle, newQuestion });
  }, [user?.id, active?.id, newTitle, newQuestion]);

  const createProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const p = await apiRequest<ResearchProject>('/research', {
        method: 'POST',
        body: JSON.stringify({ title: newTitle, question: newQuestion }),
      });
      setActive(p);
      setNewTitle('');
      setNewQuestion('');
      await loadList();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const addSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active) return;
    const p = await apiRequest<ResearchProject>(`/research/${active.id}/sources`, {
      method: 'POST',
      body: JSON.stringify({ title: srcTitle, url: srcUrl, excerpt: srcExcerpt }),
    });
    setActive(p);
    setSrcTitle('');
    setSrcUrl('');
    setSrcExcerpt('');
  };

  const addClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active) return;
    const p = await apiRequest<ResearchProject>(`/research/${active.id}/claims`, {
      method: 'POST',
      body: JSON.stringify({ claim_text: claimText, origin: 'human' }),
    });
    setActive(p);
    setClaimText('');
  };

  const runModels = async () => {
    if (!active || selectedModels.length === 0) return;
    setRunning(true);
    setError('');
    try {
      const p = await apiRequest<ResearchProject>(`/research/${active.id}/run`, {
        method: 'POST',
        body: JSON.stringify({ models: selectedModels }),
      });
      setActive(p);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setRunning(false);
    }
  };

  const exportMarkdown = async () => {
    if (!active) return;
    const res = await apiRequest<{ filename: string; markdown: string }>(`/research/${active.id}/export`);
    downloadTextFile(res.filename, res.markdown, 'text/markdown;charset=utf-8');
  };

  const deleteProject = async (id: string) => {
    await apiRequest(`/research/${id}`, { method: 'DELETE' });
    const list = await loadList();
    setActive(list[0] ? await apiRequest<ResearchProject>(`/research/${list[0].id}`) : null);
  };

  if (loading) return <PageLoader label="Loading research workspace..." />;

  return (
    <div className="space-y-5">
      {error && <StatusBanner tone="error">{error}</StatusBanner>}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Project Switcher & New */}
        <Surface className="xl:col-span-3 p-4 space-y-4">
          <form onSubmit={createProject} className="space-y-2 pb-4 border-b border-line">
            <div className="text-[11px] font-mono uppercase tracking-wider text-signal">New Research Notebook</div>
            <Input required value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Project title" className="h-9 text-xs" />
            <Textarea required rows={2} value={newQuestion} onChange={(e) => setNewQuestion(e.target.value)} placeholder="Core research question..." className="text-xs" />
            <Button type="submit" size="sm" className="w-full"><Plus className="w-3.5 h-3.5" /> Create Notebook</Button>
          </form>

          <div className="space-y-1.5">
            {projects.map((p) => (
              <button
                key={p.id}
                onClick={async () => setActive(await apiRequest<ResearchProject>(`/research/${p.id}`))}
                className={`w-full text-left p-2.5 rounded-lg border ${
                  active?.id === p.id ? 'bg-signal/12 border-signal/35' : 'bg-panel/50 border-line hover:border-line-strong'
                }`}
              >
                <div className="text-xs font-medium text-ink truncate">{p.title}</div>
                <div className="text-[10px] font-mono text-ink-subtle mt-0.5">
                  {p.source_count} sources · {p.claim_count} claims
                </div>
              </button>
            ))}
          </div>
        </Surface>

        {/* Center/Right: Notebook */}
        <div className="xl:col-span-9 space-y-5">
          {!active ? (
            <EmptyState
              icon={<BookOpen className="w-5 h-5" />}
              title="No research notebooks yet"
              description="Create a notebook to attach primary source excerpts, run models against them, and verify claim provenance."
            />
          ) : (
            <>
              <Surface className="p-5 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-signal mb-1">Research Question</div>
                  <h2 className="font-display text-lg font-semibold text-ink">{active.title}</h2>
                  <p className="text-xs text-ink-muted mt-1">{active.question}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" loading={running} onClick={runModels}>
                    <Play className="w-3.5 h-3.5" /> Run Models
                  </Button>
                  <Button size="sm" variant="secondary" onClick={exportMarkdown}>
                    <Download className="w-3.5 h-3.5" /> Export MD
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => deleteProject(active.id)}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </Surface>

              {active.execution_errors && active.execution_errors.length > 0 && (
                <StatusBanner tone="warning" title="Some models could not run">
                  {active.execution_errors.map((er, i) => (
                    <div key={i} className="font-mono text-[11px]">{er.model}: {er.error || er.status}</div>
                  ))}
                </StatusBanner>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Sources Column (Retrieved / User-Provided) */}
                <Surface className="p-4 space-y-3 border-verified/25">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display font-semibold text-sm text-ink">Sources Pool</h3>
                    <Badge tone="verified">Retrieved / Provided</Badge>
                  </div>
                  <form onSubmit={addSource} className="space-y-2">
                    <Input required value={srcTitle} onChange={(e) => setSrcTitle(e.target.value)} placeholder="Source title (e.g. RFC 9110)" className="h-9 text-xs" />
                    <Input value={srcUrl} onChange={(e) => setSrcUrl(e.target.value)} placeholder="URL (optional)" className="h-9 text-xs" />
                    <Textarea required rows={2} value={srcExcerpt} onChange={(e) => setSrcExcerpt(e.target.value)} placeholder="Paste verified excerpt from source..." className="text-xs" />
                    <Button type="submit" size="sm" variant="secondary" className="w-full">Attach Source &amp; Re-Verify Claims</Button>
                  </form>
                  <div className="space-y-2 pt-2">
                    {(active.sources || []).map((s) => (
                      <div key={s.id} className="p-3 rounded-lg bg-panel border border-verified/20 text-xs space-y-1">
                        <div className="font-medium text-ink">{s.title}</div>
                        {s.url && <a href={s.url} target="_blank" rel="noreferrer" className="text-[10px] font-mono text-signal hover:underline break-all">{s.url}</a>}
                        <p className="text-ink-muted leading-relaxed">{s.excerpt}</p>
                      </div>
                    ))}
                  </div>
                </Surface>

                {/* Claims Column */}
                <Surface className="p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display font-semibold text-sm text-ink">Claim Verification Matrix</h3>
                    <Badge tone="neural">Source-Checked</Badge>
                  </div>
                  <form onSubmit={addClaim} className="flex gap-2">
                    <Input required value={claimText} onChange={(e) => setClaimText(e.target.value)} placeholder="Add claim to verify against sources..." className="h-9 text-xs" />
                    <Button type="submit" size="sm" variant="secondary">Check</Button>
                  </form>
                  <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                    {(active.claims || []).map((c) => (
                      <div key={c.id} className="p-3 rounded-lg bg-panel border border-line text-xs space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <Badge tone={c.origin === 'model_generated' ? 'neural' : 'signal'}>
                            {c.origin === 'model_generated' ? `Model: ${c.origin_model}` : c.origin}
                          </Badge>
                          <Badge
                            tone={
                              c.support_status === 'supported'
                                ? 'verified'
                                : c.support_status === 'contradicted'
                                ? 'conflict'
                                : 'caution'
                            }
                          >
                            {c.support_status}
                          </Badge>
                        </div>
                        <p className="text-ink">{c.claim_text}</p>
                        <div className="text-[10px] text-ink-subtle font-mono">{c.evidence_notes}</div>
                      </div>
                    ))}
                  </div>
                </Surface>
              </div>

              {/* Model-Generated Synthesis */}
              <Surface className="p-5 space-y-3 border-neural/25">
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-semibold text-sm text-ink">Research Analysis Output</h3>
                  <Badge tone="neural">Origin: {active.summary_origin}</Badge>
                </div>
                {active.summary_markdown ? (
                  <Markdown content={active.summary_markdown} />
                ) : (
                  <div className="text-sm text-ink-muted">No model-generated analysis yet. Attach sources and click Run Models.</div>
                )}
              </Surface>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
