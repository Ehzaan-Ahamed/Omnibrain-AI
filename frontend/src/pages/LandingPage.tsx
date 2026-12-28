import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BookOpen,
  Check,
  Code2,
  Compass,
  Copy,
  FlaskConical,
  GitCompareArrows,
  Lock,
  MessageSquareQuote,
  Moon,
  Scale,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import { OmniLogo } from '@/components/ui/Logo';
import { Badge, Button } from '@/components/ui/Primitives';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { ProviderInfo } from '@/types/api';
import { formatContext, providerColor } from '@/lib/utils';

const CAPABILITY_BENTO = [
  {
    icon: GitCompareArrows,
    title: 'Comparison Studio',
    desc: 'Compare responses side by side with formatted Markdown tables, latency badges, token deltas, and human ratings.',
    gradient: 'from-sky-500 to-blue-600',
    tint: 'bg-sky-50/80 dark:bg-sky-950/25 border-sky-200/80 dark:border-sky-800/40',
  },
  {
    icon: Scale,
    title: 'Consensus Intelligence',
    desc: 'Extract atomic claims, highlight convergence, preserve real contradictions, and flag uncited statements.',
    gradient: 'from-emerald-500 to-teal-600',
    tint: 'bg-emerald-50/80 dark:bg-emerald-950/25 border-emerald-200/80 dark:border-emerald-800/40',
  },
  {
    icon: MessageSquareQuote,
    title: 'AI Debate Room',
    desc: 'Structured Opening → Critique → Revision rounds where models challenge each other’s assumptions.',
    gradient: 'from-amber-500 to-orange-500',
    tint: 'bg-amber-50/80 dark:bg-amber-950/25 border-amber-200/80 dark:border-amber-800/40',
  },
  {
    icon: FlaskConical,
    title: 'Benchmark Laboratory',
    desc: 'Upload CSV/JSON ground-truth datasets and score accuracy deterministically with reproducible charts.',
    gradient: 'from-rose-500 to-pink-600',
    tint: 'bg-rose-50/80 dark:bg-rose-950/25 border-rose-200/80 dark:border-rose-800/40',
  },
  {
    icon: Compass,
    title: 'Intelligent Model Router',
    desc: 'Pick the right model per task, cost, and speed using real workspace benchmark measurements.',
    gradient: 'from-indigo-500 to-violet-600',
    tint: 'bg-indigo-50/80 dark:bg-indigo-950/25 border-indigo-200/80 dark:border-indigo-800/40',
  },
  {
    icon: BookOpen,
    title: 'Research Notebook',
    desc: 'Attach primary source excerpts and separate verified source material from model-generated prose.',
    gradient: 'from-purple-500 to-fuchsia-600',
    tint: 'bg-purple-50/80 dark:bg-purple-950/25 border-purple-200/80 dark:border-purple-800/40',
  },
];

const API_SNIPPETS = {
  curl: `curl -X POST http://localhost:8000/api/v1/sessions/execute \\
  -H "Authorization: Bearer ob_live_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "prompt": "Compare PostgreSQL RLS vs schema-per-tenant.",
    "models": [
      {"provider_id": "gemini", "model_id": "gemini-3-flash-preview"},
      {"provider_id": "groq", "model_id": "openai/gpt-oss-120b"},
      {"provider_id": "cohere", "model_id": "command-a-03-2025"}
    ]
  }'`,
  python: `import httpx

r = httpx.post(
    "http://localhost:8000/api/v1/sessions/execute",
    headers={"Authorization": "Bearer ob_live_YOUR_KEY"},
    json={
        "prompt": "Compare PostgreSQL RLS vs schema-per-tenant.",
        "models": [
            {"provider_id": "gemini", "model_id": "gemini-3-flash-preview"},
            {"provider_id": "groq", "model_id": "openai/gpt-oss-120b"},
        ],
    },
)
print(r.json()["consensus"]["agreements"])`,
  ts: `const res = await fetch("http://localhost:8000/api/v1/sessions/execute", {
  method: "POST",
  headers: {
    "Authorization": "Bearer ob_live_YOUR_KEY",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    prompt: "Compare PostgreSQL RLS vs schema-per-tenant.",
    models: [{ provider_id: "gemini", model_id: "gemini-3-flash-preview" }],
  }),
});
const data = await res.json();`,
};

export const LandingPage: React.FC = () => {
  const { user, theme, toggleTheme } = useAuth();
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [codeTab, setCodeTab] = useState<'curl' | 'python' | 'ts'>('curl');
  const [copied, setCopied] = useState(false);
  const [monthlyRuns, setMonthlyRuns] = useState(25000);
  const [avgTokens, setAvgTokens] = useState(1200);

  useEffect(() => {
    apiRequest<{ providers: ProviderInfo[] }>('/providers/catalog', { skipAuth: true })
      .then((res) => setProviders(res.providers))
      .catch(() => setProviders([]));
  }, []);

  const estimatorModels = useMemo(() => {
    const items: Array<{ name: string; provider: string; providerId: string; cost: number }> = [];
    for (const p of providers) {
      for (const m of p.models) {
        if (m.input_cost_per_1m !== null && m.output_cost_per_1m !== null) {
          const perCall =
            ((avgTokens * 0.4) / 1_000_000) * m.input_cost_per_1m +
            ((avgTokens * 0.6) / 1_000_000) * m.output_cost_per_1m;
          items.push({ name: m.display_name, provider: p.name, providerId: p.provider_id, cost: perCall * monthlyRuns });
        }
      }
    }
    return items.sort((a, b) => a.cost - b.cost).slice(0, 6);
  }, [providers, monthlyRuns, avgTokens]);

  const copyCode = () => {
    navigator.clipboard.writeText(API_SNIPPETS[codeTab]);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="min-h-screen aurora-canvas text-ink overflow-x-hidden">
      {/* Floating Navbar */}
      <header className="sticky top-0 z-40 px-4 pt-3">
        <div className="max-w-7xl mx-auto h-14 px-4 rounded-2xl bg-surface/85 backdrop-blur-xl border border-line-strong shadow-[0_8px_30px_-12px_rgba(79,70,229,0.18)] flex items-center justify-between gap-4">
          <Link to="/">
            <OmniLogo size={30} />
          </Link>
          <nav className="hidden md:flex items-center gap-6 text-[13px] font-semibold text-ink-muted">
            <a href="#studios" className="hover:text-indigo-600 transition-colors">Studios</a>
            <a href="#providers" className="hover:text-sky-600 transition-colors">Providers</a>
            <a href="#estimator" className="hover:text-emerald-600 transition-colors">Estimator</a>
            <a href="#security" className="hover:text-violet-600 transition-colors">Security</a>
            <a href="#api" className="hover:text-rose-600 transition-colors">API</a>
          </nav>
          <div className="flex items-center gap-2">
            <button
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="h-9 w-9 flex items-center justify-center rounded-xl border border-line bg-panel text-ink-muted hover:text-ink"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-600" />}
            </button>
            {user ? (
              <Link to="/dashboard">
                <Button size="md">Open Hub <ArrowRight className="w-4 h-4" /></Button>
              </Link>
            ) : (
              <>
                <Link to="/login" className="hidden sm:inline-block">
                  <Button variant="ghost" size="md">Sign in</Button>
                </Link>
                <Link to="/register">
                  <Button size="md">Start Free <ArrowRight className="w-4 h-4" /></Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Vibrant Animated Hero */}
      <section className="relative pt-16 pb-20 lg:pt-20 lg:pb-24 px-5">
        {/* Soft Animated Color Orbs */}
        <div className="pointer-events-none absolute -top-24 left-[8%] w-72 h-72 rounded-full bg-indigo-400/25 blur-3xl animate-pulse-soft" />
        <div className="pointer-events-none absolute top-10 right-[6%] w-80 h-80 rounded-full bg-sky-400/25 blur-3xl animate-pulse-soft" style={{ animationDelay: '2s' }} />
        <div className="pointer-events-none absolute bottom-0 left-[38%] w-72 h-72 rounded-full bg-fuchsia-400/20 blur-3xl animate-pulse-soft" style={{ animationDelay: '4s' }} />

        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 items-center relative">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="lg:col-span-6 space-y-6"
          >
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-surface border border-indigo-200 dark:border-indigo-800 shadow-sm text-xs font-semibold text-indigo-600 dark:text-indigo-300">
              <Sparkles className="w-3.5 h-3.5" />
              One Question · Multiple AI Minds · Verified Answer
            </div>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-[58px] font-extrabold leading-[1.06] tracking-[-0.035em] text-ink">
              Don&apos;t trust one AI model.{' '}
              <span className="brand-text-gradient">Compare them all.</span>
            </h1>
            <p className="text-base sm:text-lg text-ink-muted leading-relaxed max-w-xl">
              Dispatch one question simultaneously to Gemini, Groq, Cohere, OpenRouter, OpenAI, Anthropic,
              Mistral, and DeepSeek. Spot disagreements, run debates, benchmark accuracy, and ship with confidence.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link to={user ? '/playground' : '/register'}>
                <Button size="lg">
                  Launch Playground <ArrowRight className="w-4 h-4" />
                </Button>
              </Link>
              <a href="#studios">
                <Button variant="secondary" size="lg">Explore 6 Studios</Button>
              </a>
            </div>
            <div className="flex flex-wrap gap-4 text-xs font-medium text-ink-muted pt-1">
              <span className="inline-flex items-center gap-1.5"><Check className="w-4 h-4 text-emerald-500" /> 8 live adapters</span>
              <span className="inline-flex items-center gap-1.5"><Check className="w-4 h-4 text-sky-500" /> Encrypted BYOK vault</span>
              <span className="inline-flex items-center gap-1.5"><Check className="w-4 h-4 text-violet-500" /> Zero fake data</span>
            </div>
          </motion.div>

          {/* Floating Animated Multi-Model Card Stack */}
          <div className="lg:col-span-6 relative min-h-[390px] sm:min-h-[420px]">
            <motion.div
              initial={{ opacity: 0, x: 24, y: 12 }}
              animate={{ opacity: 1, x: 0, y: 0 }}
              transition={{ duration: 0.55, delay: 0.1 }}
              className="rounded-3xl border border-sky-200/80 dark:border-sky-800/40 bg-surface p-5 shadow-[0_20px_50px_-20px_rgba(14,165,233,0.3)] animate-float relative z-20 max-w-md"
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-gradient-to-br from-sky-400 to-blue-600" />
                  <span className="font-display font-bold text-sm text-ink">Google Gemini</span>
                </div>
                <Badge tone="signal">Sample Preview</Badge>
              </div>
              <p className="text-xs text-ink-muted leading-relaxed">
                Row-Level Security keeps migrations simple for thousands of tenants while maintaining strict index hygiene on <code className="text-indigo-600 font-mono">tenant_id</code>.
              </p>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, x: -24, y: 20 }}
              animate={{ opacity: 1, x: 0, y: 0 }}
              transition={{ duration: 0.55, delay: 0.25 }}
              className="rounded-3xl border border-rose-200/80 dark:border-rose-800/40 bg-surface p-5 shadow-[0_20px_50px_-20px_rgba(244,63,94,0.28)] animate-float-alt relative z-30 max-w-md ml-auto -mt-4"
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-gradient-to-br from-rose-400 to-orange-500" />
                  <span className="font-display font-bold text-sm text-ink">Groq · GPT-OSS 120B</span>
                </div>
                <Badge tone="caution">Disagreement Flag</Badge>
              </div>
              <p className="text-xs text-ink-muted leading-relaxed">
                Use a hybrid tier: shared RLS for self-serve customers, dedicated schemas or clusters for regulated enterprise accounts.
              </p>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.4 }}
              className="rounded-3xl border border-emerald-200/90 dark:border-emerald-800/40 bg-gradient-to-br from-emerald-500 to-teal-600 text-white p-5 shadow-[0_20px_45px_-16px_rgba(16,185,129,0.5)] relative z-40 max-w-md mx-auto -mt-3"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-100 flex items-center gap-1.5">
                  <Scale className="w-3.5 h-3.5" /> Consensus Engine Synthesis
                </span>
                <span className="text-[11px] font-mono bg-white/20 px-2 py-0.5 rounded-full">Illustrative</span>
              </div>
              <p className="text-xs text-emerald-50 leading-relaxed">
                All models converge on catalog bloat risks past ~1,000 schemas. Compliance vs simplicity trade-off is preserved for human decision.
              </p>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Colorful Studio Showcase Bento */}
      <section id="studios" className="max-w-7xl mx-auto px-5 py-20">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <Badge tone="neural" className="mb-3">6 Specialized Studios</Badge>
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-ink mb-3">
            Every stage of AI evaluation gets its own colorful workspace.
          </h2>
          <p className="text-sm text-ink-muted">
            No boring cloned pages — each studio is crafted around the workflow you need.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {CAPABILITY_BENTO.map((card, idx) => {
            const Icon = card.icon;
            return (
              <motion.div
                key={card.title}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.4, delay: idx * 0.05 }}
                whileHover={{ y: -5 }}
                className={`p-6 rounded-3xl border shadow-sm transition-shadow hover:shadow-xl ${card.tint}`}
              >
                <div className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${card.gradient} text-white flex items-center justify-center shadow-lg mb-4`}>
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="font-display font-bold text-lg text-ink mb-2">{card.title}</h3>
                <p className="text-sm text-ink-muted leading-relaxed">{card.desc}</p>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* Interactive Colorful Cost Estimator */}
      <section id="estimator" className="max-w-7xl mx-auto px-5 py-16">
        <div className="rounded-3xl border border-line bg-surface p-6 sm:p-10 shadow-xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-5 space-y-4">
            <Badge tone="verified">Interactive Estimator</Badge>
            <h2 className="font-display text-3xl font-extrabold text-ink">Compare reference API spend live.</h2>
            <p className="text-sm text-ink-muted">
              Slide monthly volume and tokens to visualize estimated cost across verified catalog rates.
            </p>
            <div className="space-y-4 pt-2">
              <div>
                <div className="flex justify-between text-xs font-semibold text-ink mb-1.5">
                  <span>Monthly Requests</span>
                  <span className="font-mono text-indigo-600">{monthlyRuns.toLocaleString()}</span>
                </div>
                <input type="range" min={1000} max={200000} step={1000} value={monthlyRuns} onChange={(e) => setMonthlyRuns(Number(e.target.value))} className="w-full accent-indigo-600" />
              </div>
              <div>
                <div className="flex justify-between text-xs font-semibold text-ink mb-1.5">
                  <span>Avg Tokens / Request</span>
                  <span className="font-mono text-violet-600">{avgTokens.toLocaleString()}</span>
                </div>
                <input type="range" min={200} max={8000} step={100} value={avgTokens} onChange={(e) => setAvgTokens(Number(e.target.value))} className="w-full accent-violet-600" />
              </div>
            </div>
          </div>
          <div className="lg:col-span-7 space-y-3">
            {estimatorModels.map((m) => {
              const maxVal = Math.max(...estimatorModels.map((x) => x.cost), 1);
              const pct = Math.max(5, Math.round((m.cost / maxVal) * 100));
              return (
                <div key={`${m.providerId}:${m.name}`} className="p-3.5 rounded-2xl bg-panel/70 border border-line space-y-2">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-ink">{m.name} <span className="text-ink-subtle font-normal">· {m.provider}</span></span>
                    <span className="font-mono text-ink tabular-nums">${m.cost.toFixed(2)}/mo</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-surface overflow-hidden border border-line">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 0.45 }}
                      className="h-full rounded-full"
                      style={{ backgroundColor: providerColor(m.providerId) }}
                    />
                  </div>
                </div>
              );
            })}
            {estimatorModels.length === 0 && (
              <div className="p-8 text-center text-xs text-ink-subtle">Connect the backend API to populate catalog rates.</div>
            )}
          </div>
        </div>
      </section>

      {/* Supported Providers Grid */}
      <section id="providers" className="max-w-7xl mx-auto px-5 py-16">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
          <div>
            <Badge tone="signal" className="mb-2">8 Adapters</Badge>
            <h2 className="font-display text-3xl font-extrabold text-ink">One hub for every major AI lab.</h2>
          </div>
          <p className="text-xs text-ink-muted max-w-md">
            Live catalog pulled straight from the FastAPI backend. Missing keys report honestly without fake text.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {providers.map((p) => (
            <motion.div
              key={p.provider_id}
              whileHover={{ y: -3 }}
              className="p-5 rounded-2xl bg-surface border border-line shadow-sm hover:shadow-lg transition-all space-y-2.5"
              style={{ borderTopWidth: 4, borderTopColor: providerColor(p.provider_id) }}
            >
              <div className="font-display font-bold text-base text-ink">{p.name}</div>
              <p className="text-xs text-ink-muted leading-relaxed">{p.description}</p>
              <div className="pt-2 flex flex-wrap gap-1">
                {p.models.slice(0, 2).map((m) => (
                  <span key={m.model_id} className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-panel text-ink-muted">
                    {m.display_name} · {formatContext(m.context_window)}
                  </span>
                ))}
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Security & API */}
      <section id="security" className="max-w-7xl mx-auto px-5 py-20 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-5 space-y-4">
          <Badge tone="verified">Security First</Badge>
          <h2 className="font-display text-3xl font-extrabold text-ink">Encrypted keys. Audited sessions. Zero leaks.</h2>
          <ul className="space-y-3 text-sm text-ink-muted">
            {[
              'Fernet-encrypted provider key vault per user',
              'Salted scrypt passwords & revocable refresh tokens',
              'SHA-256 hashed developer API keys with logs',
              'Full JSON export & account deletion controls',
            ].map((t) => (
              <li key={t} className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </div>
        <div id="api" className="lg:col-span-7 rounded-3xl bg-slate-950 text-slate-100 border border-slate-800 shadow-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
            <div className="flex gap-1.5">
              {(['curl', 'python', 'ts'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setCodeTab(t)}
                  className={`px-3 py-1 rounded-full text-[11px] font-mono uppercase transition-colors ${
                    codeTab === t ? 'brand-gradient text-white font-semibold' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            <button onClick={copyCode} className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-400 hover:text-white">
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="p-5 text-xs font-mono overflow-x-auto leading-relaxed">
            <code>{API_SNIPPETS[codeTab]}</code>
          </pre>
        </div>
      </section>

      <footer className="border-t border-line bg-surface/80 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-5 py-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-ink-subtle">
          <OmniLogo size={24} />
          <div className="flex items-center gap-5 font-medium">
            <a href="http://localhost:8000/docs" target="_blank" rel="noreferrer" className="hover:text-indigo-600">API Docs</a>
            <Link to="/login" className="hover:text-indigo-600">Sign in</Link>
            <Link to="/register" className="hover:text-indigo-600">Register</Link>
            <span className="inline-flex items-center gap-1"><Lock className="w-3 h-3" /> Encrypted BYOK</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
