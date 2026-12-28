import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Compass,
  Cpu,
  FlaskConical,
  GitCompareArrows,
  KeyRound,
  MessageSquareQuote,
  Scale,
  Settings,
  Sparkles,
} from 'lucide-react';
import { Badge, Button, EmptyState, PageLoader, StatusBanner, Surface } from '@/components/ui/Primitives';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatCurrency, formatDateTime, formatNumber, providerColor } from '@/lib/utils';

const STUDIO_TILES = [
  { to: '/playground', title: 'Playground', desc: 'Dispatch to 8 labs at once', icon: Cpu, grad: 'from-indigo-500 to-violet-600' },
  { to: '/compare', title: 'Comparison', desc: 'Side-by-side rubric & deltas', icon: GitCompareArrows, grad: 'from-sky-500 to-blue-600' },
  { to: '/consensus', title: 'Consensus', desc: 'Agreements & claim ledger', icon: Scale, grad: 'from-emerald-500 to-teal-600' },
  { to: '/debate', title: 'Debate Room', desc: 'Multi-round AI critiques', icon: MessageSquareQuote, grad: 'from-amber-500 to-orange-500' },
  { to: '/benchmarks', title: 'Benchmarks', desc: 'CSV/JSON accuracy lab', icon: FlaskConical, grad: 'from-rose-500 to-pink-600' },
  { to: '/research', title: 'Research', desc: 'Sources & claim checks', icon: BookOpen, grad: 'from-purple-500 to-fuchsia-600' },
];

export const CommandCenterPage: React.FC = () => {
  const { user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest('/dashboard/overview')
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <PageLoader label="Loading your OmniBrain hub..." />;
  if (error) return <StatusBanner tone="error">{error}</StatusBanner>;

  const m = data.metrics;
  const noProviders = m.configured_providers === 0;

  return (
    <div className="space-y-6">
      {/* Vibrant Welcome Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl brand-gradient text-white p-6 sm:p-8 shadow-[0_18px_45px_-18px_rgba(79,70,229,0.55)]">
        <div className="pointer-events-none absolute -right-12 -top-12 w-56 h-56 rounded-full bg-white/15 blur-2xl" />
        <div className="pointer-events-none absolute left-1/3 -bottom-16 w-64 h-64 rounded-full bg-sky-300/20 blur-3xl" />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider bg-white/20 backdrop-blur-sm px-2.5 py-1 rounded-full">
              <Sparkles className="w-3 h-3" /> Command Hub
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
              Welcome back, {user?.full_name.split(' ')[0]}!
            </h2>
            <p className="text-sm text-indigo-100 leading-relaxed">
              You have <strong>{m.configured_providers}/{m.total_providers}</strong> AI providers connected and{' '}
              <strong>{formatNumber(m.comparison_sessions)}</strong> saved comparisons in your workspace database.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            <Link to="/playground">
              <button className="h-10 px-4 rounded-xl bg-white text-indigo-700 font-bold text-sm inline-flex items-center gap-2 shadow-lg hover:scale-[1.02] transition-transform">
                New Multi-Model Run <ArrowRight className="w-4 h-4" />
              </button>
            </Link>
            <Link to="/router">
              <button className="h-10 px-4 rounded-xl bg-white/15 border border-white/30 text-white font-semibold text-sm inline-flex items-center gap-2 hover:bg-white/25 transition-colors">
                <Compass className="w-4 h-4" /> Smart Router
              </button>
            </Link>
          </div>
        </div>
      </div>

      {noProviders && (
        <StatusBanner tone="warning" title="No AI provider credentials configured yet">
          Add your first API key in <Link to="/settings" className="text-indigo-600 underline font-semibold">Settings &amp; Vault</Link> to start executing real models.
        </StatusBanner>
      )}

      {/* Colorful Quick-Launch Studio Bento */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {STUDIO_TILES.map((t, idx) => {
          const Icon = t.icon;
          return (
            <motion.div
              key={t.to}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.04 }}
              whileHover={{ y: -4 }}
            >
              <Link
                to={t.to}
                className="block h-full p-4 rounded-2xl bg-surface border border-line shadow-sm hover:shadow-lg transition-all group"
              >
                <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${t.grad} text-white flex items-center justify-center shadow-md mb-3 group-hover:scale-105 transition-transform`}>
                  <Icon className="w-5 h-5" />
                </div>
                <div className="font-display font-bold text-sm text-ink">{t.title}</div>
                <div className="text-[11px] text-ink-subtle mt-0.5 leading-snug">{t.desc}</div>
              </Link>
            </motion.div>
          );
        })}
      </div>

      {/* Live Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        {[
          { label: 'Comparisons', value: formatNumber(m.comparison_sessions), sub: `${m.debate_sessions} debates`, accent: 'border-l-indigo-500' },
          { label: 'Benchmarks', value: formatNumber(m.benchmark_experiments), sub: `${m.benchmark_datasets} datasets`, accent: 'border-l-rose-500' },
          { label: 'Research', value: formatNumber(m.research_projects), sub: 'Source-tracked', accent: 'border-l-violet-500' },
          { label: 'Tokens Used', value: formatNumber(m.total_tokens), sub: `Est. ${formatCurrency(m.estimated_cost_usd)}`, accent: 'border-l-sky-500' },
          { label: 'API Calls (30d)', value: formatNumber(m.api_calls_30d), sub: `${m.configured_providers}/${m.total_providers} ready`, accent: 'border-l-emerald-500' },
        ].map((k) => (
          <Surface key={k.label} className={`p-4 border-l-4 ${k.accent}`}>
            <div className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle">{k.label}</div>
            <div className="text-2xl font-display font-extrabold text-ink tabular-nums mt-1">{k.value}</div>
            <div className="text-[11px] text-ink-muted mt-0.5">{k.sub}</div>
          </Surface>
        ))}
      </div>

      {/* Analytics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Surface className="lg:col-span-7 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-display font-bold text-sm text-ink">Token Velocity</h3>
              <p className="text-xs text-ink-muted">Live consumption from your workspace database</p>
            </div>
            <Badge tone="signal">Live DB</Badge>
          </div>
          {data.usage_timeline.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-ink-subtle border border-dashed border-line rounded-xl">
              Run a query in Playground to populate usage charts.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.usage_timeline}>
                  <defs>
                    <linearGradient id="auroraArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6366f1" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(99,102,241,0.12)" />
                  <XAxis dataKey="date" tick={{ fill: '#64748b', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#64748b', fontSize: 11 }} />
                  <Tooltip contentStyle={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-strong)', borderRadius: 12, fontSize: 12 }} />
                  <Area type="monotone" dataKey="tokens" stroke="#4f46e5" fill="url(#auroraArea)" strokeWidth={2.5} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Surface>

        <Surface className="lg:col-span-5 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-display font-bold text-sm text-ink">Tokens by AI Provider</h3>
              <p className="text-xs text-ink-muted">Color-coded per model lab</p>
            </div>
          </div>
          {data.usage_by_provider.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-ink-subtle border border-dashed border-line rounded-xl">
              No provider execution records yet.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.usage_by_provider}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(99,102,241,0.12)" />
                  <XAxis dataKey="provider_id" tick={{ fill: '#64748b', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#64748b', fontSize: 11 }} />
                  <Tooltip contentStyle={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-strong)', borderRadius: 12, fontSize: 12 }} />
                  <Bar dataKey="tokens" radius={[8, 8, 0, 0]}>
                    {data.usage_by_provider.map((entry: any) => (
                      <Cell key={entry.provider_id} fill={providerColor(entry.provider_id)} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Surface>
      </div>

      {/* Live Providers Ribbon + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Surface className="lg:col-span-7 p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display font-bold text-sm text-ink">Recent Comparison Sessions</h3>
            <Link to="/compare" className="text-xs font-semibold text-indigo-600 hover:underline">View all →</Link>
          </div>
          {data.recent_sessions.length === 0 ? (
            <EmptyState
              icon={<Scale className="w-5 h-5" />}
              title="No comparisons yet"
              description="Submit your first multi-model question to populate your workspace feed."
              action={
                <Link to={noProviders ? '/settings' : '/playground'}>
                  <Button size="sm">{noProviders ? <><KeyRound className="w-3.5 h-3.5" /> Add API Key</> : 'Launch Playground'}</Button>
                </Link>
              }
            />
          ) : (
            <div className="divide-y divide-line">
              {data.recent_sessions.map((s: any) => (
                <Link
                  key={s.id}
                  to={`/compare/${s.id}`}
                  className="py-3 flex items-center justify-between gap-4 hover:bg-indigo-50/50 dark:hover:bg-panel px-2.5 -mx-2.5 rounded-xl transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-ink truncate">{s.title}</div>
                    <div className="text-[11px] text-ink-subtle mt-0.5 flex items-center gap-2">
                      <Badge tone="signal">{s.task_category}</Badge>
                      <span>{s.completed_count}/{s.model_count} ok</span>
                      <span>·</span>
                      <span>{formatDateTime(s.created_at)}</span>
                    </div>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-indigo-500 shrink-0" />
                </Link>
              ))}
            </div>
          )}
        </Surface>

        <Surface className="lg:col-span-5 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-sm text-ink">Provider Integrations</h3>
            <Link to="/settings" className="text-xs font-semibold text-indigo-600 hover:underline inline-flex items-center gap-1">
              <Settings className="w-3 h-3" /> Manage
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {data.provider_status.map((p: any) => (
              <Link
                key={p.provider_id}
                to="/settings"
                className="p-2.5 rounded-xl border border-line bg-panel/50 hover:bg-surface hover:shadow-sm transition-all flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: providerColor(p.provider_id) }} />
                  <span className="text-xs font-semibold text-ink truncate">{p.name}</span>
                </div>
                <span className={`text-[10px] font-semibold ${p.configured ? 'text-emerald-600' : 'text-ink-subtle'}`}>
                  {p.configured ? 'live' : 'off'}
                </span>
              </Link>
            ))}
          </div>
        </Surface>
      </div>
    </div>
  );
};
